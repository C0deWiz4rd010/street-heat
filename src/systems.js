import * as THREE from "three";
import { ACHIEVEMENTS, CONFIG, CAR_MODELS, CONTRACTS, DISTRICTS, HEAT_TIERS, canonicalDistrictId, districtById, PICKUP_TYPES, REPUTATION_GAINS, UPGRADES, WEATHER_MODES, WORLD_EVENTS } from "./config.js";
import { clamp, distanceSq, axisYaw, wrapAngle } from "./util/math.js";
import { maxHealth, nitroCapacity } from "./economy.js";
import { registerCombo, tickCombo } from "./scoring.js";
import { carRequirement, reputationTier } from "./progression.js";
import { applySpeedFactor, cancelNormalVelocity } from "./physics/vehicle.js";
import { createCameraSystem } from "./systems/camera.js";
import { createMissionSystem } from "./systems/missions.js";
import { createPlayerSystem } from "./systems/player.js";
import { createPoliceSystem } from "./systems/police.js";
import { createTrafficSystem } from "./systems/traffic.js";
import { createRaceSystem } from "./systems/race.js";
import { createTagSystem } from "./systems/tags.js";
import { createWeatherSystem } from "./systems/weather.js";
import { advanceNight, resetNight } from "./systems/night.js";
import { buildRoadGraph } from "./ai/police.js";
import { HELI_LIGHT_RADIUS, activateHelicopter, blindHelicopter, resetHelicopter, stepHelicopter } from "./ai/helicopter.js";
import { pickSirenTargets } from "./ai/policeRoles.js";
import { clearProfile, createDefaultProfile, saveProfile } from "./save.js";
import { hideGameOver, renderHud } from "./ui.js";
import { domCounter } from "./ui/dom.js";
import { createEffects, disposeObject, markShared } from "./effects.js";
import { LOOK_GROUPS, isUnlocked } from "./data/looks.js";
import { applyProfile, currentLook, profileFromState } from "./state.js";
import {
    applyLook, applyTuning, createCar, createMaterial, replaceCarModel, setCarLod, setHeadlightBeamLevel, setNpcHeadlightLevel,
    sirenPulse, sirenRedLit, updateCarVisuals, updateSirenMaterials,
} from "./vehicles.js";
import { createSplats } from "./render/splats.js";
import { createPickupMeshes } from "./systems/pickupMeshes.js";
import { LAMP_POOL } from "./world/props.js";
import { NPC_LOD_HYSTERESIS, markSmallCaster, npcLodLevel } from "./render/quality.js";
import { buildingsNear, obstaclesNear } from "./world/collision.js";
import { coverAt, insideBuilding, nearestStreet, snapToRoad } from "./world/spatial.js";
import { createViewFrustum } from "./util/frustum.js";
import { districtBounds, districtIdAt } from "./world/cityGen.js";
import { harborWaterAt, roadSurfaceAt } from "./world/heights.js";
import { nudgePlayer, obbsNear } from "./world/collision.js";
import { profiler } from "./core/profiler.js";
import { currentSeed, skipRandom, withPrivateRandom } from "./core/rng.js";
import { PHYSICS_DT, applyPose, createFixedLoop, createFrameTrace, interpolatePose, savePose } from "./core/loop.js";
import { setFadeOpacity } from "./render/materials.js";
import { createOcclusion } from "./world/occlusion.js";

const PROFILE_FLUSH_MS = 2000;
const NEON_UNLOCK = "Kosmetik Unterboden-Neon";
// Splats (src/render/splats.js): police glow and blob shadows within these radii of the player (m).
const POLICE_GLOW_RADIUS = 45;
// Until Phase 4a every pickup built its own mesh and material: two three.js uuids, 8 Math.random draws. A spawn
// still skips them, so a seeded run (tests, ?bench) plays the scenario the Phase 3 baseline was measured with
// (like LEGACY_WORLD_DRAWS in world/build.js; Phase 4b's new city may drop both).
const PICKUP_LEGACY_DRAWS = 8;
const PICKUP_MESH_SEED = 0x91c4;
const BLOB_SHADOW_RADIUS = 48;
// Escape cover: within this squared distance (7.2 m) of a crane or a dock container stack.
const CRANE_COVER_RADIUS_SQ = 7.2 * 7.2;
// A roadblock at least this far (m) may stand in view.
const ROADBLOCK_MIN_DISTANCE = 55;
// Roadblocks (HAZ-1): searched from here on along the travel direction, off screen if possible.
const ROADBLOCK_OFFSCREEN_DISTANCE = 30;
const ROADBLOCK_SEARCH_MAX = 140;
const ROADBLOCK_SEARCH_STEP = 6;
const ROADBLOCK_VIEW_RADIUS = 4;
// Off the road's middle by this much, so one side stays passable.
const ROADBLOCK_SIDE_OFFSET = 1.6;
// Hit box of a barrier: half depth (along the road) and half span (across), both widened by the car.
const ROADBLOCK_HALF_DEPTH = 1;
const ROADBLOCK_HALF_SPAN = 4.7;
const ROADBLOCK_BUILD_SECONDS = 0.6;
const ROADBLOCK_MIN_SCALE = 0.05;
// Spike strips (HAZ-1).
const SPIKE_WARN = 2.4;
const SPIKE_WARN_OPACITY = 0.42;
const SPIKE_MIN_AHEAD = 30;
const SPIKE_MAX_AHEAD = 70;
const SPIKE_NODE_REACH = 12;
const SPIKE_LINE_WIDTH = 7;
const SPIKE_ARM_DISTANCE = 8;
const HELI_HEIGHT = 17;
const HELI_MESH_SEED = 0x4e11;
// The helicopter's former built-in cone (geometry, material, mesh: three uuids) drew this many random numbers.
const HELI_LEGACY_DRAWS = 12;
const HELI_DISC_HEIGHT = 0.3;
// A ground sighting this far (m) from the helicopter's own moves a lost helicopter's search there.
const HELI_RELOCATE_DISTANCE = 8;
// Roadblock meshes kept for reuse (PERF-R13); more than this many at once get their own and leave the scene.
const ROADBLOCK_POOL = 4;
const ROADBLOCK_PREWARM_SEED = 0x7c0c;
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
// Ride heights of the car meshes (the sim is 2D; syncVisuals puts the meshes at these heights).
const RIDE_HEIGHT = { player: 0.38, traffic: 0.35, police: 0.37, racer: 0.37, boss: 0.38 };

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

