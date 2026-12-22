/**
 * Light trails behind the tail lights (Phase 8): one mesh with one fixed pool, so all trails cost one draw.
 * Slot 0 is the player, the others are the nearest cops (tier `trailCops`); every slot has two ribbons (left and
 * right tail light) built from a short history of the drawn car's tail. Strength follows speed, nitro and braking.
 * Everything is allocated once; update() writes into the same typed arrays every frame.
 */
import * as THREE from "three";
import { mulberry32, withRandomSource } from "../core/rng.js";
import { TELEPORT_DISTANCE } from "../core/loop.js";

export const TRAIL = Object.freeze({
    cops: 4,
    points: 16,
    reducedPoints: 7,
    reducedLevel: 0.5,
    // A history point every this many seconds: 15 segments are about 0.45 s of driving.
    sample: 0.03,
    halfWidth: 0.09,
    minSpeed: 7,
    fullSpeed: 27,
    nitroBoost: 1.8,
    brakeBoost: 1.4,
    copRadius: 60,
});
const SLOTS = TRAIL.cops + 1;
const RIBBONS = SLOTS * 2;
const VERTICES = RIBBONS * TRAIL.points * 2;
// Tail light red, past 1 so the bloom pass picks up the bright end of a fast trail.
const RED = 1.5;
const GREEN = 0.12;
const BLUE = 0.2;
const JUMP_SQ = TELEPORT_DISTANCE * TELEPORT_DISTANCE;
// Object uuids come from their own stream, never from the seeded game stream.
const UUID_SEED = 0x7a11;

