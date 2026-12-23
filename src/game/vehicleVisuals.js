import { noseZ } from "../vehicleParts.js";
import * as THREE from "three";
import { PHYSICS_DT } from "../core/loop.js";
import { inRun } from "../core/screens.js";
import { markShared } from "../effects.js";
import { pickSirenTargets } from "../ai/policeRoles.js";
import { NPC_LOD_HYSTERESIS, npcLodLevel } from "../render/quality.js";
import { createLightTrails } from "../render/lightTrails.js";
import { registerSplatType, splatType } from "../render/splats.js";
import { currentLook } from "../state.js";
import { distanceSq, wrapAngle } from "../util/math.js";
import {
    applyLook, applyTuning, setCarLod, setHeadlightBeamLevel, setNpcHeadlightLevel,
    sirenPulse, sirenRedLit, updateCarVisuals, updateSirenMaterials,
} from "../vehicles.js";
import { LAMP_POOL } from "../world/props.js";
import { random } from "../core/rng.js";

export const NEON_UNLOCK = "Kosmetik Unterboden-Neon";
// Splats (src/render/splats.js): police glow and blob shadows within these radii of the player (m).
const POLICE_GLOW_RADIUS = 45;
const BLOB_SHADOW_RADIUS = 48;
// Cars the NPC detail ranking can hold (traffic and police); the slot after them carries the threshold.
const FULL_REACH = 64;
// Phase 8 decals: shop windows and neon streaks near the player, streaks of car lights only closer (m).
const SHOP_RADIUS_SQ = 60 * 60;
const STREAK_RADIUS_SQ = 55 * 55;
const CAR_STREAK_RADIUS = 40;
const REFLECTED_CAR_RADIUS = 90;
// Rain ripples tile the ground around the player in squares of this size (m).
const RAIN_SPAN = 44;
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

/** The lamps' reflection streak types (one per tint, group lampReflection), in the order of the lamp table. */
function createLampStreakTypes(lamps) {
    return lamps.map((lamp) => {
        const id = `lampStreak:${lamp.color}`;
        if (!splatType(id)) registerSplatType(id, { layer: "add", shape: "streak", color: lamp.color, intensity: 0.5, group: "lampReflection" });
        return id;
    });
}

