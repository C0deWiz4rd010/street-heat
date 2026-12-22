import * as THREE from "three";
import { PHYSICS_DT } from "../core/loop.js";
import { inRun } from "../core/screens.js";
import { markShared } from "../effects.js";
import { pickSirenTargets } from "../ai/policeRoles.js";
import { NPC_LOD_HYSTERESIS, npcLodLevel } from "../render/quality.js";
import { currentLook } from "../state.js";
import { distanceSq, wrapAngle } from "../util/math.js";
import {
    applyLook, applyTuning, setCarLod, setHeadlightBeamLevel, setNpcHeadlightLevel,
    sirenPulse, sirenRedLit, updateCarVisuals, updateSirenMaterials,
} from "../vehicles.js";
import { LAMP_POOL } from "../world/props.js";
import { random } from "../core/rng.js";

const NEON_UNLOCK = "Kosmetik Unterboden-Neon";
// Splats (src/render/splats.js): police glow and blob shadows within these radii of the player (m).
const POLICE_GLOW_RADIUS = 45;
const BLOB_SHADOW_RADIUS = 48;
// Cars the NPC detail ranking can hold (traffic and police); the slot after them carries the threshold.
const FULL_REACH = 64;
// Lamp pools are drawn for lamps within LAMP_POOL.radius of the drawn player (squared once, not per frame).
const LAMP_POOL_RADIUS_SQ = LAMP_POOL.radius * LAMP_POOL.radius;
// NPC skid marks: a cop turning harder than this lateral acceleration (m/s^2) above SKID_MIN_SPEED leaves marks,
// a traffic car while it is shoved faster than SKID_PUSH_SPEED.
const NPC_SKID_LATERAL = 14;
const NPC_SKID_MIN_SPEED = 6;
const NPC_SKID_PUSH_SPEED = 3;
// Nitro exhaust trail (constant options: no object per puff).
const NITRO_TRAIL = Object.freeze({ color: "#4fc3ff", additive: true, alpha: 0.5, size: 1.1, grow: 0.8, life: 0.35, rise: 0.1, y: 0.4 });

/**
 * The street lamps as a flat table for the per-frame lamp pool loop: positions in one Float64Array (x, z per
 * lamp), the splat type ids in an array, and the lamp records only for their `destroyed` flag. The lamps never
 * move, so the table is built once per runtime.
 */
export function createLampPoolTable(lamps) {
    const xz = new Float64Array(lamps.length * 2);
    const types = new Array(lamps.length);
    for (let i = 0; i < lamps.length; i += 1) {
        xz[i * 2] = lamps[i].x;
        xz[i * 2 + 1] = lamps[i].z;
        types[i] = lamps[i].poolType;
    }
    return { xz, types, lamps: lamps.slice() };
}

