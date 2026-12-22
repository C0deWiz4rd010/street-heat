import { createHelicopterState } from "./ai/helicopter.js";
import { CAR_MODELS, CONTRACTS, DISTRICTS, UPGRADES, WEATHER_MODES } from "./config.js";
import { SAVE_VERSION, emptyUpgrades, loadProfile } from "./save.js";
import { SETTINGS_VERSION } from "./settings.js";
import { NIGHT_SECONDS, nightLabel } from "./systems/night.js";
import { normalizeLook, resolveLook } from "./data/looks.js";
import { random } from "./core/rng.js";
import { newRun } from "./game/run.js";
import { newPopups } from "./game/feedback.js";
import { newPhone } from "./game/phone.js";
import { createStyleState } from "./scoring.js";

/** Id of the car the player drives (falls back to the first car for an out-of-range index). */
export function selectedCarId(state) {
    return (CAR_MODELS[state.playerModelIndex] ?? CAR_MODELS[0]).id;
}

/** The selected car's entry of a per-car map, created on first use. */
function carEntry(map, id, make) {
    return map[id] ?? (map[id] = make());
}

/**
 * Car Mastery (Save v5): upgrades and looks are kept per car in state.carUpgrades / state.carLooks.
 * state.upgrades and state.look stay the read and write path for all game code and always mean the selected
 * car's entry, so deriveSpec, the garage and the tuning parts follow a car switch without extra wiring.
 */
function defineCarAccessors(state) {
    Object.defineProperty(state, "upgrades", {
        enumerable: true,
        configurable: true,
        get() { return carEntry(this.carUpgrades, selectedCarId(this), () => emptyUpgrades(UPGRADES)); },
        set(value) { this.carUpgrades[selectedCarId(this)] = value; },
    });
    Object.defineProperty(state, "look", {
        enumerable: true,
        configurable: true,
        get() { return carEntry(this.carLooks, selectedCarId(this), () => normalizeLook()); },
        set(value) { this.carLooks[selectedCarId(this)] = value; },
    });
    return state;
}

const copyEach = (map) => Object.fromEntries(Object.entries(map).map(([id, value]) => [id, { ...value }]));

/** Writes a loaded (sanitized) profile into the state: start-up and "Profil löschen" share this. */
export function applyProfile(state, profile) {
    state.profile = profile;
    state.cash = profile.cash;
    state.bestScore = profile.bestScore;
    state.playerModelIndex = Math.max(0, CAR_MODELS.findIndex((car) => car.id === profile.selectedCarId));
    state.unlockedCars = [...profile.unlockedCars];
    state.carUpgrades = copyEach(profile.upgrades);
    state.carLooks = copyEach(profile.looks);
    state.unlocks = [...profile.unlocks];
    state.reputation = { ...profile.rep };
    state.districtUnlocks = { jobs: [...profile.districtUnlocks.jobs], hideouts: [...profile.districtUnlocks.hideouts] };
    state.medals = copyEach(profile.medals);
    state.tags = [...profile.tags];
    state.achievements = [...profile.achievements];
    state.lifetime = { ...profile.lifetime };
    return state;
}

/** The v5 profile to store for the current state (persistProfile/flushProfile). */
export function profileFromState(state) {
    return {
        version: SAVE_VERSION,
        cash: Math.max(0, Math.round(state.cash)),
        bestScore: Math.max(state.bestScore, Math.round(state.score)),
        unlockedCars: [...state.unlockedCars],
        selectedCarId: selectedCarId(state),
        upgrades: copyEach(state.carUpgrades),
        looks: copyEach(state.carLooks),
        unlocks: [...state.unlocks],
        rep: { ...state.reputation },
        districtUnlocks: { jobs: [...state.districtUnlocks.jobs], hideouts: [...state.districtUnlocks.hideouts] },
        medals: copyEach(state.medals),
        tags: [...state.tags],
        contract: { id: state.contract.id, progress: state.contract.progress, claimed: state.contract.claimed },
        achievements: [...state.achievements],
        lifetime: { ...state.lifetime },
        settingsVersion: SETTINGS_VERSION,
    };
}

/**
 * The resolved look (option objects) of state.look and state.unlocks, cached in state.resolvedLook and only
 * rebuilt when the look object or the unlock list changed (PERF-R6: no resolveLook per frame or nitro step).
 */
