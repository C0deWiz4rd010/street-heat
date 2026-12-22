/**
 * The game runtime: builds the shared context, creates the game modules (src/game/) and the actor systems
 * (src/systems/) and wires them together. No game rules live here.
 *
 * Modules reach each other through ctx.systems at call time (lazy lookup), so the order they are created in does
 * not matter between them. Only shared objects (meshes, clock, camera) must be in ctx before their users.
 */
import { CAR_MODELS } from "./config.js";
import { buildRoadGraph } from "./ai/police.js";
import { createCameraSystem } from "./systems/camera.js";
import { createMissionSystem } from "./systems/missions.js";
import { createPlayerSystem } from "./systems/player.js";
import { createPoliceSystem } from "./systems/police.js";
import { createTrafficSystem } from "./systems/traffic.js";
import { createRaceSystem } from "./systems/race.js";
import { createWeatherSystem } from "./systems/weather.js";
import { createCover } from "./game/cover.js";
import { createDestruction } from "./game/destruction.js";
import { createEconomy } from "./game/economy.js";
import { createEnvironment } from "./game/environment.js";
import { createEvents } from "./game/events.js";
import { createFeedback } from "./game/feedback.js";
import { createFrameLoop } from "./game/frameLoop.js";
import { createGarage } from "./game/garage.js";
import { createHazards } from "./game/hazards.js";
import { createHelicopter } from "./game/helicopter.js";
import { createMeshes } from "./game/meshes.js";
import { createPerfStats } from "./game/perfStats.js";
import { createPhone } from "./game/phone.js";
import { createPickups } from "./game/pickups.js";
import { createPois } from "./game/pois.js";
import { RIDE_HEIGHT, createPresentation } from "./game/presentation.js";
import { createProfile } from "./game/profile.js";
import { distanceTo, getDistrictAt, getPoi, isInsideShortcutZone } from "./game/queries.js";
import { createRoadblocks } from "./game/roadblocks.js";
import { createRunLoop } from "./game/runLoop.js";
import { createRunReset } from "./game/runReset.js";
import { createStyle } from "./game/style.js";
import { createScreenControl } from "./game/screenControl.js";
import { createSightCones } from "./game/sightCones.js";
import { createSimStep } from "./game/simStep.js";
import { createSpawnDirector } from "./game/spawnDirector.js";
import { createTagSystem } from "./game/tags.js";
import { createTargetGuide } from "./game/targetGuide.js";
import { createVehicleVisuals } from "./game/vehicleVisuals.js";
import { createWanted } from "./game/wanted.js";
import { createEventBus } from "./core/eventBus.js";
import { createModeHost } from "./core/modes.js";
import { createNotifier } from "./core/notify.js";
import { createScreenFocus, createScreens, syncScreenDom } from "./core/screens.js";
import { createFixedLoop, createFrameTrace } from "./core/loop.js";
import { createEffects } from "./effects.js";
import { createSplats } from "./render/splats.js";
import { createCar } from "./vehicles.js";
import { createViewFrustum } from "./util/frustum.js";
import { distanceSq } from "./util/math.js";
import { createOcclusion } from "./world/occlusion.js";