/** Per-frame looks of the cars: wheels, body, beacons, NPC LOD, nitro flame, ground splats and skid marks. */
export function createVehicleVisuals(ctx) {
    const { world, state, effects, splats, post, playerCar, renderPose, systems, camera } = ctx;
    const { traffic, police, eventPickups } = ctx.entities;
    const lampPools = createLampPoolTable(world.lamps ?? []);
    const lampStreaks = createLampStreakTypes(lampPools.lamps);
    // The reflection pass keeps the city's emitters; only the high tier ever renders them.
    if (world.reflection) post.getReflection?.()?.setSource(world.reflection);
    let reflectionSource = null;
    // This frame: the planar reflection to fill (high and wet) and the strength of the splat streaks (else).
    let mirror = null;
    let streakWet = 0;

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

    // Light trails behind the tail lights (one draw for the player and the nearest cops).
    const lightTrails = createLightTrails(ctx.scene);
    const trailFrame = { player: playerCar, speed: 0, nitro: false, braking: false, police, cops: 0, reduced: false };

    function updateLightTrails(dt, q) {
        if (!inRun(state.screen)) return lightTrails.clear();
        trailFrame.speed = state.player.speed;
        trailFrame.nitro = Boolean(state.player.nitroActive);
        trailFrame.braking = Boolean(state.player.braking);
        trailFrame.cops = q.trailCops ?? 0;
        trailFrame.reduced = Boolean(state.settings?.reducedMotion);
        lightTrails.update(dt, trailFrame);
    }

    function updateNitroFlame(dt) {
        const { exhaustL, exhaustR } = playerCar.userData.parts.anchors;
        const on = Boolean(state.player.nitroActive) && inRun(state.screen);
        const flicker = 0.75 + random() * 0.5;
        for (let i = 0; i < flames.length; i += 1) {
            const flame = flames[i];
            flame.visible = on;
            if (!on) continue;
            const pipe = flame.userData.side < 0 ? exhaustL : exhaustR;
            flame.position.set(pipe[0], pipe[1], pipe[2] - 0.45 * flicker);
            flame.scale.set(1, 1, 1.4 * flicker);
            flame.rotation.y = Math.PI;
        }
        if (on) {
            trailTimer -= dt;
            if (trailTimer <= 0) {
                trailTimer = 0.035;
                const p = state.player;
                // Just behind the pipes of this car (their z is negative).
                const back = 0.3 - exhaustL[2];
                effects.spawnSmoke(p.x - Math.sin(p.rotation) * back, p.z - Math.cos(p.rotation) * back, NITRO_TRAIL);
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
        // Permanent night: NPC headlights and the player's headlight are always fully on. The NPC road light is a
        // splat cone (Phase 8), so the per-car beam decals of the models stay off.
        setHeadlightBeamLevel(0);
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
        updateLightTrails(dt, q);

        beginSplats(q);
        const blobs = !(q.shadowMap > 0);
        if (blobs) pushBlobShadow(playerCar);
        if (!q.playerSpot) pushHeadlightPool();
        else splats.pushAhead("headlightCone", playerCar, 7, 16);
        lightCar(playerCar, 0, 0);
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
        finishSplats(q, seconds, dt);
    }

    /** Opens the frame's splats and decides how the wet road reflects: the planar pass or splat streaks. */
    function beginSplats(q) {
        splats.setDensity(q.splatDensity ?? 1);
        splats.begin();
        const wet = state.weather?.wetness ?? 0;
        const reflection = q.reflection > 0 ? post.getReflection?.() ?? null : null;
        if (reflection && reflection !== reflectionSource && world.reflection) {
            reflection.setSource(world.reflection);
            reflectionSource = reflection;
        }
        mirror = reflection && wet > 0 ? reflection : null;
        mirror?.begin();
        streakWet = q.reflection > 0 || !(wet > 0.01) ? 0 : wet;
    }

    /**
     * The splats after the cars, in priority order (police glow is reserved anyway, render/splats.js): police,
     * lamp pools, reflection streaks under lamps and signs, police flashes, shop windows, rain ripples.
     */
    function finishSplats(q, seconds, dt = 0) {
        // Both are empty outside a run.
        systems.targetGuide.draw(dt, seconds);
        systems.sightCones.draw();
        const steady = Boolean(state.settings?.reducedMotion);
        const count = pickSirenTargets(police, renderPose, glowTargets);
        for (let i = 0; i < count; i += 1) pushPoliceGlow(glowTargets[i].mesh, seconds, steady);
        pushLampPools();
        if (streakWet > 0) {
            splats.pushStreaks(lampStreaks, lampPools.xz, lampPools.lamps, renderPose.x, renderPose.z, STREAK_RADIUS_SQ, camera.position.x, camera.position.z, 1.5, 7, streakWet);
            const neon = world.neonStreaks;
            if (neon) splats.pushStreaks(neon.types, neon.xz, null, renderPose.x, renderPose.z, STREAK_RADIUS_SQ, camera.position.x, camera.position.z, 2.2, 6, streakWet);
        }
        if (!steady) for (let i = 0; i < count; i += 1) pushPoliceFlash(glowTargets[i].mesh, seconds);
        const shops = world.shopGlows;
        if (shops) splats.pushDecals(shops.types, shops.rows, renderPose.x, renderPose.z, SHOP_RADIUS_SQ);
        const mode = state.weather?.mode;
        if (!steady && q.rainRings > 0 && (mode === "rain" || mode === "storm")) {
            splats.pushRainRings(q.rainRings, seconds, renderPose.x, renderPose.z, RAIN_SPAN, state.weather.wetness ?? 1);
        }
        mirror?.end(renderPose.x, renderPose.z);
        mirror = null;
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
        lightTrails.clear();
        // As in the run: the NPC road light is the splat cone, not the models' beam decals.
        setHeadlightBeamLevel(0);
        beginSplats(q);
        lightCar(playerCar, 0, 0);
        if (mirror || streakWet > 0) {
            for (let i = 0; i < traffic.length; i += 1) lightIdleCar(traffic[i].mesh, 0);
            for (let i = 0; i < police.length; i += 1) lightIdleCar(police[i].mesh, beaconOf(police[i].mesh, seconds));
        }
        if (!(q.shadowMap > 0)) {
            pushBlobShadow(playerCar);
            pushIdleBlobs(traffic);
            pushIdleBlobs(police);
        }
        if (!q.playerSpot) pushHeadlightPool();
        else {
            pushIdleCones(traffic, q.npcLodDist);
            pushIdleCones(police, q.npcLodDist);
        }
        finishSplats(q, seconds);
    }

    function lightIdleCar(mesh, beacon) {
        const dx = mesh.position.x - renderPose.x;
        const dz = mesh.position.z - renderPose.z;
        lightCar(mesh, Math.sqrt(dx * dx + dz * dz), beacon);
    }

    /** 0 = no lit beacon, 1 = red, 2 = blue (steady per phase group with reduced motion). */
    function beaconOf(mesh, seconds) {
        const parts = mesh.userData.parts;
        if (!parts?.revealed || !parts.siren) return 0;
        const phase = parts.siren.phase ?? 0;
        if (state.settings?.reducedMotion) return phase % 2 === 0 ? 1 : 2;
        return sirenRedLit(seconds, phase) ? 1 : 2;
    }

    /**
     * The car's lights on the wet road: boxes in the planar reflection, or a streak towards the camera (head or
     * siren colour in front, tail behind) on the tiers without it.
     */
    function lightCar(mesh, distance, beacon) {
        if (mirror) {
            if (distance < REFLECTED_CAR_RADIUS) mirror.addCar(mesh, beacon);
            return;
        }
        const model = mesh.userData.model;
        if (!(streakWet > 0) || distance > CAR_STREAK_RADIUS || !model) return;
        const s = Math.sin(mesh.rotation.y) * model.length * 0.5;
        const c = Math.cos(mesh.rotation.y) * model.length * 0.5;
        const head = beacon === 1 ? "sirenStreakRed" : beacon === 2 ? "sirenStreakBlue" : "headStreak";
        pushStreak(head, mesh.position.x + s, mesh.position.z + c, 6);
        pushStreak("tailStreak", mesh.position.x - s, mesh.position.z - c, 4.5);
    }

    function pushStreak(type, x, z, length) {
        const yaw = Math.atan2(camera.position.x - x, camera.position.z - z);
        splats.push(type, x + Math.sin(yaw) * length * 0.5, z + Math.cos(yaw) * length * 0.5, yaw, 1.7, length, streakWet);
    }

    /** Road light of the near, fully drawn standing cars (idle screens; the run uses visualizeNpc). */
    function pushIdleCones(agents, radius) {
        for (let i = 0; i < agents.length; i += 1) {
            const mesh = agents[i].mesh;
            if (!mesh.visible || mesh.userData.parts?.lod !== "full") continue;
            const dx = mesh.position.x - renderPose.x;
            const dz = mesh.position.z - renderPose.z;
            if (dx * dx + dz * dz < radius * radius) splats.pushAhead("npcCone", mesh, 3.4, 8);
        }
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
        // Desktop (with the headlight spot): the near, fully drawn cars light the road ahead.
        if (parts?.lod === "full" && post.getQualityConfig().playerSpot) splats.pushAhead("npcCone", mesh, 3.4, 8);
        if (mirror || streakWet > 0) lightCar(mesh, distance, beaconOf(mesh, performance.now() / 1000));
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
        const ahead = noseZ(playerCar.userData.parts.anchors) + length / 2 - 0.5;
        splats.push("headlight", playerCar.position.x + Math.sin(rotation) * ahead, playerCar.position.z + Math.cos(rotation) * ahead, rotation, 6.5, length, 1);
    }

    /**
     * Red/blue ground glow under every revealed cop near the player (the same cops the siren follows), flashing
     * with its beacon phase group; steady in one colour with reduced motion.
     */
    function pushPoliceGlow(mesh, seconds, steady) {
        const parts = mesh.userData.parts;
        if (!parts?.revealed) return;
        const dx = mesh.position.x - renderPose.x;
        const dz = mesh.position.z - renderPose.z;
        if (dx * dx + dz * dz > POLICE_GLOW_RADIUS * POLICE_GLOW_RADIUS) return;
        const phase = parts.siren?.phase ?? 0;
        const red = steady ? phase % 2 === 0 : sirenRedLit(seconds, phase);
        splats.push(red ? "policeRed" : "policeBlue", mesh.position.x, mesh.position.z, 0, 7.5, 7.5, steady ? 0.7 : 0.55 + 0.45 * sirenPulse(seconds, phase));
    }

    /** A short double strobe on top of the glow, at the roof bar: two flashes, then dark. */
    function pushPoliceFlash(mesh, seconds) {
        const parts = mesh.userData.parts;
        if (!parts?.revealed) return;
        const dx = mesh.position.x - renderPose.x;
        const dz = mesh.position.z - renderPose.z;
        if (dx * dx + dz * dz > POLICE_GLOW_RADIUS * POLICE_GLOW_RADIUS) return;
        const phase = parts.siren?.phase ?? 0;
        const beat = (seconds * 2.3 + phase * 0.5) % 1;
        if (!(beat < 0.1 || (beat > 0.2 && beat < 0.3))) return;
        splats.push(sirenRedLit(seconds, phase) ? "policeFlashRed" : "policeFlashBlue", mesh.position.x, mesh.position.z, 0, 3.6, 3.6, 1);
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

    return { updateVehicleVisuals, updateIdleSplats, emitNpcSkids, lightTrails };
}
