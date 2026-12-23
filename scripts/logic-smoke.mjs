// Logic smoke suite. `npm test` (scripts/test.mjs) runs it in parallel shares; `npm run test:serial` runs it in one
// process. It is started directly with node, not through the test-runner child process.
import assert from "node:assert/strict";
import { after, before, beforeEach, describe as nodeDescribe, it } from "node:test";
import { readdirSync, readFileSync } from "node:fs";
import { execFile, execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { createFocusTree, createStubElement, domWrites, fireEvent, installDomStub, resetDomWrites, totalDomWrites } from "./lib/domStub.mjs";
import { createAudioParam, installAudioMock } from "./lib/audioMock.mjs";
import { allocInFreshProcess, createHeadlessRuntime, hashInFreshProcess, weaveInFreshProcess } from "./lib/headlessRuntime.mjs";

// Browser stand-ins must exist before any game module is imported.
const dom = installDomStub();

const { ACHIEVEMENTS, CAR_MODELS, CONTRACTS, DISTRICTS, HEAT_TIERS, PICKUP_TYPES, POLICE_UNITS, RACE, REPUTATION_TIERS, SURFACES, TAGS_PER_DISTRICT, UPGRADES, VEHICLE_PHYSICS, WEATHER_MODES, WORLD_EVENTS } = await import("../src/config.js");
const save = await import("../src/save.js");
const { SAVE_VERSION, clearProfile, createDefaultProfile, loadProfile, sanitizeProfile, saveProfile } = save;
const { createInitialState, profileFromState } = await import("../src/state.js");
const { addCollisionSpin, addPitSpin, applyOffroadPerk, applySpeedFactor, cancelNormalVelocity, damageLevel, deriveSpec, glancingWallImpact, headOnDamp, playerRadius, stepVehicle, surfaceAt, trackDriftSession, vehicleRadius, wheelbaseTurnFactor } = await import("../src/physics/vehicle.js");
const { buildRoadGraph, findPath, hasLineOfSight, nearestNode, nextWaypoint, searchPath, seesTarget } = await import("../src/ai/police.js");
const { buildGrid } = await import("../src/world/collision.js");
const cityGen = await import("../src/world/cityGen.js");
const jobs = await import("../src/data/jobs.js");
const { BOSS_JOBS, JOBS, JOB_MODIFIERS, jobSlot } = jobs;
const { routeLength } = await import("../src/game/jobPath.js");
const { TAKEDOWN, stepTakedown } = await import("../src/game/takedown.js");
const { carRequirement, generateTags, reputationTier } = await import("../src/progression.js");
const { SETTINGS_DEFAULTS, SETTINGS_VERSION, createSettings, normalizeSettings, storedSettingsVersion } = await import("../src/settings.js");
const { ONBOARDING_STEPS, createOnboarding } = await import("../src/onboarding.js");
const { PAINT_JOBS, FINISHES, LIVERIES, LOOK_GROUPS, DEFAULT_LOOK, normalizeLook, resolveLook, isUnlocked } = await import("../src/data/looks.js");
const { averageEventCash, economyTable, estimateRunCash, maxHealth, nightIncome, nitroCapacity } = await import("../src/economy.js");
const { ENGINE_TONES, engineToneFor } = await import("../src/engineTones.js");
const music = await import("../src/music.js");
const { SIREN_MODES, sirenLevelFor, sirenModeFor } = await import("../src/siren.js");
const { DEFAULT_BINDINGS, RESERVED_KEYS, normalizeBindings, rebind, translateKey } = await import("../src/bindings.js");
const { PAD, deadzone, readGamepad, rumbleFor, triggersToAxis } = await import("../src/gamepad.js");
const { createInput, rampSteer, stickDeadzone } = await import("../src/input.js");
const { countBustCops, newRun, settleRun, stepBust } = await import("../src/game/run.js");
const { driftAngleScale, driftCounterMult, smoothAnalogSteer } = await import("../src/systems/player.js");
const { axisVelocity, axisYaw, clamp: clampValue, distanceSq: distSq, turnToward, wrapAngle } = await import("../src/util/math.js");
const { COMBO_MAX_MULTIPLIER, comboMultiplier, heatDecayDelay, registerCombo, stepHeatDecay, tickCombo,
    DRIFT_SEGMENT, STYLE, createStyleState, inWake, linkStyle, stepDriftTrail } = await import("../src/scoring.js");
const fleet = await import("../src/data/vehicles.js");
const { BODY_ARCHETYPES, SHOWCASE_OVERRIDES, archetypeFor, archetypeId, sideContour, wheelLayout } = fleet;
const THREE_LIB = await import("three");
const { createCar, createMaterial: makeMaterial, setCarLod } = await import("../src/vehicles.js");
const parts = await import("../src/vehicleParts.js");
const { createProfiler, installShadowCounter, mean, percentile } = await import("../src/core/profiler.js");
const { DEFAULT_SEED, currentSeed, installSeededRandom, mulberry32, restoreRandom } = await import("../src/core/rng.js");
const { createSimDt, readUrlOverrides } = await import("../src/core/urlOverrides.js");
const { createAudioDirector } = await import("../src/audio.js");
const { CONFIG, POIS, canonicalDistrictId } = await import("../src/config.js");
const { insideBuilding, obstacleAt } = await import("../src/world/spatial.js");
const { createFakeInput } = await import("../src/core/fakeInput.js");
const { RECYCLE_DISTANCE, RECYCLE_JAM_SECONDS, RECYCLE_RING, RECYCLE_STAND_SECONDS } = await import("../src/systems/traffic.js");
const { LANE_OFFSETS, buildLaneGraph, chooseNextEdge, turnControl } = await import("../src/world/lanes.js");
const { frustumPlanes, sphereInFrustum } = await import("../src/util/frustum.js");
const { minimapArrowAngle, minimapCopStyle, minimapEdgeArrow, minimapHeadingUp, minimapRotation, worldToMinimap } = await import("../src/util/minimap.js");
const { renderMinimap } = await import("../src/ui/minimap.js");
const { createDomCounter, domCounter, setClass, setHTML, setNumber, setOpacity, setScaleX, setText } = await import("../src/ui/dom.js");
const { HUD_HZ, isCounting, skipCount } = await import("../src/ui.js");
const { promptKey, promptText, setInputDevice, setPromptBindings, TOUCH_LABELS } = await import("../src/inputGlyphs.js");
const { DRIVING_MARKUP } = await import("../src/ui/mount.js");
const { controlRows } = await import("../src/ui/controls.js");
const { analyzeLayout } = await import("../src/core/layoutCheck.js");
const { countValue } = await import("../src/ui/countUp.js");
const garageUi = await import("../src/ui/garage.js");
const { createGaragePreview } = await import("../src/garagePreview.js");
const { confirmFocus, moveFocus } = await import("../src/menuNav.js");
const { offerText } = await import("../src/ui/phone.js");
const { PARAM_EPSILON, jumpParam, setParam } = await import("../src/audio/params.js");
const { createEventBus } = await import("../src/core/eventBus.js");
const { createModeHost } = await import("../src/core/modes.js");
const { MAX_TOASTS, createNotifier } = await import("../src/core/notify.js");
const { SCREENS, SCREEN_ROOTS, createScreens, garageKeysAllowed, inRun, isSimulating, syncScreenDom } = await import("../src/core/screens.js");

// Shared fixtures
const builderMaterials = {
    glass: new THREE_LIB.MeshStandardMaterial({ color: "#a9d9ff" }),
    tire: new THREE_LIB.MeshStandardMaterial({ color: "#08090a" }),
    dark: makeMaterial("#10151c"),
};
const cityDistricts = DISTRICTS.map((district) => district.id);
let rngSeed = 11;
const seeded = () => {
    rngSeed = (rngSeed * 16807) % 2147483647;
    return rngSeed / 2147483647;
};
const countMeshes = (object) => {
    let meshCount = 0;
    object.traverse((node) => { if (node.isMesh) meshCount += 1; });
    return meshCount;
};

// TEST_SHARD (set by scripts/test.mjs) picks a share of the top-level suites: "i/n" or "timing". Unset runs all.
// Every suite starts with the same `seeded()` stream and the default NPC shadow switch (a tier test may have changed
// it), so results do not depend on which suites ran before it in the same process.
const TIMING_SUITES = new Set(["police AI", "model reader timing (Phase 8b-1)"]);
const shard = process.env.TEST_SHARD ?? "";
let suiteDepth = 0;
let suitesSeen = 0;
let suitesRun = 0;
let shardSlot = 0;
function inShard(name) {
    if (!shard) return true;
    if (TIMING_SUITES.has(name)) return shard === "timing";
    const slot = shardSlot++;
    if (shard === "timing") return false;
    const [index, total] = shard.split("/").map(Number);
    return slot % total === index;
}
function describe(name, body) {
    const nested = suiteDepth > 0;
    if (!nested) {
        suitesSeen += 1;
        if (!inShard(name)) return;
        suitesRun += 1;
    }
    nodeDescribe(name, () => {
        if (!nested) before(async () => {
            rngSeed = 11;
            // Prompts start in keyboard terms with the default keys, whatever an earlier suite pressed.
            setInputDevice("keyboard");
            setPromptBindings(DEFAULT_BINDINGS);
            (await import("../src/vehicles.js")).setNpcShadowsEnabled(true);
        });
        suiteDepth += 1;
        try { body(); } finally { suiteDepth -= 1; }
    });
}
if (shard) process.on("exit", () => console.log(`[shard] suites ${suitesRun} of ${suitesSeen}`));

describe("environment", () => {
    it("runs with --expose-gc (use npm test)", () => {
        assert.equal(typeof gc, "function", "gc() is missing: run the suite through `npm test`, which passes --expose-gc");
    });
});

describe("config and save", () => {
    it("config tables are consistent", () => {
        assert.equal(new Set(CAR_MODELS.map((car) => car.id)).size, CAR_MODELS.length, "car ids must be unique");
        assert.equal(new Set(DISTRICTS.map((district) => district.id)).size, DISTRICTS.length, "district ids must be unique");
        assert.ok(DISTRICTS.every((district) => district.traffic > 0), "district traffic weights must stay positive");
        assert.ok(DISTRICTS.every((district) => district.cashMultiplier > 0), "district cash multipliers must stay positive");
        assert.ok(DISTRICTS.every((district) => district.eventRate > 0), "district event rates must stay positive");
        assert.ok(DISTRICTS.every((district) => district.pickupWeights && district.eventWeights), "district effect tables must be configured");
        assert.ok(DISTRICTS.every((district) => Object.keys(district.eventWeights).length >= 6), "districts should support the expanded event pool");
        assert.equal(HEAT_TIERS.length, 6, "heat tiers should cover levels 0-5");
        assert.ok(Object.values(WEATHER_MODES).every((weather) => weather.grip > 0 && weather.grip <= 1), "weather grip values must be usable");
        assert.ok(WEATHER_MODES.storm, "storm weather mode must exist");
        assert.ok(WORLD_EVENTS.every((event) => event.score > 0), "world events need score rewards");
        assert.ok(WORLD_EVENTS.some((event) => event.id === "vipConvoy" && event.kind === "convoy"), "vip convoy event must exist");
        assert.ok(WORLD_EVENTS.some((event) => event.id === "streetRace" && event.kind === "race"), "street race event must exist");
        assert.ok(WORLD_EVENTS.some((event) => event.id === "roadClosure" && event.kind === "closure"), "road closure event must exist");
        assert.ok(WORLD_EVENTS.some((event) => event.id === "hiddenCache" && event.kind === "stash"), "hidden cache event must exist");
        assert.ok(CONTRACTS.every((contract) => contract.target > 0 && contract.reward > 0), "contracts need targets and rewards");
        assert.ok(ACHIEVEMENTS.every((achievement) => achievement.target > 0 && achievement.reward > 0), "achievements need targets and rewards");
        assert.equal(PICKUP_TYPES.emp.emp, true, "EMP pickup must be configured");
    });

    it("a saved profile loads back into a fresh state", () => {
        const fresh = createDefaultProfile(CAR_MODELS, UPGRADES);
        fresh.cash = 1234;
        fresh.unlockedCars.push(CAR_MODELS[1].id);
        fresh.selectedCarId = CAR_MODELS[1].id;
        fresh.upgrades[CAR_MODELS[1].id].engine = 2;
        fresh.achievements.push("firstMission");
        fresh.lifetime.pickups = 9;
        saveProfile(fresh);
        const loaded = loadProfile(CAR_MODELS, UPGRADES);
        assert.equal(loaded.cash, 1234);
        assert.equal(loaded.selectedCarId, CAR_MODELS[1].id);
        assert.equal(loaded.upgrades[CAR_MODELS[1].id].engine, 2);
        assert.equal(loaded.upgrades[CAR_MODELS[0].id].engine, 0, "upgrades are kept per car");
        assert.equal(loaded.achievements.includes("firstMission"), true);
        assert.equal(loaded.lifetime.pickups, 9);

        const state = createInitialState();
        assert.equal(state.cash, 1234);
        assert.equal(state.playerModelIndex, 1);
        assert.equal(state.upgrades.engine, 2);
        assert.equal(state.achievements.includes("firstMission"), true);
        assert.equal(state.lifetime.pickups, 9);
        assert.equal(state.time.phase, "night", "permanent night (Phase 3)");
        assert.equal(state.time.cycle, 0);
        assert.equal(state.player.inShortcut, false);
        assert.equal(typeof state.mission.bonus.id, "string");
        assert.equal(state.mission.cashoutMultiplier, 1);
        assert.equal(state.mission.isBoss, false);
    });
});

describe("vehicle physics", () => {
    const dt = 1 / 60;
    const deg = (radians) => (radians * 180) / Math.PI;
    const NONE = { forward: false, reverse: false, handbrake: false, turn: 0, throttleAmount: 1, brakeAmount: 1 };
    const ctlOf = (overrides) => ({ ...NONE, ...overrides });
    const levelUpgrades = (level) => ({ engine: level, grip: level, nitro: level, armor: level });
    const specFor = (model, level = 0, surface = SURFACES.road, upgrades = levelUpgrades(level)) => deriveSpec(model, { upgrades, weatherGrip: 1, surface });
    const rolling = (speed) => ({ vz: speed, speed, speedMag: speed });

    /**
     * Headless test course: runs the game's own stepVehicle (TEST-1/phys), so the harness cannot drift from player.js.
     * `ctl` is a control object or a function of the step index; `onStep(p, i, yaw)` sees every step.
     */
    function drive(model, ctl, seconds, { start = {}, surface = SURFACES.road, level = 0, upgrades, boostedMax, onStep } = {}) {
        const spec = specFor(model, level, surface, upgrades ?? levelUpgrades(level));
        const p = { x: 0, z: 0, rotation: 0, vx: 0, vz: 0, speed: 0, speedMag: 0, drift: 0, gripBlend: 0, yawRate: 0, slipAngle: 0, ...start };
        const out = { fwd: 0, lat: 0, fwdX: 0, fwdZ: 1, latX: 1, latZ: 0, sliding: false };
        let peakDrift = 0;
        for (let i = 0; i < Math.round(seconds * 60); i += 1) {
            const before = p.rotation;
            stepVehicle(p, typeof ctl === "function" ? ctl(i) : ctl, spec, boostedMax ?? spec.maxSpeed, dt, out);
            p.x += p.vx * dt;
            p.z += p.vz * dt;
            peakDrift = Math.max(peakDrift, p.drift);
            onStep?.(p, i, (p.rotation - before) / dt);
        }
        return { p, spec, peakDrift };
    }

    /** Every player car at upgrade level 0 and 4. */
    const EVERY_CAR = CAR_MODELS.flatMap((model) => [0, 4].map((level) => ({ model, level, label: `${model.id} L${level}` })));

    it("every car accelerates, brakes, turns and drifts", () => {
        for (const model of CAR_MODELS) {
            const full = drive(model, ctlOf({ forward: true }), 8);
            assert.ok(full.p.speed > model.maxSpeed * 0.8, `${model.id} should reach 80% top speed in 8 s (got ${full.p.speed.toFixed(1)})`);
            assert.ok(full.p.speed <= full.spec.maxSpeed + 0.01, `${model.id} must not exceed its top speed`);
            const turned = drive(model, ctlOf({ forward: true, turn: 1 }), 2, { start: rolling(10) });
            assert.ok(turned.p.rotation > 0.3, `${model.id} should yaw left when steering left`);
            const slide = drive(model, ctlOf({ handbrake: true, turn: 1 }), 2, { start: rolling(model.maxSpeed) });
            assert.ok(slide.peakDrift > 0.3, `${model.id} should drift with handbrake at speed`);
        }
    });

    it("stepVehicle turns the heading, not the velocity: a handbrake turn builds a real slip angle (DRIVE-1)", () => {
        for (const { model, level, label } of EVERY_CAR) {
            const spec = specFor(model, level);
            let run = 0;
            let longest = 0;
            let peak = 0;
            drive(model, ctlOf({ handbrake: true, turn: 1 }), 1.5, {
                level,
                start: rolling(spec.maxSpeed * 0.9),
                onStep: (p) => {
                    const slip = Math.abs(p.slipAngle);
                    peak = Math.max(peak, slip);
                    run = slip > (10 * Math.PI) / 180 ? run + dt : 0;
                    longest = Math.max(longest, run);
                },
            });
            assert.ok(longest >= 0.3, `${label}: handbrake + full lock keeps more than 10 deg slip for 0.3 s (got ${longest.toFixed(2)} s, peak ${deg(peak).toFixed(1)} deg)`);
        }
    });

    it("full lock without the handbrake understeers: slip stays under 8 deg for 2 s at top speed (DRIVE-2)", () => {
        for (const { model, level, label } of EVERY_CAR) {
            const spec = specFor(model, level);
            let peak = 0;
            drive(model, ctlOf({ forward: true, turn: 1 }), 2, { level, start: rolling(spec.maxSpeed), onStep: (p) => (peak = Math.max(peak, Math.abs(p.slipAngle))) });
            assert.ok(deg(peak) < 8, `${label}: slip ${deg(peak).toFixed(1)} deg`);
        }
    });

    it("counter-steering catches a drift faster than letting go", () => {
        for (const { model, level, label } of EVERY_CAR) {
            const spec = specFor(model, level);
            /** 0.5 s handbrake + full lock, then 0.5 s with `turn`. Returns the slip after 0.1 s and the time to fall under 5 deg. */
            const recover = (turn) => {
                let at01 = 0;
                let caught = Infinity;
                drive(model, (i) => (i < 30 ? ctlOf({ handbrake: true, turn: 1 }) : ctlOf({ turn })), 1, {
                    level,
                    start: rolling(spec.maxSpeed * 0.9),
                    onStep: (p, i) => {
                        if (i === 35) at01 = Math.abs(p.slipAngle);
                        if (i >= 30 && caught === Infinity && Math.abs(p.slipAngle) < (5 * Math.PI) / 180) caught = (i - 29) * dt;
                    },
                });
                return { at01, caught };
            };
            const counter = recover(-1);
            const neutral = recover(0);
            assert.ok(counter.at01 < neutral.at01, `${label}: counter-steer slip after 0.1 s ${deg(counter.at01).toFixed(1)} < neutral ${deg(neutral.at01).toFixed(1)}`);
            assert.ok(counter.caught <= 0.5 && counter.caught < neutral.caught, `${label}: counter-steer under 5 deg after ${counter.caught.toFixed(2)} s, neutral ${neutral.caught.toFixed(2)} s`);
        }
    });

    it("grip goes the right way: grass slides more than road, grip level 4 less than level 0 (DRIVE-2)", () => {
        for (const { model, level, label } of EVERY_CAR) {
            const start = rolling(specFor(model, level).maxSpeed * 0.9);
            const slipAfter = (options) => Math.abs(drive(model, ctlOf({ handbrake: true, turn: 1 }), 0.5, { start, ...options }).p.slipAngle);
            const road = slipAfter({ level });
            const grass = slipAfter({ level, surface: SURFACES.grass });
            assert.ok(grass > road, `${label}: grass ${deg(grass).toFixed(1)} deg > road ${deg(road).toFixed(1)} deg`);
            const grip0 = slipAfter({ upgrades: { engine: level, grip: 0 } });
            const grip4 = slipAfter({ upgrades: { engine: level, grip: 4 } });
            assert.ok(grip4 < grip0, `${label}: grip 4 ${deg(grip4).toFixed(1)} deg < grip 0 ${deg(grip0).toFixed(1)} deg`);
        }
    });

    it("W+Space+steer bleeds speed: under 85 % of top speed after 3 s (DRIVE-3)", () => {
        for (const { model, level, label } of EVERY_CAR) {
            const spec = specFor(model, level);
            const { p } = drive(model, ctlOf({ forward: true, handbrake: true, turn: 1 }), 3, { level, start: rolling(spec.maxSpeed) });
            assert.ok(p.speedMag < spec.maxSpeed * 0.85, `${label}: ${(p.speedMag / spec.maxSpeed).toFixed(2)} of top speed`);
        }
    });

    it("stop times: footbrake per the table, handbrake at least 1.5x longer (DRIVE-3, DRIVE-10)", () => {
        // Expected stop from top speed at level 0, footbrake / handbrake (plan table, ratio 1/0.55).
        const TABLE = { comet: [1.86, 3.39], bulldog: [2.12, 3.85], needle: [1.95, 3.55], mule: [2.05, 3.72], hornet: [1.6, 2.91], scarab: [1.89, 3.43], barge: [2.3, 4.18], forge: [2.12, 3.86], tide: [1.9, 3.46], wraith: [1.96, 3.56] };
        const stopTime = (model, level, ctl) => {
            const spec = specFor(model, level);
            let time = null;
            drive(model, ctl, 10, { level, start: rolling(spec.maxSpeed), onStep: (p, i) => time === null && p.speed <= 0.3 && (time = (i + 1) * dt) });
            return { time, spec };
        };
        for (const { model, level, label } of EVERY_CAR) {
            const foot = stopTime(model, level, ctlOf({ reverse: true }));
            const hand = stopTime(model, level, ctlOf({ handbrake: true }));
            const expectedFoot = level === 0 ? TABLE[model.id][0] : foot.spec.maxSpeed / foot.spec.brakePower;
            assert.ok(foot.time !== null && Math.abs(foot.time - expectedFoot) <= 0.15, `${label}: footbrake stop ${foot.time?.toFixed(2)} s, expected ${expectedFoot.toFixed(2)} s`);
            if (level === 0) assert.ok(Math.abs(hand.time - TABLE[model.id][1]) <= 0.15, `${label}: handbrake stop ${hand.time?.toFixed(2)} s, expected ${TABLE[model.id][1]} s`);
            assert.ok(hand.time / foot.time >= 1.5, `${label}: handbrake/footbrake ${(hand.time / foot.time).toFixed(2)}`);
        }
    });

    it("overspeed bleeds off instead of clamping: from 1.4x top speed > 1.1x after 1 s, at the cap after 3 s (DRIVE-6)", () => {
        for (const { model, level, label } of EVERY_CAR) {
            const spec = specFor(model, level);
            const speeds = [];
            drive(model, ctlOf({ forward: true }), 3, { level, start: rolling(spec.maxSpeed * 1.4), onStep: (p, i) => (i === 59 || i === 179) && speeds.push(p.speed) });
            assert.ok(speeds[0] > spec.maxSpeed * 1.1, `${label}: after 1 s ${(speeds[0] / spec.maxSpeed).toFixed(2)}x`);
            assert.ok(speeds[1] <= spec.maxSpeed + 0.01, `${label}: after 3 s ${speeds[1].toFixed(2)} > ${spec.maxSpeed.toFixed(2)}`);
        }
        // Reverse is capped by the plain top speed, whatever the nitro does to the forward cap (DRIVE-M5).
        const comet = CAR_MODELS[0];
        const spec = specFor(comet);
        const reversed = drive(comet, ctlOf({ reverse: true }), 6, { boostedMax: spec.maxSpeed + 10 });
        assert.ok(reversed.p.speed >= -spec.maxSpeed * spec.reverseFactor - 1e-9, "nitro does not raise the reverse cap");
        assert.ok(reversed.p.speed < -spec.maxSpeed * spec.reverseFactor * 0.95, "the car does reach its reverse cap");
    });

    it("low speed: the turn circle is never tighter than 0.6 car lengths (DRIVE-11)", () => {
        for (const { model, level, label } of EVERY_CAR) {
            let peak = 0;
            drive(model, ctlOf({ turn: 1 }), 1 / 60, { level, start: rolling(2), onStep: (p, i, yaw) => (peak = Math.abs(yaw)) });
            assert.ok(peak <= 2 / (0.6 * model.length) + 1e-6, `${label}: yaw ${peak.toFixed(2)} rad/s at 2 m/s`);
            const still = drive(model, ctlOf({ turn: 1 }), 0.5);
            assert.equal(still.p.rotation, 0, `${label}: a standing car does not pivot`);
        }
    });

    it("1.5 s drift plus 1 s neutral gives exactly one drift popup (DRIVE-M1)", () => {
        for (const { model, level, label } of EVERY_CAR) {
            const spec = specFor(model, level);
            let popups = 0;
            let sessions = 0;
            drive(model, (i) => (i < 90 ? ctlOf({ forward: true, handbrake: true, turn: 1 }) : NONE), 2.5, {
                level,
                start: rolling(spec.maxSpeed * 0.9),
                onStep: (p) => {
                    const wasActive = p.driftActive;
                    if (p.driftActive) p.driftSessionScore += 1; // stands in for the banked score
                    if (trackDriftSession(p) > 0) popups += 1;
                    if (!wasActive && p.driftActive) sessions += 1;
                },
            });
            assert.equal(sessions, 1, `${label}: one drift session`);
            assert.equal(popups, 1, `${label}: one popup`);
        }
        const p = { drift: 0.6, driftActive: false, driftSessionScore: 0 };
        assert.equal(trackDriftSession(p), 0);
        p.driftSessionScore = 42;
        p.drift = 0.2;
        assert.equal(trackDriftSession(p), 0, "hysteresis: 0.2 keeps the session alive");
        p.drift = 0.05;
        assert.equal(trackDriftSession(p), 42, "the popup shows the banked score");
        assert.equal(p.driftSessionScore, 0);
    });

    it("drift score pays the counter-steer bonus for steering that catches the slide, not for steering into it", () => {
        for (const { model, level, label } of EVERY_CAR) {
            const spec = specFor(model, level);
            // Handbrake entry with turn = +1: the nose turns positive, the car slides to the negative lateral side.
            const { p } = drive(model, ctlOf({ handbrake: true, turn: 1 }), 0.3, { level, start: rolling(spec.maxSpeed * 0.9) });
            const lat = p.vx * Math.cos(p.rotation) - p.vz * Math.sin(p.rotation);
            assert.ok(lat < 0 && p.slipAngle < 0, `${label}: slides to the negative side (lat ${lat.toFixed(2)})`);
            // The physics agrees which way is the catch: turn = -1 cuts the slip faster (see the counter-steer test above).
            const counter = driftCounterMult(-1, lat, spec.tierGripBonus);
            const into = driftCounterMult(1, lat, spec.tierGripBonus);
            assert.ok(counter > 1 && into === 1, `${label}: counter ${counter}, into the slide ${into}`);
            assert.equal(driftCounterMult(0, lat), 1, "no steering, no bonus");
        }
        assert.equal(driftCounterMult(-1, -3, 1), 1.5, "grip tier 3+ raises the bonus");
    });

    it("drift score grows with the angle beyond the drift angle, from 0 (DRIVE-3)", () => {
        const edge = VEHICLE_PHYSICS.driftSlipAngle;
        assert.equal(driftAngleScale(edge), 0, "no gain right at the drift angle");
        assert.ok(driftAngleScale(edge + 0.02) < 0.15, "a shallow slide earns little");
        assert.ok(driftAngleScale(edge + 0.2) > driftAngleScale(edge + 0.1), "proportional to the excess angle");
        assert.equal(driftAngleScale(-(edge + 0.2)), driftAngleScale(edge + 0.2), "both slide directions score alike");
        assert.equal(driftAngleScale(1.4), 2.5, "capped at 2.5x");
    });

    it("collision kicks spin through the yaw rate, which decays (DRIVE-M2)", () => {
        const p = { x: 0, z: 0, rotation: 0, vx: 0, vz: 10, speed: 10, speedMag: 10, drift: 0, gripBlend: 0, yawRate: 0 };
        addCollisionSpin(p, 1, 10, 1);
        assert.equal(p.rotation, 0, "a kick does not teleport the heading");
        assert.ok(p.yawRate > 0);
        const kicked = p.yawRate;
        const spec = specFor(CAR_MODELS[0]);
        stepVehicle(p, NONE, spec, spec.maxSpeed, dt);
        assert.ok(p.rotation > 0, "the spin turns the car over the next steps");
        assert.ok(p.yawRate < kicked, "the yaw rate decays");
        addPitSpin(p, -1);
        assert.ok(p.yawRate < 0, "a PIT spins toward its side");
    });

    it("analog steering: response curve, speed scaling, smoothing; touch deadzone (DRIVE-13)", () => {
        let steer = 0;
        for (let i = 0; i < 120; i += 1) steer = smoothAnalogSteer(steer, -0.5, 0, dt);
        assert.ok(Math.abs(steer - Math.pow(0.5, 1.6)) < 1e-3, "half deflection gives 0.5^1.6 (positive = left)");
        const first = smoothAnalogSteer(0, -1, 0, dt);
        assert.ok(first > 0 && first < 0.35, "a stick flick is smoothed over several steps");
        let fast = 0;
        for (let i = 0; i < 120; i += 1) fast = smoothAnalogSteer(fast, 1, 1, dt);
        assert.ok(Math.abs(fast + 0.65) < 1e-3, "full lock is scaled to 65 % at top speed");
        assert.deepEqual(stickDeadzone(0.05, 0.05), { x: 0, y: 0 }, "the touch dead centre");
        const rim = stickDeadzone(1, 0);
        assert.ok(Math.abs(rim.x - 1) < 1e-9, "the rim still gives full lock");
        assert.ok(stickDeadzone(0.2, 0).x < 0.2 && stickDeadzone(0.2, 0).x > 0, "rescaled past the deadzone");
    });

    it("car classes, surfaces and edge helpers", () => {
        const needle = CAR_MODELS.find((car) => car.id === "needle");
        const mule = CAR_MODELS.find((car) => car.id === "mule");
        const gas = ctlOf({ forward: true });
        assert.ok(drive(needle, gas, 4).p.speed > drive(mule, gas, 4).p.speed, "needle must accelerate harder than mule");
        const grassRun = drive(CAR_MODELS[0], gas, 8, { surface: SURFACES.grass });
        const roadRun = drive(CAR_MODELS[0], gas, 8);
        assert.ok(grassRun.p.speed < roadRun.p.speed * 0.85, "grass must slow the car down");
        assert.equal(specFor(CAR_MODELS[0], 0).coastFriction, specFor(CAR_MODELS[0], 4).coastFriction, "coasting does not depend on the grip upgrade");

        const hit = { vx: 10, vz: 10, speed: 14, speedMag: 14 };
        applySpeedFactor(hit, 0.5);
        assert.equal(hit.vx, 5, "speed factor must scale velocity");
        assert.equal(hit.speedMag, 7);
        const edge = { vx: -4, vz: 6 };
        cancelNormalVelocity(edge, 1, 0);
        assert.deepEqual([edge.vx, edge.vz], [0, 6], "edge only removes the normal component");
        assert.equal(surfaceAt(0, 10, "park", false).id, "road");
        assert.equal(surfaceAt(13, 13, "park", false).id, "grass");
    });
});

describe("police AI", () => {
    it("street graph, A* and line of sight", () => {
        assert.ok(["patrol", "suv", "van", "motorcycle"].every((id) => POLICE_UNITS[id]?.chaseSpeed > 0), "police units must be configured");

        // A plain line list still gives the full crossing grid (the pre-4b five streets here).
        const graph = buildRoadGraph([-52, -26, 0, 26, 52]);
        assert.equal(graph.nodes.length, 25, "5x5 street crossings");
        const corner = nearestNode(graph, -60, -60);
        const farCorner = nearestNode(graph, 60, 60);
        const route = findPath(graph, corner, farCorner);
        assert.equal(route.length, 9, "corner-to-corner route follows the grid (8 hops)");
        assert.equal(route[0], corner);
        assert.equal(route.at(-1), farCorner);
        const wp = nextWaypoint(graph, -52, -52, 52, 52);
        assert.ok(wp.x === -26 || wp.z === -26, "next waypoint is an adjacent crossing");

        const wallWorld = { buildings: [{ x: 0, z: 0, hw: 4, hd: 4, h: 10 }], obstacles: [] };
        wallWorld.grid = { buildings: buildGrid(wallWorld.buildings, 6), obstacles: buildGrid([], 8) };
        assert.equal(hasLineOfSight(wallWorld, -20, 0, 20, 0), false, "a building blocks the view");
        assert.equal(hasLineOfSight(wallWorld, -20, 12, 20, 12), true, "open street keeps the view");
    });

    it("the city graph: one node per crossing and joint, links both ways, A* across the whole city", () => {
        const city = cityGen.getCity(cityGen.CITY_SEED, POIS);
        const graph = buildRoadGraph(city);
        assert.equal(graph.nodes.length, city.nodes.length);
        assert.ok(graph.nodes.every((node) => node.links.every((other) => other.links.includes(node))), "links are symmetric");
        const from = nearestNode(graph, 0, 0);
        const to = nearestNode(graph, 300, -300);
        const route = findPath(graph, from, to);
        assert.ok(route.length > 2 && route[0] === from && route.at(-1) === to, "corner to corner");
        for (let i = 1; i < route.length; i += 1) assert.ok(route[i - 1].links.includes(route[i]), "the route follows links");
        // The diagonal is a shortcut: Neon Core to the Hillside corner over it is shorter than the grid's 600 m.
        const length = route.reduce((sum, node, i) => (i ? sum + Math.hypot(node.x - route[i - 1].x, node.z - route[i - 1].z) : 0), 0);
        assert.ok(length < 450, `route ${length.toFixed(0)} m`);
        const far = findPath(graph, nearestNode(graph, -300, -300), nearestNode(graph, 300, 300));
        assert.ok(far.length > 2, "the whole city is routable");
    });

    describe("pathfinding on the big graph (Phase 4b: heap, buckets, typed scores)", () => {
        const city = cityGen.getCity(cityGen.CITY_SEED, POIS);
        const graph = buildRoadGraph(city);
        const routeLength = (route) => route.reduce((sum, node, i) => (i ? sum + Math.hypot(node.x - route[i - 1].x, node.z - route[i - 1].z) : 0), 0);
        const realNow = () => Number(process.hrtime.bigint()) / 1e6;

        it("A* matches a reference Dijkstra: shortest length, linked steps, unreachable goals give [start]", () => {
            const rng = mulberry32(4242);
            const pick = (g) => g.nodes[Math.floor(rng() * g.nodes.length)];
            for (let i = 0; i < 300; i += 1) {
                const a = pick(graph);
                const b = pick(graph);
                const route = findPath(graph, a, b);
                assert.equal(route[0], a);
                assert.equal(route.at(-1), b);
                for (let k = 1; k < route.length; k += 1) assert.ok(route[k - 1].links.includes(route[k]), "the route follows links");
                const reference = dijkstraLength(graph, a, b);
                assert.ok(Math.abs(routeLength(route) - reference) < 1e-2, `pair ${a.index}->${b.index}: A* ${routeLength(route).toFixed(3)} m, Dijkstra ${reference.toFixed(3)} m`);
            }
            // Small random graphs with several components (unreachable pairs) and dense local links.
            for (let seed = 1; seed <= 4; seed += 1) {
                const small = randomGraph(seed, 40);
                for (let i = 0; i < 200; i += 1) {
                    const a = pick(small);
                    const b = pick(small);
                    const route = findPath(small, a, b);
                    const reference = dijkstraLength(small, a, b);
                    if (reference === Infinity) {
                        assert.deepEqual(route, [a], "no route: just the start");
                        continue;
                    }
                    assert.ok(route[0] === a && route.at(-1) === b);
                    for (let k = 1; k < route.length; k += 1) assert.ok(route[k - 1].links.includes(route[k]));
                    assert.ok(Math.abs(routeLength(route) - reference) < 1e-2, `seed ${seed}: ${routeLength(route)} vs ${reference}`);
                }
            }
            // searchPath leaves the same route as node indices.
            const a = nearestNode(graph, -280, 260);
            const b = nearestNode(graph, 290, -150);
            const count = searchPath(graph, a, b);
            assert.deepEqual(Array.from(graph.search.path.subarray(0, count)), findPath(graph, a, b).map((node) => node.index));
        });

        it("the generation counter replaces the reset, also across its wrap-around", () => {
            const a = nearestNode(graph, -300, -300);
            const b = nearestNode(graph, 300, 300);
            const expected = findPath(graph, a, b);
            graph.search.generation = 0xfffffffe - 1;
            assert.deepEqual(findPath(graph, a, b), expected);
            assert.deepEqual(findPath(graph, a, b), expected, "after the wrap the stamps start over");
            assert.ok(graph.search.generation < 10);
            assert.ok(graph.search.g instanceof Float32Array && graph.search.parent instanceof Int32Array, "typed scores and parents");
        });

        it("findPath p95 < 0.3 ms over 1000 seeded random pairs on the city graph", () => {
            const rng = mulberry32(1337);
            const pairs = Array.from({ length: 1000 }, () => [graph.nodes[Math.floor(rng() * graph.nodes.length)], graph.nodes[Math.floor(rng() * graph.nodes.length)]]);
            const out = [];
            for (let w = 0; w < 5; w += 1) for (const [a, b] of pairs) findPath(graph, a, b, out); // warm-up
            const times = new Float64Array(pairs.length);
            pairs.forEach(([a, b], i) => {
                const start = realNow();
                findPath(graph, a, b, out);
                times[i] = realNow() - start;
            });
            const p95 = percentile(times, 0.95);
            console.log(`findPath on ${graph.nodes.length} nodes: p50 ${percentile(times, 0.5).toFixed(4)} ms, p95 ${p95.toFixed(4)} ms, max ${percentile(times, 1).toFixed(4)} ms`);
            assert.ok(p95 < 0.3, `p95 ${p95.toFixed(3)} ms`);
        });

        it("searchPath, nearestNode and nextWaypoint allocate nothing per call after the warm-up", () => {
            const calls = 20000;
            const rng = mulberry32(99);
            const starts = Int32Array.from({ length: 2000 }, () => Math.floor(rng() * graph.nodes.length));
            // Pre-boxed coordinates (a generic array): passing a fresh double to a call would box it at the caller.
            const coords = Array.from({ length: 4000 }, () => rng() * 760 - 380);
            coords.push("generic");
            const nodes = graph.nodes;
            const waypoint = { x: 0, z: 0 };
            const route = [];
            const runs = {
                findPath: (i) => findPath(graph, nodes[starts[i % 2000]], nodes[starts[(i + 7) % 2000]], route),
                searchPath: (i) => searchPath(graph, nodes[starts[i % 2000]], nodes[starts[(i + 7) % 2000]]),
                nearestNode: (i) => nearestNode(graph, coords[(i * 2) % 4000], coords[(i * 2 + 1) % 4000]),
                nextWaypoint: (i) => nextWaypoint(graph, coords[(i * 4) % 4000], coords[(i * 4 + 1) % 4000], coords[(i * 4 + 2) % 4000], coords[(i * 4 + 3) % 4000], 5, waypoint),
            };
            // Warm-up into optimized code; the tiers compile concurrently, so the best of three windows counts.
            const measure = (fn) => {
                for (let i = 0; i < calls; i += 1) fn(i);
                let best = Infinity;
                for (let window = 0; window < 3; window += 1) {
                    gc();
                    const before = process.memoryUsage().heapUsed;
                    for (let i = 0; i < calls; i += 1) fn(i);
                    best = Math.min(best, process.memoryUsage().heapUsed - before);
                }
                return best;
            };
            const baseline = measure((i) => i);
            for (const [name, fn] of Object.entries(runs)) {
                const bytes = Math.max(0, measure(fn) - baseline);
                console.log(`alloc ${name}: ${bytes} B over ${calls} calls (${(bytes / calls).toFixed(3)} B/call)`);
                // One object per call would already be >= 16 B x 20000 = 320 KB.
                assert.ok(bytes < 32 * 1024, `${name} allocates ${bytes} B over ${calls} calls`);
            }
            assert.equal(nextWaypoint(graph, -52, -52, 52, 52), graph.waypoint, "the shared waypoint by default");
        });

        it("nearestNode equals a brute-force scan for 500 random points (inside, outside and on ties)", () => {
            const rng = mulberry32(500);
            const brute = (g, x, z) => {
                let best = g.nodes[0];
                let bestDist = Infinity;
                for (const node of g.nodes) {
                    const d = (node.x - x) ** 2 + (node.z - z) ** 2;
                    if (d < bestDist) {
                        bestDist = d;
                        best = node;
                    }
                }
                return best;
            };
            for (let i = 0; i < 500; i += 1) {
                // Mostly inside the city, some far outside its bounds (sea, beyond the map edge).
                const spread = i % 5 === 0 ? 1400 : 700;
                const x = rng() * spread - spread / 2;
                const z = rng() * spread - spread / 2;
                assert.equal(nearestNode(graph, x, z), brute(graph, x, z), `point (${x.toFixed(1)}, ${z.toFixed(1)})`);
            }
            // Midpoints of edges are exact ties: the lower index wins like in the scan.
            for (const node of graph.nodes) {
                for (const other of node.links) {
                    const x = (node.x + other.x) / 2;
                    const z = (node.z + other.z) / 2;
                    assert.equal(nearestNode(graph, x, z), brute(graph, x, z));
                }
            }
            const grid = buildRoadGraph([-52, -26, 0, 26, 52]);
            for (let i = 0; i < 200; i += 1) {
                const x = rng() * 200 - 100;
                const z = rng() * 200 - 100;
                assert.equal(nearestNode(grid, x, z), brute(grid, x, z));
            }
            assert.equal(nearestNode(graph, NaN, 0), graph.nodes[0], "a non-finite point falls back like the scan");
        });

        it("line of sight: container stacks block it, cover zones need the open side; covers are graph data", async () => {
            const { createObb } = await import("../src/world/collision.js");
            const obb = createObb({ x: 0, z: 0, hw: 6, hd: 1.3, yaw: 0.5, type: "container" });
            const yard = { buildings: [], obstacles: [], obbs: [obb] };
            yard.grid = { buildings: buildGrid([], 6), obstacles: buildGrid([], 8), obbs: buildGrid([obb], 8) };
            assert.equal(insideBuilding(yard, 0, 0, 0.2), true, "insideBuilding counts container stacks");
            assert.equal(hasLineOfSight(yard, -15, -1, 15, 1), false, "a container stack blocks the view");
            assert.equal(hasLineOfSight(yard, -15, 14, 15, 14), true, "clear beside the stack");
            const cover = { x: 0, z: 30, minX: -4, maxX: 4, minZ: 26, maxZ: 34, side: "south" };
            assert.equal(seesTarget(yard, 0, 42, 0, 30, cover), true, "in front of the open side");
            assert.equal(seesTarget(yard, 0, 18, 0, 30, cover), false, "behind the bay");
            assert.equal(seesTarget(yard, 0, 18, 0, 30, null), true, "no cover: plain line of sight");

            assert.equal(graph.covers.length, city.garages.length);
            for (const { cover: bay, node } of graph.covers) {
                assert.ok(bay.cover, "a garage bay is a cover zone");
                assert.equal(node, nearestNode(graph, bay.x, bay.z), "with the graph node in front of it");
            }
        });
    });
});

/** Shortest route length from a to b over `links` (O(n^2) Dijkstra, test reference); Infinity when unreachable. */
function dijkstraLength(graph, a, b) {
    const dist = new Map(graph.nodes.map((node) => [node, Infinity]));
    const done = new Set();
    dist.set(a, 0);
    for (;;) {
        let current = null;
        for (const node of graph.nodes) {
            if (!done.has(node) && (current === null || dist.get(node) < dist.get(current))) current = node;
        }
        if (current === null || dist.get(current) === Infinity) return Infinity;
        if (current === b) return dist.get(b);
        done.add(current);
        for (const next of current.links) {
            const d = dist.get(current) + Math.hypot(next.x - current.x, next.z - current.z);
            if (d < dist.get(next)) dist.set(next, d);
        }
    }
}

/** A seeded random city-like graph: `count` points, each linked to its 2 nearest, in up to three clusters. */
function randomGraph(seed, count) {
    const rng = mulberry32(seed);
    const nodes = [];
    for (let i = 0; i < count; i += 1) {
        const cluster = i % 3;
        nodes.push({ id: i, x: cluster * 400 + rng() * 120, z: rng() * 120 });
    }
    const edges = [];
    for (let i = 0; i < count; i += 1) {
        const near = nodes
            .map((node, j) => [j, Math.hypot(node.x - nodes[i].x, node.z - nodes[i].z)])
            .filter(([j]) => j !== i)
            .sort((p, q) => p[1] - q[1])
            .slice(0, 2);
        for (const [j] of near) if (!edges.some((e) => (e.a === i && e.b === j) || (e.a === j && e.b === i))) edges.push({ a: i, b: j });
    }
    return buildRoadGraph({ nodes, edges });
}

describe("job data (Phase 6c: data/jobs.js)", () => {
    const helpers = { place: (spec, avoid) => ({ name: spec, x: avoid.length, z: 0 }) };

    it("every job resolves at every stage; places name anchor kinds, never the garage", () => {
        assert.deepEqual(JOBS.map((job) => job.id), ["courier", "getaway", "heist", "convoy", "order"]);
        assert.deepEqual(BOSS_JOBS.map((job) => job.type), ["bossArmored", "bossHeli", "bossBlockade"]);
        assert.ok(BOSS_JOBS.every((boss) => boss.boss && boss.districtId));
        for (const job of [...JOBS, ...BOSS_JOBS]) {
            for (const spec of [job.from, job.to]) assert.ok(spec === undefined || ["district", "far", "hideout"].includes(spec), `${job.id}: ${spec}`);
            for (let stage = 1; stage <= 48; stage += 1) {
                const config = jobs.resolveJob(job, stage, helpers);
                assert.ok(job.type === "bossHeli" || job.type === "bossBlockade" || config.to, `${job.id} stage ${stage} needs a destination`);
                assert.ok((config.minimumHeat ?? 0) <= 5);
            }
        }
        assert.equal(jobs.resolveJob(JOBS[1], 1, helpers).minimumHeat, 2);
        assert.equal(jobs.resolveJob(JOBS[1], 40, helpers).minimumHeat, 3, "heat scaling is capped");
        assert.ok(JOB_MODIFIERS.every((modifier) => modifier.reward > 1), "modifiers must pay a bonus");
    });

    it("timer = path / (0.6 vRef) + slack; the slack shrinks with the stage (BAL-TIMER-1)", () => {
        assert.equal(jobs.jobTimer(228, 1), Math.ceil(228 / (0.6 * jobs.JOB_VREF) + 14));
        assert.equal(jobs.jobTimer(228, 40), Math.ceil(228 / (0.6 * jobs.JOB_VREF) + 6));
        assert.ok(jobs.jobTimer(228, 1, { timeAttack: true }) < jobs.jobTimer(228, 1));
        assert.equal(jobs.QUICK_FINISH_SHARE, 0.3);
    });

    it("the schedule is pure: a boss is an extra stage and never takes a chain step", () => {
        assert.deepEqual(jobSlot(5, 0), { boss: false, jobId: "courier", districtId: "foundry", chainStage: 2 });
        assert.equal(jobSlot(6, 0).jobId, "bossArmored");
        assert.equal(jobSlot(12, 1).jobId, "bossHeli");
        assert.equal(jobSlot(18, 2).jobId, "bossBlockade");
        assert.equal(jobSlot(6, 1).jobId, "getaway");
    });

    it("a takedown needs three fast hits, each after coming apart", () => {
        const target = { x: 0, z: 0 };
        const car = (x, speed) => ({ x, z: 0, vx: speed, vz: 0, speed, speedMag: speed });
        assert.equal(stepTakedown(target, car(3, 6), 1 / 60), false, "too slow");
        const first = car(3, 15);
        assert.equal(stepTakedown(target, first, 1 / 60), true);
        assert.ok(first.speedMag < 15, "the impact slows the car");
        for (let i = 0; i < 120; i += 1) assert.equal(stepTakedown(target, car(3, 15), 1 / 60), false, "resting against it is one hit");
        for (let hit = 2; hit <= TAKEDOWN.hits; hit += 1) {
            stepTakedown(target, car(20, 15), 1);
            assert.equal(stepTakedown(target, car(3, 15), 1 / 60), true);
        }
        assert.equal(target.hits, 3);
    });
});

describe("progression", () => {
    it("reputation tiers and race payouts", () => {
        assert.equal(reputationTier(0).index, 0);
        assert.equal(reputationTier(REPUTATION_TIERS[2].at).index, 2);
        assert.equal(reputationTier(99999).next, null, "top tier has no next tier");
        assert.ok(REPUTATION_TIERS.every((tier, i) => i === 0 || tier.at > REPUTATION_TIERS[i - 1].at), "tiers must ascend");
        assert.equal(RACE.payouts.length, 2, "only places 1 and 2 pay (BAL-RACE-LAST)");
        assert.ok(RACE.payouts[0].cash > RACE.payouts[1].cash && RACE.payouts[1].cash > RACE.entryFee, "a paid place earns more than the entry fee");
    });

    it("graffiti tags are deterministic and lie in their district", () => {
        const city = cityGen.getCity(cityGen.CITY_SEED, POIS);
        const fakeBuildings = city.buildings.map((b) => ({ x: b.x, z: b.z, hw: b.w / 2, hd: b.d / 2, h: b.h }));
        const districtOfPoint = cityGen.districtIdAt;
        const blockCenters = cityGen.CITY_LINES.slice(1).map((line, index) => (line + cityGen.CITY_LINES[index]) / 2);
        const tagList = generateTags({ buildings: fakeBuildings, districtIds: DISTRICTS.map((d) => d.id), districtIdOf: districtOfPoint, blockCenters });
        assert.equal(tagList.length, DISTRICTS.length * TAGS_PER_DISTRICT, "ten tags per district");
        assert.equal(new Set(tagList.map((t) => t.id)).size, tagList.length, "tag ids are unique");
        assert.ok(tagList.every((t) => districtOfPoint(t.x, t.z) === t.districtId), "tags lie in their own district");
        assert.deepEqual(tagList, generateTags({ buildings: fakeBuildings, districtIds: DISTRICTS.map((d) => d.id), districtIdOf: districtOfPoint, blockCenters }), "tags are deterministic");
    });

    it("reputation, tags, unlocks and contract progress persist", () => {
        const progress = createDefaultProfile(CAR_MODELS, UPGRADES);
        progress.rep.hillside = 250;
        progress.tags = ["hillside-1", "hillside-2"];
        progress.unlocks = ["Lackfarbe Neon-Pink"];
        progress.contract = { id: "chaosDriver", progress: 5, claimed: false };
        saveProfile(progress);
        const reloaded = loadProfile(CAR_MODELS, UPGRADES);
        assert.equal(reloaded.rep.hillside, 250);
        assert.deepEqual(reloaded.tags, ["hillside-1", "hillside-2"]);
        assert.equal(createInitialState().reputation.hillside, 250, "rep loads into state.reputation");
        assert.deepEqual(reloaded.contract, { id: "chaosDriver", progress: 5, claimed: false }, "contract progress survives a reload");
        assert.equal(createInitialState(CAR_MODELS, UPGRADES, reloaded).contract.progress, 5);
    });
});

describe("settings and onboarding", () => {
    it("settings are normalised and persist under their own key", () => {
        const junk = normalizeSettings({ master: 9, music: "abc", sfx: -1, quality: "ultra", cameraMode: "far", shake: 7, muted: "yes" });
        assert.equal(junk.master, 1, "volume is clamped");
        assert.equal(junk.music, SETTINGS_DEFAULTS.music, "garbage falls back to the default");
        assert.equal(junk.sfx, 0);
        assert.equal(junk.quality, "auto");
        assert.equal(junk.cameraMode, "far");
        assert.equal(junk.shake, 1.5);
        assert.equal(junk.muted, false, "only a real boolean mutes");
        assert.equal(normalizeSettings({}, true).reducedMotion, true, "prefers-reduced-motion is the default");
        assert.equal(normalizeSettings({ reducedMotion: false }, true).reducedMotion, false, "an explicit choice wins");

        const settingsStore = new Map();
        const changes = [];
        const settingsA = createSettings({ storage: { getItem: (k) => settingsStore.get(k) ?? null, setItem: (k, v) => settingsStore.set(k, v) }, onChange: (key) => changes.push(key) });
        settingsA.set("quality", "high");
        settingsA.set("muted", true);
        settingsA.set("quality", "nonsense");
        assert.equal(settingsA.values.quality, "auto", "invalid values are rejected");
        settingsA.set("music", 0.3);
        const settingsB = createSettings({ storage: { getItem: (k) => settingsStore.get(k) ?? null, setItem: () => {} } });
        assert.equal(settingsB.values.muted, true, "mute persists");
        assert.equal(settingsB.values.music, 0.3, "settings persist under their own key");
        assert.deepEqual(changes.slice(0, 2), ["quality", "muted"]);
    });

    it("the onboarding tour advances, pauses and finishes", () => {
        const tipState = { screen: "playing", running: true, player: { speed: 0, drift: 0, nitroActive: false }, wanted: { level: 0 }, stats: { missions: 0 } };
        let finished = false;
        const tour = createOnboarding({ onComplete: () => { finished = true; } });
        assert.equal(tour.update(tipState, 0.1), ONBOARDING_STEPS[0].text);
        tipState.player.speed = 10;
        assert.equal(tour.update(tipState, 1), ONBOARDING_STEPS[0].text, "a step stays visible for a minimum time");
        assert.equal(tour.update(tipState, 3), ONBOARDING_STEPS[1].text, "then advances once the action is done");
        tipState.screen = "paused";
        assert.equal(tour.update(tipState, 500), ONBOARDING_STEPS[1].text, "paused time does not count");
        tipState.screen = "playing";
        for (let i = 0; i < 30; i += 1) tour.update(tipState, 20);
        assert.equal(tour.active, false, "all steps time out eventually");
        assert.equal(finished, true);
        assert.equal(createOnboarding({ isDone: () => true }).update(tipState, 1), "", "finished tutorial stays hidden");
    });
});

describe("wall response, engine tones, looks, economy", () => {
    it("wall impacts keep tangential speed and shed head-on speed", () => {
        const slider = { vx: 10, vz: 6 };
        const slideSignal = glancingWallImpact(slider, -1, 0, Math.hypot(10, 6), 0.5, 1);
        assert.ok(slider.vx <= 0.01, "the velocity component into the wall is removed (bounce is at most tiny)");
        assert.ok(slider.vz > 5 && slider.vz < 6, "tangential speed survives with slight friction");
        assert.ok(slideSignal > 0 && slideSignal <= 1, "sliding produces an audio signal");
        assert.equal(glancingWallImpact({ vx: -5, vz: 0 }, -1, 0, 5, 0.3, 1), 0, "moving away from the wall does nothing");
        const crash = { vx: 12, vz: 0 };
        headOnDamp(crash, 1.9);
        assert.ok(crash.vx < 6.5, "head-on hits shed most of the speed");
    });

    it("engine tones, perks and damage levels", () => {
        const tonedCars = CAR_MODELS;
        assert.ok(tonedCars.every((car) => ENGINE_TONES[car.engineTone]), "every player car has a known engine tone");
        assert.ok(new Set(tonedCars.map((car) => car.engineTone)).size >= 4, "the garage offers distinct engine voices");
        assert.ok(Object.values(ENGINE_TONES).every((tone) => tone.types.length === 3 && tone.ratios.length === 3 && tone.gains.length === 3), "tones define three oscillators");
        assert.equal(engineToneFor({ engineTone: "nope" }), ENGINE_TONES.v8, "unknown tones fall back to v8");
        const grass = SURFACES.grass;
        assert.equal(applyOffroadPerk(grass, tonedCars[0]), grass, "no perk, no change");
        const scarabGrass = applyOffroadPerk(grass, tonedCars.find((car) => car.id === "scarab"));
        assert.ok(scarabGrass.grip > grass.grip && scarabGrass.grip < SURFACES.road.grip && scarabGrass.rolling < grass.rolling && scarabGrass.speed > grass.speed, "the Scarab loses less on soft ground but is not a road car");
        assert.equal(scarabGrass.id, "grass");
        assert.ok(tonedCars.find((car) => car.id === "wraith").perks.policeSight < 1 && tonedCars.find((car) => car.id === "forge").perks.nitroTime > 1, "perks exist");
        assert.deepEqual([damageLevel(100, 100), damageLevel(49, 100), damageLevel(24, 100), damageLevel(5, 0)], [0, 1, 2, 0], "damage levels");
    });

    it("look groups resolve with free defaults and reputation unlocks", () => {
        assert.equal(PAINT_JOBS[0].id, "default");
        for (const group of LOOK_GROUPS) {
            assert.equal(new Set(group.options.map((option) => option.id)).size, group.options.length, `${group.key} ids are unique`);
            assert.ok(!group.options[0].unlock, `${group.key}: the first option is free`);
            assert.ok(group.options.some((option) => option.id === DEFAULT_LOOK[group.key]), `${group.key}: the default exists`);
            assert.ok(group.options.filter((option) => option.unlock).every((option) => REPUTATION_TIERS.some((tier) => tier.unlock === option.unlock)), `${group.key}: every locked option is a reputation reward`);
        }
        assert.ok(PAINT_JOBS.every((job) => FINISHES[job.finish]), "every paint job names a known finish");
        assert.ok(PAINT_JOBS.every((job) => !job.livery || (LIVERIES.includes(job.livery) && job.color2)), "liveries are known and carry an accent colour");
        assert.ok(LIVERIES.every((id) => PAINT_JOBS.some((job) => job.livery === id)), "every livery is used by a paint job");
        const lookResolved = resolveLook({ paint: "chrome", rims: "neonRing", neon: "nope", flame: 5 }, []);
        assert.deepEqual([lookResolved.paint.id, lookResolved.rims.id, lookResolved.neon.id, lookResolved.flame.id], ["default", "default", "cyan", "orange"], "locked or unknown ids fall back to the free default");
        assert.equal(resolveLook({ paint: "chrome" }, ["Lackfarbe Chrom"]).paint.id, "chrome", "unlocked options resolve");
        assert.deepEqual(normalizeLook(null), DEFAULT_LOOK);
        assert.ok(isUnlocked({ unlock: null }, []) && !isUnlocked({ unlock: "x" }, []));
    });

    it("a new car costs roughly 2-5 typical nights", () => {
        const economy = economyTable();
        assert.ok(economy.perRun > 500, "a run pays something");
        assert.ok(estimateRunCash({ jobs: 6 }) > estimateRunCash({ jobs: 3 }), "more jobs pay more");
        assert.ok(economy.rows.every((row) => row.price > 0 && Number.isFinite(row.runs)));
        // Lower bound 2.5 until Phase 6b: that model left out races, tags and escapes and counted three jobs, not five.
        assert.ok(economy.rows.filter((row) => row.item.startsWith("Auto")).every((row) => row.runs >= 2 && row.runs <= 5), "a new car should cost roughly 2-5 typical nights");
        console.log(`economy: ~$${economy.perRun}/run -> ` + economy.rows.filter((row) => row.item.startsWith("Auto")).map((row) => `${row.item} ${row.runs.toFixed(1)} Runs`).join(", "));
    });
});

describe("music and siren", () => {
    it("music layers, tempo and keys", () => {
        assert.ok(music.semitoneHz(0) === 55 && Math.abs(music.semitoneHz(0, 1) - 110) < 1e-9, "octaves double the frequency");
        assert.ok(music.stepSeconds("menu") > music.stepSeconds("game"), "the menu track is slower");
        const calm = music.layerGains(0), warm = music.layerGains(2), hot = music.layerGains(4);
        assert.ok(calm.kick === 0 && calm.lead === 0 && calm.pad > 0, "heat 0 is calm: only pad and a soft bass");
        assert.ok(warm.kick > 0 && warm.snare === 0 && warm.lead === 0, "drums come in at heat 2");
        assert.ok(hot.kick > 0 && hot.snare > 0 && hot.lead > 0, "lead joins at heat 4");
        for (let h = 1; h <= 5; h += 1) {
            const now = music.layerGains(h), before = music.layerGains(h - 1);
            assert.ok(Object.keys(now).every((k) => now[k] >= before[k]), "layers only get louder with heat");
        }
        assert.equal(music.layerGains(5, "menu").kick, 0, "the menu track has no drums");
        assert.equal(music.musicModeFor("playing"), "game");
        assert.equal(music.musicModeFor("garage"), "menu");
        assert.equal(music.musicModeFor("results"), "off");
        assert.notEqual(music.chordRoot(0, "core"), music.chordRoot(0, "docks"), "each district has its own key");
        assert.equal(new Set(DISTRICTS.map((district) => music.chordRoot(0, district.id))).size, DISTRICTS.length, "five districts, five keys");
        assert.equal(music.chordRoot(4, "hillside"), music.chordRoot(0, "hillside"), "the progression loops every four bars");
        assert.ok([music.BASS_STEPS, music.KICK_STEPS, music.SNARE_STEPS, music.HAT_STEPS].every((p) => p.length === music.STEPS_PER_BAR), "patterns span one bar");
    });

    // The synthesis itself is verified by an offline render.
    it("siren pattern choice and loudness", () => {
        assert.equal(sirenModeFor(0, 10), null, "no heat, no siren");
        assert.equal(sirenModeFor(2, 400), null, "too far to hear");
        assert.equal(sirenModeFor(1, 40), "wail");
        assert.equal(sirenModeFor(3, 40), "hilo");
        assert.equal(sirenModeFor(5, 12), "yelp", "yelp only when a cop is right behind you at max heat");
        assert.equal(sirenModeFor(5, 80), "hilo");
        assert.ok(sirenLevelFor(3, 10, "hilo") > sirenLevelFor(3, 90, "hilo"), "closer is louder");
        assert.ok(sirenLevelFor(5, 5, "yelp") <= 1 && sirenLevelFor(1, 5, "wail") < sirenLevelFor(5, 5, "wail"), "level is bounded and grows with heat");
        assert.equal(sirenLevelFor(3, 10, null), 0);
        assert.ok(Object.values(SIREN_MODES).every((m) => m.base - m.depth > 300 && m.base + m.depth < 1400), "all notes stay in a pleasant horn range");
    });
});

describe("bindings, gamepad, keyboard ramp", () => {
    it("bindings translate, rebind, swap and refuse reserved keys", () => {
        assert.equal(translateKey("w"), "w", "default bindings are the identity");
        assert.equal(translateKey("arrowup"), "arrowup", "unowned keys pass through");
        const custom = rebind(DEFAULT_BINDINGS, "nitro", "v");
        assert.equal(custom.nitro, "v");
        assert.equal(translateKey("v", custom), "shift", "the new key acts as nitro");
        assert.equal(translateKey("shift", custom), null, "the old key no longer does");
        const swapped = rebind(DEFAULT_BINDINGS, "throttle", "s");
        assert.equal(swapped.brake, "w", "binding a taken key swaps the two actions");
        assert.equal(translateKey("s", swapped), "w");
        assert.deepEqual(rebind(DEFAULT_BINDINGS, "nitro", "escape"), DEFAULT_BINDINGS, "reserved keys are refused");
        assert.deepEqual(normalizeBindings({ nitro: "f", throttle: "f" }), DEFAULT_BINDINGS, "clashing stored bindings reset");
        // Stored before "push" existed: the player's own key stays on nitro, the new action moves to a spare key.
        const older = normalizeBindings({ nitro: "f" });
        assert.equal(older.nitro, "f");
        assert.notEqual(older.push, "f");
        assert.equal(new Set(Object.values(older)).size, Object.keys(older).length, "no key is bound twice");
        assert.deepEqual(normalizeBindings("junk"), DEFAULT_BINDINGS);
    });

    it("gamepad reading: dead zone, triggers, rumble", () => {
        assert.equal(deadzone(0.1), 0, "small stick drift is ignored");
        assert.equal(deadzone(1), 1);
        assert.ok(deadzone(0.5) > 0 && deadzone(0.5) < 0.5, "the response is rescaled past the dead zone");
        assert.equal(deadzone(-1), -1);
        const fakePad = {
            axes: [-0.8, 0.05],
            buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: i === PAD.a, value: i === PAD.rt ? 0.6 : i === PAD.lt ? 0 : i === PAD.a ? 1 : 0 })),
        };
        const read = readGamepad(fakePad);
        assert.ok(read.steer < -0.7, "left stick left steers left (negative)");
        assert.ok(Math.abs(read.throttle - 0.6) < 0.05, "analog trigger gives partial throttle");
        assert.equal(read.buttons.a, true);
        assert.equal(read.buttons.b, false);
        assert.ok(triggersToAxis(read.throttle, read.brake) < 0, "throttle is forward (negative axis)");
        assert.ok(rumbleFor(1).strong > rumbleFor(0.1).strong && rumbleFor(1).duration > rumbleFor(0.1).duration, "harder hits rumble more");
    });

    it("keyboard steering ramps", () => {
        assert.ok(rampSteer(0, 1, 1 / 60) > 0 && rampSteer(0, 1, 1 / 60) < 0.2, "keyboard steering ramps up gently");
        let ramp = 0;
        for (let i = 0; i < 30; i += 1) ramp = rampSteer(ramp, 1, 1 / 60);
        assert.equal(ramp, 1, "and reaches full lock");
        assert.ok(rampSteer(1, -1, 1 / 60) < rampSteer(1, 0, 1 / 60), "reversing is faster than centring");
        assert.equal(rampSteer(0.05, 0, 1 / 30), 0, "centring does not overshoot zero");
    });
});

describe("shared math, scoring, heat decay, capacities, save migration", () => {
    it("math helpers", () => {
        assert.equal(clampValue(5, 0, 3), 3);
        assert.ok(Math.abs(wrapAngle(Math.PI * 3) - Math.PI) < 1e-9 && Math.abs(wrapAngle(-Math.PI * 2.5) + Math.PI / 2) < 1e-9, "angles wrap into (-PI, PI]");
        assert.equal(distSq(0, 0, 3, 4), 25);
        assert.ok(Math.abs(turnToward(0, 0, 0, 10, 0, 10) - Math.PI / 2) < 1e-9, "heading 0 faces +z; a target on +x is 90 degrees away");
        assert.equal(turnToward(0, 0, 0, 10, 0, 0.1), 0.1, "turning is limited per step");
        assert.ok(turnToward(3, 0, 0, 0, -10, 1) > 3, "takes the short way round across +-PI");
        assert.deepEqual(axisVelocity("x", 5, -1), { vx: -5, vz: 0 });
        assert.equal(axisYaw("z", -1), Math.PI);
        assert.equal(axisYaw("x", 1), Math.PI / 2);
    });

    it("combo scoring", () => {
        assert.equal(comboMultiplier(1, 1), 1);
        assert.equal(comboMultiplier(9, 1), 1.5, "+0.25 per four chained hits");
        assert.equal(comboMultiplier(500, 3), COMBO_MAX_MULTIPLIER, "the multiplier is capped");
        assert.equal(comboMultiplier(1, 1, 0.5), 1.5, "provoke adds a flat bonus");
        const combo = { chain: 0, multiplier: 1, timer: 0, best: 0 };
        registerCombo(combo, { heatScore: 1 });
        registerCombo(combo, { missionReward: true, heatScore: 1 });
        assert.equal(combo.chain, 4, "a mission reward counts as three hits");
        assert.equal(combo.timer, 6, "and keeps the combo alive longer");
        assert.equal(combo.best, 4);
        assert.equal(tickCombo(combo, 5), false);
        assert.equal(tickCombo(combo, 2), true, "the combo reports when it runs out");
        assert.equal(combo.chain, 0);
        assert.equal(combo.multiplier, 1);
    });

    it("heat decay and capacities", () => {
        assert.equal(heatDecayDelay(7, 0), 7);
        assert.ok(heatDecayDelay(7, 5) > heatDecayDelay(7, 1), "higher heat takes longer to shake");
        let decay = 0;
        let drops = 0;
        for (let i = 0; i < 100; i += 1) {
            const stepResult = stepHeatDecay({ decay, dt: 0.5, level: 2, baseDelay: 7 });
            decay = stepResult.decay;
            if (stepResult.drop) drops += 1;
        }
        assert.equal(drops, 4, "50 s at heat 2 (11.2 s delay, 0.5 s steps) drops heat four times");
        assert.ok(stepHeatDecay({ decay: 5, dt: 1, level: 0, baseDelay: 7, covered: true }).decay > stepHeatDecay({ decay: 5, dt: 1, level: 0, baseDelay: 7 }).decay, "cover speeds up the decay");

        assert.equal(maxHealth({ armor: 0 }), 100);
        assert.equal(maxHealth({ armor: 3 }), 136, "armor adds 12 HP per level (BAL-ARMOR-1)");
        assert.equal(nitroCapacity({ nitro: 2 }), 136);
        assert.equal(maxHealth(undefined), 100, "missing upgrades fall back to the base value");
    });

    it("save v5 does not import the v4 profile and removes the old keys (Phase 4b)", () => {
        clearProfile();
        localStorage.setItem("neon-pursuit-profile-v2", JSON.stringify({ version: 4, cash: 777, bestScore: 321, unlockedCars: ["comet", "needle"], upgrades: { engine: 3 } }));
        localStorage.setItem("neon-pursuit-best", "999");
        const loaded = loadProfile(CAR_MODELS, UPGRADES);
        assert.deepEqual(loaded, createDefaultProfile(CAR_MODELS, UPGRADES), "a v4 save is ignored: the player starts fresh");
        assert.equal(localStorage.getItem("neon-pursuit-profile-v2"), null, "the old profile key is removed");
        assert.equal(localStorage.getItem("neon-pursuit-best"), null, "and the old best score key");
        assert.equal(createInitialState().bestScore, 0, "no legacy best score (it could be NaN, BUG-SAVE1)");
        assert.equal(SAVE_VERSION, 5);
    });
});

// --- Phase 4b: Save v5 -------------------------------------------------------------------------
describe("save v5 (Phase 4b)", () => {
    const [carA, carB] = CAR_MODELS;
    const tagPattern = new RegExp(`^(${cityDistricts.join("|")})-\\d+$`);
    const finiteCount = (value) => typeof value === "number" && Number.isFinite(value) && value >= 0;

    /** Every field of a v5 profile has the right type and range (what the game may rely on after a load). */
    function assertValidProfile(profile, label) {
        const knownCars = CAR_MODELS.map((car) => car.id);
        assert.equal(profile.version, SAVE_VERSION, `${label}: version`);
        assert.ok(finiteCount(profile.cash) && finiteCount(profile.bestScore), `${label}: cash and best score are finite and >= 0`);
        assert.ok(profile.unlockedCars.length > 0 && profile.unlockedCars.every((id) => knownCars.includes(id)), `${label}: unlocked cars`);
        assert.ok(profile.unlockedCars.includes(profile.selectedCarId), `${label}: the selected car is unlocked`);
        assert.deepEqual(Object.keys(profile.upgrades), knownCars, `${label}: one upgrade entry per car`);
        assert.deepEqual(Object.keys(profile.looks), knownCars, `${label}: one look per car`);
        for (const levels of Object.values(profile.upgrades)) {
            assert.deepEqual(Object.keys(levels), Object.keys(UPGRADES), `${label}: upgrade ids`);
            for (const [id, value] of Object.entries(levels)) assert.ok(Number.isInteger(value) && value >= 0 && value <= UPGRADES[id].max, `${label}: ${id} level ${value}`);
        }
        for (const look of Object.values(profile.looks)) assert.ok(Object.keys(DEFAULT_LOOK).every((key) => typeof look[key] === "string"), `${label}: look`);
        assert.deepEqual(Object.keys(profile.rep), cityDistricts, `${label}: rep has the five districts`);
        assert.ok(Object.values(profile.rep).every(finiteCount), `${label}: rep values`);
        assert.ok(["jobs", "hideouts"].every((key) => profile.districtUnlocks[key].every((id) => typeof id === "string")), `${label}: district unlocks`);
        for (const ranks of Object.values(profile.medals)) assert.ok(Object.values(ranks).every((rank) => Number.isInteger(rank) && rank >= 1 && rank <= save.MEDAL_MAX), `${label}: medal ranks`);
        assert.ok(profile.tags.every((id) => tagPattern.test(id)), `${label}: tag ids are stable anchor ids`);
        assert.ok(profile.contract === null || CONTRACTS.some((contract) => contract.id === profile.contract.id), `${label}: contract`);
        assert.ok(profile.achievements.every((id) => ACHIEVEMENTS.some((achievement) => achievement.id === id)), `${label}: achievements`);
        assert.ok(Object.values(profile.lifetime).every(finiteCount), `${label}: lifetime counters`);
        assert.ok(Number.isInteger(profile.settingsVersion) && profile.settingsVersion >= 0, `${label}: settings version`);
        assert.deepEqual(JSON.parse(JSON.stringify(profile)), profile, `${label}: survives JSON (no NaN or Infinity)`);
    }

    function fullProfile() {
        const profile = createDefaultProfile(CAR_MODELS, UPGRADES);
        const lookGroup = LOOK_GROUPS[0];
        Object.assign(profile, {
            cash: 4321,
            bestScore: 98765,
            unlockedCars: [carA.id, carB.id],
            selectedCarId: carB.id,
            unlocks: ["Lackfarbe Neon-Pink"],
            rep: Object.fromEntries(cityDistricts.map((id, index) => [id, 40 * (index + 1)])),
            districtUnlocks: { jobs: ["core-courier"], hideouts: ["docks-hideout-1"] },
            medals: { driftGauntlet: { "foundry-1": 3, "foundry-2": 1 }, timeTrial: { "core-loop": 2 } },
            tags: ["core-0", "docks-3", "oldtown-9"],
            contract: { id: CONTRACTS[1].id, progress: 3, claimed: true },
            achievements: ["firstMission", "collector"],
            lifetime: { missions: 7, pickups: 31, props: 12, events: 4, closeCalls: 22 },
            settingsVersion: SETTINGS_VERSION,
        });
        profile.upgrades[carA.id] = { engine: 4, armor: 1, nitro: 2, grip: 3 };
        profile.upgrades[carB.id] = { engine: 1, armor: 0, nitro: 0, grip: 2 };
        profile.looks[carB.id] = { ...profile.looks[carB.id], [lookGroup.key]: lookGroup.options[1].id };
        return profile;
    }

    it("roundtrip: every field survives save and load, and a state built from it writes the same profile back", () => {
        clearProfile();
        const profile = fullProfile();
        assertValidProfile(profile, "fixture");
        saveProfile(profile);
        assert.ok(localStorage.getItem(save.PROFILE_KEY), `stored under ${save.PROFILE_KEY}`);
        const loaded = loadProfile(CAR_MODELS, UPGRADES);
        assert.deepEqual(loaded, profile);

        const state = createInitialState();
        assert.equal(state.playerModelIndex, 1);
        assert.deepEqual({ ...state.upgrades }, profile.upgrades[carB.id], "state.upgrades is the selected car's entry");
        assert.deepEqual({ ...state.look }, profile.looks[carB.id], "state.look too");
        assert.deepEqual(state.reputation, profile.rep);
        assert.deepEqual(state.medals, profile.medals);
        assert.deepEqual(state.districtUnlocks, profile.districtUnlocks);
        assert.deepEqual(profileFromState(state), profile, "state -> profile is lossless");
        clearProfile();
    });

    it("corrupt saves load as a valid, default-filled profile (BUG-SAVE1)", () => {
        const fallback = createDefaultProfile(CAR_MODELS, UPGRADES);
        const stored = {
            "garbage JSON": "{ this is not json",
            "JSON null": "null",
            "a number": "42",
            "an array": "[1, 2, 3]",
            "a string": "\"profile\"",
            "empty object": "{}",
        };
        for (const [label, raw] of Object.entries(stored)) {
            localStorage.setItem(save.PROFILE_KEY, raw);
            const loaded = loadProfile(CAR_MODELS, UPGRADES);
            assertValidProfile(loaded, label);
            assert.deepEqual(loaded, fallback, `${label}: the default profile`);
        }

        const cases = [
            ["empty car list", { unlockedCars: [], selectedCarId: carB.id }, (p) => assert.deepEqual([p.unlockedCars, p.selectedCarId], [[carA.id], carA.id])],
            ["only unknown cars", { unlockedCars: ["ghost-car", 7], selectedCarId: "ghost-car" }, (p) => assert.deepEqual([p.unlockedCars, p.selectedCarId], [[carA.id], carA.id])],
            ["selected car not unlocked", { unlockedCars: [carB.id, carB.id], selectedCarId: carA.id }, (p) => assert.deepEqual([p.unlockedCars, p.selectedCarId], [[carB.id], carB.id])],
            ["negative cash", { cash: -500, bestScore: -3 }, (p) => assert.deepEqual([p.cash, p.bestScore], [0, 0])],
            ["NaN and Infinity", { cash: NaN, bestScore: Infinity, rep: { core: NaN, docks: -Infinity, foundry: 5 }, lifetime: { missions: NaN, pickups: Infinity }, contract: { id: CONTRACTS[0].id, progress: NaN } },
                (p) => {
                    assert.deepEqual([p.cash, p.bestScore, p.rep.core, p.rep.docks, p.rep.foundry], [0, 0, 0, 0, 5]);
                    assert.deepEqual([p.lifetime.missions, p.lifetime.pickups, p.contract.progress], [0, 0, 0]);
                }],
            ["numbers as strings", { cash: "500", bestScore: "1e9", settingsVersion: "2" }, (p) => assert.deepEqual([p.cash, p.bestScore, p.settingsVersion], [0, 0, SETTINGS_VERSION])],
            ["unknown achievements", { achievements: ["firstMission", 42, null, "bogus", "firstMission", { id: "collector" }] }, (p) => assert.deepEqual(p.achievements, ["firstMission"])],
            ["old tag ids", { tags: ["park-1", "hillside-2", 3, "core-x"] }, (p) => assert.deepEqual(p.tags, ["hillside-2"])],
            ["upgrade levels", { upgrades: { [carA.id]: { engine: 99, grip: -3, nitro: 2.7, armor: "4" }, "ghost-car": { engine: 2 }, [carB.id]: "fast" } },
                (p) => {
                    assert.deepEqual(p.upgrades[carA.id], { engine: UPGRADES.engine.max, armor: 0, nitro: 2, grip: 0 });
                    assert.deepEqual(p.upgrades[carB.id], fallback.upgrades[carB.id]);
                    assert.equal(p.upgrades["ghost-car"], undefined, "unknown cars are dropped");
                }],
            ["wrong types", { upgrades: "fast", looks: 5, rep: [], unlocks: "all", medals: { drift: "gold", race: { a: 9, b: -1, c: "x", d: 2 } }, tags: "core-1", contract: { id: 5 }, lifetime: null, districtUnlocks: { jobs: "x", hideouts: [1, "docks-hideout"] }, achievements: "firstMission" },
                (p) => {
                    assert.deepEqual(p.upgrades, fallback.upgrades);
                    assert.deepEqual(p.looks, fallback.looks);
                    assert.deepEqual(p.rep, fallback.rep);
                    assert.deepEqual(p.medals, { race: { a: save.MEDAL_MAX, d: 2 } }, "ranks are clamped, empty and broken modes dropped");
                    assert.deepEqual([p.unlocks, p.tags, p.achievements, p.contract], [[], [], [], null]);
                    assert.deepEqual(p.districtUnlocks, { jobs: [], hideouts: ["docks-hideout"] });
                    assert.deepEqual(p.lifetime, fallback.lifetime);
                }],
            ["unknown contract", { contract: { id: "retiredContract", progress: 4, claimed: "yes" } }, (p) => assert.equal(p.contract, null)],
            ["unknown fields", { version: 99, reputation: { core: 50 }, look: { paint: "pink" }, cheat: true }, (p) => {
                assert.equal(p.version, SAVE_VERSION);
                assert.equal(p.rep.core, 0, "the v4 field name is not read");
                assert.equal("cheat" in p || "reputation" in p || "look" in p, false, "unknown fields are dropped");
            }],
        ];
        for (const [label, raw, check] of cases) {
            const direct = sanitizeProfile(raw, CAR_MODELS, UPGRADES);
            assertValidProfile(direct, label);
            check(direct);
            // The same data through storage (JSON turns NaN and Infinity into null).
            localStorage.setItem(save.PROFILE_KEY, JSON.stringify(raw));
            assertValidProfile(loadProfile(CAR_MODELS, UPGRADES), `${label} (stored)`);
        }
        clearProfile();
    });

    it("ghosts and the daily board live under their own keys, apart from the profile", () => {
        clearProfile();
        localStorage.removeItem(save.DAILY_KEY);
        const samples = new Float32Array([1, 2, 0.5, 3.5, 4, 0.75]);
        save.saveGhost("Foundry Drift!", { time: 41.5, carId: carA.id, samples });
        const ghostKey = save.ghostKey("Foundry Drift!");
        assert.equal(ghostKey, "streetheat.v5.ghost.foundrydrift");
        const ghost = save.loadGhost("Foundry Drift!");
        assert.ok(ghost.samples instanceof Float32Array);
        assert.deepEqual([...ghost.samples], [...samples]);
        assert.deepEqual([ghost.time, ghost.carId], [41.5, carA.id]);

        for (const [score, date] of [[500, "2026-12-20"], [900, "2026-12-21"], [300, "2026-12-21"], [1200, "2026-12-21"]]) save.recordDaily(date, score, carA.id);
        assert.equal(save.loadDaily().date, "2026-12-21");
        assert.deepEqual(save.loadDaily().entries.map((entry) => entry.score), [1200, 900, 300], "best first, a new day starts a fresh board");
        for (let i = 0; i < 15; i += 1) save.recordDaily("2026-12-21", i, carA.id);
        assert.equal(save.loadDaily().entries.length, 10, "at most ten entries");

        const ghostBefore = localStorage.getItem(ghostKey);
        const dailyBefore = localStorage.getItem(save.DAILY_KEY);
        saveProfile(fullProfile());
        const stored = JSON.parse(localStorage.getItem(save.PROFILE_KEY));
        assert.equal(["ghost", "ghosts", "daily"].some((key) => key in stored), false, "the profile holds no ghost or daily data");
        assert.equal(save.ghostKey("x").startsWith("streetheat.v5."), true);
        assert.equal(save.DAILY_KEY, "streetheat.v5.daily");
        clearProfile();
        assert.equal(localStorage.getItem(save.PROFILE_KEY), null);
        assert.deepEqual([localStorage.getItem(ghostKey), localStorage.getItem(save.DAILY_KEY)], [ghostBefore, dailyBefore], "saving or wiping the profile leaves records alone");

        localStorage.setItem(ghostKey, JSON.stringify({ samples: [1, 2] }));
        assert.equal(save.loadGhost("Foundry Drift!"), null, "a ghost that is not x, z, rotation triplets is rejected");
        localStorage.setItem(ghostKey, "{ broken");
        assert.equal(save.loadGhost("Foundry Drift!"), null);
        localStorage.setItem(save.DAILY_KEY, JSON.stringify({ date: 5, entries: [{ score: NaN }, null, { score: 40, carId: 3 }] }));
        assert.deepEqual(save.loadDaily(), { date: "", entries: [{ score: 40, carId: "" }, { score: 0, carId: "" }] });
        localStorage.removeItem(ghostKey);
        localStorage.removeItem(save.DAILY_KEY);
    });

    it("settings carry settingsVersion: an older format is migrated and written back once", () => {
        assert.equal(normalizeSettings({}).settingsVersion, SETTINGS_VERSION);
        assert.equal(storedSettingsVersion({}), 1, "no field = before Save v5");
        assert.equal(storedSettingsVersion({ settingsVersion: "2" }), 1);
        assert.equal(storedSettingsVersion({ settingsVersion: SETTINGS_VERSION }), SETTINGS_VERSION);

        const old = new Map([["street-heat-settings", JSON.stringify({ quality: "low", muted: true })]]);
        const writes = [];
        const storageOf = (map) => ({ getItem: (key) => map.get(key) ?? null, setItem: (key, value) => { writes.push(key); map.set(key, value); } });
        const migrated = createSettings({ storage: storageOf(old) });
        const written = JSON.parse(old.get("street-heat-settings"));
        assert.deepEqual([written.settingsVersion, written.quality, written.muted], [SETTINGS_VERSION, "low", true], "migrated values are kept and stamped");
        assert.equal(migrated.values.settingsVersion, SETTINGS_VERSION);

        writes.length = 0;
        createSettings({ storage: storageOf(old) });
        assert.equal(writes.length, 0, "a current format is not written again");
        createSettings({ storage: storageOf(new Map()) });
        assert.equal(writes.length, 0, "no settings stored: nothing to write");
        migrated.set("settingsVersion", 99);
        assert.equal(migrated.values.settingsVersion, SETTINGS_VERSION, "the version is not a user setting");
        assert.equal(createDefaultProfile(CAR_MODELS, UPGRADES).settingsVersion, SETTINGS_VERSION, "the profile records the settings format");
    });
});

describe("vehicle archetypes and the car builder", () => {
    it("archetypes have sane cabins, contours and wheel layouts", () => {
        for (const [id, archetype] of Object.entries(BODY_ARCHETYPES)) {
            assert.equal(archetype.id, id, `${id}: archetype id matches its key`);
            assert.ok(archetype.cabin.from < archetype.cabin.to && archetype.cabin.height > 0, `${id}: cabin has a positive extent`);
            assert.ok(archetype.profile.noseX > 0 && archetype.profile.noseX < 0.5 && archetype.profile.tailX > 0 && archetype.profile.tailX < 0.5, `${id}: hood and trunk stay inside the body`);
            const contour = sideContour(archetype, 4, 0.7);
            assert.ok(contour.length >= 4, `${id}: contour is a polygon`);
            assert.ok(Math.min(...contour.map((point) => point[0])) === -2 && Math.max(...contour.map((point) => point[0])) === 2, `${id}: contour spans the car length`);
            const layout = wheelLayout(archetype, 2, 4);
            const bike = archetype.wheels.layout === "bike";
            assert.equal(layout.filter((spot) => spot.front).length, bike ? 1 : 2, `${id}: steered wheels`);
            assert.ok(layout.every((spot) => (bike || Math.abs(spot.x) > 0) && Math.abs(spot.z) < 2), `${id}: wheels sit inside the body footprint`);
        }
        assert.equal(archetypeId({ roof: "van" }), "van", "the legacy roof field still selects the archetype");
        assert.equal(archetypeId({ body: "sport", roof: "van" }), "sport", "body wins over roof");
        assert.equal(archetypeId({ roof: "unknown" }), "coupe", "unknown shapes fall back to the default");
        assert.equal(archetypeFor(CAR_MODELS[3]).id, "van");
    });

    it("player cars are merged, share geometry and get light bars as police", () => {
        for (const model of CAR_MODELS) {
            const car = createCar(model, builderMaterials);
            assert.ok(countMeshes(car) <= 18, `${model.id}: static parts are merged (${countMeshes(car)} meshes)`);
            assert.equal(car.userData.parts.wheels.length, 4, `${model.id}: four wheels`);
            const again = createCar(model, builderMaterials);
            const geometries = [];
            car.traverse((node) => { if (node.isMesh) geometries.push(node.geometry); });
            const shared = [];
            again.traverse((node) => { if (node.isMesh && geometries.includes(node.geometry)) shared.push(node); });
            assert.ok(shared.length >= 6, `${model.id}: cars of one model share their merged geometry`);
            const police = createCar(model, builderMaterials, { police: true });
            assert.ok(police.userData.parts.siren, `${model.id}: police cars get a light bar`);
        }
    });
});

describe("parts library", () => {
    it("every part, light style, rim style and showcase model builds", () => {
        const sampleModel = CAR_MODELS[0];
        const sampleContext = parts.partContext(sampleModel, archetypeFor(sampleModel));
        const KNOWN_GROUPS = new Set(["paint", "trim", "dark", "accent", "head", "tail", "glow"]);
        for (const name of parts.PART_NAMES) {
            const built = parts.PARTS[name](sampleContext);
            const groups = Object.keys(built);
            assert.ok(groups.length > 0 && groups.every((group) => KNOWN_GROUPS.has(group)), `part ${name}: uses known material groups`);
            for (const list of Object.values(built)) {
                assert.ok(list.length > 0 && list.every((g) => g.attributes.position.count > 0 && !g.index), `part ${name}: non-empty, non-indexed geometry (mergeable)`);
            }
        }
        for (const name of parts.LIGHT_STYLE_NAMES) {
            const lights = parts.LIGHT_STYLES[name](sampleContext);
            assert.ok(lights.head.length > 0 && lights.tail.length > 0, `light style ${name}: has head and tail lights`);
            assert.ok([...lights.head, ...lights.tail].every((g) => !g.index), `light style ${name}: mergeable geometry`);
        }
        for (const name of parts.RIM_STYLE_NAMES) {
            const rim = parts.RIM_STYLES[name]();
            assert.ok(rim.attributes.position.count > 0, `rim style ${name}: builds`);
        }
        assert.ok(parts.TIRE_STYLES.fat.width > parts.TIRE_STYLES.standard.width, "fat tyres are wider");

        const showcaseSeen = new Set();
        for (const override of SHOWCASE_OVERRIDES) {
            const model = { ...CAR_MODELS[override.base], ...override.model };
            for (const feature of model.features ?? []) assert.ok(parts.PART_NAMES.includes(feature), `showcase ${model.name}: unknown feature ${feature}`);
            if (model.wheelStyle) assert.ok(parts.RIM_STYLE_NAMES.includes(model.wheelStyle), `showcase ${model.name}: unknown wheel style`);
            if (model.lights) assert.ok(parts.LIGHT_STYLE_NAMES.includes(model.lights), `showcase ${model.name}: unknown light style`);
            const car = createCar(model, builderMaterials);
            assert.ok(countMeshes(car) <= 18, `showcase ${model.name}: still merged (${countMeshes(car)} meshes)`);
            assert.ok(car.userData.parts.wheelRadius >= 0.42, `showcase ${model.name}: wheel radius follows the tyre style`);
            showcaseSeen.add(model.name);
        }
        assert.equal(showcaseSeen.size, SHOWCASE_OVERRIDES.length, "showcase models have unique names");
    });
});

describe("civilian fleet", () => {
    it("types, palettes and district weights are valid", () => {
        assert.deepEqual(Object.keys(fleet.DISTRICT_FLEETS).sort(), [...cityDistricts].sort(), "every district has a fleet");
        for (const [id, type] of Object.entries(fleet.CIVILIAN_TYPES)) {
            assert.ok(fleet.BODY_ARCHETYPES[type.body], `${id}: body archetype ${type.body} exists`);
            assert.ok(type.width <= 2.3, `${id}: at most 2.3 m wide (streets are 5.4 m)`);
            assert.ok(type.length >= 1.5 && type.length <= 7.6, `${id}: sensible length`);
            assert.ok(type.mass > 0, `${id}: has a mass`);
            for (const feature of type.features ?? []) assert.ok(parts.PART_NAMES.includes(feature), `${id}: unknown feature ${feature}`);
            for (const accessory of type.accessories ?? []) assert.ok(parts.PART_NAMES.includes(accessory), `${id}: unknown accessory ${accessory}`);
            for (const style of type.lights ?? []) assert.ok(parts.LIGHT_STYLE_NAMES.includes(style), `${id}: unknown light style`);
            for (const style of type.wheelStyles ?? []) assert.ok(parts.RIM_STYLE_NAMES.includes(style), `${id}: unknown wheel style`);
            if (type.palette) assert.ok(fleet.PALETTES[type.palette], `${id}: palette ${type.palette} exists`);
        }
        for (const [districtId, entries] of Object.entries(fleet.DISTRICT_FLEETS)) {
            assert.ok(entries.length >= 5, `${districtId}: a varied fleet`);
            assert.ok(entries.every(([type, weight]) => fleet.CIVILIAN_TYPES[type] && weight > 0), `${districtId}: known types, positive weights`);
            assert.ok(fleet.PALETTES[districtId].length >= 4, `${districtId}: a palette with real choice`);
        }
    });

    it("every fleet entry actually spawns with valid colours", () => {
        const seenTypes = new Set();
        for (const districtId of cityDistricts) {
            for (let i = 0; i < 400; i += 1) {
                const model = fleet.pickCivilian(districtId, seeded);
                seenTypes.add(`${districtId}:${model.type}`);
                assert.ok(/^#[0-9a-f]{6}$/.test(model.color) && /^#[0-9a-f]{6}$/.test(model.trim), "colours are valid hex");
                assert.ok(fleet.BODY_ARCHETYPES[model.body] && model.width <= 2.3, "picked models are buildable");
            }
        }
        for (const [districtId, entries] of Object.entries(fleet.DISTRICT_FLEETS)) {
            for (const [type] of entries) assert.ok(seenTypes.has(`${districtId}:${type}`), `${districtId}: ${type} actually spawns`);
        }
        assert.equal(fleet.pickCivilian("downtown", () => 0).type, "taxi", "the first weighted entry is picked at roll 0");
        assert.equal(fleet.shadeColor("#808080", 1), "#808080");
        assert.equal(fleet.shadeColor("#ffffff", 2), "#ffffff", "shading clamps at white");
        assert.ok(fleet.shadeColor("#808080", 0.5) < "#808080", "shading darkens");
    });

    it("hitbox follows the footprint and every type builds merged", () => {
        const sedan = fleet.buildCivilian("sedan", "downtown", () => 0.5);
        const bus = fleet.buildCivilian("bus", "downtown", () => 0.5);
        const scooter = fleet.buildCivilian("scooter", "downtown", () => 0.5);
        assert.ok(vehicleRadius(scooter) < vehicleRadius(sedan) && vehicleRadius(sedan) < vehicleRadius(bus), "bigger footprint, bigger hitbox");
        assert.ok(Math.abs(vehicleRadius(CAR_MODELS[0]) - 1.382) < 0.001, "the Comet keeps the radius traffic always used");
        assert.equal(wheelLayout(fleet.BODY_ARCHETYPES.scooter, 0.8, 1.9).length, 2, "a scooter has two wheels");
        assert.ok(wheelLayout(fleet.BODY_ARCHETYPES.scooter, 0.8, 1.9).every((spot) => spot.x === 0 && spot.scale < 1), "on the centre line, smaller");

        for (const typeId of Object.keys(fleet.CIVILIAN_TYPES)) {
            const model = fleet.buildCivilian(typeId, "harbor", seeded);
            const car = createCar(model, builderMaterials);
            assert.ok(countMeshes(car) <= 18, `${typeId}: merged (${countMeshes(car)} meshes)`);
            assert.equal(car.userData.parts.wheels.length, typeId === "scooter" ? 2 : 4, `${typeId}: wheel count`);
        }
    });
});

describe("police looks, unmarked reveal, rival variety", () => {
    it("every police unit has buildable looks", () => {
        assert.deepEqual(Object.keys(fleet.POLICE_LOOKS).sort(), Object.keys(POLICE_UNITS).sort(), "every police unit has a look and stats");
        for (const [unitId, looks] of Object.entries(fleet.POLICE_LOOKS)) {
            for (const look of looks) {
                assert.ok(fleet.BODY_ARCHETYPES[look.body], `${unitId}/${look.id}: body exists`);
                assert.ok(look.width <= 2.4 && look.length <= 5.6, `${unitId}/${look.id}: fits the street`);
                assert.ok(look.color || look.colors?.length, `${unitId}/${look.id}: has a colour`);
                for (const feature of look.features ?? []) assert.ok(parts.PART_NAMES.includes(feature), `${unitId}/${look.id}: unknown feature ${feature}`);
                assert.ok(["bar", "dome", "grille"].includes(look.lightbar), `${unitId}/${look.id}: known light bar`);
                const model = fleet.policeModelFor(unitId, 5, () => 0);
                const car = createCar(model, builderMaterials, { police: true, lightbar: model.lightbar, hidden: model.hidden });
                assert.ok(car.userData.parts.siren, `${unitId}/${look.id}: has a siren`);
                assert.ok(countMeshes(car) <= 24, `${unitId}/${look.id}: stays cheap (${countMeshes(car)} meshes)`);
            }
        }
        assert.equal(fleet.policeModelFor("patrol", 0, () => 0.99).id, "police-patrol-cruiser", "the Interceptor needs heat 3");
        assert.ok(["police-patrol-cruiser", "police-patrol-interceptor"].includes(fleet.policeModelFor("patrol", 4, () => 0.99).id));
        assert.equal(fleet.policeModelFor("patrol", 3, () => 0.99).id, "police-patrol-interceptor", "from heat 3 the Interceptor appears");
        assert.equal(wheelLayout(fleet.BODY_ARCHETYPES.motorbike, 0.9, 2.5).length, 2, "the police motorcycle has two wheels");
        assert.ok(vehicleRadius(fleet.policeModelFor("motorcycle")) < vehicleRadius(fleet.policeModelFor("patrol")) && vehicleRadius(fleet.policeModelFor("patrol")) < vehicleRadius(fleet.policeModelFor("van")), "bike < cruiser < SWAT truck");
    });

    it("an unmarked car hides its beacons until revealed", () => {
        const unmarkedModel = fleet.policeModelFor("unmarked", 1);
        const hiddenCar = createCar(unmarkedModel, builderMaterials, { police: true, lightbar: unmarkedModel.lightbar, hidden: true });
        const hiddenBeacons = [];
        hiddenCar.traverse((node) => { if (node.isMesh && node.parent === hiddenCar.userData.parts.chassis && node.visible === false) hiddenBeacons.push(node); });
        // Phase 3: the beacons are merged per colour (one red, one blue mesh), so two hidden meshes, not four.
        assert.ok(hiddenBeacons.length >= 2, "an unmarked car starts with its lights off");
        assert.equal(hiddenCar.userData.parts.revealed, false);
        hiddenCar.userData.parts.reveal();
        let stillHidden = 0;
        hiddenCar.traverse((node) => { if (node.isMesh && node.visible === false) stillHidden += 1; });
        assert.equal(stillHidden, 0, "revealing switches every beacon on");
        assert.equal(hiddenCar.userData.parts.revealed, true);
    });

    it("race rivals drive different bodies in preset colours", () => {
        for (let round = 0; round < 25; round += 1) {
            const rivals = fleet.pickRivalModels(CAR_MODELS, 3, seeded);
            assert.equal(rivals.length, 3);
            assert.equal(new Set(rivals.map((rival) => rival.id)).size, 3, "rivals drive different bodies");
            assert.equal(new Set(rivals.map((rival) => rival.name)).size, 3, "and look different");
            assert.ok(rivals.every((rival) => fleet.RIVAL_STYLES.some((style) => style.color === rival.color)), "rival colours come from the style presets");
        }
        assert.equal(fleet.pickRivalModels(CAR_MODELS, 2, seeded).length, 2);
    });
});

describe("player cars (V4): form-based hitbox, wheelbase, reputation gates", () => {
    it("ten distinct player cars with valid parts and requirements", () => {
        assert.equal(CAR_MODELS.length, 10, "four classics plus six new cars");
        assert.deepEqual(CAR_MODELS.slice(0, 4).map((car) => car.id), ["comet", "bulldog", "needle", "mule"], "the saved car ids keep their order");
        assert.deepEqual(CAR_MODELS.slice(4).map((car) => car.id), ["hornet", "scarab", "barge", "forge", "tide", "wraith"]);
        const silhouettes = new Set(CAR_MODELS.map((car) => `${car.body ?? car.roof}:${car.length}:${car.width}`));
        assert.equal(silhouettes.size, CAR_MODELS.length, "every player car has its own shape and size");
        for (const car of CAR_MODELS.slice(4)) {
            assert.ok(fleet.BODY_ARCHETYPES[car.body], `${car.id}: body exists`);
            for (const feature of car.features ?? []) assert.ok(parts.PART_NAMES.includes(feature), `${car.id}: unknown feature ${feature}`);
            assert.ok(car.unlockCost > 0 && car.description.length > 10, `${car.id}: priced and described`);
            if (car.requires) {
                assert.ok(car.requires.tier >= 1 && car.requires.tier < REPUTATION_TIERS.length, `${car.id}: tier in range`);
                if (car.requires.district) assert.ok(cityDistricts.includes(car.requires.district), `${car.id}: known district`);
            }
            assert.ok(car.width <= 2.3 && car.length <= 5.8, `${car.id}: fits the streets`);
        }
        assert.deepEqual(CAR_MODELS.slice(4).filter((car) => car.requires?.district).map((car) => car.requires.district).sort(), ["core", "docks", "foundry", "hillside"], "one signature car per district (Old Town has none yet)");
        assert.equal(CAR_MODELS.filter((car) => !car.requires && car.unlockCost > 0).length, 4, "Bulldog, Needle, Mule and Hornet are bought with cash alone");
    });

    it("reputation gates unlock the signature cars", () => {
        const scarab = CAR_MODELS.find((car) => car.id === "scarab");
        assert.equal(carRequirement(scarab, {}).met, false, "no reputation, no Scarab");
        assert.match(carRequirement(scarab, {}).text, /Park/);
        assert.equal(carRequirement(scarab, { hillside: REPUTATION_TIERS[2].at }).met, true, "tier 2 in the park unlocks it");
        assert.equal(carRequirement(scarab, { core: 99999 }).met, false, "the wrong district does not count");
        const wraith = CAR_MODELS.find((car) => car.id === "wraith");
        assert.equal(carRequirement(wraith, { docks: REPUTATION_TIERS[4].at }).met, true, "the Wraith accepts any district at tier 4");
        assert.equal(carRequirement(wraith, { oldtown: REPUTATION_TIERS[4].at }).met, true, "Old Town counts as well");
        assert.equal(carRequirement(wraith, { docks: REPUTATION_TIERS[3].at }).met, false);
        assert.equal(carRequirement(CAR_MODELS[1], {}).met, true, "cars without requirement are only gated by price");
        assert.ok(reputationTier(REPUTATION_TIERS[2].at).index === 2);
    });

    it("contact radius and wheelbase factor follow the footprint", () => {
        assert.ok(Math.abs(playerRadius(CAR_MODELS[0]) - 1.2438) < 0.01, "the Comet keeps its old ~1.25 contact radius");
        const radii = CAR_MODELS.map((car) => playerRadius(car));
        assert.ok(radii[2] < radii[0] && radii[0] < radii[1] && radii[1] < radii[3], "Needle < Comet < Bulldog < Mule");
        assert.ok(playerRadius(CAR_MODELS.find((car) => car.id === "hornet")) < playerRadius(CAR_MODELS.find((car) => car.id === "barge")), "Hornet is tighter than Barge");
        for (const car of CAR_MODELS) {
            const factor = wheelbaseTurnFactor(car);
            assert.ok(factor >= 0.9 && factor <= 1.1, `${car.id}: wheelbase factor stays gentle`);
        }
        assert.ok(wheelbaseTurnFactor({ length: 3.5 }) > wheelbaseTurnFactor({ length: 5.6 }), "short cars turn tighter than long ones");
        assert.equal(wheelbaseTurnFactor({ length: 4.6 }), 1, "the reference length is neutral");
        assert.ok(parts.RESERVED_KEYS === undefined, "parts module has no key table");
        assert.ok(["1", "5", "9", "0"].every((digit) => RESERVED_KEYS.has(digit)), "all car-switch digits stay reserved");
    });

    it("clearing the profile resets to a fresh one", () => {
        clearProfile();
        assert.equal(loadProfile(CAR_MODELS, UPGRADES).cash, 0);
    });
});

// --- Phase 0: measurement base -----------------------------------------------------------------
describe("profiler", () => {
    it("computes mean and p95 over the ring buffer", () => {
        assert.equal(percentile(Float64Array.from([5, 1, 4, 2, 3]), 0.5), 3, "median of 1..5");
        const hundred = Float64Array.from({ length: 100 }, (_, i) => 100 - i);
        assert.equal(percentile(hundred, 0.95), 95, "nearest rank: the 95th of 100 values");
        assert.equal(percentile(hundred, 1), 100);
        assert.equal(percentile([], 0.95, 0), 0, "no samples, no time");
        assert.equal(mean(Float64Array.from([1, 2, 3, 6])), 3);

        let fakeNow = 0;
        const profiler = createProfiler({ frames: 20, now: () => fakeNow });
        for (let frame = 1; frame <= 30; frame += 1) {
            profiler.begin("physics");
            fakeNow += frame; // frame n costs n ms
            profiler.end("physics");
            profiler.begin("physics"); // a second slice in the same frame adds up
            fakeNow += 0.5;
            profiler.end("physics");
            profiler.frame();
        }
        const stats = profiler.stats("physics");
        // The ring keeps frames 11..30 (each n + 0.5 ms): mean 21, nearest-rank p95 = 19th of 20 = 29.5.
        assert.equal(profiler.frames, 20, "the ring is capped");
        assert.equal(stats.mean, 21);
        assert.equal(stats.p95, 29.5);
        assert.deepEqual(profiler.stats("hud"), { mean: 0, p95: 0 }, "systems that never ran report zero");
        assert.ok(Object.keys(profiler.snapshot()).includes("submit"), "every budgeted system is listed");
        profiler.end("never-started");
        profiler.reset();
        assert.equal(profiler.frames, 0);
    });

    it("the shadow counter diffs renderer.info around the shadow pass", () => {
        const renderer = { info: { render: { calls: 0, triangles: 0 } }, shadowMap: { render() { this.owner.info.render.calls += 3; this.owner.info.render.triangles += 300; } } };
        renderer.shadowMap.owner = renderer;
        const counter = installShadowCounter(renderer);
        assert.equal(installShadowCounter(renderer), counter, "installing twice keeps one wrapper");
        renderer.info.render.calls = 10;
        renderer.shadowMap.render([], null, null);
        renderer.info.render.calls += 5;
        assert.deepEqual([counter.calls, counter.triangles, renderer.info.render.calls], [3, 300, 18]);
        counter.reset();
        assert.equal(counter.calls, 0);
    });
});

describe("seeded random and URL overrides", () => {
    it("mulberry32 is reproducible and installSeededRandom can be undone", () => {
        const a = mulberry32(DEFAULT_SEED);
        const b = mulberry32(DEFAULT_SEED);
        const first = Array.from({ length: 5 }, a);
        assert.deepEqual(first, Array.from({ length: 5 }, b));
        assert.ok(first.every((value) => value >= 0 && value < 1));
        const native = Math.random;
        installSeededRandom(7);
        assert.equal(currentSeed(), 7);
        const seq = [Math.random(), Math.random()];
        installSeededRandom(7);
        assert.deepEqual([Math.random(), Math.random()], seq, "same seed, same stream");
        restoreRandom();
        assert.equal(Math.random, native);
        assert.equal(currentSeed(), null);
    });

    it("URL switches parse without side effects", () => {
        assert.deepEqual(readUrlOverrides(""), { seed: null, scenario: null, bench: null, benchMode: null, tier: null, tierRequested: null, dynres: null, audiotest: false, models: true, simdt: null });
        const bench = readUrlOverrides("?bench=docks&mode=flight&tier=high&dynres=0&audiotest");
        assert.deepEqual([bench.bench, bench.benchMode, bench.seed, bench.tier, bench.dynres, bench.audiotest], ["docks", "flight", DEFAULT_SEED, "high", false, true]);
        assert.equal(readUrlOverrides("?bench").bench, "core", "a bare ?bench measures the core scene");
        assert.equal(readUrlOverrides("?bench=core").benchMode, "poses");
        assert.equal(readUrlOverrides("?seed=42&bench=menu").seed, 42, "an explicit seed wins");
        assert.equal(readUrlOverrides("?tier=mobile").tier, "mobile");
        assert.equal(readUrlOverrides("?tier=low").tier, "low");
        assert.equal(readUrlOverrides("?tier=medium").tier, null, "the old medium tier is gone");
        assert.equal(readUrlOverrides("?tier=auto").tier, null, "auto is a settings choice, not a bench tier");
        assert.equal(readUrlOverrides("?tier=ultra").tier, null);
        assert.equal(readUrlOverrides("?seed=abc").seed, null);
        const boxin = readUrlOverrides("?scenario=boxin");
        assert.deepEqual([boxin.scenario, boxin.seed], ["boxin", DEFAULT_SEED], "a scenario is seeded");
        assert.equal(readUrlOverrides("?scenario=nope").scenario, null);
        assert.equal(readUrlOverrides("?simdt=144").simdt, 144);
        assert.equal(readUrlOverrides("?simdt=mix").simdt, "mix");
        assert.equal(readUrlOverrides("?simdt=5").simdt, null, "below 10 Hz is ignored");
        assert.equal(readUrlOverrides("?simdt=abc").simdt, null);
        assert.equal(createSimDt(null), null);
        assert.equal(createSimDt(144)(), 1 / 144);
        const mix = createSimDt("mix");
        assert.deepEqual([mix(), mix(), mix()], [1 / 144, 1 / 60, 1 / 144]);
    });
});

describe("audio mock", () => {
    it("the audio director runs against the mock context", () => {
        const mock = installAudioMock();
        try {
            const audio = createAudioDirector();
            audio.unlock();
            assert.equal(mock.contexts.length, 1, "unlock creates one context");
            const context = mock.contexts[0];
            const tickState = createInitialState();
            tickState.screen = "playing";
            for (let i = 0; i < 30; i += 1) {
                context.advance(1 / 60);
                audio.update(tickState, 1 / 60);
            }
            assert.ok(context.counts.setTargetAtTime > 0, "parameter smoothing goes through setTargetAtTime");
            context.suspend();
            assert.deepEqual([context.state, context.counts.suspend], ["suspended", 1]);
            context.resume();
            assert.deepEqual([context.state, context.counts.resume], ["running", 1]);
        } finally {
            mock.restore();
        }
    });
});

describe("headless runtime", () => {
    it("600 steps of runtime.update(1/60, input) run on the real systems", async () => {
        const game = await createHeadlessRuntime({ seed: DEFAULT_SEED });
        try {
            assert.equal(game.state.screen, "playing");
            const start = { x: game.state.player.x, z: game.state.player.z };
            game.step(600);
            assert.equal(game.steps, 600);
            assert.ok(Number.isFinite(game.state.player.x) && Number.isFinite(game.state.player.z), "the player position stays finite");
            assert.ok(Math.hypot(game.state.player.x - start.x, game.state.player.z - start.z) > 5, "the scripted input drives the car");
            assert.ok(game.runtime.entityCounts().traffic > 0, "traffic is alive");
            assert.equal(game.audio.counts.update, 600, "audio is updated once per frame");
            assert.equal(game.post.counts.render, 600, "one render submit per frame");
            const snapshot = game.runtime.perfSnapshot();
            assert.ok(["physics", "ai", "particles", "hud", "minimap", "audio", "submit"].every((name) => snapshot.systems[name]), "the perf snapshot lists every budgeted system");
            assert.equal(snapshot.seed, DEFAULT_SEED);
            assert.equal(typeof game.stateHash(), "string");
        } finally {
            game.dispose();
        }
    });

    it("the same seed gives the same stateHash after 600 steps", () => {
        // Fresh processes: three.js draws object UUIDs from Math.random, so warm caches in one process shift the stream.
        const first = hashInFreshProcess(DEFAULT_SEED, 600);
        const second = hashInFreshProcess(DEFAULT_SEED, 600);
        const other = hashInFreshProcess(42, 600);
        assert.equal(first.snapshot.steps, 600);
        assert.equal(first.hash, second.hash, "seed 1337 is reproducible");
        assert.notEqual(first.hash, other.hash, "a different seed gives a different run");
    });

    it("allocation baseline over 3600 steps is measured (no threshold yet)", () => {
        // Fresh process on a clean heap: garbage left by earlier tests would trigger collections in the windows.
        const { kb, steps, collections, gcKinds, screen } = allocInFreshProcess(DEFAULT_SEED);
        console.log(`alloc baseline: ${kb.toFixed(0)} KB / ${steps} steps (${(kb / steps).toFixed(2)} KB/step; ${collections} GC(s) inside the windows ${JSON.stringify(gcKinds)}; seed ${DEFAULT_SEED})`);
        assert.equal(screen, "playing", "the measurement covers the driving branch");
        assert.ok(Number.isFinite(kb) && kb > 0);
        assert.equal(collections, 0, "no GC inside the windows, so heapUsed growth equals the bytes allocated");
    });
});

// ---------------------------------------------------------------------------------------------------
// Phase 0 emergency fixes, all on the headless runtime with seed 1337.

/** Puts the car at (x, z) with a velocity of `speed` along x. */
function parkAt(game, x, z, speed = 0, rotation = Math.PI / 2) {
    game.runtime.placePlayer(x, z, rotation);
    Object.assign(game.state.player, { vx: speed, vz: 0, speed, speedMag: speed });
}

/** An emptied world, so nothing but the job touches the car. */
function quietJob(game, id) {
    const { runtime } = game;
    runtime.setSpawnsFrozen(true);
    runtime.setBustEnabled(false);
    for (const list of Object.values(runtime.entities)) if (list !== runtime.entities.roadblocks) list.length = 0;
    assert.equal(runtime.selectJob(id), true, `${id} selected`);
    return game.state.mission;
}

const garageClear = (point) => !point || Math.hypot(point.x - poi("garage").x, point.z - poi("garage").z) > CONFIG.map.poiRadius;

describe("jobs on the runtime (Phase 6c: GP-DEAD-MISSIONS, GP-FAIL-1, GP-HOTDROP-1)", () => {
    it("over stages 1..48 every job is chosen; no target lies on the garage, timer and path fit", () =>
        withGame((game) => {
            const { runtime, state } = game;
            const mission = state.mission;
            runtime.missions.start();
            const played = new Set();
            const districts = new Set();
            const bossStages = [];
            for (let stage = 1; stage <= 48; stage += 1) {
                assert.equal(mission.stage, stage);
                played.add(mission.jobId);
                districts.add(mission.districtId);
                if (mission.isBoss) bossStages.push(stage);
                for (const point of [mission.from, mission.to]) assert.ok(garageClear(point), `stage ${stage}: ${mission.jobId} targets the garage`);
                const points = [state.player, mission.from, mission.to].filter(Boolean);
                if (points.length > 1 && !mission.isBoss) {
                    const path = routeLength(runtime.roadGraph, points);
                    const pace = jobs.JOB_PACE * jobs.JOB_VREF;
                    const extra = JOBS.find((job) => job.id === mission.jobId).extraTime ?? 0;
                    // A job whose way out is only known later (convoy, getaway) has less path here than its timer covers.
                    if (mission.jobId === "courier" || mission.jobId === "heist" || mission.jobId === "order") {
                        const timeAttack = state.modifiers.timeAttack ? jobs.TIME_ATTACK_FACTOR : 1;
                        assert.ok(mission.timer >= (path / pace) * timeAttack, `stage ${stage}: ${mission.timer} s for ${path.toFixed(0)} m`);
                        assert.ok(mission.timer <= path / pace + 14 + extra + 1, `stage ${stage}: ${mission.timer} s for ${path.toFixed(0)} m is generous`);
                    }
                    assert.ok(mission.timer >= 6 && mission.timer <= 200, `${mission.timer} s`);
                }
                if (mission.bonus.id === "quickFinish") assert.equal(mission.bonus.target, Math.ceil(mission.startTimer * 0.3));
                runtime.missions.complete();
            }
            assert.deepEqual([...played].sort(), [...JOBS, ...BOSS_JOBS].map((job) => job.id).sort());
            assert.equal(districts.size, DISTRICTS.length, "every district hosts jobs");
            assert.equal(bossStages[0], 7, "the first boss is an extra stage after two full chains");
            assert.ok(bossStages.length >= 6, `bosses at ${bossStages.join(", ")}`);
        }));

    it("every job is selectable; a job that has begun cannot be swapped", () =>
        withGame((game) => {
            const { runtime, state } = game;
            const list = runtime.listJobs();
            assert.equal(list.length, JOBS.length + BOSS_JOBS.length);
            for (const job of list) {
                assert.equal(runtime.selectJob(job.id), true, job.id);
                assert.equal(state.mission.jobId, job.id);
                assert.equal(state.mission.stage, 1, "picking does not advance the schedule");
            }
            assert.equal(runtime.selectJob("nope"), false);
            runtime.selectJob("courier");
            parkAt(game, state.mission.from.x, state.mission.from.z);
            game.step(2, idle());
            assert.equal(state.mission.cargo, true);
            assert.equal(runtime.selectJob("heist"), false);
        }));

    it("a new run plays the scheduled job again, not the one picked before", () =>
        withGame((game) => {
            const { runtime, state } = game;
            runtime.startRun();
            assert.equal(runtime.selectJob("bossHeli"), true);
            runtime.startRun();
            assert.deepEqual([state.mission.jobId, state.mission.isBoss, state.wanted.level], ["courier", false, 0]);
        }));

    it("a restart frees the far models of traffic: their number stays bounded over 10 restarts", () =>
        withGame(async (game) => {
            const { farModelCount } = await import("../src/vehicles.js");
            const counts = [];
            for (let run = 0; run < 10; run += 1) {
                game.runtime.startRun();
                game.step(30, idle());
                counts.push(farModelCount());
            }
            assert.ok(counts[0] > 0, "a run draws cars in their far form");
            // Without the release the cache holds every colour of every run; with it only the cars of this one.
            const perRun = 2 * game.runtime.entityCounts().traffic + 60;
            assert.ok(counts.every((count) => count <= perRun), `far models per run: ${counts.join(", ")}`);
        }));

    it("picking the running job again changes nothing; a failed job cannot be swapped for free", () =>
        withGame((game) => {
            const { runtime, state } = game;
            const mission = quietJob(game, "courier");
            game.step(5 * 60, idle());
            mission.collisionCount = 1;
            const before = [mission.timer, mission.collisionCount, mission.from.x, mission.from.z];
            assert.equal(runtime.selectJob("courier"), true);
            assert.deepEqual([mission.timer, mission.collisionCount, mission.from.x, mission.from.z], before);
            mission.timer = 0;
            game.step(1, idle());
            assert.equal(mission.failed, true);
            assert.equal(runtime.selectJob("heist"), false);
            assert.equal(runtime.selectJob("courier"), false);
            assert.equal(state.mission.failed, true);
        }));

    it("a boss picked in chain step 1 pays no chain bonus", () =>
        withGame((game) => {
            const { runtime, state } = game;
            const pay = (chainFailed) => {
                runtime.startRun();
                const mission = quietJob(game, "bossHeli");
                assert.deepEqual([mission.chainStep, mission.chainLength], [1, 3]);
                mission.chainFailed = chainFailed;
                const loot = state.run.loot;
                runtime.missions.complete();
                return state.run.loot - loot;
            };
            assert.equal(pay(false), pay(true));
        }));

    it("the getaway's way out is far from where the cops were shaken off", () =>
        withGame((game) => {
            const { runtime, state } = game;
            const mission = quietJob(game, "getaway");
            const shake = () => {
                state.wanted.status = "CLEAR";
                for (let i = 0; i < 4 * 60 && mission.phase === "lose"; i += 1) runtime.missions.update(1 / 60);
                assert.equal(mission.phase, "deliver");
                return { ...mission.to };
            };
            const first = shake();
            // The same job again, this time shaken off right next to its way out.
            mission.timer = 0;
            runtime.missions.update(1 / 60);
            assert.equal(runtime.missions.retry(), true);
            runtime.placePlayer(first.x + 3, first.z, 0);
            const second = shake();
            const away = Math.hypot(second.x - first.x - 3, second.z - first.z);
            assert.ok(away >= 160, `${away.toFixed(0)} m`);
        }));

    it("driving through at 15 m/s does not arm the hand-in; stopping does, E hands in (GP-HOTDROP-1)", () =>
        withGame((game) => {
            const { state } = game;
            const mission = quietJob(game, "courier");
            parkAt(game, mission.from.x, mission.from.z);
            game.step(2, idle());
            assert.equal(mission.phase, "deliver");
            const to = { ...mission.to };
            // Along the road, so the car never stands in a house.
            const alongZ = to.axis === "z";
            for (let d = -10; d <= 16; d += 0.25) {
                if (alongZ) parkAt(game, to.x, to.z + d, 15, 0);
                else parkAt(game, to.x + d, to.z, 15);
                game.step(1, idle());
                assert.equal(mission.turnInReady, false, `armed ${d} m from the centre`);
            }
            assert.deepEqual([mission.riskLevel, state.wanted.level], [0, 0], "no accidental hot drop");
            parkAt(game, to.x, to.z);
            game.step(2, idle());
            assert.equal(mission.turnInReady, true);
            assert.match(state.actionPrompt, /E Auftrag abgeben \| F Weiterziehen x1\.35/);
            game.step(1, idle().press("e"));
            assert.equal(state.mission.stage, 2);
        }));

    it("F pushes on: more money, more heat, a new district point or the hideout", () =>
        withGame((game) => {
            const { state, runtime, world } = game;
            const mission = quietJob(game, "courier");
            parkAt(game, mission.from.x, mission.from.z);
            game.step(2, idle());
            const targets = [...world.anchors.missionPoints[mission.districtId], poi("safehouse")];
            for (let tier = 1; tier <= 3; tier += 1) {
                const previous = { ...mission.to };
                parkAt(game, previous.x, previous.z);
                game.step(2, idle());
                const timer = mission.timer;
                game.step(1, idle().press("f"));
                assert.equal(mission.riskLevel, tier);
                assert.equal(state.wanted.level, tier);
                assert.ok(mission.timer > timer);
                assert.ok(targets.some((point) => point.x === mission.to.x && point.z === mission.to.z), mission.to.name);
                assert.ok(garageClear(mission.to));
            }
            assert.equal(runtime.missions.canPush(), false, "the last tier has no push");
        }));

    it("a failure: heat +1, combo gone, same stage, first retry free on E, then paid, else re-rolled (GP-FAIL-1, INPUT-RETRY-X)", () =>
        withGame((game) => {
            const { state } = game;
            const mission = quietJob(game, "courier");
            const places = [mission.from.id, mission.to.id];
            Object.assign(state.combo, { chain: 5, multiplier: 3, timer: 4 });
            state.cash = 0;
            const fail = () => {
                mission.timer = 0.001;
                game.step(1, idle());
                assert.equal(mission.failed, true);
            };
            fail();
            assert.deepEqual([state.wanted.level, state.combo.chain, state.combo.multiplier, mission.stage], [1, 0, 1, 1]);
            game.step(1, idle());
            assert.match(state.actionPrompt, /^E Erneut versuchen \(gratis\)/);
            // The garage does not swallow the retry key.
            const garage = poi("garage");
            game.runtime.placePlayer(garage.x, garage.z, 0);
            game.step(1, idle().press("e"));
            assert.deepEqual([mission.failed, mission.stage, state.screen], [false, 1, "playing"]);
            assert.deepEqual([mission.from.id, mission.to.id], places, "the retry is the same job");
            fail();
            game.step(1, idle());
            assert.equal(mission.failCost, 72);
            game.step(1, idle().press("e"));
            assert.equal(mission.failed, true, "no cash, no retry");
            game.step(9 * 60, idle());
            assert.deepEqual([mission.failed, mission.stage, mission.jobId], [false, 1, "courier"], "re-rolled, not skipped");
            fail();
            state.cash = 100;
            game.step(1, idle().press("e"));
            assert.deepEqual([mission.failed, state.cash], [false, 28]);
        }));

    it("the chain bonus is lost after a failure and back with the next chain", () =>
        withGame((game) => {
            const { state, runtime } = game;
            const mission = state.mission;
            // Nothing else talks over the hand-in toast.
            state.achievements = ACHIEVEMENTS.map((item) => item.id);
            state.contract.claimed = true;
            const toast = () => {
                runtime.notifier.clear();
                runtime.missions.complete();
                return runtime.notifier.list.map((entry) => entry.text).join(" | ");
            };
            const chain = () => [toast(), toast(), toast()];
            assert.ok(chain()[2].includes("Kette +$"));
            mission.timer = 0.001;
            game.step(1, idle());
            game.step(1, idle().press("e"));
            assert.equal(mission.failed, false);
            assert.ok(!chain()[2].includes("Kette +$"), "a chain with a failure pays no bonus");
            toast();
            assert.ok(!mission.isBoss);
            assert.ok(chain()[2].includes("Kette +$"), "the next chain pays again");
        }));

    it("a convoy job takes three hits, each raising the heat", () =>
        withGame((game) => {
            const { state, runtime } = game;
            const mission = quietJob(game, "convoy");
            assert.equal(mission.phase, "hit");
            const car = runtime.missions.mover();
            for (let hit = 1; hit <= 3; hit += 1) {
                parkAt(game, car.x + 20, car.z);
                game.step(60, idle());
                parkAt(game, car.x + 3, car.z, 14);
                game.step(1, idle());
                assert.equal(state.wanted.level, hit);
            }
            assert.equal(mission.phase, "deliver");
            assert.equal(mission.to.name, poi("safehouse").name);
        }));

    it("a convoy event takes three hits too (BAL-REWARD-1)", () =>
        withGame((game) => {
            const { state, runtime } = game;
            game.step(1, idle());
            runtime.setBustEnabled(false);
            runtime.entities.police.length = 0;
            runtime.entities.traffic.length = 0;
            state.worldEvent.timer = 0;
            state.district = DISTRICTS[0];
            for (let i = 0; i < 60 && !runtime.entities.eventPickups.some((event) => event.kind === "convoy"); i += 1) {
                for (const event of runtime.entities.eventPickups) event.life = 0;
                game.step(1, idle());
                state.worldEvent.timer = 0;
                game.step(1, idle());
            }
            const convoy = runtime.entities.eventPickups.find((event) => event.kind === "convoy");
            assert.ok(convoy, "a convoy event came");
            const events = state.stats.events;
            for (let hit = 1; hit <= 3; hit += 1) {
                parkAt(game, convoy.x + 20, convoy.z);
                game.step(60, idle());
                assert.equal(state.stats.events, events, "touching it does not collect it");
                const heat = state.wanted.level;
                parkAt(game, convoy.x + 3, convoy.z, 14);
                game.step(1, idle());
                assert.equal(state.wanted.level, Math.min(5, heat + 1));
            }
            assert.equal(state.stats.events, events + 1);
        }));

    it("the getaway opens the way out only after 3 s out of sight (GP-ESCAPE-MISSION)", () =>
        withGame((game) => {
            const { state, runtime } = game;
            const mission = quietJob(game, "getaway");
            assert.deepEqual([mission.phase, mission.to, state.wanted.level], ["lose", null, 2]);
            const step = (status, seconds) => {
                for (let i = 0; i < seconds * 60; i += 1) {
                    state.wanted.status = status;
                    runtime.missions.update(1 / 60);
                }
            };
            step("SEARCH", 5);
            assert.equal(mission.phase, "lose", "nobody has seen the car yet");
            step("CHASE", 2);
            step("SEARCH", 2.5);
            step("CHASE", 0.1);
            step("SEARCH", 2.5);
            assert.equal(mission.phase, "lose", "a new sighting starts the count again");
            step("SEARCH", 0.6);
            assert.equal(mission.phase, "deliver");
            assert.ok(mission.to && mission.timer > 0);
        }));

    it("heist and order need a stop; their heat comes with the cargo and says why (GP-HEAT-1)", () =>
        withGame((game) => {
            const { state, runtime } = game;
            for (const [id, heat, reason] of [["heist", 3, "Alarm am Tresor"], ["order", 2, "gestohlen"]]) {
                state.wanted.level = 0;
                const mission = quietJob(game, id);
                assert.equal(state.wanted.level, 0, "no heat at the start");
                parkAt(game, mission.from.x, mission.from.z, 14);
                game.step(1, idle());
                assert.equal(mission.cargo, false, "driving through takes nothing");
                runtime.notifier.clear();
                for (let i = 0; i < 4 * 60 && !mission.cargo; i += 1) {
                    parkAt(game, mission.from.x, mission.from.z);
                    game.step(1, idle());
                }
                assert.deepEqual([mission.phase, state.wanted.level], ["deliver", heat]);
                assert.ok(runtime.notifier.list.some((entry) => entry.text.includes(reason)), `${id} tells why`);
                runtime.selectJob("courier");
                state.mission.cargo = false;
                state.mission.progress = 0;
            }
        }));

    it("breaking through a blockade at 14 m/s removes the barrier without a collision (BUG-BOSS-BLOCKADE)", () =>
        withGame((game) => {
            const { state, runtime } = game;
            const mission = quietJob(game, "bossBlockade");
            const blockers = runtime.entities.roadblocks.filter((block) => block.bossOwned);
            assert.equal(blockers.length, 2);
            for (const [index, blocker] of blockers.entries()) {
                const health = state.player.health;
                for (let d = -12; d <= 14 && mission.progress === index && mission.phase === "breach"; d += 14 / 60) {
                    parkAt(game, blocker.x + d, blocker.z, 14);
                    game.step(1, idle());
                }
                assert.ok(!runtime.entities.roadblocks.includes(blocker), "the barrier is gone");
                assert.equal(state.player.health, health, "no damage");
                assert.equal(mission.collisionCount, 0);
                if (index === 0) assert.equal(mission.progress, 1, "the checkpoint lies behind the barrier");
            }
            assert.equal(mission.phase, "deliver");
        }));

    it("an old v5 save with mission fields loads and keeps its data", () => {
        const stored = { ...createDefaultProfile(CAR_MODELS, UPGRADES), cash: 4321, mission: { stage: 9, chainIndex: 8, chainFailed: true }, chain: { stage: 2 } };
        const loaded = sanitizeProfile(JSON.parse(JSON.stringify(stored)), CAR_MODELS, UPGRADES);
        assert.deepEqual([loaded.version, loaded.cash], [SAVE_VERSION, 4321]);
    });
});

// ---------------------------------------------------------------------------------------------------
// Phase 0 emergency fixes, all on the headless runtime with seed 1337.

const idle = () => createFakeInput({ throttle: false });
const poi = (id) => POIS.find((entry) => entry.id === id);

/** Fresh headless game for one test; disposed afterwards. */
async function withGame(run, options = {}) {
    const game = await createHeadlessRuntime({ seed: DEFAULT_SEED, ...options });
    try {
        return await run(game);
    } finally {
        game.dispose();
    }
}

/** Swaps the city for a hand-built collision layout (no grid) and removes every NPC, pickup and hazard. */
function arena(game, { buildings = [], obstacles = [] } = {}) {
    Object.assign(game.world, { grid: null, buildings, obstacles });
    const { traffic, police, pickups, hazards } = game.runtime.entities;
    for (const list of [traffic, police, pickups, hazards]) list.length = 0;
}

/** Steps once and returns the health lost in that step (heals count as 0). */
function stepDamage(game, input) {
    const before = game.state.player.health;
    game.step(1, input);
    return Math.max(0, before - game.state.player.health);
}

/**
 * A street lamp with a free run-up: 10 m behind and 20 m beyond it no building or prop, both sides
 * clear for the falling pole, away from the POIs. Returns { lamp, dx, dz } (unit approach direction).
 */
function findLampApproach(world) {
    for (const lamp of world.obstacles) {
        if (lamp.type !== "lamp" || lamp.destroyed || POIS.some((p) => Math.hypot(p.x - lamp.x, p.z - lamp.z) < 14)) continue;
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            let clear = true;
            for (let d = -20; d <= 10 && clear; d += 0.5) {
                const x = lamp.x - dx * d;
                const z = lamp.z - dz * d;
                const other = obstacleAt(world, x, z, 1.4);
                if (insideBuilding(world, x, z, 1.6) || (other && other !== lamp)) clear = false;
            }
            for (const side of [1, -1]) {
                for (let d = 0; d <= 6 && clear; d += 0.5) {
                    if (insideBuilding(world, lamp.x + dz * side * d, lamp.z - dx * side * d, 1.4)) clear = false;
                }
            }
            if (clear) return { lamp, dx, dz };
        }
    }
    throw new Error("no street lamp with a free run-up found");
}

/**
 * Drives into a lamp at 14 m/s until it breaks. Traffic is removed so nothing else touches the car.
 * Returns { hazard, lamp, breakDamage }.
 */
function breakLamp(game) {
    game.runtime.entities.traffic.length = 0;
    const { lamp, dx, dz } = findLampApproach(game.world);
    game.runtime.placePlayer(lamp.x - dx * 7, lamp.z - dz * 7, Math.atan2(dx, dz));
    Object.assign(game.state.player, { vx: dx * 14, vz: dz * 14, speed: 14, speedMag: 14 });
    const drive = createFakeInput({ throttle: true });
    for (let i = 0; i < 90; i += 1) {
        const breakDamage = stepDamage(game, drive);
        const hazard = game.runtime.entities.hazards.find((entry) => entry.type === "fallenLamp");
        if (hazard) return { hazard, lamp, breakDamage };
    }
    throw new Error("the lamp did not break");
}

/** Pins the player onto `point` (standing still) and steps once; returns the health lost. */
function pinnedStep(game, point) {
    game.runtime.placePlayer(point.x, point.z, game.state.player.rotation);
    return stepDamage(game, idle());
}

/**
 * Police control for the CHASE tests: the first cop that is not driving off is held `chaseDistance` m from the
 * player (close enough to count as seen), every other cop parked at `far`. Then one step.
 */
function stepWithCops(game, input, { chaseDistance = null, far }) {
    const player = game.state.player;
    const chaser = game.runtime.entities.police.find((agent) => !agent.leaving);
    game.runtime.entities.police.forEach((agent) => {
        const chasing = agent === chaser && chaseDistance !== null;
        agent.x = chasing ? player.x + chaseDistance : far.x;
        agent.z = chasing ? player.z : far.z;
        agent.mesh.position.set(agent.x, agent.mesh.position.y, agent.z);
    });
    game.step(1, input);
}

/** Heat `level` with cops spawned away from the POIs (one step at the start position). */
function raiseHeat(game, level) {
    game.runtime.setHeat(level);
    game.step(1, idle());
    assert.ok(game.runtime.entities.police.length > 0, "heat brings cops");
}

describe("fallen lamp (SIM-M1, BUG-HAZ1)", () => {
    it("pinned inside for 60 steps (< 1.2 s): at most one hit", async () => {
        await withGame((game) => {
            const { hazard } = breakLamp(game);
            hazard.warn = 0; // measure the contact cooldown alone
            let hits = 0;
            for (let i = 0; i < 60; i += 1) if (pinnedStep(game, hazard) > 0) hits += 1;
            assert.equal(hits, 1, "one hit, then the cooldown holds (it used to hit every step: ~210 HP/s)");
            assert.ok(game.state.player.health > 0 && game.state.screen === "playing");
        });
    });

    it("free with throttle for 120 steps: under 10 HP lost and out of the radius", async () => {
        await withGame((game) => {
            const { hazard } = breakLamp(game);
            const drive = createFakeInput({ throttle: true });
            let damage = 0;
            for (let i = 0; i < 120; i += 1) damage += stepDamage(game, drive);
            const player = game.state.player;
            assert.ok(damage < 10, `lost ${damage.toFixed(1)} HP after the break`);
            assert.ok(Math.hypot(player.x - hazard.x, player.z - hazard.z) > hazard.radius + player.radius, "the car drove clear of the fallen pole");
        });
    });

    it("the 0.6 s warning keeps the breaking step from also being a hazard hit", async () => {
        await withGame((game) => {
            const { hazard, lamp } = breakLamp(game);
            const player = game.state.player;
            assert.ok(hazard.warn > 0 && hazard.warn <= 0.6, "the fallen lamp starts with its warning");
            assert.equal(hazard.touched, false, "no hazard hit in the breaking step");
            const toHazard = [hazard.x - lamp.x, hazard.z - lamp.z];
            const toPlayer = [player.x - lamp.x, player.z - lamp.z];
            assert.ok(Math.hypot(...toHazard) > 3, "the pole lies beside the lamp's base");
            assert.ok(toHazard[0] * toPlayer[0] + toHazard[1] * toPlayer[1] <= 0.5, "it falls away from the car's side");
            let lost = 0;
            while (hazard.warn > 0) lost += pinnedStep(game, hazard);
            assert.equal(lost, 0, "no damage while the warning runs, even inside the radius");
        });
    });
});

describe("races, economy and contracts (Phase 6c: GP-OVERLAP-RACE, BAL-RACE-LAST, BAL-REWARD-1, BUG-CONTRACT-TAGS)", () => {
    /** A race marker on a road spot well away from every POI, with the car standing on it. */
    function raceMarker(game) {
        const { runtime, state, world } = game;
        runtime.setSpawnsFrozen(true);
        runtime.setBustEnabled(false);
        for (const list of Object.values(runtime.entities)) list.length = 0;
        const spot = world.anchors.eventSpots.find((entry) => world.anchors.pois.every((point) => Math.hypot(point.x - entry.x, point.z - entry.z) > 40));
        const event = { id: "streetRace", kind: "race", label: "Rennen", color: "#79ffb3", mesh: new THREE_LIB.Group(), x: spot.x, z: spot.z, baseY: 1.4, life: 60, maxLife: 60, score: 0, districtId: "core" };
        runtime.entities.eventPickups.push(event);
        state.worldEvent.active = true;
        parkAt(game, spot.x, spot.z);
        return event;
    }

    it("no race starts by itself; a broke player is refused with the amount; E pays the fee and starts", () =>
        withGame((game) => {
            const { state, runtime } = game;
            const event = raceMarker(game);
            state.cash = 50;
            game.step(2, idle());
            assert.equal(state.race, null, "driving up does not start it");
            assert.match(state.actionPrompt, /Startgeld \$200.*nur \$50/);
            game.step(1, idle().press("e"));
            assert.deepEqual([state.race, state.cash], [null, 50]);
            assert.match(runtime.notifier.list.map((toast) => toast.text).join(" "), /Rennen abgelehnt.*\$200.*\$50/);
            state.cash = 500;
            parkAt(game, event.x, event.z, 12);
            game.step(1, idle().press("e"));
            assert.equal(state.race, null, "not at speed");
            parkAt(game, event.x, event.z);
            game.step(1, idle());
            assert.match(state.actionPrompt, /^E Rennen starten \(Startgeld \$200/);
            game.step(1, idle().press("e"));
            assert.ok(state.race?.active);
            assert.deepEqual([state.cash, runtime.entities.eventPickups.length], [300, 0]);
        }));

    it("the job timer pauses during the race and no other event turns up (GP-OVERLAP-RACE)", () =>
        withGame((game) => {
            const { state, runtime } = game;
            raceMarker(game);
            state.cash = 200;
            game.step(1, idle().press("e"));
            assert.ok(state.race?.active);
            runtime.setSpawnsFrozen(false);
            state.worldEvent.timer = 0.01;
            const timer = state.mission.timer;
            game.step(120, idle());
            assert.equal(state.mission.timer, timer);
            assert.equal(runtime.entities.eventPickups.length, 0, "the race is the one event");
            runtime.modes.stop();
            game.step(60, idle());
            assert.ok(state.mission.timer < timer - 0.9, "the clock runs again");
        }));

    it("only places 1 and 2 pay, only a win counts as an event (BAL-RACE-LAST)", () =>
        withGame((game) => {
            const { state, runtime } = game;
            state.achievements = ACHIEVEMENTS.map((item) => item.id);
            state.contract.claimed = true;
            const finish = (place) => {
                runtime.setSpawnsFrozen(true);
                runtime.modes.start("race", { x: state.player.x, z: state.player.z });
                const race = state.race;
                for (let i = 0; i < place - 1; i += 1) race.racers[i].finished = true;
                race.player.index = race.checkpoints.length - 1;
                const last = race.checkpoints[race.player.index];
                state.run.loot = 0;
                const events = state.stats.events;
                assert.deepEqual([state.popups[0].text, state.popups[0].type], ["RENNEN!", "race"]);
                parkAt(game, last.x, last.z);
                game.step(1, idle());
                assert.equal(state.race, null);
                if (place <= 2) assert.deepEqual([state.popups[0].text, state.popups[0].type], [`PLATZ ${place}!`, "race"]);
                return [state.run.loot > 0, state.stats.events - events];
            };
            assert.deepEqual([finish(1), finish(2), finish(3)], [[true, 1], [true, 0], [false, 0]]);
            assert.equal(RACE.payouts.length, 2);
        }));

    it("an average job pays at least the average event, even at stage 1 (BAL-REWARD-1)", () => {
        const average = JOBS.reduce((sum, job) => sum + Math.floor(jobs.jobPay(1, job) * jobs.JOB_CASH_FACTOR), 0) / JOBS.length;
        assert.equal(jobs.JOB_CASH_FACTOR, 0.5);
        assert.ok(average >= averageEventCash(), `job ${average} vs event ${averageEventCash().toFixed(0)}`);
    });

    it("a night buys a few upgrades, a new car takes several nights", () => {
        const { perRun, rows } = economyTable();
        assert.equal(perRun, estimateRunCash());
        const { loot, secured } = nightIncome();
        assert.ok(loot.races > 0 && loot.cleanEscape > 0 && secured.tags > 0, "races, tags and escape are modelled");
        const upgrades = rows.filter((row) => !row.item.startsWith("Auto "));
        const bought = upgrades.length / upgrades.reduce((sum, row) => sum + row.runs, 0);
        assert.ok(bought >= 1 && bought <= 4, `${bought.toFixed(2)} upgrades of mean price per night`);
        for (const row of rows.filter((entry) => entry.item.startsWith("Auto "))) assert.ok(row.runs >= 2 && row.runs <= 6, `${row.item}: ${row.runs.toFixed(1)} nights`);
    });

    it("a new run starts in the district with the lowest reputation, or the chosen one (PROG-DISTRICT-1)", () =>
        withGame((game) => {
            const { state, runtime } = game;
            assert.equal(jobs.startDistrictFor({}), "core");
            assert.equal(jobs.startDistrictFor({ core: 40, foundry: 40, hillside: 10, docks: 40, oldtown: 20 }), "hillside");
            Object.assign(state.reputation, { core: 200, foundry: 90, hillside: 90, docks: 10, oldtown: 90 });
            runtime.startRun();
            assert.equal(state.mission.districtId, "docks");
            assert.equal(runtime.setStartDistrict("oldtown"), true);
            assert.deepEqual([state.mission.districtId, state.mission.stage], ["oldtown", 1]);
            assert.equal(state.mission.chainName, jobs.DISTRICT_JOB_TEXT.oldtown.courier.title, "Old Town has its own jobs");
            assert.equal(runtime.setStartDistrict("nowhere"), false);
            runtime.startRun();
            assert.equal(state.mission.districtId, "oldtown", "the choice outlives a restart");
            runtime.setStartDistrict(null);
            assert.equal(state.mission.districtId, "docks");
            assert.deepEqual(Object.keys(jobs.DISTRICT_JOB_TEXT.oldtown), JOBS.map((job) => job.id));
        }));

    it("tag contracts count their own district and expire when too few tags are left (BUG-CONTRACT-TAGS)", () =>
        withGame((game) => {
            const { state, runtime, world } = game;
            state.achievements = ACHIEVEMENTS.map((item) => item.id);
            state.reputation.core = 400;
            runtime.setSpawnsFrozen(true);
            const own = world.tags.filter((tag) => tag.districtId === "core");
            const other = world.tags.find((tag) => tag.districtId === "docks");
            const hold = (progress) => Object.assign(state.contract, { id: "tagsDowntown", base: 0, progress, claimed: false, completed: false });
            hold(0);
            const spray = (tag) => {
                parkAt(game, tag.x, tag.z);
                game.step(1, idle());
                assert.equal(tag.collected, true);
            };
            spray(other);
            assert.equal(state.contract.progress, 0, "a tag elsewhere does not count");
            spray(own[0]);
            assert.equal(state.contract.progress, 1);
            // Two tags left, two needed: it stays.
            for (const tag of own.slice(1, -2)) tag.collected = true;
            runtime.reset();
            assert.deepEqual([state.contract.id, state.contract.progress], ["tagsDowntown", 1]);
            own.at(-1).collected = true;
            runtime.reset();
            assert.notEqual(state.contract.id, "tagsDowntown");
            assert.match(runtime.notifier.list.map((toast) => toast.text).join(" "), /Tagesziel verfallen: Neon-Writer/);
        }));
});

describe("garage, safehouse and the E key (BUG-POI1, GP-EXPL-*)", () => {
    it("garage with turnInReady: E completes the mission; without a claim E opens the garage", async () => {
        await withGame((game) => {
            const garage = poi("garage");
            const mission = game.state.mission;
            game.runtime.placePlayer(garage.x, garage.z, 0);
            Object.assign(mission, {
                type: "courier", phase: "deliver", cargo: true, failed: false, timer: 60,
                from: { name: "Hub", x: 0, z: 0 }, to: { name: garage.name, x: garage.x, z: garage.z }, turnInReady: true,
            });
            const stage = mission.stage;
            game.step(1, idle().press("e"));
            assert.equal(mission.stage, stage + 1, "E handed the mission in");
            assert.equal(game.state.screen, "playing", "the garage did not swallow the key");
            game.step(1, idle().press("e"));
            assert.equal(game.state.screen, "garage", "without a hand-in E opens the garage");
        });
    });

    it("safehouse in CHASE: E leaves heat and cash alone; two E presses in the cooldown bribe once", async () => {
        await withGame((game) => {
            const safehouse = poi("safehouse");
            const far = { x: 60, z: 60 };
            // A heat-lowering scanner pickup at the start would skew the levels (the seeded layout shifts with every
            // object created), and where the cops spawn depends on the stream too: no pickups, and be seen first.
            game.runtime.entities.pickups.length = 0;
            raiseHeat(game, 2);
            for (let i = 0; i < 5 && game.state.wanted.status !== "CHASE"; i += 1) stepWithCops(game, idle(), { chaseDistance: 8, far });
            assert.equal(game.state.wanted.status, "CHASE");
            game.runtime.placePlayer(safehouse.x, safehouse.z, 0);
            game.state.cash = 1000;
            for (let i = 0; i < 20; i += 1) stepWithCops(game, idle().press("e"), { chaseDistance: 8, far });
            assert.equal(game.state.wanted.status, "CHASE");
            assert.deepEqual([game.state.wanted.level, game.state.cash], [2, 1000], "no free tick and no bribe while chased");

            stepWithCops(game, idle().press("e"), { far });
            stepWithCops(game, idle().press("e"), { far });
            assert.equal(game.state.wanted.status, "SEARCH");
            assert.equal(game.state.cash, 700, "two presses inside the cooldown: one bribe of $150 per level");
            assert.equal(game.state.wanted.level, 1);
            for (let i = 0; i < 3 * 60; i += 1) stepWithCops(game, idle(), { far });
            assert.equal(game.state.wanted.level, 1, "no free tick after the bribe (hiding alone needs longer)");
        });
    });

    it("garage in CHASE: no repair; buying armor does not heal", async () => {
        await withGame((game) => {
            const garage = poi("garage");
            const far = { x: -60, z: 60 };
            // No pickups: a repair pickup near the garage would heal too, and an EMP picked up at the start would
            // knock the cops out (the seeded layout decides where they lie).
            game.runtime.entities.pickups.length = 0;
            raiseHeat(game, 2);
            game.runtime.placePlayer(garage.x, garage.z, 0);
            Object.assign(game.state.player, { health: 50, regenCooldown: 99 });
            for (let i = 0; i < 20; i += 1) stepWithCops(game, idle(), { chaseDistance: 8, far });
            assert.equal(game.state.wanted.status, "CHASE");
            assert.equal(game.state.player.health, 50, "no repair tick during a chase");
            game.state.cash = 100;
            stepWithCops(game, idle(), { far });
            assert.equal(game.state.player.health, 68, "unseen, the garage repairs again (+18)");
            assert.equal(game.state.cash, 55, "for $2.5 per HP at heat 2");

            game.state.player.health = 50;
            game.state.cash = 99999;
            const armor = game.state.upgrades.armor;
            game.runtime.buyUpgrade("armor");
            assert.equal(game.state.upgrades.armor, armor + 1);
            assert.equal(game.state.player.health, 50, "armor raises max health only");
        });
    });
});

describe("exploits, heat and reset (Phase 6b)", () => {
    const far = { x: 60, z: 60 };
    /** Steps with every cop held far away (unseen). */
    const unseen = (game, steps) => {
        for (let i = 0; i < steps; i += 1) stepWithCops(game, idle(), { far });
    };
    const emptyWorld = (game) => {
        for (const list of [game.runtime.entities.pickups, game.runtime.entities.traffic, game.runtime.entities.hazards]) list.length = 0;
        game.runtime.setSpawnsFrozen(true);
    };

    it("18 s in the safehouse during a chase do not lower the heat; standing unseen there decays twice as fast", () =>
        withGame((game) => {
            const { state, runtime } = game;
            const safehouse = poi("safehouse");
            runtime.entities.pickups.length = 0;
            raiseHeat(game, 2);
            emptyWorld(game);
            runtime.placePlayer(safehouse.x, safehouse.z, 0);
            for (let i = 0; i < 18 * 60; i += 1) stepWithCops(game, idle(), { chaseDistance: 8, far });
            assert.equal(state.wanted.status, "CHASE");
            assert.equal(state.wanted.level, 2);

            // Decay time at heat 2, unseen, in the open and hidden in the safehouse.
            const seconds = (spot) => {
                runtime.setHeat(2);
                state.wanted.decay = 0;
                runtime.placePlayer(spot.x, spot.z, 0);
                let steps = 0;
                while (state.wanted.level === 2 && steps < 60 * 60) {
                    stepWithCops(game, idle(), { far });
                    steps += 1;
                }
                return steps / 60;
            };
            const open = seconds({ x: 0, z: 0 });
            const hidden = seconds(safehouse);
            assert.ok(hidden < open * 0.55, `hidden ${hidden.toFixed(1)} s, open ${open.toFixed(1)} s`);
        }));

    it("clean escape: paid for natural decay only, not after a bribe, a hideout or an EMP", () =>
        withGame((game) => {
            const { state, runtime } = game;
            runtime.entities.pickups.length = 0;
            raiseHeat(game, 4);
            emptyWorld(game);
            runtime.placePlayer(0, 0, 0);
            const escape = (drop) => {
                runtime.setHeat(0);
                unseen(game, 1);
                runtime.setHeat(4);
                unseen(game, 1);
                assert.equal(state.cleanEscape.active, true);
                state.run.loot = 0;
                drop();
                for (let i = 0; i < 80 * 60 && state.wanted.level > 0; i += 1) unseen(game, 1);
                unseen(game, 1);
                assert.equal(state.wanted.level, 0);
                return state.run.loot;
            };
            assert.ok(escape(() => {}) >= 500, "shaken off by driving");
            assert.equal(escape(() => {
                const safehouse = poi("safehouse");
                state.cash = 2000;
                state.safehouseBribeCooldown = 0;
                runtime.placePlayer(safehouse.x, safehouse.z, 0);
                stepWithCops(game, idle().press("e"), { far });
                assert.equal(state.cash, 1400, "bribed at heat 4");
                runtime.placePlayer(0, 0, 0);
            }), 0);
            // Hiding speeds the decay up; leaving before the level drops does not make it natural again.
            assert.equal(escape(() => {
                const safehouse = poi("safehouse");
                state.cash = 0;
                runtime.placePlayer(safehouse.x, safehouse.z, 0);
                unseen(game, 60);
                assert.equal(state.wanted.level, 4, "left before the first drop");
                assert.equal(state.cleanEscape.active, false, "the hideout ends the clean escape");
                runtime.placePlayer(0, 0, 0);
            }), 0);
            // An EMP leaves the level where it is, and the way down that follows does not pay.
            assert.equal(escape(() => {
                runtime.entities.pickups.push({ type: "emp", x: state.player.x, z: state.player.z, baseY: 1.35, y: 1.35, rx: 0, ry: 0, spin: 2, t: 0, districtId: state.district.id });
                unseen(game, 2);
                assert.equal(state.wanted.level, 4);
                state.run.loot = 0;
            }), 0);
        }));

    it("EMP keeps the heat and stuns the cops in place; after 4 s they drive again (GP-EMP-ESCAPE)", () =>
        withGame((game) => {
            const { state, runtime } = game;
            runtime.entities.pickups.length = 0;
            raiseHeat(game, 3);
            game.step(240, idle());
            runtime.setSpawnsFrozen(true);
            const police = runtime.entities.police;
            const count = police.length;
            const cop = police[0];
            Object.assign(cop, { x: state.player.x + 12, z: state.player.z });
            runtime.entities.pickups.push({ type: "emp", x: state.player.x, z: state.player.z, baseY: 1.35, y: 1.35, rx: 0, ry: 0, spin: 2, t: 0, districtId: state.district.id });
            game.step(1, idle());
            assert.equal(state.wanted.level, 3, "the heat stays");
            assert.equal(police.length, count, "nobody is removed");
            assert.ok(cop.stunned > 3.9);
            const held = { x: cop.x, z: cop.z };
            game.step(3 * 60, idle());
            assert.ok(Math.hypot(cop.x - held.x, cop.z - held.z) < 0.5, "stands still");
            game.step(3 * 60, idle());
            assert.equal(cop.stunned, 0);
            assert.ok(Math.hypot(cop.x - held.x, cop.z - held.z) > 2, "drives again");
        }));

    it("EMP and scanner pickups: none below heat 2, at most 1 EMP and 2 scanners; scanner intel lasts 8 s", () =>
        withGame((game) => {
            const { state, runtime } = game;
            const { pickups } = runtime.entities;
            const spawn = (heat) => {
                runtime.setHeat(heat);
                pickups.length = 0;
                const counts = {};
                for (let i = 0; i < 600; i += 1) {
                    runtime.spawnPickup();
                    const type = pickups.at(-1).type;
                    counts[type] = (counts[type] ?? 0) + 1;
                }
                return [counts.emp ?? 0, counts.intel ?? 0];
            };
            runtime.setBustEnabled(false);
            assert.deepEqual(spawn(1), [0, 0]);
            assert.deepEqual(spawn(5), [1, 2]);
            pickups.length = 0;
            pickups.push({ type: "intel", x: state.player.x, z: state.player.z, baseY: 1.35, y: 1.35, rx: 0, ry: 0, spin: 2, t: 0, districtId: state.district.id });
            game.step(1, idle());
            assert.equal(state.wanted.level, 5, "intel does not lower the heat");
            assert.ok(state.wanted.intel > 7.9);
            // Heat 5 wrecks a standing car within these seconds: kept alive, the run has to go on.
            for (let second = 0; second < 8; second += 1) {
                state.player.health = 100;
                game.step(60, idle());
            }
            assert.ok(state.wanted.intel < 1e-6, "over after 8 s");
        }));

    it("provoke boosts cash pickups only, not job cash; contracts are paid as announced (GP-EXPL-PROVOKE)", () =>
        withGame((game) => {
            const { state, runtime } = game;
            state.achievements = ACHIEVEMENTS.map((item) => item.id);
            state.contract.claimed = true;
            const job = () => {
                state.run.loot = 0;
                Object.assign(state.mission, { type: "courier", jobId: "courier", stage: 1, chainStep: 1, chainLength: 3, cashoutMultiplier: 1, isBoss: false, bonus: null });
                runtime.missions.complete();
                return state.run.loot;
            };
            runtime.notifier.clear();
            const plain = job();
            const jobToasts = runtime.notifier.list.map((toast) => toast.text).join(" | ");
            assert.ok(jobToasts.includes("Beute +$") && !jobToasts.includes("Bank +$"), jobToasts);
            state.provoke.active = 20;
            assert.equal(job(), plain);
            const pickup = () => {
                state.run.loot = 0;
                runtime.entities.pickups.length = 0;
                runtime.entities.pickups.push({ type: "cash", x: state.player.x, z: state.player.z, baseY: 1.35, y: 1.35, rx: 0, ry: 0, spin: 2, t: 0, districtId: state.district.id });
                game.step(1, idle());
                const shown = runtime.notifier.list.map((toast) => toast.text).join(" | ");
                assert.ok(shown.includes(`+$${state.run.loot} Beute`), shown);
                return state.run.loot;
            };
            runtime.notifier.clear();
            const boosted = pickup();
            state.provoke.active = 0;
            runtime.notifier.clear();
            assert.ok(Math.abs(boosted - pickup() * 1.5) <= 1, "x1.5 on the pickup");
        }));

    it("closure barriers can be hit, stay after the reward and have a contact cooldown (BUG-CLOSURE)", () =>
        withGame((game) => {
            const { state, runtime } = game;
            const { eventPickups, hazards } = runtime.entities;
            emptyWorld(game);
            runtime.setSpawnsFrozen(false);
            // Roll world events until a closure appears.
            let event = null;
            for (let i = 0; i < 400 && !event; i += 1) {
                eventPickups.length = 0;
                hazards.length = 0;
                state.worldEvent.active = false;
                state.worldEvent.timer = 0;
                game.step(1, idle());
                event = eventPickups.find((entry) => entry.kind === "closure") ?? null;
            }
            assert.ok(event, "a closure spawned");
            runtime.setSpawnsFrozen(true);
            runtime.entities.traffic.length = 0;
            const barrier = hazards.find((entry) => entry.type === "closureBarrier");
            Object.assign(state.player, { health: 100 });
            const hits = () => {
                let count = 0;
                for (let i = 0; i < 60; i += 1) {
                    runtime.placePlayer(barrier.x, barrier.z, 0);
                    if (stepDamage(game, idle()) > 0) count += 1;
                }
                return count;
            };
            assert.equal(hits(), 1, "one hit within the cooldown");
            assert.ok(hazards.includes(barrier) && eventPickups.includes(event), "not collected from a barrier");
            const events = state.stats.events;
            runtime.placePlayer(event.x, event.z, 0);
            runtime.notifier.clear();
            game.step(1, idle());
            assert.equal(state.stats.events, events + 1, "the gap pays");
            const toasts = runtime.notifier.list.map((toast) => toast.text).join(" | ");
            assert.ok(toasts.includes("Beute +$") && !toasts.includes("Bank +$"), toasts);
            assert.ok(hazards.includes(barrier), "the barriers stay");
        }));

    it("witnesses: speeding in front of a patrol raises heat 0 to 1 with a reason; without one it does not", () =>
        withGame((game) => {
            const { state, runtime } = game;
            emptyWorld(game);
            const police = runtime.entities.police;
            const drive = (distance, seconds, setup = {}) => {
                runtime.setHeat(0);
                for (let i = 0; i < seconds * 60; i += 1) {
                    runtime.placePlayer(0, -100, 0);
                    Object.assign(state.player, { vx: 0, vz: 28, speed: 28, speedMag: 28 }, setup);
                    for (const agent of police) Object.assign(agent, { x: 0, z: -100 - distance, speed: 0, losTimer: 0 });
                    game.step(1, createFakeInput({ throttle: true }));
                    if (state.wanted.level) return (i + 1) / 60;
                }
                return null;
            };
            runtime.setSpawnsFrozen(false);
            game.step(120, idle());
            runtime.setSpawnsFrozen(true);
            assert.ok(police.length > 0, "patrols at heat 0");
            assert.equal(drive(80, 3), null, "too far to see");
            const after = drive(20, 3);
            assert.ok(after >= 1.4 && after <= 2, `after 1.5 s: ${after}`);
            assert.equal(state.wanted.level, 1);
            assert.match(runtime.notifier.list.map((toast) => toast.text).join(" | "), /beim Rasen gesehen/);
        }));

    it("a witnessed traffic crash raises the heat up to 2 and never further", async () => {
        const { createWanted } = await import("../src/game/wanted.js");
        const state = { running: false, cameraShake: 0, player: { x: 0, z: 0 }, wanted: { level: 0, clock: 0, crashLog: [], crashCooldown: 0, ramCooldown: 0 } };
        const entities = { police: [{ x: 10, z: 0, los: true }], hazards: [] };
        const wanted = createWanted({ state, entities, notify() {}, systems: { economy: { getHeatTier: () => ({ name: "" }) } } });
        const levels = [];
        for (let i = 0; i < 4; i += 1) {
            state.wanted.crashCooldown = 0;
            wanted.registerTrafficCrash();
            levels.push(state.wanted.level);
        }
        assert.deepEqual(levels, [1, 2, 2, 2]);
    });

    it("ramming a cop raises the heat once per 10 s", () =>
        withGame((game) => {
            const { state, runtime } = game;
            runtime.entities.pickups.length = 0;
            raiseHeat(game, 1);
            emptyWorld(game);
            const ram = () => {
                const agent = runtime.entities.police[0];
                runtime.placePlayer(0, -100, 0);
                Object.assign(state.player, { vx: 0, vz: 16, speed: 16, speedMag: 16, health: 100 });
                Object.assign(agent, { x: 0, z: -97.6, speed: 0, cooldown: 0, leaving: false });
                game.step(1, idle());
            };
            ram();
            assert.equal(state.wanted.level, 2);
            ram();
            assert.equal(state.wanted.level, 2, "cooldown");
            state.wanted.ramCooldown = 0;
            ram();
            assert.equal(state.wanted.level, 3);
        }));

    it("60 s paused leave the weather timer unchanged", () =>
        withGame((game) => {
            game.step(1, idle());
            game.runtime.screens.pause();
            const timer = game.state.weather.timer;
            game.step(60 * 60, idle());
            assert.equal(game.state.weather.timer, timer);
        }));

    it("resetRunState restores every run field, however dirty (BUG-RESET2)", async () => {
        const { resetRunState } = await import("../src/game/runReset.js");
        const spawn = { x: 3, z: 4, rotation: 1 };
        // Profile, session and fields other systems own (missions.start, modes.stop, the save).
        const kept = new Set(["profile", "cash", "bestScore", "playerModelIndex", "unlockedCars", "carUpgrades", "carLooks", "upgrades", "look",
            "unlocks", "reputation", "districtUnlocks", "medals", "tags", "achievements", "lifetime", "contract", "mission", "modifiers", "debug",
            "renderPose", "resolvedLook", "lookCache", "upgradeVersion", "spawnsFrozen", "screen", "restartHold", "race", "startDistrict"]);
        const dirty = (target, key) => {
            const value = target[key];
            if (typeof value === "number") target[key] = 7777;
            else if (typeof value === "boolean") target[key] = !value;
            else if (typeof value === "string") target[key] = "dirty";
            else if (Array.isArray(value)) value.push("dirty");
            else if (value && typeof value === "object") for (const inner of Object.keys(value)) dirty(value, inner);
            else target[key] = "dirty";
        };
        const used = createInitialState();
        const fresh = createInitialState();
        for (const key of Object.keys(used)) if (!kept.has(key) && key !== "district") dirty(used, key);
        used.district = DISTRICTS[3];
        resetRunState(used, spawn);
        resetRunState(fresh, spawn);
        for (const key of Object.keys(fresh)) if (!kept.has(key)) assert.deepEqual(used[key], fresh[key], key);
    });

    it("a run above the old record is a new record, though the save is written during the run (BUG-SCORE1)", () =>
        withGame((game) => {
            const { state, runtime } = game;
            state.bestScore = 1000;
            runtime.reset();
            state.score = 5000;
            state.cash = 100;
            game.step(3 * 60, idle());
            runtime.endRun("busted");
            assert.equal(state.stats.newRecord, true);
            assert.ok(state.bestScore >= 5000);
        }));

    it("deleting the profile takes neither the score nor the contract of the running night along (BUG-SAVE1)", () =>
        withGame((game) => {
            const { state, runtime } = game;
            state.score = 5000;
            Object.assign(state.contract, { progress: 2, claimed: true });
            state.run.loot = 900;
            runtime.resetProfile();
            assert.deepEqual([state.score, state.bestScore, state.contract.progress, state.contract.claimed, state.run.loot, state.screen], [0, 0, 0, false, 0, "menu"]);
        }));

    it("garage and regeneration: a broke car is patched up to a quarter, below that nothing heals by itself (GP-EXPL-GARAGE)", () =>
        withGame((game) => {
            const { state, runtime } = game;
            const garage = poi("garage");
            emptyWorld(game);
            state.cash = 0;
            Object.assign(state.player, { health: 10, regenCooldown: 0 });
            runtime.placePlayer(0, -100, 0);
            game.step(10 * 60, idle());
            assert.equal(state.player.health, 10, "no regeneration below 25 %");
            runtime.placePlayer(garage.x, garage.z, 0);
            game.step(12 * 60, idle());
            assert.ok(state.player.health >= 25 && state.player.health < 30, `${state.player.health}`);
            assert.equal(state.cash, 0);
            runtime.placePlayer(0, -100, 0);
            const before = state.player.health;
            state.player.regenCooldown = 0;
            game.step(10 * 60, idle());
            assert.ok(Math.abs(state.player.health - before - 4) < 0.1, "0.4 HP/s");
        }));
});

describe("run loop (Phase 6b: GP-STAKES-1, INPUT-HOTKEYS)", () => {
    const standing = { x: 0, z: 0 };
    const cop = (x, z = 0) => ({ x, z, radius: 2.1, leaving: false });
    /** Feeds `seconds` of fixed steps to the arrest rule; returns the step it fired at, or -1. */
    const arrest = (run, seconds, cops, speed) => {
        for (let i = 0; i < Math.round(seconds * 60); i += 1) if (stepBust(run, 1 / 60, cops, speed)) return i + 1;
        return -1;
    };

    it("bust after 2.5 s with 2 cops at v = 2, none at v = 6 or with one cop; the bar drains", () => {
        const two = countBustCops([cop(3), cop(-3)], standing, 2);
        assert.equal(two, 2);
        assert.equal(countBustCops([cop(3), cop(-9), { ...cop(2), leaving: true }], standing, 2), 1, "far and leaving cops do not count");
        assert.equal(arrest(newRun(), 3, two, 2), 150, "fires at exactly 2.5 s");
        assert.equal(arrest(newRun(), 30, two, 6), -1, "a moving player is not arrested");
        assert.equal(arrest(newRun(), 30, 1, 2), -1, "one cop is not enough");
        const run = newRun();
        arrest(run, 2, 2, 2);
        arrest(run, 0.5, 0, 2);
        assert.ok(run.bust > 0.9 && run.bust < 1.1, `drains twice as fast: ${run.bust}`);
        arrest(run, 1, 2, 9);
        assert.equal(run.bust, 0);
    });

    it("the three endings split the loot: busted 0, wrecked 25 %, dawn all of it plus 10 %", () => {
        const end = (reason) => {
            const run = { ...newRun(), loot: 1000 };
            assert.equal(settleRun(run, reason), true);
            assert.equal(settleRun(run, "dawn"), false, "a night ends once");
            return [run.secured, run.lost, run.loot, run.result];
        };
        assert.deepEqual(end("busted"), [0, 1000, 0, "busted"]);
        assert.deepEqual(end("wrecked"), [250, 750, 0, "wrecked"]);
        assert.deepEqual(end("dawn"), [1100, 0, 0, "dawn"]);
    });

    it("earnings are loot; contracts and achievements go to the bank; a bust takes only the loot", () =>
        withGame((game) => {
            const { state, runtime } = game;
            state.achievements = ACHIEVEMENTS.map((item) => item.id);
            state.contract.claimed = true;
            state.cash = 500;
            runtime.missions.complete();
            const loot = state.run.loot;
            assert.ok(loot > 0, "a mission pays into the loot");
            assert.equal(state.cash, 500, "nothing of it is banked yet");

            Object.assign(state.contract, { id: CONTRACTS[0].id, base: CONTRACTS[0].target, claimed: false });
            runtime.missions.complete();
            const banked = state.cash;
            assert.ok(banked >= 500 + CONTRACTS[0].reward, `the contract reward is safe at once: ${banked}`);
            const lootNow = state.run.loot;
            runtime.endRun("busted");
            assert.deepEqual([state.cash, state.run.loot, state.run.lost], [banked, 0, lootNow]);
        }));

    it("banking at the safehouse raises cash, but not during a chase", () =>
        withGame((game) => {
            const { state, runtime } = game;
            const safehouse = poi("safehouse");
            const far = { x: 60, z: 60 };
            runtime.entities.pickups.length = 0;
            raiseHeat(game, 2);
            for (let i = 0; i < 5 && state.wanted.status !== "CHASE"; i += 1) stepWithCops(game, idle(), { chaseDistance: 8, far });
            runtime.placePlayer(safehouse.x, safehouse.z, 0);
            state.cash = 500;
            state.run.loot = 800;
            for (let i = 0; i < 5; i += 1) stepWithCops(game, idle().press("e"), { chaseDistance: 8, far });
            assert.equal(state.wanted.status, "CHASE");
            assert.deepEqual([state.cash, state.run.loot], [500, 800], "no banking while chased");
            assert.match(state.actionPrompt, /erst die Verfolger/);

            stepWithCops(game, idle(), { far });
            stepWithCops(game, idle(), { far });
            assert.equal(state.actionPrompt, "E Beute sichern: $800");
            stepWithCops(game, idle().press("e"), { far });
            assert.deepEqual([state.cash, state.run.loot, state.run.banked], [1300, 0, 800], "banked, and the same press paid no bribe");

            state.run.loot = 600;
            runtime.endRun("busted");
            assert.deepEqual([state.cash, state.run.lost, state.screen, state.running], [1300, 600, "results", false]);
            assert.equal(game.ui.gameOverTitle.textContent, "VERHAFTET");
            assert.match(game.ui.finalStats.innerHTML, /Die Polizei hat dich festgesetzt[\s\S]*Verlorene Beute[\s\S]*\$600/);
            assert.match(game.ui.finalStats.innerHTML, /Heute auf die Bank: <b>\$800</);
        }));

    it("restart forfeits the loot; a wrecked car keeps a quarter; dawn comes from the clock", () =>
        withGame((game) => {
            const { state, runtime } = game;
            state.cash = 100;
            state.run.loot = 400;
            runtime.reset();
            assert.deepEqual([state.cash, state.run.loot, state.run.result], [100, 0, null]);
            state.run.loot = 400;
            runtime.damagePlayer(1000, "crash");
            assert.deepEqual([state.run.result, state.cash, state.screen], ["wrecked", 200, "results"]);
            runtime.reset();
            state.run.loot = 400;
            state.time.cycle = 1.9999;
            game.step(5, idle());
            assert.deepEqual([state.run.result, state.cash, state.run.bonus], ["dawn", 640, 40]);
            assert.equal(game.ui.gameOverTitle.textContent, "MORGENGRAUEN");
        }));

    it("a night lasts 10 to 15 minutes of driving", () => {
        assert.ok(night.NIGHT_SECONDS >= 600 && night.NIGHT_SECONDS <= 900, `${night.NIGHT_SECONDS} s`);
    });

    it("the HUD shows the loot, the arrest bar and GESEHEN / SUCHE", () =>
        withGame((game) => {
            const { state, ui, runtime } = game;
            runtime.setSpawnsFrozen(true);
            state.run.loot = 1234;
            game.step(4, idle());
            assert.equal(ui.lootText.textContent, "Beute $1.234");
            assert.equal(ui.bustBar.classList.contains("show"), false);
            runtime.setHeat(2);
            game.step(4, idle());
            assert.equal(ui.sightText.textContent, "SUCHE");
            state.run.bust = 1.5;
            game.step(2, idle());
            assert.equal(ui.bustBar.classList.contains("show"), true);
            state.restartHold = 0.45;
            game.step(2, idle());
            assert.equal(ui.restartHint.textContent, "R halten für Neustart … 40 %");
        }));

    it("R restarts a running night only when held for 0.8 s; on the results screen at once", () => {
        const realNow = performance.now;
        let now = 1000;
        performance.now = () => now;
        let restarts = 0;
        let inRunNow = true;
        const input = createInput({ onRestart: () => (restarts += 1), restartNeedsHold: () => inRunNow, onSwitchCar() {} });
        const key = (type) => fireEvent(window, type, { key: "r", target: null });
        try {
            key("keydown");
            now += 500;
            input.update(1 / 60);
            assert.ok(input.restartHold > 0.6 && input.restartHold < 0.65);
            key("keyup");
            now += 500;
            input.update(1 / 60);
            assert.deepEqual([restarts, input.restartHold], [0, 0], "a tap or a short hold does nothing");
            key("keydown");
            now += 400;
            key("keydown"); // key repeat does not start over
            now += 400;
            input.update(1 / 60);
            input.update(1 / 60);
            assert.equal(restarts, 1, "once per hold");
            key("keyup");
            inRunNow = false;
            key("keydown");
            assert.equal(restarts, 2, "instant outside a run");
            key("keyup");
        } finally {
            performance.now = realNow;
        }
    });

    describe("acceptance: seeded bot nights end by dawn, bust and wrecked", () => {
        const script = fileURLToPath(new URL("./lib/runLoopRun.mjs", import.meta.url));
        const runs = {};
        before(async () => {
            const run = promisify(execFile);
            await Promise.all(["dawn", "bust", "wrecked"].map(async (ending) => {
                const twice = await Promise.all([0, 1].map(() => run(process.execPath, [script, ending, String(DEFAULT_SEED)])));
                runs[ending] = twice.map(({ stdout }) => JSON.parse(stdout));
            }));
        });

        for (const [ending, result] of [["dawn", "dawn"], ["bust", "busted"], ["wrecked", "wrecked"]]) {
            it(`${ending}: ends on the results screen, the same in two fresh processes`, () => {
                const [first, second] = runs[ending];
                assert.equal(first.result, result, JSON.stringify(first));
                assert.equal(first.screen, "results");
                assert.deepEqual(first, second);
                const atStake = first.secured - first.bonus + first.lost;
                assert.ok(atStake > 0, "there was loot to win or lose");
                if (result === "busted") assert.deepEqual([first.secured, first.cash], [0, 0]);
                if (result === "wrecked") assert.equal(first.secured, Math.round(atStake * 0.25));
                if (result === "dawn") assert.deepEqual([first.lost, first.bonus], [0, Math.round(atStake * 0.1)]);
            });
        }
    });
});

describe("nitro flames (BUG-FX1)", () => {
    it("stay attached to playerCar after reset() and switchCar()", async () => {
        await withGame((game) => {
            const car = game.runtime.playerCar;
            const fx = car.userData.fx;
            const flames = [...fx.children];
            const attached = () => fx.parent === car && flames.every((flame) => flame.parent === fx);
            assert.equal(flames.length, 2);
            assert.ok(flames.every((flame) => flame.geometry.userData.shared && flame.material.userData.shared), "flame resources are shared, never disposed");
            game.runtime.reset();
            assert.ok(attached(), "after reset()");
            game.state.unlockedCars.push(CAR_MODELS[1].id);
            game.runtime.reset({ showMenu: true });
            game.runtime.openGarage();
            game.runtime.switchCar(1);
            assert.equal(game.state.playerModelIndex, 1);
            assert.ok(attached(), "after switchCar()");
            assert.ok(car.children.length > 1, "the new model sits next to the effect group");
        });
    });
});

describe("hotkey scoping and storm audio (BUG-R4, BUG-UI1, FLOW-P, AUD-14)", () => {
    it("E and G on game over open nothing; openGarage() hides the overlay; P in the menu leaves paused alone", async () => {
        await withGame((game) => {
            const { state } = game;
            state.running = false;
            state.screen = "results";
            game.step(1, idle().press("e").press("g"));
            assert.equal(state.screen, "results", "G no longer opens the garage under the game-over panel");

            // The game-over "Garage" button still opens it and takes the overlay down (BUG-R4).
            game.ui.gameOver.classList.add("show");
            game.runtime.openGarage();
            assert.equal(game.ui.gameOver.classList.contains("show"), false, "the game-over overlay is hidden");
            assert.equal(state.screen, "garage");

            game.runtime.reset({ showMenu: true });
            assert.equal(state.screen, "menu");
            game.step(1, idle().press("p"));
            assert.equal(state.screen, "menu", "P in the menu does not start anything");
        });
    });

    it("no garage hotkey mid-run, not even at the ring; E opens it there and G closes it; number keys only in the garage (INPUT-HOTKEYS)", async () => {
        await withGame((game) => {
            const { state } = game;
            state.unlockedCars.push(CAR_MODELS[1].id);
            game.step(1, idle()); // the first step greets the district via the status line
            game.step(1, idle().press("g"));
            assert.equal(state.screen, "playing", "G does nothing mid-run");
            game.runtime.switchCar(1);
            assert.deepEqual([state.screen, state.playerModelIndex], ["playing", 0], "away from the garage: no shop, no car swap");
            const garage = poi("garage");
            game.runtime.placePlayer(garage.x, garage.z, 0);
            game.step(1, idle());
            game.runtime.switchCar(1);
            assert.equal(state.playerModelIndex, 0, "even inside the ring the number keys do not swap cars mid-run");
            game.step(1, idle().press("g"));
            assert.equal(state.screen, "playing", "not at the ring either");
            game.step(1, idle().press("e"));
            assert.equal(state.screen, "garage");
            game.runtime.switchCar(1);
            assert.equal(state.playerModelIndex, 1, "in the garage the number keys swap cars");
        });
    });

    it("storm with paused: the audio proxy counts no thunder", async () => {
        await withGame((game) => {
            game.runtime.setWeather("storm");
            game.state.screen = "paused";
            game.step(600, idle());
            assert.equal(game.audio.counts.thunder ?? 0, 0, "no thunder over the pause menu");
            game.state.screen = "playing";
            game.step(60, idle());
            assert.ok((game.audio.counts.thunder ?? 0) > 0, "live play still thunders");
        });
    });
});

describe("hidden tab (AUD-1, AUDIO-VIS1)", () => {
    it("hidden: context suspended and run paused; visible: resumed, music rescheduled, still paused", async () => {
        const mock = installAudioMock();
        const { document } = dom;
        try {
            const audio = createAudioDirector();
            audio.unlock();
            const context = mock.contexts[0];
            await withGame((game) => {
                game.step(30);
                assert.equal(game.state.screen, "playing");
                const resumes = context.counts.resume;
                document.hidden = true;
                fireEvent(document, "visibilitychange");
                assert.deepEqual([context.counts.suspend, context.state], [1, "suspended"]);
                assert.equal(game.state.screen, "paused", "the run pauses itself");

                context.advance(5);
                document.hidden = false;
                fireEvent(document, "visibilitychange");
                assert.deepEqual([context.counts.resume - resumes, context.state], [1, "running"]);
                assert.ok(Math.abs(audio.musicNextTime - (context.currentTime + 0.1)) < 1e-9, "music restarts 0.1 s ahead");
                assert.equal(game.state.screen, "paused", "the player resumes deliberately");
            }, { audio });
        } finally {
            document.hidden = false;
            mock.restore();
        }
    });
});

/** Signed distance of (x, z) to the right of a directed lane-graph edge's road centre line. */
function rightOfRoad(graph, edge, x, z) {
    return (z - edge.az) * edge.dx - (x - edge.ax) * edge.dz;
}

/** The longest straight stretch of the main boulevard: the lane along +z at its north end. */
function mainStreetLane(graph) {
    return graph.edges.find((edge) => {
        const from = graph.nodes[edge.from];
        return from.x === 0 && from.z === -300 && edge.dz > 0.9;
    });
}

describe("traffic lanes (TRAF-1)", () => {
    it("every city edge has a right-hand lane per direction, offset by road class", () => {
        const graph = buildLaneGraph(cityGen.generateCity({ seed: cityGen.CITY_SEED, pois: POIS }));
        const classes = new Set();
        for (const edge of graph.edges) {
            classes.add(edge.roadClass);
            assert.equal(edge.offset, LANE_OFFSETS[edge.roadClass]);
            assert.ok(edge.drive > 0, "a lane has a straight part");
            assert.ok(Math.abs(rightOfRoad(graph, edge, edge.sx, edge.sz) - edge.offset) < 1e-9, "the lane lies to the right");
            const back = graph.edges[edge.reverse];
            assert.deepEqual([back.from, back.to], [edge.to, edge.from]);
            const next = graph.edges[chooseNextEdge(graph, edge.id, seeded)];
            assert.equal(next.from, edge.to);
            assert.ok(next.id !== edge.reverse || graph.nodes[edge.to].out.length === 1, "no U-turn");
        }
        assert.deepEqual([...classes].sort(), ["alley", "avenue", "boulevard"]);
        assert.ok(graph.edges.some((edge) => Math.abs(edge.dx) > 0.5 && Math.abs(edge.dz) > 0.5), "the diagonal has lanes");
    });

    it("no junction movement doubles back and no lane is a stub (short city edges are part of the junction)", () => {
        const graph = buildLaneGraph(cityGen.generateCity({ seed: cityGen.CITY_SEED, pois: POIS }));
        const control = { cx: 0, cz: 0 };
        let movements = 0;
        let worst = 0;
        for (const a of graph.edges) {
            assert.ok(a.drive >= 2, `lane ${a.id} has only ${a.drive.toFixed(3)} m`);
            for (const id of graph.nodes[a.to].out) {
                if (id === a.reverse) continue;
                const b = graph.edges[id];
                turnControl(graph, a.id, id, control);
                let x = a.sx + a.dx * a.drive;
                let z = a.sz + a.dz * a.drive;
                let heading = Math.atan2(a.dx, a.dz);
                const turnTo = (next) => {
                    worst = Math.max(worst, Math.abs(wrapAngle(next - heading)));
                    heading = next;
                };
                const x0 = x;
                const z0 = z;
                for (let i = 1; i <= 40; i += 1) {
                    const u = i / 40;
                    const v = 1 - u;
                    const px = v * v * x0 + 2 * v * u * control.cx + u * u * b.sx;
                    const pz = v * v * z0 + 2 * v * u * control.cz + u * u * b.sz;
                    if (Math.hypot(px - x, pz - z) > 1e-6) turnTo(Math.atan2(px - x, pz - z));
                    x = px;
                    z = pz;
                }
                turnTo(Math.atan2(b.dx, b.dz));
                movements += 1;
            }
        }
        assert.ok(movements > 1000, `${movements} movements`);
        assert.ok(worst < Math.PI / 3, `worst heading jump ${(worst * 180 / Math.PI).toFixed(0)} degrees`);
    });

    it("a forced car (deadlock breaker) still queues behind its own direction", async () => {
        await withGame((game) => {
            const system = game.runtime.trafficSystem;
            const traffic = game.runtime.entities.traffic;
            const [a, b] = traffic;
            arena(game);
            traffic.push(a, b);
            game.runtime.placePlayer(40, -262, 0);
            const lane = mainStreetLane(system.graph);
            Object.assign(a, { speed: 2.5, naturalSpeed: 6 });
            Object.assign(b, { speed: 0, naturalSpeed: 0 });
            system.placeOnEdge(a, lane.id, 15);
            system.placeOnEdge(b, lane.id, 24);
            for (let i = 0; i < 240; i += 1) {
                a.forceTime = 1;
                game.step(1, idle());
            }
            assert.ok(a.speed < 0.6 && Math.hypot(b.x - a.x, b.z - a.z) > a.radius + b.radius, `speed ${a.speed.toFixed(2)}`);
        });
    });

    it("spawned cars keep right on their lane", async () => {
        await withGame((game) => {
            const { graph } = game.runtime.trafficSystem;
            const traffic = game.runtime.entities.traffic;
            assert.equal(traffic.length, CONFIG.traffic.startCount);
            for (const car of traffic) {
                const edge = graph.edges[car.edge];
                assert.ok(Math.abs(rightOfRoad(graph, edge, car.x, car.z) - edge.offset) < 1e-9);
                assert.ok(Math.abs(wrapAngle(car.rotation - Math.atan2(edge.dx, edge.dz))) < 1e-9, "faces along the lane");
            }
        });
    });

    it("two oncoming cars on the same street each drive more than 30 m", async () => {
        await withGame((game) => {
            const system = game.runtime.trafficSystem;
            const traffic = game.runtime.entities.traffic;
            const [a, b] = traffic;
            arena(game);
            traffic.push(a, b);
            game.runtime.placePlayer(40, -262, 0);
            const lane = mainStreetLane(system.graph);
            for (const [car, edge] of [[a, lane], [b, system.graph.edges[lane.reverse]]]) {
                Object.assign(car, { speed: 6, naturalSpeed: 6 });
                system.placeOnEdge(car, edge.id, 2);
            }
            const travelled = [0, 0];
            for (let i = 0; i < 480; i += 1) {
                const before = [[a.x, a.z], [b.x, b.z]];
                game.step(1, idle());
                [a, b].forEach((car, index) => {
                    const delta = Math.hypot(car.x - before[index][0], car.z - before[index][1]);
                    assert.ok(delta < 0.5, `no jump (${delta.toFixed(2)} m)`);
                    travelled[index] += delta;
                });
            }
            assert.ok(travelled[0] > 30 && travelled[1] > 30, `travelled ${travelled.map((v) => v.toFixed(1))} m`);
        });
    });

    it("a car stops behind a slower one and behind the player", async () => {
        await withGame((game) => {
            const system = game.runtime.trafficSystem;
            const traffic = game.runtime.entities.traffic;
            const [a, b] = traffic;
            arena(game);
            traffic.push(a, b);
            const lane = mainStreetLane(system.graph);
            game.runtime.placePlayer(40, -262, 0);
            Object.assign(a, { speed: 6, naturalSpeed: 6 });
            Object.assign(b, { speed: 0, naturalSpeed: 0 });
            system.placeOnEdge(a, lane.id, 15);
            system.placeOnEdge(b, lane.id, 30);
            game.step(180, idle());
            const gap = Math.hypot(b.x - a.x, b.z - a.z) - a.radius - b.radius;
            assert.ok(a.speed < 0.6 && gap > 0, `queued: speed ${a.speed.toFixed(2)}, gap ${gap.toFixed(2)} m`);

            traffic.length = 1;
            Object.assign(a, { speed: 6 });
            system.placeOnEdge(a, lane.id, 15);
            game.runtime.placePlayer(lane.sx, lane.sz + 30, 0);
            const health = game.state.player.health;
            game.step(180, idle());
            assert.ok(a.speed < 0.6, `stopped for the player (${a.speed.toFixed(2)} m/s)`);
            assert.equal(game.state.player.health, health, "without touching it");
        });
    });

    it("a busy crossing runs for 60 s without deadlock", async () => {
        await withGame((game) => {
            const system = game.runtime.trafficSystem;
            const { graph } = system;
            const traffic = game.runtime.entities.traffic;
            // One car on every approach at all times: the classic four-way standoff.
            const cars = traffic.slice(0, 4);
            arena(game);
            traffic.push(...cars);
            game.runtime.placePlayer(30, -30, 0);
            const centre = graph.nodes.findIndex((node) => node.x === 0 && node.z === 0);
            const approaches = graph.edges.filter((edge) => edge.to === centre);
            assert.ok(approaches.length >= 4);
            let turn = 0;
            const enter = (car) => {
                const edge = approaches[turn % approaches.length];
                // Queue up behind whoever is still waiting on that approach.
                let s = edge.drive - 8;
                while (s > 0 && traffic.some((other) => other !== car && other.edge === edge.id && Math.abs(other.s - s) < 7)) s -= 7;
                if (s <= 0) return false;
                turn += 1;
                car.speed = car.naturalSpeed = 5;
                system.placeOnEdge(car, edge.id, s);
                return true;
            };
            for (const car of traffic) assert.ok(enter(car));
            let crossings = 0;
            let longest = 0;
            for (let i = 0; i < 3600; i += 1) {
                game.step(1, idle());
                for (const car of traffic) {
                    longest = Math.max(longest, car.standTime);
                    // Through the junction: back to another approach.
                    if (graph.edges[car.edge].from === centre && car.piece === 0 && car.s > 6 && enter(car)) crossings += 1;
                }
            }
            assert.ok(longest < RECYCLE_STAND_SECONDS - 0.1, `longest wait ${longest.toFixed(2)} s`);
            assert.ok(crossings >= 16, `${crossings} crossings`);
        });
    });
});

describe("traffic recycling (TRAF-2)", () => {
    it("the frustum helper matches what the camera sees", () => {
        const camera = new THREE_LIB.PerspectiveCamera(56, 16 / 9, 0.1, 500);
        camera.position.set(0, 24, -13);
        camera.lookAt(0, 0, 0);
        camera.updateMatrixWorld();
        const planes = frustumPlanes(camera.projectionMatrix.elements, camera.matrixWorldInverse.elements, new Float64Array(24));
        assert.ok(sphereInFrustum(planes, 0, 1, 0, 2), "the look point");
        assert.ok(!sphereInFrustum(planes, 0, 1, -60, 2), "far behind");
        assert.ok(!sphereInFrustum(planes, 80, 1, 0, 2), "far to the side");
        assert.ok(!sphereInFrustum(planes, 0, 1, 200, 2), "beyond the top edge");
        assert.ok(sphereInFrustum(planes, 0, 1, 15, 2), "ahead");
    });

    /** Steps until the standing car at (x, z) jumps away; returns the seconds it took. */
    function secondsUntilRecycled(game, car) {
        const { x, z } = car;
        let steps = 0;
        while (steps < 1200 && Math.hypot(car.x - x, car.z - z) < 1) {
            game.step(1, idle());
            steps += 1;
        }
        return steps / 60;
    }

    it("a standing car in plain view stays until the jam cap", async () => {
        await withGame((game) => {
            const system = game.runtime.trafficSystem;
            const traffic = game.runtime.entities.traffic;
            const car = traffic[0];
            traffic.length = 1;
            // No patrol cars: a spawn would read the view planes before the camera has followed the jump.
            game.runtime.setSpawnsFrozen(true);
            Object.assign(car, { speed: 0, naturalSpeed: 0 });
            const lane = mainStreetLane(system.graph);
            game.runtime.placePlayer(lane.sx, lane.sz, 0);
            system.placeOnEdge(car, lane.id, 12);
            game.step(1, idle());
            assert.ok(system.isOnScreen(car.x, car.z, car.radius), "in view");
            const seconds = secondsUntilRecycled(game, car) + 1 / 60;
            assert.ok(Math.abs(seconds - RECYCLE_JAM_SECONDS) < 0.1, `moved after ${seconds.toFixed(2)} s`);
        });
    });

    it("a car that stood for 4 s out of view moves to a free lane spot out of sight, with prev = cur", async () => {
        await withGame((game) => {
            const system = game.runtime.trafficSystem;
            const traffic = game.runtime.entities.traffic;
            const car = traffic[0];
            traffic.length = 1;
            const player = game.state.player;
            Object.assign(car, { speed: 0, naturalSpeed: 0 });
            const lane = mainStreetLane(system.graph);
            game.runtime.placePlayer(lane.sx, lane.sz, 0);
            // Far up the road: out of the frustum, but well within the recycle distance.
            game.runtime.placePlayer(lane.sx, lane.sz + 60, 0);
            system.placeOnEdge(car, lane.id, 2);
            game.step(1, idle());
            assert.ok(!system.isOnScreen(car.x, car.z, car.radius), "out of view");
            const mesh = car.mesh;
            const seconds = secondsUntilRecycled(game, car) + 1 / 60;
            assert.ok(Math.abs(seconds - RECYCLE_STAND_SECONDS) < 0.1, `moved after ${seconds.toFixed(2)} s`);
            assert.equal(car.mesh, mesh, "the mesh is reused");
            assert.deepEqual([car.prevX, car.prevZ], [car.x, car.z]);
            const distance = Math.hypot(car.x - player.x, car.z - player.z);
            assert.ok(distance >= RECYCLE_RING.min - 0.1 && distance <= RECYCLE_RING.max + 0.1, `${distance.toFixed(1)} m away`);
            assert.ok(!system.isOnScreen(car.x, car.z, car.radius), "outside the frustum");
        });
    });

    // The plan's "never more than 2 cars standing longer than 4 s" counts cars out of view (and everything while the
    // player drives): a queue in plain view, e.g. behind the parked player, may wait up to the jam cap.
    it("120 s headless: surroundings stay full, no more than 2 cars stand longer than 4 s unseen or on the move", async () => {
        await withGame((game) => {
            const system = game.runtime.trafficSystem;
            const traffic = game.runtime.entities.traffic;
            const player = game.state.player;
            game.runtime.setSpawnsFrozen(true);
            const still = new Map(traffic.map((car) => [car, { x: car.x, z: car.z, time: 0 }]));
            let recycles = 0;
            let minNear = Infinity;
            let worstStanding = 0;
            let longest = 0;
            // 60 s parked (queues form), then 60 s along the main boulevard at 15 m/s.
            for (let i = 0; i < 7200; i += 1) {
                if (i >= 3600) {
                    const along = ((i - 3600) * 0.25) % 560;
                    game.runtime.placePlayer(3.5, along - 280, 0);
                    Object.assign(player, { vz: 15, speed: 15, speedMag: 15 });
                }
                game.state.player.health = 100;
                game.step(1, idle());
                let standing = 0;
                let near = 0;
                for (const car of traffic) {
                    const last = still.get(car);
                    const moved = Math.hypot(car.x - last.x, car.z - last.z);
                    if (moved > 5) {
                        recycles += 1;
                        assert.deepEqual([car.prevX, car.prevZ], [car.x, car.z], "recycled with prev = cur");
                        assert.ok(!system.isOnScreen(car.x, car.z, car.radius), "recycled out of sight");
                        assert.ok(Math.hypot(car.x - player.x, car.z - player.z) >= RECYCLE_RING.min - 1, "not next to the player");
                    }
                    last.time = moved < 0.01 ? last.time + 1 / 60 : 0;
                    last.x = car.x;
                    last.z = car.z;
                    longest = Math.max(longest, last.time);
                    const seenJam = i < 3600 && system.isOnScreen(car.x, car.z, car.radius);
                    if (last.time > RECYCLE_STAND_SECONDS + 0.05 && !seenJam) standing += 1;
                    if (Math.hypot(car.x - player.x, car.z - player.z) < 90) near += 1;
                }
                worstStanding = Math.max(worstStanding, standing);
                // The first seconds after a teleport to the far end of the road are the refill.
                if (i < 3600 || (i > 3900 && ((i - 3600) * 0.25) % 560 > 60)) minNear = Math.min(minNear, near);
            }
            assert.ok(recycles > 10, `${recycles} recycles`);
            assert.ok(worstStanding <= 2, `${worstStanding} cars standing longer than 4 s`);
            assert.ok(longest <= RECYCLE_JAM_SECONDS + 0.5, `a car stood ${longest.toFixed(1)} s`);
            assert.ok(minNear >= 0.6 * CONFIG.traffic.startCount, `at least ${minNear} cars within 90 m (recycling beyond ${RECYCLE_DISTANCE} m)`);
        });
    });
});

describe("minimap arrow (BUG-MINIMAP-ARROW)", () => {
    it("the arrow tip and a point ahead both point along (sin r, cos r) on the canvas", () => {
        const out = { x: 0, y: 0 };
        for (const r of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
            const angle = minimapArrowAngle(r);
            // ctx.rotate(angle) applied to the tip (0, -8)
            const tip = { x: 8 * Math.sin(angle), y: -8 * Math.cos(angle) };
            assert.ok(Math.abs(tip.x - 8 * Math.sin(r)) < 1e-9 && Math.abs(tip.y - 8 * Math.cos(r)) < 1e-9, `arrow at r=${r}`);
            const ahead = worldToMinimap(5, -3, r, 5 + Math.sin(r) * 10, -3 + Math.cos(r) * 10, out);
            assert.equal(ahead, out, "writes into the scratch object");
            assert.ok(Math.abs(ahead.x - Math.sin(r) * 10) < 1e-9 && Math.abs(ahead.y - Math.cos(r) * 10) < 1e-9, `map point at r=${r}`);
        }
    });
});

describe("minimap (Phase 7: UX-MINIMAP-READ, UX-1, POL-9)", () => {
    const close = (a, b, message) => assert.ok(Math.abs(a - b) < 1e-9, `${message}: ${a} vs ${b}`);

    /** A 2D context that records every call with the styles set at that moment. */
    function recorder() {
        const calls = [];
        const state = {};
        const ctx = new Proxy(state, {
            get: (target, name) => (name in target ? target[name] : (...args) => calls.push({ name, args, fill: target.fillStyle, stroke: target.strokeStyle })),
        });
        return { ctx, calls };
    }

    function draw({ settings = {}, police = [], traffic = [], hazards = [], mission = {}, wanted = {}, player = {}, cameraYaw = 0, helicopter = null } = {}) {
        const { ctx, calls } = recorder();
        const ui = { minimap: createStubElement("canvas"), mapContext: ctx };
        Object.assign(ui.minimap, { width: 220, height: 184 });
        const world = { city: { half: 320, edge: 40, blocks: [], water: [], lakes: [], buildings: [], roads: [] }, districts: [], pointsOfInterest: [], tags: [] };
        const state = {
            settings, mission, weather: { mode: "clear" }, time: { phase: "night" }, race: null,
            player: { x: 0, z: 0, rotation: 0, ...player },
            wanted: { level: 0, status: "CLEAR", intel: 0, lastSeen: { x: 0, z: 0, t: -1 }, ...wanted },
            helicopter: { x: 20, z: 20 },
        };
        renderMinimap(ui, state, { world, traffic, police, roadblocks: [], eventPickups: [], hazards, helicopter, cameraYaw, searchRadius: () => 30 });
        return calls;
    }

    it("chase mode turns the camera yaw up: at r = 0 the driving direction points up, and the right stays right", () => {
        const out = { x: 0, y: 0 };
        for (const r of [0, Math.PI / 2, Math.PI, -Math.PI / 2, 0.7]) {
            worldToMinimap(5, -3, r, 5 + Math.sin(r) * 10, -3 + Math.cos(r) * 10, out, true);
            close(out.x, 0, `ahead x at r=${r}`);
            close(out.y, -10, `ahead y at r=${r}`);
            // The chase camera's screen right is (-cos r, sin r) in the world.
            worldToMinimap(5, -3, r, 5 - Math.cos(r) * 10, -3 + Math.sin(r) * 10, out, true);
            close(out.x, 10, `right x at r=${r}`);
            close(out.y, 0, `right y at r=${r}`);
            // The player arrow, turned with the map, points up.
            close(Math.sin(minimapArrowAngle(r) + minimapRotation(r, true)), 0, `arrow at r=${r}`);
            close(Math.cos(minimapArrowAngle(r) + minimapRotation(r, true)), 1, `arrow at r=${r}`);
        }
        // North up is what the fixed north camera (yaw = PI) sees.
        close(minimapRotation(Math.PI, true), 0, "north camera");
        assert.equal(minimapRotation(1.3, false), 0);
    });

    it("the orientation follows the camera setting unless north is forced, and is a stored setting", () => {
        assert.equal(minimapHeadingUp("auto", "chase"), true);
        assert.equal(minimapHeadingUp(undefined, undefined), true);
        assert.equal(minimapHeadingUp("auto", "north"), false);
        assert.equal(minimapHeadingUp("north", "chase"), false);
        assert.equal(SETTINGS_DEFAULTS.minimap, "auto");
        assert.equal(normalizeSettings({ minimap: "north" }).minimap, "north");
        assert.equal(normalizeSettings({ minimap: "sideways" }).minimap, "auto");
    });

    it("the job target off the map becomes an arrow on the edge that points at it", () => {
        const out = { x: 0, y: 0, angle: 0 };
        assert.equal(minimapEdgeArrow(100, 80, 220, 184, 11, out), false, "on the map: no arrow");
        assert.equal(minimapEdgeArrow(900, 92, 220, 184, 11, out), true);
        assert.deepEqual([out.x, out.y], [209, 92]);
        close(out.angle, Math.PI / 2, "points right");
        minimapEdgeArrow(110, -500, 220, 184, 11, out);
        assert.deepEqual([out.x, out.y], [110, 11]);
        close(out.angle, 0, "points up");
        minimapEdgeArrow(-400, 800, 220, 184, 11, out);
        assert.ok(out.x >= 11 && out.y <= 173 + 1e-9, "stays inside on a diagonal");

        // 500 m ahead: heading-up that is the top edge, whatever the heading.
        const calls = draw({ mission: { from: null, to: { x: 500, z: 0 } }, player: { rotation: Math.PI / 2 }, cameraYaw: Math.PI / 2 });
        const at = calls.filter((call) => call.name === "translate").map((call) => call.args);
        assert.ok(at.some(([x, y]) => Math.abs(x - 110) < 1e-6 && Math.abs(y - 11) < 1e-6), JSON.stringify(at));
    });

    it("an unrevealed unmarked car is drawn exactly like traffic; scanner intel shows it", () => {
        const hidden = { x: 12, z: 8, rotation: 0, revealed: false, leaving: false, state: "chase" };
        assert.equal(minimapCopStyle(hidden, false), "hidden");
        assert.equal(minimapCopStyle(hidden, true), "chase");
        assert.equal(minimapCopStyle({ ...hidden, leaving: true }, false), "hidden");
        // Every path point with the fill it gets (empty paths of the cop layers draw nothing).
        const shapes = (calls) => calls.filter((call) => ["arc", "moveTo", "lineTo"].includes(call.name)).map((call) => [call.name, call.fill, ...call.args]);
        const asTraffic = shapes(draw({ traffic: [{ x: 12, z: 8 }] }));
        assert.deepEqual(shapes(draw({ police: [hidden] })), asTraffic, "not one point differs");
        assert.notDeepEqual(shapes(draw({ police: [hidden], wanted: { intel: 5 } })), asTraffic);
    });

    it("cops show their state and the search ring lies around the last sighting while searched", () => {
        assert.equal(minimapCopStyle({ state: "chase" }, false), "chase");
        assert.equal(minimapCopStyle({ state: "search" }, false), "search");
        assert.equal(minimapCopStyle({ state: "leave", leaving: true }, false), "leaving");
        assert.equal(minimapCopStyle({ state: "patrol" }, false), "patrol");
        const lastSeen = { x: 0, z: 20, t: 3 };
        const searched = draw({ wanted: { level: 2, status: "SEARCH", lastSeen } });
        assert.equal(searched.filter((call) => call.name === "setLineDash").length, 2, "dashed and reset");
        assert.equal(draw({ wanted: { level: 2, status: "CHASE", lastSeen } }).some((call) => call.name === "setLineDash"), false);
    });

    it("the turned city layer is one blit that reaches every canvas corner", () => {
        for (const yaw of [0, 0.4, Math.PI / 4, 2.2, -1.9]) {
            const calls = draw({ cameraYaw: yaw });
            assert.equal(calls.filter((call) => call.name === "drawImage").length, 1);
            const [cx, cy] = calls.find((call) => call.name === "translate").args;
            const angle = calls.find((call) => call.name === "rotate").args[0];
            const zoom = calls.find((call) => call.name === "scale").args[0];
            const [, , , , , dx, dy, width, height] = calls.find((call) => call.name === "drawImage").args;
            for (const [px, py] of [[0, 0], [220, 0], [0, 184], [220, 184]]) {
                const x = ((px - cx) * Math.cos(angle) + (py - cy) * Math.sin(angle)) / zoom;
                const y = (-(px - cx) * Math.sin(angle) + (py - cy) * Math.cos(angle)) / zoom;
                assert.ok(x >= dx - 1e-6 && x <= dx + width + 1e-6 && y >= dy - 1e-6 && y <= dy + height + 1e-6, `corner ${px},${py} at yaw ${yaw}`);
            }
        }
    });

    it("reduced motion stops the warning blink and the target pulse", () => {
        const realNow = performance.now;
        const at = (time, settings) => {
            Object.defineProperty(performance, "now", { value: () => time, configurable: true, writable: true });
            const calls = draw({ settings, hazards: [{ x: 5, z: 5, warn: 1 }], mission: { to: { x: 10, z: 10 } } });
            return JSON.stringify(calls.map((call) => [call.name, call.fill, ...call.args.filter((arg) => typeof arg === "number")]));
        };
        try {
            assert.notEqual(at(0, {}), at(230, {}));
            assert.equal(at(0, { reducedMotion: true }), at(230, { reducedMotion: true }));
        } finally {
            Object.defineProperty(performance, "now", { value: realNow, configurable: true, writable: true });
        }
    });
});

// ---------------------------------------------------------------------------------------------------
// Phase 1 driving on the real player system (headless runtime, seed 1337).

describe("player driving on the runtime (Phase 1)", () => {
    /** Puts the player on the main street heading +z at `speed`, with traffic and the city's walls and props removed. */
    function launch(game, speed) {
        game.runtime.entities.traffic.length = 0;
        Object.assign(game.world, { grid: null, buildings: [], obstacles: [] });
        game.runtime.placePlayer(0, -24, 0);
        Object.assign(game.state.player, { vx: 0, vz: speed, speed, speedMag: speed });
    }

    it("a handbrake curve reaches more than 15 deg slip (acceptance)", () =>
        withGame((game) => {
            const model = CAR_MODELS[game.state.playerModelIndex];
            launch(game, model.maxSpeed * 0.9);
            const input = createFakeInput({ throttle: false });
            input.keys[" "] = true;
            input.steer = 1;
            let peak = 0;
            for (let i = 0; i < 30; i += 1) {
                game.step(1, input);
                peak = Math.max(peak, Math.abs(game.state.player.slipAngle));
            }
            assert.ok((peak * 180) / Math.PI > 15, `peak slip ${((peak * 180) / Math.PI).toFixed(1)} deg`);
            assert.equal(game.runtime.perfSnapshot().slipAngle, game.state.player.slipAngle, "F3 shows the live slip angle");
        }));

    /** Runs `driftSteps` of W + Space + full steer, then `neutralSteps` without input; returns the DRIFT popups and session starts. */
    function driftThenNeutral(game, driftSteps, neutralSteps) {
        const input = createFakeInput({ throttle: true, steer: 1 });
        input.keys[" "] = true;
        const popups = [];
        let sessions = 0;
        let last = game.state.popups[0];
        for (let i = 0; i < driftSteps + neutralSteps; i += 1) {
            const wasActive = game.state.player.driftActive;
            if (i === driftSteps) {
                input.keys.w = false;
                input.keys[" "] = false;
                input.steer = 0;
            }
            game.step(1, input);
            if (!wasActive && game.state.player.driftActive) sessions += 1;
            if (game.state.popups[0] !== last) {
                last = game.state.popups[0];
                if (last?.text.startsWith("DRIFT!")) popups.push(last.text);
            }
        }
        return { popups, sessions };
    }

    it("1.5 s drift plus 1 s neutral on the runtime: exactly one popup with the banked drift score (DRIVE-M1)", () =>
        withGame((game) => {
            const model = CAR_MODELS[game.state.playerModelIndex];
            launch(game, model.maxSpeed * 0.9);
            const scoreBefore = game.state.score;
            const { popups, sessions } = driftThenNeutral(game, 90, 60);
            assert.equal(sessions, 1, "one drift session");
            const banked = game.state.stats.breakdown.drift;
            assert.ok(banked > 0, "the drift scored without a running combo");
            assert.ok(game.state.score - scoreBefore >= banked - 1e-6);
            assert.equal(game.state.player.driftActive, false, "the session has ended");
            assert.deepEqual(popups, [`DRIFT! +${Math.round(banked)}`], "one popup with the banked score");
        }));

    it("a short handbrake flick shows no drift popup and adds no combo hit (DRIVE-M1)", () =>
        withGame((game) => {
            const model = CAR_MODELS[game.state.playerModelIndex];
            launch(game, model.maxSpeed * 0.9);
            const chainBefore = game.state.combo.chain;
            const { popups, sessions } = driftThenNeutral(game, 22, 90);
            assert.equal(sessions, 1, "the flick does start a drift session");
            assert.equal(game.state.player.driftActive, false, "the flick's session has ended");
            assert.deepEqual(popups, [], "no popup for a flick");
            assert.equal(game.state.combo.chain, chainBefore, "the flick does not extend the combo");
        }));

    it("no nitro in reverse gear or while backing up (DRIVE-M5)", () =>
        withGame((game) => {
            launch(game, 0);
            game.state.player.nitro = 50;
            const back = createFakeInput({ throttle: false });
            back.keys.s = true;
            back.keys.shift = true;
            for (let i = 0; i < 90; i += 1) game.step(1, back);
            assert.ok(game.state.player.speed < -2, "the car is reversing");
            assert.equal(game.state.player.nitroActive, false, "no nitro while reversing");
            assert.ok(game.state.player.nitro >= 50, "the tank is not burnt");
            const model = CAR_MODELS[game.state.playerModelIndex];
            assert.ok(game.state.player.speed >= -model.maxSpeed * CONFIG.player.reverseFactor - 1e-9, "the reverse cap ignores nitro");
            const coastBack = createFakeInput({ throttle: false });
            coastBack.keys.shift = true;
            game.step(1, coastBack);
            assert.equal(game.state.player.nitroActive, false, "rolling backwards does not light the nitro either");

            launch(game, 10);
            const boost = createFakeInput({ throttle: true });
            boost.keys.shift = true;
            game.step(1, boost);
            assert.equal(game.state.player.nitroActive, true, "forward nitro still works");
        }));
});

// ---------------------------------------------------------------------------------------------------
// Phase 1 collision: walls, props, body separation and central damage.

const { createBodyContact, createContact, nudgePlayer, pushOutBoxes, pushOutCar, resolveBodies, setCarCircles } = await import("../src/world/collision.js");
const { BUILDING_PAD } = cityGen;
const { armorDamageFactor, effectiveHealthMultiplier } = await import("../src/economy.js");

describe("walls, props and bodies (Phase 1 collision)", () => {
    const deg = (degrees) => (degrees * Math.PI) / 180;
    const near = (actual, expected, eps = 1e-9) => Math.abs(actual - expected) < eps;
    // A facade whose face sits at x = 2.6, right of the x = 0 street.
    const FACADE = { x: 3.6, z: 0, hw: 1, hd: 80, h: 10 };
    const FACE_X = FACADE.x - FACADE.hw;
    const CARS = CAR_MODELS.flatMap((model, index) => [0, 4].map((level) => ({ model, index, level, label: `${model.id} L${level}` })));

    /** Selects a car and upgrade level, full health. */
    function useCar(game, { index, level }) {
        game.state.playerModelIndex = index;
        game.state.upgrades = { engine: level, grip: level, nitro: level, armor: level };
        game.state.player.health = 100;
    }

    /**
     * Places the player at (x, z) heading `rotation` at `speed` along the heading and runs `steps` steps.
     * Returns the final speed, the number of steps that took damage and whether a wall slide registered.
     */
    function run(game, { x, z, rotation, speed, steps, input = idle() }) {
        game.runtime.placePlayer(x, z, rotation);
        Object.assign(game.state.player, { vx: Math.sin(rotation) * speed, vz: Math.cos(rotation) * speed, speed, speedMag: speed, health: 100, regenCooldown: 99 });
        let hits = 0;
        let slid = false;
        for (let i = 0; i < steps; i += 1) {
            if (stepDamage(game, input) > 0) hits += 1;
            slid = slid || game.state.wallSlide > 0;
        }
        return { speed: game.state.player.speedMag, hits, slid };
    }

    it("pushOutBoxes: zero penetration is no hit; real penetration gives normal and depth; a buried centre leaves by the nearest face (DRIVE-M3)", () => {
        const flat = { buildings: [FACADE], obstacles: [] };
        const out = createContact();
        const touching = { x: FACE_X - 1.1, z: 0 };
        assert.equal(pushOutBoxes(flat, touching, 1.1, out).hit, false, "a resting contact is not a hit");
        assert.equal(touching.x, FACE_X - 1.1);

        const into = { x: FACE_X - 0.9, z: 0 };
        pushOutBoxes(flat, into, 1.1, out);
        assert.ok(out.hit && !out.inside);
        assert.ok(near(out.depth, 0.2) && near(out.nx, -1) && near(out.nz, 0), `normal ${out.nx},${out.nz} depth ${out.depth}`);
        assert.ok(near(into.x, FACE_X - 1.1), "pushed to exactly the radius");

        const buried = { x: FACE_X + 0.3, z: 0 };
        pushOutBoxes(flat, buried, 1.1, out);
        assert.ok(out.hit && out.inside, "centre inside the box");
        assert.ok(near(buried.x, FACE_X - 1.1) && near(out.nx, -1), "leaves through the nearest face");
    });

    it("the player is two circles at +-0.25 L with radius 0.55 W; buildings are padded to the roof edge only (DRIVE-7)", () => {
        assert.equal(BUILDING_PAD, 0.45);
        const flat = { buildings: [FACADE], obstacles: [] };
        for (const model of CAR_MODELS) {
            const body = setCarCircles({ x: FACE_X - 0.5, z: 0, rotation: 0 }, model);
            assert.ok(near(body.circleOffset, model.length * 0.25) && near(body.circleRadius, model.width * 0.55), model.id);
            assert.ok(pushOutCar(flat, body, createContact()).hit);
            const sideGap = FACE_X - (body.x + model.width / 2);
            assert.ok(sideGap >= 0 && sideGap <= 0.15, `${model.id}: the side rests ${sideGap.toFixed(2)} m off the facade`);
            // Nose first: only the front circle touches, the whole body moves back.
            const nose = setCarCircles({ x: 0, z: -2, rotation: deg(90) }, model);
            nose.x = FACE_X - body.circleOffset - body.circleRadius + 0.2;
            pushOutCar(flat, nose, createContact());
            assert.ok(near(nose.x + nose.circleOffset + nose.circleRadius, FACE_X, 1e-6), `${model.id}: nose ends on the facade`);
        }
    });

    it("resolveBodies: split by mass, residual overlap < 0.05 m, dead centre separates", () => {
        const out = createBodyContact();
        for (const [massA, massB] of [[1, 1], [1, 1.9], [0.62, 1.65]]) {
            const a = { x: 0, z: 0 };
            const b = { x: 1.2, z: 0.5 };
            resolveBodies(a, b, massA, massB, 3.2, out);
            assert.ok(out.hit);
            a.x += out.ax;
            a.z += out.az;
            b.x += out.bx;
            b.z += out.bz;
            assert.ok(3.2 - Math.hypot(b.x - a.x, b.z - a.z) < 0.05, "residual overlap under 5 cm");
            assert.ok(near(Math.hypot(out.ax, out.az) * massA, Math.hypot(out.bx, out.bz) * massB, 1e-9), "the lighter body moves further");
        }
        const a = { x: 1, z: 1 };
        const b = { x: 1, z: 1 };
        resolveBodies(a, b, 1, 1, 3, out);
        assert.ok(out.hit && near(Math.hypot(out.bx - out.ax, out.bz - out.az), 3), "dead centre separates along a fixed axis");
        assert.equal(resolveBodies({ x: 0, z: 0 }, { x: 5, z: 0 }, 1, 1, 3, out).hit, false);
        assert.equal(out.ax + out.bx, 0);
    });

    it("nudgePlayer pushes out of a facade without damage and drops the speed into it (DRIVE-M4)", () => {
        const flat = { buildings: [FACADE], obstacles: [] };
        const p = setCarCircles({ x: FACE_X - 1.3, z: 0, rotation: 0, vx: 4, vz: 10, speed: 10, speedMag: 0, health: 80 }, CAR_MODELS[0]);
        assert.equal(nudgePlayer(flat, p, 1, 0), true);
        assert.ok(near(p.x, FACE_X - p.circleRadius, 1e-6), "back on the facade");
        assert.ok(p.vx <= 1e-9 && near(p.vz, 10), "only the part into the wall is dropped");
        assert.equal(p.health, 80);
    });

    it("parallel scrape at 10 deg for 60 steps: at most 1 damage event, under 15 % speed loss (every car, L0/L4; DRIVE-4, DRIVE-8)", () =>
        withGame((game) => {
            for (const car of CARS) {
                useCar(game, car);
                const radius = car.model.width * 0.55;
                const speed = car.model.maxSpeed * (1 + car.level * 0.12) * 0.8;
                const start = { x: FACE_X - radius - 0.3 - car.model.length * 0.25 * Math.sin(deg(10)), z: -40, rotation: deg(10), speed, steps: 60 };
                arena(game, { buildings: [FACADE] });
                const scrape = run(game, start);
                const heading = game.state.player.rotation;
                arena(game);
                const free = run(game, start);
                assert.ok(scrape.slid, `${car.label}: the car reached the wall`);
                assert.ok(scrape.hits <= 1, `${car.label}: ${scrape.hits} damage events`);
                const loss = 1 - scrape.speed / free.speed;
                assert.ok(loss < 0.15, `${car.label}: scrape cost ${(loss * 100).toFixed(1)} % speed`);
                assert.ok(Math.abs(heading) < deg(5), `${car.label}: the nose turned toward the wall tangent (${((heading * 180) / Math.PI).toFixed(1)} deg)`);
            }
        }));

    it("grazing a prop from the side costs under 20 % speed; it stays solid (every car, L0/L4; DRIVE-9)", () =>
        withGame((game) => {
            for (const car of CARS) {
                useCar(game, car);
                const radius = car.model.width * 0.55;
                const tree = { x: radius + 1.8 - 0.15, z: -32, radius: 1.8, type: "tree" };
                const speed = car.model.maxSpeed * (1 + car.level * 0.12) * 0.8;
                const start = { x: 0, z: -40, rotation: 0, speed, steps: 60 };
                arena(game, { obstacles: [tree] });
                const graze = run(game, start);
                const side = game.state.player.x;
                arena(game);
                const free = run(game, start);
                assert.ok(side < -0.05, `${car.label}: the tree pushed the car aside`);
                const loss = 1 - graze.speed / free.speed;
                assert.ok(loss < 0.2, `${car.label}: the graze cost ${(loss * 100).toFixed(1)} % speed`);
                assert.ok(graze.hits <= 1, `${car.label}: ${graze.hits} damage events`);
            }
        }));

    it("zero penetration: a car resting against a wall keeps its speed (no headOnDamp; DRIVE-M3)", () =>
        withGame((game) => {
            arena(game, { buildings: [FACADE] });
            const model = CAR_MODELS[game.state.playerModelIndex];
            const result = run(game, { x: FACE_X - model.width * 0.55, z: -40, rotation: 0, speed: 15, steps: 1 });
            assert.ok(result.speed > 14.9, `speed ${result.speed.toFixed(2)} (headOnDamp would leave about 6)`);
            assert.equal(result.hits, 0);
        }));

    it("a head-on wall hit crashes once and counts as a crash; a gentle push does not (DRIVE-4)", () =>
        withGame((game) => {
            const wall = { x: 0, z: -20, hw: 10, hd: 1, h: 10 };
            arena(game, { buildings: [wall] });
            const model = CAR_MODELS[game.state.playerModelIndex];
            const mass = model.mass ?? 1;
            const startZ = wall.z - wall.hd - model.length * 0.25 - model.width * 0.55 - 0.5;
            game.state.cleanEscape.crashes = 0;
            const collisions = game.state.mission.collisionCount;
            const crash = run(game, { x: 0, z: startZ, rotation: 0, speed: 15, steps: 40, input: createFakeInput({ throttle: true }) });
            assert.equal(crash.hits, 1, "one crash while holding the throttle into the wall");
            assert.equal(game.state.mission.collisionCount, collisions + 1);
            assert.equal(game.state.cleanEscape.crashes, 1, "walls count for the clean escape like vehicles");
            const loss = 100 - game.state.player.health;
            const expected = (15 * 1.1) / (mass * 0.75 + 0.25);
            assert.ok(loss > expected * 0.85 && loss < expected * 1.05, `damage ${loss.toFixed(1)} from the speed into the wall (about ${expected.toFixed(1)})`);

            const gentle = run(game, { x: 0, z: startZ, rotation: 0, speed: 3, steps: 40 });
            assert.equal(gentle.hits, 0, "3 m/s into the wall does not crash");
            assert.equal(game.state.mission.collisionCount, collisions + 1);
        }));

    it("an overlapping cop and the player are apart after one step; so are traffic and the player (DRIVE-12, POL-1)", () =>
        withGame((game) => {
            game.runtime.setHeat(2);
            game.step(1, idle());
            const player = game.state.player;
            const playerR = playerRadius(CAR_MODELS[game.state.playerModelIndex]);
            const [cop, ...otherCops] = game.runtime.entities.police;
            otherCops.forEach((agent) => Object.assign(agent, { x: -60, z: 60 }));
            const [car, ...otherCars] = game.runtime.entities.traffic;
            otherCars.forEach((other) => Object.assign(other, { x: 60, z: -60 }));
            Object.assign(car, { x: -60, z: -60, speed: 0 });

            game.runtime.placePlayer(0, -24, 0);
            // Driving at the player: only a closing contact starts the cooldown (POL-R2).
            Object.assign(cop, { x: 1, z: -24, speed: 8, rotation: -Math.PI / 2, cooldown: 0 });
            const copDist = (cop.radius + playerR) * 0.91;
            game.step(1, idle());
            const copGap = Math.hypot(cop.x - player.x, cop.z - player.z);
            assert.ok(copGap > copDist - 0.05, `cop ${copGap.toFixed(2)} m from the player, contact at ${copDist.toFixed(2)} m`);

            // During the cooldown the bodies still do not overlap.
            Object.assign(cop, { x: player.x + 1, z: player.z, speed: 0 });
            game.step(1, idle());
            const cooldownGap = Math.hypot(cop.x - player.x, cop.z - player.z);
            assert.ok(cop.cooldown > 0 && cooldownGap > copDist - 0.05, `still separated inside the cooldown (${cooldownGap.toFixed(2)} m)`);

            Object.assign(cop, { x: -60, z: -60 });
            game.runtime.placePlayer(0, -24, 0);
            car.speed = 0;
            game.runtime.trafficSystem.place(car, 0, -23, 0);
            const carDist = (car.radius + playerR) * 0.91;
            game.step(1, idle());
            const carGap = Math.hypot(car.x - player.x, car.z - player.z);
            assert.ok(carGap > carDist - 0.05, `traffic ${carGap.toFixed(2)} m from the player, contact at ${carDist.toFixed(2)} m`);
        }));

    it("same raw hit gives the same mitigated damage for every source; max armor gives at most 2.2x EHP (BAL-ARMOR-1)", () =>
        withGame((game) => {
            for (const armor of [0, 2, 4]) {
                game.state.upgrades.armor = armor;
                for (const source of ["crash", "hazard", "air", "generic"]) {
                    game.state.player.health = 100;
                    game.runtime.damagePlayer(10, source);
                    assert.ok(near(100 - game.state.player.health, 10 * armorDamageFactor(armor)), `armor ${armor}, ${source}`);
                }
            }
            assert.ok(near(armorDamageFactor(4), 0.68));
            const ehp = effectiveHealthMultiplier(UPGRADES.armor.max);
            assert.ok(ehp > 1.5 && ehp <= 2.2, `max armor EHP ${ehp.toFixed(2)}x`);
        }));

    it("armor is applied once: wall, cop and traffic hits at armor 4 take exactly 0.68x the armor-0 damage", async () => {
        /** Health lost by the same scripted hit at the given armor level. */
        const hitAt = (armor, setup) =>
            withGame((game) => {
                const hit = setup(game);
                game.state.upgrades.armor = armor;
                Object.assign(game.state.player, { health: 100, regenCooldown: 99 });
                let lost = 0;
                for (let i = 0; i < hit.steps; i += 1) lost += stepDamage(game, hit.input);
                return lost;
            });
        const wallHit = (game) => {
            const wall = { x: 0, z: -20, hw: 10, hd: 1, h: 10 };
            arena(game, { buildings: [wall] });
            game.runtime.placePlayer(0, -26, 0);
            Object.assign(game.state.player, { vz: 15, speed: 15, speedMag: 15 });
            return { steps: 20, input: idle() };
        };
        const copHit = (game) => {
            game.runtime.setHeat(4);
            game.step(1, idle());
            const [cop, ...rest] = game.runtime.entities.police;
            rest.forEach((agent) => Object.assign(agent, { x: -60, z: 60 }));
            game.runtime.entities.traffic.length = 0;
            game.runtime.placePlayer(0, -24, 0);
            const playerR = playerRadius(CAR_MODELS[game.state.playerModelIndex]);
            Object.assign(cop, { x: 0, z: -24 - (cop.radius + playerR) * 0.91 + 0.2, rotation: 0, speed: 12, cooldown: 0 });
            return { steps: 1, input: idle() };
        };
        const trafficHit = (game) => {
            game.runtime.entities.police.length = 0;
            const [car, ...rest] = game.runtime.entities.traffic;
            rest.forEach((other) => Object.assign(other, { x: -60, z: 60 }));
            game.runtime.placePlayer(0, -24, 0);
            Object.assign(game.state.player, { vz: 14, speed: 14, speedMag: 14 });
            const playerR = playerRadius(CAR_MODELS[game.state.playerModelIndex]);
            car.speed = 6;
            game.runtime.trafficSystem.place(car, 0, -24 + (car.radius + playerR) * 0.91 - 0.2, Math.PI);
            return { steps: 1, input: idle() };
        };
        for (const [label, setup] of [["wall", wallHit], ["cop", copHit], ["traffic", trafficHit]]) {
            const bare = await hitAt(0, setup);
            const armored = await hitAt(4, setup);
            assert.ok(bare > 2, `${label}: the scripted hit deals damage (${bare.toFixed(2)})`);
            assert.ok(near(armored / bare, armorDamageFactor(4), 1e-6), `${label}: ratio ${(armored / bare).toFixed(4)}`);
        }
    });

    it("a car pinned nose-first against a facade steers away with W plus full lock", () =>
        withGame((game) => {
            arena(game, { buildings: [FACADE] });
            for (const { model, index } of CARS.filter((car) => car.level === 0)) {
                for (const steer of [1, -1]) {
                    useCar(game, { index, level: 0 });
                    const noseGap = model.length * 0.25 + model.width * 0.55;
                    game.runtime.placePlayer(FACE_X - noseGap, 0, deg(90));
                    Object.assign(game.state.player, { vx: 0, vz: 0, speed: 0, speedMag: 0, yawRate: 0 });
                    const input = createFakeInput({ throttle: true, steer });
                    for (let i = 0; i < 180; i += 1) game.step(1, input);
                    const player = game.state.player;
                    const turned = Math.abs(wrapAngle(player.rotation - deg(90)));
                    assert.ok(turned > 0.5, `${model.id} steer ${steer}: turned ${turned.toFixed(2)} rad`);
                    assert.ok(FACE_X - player.x > 3, `${model.id} steer ${steer}: centre ${(FACE_X - player.x).toFixed(2)} m from the wall`);
                }
            }
        }));

    // The scripted weave never brakes or reverses, so whether it noses into a dead end (a pocket between a
    // building and a tank, the map border) depends on the random stream. three draws every object's UUID
    // from Math.random, so the stream shifts with warm geometry caches from earlier tests and with every
    // change to how many objects a car is built from: the run goes through a fresh process.
    it("a weaving headless drive of 900 steps at seed 1337 survives its wall contacts and keeps moving (acceptance)", () => {
        const run = weaveInFreshProcess(DEFAULT_SEED, 900);
        assert.equal(run.screen, "playing", "the run is still going");
        assert.ok(run.health > 0);
        assert.ok(run.distance > 60, `drove ${run.distance.toFixed(0)} m in steps 300-900`);
        // The weave holds full throttle the whole time, so standing still means stuck.
        assert.ok(run.longestSlowSeconds < 2.5, `stuck below 1 m/s for ${run.longestSlowSeconds.toFixed(2)} s`);
    });
});

// ---------------------------------------------------------------------------------------------------
// Phase 2: fixed step, render interpolation and the chase camera.

const { PHYSICS_DT, TELEPORT_DISTANCE, createFixedLoop, createFrameTrace, interpolatePose, lerpAngle, savePose } = await import("../src/core/loop.js");
const { NORTH_YAW, cameraSpeedRatio, cameraYawTarget, createCameraSystem, stepCameraYaw } = await import("../src/systems/camera.js");
const { radialClosing } = await import("../src/systems/police.js");
const { createSiren } = await import("../src/siren.js");
const { createMockAudioContext } = await import("./lib/audioMock.mjs");

/** One render frame of `dt` seconds on the headless runtime (the fake clock advances with it). */
function frame(game, dt, input) {
    game.clock.advance(dt * 1000);
    game.runtime.update(dt, input);
}

/** Camera system on a hand-made state: a car at `speed` m/s heading +z, camera "chase", no cops. */
function cameraRig({ speed = 20, view = "chase" } = {}) {
    const camera = new THREE_LIB.PerspectiveCamera(56, 16 / 9, 0.3, 260);
    const player = { x: 0, z: 0, rotation: 0, vx: 0, vz: speed, speed, speedMag: speed, drift: 0, maxSpeed: 22, nitroActive: false, reversing: false };
    const state = {
        screen: "playing",
        player,
        renderPose: { x: 0, z: 0, rotation: 0 },
        wanted: { level: 0 },
        settings: { camera: view, cameraMode: "normal", shake: 1, reducedMotion: false },
        cameraShake: 0,
        lastTurnInput: 0,
        provoke: { fxTimer: 0 },
        playerModelIndex: 0,
    };
    const rig = createCameraSystem({ state, camera, post: { setSpeed() {} }, police: [] });
    /** Moves the car by its velocity for `frames` frames of `dt` and updates the camera each frame. */
    const drive = (frames, dt = 1 / 60, onFrame = null) => {
        for (let i = 0; i < frames; i += 1) {
            player.x += player.vx * dt;
            player.z += player.vz * dt;
            Object.assign(state.renderPose, { x: player.x, z: player.z, rotation: player.rotation });
            rig.update(dt);
            onFrame?.(i);
        }
    };
    return { rig, state, player, camera, drive };
}

describe("fixed step and interpolation (Phase 2: DRIVE-5, PERF-R1, FEEL-LOOP1)", () => {
    it("interpolatePose lerps the angle the short way across +-pi", () => {
        const out = { x: 0, z: 0, rotation: 0 };
        const body = { x: 2, z: 4, rotation: -Math.PI + 0.1, prevX: 0, prevZ: 0, prevRot: Math.PI - 0.1 };
        interpolatePose(body, 0.5, out);
        assert.ok(Math.abs(wrapAngle(out.rotation - Math.PI)) < 1e-9, `half way is pi, got ${out.rotation}`);
        assert.deepEqual([out.x, out.z], [1, 2]);
        const back = { x: 0, z: 0, rotation: Math.PI - 0.05, prevX: 0, prevZ: 0, prevRot: -Math.PI + 0.05 };
        for (const alpha of [0, 0.25, 0.5, 0.75, 1]) {
            interpolatePose(back, alpha, out);
            assert.ok(Math.abs(wrapAngle(out.rotation - Math.PI)) <= 0.05 + 1e-9, `alpha ${alpha}: stays near pi (${out.rotation.toFixed(3)})`);
        }
        assert.ok(Math.abs(lerpAngle(3, -3, 1) - (3 + wrapAngle(-6))) < 1e-12);
    });

    it("no lerp over a jump of more than 20 m; a body without a saved pose shows its current pose", () => {
        const out = { x: 0, z: 0, rotation: 0 };
        interpolatePose({ x: TELEPORT_DISTANCE + 1, z: 0, rotation: 1, prevX: 0, prevZ: 0, prevRot: 0 }, 0.3, out);
        assert.deepEqual([out.x, out.z, out.rotation], [TELEPORT_DISTANCE + 1, 0, 1]);
        interpolatePose({ x: 5, z: 6, rotation: 2 }, 0.3, out);
        assert.deepEqual([out.x, out.z, out.rotation], [5, 6, 2]);
        const body = { x: 3, z: 4, rotation: 0.5 };
        savePose(body);
        assert.deepEqual([body.prevX, body.prevZ, body.prevRot], [3, 4, 0.5]);
    });

    it("the fixed loop saves the previous pose before every step and leaves alpha = leftover / dt", () => {
        const calls = [];
        const loop = createFixedLoop({ step: () => calls.push("step"), savePrev: () => calls.push("save") });
        assert.equal(loop.advance(1 / 144), 0);
        assert.ok(Math.abs(loop.alpha() - 60 / 144) < 1e-9);
        assert.equal(loop.advance(2.5 / 60), 2, "two whole steps");
        assert.deepEqual(calls, ["save", "step", "save", "step"]);
        assert.ok(loop.alpha() >= 0 && loop.alpha() < 1);
        assert.equal(loop.advance(1), 5, "a stall runs at most 5 steps");
        assert.equal(loop.alpha(), 0, "and drops the backlog");
        const trace = createFrameTrace(4);
        for (const steps of [0, 1, 0, 2, 1]) trace.record(steps, 0.1, 0.01);
        const summary = trace.summary();
        assert.equal(summary.last, 1);
        assert.deepEqual(summary.histogram, [0.25, 0.5, 0.25, 0]);
        assert.equal(summary.motion.length, 4);
    });

    it("observable smoothness: dt alternating 1/144 and 1/60 for 1000 frames moves the mesh every frame, max/min speed < 1.5", () =>
        withGame((game) => {
            game.runtime.entities.traffic.length = 0;
            Object.assign(game.world, { grid: null, buildings: [], obstacles: [] });
            const speed = 7;
            game.runtime.placePlayer(0, -58, 0);
            const player = game.state.player;
            const mesh = game.runtime.playerCar.position;
            const input = idle();
            let min = Infinity;
            let max = 0;
            let zeroStepFrames = 0;
            let last = { x: mesh.x, z: mesh.z };
            for (let i = 0; i < 1000; i += 1) {
                const dt = i % 2 === 0 ? 1 / 144 : 1 / 60;
                // Constant speed: the test is about the clock, not the drag.
                Object.assign(player, { vx: 0, vz: speed, rotation: 0, yawRate: 0 });
                frame(game, dt, input);
                if (game.state.debug.stepsPerFrame === 0) zeroStepFrames += 1;
                const moved = Math.hypot(mesh.x - last.x, mesh.z - last.z);
                last = { x: mesh.x, z: mesh.z };
                if (i < 4) continue;
                assert.ok(moved > 0, `frame ${i} (dt ${dt.toFixed(4)}, ${game.state.debug.stepsPerFrame} steps): the mesh moved`);
                min = Math.min(min, moved / dt);
                max = Math.max(max, moved / dt);
            }
            assert.equal(game.state.screen, "playing");
            assert.ok(zeroStepFrames > 200, `many frames ran no physics step (${zeroStepFrames})`);
            assert.ok(max / min < 1.5, `on-screen speed ${min.toFixed(2)}..${max.toFixed(2)} m/s`);
            const trace = game.runtime.perfSnapshot().stepsPerFrame;
            assert.ok(trace.histogram[0] > 0 && trace.histogram[1] > 0, "F3 trace sees 0- and 1-step frames");
        }));

    it("teleport: spawned cops and recycled traffic start with prev = cur; the next frame moves the mesh at most one step", () =>
        withGame((game) => {
            const { traffic, police } = game.runtime.entities;
            for (const car of traffic) assert.deepEqual([car.prevX, car.prevZ], [car.x, car.z], "spawned traffic has prev = cur");
            const input = idle();
            const seen = new Set(police.map((agent) => agent.id));
            game.runtime.setHeat(4);
            let checked = 0;
            for (let i = 0; i < 40 && checked === 0; i += 1) {
                frame(game, 1 / 144, input);
                for (const agent of police) {
                    if (seen.has(agent.id)) continue;
                    seen.add(agent.id);
                    const stepDistance = Math.abs(agent.speed) * PHYSICS_DT + 1e-6;
                    const offset = Math.hypot(agent.mesh.position.x - agent.x, agent.mesh.position.z - agent.z);
                    assert.ok(Math.hypot(agent.x - agent.prevX, agent.z - agent.prevZ) <= stepDistance + 2, "a spawn is no lerp source");
                    assert.ok(offset <= stepDistance, `cop ${agent.id}: mesh ${offset.toFixed(3)} m from its pose, at most one step`);
                    checked += 1;
                }
            }
            assert.ok(checked > 0, "heat 4 spawned cops");

            // Recycle: a car that stood long enough jumps to another lane.
            const car = traffic[0];
            traffic.length = 1;
            Object.assign(car, { speed: 0, naturalSpeed: 0 });
            frame(game, 1 / 60, input);
            car.standTime = 3.999;
            const from = { x: car.x, z: car.z };
            let recycled = false;
            for (let i = 0; i < 12 && !recycled; i += 1) {
                frame(game, 1 / 144, input);
                recycled = Math.hypot(car.x - from.x, car.z - from.z) > 20;
            }
            assert.ok(recycled, "the car was recycled");
            assert.deepEqual([car.prevX, car.prevZ], [car.x, car.z], "the recycle set prev = cur");
            const before = { x: car.mesh.position.x, z: car.mesh.position.z };
            assert.ok(Math.hypot(before.x - car.x, before.z - car.z) < 1e-6, "drawn at the new spot, not lerped across the map");
            frame(game, 1 / 144, input);
            const jump = Math.hypot(car.mesh.position.x - before.x, car.mesh.position.z - before.z);
            assert.ok(jump <= car.speed * PHYSICS_DT + 1e-6, `next frame moved ${jump.toFixed(3)} m`);
        }));

    it("the nearest cop's radial closing speed and id come from the fixed step; a new nearest cop sets the Doppler directly (AUD-3)", async () => {
        const approaching = radialClosing({ x: 0, z: 0, vx: 0, vz: 0 }, { x: 0, z: -20, rotation: 0, speed: 12 });
        assert.ok(Math.abs(approaching - 12) < 1e-9, "a cop driving straight at a parked player closes at its speed");
        assert.ok(radialClosing({ x: 0, z: 0, vx: 0, vz: 15 }, { x: 0, z: -20, rotation: 0, speed: 12 }) < 0, "a faster player gets away");
        await withGame((game) => {
            raiseHeat(game, 3);
            // Open road, no traffic, the cops spread out: no collision moves a cop after the police update.
            game.runtime.entities.traffic.length = 0;
            game.runtime.placePlayer(0, 12, 0);
            game.runtime.entities.police.forEach((agent, index) => {
                agent.x = index === 0 ? 0 : -52;
                agent.z = index === 0 ? -22 : 60 - index * 9;
                agent.mesh.position.set(agent.x, agent.mesh.position.y, agent.z);
            });
            game.step(5, idle());
            const nearest = game.runtime.entities.police.reduce((best, agent) => (
                Math.hypot(agent.x - game.state.player.x, agent.z - game.state.player.z) < Math.hypot(best.x - game.state.player.x, best.z - game.state.player.z) ? agent : best));
            assert.equal(game.state.nearestPoliceId, nearest.id);
            assert.ok(Math.abs(game.state.nearestPoliceClosing - radialClosing(game.state.player, nearest)) < 1e-9);
        });
        const context = createMockAudioContext();
        const siren = createSiren(context, context.destination);
        const before = context.counts.setValueAtTime;
        siren.setDoppler(90);
        assert.equal(context.counts.setValueAtTime, before, "the same cop glides");
        siren.setDoppler(-400, true);
        assert.equal(context.counts.setValueAtTime, before + 1, "a new nearest cop jumps");
    });

    it("1 s of 144 Hz frames runs 60 steps, 0 or 1 per frame (stepsPerFrame for F3)", () =>
        withGame((game) => {
            const steps = [];
            const input = idle();
            for (let i = 0; i < 144; i += 1) {
                frame(game, 1 / 144, input);
                steps.push(game.state.debug.stepsPerFrame);
            }
            assert.ok(steps.every((n) => n === 0 || n === 1));
            const total = steps.reduce((sum, n) => sum + n, 0);
            assert.ok(Math.abs(total - 60) <= 1, `1 s at 144 Hz runs 60 steps (${total})`);
        }));
});

describe("chase camera (Phase 2: CAM-1, CAM-2, CAM-4)", () => {
    const deg = (rad) => (rad * 180) / Math.PI;

    it("pitch 62 deg: 24 m up, 12.8 m back from the look point", () => {
        const { camera, rig, drive, player } = cameraRig({ speed: 0 });
        Object.assign(player, { vx: 0, vz: 0 });
        drive(30);
        const dx = camera.position.x - rig.lookTarget.x;
        const dz = camera.position.z - rig.lookTarget.z;
        assert.ok(Math.abs(deg(Math.atan2(camera.position.y, Math.hypot(dx, dz))) - 62) < 0.2);
        assert.ok(Math.abs(camera.position.y - 24) < 1e-6);
    });

    it("a PIT kick of 0.6 rad turns camYaw by less than 0.15 rad within 0.1 s", () => {
        for (const dt of [1 / 60, 1 / 144]) {
            for (const shake of [0, 0.5]) {
                const { rig, state, player, drive } = cameraRig({ speed: 20 });
                drive(Math.round(2 / dt), dt);
                const before = rig.yaw;
                player.rotation += 0.6;
                state.cameraShake = shake;
                drive(Math.round(0.1 / dt), dt);
                const turned = Math.abs(wrapAngle(rig.yaw - before));
                assert.ok(turned < 0.15, `dt ${dt.toFixed(4)}, shake ${shake}: turned ${turned.toFixed(3)} rad`);
            }
        }
    });

    it("the yaw blends 70 % travel direction with 30 % heading from 4 m/s, follows the heading when slow or reversing", () => {
        const blended = Math.atan2(0.3 * Math.sin(1), 0.7 + 0.3 * Math.cos(1));
        assert.ok(Math.abs(cameraYawTarget(1, 0, 10, 10) - blended) < 1e-9, "70/30 of the two unit vectors at speed");
        assert.ok(Math.abs(blended - 0.3) < 0.02, "close to the 70/30 angle for small differences");
        assert.equal(cameraYawTarget(1, 0, 1, 1), 1, "heading when slow");
        assert.equal(cameraYawTarget(1, 0, -6, 6, true), 1, "heading while reversing");
        const capped = stepCameraYaw(0, 3, 1 / 60, 2.5, 2.5);
        assert.ok(Math.abs(capped - 2.5 / 60) < 1e-12, "at most 2.5 rad/s");
        const { rig, drive } = cameraRig({ speed: 10, view: "north" });
        drive(240);
        assert.ok(Math.abs(wrapAngle(rig.yaw - NORTH_YAW)) < 1e-3, "north keeps north up");
    });

    it("the yaw target is continuous when the heading passes 180 deg from the travel direction", () => {
        let last = cameraYawTarget(2.9, 0, 10, 10);
        for (let heading = 2.91; heading <= 3.4 + 1e-9; heading += 0.01) {
            const target = cameraYawTarget(heading, 0, 10, 10);
            const jump = Math.abs(wrapAngle(target - last));
            assert.ok(jump < 0.1, `heading ${heading.toFixed(2)}: target jumped ${jump.toFixed(3)} rad`);
            last = target;
        }
        assert.ok(Math.abs(cameraYawTarget(Math.PI, 0, 10, 10)) < 1e-9, "heading opposite: the travel direction wins");
    });

    it("a full 360 deg spin at constant travel keeps camYaw within 0.5 rad of the travel direction", () => {
        for (const dt of [1 / 60, 1 / 144]) {
            const { rig, player, drive } = cameraRig({ speed: 20 });
            drive(Math.round(1 / dt), dt);
            let worst = 0;
            const frames = Math.round(1 / dt);
            drive(frames, dt, () => {
                player.rotation = wrapAngle(player.rotation + (2 * Math.PI) / frames);
                worst = Math.max(worst, Math.abs(wrapAngle(rig.yaw)));
            });
            assert.ok(worst < 0.5, `dt ${dt.toFixed(4)}: camYaw left the travel direction by ${worst.toFixed(3)} rad`);
        }
    });

    it("an impact from 20 to 5 m/s moves lookTarget less than 0.6 m per frame", () => {
        for (const dt of [1 / 60, 1 / 144]) {
            const { rig, player, drive } = cameraRig({ speed: 20 });
            drive(Math.round(2 / dt), dt);
            Object.assign(player, { vz: 5, speed: 5, speedMag: 5 });
            let last = rig.lookTarget.clone();
            let worst = 0;
            drive(Math.round(1.5 / dt), dt, () => {
                worst = Math.max(worst, rig.lookTarget.distanceTo(last));
                last = rig.lookTarget.clone();
            });
            assert.ok(worst < 0.6, `dt ${dt.toFixed(4)}: worst ${worst.toFixed(3)} m per frame`);
        }
    });

    it("speedRatio uses the real cap; engine shake starts only above 1.05; nitro adds 6 deg FOV", () => {
        assert.equal(cameraSpeedRatio(28, 28), 1);
        assert.equal(cameraSpeedRatio(60, 28), 1.3);
        assert.equal(CONFIG.camera.engineShakeFrom, 1.05);
        const plain = cameraRig({ speed: 22 });
        plain.drive(240);
        const boosted = cameraRig({ speed: 22 });
        boosted.player.nitroActive = true;
        boosted.drive(240);
        assert.ok(Math.abs(boosted.camera.fov - plain.camera.fov - CONFIG.camera.nitroFov) < 0.2, `${plain.camera.fov.toFixed(2)} vs ${boosted.camera.fov.toFixed(2)}`);
        assert.ok(Math.abs(plain.camera.fov - CONFIG.camera.fovMax) < 0.2, "the normal cap reaches fovMax");
    });

    it("the runtime camera follows the interpolated pose, not the physics pose; the camera setting is validated", () =>
        withGame((game) => {
            game.runtime.entities.traffic.length = 0;
            Object.assign(game.world, { grid: null, buildings: [], obstacles: [] });
            game.runtime.placePlayer(0, -50, 0);
            const player = game.state.player;
            const pose = game.state.renderPose;
            const rig = game.runtime.cameraRig;
            const input = idle();
            let found = false;
            for (let i = 0; i < 20 && !found; i += 1) {
                Object.assign(player, { vx: 0, vz: 12, speed: 12, speedMag: 12, rotation: 0, yawRate: 0 });
                // Re-seed: the look point is then exactly pose + velocity * lookAhead (no steering lead).
                rig.snap();
                frame(game, 1 / 144, input);
                found = Math.abs(pose.z - player.z) > 0.02;
            }
            assert.ok(found, "a 144 Hz frame drew the car between two steps");
            assert.equal(pose.z, game.runtime.playerCar.position.z);
            const lookBase = rig.lookTarget.z - player.vz * CONFIG.camera.lookAhead;
            assert.ok(Math.abs(lookBase - pose.z) < 1e-6, `look point on the drawn pose (${lookBase.toFixed(4)} vs ${pose.z.toFixed(4)})`);
            assert.ok(Math.abs(lookBase - player.z) > 0.02, "and not on the physics pose");
            assert.equal(normalizeSettings({ camera: "north" }).camera, "north");
            assert.equal(normalizeSettings({ camera: "sideways" }).camera, "chase");
            assert.equal(SETTINGS_DEFAULTS.camera, "chase");
        }));

    it("runtime: a real PIT spin at 20 m/s turns cameraRig.yaw by less than 0.15 rad within 0.1 s (60 and 144 Hz)", async () => {
        for (const dt of [1 / 60, 1 / 144]) {
            await withGame((game) => {
                game.runtime.entities.traffic.length = 0;
                Object.assign(game.world, { grid: null, buildings: [], obstacles: [] });
                game.runtime.placePlayer(0, -55, 0);
                const player = game.state.player;
                Object.assign(player, { vx: 0, vz: 20, speed: 20, speedMag: 20 });
                const drive = createFakeInput({ throttle: true });
                for (let i = 0; i < Math.round(1 / dt); i += 1) frame(game, dt, drive);
                const rig = game.runtime.cameraRig;
                const before = rig.yaw;
                // The police contact path: addPitSpin on the player plus the hit's camera shake.
                addPitSpin(player, 1);
                game.state.cameraShake = 0.5;
                let worst = 0;
                for (let i = 0; i < Math.round(0.1 / dt); i += 1) {
                    frame(game, dt, drive);
                    worst = Math.max(worst, Math.abs(wrapAngle(rig.yaw - before)));
                }
                assert.ok(Math.abs(wrapAngle(player.rotation - before)) > 0.2, `the car really spun (${wrapAngle(player.rotation - before).toFixed(3)} rad)`);
                assert.ok(worst < 0.15, `dt ${dt.toFixed(4)}: camera turned ${worst.toFixed(3)} rad`);
            });
        }
    });

    it("runtime: a real wall hit from about 20 m/s moves cameraRig.lookTarget less than 0.6 m per frame (60 and 144 Hz)", async () => {
        for (const dt of [1 / 60, 1 / 144]) {
            await withGame((game) => {
                const wall = { x: 0, z: 0, hw: 30, hd: 1, h: 10 };
                const { traffic, police, pickups, hazards } = game.runtime.entities;
                for (const list of [traffic, police, pickups, hazards]) list.length = 0;
                Object.assign(game.world, { grid: null, buildings: [wall], obstacles: [] });
                // 15 deg off the wall normal: the hit keeps about a quarter of the speed along the wall.
                const heading = 0.26;
                game.runtime.placePlayer(-4, -16, heading);
                const player = game.state.player;
                Object.assign(player, { vx: Math.sin(heading) * 20, vz: Math.cos(heading) * 20, speed: 20, speedMag: 20 });
                const rig = game.runtime.cameraRig;
                const input = idle();
                frame(game, dt, input);
                let last = rig.lookTarget.clone();
                let worst = 0;
                let minSpeed = Infinity;
                for (let i = 0; i < Math.round(1.5 / dt); i += 1) {
                    frame(game, dt, input);
                    worst = Math.max(worst, rig.lookTarget.distanceTo(last));
                    last = rig.lookTarget.clone();
                    minSpeed = Math.min(minSpeed, player.speedMag);
                }
                assert.ok(minSpeed < 8, `the wall shed the speed (lowest ${minSpeed.toFixed(2)} m/s)`);
                assert.ok(worst < 0.6, `dt ${dt.toFixed(4)}: worst ${worst.toFixed(3)} m per frame`);
            });
        }
    });

    it("starting a run from the menu flies in from the orbit; placePlayer cuts", () =>
        withGame((game) => {
            game.runtime.openMenu();
            for (let i = 0; i < 120; i += 1) frame(game, 1 / 60, idle());
            const orbitY = game.camera.position.y;
            assert.ok(orbitY > 35, `menu orbit (y ${orbitY.toFixed(1)})`);
            game.runtime.startRun();
            frame(game, 1 / 60, idle());
            const firstY = game.camera.position.y;
            assert.ok(Math.abs(firstY - orbitY) < 1, `the first run frame starts at the orbit (y ${firstY.toFixed(1)} vs ${orbitY.toFixed(1)})`);
            for (let i = 0; i < 80; i += 1) frame(game, 1 / 60, idle());
            assert.ok(game.camera.position.y < 30, `the fly-in lands on the chase camera (y ${game.camera.position.y.toFixed(1)})`);
            game.runtime.openMenu();
            for (let i = 0; i < 120; i += 1) frame(game, 1 / 60, idle());
            game.state.screen = "playing";
            game.runtime.placePlayer(0, -50, 0);
            frame(game, 1 / 60, idle());
            assert.ok(game.camera.position.y < 30, `placePlayer is a hard cut to the chase camera (y ${game.camera.position.y.toFixed(1)})`);
        }));

    it("nitro still reaches the render pipeline; the shadow follows the interpolated pose", () =>
        withGame((game) => {
            game.state.player.nitroActive = true;
            frame(game, 1 / 144, idle());
            assert.equal(game.lastRender.player, game.state.player, "post.render gets the player (nitro grade)");
            assert.equal(game.lastRender.player.nitroActive, true);
            assert.equal(game.lastRender.pose, game.state.renderPose, "and the drawn pose (shadow focus)");
        }));
});

// ---------------------------------------------------------------------------------------------------
// Phase 3: render and frame budget on the existing pipeline (GPU-R2..R14, GPU-M1, GPU-M4, UX-SETTINGS).

const quality = await import("../src/render/quality.js");
const renderModule = await import("../src/render.js");
const renderMaterials = await import("../src/render/materials.js");
const night = await import("../src/systems/night.js");
const { createStubRenderer } = await import("./lib/headlessRuntime.mjs");
const { setHeadlightSpotEnabled, setNpcShadowsEnabled } = await import("../src/vehicles.js");

const TIER_FIELDS = ["pixelRatioCap", "msaa", "shadowType", "shadowMap", "smallCasters", "propCasters", "bloomScale", "bloomMips", "reflection", "npcLodDist", "maxFullNpc", "particleScale", "hudBlur", "worldMaterial", "directOutput", "grain", "lensDirt", "radialBlurTaps", "streetSteam", "trailCops", "roofObjects"];

/** The real pipeline over a headless game's scene, on the stub renderer (no WebGL: nothing is drawn). */
function stubPipeline(game) {
    const renderer = createStubRenderer(THREE_LIB);
    const post = renderModule.createRenderPipeline({ renderer, scene: game.scene, camera: game.camera, sun: game.lights.sun });
    return { renderer, post };
}

describe("quality tiers and post chain (Phase 3: GPU-R2, GPU-R4, GPU-R6)", () => {
    it("the tier table is complete; mobile has no shadows, no MSAA and direct output", () => {
        assert.deepEqual(quality.QUALITY_TIERS, ["high", "low", "mobile"]);
        assert.deepEqual(quality.QUALITY_CHOICES, ["auto", "high", "low", "mobile"]);
        for (const tier of quality.QUALITY_TIERS) {
            const q = quality.QUALITY_LEVELS[tier];
            for (const field of TIER_FIELDS) assert.ok(field in q, `${tier}.${field}`);
            assert.ok(q.label && quality.QUALITY_CHOICE_LABELS[tier], `${tier} has German labels`);
        }
        const { high, low, mobile } = quality.QUALITY_LEVELS;
        assert.deepEqual([mobile.shadowType, mobile.msaa, mobile.directOutput], ["none", 0, true]);
        assert.deepEqual([high.shadowType, high.shadowMap, low.shadowType, low.shadowMap], ["pcfsoft", 2048, "pcf", 1024]);
        assert.deepEqual([high.pixelRatioCap, low.pixelRatioCap, mobile.pixelRatioCap], [2, 1.25, 1]);
        assert.deepEqual([high.bloomMips, low.bloomMips, mobile.bloomMips], [5, 3, 2]);
        assert.deepEqual([high.npcLodDist, low.npcLodDist, mobile.npcLodDist], [60, 40, 0]);
        assert.equal(high.hudBlur && !low.hudBlur && !mobile.hudBlur, true, "HUD blur only on high");
        assert.equal(quality.msaaSamples(high, 1), 4);
        assert.equal(quality.msaaSamples(high, 2), 2, "DPR >= 1.75 already supersamples: MSAA 2");
        assert.equal(quality.msaaSamples(low, 1), 0);
    });

    it("mobile without bloom has an empty pass list; with bloom the target is not HalfFloat", () => {
        const { high, low, mobile } = quality.QUALITY_LEVELS;
        assert.deepEqual(quality.describePostChain(mobile), { composer: false, passes: [], targetType: null, samples: 0, fxaa: false, look: "chunk", grain: 0, lensDirt: 0, radialBlurTaps: 0 });
        const mobileBloom = quality.describePostChain(mobile, { bloom: true });
        assert.equal(mobileBloom.composer, true);
        assert.deepEqual(mobileBloom.passes, ["render", "bloom", "gradeOutput"]);
        assert.notEqual(mobileBloom.targetType, "half");
        assert.deepEqual(quality.describePostChain(high), { composer: true, passes: ["render", "bloom", "gradeOutput"], targetType: "half", samples: 4, fxaa: false, look: "lut", grain: 0.03, lensDirt: 0.6, radialBlurTaps: 6 });
        assert.equal(quality.describePostChain(low).fxaa, true, "low anti-aliases with FXAA in the output pass");
        assert.equal(quality.describePostChain(low).passes.at(-1), "gradeOutput", "grade and output are one pass");
    });

    it("the real pipeline switches shadows, chain and bloom per tier (stub renderer)", () =>
        withGame((game) => {
            const { renderer, post } = stubPipeline(game);
            post.setQuality("mobile");
            assert.deepEqual([post.getQuality(), post.getQualityChoice()], ["mobile", "mobile"]);
            assert.equal(post.getPostChain().composer, false);
            assert.deepEqual(post.getPostChain().passes, []);
            assert.equal(renderer.shadowMap.enabled, false);
            assert.equal(game.lights.sun.castShadow, false);
            post.setBloom(true);
            assert.equal(post.getPostChain().targetType, "byte", "mobile bloom renders into an UnsignedByte target");
            post.setBloom(null);
            post.setQuality("high");
            assert.equal(renderer.shadowMap.enabled, true);
            assert.equal(renderer.shadowMap.type, THREE_LIB.PCFSoftShadowMap);
            assert.equal(game.lights.sun.shadow.mapSize.x, 2048);
            assert.equal(post.getPostChain().samples, 4);
            post.setQuality("low");
            assert.equal(renderer.shadowMap.type, THREE_LIB.PCFShadowMap);
            assert.equal(game.lights.sun.shadow.mapSize.x, 1024);
            let smallCasters = 0;
            game.scene.traverse((object) => {
                if (!object.userData.smallCaster) return;
                smallCasters += 1;
                assert.equal(object.castShadow, false, "small props do not cast on low");
            });
            assert.ok(smallCasters > 0, "thin props are tagged as small casters");
            assert.equal(post.cycleQuality(), "mobile", "F4 cycles the choices");
            assert.equal(post.cycleQuality(), "auto");
            assert.ok(quality.QUALITY_TIERS.includes(post.getQuality()), "auto resolves to a tier");
            assert.match(post.getQualityLabel(), /^Automatisch \(/);
            setHeadlightSpotEnabled(true);
        }));

    it("MSAA follows the base pixel ratio: a dynres step changes the ratio, never the samples or the composer", () =>
        withGame((game) => {
            const previousDpr = globalThis.devicePixelRatio;
            globalThis.devicePixelRatio = 2;
            try {
                const { renderer, post } = stubPipeline(game);
                post.setQuality("high");
                const chain = post.getPostChain();
                assert.deepEqual([renderer.getPixelRatio(), chain.samples], [2, 2], "DPR 2 on high: ratio 2, MSAA 2");
                // A slow GPU (25 FPS) drives the scale down to 0.85 and further.
                for (let i = 0; i < 25 * 3 && post.getRenderScale() === 1; i += 1) post.render(1 / 25, null, null);
                assert.equal(post.getRenderScale(), 0.85, "dynres stepped down");
                assert.ok(Math.abs(renderer.getPixelRatio() - 1.7) < 1e-9, "the renderer ratio carries the scale");
                assert.equal(post.getPostChain(), chain, "same chain plan: no composer rebuild on a dynres step");
                assert.equal(post.getPostChain().samples, 2, "samples stay at 2 instead of rising to 4");
            } finally {
                globalThis.devicePixelRatio = previousDpr;
            }
        }));

    it("shadow casters per tier: on low only the world and the player car cast, also for props spawned later", () =>
        withGame((game) => {
            const { post } = stubPipeline(game);
            try {
                post.setQuality("high");
                game.runtime.setHeat(5);
                game.step(240);
                const npcMeshes = () => game.runtime.entities.police.concat(game.runtime.entities.traffic).map((entry) => entry.mesh);
                const casting = (root) => {
                    let count = 0;
                    root.traverse((node) => { if (node.isMesh && node.castShadow) count += 1; });
                    return count;
                };
                assert.ok(game.runtime.entities.police.length > 0, "heat 5 brought cops");
                assert.ok(npcMeshes().some((mesh) => casting(mesh) > 0), "NPC paint casts on high");
                let roofs = 0;
                game.scene.traverse((node) => { if (node.isMesh && node.geometry?.parameters?.height === 0.34 && node.castShadow) roofs += 1; });
                assert.equal(roofs, 0, "building roofs never cast: the body already does");

                // The runtime reads the tier from its own post stand-in; the real pipeline flips the scene.
                post.setQuality("low");
                game.post.setQuality("low");
                game.step(240); // new cops, traffic, roadblocks, pickups and events spawn under the low tier
                assert.equal(npcMeshes().reduce((sum, mesh) => sum + casting(mesh), 0), 0, "no NPC casts on low");
                const playerCar = game.runtime.playerCar;
                let stray = 0;
                game.scene.traverse((node) => {
                    if (!node.isMesh || !node.castShadow) return;
                    if (node.userData.npcCaster || node.userData.smallCaster) stray += 1;
                });
                assert.equal(stray, 0, "tagged NPC and small casters are off, also when spawned after the switch");
                assert.ok(playerCar && casting(playerCar) > 0, "the player car still casts on low");
                for (const list of [game.runtime.entities.pickups, game.runtime.entities.roadblocks, game.runtime.entities.hazards, game.runtime.entities.eventPickups]) {
                    for (const entry of list) assert.equal(entry.mesh ? casting(entry.mesh) : 0, 0, "runtime props do not cast on low");
                }
                post.setQuality("high");
                game.post.setQuality("high");
                assert.ok(npcMeshes().some((mesh) => casting(mesh) > 0), "back on high, NPC paint casts again");
            } finally {
                setNpcShadowsEnabled(true);
                setHeadlightSpotEnabled(true);
            }
        }));

    it("countDrawables counts visible draws in the frustum: groups per material, instancing as one", () => {
        const scene = new THREE_LIB.Scene();
        const camera = new THREE_LIB.PerspectiveCamera(60, 1, 0.1, 100);
        camera.position.set(0, 0, 10);
        camera.lookAt(0, 0, 0);
        camera.updateProjectionMatrix();
        const box = new THREE_LIB.BoxGeometry(1, 1, 1);
        const basic = new THREE_LIB.MeshBasicMaterial();
        scene.add(new THREE_LIB.Mesh(box, basic));
        scene.add(new THREE_LIB.Mesh(box, [basic, basic, basic, basic, basic, basic])); // 6 groups
        const instanced = new THREE_LIB.InstancedMesh(box, basic, 50);
        scene.add(instanced);
        const behind = new THREE_LIB.Mesh(box, basic);
        behind.position.set(0, 0, 30);
        scene.add(behind);
        const hidden = new THREE_LIB.Mesh(box, new THREE_LIB.MeshBasicMaterial({ visible: false }));
        scene.add(hidden);
        assert.equal(renderModule.countDrawables(scene, camera), 1 + 6 + 1, "behind the camera and invisible materials do not count");
        behind.frustumCulled = false;
        assert.equal(renderModule.countDrawables(scene, camera), 9, "frustumCulled = false always counts");
    });

    it("menu pose drawables per tier (headless Phase 3 baseline for Phase 4a)", async () => {
        const { BENCH_SCENE_SETUP, placeMenuCamera } = await import("../src/core/bench.js");
        const result = {};
        for (const tier of quality.QUALITY_TIERS) {
            await withGame((game) => {
                const { post } = stubPipeline(game);
                post.setQuality(tier);
                game.post.setQuality(tier);
                game.runtime.reset({ showMenu: true });
                game.runtime.simulate(1, idle());
                const counts = BENCH_SCENE_SETUP.menu.poses.map((pose) => {
                    placeMenuCamera(game.camera, pose.orbit);
                    return renderModule.countDrawables(game.scene, game.camera);
                });
                result[tier] = { mean: counts.reduce((sum, value) => sum + value, 0) / counts.length, max: Math.max(...counts) };
            }, { tier });
        }
        setNpcShadowsEnabled(true);
        setHeadlightSpotEnabled(true);
        console.log(`drawables menu poses: ${JSON.stringify(result)}`);
        for (const tier of quality.QUALITY_TIERS) assert.ok(result[tier].mean > 0, tier);
        assert.ok(result.mobile.mean <= result.high.mean, "mobile draws no more than high");
    });

    it("sky is drawn last, envMap only on reflective materials, no scene.environment (GPU-R13, GPU-M1)", () =>
        withGame((game) => {
            stubPipeline(game);
            const sky = game.scene.children.find((object) => object.material?.isShaderMaterial && object.material.side === THREE_LIB.BackSide);
            assert.ok(sky, "the sky dome is in the scene");
            assert.equal(sky.renderOrder, 1e6);
            assert.equal(game.scene.environment, null);
            const texture = new THREE_LIB.Texture();
            renderMaterials.setReflectionEnvironment(texture);
            try {
                const paint = renderMaterials.markReflective(new THREE_LIB.MeshStandardMaterial());
                assert.equal(paint.envMap, texture);
                assert.equal(paint.envMapIntensity, renderMaterials.REFLECTION_INTENSITY);
            } finally {
                renderMaterials.setReflectionEnvironment(null);
            }
            assert.equal(renderMaterials.markReflective(new THREE_LIB.MeshStandardMaterial()).envMap, null, "without an environment it is a no-op");
        }));
});

describe("light set, fades and shadow snap (Phase 3: GPU-R3, GPU-R5, GPU-R8)", () => {
    it("lights: high and low have 3, mobile 2, also with cops at heat 5 and after a car switch", () =>
        withGame((game) => {
            const { post } = stubPipeline(game);
            let points = 0;
            game.scene.traverse((object) => { if (object.isPointLight) points += 1; });
            assert.equal(points, 0, "no PointLights (nightGlow, crownLight, warningLight, policeGlow are gone)");
            for (const tier of ["high", "low", "mobile", "high"]) {
                post.setQuality(tier);
                assert.equal(renderModule.countActiveLights(game.scene), quality.expectedLightCount(tier), tier);
            }
            assert.equal(quality.expectedLightCount("high"), 3);
            assert.equal(quality.expectedLightCount("mobile"), 2);
            game.runtime.setHeat(5);
            game.step(30);
            assert.ok(game.runtime.entities.police.length > 0);
            assert.equal(renderModule.countActiveLights(game.scene), 3, "cops add no lights");
            post.setQuality("mobile");
            game.runtime.switchCar(1);
            assert.equal(renderModule.countActiveLights(game.scene), 2, "a new player car keeps the mobile light set");
            setHeadlightSpotEnabled(true);
        }));

    it("fading layers leave the render lists at opacity 0; dry puddles are hidden", () =>
        withGame((game) => {
            const material = new THREE_LIB.MeshBasicMaterial({ transparent: true });
            renderMaterials.setFadeOpacity(material, 0);
            assert.equal(material.visible, false);
            renderMaterials.setFadeOpacity(material, 0.4);
            assert.deepEqual([material.visible, material.opacity], [true, 0.4]);
            game.state.weather.mode = "clear";
            game.state.weather.wetness = 0;
            game.step(2);
            // The puddles are instanced prop batches (Phase 4a, world/props.js), all on one shared material.
            let puddles = null;
            game.scene.traverse((object) => { if (!puddles && object.isInstancedMesh && object.renderOrder === 2) puddles = object; });
            assert.ok(puddles, "the puddle layer exists");
            assert.equal(puddles.material.visible, false, "dry puddles are not drawn");

        }));

    it("the shadow focus snaps to whole texels in light space for every map size", () => {
        const { x: right, y: up } = renderModule.shadowLightBasis();
        const out = new THREE_LIB.Vector3();
        for (const mapSize of [1024, 2048]) {
            const step = 70 / mapSize;
            for (const [px, pz] of [[0.013, 0.021], [12.34, -7.77], [-51.2, 33.3]]) {
                renderModule.snapShadowFocus(px, pz, step, out);
                for (const axis of [right, up]) {
                    const texels = out.dot(axis) / step;
                    assert.ok(Math.abs(texels - Math.round(texels)) < 1e-6, `whole texels on ${mapSize}`);
                    const original = px * axis.x + pz * axis.z;
                    assert.ok(Math.abs(out.dot(axis) - original) <= step / 2 + 1e-9, "at most half a texel away");
                }
            }
        }
    });
});

describe("tier detection, settings and frame scheduling (Phase 3: UX-SETTINGS, GPU-M4)", () => {
    it("detects mobile from coarse pointer plus no hover, low from an iGPU string", () => {
        assert.equal(quality.detectTier({ coarsePointer: true, hoverNone: true }), "mobile");
        assert.equal(quality.detectTier({ coarsePointer: true, hoverNone: false, gpu: "NVIDIA GeForce RTX 3060" }), "high", "a touch laptop is not a phone");
        assert.equal(quality.detectTier({ gpu: "ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11)" }), "low");
        assert.equal(quality.detectTier({ gpu: "ANGLE (AMD, AMD Radeon(TM) Graphics Direct3D11)" }), "low");
        assert.equal(quality.detectTier({ gpu: "ANGLE (NVIDIA, NVIDIA GeForce GTX 1660)" }), "high");
        const slow = quality.createTierProbe("high");
        let verdict = null;
        for (let i = 0; i < 200 && !verdict; i += 1) verdict = slow.feed(1 / 40);
        assert.equal(verdict, "low", "a 3 s probe at 40 FPS steps high down to low");
        const fast = quality.createTierProbe("high");
        verdict = null;
        for (let i = 0; i < 400 && !verdict; i += 1) verdict = fast.feed(1 / 60);
        assert.equal(verdict, "high");
        assert.equal(fast.done, true);
    });

    it("?tier overrides without saving; a saved medium migrates to auto", () => {
        const store = new Map([["street-heat-settings", JSON.stringify({ quality: "high" })]]);
        const storage = { getItem: (key) => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) };
        const settings = createSettings({ storage });
        const request = quality.resolveQualityChoice(settings.values.quality, readUrlOverrides("?tier=mobile").tier);
        assert.deepEqual(request, { choice: "mobile", persist: false });
        assert.equal(JSON.parse(store.get("street-heat-settings")).quality, "high", "the override is never written back");
        assert.deepEqual(quality.resolveQualityChoice("low", null), { choice: "low", persist: true });
        assert.deepEqual(quality.resolveQualityChoice("medium", null), { choice: "auto", persist: true });

        const legacy = new Map([["street-heat-settings", JSON.stringify({ quality: "medium", muted: true })]]);
        const migrated = createSettings({ storage: { getItem: (key) => legacy.get(key) ?? null, setItem: (key, value) => legacy.set(key, value) } });
        assert.equal(migrated.values.quality, "auto");
        assert.equal(JSON.parse(legacy.get("street-heat-settings")).quality, "auto", "the migration is saved");
        assert.equal(migrated.values.muted, true, "other settings survive");
        assert.equal(normalizeSettings({}).frameCap, false);
        assert.equal(normalizeSettings({}, false, true).frameCap, true, "the 30 FPS cap is on by default on touch devices");
        assert.equal(normalizeSettings({ frameCap: false }, false, true).frameCap, false);
    });

    it("dynamic resolution follows the dt EMA: down at 1/50, up below 1/58, floor per tier, off with ?dynres=0", () => {
        const high = quality.QUALITY_LEVELS.high;
        const dyn = quality.createDynamicResolution({ down: high.dynResDown, up: high.dynResUp, min: high.dynResMin });
        for (let i = 0; i < 40 * 2.2; i += 1) dyn.update(1 / 40);
        assert.equal(dyn.scale, 0.85, "2 s above 1/50: one step of 0.15");
        for (let i = 0; i < 40 * 10; i += 1) dyn.update(1 / 40);
        assert.equal(dyn.scale, 0.75, "never below the high floor");
        for (let i = 0; i < 60 * 10; i += 1) dyn.update(1 / 60);
        assert.equal(dyn.scale, 1, "below 1/58 it climbs back to 1");
        const mobile = quality.QUALITY_LEVELS.mobile;
        const phone = quality.createDynamicResolution({ down: mobile.dynResDown, up: mobile.dynResUp, min: mobile.dynResMin });
        for (let i = 0; i < 40 * 5; i += 1) phone.update(1 / 40);
        assert.equal(phone.scale, 1, "mobile tolerates 40 FPS (threshold 1/27)");
        for (let i = 0; i < 20 * 20; i += 1) phone.update(1 / 20);
        assert.equal(phone.scale, 0.6, "and drops to 0.6 at 20 FPS");
        const off = quality.createDynamicResolution({ down: high.dynResDown, up: high.dynResUp, min: high.dynResMin, enabled: false });
        for (let i = 0; i < 400; i += 1) off.update(1 / 20);
        assert.equal(off.scale, 1);
    });

    it("the 30 FPS cap is a frame budget: a 60 Hz machine keeps scale 1 and the high tier; a slow one still drops", () => {
        const high = quality.QUALITY_LEVELS.high;
        /** 10 s of 60 Hz rAF (or `hz`) through the cap; drawn frames feed dynres and the probe like render.js. */
        function capped(budget, hz = 60) {
            const cap = quality.createFrameCap(30);
            cap.enabled = true;
            const { down, up } = quality.frameTimeThresholds(high, budget);
            const dyn = quality.createDynamicResolution({ down, up, min: high.dynResMin });
            const probe = quality.createTierProbe("high", { budget });
            let verdict = null;
            let last = 0;
            for (let i = 1; i <= hz * 10; i += 1) {
                const now = (i * 1000) / hz;
                if (cap.shouldSkip(now)) continue;
                const dt = (now - last) / 1000;
                last = now;
                verdict = probe.feed(dt) ?? verdict;
                dyn.update(dt);
            }
            return { scale: dyn.scale, verdict };
        }
        assert.deepEqual(capped(1 / 30), { scale: 1, verdict: "high" }, "capped at 60 Hz: full resolution, tier kept");
        assert.deepEqual(capped(null), { scale: 0.75, verdict: "low" }, "without the budget the cap would read as a slow GPU");
        assert.deepEqual(capped(1 / 30, 20), { scale: 0.75, verdict: "low" }, "a GPU that cannot hold 30 FPS still steps down");
        const mobile = quality.QUALITY_LEVELS.mobile;
        assert.deepEqual(quality.frameTimeThresholds(mobile, null), { down: mobile.dynResDown, up: mobile.dynResUp });
        assert.equal(quality.frameTimeThresholds(mobile, 1 / 30).down, mobile.dynResDown, "mobile keeps its 1/27 down threshold");
        assert.ok(quality.frameTimeThresholds(mobile, 1 / 30).up > 1 / 30, "and can climb back to scale 1 while capped");
    });

    it("the real pipeline takes the frame budget from the cap setting (stub renderer)", () =>
        withGame((game) => {
            const { post } = stubPipeline(game);
            post.setQuality("high");
            post.setFrameBudget(1 / 30);
            for (let i = 0; i < 30 * 6; i += 1) post.render(1 / 30, null, null);
            assert.equal(post.getRenderScale(), 1, "30 FPS under a 30 FPS cap is on budget");
            post.setFrameBudget(null);
            assert.equal(post.getFrameBudget(), null);
            for (let i = 0; i < 30 * 3; i += 1) post.render(1 / 30, null, null);
            assert.equal(post.getRenderScale(), 0.85, "uncapped, 30 FPS is slow again");
        }));

    it("pause renders 2 frames, then nothing until a resize; the 30 FPS cap skips every other 60 Hz frame", () => {
        const gate = quality.createStillFrameGate(2);
        assert.deepEqual([true, true, false, false].map(() => gate.shouldRender(true)), [true, true, false, false]);
        gate.force();
        assert.deepEqual([gate.shouldRender(true), gate.shouldRender(true)], [true, false], "resize forces exactly one frame");
        assert.equal(gate.shouldRender(false), true);
        assert.equal(gate.shouldRender(true), true, "a new pause renders its 2 frames again");

        const cap = quality.createFrameCap(30);
        let clockMs = 0;
        // One second of rAF timestamps at `hz`, continuing the clock (rAF time never runs backwards).
        const run = (hz, frames) => Array.from({ length: frames }, () => cap.shouldSkip((clockMs += 1000 / hz))).filter((skip) => !skip).length;
        assert.equal(run(60, 60), 60, "disabled: every frame");
        cap.enabled = true;
        assert.equal(run(60, 60), 30, "60 Hz -> 30 drawn frames per second");
        const drawn = run(144, 144);
        assert.ok(drawn >= 28 && drawn <= 30, `144 Hz -> about 30 drawn frames (${drawn})`);
    });

    it("headless: a paused run asks the pipeline to stop, the sky only shows in menus", () =>
        withGame((game) => {
            game.step(1);
            assert.ok(game.post.counts.setStill >= 1 && game.post.counts.setSkyVisible >= 1);
        }));
});

describe("permanent night (Phase 3: Dauer-Nacht)", () => {
    it("time.cycle counts one night from 0 to 2; the label is a clock; dawn only in the last 10 %", () => {
        const time = {};
        night.resetNight(time);
        assert.deepEqual([time.phase, time.cycle, time.label], ["night", 0, "Nacht 22:00"]);
        const label = time.label;
        night.advanceNight(time, 1);
        assert.equal(time.label, label, "the label string is only rebuilt every 10 clock minutes");
        night.advanceNight(time, night.NIGHT_SECONDS / 2 - 1);
        assert.ok(Math.abs(time.cycle - 1) < 1e-9);
        assert.equal(time.label, "Nacht 02:00");
        assert.equal(night.dawnFactor(time.cycle), 0);
        assert.ok(night.dawnFactor(1.9) > 0.4 && night.dawnFactor(1.9) < 0.6);
        assert.equal(night.advanceNight(time, night.NIGHT_SECONDS), true, "dawn is reached");
        assert.deepEqual([time.cycle, time.label, time.phase], [night.NIGHT_END_CYCLE, "Morgengrauen", "night"]);
        assert.equal(night.advanceNight(time, 10), false, "the clock stops at dawn");
    });

    it("headless: the run stays at night and the cycle advances with the fixed step", () =>
        withGame((game) => {
            game.step(600);
            assert.equal(game.state.time.phase, "night");
            const expected = (600 / 60) * (night.NIGHT_END_CYCLE / night.NIGHT_SECONDS);
            assert.ok(Math.abs(game.state.time.cycle - expected) < 0.01, `cycle ${game.state.time.cycle}`);
            assert.equal(game.state.time.daylight, undefined, "no daylight path");
            assert.equal(game.lights.nightGlow, undefined);
        }));
});

// ---------------------------------------------------------------------------------------------------
// Phase 3: vehicles, splats, effects and allocations (GPU-R9, GPU-R10, GPU-R12, PERF-R5, PERF-R6, PERF-R11, PERF-1, PERF-2).

const vehicles = await import("../src/vehicles.js");
const splatsModule = await import("../src/render/splats.js");
const { LAMP_POOL } = await import("../src/world/props.js");
const effectsModule = await import("../src/effects.js");
const { currentLook } = await import("../src/state.js");

/** Visible meshes of a car that cast a shadow. */
function shadowCasters(car) {
    const casters = [];
    car.traverseVisible((node) => { if (node.isMesh && node.castShadow) casters.push(node); });
    return casters;
}

/** Every police model the fleet can produce (all units, all heats, both ends of the look roll). */
function everyPoliceModel() {
    const models = new Map();
    for (const unitId of Object.keys(fleet.POLICE_LOOKS)) {
        for (let heat = 0; heat <= 5; heat += 1) {
            for (const roll of [0, 0.34, 0.67, 0.99]) {
                const model = fleet.policeModelFor(unitId, heat, () => roll);
                models.set(model.id, model);
            }
        }
    }
    return [...models.values()];
}

describe("vehicle draw budget and LOD (Phase 3: GPU-R9, GPU-R10, PERF-R5, PERF-1)", () => {
    it("NPC full detail costs at most 9 draws, police at most 11, the LOD at most 2", () => {
        const civilians = Object.keys(fleet.CIVILIAN_TYPES).map((typeId) => fleet.buildCivilian(typeId, "harbor", seeded));
        for (const model of [...CAR_MODELS, ...civilians]) {
            const car = createCar(model, builderMaterials);
            assert.ok(vehicles.countCarDraws(car) <= 9, `${model.id}: ${vehicles.countCarDraws(car)} draws`);
            assert.ok(countMeshes(car) <= 9, `${model.id}: ${countMeshes(car)} meshes`);
            assert.deepEqual(shadowCasters(car).map((mesh) => mesh === car.userData.parts.meshes.paint), [true], `${model.id}: only the paint casts a shadow`);
            const low = createCar(model, builderMaterials, { lod: "low" });
            assert.ok(vehicles.countCarDraws(low) <= 2, `${model.id}: LOD ${vehicles.countCarDraws(low)} draws`);
        }
        for (const model of everyPoliceModel()) {
            const options = { police: true, lightbar: model.lightbar, hidden: false };
            const car = createCar(model, builderMaterials, options);
            assert.ok(vehicles.countCarDraws(car) <= 11, `${model.id}: ${vehicles.countCarDraws(car)} draws`);
            assert.ok(vehicles.countCarDraws(createCar(model, builderMaterials, { ...options, lod: "low" })) <= 2, `${model.id}: police LOD`);
        }
    });

    it("NPC wheels are one cached 2-group mesh with a frozen matrix; player wheels are one cached single-draw mesh each", () => {
        const model = CAR_MODELS[0];
        const a = createCar(model, builderMaterials);
        const b = createCar(model, builderMaterials);
        const wheels = a.userData.parts.wheelsMesh;
        assert.equal(wheels.geometry, b.userData.parts.wheelsMesh.geometry, "cached per archetype, size and style");
        assert.equal(wheels.geometry.groups.length, 2, "tyres and rims");
        assert.equal(wheels.matrixAutoUpdate, false);
        assert.equal(a.userData.parts.chassis.matrixAutoUpdate, false, "NPC chassis is frozen too");
        const player = createCar(model, builderMaterials, { player: true });
        const other = createCar(model, builderMaterials, { player: true });
        const wheel = player.userData.parts.wheels[0].mesh;
        assert.equal(wheel.geometry.groups.length, 0, "tyre and rim are vertex-coloured, not material groups");
        assert.equal(wheel.geometry, other.userData.parts.wheels[0].mesh.geometry, "one wheel geometry per tyre and rim style");
        assert.ok(wheel.geometry.userData.shared);
        assert.ok(!Array.isArray(wheel.material) && wheel.material.vertexColors, "one shared vertex-coloured material");
        assert.equal(vehicles.countCarDraws(wheel), 1);
    });

    it("the player car costs at most 9 draws for every model and look; look changes swap cached geometry", () => {
        const looks = [
            DEFAULT_LOOK,
            { paint: "chrome", rims: "neonRing", neon: "magenta", flame: "pink", lights: "violet" },
            ...PAINT_JOBS.filter((job) => job.color2).slice(0, 3).map((job) => ({ ...DEFAULT_LOOK, paint: job.id, rims: "turbine", lights: "amber" })),
        ];
        const everything = LOOK_GROUPS.flatMap((group) => group.options.map((option) => option.unlock)).filter(Boolean);
        for (const model of CAR_MODELS) {
            const car = createCar(model, builderMaterials, { player: true, headlightSpot: true });
            assert.ok(vehicles.countCarDraws(car) <= 9, `${model.id}: ${vehicles.countCarDraws(car)} draws`);
            for (const look of looks) {
                vehicles.applyLook(car, resolveLook(look, everything));
                assert.ok(vehicles.countCarDraws(car) <= 9, `${model.id} with ${JSON.stringify(look)}: ${vehicles.countCarDraws(car)} draws`);
            }
            const casters = shadowCasters(car);
            assert.deepEqual(casters.map((mesh) => mesh === car.userData.parts.meshes.paint || mesh === car.userData.parts.meshes.glass), casters.map(() => true), `${model.id}: paint and glass cast`);
        }
        const car = createCar(CAR_MODELS[0], builderMaterials, { player: true });
        const twoTone = PAINT_JOBS.find((job) => job.color2 && !job.livery);
        if (twoTone) {
            const plain = car.userData.parts.meshes.details.geometry;
            vehicles.applyLook(car, resolveLook({ ...DEFAULT_LOOK, paint: twoTone.id }, everything));
            assert.notEqual(car.userData.parts.meshes.details.geometry, plain, "the two-tone roof colour is baked into the details mesh");
            vehicles.applyLook(car, resolveLook(DEFAULT_LOOK, everything));
            assert.equal(car.userData.parts.meshes.details.geometry, plain, "and the plain trim comes back from the cache");
        }
        const lights = car.userData.parts.meshes.lights.geometry;
        vehicles.applyLook(car, resolveLook({ ...DEFAULT_LOOK, neon: "lime" }, everything));
        assert.notEqual(car.userData.parts.meshes.lights.geometry, lights, "the neon colour changes the lights mesh");
    });

    it("the LOD geometry is cached per archetype and look; setCarLod switches lazily and never lowers the player", () => {
        const model = CAR_MODELS[1];
        const a = createCar(model, builderMaterials, { lod: "low" });
        const b = createCar(model, builderMaterials, { lod: "low" });
        assert.equal(a.userData.parts.fullObjects, null, "full detail is not built until needed");
        assert.equal(a.userData.parts.low.children[0].geometry, b.userData.parts.low.children[0].geometry);
        assert.equal(a.userData.parts.low.children[0].geometry.getAttribute("color").itemSize, 3, "vertex-coloured");
        assert.equal(vehicles.setCarLod(a, "full"), true);
        assert.ok(a.userData.parts.fullObjects.length > 0 && a.userData.parts.low.visible === false);
        assert.ok(vehicles.countCarDraws(a) <= 9);
        assert.equal(vehicles.setCarLod(a, "full"), false, "no change, no work");
        vehicles.setCarLod(a, "low");
        assert.ok(vehicles.countCarDraws(a) <= 2);
        const player = createCar(model, builderMaterials, { player: true, lod: "low" });
        assert.equal(player.userData.parts.lod, "full");
        assert.equal(vehicles.setCarLod(player, "low"), false);
        const { npcLodLevel, NPC_LOD_HYSTERESIS } = quality;
        assert.equal(npcLodLevel("full", 61, 60), "low");
        assert.equal(npcLodLevel("low", 59, 60), "low", "hysteresis keeps it low just inside the distance");
        assert.equal(npcLodLevel("low", 60 - NPC_LOD_HYSTERESIS - 0.1, 60), "full");
        assert.equal(npcLodLevel("full", 1, 0), "low", "mobile (npcLodDist 0) always draws the LOD");
    });

    it("tail lights swap two shared materials; NPC headlights and beacons are shared and driven once", () => {
        const model = CAR_MODELS[2];
        const a = createCar(model, builderMaterials);
        const b = createCar(model, builderMaterials);
        const braking = { speed: 3, braking: true };
        vehicles.updateCarVisuals(a, 1 / 60, braking);
        vehicles.updateCarVisuals(b, 1 / 60, braking);
        const tail = a.userData.parts.meshes.tail.material;
        assert.equal(tail, b.userData.parts.meshes.tail.material, "one braking material for every car");
        assert.ok(tail.userData.shared && tail.emissiveIntensity > 2);
        vehicles.updateCarVisuals(a, 1 / 60, { speed: 3 });
        assert.notEqual(a.userData.parts.meshes.tail.material, tail);

        const head = a.userData.parts.meshes.head.material;
        assert.equal(head, b.userData.parts.meshes.head.material);
        vehicles.setNpcHeadlightLevel(0.5);
        assert.ok(Math.abs(head.emissiveIntensity - 0.4) < 1e-9, "one write reaches every NPC");
        vehicles.setNpcHeadlightLevel(1);
        const amber = createCar(model, builderMaterials, { headlightColor: "#ffc64d" });
        assert.notEqual(amber.userData.parts.meshes.head.material, head, "convoy and boss colours get their own shared material");

        const cops = [];
        for (let i = 0; i < 12; i += 1) cops.push(createCar(model, builderMaterials, { police: true, lightbar: "bar" }));
        const materials = new Set();
        for (const cop of cops) for (const mesh of cop.userData.parts.beacons) materials.add(mesh.material);
        assert.ok(materials.size <= 2 * vehicles.SIREN_PHASES, `beacon materials: ${materials.size}`);
        for (let phase = 0; phase < vehicles.SIREN_PHASES; phase += 1) {
            assert.notEqual(vehicles.sirenRedLit(0.05, phase), vehicles.sirenRedLit(0.05, (phase + 1) % 2), "the two groups flash in turn");
        }
        vehicles.updateSirenMaterials(0.05);
        const red = cops.find((cop) => cop.userData.parts.siren.phase === 0)?.userData.parts.meshes.beaconRed.material;
        if (red) assert.ok(red.emissiveIntensity > 1, "phase 0 red is lit at t = 0.05");
        assert.equal(typeof vehicles.addAmbientHeadlights, "undefined");
    });
});

describe("splats (Phase 3: src/render/splats.js)", () => {
    it("two instanced draws, a type registry, density caps; nothing to push past the cap", () => {
        // Phase 3 types plus one lamp pool type per lamp tint (Phase 4a, world/props.js).
        const ids = splatsModule.splatTypeIds();
        assert.deepEqual(ids.filter((id) => !/^(lampPool|lampStreak|neonStreak):/.test(id)).sort(), ["blobShadow", "chevron", "headStreak", "headlight", "headlightCone",
            "npcCone", "policeBlue", "policeFlashBlue", "policeFlashRed", "policeRed", "rainRing", "shopCool", "shopWarm", "sightCone", "sightConeChase",
            "sightConeSearch", "sirenStreakBlue", "sirenStreakRed", "tailStreak", "targetMarker"]);
        assert.ok(ids.filter((id) => id.startsWith("lampPool:")).every((id) => splatsModule.splatType(id).layer === "add"), "lamp pools are additive light");
        assert.equal(splatsModule.splatType("blobShadow").layer, "multiply");
        assert.equal(splatsModule.splatType("policeRed").layer, "add");
        const scene = new THREE_LIB.Scene();
        const splats = splatsModule.createSplats(scene, { add: 8, multiply: 4 });
        assert.equal(scene.children.length, 2, "one InstancedMesh per layer");
        assert.ok(scene.children.every((mesh) => mesh.isInstancedMesh));
        splats.begin();
        for (let i = 0; i < 10; i += 1) splats.push("policeRed", i, 0, 0, 7, 7);
        for (let i = 0; i < 10; i += 1) splats.push("blobShadow", i, 0, 0.5, 2, 4);
        assert.equal(splats.push("nope", 0, 0, 0, 1, 1), false);
        splats.end();
        assert.deepEqual([splats.count("add"), splats.count("multiply")], [8, 4]);
        assert.equal(splats.meshes.add.count, 8);
        const e = splats.meshes.multiply.instanceMatrix.array;
        assert.ok(Math.abs(e[12] - 0) < 1e-6 && Math.abs(e[13] - splatsModule.SPLAT_Y) < 1e-6, "translation (float32)");
        assert.ok(Math.abs(e[0] - Math.cos(0.5) * 2) < 1e-6 && Math.abs(e[10] - Math.cos(0.5) * 4) < 1e-6, "rotation and scale");
        splats.setDensity(0.5);
        splats.begin();
        for (let i = 0; i < 10; i += 1) splats.push("policeBlue", i, 0, 0, 7, 7);
        splats.end();
        assert.equal(splats.count("add"), 4, "half density on mobile");
    });

    it("game over on mobile keeps the blob shadows and the headlight pool of the standing cars (idle splats)", () =>
        withGame((game) => {
            const { splats } = game.runtime;
            const { state } = game;
            game.post.setQuality("mobile");
            game.step(10);
            state.running = false;
            state.screen = "results";
            game.step(2);
            assert.ok(splats.count("multiply") >= 1, "the wreck keeps its blob shadow");
            assert.ok(splats.count("add") >= 1, "and the headlight pool");
            game.post.setQuality("high");
            game.step(1);
            assert.equal(splats.count("multiply"), 0, "high has real shadows on the game-over screen too");
        }));

    it("runtime: mobile draws blob shadows and the headlight pool, high only the police glow (no policeGlow light)", () =>
        withGame((game) => {
            const { splats } = game.runtime;
            game.post.setQuality("mobile");
            game.step(10);
            assert.ok(splats.count("multiply") >= 1, "blob shadows without a shadow map");
            assert.ok(splats.count("add") >= 1, "headlight pool without a spot");
            assert.equal(splats.density, 0.5);
            game.post.setQuality("high");
            game.step(2);
            assert.equal(splats.count("multiply"), 0, "high has real shadows");
            // Without cops the add layer holds the lamp pools (Phase 4a), the headlight cones, shop windows and the target
            // marks (Phase 8).
            const pose = game.state.renderPose;
            const lampPools = game.world.lamps.filter((lamp) => !lamp.destroyed && Math.hypot(lamp.x - pose.x, lamp.z - pose.z) <= LAMP_POOL.radius).length;
            assert.ok(lampPools > 0);
            assert.equal(splats.groupCount("lamp"), lampPools, "every lamp pool in reach");
            assert.equal(splats.count("add"), lampPools + splats.groupCount("cone") + splats.groupCount("shop") + splats.groupCount("target") + splats.groupCount("sight"), "pools, cones, shops, target and sight fans only");
            assert.equal(splats.groupCount("police"), 0);
            game.runtime.setHeat(5);
            game.step(30);
            const cop = game.runtime.entities.police[0];
            assert.ok(cop, "a cop spawned");
            cop.x = game.state.player.x + 6;
            cop.z = game.state.player.z;
            cop.revealed = true;
            cop.mesh.userData.parts.reveal?.();
            game.step(1);
            assert.ok(splats.groupCount("police") >= 1, "police glow under a revealed cop nearby");
            let points = 0;
            game.scene.traverse((node) => { if (node.isPointLight) points += 1; });
            assert.equal(points, 0);
        }));

    it("runtime: NPCs switch LOD by the tier distance; mobile draws every NPC as LOD", () =>
        withGame((game) => {
            game.step(60);
            const traffic = game.runtime.entities.traffic;
            assert.ok(traffic.length > 0);
            for (const car of traffic) {
                const d = Math.hypot(car.mesh.position.x - game.state.player.x, car.mesh.position.z - game.state.player.z);
                const lod = car.mesh.userData.parts.lod;
                if (d > 61) assert.equal(lod, "low", `far car at ${d.toFixed(1)} m`);
                if (d < 55) assert.equal(lod, "full", `near car at ${d.toFixed(1)} m`);
                assert.equal("headlights" in car, false, "no ambient headlight meshes");
            }
            game.post.setQuality("mobile");
            game.step(2);
            assert.ok(traffic.every((car) => car.mesh.userData.parts.lod === "low"));
            assert.equal(game.runtime.playerCar.userData.parts.lod, "full");
        }));
});

describe("effect pools and skids (Phase 3: GPU-R12, PERF-R11)", () => {
    it("a pool of 512 takes 2000 spawns without growing; swap-remove keeps the live slots packed", () => {
        const pool = effectsModule.createParticlePool(["x", "life"], 512);
        const column = pool.data.x;
        for (let i = 0; i < 2000; i += 1) {
            const slot = pool.spawn();
            assert.ok(slot >= 0 && slot < 512);
            pool.data.x[slot] = i;
        }
        assert.equal(pool.count, 512);
        assert.equal(pool.data.x, column, "same typed array");
        assert.equal(pool.data.x.length, 512);
        pool.data.x[511] = -1;
        pool.kill(3);
        assert.equal(pool.count, 511);
        assert.equal(pool.data.x[3], -1, "the last particle moved into the freed slot");
        pool.setLimit(128);
        assert.equal(pool.count, 128);
        for (let i = 0; i < 300; i += 1) assert.ok(pool.spawn() < 128);
    });

    it("tier capacities come from the budget table; smoke is two instanced draws", () => {
        const scene = new THREE_LIB.Scene();
        const fx = effectsModule.createEffects(scene);
        const { high, mobile } = quality.QUALITY_LEVELS;
        assert.deepEqual(high.particles, { debris: 512, sparks: 320, smoke: 96, rain: 256 });
        assert.deepEqual(quality.QUALITY_LEVELS.low.particles, { debris: 256, sparks: 160, smoke: 64, rain: 160 });
        assert.deepEqual(mobile.particles, { debris: 128, sparks: 96, smoke: 32, rain: 96 });
        assert.deepEqual([high.skids, mobile.skids], [{ capacity: 600, npcRadius: 30 }, { capacity: 200, npcRadius: 0 }]);
        fx.configure(mobile);
        fx.spawnDebris(0, 0, "#ff0000", 2000);
        for (let i = 0; i < 200; i += 1) fx.spawnSmoke(i, 0, i % 2 ? { additive: true, color: "#4fc3ff" } : undefined);
        fx.spawnSparks(0, 0, 500);
        for (let i = 0; i < 300; i += 1) fx.spawnRain(i, 0);
        assert.deepEqual(
            [fx.pools.debris.count, fx.pools.smoke.count, fx.pools.sparks.count, fx.rainCount],
            [128, 32, 96, 96]
        );
        assert.equal(fx.pools.debris.data.x.length, quality.PARTICLE_CAPACITY_MAX.debris, "allocated once at the largest tier");
        fx.updateParticles(1 / 60);
        assert.equal(fx.meshes.smoke.count + fx.meshes.smokeAdditive.count, 32);
        assert.ok(fx.meshes.smoke.isInstancedMesh && fx.meshes.smokeAdditive.isInstancedMesh);
        assert.equal(scene.children.filter((node) => node.isSprite).length, 0, "no sprites");
        fx.configure(high);
        fx.spawnDebris(0, 0, "#ff0000", 2000);
        assert.equal(fx.pools.debris.count, 512);
        assert.equal(effectsModule.cachedColor("#ff0000"), effectsModule.cachedColor("#ff0000"), "colours parsed once");
    });

    it("skids sit in fixed slots; only changed slots are uploaded through one reused update range", () => {
        const scene = new THREE_LIB.Scene();
        const fx = effectsModule.createEffects(scene);
        fx.configure(quality.QUALITY_LEVELS.mobile);
        assert.equal(fx.skidLimit, 200);
        const a = { skidX: Infinity, skidZ: Infinity };
        const b = { skidX: Infinity, skidZ: Infinity };
        fx.addSkid(0, 0, 0, 0.8, 0.2, a);
        fx.addSkid(0.5, 0, 0, 0.8, 0.2, a);
        fx.addSkid(0.5, 0, 0, 0.8, 0.2, b);
        assert.equal(fx.skidCount, 4, "spacing per emitter: a second car still marks at the same spot");
        for (let i = 0; i < 400; i += 1) fx.addSkid(i * 2, 0, 0, 0.8, 0.2, a);
        assert.equal(fx.skidCount, 200, "full ring overwrites the oldest");
        const attribute = fx.meshes.skids.instanceMatrix;
        fx.updateSkids(1 / 60);
        assert.equal(attribute.updateRanges.length, 1);
        const range = attribute.updateRanges[0];
        for (let i = 0; i < 50; i += 1) fx.updateSkids(1 / 60);
        assert.equal(attribute.updateRanges.length, 1, "no range per frame while nothing uploads");
        assert.equal(attribute.updateRanges[0], range, "the same range object is widened");
        attribute.clearUpdateRanges();
        fx.updateSkids(1 / 60);
        assert.equal(attribute.updateRanges.length, 0, "fresh marks: nothing to upload");
        for (let i = 0; i < 20 * 60; i += 1) fx.updateSkids(1 / 60);
        assert.equal(fx.skidCount, 0, "marks fade out");
        assert.equal(attribute.array.length, quality.PARTICLE_CAPACITY_MAX.skids * 16, "fixed slot buffer");
    });
});

// Runs a headless game (seeded Math.random), so it sits after the rng tests that expect the native generator.
describe("save v5 in the runtime (Phase 4b)", () => {
    it("per-car upgrades: upgrading car A does not change car B's spec (Car Mastery)", () =>
        withGame((game) => {
            const [carA, carB] = CAR_MODELS;
            const { state, runtime } = game;
            state.unlockedCars.push(carB.id);
            state.cash = 99999;
            const capAt = (index) => {
                runtime.buyOrSelectCar(index);
                game.step(1, idle());
                return state.player.maxSpeed;
            };
            const capA = capAt(0);
            const capB = capAt(1);
            const specB = { ...deriveSpec(carB, { upgrades: state.upgrades, weatherGrip: 1, surface: SURFACES.road }) };

            runtime.buyOrSelectCar(0);
            runtime.buyUpgrade("engine");
            runtime.buyUpgrade("engine");
            runtime.buyUpgrade("grip");
            assert.deepEqual([state.upgrades.engine, state.upgrades.grip], [2, 1], "car A got the upgrades");
            assert.ok(capAt(0) > capA, "car A is faster now");

            assert.equal(capAt(1), capB, "car B's top speed is unchanged");
            assert.deepEqual([state.upgrades.engine, state.upgrades.grip], [0, 0], "state.upgrades follows the selected car");
            assert.deepEqual({ ...deriveSpec(carB, { upgrades: state.upgrades, weatherGrip: 1, surface: SURFACES.road }) }, specB, "car B's whole spec is unchanged");
            assert.deepEqual([state.carUpgrades[carA.id].engine, state.carUpgrades[carB.id].engine], [2, 0]);

            const profile = profileFromState(state);
            saveProfile(profile);
            const loaded = loadProfile(CAR_MODELS, UPGRADES);
            assert.deepEqual([loaded.upgrades[carA.id].engine, loaded.upgrades[carA.id].grip, loaded.upgrades[carB.id].engine], [2, 1, 0], "per-car levels persist");

            runtime.resetProfile();
            assert.deepEqual([state.carUpgrades[carA.id].engine, state.playerModelIndex, state.cash], [0, 0, 0], "a profile wipe clears every car");
        }));
});

describe("allocations (Phase 3: PERF-R6, PERF-2)", () => {
    it("resolvedLook is cached until the look or the unlocks change; deriveSpec and the off-road perk write into out", () => {
        const state = createInitialState();
        const look = currentLook(state);
        assert.equal(currentLook(state), look);
        state.unlocks.push("Kosmetik Test");
        assert.notEqual(currentLook(state), look, "an unlock rebuilds it");
        state.look = { ...state.look };
        const next = currentLook(state);
        assert.equal(currentLook(state), next);
        assert.equal(state.resolvedLook, next);

        const out = {};
        const spec = deriveSpec(CAR_MODELS[0], { upgrades: levelUpgradesForAlloc(), weatherGrip: 1, surface: SURFACES.road }, out);
        assert.equal(spec, out);
        assert.deepEqual({ ...deriveSpec(CAR_MODELS[0], { upgrades: levelUpgradesForAlloc(), weatherGrip: 1, surface: SURFACES.road }) }, { ...out });
        const scarab = CAR_MODELS.find((car) => car.id === "scarab");
        const blended = {};
        const grass = surfaceAt(0, 0, "park", false);
        if (scarab?.perks?.offroad) {
            assert.equal(applyOffroadPerk(grass, scarab, blended), blended);
            assert.deepEqual(blended, applyOffroadPerk(grass, scarab));
        }
    });

    it("the player car re-checks its tuning only when upgradeVersion changes", () =>
        withGame((game) => {
            game.step(2);
            const parts = game.runtime.playerCar.userData.parts;
            const tuneState = parts.tuneState;
            assert.ok(tuneState);
            game.step(30);
            assert.equal(parts.tuneState, tuneState, "no new tuning state while nothing changed");
            game.state.upgrades.engine = 3;
            game.state.upgradeVersion += 1;
            game.step(1);
            assert.notEqual(parts.tuneState, tuneState);
            assert.equal(parts.tuneState.engine, 3);
        }));

    // One fresh-process run (heat 5, fixed cop count, spawns frozen) feeds the regression check and the plan target.
    const steadyRun = allocInFreshProcess(DEFAULT_SEED, "steady");
    it("steady state (heat 5, spawns frozen) is measured over 3600 steps; the 64 KB target is reported, not faked", () => {
        const result = steadyRun;
        console.log(`alloc steady: ${result.kb.toFixed(0)} KB / ${result.steps} steps (${(result.kb / result.steps).toFixed(2)} KB/step; ${result.collections} GC(s) ${JSON.stringify(result.gcKinds)}; cops ${result.cops} -> ${result.copsAfter}; heat ${result.heat}; target 64 KB)`);
        assert.equal(result.scenario, "steady");
        assert.equal(result.screen, "playing");
        assert.equal(result.heat, 5, "heat stays pinned at 5");
        assert.ok(result.cops >= 8, `the cops of heat 5 are out (${result.cops})`);
        assert.equal(result.copsAfter, result.cops, "a fixed cop count: frozen spawns also freeze retiring and knock-outs");
        assert.equal(result.collections, 0, "no GC inside the measured windows");
        // Regression ceiling, 6 % over the measured 217 MB (synchronous JIT, see allocInFreshProcess: the number
        // repeats on every machine). History and the remaining sources: docs/perf-baseline.md.
        assert.ok(result.kb < 230 * 1024, `steady allocation regressed: ${result.kb.toFixed(0)} KB`);
    });

    // The plan's Phase 3 acceptance value. Not reached: the rest is mostly doubles boxed by interpreted or
    // megamorphic code (police.update, interpolatePose over differently shaped bodies, the fake clock); Phase 5
    // (SoA pools, one body shape) owns that. Since Phase 4b the A* (searchPath, nearestNode, nextWaypoint)
    // allocates nothing (~153 MB -> ~146-149 MB). Shown as TODO, never faked.
    it("steady state allocates at most 64 KB per 3600 steps (plan target)", {
        todo: steadyRun.kb <= 64 ? false : `Phase 3 target not reached: ${steadyRun.kb.toFixed(0)} KB / 3600 steps`,
    }, () => {
        assert.equal(steadyRun.collections, 0);
        assert.ok(steadyRun.kb <= 64, `${steadyRun.kb.toFixed(0)} KB / 3600 steps`);
    });

});

// A suite of its own: each measuring child blocks its shard for seconds, so the two run in different shards.
describe("allocations including spawns (Phase 5: TEST-1/ai)", () => {
    // The same measurement with everything running, cops leaving and coming.
    const spawnRun = allocInFreshProcess(DEFAULT_SEED, "spawns");
    it("heat 5 including spawns is measured over 3600 steps without a GC", () => {
        const result = spawnRun;
        console.log(`alloc spawns: ${result.kb.toFixed(0)} KB / ${result.steps} steps (${result.spawned} spawns; ${result.collections} GC(s); target 256 KB)`);
        assert.equal(result.screen, "playing");
        assert.ok(result.spawned >= 12, `spawns inside the measured windows (${result.spawned})`);
        assert.equal(result.collections, 0, "no GC inside the measured windows");
        // Regression ceiling, 7 % over the measured 266 MB (synchronous JIT).
        assert.ok(result.kb < 285 * 1024, `allocation with spawns regressed: ${result.kb.toFixed(0)} KB`);
    });

    // The plan's Phase 5 acceptance value. Not reached: see docs/perf-baseline.md (boxed doubles in the AI,
    // interpolation and visual updates, about half of it gone after a long warm-up). Shown as TODO, never faked.
    it("heat 5 including spawns allocates at most 256 KB per 3600 steps (plan target)", {
        todo: spawnRun.kb <= 256 ? false : `Phase 5 target not reached: ${spawnRun.kb.toFixed(0)} KB / 3600 steps`,
    }, () => {
        assert.ok(spawnRun.kb <= 256, `${spawnRun.kb.toFixed(0)} KB / 3600 steps`);
    });
});

function levelUpgradesForAlloc() {
    return { engine: 1, grip: 1, nitro: 0, armor: 0 };
}

// ---------------------------------------------------------------------------------------------------
// Phase 3 HUD and audio costs: src/ui/dom.js, the 30 Hz HUD clock, setParam, mute = suspend.

/** Runs `frames` frames and returns the largest number of stub DOM writes in one frame, plus innerHTML writes. */
function measureDomWrites(game, frames, input = null, beforeStep = null) {
    resetDomWrites();
    domCounter.reset();
    let max = 0;
    let total = 0;
    let html = 0;
    for (let i = 0; i < frames; i += 1) {
        const before = totalDomWrites();
        const htmlBefore = domWrites.html;
        beforeStep?.();
        game.step(1, input);
        const writes = totalDomWrites() - before;
        total += writes;
        html += domWrites.html - htmlBefore;
        if (writes > max) max = writes;
    }
    return { max, mean: total / frames, html, counter: domCounter.snapshot() };
}

/** Counts innerHTML assignments on one stub element. */
function spyHtml(element) {
    const spy = { writes: 0 };
    let value = "";
    Object.defineProperty(element, "innerHTML", {
        get: () => value,
        set(next) {
            spy.writes += 1;
            value = next;
        },
        configurable: true,
    });
    return spy;
}

/** ui.js and every module under src/ui/ but the write helpers themselves. */
const uiModules = ["ui.js", ...readdirSync(new URL("../src/ui/", import.meta.url)).filter((name) => name !== "dom.js").map((name) => `ui/${name}`)];

describe("HUD writes (Phase 3: PERF-R2, PERF-R3, PERF-R7, GPU-M2, PERF-HUD-DOM, PERF-UI1)", () => {
    it("dom.js writes only on a real change and counts every real write", () => {
        domCounter.reset();
        resetDomWrites();
        const el = createStubElement("div");
        assert.equal(setText(el, "a"), true);
        assert.equal(setText(el, "a"), false, "same text: no write");
        assert.equal(setHTML(el, "<b>x</b>"), true);
        assert.equal(setHTML(el, "<b>x</b>"), false);
        let formats = 0;
        const format = (n) => {
            formats += 1;
            return `$${n}`;
        };
        setNumber(el, 5, format);
        setNumber(el, 5, format);
        assert.equal(formats, 1, "an unchanged number builds no string");
        assert.equal(el.textContent, "$5");
        assert.equal(setScaleX(el, 0.5), true);
        assert.equal(el.style.transform, "scaleX(0.5)");
        assert.equal(setScaleX(el, 0.501), false, "changes below 0.5 % are skipped");
        assert.equal(setScaleX(el, 1.7), true);
        assert.equal(el.style.transform, "scaleX(1)", "clamped to 0..1");
        assert.equal(setOpacity(el, 0.78), true);
        assert.equal(el.style.opacity, "0.78");
        assert.equal(setClass(el, "show", true), true);
        assert.equal(setClass(el, "show", true), false);
        const snapshotBefore = domCounter.mutations;
        assert.equal(snapshotBefore, 7, "7 real writes in this frame");
        assert.equal(totalDomWrites(), 7, "the stub saw exactly the writes the helpers counted");
        domCounter.frame();
        domCounter.frame();
        const snap = domCounter.snapshot();
        assert.deepEqual([snap.frames, snap.mutationsPerFrame.max, snap.mutationsPerFrame.mean, snap.htmlPerFrame.max, snap.totalHtml], [2, 7, 3.5, 1, 1]);

        const counter = createDomCounter(4);
        for (let i = 0; i < 6; i += 1) {
            counter.mutation();
            counter.frame();
        }
        assert.equal(counter.snapshot().frames, 4, "the ring keeps the last frames only");
    });

    it("steady-state playing: at most 12 DOM writes per frame and no innerHTML (stub counting)", async () => {
        await withGame((game) => {
            game.step(600);
            assert.equal(game.state.screen, "playing");
            // The scripted weave scrapes walls; keep the car alive so the game-over screen never renders.
            const result = measureDomWrites(game, 600, null, () => {
                game.state.player.health = Math.max(game.state.player.health, 40);
            });
            console.log(`HUD DOM writes while driving: max ${result.max} / mean ${result.mean.toFixed(2)} per frame, innerHTML ${result.html}`);
            assert.ok(result.max <= 12, `at most 12 DOM writes per frame (max ${result.max})`);
            assert.equal(result.html, 0, "no innerHTML while playing");
            assert.equal(result.counter.htmlPerFrame.max, 0);
            assert.ok(result.counter.mutationsPerFrame.max <= 12, "dom.js counts the same budget");
            assert.equal(game.runtime.perfSnapshot().dom.frames, Math.min(120, 600), "the perf snapshot carries the DOM counters");

            // The same budget in a heat-5 chase (health held up, so the run stays in play).
            // Collecting a pickup is an event (score, cash, status and popup at once), not steady state.
            game.runtime.entities.pickups.length = 0;
            const hold = () => {
                game.state.player.health = maxHealth(game.state.upgrades);
                if (game.state.wanted.level !== 5) game.runtime.setHeat(5);
            };
            hold();
            game.step(120);
            const chase = measureDomWrites(game, 600, null, hold);
            assert.equal(game.state.screen, "playing", "the chase is still running");
            console.log(`HUD DOM writes in a heat-5 chase: max ${chase.max} / mean ${chase.mean.toFixed(2)} per frame, innerHTML ${chase.html}`);
            assert.ok(chase.max <= 12, `heat 5: at most 12 DOM writes per frame (max ${chase.max})`);
            assert.equal(chase.html, 0, "heat 5: no innerHTML");
        });
    });

    it("text, tacho and minimap refresh at 30 Hz; the tacho glow uses no shadowBlur", async () => {
        await withGame((game) => {
            game.step(30);
            let clears = 0;
            game.ui.mapContext.clearRect = () => {
                clears += 1;
            };
            game.step(60);
            assert.ok(Math.abs(clears - HUD_HZ) <= 1, `minimap redraws at 30 Hz (${clears} in 60 frames)`);

            const tacho = game.ui.tachoCtx;
            let tachoDraws = 0;
            tacho.clearRect = () => {
                tachoDraws += 1;
            };
            const player = game.state.player;
            const top = CAR_MODELS[game.state.playerModelIndex].maxSpeed * 1.1;
            Object.assign(player, { speed: top, speedMag: top, vx: Math.sin(player.rotation) * top, vz: Math.cos(player.rotation) * top });
            game.step(2, createFakeInput({ throttle: true }));
            assert.ok(tachoDraws >= 1, "the tacho redraws at speed");
            assert.equal("shadowBlur" in tacho, false, "no shadowBlur above 75 % speed");

            // Standing still in the pause menu: nothing changes, so the tacho is not redrawn.
            game.state.screen = "paused";
            game.step(4);
            const still = tachoDraws;
            game.step(30);
            assert.equal(tachoDraws, still, "an unchanged tacho is not redrawn");
        });
    });

    it("garage and menu contract are only built on their screen; the hidden garage ignores cash", async () => {
        await withGame((game) => {
            const { ui, runtime, state } = game;
            const cars = spyHtml(ui.carList);
            const looks = spyHtml(ui.lookList);
            const upgrades = spyHtml(ui.upgradeList);
            const contract = spyHtml(ui.menuContract);
            game.step(60);
            state.cash += 500;
            game.step(60);
            assert.deepEqual([cars.writes, looks.writes, contract.writes], [0, 0, 0], "nothing is built while driving");

            runtime.openGarage();
            game.step(30, idle());
            assert.deepEqual([cars.writes, looks.writes], [1, 1], "opening the garage builds it once");
            state.cash += 500;
            game.step(30, idle());
            assert.equal(cars.writes, 1, "cash alone does not rebuild the cards");
            assert.equal(ui.garageCash.textContent, `$${new Intl.NumberFormat("de-DE").format(Math.round(state.cash))}`);
            assert.equal(upgrades.writes, 1);
            state.upgrades.engine = (state.upgrades.engine ?? 0) + 1;
            game.step(3, idle());
            assert.equal(upgrades.writes, 2, "an upgrade rebuilds the upgrade cards");
            assert.equal(cars.writes, 1, "lists whose markup did not change are not rewritten");

            runtime.closeGarage();
            game.step(30, idle());
            const afterClose = cars.writes;
            runtime.reset({ showMenu: true });
            game.step(30, idle());
            assert.equal(contract.writes, 1, "the menu contract is built once on the menu screen");
            assert.equal(cars.writes, afterClose, "the menu does not touch the garage");
        });
    });

    it("dead HUD parts are gone; one NumberFormat; blur only behind menus with body.hud-blur", () => {
        const uiSource = uiModules.map((path) => readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8")).join("\n");
        for (const gone of ["renderUpgradeHud", "upgradeStatus", "speedLines", "garageHint", "toLocaleString", "JSON.stringify"]) {
            assert.equal(uiSource.includes(gone), false, `${gone} is gone from ui.js`);
        }
        assert.equal(/shadowBlur\s*=/.test(uiSource), false, "the tacho glow sets no shadowBlur");
        assert.equal(uiSource.match(/new Intl\.NumberFormat/g)?.length, 1, "Intl.NumberFormat is created once");
        assert.equal(/\.(textContent|innerHTML)\s*=/.test(uiSource.replace(/root\.innerHTML = UI_MARKUP;/, "")), false, "every HUD write goes through src/ui/dom.js");

        const css = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
        for (const gone of ["#speedLines", "#garageHint", ".upgrade-grid"]) assert.equal(css.includes(gone), false, `${gone} is gone from the CSS`);
        const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, , body]) => body.includes("backdrop-filter"));
        assert.ok(rules.length >= 3, "menus still blur on the high tier");
        for (const [, selector] of rules) {
            for (const part of selector.split(",")) {
                assert.match(part.trim(), /^body\.hud-blur (\.menu-panel|\.side-drawer|\.modal-card|#gameOver|#pauseOverlay)$/, `blur only behind menus with body.hud-blur: ${part.trim()}`);
            }
        }
        assert.match(css, /--surface: rgba\(7, 10, 15, 0\.88\);/, "the HUD surface token has alpha 0.88");
        for (const selector of [".hud-box", ".toast", ".mute-btn", "#touchControls button", "#actionPrompt", "#tip"]) {
            const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, sel]) => sel.trim() === selector);
            assert.ok(rules.some(([, , body]) => body.includes("background: var(--surface);")), `${selector} has the alpha 0.88 surface`);
        }
    });
});

describe("audio costs (Phase 3: PERF-R9, AUD-11, AUD-12)", () => {
    it("setParam skips identical targets: the mock param counts 0 calls", () => {
        const counts = { setTargetAtTime: 0, setValueAtTime: 0, ramps: 0, cancels: 0 };
        const param = createAudioParam(440, counts);
        assert.equal(setParam(param, 440, 0, 0.1), true, "the first target is scheduled");
        assert.equal(counts.setTargetAtTime, 1);
        for (let i = 0; i < 100; i += 1) setParam(param, 440, i / 60, 0.1);
        assert.equal(counts.setTargetAtTime, 1, "100 identical targets: 0 more calls");
        setParam(param, 441, 2, 0.1);
        assert.equal(counts.setTargetAtTime, 1, "within 0.5 %: skipped");
        setParam(param, 460, 2, 0.1);
        assert.equal(counts.setTargetAtTime, 2, "a real change is scheduled");

        const gain = createAudioParam(0, counts);
        setParam(gain, 0, 0, 0.1);
        setParam(gain, PARAM_EPSILON / 2, 0, 0.1);
        assert.equal(counts.setTargetAtTime, 3, "a silent gain stays silent without new events");
        setParam(gain, 0.05, 0, 0.1);
        assert.equal(counts.setTargetAtTime, 4);
        jumpParam(gain, 0.2, 1);
        setParam(gain, 0.2, 1, 0.1);
        assert.equal(counts.setTargetAtTime, 4, "a jump updates the memory");
    });

    it("a steady audio frame schedules nothing; music layers only change with mode or heat", () => {
        const mock = installAudioMock();
        try {
            const audio = createAudioDirector();
            audio.unlock();
            const context = mock.contexts[0];
            const tickState = createInitialState();
            tickState.screen = "playing";
            tickState.running = true;
            const run = (frames) => {
                for (let i = 0; i < frames; i += 1) {
                    context.advance(1 / 60);
                    audio.update(tickState, 1 / 60);
                }
            };
            run(60);
            const settled = context.counts.setTargetAtTime;
            run(120);
            assert.equal(context.counts.setTargetAtTime - settled, 0, "unchanged state: 0 automation calls in 120 frames");
            tickState.wanted.level = 3;
            run(1);
            const heatCalls = context.counts.setTargetAtTime - settled;
            assert.ok(heatCalls > 0 && heatCalls <= 6, `a heat change sets the layers that change (${heatCalls})`);
            run(60);
            assert.equal(context.counts.setTargetAtTime - settled, heatCalls, "and then nothing again");
            assert.equal("analyser" in audio, false, "the unused analyser is gone");
            assert.equal(context.counts.nodes.Analyser, undefined, "no AnalyserNode is created");
        } finally {
            mock.restore();
        }
    });

    it("muted means a suspended context: no scheduling, unlock keeps it suspended, unmute resumes", () => {
        const mock = installAudioMock();
        try {
            const audio = createAudioDirector();
            audio.setMuted(true);
            audio.unlock();
            const context = mock.contexts[0];
            assert.equal(context.state, "suspended", "unlocking while muted leaves the context suspended");
            const tickState = createInitialState();
            tickState.screen = "playing";
            const before = context.counts.setTargetAtTime;
            for (let i = 0; i < 30; i += 1) audio.update(tickState, 1 / 60);
            assert.equal(context.counts.setTargetAtTime, before, "nothing is scheduled while muted");
            // One-shots must not queue on the frozen clock: they would all fire together on unmute.
            const startsBefore = context.counts.starts;
            const nodesBefore = JSON.stringify(context.counts.nodes);
            for (let i = 0; i < 50; i += 1) {
                audio.crash(0.9);
                audio.uiClick();
                audio.uiHover();
                audio.nearMiss();
            }
            assert.equal(context.counts.starts, startsBefore, "no one-shot starts while muted");
            assert.equal(JSON.stringify(context.counts.nodes), nodesBefore, "no one-shot nodes are created while muted");
            audio.unlock();
            assert.equal(context.state, "suspended", "a later user gesture does not wake it");

            context.advance(3);
            audio.setMuted(false);
            assert.equal(context.state, "running");
            assert.ok(Math.abs(audio.musicNextTime - (context.currentTime + 0.1)) < 1e-9, "music restarts 0.1 s ahead");
            const suspends = context.counts.suspend;
            audio.setMuted(false);
            assert.equal(context.counts.suspend, suspends, "an unchanged mute setting does nothing");
            audio.setMuted(true);
            assert.deepEqual([context.state, context.counts.suspend], ["suspended", suspends + 1]);
        } finally {
            mock.restore();
        }
    });
});

// ---------------------------------------------------------------------------------------------------
// Phase 4a: world performance on the existing map: height ladder and merged city chunks (GPU-R1, GPU-R7, GPU-M5).

const heights = await import("../src/world/heights.js");
const cityMeshModule = await import("../src/world/cityMesh.js");
const { createWorld } = await import("../src/world/build.js");
const { createSceneAndCamera, createSharedMaterials } = await import("../src/core/sceneSetup.js");
const { fnv1a } = await import("./lib/headlessRuntime.mjs");
const { SPLAT_Y } = await import("../src/render/splats.js");
const { createEffects } = await import("../src/effects.js");

// The world measured at the end of Phase 3 (a 160 m map of 22 buildings): the world alone drew 399.75 meshes on
// average over the menu orbit poses. Phase 4b's generated 640 m city replaces the old boxes; the menu bound stays.
const PHASE3_WORLD = Object.freeze({ menuDrawables: 399.75 });

/** The far plane the renderer sets every frame (render.js, GPU-R14): fully fogged geometry is culled. */
function applyFarPlane(scene, camera) {
    camera.far = scene.fog.far + 8;
    camera.updateProjectionMatrix();
}

/** A block of the city without alleys, garage or diagonal, with a sidewalk ring. */
function plainBlock(city) {
    return city.blocks.find((block) => block.sidewalk && !block.edge && block.subBlocks.length === 1 && !block.subBlocks[0].garage);
}

/** The world alone in a fresh scene (no cars, effects or sky). */
function buildWorldScene() {
    const { scene, camera } = createSceneAndCamera(16 / 9);
    const world = createWorld(scene, createSharedMaterials());
    scene.updateMatrixWorld(true);
    return { scene, camera, world };
}

function cityMeshes(scene) {
    return scene.getObjectByName("cityMesh").children;
}

/** World-space y of every vertex of `mesh` whose normal points straight up (top faces). */
function upFacingHeights(mesh) {
    const position = mesh.geometry.attributes.position;
    const normal = mesh.geometry.attributes.normal;
    const values = new Set();
    for (let i = 0; i < position.count; i += 1) if (normal.getY(i) > 0.999) values.add(Number(position.getY(i).toFixed(4)));
    return values;
}

describe("height ladder (Phase 4a: GPU-R7, GPU-M5)", () => {
    const { HEIGHTS, OVERLAYS, surfaceHeightAt } = heights;
    const LADDER = ["ground", "road", "block", "sidewalk"];

    it("ground < road < block < sidewalk < lamp pool, with the plan's values", () => {
        assert.deepEqual([HEIGHTS.ground, HEIGHTS.road, HEIGHTS.block, HEIGHTS.sidewalk, HEIGHTS.overlay, HEIGHTS.lampPool], [0, 0.06, 0.1, 0.16, 0.02, 0.2]);
        for (let i = 1; i < LADDER.length; i += 1) assert.ok(HEIGHTS[LADDER[i]] > HEIGHTS[LADDER[i - 1]], `${LADDER[i]} above ${LADDER[i - 1]}`);
        assert.ok(HEIGHTS.lampPool > HEIGHTS.sidewalk);
        assert.equal(SPLAT_Y, HEIGHTS.lampPool, "splats share the lamp pool level");
    });

    it("every overlay lies above its parent and below the next layer", () => {
        for (const [name, { parent, top }] of Object.entries(OVERLAYS)) {
            assert.ok(LADDER.includes(parent), `${name}: known parent`);
            assert.ok(top > HEIGHTS[parent] + 1e-6, `${name} (${top}) above ${parent} (${HEIGHTS[parent]})`);
            const next = LADDER[LADDER.indexOf(parent) + 1];
            if (next) assert.ok(top < HEIGHTS[next], `${name} stays below ${next}`);
            if (name !== "lampPool") assert.ok(top - HEIGHTS[parent] <= HEIGHTS.overlay + 1e-9, `${name}: at most one overlay step`);
        }
        assert.ok(OVERLAYS.puddle.top < OVERLAYS.roadMarking.top, "puddles under the markings");
        assert.ok(OVERLAYS.pond.top < OVERLAYS.parkPath.top, "a path crossing a pond lies on top of it");
        assert.ok(OVERLAYS.parkLake.top >= HEIGHTS.block + HEIGHTS.overlay * 0.25 && OVERLAYS.parkLake.top < OVERLAYS.pond.top, "the lake lies on the lawn, under the ponds and paths");
    });

    it("the open harbour water stays outside the quay edge: no lamp or prop stands in it", () => {
        const { world } = buildWorldScene();
        const { HARBOR, harborWaterAt } = heights;
        const city = world.city;
        assert.equal(HARBOR.quayEdge, cityGen.QUAY_EDGE);
        assert.ok(HARBOR.quayEdge < Math.min(...CONFIG.map.streets) - 8.8 - 0.75, "the quay edge lies past the outer lamps");
        const ship = city.landmarks.find((landmark) => landmark.kind === "ship");
        assert.equal(harborWaterAt(ship.x, ship.z), true, "the moored ship floats");
        for (const water of city.water.filter((entry) => entry.kind === "sea")) {
            assert.equal(harborWaterAt((water.minX + water.maxX) / 2, (water.minZ + water.maxZ) / 2), true, "open sea west of the docks");
            assert.equal(cityGen.districtIdAt((water.minX + water.maxX) / 2, (water.minZ + water.maxZ) / 2), "docks", "only the docks have sea");
        }
        const dockBlock = city.blocks.find((block) => block.kind === "dock");
        assert.equal(harborWaterAt(dockBlock.cx, dockBlock.cz), false, "a dock block is land");
        assert.equal(harborWaterAt(200, 200), false, "no sea outside the docks");
        for (const obstacle of world.obstacles) {
            const r = obstacle.radius ?? 0;
            const wet = harborWaterAt(obstacle.x - r, obstacle.z) || harborWaterAt(obstacle.x, obstacle.z - r) || harborWaterAt(obstacle.x, obstacle.z);
            assert.ok(!wet, `${obstacle.type} at (${obstacle.x.toFixed(1)}, ${obstacle.z.toFixed(1)}) stands on land`);
        }
        const lampPools = world.lamps.filter((lamp) => harborWaterAt(lamp.x, lamp.z));
        assert.equal(lampPools.length, 0, "no lamp pool splat lands on the water");
    });

    it("the park lake lies inside its park block, on the lawn, clear of every tree, bench, fence and lamp", () => {
        const { world } = buildWorldScene();
        const lake = world.city.lakes[0];
        assert.ok(lake, "Hillside Park has a lake");
        const block = world.city.blocks.find((entry) => lake.x > entry.minX && lake.x < entry.maxX && lake.z > entry.minZ && lake.z < entry.maxZ);
        const rx = lake.radius;
        const rz = lake.radius * lake.scaleZ;
        assert.equal(block.district, "hillside");
        assert.ok(lake.x - rx >= block.minX && lake.x + rx <= block.maxX, "inside the block (x)");
        assert.ok(lake.z - rz >= block.minZ && lake.z + rz <= block.maxZ, "inside the block (z)");
        assert.equal(heights.surfaceHeightAt(lake.x, lake.z), HEIGHTS.block, "on the lawn");
        for (const obstacle of world.obstacles) {
            const r = (obstacle.radius ?? 0) * 0.5;
            const dx = (obstacle.x - lake.x) / (rx + r);
            const dz = (obstacle.z - lake.z) / (rz + r);
            assert.ok(dx * dx + dz * dz > 1, `${obstacle.type} at (${obstacle.x.toFixed(1)}, ${obstacle.z.toFixed(1)}) is not in the lake`);
        }
    });

    it("props, trees and benches stand on the surface they are placed on (no floating above the lower blocks)", () => {
        const { scene } = buildWorldScene();
        const batches = propBatches(scene);
        const matrix = new THREE_LIB.Matrix4();
        const bottoms = (part, halfHeight) => {
            const out = [];
            for (const mesh of batches.filter((entry) => entry.userData.propPart === part)) {
                for (let i = 0; i < mesh.count; i += 1) {
                    mesh.getMatrixAt(i, matrix);
                    const e = matrix.elements;
                    const sy = Math.hypot(e[4], e[5], e[6]);
                    out.push({ x: e[12], z: e[14], bottom: e[13] - halfHeight * sy });
                }
            }
            return out;
        };
        // Part origin to the part's lowest point (m, before the instance's y scale).
        const checks = [["trunk", 1.1], ["bench", 0.05], ["dumpster", 0.44], ["beaconCone", 0.41], ["fencePost", 0.6], ["lampPole", 2.25]];
        for (const [part, below] of checks) {
            const list = bottoms(part, below);
            assert.ok(list.length > 0, `${part} instances`);
            for (const entry of list) {
                const surface = heights.surfaceHeightAt(entry.x, entry.z);
                assert.ok(Math.abs(entry.bottom - surface) < 0.03, `${part} at (${entry.x.toFixed(1)}, ${entry.z.toFixed(1)}): bottom ${entry.bottom.toFixed(3)} on surface ${surface}`);
            }
        }
    });

    it("surfaceHeightAt: road, block, sidewalk ring (not in the park) and ground", () => {
        const city = cityGen.getCity(cityGen.CITY_SEED, POIS);
        assert.equal(surfaceHeightAt(75, 10), HEIGHTS.road, "on a vertical road");
        assert.equal(surfaceHeightAt(-40, -75 + 4.9), HEIGHTS.road, "on a horizontal avenue, at its edge");
        assert.equal(surfaceHeightAt(-75, 75), HEIGHTS.road, "in a crossing");
        assert.equal(surfaceHeightAt(0, 120), HEIGHTS.road, "on a boulevard");
        const built = plainBlock(city);
        assert.equal(surfaceHeightAt(built.maxX - 0.5, built.cz), HEIGHTS.sidewalk, "sidewalk ring, east edge");
        assert.equal(surfaceHeightAt(built.cx, built.minZ + 0.3), HEIGHTS.sidewalk, "sidewalk ring, north edge");
        assert.equal(surfaceHeightAt(built.maxX - cityGen.SIDEWALK_WIDTH - 0.3, built.minZ + 12), HEIGHTS.block, "just inside the ring");
        const park = city.blocks.find((block) => block.kind === "park");
        assert.equal(surfaceHeightAt(park.maxX - 0.5, park.cz + 3), HEIGHTS.block, "park blocks have no sidewalk");
        assert.equal(surfaceHeightAt(cityGen.CITY_HALF + cityGen.CITY_EDGE + 10, 0), HEIGHTS.ground, "beyond the city");
        // The diagonal is raised half an overlay step over the blocks it crosses.
        assert.equal(surfaceHeightAt(30, -30), OVERLAYS.raisedRoad.top, "on the diagonal inside a block");
        assert.equal(heights.roadSurfaceAt(30, -30), true);
    });

    it("the built world puts every flat top on the ladder: water, paths, stripes and markings are visible", () => {
        const { scene } = buildWorldScene();
        const meshes = cityMeshes(scene);
        const flatTops = new Set();
        const waterTops = new Set();
        const asphaltTops = new Set();
        for (const mesh of meshes) {
            const name = mesh.material.name;
            const tops = upFacingHeights(mesh);
            if (name === "city:water") tops.forEach((y) => waterTops.add(y));
            else if (mesh.userData.cityBucket.key === "asphalt") tops.forEach((y) => asphaltTops.add(y));
            else if (mesh.userData.cityBucket.key === "flat") tops.forEach((y) => { if (y < HEIGHTS.lampPool) flatTops.add(y); });
        }
        assert.deepEqual([...asphaltTops].sort(), [HEIGHTS.road, OVERLAYS.raisedRoad.top], "asphalt at the road height, the diagonal raised over the blocks (crossings do not overlap)");
        const round4 = (y) => Number(y.toFixed(4));
        assert.deepEqual([...waterTops].sort(), [OVERLAYS.harborWater.top, OVERLAYS.parkLake.top, OVERLAYS.pond.top, OVERLAYS.dockWater.top].map(round4).sort(), "harbour, park lake, ponds and dock basins");
        for (const y of [HEIGHTS.ground, HEIGHTS.block, HEIGHTS.sidewalk, OVERLAYS.roadMarking.top, OVERLAYS.parkPath.top, OVERLAYS.hazardStripe.top]) {
            assert.ok(flatTops.has(Number(y.toFixed(4))), `a flat top at ${y}`);
        }
        const allowed = new Set([HEIGHTS.ground, HEIGHTS.block, HEIGHTS.sidewalk, OVERLAYS.roadMarking.top, OVERLAYS.crosswalk.top, OVERLAYS.parkPath.top, OVERLAYS.hazardStripe.top, OVERLAYS.raisedMarking.top, OVERLAYS.garageFloor.top].map((y) => Number(y.toFixed(4))));
        for (const y of flatTops) assert.ok(allowed.has(y), `flat top ${y} is a ladder or overlay height`);
        // Lamp pools are splats (world/props.js) at the lamp pool level, above the sidewalks: no pool meshes left.
        scene.traverse((object) => {
            assert.ok(!(object.isMesh && object.material?.blending === THREE_LIB.AdditiveBlending && object.geometry.parameters?.width === 10), "no lamp pool mesh");
        });
        assert.equal(SPLAT_Y, OVERLAYS.lampPool.top);
    });

    it("skid marks follow the surface they are laid on (GPU-M5)", () => {
        const scene = new THREE_LIB.Scene();
        const effects = createEffects(scene);
        const skids = scene.children.find((object) => object.isInstancedMesh && object.geometry.parameters?.height === 0.018);
        assert.ok(skids, "the skid layer exists");
        // A road, a block interior and a sidewalk ring of the generated city.
        const block = plainBlock(cityGen.getCity(cityGen.CITY_SEED, POIS));
        const spots = [[75, 10], [block.cx, block.cz], [block.minX + 0.6, block.cz]];
        spots.forEach(([x, z], index) => effects.addSkid(x, z, 0, 0.8, 0.3, {}));
        const surfaces = new Set();
        for (let slot = 0; slot < spots.length * 2; slot += 1) {
            const e = skids.instanceMatrix.array;
            const surface = heights.surfaceHeightAt(e[slot * 16 + 12], e[slot * 16 + 14]);
            surfaces.add(surface);
            const y = e[slot * 16 + 13];
            assert.ok(y - 0.009 > surface + HEIGHTS.overlay, `mark ${slot} at ${y.toFixed(3)} clears the overlays on ${surface}`);
        }
        for (const level of [HEIGHTS.road, HEIGHTS.block, HEIGHTS.sidewalk]) assert.ok(surfaces.has(level), `a mark on the ${level} m layer`);
    });
});

describe("city mesh (Phase 4a: GPU-R1)", () => {
    const { CHUNK_SIZE, createCityMeshBuilder, enableVertexSurface, toLambert } = cityMeshModule;

    it("the static world drops from ~300 meshes to a few chunk meshes; the world's menu draws fall sharply", async () => {
        const { BENCH_SCENE_SETUP, placeMenuCamera } = await import("../src/core/bench.js");
        const { scene, camera, world } = buildWorldScene();
        const stats = world.cityMesh.stats;
        console.log(`city mesh: ${JSON.stringify(stats)}`);
        assert.ok(stats.sourceMeshes >= 250, `merged ${stats.sourceMeshes} static meshes`);
        // The 640 m city plus its edge strip: 10 x 10 chunks of 80 m.
        const span = Math.ceil((cityGen.CITY_HALF + cityGen.CITY_EDGE) / CHUNK_SIZE) * 2;
        assert.ok(stats.chunks > 4 && stats.chunks <= span * span, `${stats.chunks} chunks of 80 m over the map`);
        assert.ok(stats.drawables <= stats.chunks * 9, `${stats.drawables} chunk meshes (at most 9 buckets per chunk)`);
        assert.ok(stats.drawables <= stats.sourceMeshes * 0.25, "at least 75 % fewer static draws");
        applyFarPlane(scene, camera);
        const counts = BENCH_SCENE_SETUP.menu.poses.map((pose) => {
            placeMenuCamera(camera, pose.orbit);
            return renderModule.countDrawables(scene, camera);
        });
        const mean = counts.reduce((sum, value) => sum + value, 0) / counts.length;
        console.log(`world-only menu drawables: mean ${mean} (Phase 3: ${PHASE3_WORLD.menuDrawables}) ${JSON.stringify(counts)}`);
        assert.ok(mean <= PHASE3_WORLD.menuDrawables * 0.6, `world draws ${mean} at least 40 % under Phase 3`);
    });

    it("collision boxes come from the generated city: one padded box per building, the same on every build", () => {
        const { world } = buildWorldScene();
        const round = (value) => Number(value.toFixed(4));
        const boxes = world.buildings.map((b) => [b.x, b.z, b.hw, b.hd, b.h].map(round));
        assert.equal(world.buildings.length, world.city.buildings.length, "every generated building collides");
        for (const [index, record] of world.city.buildings.entries()) {
            const box = world.buildings[index];
            assert.ok(Math.abs(box.x - record.x) < 1e-6 && Math.abs(box.z - record.z) < 1e-6, `${record.kind} ${index}: at its record`);
            assert.ok(box.hw >= record.w / 2 && box.hw <= record.w / 2 + 0.5, `${record.kind} ${index}: padded at most 0.5 m`);
        }
        const again = buildWorldScene().world;
        assert.deepEqual(again.buildings.map((b) => [b.x, b.z, b.hw, b.hd, b.h].map(round)), boxes, "rebuilding gives the same boxes");
        assert.equal(again.obstacles.length, world.obstacles.length);
    });

    it("chunk meshes are frozen, one material per bucket, and cull per chunk", () => {
        const { scene, camera } = buildWorldScene();
        const meshes = cityMeshes(scene);
        const materials = new Map();
        for (const mesh of meshes) {
            assert.equal(mesh.matrixAutoUpdate, false, `${mesh.name} is static`);
            assert.ok(mesh.matrix.equals(new THREE_LIB.Matrix4()), "geometry is baked in world space");
            assert.equal(mesh.frustumCulled, true);
            const sphere = mesh.geometry.boundingSphere;
            assert.ok(sphere && sphere.radius < CHUNK_SIZE, `${mesh.name}: bounded (${sphere.radius.toFixed(1)} m)`);
            const [cx, cz] = mesh.userData.cityChunk;
            assert.equal(cityMeshModule.chunkIndex(sphere.center.x), cx, `${mesh.name}: centred in its chunk (x)`);
            assert.equal(cityMeshModule.chunkIndex(sphere.center.z), cz, `${mesh.name}: centred in its chunk (z)`);
            const key = mesh.userData.cityBucket.key;
            if (materials.has(key)) assert.equal(mesh.material, materials.get(key), `${key}: one shared material`);
            materials.set(key, mesh.material);
        }
        for (const key of ["flat", "solid", "asphalt", "facade", "roof"]) assert.ok(materials.has(key), `bucket ${key}`);
        // Gameplay view in Neon Core, facing south-east: the docks chunk (-4,-4) is culled.
        camera.far = scene.fog.far + 8;
        camera.position.set(52, 24, 39.2);
        camera.lookAt(52, 0, 52);
        camera.updateProjectionMatrix();
        camera.updateMatrixWorld();
        const frustum = new THREE_LIB.Frustum().setFromProjectionMatrix(new THREE_LIB.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
        const visible = meshes.filter((mesh) => frustum.intersectsObject(mesh));
        assert.ok(visible.length < meshes.length, `${visible.length}/${meshes.length} chunk meshes in view`);
        assert.ok(visible.every((mesh) => mesh.userData.cityChunk.join(",") !== "-4,-4"), "the far chunk is not drawn");
        assert.ok(visible.length <= 9 * 9, `${visible.length} chunk meshes in the gameplay view`);
    });

    it("windows, neon and emissive parts keep their glow (vertex colour and per-vertex emissive)", () => {
        const { scene, world } = buildWorldScene();
        const meshes = cityMeshes(scene);
        const windows = meshes.filter((mesh) => mesh.material.name === "city:windows");
        const neon = meshes.filter((mesh) => mesh.material.name === "city:neon");
        assert.ok(windows.length > 0 && neon.length > 0, "window and neon buckets");
        assert.ok(windows.every((mesh) => mesh.material.isMeshBasicMaterial && mesh.material.vertexColors));
        const maxOf = (attribute) => Math.max(...attribute.array);
        assert.ok(maxOf(windows[0].geometry.attributes.color) >= 0.5, "lit windows keep their colour");
        world.updateVisuals(0, 1, 0);
        assert.equal(windows[0].material.color.r, 2.4, "night raises the window level for bloom");
        assert.ok(Math.abs(neon[0].material.color.r - 1.58) < 1e-9, "neon level at night");
        const emissive = meshes.filter((mesh) => mesh.geometry.attributes.aEmissive).map((mesh) => maxOf(mesh.geometry.attributes.aEmissive));
        assert.ok(Math.max(...emissive) >= 1, "the landmark crown and the POI beacons glow per vertex");
    });

    it("per-vertex surface and emissive are injected into the r170 standard and lambert shaders", () => {
        const standard = enableVertexSurface(new THREE_LIB.MeshStandardMaterial());
        const shader = { vertexShader: THREE_LIB.ShaderLib.standard.vertexShader, fragmentShader: THREE_LIB.ShaderLib.standard.fragmentShader };
        standard.onBeforeCompile(shader);
        assert.ok(shader.vertexShader.includes("attribute vec2 aSurface") && shader.vertexShader.includes("vCityEmissive = aEmissive"));
        assert.ok(shader.fragmentShader.includes("totalEmissiveRadiance += vCityEmissive"));
        assert.ok(shader.fragmentShader.includes("roughnessFactor = vCitySurface.x") && shader.fragmentShader.includes("metalnessFactor = vCitySurface.y"));
        const lambert = toLambert(standard);
        assert.ok(lambert.isMeshLambertMaterial && lambert.vertexColors);
        const lambertShader = { vertexShader: THREE_LIB.ShaderLib.lambert.vertexShader, fragmentShader: THREE_LIB.ShaderLib.lambert.fragmentShader };
        lambert.onBeforeCompile(lambertShader);
        assert.ok(lambertShader.fragmentShader.includes("totalEmissiveRadiance += vCityEmissive"));
        assert.ok(!lambertShader.vertexShader.includes("aSurface"), "lambert has no roughness/metalness");
        assert.notEqual(standard.customProgramCacheKey(), lambert.customProgramCacheKey());
    });

    it("the tier's worldMaterial puts the chunks on Lambert (mobile) and back on standard", () => {
        const { scene } = buildWorldScene();
        const meshes = cityMeshes(scene);
        const named = meshes.filter((mesh) => ["flat", "solid", "asphalt", "facade", "roof"].includes(mesh.userData.cityBucket.key));
        const before = new Map(named.map((mesh) => [mesh, mesh.material]));
        renderModule.applyTierToScene(scene, quality.QUALITY_LEVELS.mobile);
        assert.ok(named.every((mesh) => mesh.material.isMeshLambertMaterial), "mobile: Lambert in the chunks");
        const flats = named.filter((mesh) => mesh.userData.cityBucket.key === "flat");
        assert.ok(flats.every((mesh) => mesh.material === flats[0].material), "one Lambert material per bucket");
        assert.equal(flats[0].material.map, null);
        assert.equal(named.find((mesh) => mesh.userData.cityBucket.key === "facade").material.map, before.get(named.find((mesh) => mesh.userData.cityBucket.key === "facade")).map, "the facade keeps its texture");
        renderModule.applyTierToScene(scene, quality.QUALITY_LEVELS.high);
        assert.ok(named.every((mesh) => mesh.material === before.get(mesh)), "high: the standard material again");
    });

    it("low puts the chunks on a reduced MeshStandard twin: shared per bucket, no bump or env map, constant surface", () => {
        const { scene, world } = buildWorldScene();
        const meshes = cityMeshes(scene);
        const before = new Map(meshes.map((mesh) => [mesh, mesh.material]));
        renderModule.applyTierToScene(scene, quality.QUALITY_LEVELS.low);
        const byBucket = new Map();
        for (const mesh of meshes) {
            const source = before.get(mesh);
            if (!source.isMeshStandardMaterial) {
                assert.equal(mesh.material, source, `${mesh.name}: unlit buckets keep their material`);
                continue;
            }
            assert.ok(mesh.material.isMeshStandardMaterial, `${mesh.name}: still MeshStandard on low`);
            assert.notEqual(mesh.material, source, `${mesh.name}: a distinct reduced twin`);
            assert.equal(mesh.material.bumpMap, null, "no bump map");
            assert.equal(mesh.material.envMap, null, "no env map");
            assert.equal(mesh.material.map, source.map, "the texture stays");
            assert.ok(mesh.material.userData.shared, "shared: never disposed with a chunk");
            const key = mesh.userData.cityBucket.key;
            if (byBucket.has(key)) assert.equal(mesh.material, byBucket.get(key), `${key}: one reduced material per bucket`);
            byBucket.set(key, mesh.material);
        }
        const water = meshes.find((mesh) => before.get(mesh).name === "city:water");
        assert.ok(before.get(water).bumpMap, "the standard water has its bump map");
        // Per-vertex surface buckets: constant roughness/metalness instead of the aSurface chunk.
        const flat = byBucket.get("flat");
        const shader = { vertexShader: THREE_LIB.ShaderLib.standard.vertexShader, fragmentShader: THREE_LIB.ShaderLib.standard.fragmentShader };
        flat.onBeforeCompile(shader);
        assert.ok(!shader.vertexShader.includes("aSurface") && shader.fragmentShader.includes("totalEmissiveRadiance += vCityEmissive"), "emissive per vertex, no surface chunk");
        assert.deepEqual([flat.roughness, flat.metalness], [cityMeshModule.REDUCED_SURFACE.roughness, cityMeshModule.REDUCED_SURFACE.metalness]);
        assert.notEqual(flat.customProgramCacheKey(), before.get(meshes.find((mesh) => mesh.userData.cityBucket.key === "flat")).customProgramCacheKey());
        // Other buckets follow their source: the wet asphalt (updateVisuals) reaches the twin too.
        world.updateVisuals(0, 1, 1);
        const asphalt = byBucket.get("asphalt");
        const source = before.get(meshes.find((mesh) => mesh.userData.cityBucket.key === "asphalt"));
        assert.equal(asphalt.roughness, source.roughness);
        assert.ok(Math.abs(asphalt.roughness - 0.3) < 1e-9, "wet roughness");
        assert.equal(asphalt.color, source.color, "one colour object");
        renderModule.applyTierToScene(scene, quality.QUALITY_LEVELS.mobile);
        assert.ok(meshes.every((mesh) => !mesh.material.name.endsWith(":reduced")), "mobile: Lambert, not the reduced twin");
        renderModule.applyTierToScene(scene, quality.QUALITY_LEVELS.low);
        assert.equal(byBucket.get("flat"), meshes.find((mesh) => mesh.userData.cityBucket.key === "flat").material, "built once, reused");
    });

    it("builder: boxes split at chunk borders, groups bake their transforms, transparent parts stay single meshes", () => {
        const flat = enableVertexSurface(new THREE_LIB.MeshStandardMaterial({ name: "t:flat" }));
        const solid = enableVertexSurface(new THREE_LIB.MeshStandardMaterial({ name: "t:solid" }));
        const builder = createCityMeshBuilder({ buckets: { flat: { material: flat }, solid: { material: solid, cast: true } } });
        builder.addBox("flat", -10, 10, -5, 5, 0, 0.1, { color: new THREE_LIB.Color(1, 0, 0), roughness: 0.3, metalness: 0.7 });
        const group = new THREE_LIB.Group();
        const box = new THREE_LIB.Mesh(new THREE_LIB.BoxGeometry(1, 1, 1), new THREE_LIB.MeshStandardMaterial({ emissive: "#ffffff", emissiveIntensity: 0.5 }));
        box.castShadow = true;
        box.position.set(0, 2, 0);
        group.add(box);
        const glass = new THREE_LIB.Mesh(new THREE_LIB.BoxGeometry(1, 1, 1), new THREE_LIB.MeshStandardMaterial({ transparent: true, opacity: 0.5 }));
        group.add(glass);
        group.position.set(50, 0, 50);
        builder.addObject(group);
        const scene = new THREE_LIB.Scene();
        const { meshes, kept, stats } = builder.build(scene);
        assert.equal(stats.sourceMeshes, 3);
        assert.deepEqual(meshes.map((mesh) => mesh.name).sort(), ["city:flat:-1,-1", "city:flat:-1,0", "city:flat:0,-1", "city:flat:0,0", "city:solid:0,0"], "the box is cut at x = 0 and z = 0");
        assert.equal(kept.length, 1, "the transparent pane is not merged");
        assert.equal(kept[0].parent, scene);
        kept[0].updateMatrixWorld();
        assert.ok(Math.abs(kept[0].matrixWorld.elements[12] - 50) < 1e-9, "a kept mesh keeps its world transform");
        const solidMesh = meshes.find((mesh) => mesh.name.startsWith("city:solid"));
        assert.equal(solidMesh.castShadow, true);
        solidMesh.geometry.computeBoundingBox();
        assert.ok(Math.abs(solidMesh.geometry.boundingBox.min.y - 1.5) < 1e-9 && Math.abs(solidMesh.geometry.boundingBox.min.x - 49.5) < 1e-9, "the group transform is baked");
        assert.equal(solidMesh.geometry.attributes.aEmissive.array[0], 0.5);
        const flatMesh = meshes.find((mesh) => mesh.name === "city:flat:-1,-1");
        assert.deepEqual([...flatMesh.geometry.attributes.aSurface.array.slice(0, 2)].map((v) => Number(v.toFixed(5))), [0.3, 0.7]);
        assert.equal(flatMesh.geometry.attributes.color.array[0], 1);
        assert.equal(flatMesh.castShadow, false);
    });
});

// ---------------------------------------------------------------------------------------------------
// Phase 4a: props as instanced parts, pickups per type, container stacks as oriented boxes (GPU-R10, GPU-R15,
// PERF-R13, BUG-RESET1, DRIVE-7).

const propsModule = await import("../src/world/props.js");
const { circleObbPush, createObb, pushOutObbs } = await import("../src/world/collision.js");
const { obstaclesNear } = await import("../src/world/collision.js");
const { coverAt, pushOutBuildings, seesIntoCover } = await import("../src/world/spatial.js");

// The Phase 3 end state these tests compare against: the full-game menu orbit drew 560.4 meshes (headless, high,
// docs/perf-baseline.md); the 117 props that are not container stacks had this hash of (x, z, radius, type,
// destructible); 9 container stacks were circles in world.obstacles.
// Phase 3 full-game menu draws (the props, containers and collision data were pinned until Phase 4b's new city).
const PHASE3_PROPS = Object.freeze({ menuDrawables: 560.4 });

function propBatches(scene) {
    return scene.getObjectByName("props").children;
}

/**
 * Whether a car circle at a prop's centre hits that prop: it is in the grid there and not destroyed (the test
 * obstacleAt and propContact make, without stopping at the first prop found).
 */
function collidesAt(world, obstacle) {
    return obstaclesNear(world, obstacle.x, obstacle.z).some((entry) => entry === obstacle && !entry.destroyed);
}

describe("props (Phase 4a: world/props.js, GPU-R10, GPU-R15, BUG-RESET1)", () => {
    it("every prop part is one InstancedMesh per chunk (or one for few instances): frozen, bounded, culled", () => {
        const { scene, world } = buildWorldScene();
        const batches = propBatches(scene);
        const cells = new Map();
        for (const mesh of batches) {
            const key = mesh.name.split(":").slice(1).join(":");
            assert.ok(!cells.has(key), `${key}: one batch per part and chunk`);
            cells.set(key, mesh);
        }
        const parts = new Set(batches.map((mesh) => mesh.userData.propPart));
        assert.ok(batches.length > 0 && batches.length <= parts.size * world.cityMesh.stats.chunks, `${batches.length} prop batches`);
        for (const mesh of batches) {
            assert.ok(mesh.isInstancedMesh, `${mesh.name} is instanced`);
            assert.equal(mesh.matrixAutoUpdate, false);
            assert.equal(mesh.frustumCulled, true);
            assert.ok(mesh.boundingSphere && mesh.boundingSphere.radius > 0, `${mesh.name}: bounding sphere`);
            const [, part, cell] = mesh.name.split(":");
            if (cell !== "all") {
                const [cx, cz] = cell.split(",").map(Number);
                const sphere = mesh.boundingSphere;
                assert.ok(sphere.radius < cityMeshModule.CHUNK_SIZE, `${mesh.name}: chunk sized`);
                assert.equal(cityMeshModule.chunkIndex(sphere.center.x), cx, `${part}: centred in its chunk`);
                assert.equal(cityMeshModule.chunkIndex(sphere.center.z), cz);
            }
        }
        // Lamps: one pole and one bulb per lamp, a pole batch per chunk with lamps; no pool meshes; nothing of a prop
        // is a plain Mesh any more.
        const instancesOf = (part) => batches.filter((mesh) => mesh.userData.propPart === part).reduce((sum, mesh) => sum + mesh.count, 0);
        const lampCount = world.city.props.filter((prop) => prop.type === "lamp").length;
        assert.ok(lampCount > 150, `${lampCount} street lamps`);
        assert.equal(world.lamps.length, lampCount);
        assert.equal(instancesOf("lampPole"), lampCount);
        assert.equal(instancesOf("lampBulb"), lampCount);
        const lampChunks = new Set(world.lamps.map((lamp) => `${cityMeshModule.chunkIndex(lamp.x)},${cityMeshModule.chunkIndex(lamp.z)}`));
        assert.equal(batches.filter((mesh) => mesh.userData.propPart === "lampPole").length, lampChunks.size, "one pole batch per chunk");
        let plain = 0;
        scene.traverse((object) => { if (object.isMesh && !object.isInstancedMesh && !object.parent?.name?.startsWith("city")) plain += 1; });
        assert.ok(plain <= 6, `${plain} single meshes outside the city mesh and the props (POI markers aside)`);
        // Every destructible prop owns its instances; every handle points into a batch.
        for (const obstacle of world.obstacles.filter((entry) => entry.destructible)) {
            assert.ok(obstacle.instances?.length > 0, `${obstacle.type} has instances`);
            for (const handle of obstacle.instances) assert.ok(batches.includes(handle.mesh) && handle.index >= 0 && handle.index < handle.mesh.count);
        }
        // Shared resources (GPU-R15): disposing one prop's resources cannot hit the others.
        for (const mesh of batches) assert.ok(mesh.material.userData.shared && mesh.geometry.userData.shared, `${mesh.name}: shared`);
    });

    it("thin parts are small casters: they cast on high, not on low or mobile (GPU-R10)", () => {
        const { scene } = buildWorldScene();
        const batches = propBatches(scene);
        const small = batches.filter((mesh) => mesh.userData.smallCaster);
        const parts = new Set(small.map((mesh) => mesh.userData.propPart));
        for (const part of ["lampPole", "signPost", "fencePost", "fenceRail", "beaconCone", "antenna", "bollard", "bench", "trunk"]) assert.ok(parts.has(part), `${part} is a small caster`);
        renderModule.applyTierToScene(scene, quality.QUALITY_LEVELS.low);
        assert.ok(small.every((mesh) => !mesh.castShadow), "low: no small casters");
        renderModule.applyTierToScene(scene, quality.QUALITY_LEVELS.mobile);
        assert.ok(small.every((mesh) => !mesh.castShadow), "mobile: no small casters");
        renderModule.applyTierToScene(scene, quality.QUALITY_LEVELS.high);
        assert.ok(small.every((mesh) => mesh.castShadow), "high: small casters cast");
        const large = batches.filter((mesh) => mesh.userData.propCaster);
        const largeParts = new Set(large.map((mesh) => mesh.userData.propPart));
        for (const part of ["dumpster", "crate", "crownSphere", "crownCone"]) assert.ok(largeParts.has(part), `${part} is a prop caster`);
        assert.ok(large.every((mesh) => mesh.castShadow), "high: large props (crowns, crates, dumpsters) cast");
        // The budget's low-tier casters are the city chunks and the player: no prop batch casts on low or mobile.
        for (const tier of ["low", "mobile"]) {
            renderModule.applyTierToScene(scene, quality.QUALITY_LEVELS[tier]);
            assert.ok(batches.every((mesh) => !mesh.castShadow), `${tier}: no prop batch casts`);
        }
    });

    it("builder: hide scales an instance to 0 around its position, show and restoreAll bring the matrix back", () => {
        const builder = propsModule.createPropBuilder({ chunkMin: 2 });
        builder.definePart("box", { geometry: new THREE_LIB.BoxGeometry(1, 1, 1), material: new THREE_LIB.MeshBasicMaterial() });
        const frame = propsModule.propFrame(10, -10, Math.PI / 2);
        const a = builder.add("box", propsModule.partMatrix(frame, { x: 1, y: 0.5 }));
        const b = builder.add("box", propsModule.partMatrix(null, { x: -10, y: 0.5, z: 10 }));
        const scene = new THREE_LIB.Scene();
        const built = builder.build(scene);
        assert.equal(built.batches.length, 2, "two chunks");
        const e = a.mesh.instanceMatrix.array;
        const o = a.index * 16;
        // rotation.y = 90 deg turns local +x onto world -z.
        assert.ok(Math.abs(e[o + 12] - 10) < 1e-6 && Math.abs(e[o + 14] + 11) < 1e-6, "the frame turns and moves the part");
        const before = Array.from(e.slice(o, o + 16));
        built.hide([a]);
        assert.ok(built.isHidden(a) && !built.isHidden(b));
        assert.deepEqual(Array.from(e.slice(o + 12, o + 16)), before.slice(12), "the position stays");
        built.show([a]);
        assert.deepEqual(Array.from(e.slice(o, o + 16)), before);
        built.hide([a, b]);
        built.restoreAll();
        assert.ok(!built.isHidden(a) && !built.isHidden(b));
    });

    it("destroyed props stand again after reset() and collide again (BUG-RESET1); the lamp pool goes and comes back", () =>
        withGame((game) => {
            const { world } = game;
            const { splats } = game.runtime;
            // Lamp pools within reach of the drawn player (their own splat budget group).
            const poolsInReach = () => {
                const pose = game.state.renderPose;
                return world.lamps.filter((entry) => !entry.destroyed && Math.hypot(entry.x - pose.x, entry.z - pose.z) <= LAMP_POOL.radius).length;
            };
            const first = breakLamp(game);
            const lamp = first.lamp;
            assert.equal(lamp.destroyed, true);
            assert.ok(world.obstacles.includes(lamp), "the lamp keeps its slot in world.obstacles and the grid");
            assert.ok(lamp.instances.every((handle) => world.props.isHidden(handle)), "pole and bulb scaled to 0");
            assert.ok(!collidesAt(world, lamp), "a destroyed prop does not collide");
            game.runtime.entities.police.length = 0;
            game.step(1, idle());
            const pose = game.state.renderPose;
            assert.ok(Math.hypot(lamp.x - pose.x, lamp.z - pose.z) < LAMP_POOL.radius, "the broken lamp is within reach");
            assert.equal(splats.groupCount("lamp"), poolsInReach(), "every standing lamp in reach has its pool, the broken one not");
            // More destroyed props of every kind (the same path destroyObstacle takes).
            const others = world.obstacles.filter((entry) => entry.destructible && !entry.destroyed);
            for (const obstacle of others.filter((_, index) => index % 3 === 0)) {
                obstacle.destroyed = true;
                world.hideObstacle(obstacle);
            }
            const destroyed = world.obstacles.filter((entry) => entry.destroyed);
            assert.ok(destroyed.length > 10 && new Set(destroyed.map((entry) => entry.type)).size >= 4, `${destroyed.length} destroyed props`);

            game.runtime.reset();
            assert.equal(world.obstacles.filter((entry) => entry.destroyed).length, 0, "nothing stays destroyed");
            for (const obstacle of destroyed) {
                assert.ok(obstacle.instances.every((handle) => !world.props.isHidden(handle)), `${obstacle.type} visible again`);
                assert.ok(collidesAt(world, obstacle), `${obstacle.type} at (${obstacle.x.toFixed(1)}, ${obstacle.z.toFixed(1)}) collides again`);
            }
            for (const mesh of world.props.batches) assert.ok(mesh.instanceMatrix.array.every((value, i) => value === mesh.userData.baseMatrices[i]), `${mesh.name}: original matrices`);
            game.runtime.placePlayer(lamp.x + 3, lamp.z + 3, 0);
            game.runtime.entities.police.length = 0;
            game.step(1, idle());
            assert.equal(splats.groupCount("lamp"), poolsInReach(), "every lamp pool is back");
            assert.ok(world.lamps.every((entry) => !entry.destroyed));
            const second = breakLamp(game);
            assert.ok(second.lamp === lamp, "the same lamp stands and breaks again");
        }));

    it("graffiti tags draw through one InstancedMesh per district; collecting scales the instance to 0 (GPU-R1)", () =>
        withGame((game) => {
            const tags = game.world.tags;
            const batches = [];
            game.scene.traverse((object) => { if (object.isMesh && object.name.startsWith("tags:")) batches.push(object); });
            assert.equal(batches.length, DISTRICTS.length, "one batch per district");
            assert.ok(batches.every((mesh) => mesh.isInstancedMesh && mesh.frustumCulled && mesh.boundingSphere), "instanced and culled per district");
            assert.equal(batches.reduce((sum, mesh) => sum + mesh.count, 0), tags.length);
            assert.ok(tags.every((tag) => !tag.mesh && batches.includes(tag.handle.mesh)), "a tag is a handle, not a mesh");
            const scaleOf = (tag) => {
                const matrix = new THREE_LIB.Matrix4();
                tag.handle.mesh.getMatrixAt(tag.handle.index, matrix);
                return { scale: Math.hypot(matrix.elements[0], matrix.elements[1], matrix.elements[2]), x: matrix.elements[12], y: matrix.elements[13], z: matrix.elements[14] };
            };
            const tag = tags.find((entry) => !entry.collected && !entry.roof) ?? tags.find((entry) => !entry.collected);
            const before = scaleOf(tag);
            assert.ok(Math.abs(before.scale - 1) < 1e-6 && Math.abs(before.x - tag.x) < 1e-4 && Math.abs(before.z - tag.z) < 1e-4, "the instance stands at the tag");
            game.runtime.placePlayer(tag.x, tag.z, 0);
            const { cash } = game.state;
            const { loot } = game.state.run;
            game.step(1, idle());
            assert.ok(tag.collected, "driven over: collected");
            // A tag counts once, so its reward goes to the bank and survives a bust.
            assert.ok(game.state.cash >= cash + 40, "paid into the bank");
            assert.equal(game.state.run.loot, loot, "not part of the loot");
            assert.equal(scaleOf(tag).scale, 0, "collected: scaled to 0");
            const roof = tags.find((entry) => entry.roof && !entry.collected);
            if (roof) {
                const y0 = scaleOf(roof).y;
                game.clock.advance(400);
                game.step(1, idle());
                assert.ok(Math.abs(scaleOf(roof).y - y0) > 1e-4 && Math.abs(scaleOf(roof).y - roof.y) <= 0.12 + 1e-6, "a roof tag bobs through its instance");
            }
            game.runtime.resetProfile?.();
            if (game.runtime.resetProfile) {
                assert.ok(tags.every((entry) => !entry.collected), "profile reset: every tag is back");
                assert.ok(Math.abs(scaleOf(tag).scale - 1) < 1e-6, "and drawn again");
            }
        }));

    it("pickups draw through one InstancedMesh per type; spawning and collecting add no objects (GPU-R15, PERF-R13)", () =>
        withGame((game) => {
            const { pickups } = game.runtime.entities;
            game.step(1);
            const types = Object.keys(PICKUP_TYPES);
            const batchOf = (type) => {
                const found = [];
                game.scene.traverse((object) => { if (object.isMesh && object.material?.name === `pickup:${type}`) found.push(object); });
                return found;
            };
            for (const type of types) {
                const found = batchOf(type);
                assert.equal(found.length, 1, `${type}: one drawable`);
                assert.ok(found[0].isInstancedMesh);
                assert.equal(found[0].count, pickups.filter((pickup) => pickup.type === type).length, `${type}: one instance per pickup`);
                assert.equal(found[0].visible, found[0].count > 0, "an empty type is not drawn");
            }
            assert.ok(pickups.length >= 10, `${pickups.length} pickups`);
            assert.ok(pickups.every((pickup) => !pickup.mesh), "a pickup is data only");
            // The instance sits where the pickup is.
            const sample = pickups[0];
            const mesh = batchOf(sample.type)[0];
            const index = pickups.filter((pickup) => pickup.type === sample.type).indexOf(sample);
            const matrix = new THREE_LIB.Matrix4();
            mesh.getMatrixAt(index, matrix);
            // Float32 instance matrix: a few ulps at 50 m.
            assert.ok(Math.abs(matrix.elements[12] - sample.x) < 1e-4 && Math.abs(matrix.elements[14] - sample.z) < 1e-4 && Math.abs(matrix.elements[13] - sample.y) < 1e-4);
            // Collect one: the instance count drops; no mesh of its own ever draws a pickup.
            const countBefore = mesh.count;
            game.runtime.placePlayer(sample.x, sample.z, 0);
            game.step(1, idle());
            assert.ok(!pickups.includes(sample), "collected");
            assert.equal(mesh.count, pickups.filter((pickup) => pickup.type === sample.type).length);
            assert.ok(mesh.count < countBefore || pickups.filter((pickup) => pickup.type === sample.type).length === countBefore, "one instance less (unless one respawned)");
            // Spawn through the game's own respawn path: drop six pickups, step until four have come back.
            const pickupObjects = () => {
                let found = 0;
                game.scene.traverse((object) => { if (object.isMesh && (object.geometry === mesh.geometry || object.material?.name?.startsWith("pickup:"))) found += 1; });
                return found;
            };
            const objectsBefore = pickupObjects();
            assert.equal(objectsBefore, types.length, "the pickup geometry is drawn by the type batches only");
            pickups.splice(0, 6);
            const target = pickups.length + 4;
            let waited = 0;
            while (pickups.length < target && waited < 3000) {
                game.step(1, idle());
                waited += 1;
            }
            assert.ok(pickups.length >= target, `the respawn path spawned pickups (${pickups.length}/${target} after ${waited} steps)`);
            assert.equal(pickupObjects(), objectsBefore, "spawning added no meshes");
            for (const type of types) {
                assert.equal(batchOf(type)[0].count, pickups.filter((pickup) => pickup.type === type).length, `${type}: the batch follows the spawns`);
            }
            // Tier: the batches are small casters.
            assert.ok(types.every((type) => batchOf(type)[0].userData.smallCaster));
        }));

    it("the full-game menu orbit draws at least 60 % fewer meshes than Phase 3 (headless, high)", async () => {
        const { BENCH_SCENE_SETUP, placeMenuCamera } = await import("../src/core/bench.js");
        await withGame((game) => {
            const { post } = stubPipeline(game);
            post.setQuality("high");
            game.post.setQuality("high");
            game.runtime.reset({ showMenu: true });
            game.runtime.simulate(1, idle());
            applyFarPlane(game.scene, game.camera);
            const counts = BENCH_SCENE_SETUP.menu.poses.map((pose) => {
                placeMenuCamera(game.camera, pose.orbit);
                return renderModule.countDrawables(game.scene, game.camera);
            });
            const mean = counts.reduce((sum, value) => sum + value, 0) / counts.length;
            console.log(`full-game menu drawables (high): mean ${mean} (Phase 3: ${PHASE3_PROPS.menuDrawables}) ${JSON.stringify(counts)}`);
            assert.ok(mean <= PHASE3_PROPS.menuDrawables * 0.4, `menu draws ${mean}: at least 60 % under Phase 3`);
        }, { tier: "high" });
        setNpcShadowsEnabled(true);
        setHeadlightSpotEnabled(true);
    });
});

/** Distance from (x, z) to the footprint of a three.js box (2hw x 2hd) turned by rotation.y = yaw at (cx, cz). */
function distanceToVisibleBox(x, z, { x: cx, z: cz, hw, hd, yaw }) {
    const mesh = new THREE_LIB.Mesh(new THREE_LIB.BoxGeometry(hw * 2, 1, hd * 2));
    mesh.position.set(cx, 0.5, cz);
    mesh.rotation.y = yaw;
    mesh.updateMatrixWorld(true);
    const local = new THREE_LIB.Vector3(x, 0.5, z).applyMatrix4(mesh.matrixWorld.clone().invert());
    const dx = Math.max(0, Math.abs(local.x) - hw);
    const dz = Math.max(0, Math.abs(local.z) - hd);
    return Math.hypot(dx, dz);
}

describe("container stacks as oriented boxes (Phase 4a: DRIVE-7)", () => {
    const YAWS = [0, 0.18, -0.4, Math.PI / 4, 1.2, Math.PI / 2, 2.6];

    it("circle vs a rotated box: the push-out leaves < 0.05 m overlap and stops at the visible edge, long side and ends", () => {
        const r = 1.1;
        for (const yaw of YAWS) {
            const obb = createObb({ x: 6, z: -4, hw: 2.38, hd: 1.27, yaw });
            const world = { grid: null, buildings: [], obstacles: [], obbs: [obb] };
            // Approach from 16 directions in the box's frame.
            for (let k = 0; k < 16; k += 1) {
                const angle = (k / 16) * Math.PI * 2;
                const lx = Math.cos(angle);
                const lz = Math.sin(angle);
                // A point on the box edge in that direction (local), turned into the world like rotation.y does...
                const scale = 1 / Math.max(Math.abs(lx) / obb.hw, Math.abs(lz) / obb.hd);
                const edgeX = obb.x + lx * scale * obb.cos + lz * scale * obb.sin;
                const edgeZ = obb.z - lx * scale * obb.sin + lz * scale * obb.cos;
                // ...and the circle centre r - 0.4 m out from it: the circle overlaps the box.
                const outX = lx * obb.cos + lz * obb.sin;
                const outZ = -lx * obb.sin + lz * obb.cos;
                const pos = { x: edgeX + outX * (r - 0.4), z: edgeZ + outZ * (r - 0.4) };
                const contact = pushOutBoxes(world, pos, r, createContact());
                assert.ok(contact.hit, `yaw ${yaw}, dir ${k}: hit`);
                const gap = distanceToVisibleBox(pos.x, pos.z, obb);
                assert.ok(gap > r - 0.05, `yaw ${yaw}, dir ${k}: overlap ${(r - gap).toFixed(3)} m`);
                assert.ok(gap < r + 0.05, `yaw ${yaw}, dir ${k}: blocks ${(gap - r).toFixed(3)} m outside the visible edge`);
                assert.ok(Math.abs(Math.hypot(contact.nx, contact.nz) - 1) < 1e-9, "unit normal");
            }
            // A centre buried in the box leaves through the nearest (long) face.
            const buried = { x: obb.x + 0.3 * obb.sin, z: obb.z + 0.3 * obb.cos };
            const contact = pushOutBoxes(world, buried, r, createContact());
            assert.ok(contact.hit && contact.inside);
            assert.ok(distanceToVisibleBox(buried.x, buried.z, obb) > r - 0.05, `yaw ${yaw}: buried centre pushed out`);
        }
    });

    it("the long side blocks no further than its visible edge: a car beside a rotated stack drives past", () => {
        const obb = createObb({ x: 0, z: 0, hw: 2.38, hd: 0.59, yaw: 0.26 });
        const world = { grid: null, buildings: [], obstacles: [], obbs: [obb] };
        const r = 1.1;
        // Outward along the long side's normal (local +z), 0.04 m clear of touching: no contact.
        const nx = obb.sin;
        const nz = obb.cos;
        for (const along of [-2, -1, 0, 1, 2]) {
            const pos = { x: obb.x + obb.cos * along + nx * (obb.hd + r + 0.04), z: obb.z - obb.sin * along + nz * (obb.hd + r + 0.04) };
            assert.equal(pushOutBoxes(world, pos, r, createContact()).hit, false, `along ${along}: no invisible wall`);
            const closer = { x: pos.x - nx * 0.08, z: pos.z - nz * 0.08 };
            assert.equal(pushOutBoxes(world, closer, r, createContact()).hit, true, `along ${along}: touching the edge is a contact`);
        }
        // The old circle (radius max(hw, hd) = 2.38) blocked 1.8 m in front of this side.
        assert.ok(2.38 - obb.hd > 1.7);
    });

    it("traffic, police and racers slide off the boxes too (pushOutBuildings); circleObbPush rotates back into world space", () => {
        const obb = createObb({ x: 10, z: 10, hw: 1.15, hd: 1.27, yaw: -0.12 });
        const world = { grid: null, buildings: [], obstacles: [], obbs: [obb] };
        const pos = { x: 10.4, z: 10.2 };
        assert.equal(pushOutBuildings(world, pos, 2.1), true);
        assert.ok(distanceToVisibleBox(pos.x, pos.z, obb) > 2.1 - 1e-6, "an NPC circle ends outside");
        const again = { ...pos };
        assert.equal(pushOutObbs(world, again, 2.1), false, "resting contact is no new hit");
        const out = { x: 0, z: 0, depth: 0, inside: false };
        assert.equal(circleObbPush(obb, { x: 30, z: 30 }, 1, 0, out), false);
        assert.equal(circleObbPush(obb, { x: 10.5, z: 10 }, 1, 0, out), true, "a centre inside pushes out");
        assert.equal(out.inside, true);
    });

    it("the world: stacks leave world.obstacles for world.obbs, at the stacks' visible footprint; props collide as before", () => {
        const { scene, world } = buildWorldScene();
        assert.equal(world.buildings.length, world.city.buildings.length, "world.buildings = the building count");
        assert.equal(world.obbs.length, world.city.containers.length, "world.obbs = the container stacks");
        assert.ok(world.obbs.every((obb) => obb.type === "containerStack" || obb.type === "dockContainer"));
        assert.ok(world.obbs.some((obb) => obb.yaw !== 0), "the dock stacks stand askew");
        assert.ok(world.obstacles.every((entry) => entry.type !== "containerStack" && entry.type !== "dockContainer"), "no container circle left");
        assert.ok(world.grid.obbs instanceof Map, "the boxes are in the grid");
        // Props: one collision circle per generated prop, the same on every build.
        const round = (value) => Number(value.toFixed(4));
        const props = world.obstacles.map((o) => [round(o.x), round(o.z), round(o.radius), o.type, Boolean(o.destructible)]);
        assert.equal(world.obstacles.length, world.city.props.length, "one obstacle per prop record");
        assert.equal(fnv1a(JSON.stringify(props)), fnv1a(JSON.stringify(buildWorldScene().world.obstacles.map((o) => [round(o.x), round(o.z), round(o.radius), o.type, Boolean(o.destructible)]))), "prop collision data is deterministic");
        // Each box matches the merged containers: the corners of its footprint are vertices of the solid bucket.
        const solid = cityMeshes(scene).filter((mesh) => mesh.userData.cityBucket.key === "solid");
        const corner = new THREE_LIB.Vector3();
        for (const obb of world.obbs) {
            for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
                const lx = sx * obb.hw;
                const lz = sz * obb.hd;
                corner.set(obb.x + lx * obb.cos + lz * obb.sin, 0.01, obb.z - lx * obb.sin + lz * obb.cos);
                const found = solid.some((mesh) => {
                    const position = mesh.geometry.attributes.position;
                    for (let i = 0; i < position.count; i += 1) {
                        if (Math.abs(position.getX(i) - corner.x) < 1e-3 && Math.abs(position.getY(i) - corner.y) < 1e-3 && Math.abs(position.getZ(i) - corner.z) < 1e-3) return true;
                    }
                    return false;
                });
                assert.ok(found, `${obb.type} at (${obb.x.toFixed(1)}, ${obb.z.toFixed(1)}): corner ${sx},${sz} is a container corner`);
            }
        }
        // A car pushed against a real dock stack ends at its edge.
        const dock = world.obbs.find((obb) => obb.yaw !== 0);
        const pos = { x: dock.x + dock.sin * 0.5, z: dock.z + dock.cos * 0.5 };
        pushOutBoxes(world, pos, 1.1, createContact());
        const gap = distanceToVisibleBox(pos.x, pos.z, dock);
        assert.ok(Math.abs(gap - 1.1) < 0.05, `dock stack: ${gap.toFixed(3)} m from the visible edge`);
    });
});

// ---------------------------------------------------------------------------------------------------
// Phase 4b: the generated city (src/world/cityGen.js) and its adapter (src/world/build.js).

describe("city generator (Phase 4b: world/cityGen.js)", () => {
    const { CITY_SEED, generateCity, getCity, cityHash, districtIdAt, roadClearance, nearestRoadPoint } = cityGen;
    const CITY_SEEDS = [CITY_SEED, 2, 99];
    // A building's footprint lies at most this far from a road centre line (half a 75 m block).
    const MAX_BUILDING_ROAD_DISTANCE = 35;

    it("the same seed builds the same city; another seed builds another one", () => {
        const a = generateCity({ seed: CITY_SEED, pois: POIS });
        const b = generateCity({ seed: CITY_SEED, pois: POIS });
        assert.equal(cityHash(a), cityHash(b), "same seed, same hash");
        assert.deepEqual(a.roads.map((road) => road.name), b.roads.map((road) => road.name), "same street names");
        const c = generateCity({ seed: 2, pois: POIS });
        assert.notEqual(cityHash(a), cityHash(c), "another seed, another city");
        assert.equal(getCity(CITY_SEED, POIS), getCity(CITY_SEED, POIS), "getCity caches per seed");
    });

    it("640 m, five districts, road classes 16/10/5 m, one diagonal, German street names", () => {
        const city = getCity(CITY_SEED, POIS);
        assert.equal(city.size, 640);
        assert.equal(CONFIG.map.size, city.size, "CONFIG.map.size follows the city");
        assert.deepEqual(new Set(city.blocks.map((block) => block.district)), new Set(DISTRICTS.map((district) => district.id)), "every block in one of the five districts");
        assert.deepEqual(DISTRICTS.map((district) => district.name).sort(), ["Docks", "Foundry", "Hillside Park", "Neon Core", "Old Town"]);
        const widths = Object.fromEntries(["boulevard", "avenue", "alley"].map((name) => [name, new Set(city.roads.filter((road) => road.class === name).map((road) => road.width))]));
        assert.deepEqual([...widths.boulevard], [16]);
        assert.deepEqual([...widths.avenue], [10]);
        assert.deepEqual([...widths.alley], [5]);
        assert.equal(city.roads.filter((road) => road.kind === "diagonal").length, 1, "one diagonal axis");
        assert.ok(city.roads.every((road) => /^[A-ZÄÖÜ][a-zäöüß-]+/.test(road.name) && /(straße|allee|gasse|weg|ring|damm|chaussee|platz|ufer|steig|zeile|kai|diagonale|boulevard|pfad|stieg|markt|graben|hof|kamp|wall|berg|gang|twiete|twete|winkel)/i.test(road.name)), "German street names");
        assert.equal(new Set(city.roads.map((road) => road.name)).size, city.roads.length, "every road its own name");
        // Old ids still resolve to the new districts.
        assert.deepEqual(["downtown", "industrial", "park", "harbor"].map(canonicalDistrictId), ["core", "foundry", "hillside", "docks"]);
        assert.deepEqual(["core", "docks", "foundry", "hillside", "oldtown"].map((id) => districtIdAt(cityGen.districtCenter(id).x, cityGen.districtCenter(id).z)), ["core", "docks", "foundry", "hillside", "oldtown"]);
    });

    it("every graph node is reachable (one component) and every edge runs along its road", () => {
        for (const seed of CITY_SEEDS) {
            const city = generateCity({ seed, pois: POIS });
            const links = city.nodes.map(() => []);
            for (const edge of city.edges) {
                links[edge.a].push(edge.b);
                links[edge.b].push(edge.a);
                const road = city.roads[edge.road];
                for (const node of [city.nodes[edge.a], city.nodes[edge.b]]) {
                    assert.ok(cityGen.distanceToSegment(node.x, node.z, road.ax, road.az, road.bx, road.bz) < 1e-6, `seed ${seed}: edge on ${road.name}`);
                }
            }
            const seen = new Set([0]);
            const stack = [0];
            while (stack.length) for (const next of links[stack.pop()]) if (!seen.has(next)) seen.add(next) && stack.push(next);
            assert.equal(seen.size, city.nodes.length, `seed ${seed}: one connected road network`);
        }
    });

    it("no prop stands inside a building or on a driving lane; every building is reachable by road", () => {
        for (const seed of CITY_SEEDS) {
            const city = generateCity({ seed, pois: POIS });
            for (const prop of city.props) {
                const r = prop.radius ?? 0.3;
                const inside = city.buildings.find((b) => Math.abs(prop.x - b.x) < b.w / 2 + r * 0.5 && Math.abs(prop.z - b.z) < b.d / 2 + r * 0.5);
                assert.ok(!inside, `seed ${seed}: ${prop.type} at (${prop.x.toFixed(1)}, ${prop.z.toFixed(1)}) inside a ${inside?.kind}`);
                assert.ok(roadClearance(city.roads, prop.x, prop.z) >= 0, `seed ${seed}: ${prop.type} at (${prop.x.toFixed(1)}, ${prop.z.toFixed(1)}) on a lane`);
            }
            for (const stack of city.containers) {
                assert.ok(roadClearance(city.roads, stack.x, stack.z) >= Math.max(stack.hw, stack.hd), `seed ${seed}: container stack off the lanes`);
            }
            const point = { x: 0, z: 0, road: null };
            for (const building of city.buildings) {
                nearestRoadPoint(city, building.x, building.z, point);
                const gap = Math.max(0, Math.abs(point.x - building.x) - building.w / 2) + Math.max(0, Math.abs(point.z - building.z) - building.d / 2);
                assert.ok(gap <= MAX_BUILDING_ROAD_DISTANCE, `seed ${seed}: ${building.kind} at (${building.x.toFixed(1)}, ${building.z.toFixed(1)}) ${gap.toFixed(1)} m from a road`);
            }
        }
    });

    it("garage entries are roofed cover zones next to a road, three per built district", () => {
        const city = getCity(CITY_SEED, POIS);
        for (const district of ["core", "docks", "foundry", "oldtown"]) {
            assert.equal(city.garages.filter((garage) => garage.district === district).length, 3, `${district}: three garages`);
        }
        for (const garage of city.garages) {
            assert.equal(garage.cover, true);
            assert.ok(garage.roofTop > 3, "a roof over the bay");
            assert.ok(roadClearance(city.roads, garage.x, garage.z) < 12, `${garage.id}: open to a road`);
            assert.ok(!city.buildings.some((b) => b.kind !== "garageWall" && Math.abs(garage.x - b.x) < b.w / 2 && Math.abs(garage.z - b.z) < b.d / 2), `${garage.id}: the bay is free to drive in`);
        }
        // Line of sight and helicopter: inside a bay only a watcher in front of its open side sees in.
        const fakeWorld = { covers: city.garages };
        const garage = city.garages[0];
        assert.equal(coverAt(fakeWorld, garage.x, garage.z), garage);
        assert.equal(coverAt(fakeWorld, garage.x, garage.z + 40), null);
        const open = { north: [0, -1], south: [0, 1], west: [-1, 0], east: [1, 0] }[garage.side];
        assert.equal(seesIntoCover(garage, garage.x + open[0] * 10, garage.z + open[1] * 10), true, "in front of the entry");
        assert.equal(seesIntoCover(garage, garage.x - open[0] * 10, garage.z - open[1] * 10), false, "behind the back wall");
        assert.equal(seesIntoCover(garage, garage.x + open[0] * 40, garage.z + open[1] * 40), false, "too far away");
    });

    it("the world adapter: at most 9 chunk meshes per 80 m chunk, gameplay draws within budget, cover counts as escape cover", async () => {
        const { scene, camera, world } = buildWorldScene();
        const perChunk = new Map();
        for (const mesh of cityMeshes(scene)) {
            const key = mesh.userData.cityChunk.join(",");
            perChunk.set(key, (perChunk.get(key) ?? 0) + 1);
        }
        assert.ok(Math.max(...perChunk.values()) <= 9, `at most 9 meshes per chunk (max ${Math.max(...perChunk.values())})`);
        assert.equal(world.covers.length, world.city.garages.length, "garages are the world's cover zones");
        assert.ok(world.city.surface.data.length > 0 && heights.roadSurfaceAt(0, 0), "the surface raster drives heights.js");
        // Gameplay view (62 degree pitch) in Neon Core and the Docks: world and props stay within the Phase 4a budget.
        const { BENCH_SCENE_SETUP } = await import("../src/core/bench.js");
        applyFarPlane(scene, camera);
        for (const name of ["core", "docks"]) {
            for (const pose of BENCH_SCENE_SETUP[name].poses) {
                assert.equal(cityGen.districtIdAt(pose.x, pose.z), name, `${name} bench pose in its district`);
                camera.position.set(pose.x - Math.sin(pose.rotation) * 12.8, 24, pose.z - Math.cos(pose.rotation) * 12.8);
                camera.lookAt(pose.x, 0, pose.z);
                const draws = renderModule.countDrawables(scene, camera);
                assert.ok(draws <= 80, `${name} pose (${pose.x}, ${pose.z}): ${draws} world draws`);
            }
        }
    });

    it("nextWaypoint does not turn back to a node the car has already left", () => {
        const graph = buildRoadGraph([-52, -26, 0, 26, 52]);
        const onLeg = nextWaypoint(graph, -44, -52, 52, -52, 5, { x: 0, z: 0 });
        assert.deepEqual(onLeg, { x: -26, z: -52 }, "8 m past the node: on to the next crossing");
        const lastLeg = nextWaypoint(graph, -44, -52, -40, -52, 5, { x: 0, z: 0 });
        assert.deepEqual(lastLeg, { x: -40, z: -52 }, "target on the same leg: straight to it");
    });

    it("pickups left behind despawn and new ones appear near the player", async () => {
        await withGame((game) => {
            game.runtime.startRun?.();
            const { pickups } = game.runtime.entities;
            game.runtime.placePlayer(280, 262.5, 0);
            game.runtime.simulate(900, idle());
            const player = game.state.player;
            const distances = pickups.filter((p) => p.missionStage === undefined).map((p) => Math.hypot(p.x - player.x, p.z - player.z));
            assert.ok(distances.every((d) => d <= CONFIG.pickups.despawnRadius + 1), "no stale pickups");
            assert.ok(distances.some((d) => d < 160), "new pickups nearby");
        });
    });

    it("a convoy on a district border road keeps driving", async () => {
        await withGame((game) => {
            game.runtime.startRun?.();
            game.runtime.setSpawnsFrozen(true);
            const { eventPickups } = game.runtime.entities;
            eventPickups.length = 0;
            const mover = { kind: "convoy", axis: "z", x: 150, z: 0, direction: 1, speed: 5, districtId: "core", life: 30, collectRadius: 1, rotation: 0, baseY: 0.36, mesh: new THREE_LIB.Group() };
            eventPickups.push(mover);
            game.runtime.simulate(120, idle());
            assert.equal(mover.x, 150, "stays on its road");
            assert.ok(Math.abs(mover.z - 10) < 0.5, `drove ${mover.z.toFixed(2)} m in 2 s`);
        });
    });

    it("roadblocks never land on the player", async () => {
        await withGame((game) => {
            game.runtime.startRun?.();
            const { roadblocks } = game.runtime.entities;
            let min = Infinity;
            let set = 0;
            for (let i = 0; i < 1500; i += 1) {
                game.runtime.placePlayer((i * 7.3) % 120 - 60, (i * 3.1) % 120 - 60, i * 0.37);
                game.runtime.spawnRoadblock();
                const block = roadblocks.pop();
                // Off the roads there is no fair spot, and then there is no block.
                if (!block) continue;
                set += 1;
                min = Math.min(min, Math.hypot(block.x - game.state.player.x, block.z - game.state.player.z));
            }
            assert.ok(min >= 17, `closest roadblock ${min.toFixed(1)} m`);
            assert.ok(set > 500, `${set} roadblocks set`);
        });
    });

    it("the runtime spawns police, pickups and traffic on the city's roads and in the asked district", async () => {
        await withGame((game) => {
            assert.equal(game.runtime.roadGraph.nodes.length, game.world.city.nodes.length, "police route over the city graph");
            game.runtime.startRun?.();
            game.runtime.simulate(240, idle());
            assert.ok(game.runtime.entities.traffic.length > 0, "traffic spawned");
            for (const car of game.runtime.entities.traffic) {
                assert.ok(cityGen.roadClearance(game.world.city.roads, car.x, car.z) < 0, `traffic car at (${car.x.toFixed(1)}, ${car.z.toFixed(1)}) on a road`);
            }
            const near = game.runtime.entities.traffic.filter((car) => Math.hypot(car.x - game.state.player.x, car.z - game.state.player.z) < 160);
            assert.ok(near.length >= game.runtime.entities.traffic.length / 2, "most traffic near the player");
            for (const pickup of game.runtime.entities.pickups) {
                assert.ok(!insideBuilding(game.world, pickup.x, pickup.z, 1.0), `pickup at (${pickup.x.toFixed(1)}, ${pickup.z.toFixed(1)}) not in a building`);
                assert.ok(!heights.harborWaterAt(pickup.x, pickup.z), "pickup not in the sea");
            }
        });
    });
});

// ---------------------------------------------------------------------------------------------------
// Phase 4b anchors: world/anchors.js (places with stable ids) and a job bot on the road graph.

const anchorsModule = await import("../src/world/anchors.js");
const missionModule = await import("../src/systems/missions.js");

/** Collision view of a city for the checks below: padded building boxes on a grid (like world/build.js builds them). */
function cityCollision(city) {
    const buildings = city.buildings.map((b) => ({ x: b.x, z: b.z, hw: b.w / 2 + BUILDING_PAD, hd: b.d / 2 + BUILDING_PAD, h: b.h }));
    return { buildings, obstacles: [], grid: { buildings: buildGrid(buildings, 6), obstacles: buildGrid([], 8) } };
}

/** A car (radius r) can stand at (x, z): no building box, no water, no container stack. */
function carFitsAt(city, collision, x, z, r = 1.25) {
    return !insideBuilding(collision, x, z, r) && !anchorsModule.inWater(city, x, z, r) && !anchorsModule.inContainer(city, x, z, r);
}

function onRoadSurface(city, x, z) {
    const code = cityGen.surfaceCodeAt(city.surface, x, z);
    return code === cityGen.SURFACE.road || code === cityGen.SURFACE.raisedRoad;
}

/** Every point of the segment a-b (0.5 m steps) is free for a car. */
function segmentDrivable(city, collision, a, b, r = 1.25) {
    const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.5));
    for (let i = 0; i <= steps; i += 1) {
        const t = i / steps;
        if (!carFitsAt(city, collision, a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t, r)) return false;
    }
    return true;
}

/**
 * Road route from `from` to `to` over the graph (findPath): to the road access, along its edge to a node, the
 * A* path, the target's edge, its access, the target. Every leg but the two access legs runs on a road.
 */
function planRoadRoute(city, graph, from, to) {
    const a = anchorsModule.roadAccess(city, from.x, from.z);
    const b = anchorsModule.roadAccess(city, to.x, to.z);
    if (a.edge[0] === b.edge[0] && a.edge[1] === b.edge[1]) return [from, a, b, to];
    let best = null;
    for (const na of a.edge) {
        for (const nb of b.edge) {
            const path = findPath(graph, graph.nodes[na], graph.nodes[nb]);
            let length = Math.hypot(path[0].x - a.x, path[0].z - a.z) + Math.hypot(path.at(-1).x - b.x, path.at(-1).z - b.z);
            for (let i = 1; i < path.length; i += 1) length += Math.hypot(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z);
            if (!best || length < best.length) best = { length, path };
        }
    }
    return [from, a, ...best.path, b, to];
}

/**
 * Headless job bot: the real job system (systems/missions.js) on the city anchors, with a point car that follows
 * the road route (findPath) at `speed` m/s and stops where a job asks for a stop. It rams a convoy,
 * backs off and rams again; a getaway is spotted for a moment and then out of sight.
 */
function runJobBot({ citySeed = cityGen.CITY_SEED, randomSeed = DEFAULT_SEED, count = 21, speed = 15, dt = 1 / 20 } = {}) {
    installSeededRandom(randomSeed);
    try {
        const city = cityGen.getCity(citySeed, POIS);
        const anchors = anchorsModule.getAnchors(city);
        const graph = buildRoadGraph(city);
        const collision = cityCollision(city);
        const state = createInitialState();
        state.running = true;
        state.screen = "playing";
        const player = state.player;
        player.x = anchors.playerSpawn.x;
        player.z = anchors.playerSpawn.z;
        const roadblocks = [];
        const log = [];
        const distanceTo = (x, z) => Math.hypot(player.x - x, player.z - z);
        const system = missionModule.createMissionSystem({
            state,
            updateWanted: (level) => { state.wanted.level = Math.max(0, Math.min(5, level)); },
            audio: null,
            spawnPopup() {},
            notify() {},
            spendCash: () => true,
            distanceTo,
            addScore: (value) => value,
            addCash: (value) => value,
            getNitroMax: () => 100,
            addReputation() {},
            refreshProgress() {},
            getPoi: (id) => anchors.pois.find((poi) => poi.id === id),
            anchors,
            roadGraph: graph,
            sharedMaterials: builderMaterials,
            scene: { add() {}, remove() {} },
            createRoadblockMesh: () => ({ position: { set() {} } }),
            roadblocks,
            spawnParticle() {},
            removeMesh() {},
        });
        const pressE = { consume: (key) => key === "e" };
        const offRoad = [];
        let current = null;
        // The route being driven; planned again for a new target, and once a second behind a moving one.
        let route = [];
        let goal = null;
        let age = 0;
        system.start();
        // Runs until job `count + 1` starts (the last one in the log is then finished).
        for (;;) {
            const mission = state.mission;
            const key = `${mission.stage}:${mission.jobId}`;
            if (!current || current.key !== key) {
                if (log.length === count) break;
                current = { key, id: mission.jobId, timer: mission.timer, time: 0, failed: false };
                log.push(current);
            }
            const car = system.mover();
            const backOff = mission.phase === "hit" && car.touching;
            const target = backOff ? null : mission.from ?? mission.to;
            const x = player.x;
            const z = player.z;
            age += dt;
            const moving = car && !car.parked && target === mission.from;
            if (target && (target !== goal || ((moving || !route.length) && age > 1))) {
                route = planRoadRoute(city, graph, player, target).slice(1);
                goal = target;
                age = 0;
            }
            let budget = target ? speed * dt : 0;
            while (budget > 1e-6 && route.length) {
                const aim = route[0];
                const d = Math.hypot(aim.x - player.x, aim.z - player.z);
                const step = Math.min(d, budget);
                if (d > 1e-9) {
                    player.x += ((aim.x - player.x) / d) * step;
                    player.z += ((aim.z - player.z) / d) * step;
                }
                budget -= step;
                if (step >= d - 1e-9) route.shift();
            }
            // The car's speed is what it covered; a takedown's slow-down is undone by the next step.
            const moved = Math.hypot(player.x - x, player.z - z) / dt;
            const arrived = target && Math.hypot(player.x - target.x, player.z - target.z) < 1;
            player.speedMag = arrived && mission.phase !== "breach" && mission.phase !== "hit" ? 0 : moved > 1 ? speed : 0;
            player.speed = player.speedMag;
            player.vx = moved > 0 ? (player.x - x) / dt : 0;
            player.vz = moved > 0 ? (player.z - z) / dt : 0;
            // Barriers, a convoy and a transporter stand or drive on the road itself.
            if (!carFitsAt(city, collision, player.x, player.z, 1.0)) offRoad.push(`${current.id} at (${player.x.toFixed(1)}, ${player.z.toFixed(1)})`);
            current.time += dt;
            state.wanted.status = current.time < 1 ? "CHASE" : "SEARCH";
            system.update(dt);
            if (state.mission.failed) {
                current.failed = true;
                break;
            }
            if (state.mission === mission && `${mission.stage}:${mission.jobId}` === key) system.interact(pressE);
        }
        return { log, offRoad, anchors, city };
    } finally {
        restoreRandom();
    }
}

/** Length of a polyline (straight legs). */
function gridDistance(points) {
    let sum = 0;
    for (let i = 1; i < points.length; i += 1) sum += Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z);
    return sum;
}

describe("anchors (Phase 4b: world/anchors.js and the job bot)", () => {
    const SEEDS = [cityGen.CITY_SEED, 2, 99];

    it("anchors have stable ids: the same seed gives the same anchors, every kind is filled", () => {
        for (const seed of SEEDS) {
            const a = anchorsModule.buildAnchors(cityGen.generateCity({ seed, pois: POIS }));
            const b = anchorsModule.buildAnchors(cityGen.generateCity({ seed, pois: POIS }));
            assert.deepEqual(a, b, `seed ${seed}: the anchors follow from the generator`);
            const all = [...a.pois, ...Object.values(a.missionPoints).flat(), ...a.tagSpots, ...a.bossSites, ...a.eventSpots, ...a.spawnNodes];
            assert.equal(new Set(all.map((anchor) => anchor.id)).size, all.length, `seed ${seed}: every anchor id is unique`);
            for (const district of DISTRICTS) {
                assert.equal(a.missionPoints[district.id].length, anchorsModule.MISSION_POINTS_PER_DISTRICT, `seed ${seed}: ${district.id} mission points`);
                assert.ok(a.missionPoints[district.id].every((point) => cityGen.districtIdAt(point.x, point.z) === district.id), `seed ${seed}: ${district.id} points lie in it`);
                assert.equal(new Set(a.missionPoints[district.id].map((point) => point.name)).size, a.missionPoints[district.id].length, `seed ${seed}: ${district.id} point names are unique`);
                assert.ok(a.bossSites.some((site) => site.district === district.id), `seed ${seed}: ${district.id} has boss sites`);
            }
            assert.ok(a.bossSites.every((site) => site.axis === "x" || site.axis === "z"), "boss sites lie on straight roads");
            assert.equal(a.spawnNodes.length, cityGen.getCity(seed, POIS).nodes.length, "one spawn node per graph node");
            assert.deepEqual(a.pois.map((poi) => poi.id), POIS.map((poi) => poi.id));
        }
        const city = cityGen.getCity(cityGen.CITY_SEED, POIS);
        assert.equal(anchorsModule.getAnchors(city), anchorsModule.getAnchors(city), "getAnchors caches per city");
    });

    it("road anchors lie on a road; every POI is reachable from its road access", () => {
        for (const seed of SEEDS) {
            const city = cityGen.getCity(seed, POIS);
            const anchors = anchorsModule.getAnchors(city);
            const collision = cityCollision(city);
            for (const spot of [...anchors.eventSpots, ...anchors.bossSites, ...Object.values(anchors.missionPoints).flat()]) {
                assert.ok(onRoadSurface(city, spot.x, spot.z), `seed ${seed}: ${spot.id} at (${spot.x}, ${spot.z}) on a road`);
                assert.ok(carFitsAt(city, collision, spot.x, spot.z), `seed ${seed}: ${spot.id} free to drive`);
            }
            for (const poi of anchors.pois) {
                assert.ok(onRoadSurface(city, poi.access.x, poi.access.z), `seed ${seed}: ${poi.id} access on a road`);
                assert.ok(Math.hypot(poi.access.x - poi.x, poi.access.z - poi.z) < 25, `seed ${seed}: ${poi.id} next to a road`);
                assert.ok(segmentDrivable(city, collision, poi.access, poi), `seed ${seed}: ${poi.id} reachable from its road`);
            }
        }
    });

    it("graffiti tags: ten per district, unique generator-stable ids, reachable by car", () => {
        for (const seed of SEEDS) {
            const city = cityGen.getCity(seed, POIS);
            const tags = anchorsModule.getAnchors(city).tagSpots;
            const collision = cityCollision(city);
            assert.equal(tags.length, DISTRICTS.length * TAGS_PER_DISTRICT);
            assert.equal(new Set(tags.map((tag) => tag.id)).size, tags.length, `seed ${seed}: unique tag ids`);
            for (const district of DISTRICTS) {
                const own = tags.filter((tag) => tag.district === district.id);
                assert.deepEqual(own.map((tag) => tag.id), own.map((_, n) => `${district.id}-${n}`), `seed ${seed}: ${district.id} ids are \${district}-\${n}`);
            }
            for (const tag of tags) {
                assert.equal(cityGen.districtIdAt(tag.x, tag.z), tag.district, `${tag.id} in its district`);
                const ring = Array.from({ length: 16 }, (_, k) => ({ x: tag.x + Math.cos((k / 16) * Math.PI * 2) * 3.4, z: tag.z + Math.sin((k / 16) * Math.PI * 2) * 3.4 }));
                assert.ok(ring.some((point) => carFitsAt(city, collision, point.x, point.z, 1.3)), `seed ${seed}: ${tag.id} at (${tag.x.toFixed(1)}, ${tag.z.toFixed(1)}) has room for a car within the pickup radius`);
                if (!tag.roof) assert.ok(!anchorsModule.inWater(city, tag.x, tag.z) && !anchorsModule.inContainer(city, tag.x, tag.z), `${tag.id} not in water or a container`);
            }
            assert.deepEqual(tags.map((tag) => tag.id), anchorsModule.buildAnchors(cityGen.generateCity({ seed, pois: POIS })).tagSpots.map((tag) => tag.id), "same ids on a rebuild");
        }
    });

    it("race checkpoints lie on roads and follow the road graph from the start", () => {
        for (const seed of SEEDS) {
            const city = cityGen.getCity(seed, POIS);
            const anchors = anchorsModule.getAnchors(city);
            const graph = buildRoadGraph(city);
            for (const district of DISTRICTS) {
                for (const start of anchors.spawnNodes.filter((node) => node.district === district.id).slice(0, 6)) {
                    const route = anchorsModule.raceRoute(anchors, district.id, start.x, start.z, RACE.checkpoints);
                    assert.equal(route.length, RACE.checkpoints, `seed ${seed}: ${district.id} race has all checkpoints`);
                    assert.equal(new Set(route.map((cp) => cp.id)).size, route.length, "distinct checkpoints");
                    let from = start;
                    for (const cp of route) {
                        assert.ok(onRoadSurface(city, cp.x, cp.z), `seed ${seed}: checkpoint (${cp.x}, ${cp.z}) on a road`);
                        assert.equal(cityGen.districtIdAt(cp.x, cp.z), district.id);
                        // The rivals' route (nextWaypoint) reaches it over linked nodes.
                        const path = findPath(graph, nearestNode(graph, from.x, from.z), nearestNode(graph, cp.x, cp.z));
                        for (let i = 1; i < path.length; i += 1) assert.ok(path[i - 1].links.includes(path[i]));
                        from = cp;
                    }
                }
            }
        }
    });

    it("a headless bot on the road graph completes every job and boss in time (seeds 1337, 2, 99)", () => {
        for (const randomSeed of [DEFAULT_SEED, 2, 99]) {
            const { log, offRoad } = runJobBot({ randomSeed });
            assert.deepEqual(log.filter((entry) => entry.failed).map((entry) => `${entry.key} after ${entry.time.toFixed(1)} of ${entry.timer} s`), [], `seed ${randomSeed}: no job ran out of time`);
            assert.equal(log.length, 21);
            assert.equal(new Set(log.map((entry) => entry.id)).size, JOBS.length + BOSS_JOBS.length, `seed ${randomSeed}: every job played`);
            assert.deepEqual(offRoad.slice(0, 5), [], "the bot never stands in a building, the water or a container stack");
        }
    });

    it("the runtime uses the anchors: POIs, tags, player spawn, jobs", async () => {
        await withGame((game) => {
            const anchors = game.world.anchors;
            assert.ok(anchors, "world.anchors is set");
            assert.equal(game.world.pointsOfInterest, anchors.pois);
            assert.deepEqual(game.world.tags.map((tag) => tag.id), anchors.tagSpots.map((tag) => tag.id), "tags come from the anchors");
            game.runtime.startRun?.();
            assert.deepEqual([game.state.player.x, game.state.player.z], [anchors.playerSpawn.x, anchors.playerSpawn.z], "the run starts on the spawn anchor");
            const mission = game.state.mission;
            assert.equal(mission.jobId, "courier");
            const ids = new Set(Object.values(anchors.missionPoints).flat().map((point) => point.id));
            assert.ok(ids.has(mission.from.id) && ids.has(mission.to.id), "the first delivery runs between mission anchors");
            assert.notEqual(mission.from.id, mission.to.id);
            assert.ok(mission.timer >= routeLength(game.runtime.roadGraph, [game.state.player, mission.from, mission.to]) / (jobs.JOB_PACE * jobs.JOB_VREF), "the timer covers the drive");
        });
    });
});

// ---------------------------------------------------------------------------------------------------
// Phase 4d: occlusion fade (CAM-3).

const occlusionModule = await import("../src/world/occlusion.js");
const { applyOcclusionFade } = await import("../src/world/occlusionShader.js");

describe("occlusion fade (Phase 4d: CAM-3)", () => {
    const { FADE_SLOTS, createFadeUniforms, createOcclusion, segmentHitsBox } = occlusionModule;
    // Chase camera behind a car at the origin that heads +z (24 m high, 12.8 m back).
    const eye = { x: 0, y: 24, z: -12.8 };
    const pose = { x: 0, z: 0, rotation: 0 };
    // A tower whose near wall is `gap` metres behind the car.
    const tower = (gap, x = 0, h = 18) => ({ x, z: -gap - 3, hw: 3, hd: 3, h });

    it("the slab test finds a segment through a box and misses one beside, above or behind it", () => {
        const box = [-1, 1, 0, 5, 4, 6];
        assert.equal(segmentHitsBox(0, 1, 0, 0, 1, 10, ...box), true);
        assert.equal(segmentHitsBox(3, 1, 0, 3, 1, 10, ...box), false);
        assert.equal(segmentHitsBox(0, 8, 0, 0, 8, 10, ...box), false);
        assert.equal(segmentHitsBox(0, 1, 0, 0, 1, 3, ...box), false);
    });

    it("a tower 4 m behind the car is detected, one in front of it or far behind is not", () => {
        for (const [box, expected] of [[tower(4), 1], [{ x: 0, z: 7, hw: 3, hd: 3, h: 18 }, 0], [tower(30), 0]]) {
            const uniforms = createFadeUniforms();
            createOcclusion({ buildings: [box] }, uniforms).update(1 / 60, eye, pose);
            assert.equal(uniforms.uFadeCount.value, expected, JSON.stringify(box));
        }
    });

    it("uniform arrays: deterministic, at most 8, sorted by distance, independent of the list order", () => {
        // Twelve thin slabs stacked behind the car, all crossing the sight line.
        const boxes = Array.from({ length: 12 }, (_, i) => ({ x: 0, z: -2 - i * 0.8, hw: 3, hd: 0.3, h: 30 }));
        const run = (list) => {
            const uniforms = createFadeUniforms();
            const occlusion = createOcclusion({ buildings: list }, uniforms);
            for (let i = 0; i < 3; i += 1) occlusion.update(1 / 60, eye, pose);
            return uniforms;
        };
        const a = run(boxes);
        const b = run([...boxes].reverse());
        assert.equal(a.uFadeCount.value, FADE_SLOTS);
        assert.deepEqual(a.uFadeBoxes.value, b.uFadeBoxes.value);
        assert.deepEqual(a.uFadeHeight.value, b.uFadeHeight.value);
        assert.deepEqual(a.uFadeAmount.value, b.uFadeAmount.value);
        // Sorted: each next box ends further behind the car; the four farthest slabs are left out.
        const maxZ = Array.from({ length: FADE_SLOTS }, (_, i) => a.uFadeBoxes.value[i * 4 + 3]);
        assert.deepEqual(maxZ, [...maxZ].sort((x, y) => y - x));
        assert.ok(Math.abs(maxZ[0] - (-1.7 + 0.05)) < 1e-5 && maxZ[7] > -8, JSON.stringify(maxZ));
    });

    it("the amount rises and falls monotonically; the slot is freed only when the building is solid again", () => {
        const uniforms = createFadeUniforms();
        const occlusion = createOcclusion({ buildings: [tower(4)] }, uniforms);
        const clear = { x: 40, z: 0, rotation: 0 };
        const clearEye = { x: 40, y: 24, z: -12.8 };
        let last = 0;
        for (let i = 0; i < 90; i += 1) {
            occlusion.update(1 / 60, eye, pose);
            const amount = uniforms.uFadeAmount.value[0];
            assert.ok(amount >= last && amount <= 1, `rise ${i}: ${amount}`);
            last = amount;
        }
        assert.equal(last, 1);
        occlusion.update(1 / 60, clearEye, clear);
        assert.equal(uniforms.uFadeCount.value, 1, "still fading out");
        for (let i = 0; i < 90; i += 1) {
            const amount = uniforms.uFadeCount.value ? uniforms.uFadeAmount.value[0] : 0;
            assert.ok(amount <= last, `fall ${i}: ${amount}`);
            last = amount;
            occlusion.update(1 / 60, clearEye, clear);
        }
        assert.equal(uniforms.uFadeCount.value, 0);
    });

    it("reset and inactive screens clear the fade; reduced motion switches at once", () => {
        const uniforms = createFadeUniforms();
        const occlusion = createOcclusion({ buildings: [tower(4)] }, uniforms);
        occlusion.update(1 / 60, eye, pose, { instant: true });
        assert.equal(uniforms.uFadeAmount.value[0], 1);
        occlusion.reset();
        assert.equal(uniforms.uFadeCount.value, 0);
        occlusion.update(1 / 60, eye, pose);
        occlusion.update(1 / 60, eye, pose, { active: false });
        assert.equal(uniforms.uFadeCount.value, 0);
    });

    it("finds the towers of the generated city through the grid, and the garage roof over the car", () => {
        const { world } = buildWorldScene();
        const uniforms = createFadeUniforms();
        const occlusion = createOcclusion(world, uniforms);
        const block = world.city.buildings.find((record) => record.kind === "tower");
        // The car just north of the tower (+z), the camera south of it (-z), heading north.
        const z = block.z + block.d / 2 + 3;
        occlusion.update(1, { x: block.x, y: 24, z: z - 12.8 }, { x: block.x, z, rotation: 0 });
        assert.ok(uniforms.uFadeCount.value >= 1);
        const garage = world.city.garages[0];
        occlusion.reset();
        occlusion.update(1, { x: garage.x, y: 24, z: garage.z - 12.8 }, { x: garage.x, z: garage.z, rotation: 0 });
        assert.ok(uniforms.uFadeCount.value >= 1, "garage roof");
        const stack = world.city.landmarks.find((landmark) => landmark.kind === "smokestack");
        occlusion.reset();
        occlusion.update(1, { x: stack.x, y: 24, z: stack.z + 3 - 12.8 }, { x: stack.x, z: stack.z + 3, rotation: 0 });
        // Neighbouring buildings may fade too, so look for the slot that holds the stack itself.
        const slots = Array.from({ length: uniforms.uFadeCount.value }, (_, i) => uniforms.uFadeBoxes.value.subarray(i * 4, i * 4 + 4));
        assert.ok(slots.some(([minX, minZ, maxX, maxZ]) => Math.abs((minX + maxX) / 2 - stack.x) < 0.01 && Math.abs((minZ + maxZ) / 2 - stack.z) < 0.01), "smokestack");
    });

    it("the discard is injected into the r170 standard, lambert and basic shaders with distinct cache keys", () => {
        const { enableVertexSurface } = cityMeshModule;
        const cases = [
            ["standard", applyOcclusionFade(enableVertexSurface(new THREE_LIB.MeshStandardMaterial()))],
            ["lambert", applyOcclusionFade(new THREE_LIB.MeshLambertMaterial())],
            ["basic", applyOcclusionFade(new THREE_LIB.MeshBasicMaterial())],
        ];
        const keys = new Set();
        for (const [name, material] of cases) {
            const shader = { uniforms: {}, vertexShader: THREE_LIB.ShaderLib[name].vertexShader, fragmentShader: THREE_LIB.ShaderLib[name].fragmentShader };
            material.onBeforeCompile(shader);
            assert.ok(shader.vertexShader.includes("vFadeWorld = (modelMatrix * fadeWorld).xyz") && shader.vertexShader.includes("instanceMatrix * fadeWorld"), name);
            assert.ok(shader.fragmentShader.includes("uniform vec4 uFadeBoxes[8]") && shader.fragmentShader.includes("discard;"), name);
            assert.equal(shader.uniforms.uFadeBoxes, occlusionModule.occlusionUniforms.uFadeBoxes, `${name}: the shared uniforms`);
            assert.ok(!shader.fragmentShader.includes("sin(time"), "stable threshold");
            keys.add(material.customProgramCacheKey());
        }
        assert.equal(keys.size, 3);
        assert.notEqual(new THREE_LIB.MeshBasicMaterial().customProgramCacheKey(), cases[2][1].customProgramCacheKey());
        assert.ok(cases[0][1].customProgramCacheKey().includes("city-surface"), "keeps the material's own key");
    });

    it("every building material and its tier twins fade; the asphalt and the player's materials do not", () => {
        const { scene } = buildWorldScene();
        const meshes = cityMeshes(scene);
        const fading = ["city:flat", "city:solid", "city:facade", "city:roof", "city:windows", "city:neon", "city:landmarkGlass"];
        const props = scene.getObjectByName("props").children.filter((mesh) => ["antenna", "beaconA", "beaconB"].includes(mesh.userData.propPart));
        assert.deepEqual([...new Set(props.map((mesh) => mesh.userData.propPart))].sort(), ["antenna", "beaconA", "beaconB"]);
        assert.ok(props.every((mesh) => mesh.material.userData.occlusionFade && mesh.customDepthMaterial === undefined));
        for (const tier of ["high", "low", "mobile"]) {
            renderModule.applyTierToScene(scene, quality.QUALITY_LEVELS[tier]);
            const seen = new Set();
            for (const mesh of meshes) {
                const base = mesh.userData.cityBucket.standard;
                assert.equal(Boolean(mesh.material.userData.occlusionFade), fading.includes(base.name), `${tier} ${mesh.name}`);
                assert.equal(mesh.customDepthMaterial, undefined, "the shadow pass keeps the plain depth material");
                seen.add(base.name);
            }
            for (const name of fading) assert.ok(seen.has(name), `${tier}: ${name}`);
        }
    });
});

// ---------------------------------------------------------------------------------------------------
// Phase 5: police spawn queue, car pool, retirement and collisions.

const { allPoliceModels } = fleet;

/** Heat `level` with the queue given time to bring the cops out; the player is healed and the heat held. */
function fillCops(game, level, seconds, input = idle()) {
    // Police behaviour under test: a parked player among the cops must not end the run.
    game.runtime.setBustEnabled(false);
    for (let i = 0; i < seconds * 60; i += 1) {
        game.state.player.health = 100;
        if (game.state.wanted.level !== level) game.runtime.setHeat(level);
        game.step(1, input);
    }
    return game.runtime.entities.police;
}

/** The frustum planes of the gameplay camera, computed independently of the game's shared view. */
function viewPlanes(game) {
    game.camera.updateMatrixWorld();
    return frustumPlanes(game.camera.projectionMatrix.elements, game.camera.matrixWorldInverse.elements, new Float64Array(24));
}

describe("police spawn, pool and collisions (Phase 5: POL-1, POL-2, POL-10, PERF-R4, PERF-R13)", () => {
    it("200 spawns with the player at the map edge: at least 30 m away, never in a building, never on screen", () =>
        withGame((game) => {
            const { police, traffic } = game.runtime.entities;
            game.runtime.setSpawnsFrozen(true);
            traffic.length = 0;
            game.runtime.setHeat(5);
            let spawned = 0;
            let attempts = 0;
            while (spawned < 200 && attempts < 400) {
                // All four borders and the corners, four headings, a different place on the border every time.
                const along = ((attempts * 37) % 600) - 300;
                const [x, z] = [[300, along], [-300, along], [along, 300], [along, -300]][attempts % 4];
                game.runtime.placePlayer(x, z, ((attempts >> 2) % 4) * (Math.PI / 2));
                game.step(1, idle());
                attempts += 1;
                const agent = game.runtime.police.spawn();
                if (!agent) continue;
                spawned += 1;
                const player = game.state.player;
                const distance = Math.hypot(agent.x - player.x, agent.z - player.z);
                assert.ok(distance >= 30 && distance <= 70 + 1e-9, `spawn ${distance.toFixed(1)} m from the player at ${x}, ${z}`);
                assert.ok(!insideBuilding(game.world, agent.x, agent.z, agent.radius), `in a building at ${agent.x}, ${agent.z}`);
                assert.ok(!sphereInFrustum(viewPlanes(game), agent.x, 1, agent.z, agent.radius), `on screen at ${agent.x.toFixed(1)}, ${agent.z.toFixed(1)}`);
                game.runtime.police.disable(agent.x, agent.z, 1);
                assert.equal(police.length, 0);
            }
            assert.equal(spawned, 200, `only ${spawned} spawns in ${attempts} tries`);
        }));

    it("the queue brings at most one cop per 0.7 s, and new cops head for the last sighting", () =>
        withGame((game) => {
            const { police } = game.runtime.entities;
            game.runtime.setHeat(5);
            // Before the first update: the new cop knows the shared sighting, not where the player is now.
            Object.assign(game.state.wanted.lastSeen, { x: 150, z: 75, t: 0 });
            const scout = game.runtime.police.spawn();
            assert.deepEqual([scout.lastX, scout.lastZ], [150, 75], "not the live player position");
            game.runtime.police.disable(scout.x, scout.z, 1);
            const seen = new Set();
            const times = [];
            for (let i = 0; i < 300; i += 1) {
                game.state.player.health = 100;
                game.step(1, idle());
                for (const agent of police) {
                    if (seen.has(agent.id)) continue;
                    seen.add(agent.id);
                    times.push(i / 60);
                }
            }
            assert.ok(times.length >= 5, `${times.length} cops in 5 s`);
            for (let i = 1; i < times.length; i += 1) assert.ok(times[i] - times[i - 1] >= 0.7 - 1e-6, `spawns ${(times[i] - times[i - 1]).toFixed(3)} s apart`);
        }));

    it("a released car is reused with every field and visual reset, per look; prewarm builds every look", () =>
        withGame(async (game) => {
            const { police } = game.runtime.entities;
            game.runtime.setSpawnsFrozen(true);
            assert.equal(await game.runtime.prewarm(), true);
            const pooled = game.scene.children.filter((child) => child.userData.parts?.options.police);
            assert.equal(pooled.length, allPoliceModels().length, "one car per look and colour");
            assert.ok(pooled.every((mesh) => !mesh.visible));

            game.runtime.setHeat(1);
            const first = game.runtime.police.spawn("unmarked");
            assert.ok(pooled.includes(first.mesh), "the spawn takes a prewarmed car");
            const fresh = { ...first };
            const parts = first.mesh.userData.parts;
            assert.equal(parts.revealed, false);
            parts.reveal();
            setCarLod(first.mesh, "full");
            Object.assign(first, {
                speed: 33, state: "chase", leaving: true, leaveNode: {}, hiddenTimer: 1, bumped: true, los: true, revealed: true,
                cooldown: 1, closeCooldown: 1, deployCooldown: 9, losTimer: 1, stuckTimer: 1, swarmTimer: 1, wpTimer: 1,
                wpGoalX: 4, pitSide: 1, pincerSide: -1, prevX: 99, skidX: 3,
            });
            assert.equal(game.runtime.police.disable(first.x, first.z, 1), 1);
            assert.equal(first.mesh.visible, false, "release hides the car");

            let again = null;
            for (let i = 0; i < 40 && again?.mesh !== first.mesh; i += 1) {
                game.runtime.police.disable(0, 0, 1000);
                again = game.runtime.police.spawn("unmarked");
            }
            assert.equal(again.mesh, first.mesh, "the same look and colour reuses the car");
            assert.equal(police.length, 1);
            assert.notEqual(again.id, fresh.id);
            const moving = new Set(["id", "x", "z", "rotation", "lastX", "lastZ", "swarmX", "swarmZ", "wpX", "wpZ", "wpNextX", "wpNextZ", "prevX", "prevZ", "prevRot"]);
            for (const [key, value] of Object.entries(fresh)) if (!moving.has(key)) assert.deepEqual(again[key], value, key);
            assert.deepEqual([again.prevX, again.prevZ, again.prevRot], [again.x, again.z, again.rotation], "no lerp from the old spot");
            assert.deepEqual([parts.revealed, parts.lod, again.mesh.visible], [false, "low", true]);
            assert.ok(parts.beacons.every((mesh) => !mesh.visible), "beacons hidden again");
        }));

    it("a rejected or missing compileAsync does not block the start", () =>
        withGame(async (game) => {
            game.renderer.compileAsync = () => Promise.reject(new Error("no parallel compile"));
            const warn = console.warn;
            console.warn = () => {};
            try {
                assert.equal(await game.runtime.prewarm(), false);
                delete game.renderer.compileAsync;
                assert.equal(await game.runtime.prewarm(), true);
            } finally {
                console.warn = warn;
            }
        }));

    it("a material disposed while its shader compiles does not leave the prewarm hanging", async () => {
        const { installSafeCompile } = await import("../src/core/safeCompile.js");
        const programs = new Map([["kept", { ready: false, isReady() { return this.ready; } }], ["gone", { isReady: () => false }]]);
        const timers = [];
        const renderer = installSafeCompile({
            compile: () => new Set(programs.keys()),
            properties: { get: (material) => ({ currentProgram: programs.get(material) }) },
        }, (check) => timers.push(check));
        let done = false;
        const compiled = renderer.compileAsync("scene").then((scene) => { done = scene === "scene"; });
        timers.shift()();
        assert.equal(timers.length, 1, "still waiting for both");
        programs.delete("gone");
        programs.get("kept").ready = true;
        timers.shift()();
        await compiled;
        assert.ok(done && timers.length === 0);
    });

    it("a run reset empties the lists, the wave units and the last sighting", () =>
        withGame((game) => {
            const police = fillCops(game, 4, 4);
            const meshes = police.map((agent) => agent.mesh);
            assert.ok(meshes.length > 2);
            Object.assign(game.state.wanted, { bonusUnits: 2, bonusTimer: 9 });
            game.runtime.spawnRoadblock();
            game.runtime.reset();
            assert.equal(police.length, 0);
            assert.equal(game.runtime.entities.roadblocks.length, 0);
            assert.deepEqual([game.state.wanted.bonusUnits, game.state.wanted.bonusTimer, game.state.wanted.lastSeen.t], [0, 0, -1]);
            assert.ok(meshes.every((mesh) => !mesh.visible));
        }));

    it("two overlapping cops are at least 0.9 x the sum of their radii apart after one update", () =>
        withGame((game) => {
            const police = fillCops(game, 2, 4);
            game.runtime.setSpawnsFrozen(true);
            game.runtime.entities.traffic.length = 0;
            game.runtime.placePlayer(0, -24, 0);
            police.length = 2;
            const [a, b] = police;
            Object.assign(a, { x: 0, z: 40, speed: 0, rotation: 0 });
            Object.assign(b, { x: 0.3, z: 40, speed: 0, rotation: 0 });
            game.step(1, idle());
            const gap = Math.hypot(a.x - b.x, a.z - b.z);
            assert.ok(gap >= 0.9 * (a.radius + b.radius), `${gap.toFixed(2)} m apart, radii ${(a.radius + b.radius).toFixed(2)}`);
            assert.ok(!insideBuilding(game.world, a.x, a.z, 0.5) && !insideBuilding(game.world, b.x, b.z, 0.5));
        }));

    it("cop and traffic push each other by mass, and a cop shoved into a facade ends outside it", () =>
        withGame((game) => {
            const police = fillCops(game, 2, 3);
            game.runtime.setSpawnsFrozen(true);
            const [car] = game.runtime.entities.traffic;
            game.runtime.entities.traffic.length = 1;
            game.runtime.placePlayer(0, -24, 0);
            police.length = 1;
            const [cop] = police;
            game.runtime.trafficSystem.place(car, 0, 40, 0);
            Object.assign(car, { speed: 0, naturalSpeed: 0 });
            Object.assign(cop, { x: 1, z: 40, speed: 0 });
            game.step(1, idle());
            assert.ok(car.x < 0 && cop.x > 1, `both moved (car ${car.x.toFixed(2)}, cop ${cop.x.toFixed(2)})`);
            assert.ok(car.pushVx < 0, "the car keeps a push");

            const wall = { x: 20, z: 40, hw: 2, hd: 20, h: 10 };
            arena(game, { buildings: [wall] });
            police.push(cop);
            game.runtime.entities.traffic.push(car);
            const reach = Math.max(1, cop.radius * 0.9);
            game.runtime.trafficSystem.place(car, wall.x - wall.hw - reach - 1, 40, 0);
            Object.assign(car, { speed: 0, naturalSpeed: 0 });
            Object.assign(cop, { x: wall.x - wall.hw - reach, z: 40, speed: 0, rotation: 0 });
            game.step(1, idle());
            assert.ok(cop.x <= wall.x - wall.hw - reach + 0.05, `cop at ${cop.x.toFixed(2)}, facade reach ${(wall.x - wall.hw - reach).toFixed(2)}`);
        }));

    it("POL-R3: a pressure wave unit is not retired the next frame; the wave ends after 12 s", () =>
        withGame((game) => {
            const police = fillCops(game, 3, 8);
            const tier = HEAT_TIERS[3].police;
            assert.equal(police.filter((agent) => !agent.leaving).length, tier);
            Object.assign(game.state.wanted, { bonusUnits: 1, bonusTimer: 12 });
            const before = new Set(police.map((agent) => agent.id));
            fillCops(game, 3, 1);
            const wave = police.find((agent) => !before.has(agent.id));
            assert.ok(wave, "the extra unit spawned");
            game.step(1, idle());
            assert.equal(wave.leaving, false);
            assert.equal(police.filter((agent) => !agent.leaving).length, tier + 1);
            fillCops(game, 3, 12);
            assert.equal(game.state.wanted.bonusUnits, 0);
            assert.equal(police.filter((agent) => !agent.leaving).length, tier);
        }));

    it("leaving cops stay while visible, vanish after 1.5 s off screen and do not count against maxCount", () =>
        withGame((game) => {
            const police = fillCops(game, 5, 12);
            game.runtime.entities.traffic.length = 0;
            const player = game.state.player;
            const retired = police.slice();
            for (const agent of retired) agent.leaving = true;
            const pin = (dx, dz, frames) => {
                for (let i = 0; i < frames; i += 1) {
                    retired.forEach((agent, index) => Object.assign(agent, { x: player.x + dx + (index % 4) * 0.1, z: player.z + dz }));
                    player.health = 100;
                    game.step(1, idle());
                }
            };
            game.runtime.setSpawnsFrozen(false);
            pin(0, 6, 150);
            assert.ok(retired.every((agent) => police.includes(agent)), "on screen: nobody vanishes");
            const active = police.filter((agent) => !agent.leaving).length;
            assert.ok(active >= 3 && police.length > retired.length, "replacements spawn next to the leaving cops");
            assert.ok(police.length > CONFIG.police.maxCount, `${police.length} cops in total`);
            pin(0, -200, 80);
            assert.ok(retired.every((agent) => police.includes(agent)), "1.3 s off screen is not enough");
            pin(0, -200, 20);
            assert.ok(retired.every((agent) => !police.includes(agent)), "gone after 1.5 s");
        }));

    it("roadblocks reuse 4 pooled meshes with shared geometry", () =>
        withGame((game) => {
            const { roadblocks } = game.runtime.entities;
            const spawnFour = () => {
                for (let i = 0; i < 4; i += 1) game.runtime.spawnRoadblock();
                return roadblocks.map((block) => block.mesh);
            };
            const first = spawnFour();
            assert.equal(first[0].children[0].geometry, first[1].children[0].geometry);
            for (const block of roadblocks) block.life = 0;
            game.step(1, idle());
            assert.equal(roadblocks.length, 0);
            assert.ok(first.every((mesh) => !mesh.visible));
            const second = spawnFour();
            assert.ok(second.every((mesh) => first.includes(mesh) && mesh.visible), "the same four meshes");
        }));
});

// ---------------------------------------------------------------------------------------------------
// Phase 5: contact rules, roles, driving, search and sirens.

const { assignRoles, cornerFactor, arrivalSpeed, pickSearchNode, pickSirenTargets, predictSearch, rearQuarterSide, roleTarget, clampToRoad, ROLE_LEAD } = await import("../src/ai/policeRoles.js");
const { createPoliceDriver } = await import("../src/systems/policeDrive.js");
const { agentFields } = await import("../src/systems/policePool.js");
const { roadSurfaceAt } = await import("../src/world/heights.js");

const cop = (values) => Object.assign(agentFields(null, { unitType: values.unitType ?? "patrol", width: 2, length: 4.4 }, values), values);

/** A driver over a hand-built road graph and collision lists, at heat 2 with the player far away. */
function driverRig({ nodes, edges, buildings = [], obstacles = [], district = "core", player = { x: 0, z: 200, vx: 0, vz: 0, rotation: 0 } }) {
    const graph = buildRoadGraph({ nodes: nodes.map(([x, z], id) => ({ id, x, z })), edges: edges.map(([a, b]) => ({ a, b })) });
    const state = { player, wanted: { level: 2, lastSeen: { x: 0, z: 0, vx: 0, vz: 0, t: -1 } }, time: { phase: "night" } };
    const world = { grid: null, buildings, obstacles };
    const police = [];
    const driver = createPoliceDriver({ police, state, world, roadGraph: graph, getDistrictAt: () => ({ id: district }) });
    return { driver, police, state, graph };
}

const patrolChaseSpeed = POLICE_UNITS.patrol.chaseSpeed + 2 * POLICE_UNITS.patrol.chaseSpeedPerHeat + POLICE_UNITS.patrol.nightBonus;

/** One cop 20 m in front of the standing player at the start, everything else out of the way. */
function contactRig(game) {
    raiseHeat(game, 2);
    game.runtime.setSpawnsFrozen(true);
    const { police, traffic } = game.runtime.entities;
    police.length = 1;
    traffic.length = 0;
    game.runtime.placePlayer(0, -24, 0);
    return police[0];
}

describe("police contact, roles, driving and search (Phase 5: POL-R1, POL-R2, POL-R4, POL-3..9, AUD-M1)", () => {
    it("POL-R2: separating cops (relVn > 0) and leaving cops do no damage; a closing hit does", () =>
        withGame((game) => {
            const agent = contactRig(game);
            const player = game.state.player;
            const hit = (values) => {
                game.runtime.placePlayer(0, -24, 0);
                player.health = 100;
                Object.assign(agent, { x: 0, z: -26, rotation: 0, cooldown: 0, leaving: false, leaveNode: null }, values);
                return stepDamage(game, idle());
            };
            // Driving away from the player, still overlapping.
            assert.equal(hit({ rotation: Math.PI, speed: 14 }), 0, "moving apart");
            assert.equal(hit({ speed: 14, leaving: true }), 0, "a leaving cop only pushes");
            assert.equal(agent.cooldown, 0);
            assert.ok(hit({ speed: 14 }) > 0, "a closing hit hurts");
        }));

    it("POL-R1: PIT needs a rear-quarter hit; its side is the actual one", () => {
        const player = { x: 0, z: 0, rotation: 0 };
        assert.equal(rearQuarterSide(player, 1.5, -2), 1);
        assert.equal(rearQuarterSide(player, -1.5, -2), -1);
        assert.equal(rearQuarterSide(player, 0, -3), 0, "straight behind");
        assert.equal(rearQuarterSide(player, 3, 0), 0, "side");
        assert.equal(rearQuarterSide(player, 1.5, 2), 0, "front");
    });

    it("POL-R1: tail, ram and pit targets lie behind the player; only pincer, block-ahead and flank lead", () => {
        const out = { x: 0, z: 0 };
        for (let i = 0; i < 16; i += 1) {
            const angle = (i / 16) * Math.PI * 2;
            const dirX = Math.sin(angle);
            const dirZ = Math.cos(angle);
            const player = { x: 5, z: -3, vx: dirX * 22, vz: dirZ * 22 };
            for (const role of ["tail", "ram", "pit"]) {
                for (const side of [-1, 1]) {
                    roleTarget(role, player, dirX, dirZ, side, out);
                    assert.ok((out.x - player.x) * dirX + (out.z - player.z) * dirZ < 0, `${role} aims ahead`);
                }
            }
        }
        assert.deepEqual(Object.keys(ROLE_LEAD).filter((role) => ROLE_LEAD[role] > 0).sort(), ["block-ahead", "flank-left", "flank-right", "pincer"]);
        roleTarget("flank-left", { x: 0, z: 0, vx: 0, vz: 0 }, 0, 1, 0, out);
        assert.ok(Math.abs(Math.abs(out.x) - 2.2) < 1e-9, "flank offset 2.2 m");
    });

    it("roles follow the position along the travel direction, with hysteresis", () => {
        const player = { x: 0, z: 0 };
        const near = cop({ x: 0, z: -12 });
        const far = cop({ x: 0, z: -30 });
        const ahead = cop({ x: 0, z: 30 });
        const van = cop({ unitType: "van", x: 0, z: -40 });
        const bike = cop({ unitType: "motorcycle", x: 6, z: -15 });
        const agents = [far, near, ahead, van, bike];
        assignRoles(agents, player, 0, 1, 3);
        assert.equal(near.role, "pit", "the closest behind");
        assert.equal(ahead.role, "pincer");
        assert.equal(van.role, "tail", "a van behind cannot block");
        assert.equal(bike.role, "flank-left");
        // Small moves do not flip anything.
        far.z = -9;
        ahead.z = 7;
        bike.x = -1;
        assignRoles(agents, player, 0, 1, 3);
        assert.deepEqual([near.role, ahead.role, bike.role], ["pit", "pincer", "flank-left"]);
        van.z = 20;
        assignRoles(agents, player, 0, 1, 2);
        assert.equal(van.role, "block-ahead");
        assert.equal(near.role, "tail");
    });

    it("corner brake, arrival speed and road clamping", () => {
        assert.equal(cornerFactor(0), 1);
        assert.ok(Math.abs(cornerFactor(Math.PI / 2) - 0.45) < 1e-9);
        assert.equal(cornerFactor(3), 0.45);
        assert.equal(arrivalSpeed(10, 0, 15), 10, "in the slot: the player's pace");
        assert.equal(arrivalSpeed(10, 20, 15), 15);
        assert.equal(arrivalSpeed(2, -10, 15), 0);
        cityGen.getCity(cityGen.CITY_SEED, POIS);
        const point = { x: 11, z: 37 };
        assert.ok(!roadSurfaceAt(point.x, point.z));
        clampToRoad(point, 2);
        assert.ok(roadSurfaceAt(point.x, point.z), `clamped to ${point.x}`);
        const park = clampToRoad({ x: 37, z: 37 }, 2);
        assert.deepEqual(park, { x: 37, z: 37 }, "deep off the road it is left alone");
    });

    it("POL-4: at a 90 degree bend the cop brakes to at most 0.6 x chase speed at the apex", () => {
        const { driver, state } = driverRig({
            nodes: [[0, -60], [0, 0], [60, 0]], edges: [[0, 1], [1, 2]],
            buildings: [{ x: 30, z: -30, hw: 24, hd: 24, h: 10 }],
            player: { x: 55, z: 0, vx: 0, vz: 0, rotation: Math.PI / 2 },
        });
        const agent = cop({ x: 0, z: -40, rotation: 0, speed: patrolChaseSpeed, state: "chase", role: "ram" });
        let apex = null;
        for (let i = 0; i < 360 && agent.x < 30; i += 1) {
            driver.drive(agent, 1 / 60, 1, 0, Math.hypot(state.player.x - agent.x, state.player.z - agent.z), i / 60);
            if (apex === null && agent.rotation >= Math.PI / 4) apex = agent.speed;
        }
        assert.ok(agent.x >= 30, `around the bend (${agent.x.toFixed(1)}, ${agent.z.toFixed(1)})`);
        assert.ok(apex !== null && apex <= 0.6 * patrolChaseSpeed, `apex ${apex?.toFixed(1)} of ${patrolChaseSpeed.toFixed(1)} m/s`);
    });

    it("POL-R4: on grass a cop drives at most 0.8 x chase speed", () => {
        cityGen.getCity(cityGen.CITY_SEED, POIS);
        assert.ok(!roadSurfaceAt(37, 37), "off road");
        const { driver } = driverRig({ nodes: [[0, 0], [0, 75]], edges: [[0, 1]], district: "park", player: { x: 37, z: 300, vx: 0, vz: 0, rotation: 0 } });
        const agent = cop({ x: 37, z: 37, rotation: 0, speed: patrolChaseSpeed, state: "chase", role: "ram" });
        for (let i = 0; i < 120; i += 1) {
            Object.assign(agent, { x: 37, z: 37 });
            driver.drive(agent, 1 / 60, 0, 1, 263, i / 60);
        }
        assert.ok(agent.speed <= 0.8 * patrolChaseSpeed, `${agent.speed.toFixed(1)} m/s on grass`);
    });

    it("POL-7: a prop contact turns the cop at most 0.1 rad per step and leaves it outside the prop", () => {
        for (const offset of [0, 0.4, -1.2]) {
            const prop = { x: offset, z: 10, radius: 1, type: "tree" };
            const { driver } = driverRig({ nodes: [[0, 0], [0, 75]], edges: [[0, 1]], obstacles: [prop] });
            const agent = cop({ x: 0, z: 4, rotation: 0, speed: 12, state: "chase", role: "ram" });
            let previous = agent.rotation;
            let touched = false;
            for (let i = 0; i < 120; i += 1) {
                driver.drive(agent, 1 / 60, 0, 1, 190, i / 60);
                const gap = Math.hypot(agent.x - prop.x, agent.z - prop.z);
                const reach = prop.radius + Math.max(0.9, agent.radius * 0.8);
                assert.ok(gap >= reach - 1e-6, `inside the prop (${gap.toFixed(2)} < ${reach.toFixed(2)})`);
                touched ||= gap < reach + 1e-3;
                assert.ok(Math.abs(wrapAngle(agent.rotation - previous)) <= 0.1 + 1e-9, "heading snapped");
                previous = agent.rotation;
            }
            assert.ok(touched, "the cop did touch the prop");
        }
    });

    it("nextWaypoint mid-segment never returns the node behind the heading", () => {
        const graph = buildRoadGraph([-75, 0, 75]);
        for (const goalZ of [-75, 0, 75]) {
            for (const fromZ of [15, 37, 60]) {
                const north = nextWaypoint(graph, 0, fromZ, 75, goalZ, 5, { x: 0, z: 0 }, 0);
                assert.ok(north.z >= fromZ, `heading +z from z=${fromZ} got z=${north.z}`);
                const south = nextWaypoint(graph, 0, fromZ, -75, goalZ, 5, { x: 0, z: 0 }, Math.PI);
                assert.ok(south.z <= fromZ, `heading -z from z=${fromZ} got z=${south.z}`);
            }
        }
    });

    it("search: prediction, a growing fan and different nodes for different cops", () => {
        const seen = { x: 0, z: 0, vx: 0, vz: 10, t: 100 };
        const early = predictSearch(seen, 101, {});
        const late = predictSearch(seen, 120, {});
        assert.deepEqual([early.x, early.z], [0, 10]);
        assert.deepEqual([late.x, late.z], [0, 40], "extrapolated at most 4 s");
        assert.ok(late.radius > early.radius);
        const graph = buildRoadGraph([-150, -75, 0, 75, 150]);
        const agents = [cop({ state: "search" }), cop({ state: "search" }), cop({ state: "search" }), cop({ state: "search" })];
        for (const agent of agents) agent.searchNode = pickSearchNode(graph, early, seen, agent, agents);
        assert.equal(new Set(agents.map((agent) => agent.searchNode)).size, agents.length);
    });

    it("POL-8: a fence scramble blinds cops for 1.6 s; blind cops neither see nor report", () =>
        withGame((game) => {
            const agent = contactRig(game);
            const place = () => Object.assign(agent, { x: 0, z: -8, speed: 0, rotation: Math.PI, losTimer: 0, leaving: false });
            place();
            game.step(1, idle());
            assert.equal(agent.state, "chase");
            game.runtime.police.scramble(agent.x, agent.z, 26);
            const seenAt = game.state.wanted.lastSeen.t;
            for (let i = 0; i < 90; i += 1) {
                place();
                game.step(1, idle());
                assert.equal(agent.state, "search");
            }
            assert.equal(game.state.wanted.lastSeen.t, seenAt);
            for (let i = 0; i < 20; i += 1) {
                place();
                game.step(1, idle());
            }
            assert.equal(agent.state, "chase");
        }));

    it("patrol at heat 0: cruises the lanes calmly and does not chase", () =>
        withGame((game) => {
            const agent = contactRig(game);
            game.runtime.setHeat(0);
            Object.assign(agent, { x: -2.3, z: -100, rotation: 0, speed: 0, leaving: false });
            const start = { x: agent.x, z: agent.z };
            let fastest = 0;
            for (let i = 0; i < 300; i += 1) {
                game.step(1, idle());
                assert.equal(agent.state, "patrol");
                fastest = Math.max(fastest, agent.speed);
            }
            assert.ok(Math.hypot(agent.x - start.x, agent.z - start.z) > 10, "it drives");
            assert.ok(fastest <= POLICE_UNITS[agent.unitType].idleSpeed, `calm (${fastest.toFixed(1)} m/s)`);
            assert.equal(game.state.nearestPoliceId, null, "no siren");
            assert.equal(game.state.wanted.lastSeen.t, -1);
        }));

    it("patrol at heat 0 with running spawns: a few patrol cars appear and join the chase when heat rises", () =>
        withGame((game) => {
            game.runtime.setHeat(0);
            const { police } = game.runtime.entities;
            game.step(300, idle());
            const patrols = police.filter((agent) => !agent.leaving);
            assert.equal(patrols.length, CONFIG.police.patrolUnits);
            assert.ok(patrols.every((agent) => agent.state === "patrol" && agent.unitType === "patrol"));
            game.runtime.setHeat(2);
            game.step(1, idle());
            assert.ok(patrols.every((agent) => !agent.leaving && agent.state !== "patrol"), "they join the chase");
        }));

    it("a standing player is rammed, not just shadowed", () =>
        withGame((game) => {
            const agent = contactRig(game);
            const player = game.state.player;
            Object.assign(agent, { x: 0, z: -40, rotation: 0, speed: 0 });
            game.runtime.placePlayer(0, -24, 0);
            player.health = 100;
            let steps = 0;
            while (steps < 600 && player.health >= 100) {
                game.step(1, idle());
                steps += 1;
            }
            assert.ok(player.health < 100, `no damage within 10 s (cop ${agent.state} at ${agent.speed.toFixed(1)} m/s)`);
        }));

    it("a standing player at heat 2 is arrested by the real police AI, not wrecked", () =>
        withGame((game) => {
            const { state } = game;
            game.runtime.setHeat(2);
            for (let i = 0; i < 3600 && state.running; i += 1) game.step(1, idle());
            assert.equal(state.run.result, "busted");
            assert.ok(state.player.health > 40, `health ${state.player.health}`);
        }));

    it("pickSirenTargets: nearest first, without unrevealed, leaving or patrolling cops (POL-9, AUD-M1)", () => {
        const a = cop({ id: "a", x: 30, z: 0 });
        const hidden = cop({ id: "hidden", x: 2, z: 0, revealed: false });
        const leaving = cop({ id: "leaving", x: 3, z: 0, leaving: true });
        const patrol = cop({ id: "patrol", x: 4, z: 0, state: "patrol" });
        const b = cop({ id: "b", x: 10, z: 0 });
        const out = [];
        const count = pickSirenTargets([a, hidden, leaving, patrol, b], { x: 0, z: 0 }, out);
        assert.deepEqual(out.slice(0, count).map((agent) => agent.id), ["b", "a"]);
        assert.equal(pickSirenTargets([hidden], { x: 0, z: 0 }, out), 0);
    });

    it("fair escape: a player hidden in a garage at heat 2 loses the cops", async () => {
        for (const bayIndex of [0, 3, 6]) {
            await withGame((game) => {
                const bay = game.world.covers[bayIndex];
                for (let i = 0; i < 360; i += 1) {
                    game.state.player.health = 100;
                    if (game.state.wanted.level !== 2) game.runtime.setHeat(2);
                    game.runtime.placePlayer(0, -24, 0);
                    game.step(1, idle());
                }
                let steps = 0;
                while (game.state.wanted.level > 0 && steps < 60 * 60) {
                    game.state.player.health = 100;
                    game.runtime.placePlayer(bay.x, bay.z, 0);
                    game.step(1, idle());
                    steps += 1;
                }
                console.log(`heat 2, hidden in garage ${bayIndex}: cops lost after ${(steps / 60).toFixed(1)} s`);
                assert.equal(game.state.wanted.level, 0, "escaped within 60 s");
            });
        }
    });

    it("cops are not trivially slow: at 15 m/s straight in the open they catch up", () =>
        withGame((game) => {
            const player = game.state.player;
            game.runtime.setHeat(2);
            let caught = -1;
            for (let i = 0; i < 38 * 60 && caught < 0; i += 1) {
                player.health = 100;
                if (game.state.wanted.level < 2) game.runtime.setHeat(2);
                game.runtime.placePlayer(0, -300 + i * 0.25, 0);
                Object.assign(player, { vx: 0, vz: 15, speed: 15, speedMag: 15 });
                game.step(1, idle());
                if (i > 120 && game.runtime.entities.police.some((agent) => !agent.leaving && Math.hypot(agent.x - player.x, agent.z - player.z) < 8)) caught = i / 60;
            }
            console.log(`heat 2, 15 m/s straight: first cop within 8 m after ${caught.toFixed(1)} s`);
            assert.ok(caught >= 0, "a cop catches up within 38 s");
        }));
});

// ---------------------------------------------------------------------------------------------------
// Phase 5: hazards, helicopter, near miss and close call, giving way to sirens, the boxin scenario.

const { CLOSE_CALL, createZoneVisit, stepZoneVisit, zoneCloseness } = await import("../src/scoring.js");
const { createStyle } = await import("../src/game/style.js");
const helicopterAi = await import("../src/ai/helicopter.js");
const { setupBoxin } = await import("../src/core/scenario.js");
const { createViewFrustum } = await import("../src/util/frustum.js");

/** A car driving north (+z) at `speed` passes a body at (x, z) moving with (vx, vz); returns the payouts. */
function passBy({ x, z, vx = 0, vz = 0, speed = 15, from = -20, touchAt = null }) {
    const visit = createZoneVisit();
    const player = { x: 0, z: from, vx: 0, vz: speed, rotation: 0 };
    const paid = [];
    for (let i = 0; i < 600; i += 1) {
        const t = i / 60;
        player.z = from + speed * t;
        const dx = x + vx * t - player.x;
        const dz = z + vz * t - player.z;
        const closest = stepZoneVisit(visit, CLOSE_CALL, player, dx, dz, vx, vz, touchAt !== null && i === touchAt);
        if (closest >= 0) paid.push({ closest, dz });
    }
    return paid;
}

describe("near miss and close call zones (TRAF-3, GP-NM1, SCORE-1)", () => {
    it("a fast sideways pass pays once, on leaving the zone, and closer passes pay more", () => {
        const paid = passBy({ x: 4, z: 0 });
        assert.equal(paid.length, 1);
        assert.ok(paid[0].dz < 0, "the body lies behind when it pays");
        assert.ok(Math.abs(paid[0].closest - 4) < 0.2);
        assert.ok(zoneCloseness(3, 3, 7) > zoneCloseness(5, 3, 7));
        assert.equal(passBy({ x: -4, z: 10, vz: -8 }).length, 1, "oncoming");
    });

    it("no payout after contact, when slow relative to the other, or when tailed", () => {
        // Contact happens about 1.2 s in (the body is level with the car).
        assert.equal(passBy({ x: 3, z: 0, touchAt: 80 }).length, 0, "touched");
        assert.equal(passBy({ x: 4, z: 0, vz: 10 }).length, 0, "relative speed of 5 m/s");
        assert.equal(passBy({ x: 3, z: -30, vz: 25, speed: 12, from: -10 }).length, 0, "overtaken from behind");
        assert.equal(passBy({ x: 4, z: 0, speed: 3, vz: -12, from: -5 }).length, 0, "nearly standing");
    });

    it("a fast pass that is not sideways pays nothing (the closest point lies ahead, not beside)", () => {
        // A body crossing the road ahead at 25 m/s while the player does 7 m/s: closest about 4 m, mostly in front.
        const visit = createZoneVisit();
        const player = { x: 0, z: -14, vx: 0, vz: 7, rotation: 0 };
        let closest = Infinity;
        let paid = 0;
        for (let i = 0; i < 300; i += 1) {
            const t = i / 60;
            player.z = -14 + 7 * t;
            const dx = -35.1 + 25 * t;
            const dz = -player.z;
            closest = Math.min(closest, Math.hypot(dx, dz));
            if (stepZoneVisit(visit, CLOSE_CALL, player, dx, dz, 25, 0, false) >= 0) paid += 1;
        }
        assert.ok(closest > 3 && closest < 5, `it is a close pass (${closest.toFixed(1)} m)`);
        assert.equal(paid, 0);
    });

    it("ramming a traffic car pays no near miss; a clean pass pays after it", async () => {
        for (const [offset, clean] of [[0, false], [3.6, true]]) {
            await withGame((game) => {
                const car = game.runtime.entities.traffic[0];
                arena(game);
                game.runtime.entities.traffic.push(car);
                game.runtime.setSpawnsFrozen(true);
                Object.assign(car, { naturalSpeed: 0, speed: 0 });
                game.runtime.trafficSystem.placeOnEdge(car, mainStreetLane(game.runtime.trafficSystem.graph).id, 30);
                const player = game.state.player;
                const yaw = Math.atan2(car.hx, car.hz);
                const rightX = -car.hz;
                const rightZ = car.hx;
                game.runtime.placePlayer(car.x - car.hx * 15 + rightX * offset, car.z - car.hz * 15 + rightZ * offset, yaw);
                const before = game.state.nearMiss.count;
                for (let i = 0; i < 150; i += 1) {
                    player.health = 100;
                    Object.assign(player, { vx: car.hx * 16, vz: car.hz * 16, speed: 16, speedMag: 16 });
                    game.step(1, idle());
                }
                assert.equal(game.state.nearMiss.count - before, clean ? 1 : 0, `offset ${offset}`);
            });
        }
    });

    it("contact with a cop does not raise closeCalls", () =>
        withGame((game) => {
            raiseHeat(game, 2);
            game.runtime.setSpawnsFrozen(true);
            const agent = game.runtime.entities.police[0];
            game.runtime.entities.police.length = 1;
            game.runtime.entities.traffic.length = 0;
            const before = game.state.stats.closeCalls;
            // Straight through the cop.
            for (let i = 0; i < 90; i += 1) {
                const z = -60 + i * 0.27;
                game.state.player.health = 100;
                game.runtime.placePlayer(0, z, 0);
                Object.assign(game.state.player, { vx: 0, vz: 16, speed: 16, speedMag: 16 });
                Object.assign(agent, { x: 0, z: -48, speed: 0 });
                game.step(1, idle());
            }
            assert.equal(game.state.stats.closeCalls, before);
        }));

    it("three close calls within 40 s stay possible on the real police", async () => {
        // One seed says little: the driver is blind to all but the nearest cop. Most of five runs must succeed.
        const seeds = [1337, 1, 2, 3, 4];
        const drive = (seed) => withGame((game) => {
            const player = game.state.player;
            const range = 30;
            let x = 3.5;
            let z = -range + 1;
            let direction = 1;
            // Ten seconds for the cops to arrive, then 3 close calls in 40 s.
            const closeCalls = () => game.state.stats.closeCalls;
            let before = 0;
            for (let i = 0; i < 50 * 60; i += 1) {
                if (i === 600) {
                    before = closeCalls();
                }
                player.health = 100;
                if (game.state.wanted.level !== 2) game.runtime.setHeat(2);
                if (z > range) direction = -1;
                if (z < -range) direction = 1;
                z += direction * 16 / 60;
                // Steer past the nearest cop ahead.
                let ahead = null;
                let best = 40;
                for (const agent of game.runtime.entities.police) {
                    const along = (agent.z - z) * direction;
                    if (along > -2 && along < best && Math.abs(agent.x - x) < 8) {
                        best = along;
                        ahead = agent;
                    }
                }
                if (ahead) {
                    const want = clampRange(ahead.x + (ahead.x > 0 ? -4.5 : 4.5), -6.5, 6.5);
                    x += clampRange(want - x, -0.15, 0.15);
                }
                game.runtime.placePlayer(x, z, direction > 0 ? 0 : Math.PI);
                Object.assign(player, { vx: 0, vz: direction * 16, speed: 16, speedMag: 16 });
                game.step(1, idle());
                if (i > 600 && closeCalls() >= before + 3) return (i - 600) / 60;
                if (i >= 600 + 40 * 60) break;
            }
            return null;
        }, { seed });
        const seconds = [];
        for (const seed of seeds) seconds.push(await drive(seed));
        console.log(`three close calls after (s): ${seconds.map((s) => s?.toFixed(1) ?? "not").join(", ")}`);
        assert.ok(seconds.filter((s) => s !== null).length >= 3, "three of five drivers make three close calls");
    });
});

const clampRange = (value, min, max) => Math.max(min, Math.min(max, value));

describe("roadblocks and spike strips (HAZ-1)", () => {
    /** Places the player on the main boulevard heading north and renders one step, so the camera follows. */
    const onBoulevard = (game, z, speed = 0) => {
        game.runtime.placePlayer(3.5, z, 0);
        Object.assign(game.state.player, { vx: 0, vz: speed, speed, speedMag: speed, health: 100 });
        game.runtime.cameraRig.snap();
        game.runtime.cameraRig.update(1 / 60);
    };

    it("a van sets no barrier when there is no road on the player's line", () =>
        withGame((game) => {
            game.runtime.setSpawnsFrozen(true);
            const van = { unitType: "van" };
            onBoulevard(game, -100);
            assert.equal(game.runtime.spawnRoadblock({ sourceAgent: van }), true);
            const block = game.runtime.entities.roadblocks.at(-1);
            assert.ok(Math.abs(block.x - 3.5) <= 6, "on his line");
            // Middle of a block, heading diagonally: the nearest road line is far from his line.
            game.runtime.placePlayer(37, 37, Math.PI / 4);
            assert.equal(game.runtime.spawnRoadblock({ sourceAgent: van }), false);
        }));

    it("a roadblock never spawns in the frustum, builds up over 0.6 s and leaves one side open", () =>
        withGame((game) => {
            game.runtime.setSpawnsFrozen(true);
            game.runtime.setHeat(3);
            const { roadblocks } = game.runtime.entities;
            game.camera.updateProjectionMatrix();
            const view = createViewFrustum(game.camera);
            let set = 0;
            for (let z = -250; z <= 100; z += 10) {
                onBoulevard(game, z, 14);
                if (!game.runtime.spawnRoadblock({ tactical: false })) continue;
                const block = roadblocks.pop();
                set += 1;
                view.invalidate();
                const distance = Math.hypot(block.x - game.state.player.x, block.z - game.state.player.z);
                assert.ok(!view.sees(block.x, block.z, 4) || distance >= 55, `in view at ${distance.toFixed(0)} m`);
                assert.ok(distance >= 30, `${distance.toFixed(1)} m away`);
                assert.ok(block.mesh.scale.y < 0.1, "starts flat");
                assert.ok(Math.abs(Math.abs(block.x) - 1.6) < 1e-9, "off the middle of the road");
                block.mesh.visible = false;
            }
            assert.ok(set > 20, `${set} set`);

            onBoulevard(game, -200);
            game.runtime.spawnRoadblock();
            const block = roadblocks.at(-1);
            game.step(18, idle());
            assert.ok(block.mesh.scale.y > 0.3 && block.mesh.scale.y < 0.8, `half built (${block.mesh.scale.y.toFixed(2)})`);
            game.step(30, idle());
            assert.equal(block.mesh.scale.y, 1);
            // Driving past on the open side does no harm; into the bar it does.
            const open = block.x > 0 ? -1 : 1;
            const hits = () => game.state.stats.roadblocks;
            const before = hits();
            game.runtime.placePlayer(open * 6, block.z, 0);
            game.step(1, idle());
            assert.equal(hits(), before, "the gap is drivable");
            game.runtime.placePlayer(block.x, block.z, 0);
            game.step(1, idle());
            assert.equal(hits(), before + 1);
        }));

    it("traffic queues in front of a roadblock", () =>
        withGame((game) => {
            const car = game.runtime.entities.traffic[0];
            arena(game);
            game.runtime.entities.traffic.push(car);
            game.runtime.setSpawnsFrozen(true);
            game.state.wanted.level = 0;
            const system = game.runtime.trafficSystem;
            system.placeOnEdge(car, mainStreetLane(system.graph).id, 2);
            Object.assign(car, { naturalSpeed: 6, speed: 6 });
            const x = car.x + car.hx * 25;
            const z = car.z + car.hz * 25;
            game.runtime.entities.roadblocks.push({ mesh: new THREE_LIB.Group(), x, z, radius: 3.9, life: 100, age: 1, cooldown: 0, bossOwned: true });
            game.runtime.placePlayer(car.x + 30, car.z, 0);
            game.step(600, idle());
            const gap = (x - car.x) * car.hx + (z - car.z) * car.hz;
            assert.ok(car.speed < 0.1 && gap > car.radius, `waits ${gap.toFixed(1)} m short at ${car.speed.toFixed(1)} m/s`);
        }));

    it("a spike strip lies 30-70 m ahead, shows half transparent and is armed only 8 m ahead or more", () =>
        withGame((game) => {
            game.runtime.setSpawnsFrozen(true);
            game.runtime.entities.traffic.length = 0;
            const { hazards } = game.runtime.entities;
            for (const speed of [0, 10, 20, 30]) {
                onBoulevard(game, -200, speed);
                assert.equal(game.runtime.spawnSpikeStrip(), true, `at ${speed} m/s`);
                const strip = hazards.pop();
                const ahead = strip.z - game.state.player.z;
                assert.ok(ahead >= 24 && ahead <= 70, `${ahead.toFixed(1)} m at ${speed} m/s`);
                assert.ok(strip.mesh.visible && strip.mesh.material.opacity < 0.6, "announced half transparent");
            }
            // Still far enough in front when the warning ends: armed.
            onBoulevard(game, -200, 0);
            game.runtime.spawnSpikeStrip();
            game.step(150, idle());
            assert.equal(hazards.length, 1);
            assert.ok(!(hazards[0].warn > 0), "armed");
            hazards.length = 0;
            // The player is 5 m short of it when the warning ends: it never arms.
            onBoulevard(game, -200, 0);
            game.runtime.spawnSpikeStrip();
            const strip = hazards[0];
            game.runtime.placePlayer(strip.x, strip.z - 5, 0);
            game.step(150, idle());
            assert.equal(hazards.length, 0);
        }));
});

describe("helicopter (HELI-1)", () => {
    const drive = (heli, seconds, player, covered = false) => {
        for (let i = 0; i < Math.round(seconds * 60); i += 1) {
            const before = { x: heli.x, z: heli.z };
            player.x += player.vx / 60;
            player.z += player.vz / 60;
            helicopterAi.stepHelicopter(heli, 1 / 60, player, covered);
            const speed = Math.hypot(heli.x - before.x, heli.z - before.z) * 60;
            assert.ok(speed <= helicopterAi.HELI_MAX_SPEED + 1e-6, `${speed.toFixed(1)} m/s`);
        }
    };
    const fresh = () => {
        const player = { x: 0, z: 0, vx: 0, vz: 0, rotation: 0 };
        const heli = helicopterAi.createHelicopterState();
        helicopterAi.activateHelicopter(heli, player);
        drive(heli, 6, player);
        return { heli, player };
    };

    it("finds a standing player and tracks; 1.2 s in cover give lost, then reacquire and track again", () => {
        const { heli, player } = fresh();
        assert.equal(heli.mode, "track");
        drive(heli, 1.1, player, true);
        assert.equal(heli.mode, "track", "not yet");
        drive(heli, 0.15, player, true);
        assert.equal(heli.mode, "lost");
        drive(heli, 3, player, true);
        assert.equal(heli.mode, "lost");
        for (let i = 0; i < 1800 && heli.mode === "lost"; i += 1) drive(heli, 1 / 60, player);
        assert.equal(heli.mode, "reacquire");
        for (let i = 0; i < 1800 && heli.mode !== "track"; i += 1) drive(heli, 1 / 60, player);
        assert.equal(heli.mode, "track");
    });

    it("a player faster than 15 m/s gets out of the light", () => {
        const { heli, player } = fresh();
        player.vz = 24;
        drive(heli, 8, player);
        assert.equal(heli.mode, "lost");
    });

    it("in the runtime the drawn light is the detecting circle, it reports the player and resets with the run", () =>
        withGame((game) => {
            game.runtime.setSpawnsFrozen(true);
            game.runtime.entities.traffic.length = 0;
            for (let i = 0; i < 360; i += 1) {
                game.state.player.health = 100;
                if (game.state.wanted.level !== 5) game.runtime.setHeat(5);
                game.runtime.placePlayer(3.5, -200, 0);
                game.step(1, idle());
            }
            const heli = game.state.helicopter;
            assert.equal(heli.detected, true);
            const disc = game.runtime.heliLight.userData.disc;
            assert.deepEqual([disc.position.x, disc.position.z, disc.scale.x], [heli.lightX, heli.lightZ, helicopterAi.HELI_LIGHT_RADIUS]);
            const seen = game.state.wanted.lastSeen;
            assert.ok(seen.t >= 0 && Math.hypot(seen.x - 3.5, seen.z + 200) < 1e-6, "ground units hear of it");
            assert.equal(game.state.wanted.level, 5);
            game.runtime.reset();
            assert.deepEqual([heli.active, heli.mode, heli.pressure, game.runtime.heliLight.visible], [false, "track", 0, false]);
        }));

    it("a lost helicopter finds a relocated player again once ground cops see him", () =>
        withGame((game) => {
            game.runtime.entities.traffic.length = 0;
            const { police } = game.runtime.entities;
            const stay = (x, z, steps, cop) => {
                for (let i = 0; i < steps; i += 1) {
                    game.state.player.health = 100;
                    if (game.state.wanted.level !== 5) game.runtime.setHeat(5);
                    game.runtime.placePlayer(x, z, 0);
                    if (cop) Object.assign(police[0], { x, z: z - 12, rotation: 0, speed: 0, blindTimer: 0, leaving: false });
                    game.step(1, idle());
                }
            };
            raiseHeat(game, 5);
            game.runtime.setSpawnsFrozen(true);
            police.length = 1;
            stay(3.5, -200, 120, false);
            // 400 m away with no cop near: lost.
            police[0].blindTimer = 1e9;
            stay(3.5, 200, 300, false);
            const heli = game.state.helicopter;
            assert.equal(heli.mode, "lost");
            stay(3.5, 200, 40 * 60, true);
            assert.equal(police[0].state, "chase");
            assert.notEqual(heli.mode, "lost", `the helicopter is ${Math.hypot(heli.x - 3.5, heli.z - 200).toFixed(0)} m away`);
        }));
});

describe("giving way to sirens", () => {
    it("a car pulls to the road edge for a chasing cop behind and returns to its lane", () =>
        withGame((game) => {
            raiseHeat(game, 2);
            const agent = game.runtime.entities.police[0];
            const car = game.runtime.entities.traffic[0];
            arena(game);
            game.runtime.entities.traffic.push(car);
            game.runtime.setSpawnsFrozen(true);
            const system = game.runtime.trafficSystem;
            const lane = mainStreetLane(system.graph);
            system.placeOnEdge(car, lane.id, 10);
            Object.assign(car, { naturalSpeed: 5, speed: 5 });
            game.runtime.placePlayer(car.x + 40, car.z, 0);
            const side = () => (car.x - car.tx) * -car.hz + (car.z - car.tz) * car.hx + car.yield;
            for (let i = 0; i < 90; i += 1) {
                game.runtime.entities.police.length = 0;
                system.update(1 / 60);
            }
            assert.equal(car.yield, 0);
            game.runtime.entities.police.push(agent);
            for (let i = 0; i < 90; i += 1) {
                Object.assign(agent, { state: "chase", revealed: true, leaving: false, speed: 12, rotation: Math.atan2(car.hx, car.hz), x: car.x - car.hx * 12, z: car.z - car.hz * 12 });
                system.update(1 / 60);
            }
            assert.ok(car.yield > 1.5 && side() > 1.5, `moved over ${car.yield.toFixed(2)} m`);
            assert.ok(car.speed > 1, "still rolling, no jam");
            game.runtime.entities.police.length = 0;
            for (let i = 0; i < 240; i += 1) system.update(1 / 60);
            assert.equal(car.yield, 0, "back in the lane");
        }));
});

describe("?scenario=boxin", () => {
    it("starts headless: the player in a dead end, three cops close in, nothing saved", () =>
        withGame((game) => {
            localStorage.clear();
            const scene = setupBoxin({ runtime: game.runtime, state: game.state, world: game.world });
            assert.ok(scene, "a fitting garage bay");
            assert.equal(scene.cops.length, 3);
            assert.equal(game.runtime.entities.police.length, 3);
            const { player } = game.state;
            assert.ok(Math.hypot(player.x - scene.garage.x, player.z - scene.garage.z) < 3, "in the bay");
            const distances = scene.cops.map((agent) => Math.hypot(agent.x - player.x, agent.z - player.z));
            assert.ok(distances.filter((d) => d < 16).length >= 2, `closing in: ${distances.map((d) => d.toFixed(0)).join(", ")} m`);
            assert.equal(game.state.screen, "playing");
            assert.ok(isSimulating(game.state), "not paused");
            game.clock.advance(5000);
            game.step(5, idle());
            assert.equal(localStorage.getItem(save.PROFILE_KEY), null, "the profile is not written");
        }));
});

// ---------------------------------------------------------------------------------------------------
// Draw budgets of the plan for the main pass, estimated headless on the bench poses (countDrawables).
describe("Phase 5 draw budget: bench poses with the cops near the player", () => {
    // Regression ceilings. The peak depends on where the cops and traffic of the seeded run happen to stand: six
    // shifted bench seeds of the Phase 6b build gave low 155..177 and mobile 131..154. The plan's value for mobile
    // (110) is reported below as TODO, never faked.
    const BUDGET = { high: 250, low: 160, mobile: 140 };
    const PLAN = { high: 250, low: 160, mobile: 110 };
    const peaks = {};

    it("core and docks poses stay within the draw budget on every tier", async () => {
        const bench = await import("../src/core/bench.js");
        for (const tier of quality.QUALITY_TIERS) {
            await withGame((game) => {
                const { renderer, post } = stubPipeline(game);
                post.setQuality(tier);
                game.post.setQuality(tier);
                applyFarPlane(game.scene, game.camera);
                const context = { ...game, renderer, post, countDrawables: () => renderModule.countDrawables(game.scene, game.camera) };
                for (const scene of ["core", "docks"]) {
                    peaks[`${scene} ${tier}`] = bench.runPoseBench(context, { scene, seed: DEFAULT_SEED }).totals.drawables.max;
                }
            }, { tier });
        }
        setNpcShadowsEnabled(true);
        setHeadlightSpotEnabled(true);
        console.log(`drawables bench peaks: ${JSON.stringify(peaks)}`);
        for (const [name, peak] of Object.entries(peaks)) {
            const tier = name.split(" ")[1];
            assert.ok(peak <= BUDGET[tier], `${name}: ${peak} draws (budget ${BUDGET[tier]})`);
        }
    });

    it("a stored camera choice changes neither the measured view nor the player's settings", async () => {
        const bench = await import("../src/core/bench.js");
        const measure = (settings) => withGame((game) => {
            const { renderer, post } = stubPipeline(game);
            game.state.settings = settings;
            const context = { ...game, renderer, post, countDrawables: () => renderModule.countDrawables(game.scene, game.camera) };
            return bench.runPoseBench(context, { scene: "core", seed: DEFAULT_SEED }).poses.map((pose) => pose.drawables);
        });
        const stored = { cameraMode: "far", camera: "north", shake: 0.5, reducedMotion: true };
        const far = await measure(stored);
        assert.deepEqual(far, await measure({ cameraMode: "normal", camera: "chase", shake: 1, reducedMotion: false }));
        assert.deepEqual(stored, { cameraMode: "far", camera: "north", shake: 0.5, reducedMotion: true });
    });

    it("core and docks poses stay within the plan's draw budget (plan target)", { todo: "mobile exceeds it (131 to 134 draws on the core poses)" }, () => {
        for (const [name, peak] of Object.entries(peaks)) {
            const limit = PLAN[name.split(" ")[1]];
            assert.ok(peak <= limit, `${name}: ${peak} draws (plan ${limit})`);
        }
    });
});

// ---------------------------------------------------------------------------------------------------
// Phase 5 acceptance: 120 s of heat 5 against a driver that circles the inner streets at 20 m/s.

describe("Phase 5 acceptance: heat 5 for 120 s", () => {
    const STEPS = 120 * 60;
    const SPEED = 20;
    // A 300 x 300 m loop on four street lines, clockwise from the south-west corner.
    const LOOP = [[-150, -150], [150, -150], [150, 150], [-150, 150]];
    let run = null;

    /** Puts the player `travelled` m along the loop, driving at SPEED. */
    function drive(player, travelled) {
        const side = 300;
        const leg = Math.floor(travelled / side) % 4;
        const [ax, az] = LOOP[leg];
        const [bx, bz] = LOOP[(leg + 1) % 4];
        const t = (travelled % side) / side;
        const dirX = (bx - ax) / side;
        const dirZ = (bz - az) / side;
        player.x = ax + (bx - ax) * t;
        player.z = az + (bz - az) * t;
        player.rotation = Math.atan2(dirX, dirZ);
        player.vx = dirX * SPEED;
        player.vz = dirZ * SPEED;
        player.speed = SPEED;
        player.speedMag = SPEED;
        player.health = 100;
    }

    before(async () => {
        run = await withGame((game) => {
            const { runtime, state } = game;
            // A measuring drive on a fixed loop: no arrest while the script holds the car among the cops.
            runtime.setBustEnabled(false);
            const { police, traffic, roadblocks, hazards } = runtime.entities;
            const view = createViewFrustum(game.camera);
            const input = idle();
            const seen = new Set();
            // Spike strips by object: whether they became real and how close the player came while they were.
            const spikes = new Map();
            const result = { overlapSteps: 0, spawned: 0, visibleSpawns: 0, nan: 0, tooMany: 0, maxActive: 0, maxRoadblocks: 0 };
            drive(state.player, 0);
            runtime.placePlayer(state.player.x, state.player.z, state.player.rotation);
            runtime.setHeat(5);
            for (let step = 0; step < STEPS; step += 1) {
                drive(state.player, (step * SPEED) / 60);
                if (state.wanted.level !== 5) runtime.setHeat(5);
                // The planes of the picture on screen before this step: what a new cop must not appear in.
                view.invalidate();
                view.sees(0, 0, 0);
                game.step(1, input);

                let active = 0;
                let overlapping = false;
                for (let i = 0; i < police.length; i += 1) {
                    const agent = police[i];
                    if (!agent.leaving) active += 1;
                    if (!seen.has(agent.id)) {
                        seen.add(agent.id);
                        result.spawned += 1;
                        // prevX/prevZ of a cop born in this step are its spawn spot.
                        if (view.sees(agent.prevX, agent.prevZ, agent.radius)) result.visibleSpawns += 1;
                    }
                    for (let j = i + 1; j < police.length; j += 1) {
                        const other = police[j];
                        if (agent.radius + other.radius - Math.hypot(agent.x - other.x, agent.z - other.z) > 0.3) overlapping = true;
                    }
                }
                if (overlapping) result.overlapSteps += 1;
                const allowed = Math.min(CONFIG.police.maxCount, HEAT_TIERS[5].police + state.wanted.bonusUnits);
                if (active > allowed) result.tooMany += 1;
                result.maxActive = Math.max(result.maxActive, active);
                result.maxRoadblocks = Math.max(result.maxRoadblocks, roadblocks.length);

                for (const list of [police, traffic, roadblocks, hazards]) {
                    for (const item of list) if (!Number.isFinite(item.x) || !Number.isFinite(item.z) || Number.isNaN(item.speed ?? 0)) result.nan += 1;
                }
                if (![state.player.x, state.player.z, state.player.vx, state.player.vz, state.score, state.helicopter.x, state.helicopter.z].every(Number.isFinite)) result.nan += 1;

                for (const hazard of hazards) {
                    if (hazard.kind !== "spike") continue;
                    if (!spikes.has(hazard)) spikes.set(hazard, { armed: false, closest: Infinity });
                    const record = spikes.get(hazard);
                    if (hazard.warn > 0) continue;
                    record.armed = true;
                    record.closest = Math.min(record.closest, Math.hypot(hazard.x - state.player.x, hazard.z - state.player.z));
                }
                // A strip that was hit is removed in the same step it is touched.
                for (const [hazard, record] of spikes) {
                    if (record.armed && !record.gone && !hazards.includes(hazard)) {
                        record.gone = true;
                        record.closest = Math.min(record.closest, Math.hypot(hazard.x - state.player.x, hazard.z - state.player.z));
                    }
                }
            }
            result.screen = state.screen;
            result.spikes = spikes.size;
            // Near: the strip's own radius plus a car's length of margin. Hit: removed by contact.
            result.spikesNear = [...spikes.values()].filter((record) => record.closest < 3.2 + 4).length;
            const reach = 3.2 + (state.player.radius ?? CONFIG.player.radius);
            // The driver moved up to one step (SPEED / 60) since the contact was measured.
            result.spikesHit = [...spikes.values()].filter((record) => record.gone && record.closest < reach + SPEED / 60).length;
            return result;
        });
        console.log(`acceptance heat 5: ${JSON.stringify(run)}`);
    });

    it("cops overlap by more than 0.3 m in at most 2 % of the steps", () => {
        assert.equal(run.screen, "playing");
        assert.ok(run.overlapSteps <= STEPS * 0.02, `${run.overlapSteps} of ${STEPS} steps`);
    });

    it("no cop appears inside the view", () => {
        assert.ok(run.spawned >= 14, `${run.spawned} cops appeared`);
        assert.equal(run.visibleSpawns, 0);
    });

    it("spike strips reach a driver at 20 m/s", () => {
        assert.ok(run.spikes > 0, "strips were laid");
        assert.ok(run.spikesHit > 0, `${run.spikesHit} hit, ${run.spikesNear} of ${run.spikes} hit or near`);
    });

    it("stays finite and never has more units than allowed", () => {
        assert.equal(run.nan, 0);
        assert.equal(run.tooMany, 0, `up to ${run.maxActive} active cops`);
        assert.ok(run.maxRoadblocks <= CONFIG.police.roadblockMax, `${run.maxRoadblocks} roadblocks`);
    });
});

describe("getaway against the real police (Phase 6c: GP-ESCAPE-MISSION)", () => {
    // A simple bot (lib/getawayBot.mjs): real physics and police, bust enabled, no health cheats. Most of its
    // losses are wrecks, so the rate measures the bot's driving as much as the job; the floor only says the job
    // can be done. Seeds are fixed in advance, none left out.
    it("a headless bot shakes the cops off and hands in (seeds 1..5 and 1337)", async () => {
        const { runGetaway } = await import("./lib/getawayBot.mjs");
        const runs = [];
        for (const seed of [1, 2, 3, 4, 5, 1337]) runs.push(await runGetaway(seed));
        const done = runs.filter((run) => run.result === "done");
        console.log(`getaway bot: ${done.length}/${runs.length} ${JSON.stringify(runs)}`);
        assert.ok(done.length >= 2, `${done.length} of ${runs.length} getaways completed`);
        for (const run of done) assert.ok(run.lostAt !== null && run.heat >= 2, `seed ${run.seed}: cops shaken off at heat 2 or more`);
    });
});

// Re-recorded with Phase 6b (run loop, then exploits, witnesses and balancing; first: b42a4fb, before the 6a
// split). Re-recorded with Phase 6c (jobs replace the old missions, convoys need three hits;
// then races on E with an entry fee, job pay, start district and prices; then the style system and the removal of
// scanner zones, last chance and the in-run garage key; upgrade prices back to the pre-6c values; Phase 7: the
// garage opened from the results returns to the results, and the menu's rooftop camera changes what counts as
// on screen during the fly-in of a run started from the menu; both move the last checkpoints only; then the popup types
// and German texts that are part of the state: race popups, KNAPP!, PROVOZIERT, the tier unlock names, Ketten-Prämie). A refactoring must
// reproduce them; only a phase that changes the game on purpose may record new ones.
const GOLDEN_HASHES = {
    1337: { final: "84ff4372", checkpoints: "6f9cab65 69a32f95 cb368dc7 7f7cce74 0f4b947d 558eca3f b422f1e4 314f4bfa 39b6dec7 32d7cc61 01e3ffca f7bf9fc9 da25974f 0a7ff736 ce5035e2 dd4c4b80 7f794955 520af45a 598bba3d 8536f506 921e5293 05b01a52 4538b82d 119b7130 c778c25d 1e8a8011 45fabe4b 65fad386 d9abb9a4" },
    42: { final: "22d95ae6", checkpoints: "257c04e5 fbbf6e3a a478c1b2 172d551d d774dddb 3ee09ac5 012a1efe 40f068bc 095892df e50ea2d0 39160785 d82156b4 03eb5d2c 6b32481c c94c9b50 67273603 f3f30470 3daa5040 b5d4d96b 61b83d1e b171e77f 5b58eba3 ad5b36c4 5784f76d e8add2de d59894bd 6230e9d7 dcf6273f beedf2d0 45e5f773 468260ab e55fa00c aa9c9dc5" },
    7: { final: "2038637a", checkpoints: "73531c6c 00536b24 c84f2908 be551f41 b2b76d1b a1b941b7 a518b4de 6d9c766e abeaa3d9 613acfc9 cdaf4656 0b06214c 4b3b69de 58daab8f 42524701 14d3a5d4 76f1dd95 4815e83e a3888b93 90a6c935 660c17b1 8d3054b7 e0257eee 1611a6f8 302fe597 35f56bb8 4e94c7cf a02c071c 05ca94f2" },
};
const GOLDEN_PATHS = ["pickup", "tag", "garageOpen", "repair", "turnIn", "fail", "retry", "roadblock", "spike", "helicopter", "emp", "safehouse", "slipstream", "driftNitro",
    "destroy:crate", "destroy:lamp", "hazard", "closure", "raceStart", "race", "pause", "gameOver", "restart", "bank", "bust"];

goldenSuite("golden run (Phase 6a: the split changes no behaviour)");

/** The golden run of every seed in its own process (`flags`: --models) against GOLDEN_HASHES. */
function goldenSuite(name, flags = []) { describe(name, () => {
    const script = fileURLToPath(new URL("./lib/goldenRun.mjs", import.meta.url));
    const runs = new Map();
    before(async () => {
        const run = promisify(execFile);
        await Promise.all(Object.keys(GOLDEN_HASHES).map(async (seed) => {
            const { stdout } = await run(process.execPath, [script, seed, ...flags]);
            runs.set(seed, JSON.parse(stdout));
        }));
    });

    for (const [seed, expected] of Object.entries(GOLDEN_HASHES)) {
        it(`seed ${seed} reproduces every checkpoint and the final hash`, () => {
            const run = runs.get(seed);
            assert.ok(run.steps >= 3600, `${run.steps} steps`);
            assert.equal(run.checkpoints.map(([, hash]) => hash).join(" "), expected.checkpoints);
            assert.equal(run.final, expected.final);
            for (const path of GOLDEN_PATHS) assert.ok(run.paths[path] > 0, `the script reaches "${path}"`);
            if (flags.includes("--models")) assert.deepEqual(run.models, { cars: "geladen", traffic: "geladen" });
        });
    }
}); }

describe("screens (Phase 6a: FLOW-P, BUG-R4, BUG-UI1)", () => {
    const fresh = (screen = "playing") => {
        const state = { screen, running: true };
        const bus = createEventBus();
        const changes = [];
        bus.on("screen", ({ from, to }) => changes.push(`${from}>${to}`));
        return { state, changes, screens: createScreens({ state, bus }) };
    };

    it("only a run pauses; the simulation runs on the playing screen alone", () => {
        const { state, changes, screens } = fresh();
        assert.equal(isSimulating(state), true);
        assert.equal(screens.togglePause(), true);
        assert.deepEqual([state.screen, isSimulating(state), inRun(state.screen)], ["paused", false, true]);
        assert.equal(screens.pause(), false, "already paused");
        screens.resume();
        assert.deepEqual(changes, ["playing>paused", "paused>playing"]);
        for (const screen of ["menu", "garage", "results"]) {
            const other = fresh(screen);
            assert.equal(other.screens.togglePause(), false, `no pause on ${screen}`);
            assert.equal(other.screens.resume(), false);
            assert.equal(other.state.screen, screen);
            assert.equal(isSimulating(other.state), false);
        }
        assert.deepEqual([...SCREENS], ["menu", "playing", "paused", "garage", "results"]);
        assert.throws(() => screens.set("gameover"), /unknown screen/);
    });

    it("the garage returns to the run it was opened from or to the results, else to the menu", () => {
        for (const [from, back] of [["playing", "playing"], ["paused", "playing"], ["menu", "menu"], ["results", "results"]]) {
            const { state, screens } = fresh(from);
            screens.openGarage();
            screens.openGarage();
            screens.closeGarage();
            assert.equal(state.screen, back, `from ${from}`);
        }
    });

    it("garage keys: menu and garage only, never in a run or on the results", () => {
        const allowed = (screen) => garageKeysAllowed({ screen });
        assert.deepEqual(SCREENS.filter(allowed), ["menu", "garage"]);
    });

    it("each screen shows its own overlay and makes the others inert", () => {
        const ui = { mainMenu: createStubElement(), pauseOverlay: createStubElement(), garagePanel: createStubElement(), gameOver: createStubElement() };
        for (const screen of SCREENS) {
            syncScreenDom(ui, screen);
            for (const [owner, key] of SCREEN_ROOTS) {
                assert.equal(ui[key].classList.contains("show"), owner === screen, `${key} on ${screen}`);
                assert.equal(ui[key].inert, owner !== screen, `${key} inert on ${screen}`);
            }
        }
    });

    it("UX-R5: the hidden drawer is inert and Space in the run has no focused garage button to click", async () => {
        const { document } = dom;
        try {
            await withGame((game) => {
                const { ui, runtime, state } = game;
                let clicks = 0;
                const button = createStubElement("button");
                button.click = () => { clicks += 1; };
                button.blur = () => { document.activeElement = null; };
                ui.garagePanel.contains = (element) => element === button;
                game.step(1, idle());
                assert.equal(ui.garagePanel.inert, true, "closed drawer: not focusable");

                const garage = poi("garage");
                runtime.placePlayer(garage.x, garage.z, 0);
                game.step(1, idle());
                game.step(1, idle().press("e"));
                assert.deepEqual([state.screen, ui.garagePanel.inert], ["garage", false]);
                document.activeElement = button;
                game.step(1, idle().press("g"));
                assert.deepEqual([state.screen, ui.garagePanel.inert], ["playing", true]);
                // A browser turns Space into a click on the focused button: there is none left.
                document.activeElement?.click();
                assert.deepEqual([document.activeElement, clicks], [null, 0]);

                // Leaving a hidden overlay drops the focus too, also without entering the run.
                runtime.openMenu();
                runtime.openGarage();
                document.activeElement = button;
                runtime.closeGarage();
                assert.deepEqual([state.screen, document.activeElement], ["menu", null]);
            });
        } finally {
            document.activeElement = null;
        }
    });
});

describe("toasts (Phase 6a: UX-STATUS-1)", () => {
    it("a flavor message never replaces a critical one", () => {
        const notifier = createNotifier();
        notifier.notify("Mission gescheitert", { priority: "critical", duration: 8 });
        notifier.notify("Kisten zerplatzt", { priority: "flavor", duration: 1.4 });
        notifier.notify("Wetterwechsel", { duration: 1.8 });
        assert.equal(notifier.top().text, "Mission gescheitert");
        notifier.tick(9);
        assert.equal(notifier.top(), null, "waiting messages age while hidden");
    });

    it("flavor with the same key does not replace a critical toast, info does", () => {
        const notifier = createNotifier();
        notifier.notify("Rennen gestartet", { priority: "critical", duration: 3, key: "race" });
        assert.equal(notifier.notify("Staub", { priority: "flavor", key: "race" }), false);
        assert.equal(notifier.top().text, "Rennen gestartet");
        notifier.notify("Checkpoint 2", { priority: "info", key: "race" });
        assert.deepEqual(notifier.list.map((toast) => toast.text), ["Checkpoint 2"]);
    });

    it("the same key updates the toast instead of stacking", () => {
        const notifier = createNotifier();
        notifier.notify("Near-Miss Streak x3", { priority: "flavor", duration: 1.4, key: "near-miss" });
        notifier.tick(1);
        notifier.notify("Near-Miss Streak x4", { priority: "flavor", duration: 1.4, key: "near-miss" });
        assert.equal(notifier.list.length, 1);
        assert.deepEqual([notifier.top().text, notifier.top().timer], ["Near-Miss Streak x4", 1.4]);
    });

    it("at most three wait: the weakest gives way, a weaker newcomer is dropped", () => {
        const notifier = createNotifier();
        for (const text of ["a", "b", "c"]) notifier.notify(text, { priority: "info" });
        assert.equal(notifier.notify("flavor", { priority: "flavor" }), false);
        notifier.notify("d", { priority: "critical" });
        assert.deepEqual(notifier.list.map((toast) => toast.text), ["b", "c", "d"]);
        assert.equal(notifier.list.length, MAX_TOASTS);
    });

    it("the toast stack shows up to three, the most important first, and empties when nothing waits", () =>
        withGame((game) => {
            const { ui, runtime } = game;
            const shown = () => ui.toastItems.map((item) => [item.textContent, item.className]);
            game.step(1, idle());
            runtime.notifier.clear();
            runtime.notify("Schild umgerissen.", { priority: "flavor", duration: 1.4 });
            runtime.notify("LETZTER AUSWEG", { priority: "critical", duration: 0.5 });
            runtime.notify("Paket geladen.", { duration: 1.4 });
            game.step(4, idle());
            assert.deepEqual(shown(), [["LETZTER AUSWEG", "toast show critical"], ["Paket geladen.", "toast show info"], ["Schild umgerissen.", "toast show flavor"]]);
            game.step(40, idle());
            assert.deepEqual(shown().map(([text]) => text), ["Paket geladen.", "Schild umgerissen.", ""], "the expired one leaves, the others move up");
            runtime.notifier.clear();
            game.step(4, idle());
            assert.deepEqual(shown(), [["", "toast"], ["", "toast"], ["", "toast"]]);
        }));

    it("the toast stack is an aria-live region and the single status line is gone", () => {
        const read = (path) => readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");
        assert.match(read("ui/toasts.js"), /id="toasts" role="status" aria-live="polite"/);
        for (const path of [...uiModules, "state.js", "systems.js", "core/notify.js", "game/frameLoop.js", "styles.css"]) {
            assert.doesNotMatch(read(path), /statusMessage|statusTimer|syncStatus|#status\b/, path);
        }
    });
});

/** data-point values of the driving HUD's markup: what a player can read while driving. */
const drivingPoints = () => [...DRIVING_MARKUP.matchAll(/data-point="([^"]+)"/g)].flatMap((match) => match[1].split(" "));

describe("driving HUD and input glyphs (Phase 7: HUD-OVERLOAD-1, UX-ESCAPE-1, INPUT-RETRY-X)", () => {
    it("at most 15 data points while playing, and the dropped ones are gone", () => {
        const points = drivingPoints();
        assert.equal(new Set(points).size, points.length, "each value is shown once");
        assert.ok(points.length <= 15, `${points.length} data points: ${points.join(", ")}`);
        for (const needed of ["speed", "nitro", "health", "heat", "escape", "bust", "loot", "combo", "drift", "minimap"]) {
            assert.ok(points.includes(needed), needed);
        }
        for (const gone of ["score", "bestScore", "carName", "nearestPoi", "contractLabel", "contractProgress", "districtName", "weatherName", "eventLabel", "cash"]) {
            assert.equal(DRIVING_MARKUP.includes(`id="${gone}"`), false, `${gone} is not on the driving HUD`);
        }
    });

    it("every HUD value written while driving belongs to the driving markup or a transient message", () =>
        withGame((game) => {
            const { ui, runtime, state } = game;
            runtime.setHeat(3);
            state.run.loot = 100;
            game.step(120);
            const written = Object.keys(ui).filter((key) => !key.startsWith("_") && ui[key]?.textContent);
            const transient = ["popup", "popupPrev", "actionPrompt", "tip", "restartHint", "muteBtn"];
            for (const key of written) assert.ok(DRIVING_MARKUP.includes(`id="${key}"`) || transient.includes(key), `${key} is written while driving`);
        }));

    it("the escape state reads GESEHEN, SUCHE or IN DECKUNG, with the bar at decay / heatDecayDelay", () =>
        withGame((game) => {
            const { state, ui, runtime, world } = game;
            runtime.setSpawnsFrozen(true);
            runtime.entities.police.length = 0;
            const show = () => {
                state.screen = "paused";
                for (let i = 0; i < 4; i += 1) game.step(1, idle());
            };
            Object.assign(state.wanted, { level: 2, status: "SEARCH", decay: heatDecayDelay(CONFIG.police.decayDelay, 2) / 2 });
            show();
            assert.equal(ui.sightText.textContent, "SUCHE");
            assert.equal(ui.escapeFill.style.transform, "scaleX(0.5)");
            assert.equal(ui.escapeBar.classList.contains("show"), true);
            const bay = world.anchors.pois.find((entry) => entry.id === "safehouse");
            runtime.placePlayer(bay.x, bay.z, 0);
            show();
            assert.equal(ui.sightText.textContent, "IN DECKUNG");
            state.wanted.status = "CHASE";
            show();
            assert.deepEqual([ui.sightText.textContent, ui.escapeBar.classList.contains("show")], ["GESEHEN", false]);
        }));

    it("promptKey names the control of the keyboard (with custom keys), the pad and touch", () => {
        assert.deepEqual(["interact", "push", "handbrake", "nitro", "pause", "restart"].map((action) => promptKey(action, "keyboard")), ["E", "F", "Leertaste", "Shift", "P", "R"]);
        assert.deepEqual(["interact", "push", "handbrake", "nitro", "throttle", "pause"].map((action) => promptKey(action, "pad")), ["X", "R3", "B", "A", "RT", "Start"]);
        assert.deepEqual(["interact", "push", "handbrake", "nitro"].map((action) => promptKey(action, "touch")), [TOUCH_LABELS.interact, "WEITER", "DRIFT", "N2O"]);
        const text = promptText((cost) => `${promptKey("interact")} für $${cost}`);
        assert.equal(text(5), "E für $5");
        setPromptBindings(rebind(DEFAULT_BINDINGS, "interact", "x"));
        assert.equal(text(5), "X für $5", "a rebind rebuilds the cached prompt");
        assert.ok(controlRows("keyboard").some(([key, label]) => key === "X" && label === "Interagieren"));
        setPromptBindings(DEFAULT_BINDINGS);
        setInputDevice("touch");
        assert.equal(text(5), "AKTION für $5");
        assert.equal(ONBOARDING_STEPS.at(-1).text.includes("AKTION"), true, "the tour follows the device");
        assert.equal(controlRows("pad").some(([key]) => key === "X"), true);
    });

    it("the device used last drives the prompts in the game", () =>
        withGame((game) => {
            const { state, runtime, world } = game;
            const input = createInput({ onRestart() {}, onSwitchCar() {} });
            setInputDevice("keyboard");
            const garage = world.anchors.pois.find((entry) => entry.id === "garage");
            runtime.entities.pickups.length = 0;
            runtime.placePlayer(garage.x, garage.z, 0);
            game.step(1, idle());
            assert.equal(state.actionPrompt, "E Garage öffnen");
            const buttons = Array.from({ length: 16 }, (_, i) => ({ pressed: i === PAD.y }));
            const getGamepads = navigator.getGamepads;
            navigator.getGamepads = () => [{ connected: true, axes: [0, 0], buttons }];
            try {
                input.update(1 / 60);
            } finally {
                navigator.getGamepads = getGamepads;
            }
            game.step(1, idle());
            assert.equal(state.actionPrompt, "X Garage öffnen");
            fireEvent(window, "keydown", { key: "w", target: null });
            game.step(1, idle());
            assert.equal(state.actionPrompt, "E Garage öffnen");
            fireEvent(window, "keyup", { key: "w", target: null });
        }));

    it("no prompt or tip text writes a key name itself", () => {
        for (const path of ["game/pois.js", "game/events.js", "systems/missions.js", "onboarding.js", ...uiModules]) {
            const source = readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");
            assert.doesNotMatch(source, /[`"'](E|F) [A-ZÄÖÜ]|drück(en)? (E|F)\b|Leertaste halten|WASD/, path);
        }
    });

    it("stylesheet: token colours only, type at least 11 px, motion on opacity and transform, off when reduced", () => {
        const css = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
        const rules = css.replace(/:root\s*\{[^}]*\}/, "");
        assert.doesNotMatch(rules, /#[0-9a-fA-F]{3,8}\b(?![\w-]*\s*\{)|rgba?\(|hsla?\(/, "colours come from :root tokens");
        for (const [, size] of css.matchAll(/font(?:-size)?:[^;]*?(\d+(?:\.\d+)?)px/g)) assert.ok(Number(size) >= 11, `${size}px text`);
        assert.match(css, /--t-fast: 120ms;[\s\S]*--t-screen: 240ms;/);
        for (const [, value] of css.matchAll(/transition:\s*([^;]+);/g)) {
            assert.match(value, /^(none !important|(opacity|transform) var\(--t-(fast|screen)\)[^,]*)$/, `transition: ${value}`);
        }
        assert.match(css, /prefers-reduced-motion: reduce/);
        assert.match(css, /body\.reduced-motion \*/);
        assert.match(css, /font-variant-numeric: tabular-nums/);
    });

    it("the layout check reports overlaps, the car, off-screen, small and clipped text and small targets", () => {
        const box = (name, left, top, width, height, more = {}) => ({ name, rect: { left, top, right: left + width, bottom: top + height, width, height }, ...more });
        const report = analyzeLayout({
            viewport: { width: 400, height: 300 },
            blocks: [box("job", 0, 0, 100, 50), box("popups", 50, 40, 200, 100), box("drive", 300, 200, 90, 90)],
            texts: [box("#a", 0, 60, 50, 10, { fontSize: 9, clipped: false }), box("#b", 380, 60, 50, 12, { fontSize: 12, clipped: true })],
            targets: [box("#btn", 10, 200, 30, 44)],
            car: { left: 180, top: 100, right: 220, bottom: 180 },
        });
        assert.deepEqual(report.overlaps.map((entry) => `${entry.a}+${entry.b}`), ["job+popups", "popups+car"]);
        assert.deepEqual(report.outside, ["#b"]);
        assert.deepEqual(report.smallText, ["#a 9px"]);
        assert.deepEqual(report.clipped, ["#b"]);
        assert.deepEqual(report.smallTargets, ["#btn 30x44"]);
    });
});

describe("event bus and modes (Phase 6a)", () => {
    it("subscribers get the payload until they unsubscribe", () => {
        const bus = createEventBus();
        const seen = [];
        const off = bus.on("x", (value) => seen.push(value));
        bus.emit("x", 1);
        bus.emit("y", 2);
        off();
        bus.emit("x", 3);
        assert.deepEqual(seen, [1]);
    });

    it("one mode at a time: it ends on its own or is aborted", () => {
        const calls = [];
        let running = false;
        const host = createModeHost();
        host.register("demo", {
            enter: (value) => { running = true; calls.push(`enter ${value}`); },
            update: () => calls.push("update"),
            exit: () => calls.push("exit"),
            isActive: () => running,
            hud: () => "demo",
        });
        host.update(1);
        host.start("demo", 1);
        assert.deepEqual([host.activeId, host.hud()], ["demo", "demo"]);
        host.update(1);
        running = false;
        host.update(1);
        assert.deepEqual([host.activeId, host.hud()], [null, null], "finished modes drop out");
        host.start("demo", 2);
        host.stop();
        host.stop();
        assert.deepEqual(calls, ["enter 1", "update", "update", "enter 2", "exit"]);
    });

    it("the race runs as a mode and a run reset aborts it", () =>
        withGame((game) => {
            const { runtime, state } = game;
            runtime.modes.start("race", { x: state.player.x, z: state.player.z });
            game.step(1, idle());
            assert.equal(runtime.modes.activeId, "race");
            assert.ok(runtime.modes.hud().total > 0);
            runtime.reset();
            assert.deepEqual([runtime.modes.activeId, state.race], [null, null]);
        }));
});

describe("architecture (Phase 6a: HEALTH-1)", () => {
    const read = (path) => readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");
    const gameFiles = readdirSync(new URL("../src/game/", import.meta.url)).map((file) => `game/${file}`);

    it("systems.js is wiring only (under 300 lines)", () => {
        const lines = read("systems.js").split("\n").length;
        assert.ok(lines < 300, `${lines} lines`);
    });

    it("no simulation module calls Math.random itself (core/rng.js random() is the one source)", () => {
        // audio.js only shapes sound (noise buffers, loop offsets); core/rng.js owns the generator.
        const allowed = new Set(["audio.js", "core/rng.js"]);
        const files = readdirSync(new URL("../src/", import.meta.url), { recursive: true })
            .map((file) => file.replaceAll("\\", "/"))
            .filter((file) => file.endsWith(".js") && !allowed.has(file));
        assert.ok(files.includes("game/spawnDirector.js") && files.includes("systems/police.js"), "the scan is recursive");
        for (const file of files) {
            const code = read(file).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
            assert.doesNotMatch(code, /Math\.random/, file);
        }
    });

    it("resetRunState is pure: a used state starts over like a fresh one, without drawing randomness", async () => {
        const { resetRunState } = await import("../src/game/runReset.js");
        const spawn = { x: 0, z: 0, rotation: 0 };
        const used = createInitialState();
        Object.assign(used.player, { speed: 30, vx: 5, health: 1 });
        used.wanted.level = 4;
        used.combo.chain = 7;
        used.stats.pickups = 9;
        used.weather.mode = "storm";
        const fresh = createInitialState();
        const native = Math.random;
        Math.random = () => assert.fail("resetRunState draws randomness");
        try {
            resetRunState(used, spawn);
            resetRunState(fresh, spawn);
        } finally {
            Math.random = native;
        }
        assert.deepEqual([used.player, used.wanted, used.combo, used.stats, used.weather], [fresh.player, fresh.wanted, fresh.combo, fresh.stats, fresh.weather]);
    });

    it("one upgrade price formula, used by the shop and the HUD", () => {
        for (const path of ["systems.js", ...uiModules, ...gameFiles]) assert.doesNotMatch(read(path), /level \* level \* 0\.18|baseCost \*/, path);
        for (const path of ["ui/garage.js", "game/garage.js"]) assert.match(read(path), /upgradeCost\(id, level\)/, path);
    });

    it("game modules import neither systems.js nor each other's factories", () => {
        for (const path of gameFiles) {
            const source = read(path);
            assert.doesNotMatch(source, /from "\.\.\/systems\.js"/, path);
            // Shared helpers and constants only; a module reaches another one through ctx.systems.
            assert.doesNotMatch(source, /import \{[^}]*\bcreate[A-Z]\w*[^}]*\} from "\.\//, path);
        }
    });

    it("every ctx.systems member a module calls exists on the built runtime", () => {
        const wiring = read("systems.js");
        for (const path of ["systems.js", ...gameFiles]) {
            for (const [, owner] of read(path).matchAll(/systems\.(\w+)\.\w+/g)) assert.ok(wiring.includes(`systems.${owner} = `), `${path}: systems.${owner} is never created`);
        }
        for (const path of gameFiles) {
            const name = path.slice(5, -3);
            // The factory is the file's exported create function; its body ends at the first closing brace in column 0.
            const factory = read(path).split(/^export function create/m).at(-1).split(/^\}/m)[0];
            const returned = factory?.match(/^ {4}return \{ (.*) \};\r?$/m)?.[1];
            if (!returned) continue;
            const members = returned.split(",").map((item) => item.split(":")[0].trim());
            for (const other of ["systems.js", ...gameFiles]) {
                for (const [, member] of read(other).matchAll(new RegExp(`systems\\.${name}\\.(\\w+)`, "g"))) assert.ok(members.includes(member), `${other}: ${name}.${member} is missing`);
            }
        }
    });
});

describe("style system (Phase 6c: nitro from drift, passes, slipstream and chains)", () => {
    const empty = (game) => {
        game.runtime.entities.police.length = 0;
        game.runtime.entities.traffic.length = 0;
        game.runtime.entities.pickups.length = 0;
        game.state.spawnsFrozen = true;
        game.state.player.nitro = 0;
    };

    /** Metres paid for driving `laps` circles of `radius` m (0: straight ahead for `laps` * 100 m). */
    function paidMetres(radius, laps) {
        const trail = createStyleState().trail;
        const body = { x: 0, z: 0, speedMag: 20 };
        const length = radius ? laps * 2 * Math.PI * radius : laps * 100;
        let paid = 0;
        for (let driven = 0; driven < length; driven += 20 / 60) {
            body.x = radius ? radius * Math.cos(driven / radius) : 0;
            body.z = radius ? radius * Math.sin(driven / radius) : driven;
            paid += stepDriftTrail(trail, body, 1 / 60);
        }
        return paid;
    }

    it("drift pays by the metre over new ground: a straight slide pays, circling stops paying", () => {
        assert.ok(paidMetres(0, 3) > 270, `straight: ${paidMetres(0, 3)}`);
        for (const radius of [3, 6, 9, 12]) {
            const paid = paidMetres(radius, 20);
            assert.ok(paid <= 2 * Math.PI * radius + 2 * DRIFT_SEGMENT, `radius ${radius}: ${paid.toFixed(0)} m paid in 20 laps`);
        }
    });

    it("the wake of a car pays only close behind it, same way, at speed, and not from a slower one", () => {
        const player = { x: 0, z: 0, vx: 0, vz: 12 };
        const body = (x, z, rotation = 0, speed = 12) => ({ x, z, rotation, speed });
        assert.equal(inWake(player, body(0, 6)), true);
        assert.equal(inWake(player, body(0, 6, 0, 20)), true, "a faster car");
        assert.equal(inWake(player, body(0, -6)), false, "behind the player");
        assert.equal(inWake(player, body(4, 6)), false, "beside");
        assert.equal(inWake(player, body(0, 20)), false, "too far");
        assert.equal(inWake(player, body(0, 6, Math.PI)), false, "oncoming");
        assert.equal(inWake(player, body(0, 6, 0, 5)), false, "slower");
        assert.equal(inWake({ ...player, vz: 4 }, body(0, 6, 0, 8)), false, "too slow to count");
    });

    it("linked moves add a chain bonus that lapses", () => {
        const style = createStyleState();
        assert.deepEqual([linkStyle(style), linkStyle(style), linkStyle(style)], [0, STYLE.chainStep, 2 * STYLE.chainStep]);
        for (let i = 0; i < 9; i += 1) linkStyle(style);
        assert.equal(linkStyle(style), STYLE.chainMaxLinks * STYLE.chainStep, "capped");
        style.chainTimer = 0;
        assert.equal(linkStyle(style), 0, "a new chain");
    });

    it("no nitro regenerates by itself; the fuel station and a clean pass fill an empty tank", () =>
        withGame((game) => {
            const { state, runtime } = game;
            empty(game);
            game.step(10 * 60, createFakeInput({ throttle: true }));
            assert.equal(state.player.nitro, 0, "10 s of plain driving");
            const fuel = poi("fuel");
            runtime.placePlayer(fuel.x, fuel.z, 0);
            game.step(60, idle());
            assert.ok(state.player.nitro > 10, `fuel station: ${state.player.nitro}`);
        }));

    it("a long handbrake donut hardly fills the tank", () =>
        withGame((game) => {
            const { state, runtime } = game;
            empty(game);
            runtime.placePlayer(0, 0, 0);
            Object.assign(state.player, { vx: 0, vz: 16, speed: 16, speedMag: 16 });
            const input = createFakeInput({ throttle: true, steer: 1 });
            input.keys[" "] = true;
            let drifting = 0;
            for (let i = 0; i < 30 * 60; i += 1) {
                state.player.health = 100;
                game.step(1, input);
                if (state.player.drift > 0.1) drifting += 1;
            }
            assert.ok(drifting > 10 * 60, `the car did slide (${drifting} steps)`);
            assert.ok(state.player.nitro < 40, `${state.player.nitro.toFixed(1)} nitro from 30 s of donuts`);
        }));

    it("a near miss and riding a wake fill the tank; the wake shows one popup and keeps the previous one", () =>
        withGame((game) => {
            const { state, runtime } = game;
            state.spawnsFrozen = true;
            runtime.entities.police.length = 0;
            const car = runtime.entities.traffic[0];
            runtime.entities.traffic.length = 1;
            state.popups[0] = { text: "VORHER", timer: 1.6, type: "normal" };
            state.player.nitro = 0;
            for (let i = 0; i < 60; i += 1) {
                car.speed = 12;
                runtime.placePlayer(car.x - Math.sin(car.rotation) * 6, car.z - Math.cos(car.rotation) * 6, car.rotation);
                Object.assign(state.player, { vx: Math.sin(car.rotation) * 11, vz: Math.cos(car.rotation) * 11, speed: 11, speedMag: 11 });
                game.step(1, idle());
            }
            assert.equal(state.style.slipstream, true);
            assert.ok(state.player.nitro > 3, `${state.player.nitro} nitro from the wake`);
            assert.equal(state.popups.length, 2);
            assert.deepEqual(state.popups.map((popup) => popup.text), ["WINDSCHATTEN", "VORHER"]);
        }));

    it("a finished race rival leaves no wake, although it keeps its cruise speed", () =>
        withGame((game) => {
            const { state, runtime } = game;
            const style = createStyle({
                state,
                systems: { economy: { getNitroMax: () => 100 }, feedback: { spawnPopup: () => {} } },
                entities: { traffic: [], police: [] },
            });
            const racer = { x: 0, z: 6, rotation: 0, speed: 12, finished: false };
            state.race = { active: true, racers: [racer] };
            const follow = () => {
                Object.assign(state.style, { wake: 0, slipstream: false });
                Object.assign(state.player, { x: 0, z: 0, rotation: 0, vx: 0, vz: 11, speed: 11, speedMag: 11 });
                for (let i = 0; i < 90; i += 1) style.step(1 / 60);
                return state.style.slipstream;
            };
            assert.equal(follow(), true);
            racer.finished = true;
            assert.equal(follow(), false);
            state.race = null;
        }));
});

describe("job phone, job panel, race chip and results (Phase 7: UX-MISSION-PANEL, UX-R3, UI-2, GAMEPLAY-RACE-HUD)", () => {
    /** Redraws the HUD at once, without advancing the game. */
    const redraw = (game) => {
        const screen = game.state.screen;
        game.state.screen = "paused";
        game.step(1, idle());
        game.state.screen = screen;
        for (let i = 0; i < 2; i += 1) game.step(1, idle());
    };

    it("the phone offers 3 valid jobs over many stages; pay shown is pay received; bosses only when due", () =>
        withGame((game) => {
            const { runtime, state } = game;
            const mission = state.mission;
            runtime.missions.start();
            let dueStages = 0;
            for (let stage = 1; stage <= 60; stage += 1) {
                const slot = jobSlot(mission.chainIndex, mission.bossCounter, mission.startDistrict);
                const offers = runtime.jobOffers();
                assert.equal(offers.length, 3);
                assert.equal(new Set(offers.map((offer) => offer.id)).size, 3, `three different jobs at stage ${stage}`);
                assert.equal(offers[0].id, slot.jobId, "the scheduled job is always offered");
                assert.deepEqual(offers.filter((offer) => offer.boss).map((offer) => offer.id), slot.boss ? [slot.jobId] : []);
                assert.equal(offers.filter((offer) => offer.current).length, 1);
                for (const offer of offers) {
                    const job = jobs.findJob(offer.id);
                    assert.equal(offer.pay, Math.floor(jobs.jobPay(stage, job) * jobs.JOB_CASH_FACTOR));
                    assert.equal(offer.minimumHeat, jobs.jobMinimumHeat(job, stage, state.modifiers.id && !job.boss ? state.modifiers.id : null));
                    assert.ok(DISTRICTS.some((district) => district.name === offer.districtName));
                }
                assert.deepEqual(runtime.jobOffers(), offers, "fixed for the stage");
                if (slot.boss) dueStages += 1;
                // What the offer says is what picking it sets up and what finishing it pays.
                const pick = offers[stage % 3];
                assert.equal(runtime.selectJob(pick.id), true);
                assert.deepEqual([mission.jobId, mission.districtName, mission.minimumHeat], [pick.id, pick.districtName, pick.minimumHeat]);
                Object.assign(mission, { chainFailed: true, cashoutMultiplier: 1 });
                mission.bonus = null;
                state.modifiers.reward = 1;
                state.district = null;
                const loot = state.run.loot;
                runtime.missions.complete();
                assert.equal(state.run.loot - loot, pick.pay, `stage ${stage}: ${pick.id}`);
            }
            assert.ok(dueStages >= 3, `boss offers seen (${dueStages})`);
        }));

    it("offers draw from their own stream: the same seed offers the same jobs and nothing else moves", async () => {
        const read = async (peek) => {
            const game = await createHeadlessRuntime({ seed: DEFAULT_SEED });
            try {
                if (peek) for (let i = 0; i < 20; i += 1) game.runtime.jobOffers();
                return { offers: game.runtime.jobOffers().map((offer) => offer.id), next: Math.random() };
            } finally {
                game.dispose();
            }
        };
        const plain = await read(false);
        const peeked = await read(true);
        assert.deepEqual(peeked.offers, plain.offers);
        // The world's object ids come from Math.random too, so only the draws of the offers are compared.
        await withGame((game) => {
            const draw = Math.random;
            let used = 0;
            Math.random = () => {
                used += 1;
                return draw();
            };
            try {
                game.runtime.jobOffers();
            } finally {
                Math.random = draw;
            }
            assert.equal(used, 0, "no draw of the simulation stream");
        });
    });

    it("swapping away and back gives no fresh timer, no new places and no clean slate", () =>
        withGame((game) => {
            const { runtime } = game;
            const mission = quietJob(game, "courier");
            game.step(5 * 60, idle());
            mission.collisionCount = 2;
            const before = { timer: mission.timer, full: mission.startTimer, from: mission.from.x, to: mission.to.z, target: mission.bonus.target };
            assert.ok(before.timer < before.full - 4);
            assert.equal(runtime.selectJob("order"), true);
            assert.ok(mission.timer <= mission.startTimer - 4.9, "the time used carries over to the other job");
            assert.equal(mission.collisionCount, 2);
            assert.equal(runtime.selectJob("courier"), true);
            assert.ok(Math.abs(mission.timer - before.timer) < 1e-6, `${mission.timer} != ${before.timer}`);
            assert.deepEqual([mission.startTimer, mission.from.x, mission.to.z, mission.bonus.target, mission.collisionCount], [before.full, before.from, before.to, before.target, 2]);
            // Almost out of time: a swap never hands out more than the grace.
            mission.timer = 3;
            runtime.missions.set(mission.stage);
            game.step(1, idle());
            mission.timer = 3;
            assert.equal(runtime.selectJob("heist"), true);
            assert.ok(mission.timer <= mission.startTimer);
        }));

    it("a job with cargo on board cannot be swapped, and the player is told why", () =>
        withGame((game) => {
            const { runtime, state } = game;
            const mission = quietJob(game, "courier");
            parkAt(game, mission.from.x, mission.from.z);
            game.step(2, idle());
            assert.equal(mission.cargo, true);
            runtime.notifier.clear();
            const input = createFakeInput();
            input.keys.tab = true;
            input.press("job2");
            game.step(1, input);
            assert.equal(state.mission.jobId, "courier");
            assert.match(state.phone.note, /Fracht an Bord/);
            assert.ok(runtime.notifier.list.some((toast) => /Fracht an Bord/.test(toast.text)));
        }));

    it("the phone is open while Tab is held, the car stays drivable and 1-3 pick an offer", () =>
        withGame((game) => {
            const { runtime, state, ui } = game;
            quietJob(game, "courier");
            const input = createFakeInput({ throttle: true });
            input.keys.tab = true;
            const start = { x: state.player.x, z: state.player.z };
            game.step(60, input);
            assert.equal(state.phone.open, true);
            assert.ok(Math.hypot(state.player.x - start.x, state.player.z - start.z) > 2, "the car drives");
            assert.equal(ui.phone.classList.contains("show"), true);
            const offer = state.phone.offers[1];
            assert.equal(ui.phoneOffer1.textContent, offerText(offer, 1));
            assert.ok(ui.phoneOffer1.textContent.startsWith(`[2] ${offer.title}`));
            input.press("job2");
            game.step(1, input);
            assert.equal(state.mission.jobId, offer.id);
            input.keys.tab = false;
            game.step(4, input);
            assert.equal(state.phone.open, false);
            assert.equal(ui.phone.classList.contains("show"), false);
            // Touch: the button toggles, a tap picks and closes.
            runtime.phone.toggle();
            game.step(1, input);
            assert.equal(state.phone.open, true);
            assert.equal(runtime.phone.pick(0), true);
            game.step(1, input);
            assert.equal(state.phone.open, false);
        }));

    it("Tab, pad Select and the D-pad work the phone; the camera moved to D-pad down", () => {
        const picked = [];
        let driving = true;
        const input = createInput({ onRestart() {}, onSwitchCar: (index) => picked.push(index), driving: () => driving });
        const tab = fireEvent(window, "keydown", { key: "Tab", target: null });
        assert.equal(tab.defaultPrevented, true, "no focus move during a run");
        fireEvent(window, "keydown", { key: "2", target: null });
        assert.equal(input.consume("job2"), true);
        assert.deepEqual(picked, []);
        fireEvent(window, "keyup", { key: "Tab", target: null });
        fireEvent(window, "keyup", { key: "2", target: null });
        driving = false;
        assert.equal(fireEvent(window, "keydown", { key: "Tab", target: null }).defaultPrevented, false, "menus keep Tab");
        fireEvent(window, "keyup", { key: "Tab", target: null });

        const getGamepads = navigator.getGamepads;
        const poll = (...down) => {
            navigator.getGamepads = () => [{ connected: true, axes: [0, 0], buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: down.includes(i) })) }];
            input.update(1 / 60);
        };
        try {
            poll(PAD.back);
            assert.equal(input.keys.tab, true);
            poll(PAD.back, PAD.right);
            assert.equal(input.consume("job3"), true);
            poll();
            assert.equal(input.keys.tab, false);
            poll(PAD.down);
            assert.equal(input.consume("c"), true, "camera");
            poll();
        } finally {
            navigator.getGamepads = getGamepads;
        }
        assert.deepEqual(["camera", "phone", "job1"].map((action) => promptKey(action, "pad")), ["D-Pad ↓", "Select", "D-Pad ←"]);
        assert.ok(controlRows("touch").some(([key]) => key === TOUCH_LABELS.phone));
        assert.ok(controlRows("keyboard").some(([key]) => key === "Tab"));
        setInputDevice("keyboard");
    });

    it("a failed job is its own state with retry prompt and countdown", () =>
        withGame((game) => {
            const { state, ui } = game;
            const mission = quietJob(game, "courier");
            mission.timer = 0.001;
            game.step(1, idle());
            assert.equal(mission.failed, true);
            redraw(game);
            assert.equal(ui.jobPanel.classList.contains("failed"), true);
            assert.equal(ui.missionTitle.textContent, "GESCHEITERT");
            assert.equal(ui.missionTimer.textContent, "8s");
            assert.equal(ui.missionBonus.textContent, "E Erneut versuchen (gratis) · neu in 8s");
            game.step(3 * 60, idle());
            redraw(game);
            assert.equal(ui.missionTimer.textContent, "5s");
            assert.equal(ui.missionBonus.textContent, "E Erneut versuchen (gratis) · neu in 5s");
            state.mission.failTimer = 0.001;
            game.step(1, idle());
            redraw(game);
            assert.equal(ui.jobPanel.classList.contains("failed"), false);
            assert.equal(ui.missionTitle.textContent.startsWith("Kurier"), true);
        }));

    it("the job panel shows two steps without made-up fill and marks the last seconds", () =>
        withGame((game) => {
            const { ui } = game;
            const mission = quietJob(game, "courier");
            redraw(game);
            assert.deepEqual([ui.stepFirst.textContent, ui.stepLast.textContent], ["Abholen", "Abliefern"]);
            assert.equal(ui.missionTrack.classList.contains("show"), false, "nothing is counted: no bar");
            mission.timer = 9;
            redraw(game);
            assert.equal(ui.missionTimer.classList.contains("urgent"), true);
            parkAt(game, mission.from.x, mission.from.z);
            game.step(2, idle());
            redraw(game);
            assert.equal(ui.stepFirst.textContent, "✓ Abholen");
            assert.equal(ui.stepLast.classList.contains("active"), true);
        }));

    it("while racing the chip shows position, checkpoint and time, the job panel is dimmed and paused, within 15 data points", () =>
        withGame((game) => {
            const { runtime, state, ui } = game;
            const mission = quietJob(game, "courier");
            runtime.modes.start("race", { x: state.player.x, z: state.player.z });
            const clock = mission.timer;
            game.step(30, idle());
            redraw(game);
            assert.equal(ui.raceChip.classList.contains("show"), true);
            assert.match(ui.racePlace.textContent, /^P[1-3]\/3$/);
            assert.equal(ui.raceCheckpoint.textContent, `CP 0/${state.race.checkpoints.length}`);
            assert.equal(ui.raceTime.textContent, `${Math.ceil(state.race.timer)}s`);
            assert.equal(ui.jobPanel.classList.contains("dimmed"), true);
            assert.equal(ui.missionTimer.textContent, `Uhr steht · ${Math.ceil(clock)}s`);
            // The three race values take the places of the job's goal, progress and bonus, which the style hides.
            const css = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");
            for (const hidden of ["#missionTarget", ".job-progress", "#missionBonus"]) assert.ok(css.includes(`.hud-job.dimmed ${hidden}`), hidden);
            const race = [...DRIVING_MARKUP.matchAll(/data-race-point="/g)].length;
            assert.ok(drivingPoints().length - 3 + race <= 15);
            runtime.modes.stop();
            redraw(game);
            assert.equal(ui.raceChip.classList.contains("show"), false);
        }));

    it("a held Space or Enter never presses a results button; a press that only skips the count clicks nothing", () => {
        let counting = false;
        let screen = "results";
        const press = createResultsPress({ screen: () => screen, skip: () => counting && !(counting = false) });
        const send = (handler, init = {}) => {
            const event = { defaultPrevented: false, stopped: false, preventDefault() { this.defaultPrevented = true; }, stopImmediatePropagation() { this.stopped = true; }, ...init };
            press[handler](event);
            return [event.defaultPrevented, event.stopped];
        };
        for (const key of [" ", "Enter"]) {
            assert.deepEqual(send("keydown", { key, repeat: true }), [true, false], `repeated ${key}`);
            assert.deepEqual(send("keydown", { key, repeat: false }), [false, false], `fresh ${key}`);
        }
        screen = "playing";
        assert.deepEqual(send("keydown", { key: " ", repeat: true }), [false, false], "the run keeps its handbrake");
        screen = "results";
        counting = true;
        send("pointerdown");
        assert.deepEqual(send("click"), [true, true], "the click of the skipping press is swallowed");
        assert.deepEqual(send("click"), [false, false]);
        send("pointerdown");
        assert.deepEqual(send("click"), [false, false], "after the count a click presses the button");
    });

    it("swapping back to a job never puts its car or barrier next to the player", () =>
        withGame((game) => {
            const { runtime, state } = game;
            runtime.missions.start();
            const mission = state.mission;
            for (const id of ["convoy", "bossArmored", "bossBlockade"]) {
                assert.equal(runtime.selectJob(id), true, id);
                const spot = { ...(mission.from ?? mission.to) };
                assert.equal(runtime.selectJob("courier"), true);
                runtime.placePlayer(spot.x, spot.z, 0);
                assert.equal(runtime.selectJob(id), true);
                const next = mission.from ?? mission.to;
                assert.ok(Math.hypot(next.x - state.player.x, next.z - state.player.z) >= 40, `${id} appears away from the player`);
            }
        }));

    it("the count-up ends on the exact values, can be skipped and is instant with reduced motion", () => {
        for (const target of [0, 1, 7, 999, 123457, -40]) {
            assert.equal(countValue(target, 1), target);
            assert.equal(countValue(target, 2), target);
            assert.equal(countValue(target, 0), 0);
            assert.ok(Math.abs(countValue(target, 0.5)) <= Math.abs(target));
        }
        return withGame((game) => {
            const { runtime, state, ui } = game;
            const format = new Intl.NumberFormat("de-DE");
            const finish = () => {
                runtime.startRun();
                state.score = 12345.6;
                state.run.loot = 2001;
                state.reputation.docks = (state.reputation.docks ?? 0) + 55;
                runtime.endRun("dawn");
            };
            const shown = () => [ui.resultLoot, ui.resultBank, ui.finalScore, ui.resultRep].map((element) => element.textContent);
            const exact = () => [`$${format.format(state.run.banked)}`, `$${format.format(Math.round(state.cash))}`, format.format(Math.round(state.score)), "+55"];
            state.settings = { reducedMotion: false };
            finish();
            assert.notDeepEqual(shown(), exact(), "it starts below");
            game.step(30, idle());
            assert.equal(isCounting(ui), true);
            game.step(90, idle());
            assert.equal(isCounting(ui), false);
            assert.deepEqual(shown(), exact());
            assert.match(ui.tierGoal.textContent, /noch 65 Ruf bis/);
            assert.ok(ui.carGoal.textContent.length > 10);
            finish();
            state.reputation.docks = state.repStart.docks + 55;
            skipCount(ui, state);
            assert.deepEqual(shown(), exact());
            state.settings = { reducedMotion: true };
            finish();
            state.reputation.docks = state.repStart.docks + 55;
            game.step(1, idle());
            assert.equal(isCounting(ui), false);
            assert.deepEqual(shown(), exact());
            runtime.openGarage();
            runtime.closeGarage();
            assert.equal(state.screen, "results", "the garage returns to the results");
        });
    });

    it("the tutorial is skipped by holding the key, once", () => {
        let done = 0;
        const tour = createOnboarding({ onComplete: () => { done += 1; } });
        assert.equal(tour.hold(0.5, true), false);
        assert.equal(tour.hold(0.5, false), false, "letting go starts over");
        assert.equal(tour.hold(0.5, true), false);
        assert.equal(tour.hold(0.5, true), true);
        assert.deepEqual([tour.active, done], [false, 1]);
        tour.skip();
        assert.equal(tour.hold(5, true), false);
        assert.equal(done, 1);
        assert.equal(ONBOARDING_STEPS[1].id, "mission", "the tour runs with the first job");
    });
});

describe("removed with Phase 6c", () => {
    it("no last chance: the hit that empties the car ends the run", () =>
        withGame((game) => {
            game.runtime.damagePlayer(1000, "crash");
            assert.deepEqual([game.state.screen, game.state.run.result, game.state.player.health], ["results", "wrecked", 0]);
        }));

    it("no scanner zones and no second popup slot field; a stored profile with removed fields still loads", () =>
        withGame((game) => {
            assert.equal(game.world.scannerZones, undefined);
            assert.equal("popup" in game.state, false);
            assert.equal("lastChanceUsed" in game.state.player, false);
            const profile = save.sanitizeProfile({ version: 5, cash: 120, lastChanceUsed: true, scannerCharge: 0.5, popup: {} }, CAR_MODELS, UPGRADES);
            assert.equal(profile.cash, 120);
            assert.equal("scannerCharge" in profile, false);
        }));
});

const { MENU_VIEW } = await import("../src/systems/camera.js");
const { createResultsPress } = await import("../src/ui/results.js");
const { fullscreenSupported, placeSoundCorner, soundHintVisible, toggleFullscreen, watchTouchMode } = await import("../src/ui/shell.js");
const { MENUS_MARKUP } = await import("../src/ui/menus.js");
const { SETTINGS_MARKUP } = await import("../src/ui/settings.js");
const { TOUCH_MARKUP } = await import("../src/ui/touch.js");

describe("mobile, menus and settings (Phase 7: MOBILE-TOUCH-1, UX-R1, UX-MENU-FLOW, AUD-18, UX-SETTINGS)", () => {
    const readFile = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
    const styles = () => readFile("src/styles.css").replace(/\r\n/g, "\n").replace(/\/\*[\s\S]*?\*\//g, "");
    /** The body of the one `@media <query>` block. */
    const mediaBlock = (css, query) => {
        const parts = css.split(`@media ${query} {`);
        assert.equal(parts.length, 2, `exactly one block for ${query}`);
        return parts[1].slice(0, parts[1].indexOf("\n}\n"));
    };

    it("body.touch comes from the device or the first touch, not from the window width", () => {
        const fake = () => {
            const classes = new Set();
            const target = createStubElement("div");
            const seen = { calls: 0 };
            return { classes, target, seen, args: { body: { classList: { add: (name) => classes.add(name) } }, target, onTouch: () => (seen.calls += 1) } };
        };
        const phone = fake();
        watchTouchMode({ ...phone.args, touchDevice: true });
        assert.deepEqual([...phone.classes], ["touch"]);

        const laptop = fake();
        watchTouchMode({ ...laptop.args, touchDevice: false });
        fireEvent(laptop.target, "pointerdown", { pointerType: "mouse" });
        assert.equal(laptop.classes.size, 0, "a mouse does not switch the layout");
        fireEvent(laptop.target, "pointerdown", { pointerType: "touch" });
        fireEvent(laptop.target, "pointerdown", { pointerType: "touch" });
        assert.deepEqual([[...laptop.classes], laptop.seen.calls], [["touch"], 1]);
    });

    it("one small-screen block per axis, safe areas, landscape sizes, the combo stays", () => {
        const css = styles();
        assert.match(readFile("index.html"), /viewport-fit=cover/);
        for (const side of ["top", "right", "bottom", "left"]) assert.ok(css.includes(`env(safe-area-inset-${side}, 0px)`), side);
        assert.doesNotMatch(css, /max-width: (700|900)px/, "no second width block");
        mediaBlock(css, "(max-width: 640px)");
        const short = mediaBlock(css, "(max-height: 500px)");
        assert.match(short, /body\.touch \.stick \{\s*height: 104px;\s*width: 104px;/);
        assert.match(short, /body\.touch #touchControls button \{\s*height: 48px;/);
        assert.match(css, /body\.touch #touchControls \{\s*display: flex;/);
        for (const [, body] of css.matchAll(/@media[^{]+\{([\s\S]*?)\n\}\n/g)) assert.doesNotMatch(body, /style-chip|hud-drive[^{]*\{[^}]*display: none/);
    });

    it("pause and phone buttons are part of the touch layout, labelled readably", () => {
        const actions = TOUCH_MARKUP.slice(TOUCH_MARKUP.indexOf('class="touch-actions"'));
        assert.match(actions, /data-key="p" aria-label="Pause"/);
        assert.match(actions, /id="phoneBtn"/);
        assert.equal(TOUCH_LABELS.provoke, "REIZEN");
    });

    it("stick, drift and nitro work at the same time, each with its own finger", () => {
        const { document } = dom;
        const original = { all: document.querySelectorAll, byId: document.getElementById };
        const stick = createStubElement("div");
        stick.getBoundingClientRect = () => ({ left: 0, top: 0, width: 100, height: 100 });
        stick.setPointerCapture = () => {};
        const knob = createStubElement("div");
        const buttons = [" ", "shift"].map((key) => Object.assign(createStubElement("button"), { dataset: { key } }));
        document.querySelectorAll = () => buttons;
        document.getElementById = (id) => (id === "stick" ? stick : id === "stickKnob" ? knob : null);
        try {
            const input = createInput({ onRestart() {}, onSwitchCar() {} });
            fireEvent(stick, "pointerdown", { pointerId: 1, clientX: 100, clientY: 50 });
            fireEvent(buttons[0], "pointerdown", { pointerId: 2 });
            fireEvent(buttons[1], "pointerdown", { pointerId: 3 });
            input.update(1 / 60);
            assert.deepEqual([input.analog.x, input.keys[" "], input.keys.shift], [1, true, true]);
            fireEvent(buttons[0], "pointerup", { pointerId: 2 });
            fireEvent(stick, "pointerup", { pointerId: 2 });
            input.update(1 / 60);
            assert.deepEqual([input.analog.x, input.keys[" "], input.keys.shift], [1, false, true], "lifting one finger leaves the others");
            fireEvent(stick, "lostpointercapture", { pointerId: 1 });
            input.update(1 / 60);
            assert.equal(input.analog.x, 0);
            setInputDevice("keyboard");
        } finally {
            document.querySelectorAll = original.all;
            document.getElementById = original.byId;
        }
    });

    it("mute lives in menu and pause only, with a hint while nothing can be heard", () => {
        assert.doesNotMatch(DRIVING_MARKUP, /muteBtn/);
        const moved = [];
        const ui = { soundCorner: createStubElement("div"), mainMenu: createStubElement("div"), pauseOverlay: createStubElement("div") };
        for (const [screen, host] of [["menu", "mainMenu"], ["paused", "pauseOverlay"]]) {
            placeSoundCorner(ui, screen);
            assert.equal(ui.soundCorner.hidden, false);
            assert.ok(ui[host].children.includes(ui.soundCorner), host);
            moved.push(host);
        }
        for (const screen of ["playing", "results", "garage"]) {
            placeSoundCorner(ui, screen);
            assert.equal(ui.soundCorner.hidden, true, screen);
        }
        assert.equal(soundHintVisible("menu", "none", false), true);
        assert.equal(soundHintVisible("paused", "interrupted", false), true);
        assert.equal(soundHintVisible("menu", "running", false), false);
        assert.equal(soundHintVisible("menu", "suspended", true), false, "muted on purpose");
        assert.equal(soundHintVisible("playing", "suspended", false), false);
    });

    it("unlock() also wakes an interrupted context (AUD-18)", () => {
        const mock = installAudioMock();
        try {
            const audio = createAudioDirector();
            assert.equal(audio.state, "none");
            audio.unlock();
            const context = mock.contexts[0];
            context.state = "interrupted";
            assert.equal(audio.state, "interrupted");
            audio.unlock();
            assert.equal(audio.state, "running");
        } finally {
            mock.restore();
        }
    });

    it("every screen opens with its primary button focused; the menu gets back the one it was left from", () =>
        withGame((game) => {
            const { ui, runtime } = game;
            const focused = [];
            for (const id of ["startBtn", "pauseResumeBtn", "restartBtn"]) ui[id].focus = () => focused.push(id);
            runtime.startRun();
            game.step(1, idle().press("p"));
            runtime.resume();
            runtime.endRun("dawn");
            runtime.openMenu();
            assert.deepEqual(focused, ["pauseResumeBtn", "restartBtn", "startBtn"]);
        }));

    it("'Profil löschen' sits in the settings, not in the main menu", () => {
        assert.doesNotMatch(MENUS_MARKUP, /wipeProfileBtn|Profil löschen/);
        assert.match(SETTINGS_MARKUP, /id="wipeProfileBtn"[^>]*>Profil löschen</);
        assert.match(readFile("src/main.js"), /ui\.wipeProfileBtn\.addEventListener\("click", \(\) => openModal\(ui\.confirmPanel\)\)/);
    });

    it("HUD size and reduced motion are new defaults only; stored values stay", () => {
        assert.equal(SETTINGS_DEFAULTS.hudScale, 100);
        assert.equal(normalizeSettings({ hudScale: 115 }).hudScale, 115);
        assert.equal(normalizeSettings({ hudScale: "90" }).hudScale, 90);
        assert.equal(normalizeSettings({ hudScale: 300 }).hudScale, 100);
        const stored = { master: 0.3, quality: "low", minimap: "north", muted: true, settingsVersion: SETTINGS_VERSION };
        const values = normalizeSettings(stored, true);
        for (const [key, value] of Object.entries(stored)) assert.equal(values[key], value, key);
        assert.deepEqual([values.hudScale, values.reducedMotion], [100, true]);
        assert.match(SETTINGS_MARKUP, /id="setHudScale"[\s\S]*value="90"[\s\S]*value="100"[\s\S]*value="115"/);
    });

    it("fullscreen is only offered where the browser can", async () => {
        assert.equal(fullscreenSupported({ documentElement: {} }), false, "iPhone");
        const calls = [];
        const doc = { fullscreenEnabled: true, fullscreenElement: null, documentElement: { requestFullscreen: async () => calls.push("enter") }, exitFullscreen: async () => calls.push("exit") };
        assert.equal(fullscreenSupported(doc), true);
        await toggleFullscreen(doc);
        doc.fullscreenElement = doc.documentElement;
        await toggleFullscreen(doc);
        assert.deepEqual(calls, ["enter", "exit"]);
        doc.fullscreenElement = null;
        doc.documentElement.requestFullscreen = async () => { throw new Error("no gesture"); };
        assert.equal(await toggleFullscreen(doc), false);
    });

    it("the menu looks over Neon Core from above the roofs and holds still with reduced motion", () => {
        const city = cityGen.getCity(cityGen.CITY_SEED, POIS);
        assert.equal(cityGen.districtIdAt(MENU_VIEW.x, MENU_VIEW.z), "core");
        for (const building of city.buildings) {
            const near = Math.hypot(building.x - MENU_VIEW.x, building.z - MENU_VIEW.z) < 30;
            if (near) assert.ok(building.h < MENU_VIEW.y - 5, `roof ${building.h.toFixed(1)} m below the camera`);
        }
        const camera = new THREE_LIB.PerspectiveCamera(56, 16 / 9, 0.1, 500);
        const state = createInitialState();
        state.screen = "menu";
        state.settings = { reducedMotion: true };
        const system = createCameraSystem({ state, camera, post: {}, police: [] });
        for (let i = 0; i < 600; i += 1) system.update(1 / 30);
        assert.ok(camera.position.distanceTo(new THREE_LIB.Vector3(MENU_VIEW.x, MENU_VIEW.y, MENU_VIEW.z)) < 0.01);
    });
});

describe("garage screen (Phase 7: UX-GARAGE, UX-R2, GPU-R11, PERF-R14, GPU-M3)", () => {
    const idleInput = () => createFakeInput({});

    /** The runtime with a garage that can hold the focus, and a controller wired like main.js. */
    async function withPadGarage(run) {
        const { document } = dom;
        const getGamepads = navigator.getGamepads;
        const active = document.activeElement;
        try {
            await withGame(async (game) => {
                const { ui, runtime, state } = game;
                const tree = createFocusTree(document);
                const panel = tree.element("div");
                const close = tree.button(' id="closeGarageBtn"');
                const tabs = tree.list(garageUi.GARAGE_TAB_MARKUP);
                const lists = garageUi.GARAGE_TABS.map((tab) => tree.list());
                lists.forEach((list, index) => {
                    list.hidden = index > 0;
                    ui[garageUi.GARAGE_TABS[index].panel] = list;
                });
                panel.append(close, tabs, ...lists);
                Object.assign(ui, { garagePanel: panel, closeGarageBtn: close, garageTabs: tabs });
                close.addEventListener("click", () => runtime.closeGarage());
                const controls = garageUi.createGarageControls({ ui, runtime });
                const input = createInput({
                    onRestart() {},
                    onSwitchCar() {},
                    menuActive: () => state.screen === "garage",
                    onMenuMove: (direction) => moveFocus(panel, direction),
                    onMenuConfirm: () => confirmFocus(panel),
                    onMenuBack: () => runtime.closeGarage(),
                    onMenuTab: (delta) => controls.cycle(delta),
                });
                let buttons = [];
                const axes = [0, 0, 0, 0];
                navigator.getGamepads = () => [{ connected: true, axes, buttons }];
                const poll = () => {
                    input.update(1 / 60);
                    game.step(3, idleInput());
                };
                const tap = (name) => {
                    buttons = Array.from({ length: 16 }, (_, i) => ({ pressed: i === PAD[name] }));
                    poll();
                    buttons = [];
                    poll();
                };
                const focused = () => document.activeElement?.dataset?.focusKey;
                /** D-pad down until the entry with `key` has the focus. */
                const walk = (key) => {
                    for (let i = 0; i < 80 && focused() !== key; i += 1) tap("down");
                    assert.equal(focused(), key, `the D-pad reaches ${key}`);
                };
                const attached = (key) => {
                    assert.equal(focused(), key, "the focus stays on the entry");
                    assert.ok(panel.contains(document.activeElement), `${key} is still on screen`);
                };
                await run({ game, ui, state, runtime, input, axes, controls, tap, walk, attached, focused, document });
            });
        } finally {
            navigator.getGamepads = getGamepads;
            document.activeElement = active;
            setInputDevice("keyboard");
        }
    }

    it("opening the garage focuses the selected car, not the close button", () =>
        withPadGarage(async ({ game, runtime, focused }) => {
            runtime.openGarage();
            game.step(3, idleInput());
            assert.equal(focused(), `car:${CAR_MODELS[0].id}`);
        }));

    it("pad: D-pad, A, LB/RB and B through the garage, the focus stays after every choice (UX-R2)", () =>
        withPadGarage(async ({ state, runtime, tap, walk, attached, focused }) => {
            state.cash = 100000;
            state.reputation.docks = 0;
            runtime.openMenu();
            runtime.openGarage();
            runtime.update(1 / 60, idleInput());

            const car = CAR_MODELS.find((entry) => !entry.requires && !state.unlockedCars.includes(entry.id));
            walk(`car:${car.id}`);
            tap("a");
            assert.equal(CAR_MODELS[state.playerModelIndex].id, car.id);
            attached(`car:${car.id}`);

            tap("rb");
            assert.ok(focused().startsWith("look:"), "RB: the look tab, focus inside");
            walk("look:paint:taxi");
            tap("a");
            assert.equal(state.look.paint, "taxi");
            attached("look:paint:taxi");
            walk("look:paint:chrome");
            tap("a");
            assert.equal(state.look.paint, "taxi", "locked paint stays locked");
            attached("look:paint:chrome");

            tap("rb");
            walk("upgrade:engine");
            tap("a");
            assert.equal(state.upgrades.engine, 1);
            attached("upgrade:engine");

            tap("rb");
            walk(`achievement:${ACHIEVEMENTS[1].id}`);
            tap("lb");
            assert.ok(focused().startsWith("upgrade:"), "LB goes back");
            tap("b");
            assert.equal(state.screen, "menu", "B returns to where the garage came from");
        }));

    it("refusals stand in the card with the missing amount", () =>
        withPadGarage(async ({ ui, state, runtime, tap, walk, attached }) => {
            state.cash = 100;
            for (const id of Object.keys(state.reputation)) state.reputation[id] = 20;
            runtime.openGarage();
            runtime.update(1 / 60, idleInput());
            const car = CAR_MODELS.find((entry) => !entry.requires && !state.unlockedCars.includes(entry.id));
            walk(`car:${car.id}`);
            tap("a");
            assert.match(ui.carList.innerHTML, new RegExp(`class="refusal" role="alert">Fehlen \\$${(car.unlockCost - 100).toLocaleString("de-DE")}<`));
            attached(`car:${car.id}`);

            const gated = CAR_MODELS.find((entry) => entry.requires);
            runtime.buyOrSelectCar(CAR_MODELS.indexOf(gated));
            runtime.update(1 / 30, idleInput());
            runtime.update(1 / 30, idleInput());
            const need = REPUTATION_TIERS[gated.requires.tier].at - 20;
            assert.match(ui.carList.innerHTML, new RegExp(`>Fehlen ${need} Ruf<`));

            tap("rb");
            walk("look:paint:pink");
            tap("a");
            assert.match(ui.lookList.innerHTML, /Neon-Pink: Lackfarbe Neon-Pink, fehlen 100 Ruf/);
            tap("rb");
            walk("upgrade:grip");
            tap("a");
            assert.match(ui.upgradeList.innerHTML, /Fehlen \$230</);
            state.upgrades.grip = UPGRADES.grip.max;
            runtime.buyUpgrade("grip");
            runtime.update(1 / 30, idleInput());
            runtime.update(1 / 30, idleInput());
            assert.match(ui.upgradeList.innerHTML, /Schon voll ausgebaut/);
            attached("upgrade:grip");
        }));

    it("Esc and B return to the menu, the run or the results; Q/E switch tabs, the right stick turns", () =>
        withPadGarage(async ({ game, ui, state, runtime, input, axes, controls }) => {
            for (const from of ["menu", "playing", "results"]) {
                runtime.startRun();
                if (from === "menu") runtime.openMenu();
                if (from === "results") runtime.endRun("dawn");
                runtime.openGarage();
                game.step(1, idleInput().press("escape"));
                assert.equal(state.screen, from);
            }
            runtime.openMenu();
            runtime.openGarage();
            const key = (value) => controls.handleKey({ key: value, repeat: false }, DEFAULT_BINDINGS);
            assert.equal(key("e"), true);
            assert.equal(garageUi.currentGarageTab(ui), "look");
            assert.deepEqual([ui.carList.hidden, ui.lookList.hidden], [true, false]);
            key("q");
            key("q");
            assert.equal(garageUi.currentGarageTab(ui), "achievements", "wraps round");
            assert.equal(controls.handleKey({ key: "q", repeat: false }, { ...DEFAULT_BINDINGS, garage: "q" }), false, "the garage key keeps its job");
            assert.equal(controls.handleKey({ key: "x", repeat: false }, DEFAULT_BINDINGS), false);

            axes[2] = 1;
            input.update(1 / 60);
            assert.equal(input.lookX, 1);
            axes[2] = 0;
            input.update(1 / 60);
            assert.equal(input.lookX, 0);
        }));

    it("ghost bars compare with the current car or the next level; 'Gewicht' grows with the mass", () => {
        const weight = (car) => garageUi.carStats(car).find((stat) => stat.label === "Gewicht").value;
        const byMass = [...CAR_MODELS].sort((a, b) => a.mass - b.mass);
        for (let i = 1; i < byMass.length; i += 1) assert.ok(weight(byMass[i]) >= weight(byMass[i - 1]));
        assert.ok(weight(byMass.at(-1)) > weight(byMass[0]));
        for (const id of Object.keys(UPGRADES)) {
            const stat = garageUi.upgradeStat(id, CAR_MODELS[0], 1);
            assert.ok(stat.ghost > stat.value && stat.ghost <= 1, id);
            const top = garageUi.upgradeStat(id, CAR_MODELS[0], UPGRADES[id].max);
            assert.deepEqual([top.value, top.ghost], [1, 1], id);
        }
    });

    /** A renderer that records what the preview asks of it. */
    function previewRig() {
        const calls = [];
        let target = null;
        const renderer = {
            autoClear: true,
            getPixelRatio: () => renderer.ratio,
            ratio: 1,
            getRenderTarget: () => target,
            setRenderTarget: (next) => { target = next; },
            getClearColor: (color) => color.set(0x000000),
            getClearAlpha: () => 1,
            setClearColor() {},
            clear() {},
            render: (scene) => calls.push(["render", target ? "layer" : "canvas", scene]),
            compileAsync: async () => { calls.push(["compile", target ? "layer" : "canvas"]); },
            setScissorTest: (on) => calls.push(["scissorTest", on]),
            setScissor: (...box) => calls.push(["scissor", ...box]),
            setViewport: (...box) => calls.push(["viewport", ...box]),
        };
        const element = createStubElement("div");
        const box = { left: 100, top: 80, width: 480, height: 300 };
        element.getBoundingClientRect = () => ({ ...box, bottom: box.top + box.height, right: box.left + box.width });
        const sharedMaterials = { tire: new THREE_LIB.MeshStandardMaterial(), glass: new THREE_LIB.MeshStandardMaterial(), dark: makeMaterial("#10151c") };
        const preview = createGaragePreview({ renderer, element, sharedMaterials });
        const layers = () => calls.filter(([name, where]) => name === "render" && where === "layer").length;
        const materials = () => {
            const list = [];
            preview.car.traverse((node) => { if (node.material) list.push(...[node.material].flat()); });
            return list;
        };
        return { calls, renderer, element, box, sharedMaterials, preview, layers, materials };
    }

    it("the preview layer is redrawn only on change, idle turning at 20 fps", () => {
        const { preview, layers, box, renderer } = previewRig();
        const look = resolveLook(DEFAULT_LOOK, []);
        const run = (seconds, options) => {
            const before = layers();
            for (let i = 0; i < Math.round(seconds * 60); i += 1) preview.update(1 / 60, CAR_MODELS[0], look, options);
            return layers() - before;
        };
        assert.equal(run(1), 1, "drawn once, then nothing while nothing changes");
        run(1);
        assert.equal(run(1), 20, "idle turning");
        assert.equal(run(1, { still: true }), 0, "reduced motion: no turning");
        assert.equal(run(1, { spin: 1, still: true }), 60, "the stick turns at once");
        preview.update(1 / 60, CAR_MODELS[1], look, { still: true });
        preview.update(1 / 60, CAR_MODELS[1], resolveLook({ ...DEFAULT_LOOK, paint: "taxi" }, []), { still: true });
        const changed = layers();
        box.width = 320;
        preview.update(1 / 60, CAR_MODELS[1], resolveLook({ ...DEFAULT_LOOK, paint: "taxi" }, []), { still: true });
        renderer.ratio = 2;
        assert.ok(layers() > changed, "a new size redraws");
        const sized = layers();
        preview.update(1 / 60, CAR_MODELS[1], look, { still: true });
        assert.ok(layers() > sized, "so does a new pixel ratio");
    });

    it("composite copies the layer with a scissor at the element and restores the renderer", () => {
        const { preview, calls, renderer } = previewRig();
        preview.composite();
        assert.equal(calls.length, 0, "nothing to copy yet");
        preview.update(1 / 60, CAR_MODELS[0], resolveLook(DEFAULT_LOOK, []));
        calls.length = 0;
        preview.composite();
        const boxAt = [100, globalThis.innerHeight - 380, 480, 300];
        assert.deepEqual(calls.filter(([name]) => name === "scissor"), [["scissor", ...boxAt]]);
        assert.deepEqual(calls.filter(([name]) => name === "viewport"), [["viewport", ...boxAt], ["viewport", 0, 0, globalThis.innerWidth, globalThis.innerHeight]]);
        assert.deepEqual(calls.filter(([name]) => name === "scissorTest").map(([, on]) => on), [true, false]);
        assert.equal(calls.filter(([name, where]) => name === "render" && where === "canvas").length, 1);
        assert.equal(renderer.autoClear, true);
        preview.release();
        calls.length = 0;
        preview.composite();
        assert.equal(calls.length, 0, "released: nothing to copy");
        const source = readFileSync(new URL("../src/garagePreview.js", import.meta.url), "utf8");
        assert.doesNotMatch(source, /toDataURL|readRenderTargetPixels|readPixels|drawImage|putImageData|getContext/);
    });

    it("the preview car has its own materials, compiles before the first show and disposes its clones (GPU-M3)", async () => {
        const { preview, calls, sharedMaterials, materials } = previewRig();
        const before = Math.random;
        assert.equal(await preview.prewarm(CAR_MODELS[0], resolveLook(DEFAULT_LOOK, [])), true);
        assert.equal(Math.random, before);
        assert.deepEqual(calls.filter(([name]) => name === "compile").map(([, where]) => where), ["layer", "canvas"]);
        const own = materials();
        assert.ok(own.length >= 4);
        const world = createCar(CAR_MODELS[0], sharedMaterials, { player: true, headlightSpot: false });
        const worldMaterials = new Set();
        world.traverse((node) => { if (node.material) for (const material of [node.material].flat()) worldMaterials.add(material); });
        assert.equal(own.some((material) => worldMaterials.has(material)), false, "no material is shared with the world");
        preview.update(1 / 60, CAR_MODELS[0], resolveLook({ ...DEFAULT_LOOK, rims: "disc" }, []));
        assert.equal(materials().some((material) => worldMaterials.has(material)), false, "nor after a look change");
        const clones = materials().filter((material) => material.userData.previewClone);
        let disposed = 0;
        for (const clone of new Set(clones)) clone.addEventListener("dispose", () => { disposed += 1; });
        preview.dispose();
        assert.ok(clones.length > 0);
        assert.equal(disposed, new Set(clones).size);
    });

    it("the turntable shows the bought upgrades and keeps its framing (Phase 8b-2)", async () => {
        const { setModels, parseModels } = await import("../src/render/models.js");
        const { readModelFiles } = await import("./lib/headlessRuntime.mjs");
        const files = await readModelFiles();
        try {
            for (const store of [parseModels(), parseModels(files)]) {
                setModels(store);
                const { preview, layers } = previewRig();
                const look = resolveLook(DEFAULT_LOOK, []);
                const show = (upgrades, neon = false) => preview.update(1 / 60, CAR_MODELS[0], look, { still: true, upgrades, neon });
                const parts = () => preview.car.userData.parts.tune?.children.length ?? 0;
                show({ engine: 0, grip: 0, nitro: 0, armor: 0 });
                const height = preview.car.position.y;
                assert.equal(parts(), 0);
                const bare = layers();
                const top = { engine: 3, grip: 1, nitro: 1, armor: 2 };
                const before = Math.random;
                show(top, true);
                assert.equal(Math.random, before);
                assert.equal(parts(), 8, "skirts, wing, posts, scoop, underglow, bumper");
                assert.equal(layers(), bare + 1, "redrawn once");
                show(top, true);
                assert.equal(layers(), bare + 1, "nothing changed");
                preview.update(1 / 60, CAR_MODELS[1], look, { still: true, upgrades: top });
                preview.update(1 / 60, CAR_MODELS[0], look, { still: true, upgrades: top, neon: true });
                assert.equal(parts(), 8, "after a car change too");
                assert.equal(preview.car.position.y, height, "the underglow does not lift the car");
                preview.dispose();
            }
        } finally {
            setModels(parseModels());
        }
    });

    it("behind the garage the world is drawn at 30 fps as a backdrop", () =>
        withGame((game) => {
            const { runtime, post } = game;
            const renders = () => post.counts.render ?? 0;
            let before = renders();
            game.step(60, idleInput());
            assert.equal(renders() - before, 60);
            runtime.openGarage();
            before = renders();
            game.step(60, idleInput());
            assert.equal(renders() - before, 30);
            assert.ok(post.counts.setBackdrop > 0);
            const source = readFileSync(new URL("../src/render.js", import.meta.url), "utf8");
            assert.match(source, /bloomPass\.enabled = !backdrop/);
        }));
});

// ---------------------------------------------------------------------------------------------------
// Phase 8: output pass and environment (3D LUT, grain, lens dirt, nitro blur, direct-output look, neon box).

const look = await import("../src/render/look.js");
const mobileLook = await import("../src/render/mobileLook.js");
const environmentBox = await import("../src/render/environment.js");

const lumaOf = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const srgbEncode = (x) => (x <= 0.0031308 ? x * 12.92 : 1.055 * x ** 0.41666 - 0.055);
const srgbDecode = (v) => (v <= 0.04045 ? v * 0.0773993808 : (v * 0.9478672986 + 0.0521327014) ** 2.4);

/** What the GPU reads from the LUT: trilinear between the RGBA8 texels. */
function sampleLut(data, size, rgb) {
    const cell = rgb.map((v) => Math.min(size - 2, Math.floor(v * (size - 1))));
    const frac = rgb.map((v, i) => v * (size - 1) - cell[i]);
    const out = [0, 0, 0];
    for (let corner = 0; corner < 8; corner += 1) {
        const bit = [corner & 1, (corner >> 1) & 1, (corner >> 2) & 1];
        const weight = bit.reduce((w, on, i) => w * (on ? frac[i] : 1 - frac[i]), 1);
        const index = (((cell[2] + bit[2]) * size + cell[1] + bit[1]) * size + cell[0] + bit[0]) * 4;
        for (let channel = 0; channel < 3; channel += 1) out[channel] += (data[index + channel] / 255) * weight;
    }
    return out;
}

describe("output pass look (Phase 8)", () => {
    it("the LUT is 32^3 and keeps black, white and neutral greys (nearly) neutral, with cool shadows", () => {
        const data = look.buildLookLut();
        assert.equal(look.LUT_SIZE, 32);
        assert.equal(data.length, 32 * 32 * 32 * 4);
        assert.deepEqual([...data.slice(0, 4)], [0, 0, 0, 255], "black stays black: additive layers add nothing");
        assert.deepEqual([...data.slice(-4)], [255, 255, 255, 255]);
        for (let v = 0; v <= 1.0001; v += 0.05) {
            const out = look.gradeNeonNoir(v, v, v);
            assert.ok(Math.max(...out) - Math.min(...out) <= 0.03, `grey ${v.toFixed(2)} stays close to neutral`);
            assert.ok(lumaOf(out) >= v - 0.001, `grey ${v.toFixed(2)} does not get darker`);
        }
        const shadow = look.gradeNeonNoir(0.2, 0.2, 0.2);
        assert.ok(shadow[2] > shadow[0] + 0.01, "shadows are cool");
    });

    it("warm lamp light and skin are protected, neon is not clipped, nothing gets noticeably darker", () => {
        for (const warm of [[0.95, 0.75, 0.45], [0.72, 0.5, 0.38], [0.45, 0.28, 0.16], [1, 0.62, 0.25]]) {
            const out = look.gradeNeonNoir(...warm);
            out.forEach((value, i) => assert.ok(Math.abs(value - warm[i]) <= 0.02, `warm ${warm} channel ${i}: ${value}`));
        }
        for (const neon of [[0.18, 0.98, 0.93], [0.98, 0.25, 0.65], [0.98, 0.76, 0.2], [0.55, 0.2, 0.96]]) {
            const out = look.gradeNeonNoir(...neon);
            assert.ok(Math.max(...out) < 1, `neon ${neon} keeps headroom: ${out}`);
            const order = (c) => [0, 1, 2].sort((a, b) => c[a] - c[b]).join("");
            assert.equal(order(out), order(neon), `neon ${neon} keeps its hue order`);
        }
        let worst = 0;
        for (let r = 0; r <= 1.0001; r += 0.1) {
            for (let g = 0; g <= 1.0001; g += 0.1) {
                for (let b = 0; b <= 1.0001; b += 0.1) {
                    worst = Math.max(worst, lumaOf([r, g, b]) - lumaOf(look.gradeNeonNoir(r, g, b)));
                }
            }
        }
        assert.ok(worst <= 0.015, `largest luma loss ${worst.toFixed(4)}`);
    });

    it("the direct-output fit matches the LUT within 0.025 at worst, 0.003 on average (display units), from linear input to screen", () => {
        const data = look.buildLookLut();
        const samples = [0, 0.001, 0.004, 0.01, 0.03, 0.07, 0.12, 0.2, 0.3, 0.45, 0.6, 0.75, 0.9, 1];
        let worst = 0;
        let sum = 0;
        for (const r of samples) {
            for (const g of samples) {
                for (const b of samples) {
                    const linear = [r, g, b];
                    // The chunk: sRGB to display space, the closed form, back to linear; then three encodes sRGB.
                    const screen = look.gradeNeonNoir(...linear.map(srgbEncode)).map((v) => srgbEncode(srgbDecode(v)));
                    const reference = sampleLut(data, look.LUT_SIZE, linear.map(srgbEncode));
                    for (let i = 0; i < 3; i += 1) {
                        const error = Math.abs(screen[i] - reference[i]);
                        worst = Math.max(worst, error);
                        sum += error;
                    }
                }
            }
        }
        const mean = sum / (samples.length ** 3 * 3);
        // The closed form is exact: what remains is the LUT's trilinear and 8-bit error at saturated dark colours.
        assert.ok(worst <= 0.025 && mean <= 0.003, `max error ${worst.toFixed(4)}, mean ${mean.toFixed(4)}`);
    });

    it("the direct look hooks only CustomToneMapping, once, and shares one viewport uniform", () => {
        mobileLook.installDirectLook();
        mobileLook.installDirectLook();
        const chunk = THREE_LIB.ShaderChunk.tonemapping_pars_fragment;
        assert.equal(chunk.split("vec3 streetGrade(").length, 2, "installed exactly once");
        assert.ok(!chunk.includes("vec3 CustomToneMapping( vec3 color ) { return color; }"), "the stock hook is replaced");
        assert.ok(!THREE_LIB.ShaderChunk.tonemapping_fragment.includes("street"), "other tone mappings are untouched");
        const cloned = THREE_LIB.UniformsUtils.clone(THREE_LIB.ShaderLib.standard.uniforms);
        assert.equal(cloned.streetViewport.value, mobileLook.viewportUniform.value, "materials share the size by reference");
        const fog = THREE_LIB.UniformsUtils.merge([THREE_LIB.UniformsLib.fog, { map: { value: null } }]);
        assert.equal(fog.streetViewport.value, mobileLook.viewportUniform.value, "also the game's own fog shaders");
    });

    it("lens dirt is deterministic, sparse and does not touch Math.random", () => {
        const before = Math.random;
        let calls = 0;
        Math.random = () => { calls += 1; return 0.5; };
        try {
            const a = look.buildLensDirt();
            assert.equal(a.length, look.LENS_DIRT_SIZE ** 2 * 4);
            assert.deepEqual(a, look.buildLensDirt());
            let sum = 0;
            for (let i = 0; i < a.length; i += 4) sum += a[i] / 255;
            const mean = sum / (a.length / 4);
            assert.ok(mean > 0.02 && mean < 0.4, `mean coverage ${mean.toFixed(3)}`);
        } finally {
            Math.random = before;
        }
        assert.equal(calls, 0);
    });

    it("tier matrix: at most 3 passes on desktop, none on mobile; dirt needs bloom, blur only on high", () => {
        const { high, low, mobile } = quality.QUALITY_LEVELS;
        for (const q of [high, low]) assert.ok(quality.describePostChain(q).passes.length <= 3);
        assert.equal(quality.describePostChain(mobile).passes.length, 0);
        assert.equal(quality.describePostChain(high, { bloom: false }).lensDirt, 0);
        assert.deepEqual([high, low, mobile].map((q) => quality.describePostChain(q).radialBlurTaps), [6, 0, 0]);
        assert.equal(quality.describePostChain(mobile, { bloom: true }).grain, 0);
    });

    it("the pipeline: tone mapping per chain, viewport size, grain and nitro blur off with reduced motion", () =>
        withGame((game) => {
            const { renderer, post } = stubPipeline(game);
            const driver = { nitroActive: true };
            const frames = () => { for (let i = 0; i < 30; i += 1) post.render(1 / 60, driver, null); };
            const uniforms = post.getOutputUniforms();
            try {
                post.setQuality("mobile");
                assert.equal(renderer.toneMapping, THREE_LIB.CustomToneMapping, "direct output grades in the material");
                assert.ok(mobileLook.viewportUniform.value.x > 0 && mobileLook.viewportUniform.value.y > 0);
                post.setBloom(true);
                assert.equal(renderer.toneMapping, THREE_LIB.ACESFilmicToneMapping, "with a composer the output pass tone maps");
                post.setBloom(null);
                post.setQuality("high");
                assert.equal(renderer.toneMapping, THREE_LIB.ACESFilmicToneMapping);
                frames();
                assert.ok(uniforms.uBlur.value > 0 && uniforms.uGrain.value > 0 && uniforms.uDirt.value > 0);
                const lut = uniforms.tLut.value;
                assert.equal(lut.image.depth, 32);
                post.setBackdrop(true);
                frames();
                assert.equal(uniforms.uDirt.value, 0, "no bloom result, no dirt");
                post.setBackdrop(false);
                post.setReducedMotion(true);
                frames();
                assert.deepEqual([uniforms.uBlur.value, uniforms.uGrain.value], [0, 0]);
                post.setReducedMotion(false);
                post.setQuality("low");
                frames();
                assert.equal(uniforms.uBlur.value, 0, "no radial blur on low");
                assert.equal(uniforms.tLut.value, lut, "tier switches reuse the textures");
                assert.equal(post.getOutputUniforms(), uniforms);
            } finally {
                setHeadlightSpotEnabled(true);
                setNpcShadowsEnabled(true);
            }
        }));

    it("the neon box: unlit, about as bright as the old room environment, brighter from above", () => {
        const box = environmentBox.createNeonBoxScene();
        const ray = new THREE_LIB.Raycaster();
        const direction = new THREE_LIB.Vector3();
        const samples = 1000;
        let all = 0;
        let above = 0;
        let aboveCount = 0;
        for (let i = 0; i < samples; i += 1) {
            const y = 1 - (2 * (i + 0.5)) / samples;
            const radius = Math.sqrt(1 - y * y);
            direction.set(Math.cos(i * 2.399963) * radius, y, Math.sin(i * 2.399963) * radius);
            ray.set(new THREE_LIB.Vector3(), direction);
            const { material } = ray.intersectObjects(box.scene.children)[0].object;
            assert.ok(material.isMeshBasicMaterial);
            const value = lumaOf([material.color.r, material.color.g, material.color.b]);
            all += value;
            if (y > 0.7) { above += value; aboveCount += 1; }
        }
        box.dispose();
        // RoomEnvironment measured 0.95 (cube camera, linear, sphere average): car paint must not get darker.
        assert.ok(all / samples >= 0.9 && all / samples <= 1.2, `sphere average ${(all / samples).toFixed(3)}`);
        assert.ok(above / aboveCount > all / samples, "the camera looks down: the upper half is the brighter one");
    });
});

const reflectionModule = await import("../src/render/reflection.js");
const { toReducedStandard } = await import("../src/world/cityMesh.js");

describe("wet streets and new splat types (Phase 8)", () => {
    const groups = splatsModule.SPLAT_BUDGETS;
    const critical = splatsModule.SPLAT_CRITICAL_GROUPS;
    const reserve = critical.reduce((sum, name) => sum + groups[name], 0);
    const fill = (splats, type, n = 200) => {
        for (let i = 0; i < n; i += 1) splats.push(type, i, 0, 0, 1, 1);
    };

    it("the new shapes register and draw through the same two meshes", () => {
        assert.deepEqual(Object.keys(splatsModule.SPLAT_SHAPES), ["round", "beam", "streak", "chevron", "marker", "fan", "shop", "ring"]);
        for (const [id, shape] of [["headlightCone", "beam"], ["headStreak", "streak"], ["chevron", "chevron"], ["targetMarker", "marker"], ["sightCone", "fan"], ["shopWarm", "shop"], ["rainRing", "ring"]]) {
            assert.equal(splatsModule.splatType(id).shape, splatsModule.SPLAT_SHAPES[shape], id);
            assert.equal(splatsModule.splatType(id).layer, "add", id);
        }
        const scene = new THREE_LIB.Scene();
        const splats = splatsModule.createSplats(scene);
        splats.begin();
        for (const id of splatsModule.splatTypeIds()) assert.equal(splats.push(id, 0, 0, 0, 1, 1), true, id);
        splats.end();
        assert.equal(scene.children.length, 2, "still exactly two draws");
        assert.throws(() => splatsModule.registerSplatType("x", { layer: "add", group: "nope" }), /unknown group/);
    });

    it("police glow, target marker, chevrons and sight cones are never dropped, also at mobile half density", () => {
        assert.deepEqual([groups.police, groups.target, groups.sight], [16, 4, 6]);
        for (const density of [1, 0.5]) {
            const splats = splatsModule.createSplats(new THREE_LIB.Scene());
            splats.setDensity(density);
            splats.begin();
            // Everything else first and far past its budget: the critical groups still fit completely.
            for (const type of ["headlightCone", "headStreak", "shopWarm", "policeFlashRed", "rainRing"]) fill(splats, type);
            splats.pushRainRings(200, 1, 0, 0, 40, 1);
            const ordinary = splats.count("add");
            assert.ok(ordinary <= splats.limit("add") - reserve, `density ${density}: ${ordinary} ordinary splats`);
            for (let i = 0; i < 16; i += 1) assert.equal(splats.push("policeRed", i, 0, 0, 1, 1), true);
            assert.equal(splats.push("targetMarker", 0, 0, 0, 1, 1), true);
            for (let i = 0; i < 3; i += 1) assert.equal(splats.push("chevron", i, 0, 0, 1, 1), true);
            for (let i = 0; i < 6; i += 1) assert.equal(splats.push("sightCone", i, 0, 0, 1, 1), true);
            assert.equal(splats.push("policeBlue", 0, 0, 0, 1, 1), false, "the group budget is fixed");
            assert.ok(splats.count("add") <= splats.limit("add"));
            splats.end();
        }
        const all = Object.entries(groups).filter(([name]) => name !== "other").reduce((sum, [, n]) => sum + n, 0);
        assert.ok(all <= splatsModule.SPLAT_CAPACITY.add, `${all} budgeted of ${splatsModule.SPLAT_CAPACITY.add}: no starvation at full density`);
    });

    it("streaks run from the light towards the camera; rain rings need no random numbers", () => {
        const splats = splatsModule.createSplats(new THREE_LIB.Scene());
        splats.begin();
        splats.pushStreaks(["headStreak"], new Float64Array([10, 5]), null, 0, 0, 1e4, 10, 25, 2, 6, 1);
        const e = splats.meshes.add.instanceMatrix.array;
        assert.ok(Math.abs(e[12] - 10) < 1e-5 && Math.abs(e[14] - 8) < 1e-5, "centred half a length towards the camera");
        assert.ok(Math.abs(e[8]) < 1e-5 && Math.abs(e[10] - 6) < 1e-5, "length axis towards the camera");
        const outer = Math.random;
        Math.random = () => assert.fail("no random numbers");
        try {
            splats.begin();
            splats.pushRainRings(8, 12.3, 100, -50, 44, 1);
        } finally {
            Math.random = outer;
        }
        assert.equal(splats.groupCount("rain"), 8);
        for (let i = 0; i < 8; i += 1) assert.ok(Math.abs(e[i * 16 + 12] - 100) <= 22 && Math.abs(e[i * 16 + 14] + 50) <= 22);
    });

    it("tier matrix: the planar reflection only on high at half resolution; rain rings not on mobile", () => {
        const { high, low, mobile } = quality.QUALITY_LEVELS;
        assert.deepEqual([high.reflection, low.reflection, mobile.reflection], [0.5, 0, 0]);
        assert.deepEqual([high.rainRings, low.rainRings, mobile.rainRings], [24, 16, 0]);
    });

    it("the mirrored camera maps a road point to the same screen position with x flipped, without winding flip", () => {
        const camera = new THREE_LIB.PerspectiveCamera(56, 16 / 9, 0.3, 200);
        camera.position.set(3, 22, 14);
        camera.lookAt(1, 0, -4);
        camera.updateMatrixWorld();
        const mirrored = reflectionModule.mirrorCamera(camera, new THREE_LIB.PerspectiveCamera(), reflectionModule.REFLECTION_HEIGHT);
        assert.ok(mirrored.matrixWorld.determinant() > 0, "right-handed");
        const height = reflectionModule.REFLECTION_HEIGHT;
        for (const [x, z] of [[0, 0], [8, -12], [-6, 4]]) {
            const a = new THREE_LIB.Vector3(x, height, z).project(camera);
            const b = new THREE_LIB.Vector3(x, height, z).applyMatrix4(mirrored.matrixWorldInverse).applyMatrix4(mirrored.projectionMatrix);
            assert.ok(Math.abs(a.x + b.x) < 1e-6 && Math.abs(a.y - b.y) < 1e-6, `${x},${z}`);
        }
    });

    it("the reflection renders nothing when dry, on low, on mobile or behind the garage; wet high costs 2 draws", () =>
        withGame((game) => {
            const { renderer, post } = stubPipeline(game);
            const rendered = [];
            renderer.render = (scene) => rendered.push(scene);
            const uniforms = reflectionModule.reflectionUniforms;
            const draw = (tier, wet, backdrop = false) => {
                post.setQuality(tier);
                post.setWetness(wet);
                post.setBackdrop(backdrop);
                post.requestFrame();
                rendered.length = 0;
                post.render(1 / 60, game.state.player);
                return rendered.filter((scene) => scene.children.some((child) => child.name === "reflection:lights"));
            };
            assert.equal(draw("high", 0).length, 0);
            assert.equal(uniforms.uReflectionStrength.value, 0);
            assert.equal(draw("low", 1).length, 0);
            assert.equal(draw("mobile", 1).length, 0);
            assert.equal(post.getReflection(), null);
            assert.equal(draw("high", 1, true).length, 0);
            post.setQuality("high");
            post.getReflection().setSource(game.world.reflection);
            const [scene] = draw("high", 1);
            assert.ok(scene, "wet road on high");
            assert.equal(scene.children.length, 2, "one static city mesh and one light instancer");
            assert.ok(uniforms.uReflectionStrength.value > 0);
            const city = scene.children.find((child) => child.name === "reflection:city");
            city.geometry.computeBoundingBox();
            assert.ok(city.geometry.boundingBox.min.y > reflectionModule.REFLECTION_HEIGHT, "nothing below the mirror plane");
            assert.equal(scene.children.filter((child) => child.isLight).length, 0, "no lights: no shadow pass");
        }));

    it("the asphalt samples the reflection on the standard material only", () =>
        withGame((game) => {
            const asphalt = game.world.cityMesh.meshes.find((mesh) => mesh.userData.cityBucket.key === "asphalt").userData.cityBucket.standard;
            const shader = { uniforms: {}, vertexShader: THREE_LIB.ShaderLib.standard.vertexShader, fragmentShader: THREE_LIB.ShaderLib.standard.fragmentShader };
            asphalt.onBeforeCompile(shader);
            assert.equal(shader.uniforms.uReflectionMap, reflectionModule.reflectionUniforms.uReflectionMap);
            assert.match(shader.vertexShader, /vReflectionWorld = /);
            assert.match(shader.fragmentShader, /totalEmissiveRadiance \+= wet/);
            assert.equal(toReducedStandard(asphalt).onBeforeCompile, new THREE_LIB.MeshStandardMaterial().onBeforeCompile);
        }));

    it("wet low/mobile runs draw reflection streaks; rain rings follow tier and reduced motion; state is not touched", () =>
        withGame((game) => {
            const { splats } = game.runtime;
            const run = (tier) => {
                game.post.setQuality(tier);
                game.runtime.setWeather("rain", 1e4);
                game.state.weather.wetness = 1;
                game.step(2);
            };
            run("low");
            assert.ok(splats.groupCount("lampReflection") > 0 && splats.groupCount("carReflection") > 0, "streaks on low");
            assert.equal(splats.groupCount("rain"), 16);
            run("mobile");
            assert.ok(splats.groupCount("lampReflection") > 0);
            assert.equal(splats.groupCount("rain"), 0, "mobile: rain streaks only");
            run("high");
            assert.equal(splats.groupCount("lampReflection") + splats.groupCount("carReflection"), 0, "high reflects in the planar pass");
            assert.equal(splats.groupCount("rain"), 24);
            game.state.settings = { ...game.state.settings, reducedMotion: true };
            game.step(1);
            assert.equal(splats.groupCount("rain") + splats.groupCount("flash"), 0, "no flicker with reduced motion");
        }));

    it("shop windows and neon streaks come from the city records, one table each", () =>
        withGame((game) => {
            const { shopGlows, neonStreaks, city } = game.world;
            assert.equal(shopGlows.types.length, city.buildings.filter((record) => record.neon && !record.landmark).length);
            assert.equal(shopGlows.rows.length, shopGlows.types.length * 5);
            assert.equal(neonStreaks.xz.length, neonStreaks.types.length * 2);
            assert.ok(neonStreaks.types.length > 0 && neonStreaks.types.every((id) => splatsModule.splatType(id).shape === splatsModule.SPLAT_SHAPES.streak));
        }));
});

const guideModule = await import("../src/game/targetGuide.js");
const sightModule = await import("../src/game/sightCones.js");
const { newRoute, updateRoute } = await import("../src/game/jobPath.js");

describe("target and police sight in 3D (Phase 8)", () => {
    const POIS_CITY = cityGen.generateCity({ seed: cityGen.CITY_SEED, pois: POIS });
    const graph = buildRoadGraph(POIS_CITY);
    const far = (from) => graph.nodes.reduce((best, node) => (Math.hypot(node.x - from.x, node.z - from.z) > Math.hypot(best.x - from.x, best.z - from.z) ? node : best), from);

    /** A target guide on the real road graph, with its own splats. */
    function guide() {
        const scene = new THREE_LIB.Scene();
        const splats = splatsModule.createSplats(new THREE_LIB.Scene());
        const state = { screen: "playing", race: null, mission: { failed: false, from: null, to: null }, worldEvent: { active: false }, settings: {} };
        const renderPose = { x: graph.nodes[0].x, z: graph.nodes[0].z };
        const events = [];
        // The chase camera 12.8 m behind (-z of) the car.
        const camera = { position: { x: renderPose.x, y: 24, z: renderPose.z - 12.8 } };
        const target = guideModule.createTargetGuide({ scene, camera, state, splats, roadGraph: graph, renderPose, entities: { eventPickups: events } });
        const frame = (dt = 1) => {
            splats.begin();
            target.draw(dt, 1.5);
            splats.end();
            return splats.groupCount("target");
        };
        return { scene, splats, state, camera, renderPose, events, target, frame };
    }

    /** Positions of the chevrons this frame (the marker is the first instance of the group). */
    function chevrons(splats) {
        const list = [];
        const { array } = splats.meshes.add.instanceMatrix;
        for (let i = 1; i < splats.count("add"); i += 1) list.push({ x: array[i * 16 + 12], z: array[i * 16 + 14] });
        return list;
    }

    it("the target is the race checkpoint, else the job's place, else the active event", () => {
        const events = [{ x: 9, z: 9 }];
        const state = { race: null, mission: { failed: false, from: { x: 1 }, to: { x: 2 } }, worldEvent: { active: true } };
        assert.equal(guideModule.currentTarget(state, events).x, 1);
        state.mission.from = null;
        assert.equal(guideModule.currentTarget(state, events).x, 2);
        state.mission.failed = true;
        assert.equal(guideModule.currentTarget(state, events), events[0]);
        state.worldEvent.active = false;
        assert.equal(guideModule.currentTarget(state, events), null);
        state.race = { active: true, checkpoints: [{ x: 5 }, { x: 6 }], player: { index: 1 } };
        assert.equal(guideModule.currentTarget(state, events).x, 6);
    });

    it("the route follows the road graph, searches only on a new node or target and ends at the target", () => {
        const route = newRoute();
        const from = { x: graph.nodes[0].x, z: graph.nodes[0].z };
        const node = far(graph.nodes[0]);
        const to = { x: node.x, z: node.z };
        const path = findPath(graph, nearestNode(graph, from.x, from.z), node);
        assert.equal(updateRoute(route, graph, from, to), true);
        assert.ok(path.length > 6 && route.count === 5, `${route.count} waypoints of a ${path.length}-node path`);
        for (let i = 0; i < route.count; i += 1) {
            assert.ok(path.some((n) => n.x === route.points[i * 2] && n.z === route.points[i * 2 + 1]), "a node of the path");
        }
        assert.equal(updateRoute(route, graph, from, to), false);
        assert.equal(updateRoute(route, graph, { x: from.x + 0.5, z: from.z }, { x: to.x + 1, z: to.z }), false, "same nodes, target barely moved");
        assert.equal(updateRoute(route, graph, from, from), true);
        assert.deepEqual([route.count, route.points[0], route.points[1]], [1, from.x, from.z], "one block: straight to the target");
        assert.equal(route.searches, 2);
        route.clear();
        assert.equal(updateRoute(route, graph, from, from), true, "cleared routes search again");
    });

    it("beside the road of the next leg the route leads to the corner first, not diagonally through the block", () => {
        const route = newRoute();
        updateRoute(route, graph, { x: -114.4, z: 297 }, { x: -300, z: 37.5 });
        assert.deepEqual([route.points[0], route.points[1]], [-150, 300]);
        // Past the corner and on the road of that leg, the corner is dropped.
        route.clear();
        updateRoute(route, graph, { x: -150, z: 280 }, { x: -300, z: 37.5 });
        assert.ok(route.points[1] < 280, `${route.points[0]}, ${route.points[1]}`);
    });

    it("at most 3 chevrons, on the way, none inside the target's ring; searches are throttled", () => {
        const g = guide();
        const node = far(graph.nodes[0]);
        g.state.mission.to = { x: node.x, z: node.z };
        assert.equal(g.frame(), 4, "marker and 3 chevrons");
        const marks = chevrons(g.splats);
        const distances = marks.map((mark) => Math.hypot(mark.x - g.renderPose.x, mark.z - g.renderPose.z));
        assert.ok(distances[0] > 5 && distances[0] <= distances[1] && distances[1] <= distances[2] + 1e-6 && distances[2] <= 29, JSON.stringify(distances));
        for (let i = 0; i < 20; i += 1) g.frame(1 / 60);
        assert.equal(g.target.route.searches, 1);
        const before = g.target.route.searches;
        for (let i = 0; i < 60; i += 1) {
            g.state.mission.to = graph.nodes[(i * 7) % graph.nodes.length];
            g.frame(1 / 60);
        }
        assert.ok(g.target.route.searches - before <= 5, `${g.target.route.searches - before} searches in a second`);
        g.state.mission.to = { x: g.renderPose.x + 8, z: g.renderPose.z };
        assert.equal(g.frame(), 1, "too close for a chevron: the marker only");
    });

    it("one column at the target: gone near the player, still with reduced motion, hidden without target or run", () => {
        const g = guide();
        const column = g.target.column.mesh;
        assert.equal(g.scene.children.length, 1);
        assert.ok(column.geometry.parameters.openEnded && column.material.forceSinglePass && !column.material.depthWrite && column.material.depthTest);
        assert.equal(column.material.blending, THREE_LIB.AdditiveBlending);
        g.state.mission.to = { x: g.renderPose.x + 40, z: g.renderPose.z };
        g.frame();
        assert.deepEqual([column.visible, column.position.x, column.position.z], [true, g.state.mission.to.x, g.renderPose.z]);
        assert.ok(column.material.uniforms.uScroll.value > 0);
        g.state.settings.reducedMotion = true;
        g.frame();
        assert.equal(column.material.uniforms.uScroll.value, 0);
        g.renderPose.x += 40 - guideModule.TARGET_GUIDE.fadeNear;
        g.frame();
        assert.equal(column.visible, false, "never in front of the car");
        g.renderPose.x -= 30;
        g.state.mission.to = { x: g.camera.position.x, z: g.camera.position.z };
        g.frame();
        assert.equal(column.visible, false, "nor between the camera and the car");
        g.state.mission.to = { x: g.renderPose.x + 40, z: g.renderPose.z };
        for (const screen of ["menu", "garage", "results"]) {
            g.state.screen = "playing";
            g.frame();
            assert.equal(column.visible, true);
            g.state.screen = screen;
            assert.equal(g.frame(), 0, screen);
            assert.equal(column.visible, false, screen);
        }
        g.state.screen = "playing";
        g.frame();
        g.target.reset();
        assert.deepEqual([column.visible, g.target.route.count], [false, 0], "run restart");
    });

    const cop = (x, extra = {}) => ({ los: true, state: "chase", revealed: true, mesh: { position: { x, z: 0 } }, ...extra });

    it("sight cones only for cops that see the player within 40 m, the 6 nearest, never an unrevealed one", () => {
        const police = [
            cop(30), cop(5, { los: false }), cop(41), cop(6, { revealed: false, state: "patrol" }), cop(7, { leaving: true }),
            cop(8, { blindTimer: 1 }), cop(9, { stunned: 1 }), cop(25), cop(12), cop(35), cop(18), cop(15), cop(20), cop(39),
        ];
        const out = new Array(6);
        const count = sightModule.pickSightCops(police, { x: 0, z: 0 }, out, new Float64Array(6));
        assert.equal(count, 6);
        assert.deepEqual(out.map((agent) => agent.mesh.position.x), [12, 15, 18, 20, 25, 30]);
    });

    it("one fan per seeing cop in the minimap's state colour, pointing at the car, none outside a run", () => {
        const splats = splatsModule.createSplats(new THREE_LIB.Scene());
        const state = { screen: "playing" };
        const police = [cop(20, { state: "patrol" }), cop(30, { state: "search" }), cop(10), cop(15, { los: false })];
        const cones = sightModule.createSightCones({ state, splats, renderPose: { x: 0, z: 0 }, entities: { police } });
        const draw = () => {
            splats.begin();
            cones.draw();
            splats.end();
            return splats.groupCount("sight");
        };
        assert.equal(draw(), 3);
        const colors = splats.meshes.add.geometry.getAttribute("aColor").array;
        ["sightConeChase", "sightCone", "sightConeSearch"].forEach((id, i) => {
            const color = splatsModule.splatType(id).color;
            assert.ok(Math.abs(colors[i * 3] - color.r) < 1e-6 && Math.abs(colors[i * 3 + 2] - color.b) < 1e-6, id);
        });
        assert.equal(splatsModule.splatType("sightCone").color.getHexString(), "63c8ff");
        assert.equal(splatsModule.splatType("sightConeChase").color.getHexString(), "ff5a4c");
        assert.equal(splatsModule.splatType("sightConeSearch").color.getHexString(), "ff9c45");
        const matrix = splats.meshes.add.instanceMatrix.array;
        const length = Math.hypot(matrix[8], matrix[10]);
        assert.ok(Math.abs(matrix[12] - (10 - length / 2)) < 1e-5 && length <= 10 - 2.5 + 1e-5, "apex at the cop, short of the car");
        state.screen = "results";
        assert.equal(draw(), 0);
    });

    it("in the running game: target and sight splats in the run, all gone in menu, garage and after a restart", () =>
        withGame((game) => {
            const { splats, entities } = game.runtime;
            const column = game.scene.getObjectByName("targetColumn");
            game.step(2);
            assert.ok(splats.groupCount("target") >= 1, "the job has a place");
            game.runtime.setHeat(3);
            game.step(600);
            const seeing = entities.police.filter((agent) => agent.los && agent.revealed !== false && !agent.leaving
                && Math.hypot(agent.mesh.position.x - game.state.renderPose.x, agent.mesh.position.z - game.state.renderPose.z) <= 40).length;
            assert.equal(splats.groupCount("sight"), Math.min(6, seeing));
            assert.ok(seeing > 0, "at heat 3 somebody sees the car");
            game.runtime.openMenu();
            game.step(1);
            assert.equal(splats.groupCount("target") + splats.groupCount("sight"), 0);
            assert.equal(column.visible, false);
            game.runtime.startRun();
            assert.equal(column.visible, false);
            game.step(2);
            assert.ok(splats.groupCount("target") >= 1);
            game.runtime.openGarage();
            game.step(1);
            assert.equal(splats.groupCount("target") + splats.groupCount("sight"), 0);
            assert.equal(column.visible, false);
        }));
});

// ---------------------------------------------------------------------------------------------------
// Phase 8: procedural windows, edge strips, roof objects, holograms and manhole steam.

const details = await import("../src/world/streetDetails.js");
const cityMaterials = await import("../src/world/materials.js");
const { createWeatherSystem } = await import("../src/systems/weather.js");

describe("buildings and atmosphere (Phase 8)", () => {
    const city = () => cityGen.getCity(cityGen.CITY_SEED, POIS);
    const colors = [[1, 0, 0], [0, 1, 1]];
    /** Runs `fn` with a Math.random that throws: placement must use its own stream only. */
    const withoutGameRandom = (fn) => {
        const original = Math.random;
        Math.random = () => { throw new Error("drew from Math.random"); };
        try { return fn(); } finally { Math.random = original; }
    };

    it("details are placed deterministically from private streams, on roofs, facades and roads", () => {
        const map = city();
        const all = () => [details.createRoofProps(map), details.createEdgeStrips(map, colors), details.createHologramSpots(map, colors), details.createManholes(map)];
        const [roofs, strips, holograms, manholes] = withoutGameRandom(all);
        assert.deepEqual(all(), [roofs, strips, holograms, manholes]);
        assert.ok(roofs.length > 50 && strips.length > 10 && manholes.length > 10, `${roofs.length} roof objects, ${strips.length} strips, ${manholes.length} manholes`);
        assert.deepEqual([...new Set(roofs.map((roof) => roof.part))].sort(), [...details.ROOF_PARTS].sort());
        for (const roof of roofs) {
            assert.ok(map.buildings.some((b) => !b.landmark && Math.abs(roof.x - b.x) < b.w / 2 && Math.abs(roof.z - b.z) < b.d / 2 && Math.abs(roof.y - b.h - details.ROOF_TOP) < 1e-9), "on a roof");
        }
        assert.ok(holograms.length > 0 && holograms.length <= details.MAX_HOLOGRAMS && details.MAX_HOLOGRAMS === 12);
        for (const spot of holograms) {
            assert.equal(cityGen.districtIdAt(spot.x, spot.z), "core");
            assert.ok(spot.y - spot.height / 2 >= 4, "above car height");
            assert.notEqual(cityGen.surfaceCodeAt(map.surface, spot.x, spot.z), cityGen.SURFACE.road, "not over the road");
        }
        for (const manhole of manholes) assert.equal(cityGen.surfaceCodeAt(map.surface, manhole.x, manhole.z), cityGen.SURFACE.road);
    });

    it("the built city adds 3 roof batches and 1 hologram draw, and no obstacle", () => {
        const { scene, world } = buildWorldScene();
        const roofs = propBatches(scene).filter((mesh) => mesh.userData.propPart.startsWith("roof"));
        assert.equal(roofs.length, details.ROOF_PARTS.length, "one batch per part, not split per chunk");
        assert.ok(roofs.every((mesh) => mesh.material.userData.occlusionFade && !mesh.castShadow), "fade with the building, no shadow draws");
        const triangles = roofs.reduce((sum, mesh) => sum + mesh.count * (mesh.geometry.index.count / 3), 0);
        assert.ok(triangles < 30000, `${triangles} triangles of roof objects`);
        const holograms = scene.children.filter((object) => object.name === "holograms");
        assert.equal(holograms.length, 1);
        const [mesh] = holograms;
        assert.ok(mesh.isInstancedMesh && mesh.count <= 12);
        assert.equal(mesh.material.blending, THREE_LIB.AdditiveBlending);
        assert.equal(mesh.material.depthWrite, false);
        assert.equal(mesh.material.userData.occlusionFade, true);
        assert.ok(world.obstacles.every((obstacle) => !obstacle.type.startsWith("roof") && obstacle.type !== "manhole"));
        assert.equal(world.obstacles.length, city().props.filter((record) => record.type !== "none").length);
        world.updateVisuals(2, 1, 0, false);
        assert.ok(mesh.material.uniforms.uHoloTime.value > 0);
        assert.equal(cityMaterials.windowUniforms.uWindowMotion.value, 1);
        world.updateVisuals(2, 1, 0, true);
        assert.equal(mesh.material.uniforms.uHoloTime.value, 0, "reduced motion: static");
        assert.equal(cityMaterials.windowUniforms.uWindowMotion.value, 0);
    });

    it("window flicker chains with the occlusion fade and seeds each window from its own centre", () => {
        const { scene } = buildWorldScene();
        const material = cityMeshes(scene).find((mesh) => mesh.material.name === "city:windows").material;
        assert.match(material.customProgramCacheKey(), /window-flicker.*occlusion/);
        const shader = { uniforms: {}, vertexShader: THREE_LIB.ShaderLib.basic.vertexShader, fragmentShader: THREE_LIB.ShaderLib.basic.fragmentShader };
        material.onBeforeCompile(shader);
        assert.ok(shader.vertexShader.includes("windowSeed") && shader.vertexShader.includes("vFadeWorld"));
        assert.ok(shader.fragmentShader.includes("diffuseColor.rgb *= vWindowLevel") && shader.fragmentShader.includes("uFadeCount"));
        assert.equal(shader.uniforms.uWindowTime, cityMaterials.windowUniforms.uWindowTime);
    });

    it("edge strips join the neon bucket only in chunks that already have a neon mesh", async () => {
        const { build } = await import("../src/world/buildContext.js");
        const { flushBuildingEmitters } = await import("../src/world/buildings.js");
        const saved = { ...build };
        const added = [];
        const quad = (x) => ({ x, y: 5, z: 1, ry: 0, color: [1, 1, 1] });
        try {
            Object.assign(build, { sink: { windows: [], neon: [quad(1)] }, neonMaterial: "neon", windowMaterial: "windows", mesh: { addGeometry: (material, geometry) => added.push([material, geometry.getAttribute("position").count]) } });
            flushBuildingEmitters([quad(2), quad(500)]);
        } finally {
            Object.assign(build, saved);
        }
        assert.deepEqual(added, [["neon", 8]], "one mesh: the sign and the strip beside it; the far strip is dropped");
    });

    it("manhole steam puffs near the player on high and low, not on mobile or with reduced motion", () => {
        const puffs = (tier, settings = {}) => {
            let count = 0;
            const state = { player: { x: 0, z: 0 }, weather: { mode: "clear", wetness: 0 }, settings, screen: "playing", time: { cycle: 0 } };
            const weather = createWeatherSystem({
                state, scene: {}, renderer: {}, lights: null, audio: null,
                post: { getQualityConfig: () => quality.QUALITY_LEVELS[tier], setAtmosphere() {}, setWetness() {} },
                world: { obstacles: [], manholes: [{ x: 5, z: 5 }, { x: 200, z: 0 }], updateVisuals() {} },
                effects: { spawnSmoke: () => { count += 1; } },
            });
            for (let i = 0; i < 120; i += 1) weather.update(1 / 60);
            return count;
        };
        assert.ok(puffs("high") >= 4 && puffs("low") >= 4, "the near manhole only, a few puffs in 2 s");
        assert.ok(puffs("high") <= 6);
        assert.equal(puffs("mobile"), 0);
        assert.equal(puffs("high", { reducedMotion: true }), 0);
    });
});

// ---------------------------------------------------------------------------------------------------
// Phase 8: light strips on the cars and light trails behind the tail lights.

const { createLightTrails, TRAIL } = await import("../src/render/lightTrails.js");

describe("light strips and light trails (Phase 8)", () => {
    const vehicle = (x = 0, z = 0) => {
        const car = createCar(CAR_MODELS[0], builderMaterials);
        car.position.set(x, 0.37, z);
        return car;
    };
    const rig = (cops = 0) => {
        const scene = new THREE_LIB.Scene();
        const trails = createLightTrails(scene);
        const player = createCar(CAR_MODELS[0], builderMaterials, { player: true });
        const police = Array.from({ length: cops }, (_, i) => ({ mesh: vehicle(5 + i * 3, 0), speed: 25 }));
        const frame = { player, speed: 25, nitro: false, braking: false, police, cops: 4, reduced: false };
        const drive = (steps, dz = 0.4) => {
            for (let i = 0; i < steps; i += 1) {
                player.position.z += dz;
                for (const agent of police) agent.mesh.position.z += dz;
                trails.update(1 / 60, frame);
            }
        };
        return { scene, trails, player, police, frame, drive };
    };
    const brightest = (trails) => trails.mesh.geometry.getAttribute("color").array.reduce((max, value) => Math.max(max, value), 0);

    it("every car carries its light strips in the existing light meshes, at no extra draw", () => {
        const player = createCar(CAR_MODELS[0], builderMaterials, { player: true });
        const npc = vehicle();
        const height = CAR_MODELS[0].height;
        const hasY = (geometry, y) => {
            const position = geometry.getAttribute("position");
            for (let i = 0; i < position.count; i += 1) if (Math.abs(position.getY(i) - y) < 1e-4) return true;
            return false;
        };
        const tailStrip = 0.145 + 0.0125;
        assert.ok(hasY(npc.userData.parts.meshes.tail.geometry, tailStrip), "rear light bar");
        assert.ok(hasY(npc.userData.parts.meshes.head.geometry, -0.075 - 0.0125), "front light strip");
        assert.ok(hasY(player.userData.parts.meshes.lights.geometry, height / 2 - 0.09 + 0.015), "player waist lines");
        assert.ok(vehicles.countCarDraws(npc) <= 9);
        assert.ok(vehicles.countCarDraws(createCar(CAR_MODELS[0], builderMaterials, { player: true, headlightSpot: true })) <= 9);
        assert.equal(vehicles.countCarDraws(createCar(CAR_MODELS[0], builderMaterials, { lod: "low" })), 2);
    });

    it("one mesh with a fixed pool: the player and at most the 4 nearest cops, mobile the player only", () => {
        const { scene, trails, police, frame, drive } = rig(8);
        const geometry = trails.mesh.geometry;
        const arrays = [geometry.getAttribute("position").array, geometry.getAttribute("color").array, geometry.index.array];
        drive(60);
        assert.equal(scene.children.length, 1, "one draw for all trails");
        assert.ok(trails.mesh.visible);
        const owners = [1, 2, 3, 4].map((slot) => trails.ownerOf(slot));
        assert.deepEqual(new Set(owners), new Set(police.slice(0, 4)), "the four nearest");
        assert.equal(trails.pointsOf(0), TRAIL.points);
        assert.deepEqual([geometry.getAttribute("position").array, geometry.getAttribute("color").array, geometry.index.array], arrays);
        arrays.forEach((array, i) => assert.equal([geometry.getAttribute("position").array, geometry.getAttribute("color").array, geometry.index.array][i], array, "no new buffers"));
        assert.equal(arrays[0].length, (TRAIL.cops + 1) * 2 * TRAIL.points * 2 * 3);
        assert.ok(arrays[0].every(Number.isFinite));
        frame.cops = 0;
        drive(1);
        assert.deepEqual([1, 2, 3, 4].map((slot) => trails.pointsOf(slot)), [0, 0, 0, 0]);
        assert.ok(trails.pointsOf(0) > 0);
        assert.deepEqual(quality.QUALITY_TIERS.map((tier) => quality.QUALITY_LEVELS[tier].trailCops), [4, 4, 0]);
    });

    it("an unrevealed unmarked cop gets no trail until it is revealed", () => {
        const { trails, police, drive } = rig(2);
        police[0].revealed = false;
        drive(40);
        const owners = () => [1, 2, 3, 4].map((slot) => trails.ownerOf(slot));
        assert.ok(!owners().includes(police[0]), "the disguise holds");
        assert.ok(owners().includes(police[1]));
        police[0].revealed = true;
        drive(1);
        assert.ok(owners().includes(police[0]));
    });

    it("on the idle screens the near NPC cars keep their splat road light", () =>
        withGame((game) => {
            const { post } = stubPipeline(game);
            post.setQuality("high");
            const { splats, entities } = game.runtime;
            game.step(2);
            game.runtime.openMenu();
            const cars = [...entities.traffic, ...entities.police];
            for (const agent of cars) agent.mesh.position.x = game.state.player.x + 500;
            game.runtime.update(1 / 60, idle());
            assert.equal(splats.groupCount("cone"), 0);
            const car = entities.traffic[0].mesh;
            setCarLod(car, "full");
            car.position.set(game.state.player.x + 8, car.position.y, game.state.player.z);
            game.runtime.update(1 / 60, idle());
            assert.equal(splats.groupCount("cone"), 1);
            setNpcShadowsEnabled(true);
            setHeadlightSpotEnabled(true);
        }));

    it("stronger with speed, nitro and braking; shorter and dimmer with reduced motion", () => {
        const level = (patch) => {
            const { trails, frame, drive } = rig();
            Object.assign(frame, patch);
            drive(40);
            return { glow: brightest(trails), points: trails.pointsOf(0), visible: trails.mesh.visible };
        };
        const slow = level({ speed: 3 });
        assert.equal(slow.visible, false, "no trail (and no draw) when slow");
        const cruise = level({ speed: 17 });
        assert.ok(level({ speed: 25 }).glow > cruise.glow);
        assert.ok(level({ speed: 17, nitro: true }).glow > level({ speed: 17, braking: true }).glow);
        assert.ok(level({ speed: 17, braking: true }).glow > cruise.glow);
        const reduced = level({ speed: 17, reduced: true });
        assert.ok(reduced.glow < cruise.glow && reduced.points === TRAIL.reducedPoints);
    });

    it("cleared on a jump over 20 m, on clear(), on another player car and on a respawned cop", () => {
        const { trails, player, police, frame, drive } = rig(1);
        drive(40);
        player.position.z += 25;
        police[0].mesh.position.z += 25;
        trails.update(1 / 60, frame);
        assert.deepEqual([trails.pointsOf(0), trails.pointsOf(1)], [1, 1], "the jump starts both over");
        drive(20);
        frame.player = createCar(CAR_MODELS[1], builderMaterials, { player: true });
        frame.player.position.copy(player.position);
        trails.update(1 / 60, frame);
        assert.equal(trails.pointsOf(0), 1, "car change");
        police[0] = { mesh: police[0].mesh, speed: 25 };
        trails.update(1 / 60, frame);
        assert.equal(trails.pointsOf(1), 1, "a new agent in the same pooled mesh");
        trails.clear();
        assert.deepEqual([trails.pointsOf(0), trails.pointsOf(1), trails.mesh.visible], [0, 0, false]);
    });

    it("in the running game: trails in the run, gone after a placement, in the menu and after a restart", () =>
        withGame((game) => {
            game.runtime.reset();
            const trails = game.scene.getObjectByName("lightTrails");
            assert.ok(trails && !trails.visible);
            game.runtime.simulate(150, createFakeInput({ throttle: true }));
            assert.ok(trails.visible, "driving fast draws them");
            const { x, z } = game.state.player;
            game.runtime.placePlayer(x + 1, z, 0);
            const xs = trails.geometry.getAttribute("position").array;
            game.runtime.simulate(1, idle());
            assert.ok(!trails.visible, "a short teleport clears too");
            game.runtime.simulate(150, createFakeInput({ throttle: true }));
            game.runtime.reset();
            game.runtime.simulate(1, idle());
            assert.ok(!trails.visible);
            assert.equal(trails.geometry.getAttribute("position").array, xs);
            game.runtime.simulate(150, createFakeInput({ throttle: true }));
            game.runtime.openMenu();
            game.runtime.update(1 / 60, idle());
            assert.ok(!trails.visible, "menu");
        }));

    it("mobile drops the roof objects (3 draws) to stay within its draw allowance, desktop keeps them", () =>
        withGame((game) => {
            const { post } = stubPipeline(game);
            const roofs = [];
            game.scene.traverse((node) => { if (node.userData.propPart?.startsWith("roof")) roofs.push(node); });
            assert.equal(roofs.length, 3);
            for (const [tier, visible] of [["mobile", false], ["low", true], ["mobile", false], ["high", true]]) {
                post.setQuality(tier);
                assert.deepEqual(roofs.map((mesh) => mesh.visible), [visible, visible, visible], tier);
            }
            setNpcShadowsEnabled(true);
            setHeadlightSpotEnabled(true);
        }));

    it("prewarm compiles the hidden scene meshes and the reflection programs, without merging the city", () =>
        withGame(async (game) => {
            const compiled = [];
            game.renderer.compileAsync = async (object) => compiled.push(object);
            assert.equal(await game.runtime.prewarm(), true);
            assert.ok(compiled.includes(game.scene), "the whole scene, also what is still invisible");
            const reflection = game.post.getReflection?.();
            if (reflection) {
                assert.ok(compiled.includes(reflection.scene));
                assert.deepEqual(reflection.scene.children.map((child) => child.name), ["reflection:lights"], "the stand-in is gone again");
            }
        }));
});

// ---------------------------------------------------------------------------------------------------
// Phase 8b-1: one vehicle geometry format before the first model, ao in the city merge, the Old Town bench scene.

describe("vehicle geometry format (Phase 8b-1)", () => {
    const allParts = [null, ...parts.PART_NAMES];

    /** Index, position, normal and white color; uv only where `uv` says so. */
    function assertVehicleFormat(geometry, label, { uv = false, white = true } = {}) {
        const names = Object.keys(geometry.attributes).sort().join();
        assert.equal(names, uv ? "color,normal,position,uv" : "color,normal,position", `${label}: attributes`);
        assert.ok(geometry.index && geometry.index.count % 3 === 0, `${label}: indexed triangles`);
        const color = geometry.getAttribute("color");
        assert.equal(color.count, geometry.getAttribute("position").count, `${label}: one colour per vertex`);
        if (white) assert.ok(color.array.every((value) => value === 1), `${label}: white`);
    }

    it("every body with every attachment and light yields one geometry per used group, none lost in a merge", () => {
        const errors = [];
        const realError = console.error;
        console.error = (...args) => errors.push(args.join(" "));
        try {
            for (const [body, archetype] of Object.entries(BODY_ARCHETYPES)) {
                for (const part of allParts) {
                    for (const lights of parts.LIGHT_STYLE_NAMES) {
                        const model = { body, length: 4.5, width: 1.9, height: 0.75, lights, features: part ? [part] : [] };
                        const context = parts.partContext(model, archetype);
                        const used = new Set(["glass", "paint", "trim", "dark", "head", "tail", "strip"]);
                        for (const name of [...archetype.features, ...model.features]) for (const group of Object.keys(parts.PARTS[name](context))) used.add(group);
                        const entry = vehicles.staticGeometry(model, archetype);
                        for (const group of ["glass", "paint", "trim", "dark", "accent", "head", "tail", "glow", "strip"]) {
                            const label = `${body} + ${part} + ${lights}: ${group}`;
                            if (!used.has(group)) assert.equal(entry[group], null, `${label} stays empty`);
                            else {
                                assert.ok(entry[group], `${label} exists`);
                                assertVehicleFormat(entry[group], label, { uv: group === "paint" });
                            }
                        }
                    }
                }
            }
        } finally {
            console.error = realError;
        }
        assert.deepEqual(errors, [], "mergeGeometries never failed");
    });

    it("every mesh of every car and of the city whose material has vertexColors has a color attribute", () => {
        const physical = PAINT_JOBS.find((job) => FINISHES[job.finish]?.physical);
        const everything = LOOK_GROUPS.flatMap((group) => group.options.map((option) => option.unlock)).filter(Boolean);
        let checked = 0;
        const check = (root, label) => root.traverse((node) => {
            if (!node.isMesh) return;
            for (const material of [node.material].flat()) {
                if (!material.vertexColors) continue;
                checked += 1;
                assert.ok(node.geometry.getAttribute("color"), `${label}: ${node.name || material.type} has no color`);
            }
        });
        for (const model of CAR_MODELS) {
            const car = createCar(model, builderMaterials, { player: true });
            const paint = car.userData.parts.meshes.paint;
            for (const look of [DEFAULT_LOOK, { ...DEFAULT_LOOK, paint: physical.id, rims: "neonRing" }, { ...DEFAULT_LOOK, rims: "turbine" }, DEFAULT_LOOK]) {
                vehicles.applyLook(car, resolveLook(look, everything));
                assert.equal(paint.material.vertexColors, true, `${model.id}: ${look.paint} paint reads the colours`);
                check(car, `${model.id} ${look.paint}`);
            }
            vehicles.applyTuning(car, { engine: 3, grip: 2, nitro: 2, armor: 3 }, true);
            car.userData.parts.tune.traverse((node) => {
                if (node.isMesh && node.geometry.type === "BoxGeometry") assertVehicleFormat(node.geometry, `${model.id}: upgrade part`);
            });
            check(car, `${model.id} tuned`);
        }
        const npcs = [...Object.keys(fleet.CIVILIAN_TYPES).map((typeId) => [fleet.buildCivilian(typeId, "harbor", seeded), {}]),
            ...fleet.allPoliceModels().map((model) => [model, { police: true, lightbar: model.lightbar, hidden: false }])];
        for (const [model, options] of npcs) {
            for (const lod of ["full", "low"]) {
                const car = createCar(model, builderMaterials, { ...options, lod });
                if (lod === "full") assert.equal(car.userData.parts.meshes.paint.material.vertexColors, true, `${model.id}: NPC paint`);
                check(car, `${model.id} ${lod}`);
                car.traverse((node) => {
                    if (node.isMesh && node.geometry.getAttribute("normal") && node.geometry.getAttribute("color")) {
                        assertVehicleFormat(node.geometry, `${model.id} ${lod} ${node.name}`, { uv: node === car.userData.parts.meshes?.paint, white: false });
                    }
                });
            }
        }
        const { scene, world } = buildWorldScene();
        assert.ok(world);
        check(scene, "city");
        assert.ok(checked > 500, `${checked} vertex-coloured meshes checked`);
    });

    it("draws per car are exactly those of Phase 8", () => {
        for (const model of CAR_MODELS) assert.equal(vehicles.countCarDraws(createCar(model, builderMaterials, { player: true })), 10, model.id);
        for (const typeId of Object.keys(fleet.CIVILIAN_TYPES)) {
            const model = fleet.buildCivilian(typeId, "core", () => 0.5);
            assert.equal(vehicles.countCarDraws(createCar(model, builderMaterials)), 8, typeId);
            assert.equal(vehicles.countCarDraws(createCar(model, builderMaterials, { lod: "low" })), 2, `${typeId} LOD`);
        }
        for (const model of fleet.allPoliceModels()) {
            const options = { police: true, lightbar: model.lightbar, hidden: model.hidden };
            assert.equal(vehicles.countCarDraws(createCar(model, builderMaterials, options)), model.hidden ? 8 : 10, model.id);
            assert.equal(vehicles.countCarDraws(createCar(model, builderMaterials, { ...options, lod: "low" })), 2, `${model.id} LOD`);
        }
    });

    it("draw groups of the merged NPC wheels are counted in indices", () => {
        const car = createCar(CAR_MODELS[0], builderMaterials);
        const { geometry } = car.userData.parts.wheelsMesh;
        const [tires, rims] = geometry.groups;
        assert.deepEqual([tires.start, rims.start, rims.start + rims.count], [0, tires.count, geometry.index.count]);
    });

    it("the city colour buffers are the same as before the format change", () => {
        const { scene } = buildWorldScene();
        const chunks = cityMeshes(scene).map((mesh) => {
            const { array } = mesh.geometry.getAttribute("color");
            return `${mesh.userData.cityChunk}:${createHash("sha256").update(Buffer.from(array.buffer, array.byteOffset, array.byteLength)).digest("hex")}`;
        }).sort();
        // Recorded on the Phase 8 commit 39d1d4d; only a phase that changes the city on purpose records a new one.
        assert.equal(chunks.length, 486);
        assert.equal(createHash("sha256").update(chunks.join("\n")).digest("hex"), "65db53675083edac02bc93f4314be4a1fc1c3b3de5d1e665a31beb49e9e87175");
    });

    it("ao darkens a city piece and keeps its hue", () => {
        const flat = new THREE_LIB.MeshStandardMaterial({ vertexColors: true });
        const builder = cityMeshModule.createCityMeshBuilder({ buckets: { flat: { material: flat } } });
        const container = new THREE_LIB.Color("#c8362c");
        const shaded = new THREE_LIB.BoxGeometry(2, 2, 4);
        shaded.setAttribute("ao", new THREE_LIB.BufferAttribute(new Float32Array(shaded.getAttribute("position").count).fill(0.5), 1));
        builder.addGeometry("flat", shaded, { color: container });
        const own = new THREE_LIB.BoxGeometry(1, 1, 1);
        own.setAttribute("color", new THREE_LIB.BufferAttribute(new Float32Array(own.getAttribute("position").count * 3).fill(2), 3));
        builder.addGeometry("flat", own, { color: container });
        const { meshes } = builder.build(new THREE_LIB.Scene());
        const merged = meshes[0].geometry;
        const color = merged.getAttribute("color");
        assert.equal(merged.getAttribute("ao"), undefined, "ao is baked, not carried along");
        assert.deepEqual([color.getX(0), color.getY(0), color.getZ(0)], [container.r, container.g, container.b].map((value) => Math.fround(value * 0.5)));
        const last = color.count - 1;
        assert.deepEqual([color.getX(last), color.getY(last), color.getZ(last)], [2, 2, 2], "own colours without ao stay as they are (neon above 1)");
    });

    it("the job and event vehicles keep the values they had inline", () => {
        const [comet, mule] = [CAR_MODELS[2], CAR_MODELS[3]];
        assert.deepEqual(fleet.MISSION_VEHICLES, {
            convoy: { ...comet, name: "Konvoi-Wagen", color: "#7fd6ff", trim: "#102534", roof: "sport" },
            armored: { ...mule, name: "APC Van", color: "#626b76", trim: "#171b21", width: 2.38, length: 5.3 },
            hotVan: { ...mule, name: "Hot Van", color: "#ff6a4f", trim: "#2b1515" },
            vip: { ...comet, name: "VIP", color: "#7fd6ff", trim: "#102534", roof: "sport" },
        });
    });

    it("the oldtown bench scene has 8 poses on free road in Old Town", async () => {
        const { BENCH_SCENE_SETUP } = await import("../src/core/bench.js");
        const { world } = buildWorldScene();
        assert.equal(BENCH_SCENE_SETUP.oldtown.poses.length, 8);
        for (const pose of BENCH_SCENE_SETUP.oldtown.poses) {
            const label = `(${pose.x}, ${pose.z})`;
            assert.equal(cityGen.districtIdAt(pose.x, pose.z), "oldtown", label);
            assert.ok(!insideBuilding(world, pose.x, pose.z, 1.5), `${label} is inside a building`);
            assert.ok(heights.roadSurfaceAt(pose.x, pose.z), `${label} is on the road`);
        }
        assert.equal(readUrlOverrides("?bench=oldtown").bench, "oldtown");
    });
});

describe("Blender models (Phase 8b-1: tools/blender, no Blender needed)", () => {
    const modelFile = (name) => fileURLToPath(new URL(`../src/assets/models/${name}`, import.meta.url));
    const LEVELS = ["full", "lod"];
    let tool;
    let spec;
    let manifest;
    let reader;
    let nodes;
    let pilots;

    before(async () => {
        const build = await import("../tools/blender/build.mjs");
        const specModule = await import("../tools/blender/spec.mjs");
        reader = await import("./lib/glbRead.mjs");
        tool = build;
        spec = specModule.buildSpec();
        pilots = specModule.PILOTS.map((name) => spec.shapes.find((shape) => shape.name === name));
        manifest = JSON.parse(readFileSync(build.MANIFEST, "utf8"));
        nodes = new Map(["cars.glb", "traffic.glb"].flatMap((file) => [...reader.readGlb(readFileSync(modelFile(file))).nodes]));
    });

    const node = (name) => {
        const found = nodes.get(name);
        assert.ok(found, `${name} is in the model files`);
        return found;
    };
    const near = (value, wanted, label, tolerance = 0.05) => assert.ok(Math.abs(value - wanted) <= tolerance, `${label}: ${value.toFixed(3)}, expected ${wanted.toFixed(3)}`);

    it("the size list has the 29 body shapes of the plan", () => {
        assert.equal(spec.shapes.length, 29);
        assert.equal(new Set(spec.shapes.map((shape) => shape.name)).size, 29);
    });

    it("--only rebuilds the file that holds the model", () => {
        assert.deepEqual(tool.filesFor(spec, null), ["cars", "traffic"]);
        for (const [only, file] of [["comet", "cars"], ["lights-slit-comet", "cars"], ["lights-slit-sedan", "traffic"], ["rim-disc", "traffic"], ["beacons-bar-interceptor", "traffic"]]) {
            assert.deepEqual(tool.filesFor(spec, only), [file], only);
        }
    });

    it("the manifest matches the scripts and the size list (else run npm run art)", () => {
        assert.equal(manifest.blender, tool.BLENDER_VERSION);
        assert.deepEqual(Object.keys(manifest.outputs), ["cars.glb", "traffic.glb"]);
        const inputs = tool.inputHashes();
        for (const [file, output] of Object.entries(manifest.outputs)) {
            assert.deepEqual(output.inputs, inputs, `${file} was built from other scripts`);
            assert.equal(output.spec, tool.specHash(spec), `${file} was built from another size list`);
        }
    });

    it("sha256, size and triangle counts of the .glb files match the manifest", () => {
        for (const [file, output] of Object.entries(manifest.outputs)) {
            const data = readFileSync(modelFile(file));
            assert.equal(data.length, output.bytes, file);
            assert.equal(createHash("sha256").update(data).digest("hex"), output.sha256, file);
            const counted = Object.fromEntries([...reader.readGlb(data).nodes].map(([name, entry]) => [name, reader.triangleCount(entry)]));
            assert.deepEqual(counted, output.triangles, file);
        }
    });

    it("the files stay within 650 KB each and 1400 KB together, gzipped", async () => {
        const { gzipSync } = await import("node:zlib");
        const sizes = Object.keys(manifest.outputs).map((file) => gzipSync(readFileSync(modelFile(file)), { level: 9 }).length);
        for (const size of sizes) assert.ok(size <= 650 * 1024, `${size} bytes`);
        assert.ok(sizes.reduce((a, b) => a + b, 0) <= 1400 * 1024);
    });

    it("every shape of the size list has full and lod, lights and beacons, without exceptions (Phase 8b-2)", () => {
        for (const shape of spec.shapes) {
            for (const level of LEVELS) {
                node(`body/${shape.key}/${level}`);
                assert.ok(shape.lights.length > 0, shape.name);
                for (const style of shape.lights) node(`lights/${style}/${shape.key}/${level}`);
                for (const style of shape.beacons) node(`beacons/${style}/${shape.key}/${level}`);
            }
        }
        assert.equal(pilots.length, spec.shapes.length, "every shape has a recipe");
    });

    it("every pilot car has full and lod, its lights, beacons, wheels and all anchors", () => {
        const anchors = ["exhaustL", "exhaustR", "frontBumper", "hood", "lightbar", "rearBumper", "roof", "sideL", "sideR", "tail", "trailL", "trailR"];
        for (const level of LEVELS) {
            for (const shape of pilots) {
                const body = node(`body/${shape.key}/${level}`);
                assert.deepEqual(Object.keys(body.extras.anchors).sort(), anchors, shape.name);
                for (const part of ["paint", "glass", "trim", "dark"]) assert.ok(body.primitives[part], `${shape.name} ${level}: ${part}`);
                // The near lamps bring their dark housings, the far ones are two quads.
                const lampParts = level === "full" ? ["dark", "head", "tail"] : ["head", "tail"];
                for (const style of shape.lights) assert.deepEqual(Object.keys(node(`lights/${style}/${shape.key}/${level}`).primitives), lampParts);
                for (const style of shape.beacons) {
                    const beacon = node(`beacons/${style}/${shape.key}/${level}`);
                    assert.ok(beacon.primitives.red && beacon.primitives.blue, `${style} flashes red and blue`);
                }
            }
        }
        for (const level of ["player", ...LEVELS]) {
            for (const style of Object.keys(spec.tires)) node(`tire/${style}/${level}`);
            for (const style of spec.rims) node(`rim/${style}/${level}`);
        }
        assert.ok(node(`body/${pilots[0].key}/full`).primitives.strip, "the player car has its neon waist lines");
    });

    it("vertices are int16 positions, int8 normals and uint8 shading; glowing parts and glass are unshaded", () => {
        for (const [name, entry] of nodes) {
            for (const [part, { attributes, ao, indices, positions }] of Object.entries(entry.primitives)) {
                const label = `${name} ${part}`;
                assert.deepEqual([attributes.POSITION.componentType, attributes.NORMAL.componentType, attributes.COLOR_0.componentType], [5122, 5120, 5121], label);
                assert.ok(indices.length % 3 === 0 && indices.every((index) => index < positions.length / 3), `${label}: indices`);
                const glowing = ["glass", "head", "tail", "glow", "strip", "red", "blue"].includes(part) || name.startsWith("rim/neonRing/");
                if (glowing) assert.ok(ao.every((value) => value === 1), `${label}: unshaded`);
            }
        }
    });

    it("body, roof height and wheels match the game's sizes to 5 cm", () => {
        for (const shape of pilots) {
            const body = node(`body/${shape.key}/full`);
            const [low, high] = reader.nodeBounds(body, ["paint"]);
            near(low[2], -shape.length / 2, `${shape.name} rear`);
            near(high[2], shape.length / 2, `${shape.name} front`);
            near(low[1], -shape.height / 2, `${shape.name} bottom`);
            near(reader.nodeBounds(body, ["trim"])[1][1], shape.roofY + 0.035, `${shape.name} roof`);
            // A bike is open: no flanks to measure, no fenders.
            if (shape.wheels.length === 2) continue;
            // Width below the mirrors and beside the wheels; over them the fenders reach out to the tyre's face.
            const flank = (y) => y < shape.height / 2 - 0.1;
            const atWheel = (z) => shape.wheels.some((wheel) => Math.abs(z - wheel.z) < wheel.radius + 0.32);
            const [left, right] = reader.nodeBounds(body, ["paint"], (x, y, z) => flank(y) && !atWheel(z));
            near(left[0], -shape.width / 2, `${shape.name} left`);
            near(right[0], shape.width / 2, `${shape.name} right`);
            const tyreFace = Math.abs(shape.wheels[0].x) + shape.tyreWidth / 2;
            const [fenderLeft, fenderRight] = reader.nodeBounds(body, ["paint"], (x, y, z) => flank(y) && atWheel(z));
            for (const reach of [-fenderLeft[0], fenderRight[0]]) assert.ok(reach >= tyreFace - 0.005 && reach <= tyreFace + 0.03, `${shape.name} fender ${reach}, tyre face ${tyreFace}`);
        }
        for (const level of LEVELS) {
            for (const [style, size] of Object.entries(spec.tires)) {
                const [low, high] = reader.nodeBounds(node(`tire/${style}/${level}`));
                near(high[1], size.radius, `tyre ${style} ${level} radius`);
                near(high[0] - low[0], size.width, `tyre ${style} ${level} width`);
            }
        }
    });

    it("triangles per car with wheels stay within the budget (player 5500, NPC 3000 near and 650 far)", () => {
        const count = (name) => reader.triangleCount(node(name));
        for (const shape of pilots) {
            const player = shape.group === "player";
            const rims = player ? spec.rims : ["disc", "turbine"];
            const tires = player ? Object.keys(spec.tires) : ["standard"];
            for (const level of LEVELS) {
                const wheel = player && level === "full" ? "player" : level;
                const worst = count(`body/${shape.key}/${level}`)
                    + Math.max(...shape.lights.map((style) => count(`lights/${style}/${shape.key}/${level}`)))
                    + Math.max(0, ...shape.beacons.map((style) => count(`beacons/${style}/${shape.key}/${level}`)))
                    + 4 * (Math.max(...rims.map((style) => count(`rim/${style}/${wheel}`))) + Math.max(...tires.map((style) => count(`tire/${style}/${wheel}`))));
                const limit = level === "lod" ? 650 : player ? 5500 : 3000;
                assert.ok(worst <= limit, `${shape.name} ${level}: ${worst} of ${limit}`);
            }
        }
    });
});


describe("Blender model loader (Phase 8b-1: render/models.js)", () => {
    let models;
    let files;
    let spec;
    let pilots;
    let reader;

    before(async () => {
        const headless = await import("./lib/headlessRuntime.mjs");
        const specModule = await import("../tools/blender/spec.mjs");
        models = await import("../src/render/models.js");
        reader = await import("./lib/glbRead.mjs");
        files = await headless.readModelFiles();
        spec = specModule.buildSpec();
        pilots = specModule.PILOTS.map((name) => spec.shapes.find((shape) => shape.name === name));
    });

    /** parseModels() with its warnings collected instead of printed. */
    function parse(bytes) {
        const warnings = [];
        const real = console.warn;
        console.warn = (message) => warnings.push(message);
        try {
            return { store: models.parseModels(bytes), warnings };
        } finally {
            console.warn = real;
        }
    }

    /** A copy of a model file with one text of its JSON replaced by one of the same length. */
    function patched(data, from, to) {
        assert.equal(from.length, to.length);
        const copy = Buffer.from(data);
        const at = copy.indexOf(from);
        assert.ok(at > 0, `${from} is in the file`);
        copy.write(to, at);
        return copy;
    }

    /** fetch() over the committed files; `answer(file, response, signal)` may replace a response. */
    const fakeFetch = (answer = (file, response) => response) => async (url, { signal } = {}) => {
        const file = Object.keys(models.MODEL_FILES).find((name) => models.MODEL_FILES[name] === url);
        return answer(file, { ok: true, arrayBuffer: async () => new Uint8Array(files[file]).buffer }, signal);
    };
    const loaded = () => ({ cars: models.MODEL_LOADED, traffic: models.MODEL_LOADED });
    const without = (file) => ({ ...loaded(), [file]: models.MODEL_FALLBACK });

    it("the committed files give every pilot model in the vehicle format, values as written", () => {
        const { store, warnings } = parse(files);
        assert.deepEqual(warnings, []);
        assert.deepEqual(store.status, loaded());
        const raw = new Map(["cars", "traffic"].flatMap((file) => [...reader.readGlb(files[file]).nodes]));
        const same = (name, entry) => {
            assert.ok(entry, name);
            for (const [part, written] of Object.entries(raw.get(name).primitives)) {
                const geometry = entry[part];
                assert.ok(geometry, `${name}: ${part}`);
                const { position, normal, color } = geometry.attributes;
                assert.deepEqual(Object.keys(geometry.attributes).sort(), ["color", "normal", "position"]);
                for (const attribute of [position, normal, color]) assert.ok(attribute.array instanceof Float32Array && attribute.itemSize === 3, `${name} ${part}: Float32`);
                assert.deepEqual([...geometry.index.array], written.indices, `${name} ${part}: index`);
                assert.deepEqual([...position.array], written.positions.map(Math.fround), `${name} ${part}: positions`);
                assert.deepEqual([...color.array], written.ao.map(Math.fround), `${name} ${part}: the shading is the colour`);
                assert.ok(Math.abs(Math.hypot(normal.getX(0), normal.getY(0), normal.getZ(0)) - 1) < 0.03, `${name} ${part}: unit normals`);
            }
        };
        for (const level of ["full", "lod"]) {
            for (const shape of pilots) {
                const body = store.body(shape.key, level);
                same(`body/${shape.key}/${level}`, body);
                assert.equal(Object.keys(body.anchors).length, 12);
                for (const style of shape.lights) same(`lights/${style}/${shape.key}/${level}`, store.lights(style, shape.key, level));
                for (const style of shape.beacons) same(`beacons/${style}/${shape.key}/${level}`, store.beacons(style, shape.key, level));
            }
        }
        for (const level of ["player", "full", "lod"]) {
            for (const style of Object.keys(spec.tires)) same(`tire/${style}/${level}`, store.tire(style, level));
            for (const style of spec.rims) same(`rim/${style}/${level}`, store.rim(style, level));
        }
        assert.equal(store.body("coupe:9:9:9", "full"), null, "a shape without a model falls back");
    });

    it("a file without the player's wheel level serves the full wheels to the player", () => {
        const renamed = Buffer.from(files.traffic).toString("latin1").replaceAll('/player","scale"', '/playex","scale"');
        const { store } = parse({ ...files, traffic: Buffer.from(renamed, "latin1") });
        assert.equal(store.status.traffic, models.MODEL_LOADED);
        for (const style of Object.keys(spec.tires)) assert.equal(store.tire(style, "player"), store.tire(style, "full"));
        for (const style of spec.rims) assert.equal(store.rim(style, "player"), store.rim(style, "full"));
        const whole = parse(files).store;
        assert.notEqual(whole.rim("disc", "player"), whole.rim("disc", "full"));
    });

    it("templates are immutable, their clones are not", () => {
        const { store } = parse(files);
        const body = store.body(pilots[0].key, "full");
        assert.ok(Object.isFrozen(body) && Object.isFrozen(body.anchors) && Object.isFrozen(body.anchors.roof));
        for (const change of [(g) => g.translate(0, 1, 0), (g) => g.dispose(), (g) => g.deleteAttribute("color"), (g) => g.setIndex([0, 1, 2])]) {
            assert.throws(() => change(body.paint), /immutable/);
        }
        const copy = body.paint.clone();
        copy.translate(0, 1, 0);
        copy.dispose();
        assert.notEqual(copy.attributes.position.getY(0), body.paint.attributes.position.getY(0));
    });

    it("a truncated, outdated, incomplete or broken file falls back as a whole and alone", () => {
        const cases = {
            truncated: (data) => data.subarray(0, data.length - 100),
            "header only": (data) => data.subarray(0, 12),
            "outdated contract": (data) => patched(data, '"contract":1', '"contract":0'),
            "old container version": (data) => {
                const copy = Buffer.from(data);
                copy.writeUInt32LE(1, 4);
                return copy;
            },
            "missing part": (data) => patched(data, '"part":"glass"', '"part":"glasx"'),
            "missing level": (data) => patched(data, '/lod","scale"', '/lox","scale"'),
            "broken JSON": (data) => patched(data, '"asset":{', '"asset":['),
            empty: () => new ArrayBuffer(0),
        };
        for (const [label, damage] of Object.entries(cases)) {
            for (const file of ["cars", "traffic"]) {
                const { store, warnings } = parse({ ...files, [file]: damage(files[file]) });
                assert.deepEqual(store.status, without(file), `${label}: ${file}`);
                assert.equal(warnings.length, 1, `${label}: ${file} says why`);
                const sedan = store.body(pilots[1].key, "full");
                assert.equal(store.body(pilots[0].key, "full") === null, file === "cars", `${label}: cars`);
                assert.equal(sedan === null, file === "traffic", `${label}: traffic`);
            }
        }
        const { store } = parse({ cars: null });
        assert.deepEqual(store.status, { cars: models.MODEL_FALLBACK, traffic: models.MODEL_FALLBACK });
    });

    it("requests all files at once and reads the failure of each one as its own fallback", async () => {
        const asked = [];
        await models.loadBytes({ fetch: (url) => (asked.push(url), Promise.reject(new Error("offline"))) });
        assert.deepEqual(asked, Object.values(models.MODEL_FILES));
        assert.deepEqual(parse(await models.loadBytes({ fetch: fakeFetch() })).store.status, loaded());
        const failures = {
            status: (response) => ({ ...response, ok: false, status: 404 }),
            network: () => {
                throw new Error("offline");
            },
            body: (response) => ({ ...response, arrayBuffer: () => Promise.reject(new Error("cut off")) }),
        };
        for (const [label, fail] of Object.entries(failures)) {
            for (const broken of ["cars", "traffic"]) {
                const bytes = await models.loadBytes({ fetch: fakeFetch((file, response) => (file === broken ? fail(response) : response)) });
                assert.equal(bytes[broken], null, `${label}: ${broken}`);
                assert.deepEqual(parse(bytes).store.status, without(broken), `${label}: ${broken}`);
            }
        }
    });

    it("gives up on a file after the time limit, aborts the request and drops the late answer", async () => {
        assert.equal(models.LOAD_TIMEOUT_MS, 6000);
        let answerLate;
        let signal;
        const fetch = fakeFetch((file, response, given) => {
            if (file !== "traffic") return response;
            signal = given;
            return new Promise((resolve) => {
                answerLate = () => resolve(response);
            });
        });
        const bytes = await models.loadBytes({ fetch, timeoutMs: 40 });
        assert.equal(signal.aborted, true);
        answerLate();
        await new Promise((resolve) => setTimeout(resolve, 5));
        assert.equal(bytes.traffic, null);
        assert.ok(bytes.cars.byteLength > 0, "the file that arrived in time counts");
        assert.deepEqual(parse(bytes).store.status, without("traffic"));
    });

    it("loading and reading draw nothing from the game's Math.random", async () => {
        const real = Math.random;
        let draws = 0;
        const counting = () => (draws += 1, 0.5);
        Math.random = counting;
        try {
            const bytes = await models.loadBytes({ fetch: fakeFetch() });
            parse(bytes);
            parse({ ...bytes, cars: bytes.cars.slice(0, 64) });
            assert.equal(Math.random, counting, "the caller's generator is back");
        } finally {
            Math.random = real;
        }
        assert.equal(draws, 0);
    });

    it("the headless runtime builds with the model files only on request", async () => {
        const withFiles = await createHeadlessRuntime({ seed: DEFAULT_SEED, models: true });
        assert.deepEqual(models.getModels().status, loaded());
        withFiles.dispose();
        const plain = await createHeadlessRuntime({ seed: DEFAULT_SEED });
        assert.deepEqual(models.getModels().status, { cars: models.MODEL_FALLBACK, traffic: models.MODEL_FALLBACK });
        plain.dispose();
    });

    it("?models=0 switches the models off and the file names are literal URLs for Vite", () => {
        assert.equal(readUrlOverrides("").models, true);
        assert.equal(readUrlOverrides("?models=0").models, false);
        assert.equal(models.MODELS_ENABLED, true);
        const source = readFileSync(new URL("../src/render/models.js", import.meta.url), "utf8");
        for (const file of Object.keys(models.MODEL_FILES)) assert.ok(source.includes(`new URL("../assets/models/${file}.glb", import.meta.url)`), file);
    });
});

// Wall clock: in TIMING_SUITES, three times the plan's 150 ms.
describe("model reader timing (Phase 8b-1)", () => {
    it("reading and converting the model files takes at most 450 ms", async () => {
        const { readModelFiles } = await import("./lib/headlessRuntime.mjs");
        const { parseModels } = await import("../src/render/models.js");
        const files = await readModelFiles();
        const started = process.hrtime.bigint();
        const store = parseModels(files);
        const ms = Number(process.hrtime.bigint() - started) / 1e6;
        assert.equal(store.status.cars, "geladen");
        assert.ok(ms <= 450, `${ms.toFixed(1)} ms`);
    });
});

describe("anchors and pilot models in the car builder (Phase 8b-1 steps 7 and 8)", () => {
    let models;
    let data;
    let shapes;
    let cars;
    let carShapes;
    let gaps;
    let readModelFiles;
    let store;
    const ANCHORS = ["exhaustL", "exhaustR", "frontBumper", "hood", "lightbar", "rearBumper", "roof", "sideL", "sideR", "tail", "trailL", "trailR"];
    const keyOf = (model) => `${data.archetypeFor(model).id}:${model.length}:${model.width}:${model.height}`;
    const painted = (model) => ({ color: "#88929c", trim: "#14181e", ...model });
    /** Triangles of the visible meshes, without the flat headlight decal. */
    const triangles = (car) => {
        let total = 0;
        car.traverseVisible((node) => {
            if (node.isMesh && node.renderOrder !== 1) total += node.geometry.index.count / 3;
        });
        return total;
    };

    before(async () => {
        ({ readModelFiles } = await import("./lib/headlessRuntime.mjs"));
        models = await import("../src/render/models.js");
        data = await import("../src/data/vehicles.js");
        carShapes = await import("./lib/carShapes.mjs");
        gaps = await import("./lib/attachmentGap.mjs");
        store = models.parseModels(await readModelFiles());
        cars = [
            { model: CAR_MODELS[0], options: { player: true } },
            { model: data.buildCivilian("sedan", "core", () => 0.1), options: {} },
            { model: data.buildCivilian("taxi", "core", () => 0.1), options: {} },
            ...data.POLICE_LOOKS.patrol.map((look) => ({ model: look, options: { police: true, lightbar: look.lightbar } })),
        ];
        shapes = [CAR_MODELS[0], data.CIVILIAN_TYPES.sedan, data.POLICE_LOOKS.patrol[1]];
    });

    beforeEach(() => models.setModels(store));
    after(() => models.setModels(models.parseModels()));

    it("box cars sit exactly where they did before the anchors", () => {
        const hash = createHash("sha256");
        for (const { model, options, upgrades } of carShapes.boxCarCases({ CAR_MODELS }, data, parts)) {
            const car = createCar(model, builderMaterials, { ...options, models: false });
            if (upgrades) vehicles.applyTuning(car, upgrades, true);
            const full = carShapes.carTriangles(THREE_LIB, car).join("\n");
            const low = options.player ? "" : carShapes.carTriangles(THREE_LIB, createCar(model, builderMaterials, { ...options, models: false, lod: "low" })).join("\n");
            hash.update(`${full}|${low}`);
        }
        // Recorded from commit 39d1d4d. A deliberate change of a box shape needs a new value.
        assert.equal(hash.digest("hex").slice(0, 16), "86f5fd39c1215d06");
    });

    it("model cars and box cars carry the same twelve anchors", () => {
        for (const { model, options } of cars) {
            const boxed = createCar(model, builderMaterials, { ...options, models: false });
            const modelled = createCar(model, builderMaterials, options);
            assert.equal(modelled.userData.parts.anchors, store.body(keyOf(model), "full").anchors, model.name);
            for (const car of [boxed, modelled]) assert.deepEqual(Object.keys(car.userData.parts.anchors).sort(), ANCHORS);
        }
    });

    it("the source is part of every cache key: a model car and a box car of one shape never share geometry", () => {
        for (const { model, options } of cars) {
            const of = (extra) => {
                const car = createCar(model, builderMaterials, { ...options, ...extra });
                const geometries = [];
                car.traverse((node) => node.isMesh && node.renderOrder !== 1 && geometries.push(node.geometry));
                return geometries;
            };
            const boxed = of({ models: false });
            const modelled = of({});
            assert.ok(createCar(model, builderMaterials, options).userData.parts.models, `${model.name}: from the model`);
            assert.equal(modelled.length, boxed.length, model.name);
            assert.ok(modelled.every((geometry) => !boxed.includes(geometry)), `${model.name}: nothing shared`);
        }
    });

    it("model wheels sit further in with their outer face away from the car; box wheels stay where they were", () => {
        const spots = data.wheelLayout(data.archetypeFor(CAR_MODELS[0]), CAR_MODELS[0].width, CAR_MODELS[0].length);
        const modelled = createCar(CAR_MODELS[0], builderMaterials, { player: true }).userData.parts.wheels;
        const boxed = createCar(CAR_MODELS[0], builderMaterials, { player: true, models: false }).userData.parts.wheels;
        spots.forEach((spot, index) => {
            const side = Math.sign(spot.x);
            assert.ok(Math.abs(modelled[index].pivot.position.x - (spot.x - side * data.MODEL_WHEEL_INSET)) < 1e-9);
            assert.equal(boxed[index].pivot.position.x, spot.x);
            assert.equal(modelled[index].mesh.rotation.y, side < 0 ? Math.PI : 0);
        });
        // The NPCs' merged wheels: no rim vertex faces the middle of the car.
        const npc = createCar(painted(data.POLICE_LOOKS.patrol[0]), builderMaterials, { police: true }).userData.parts.wheelsMesh.geometry;
        const { start, count } = npc.groups[1];
        const position = npc.getAttribute("position");
        for (let i = start; i < start + count; i += 1) assert.ok(Math.abs(position.getX(npc.index.getX(i))) > 0.9);
    });

    it("the baked shading reaches the car weakened by one constant, lights and glass stay white", () => {
        const car = createCar(CAR_MODELS[0], builderMaterials, { player: true });
        const { paint, glass, tail } = car.userData.parts.meshes;
        const shade = paint.geometry.getAttribute("color").array;
        const darkest = shade.reduce((min, value) => Math.min(min, value), 1);
        assert.ok(darkest < 0.99 && darkest >= 1 - vehicles.AO_STRENGTH - 1e-6, `darkest ${darkest}`);
        for (const mesh of [glass, tail]) assert.ok(mesh.geometry.getAttribute("color").array.every((value) => value === 1));
    });

    it("every part on every pilot shape is one geometry per group in the vehicle format", () => {
        for (const model of shapes) {
            const archetype = data.archetypeFor(model);
            for (const feature of parts.PART_NAMES) {
                for (const [level, lights] of ["full", "lod"].flatMap((level) => parts.LIGHT_STYLE_NAMES.map((lights) => [level, lights]))) {
                    const dressed = { ...model, lights, features: [feature] };
                    const entry = vehicles.staticGeometry(dressed, archetype, store, level);
                    const built = parts.PARTS[feature](parts.partContext(dressed, archetype, store.body(keyOf(model), level).anchors));
                    for (const group of ["glass", "paint", "trim", "dark", "head", "tail", ...Object.keys(built)]) {
                        const geometry = entry[group];
                        assert.ok(geometry, `${model.name} ${feature} ${level}: ${group}`);
                        const names = Object.keys(geometry.attributes).sort().join();
                        assert.equal(names, group === "paint" ? "color,normal,position,uv" : "color,normal,position", `${feature}: ${group}`);
                        assert.ok(geometry.index.count % 3 === 0);
                    }
                }
            }
        }
    });

    it("no attachment or upgrade part floats more than 5 cm over a pilot body", () => {
        const onShape = [
            ["roofRack", "lightBar", "bullBar", "spoiler", "spoilerGT", "hoodStripe", "hoodScoop", "fins", "exhaustStacks", "snorkel", "sideSteps"],
            ["taxiSign", "doorPanels", "roofBox"],
            ["spoiler", "doorPanels"],
        ];
        shapes.forEach((model, index) => {
            const archetype = data.archetypeFor(model);
            const body = store.body(keyOf(model), "full");
            const surfaces = Object.entries(body).filter(([name]) => name !== "anchors").map(([, geometry]) => geometry);
            const context = parts.partContext(model, archetype, body.anchors);
            for (const feature of onShape[index]) {
                const pieces = Object.entries(parts.PARTS[feature](context)).flatMap(([group, list]) => list.map((geometry, i) => ({ name: `${group}${i}`, geometry })));
                assert.deepEqual(gaps.floatingPieces(THREE_LIB, surfaces, pieces), [], `${model.name}: ${feature}`);
            }
            const car = createCar(painted(model), builderMaterials, { player: true });
            vehicles.applyTuning(car, { engine: 3, grip: 1, nitro: 1, armor: 2 }, true);
            // The underglow plane is light on the road, not a part.
            const bars = car.userData.parts.tune.children.filter((node) => node.geometry.type !== "PlaneGeometry");
            assert.equal(bars.length, 7);
            const pieces = bars.map((node, i) => (node.updateMatrix(), { name: `bar${i}`, geometry: node.geometry, matrix: node.matrix }));
            assert.deepEqual(gaps.floatingPieces(THREE_LIB, surfaces, pieces), [], `${model.name}: upgrades`);
        });
        // The measure itself: the box car's wing struts hang over the model's low tail.
        const boxContext = parts.partContext(CAR_MODELS[0], data.archetypeFor(CAR_MODELS[0]));
        const wing = parts.PARTS.spoilerGT(boxContext).trim.map((geometry, i) => ({ name: `wing${i}`, geometry }));
        const comet = store.body(keyOf(CAR_MODELS[0]), "full");
        assert.equal(gaps.floatingPieces(THREE_LIB, [comet.paint, comet.dark], wing).length, 3);
    });

    it("every attachment and upgrade part has a model fitted to its body: no gap over 5 cm, not buried, no glass cut (Phase 8b-2)", async () => {
        const { attachmentCases } = await import("./lib/attachmentCases.mjs");
        const players = new Set(CAR_MODELS.map(keyOf));
        const UPGRADES = ["skirtL", "skirtR", "wing", "postL", "postR", "scoop", "bumper"];
        const problems = [];
        let checked = 0;
        const check = (label, body, node, supports = []) => {
            if (!node) return problems.push(`${label}: no model part`);
            checked += 1;
            const surfaces = Object.entries(body).filter(([name]) => name !== "anchors" && name !== "builtIn").map(([, geometry]) => geometry);
            const geometries = Object.values(node);
            const loose = geometries.flatMap((geometry) => gaps.looseParts(THREE_LIB, geometry)).map((geometry, i) => ({ name: `piece${i}`, geometry }));
            const floating = gaps.floatingPieces(THREE_LIB, [...surfaces, ...supports], loose);
            if (floating.length) problems.push(`${label}: floats ${floating.map((piece) => piece.gap).join(", ")}`);
            const seen = gaps.visibleShare(THREE_LIB, surfaces, geometries);
            if (seen < 0.25) problems.push(`${label}: buried, ${seen.toFixed(2)} of it visible`);
            const cuts = body.glass ? gaps.glassCuts(THREE_LIB, body.glass, geometries) : 0;
            if (cuts) problems.push(`${label}: ${cuts} faces cut glass`);
        };
        for (const { key, parts: names, label } of attachmentCases(data, CAR_MODELS)) {
            for (const level of ["full", "lod"]) {
                const body = store.body(key, level);
                for (const name of names) if (!body.builtIn?.includes(name)) check(`${label} ${name} ${level}`, body, store.part(name, key, level));
            }
            if (!players.has(key)) continue;
            // The wing stands on its posts.
            const posts = ["postL", "postR"].flatMap((name) => Object.values(store.upgrade(name, key) ?? {}));
            for (const name of UPGRADES) check(`${label} upgrade ${name}`, store.body(key, "full"), store.upgrade(name, key), name === "wing" ? posts : []);
        }
        assert.deepEqual(problems, []);
        assert.ok(checked > 200, `${checked} parts checked`);
        // The measures themselves: a box inside the body is buried, one through the windscreen cuts it.
        const comet = store.body(keyOf(CAR_MODELS[0]), "full");
        const hidden = new THREE_LIB.BoxGeometry(0.2, 0.05, 0.2).translate(0, comet.anchors.hood[1] - 0.12, 0);
        assert.ok(gaps.visibleShare(THREE_LIB, [comet.paint, comet.glass, comet.trim, comet.dark], [hidden]) < 0.25);
        comet.glass.computeBoundingBox();
        const pane = comet.glass.boundingBox;
        const through = new THREE_LIB.BoxGeometry(0.1, pane.max.y - pane.min.y, pane.max.z - pane.min.z).translate(0, (pane.max.y + pane.min.y) / 2, (pane.max.z + pane.min.z) / 2);
        assert.ok(gaps.glassCuts(THREE_LIB, comet.glass, [through]) > 0);
    });

    it("the game puts the fitted parts on the car: same meshes, draws and game random numbers as the box parts (Phase 8b-2)", () => {
        // A feature adds exactly the model part's triangles.
        const comet = { ...CAR_MODELS[0], features: ["roofRack"] };
        const archetype = data.archetypeFor(comet);
        const count = (entry, group) => (entry[group]?.index.count ?? 0);
        for (const level of ["full", "lod"]) {
            const dressed = vehicles.staticGeometry(comet, archetype, store, level);
            const bare = vehicles.staticGeometry({ ...comet, features: [] }, archetype, store, level);
            for (const [group, geometry] of Object.entries(store.part("roofRack", keyOf(comet), level))) {
                assert.equal(count(dressed, group) - count(bare, group), geometry.index.count, `${level} ${group}`);
            }
        }
        /** Calls of the game's random stream while `run` works. */
        const draws = (run) => {
            const original = Math.random;
            let calls = 0;
            Math.random = () => (calls += 1, original());
            try {
                run();
            } finally {
                Math.random = original;
            }
            return calls;
        };
        for (const model of CAR_MODELS) {
            for (const level of [0, 1, 2, 3, 4]) {
                const upgrades = { engine: level, grip: level, nitro: level, armor: level };
                const boxed = createCar(model, builderMaterials, { player: true, models: false });
                const modelled = createCar(model, builderMaterials, { player: true });
                const boxDraws = draws(() => vehicles.applyTuning(boxed, upgrades, false));
                const modelDraws = draws(() => vehicles.applyTuning(modelled, upgrades, false));
                const label = `${model.name} at level ${level}`;
                assert.equal(modelDraws, boxDraws, label);
                assert.equal(modelled.userData.parts.tune.children.length, boxed.userData.parts.tune.children.length, label);
                assert.equal(vehicles.countCarDraws(modelled), vehicles.countCarDraws(boxed), label);
                for (const mesh of modelled.userData.parts.tune.children) {
                    assert.notEqual(mesh.geometry.type, "BoxGeometry", label);
                    if (mesh.material.vertexColors) assert.ok(mesh.geometry.getAttribute("color"), label);
                }
                assert.ok(triangles(modelled) <= 5500, `${label}: ${triangles(modelled)}`);
            }
        }
    });

    it("all ten player cars come from a model and carry their own features and upgrades without gaps (Phase 8b-2)", () => {
        for (const model of CAR_MODELS) {
            const body = store.body(keyOf(model), "full");
            assert.ok(body && store.body(keyOf(model), "lod"), `${model.name}: full and lod`);
            const surfaces = Object.entries(body).filter(([name]) => name !== "anchors" && name !== "builtIn").map(([, geometry]) => geometry);
            const variants = data.SHOWCASE_OVERRIDES.filter((entry) => CAR_MODELS[entry.base] === model).flatMap((entry) => entry.model.features);
            // Race rivals put their own features on any player body.
            const rivals = data.RIVAL_STYLES.flatMap((style) => style.features);
            for (const feature of new Set([...(model.features ?? []), ...variants, ...rivals])) {
                if (body.builtIn?.includes(feature)) continue;
                const pieces = Object.entries(store.part(feature, keyOf(model), "full")).map(([name, geometry]) => ({ name, geometry }))
                    .flatMap(({ name, geometry }) => gaps.looseParts(THREE_LIB, geometry).map((piece, i) => ({ name: `${name}${i}`, geometry: piece })));
                assert.deepEqual(gaps.floatingPieces(THREE_LIB, surfaces, pieces), [], `${model.name}: ${feature}`);
            }
            const car = createCar(model, builderMaterials, { player: true });
            assert.ok(car.userData.parts.models, `${model.name}: from the model`);
            vehicles.applyTuning(car, { engine: 3, grip: 1, nitro: 1, armor: 2 }, true);
            const bars = car.userData.parts.tune.children.filter((node) => node.geometry.type !== "PlaneGeometry");
            const pieces = bars.map((node, i) => (node.updateMatrix(), { name: `bar${i}`, geometry: node.geometry, matrix: node.matrix }));
            assert.deepEqual(gaps.floatingPieces(THREE_LIB, surfaces, pieces), [], `${model.name}: upgrades`);
            assert.ok(triangles(car) <= 5500, `${model.name}: ${triangles(car)} fully upgraded`);
        }
    });

    it("every player car in every rival look stays within 5500 triangles (Phase 8b-2)", () => {
        for (const model of CAR_MODELS) {
            assert.ok(triangles(createCar(model, builderMaterials, { player: true })) <= 5500, model.name);
            for (const style of data.RIVAL_STYLES) {
                const rival = createCar(painted({ ...model, ...style }), builderMaterials, {});
                assert.ok(triangles(rival) <= 5500, `${model.name} as ${style.name}: ${triangles(rival)}`);
            }
        }
    });

    it("every traffic type comes from a model, within budget, with no more draws than its box car (Phase 8b-2)", () => {
        const draws = (car) => vehicles.countCarDraws(car);
        for (const [type, entry] of Object.entries(data.CIVILIAN_TYPES)) {
            const dressings = [null, ...entry.accessories].flatMap((accessory) => (entry.lights ?? ["default"]).map((lights) => [accessory, lights]));
            for (const [accessory, lights] of dressings) {
                const model = painted({ ...entry, lights, features: [...(entry.features ?? []), ...(accessory ? [accessory] : [])] });
                const label = `${type} ${accessory ?? ""} ${lights}`;
                const near = createCar(model, builderMaterials, {});
                const far = createCar(model, builderMaterials, { lod: "low" });
                assert.ok(near.userData.parts.models && far.userData.parts.models, `${label}: from the model`);
                assert.ok(triangles(near) <= 3000, `${label}: ${triangles(near)} near`);
                assert.ok(triangles(far) <= 650, `${label}: ${triangles(far)} far`);
                assert.ok(draws(near) <= draws(createCar(model, builderMaterials, { models: false })), `${label}: draws near`);
                assert.ok(draws(far) <= draws(createCar(model, builderMaterials, { models: false, lod: "low" })), `${label}: draws far`);
            }
        }
    });

    it("the upgrade wing keeps clear of the stock wing on every player car (Phase 8b-2)", () => {
        let checked = 0;
        const bounds = (geometry) => (geometry.computeBoundingBox(), geometry.boundingBox);
        for (const model of CAR_MODELS) {
            const archetype = data.archetypeFor(model);
            const stock = [...archetype.features, ...(model.features ?? [])].filter((name) => name === "spoiler" || name === "spoilerGT");
            for (const name of stock) {
                const blade = bounds(store.upgrade("wing", keyOf(model)).dark.clone());
                for (const geometry of Object.values(store.part(name, keyOf(model), "full"))) {
                    for (const piece of gaps.looseParts(THREE_LIB, geometry)) assert.ok(!blade.intersectsBox(bounds(piece)), `${model.name}: ${name}`);
                }
                checked += 1;
            }
        }
        assert.ok(checked >= 2, `${checked} stock wings checked`);
    });

    it("every shape with every attachment, light and police look yields coloured geometry from the models (Phase 8b-2)", async () => {
        const { attachmentCases } = await import("./lib/attachmentCases.mjs");
        const errors = [];
        const original = console.error;
        console.error = (...args) => errors.push(args.join(" "));
        const inspect = (car, label) => {
            assert.ok(car.userData.parts.models, `${label}: from the model`);
            car.traverse((node) => {
                if (!node.isMesh) return;
                assert.ok(node.geometry.getAttribute("position")?.count > 0, `${label}: empty geometry`);
                if ([node.material].flat().some((material) => material.vertexColors)) assert.ok(node.geometry.getAttribute("color"), `${label}: colour`);
            });
        };
        try {
            for (const { model, archetype, parts: names, label } of attachmentCases(data, CAR_MODELS)) {
                const features = [...names].filter((name) => !archetype.features.includes(name));
                for (const lights of parts.LIGHT_STYLE_NAMES) {
                    for (const name of [null, ...features]) {
                        const dressed = painted({ ...model, lights, features: name ? [name] : [] });
                        inspect(createCar(dressed, builderMaterials, {}), `${label} ${name} ${lights} full`);
                        inspect(createCar(dressed, builderMaterials, { lod: "low" }), `${label} ${name} ${lights} low`);
                    }
                }
            }
            for (const look of Object.values(data.POLICE_LOOKS).flat()) {
                const model = painted({ ...look, features: look.features ?? [] });
                const options = { police: true, lightbar: look.lightbar, hidden: look.hidden };
                inspect(createCar(model, builderMaterials, options), `${look.name} full`);
                inspect(createCar(model, builderMaterials, { ...options, lod: "low" }), `${look.name} low`);
            }
        } finally {
            console.error = original;
        }
        assert.deepEqual(errors, []);
    });

    it("swapping the car disposes every upgrade geometry of the old one (Phase 8b-2)", () => {
        const car = createCar(CAR_MODELS[0], builderMaterials, { player: true });
        vehicles.applyTuning(car, { engine: 3, grip: 1, nitro: 1, armor: 2 }, true);
        const meshes = car.userData.parts.tune.children;
        let disposed = 0;
        for (const mesh of meshes) mesh.geometry.addEventListener("dispose", () => (disposed += 1));
        vehicles.replaceCarModel(car, CAR_MODELS[1], builderMaterials);
        assert.equal(disposed, meshes.length);
    });

    it("parts a model brings itself are not added as boxes on top of it (Phase 8b-2)", () => {
        let checked = 0;
        for (const [type, entry] of Object.entries(data.CIVILIAN_TYPES)) {
            const archetype = data.archetypeFor(entry);
            const body = store.body(keyOf(entry), "full");
            for (const name of body.builtIn ?? []) {
                if (![...archetype.features, ...(entry.features ?? [])].includes(name)) continue;
                checked += 1;
                const model = { ...entry, lights: "default", features: entry.features ?? [] };
                const built = vehicles.staticGeometry(model, archetype, store, "full");
                // The same shape without the feature: the model's geometry is all there is.
                const bare = vehicles.staticGeometry(model, { ...archetype, features: archetype.features.filter((f) => f !== name) }, store, "full");
                for (const group of ["paint", "dark", "accent", "head"]) assert.equal(built[group]?.index.count, bare[group]?.index.count, `${type} ${name}: ${group}`);
            }
        }
        assert.ok(checked >= 6, `${checked} built-in parts checked`);
    });

    it("no accessory of the traffic floats more than 5 cm over its model (Phase 8b-2)", () => {
        for (const [type, entry] of Object.entries(data.CIVILIAN_TYPES)) {
            const body = store.body(keyOf(entry), "full");
            const surfaces = Object.entries(body).filter(([name]) => name !== "anchors" && name !== "builtIn").map(([, geometry]) => geometry);
            const extras = [...entry.accessories, ...(entry.features ?? []).filter((name) => !body.builtIn?.includes(name))];
            for (const feature of extras) {
                const pieces = Object.entries(store.part(feature, keyOf(entry), "full")).map(([name, geometry]) => ({ name, geometry }))
                    .flatMap(({ name, geometry }) => gaps.looseParts(THREE_LIB, geometry).map((piece, i) => ({ name: `${name}${i}`, geometry: piece })));
                assert.deepEqual(gaps.floatingPieces(THREE_LIB, surfaces, pieces), [], `${type}: ${feature}`);
            }
        }
    });

    it("every police unit comes from a model, within budget, with no more draws than its box car (Phase 8b-2)", () => {
        const draws = (car) => vehicles.countCarDraws(car);
        for (const look of Object.values(data.POLICE_LOOKS).flat()) {
            const model = painted({ ...look, features: look.features ?? [] });
            const options = { police: true, lightbar: look.lightbar, hidden: look.hidden };
            const near = createCar(model, builderMaterials, options);
            const far = createCar(model, builderMaterials, { ...options, lod: "low" });
            assert.ok(near.userData.parts.models && far.userData.parts.models, `${look.name}: from the model`);
            assert.ok(triangles(near) <= 3000, `${look.name}: ${triangles(near)} near`);
            assert.ok(triangles(far) <= 650, `${look.name}: ${triangles(far)} far`);
            assert.ok(draws(near) <= draws(createCar(model, builderMaterials, { ...options, models: false })), `${look.name}: draws near`);
            assert.ok(draws(far) <= draws(createCar(model, builderMaterials, { ...options, models: false, lod: "low" })), `${look.name}: draws far`);
            // Push bar, roof rack, armour, steps and rider belong to the body; the patrol cars' door panels and the
            // Interceptor's wing are still added by the game.
            const body = store.body(keyOf(look), "full");
            const added = [...data.archetypeFor(look).features, ...(look.features ?? [])].filter((name) => !body.builtIn?.includes(name));
            assert.deepEqual(added.filter((name) => !["doorPanels", "spoiler"].includes(name)), [], look.name);
        }
    });

    it("the unmarked car gives nothing away: no higher than the sedan, its lamps inside the body (Phase 8b-2)", () => {
        const look = data.POLICE_LOOKS.unmarked[0];
        const sedan = data.CIVILIAN_TYPES.sedan;
        const top = (key, names) => Math.max(...names.map((name) => {
            const geometry = store.body(key, "full")[name];
            geometry.computeBoundingBox();
            return geometry.boundingBox.max.y;
        }));
        // Roof and paint: nothing on top of it that a sedan does not have (heights differ by 2 cm).
        for (const part of ["trim", "paint"]) assert.ok(top(keyOf(look), [part]) <= top(keyOf(sedan), [part]) + 0.01, part);
        const roof = top(keyOf(look), ["trim"]);
        const beacons = store.beacons("grille", keyOf(look), "full");
        for (const geometry of [beacons.red, beacons.blue]) {
            geometry.computeBoundingBox();
            const { min, max } = geometry.boundingBox;
            assert.ok(max.y < roof - 0.05 && max.z <= look.length / 2 + 0.05 && min.z >= -look.length / 2, "lamps inside the outline");
        }
        const car = createCar(painted(look), builderMaterials, { police: true, lightbar: "grille", hidden: true });
        assert.ok(car.userData.parts.beacons.every((mesh) => !mesh.visible), "dark until the chase");
    });

    it("every job and boss vehicle is built from a modelled shape (Phase 8b-2)", () => {
        for (const [name, model] of Object.entries(data.MISSION_VEHICLES)) {
            const near = createCar(model, builderMaterials, { bodyColor: model.color, trimColor: model.trim });
            const far = createCar(model, builderMaterials, { bodyColor: model.color, trimColor: model.trim, lod: "low" });
            assert.ok(near.userData.parts.models && far.userData.parts.models, `${name}: from the model`);
            const player = CAR_MODELS.some((entry) => keyOf(entry) === keyOf(model));
            assert.ok(triangles(near) <= (player ? 5500 : 3000), `${name}: ${triangles(near)} near`);
            assert.ok(triangles(far) <= 650, `${name}: ${triangles(far)} far`);
        }
    });

    it("model cars in the game stay within the triangle budgets (player and rival 5500, NPC 3000 near and 650 far)", () => {
        const player = createCar({ ...CAR_MODELS[0], ...data.RIVAL_STYLES[0] }, builderMaterials, { player: true });
        assert.ok(triangles(player) <= 5500, `player ${triangles(player)}`);
        // Race rivals are NPCs on a player shape: they wear the player's model, with the NPC wheels.
        for (const style of data.RIVAL_STYLES) {
            const rival = createCar(painted({ ...CAR_MODELS[0], ...style }), builderMaterials, {});
            assert.ok(rival.userData.parts.models, `${style.name}: from the model`);
            assert.ok(triangles(rival) <= 5500, `${style.name}: ${triangles(rival)} near`);
        }
        for (const { model, options } of cars.slice(1)) {
            const near = triangles(createCar(painted(model), builderMaterials, options));
            const far = triangles(createCar(painted(model), builderMaterials, { ...options, lod: "low" }));
            assert.ok(near > 1000 && near <= 3000, `${model.name}: ${near} near`);
            assert.ok(far <= 650, `${model.name}: ${far} far`);
        }
    });

    it("with the models, every mesh whose material has vertexColors has a color attribute", () => {
        const everything = LOOK_GROUPS.flatMap((group) => group.options.map((option) => option.unlock)).filter(Boolean);
        const physical = PAINT_JOBS.find((job) => FINISHES[job.finish]?.physical);
        let checked = 0;
        const check = (car, label) => car.traverse((node) => {
            if (!node.isMesh) return;
            for (const material of [node.material].flat()) {
                if (!material.vertexColors) continue;
                checked += 1;
                assert.ok(node.geometry.getAttribute("color"), `${label}: ${node.name || material.type} has no color`);
            }
        });
        const player = createCar(CAR_MODELS[0], builderMaterials, { player: true });
        for (const look of [DEFAULT_LOOK, { ...DEFAULT_LOOK, paint: physical.id, rims: "neonRing" }, { ...DEFAULT_LOOK, rims: "turbine" }]) {
            vehicles.applyLook(player, resolveLook(look, everything));
            check(player, `comet ${look.paint} ${look.rims}`);
        }
        vehicles.applyTuning(player, { engine: 3, grip: 2, nitro: 2, armor: 3 }, true);
        check(player, "comet tuned");
        for (const { model, options } of cars.slice(1)) {
            for (const lod of ["full", "low"]) {
                const car = createCar(painted(model), builderMaterials, { ...options, lod });
                assert.ok(car.userData.parts.models, `${model.name}: from the model`);
                check(car, `${model.name} ${lod}`);
            }
        }
        assert.ok(checked > 40, `${checked} vertex-coloured meshes checked`);
    });

    it("geometry memory: cars and props at most twice Phase 8, the city at most 24 MB", () => {
        const script = fileURLToPath(new URL("./lib/geometryBytes.mjs", import.meta.url));
        const sizes = JSON.parse(execFileSync(process.execPath, [script, "models"], { encoding: "utf8" }).trim().split("\n").pop());
        // Phase 8 (39d1d4d): cars 3 220 932 and props 42 636 bytes.
        assert.ok(sizes.cars.bytes + sizes.props.bytes <= 2 * (3220932 + 42636), `cars ${sizes.cars.bytes}, props ${sizes.props.bytes}`);
        assert.ok(sizes.city.bytes <= 24 * 1024 * 1024, `city ${sizes.city.bytes}`);
    });

    it("the same random draws, meshes and draw calls with and without the models", () => {
        const run = (source) => JSON.parse(execFileSync(process.execPath, [fileURLToPath(new URL("./lib/carDrawsRun.mjs", import.meta.url)), source], { encoding: "utf8" }).trim().split("\n").pop());
        const modelled = run("models");
        const boxed = run("boxes");
        assert.ok(modelled.filter((step) => step.model).length > 10 && boxed.every((step) => !step.model));
        assert.deepEqual(modelled.map(({ model, ...step }) => step), boxed.map(({ model, ...step }) => step));
    });
});

// The same hashes with the Blender models: geometry from a file must not move the simulation or its random stream.
// At the end of the file, so the shards of the suites above do not shift.
goldenSuite("golden run with the Blender models (Phase 8b-1)", ["--models"]);