export function createGameRuntime({ scene, camera, renderer, world, ui, state, sharedMaterials, audio, lights, post, keepRunningHidden = false }) {
    const entities = { traffic: [], police: [], pickups: [], roadblocks: [], hazards: [], eventPickups: [] };
    const { traffic, police, pickups, roadblocks, hazards, eventPickups } = entities;
    const systems = {};
    const ctx = { scene, camera, renderer, world, ui, state, sharedMaterials, audio, lights, post, keepRunningHidden, entities, systems };

    // ---- Shared objects ------------------------------------------------------------------------------
    const effects = createEffects(scene);
    // Ground decals: police glow (all tiers), blob shadows and the headlight pool (tiers without shadows/spot).
    const splats = createSplats(scene);
    // The police and racer graph: the generated city's crossings, T-junctions and the diagonal (world/cityGen.js).
    const roadGraph = buildRoadGraph(world.city);
    // One set of view planes per step for traffic recycling and police spawns.
    const view = createViewFrustum(camera);
    // Buildings between the camera and the car dither away (CAM-3).
    const occlusion = createOcclusion(world);
    const playerCar = createCar(CAR_MODELS[state.playerModelIndex], sharedMaterials, { headlightSpot: true });
    playerCar.position.set(0, RIDE_HEIGHT.player, 0);
    scene.add(playerCar);
    // The player's drawn pose between the last two steps, shared by the camera, the audio listener and the shadow follow.
    const renderPose = state.renderPose ?? (state.renderPose = { x: 0, z: 0, rotation: 0 });

    // Screen transitions are announced on the bus; the overlays, inert and focus follow from there.
    const bus = createEventBus();
    const screens = createScreens({ state, bus });
    const followFocus = createScreenFocus({ ui, doc: document });
    bus.on("screen", (change) => {
        syncScreenDom(ui, change.to);
        followFocus(change);
        // Messages of the run or the garage have no place on the main menu.
        if (change.to === "menu") notifier.clear();
    });
    const notifier = createNotifier();
    const modes = createModeHost();

    /** A toast (core/notify.js), shown in the HUD's toast stack. */
    function notify(text, options) {
        notifier.notify(text, options);
    }

    Object.assign(ctx, { effects, splats, roadGraph, view, occlusion, playerCar, renderPose, bus, screens, notifier, modes, notify });

    // ---- Game modules (they find each other through ctx.systems) ---------------------------------------
    systems.feedback = createFeedback(ctx);
    systems.meshes = createMeshes(ctx);
    systems.economy = createEconomy(ctx);
    systems.wanted = createWanted(ctx);
    systems.cover = createCover(ctx);
    systems.spawnDirector = createSpawnDirector(ctx);
    systems.pickups = createPickups(ctx);
    systems.events = createEvents(ctx);
    systems.roadblocks = createRoadblocks(ctx);
    systems.hazards = createHazards(ctx);
    systems.destruction = createDestruction(ctx);
    systems.helicopter = createHelicopter(ctx);
    systems.style = createStyle(ctx);
    systems.pois = createPois(ctx);
    systems.environment = createEnvironment(ctx);
    systems.garage = createGarage(ctx);
    systems.profile = createProfile(ctx);
    systems.screenControl = createScreenControl(ctx);
    systems.phone = createPhone(ctx);
    systems.perfStats = createPerfStats(Object.assign(ctx, { frameTrace: createFrameTrace(120) }));
    systems.simStep = createSimStep(ctx);
    // Fixed 60 Hz steps with render interpolation (src/core/loop.js).
    ctx.loop = createFixedLoop({ step: systems.simStep.stepPhysics, savePrev: systems.simStep.savePrevPoses });
    // What the HUD draws on the minimap (stable array references, built once).
    ctx.hudView = { world, traffic, police, roadblocks, eventPickups, hazards, helicopter: systems.helicopter.mesh, toasts: notifier.list, inCover, race: modes.hud,
        // The heading-up minimap turns with the camera; the police system knows how wide its search fan is.
        get cameraYaw() {
            return systems.camera.yaw;
        },
        searchRadius: () => systems.police.searchRadius(),
        // The garage shows a refused purchase in its card.
        get shopRefusal() {
            return systems.garage.refusal;
        },
    };
    systems.targetGuide = createTargetGuide(ctx);
    systems.sightCones = createSightCones(ctx);
    systems.vehicleVisuals = createVehicleVisuals(ctx);
    systems.presentation = createPresentation(ctx);
    systems.frameLoop = createFrameLoop(ctx);
    systems.runReset = createRunReset(ctx);
    systems.run = createRunLoop(ctx);

    // ---- Actor and world systems (src/systems/, plain function injection) -------------------------------
    const { addScore, addCash, spendCash, addReputation, refreshProgress, getMaxHealth, getNitroMax, getHeatTier } = systems.economy;
    const { spawnPopup, spawnParticle, crashFx } = systems.feedback;
    const { updateWanted, registerTrafficCrash, reportRam } = systems.wanted;
    const { removeMesh } = systems.meshes;
    const { persistProfile } = systems.profile;
    const { createRoadblockMesh, spawnRoadblock } = systems.roadblocks;
    const playerDistanceTo = (x, z) => distanceTo(state, x, z);
    const poiById = (id) => getPoi(world, id);
    // Calls from one src/systems/ system into another are looked up late, so their creation order does not matter.
    const damagePlayer = (amount, source) => systems.player.damage(amount, source);
    const triggerNearMiss = (closeness) => systems.player.nearMiss(closeness);

    systems.camera = createCameraSystem({ state, camera, post, police });
    systems.weather = createWeatherSystem({ state, scene, renderer, lights, post, audio, world, effects });
    systems.tags = createTagSystem({ state, scene, world, addCash, addReputation, addScore, refreshProgress, notify, spawnParticle, spawnPopup });
    systems.race = createRaceSystem({
        state, scene, world, audio, sharedMaterials, roadGraph,
        getDistrictAt, distanceTo: playerDistanceTo, removeMesh,
        addCash, addReputation, addScore, refreshProgress, notify, spawnPopup, updateWanted,
    });
    systems.player = createPlayerSystem({
        state, world, ui, audio, effects, sharedMaterials, playerCar,
        isInsideShortcutZone: (x, z) => isInsideShortcutZone(world, x, z), getNitroMax, getMaxHealth, getDistrictAt,
        spawnParticle, addScore, spawnPopup, destroyObstacle: systems.destruction.destroyObstacle, crashFx, notify, persistProfile, updateWanted,
        endRun: systems.run.end,
        style: systems.style,
    });
    // The race is a mode: started by its event, stepped by the host, aborted by a run reset.
    modes.register("race", {
        enter: (event) => systems.race.start(event),
        update: (dt) => systems.race.update(dt),
        exit: () => systems.race.end(true),
        isActive: () => Boolean(state.race?.active),
        // The race chip of the HUD (ui/jobPanel.js).
        hud: () => (state.race ? {
            timer: state.race.timer,
            checkpoint: state.race.player.index,
            total: state.race.checkpoints.length,
            place: systems.race.place(),
            field: state.race.racers.length + 1,
        } : null),
    });
    systems.traffic = createTrafficSystem({
        traffic, police, state, world, camera, view, scene, sharedMaterials, isSpotBlocked: isTrafficSpotBlocked,
        roadblocks,
        triggerNearMiss, damagePlayer, crashFx, spawnParticle, registerTrafficCrash,
    });
    systems.missions = createMissionSystem({
        state, scene, sharedMaterials, roadblocks, roadGraph,
        audio, updateWanted, spawnPopup, notify, spendCash, distanceTo: playerDistanceTo, addScore, addCash, addReputation, refreshProgress,
        getNitroMax, getPoi: poiById, anchors: world.anchors, createRoadblockMesh, spawnParticle, removeMesh,
    });
    systems.police = createPoliceSystem({
        police, traffic, state, world, scene, sharedMaterials, roadGraph, getDistrictAt,
        distanceTo: playerDistanceTo, getHeatTier, refreshProgress, addScore, addCash, spawnRoadblock,
        spawnPopup, damagePlayer, crashFx, spawnParticle, notify, isInEscapeCover: systems.cover.isInEscapeCover, updateWanted,
        view, isSpotBlocked: isTrafficSpotBlocked, reportRam, isHiding: systems.pois.isHiding,
        stylePass: systems.style.pass,
    });

    /** For the HUD's "IN DECKUNG": the car is in escape cover or hiding at the safehouse. */
    function inCover() {
        return systems.cover.isInEscapeCover(state.player.x, state.player.z) || systems.pois.isHiding();
    }

    /** Roadblocks, hazards and the convoy, race and boss vehicles: recycled traffic never lands on them. */
    function isTrafficSpotBlocked(x, z, radius) {
        const taken = (body) => distanceSq(x, z, body.x, body.z) < (radius + (body.radius ?? 2.5) + 3) ** 2;
        for (let i = 0; i < roadblocks.length; i += 1) if (taken(roadblocks[i])) return true;
        for (let i = 0; i < hazards.length; i += 1) if (taken(hazards[i])) return true;
        for (let i = 0; i < eventPickups.length; i += 1) if (taken(eventPickups[i])) return true;
        const racers = state.race?.racers;
        if (racers) for (let i = 0; i < racers.length; i += 1) if (taken(racers[i])) return true;
        const boss = systems.missions.mover();
        return Boolean(boss && taken(boss));
    }

    return createRuntimeApi(ctx);
}

