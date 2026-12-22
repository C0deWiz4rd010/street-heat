import * as THREE from "three";
import { CONFIG, PICKUP_TYPES, districtById } from "../config.js";
import { markShared } from "../effects.js";
import { skipRandom, withPrivateRandom, random } from "../core/rng.js";
import { createPickupMeshes } from "../systems/pickupMeshes.js";
import { clamp, distanceSq } from "../util/math.js";
import { getDistrictAt } from "./queries.js";

// Until Phase 4a every pickup built its own mesh and material: two three.js uuids, 8 Math.random draws. A spawn
// still skips them, so a seeded run (tests, ?bench) plays the scenario the Phase 3 baseline was measured with
// (like LEGACY_WORLD_DRAWS in world/build.js; Phase 4b's new city may drop both).
const PICKUP_LEGACY_DRAWS = 8;
const PICKUP_MESH_SEED = 0x91c4;
// At most this many of the pickups that help against the police lie in the world (GP-EMP-ESCAPE).
const WORLD_LIMITS = Object.freeze({ emp: 1, intel: 2 });

/** Pickups: spawning, floating, collecting. They are data only; one InstancedMesh per type draws them. */
export function createPickups(ctx) {
    const { scene, state, audio, post, systems, notify } = ctx;
    const { pickups } = ctx.entities;
    const pickupGeo = new THREE.OctahedronGeometry(0.55, 0);
    markShared(pickupGeo);

    // One InstancedMesh per pickup type; the poses are written once per frame (presentFrame). Built on a private
    // random stream, so the seeded game stream stays the one Phase 3 was measured with.
    const pickupMeshes = withPrivateRandom(PICKUP_MESH_SEED, () => createPickupMeshes(scene, { types: PICKUP_TYPES, geometry: pickupGeo, quality: post.getQualityConfig() }));

    /** Whether another pickup of `type` may appear: EMP and scanner only from heat 2 and within their limit. */
    function roomFor(type) {
        const limit = WORLD_LIMITS[type];
        if (limit === undefined) return true;
        if (state.wanted.level < 2) return false;
        let count = 0;
        for (let i = 0; i < pickups.length; i += 1) if (pickups[i].type === type) count += 1;
        return count < limit;
    }

    // District weights with EMP and scanner scaled by the heat (none at 0-1, full from 4).
    const weights = {};
    function spawnWeights(districtWeights) {
        const scale = clamp((state.wanted.level - 1) / 3, 0, 1);
        for (const type in districtWeights) {
            weights[type] = type in WORLD_LIMITS ? (roomFor(type) ? districtWeights[type] * scale : 0) : districtWeights[type];
        }
        return weights;
    }

    function updatePickups(dt) {
        for (let index = pickups.length - 1; index >= 0; index -= 1) {
            const pickup = pickups[index];
            pickup.t += dt;
            pickup.y = pickup.baseY + Math.sin(pickup.t * 2.3) * 0.26;
            pickup.ry += pickup.spin * dt;
            pickup.rx += pickup.spin * 0.35 * dt;
            const d2 = distanceSq(state.player.x, state.player.z, pickup.x, pickup.z);
            if (d2 < CONFIG.pickups.collectRadius * CONFIG.pickups.collectRadius) {
                collectPickup(index);
            } else if (!state.spawnsFrozen && d2 > CONFIG.pickups.despawnRadius ** 2 && pickup.missionStage !== state.mission.stage) {
                // Left behind: make room for pickups near the player (the running mission's own ones stay).
                pickups.splice(index, 1);
            }
        }

        if (!state.spawnsFrozen && pickups.length < CONFIG.pickups.maxCount && random() < dt * CONFIG.pickups.respawnRate) spawnPickup();
    }

    function collectPickup(index) {
        const pickup = pickups[index];
        const info = PICKUP_TYPES[pickup.type];
        const district = getDistrictAt(pickup.x, pickup.z);
        const gained = systems.economy.addScore(info.score, false, "pickups");
        const cash = systems.economy.addCash(info.cash || 0, { source: "pickup" });
        if (info.heal) {
            const healAmount = Math.round(info.heal * (district.healMultiplier ?? 1));
            state.player.health = Math.min(systems.economy.getMaxHealth(), state.player.health + healAmount);
        }
        if (info.nitro) state.player.nitro = Math.min(systems.economy.getNitroMax(), state.player.nitro + info.nitro);
        if (info.emp) systems.wanted.triggerEmp(pickup.x, pickup.z);
        if (info.reveal) state.wanted.intel = info.reveal;
        // Grabbing cash only attracts attention once the cops are already after you.
        if (info.wanted && !(info.wanted > 0 && state.wanted.level < 1)) systems.wanted.updateWanted(state.wanted.level + info.wanted);
        state.stats.pickups += 1;
        state.lifetime.pickups += 1;
        systems.economy.refreshProgress();
        audio?.pickup(pickup.type);
        systems.feedback.spawnParticle(pickup.x, pickup.z, info.color, 16);
        const loot = cash > 0 ? `, +$${cash} Beute` : "";
        const reveal = info.reveal ? ` Polizei ${info.reveal} s auf der Karte.` : "";
        notify(`${info.label} aufgenommen. +${Math.round(gained)} Score${loot}.${reveal}`, { priority: "flavor", duration: 1.5, key: "pickup" });
        pickups.splice(index, 1);

        if (state.mission.type === "pickup") {
            if (pickup.districtId === state.mission.districtId) {
                state.mission.progress += 1;
            } else {
                notify(`${info.label} gesichert, aber der Auftrag läuft in ${state.mission.districtName}.`, { duration: 1.2, key: "pickup" });
            }
            if (state.mission.progress >= state.mission.target) systems.missions.complete();
        }
    }

    function spawnPickup() {
        let district = systems.spawnDirector.chooseSpawnDistrict("pickup");
        const sample = () => systems.spawnDirector.sampleDistrictSpawnPosition(district, district.id === "hillside", district.id !== "core");
        let { x, z } = sample();
        if (distanceSq(state.player.x, state.player.z, x, z) > CONFIG.pickups.despawnRadius ** 2) {
            // Out of reach (it would be removed at once): spawn in the player's district instead.
            district = getDistrictAt(state.player.x, state.player.z);
            ({ x, z } = sample());
        }
        const type = systems.spawnDirector.pickWeightedKey(spawnWeights(district.pickupWeights));
        createPickupAt(type, x, z, district);
    }

    /** A pickup is data only: its type's InstancedMesh draws it (pickupMeshes.sync). */
    function createPickupAt(type, x, z, district = getDistrictAt(x, z)) {
        if (!PICKUP_TYPES[type]) return null;
        skipRandom(PICKUP_LEGACY_DRAWS);
        const pickup = { type, x, z, baseY: 1.35, y: 1.35, rx: 0, ry: 0, spin: 1.6 + random() * 2.8, t: random() * 10, districtId: district.id };
        pickups.push(pickup);
        return pickup;
    }

    function spawnDistrictPickup(type, districtId, x, z) {
        const district = districtById(districtId) ?? getDistrictAt(x, z);
        const offsetX = (random() - 0.5) * 4.5;
        const offsetZ = (random() - 0.5) * 4.5;
        return createPickupAt(type, clamp(x + offsetX, -CONFIG.map.size / 2, CONFIG.map.size / 2), clamp(z + offsetZ, -CONFIG.map.size / 2, CONFIG.map.size / 2), district);
    }

    /** Writes the pickup poses into their instances (once per frame). */
    const sync = () => pickupMeshes.sync(pickups);

    return { roomFor, spawnPickup, createPickupAt, spawnDistrictPickup, updatePickups, sync };
}
