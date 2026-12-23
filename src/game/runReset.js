import { resetHelicopter } from "../ai/helicopter.js";
import { CAR_MODELS, CONFIG, HEAT_TIERS, WEATHER_MODES } from "../config.js";
import { maxHealth } from "../economy.js";
import { renderHud } from "../ui.js";
import { resetNight } from "../systems/night.js";
import { currentLook } from "../state.js";
import { releaseFarModels, replaceCarModel } from "../vehicles.js";
import { getDistrictAt } from "./queries.js";
import { newRun } from "./run.js";
import { newPopups } from "./feedback.js";
import { newPhone } from "./phone.js";
import { createStyleState } from "../scoring.js";
import { RIDE_HEIGHT } from "./presentation.js";

/**
 * Every plain state field a new run starts from; the player stands at `spawn`. Pure: no meshes, no entities,
 * no randomness (the contract draw and the systems' own resets are done by reset() below).
 */
export function resetRunState(state, spawn) {
    state.score = 0;
    state.running = true;
    state.runStartBest = state.bestScore;
    state.run = newRun();
    state.player.x = spawn.x;
    state.player.z = spawn.z;
    state.player.rotation = spawn.rotation;
    state.player.speed = 0;
    state.player.vx = 0;
    state.player.vz = 0;
    state.player.speedMag = 0;
    state.player.health = maxHealth(state.upgrades);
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
    state.player.regenCooldown = 0;
    state.player.damageTimer = 0;
    state.player.skidX = Infinity;
    state.player.skidZ = Infinity;
    state.lastTurnInput = 0;
    state.popups = newPopups();
    state.phone = newPhone();
    state.style = createStyleState();
    state.nearMiss = { count: 0, timer: 0, streak: 0, streakTimer: 0 };
    state.nearestPoliceDistance = Infinity;
    state.nearestPoliceClosing = 0;
    state.nearestPoliceId = null;
    state.provoke = { cooldown: 0, active: 0, fxTimer: 0 };
    state.cleanEscape = { elapsed: 0, active: false, spent: false, crashes: 0 };
    state.policeAssignmentTimer = 0;
    state.miniPursuitTimer = 0;
    state.wallSlide = 0;
    state.wanted.level = 0;
    state.wanted.status = "CLEAR";
    state.wanted.decay = 0;
    state.wanted.emp = 0;
    state.wanted.intel = 0;
    state.wanted.tier = HEAT_TIERS[0].name;
    state.wanted.clock = 0;
    state.wanted.speeding = 0;
    state.wanted.ramCooldown = 0;
    state.wanted.crashCooldown = 0;
    state.wanted.crashLog = [];
    state.wanted.bonusUnits = 0;
    state.wanted.bonusTimer = 0;
    state.wanted.lastSeen = { x: 0, z: 0, vx: 0, vz: 0, t: -1 };
    state.combo.chain = 0;
    state.combo.multiplier = 1;
    state.combo.timer = 0;
    state.combo.driftBank = 0;
    state.combo.driftScore = 0;
    state.combo.best = 0;
    state.combo.maxTimer = 0;
    resetHelicopter(state.helicopter);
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
    state.repStart = { ...state.reputation };
    state.stats.unlocked = [];
    state.stats.breakdown = { drift: 0, nearMiss: 0, pickups: 0, props: 0, missions: 0, events: 0, escape: 0, other: 0 };
    state.stats.tagsRun = 0;
    state.stats.tagsByDistrict = {};
    state.garageCooldown = 0;
    state.safehouseBribeCooldown = 0;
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
    state.weather.wetness = 0;
    resetNight(state.time);
    state.district = getDistrictAt(spawn.x, spawn.z);
}

/** Starting a run over: state, systems, entities and the first spawns. */
export function createRunReset(ctx) {
    const { world, ui, state, sharedMaterials, screens, modes, notifier, effects, loop, frameTrace, occlusion, hudView, playerCar, systems, notify } = ctx;
    const { pickups, traffic, roadblocks, hazards, eventPickups } = ctx.entities;

    function reset(options = {}) {
        // Run start: the central boulevard crossing (world/anchors.js playerSpawn).
        const spawn = world.anchors.playerSpawn;
        // Restarting (or leaving through the menu) gives up what was not banked.
        const forfeited = state.run.loot;
        // The abandoned run's score still counts for the record.
        state.bestScore = Math.max(state.bestScore, Math.round(state.score));
        resetRunState(state, spawn);
        screens.set(options.showMenu ? "menu" : "playing");
        const expired = systems.economy.rollContract();
        modes.stop();
        systems.helicopter.reset();
        currentLook(state);
        // Toasts of the last run are gone; the greeting is the first one.
        notifier.clear();
        notify(options.showMenu ? "Wähle einen Run oder prüfe die Garage." : "Direkt im Spiel. Fahre los.", { duration: 2.8, key: "run" });
        if (expired) notify(`Tagesziel verfallen: ${expired}. Dafür sind nicht mehr genug Tags übrig.`, { priority: "critical", duration: 3, key: "contract" });
        if (forfeited > 0) notify(`Neustart: $${forfeited} Beute verfallen.`, { priority: "critical", duration: 3, key: "forfeit" });
        systems.missions.clearBoss();

        replaceCarModel(playerCar, CAR_MODELS[state.playerModelIndex], sharedMaterials);
        playerCar.position.set(spawn.x, RIDE_HEIGHT.player, spawn.z);
        playerCar.rotation.y = spawn.rotation;
        systems.presentation.snapPlayerPose();
        loop.reset();
        frameTrace.reset();
        systems.camera.snap();
        occlusion.reset();
        systems.targetGuide.reset();

        pickups.length = 0;
        systems.police.reset();
        systems.meshes.clearEntities(traffic);
        systems.meshes.clearEntities(roadblocks);
        systems.meshes.clearEntities(hazards);
        systems.meshes.clearEntities(eventPickups);
        releaseFarModels();
        effects.clear();
        // Every prop destroyed in the last run stands again (BUG-RESET1).
        world.restoreObstacles?.();

        systems.missions.start();
        for (let index = 0; index < CONFIG.pickups.startCount; index += 1) systems.pickups.spawnPickup();
        for (let index = 0; index < CONFIG.traffic.startCount; index += 1) systems.traffic.spawn();
        systems.weather.apply();
        systems.profile.persistProfile();
        renderHud(ui, state, hudView);
    }

    function startRun() {
        reset({ showMenu: false });
    }

    return { reset, startRun };
}
