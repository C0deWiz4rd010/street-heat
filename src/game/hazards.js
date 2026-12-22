import * as THREE from "three";
import { CONFIG } from "../config.js";
import { markShared } from "../effects.js";
import { applySpeedFactor, cancelNormalVelocity } from "../physics/vehicle.js";
import { createMaterial } from "../vehicles.js";
import { nudgePlayer } from "../world/collision.js";
import { nearestStreet } from "../world/spatial.js";
import { roadSurfaceAt } from "../world/heights.js";
import { clamp, distanceSq } from "../util/math.js";
import { travelDirection } from "./queries.js";

// Spike strips (HAZ-1).
const SPIKE_WARN = 2.4;
const SPIKE_WARN_OPACITY = 0.42;
const SPIKE_MIN_AHEAD = 30;
const SPIKE_MAX_AHEAD = 70;
const SPIKE_NODE_REACH = 12;
const SPIKE_LINE_WIDTH = 7;
const SPIKE_ARM_DISTANCE = 8;

/** Hazards on the road (spike strips, fallen lamps, closure barriers, debris): warning, hits, expiry. */
export function createHazards(ctx) {
    const { scene, world, state, audio, roadGraph, systems, notify } = ctx;
    const { hazards } = ctx.entities;
    const hazardGeo = new THREE.BoxGeometry(4.8, 0.08, 0.7);
    markShared(hazardGeo);

    // Persistent hazards (fallen lamp, closure barrier) hit at most once per cooldown and act as solid
    // obstacles in between; before this every overlapping physics step dealt full damage (SIM-M1).
    const HAZARD_HIT_COOLDOWN = 1.2;

    function updateHazards(dt) {
        for (let index = hazards.length - 1; index >= 0; index -= 1) {
            const hazard = hazards[index];
            if (hazard.warn > 0) {
                // Announced first (minimap; spike strips also half transparent); real once the warning ends.
                hazard.warn -= dt;
                if (hazard.kind === "spike") {
                    hazard.mesh.material.opacity = SPIKE_WARN_OPACITY + Math.sin(hazard.warn * 12) * 0.12;
                    // Armed only while the player is still far enough in front of it: never under the car.
                    if (hazard.warn <= 0 && (hazard.x - state.player.x) * hazard.dirX + (hazard.z - state.player.z) * hazard.dirZ < SPIKE_ARM_DISTANCE) {
                        systems.meshes.removeMesh(hazard.mesh);
                        hazards.splice(index, 1);
                    }
                } else if (hazard.warn <= 0) hazard.mesh.visible = true;
                continue;
            }
            hazard.life -= dt;
            hazard.mesh.material.opacity = Math.max(0.18, hazard.life / hazard.maxLife);
            if (hazard.hitCooldown > 0) hazard.hitCooldown = Math.max(0, hazard.hitCooldown - dt);
            if (distanceSq(state.player.x, state.player.z, hazard.x, hazard.z) < (hazard.radius + (state.player.radius ?? CONFIG.player.radius)) ** 2) {
                if (hazard.type === "debris") {
                    systems.player.damage((hazard.damage ?? 2.2) + Math.abs(state.player.speed) * 0.1, "hazard");
                    applySpeedFactor(state.player, hazard.slowdown ?? 0.62);
                    systems.feedback.spawnParticle(hazard.x, hazard.z, hazard.color ?? "#d9a06a", 10);
                    notify(hazard.message ?? "Trümmerfeld bremst dich aus.", { priority: "flavor", duration: 1.2, key: "hazard" });
                    if (hazard.consumeOnHit !== false) {
                        systems.meshes.removeMesh(hazard.mesh);
                        hazards.splice(index, 1);
                    }
                } else if (hazard.type === "fallenLamp") {
                    const speed = Math.abs(state.player.speed);
                    pushOutOfHazard(hazard);
                    if (hitPersistentHazard(hazard, 3.5 + speed * 0.16, hazard.slowdown ?? 0.52)) {
                        state.cameraShake = Math.max(state.cameraShake, 0.22);
                        systems.feedback.spawnParticle(hazard.x, hazard.z, hazard.color ?? "#ffe08a", 12);
                        notify("Gefallene Laterne blockiert die Spur.", { duration: 1.4, key: "hazard" });
                    }
                } else if (hazard.type === "closureBarrier") {
                    const speed = Math.abs(state.player.speed);
                    pushOutOfHazard(hazard);
                    if (hitPersistentHazard(hazard, 4 + speed * 0.2, 0.32)) {
                        state.cameraShake = Math.max(state.cameraShake, 0.28);
                        systems.feedback.spawnParticle(hazard.x, hazard.z, "#ff9c45", 14);
                        notify("Sperrung blockiert die Route.", { duration: 1.4, key: "hazard" });
                    }
                } else {
                    systems.player.damage(5 + Math.abs(state.player.speed) * 0.28, "hazard");
                    applySpeedFactor(state.player, 0.35);
                    state.player.nitro = Math.max(0, state.player.nitro - 22);
                    systems.feedback.spawnParticle(hazard.x, hazard.z, "#f7fbff", 18);
                    audio?.tireBurst();
                    notify("Spike-Strip erwischt. Reifen verlieren Grip.", { duration: 1.8, key: "spike" });
                    systems.meshes.removeMesh(hazard.mesh);
                    hazards.splice(index, 1);
                }
                continue;
            }
            if (hazard.life <= 0) {
                systems.meshes.removeMesh(hazard.mesh);
                hazards.splice(index, 1);
            }
        }
    }

    /**
     * One hit from a hazard that stays on the road: damage once per HAZARD_HIT_COOLDOWN,
     * the slowdown only on the very first contact. Returns true when it hit.
     */
    function hitPersistentHazard(hazard, damage, slowdown) {
        if (hazard.hitCooldown > 0) return false;
        hazard.hitCooldown = HAZARD_HIT_COOLDOWN;
        systems.player.damage(damage, "hazard");
        if (!hazard.touched) applySpeedFactor(state.player, slowdown);
        hazard.touched = true;
        return true;
    }

    /** Pushes the player out of a hazard's circle along the hazard -> player normal and drops the inward velocity. */
    function pushOutOfHazard(hazard) {
        const player = state.player;
        const radius = player.radius ?? CONFIG.player.radius;
        const dx = player.x - hazard.x;
        const dz = player.z - hazard.z;
        const distance = Math.sqrt(dx * dx + dz * dz);
        // Dead centre: leave backwards, against the heading.
        const nx = distance > 0.001 ? dx / distance : -Math.sin(player.rotation);
        const nz = distance > 0.001 ? dz / distance : -Math.cos(player.rotation);
        const overlap = hazard.radius + radius - distance + 0.05;
        if (overlap <= 0) return;
        cancelNormalVelocity(player, nx, nz);
        // Through nudgePlayer, so the shove cannot park the car inside a facade (DRIVE-M4).
        nudgePlayer(world, player, nx * overlap, nz * overlap);
        player.speed = Math.sin(player.rotation) * player.vx + Math.cos(player.rotation) * player.vz;
        player.speedMag = Math.sqrt(player.vx * player.vx + player.vz * player.vz);
    }

    /** A road graph node ahead on the travel line between min and max, the one closest to `wanted` (m). */
    function nodeAhead(dir, wanted, min, max) {
        const player = state.player;
        let best = null;
        let bestError = Infinity;
        for (const node of roadGraph.nodes) {
            const dx = node.x - player.x;
            const dz = node.z - player.z;
            const along = dx * dir.x + dz * dir.z;
            if (along < min || along > max || Math.abs(dz * dir.x - dx * dir.z) > SPIKE_LINE_WIDTH) continue;
            if (Math.abs(along - wanted) < bestError) {
                bestError = Math.abs(along - wanted);
                best = node;
            }
        }
        return best;
    }

    /**
     * HAZ-1: the strip lies far enough ahead that it is still in front when the warning ends, visible half
     * transparent while it warns.
     */
    function spawnSpikeStrip() {
        const dir = travelDirection(state);
        const player = state.player;
        const dist = clamp(dir.speed * (SPIKE_WARN + 1.2), SPIKE_MIN_AHEAD, SPIKE_MAX_AHEAD);
        const alongX = Math.abs(dir.x) > Math.abs(dir.z);
        const node = nodeAhead(dir, dist, Math.max(SPIKE_MIN_AHEAD, dist - SPIKE_NODE_REACH), Math.min(SPIKE_MAX_AHEAD, dist + SPIKE_NODE_REACH));
        let x = node ? node.x : player.x + dir.x * dist;
        let z = node ? node.z : player.z + dir.z * dist;
        // Without a junction in reach: on the road the player is driving on.
        if (!node) {
            if (alongX) z = nearestStreet(player.z);
            else x = nearestStreet(player.x);
        }
        const half = CONFIG.map.size / 2;
        const along = (x - player.x) * dir.x + (z - player.z) * dir.z;
        if (Math.abs(x) > half || Math.abs(z) > half || along < SPIKE_MIN_AHEAD - 6 || !roadSurfaceAt(x, z)) return false;

        const mesh = new THREE.Mesh(hazardGeo, createMaterial("#f7fbff", {
            roughness: 0.18,
            metalness: 0.7,
            emissive: "#63c8ff",
            emissiveIntensity: 0.28,
            transparent: true,
            opacity: SPIKE_WARN_OPACITY,
        }));
        mesh.position.set(x, 0.16, z);
        mesh.rotation.y = alongX ? Math.PI / 2 : 0;
        scene.add(mesh);
        hazards.push({ mesh, x, z, radius: 3.2, life: 12, maxLife: 12, warn: SPIKE_WARN, kind: "spike", dirX: dir.x, dirZ: dir.z });
        audio?.warning("spike");
        notify("Warnung: Spike-Strip voraus!", { priority: "critical", duration: 2.2, key: "spike" });
        return true;
    }

    return { updateHazards, spawnSpikeStrip };
}