export function createGameRuntime({ scene, camera, renderer, world, ui, state, sharedMaterials, audio, lights, post, keepRunningHidden = false }) {
    const pickups = [];
    const police = [];
    const traffic = [];
    const roadblocks = [];
    const hazards = [];
    const eventPickups = [];
    const effects = createEffects(scene);
    // Ground decals: police glow (all tiers), blob shadows and the headlight pool (tiers without shadows/spot).
    const splats = createSplats(scene);
    const helicopter = createHelicopterMesh();
    // On a private random stream (object uuids draw from Math.random), so seeded runs stay the measured ones.
    const heliLight = withPrivateRandom(HELI_MESH_SEED, createHeliLight);
    // What the HUD draws on the minimap (stable array references, built once).
    const hudView = { world, traffic, police, roadblocks, eventPickups, hazards, helicopter };
    const pickupGeo = new THREE.OctahedronGeometry(0.55, 0);
    const eventGeo = new THREE.DodecahedronGeometry(0.85, 0);
    const hazardGeo = new THREE.BoxGeometry(4.8, 0.08, 0.7);
    markShared(pickupGeo, eventGeo, hazardGeo);
    // One InstancedMesh per pickup type; the poses are written once per frame (presentFrame). Built on a private
    // random stream, so the seeded game stream stays the one Phase 3 was measured with.
    const pickupMeshes = withPrivateRandom(PICKUP_MESH_SEED, () => createPickupMeshes(scene, { types: PICKUP_TYPES, geometry: pickupGeo, quality: post.getQualityConfig() }));
    const lampPools = createLampPoolTable(world.lamps ?? []);
    // The police and racer graph: the generated city's crossings, T-junctions and the diagonal (world/cityGen.js).
    const roadGraph = buildRoadGraph(world.city);
    const crashLog = [];
    const cameraSystem = createCameraSystem({ state, camera, post, police });
    // Buildings between the camera and the car dither away (CAM-3).
    const occlusion = createOcclusion(world);
    // Scratch options for occlusion.update, so the per-frame call allocates nothing.
    const occlusionOptions = { active: false, instant: false };
    const weatherFx = createWeatherSystem({ state, scene, renderer, lights, post, audio, world, effects });
    const debugClock = { frames: 0, timer: 0 };
    const freeRoadblocks = [];
    let roadblockParts = null;
    let scannerCharge = 0;
    let activeScannerZoneId = null;
    let profileDirty = false;
    let savingDisabled = false;
    let lastProfileFlush = 0;
    window.addEventListener("pagehide", () => flushProfile());
    document.addEventListener("visibilitychange", () => setHidden(document.hidden));
    const playerCar = createCar(CAR_MODELS[state.playerModelIndex], sharedMaterials, { headlightSpot: true });
    playerCar.position.set(0, 0.38, 0);
    scene.add(playerCar);
    scene.add(helicopter);
    scene.add(heliLight);
    helicopter.visible = false;
    heliLight.visible = false;
    // Fixed 60 Hz steps with render interpolation (src/core/loop.js). state.renderPose is the player's drawn
    // pose, shared by the camera, the audio listener and the shadow follow.
    const loop = createFixedLoop({ step: stepPhysics, savePrev: savePrevPoses });
    const frameTrace = createFrameTrace(120);
    const poseScratch = { x: 0, z: 0, rotation: 0 };
    const renderPose = state.renderPose ?? (state.renderPose = { x: 0, z: 0, rotation: 0 });

    function reset(options = {}) {
        state.score = 0;
        state.running = true;
        state.paused = Boolean(options.showMenu);
        state.screen = options.showMenu ? "menu" : "playing";
        // Run start: the central boulevard crossing (world/anchors.js playerSpawn).
        const spawn = world.anchors.playerSpawn;
        state.player.x = spawn.x;
        state.player.z = spawn.z;
        state.player.rotation = spawn.rotation;
        state.player.speed = 0;
        state.player.vx = 0;
        state.player.vz = 0;
        state.player.speedMag = 0;
        state.player.health = getMaxHealth();
        state.player.nitro = 24;
        state.player.drift = 0;
        state.player.driftSessionScore = 0;
        state.player.driftActive = false;
        state.player.gripBlend = 0;
        state.player.yawRate = 0;
        state.player.slipAngle = 0;
        state.player.wallHitCooldown = 0;
        state.player.analogSteer = 0;
        state.player.inShortcut = false;
        state.player.lastChanceUsed = false;
        state.player.regenCooldown = 0;
        state.popup = { text: "", timer: 0, type: "normal" };
        state.nearMiss = { count: 0, timer: 0, streak: 0, streakTimer: 0 };
        state.nearestPoliceDistance = Infinity;
        state.nearestPoliceClosing = 0;
        state.nearestPoliceId = null;
        state.provoke = { cooldown: 0, active: 0, fxTimer: 0 };
        state.cleanEscape = { elapsed: 0, active: false, crashes: 0 };
        state.policeAssignmentTimer = 0;
        state.miniPursuitTimer = 0;
        state.wallSlide = 0;
        state.wanted.level = 0;
        state.wanted.status = "CLEAR";
        state.wanted.decay = 0;
        state.wanted.emp = 0;
        state.combo.chain = 0;
        state.combo.multiplier = 1;
        state.combo.timer = 0;
        state.combo.driftBank = 0;
        state.combo.driftScore = 0;
        state.stats.pickups = 0;
        state.stats.missions = 0;
        state.stats.missionsLowHeat = 0;
        state.stats.roadblocks = 0;
        state.stats.closeCalls = 0;
        state.stats.highHeatCloseCalls = 0;
        state.stats.propsDestroyed = 0;
        state.stats.events = 0;
        state.stats.driftScore = 0;
        state.stats.cashEarned = 0;
        state.stats.newRecord = false;
        state.stats.unlocked = [];
        state.stats.breakdown = { drift: 0, nearMiss: 0, pickups: 0, props: 0, missions: 0, events: 0, escape: 0, other: 0 };
        state.stats.tagsRun = 0;
        // An unclaimed contract carries its progress into the next run (and across reloads).
        const previousContract = CONTRACTS.find((item) => item.id === state.contract.id);
        const stillValid = previousContract && !state.contract.claimed && isContractAvailable(previousContract);
        if (stillValid) {
            state.contract.base = state.contract.progress;
        } else {
            const pool = CONTRACTS.filter(isContractAvailable);
            state.contract.id = pool[Math.floor(Math.random() * pool.length)].id;
            state.contract.base = 0;
            state.contract.progress = 0;
            state.contract.claimed = false;
        }
        state.contract.completed = false;
        raceSystem.end(true);
        resetHelicopter(state.helicopter);
        helicopter.visible = false;
        heliLight.visible = false;
        state.garageCooldown = 0;
        state.safehouseCooldown = 0;
        state.safehouseBribeCooldown = 0;
        state.atGarage = false;
        state.roadblockCooldown = 0;
        state.actionPrompt = "";
        state.cameraShake = 0;
        state.worldEvent.active = false;
        state.worldEvent.label = "Ruhige Straßen";
        state.worldEvent.timer = 14;
        state.worldEvent.x = 0;
        state.worldEvent.z = 0;
        state.weather.mode = "clear";
        state.weather.label = WEATHER_MODES.clear.label;
        state.weather.timer = 28;
        state.weather.intensity = 0;
        resetNight(state.time);
        currentLook(state);
        state.district = getDistrictAt(spawn.x, spawn.z);
        scannerCharge = 0;
        activeScannerZoneId = null;
        setStatus(options.showMenu ? "Wähle einen Run oder prüfe die Garage." : "Direkt im Spiel. Fahre los.", 2.8);
        hideGameOver(ui);
        missionSystem.clearBoss();

        replaceCarModel(playerCar, CAR_MODELS[state.playerModelIndex], sharedMaterials);
        playerCar.position.set(spawn.x, RIDE_HEIGHT.player, spawn.z);
        playerCar.rotation.y = spawn.rotation;
        snapPlayerPose();
        loop.reset();
        frameTrace.reset();
        cameraSystem.snap();
        occlusion.reset();

        pickups.length = 0;
        policeSystem.reset();
        clearEntities(traffic);
        clearEntities(roadblocks);
        clearEntities(hazards);
        clearEntities(eventPickups);
        effects.clear();
        // Every prop destroyed in the last run stands again (BUG-RESET1).
        world.restoreObstacles?.();

        missionSystem.start();
        for (let index = 0; index < CONFIG.pickups.startCount; index += 1) spawnPickup();
        for (let index = 0; index < CONFIG.traffic.startCount; index += 1) trafficSystem.spawn();
        weatherFx.apply();
        persistProfile();
        renderHud(ui, state, hudView);
    }

    function stepPhysics(dt, input) {
        profiler.begin("physics");
        // Prompts are rebuilt every step by whoever owns the spot (boss mission, hand-in, garage, safehouse).
        state.actionPrompt = "";
        updateCombo(dt);
        if (state.popup?.timer > 0) state.popup.timer = Math.max(0, state.popup.timer - dt);
        if (state.nearMiss?.streakTimer > 0) {
            state.nearMiss.streakTimer -= dt;
            if (state.nearMiss.streakTimer <= 0) state.nearMiss.streak = 0;
        }
        // Phase 6.1: Provoke timers
        if (state.provoke) {
            state.provoke.cooldown = Math.max(0, state.provoke.cooldown - dt);
            state.provoke.active = Math.max(0, state.provoke.active - dt);
            state.provoke.fxTimer = Math.max(0, state.provoke.fxTimer - dt);
        }
        // Phase 6.2: Clean-Escape tracking (Heat 4+ -> 0 without crash in 60s = $500)
        if (state.cleanEscape) {
            if (!state.cleanEscape.active && state.wanted.level >= 4) {
                state.cleanEscape.active = true;
                state.cleanEscape.elapsed = 0;
                state.cleanEscape.crashes = 0;
            } else if (state.cleanEscape.active) {
                state.cleanEscape.elapsed += dt;
                const elapsed = state.cleanEscape.elapsed;
                if (state.wanted.level === 0 && state.cleanEscape.crashes === 0 && elapsed < 60) {
                    addCash(500);
                    addScore(700, true, "escape");
                    spawnPopup("CLEAN ESCAPE +$500", "bounty");
                    setStatus("Saubere Flucht: Heat 4 -> 0 ohne Crash. +$500.", 2.6);
                    state.cleanEscape.active = false;
                } else if (elapsed > 60 || state.cleanEscape.crashes > 0) {
                    state.cleanEscape.active = false;
                }
            }
        }
        // Phase 7.1: wall-slide signal decays for audio
        if (state.wallSlide) state.wallSlide = Math.max(0, state.wallSlide - dt * 2.5);
        profiler.end("physics");

        profiler.begin("ai");
        trafficSystem.update(dt);
        policeSystem.update(dt);
        emitNpcSkids();
        profiler.end("ai");
        profiler.begin("physics");
        playerSystem.update(dt, input);
        playerSystem.passiveRegen(dt);
        missionSystem.update(dt);
        updateDistrict();
        updateScannerZones(dt);
        updateTimeOfDay(dt);
        updateWeather(dt);
        updateWorldEvents(dt);
        raceSystem.update(dt);
        tagSystem.update(dt);
        updatePickups(dt);
        updateRoadblocks(dt);
        updateHazards(dt);
        updateHelicopter(dt);
        missionSystem.interact(input);
        updatePoiEffects(dt, input);
        profiler.end("physics");
    }

    /** prev = cur for everything that moves in the step and is drawn interpolated (called before each step). */
    function savePrevPoses() {
        savePose(state.player);
        state.player.prevSpeed = state.player.speed;
        // Indexed loops: for-of allocates an iterator result per element until the optimizing tier runs (PERF-2).
        for (let i = 0; i < traffic.length; i += 1) savePose(traffic[i]);
        for (let i = 0; i < police.length; i += 1) savePose(police[i]);
        const racers = state.race?.racers;
        if (racers) for (let i = 0; i < racers.length; i += 1) savePose(racers[i]);
        for (let i = 0; i < eventPickups.length; i += 1) if (eventPickups[i].kind === "convoy") savePose(eventPickups[i]);
        const boss = missionSystem.mover();
        if (boss) savePose(boss);
    }

    /** The player was placed (reset, bench pose): no lerp from the old spot, no fake acceleration. */
    function snapPlayerPose() {
        savePose(state.player);
        state.player.prevSpeed = state.player.speed;
        renderPose.x = state.player.x;
        renderPose.z = state.player.z;
        renderPose.rotation = state.player.rotation;
    }

    /**
     * Writes every moving car mesh from the pose between the last two steps (alpha 0..1), so motion is smooth
     * at any refresh rate (DRIVE-5, PERF-R1, FEEL-LOOP1). The steps themselves never touch these meshes.
     */
    function syncVisuals(alpha) {
        interpolatePose(state.player, alpha, renderPose);
        playerCar.position.set(renderPose.x, RIDE_HEIGHT.player, renderPose.z);
        playerCar.rotation.y = renderPose.rotation;
        for (let i = 0; i < traffic.length; i += 1) applyPose(traffic[i].mesh, traffic[i], alpha, RIDE_HEIGHT.traffic, poseScratch);
        for (let i = 0; i < police.length; i += 1) applyPose(police[i].mesh, police[i], alpha, RIDE_HEIGHT.police, poseScratch);
        const racers = state.race?.racers;
        if (racers) for (let i = 0; i < racers.length; i += 1) applyPose(racers[i].mesh, racers[i], alpha, RIDE_HEIGHT.racer, poseScratch);
        for (let i = 0; i < eventPickups.length; i += 1) {
            const event = eventPickups[i];
            if (event.kind === "convoy") applyPose(event.mesh, event, alpha, event.baseY, poseScratch);
        }
        const boss = missionSystem.mover();
        if (boss) applyPose(boss.mesh, boss, alpha, RIDE_HEIGHT.boss, poseScratch);
    }

    function update(realDt, input) {
        if (profileDirty && performance.now() - lastProfileFlush >= PROFILE_FLUSH_MS) flushProfile();
        if (state.statusTimer > 0) state.statusTimer = Math.max(0, state.statusTimer - realDt);
        if (input.consume("f3")) state.debug.enabled = !state.debug.enabled;
        if (input.consume("f4")) {
            // F4 cycles the saved choice (auto, high, low, mobile).
            const choice = post.cycleQuality();
            if (state.settings) state.settings.quality = choice;
            state.saveSettings?.();
            setStatus(`Grafik: ${post.getQualityLabel?.() ?? post.getQualityConfig().label}`, 1.6);
        }
        if (input.consume("g")) {
            if (garageKeysAllowed()) toggleGarage();
            else if (state.screen === "playing") setStatus("Garage nur am Garagen-Ring (E oder G).", 1.4);
        }
        if (input.consume("escape") && state.running && state.screen === "playing") {
            state.paused = !state.paused;
            setStatus(state.paused ? "Pause." : "Zurück auf der Straße.", 1.4);
        }
        if (input.consume("c")) {
            const order = Object.keys(CONFIG.camera.modes);
            const current = state.settings?.cameraMode ?? state.cameraMode ?? "normal";
            const nextMode = order[(order.indexOf(current) + 1) % order.length];
            state.cameraMode = nextMode;
            if (state.settings) state.settings.cameraMode = nextMode;
            state.saveSettings?.();
            setStatus(`Kamera: ${{ near: "Nah", normal: "Normal", far: "Weit" }[nextMode]}`, 1.4);
        }
        // P only toggles the in-run pause; menus, garage and game over keep their own flag (FLOW-P).
        if (input.consume("p") && state.running && state.screen === "playing") {
            state.paused = !state.paused;
            setStatus(state.paused ? "Pause." : "Zurück auf der Straße.", 1.4);
        }
        // Phase 6.1: Provoke key (Q) — handled outside physics step so it triggers once per real frame
        if (input.consume("q")) playerSystem.provoke();
        updateDebug(realDt);
        // Particle pools and skid capacity follow the tier (allocated once at the largest size).
        effects.configure(post.getQualityConfig());
        weatherFx.update(realDt);

        if (!state.running || state.paused || state.screen !== "playing") {
            // The accumulator keeps its leftover while paused, so resuming does not hop the meshes back.
            state.debug.stepsPerFrame = 0;
            profiler.begin("particles");
            updateParticles(realDt);
            effects.updateRain(realDt);
            profiler.end("particles");
            updateTimeOfDay(realDt, true);
            updateWeather(realDt, true);
            // Menu, garage and game over: the lamp pools still light the view and the standing cars keep their blob
            // shadows on tiers without a shadow map (a paused run keeps its frame).
            if (state.screen !== "playing") updateIdleSplats();
            cameraSystem.update(realDt);
            presentFrame(realDt);
            return;
        }

        const lastX = playerCar.position.x;
        const lastZ = playerCar.position.z;
        const steps = loop.advance(realDt, input);
        state.debug.stepsPerFrame = steps;
        syncVisuals(loop.alpha());
        frameTrace.record(steps, Math.hypot(playerCar.position.x - lastX, playerCar.position.z - lastZ), realDt);

        profiler.begin("particles");
        updateParticles(realDt);
        updateSkidMarks(realDt);
        // Rain drops fall once per frame; new drops still spawn in the fixed step (PERF-M2).
        effects.updateRain(realDt);
        profiler.end("particles");
        updateVehicleVisuals(realDt);
        cameraSystem.update(realDt);
        presentFrame(realDt);
    }

    /** Audio, HUD and the render submit, each measured, then the profiler frame is closed. */
    function presentFrame(realDt) {
        pickupMeshes.sync(pickups);
        updateOcclusion(realDt);
        // Paused in a run the picture is still: the pipeline stops submitting after 2 frames (GPU-M4).
        post.setStill?.(state.paused && state.screen === "playing");
        // The sky is only visible from the menu and garage orbit (GPU-R13).
        post.setSkyVisible?.(state.screen === "menu" || state.screen === "garage");
        profiler.begin("audio");
        audio?.update(state, realDt);
        profiler.end("audio");
        profiler.begin("hud");
        renderHud(ui, state, hudView, realDt);
        profiler.end("hud");
        // The nitro grade reads the player; the shadow focus follows the drawn (interpolated) pose.
        post.render(realDt, state.player, renderPose);
        profiler.frame();
        domCounter.frame();
    }

    /** Fades the buildings that hide the drawn car from the camera; off in menu and garage. */
    function updateOcclusion(dt) {
        occlusionOptions.active = state.screen !== "menu" && state.screen !== "garage";
        occlusionOptions.instant = Boolean(state.settings?.reducedMotion);
        occlusion.update(dt, camera.position, renderPose, occlusionOptions);
    }

    /**
     * Bench support: runs `steps` fixed physics steps without rendering (camera and car meshes follow),
     * so a pose can be reached quickly and then rendered once.
     */
    function simulate(steps, input) {
        for (let i = 0; i < steps; i += 1) {
            if (state.running && !state.paused && state.screen === "playing") {
                savePrevPoses();
                stepPhysics(PHYSICS_DT, input);
            }
            syncVisuals(1);
            updateParticles(PHYSICS_DT);
            updateSkidMarks(PHYSICS_DT);
            effects.updateRain(PHYSICS_DT);
            updateVehicleVisuals(PHYSICS_DT);
            cameraSystem.update(PHYSICS_DT);
            updateOcclusion(PHYSICS_DT);
        }
        pickupMeshes.sync(pickups);
    }

    /** Places the player (bench poses): position, heading, standing still. */
    function placePlayer(x, z, rotation) {
        const player = state.player;
        player.x = x;
        player.z = z;
        player.rotation = rotation;
        player.vx = 0;
        player.vz = 0;
        player.speed = 0;
        player.speedMag = 0;
        player.yawRate = 0;
        player.slipAngle = 0;
        player.wallHitCooldown = 0;
        playerCar.position.set(x, RIDE_HEIGHT.player, z);
        playerCar.rotation.y = rotation;
        snapPlayerPose();
        cameraSystem.cut();
        occlusion.reset();
    }

    /** Sets the heat level directly (bench scenes, tests). */
    function setHeat(level) {
        updateWanted(level);
    }

    /** Forces a weather mode and holds it for `hold` seconds (bench scenes, tests). */
    function setWeather(mode, hold = 600) {
        if (!WEATHER_MODES[mode]) return;
        state.weather.mode = mode;
        state.weather.label = WEATHER_MODES[mode].label;
        state.weather.timer = hold;
        state.weather.intensity = mode === "clear" ? 0 : 1;
        weatherFx.apply();
    }

    function entityCounts() {
        return {
            traffic: traffic.length,
            police: police.length,
            pickups: pickups.length,
            roadblocks: roadblocks.length,
            hazards: hazards.length,
            eventPickups: eventPickups.length,
        };
    }

    /** Everything the F3 panel shows, as plain JSON (window.__street.perf.snapshot()). */
    function perfSnapshot() {
        const info = renderer.info;
        const shadow = post.getShadowStats?.() ?? null;
        const shadowCalls = shadow?.calls ?? 0;
        const shadowTriangles = shadow?.triangles ?? 0;
        return {
            tier: post.getQuality?.() ?? null,
            renderScale: post.getRenderScale?.() ?? 1,
            seed: currentSeed(),
            fps: state.debug.fps,
            calls: { total: info.render.calls, main: info.render.calls - shadowCalls, shadow: shadowCalls },
            triangles: { total: info.render.triangles, main: info.render.triangles - shadowTriangles, shadow: shadowTriangles },
            programs: info.programs?.length ?? 0,
            geometries: info.memory?.geometries ?? 0,
            textures: info.memory?.textures ?? 0,
            systems: profiler.snapshot(),
            profiledFrames: profiler.frames,
            entities: entityCounts(),
            slipAngle: state.player.slipAngle ?? null,
            stepsPerFrame: frameTrace.summary(),
            // Real DOM writes per frame from src/ui/dom.js (mean / max over the last 120 frames).
            dom: domCounter.snapshot(),
        };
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

        if (!state.spawnsFrozen && pickups.length < CONFIG.pickups.maxCount && Math.random() < dt * CONFIG.pickups.respawnRate) spawnPickup();
    }

    function collectPickup(index) {
        const pickup = pickups[index];
        const info = PICKUP_TYPES[pickup.type];
        const district = getDistrictAt(pickup.x, pickup.z);
        const gained = addScore(info.score, false, "pickups");
        addCash(info.cash || 0);
        if (info.heal) {
            const healAmount = Math.round(info.heal * (district.healMultiplier ?? 1));
            state.player.health = Math.min(getMaxHealth(), state.player.health + healAmount);
        }
        if (info.nitro) state.player.nitro = Math.min(getNitroMax(), state.player.nitro + info.nitro);
        if (info.emp) triggerEmp(pickup.x, pickup.z);
        // Grabbing cash only attracts attention once the cops are already after you.
        if (info.wanted && !(info.wanted > 0 && state.wanted.level < 1)) updateWanted(state.wanted.level + info.wanted);
        state.stats.pickups += 1;
        state.lifetime.pickups += 1;
        refreshProgress();
        audio?.pickup(pickup.type);
        spawnParticle(pickup.x, pickup.z, info.color, 16);
        setStatus(`${info.label} aufgenommen. +${Math.round(gained)} Score.`, 1.5);
        pickups.splice(index, 1);

        if (state.mission.type === "pickup") {
            if (pickup.districtId === state.mission.districtId) {
                state.mission.progress += 1;
            } else {
                setStatus(`${info.label} gesichert, aber der Auftrag läuft in ${state.mission.districtName}.`, 1.2);
            }
            if (state.mission.progress >= state.mission.target) missionSystem.complete();
        }
    }

    // Scanner cores light up within this distance (m) of the zone edge.
    const SCANNER_CORE_REACH = 24;

    function updateScannerZones(dt) {
        if (!world.scannerZones?.length) return;
        let insideZone = null;
        for (let i = 0; i < world.scannerZones.length; i += 1) {
            const zone = world.scannerZones[i];
            zone.pulse += dt * 2;
            if (zone.ring?.material) zone.ring.material.opacity = 0.3 + Math.sin(zone.pulse) * 0.08;
            const d2 = distanceSq(state.player.x, state.player.z, zone.x, zone.z);
            if (zone.core?.material) {
                // The core glows only while the player is close; far away it fades to 0 and leaves the
                // render lists (GPU-R8). The ring keeps marking the zone.
                const near = d2 < (zone.radius + SCANNER_CORE_REACH) * (zone.radius + SCANNER_CORE_REACH) ? 1 : 0;
                zone.coreLevel += (near - zone.coreLevel) * Math.min(1, dt * 2.5);
                if (zone.coreLevel < 0.05) zone.coreLevel = near ? zone.coreLevel : 0;
                setFadeOpacity(zone.core.material, zone.coreLevel * (0.07 + Math.sin(zone.pulse * 1.2) * 0.02));
            }
            if (d2 < zone.radius * zone.radius) insideZone = zone;
        }

        if (!insideZone) {
            scannerCharge = Math.max(0, scannerCharge - dt * 0.4);
            activeScannerZoneId = null;
            return;
        }

        if (activeScannerZoneId !== insideZone.label) {
            activeScannerZoneId = insideZone.label;
            setStatus(`Scanner-Zone: ${insideZone.label}. Dispatch trackt dein Signal schneller.`, 1.9);
        }

        // Permanent night (Phase 3): phase is always "night", so the night value always applies (a balance change vs. the old day/night mean; Phase 6b retunes it).
        scannerCharge += dt * insideZone.heatBoost * (state.time.phase === "night" ? 0.34 : 0.24);
        if (scannerCharge >= 1) {
            scannerCharge = 0;
            updateWanted(Math.min(5, state.wanted.level + 1));
            spawnParticle(insideZone.x, insideZone.z, insideZone.color ?? "#63c8ff", 16);
            setStatus(`Scanner-Treffer: ${insideZone.label} hebt Heat an.`, 1.6);
        }
    }

    function updateRoadblocks(dt) {
        state.roadblockCooldown = Math.max(0, state.roadblockCooldown - dt);

        for (let index = roadblocks.length - 1; index >= 0; index -= 1) {
            const block = roadblocks[index];
            block.life -= dt;
            block.cooldown = Math.max(0, block.cooldown - dt);
            block.mesh.position.y = 0.12 + Math.sin(block.life * 5) * 0.015;
            // Builds up instead of popping in (HAZ-1).
            if (block.age < ROADBLOCK_BUILD_SECONDS) {
                block.age += dt;
                block.mesh.scale.y = Math.max(ROADBLOCK_MIN_SCALE, Math.min(1, block.age / ROADBLOCK_BUILD_SECONDS));
            }

            if (block.cooldown <= 0 && touchesRoadblock(block)) {
                block.cooldown = 1.4;
                playerSystem.damage(6 + Math.abs(state.player.speed) * 0.38, "hazard");
                applySpeedFactor(state.player, 0.32);
                state.cameraShake = Math.max(state.cameraShake, 0.55);
                state.stats.roadblocks += 1;
                crashFx(0.8, { x: block.x, z: block.z });
                spawnParticle(block.x, block.z, "#ff9c45", 26);
                setStatus("Roadblock getroffen. Raus aus der Linie.", 1.8);
            }

            if (block.life <= 0 || (state.wanted.level < 2 && !block.bossOwned)) {
                removeMesh(block.mesh);
                roadblocks.splice(index, 1);
            }
        }

        if (
            !state.spawnsFrozen &&
            state.wanted.level >= CONFIG.police.roadblockLevel &&
            roadblocks.length < CONFIG.police.roadblockMax &&
            state.roadblockCooldown <= 0
        ) {
            const placed = state.wanted.level >= 4 && Math.random() < 0.45 ? spawnSpikeStrip() : spawnRoadblock({ tactical: true });
            // Without a fair spot it tries again shortly.
            state.roadblockCooldown = placed ? Math.max(3.5, CONFIG.police.roadblockCooldown - state.wanted.level * 0.55) : 1;
        }
    }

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
                        removeMesh(hazard.mesh);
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
                    playerSystem.damage((hazard.damage ?? 2.2) + Math.abs(state.player.speed) * 0.1, "hazard");
                    applySpeedFactor(state.player, hazard.slowdown ?? 0.62);
                    spawnParticle(hazard.x, hazard.z, hazard.color ?? "#d9a06a", 10);
                    setStatus(hazard.message ?? "Trümmerfeld bremst dich aus.", 1.2);
                    if (hazard.consumeOnHit !== false) {
                        removeMesh(hazard.mesh);
                        hazards.splice(index, 1);
                    }
                } else if (hazard.type === "fallenLamp") {
                    const speed = Math.abs(state.player.speed);
                    pushOutOfHazard(hazard);
                    if (hitPersistentHazard(hazard, 3.5 + speed * 0.16, hazard.slowdown ?? 0.52)) {
                        state.cameraShake = Math.max(state.cameraShake, 0.22);
                        spawnParticle(hazard.x, hazard.z, hazard.color ?? "#ffe08a", 12);
                        setStatus("Gefallene Laterne blockiert die Spur.", 1.4);
                    }
                } else if (hazard.type === "closureBarrier") {
                    const speed = Math.abs(state.player.speed);
                    pushOutOfHazard(hazard);
                    if (hitPersistentHazard(hazard, 4 + speed * 0.2, 0.32)) {
                        state.cameraShake = Math.max(state.cameraShake, 0.28);
                        spawnParticle(hazard.x, hazard.z, "#ff9c45", 14);
                        setStatus("Sperrung blockiert die Route.", 1.4);
                    }
                } else {
                    playerSystem.damage(5 + Math.abs(state.player.speed) * 0.28, "hazard");
                    applySpeedFactor(state.player, 0.35);
                    state.player.nitro = Math.max(0, state.player.nitro - 22);
                    spawnParticle(hazard.x, hazard.z, "#f7fbff", 18);
                    audio?.tireBurst();
                    setStatus("Spike-Strip erwischt. Reifen verlieren Grip.", 1.8);
                    removeMesh(hazard.mesh);
                    hazards.splice(index, 1);
                }
                continue;
            }
            if (hazard.life <= 0) {
                removeMesh(hazard.mesh);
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
        playerSystem.damage(damage, "hazard");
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

    /** HELI-1: the light circle detects, the ground units hear of it, a long enough sweep over the car hurts. */
    function updateHelicopter(dt) {
        const heli = state.helicopter;
        const shouldBeActive = state.wanted.level >= 5 && state.running;
        helicopter.visible = shouldBeActive;
        heliLight.visible = shouldBeActive;
        if (!shouldBeActive) {
            if (heli.active) resetHelicopter(heli);
            return;
        }
        const player = state.player;
        if (!heli.active) activateHelicopter(heli, player);
        if (heli.mode === "lost") hearGroundUnits(heli);
        stepHelicopter(heli, dt, player, isInEscapeCover(player.x, player.z));
        helicopter.position.set(heli.x, HELI_HEIGHT, heli.z);
        helicopter.rotation.y = heli.heading;
        helicopter.userData.rotor.rotation.y += dt * 18;
        heliLight.userData.aim(heli);
        if (heli.detected) policeSystem.report(player);

        // Permanent night (Phase 3): phase is always "night", so the night value always applies (a balance change vs. the old day/night mean; Phase 6b retunes it).
        const searchlightPressure = state.time.phase === "night" ? 0.4 : 0.28;
        heli.pressure = clamp(heli.pressure + (heli.detected ? dt * searchlightPressure * getHeliCoverFactor() : -dt * 0.22), 0, 1);
        heli.cooldown = Math.max(0, heli.cooldown - dt);
        if (heli.pressure >= 1 && heli.cooldown <= 0) {
            heli.cooldown = 3.4;
            heli.pressure = 0.38;
            playerSystem.damage(9, "air");
            state.cameraShake = Math.max(state.cameraShake, 0.25);
            spawnParticle(player.x, player.z, "#f7fbff", 18);
            setStatus("Helikopter-Suchlicht: Deckung suchen oder EMP sammeln.", 1.8);
        }
    }

    /** A lost helicopter flies to where the ground units see the player now (HELI-1). */
    function hearGroundUnits(heli) {
        const seen = state.wanted.lastSeen;
        const movedX = seen.x - heli.seenX;
        const movedZ = seen.z - heli.seenZ;
        if (movedX * movedX + movedZ * movedZ < HELI_RELOCATE_DISTANCE * HELI_RELOCATE_DISTANCE) return;
        for (let i = 0; i < police.length; i += 1) {
            if (police[i].state !== "chase" || police[i].leaving) continue;
            heli.seenX = seen.x;
            heli.seenZ = seen.z;
            // The search circle starts over at the new sighting.
            heli.lostTime = 0;
            return;
        }
    }

    /**
     * True when the active mission owns the E key at this POI: a hand-in that is ready there.
     * (A failed mission retries with X anywhere, so it never claims E at a POI.)
     */
    function poiClaimedByMission(poi) {
        const mission = state.mission;
        if (mission.failed || !mission.turnInReady) return false;
        const target = missionSystem.currentTurnInTarget();
        return Boolean(target) && distanceSq(target.x, target.z, poi.x, poi.z) < 1;
    }

    // Runs after missionSystem.interact, so a mission hand-in at a POI gets E first (BUG-POI1).
    function updatePoiEffects(dt, input) {
        state.garageCooldown = Math.max(0, state.garageCooldown - dt);
        state.safehouseCooldown = Math.max(0, state.safehouseCooldown - dt);
        state.safehouseBribeCooldown = Math.max(0, (state.safehouseBribeCooldown ?? 0) - dt);

        const garage = getPoi("garage");
        const safehouse = getPoi("safehouse");
        const fuel = getPoi("fuel");
        const nearGarage = distanceTo(garage.x, garage.z) < CONFIG.map.poiRadius;
        const nearSafehouse = distanceTo(safehouse.x, safehouse.z) < CONFIG.map.poiRadius;
        const chased = state.wanted.status === "CHASE";
        state.atGarage = nearGarage;

        if (nearGarage && !poiClaimedByMission(garage)) {
            state.actionPrompt = "E Garage öffnen";
            if (input.consume("e")) openGarage();

            // No free repairs in the middle of a chase (GP-EXPL-GARAGE).
            const needsService = state.player.health < getMaxHealth() || state.player.nitro < getNitroMax() - 4;
            if (state.garageCooldown <= 0 && !chased && needsService) {
                state.mission.repairCount += 1;
                state.player.health = Math.min(getMaxHealth(), state.player.health + 18);
                state.player.nitro = Math.min(getNitroMax(), state.player.nitro + 20);
                state.garageCooldown = 3.5;
                setStatus("Garage: Reparatur und Nitro aufgefüllt.", 2);
            }
        }
        if (nearSafehouse && state.wanted.level > 0 && !poiClaimedByMission(safehouse)) {
            updateSafehouse(input, chased);
        }
        if (distanceTo(fuel.x, fuel.z) < CONFIG.map.poiRadius && state.player.nitro < getNitroMax()) {
            state.player.nitro = Math.min(getNitroMax(), state.player.nitro + dt * 16);
        }
    }

    // Safehouse contact (GP-EXPL-SAFEHOUSE): nothing while cops are on you. Otherwise heat drops by one
    // every 4.5 s, and E pays $120 to skip that wait, at most once per bribe cooldown.
    const SAFEHOUSE_TICK = 4.5;
    const SAFEHOUSE_BRIBE_COOLDOWN = 1.8;

    function updateSafehouse(input, chased) {
        if (chased) {
            state.actionPrompt = "Safehouse: erst die Verfolger abschütteln";
            input.consume("e");
            return;
        }
        state.actionPrompt = state.safehouseBribeCooldown > 0
            ? "Safehouse: Kontakt meldet sich gleich wieder"
            : "E Safehouse: Kontakt für $120 bestechen";
        if (input.consume("e")) {
            if (state.safehouseBribeCooldown > 0) {
                audio?.denied();
            } else if (spendCash(120)) {
                updateWanted(state.wanted.level - 1);
                state.safehouseBribeCooldown = SAFEHOUSE_BRIBE_COOLDOWN;
                // The bribe replaces the free tick instead of stacking with it.
                state.safehouseCooldown = SAFEHOUSE_TICK;
                setStatus("Safehouse: Heat reduziert.", 2);
                audio?.upgrade();
            } else {
                setStatus("Nicht genug Cash für den Safehouse-Kontakt.", 1.6);
                audio?.denied();
            }
            return;
        }
        if (state.safehouseCooldown <= 0) {
            updateWanted(state.wanted.level - 1);
            state.safehouseCooldown = SAFEHOUSE_TICK;
            setStatus("Safehouse: Heat reduziert.", 2);
        }
    }

    const tagSystem = createTagSystem({ state, scene, world, addCash, addReputation, addScore, refreshProgress, setStatus, spawnParticle, spawnPopup });
    const raceSystem = createRaceSystem({
        state, scene, world, audio, sharedMaterials, roadGraph,
        getDistrictAt, distanceTo, removeMesh,
        addCash, addReputation, addScore, refreshProgress, setStatus, spawnPopup, updateWanted,
    });

    const playerSystem = createPlayerSystem({
        state, world, ui, audio, effects, sharedMaterials, playerCar,
        isInsideShortcutZone, getNitroMax, getMaxHealth, getDistrictAt,
        spawnParticle, addScore, spawnPopup, destroyObstacle, crashFx, setStatus, persistProfile, flushProfile, updateWanted,
    });
    // One set of view planes per step for traffic recycling and police spawns.
    const view = createViewFrustum(camera);
    const trafficSystem = createTrafficSystem({
        traffic, police, state, world, camera, view, scene, sharedMaterials, isSpotBlocked: isTrafficSpotBlocked,
        roadblocks,
        triggerNearMiss: playerSystem.nearMiss, damagePlayer: playerSystem.damage, crashFx, spawnParticle, registerTrafficCrash,
    });
    // Events and the boss mission place their convoys on the same districts' streets.
    const getDistrictTrafficStreets = trafficSystem.streets;
    const getDistrictTrafficPosition = trafficSystem.position;
    const missionSystem = createMissionSystem({
        state, scene, sharedMaterials, pickups, roadblocks,
        audio, updateWanted, spawnPopup, setStatus, spendCash, distanceTo, addScore, addCash, addReputation, refreshProgress,
        getNitroMax, getPoi, anchors: world.anchors, createPickupAt, createRoadblockMesh, spawnParticle, removeMesh,
    });
    const policeSystem = createPoliceSystem({
        police, traffic, state, world, scene, sharedMaterials, roadGraph, getDistrictAt,
        distanceTo, getHeatTier, refreshProgress, completeMission: missionSystem.complete, addScore, addCash, spawnRoadblock,
        spawnPopup, damagePlayer: playerSystem.damage, crashFx, spawnParticle, setStatus, isInEscapeCover, updateWanted,
        view, isSpotBlocked: isTrafficSpotBlocked,
        isScannerActive: () => Boolean(activeScannerZoneId),
    });

    /** Roadblocks, hazards and the convoy, race and boss vehicles: recycled traffic never lands on them. */
    function isTrafficSpotBlocked(x, z, radius) {
        const taken = (body) => distanceSq(x, z, body.x, body.z) < (radius + (body.radius ?? 2.5) + 3) ** 2;
        for (let i = 0; i < roadblocks.length; i += 1) if (taken(roadblocks[i])) return true;
        for (let i = 0; i < hazards.length; i += 1) if (taken(hazards[i])) return true;
        for (let i = 0; i < eventPickups.length; i += 1) if (taken(eventPickups[i])) return true;
        const racers = state.race?.racers;
        if (racers) for (let i = 0; i < racers.length; i += 1) if (taken(racers[i])) return true;
        const boss = missionSystem.mover();
        return Boolean(boss && taken(boss));
    }

    function updateDistrict() {
        const nextDistrict = getDistrictAt(state.player.x, state.player.z);
        if (nextDistrict.id !== state.district.id) {
            state.district = nextDistrict;
            const tier = reputationTier(state.reputation[nextDistrict.id] ?? 0);
            setStatus(`${nextDistrict.name}: Bezirksbonus ${nextDistrict.bonus}. Ruf: ${tier.tier.name}.`, 1.9);
        }
    }

    /** Permanent night: the clock runs from 22:00 (cycle 0) to dawn (cycle 2) while the run is live. */
    function updateTimeOfDay(dt, passive = false) {
        if (passive) return;
        advanceNight(state.time, dt);
    }

    function updateWeather(dt, passive = false) {
        state.weather.timer -= dt;
        if (state.weather.timer <= 0 && !passive) {
            const modes = Object.keys(WEATHER_MODES);
            const current = modes.indexOf(state.weather.mode);
            const nextMode = modes[(current + 1 + Math.floor(Math.random() * (modes.length - 1))) % modes.length];
            state.weather.mode = nextMode;
            state.weather.label = WEATHER_MODES[nextMode].label;
            state.weather.timer = 32 + Math.random() * 34;
            state.weather.intensity = nextMode === "clear" ? 0 : 1;
            weatherFx.apply();
            setStatus(`Wetterwechsel: ${state.weather.label}.`, 1.8);
        }

        if (state.weather.mode === "rain" || state.weather.mode === "storm") {
            // 180 (rain) / 300 (storm) drops per second, independent of the step size
            const rainRate = state.weather.mode === "storm" ? 300 : 180;
            // Tier-scaled: drawn from the effects' stream, so the game's stream is the same on every tier.
            const fxRandom = effects.random;
            const rainBursts = Math.floor(rainRate * (post.getQualityConfig().particleScale ?? 1) * dt + fxRandom());
            for (let i = 0; i < rainBursts; i += 1) {
                effects.spawnRain(
                    state.player.x + (fxRandom() - 0.5) * 54,
                    state.player.z + (fxRandom() - 0.5) * 54
                );
            }
        }
        if (
            !passive &&
            !state.spawnsFrozen &&
            state.weather.mode === "storm" &&
            pickups.length < CONFIG.pickups.maxCount &&
            Math.random() < dt * 0.16
        ) {
            const { x, z } = sampleDistrictSpawnPosition(state.district, false, true);
            createPickupAt("emp", x, z, state.district);
            setStatus("Gewitterfenster: EMP-Signal im Bezirk aufgetaucht.", 1.6);
        }
    }

    function updateWorldEvents(dt) {
        if (!state.worldEvent.active) {
            // Permanent night (Phase 3): phase is always "night", so the night value always applies (a balance change vs. the old day/night mean; Phase 6b retunes it).
            const nightRate = state.time.phase === "night" ? 1.15 : 1;
            state.worldEvent.timer -= dt * (state.district?.eventRate ?? 1) * nightRate;
            if (state.worldEvent.timer <= 0 && !state.spawnsFrozen) spawnWorldEvent();
        }

        for (let index = eventPickups.length - 1; index >= 0; index -= 1) {
            const event = eventPickups[index];
            event.life -= dt;
            if (event.kind === "convoy") {
                advanceEventMover(event, dt);
            } else {
                event.mesh.rotation.y += dt * 1.8;
                event.mesh.position.y = event.baseY + Math.sin(event.life * 3) * 0.18;
            }
            state.worldEvent.timer = Math.max(0, event.life);
            state.worldEvent.x = event.x;
            state.worldEvent.z = event.z;
            if (event.kind === "race" && distanceSq(state.player.x, state.player.z, event.x, event.z) < (event.collectRadius ?? 13) ** 2) {
                if (!state.race?.active) raceSystem.start(event);
                removeWorldEvent(index);
                continue;
            }
            if (distanceSq(state.player.x, state.player.z, event.x, event.z) < (event.collectRadius ?? 13) ** 2) {
                addReputation(event.districtId, REPUTATION_GAINS.event);
                addScore(event.score, true, "events");
                const cashGain = addCash(event.cash || 0);
                if (event.heal) state.player.health = Math.min(getMaxHealth(), state.player.health + event.heal);
                if (event.nitro) state.player.nitro = Math.min(getNitroMax(), state.player.nitro + event.nitro);
                if (event.emp) triggerEmp(event.x, event.z);
                if (event.pickupBurst) spawnDistrictPickup(event.pickupBurst, event.districtId, event.x, event.z);
                updateWanted(state.wanted.level + event.heat);
                state.stats.events += 1;
                state.lifetime.events += 1;
                refreshProgress();
                spawnParticle(event.x, event.z, event.color, 34);
                setStatus(`${event.label} gesichert. Bank +$${cashGain}.`, 2.5);
                removeWorldEvent(index);
                audio?.mission();
            } else if (event.life <= 0) {
                removeWorldEvent(index);
                setStatus("Event verpasst. Dispatch ist weitergezogen.", 1.6);
            }
        }
    }



    function spawnPickup() {
        let district = chooseSpawnDistrict("pickup");
        const sample = () => sampleDistrictSpawnPosition(district, district.id === "hillside", district.id !== "core");
        let { x, z } = sample();
        if (distanceSq(state.player.x, state.player.z, x, z) > CONFIG.pickups.despawnRadius ** 2) {
            // Out of reach (it would be removed at once): spawn in the player's district instead.
            district = getDistrictAt(state.player.x, state.player.z);
            ({ x, z } = sample());
        }
        const type = pickWeightedKey(district.pickupWeights);
        createPickupAt(type, x, z, district);
    }

    /**
     * Pickups, roadblock parts, event meshes and barrier hazards are small shadow casters: tagged for
     * applyTierToScene (tier changes) and switched for the active tier right away, since they spawn later.
     */
    function tierCaster(mesh) {
        return markSmallCaster(mesh, post.getQualityConfig());
    }

    /** A pickup is data only: its type's InstancedMesh draws it (pickupMeshes.sync). */
    function createPickupAt(type, x, z, district = getDistrictAt(x, z)) {
        if (!PICKUP_TYPES[type]) return null;
        skipRandom(PICKUP_LEGACY_DRAWS);
        const pickup = { type, x, z, baseY: 1.35, y: 1.35, rx: 0, ry: 0, spin: 1.6 + Math.random() * 2.8, t: Math.random() * 10, districtId: district.id };
        pickups.push(pickup);
        return pickup;
    }

    function spawnDistrictPickup(type, districtId, x, z) {
        const district = districtById(districtId) ?? getDistrictAt(x, z);
        const offsetX = (Math.random() - 0.5) * 4.5;
        const offsetZ = (Math.random() - 0.5) * 4.5;
        return createPickupAt(type, clamp(x + offsetX, -CONFIG.map.size / 2, CONFIG.map.size / 2), clamp(z + offsetZ, -CONFIG.map.size / 2, CONFIG.map.size / 2), district);
    }

    function spawnWorldEvent() {
        if (eventPickups.length > 0) return;
        const district = chooseSpawnDistrict("event");
        const eventId = pickWeightedKey(district.eventWeights);
        const event = WORLD_EVENTS.find((entry) => entry.id === eventId) ?? WORLD_EVENTS[0];
        // Permanent night (Phase 3): phase is always "night", so the night value always applies (a balance change vs. the old day/night mean; Phase 6b retunes it).
        const nightBonus = state.time.phase === "night" ? 1.22 : 1;
        const life = district.id === "docks" ? 34 : 38;
        const eventState = createWorldEventState(event, district, life, nightBonus);
        if (!eventState) return;
        scene.add(eventState.mesh);
        eventPickups.push(eventState);
        state.worldEvent.active = true;
        state.worldEvent.label = event.label;
        state.worldEvent.timer = life;
        state.worldEvent.x = eventState.x;
        state.worldEvent.z = eventState.z;
        setStatus(`Event entdeckt: ${event.label}.`, 2);
    }

    function createWorldEventState(event, district, life, nightBonus) {
        const common = {
            ...event,
            districtId: district.id,
            score: Math.round(event.score * (district.eventScoreMultiplier ?? 1) * nightBonus),
            cash: Math.round((event.cash || 0) * (district.eventCashMultiplier ?? 1) * nightBonus),
            heat: (event.heat || 0) + (district.eventHeatBonus ?? 0),
            life,
            maxLife: life,
            collectRadius: event.kind === "convoy" ? 6.2 : 13,
        };

        if (event.kind === "convoy") {
            const direction = Math.random() < 0.5 ? -1 : 1;
            // On a straight road near the player, so it can be caught; anywhere in the district as a fallback.
            const spot = eventSpotNear(district, (entry) => entry.axis === "x" || entry.axis === "z");
            let axis = spot?.axis;
            let x = spot?.x;
            let z = spot?.z;
            if (!spot) {
                axis = Math.random() < 0.5 ? "x" : "z";
                const streetOptions = getDistrictTrafficStreets(axis, district);
                const street = streetOptions[Math.floor(Math.random() * streetOptions.length)];
                const pos = getDistrictTrafficPosition(axis, district);
                x = axis === "x" ? pos : street;
                z = axis === "z" ? pos : street;
            }
            const model = event.id === "hotVan"
                ? { ...CAR_MODELS[3], name: "Hot Van", color: "#ff6a4f", trim: "#2b1515" }
                : event.id === "vipConvoy"
                    ? { ...CAR_MODELS[2], name: "VIP", color: "#7fd6ff", trim: "#102534", roof: "sport" }
                    : { ...CAR_MODELS[2], name: "Street Racer", color: "#79ffb3", trim: "#14261e", roof: "sport" };
            // Headlights in the event colour (shared NPC headlight material per colour); LOD chosen per frame.
            const mesh = createCar(model, sharedMaterials, { bodyColor: model.color, trimColor: model.trim, headlightColor: event.color, lod: "low" });
            mesh.position.set(x, 0.36, z);
            mesh.rotation.y = axisYaw(axis, direction);
            const mover = {
                mesh,
                x,
                z,
                rotation: mesh.rotation.y,
                axis,
                direction,
                // Permanent night (Phase 3): phase is always "night", so the night value always applies (a balance change vs. the old day/night mean; Phase 6b retunes it).
                speed: (event.speed ?? 5.2) * (state.time.phase === "night" ? 1.08 : 1),
                baseY: 0.36,
                nitro: event.kind === "race" ? 24 : 0,
                ...common,
            };
            savePose(mover);
            return mover;
        }

        // Stashes (and everything in Hillside Park) may lie off the road; the rest sits on a road spot near the player.
        const offroad = district.id === "hillside" || event.kind === "stash";
        const spot = offroad ? null : eventSpotNear(district);
        const { x, z } = spot ?? sampleDistrictSpawnPosition(district, offroad, offroad);
        let mesh = null;
        const eventMaterial = createMaterial(event.color, {
            roughness: 0.18,
            metalness: 0.7,
            emissive: event.color,
            emissiveIntensity: 0.55,
        });

        if (event.kind === "closure") {
            mesh = new THREE.Group();
            const core = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.1, 0.8), eventMaterial);
            core.position.y = 1.1;
            tierCaster(core);
            mesh.add(core);
            const ring = new THREE.Mesh(new THREE.TorusGeometry(2.2, 0.16, 12, 28), createMaterial("#f7fbff", {
                emissive: event.color,
                emissiveIntensity: 0.4,
                roughness: 0.18,
                metalness: 0.62,
            }));
            ring.rotation.x = Math.PI / 2;
            ring.position.y = 1.5;
            mesh.add(ring);
            mesh.position.set(x, 0, z);
            // The barrier line lies across the spot's road.
            const barriers = createClosureEventBlocks(x, z, spot ? (spot.axis === "z" ? "x" : "z") : null);
            return { mesh, x, z, baseY: 1.4, barriers, ...common };
        }

        mesh = new THREE.Mesh(
            event.kind === "stash" ? new THREE.BoxGeometry(1.25, 1.05, 1.25) : eventGeo,
            eventMaterial
        );
        mesh.position.set(x, 1.4, z);
        tierCaster(mesh);
        return {
            mesh,
            x,
            z,
            baseY: 1.4,
            emp: event.id === "cashDrop" && state.weather.mode === "storm" && Math.random() < 0.26,
            pickupBurst: event.id === "hiddenCache" ? "parts" : null,
            ...common,
        };
    }

    function removeWorldEvent(index) {
        const event = eventPickups[index];
        if (!event) return;
        removeMesh(event.mesh);
        if (event.barriers) {
            for (const barrier of event.barriers) {
                removeMesh(barrier.mesh);
                const hazardIndex = hazards.indexOf(barrier);
                if (hazardIndex >= 0) hazards.splice(hazardIndex, 1);
            }
        }
        eventPickups.splice(index, 1);
        state.worldEvent.active = false;
        state.worldEvent.label = "Ruhige Straßen";
        state.worldEvent.timer = 18 + Math.random() * 28;
    }

    function chooseSpawnDistrict(kind) {
        const focusChance = kind === "event" ? 0.68 : 0.58;
        if (Math.random() < focusChance) return state.district ?? DISTRICTS[0];
        return DISTRICTS[Math.floor(Math.random() * DISTRICTS.length)];
    }

    /**
     * The part of a district to spawn in: its bounds, narrowed to CONFIG.pickups.spawnRadius around the player
     * when the player is close enough for the window to overlap it (the 640 m city would otherwise scatter
     * pickups and events far out of reach).
     */
    function districtSpawnWindow(district) {
        const bounds = districtBounds(district.id);
        const r = CONFIG.pickups.spawnRadius;
        const px = state.player.x;
        const pz = state.player.z;
        const near = {
            minX: Math.max(bounds.minX, px - r),
            maxX: Math.min(bounds.maxX, px + r),
            minZ: Math.max(bounds.minZ, pz - r),
            maxZ: Math.min(bounds.maxZ, pz + r),
        };
        return near.maxX - near.minX > 20 && near.maxZ - near.minZ > 20 ? near : bounds;
    }

    /** A random road spot of the district (world/anchors.js eventSpots) inside its spawn window, or null. */
    function eventSpotNear(district, accept = () => true) {
        const area = districtSpawnWindow(district);
        const spots = world.anchors.eventSpots.filter((spot) => spot.district === district.id && accept(spot)
            && spot.x >= area.minX && spot.x <= area.maxX && spot.z >= area.minZ && spot.z <= area.maxZ);
        return spots.length ? spots[Math.floor(Math.random() * spots.length)] : null;
    }

    function sampleDistrictSpawnPosition(district, preferShortcut = false, allowOffroad = false) {
        if (preferShortcut && district.id === "hillside" && world.shortcutZones?.length) {
            const localZones = world.shortcutZones.filter((zone) => getDistrictAt(zone.x, zone.z).id === district.id);
            if (localZones.length > 0 && Math.random() < 0.72) {
                const zone = localZones[Math.floor(Math.random() * localZones.length)];
                return {
                    x: clamp(zone.x + (Math.random() - 0.5) * (zone.width - 0.8), -CONFIG.map.size / 2, CONFIG.map.size / 2),
                    z: clamp(zone.z + (Math.random() - 0.5) * (zone.depth - 0.8), -CONFIG.map.size / 2, CONFIG.map.size / 2),
                };
            }
        }

        const area = districtSpawnWindow(district);
        let x = 0;
        let z = 0;
        for (let tries = 0; tries < 30; tries += 1) {
            const rawX = area.minX + Math.random() * (area.maxX - area.minX);
            const rawZ = area.minZ + Math.random() * (area.maxZ - area.minZ);
            if (allowOffroad && Math.random() < 0.55) {
                x = rawX;
                z = rawZ;
            } else {
                const point = snapToRoad(rawX, rawZ);
                x = point.x;
                z = point.z;
            }
            x = clamp(x, -CONFIG.map.size / 2, CONFIG.map.size / 2);
            z = clamp(z, -CONFIG.map.size / 2, CONFIG.map.size / 2);
            if (districtIdAt(x, z) === district.id && !insideBuilding(world, x, z, 1.5) && !harborWaterAt(x, z)) return { x, z };
        }
        // The window can miss the district entirely (a quarter seen from the core): never leave the point indoors.
        const road = snapToRoad(x, z);
        return { x: road.x, z: road.z };
    }

    function pickWeightedKey(weights) {
        const entries = Object.entries(weights ?? {});
        let total = 0;
        for (const [, value] of entries) total += value;
        let roll = Math.random() * total;
        for (const [key, value] of entries) {
            roll -= value;
            if (roll <= 0) return key;
        }
        return entries[0]?.[0] ?? "cash";
    }

    /** Returns whether a block was set; there is none when no spot is fair right now (HAZ-1). */
    function spawnRoadblock(options = {}) {
        // A van's barrier counts against the same limit as dispatch blocks.
        if (options.sourceAgent && roadblocks.length >= CONFIG.police.roadblockMax) return false;
        const target = getRoadblockPlacementTarget(options);
        if (!target) return false;
        const axis = target.axis;
        const x = clamp(target.x, -CONFIG.map.size / 2, CONFIG.map.size / 2);
        const z = clamp(target.z, -CONFIG.map.size / 2, CONFIG.map.size / 2);

        const mesh = createRoadblockMesh(axis);
        mesh.position.set(x, 0.12, z);
        mesh.scale.y = ROADBLOCK_MIN_SCALE;
        scene.add(mesh);
        roadblocks.push({
            mesh,
            x,
            z,
            axis,
            age: 0,
            radius: 3.9,
            life: 16 + state.wanted.level * 2,
            cooldown: 0,
            tactical: Boolean(options.tactical),
        });
        audio?.warning("roadblock");
        setStatus(options.sourceAgent?.unitType === "van" ? "Police Van: Sperre auf deiner Linie." : "Dispatch: Roadblock voraus.", 1.7);
        return true;
    }

    /** Travel direction of the player: the velocity, or the heading while (nearly) standing. */
    function travelDirection() {
        const player = state.player;
        const speed = Math.hypot(player.vx, player.vz);
        if (speed > 3) return { x: player.vx / speed, z: player.vz / speed, speed };
        return { x: Math.sin(player.rotation), z: Math.cos(player.rotation), speed };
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
        const dir = travelDirection();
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
        setStatus("Warnung: Spike-Strip voraus!", 2.2);
        return true;
    }

    /** A roadblock mesh turned for the road axis: pooled, else new (geometry and materials are shared). */
    function createRoadblockMesh(axis) {
        const group = freeRoadblocks.pop() ?? buildRoadblockMesh();
        group.visible = true;
        // A pooled mesh may have been released while still building up.
        group.scale.y = 1;
        group.rotation.y = axis === "x" ? Math.PI / 2 : 0;
        return group;
    }

    /** Hides a roadblock mesh and keeps it (in the scene, so tier changes reach it) for the next one. */
    function releaseRoadblockMesh(mesh) {
        if (freeRoadblocks.includes(mesh)) return;
        mesh.visible = false;
        if (freeRoadblocks.length < ROADBLOCK_POOL) freeRoadblocks.push(mesh);
        else scene.remove(mesh);
    }

    function createRoadblockParts() {
        const parts = {
            barrierMat: createMaterial("#f47d3f", { roughness: 0.42, metalness: 0.18, emissive: "#8a2f13", emissiveIntensity: 0.1 }),
            stripeMat: createMaterial("#f7fbff", { roughness: 0.28, metalness: 0.16 }),
            coneMat: createMaterial("#ff9c45", { roughness: 0.48, metalness: 0.08, emissive: "#ff7c2f", emissiveIntensity: 0.18 }),
            main: new THREE.BoxGeometry(6.2, 0.54, 0.48),
            stripe: new THREE.BoxGeometry(0.74, 0.6, 0.5),
            cone: new THREE.ConeGeometry(0.36, 0.9, 12),
        };
        markShared(...Object.values(parts));
        return parts;
    }

    function buildRoadblockMesh() {
        roadblockParts ??= createRoadblockParts();
        const { barrierMat, stripeMat, coneMat } = roadblockParts;
        const group = new THREE.Group();
        group.userData.roadblock = true;

        const main = new THREE.Mesh(roadblockParts.main, barrierMat);
        main.position.y = 0.34;
        tierCaster(main);
        group.add(main);

        for (const offset of [-2.2, 0, 2.2]) {
            const stripe = new THREE.Mesh(roadblockParts.stripe, stripeMat);
            stripe.position.set(offset, 0.38, 0.02);
            tierCaster(stripe);
            group.add(stripe);
        }

        for (const offset of [-3.6, 3.6]) {
            const cone = new THREE.Mesh(roadblockParts.cone, coneMat);
            cone.position.set(offset, 0.46, 0.95);
            tierCaster(cone);
            group.add(cone);
            const coneBack = cone.clone();
            coneBack.position.z = -0.95;
            group.add(coneBack);
        }
        return group;
    }

    function createHelicopterMesh() {
        const group = new THREE.Group();
        const bodyMat = createMaterial("#10151c", { roughness: 0.38, metalness: 0.38 });
        const glassMat = createMaterial("#8fd8ff", { roughness: 0.12, metalness: 0.48, emissive: "#285a78", emissiveIntensity: 0.32 });

        const body = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.7, 4.2), bodyMat);
        body.castShadow = true;
        group.add(body);

        const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.52, 1.3), glassMat);
        cabin.position.z = 1.2;
        cabin.position.y = 0.18;
        group.add(cabin);

        const tail = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.26, 3.4), bodyMat);
        tail.position.z = -3.2;
        tail.castShadow = true;
        group.add(tail);

        skipRandom(HELI_LEGACY_DRAWS);

        const rotor = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.08, 0.34), createMaterial("#f7fbff", { roughness: 0.3, metalness: 0.44 }));
        rotor.position.y = 0.62;
        group.add(rotor);
        group.userData.rotor = rotor;

        group.scale.setScalar(1.15);
        return group;
    }

    /**
     * The searchlight as its own object: a beam from the helicopter to a disc on the ground that covers exactly the
     * detecting circle (ai/helicopter.js). userData.aim(heli) places it.
     */
    function createHeliLight() {
        const group = new THREE.Group();
        const material = (opacity) => new THREE.MeshBasicMaterial({ color: "#dff1ff", transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide });
        // Unit cone: apex at +0.5, base of radius 1 at -0.5.
        const beam = new THREE.Mesh(new THREE.ConeGeometry(1, 1, 28, 1, true), material(0.09));
        const disc = new THREE.Mesh(new THREE.CircleGeometry(1, 40), material(0.16));
        disc.rotation.x = -Math.PI / 2;
        disc.scale.setScalar(HELI_LIGHT_RADIUS);
        group.add(beam, disc);
        const up = new THREE.Vector3(0, 1, 0);
        const axis = new THREE.Vector3();
        group.userData.disc = disc;
        group.userData.aim = (heli) => {
            disc.position.set(heli.lightX, HELI_DISC_HEIGHT, heli.lightZ);
            axis.set(heli.x - heli.lightX, HELI_HEIGHT - HELI_DISC_HEIGHT, heli.z - heli.lightZ);
            const length = axis.length();
            beam.quaternion.setFromUnitVectors(up, axis.divideScalar(length));
            beam.scale.set(HELI_LIGHT_RADIUS, length, HELI_LIGHT_RADIUS);
            beam.position.set((heli.x + heli.lightX) / 2, (HELI_HEIGHT + HELI_DISC_HEIGHT) / 2, (heli.z + heli.lightZ) / 2);
        };
        return group;
    }

    function triggerEmp(x, z) {
        audio?.emp();
        let disabled = 0;
        // Frozen spawns (bench/steady-state measurements) also freeze removals, like police.update does.
        if (!state.spawnsFrozen) disabled = policeSystem.disable(x, z, 34);
        for (let index = hazards.length - 1; index >= 0; index -= 1) {
            const hazard = hazards[index];
            if (distanceSq(x, z, hazard.x, hazard.z) < 34 * 34) {
                removeMesh(hazard.mesh);
                hazards.splice(index, 1);
            }
        }
        if (state.helicopter.active) {
            state.helicopter.pressure = 0;
            state.helicopter.cooldown = 8;
            blindHelicopter(state.helicopter);
        }
        state.wanted.emp = 5;
        scannerCharge = 0;
        activeScannerZoneId = null;
        state.cameraShake = Math.max(state.cameraShake, 0.36);
        spawnParticle(x, z, "#f7fbff", 42);
        setStatus(`EMP gezündet. ${disabled} Einheiten deaktiviert.`, 2);
    }

    function updateSkidMarks(dt) {
        effects.updateSkids(dt);
    }

    function spawnPopup(text, type = "normal") {
        state.popup = { text, timer: 1.6, type };
    }

    /** Impact feedback: sound plus controller rumble, both scaled by the force (0..1). */
    function crashFx(force, at) {
        audio?.crash(force, at);
        state.rumble?.(Math.max(0.1, Math.min(1, force)));
    }

    function spawnParticle(x, z, color, count) {
        const density = post.getQualityConfig().particleScale ?? 1;
        const scaled = Math.max(1, Math.round(count * density));
        effects.spawnDebris(x, z, color, scaled);
        if (count >= 14) effects.spawnSparks(x, z, Math.round(count * 1.4 * density));
    }

    function updateParticles(dt) {
        effects.updateParticles(dt);
    }

    /** A traffic crash raises heat only if a cop saw it, or on the third crash within 10 s. */
    function registerTrafficCrash() {
        const now = performance.now() / 1000;
        crashLog.push(now);
        while (crashLog.length && now - crashLog[0] > 10) crashLog.shift();
        const witnessed = police.some((agent) => !agent.leaving && agent.los && distanceTo(agent.x, agent.z) < 45);
        if (witnessed || crashLog.length >= 3) updateWanted(state.wanted.level + 1);
    }

    function updateWanted(level) {
        const previous = state.wanted.level;
        state.wanted.level = clamp(Math.round(level), 0, 5);
        state.wanted.tier = getHeatTier().name;
        if (state.wanted.level > previous) {
            state.cameraShake = Math.max(state.cameraShake, 0.12 + state.wanted.level * 0.03);
            if (state.running) audio?.stinger(state.wanted.level, true);
        } else if (state.wanted.level < previous && state.running) {
            audio?.stinger(state.wanted.level, false);
        }
    }

    function addScore(amount, missionReward = false, category = missionReward ? "missions" : "other") {
        if (amount <= 0) return 0;
        registerCombo(state.combo, {
            missionReward,
            heatScore: HEAT_TIERS[state.wanted.level].score,
            provokeBonus: (state.provoke?.active ?? 0) > 0 ? 0.5 : 0,
        });
        const gained = amount * state.combo.multiplier;
        state.score += gained;
        state.stats.breakdown[category] = (state.stats.breakdown[category] ?? 0) + gained;
        refreshProgress();
        return gained;
    }

    /** Adds district reputation and announces tier-ups (with their unlock) once. */
    function addReputation(rawDistrictId, amount) {
        // Missions and data may still name an old district (downtown, park, ...): reputation is kept per new id.
        const districtId = canonicalDistrictId(rawDistrictId);
        if (!districtId || amount <= 0) return;
        const before = reputationTier(state.reputation[districtId] ?? 0).index;
        state.reputation[districtId] = (state.reputation[districtId] ?? 0) + amount;
        const after = reputationTier(state.reputation[districtId]);
        if (after.index > before) {
            const name = districtById(districtId)?.name ?? districtId;
            const unlock = after.tier.unlock;
            if (unlock && !state.unlocks.includes(unlock)) {
                state.unlocks.push(unlock);
                state.upgradeVersion = (state.upgradeVersion ?? 0) + 1;
            }
            setStatus(`Ruf in ${name}: ${after.tier.name}! ${unlock ? `Freigeschaltet: ${unlock}.` : ""}`, 4);
            spawnPopup(`RUF: ${after.tier.name.toUpperCase()}`, "bounty");
            audio?.upgrade?.();
        }
        persistProfile();
    }

    function addCash(amount) {
        if (!amount) return 0;
        let multiplier = state.screen === "playing" ? state.district?.cashMultiplier ?? 1 : 1;
        if (state.screen === "playing" && state.district) {
            multiplier *= 1 + reputationTier(state.reputation[state.district.id] ?? 0).tier.cashBonus;
        }
        // Phase 6.1: provoke cash boost on pickups
        if ((state.provoke?.active ?? 0) > 0) multiplier *= 1.5;
        const gained = Math.round(amount * multiplier);
        state.cash += gained;
        state.stats.cashEarned += gained;
        persistProfile();
        return gained;
    }

    function spendCash(amount) {
        if (state.cash < amount) return false;
        state.cash -= amount;
        persistProfile();
        return true;
    }

    function updateCombo(dt) {
        // Only an expiring combo drops unbanked drift points. Clearing the bank on every step without a
        // combo meant a drift could never fill it, so drifting alone never scored (and never showed its popup).
        if (tickCombo(state.combo, dt) && !state.player.driftActive) state.combo.driftBank = 0;
    }

    function getMaxHealth() {
        return maxHealth(state.upgrades);
    }

    function getNitroMax() {
        return nitroCapacity(state.upgrades);
    }

    function getUpgradeCost(id) {
        const level = state.upgrades[id] ?? 0;
        return Math.round(UPGRADES[id].baseCost * (1 + level * 0.72 + level * level * 0.18) / 10) * 10;
    }

    function getHeatTier() {
        return HEAT_TIERS[clamp(state.wanted.level, 0, HEAT_TIERS.length - 1)];
    }

    function isContractAvailable(contract) {
        return !contract.district || reputationTier(state.reputation[contract.district] ?? 0).index >= 2;
    }

    function refreshProgress() {
        const contract = CONTRACTS.find((item) => item.id === state.contract.id) ?? CONTRACTS[0];
        state.contract.progress = Math.min(contract.target, (state.contract.base ?? 0) + getRunMetric(contract.metric));
        if (!state.contract.claimed && state.contract.progress >= contract.target) {
            state.contract.completed = true;
            state.contract.claimed = true;
            addCash(contract.reward);
            setStatus(`Contract abgeschlossen: ${contract.label}. +$${contract.reward}`, 2.6);
            audio?.mission();
        }

        for (const achievement of ACHIEVEMENTS) {
            if (state.achievements.includes(achievement.id)) continue;
            if (getLifetimeMetric(achievement.metric) >= achievement.target) {
                state.achievements.push(achievement.id);
                state.stats.unlocked.push(achievement.label);
                addCash(achievement.reward);
                setStatus(`Achievement: ${achievement.label}. +$${achievement.reward}`, 3);
                audio?.achievement();
            }
        }
        persistProfile();
    }

    function getRunMetric(metric) {
        return state.stats[metric] ?? 0;
    }

    function getLifetimeMetric(metric) {
        if (metric === "lifetimeMissions") return state.lifetime.missions;
        if (metric === "lifetimePickups") return state.lifetime.pickups;
        if (metric === "lifetimeProps") return state.lifetime.props;
        if (metric === "bestScore") return Math.max(state.bestScore, Math.round(state.score));
        if (metric === "unlockedCars") return state.unlockedCars.length;
        return 0;
    }

    function getDistrictAt(x, z) {
        return districtById(districtIdAt(x, z)) ?? DISTRICTS[0];
    }

    function isInsideShortcutZone(x, z) {
        if (!world.shortcutZones?.length) return false;
        for (const zone of world.shortcutZones) {
            if (Math.abs(x - zone.x) <= zone.width / 2 && Math.abs(z - zone.z) <= zone.depth / 2) return true;
        }
        return false;
    }

    // Phase 6.4: off-road detection — Park grass slows car down
    function buyUpgrade(id) {
        if (!UPGRADES[id]) return;
        const level = state.upgrades[id] ?? 0;
        if (level >= UPGRADES[id].max) {
            setStatus(`${UPGRADES[id].label} ist bereits voll ausgebaut.`, 1.5);
            audio?.denied();
            return;
        }
        const cost = getUpgradeCost(id);
        if (!spendCash(cost)) {
            setStatus(`Garage: $${cost} benötigt für ${UPGRADES[id].label}.`, 1.8);
            audio?.denied();
            return;
        }
        state.upgrades[id] += 1;
        state.upgradeVersion = (state.upgradeVersion ?? 0) + 1;
        // Armor raises max health only; it is no instant repair (GP-EXPL-GARAGE).
        if (id === "nitro") state.player.nitro = Math.min(getNitroMax(), state.player.nitro + 34);
        spawnParticle(state.player.x, state.player.z, "#c9a5ff", 18);
        setStatus(`${UPGRADES[id].label} Level ${state.upgrades[id]} installiert.`, 2);
        audio?.upgrade();
        persistProfile();
    }

    function buyOrSelectCar(index) {
        const car = CAR_MODELS[index];
        if (!car) return;
        if (!state.unlockedCars.includes(car.id)) {
            const requirement = carRequirement(car, state.reputation);
            if (!requirement.met) {
                setStatus(`${car.name}: ${requirement.text} nötig.`, 2.2);
                audio?.denied();
                return;
            }
            if (!spendCash(car.unlockCost)) {
                setStatus(`${car.name} kostet $${car.unlockCost}.`, 1.8);
                audio?.denied();
                return;
            }
            state.unlockedCars.push(car.id);
            setStatus(`${car.name} freigeschaltet.`, 2);
            audio?.upgrade();
            refreshProgress();
        }
        playerSystem.switchCar(index);
        persistProfile();
    }

    function startRun() {
        reset({ showMenu: false });
    }

    function openMenu() {
        state.screen = "menu";
        state.paused = true;
        persistProfile();
    }

    /** G and the number keys work in menu and garage, and during a run only inside the garage ring (BUG-UI1). */
    function garageKeysAllowed() {
        if (state.screen === "garage" || state.screen === "menu") return true;
        return state.screen === "playing" && Boolean(state.atGarage);
    }

    /** Number-key car swap: refused mid-run away from the garage. */
    function switchCarByKey(index) {
        if (!garageKeysAllowed()) {
            if (state.screen === "playing") setStatus("Autowechsel nur in der Garage.", 1.4);
            return;
        }
        playerSystem.switchCar(index);
    }

    /**
     * Tab hidden: flush the save, pause a running run (rAF stops, the chase must not continue unseen)
     * and suspend the audio context. Visible again: audio resumes, the run stays paused until the player continues.
     * With keepRunningHidden (?audiotest, ?bench) only the save is flushed.
     */
    function setHidden(hidden) {
        if (hidden) flushProfile();
        // ?audiotest / ?bench: the Browser pane is often hidden; scripted checks need a live run and audio graph.
        if (keepRunningHidden) return;
        if (hidden && state.running && state.screen === "playing" && !state.paused) {
            state.paused = true;
            setStatus("Pause.", 1.4);
        }
        audio?.setSuspended?.(hidden);
    }

    function openGarage() {
        // Opening from the game-over screen must take its overlay down (BUG-R4).
        if (state.screen === "gameover") hideGameOver(ui);
        state.lastScreen = state.screen === "garage" ? state.lastScreen : state.screen;
        state.screen = "garage";
        state.paused = true;
        persistProfile();
    }

    function closeGarage() {
        state.screen = state.lastScreen === "playing" ? "playing" : "menu";
        state.paused = state.screen !== "playing";
        if (state.running) setStatus("Garage geschlossen.", 1.2);
    }

    function toggleGarage() {
        if (state.screen === "garage") closeGarage();
        else openGarage();
    }

    /** Picks one cosmetic option (paint, rims, neon, flame, lights) from the garage. Locked options are refused. */
    function setLookOption(key, id) {
        const group = LOOK_GROUPS.find((entry) => entry.key === key);
        const option = group?.options.find((entry) => entry.id === id);
        if (!option) return;
        if (!isUnlocked(option, state.unlocks)) {
            setStatus(`${option.label}: noch gesperrt (${option.unlock}).`, 1.8);
            audio?.denied?.();
            return;
        }
        state.look = { ...state.look, [key]: option.id };
        currentLook(state);
        persistProfile();
        setStatus(`${group.label}: ${option.label}.`, 1.4);
    }

    function resetProfile() {
        clearProfile();
        applyProfile(state, createDefaultProfile(CAR_MODELS, UPGRADES));
        tagSystem.resetTags();
        state.upgradeVersion = (state.upgradeVersion ?? 0) + 1;
        currentLook(state);
        replaceCarModel(playerCar, CAR_MODELS[state.playerModelIndex], sharedMaterials);
        setStatus("Profil gelöscht. Neustart bereit.", 2);
        openMenu();
    }

    // Saves are throttled: callers only mark the profile dirty, the actual localStorage
    // write happens at most every PROFILE_FLUSH_MS (plus on tab hide / close).
    /** Developer scenarios (?scenario) play on the loaded profile but never write it. */
    function disableSaving() {
        savingDisabled = true;
        profileDirty = false;
    }

    function persistProfile() {
        if (savingDisabled) return;
        state.bestScore = Math.max(state.bestScore, Math.round(state.score));
        profileDirty = true;
        if (performance.now() - lastProfileFlush >= PROFILE_FLUSH_MS) flushProfile();
    }

    function flushProfile() {
        if (!profileDirty) return;
        profileDirty = false;
        lastProfileFlush = performance.now();
        state.profile = profileFromState(state);
        state.bestScore = state.profile.bestScore;
        saveProfile(state.profile);
    }

    /**
     * A destructible prop breaks: its instances are scaled to 0 and it stops colliding (destroyed), but it keeps
     * its place in world.obstacles and the grid, so reset() can bring it back (BUG-RESET1).
     */
    function destroyObstacle(obstacle, impact) {
        if (!obstacle.destructible || obstacle.destroyed) return;
        obstacle.destroyed = true;
        world.hideObstacle?.(obstacle);
        const reward = obstacle.reward ?? Math.round(20 + impact * 5);
        addScore(reward, false, "props");
        state.stats.propsDestroyed += 1;
        state.lifetime.props += 1;
        refreshProgress();
        const reaction = {
            color: obstacle.color ?? "#ffc64d",
            particleCount: obstacle.particleCount ?? 14,
            hitDamageScale: obstacle.hitDamageScale ?? 0.55,
            speedDamping: obstacle.speedDamping ?? 0.34,
            shake: obstacle.shake ?? 0.22,
        };
        triggerObstacleChainReaction(obstacle, impact, reaction);
        spawnParticle(obstacle.x, obstacle.z, reaction.color, reaction.particleCount);
        setStatus(getDestructionMessage(obstacle, reward), 1.4);
        return reaction;
    }

    function getDestructionMessage(obstacle, reward) {
        if (obstacle.type === "sign") return `Schild umgerissen. +${reward} Score.`;
        if (obstacle.type === "crate") return `Kisten zerplatzt. +${reward} Score.`;
        if (obstacle.type === "harborCrate") return `Hafenkisten aufgebrochen. +${reward} Score.`;
        if (obstacle.type === "fence") return `Zaun durchbrochen. +${reward} Score.`;
        if (obstacle.type === "lamp") return `Laterne umgefahren. +${reward} Score.`;
        if (obstacle.type === "dumpster") return `Müllcontainer weggeschoben. +${reward} Score.`;
        if (obstacle.type === "constructionBeacon") return `Baustellenbake zerlegt. +${reward} Score.`;
        return `${obstacle.label ?? "Prop"} zerlegt. +${reward} Score.`;
    }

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
        const on = Boolean(state.player.nitroActive) && state.screen === "playing";
        const flicker = 0.75 + Math.random() * 0.5;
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
        const boss = missionSystem.mover();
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

    function updateDebug(dt) {
        debugClock.frames += 1;
        debugClock.timer += dt;
        if (debugClock.timer >= 0.5) {
            state.debug.fps = debugClock.frames / debugClock.timer;
            state.debug.entities = traffic.length + police.length + pickups.length + roadblocks.length + hazards.length + eventPickups.length;
            state.debug.drawCalls = renderer.info.render.calls;
            state.debug.triangles = renderer.info.render.triangles;
            state.debug.geometries = renderer.info.memory.geometries;
            state.debug.textures = renderer.info.memory.textures;
            // The full snapshot (ms per system, shadow calls, programs) only while the F3 panel is open.
            if (state.debug.enabled) {
                state.debug.perf = perfSnapshot();
                state.debug.revision = (state.debug.revision ?? 0) + 1;
            }
            debugClock.frames = 0;
            debugClock.timer = 0;
        }
    }

    function setStatus(text, duration) {
        state.statusMessage = text;
        state.statusTimer = duration;
    }

    function removeMesh(mesh) {
        if (mesh.userData?.roadblock) return releaseRoadblockMesh(mesh);
        scene.remove(mesh);
        disposeObject(mesh);
    }

    function clearEntities(array) {
        for (let index = array.length - 1; index >= 0; index -= 1) {
            removeMesh(array[index].mesh);
        }
        array.length = 0;
    }

    /** A point of interest by id: the city anchor (world/anchors.js), with its road access. */
    // A loop: a find callback would be a new closure on every call, three times per step (PERF-2).
    function getPoi(id) {
        const pois = world.anchors.pois;
        for (let i = 0; i < pois.length; i += 1) if (pois[i].id === id) return pois[i];
        return undefined;
    }

    function distanceTo(x, z) {
        return Math.sqrt(distanceSq(state.player.x, state.player.z, x, z));
    }
    // How far ahead of the player a police van's barrier stands (m).
    const VAN_BLOCK_AHEAD = 30;
    const VAN_LINE_REACH = 7;

    function getRoadblockPlacementTarget(options = {}) {
        if (options.sourceAgent) {
            // A van's barrier goes on the player's line, ahead of him (POL-5); it builds up while the van sets it.
            const player = state.player;
            const speed = Math.hypot(player.vx, player.vz);
            const dirX = speed > 0.5 ? player.vx / speed : Math.sin(player.rotation);
            const dirZ = speed > 0.5 ? player.vz / speed : Math.cos(player.rotation);
            const axis = Math.abs(dirX) > Math.abs(dirZ) ? "x" : "z";
            const spot = blockSpot(player.x + dirX * VAN_BLOCK_AHEAD, player.z + dirZ * VAN_BLOCK_AHEAD, axis);
            // No road there, or only one far beside his line (off road, driving diagonally): no barrier.
            if (!spot || Math.abs((spot.x - player.x) * dirZ - (spot.z - player.z) * dirX) > VAN_LINE_REACH) return null;
            return spot;
        }
        view.invalidate();
        const missionTarget = missionSystem.getNavigationTarget();
        if (options.tactical && missionTarget && Math.random() < 0.45) {
            const axis = Math.abs(state.player.x - missionTarget.x) > Math.abs(state.player.z - missionTarget.z) ? "x" : "z";
            const spot = blockSpot(missionTarget.x, missionTarget.z, axis);
            if (spot && isFairBlockSpot(spot, ROADBLOCK_OFFSCREEN_DISTANCE)) return spot;
        }
        const dir = travelDirection();
        const axis = Math.abs(dir.x) > Math.abs(dir.z) ? "x" : "z";
        const jitter = Math.random() * ROADBLOCK_SEARCH_STEP;
        // First choice: off screen; else anywhere far enough away.
        for (let pass = 0; pass < 2; pass += 1) {
            for (let d = ROADBLOCK_OFFSCREEN_DISTANCE + jitter; d <= ROADBLOCK_SEARCH_MAX; d += ROADBLOCK_SEARCH_STEP) {
                const spot = blockSpot(state.player.x + dir.x * d, state.player.z + dir.z * d, axis);
                if (!spot) continue;
                if (pass === 0 ? isFairBlockSpot(spot, ROADBLOCK_OFFSCREEN_DISTANCE) && !view.sees(spot.x, spot.z, ROADBLOCK_VIEW_RADIUS)
                    : isFairBlockSpot(spot, ROADBLOCK_MIN_DISTANCE)) return spot;
            }
        }
        return null;
    }

    /**
     * The block's spot on the road line nearest to (x, z): off the middle to one side, so one side of the road
     * stays open. Null when there is no road there.
     */
    function blockSpot(x, z, axis) {
        const side = Math.random() < 0.5 ? -ROADBLOCK_SIDE_OFFSET : ROADBLOCK_SIDE_OFFSET;
        const spotX = axis === "x" ? x : nearestStreet(x) + side;
        const spotZ = axis === "x" ? nearestStreet(z) + side : z;
        const half = CONFIG.map.size / 2;
        if (Math.abs(spotX) > half || Math.abs(spotZ) > half || !roadSurfaceAt(spotX, spotZ)) return null;
        return { x: spotX, z: spotZ, axis };
    }

    /** At least `distance` m from the player, and far enough or out of the frustum (HAZ-1). */
    function isFairBlockSpot(spot, distance) {
        const d2 = distanceSq(state.player.x, state.player.z, spot.x, spot.z);
        if (d2 < distance * distance) return false;
        return d2 >= ROADBLOCK_MIN_DISTANCE * ROADBLOCK_MIN_DISTANCE || !view.sees(spot.x, spot.z, ROADBLOCK_VIEW_RADIUS);
    }

    /** Whether the player touches the barrier: a box for dispatch blocks, the circle for boss blockers. */
    function touchesRoadblock(block) {
        const player = state.player;
        const radius = player.radius ?? CONFIG.player.radius;
        if (!block.axis) return distanceSq(player.x, player.z, block.x, block.z) < (block.radius + radius) ** 2;
        const along = block.axis === "x" ? player.x - block.x : player.z - block.z;
        const across = block.axis === "x" ? player.z - block.z : player.x - block.x;
        return Math.abs(along) < ROADBLOCK_HALF_DEPTH + radius && Math.abs(across) < ROADBLOCK_HALF_SPAN;
    }

    function isInEscapeCover(x, z) {
        if (isNearCraneCover(x, z)) return true;
        // Under the roof of a garage bay (cover zone): out of sight.
        if (coverAt(world, x, z)) return true;
        const district = getDistrictAt(x, z);
        if (district.id !== "core" && district.id !== "foundry" && district.id !== "oldtown") return false;
        const near = buildingsNear(world, x, z);
        for (let i = 0; i < near.length; i += 1) {
            const building = near[i];
            if ((building.h ?? 0) < 12) continue;
            const edgeDx = Math.max(0, Math.abs(x - building.x) - building.hw);
            const edgeDz = Math.max(0, Math.abs(z - building.z) - building.hd);
            const edgeDistance = Math.sqrt(edgeDx * edgeDx + edgeDz * edgeDz);
            if (edgeDistance < 3.4) return true;
        }
        return false;
    }

    function isNearCraneCover(x, z) {
        // Indexed loops: a for-of iterator allocates per element until the optimizing tier runs (PERF-2).
        const obstacles = obstaclesNear(world, x, z);
        for (let i = 0; i < obstacles.length; i += 1) {
            const obstacle = obstacles[i];
            if (obstacle.destroyed || obstacle.type !== "crane") continue;
            if (distanceSq(x, z, obstacle.x, obstacle.z) < CRANE_COVER_RADIUS_SQ) return true;
        }
        // Dock containers are oriented boxes now (world.obbs), not props.
        const boxes = obbsNear(world, x, z);
        for (let i = 0; i < boxes.length; i += 1) {
            const box = boxes[i];
            if (box.type === "dockContainer" && distanceSq(x, z, box.x, box.z) < CRANE_COVER_RADIUS_SQ) return true;
        }
        return false;
    }

    function getHeliCoverFactor() {
        // A garage roof hides the car from the helicopter's searchlight best.
        if (coverAt(world, state.player.x, state.player.z)) return 0.3;
        if (isNearCraneCover(state.player.x, state.player.z)) return 0.42;
        if (isInEscapeCover(state.player.x, state.player.z)) return 0.62;
        if (state.player.inShortcut) return 0.82;
        return 1;
    }

    function createClosureEventBlocks(x, z, acrossAxis = null) {
        const axis = acrossAxis ?? (Math.random() < 0.5 ? "x" : "z");
        const barriers = [];
        for (const offset of [-4.2, 0, 4.2]) {
            const bx = axis === "x" ? x + offset : x;
            const bz = axis === "z" ? z + offset : z;
            const mesh = new THREE.Mesh(
                axis === "x" ? new THREE.BoxGeometry(2.4, 1.1, 0.6) : new THREE.BoxGeometry(0.6, 1.1, 2.4),
                createMaterial("#ff9c45", {
                    roughness: 0.42,
                    metalness: 0.16,
                    emissive: "#7e3614",
                    emissiveIntensity: 0.16,
                    transparent: true,
                    opacity: 0.88,
                })
            );
            mesh.position.set(bx, 0.56, bz);
            tierCaster(mesh);
            scene.add(mesh);
            const hazard = {
                mesh,
                x: bx,
                z: bz,
                radius: axis === "x" ? 1.5 : 1.3,
                life: 36,
                maxLife: 36,
                type: "closureBarrier",
                eventOwned: true,
            };
            hazards.push(hazard);
            barriers.push(hazard);
        }
        return barriers;
    }

    function advanceEventMover(event, dt) {
        const move = event.speed * event.direction * dt;
        if (event.axis === "x") event.x += move;
        else event.z += move;

        const bounds = districtBounds(districtById(event.districtId)?.id ?? "core");
        // Only the driving axis turns around: the road itself may lie on the district border.
        const along = event.axis === "x" ? "x" : "z";
        const min = (along === "x" ? bounds.minX : bounds.minZ) + 2;
        const max = (along === "x" ? bounds.maxX : bounds.maxZ) - 2;
        if (event[along] <= min || event[along] >= max) {
            event.direction = event[along] <= min ? 1 : -1;
            event[along] = clamp(event[along], min, max);
        }
        // The mesh follows in syncVisuals (interpolated).
        event.rotation = axisYaw(event.axis, event.direction);
    }

    function triggerObstacleChainReaction(obstacle, impact, reaction) {
        if (obstacle.type === "lamp") {
            spawnFallenLampHazard(obstacle, reaction.color);
            return;
        }
        if (obstacle.type === "crate" || obstacle.type === "harborCrate") {
            spawnCrateDebrisField(obstacle, obstacle.type === "harborCrate" ? "#8bc7df" : "#d9a06a");
            return;
        }
        if (obstacle.type === "fence") {
            spawnFenceGapDebris(obstacle);
            if (state.wanted.level > 0) {
                policeSystem.scramble(obstacle.x, obstacle.z, 26);
                state.wanted.decay += 1.4;
                setStatus("Zaun durchbrochen. Sichtlinie kurz gestört.", 1.4);
            }
            return;
        }
        if (obstacle.type === "dumpster" && impact > 11) {
            spawnHeavyDebris(obstacle, "#7b8790", 2);
        }
    }

    // The pole (5.8 m) falls sideways, away from the car that hit it: its contact circle sits beside the
    // car's line instead of on top of it, and a short warning keeps the breaking impact from also counting as a hit.
    const FALLEN_LAMP = { length: 5.8, offset: 3.6, radius: 2, warn: 0.6 };

    function spawnFallenLampHazard(obstacle, color) {
        const player = state.player;
        const moving = (player.speedMag ?? 0) > 0.5;
        const travelX = moving ? player.vx / player.speedMag : Math.sin(player.rotation);
        const travelZ = moving ? player.vz / player.speedMag : Math.cos(player.rotation);
        // Perpendicular to the travel direction, flipped to the side the player is not on.
        let sideX = travelZ;
        let sideZ = -travelX;
        if ((player.x - obstacle.x) * sideX + (player.z - obstacle.z) * sideZ > 0) {
            sideX = -sideX;
            sideZ = -sideZ;
        }
        const mesh = new THREE.Mesh(
            new THREE.BoxGeometry(0.34, 0.22, FALLEN_LAMP.length),
            createMaterial("#2d333b", {
                roughness: 0.52,
                metalness: 0.22,
                emissive: color,
                emissiveIntensity: 0.12,
                transparent: true,
                opacity: 0.82,
            })
        );
        // The pole's foot stays at the lamp's base; the box's long axis points along the fall direction.
        mesh.position.set(obstacle.x + sideX * FALLEN_LAMP.length / 2, 0.18, obstacle.z + sideZ * FALLEN_LAMP.length / 2);
        mesh.rotation.y = Math.atan2(sideX, sideZ);
        scene.add(mesh);
        hazards.push({
            mesh,
            x: obstacle.x + sideX * FALLEN_LAMP.offset,
            z: obstacle.z + sideZ * FALLEN_LAMP.offset,
            radius: FALLEN_LAMP.radius,
            life: 8.5,
            maxLife: 8.5,
            warn: FALLEN_LAMP.warn,
            hitCooldown: 0,
            touched: false,
            type: "fallenLamp",
            color,
            slowdown: 0.42,
        });
    }

    function spawnCrateDebrisField(obstacle, color) {
        const pieces = 3 + Math.floor(Math.random() * 3);
        for (let index = 0; index < pieces; index += 1) {
            const mesh = new THREE.Mesh(
                new THREE.BoxGeometry(0.6 + Math.random() * 0.35, 0.26, 0.6 + Math.random() * 0.35),
                createMaterial(color, {
                    roughness: 0.82,
                    metalness: 0.04,
                    transparent: true,
                    opacity: 0.82,
                })
            );
            const x = obstacle.x + (Math.random() - 0.5) * 3.2;
            const z = obstacle.z + (Math.random() - 0.5) * 3.2;
            mesh.position.set(x, 0.16, z);
            scene.add(mesh);
            hazards.push({
                mesh,
                x,
                z,
                radius: 0.58,
                life: 7.2,
                maxLife: 7.2,
                type: "debris",
                color,
                damage: 2.6,
                slowdown: 0.7,
                message: "Kistensplitter liegen auf der Fahrbahn.",
            });
        }
    }

    function spawnFenceGapDebris(obstacle) {
        const mesh = new THREE.Mesh(
            new THREE.BoxGeometry(1.8, 0.16, 0.36),
            createMaterial("#c2d2da", {
                roughness: 0.58,
                metalness: 0.18,
                transparent: true,
                opacity: 0.72,
            })
        );
        mesh.position.set(obstacle.x, 0.1, obstacle.z);
        mesh.rotation.y = Math.random() * Math.PI;
        scene.add(mesh);
        hazards.push({
            mesh,
            x: obstacle.x,
            z: obstacle.z,
            radius: 0.9,
            life: 3.8,
            maxLife: 3.8,
            type: "debris",
            color: "#c2d2da",
            damage: 1.5,
            slowdown: 0.82,
            message: "Zaunreste schlittern über den Asphalt.",
        });
    }

    function spawnHeavyDebris(obstacle, color, count = 2) {
        for (let index = 0; index < count; index += 1) {
            const mesh = new THREE.Mesh(
                new THREE.BoxGeometry(0.9, 0.32, 0.9),
                createMaterial(color, {
                    roughness: 0.74,
                    metalness: 0.08,
                    transparent: true,
                    opacity: 0.8,
                })
            );
            const x = obstacle.x + (Math.random() - 0.5) * 2.1;
            const z = obstacle.z + (Math.random() - 0.5) * 2.1;
            mesh.position.set(x, 0.18, z);
            scene.add(mesh);
            hazards.push({
                mesh,
                x,
                z,
                radius: 0.74,
                life: 6.5,
                maxLife: 6.5,
                type: "debris",
                color,
                damage: 3.2,
                slowdown: 0.64,
                message: "Schwerer Schrott liegt im Weg.",
            });
        }
    }

    /**
     * Builds every police look and the roadblocks into their pools and compiles their shaders (PERF-R4, PERF-R13),
     * for the render target the post pipeline draws the scene into. Resolves when done; never rejects, so a
     * failed or missing compileAsync cannot block the start.
     */
    function prewarm() {
        try {
            // Built on a private stream like the police cars: object uuids must not shift the seeded game stream.
            const { group, blocks } = withPrivateRandom(ROADBLOCK_PREWARM_SEED, () => {
                const root = new THREE.Group();
                const built = Array.from({ length: ROADBLOCK_POOL - freeRoadblocks.length }, () => buildRoadblockMesh());
                for (const block of built) root.add(block);
                return { group: root, blocks: built };
            });
            const compiled = policeSystem.prewarm(group, (cars) => {
                const previous = renderer.getRenderTarget?.() ?? null;
                renderer.setRenderTarget?.(post.getSceneTarget?.() ?? null);
                try {
                    return renderer.compileAsync?.(cars, camera, scene);
                } finally {
                    renderer.setRenderTarget?.(previous);
                }
            });
            for (const block of blocks) {
                scene.add(block);
                releaseRoadblockMesh(block);
            }
            return Promise.resolve(compiled).then(() => true, (error) => {
                console.warn("[prewarm] shader compile failed", error);
                return false;
            });
        } catch (error) {
            console.warn("[prewarm] failed", error);
            return Promise.resolve(false);
        }
    }

    return {
        reset,
        update,
        prewarm,
        police: policeSystem,
        switchCar: switchCarByKey,
        setHidden,
        startRun,
        disableSaving,
        openMenu,
        openGarage,
        closeGarage,
        buyUpgrade,
        buyOrSelectCar,
        setLookOption,
        resetProfile,
        // Measurement and bench hooks (also used by the headless test runtime).
        simulate,
        placePlayer,
        setHeat,
        setWeather,
        spawnRoadblock,
        spawnSpikeStrip,
        heliLight,
        damagePlayer: playerSystem.damage,
        perfSnapshot,
        entityCounts,
        entities: { traffic, police, pickups, roadblocks, hazards, eventPickups },
        roadGraph,
        trafficSystem,
        playerCar,
        splats,
        effects,
        /** Bench/tests: freeze police, pickup, roadblock and event spawns (steady-state measurements). */
        setSpawnsFrozen(frozen) {
            state.spawnsFrozen = Boolean(frozen);
        },
        missions: missionSystem,
        // Fixed-step clock and chase camera (tests, F3).
        loop,
        cameraRig: cameraSystem,
        occlusion,
        // Dev-only handles for in-browser checks.
        debug: import.meta.env?.DEV ? { startRace: raceSystem.start, tags: tagSystem.tags, traffic, police, missions: missionSystem, splats, effects } : null,
    };
}