/** Per-frame looks of the cars: wheels, body, beacons, NPC LOD, nitro flame, ground splats and skid marks. */
export function createVehicleVisuals(ctx) {
    const { world, state, effects, splats, post, playerCar, renderPose, systems } = ctx;
    const { traffic, police, eventPickups } = ctx.entities;
    const lampPools = createLampPoolTable(world.lamps ?? []);

    const flameMaterial = new THREE.MeshBasicMaterial({
        color: new THREE.Color(0.5, 1.8, 3.2),
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
    });
    const flameGeometry = new THREE.ConeGeometry(0.16, 1, 8).rotateX(-Math.PI / 2);
    markShared(flameGeometry, flameMaterial);
    // Player effects live in a group flagged persistent: replaceCarModel (reset, car switch) keeps it
    // attached and does not dispose it (BUG-FX1: the flames used to be detached on the first reset).
    const playerFx = new THREE.Group();
    playerFx.name = "playerFx";
    playerFx.userData.persistent = true;
    playerCar.add(playerFx);
    playerCar.userData.fx = playerFx;
    const flames = [-1, 1].map((side) => {
        const flame = new THREE.Mesh(flameGeometry, flameMaterial);
        flame.visible = false;
        flame.userData.side = side;
        playerFx.add(flame);
        return flame;
    });
    let trailTimer = 0;

    function updateNitroFlame(dt) {
        const model = playerCar.userData.model;
        const on = Boolean(state.player.nitroActive) && inRun(state.screen);
        const flicker = 0.75 + random() * 0.5;
        for (let i = 0; i < flames.length; i += 1) {
            const flame = flames[i];
            flame.visible = on;
            if (!on) continue;
            flame.position.set(flame.userData.side * model.width * 0.3, -0.05, -model.length / 2 - 0.45 * flicker);
            flame.scale.set(1, 1, 1.4 * flicker);
            flame.rotation.y = Math.PI;
        }
        if (on) {
            trailTimer -= dt;
            if (trailTimer <= 0) {
                trailTimer = 0.035;
                const p = state.player;
                effects.spawnSmoke(p.x - Math.sin(p.rotation) * 2.4, p.z - Math.cos(p.rotation) * 2.4, NITRO_TRAIL);
            }
        }
    }

    // One reused options object for updateCarVisuals (a literal per car and frame would allocate).
    const visualOpts = { speed: 0, steer: 0, turn: 0, braking: false, night: 0, tilt: false, accel: null };
    let tunedParts = null;
    let tunedVersion = -1;
    const glowTargets = [];
    const nearestRanks = new Float64Array(16);
    const npcRanks = new Float64Array(FULL_REACH + 1);

    /**
     * Per frame: wheel spin, steering, body roll/pitch, brake lights, the beacon flash, NPC LOD by distance
     * (tier npcLodDist) and the splats (police glow; blob shadows and the headlight pool on tiers without them).
     */
    function updateVehicleVisuals(dt) {
        const player = state.player;
        const q = post.getQualityConfig();
        applyLook(playerCar, currentLook(state));
        const parts = playerCar.userData.parts;
        if (parts !== tunedParts || state.upgradeVersion !== tunedVersion || !parts.tuneState) {
            tunedParts = parts;
            tunedVersion = state.upgradeVersion ?? 0;
            applyTuning(playerCar, state.upgrades, state.unlocks.includes(NEON_UNLOCK));
        }
        // Permanent night: NPC beam decals, NPC headlights and the player's headlight are always fully on.
        setHeadlightBeamLevel(1);
        setNpcHeadlightLevel(1);
        const seconds = performance.now() / 1000;
        updateSirenMaterials(seconds);

        visualOpts.speed = player.speed;
        visualOpts.steer = state.lastTurnInput ?? 0;
        visualOpts.turn = state.lastTurnInput ?? 0;
        visualOpts.braking = Boolean(player.braking);
        visualOpts.night = 1;
        visualOpts.tilt = true;
        // Body pitch from the physics step's acceleration, not from per-frame speed deltas (0-step frames).
        visualOpts.accel = (player.speed - (player.prevSpeed ?? player.speed)) / PHYSICS_DT;
        updateCarVisuals(playerCar, dt, visualOpts);
        visualOpts.steer = 0;
        visualOpts.turn = 0;
        visualOpts.night = 0;
        visualOpts.tilt = false;
        visualOpts.accel = null;
        updateNitroFlame(dt);

        splats.setDensity(q.splatDensity ?? 1);
        splats.begin();
        const blobs = !(q.shadowMap > 0);
        if (blobs) pushBlobShadow(playerCar);
        if (!q.playerSpot) pushHeadlightPool();
        const lodDist = q.npcLodDist;
        rankNearestCars(q.maxFullNpc);
        for (let i = 0; i < traffic.length; i += 1) {
            const car = traffic[i];
            const reach = npcRanks[i] <= npcRanks[FULL_REACH] ? lodDist : 0;
            visualizeNpc(car.mesh, dt, car.speed ?? 0, car.speed < (car.naturalSpeed ?? 0) * 0.6, reach, blobs);
        }
        const racers = state.race?.racers;
        // A finished rival is parked at the finish: no wheel spin from its last cruise speed.
        if (racers) for (let i = 0; i < racers.length; i += 1) visualizeNpc(racers[i].mesh, dt, racers[i].finished ? 0 : racers[i].speed, false, lodDist, blobs);
        for (let i = 0; i < eventPickups.length; i += 1) {
            const event = eventPickups[i];
            if (event.kind === "convoy") visualizeNpc(event.mesh, dt, event.speed, false, lodDist, blobs);
        }
        const boss = systems.missions.mover();
        if (boss) visualizeNpc(boss.mesh, dt, boss.speed ?? 0, false, lodDist, blobs);
        for (let i = 0; i < police.length; i += 1) {
            const agent = police[i];
            const reach = npcRanks[traffic.length + i] <= npcRanks[FULL_REACH] ? lodDist : 0;
            visualizeNpc(agent.mesh, dt, agent.speed ?? 0, (agent.speed ?? 0) < 1.5, reach, blobs);
        }
        pushPoliceGlows(seconds);
        // Last: a full layer drops lamp pools before police glow.
        pushLampPools();
        splats.end();
    }

    /**
     * Ranks traffic, then police, by distance to the drawn player into npcRanks (a car already in full detail
     * counts as a bit nearer, so it does not flicker) and puts the rank of the `count`-th nearest at FULL_REACH:
     * only cars up to it may be drawn in full. No doubles pass through calls, so nothing is boxed per frame.
     */
    function rankNearestCars(count) {
        const total = Math.min(traffic.length + police.length, FULL_REACH);
        nearestRanks.fill(Infinity);
        for (let i = 0; i < total; i += 1) {
            const mesh = (i < traffic.length ? traffic[i] : police[i - traffic.length]).mesh;
            const dx = mesh.position.x - renderPose.x;
            const dz = mesh.position.z - renderPose.z;
            npcRanks[i] = Math.sqrt(dx * dx + dz * dz) - (mesh.userData.parts?.lod === "full" ? NPC_LOD_HYSTERESIS : 0);
            if (!(count > 0) || npcRanks[i] >= nearestRanks[count - 1]) continue;
            let at = count - 1;
            while (at > 0 && nearestRanks[at - 1] > npcRanks[i]) {
                nearestRanks[at] = nearestRanks[at - 1];
                at -= 1;
            }
            nearestRanks[at] = npcRanks[i];
        }
        npcRanks[FULL_REACH] = count > 0 ? nearestRanks[count - 1] : -Infinity;
    }

    /**
     * Splats outside a run (menu, garage, game over): police glow and the lamp pools, no NPC animation. On tiers
     * without a shadow map / headlight spot the standing cars keep their blob shadows and the headlight pool, as
     * in the run (the game-over screen shows the frozen last frame).
     */
    function updateIdleSplats() {
        const q = post.getQualityConfig();
        const seconds = performance.now() / 1000;
        splats.setDensity(q.splatDensity ?? 1);
        splats.begin();
        if (!(q.shadowMap > 0)) {
            pushBlobShadow(playerCar);
            pushIdleBlobs(traffic);
            pushIdleBlobs(police);
        }
        if (!q.playerSpot) pushHeadlightPool();
        pushPoliceGlows(seconds);
        pushLampPools();
        splats.end();
    }

    /** Blob shadows of standing NPC cars near the drawn player (idle screens; the run uses visualizeNpc). */
    function pushIdleBlobs(agents) {
        for (let i = 0; i < agents.length; i += 1) {
            const mesh = agents[i].mesh;
            const dx = mesh.position.x - renderPose.x;
            const dz = mesh.position.z - renderPose.z;
            if (dx * dx + dz * dz < BLOB_SHADOW_RADIUS * BLOB_SHADOW_RADIUS) pushBlobShadow(mesh);
        }
    }

    /**
     * The ground light of every standing street lamp within LAMP_POOL.radius of the drawn player (Phase 4a).
     * Positions and splat types come from a table built once (lampPools); splats.pushTable loops over it.
     */
    function pushLampPools() {
        splats.pushTable(lampPools.types, lampPools.xz, lampPools.lamps, renderPose.x, renderPose.z, LAMP_POOL_RADIUS_SQ, LAMP_POOL.size);
    }

    /** LOD switch, body animation and blob shadow of one NPC car; returns its distance to the drawn player. */
    function visualizeNpc(mesh, dt, speed, braking, lodDist, blobs) {
        const dx = mesh.position.x - renderPose.x;
        const dz = mesh.position.z - renderPose.z;
        const distance = Math.sqrt(dx * dx + dz * dz);
        const parts = mesh.userData.parts;
        if (parts) setCarLod(mesh, npcLodLevel(parts.lod, distance, lodDist));
        visualOpts.speed = speed;
        visualOpts.braking = braking;
        updateCarVisuals(mesh, dt, visualOpts);
        if (blobs && distance < BLOB_SHADOW_RADIUS) pushBlobShadow(mesh);
        return distance;
    }

    function pushBlobShadow(mesh) {
        const model = mesh.userData.model;
        if (!model) return;
        splats.push("blobShadow", mesh.position.x, mesh.position.z, mesh.rotation.y, model.width * 1.35, model.length * 1.2, 1);
    }

    /** Mobile has no headlight spot: a beam-shaped light pool ahead of the player instead. */
    function pushHeadlightPool() {
        const model = playerCar.userData.model;
        const rotation = playerCar.rotation.y;
        const length = 13;
        const ahead = model.length / 2 + length / 2 - 0.5;
        splats.push("headlight", playerCar.position.x + Math.sin(rotation) * ahead, playerCar.position.z + Math.cos(rotation) * ahead, rotation, 6.5, length, 1);
    }

    /** The glow of the same cops the siren follows (no unrevealed, leaving or patrolling ones), nearest first. */
    function pushPoliceGlows(seconds) {
        const count = pickSirenTargets(police, renderPose, glowTargets);
        for (let i = 0; i < count; i += 1) {
            const mesh = glowTargets[i].mesh;
            const dx = mesh.position.x - renderPose.x;
            const dz = mesh.position.z - renderPose.z;
            pushPoliceGlow(mesh, Math.sqrt(dx * dx + dz * dz), seconds);
        }
    }

    /** Red/blue ground glow under every revealed cop near the player, flashing with its beacon phase group. */
    function pushPoliceGlow(mesh, distance, seconds) {
        const parts = mesh.userData.parts;
        if (!parts?.revealed || distance > POLICE_GLOW_RADIUS) return;
        const phase = parts.siren?.phase ?? 0;
        const type = sirenRedLit(seconds, phase) ? "policeRed" : "policeBlue";
        splats.push(type, mesh.position.x, mesh.position.z, 0, 7.5, 7.5, 0.55 + 0.45 * sirenPulse(seconds, phase));
    }

    /** NPC skid marks within the tier radius (high 30 m, low 20 m, mobile none): hard-turning cops, shoved traffic. */
    function emitNpcSkids() {
        const radius = post.getQualityConfig().skids?.npcRadius ?? 0;
        if (radius <= 0) return;
        const radiusSq = radius * radius;
        const player = state.player;
        for (let i = 0; i < police.length; i += 1) {
            const agent = police[i];
            const speed = Math.abs(agent.speed ?? 0);
            if (speed < NPC_SKID_MIN_SPEED || distanceSq(player.x, player.z, agent.x, agent.z) > radiusSq) continue;
            const lateral = (Math.abs(wrapAngle(agent.rotation - (agent.prevRot ?? agent.rotation))) / PHYSICS_DT) * speed;
            if (lateral > NPC_SKID_LATERAL) addNpcSkid(agent, agent.mesh.userData.model);
        }
        for (let i = 0; i < traffic.length; i += 1) {
            const car = traffic[i];
            if (Math.abs(car.pushVx) + Math.abs(car.pushVz) < NPC_SKID_PUSH_SPEED) continue;
            if (distanceSq(player.x, player.z, car.x, car.z) > radiusSq) continue;
            addNpcSkid(car, car.model);
        }
    }

    function addNpcSkid(body, model) {
        const back = (model?.length ?? 4.2) * 0.38;
        effects.addSkid(body.x - Math.sin(body.rotation) * back, body.z - Math.cos(body.rotation) * back, body.rotation, (model?.width ?? 1.9) * 0.45, 0.24, body);
    }

    return { updateVehicleVisuals, updateIdleSplats, emitNpcSkids };
}