/** The public handle (window.__street.runtime): main.js, the bench, scenarios and the tests use it. */
function createRuntimeApi(ctx) {
    const { systems, state, entities, roadGraph, playerCar, splats, effects, loop, occlusion, screens, bus, modes, notifier, notify } = ctx;
    const { screenControl, garage, roadblocks, perfStats } = systems;
    return {
        reset: systems.runReset.reset,
        update: systems.frameLoop.update,
        prewarm: roadblocks.prewarm,
        police: systems.police,
        switchCar: screenControl.switchCarByKey,
        setHidden: screenControl.setHidden,
        startRun: systems.runReset.startRun,
        disableSaving: systems.profile.disableSaving,
        openMenu: screenControl.openMenu,
        resume: screenControl.resume,
        notify,
        openGarage: garage.openGarage,
        closeGarage: garage.closeGarage,
        buyUpgrade: garage.buyUpgrade,
        buyOrSelectCar: garage.buyOrSelectCar,
        setLookOption: garage.setLookOption,
        resetProfile: systems.profile.resetProfile,
        /** Jobs (src/data/jobs.js): what can be picked, and picking one for the current stage. */
        listJobs: () => systems.missions.listJobs(),
        selectJob: (id) => systems.missions.select(id),
        /** District new runs start in (null = lowest reputation). */
        setStartDistrict: (id) => systems.missions.setStartDistrict(id),
        /** The job phone: its offers, taking one (0..2) and the touch toggle. */
        jobOffers: () => systems.missions.offers(),
        phone: systems.phone,
        // Measurement and bench hooks (also used by the headless test runtime).
        simulate: systems.frameLoop.simulate,
        placePlayer: systems.presentation.placePlayer,
        /** Sets the heat level directly (bench scenes, tests). */
        setHeat: (level) => systems.wanted.updateWanted(level),
        setWeather: systems.environment.setWeather,
        spawnRoadblock: roadblocks.spawnRoadblock,
        spawnPickup: systems.pickups.spawnPickup,
        spawnSpikeStrip: systems.hazards.spawnSpikeStrip,
        heliLight: systems.helicopter.heliLight,
        damagePlayer: systems.player.damage,
        perfSnapshot: perfStats.perfSnapshot,
        entityCounts: perfStats.entityCounts,
        entities,
        roadGraph,
        trafficSystem: systems.traffic,
        playerCar,
        splats,
        effects,
        /** Measuring runs (bench, scenarios, tests): switches the arrest off or on again (survives resets). */
        setBustEnabled: systems.run.setBustEnabled,
        /** Ends the night as "busted", "wrecked" or "dawn" (dev hook, tests). */
        endRun: systems.run.end,
        /** Bench/tests: freeze police, pickup, roadblock and event spawns (steady-state measurements). */
        setSpawnsFrozen(frozen) {
            state.spawnsFrozen = Boolean(frozen);
        },
        missions: systems.missions,
        // Fixed-step clock and chase camera (tests, F3).
        loop,
        cameraRig: systems.camera,
        occlusion,
        // Architecture handles (tests; Phase 6b hooks its run loop onto the bus and the modes).
        screens,
        bus,
        modes,
        notifier,
        // Dev-only handles for in-browser checks.
        debug: import.meta.env?.DEV
            ? { startRace: (event) => modes.start("race", event), tags: systems.tags.tags, traffic: entities.traffic, police: entities.police, missions: systems.missions, splats, effects }
            : null,
    };
}