export function currentLook(state) {
    const cache = state.lookCache ?? (state.lookCache = { look: null, unlocks: null, unlockCount: -1 });
    if (cache.look !== state.look || cache.unlocks !== state.unlocks || cache.unlockCount !== state.unlocks.length || !state.resolvedLook) {
        cache.look = state.look;
        cache.unlocks = state.unlocks;
        cache.unlockCount = state.unlocks.length;
        state.resolvedLook = resolveLook(state.look, state.unlocks);
    }
    return state.resolvedLook;
}

export function createInitialState() {
    const profile = loadProfile(CAR_MODELS, UPGRADES);
    const state = {
        score: 0,
        running: true,
        // The record to beat in this run (BUG-SCORE1).
        runStartBest: 0,
        // Tonight's unsecured loot, arrest timer and result (game/run.js); state.cash is the banked money.
        run: newRun(),
        // 0..1 while R is held for a restart (input.js).
        restartHold: 0,
        screen: "menu",
        // Cached resolveLook(look, unlocks), see currentLook().
        resolvedLook: null,
        lookCache: null,
        // Bumped on every upgrade purchase and unlock: the player car re-checks its tuning parts only then.
        upgradeVersion: 0,
        // Bench/tests: freezes police, pickup, roadblock and event spawns (steady-state allocation scenario).
        spawnsFrozen: false,
        race: null,
        // District the player wants new runs to start in; null = lowest reputation (jobs: startDistrictFor).
        startDistrict: null,
        player: {
            x: 0,
            z: 0,
            rotation: 0,
            speed: 0,
            vx: 0,
            vz: 0,
            speedMag: 0,
            health: 100,
            // Skid mark spacing of this emitter (effects.addSkid); declared so the shape never changes.
            skidX: Infinity,
            skidZ: Infinity,
            nitro: 18,
            drift: 0,
            driftSessionScore: 0,
            driftActive: false,
            gripBlend: 0,
            yawRate: 0,
            slipAngle: 0,
            analogSteer: 0,
            // Walls and props crash at most once per 0.35 s (DRIVE-4).
            wallHitCooldown: 0,
            inShortcut: false,
            regenCooldown: 0,
        },
        // The player's drawn pose between the last two physics steps (game/presentation.js syncVisuals):
        // camera, audio listener and shadow follow read this, never the raw step pose.
        renderPose: { x: 0, z: 0, rotation: 0 },
        wanted: {
            level: 0,
            status: "CLEAR",
            decay: 0,
            tier: "CLEAR",
            // EMP: seconds the heat decay stays slowed; intel: seconds the police show on the minimap.
            emp: 0,
            intel: 0,
            // Witness rules (game/wanted.js), in simulation seconds.
            clock: 0,
            speeding: 0,
            ramCooldown: 0,
            crashCooldown: 0,
            crashLog: [],
            // Pressure wave units on top of the heat tier, and how long they stay (s).
            bonusUnits: 0,
            bonusTimer: 0,
            // Where a cop last saw the player, shared by all cops; t is the police clock, -1 = never.
            lastSeen: { x: 0, z: 0, vx: 0, vz: 0, t: -1 },
        },
        mission: {
            failed: false,
            failTimer: 0,
            failCost: 0,
            stage: 1,
            // Set up by systems/missions.js set() (jobs: src/data/jobs.js).
            jobId: "courier",
            type: "courier",
            phase: "pickup",
            target: 1,
            progress: 0,
            timer: 60,
            startTimer: 60,
            from: null,
            to: null,
            cargo: false,
            // Phase progress in seconds (cracking, hacking, surviving) and the getaway's unseen time.
            elapsed: 0,
            unseen: 0,
            spotted: false,
            districtId: DISTRICTS[0].id,
            districtName: DISTRICTS[0].name,
            chainName: "Kurier",
            chainStep: 1,
            chainLength: 3,
            description: "Hol das Paket und liefere es ab.",
            collisionCount: 0,
            repairCount: 0,
            turnInReady: false,
            cashoutMultiplier: 1,
            riskLevel: 0,
            maxRiskLevel: 2,
            isBoss: false,
            // Schedule: regular jobs and bosses already left this run (jobSlot in data/jobs.js).
            chainIndex: 0,
            bossCounter: 0,
            slotBoss: false,
            // District this run's schedule starts in.
            startDistrict: DISTRICTS[0].id,
            // A failed job forfeits the chain bonus; the first retry of a stage is free.
            chainFailed: false,
            retryUsed: false,
            bonus: {
                id: "quickFinish",
                label: "Tempo-Bonus",
                description: "Schliesse den Auftrag schnell ab.",
                target: 18,
                reward: 180,
                progress: 0,
                completed: false,
            },
        },
        combo: {
            chain: 0,
            multiplier: 1,
            timer: 0,
            best: 0,
            driftBank: 0,
            driftScore: 0,
        },
        contract: {
            id: profile.contract?.id ?? CONTRACTS[Math.floor(random() * CONTRACTS.length)].id,
            base: 0,
            progress: profile.contract?.progress ?? 0,
            completed: false,
            claimed: profile.contract?.claimed ?? false,
        },
        stats: {
            pickups: 0,
            missions: 0,
            missionsLowHeat: 0,
            roadblocks: 0,
            closeCalls: 0,
            highHeatCloseCalls: 0,
            propsDestroyed: 0,
            events: 0,
            driftScore: 0,
            tagsRun: 0,
            tagsByDistrict: {},
            cashEarned: 0,
            newRecord: false,
            unlocked: [],
            breakdown: { drift: 0, nearMiss: 0, pickups: 0, props: 0, missions: 0, events: 0, escape: 0, other: 0 },
        },
        helicopter: createHelicopterState(),
        district: DISTRICTS[0],
        weather: {
            mode: "clear",
            label: WEATHER_MODES.clear.label,
            timer: 32,
            intensity: 0,
        },
        // Permanent night: cycle 0 (22:00) .. 2 (dawn); see systems/night.js.
        time: {
            phase: "night",
            label: nightLabel(0),
            labelKey: -1,
            timer: NIGHT_SECONDS,
            cycle: 0,
        },
        worldEvent: {
            active: false,
            label: "Ruhige Strassen",
            timer: 18,
            x: 0,
            z: 0,
        },
        debug: {
            enabled: false,
            fps: 0,
            entities: 0,
            drawCalls: 0,
            triangles: 0,
            geometries: 0,
            textures: 0,
            // Physics steps run in the last frame (F3 "Schritte/Frame").
            stepsPerFrame: 0,
        },
        actionPrompt: "",
        cameraShake: 0,
        garageCooldown: 0,
        safehouseBribeCooldown: 0,
        roadblockCooldown: 0,
        lastTurnInput: 0,
        nearMiss: { count: 0, timer: 0, streak: 0, streakTimer: 0 },
        // Nearest audible cop (pickSirenTargets: no unrevealed, leaving or patrolling ones), for siren and Doppler.
        nearestPoliceDistance: Infinity,
        // Radial closing speed of the nearest cop (m/s, + = closer) and its id, both from the fixed step (AUD-3).
        nearestPoliceClosing: 0,
        nearestPoliceId: null,
        popups: newPopups(),
        // The job phone (game/phone.js).
        phone: newPhone(),
        // Reputation at the start of the night: the results screen counts what was gained. Kept outside stats.
        repStart: {},
        // Nitro style system (scoring.js): drift trail, move chain and slipstream.
        style: createStyleState(),
        // Phase 6.1: Provoke mechanic
        provoke: {
            cooldown: 0,
            active: 0,        // remaining boost duration
            fxTimer: 0,       // camera FX flash
        },
        // Phase 6.2: clean-escape tracking
        cleanEscape: {
            elapsed: 0,       // game-time seconds since heat 4 was reached
            active: false,
            // Already started since the heat was last 0.
            spent: false,
            crashes: 0,
        },
        // Phase 6.3: per-mission modifiers
        modifiers: {
            nightOnly: false,
            noBrake: false,
            forcedPursuit: false,
            timeAttack: false,
            id: null,
            reward: 1,
            label: "",
        },
        // Phase 5.3: police role assignments keyed by agent id
        policeAssignmentTimer: 0,
    };
    return defineCarAccessors(applyProfile(state, profile));
}