export function createLightTrails(scene) {
    const positions = new Float32Array(VERTICES * 3);
    const colors = new Float32Array(VERTICES * 3);
    const mesh = withRandomSource(mulberry32(UUID_SEED), () => {
        const index = new Uint16Array(RIBBONS * (TRAIL.points - 1) * 6);
        let o = 0;
        for (let ribbon = 0; ribbon < RIBBONS; ribbon += 1) {
            for (let i = 0; i < TRAIL.points - 1; i += 1) {
                const a = (ribbon * TRAIL.points + i) * 2;
                index[o] = a;
                index[o + 1] = a + 1;
                index[o + 2] = a + 2;
                index[o + 3] = a + 1;
                index[o + 4] = a + 3;
                index[o + 5] = a + 2;
                o += 6;
            }
        }
        const geometry = new THREE.BufferGeometry();
        geometry.setIndex(new THREE.BufferAttribute(index, 1));
        geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
        geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3).setUsage(THREE.DynamicDrawUsage));
        const material = new THREE.MeshBasicMaterial({
            name: "StreetHeatLightTrails",
            vertexColors: true,
            transparent: true,
            depthWrite: false,
            side: THREE.DoubleSide,
            forceSinglePass: true,
            blending: THREE.AdditiveBlending,
            // Additive light plus fog colour would glow in the distance.
            fog: false,
        });
        const trails = new THREE.Mesh(geometry, material);
        trails.name = "lightTrails";
        trails.frustumCulled = false;
        trails.matrixAutoUpdate = false;
        trails.renderOrder = 4;
        trails.visible = false;
        return trails;
    });
    scene.add(mesh);

    // History per slot, newest first: tail centre, offset to the right tail light and the strength there.
    const size = SLOTS * TRAIL.points;
    const px = new Float64Array(size);
    const pz = new Float64Array(size);
    const sx = new Float32Array(size);
    const sz = new Float32Array(size);
    const level = new Float32Array(size);
    const count = new Uint8Array(SLOTS);
    const timer = new Float64Array(SLOTS);
    const owner = new Array(SLOTS).fill(null);
    const chosen = new Array(TRAIL.cops).fill(null);
    const chosenDistance = new Float64Array(TRAIL.cops);

    function release(slot) {
        owner[slot] = null;
        count[slot] = 0;
        timer[slot] = 0;
    }

    /** Forgets every trail (teleport, respawn, run reset, menu and garage). */
    function clear() {
        for (let slot = 0; slot < SLOTS; slot += 1) release(slot);
        mesh.visible = false;
    }

    /**
     * The `limit` cops nearest to the player into chosen[] (fixed arrays, nearest first). An unrevealed unmarked
     * car gets none: a trail would give its disguise away.
     */
    function choose(police, player, limit) {
        chosen.fill(null);
        chosenDistance.fill(Infinity);
        if (!(limit > 0)) return;
        for (let i = 0; i < police.length; i += 1) {
            const agent = police[i];
            if (agent.revealed === false) continue;
            const dx = agent.mesh.position.x - player.position.x;
            const dz = agent.mesh.position.z - player.position.z;
            const distance = dx * dx + dz * dz;
            if (distance > TRAIL.copRadius * TRAIL.copRadius || distance >= chosenDistance[limit - 1]) continue;
            let at = limit - 1;
            while (at > 0 && chosenDistance[at - 1] > distance) {
                chosenDistance[at] = chosenDistance[at - 1];
                chosen[at] = chosen[at - 1];
                at -= 1;
            }
            chosenDistance[at] = distance;
            chosen[at] = agent;
        }
    }

    /** A cop keeps its slot while it is among the chosen; a new agent (respawn) starts an empty one. */
    function assignCops() {
        for (let slot = 1; slot < SLOTS; slot += 1) if (owner[slot] && !chosen.includes(owner[slot])) release(slot);
        for (let i = 0; i < chosen.length; i += 1) {
            const agent = chosen[i];
            if (!agent || owner.includes(agent)) continue;
            for (let slot = 1; slot < SLOTS; slot += 1) {
                if (owner[slot]) continue;
                owner[slot] = agent;
                break;
            }
        }
    }

    /** Adds the car's current tail to the slot's history; a jump over TELEPORT_DISTANCE starts over. */
    function sample(slot, car, speed, boost, dt, reduced) {
        const base = slot * TRAIL.points;
        const s = Math.sin(car.rotation.y);
        const c = Math.cos(car.rotation.y);
        const { trailL, trailR } = car.userData.parts.anchors;
        const x = car.position.x + s * trailL[2];
        const z = car.position.z + c * trailL[2];
        if (count[slot] > 0 && (x - px[base]) * (x - px[base]) + (z - pz[base]) * (z - pz[base]) > JUMP_SQ) count[slot] = 0;
        const limit = reduced ? TRAIL.reducedPoints : TRAIL.points;
        if (count[slot] === 0) {
            count[slot] = 1;
            timer[slot] = 0;
        } else {
            timer[slot] += dt;
            if (timer[slot] >= TRAIL.sample) {
                timer[slot] = Math.min(TRAIL.sample, timer[slot] - TRAIL.sample);
                const end = base + TRAIL.points - 1;
                px.copyWithin(base + 1, base, end);
                pz.copyWithin(base + 1, base, end);
                sx.copyWithin(base + 1, base, end);
                sz.copyWithin(base + 1, base, end);
                level.copyWithin(base + 1, base, end);
                count[slot] += 1;
            }
        }
        if (count[slot] > limit) count[slot] = limit;
        px[base] = x;
        pz[base] = z;
        sx[base] = c * trailR[0];
        sz[base] = -s * trailR[0];
        const fast = Math.max(0, Math.min(1, (Math.abs(speed) - TRAIL.minSpeed) / (TRAIL.fullSpeed - TRAIL.minSpeed)));
        level[base] = fast * boost * (reduced ? TRAIL.reducedLevel : 1);
    }

    /** Writes the slot's two ribbons; unused points collapse onto the last one in black. Returns true if lit. */
    function build(slot, car) {
        const base = slot * TRAIL.points;
        const used = count[slot];
        const y = car ? car.position.y + (car.userData.model.lift ?? 0) + car.userData.parts.anchors.trailL[1] : 0;
        let lit = false;
        for (let k = 0; k < 2; k += 1) {
            const side = k === 0 ? -1 : 1;
            let vertex = (slot * 2 + k) * TRAIL.points * 2 * 3;
            for (let i = 0; i < TRAIL.points; i += 1) {
                const at = used > 0 ? base + Math.min(i, used - 1) : base;
                const before = used > 0 ? base + Math.max(0, Math.min(i, used - 1) - 1) : base;
                const after = used > 0 ? base + Math.min(used - 1, i + 1) : base;
                let dx = px[before] + sx[before] * side - px[after] - sx[after] * side;
                let dz = pz[before] + sz[before] * side - pz[after] - sz[after] * side;
                const length = Math.sqrt(dx * dx + dz * dz);
                if (length > 1e-4) {
                    dx /= length;
                    dz /= length;
                } else {
                    dx = 0;
                    dz = 1;
                }
                const cx = px[at] + sx[at] * side;
                const cz = pz[at] + sz[at] * side;
                const fade = i < used - 1 ? 1 - i / (used - 1) : 0;
                const glow = level[at] * fade * fade;
                if (glow > 0.005) lit = true;
                for (let edge = -1; edge <= 1; edge += 2) {
                    positions[vertex] = cx - dz * TRAIL.halfWidth * edge;
                    positions[vertex + 1] = y;
                    positions[vertex + 2] = cz + dx * TRAIL.halfWidth * edge;
                    colors[vertex] = RED * glow;
                    colors[vertex + 1] = GREEN * glow;
                    colors[vertex + 2] = BLUE * glow;
                    vertex += 3;
                }
            }
        }
        return lit;
    }

    /**
     * One frame. `frame`: { player (car mesh), speed, nitro, braking, police (agents with mesh and speed),
     * cops (how many get a trail), reduced } — pass a reused object.
     */
    function update(dt, frame) {
        if (!(dt > 0)) return;
        const { player, police, reduced } = frame;
        // Another car in the player's place (car change, reset): its old trail does not belong to it.
        if (owner[0] !== player.userData.parts) {
            release(0);
            owner[0] = player.userData.parts;
        }
        choose(police, player, Math.min(TRAIL.cops, frame.cops));
        assignCops();
        sample(0, player, frame.speed, frame.nitro ? TRAIL.nitroBoost : frame.braking ? TRAIL.brakeBoost : 1, dt, reduced);
        let lit = build(0, player);
        for (let slot = 1; slot < SLOTS; slot += 1) {
            const agent = owner[slot];
            if (agent) sample(slot, agent.mesh, agent.speed ?? 0, 1, dt, reduced);
            if (build(slot, agent?.mesh ?? null)) lit = true;
        }
        mesh.visible = lit;
        if (!lit) return;
        mesh.geometry.attributes.position.needsUpdate = true;
        mesh.geometry.attributes.color.needsUpdate = true;
    }

    return {
        mesh,
        update,
        clear,
        /** History length of a slot (0 = player, 1.. = cops); 0 while it is free. */
        pointsOf: (slot) => count[slot],
        /** Who a slot follows: the player car's parts, a police agent or null. */
        ownerOf: (slot) => owner[slot],
    };
}
