// Logic smoke suite: run directly with `npm test`
// (node --expose-gc --max-semi-space-size=64 scripts/logic-smoke.mjs), not through the test-runner child process.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fireEvent, installDomStub } from "./lib/domStub.mjs";
import { installAudioMock } from "./lib/audioMock.mjs";
import { allocInFreshProcess, createHeadlessRuntime, hashInFreshProcess } from "./lib/headlessRuntime.mjs";

// Browser stand-ins must exist before any game module is imported.
const dom = installDomStub();

const { ACHIEVEMENTS, CAR_MODELS, CONTRACTS, DISTRICTS, HEAT_TIERS, PICKUP_TYPES, POLICE_UNITS, RACE, REPUTATION_TIERS, SURFACES, TAGS_PER_DISTRICT, UPGRADES, VEHICLE_PHYSICS, WEATHER_MODES, WORLD_EVENTS } = await import("../src/config.js");
const { SAVE_VERSION, clearProfile, createDefaultProfile, loadProfile, migrateProfile, saveProfile } = await import("../src/save.js");
const { createInitialState } = await import("../src/state.js");
const { addCollisionSpin, addPitSpin, applyOffroadPerk, applySpeedFactor, cancelNormalVelocity, damageLevel, deriveSpec, glancingWallImpact, headOnDamp, playerRadius, stepVehicle, surfaceAt, trackDriftSession, vehicleRadius, wheelbaseTurnFactor } = await import("../src/physics/vehicle.js");
const { buildRoadGraph, findPath, hasLineOfSight, nearestNode, nextWaypoint } = await import("../src/ai/police.js");
const { buildGrid } = await import("../src/world.js");
const { BOSS_MISSIONS, MISSION_CHAINS, MISSION_MODIFIERS, resolveMission } = await import("../src/data/missions.js");
const { carRequirement, generateTags, reputationTier } = await import("../src/progression.js");
const { SETTINGS_DEFAULTS, createSettings, normalizeSettings } = await import("../src/settings.js");
const { ONBOARDING_STEPS, createOnboarding } = await import("../src/onboarding.js");
const { PAINT_JOBS, FINISHES, LIVERIES, LOOK_GROUPS, DEFAULT_LOOK, normalizeLook, resolveLook, isUnlocked } = await import("../src/data/looks.js");
const { economyTable, estimateRunCash, maxHealth, nitroCapacity } = await import("../src/economy.js");
const { ENGINE_TONES, engineToneFor } = await import("../src/engineTones.js");
const music = await import("../src/music.js");
const { SIREN_MODES, sirenLevelFor, sirenModeFor } = await import("../src/siren.js");
const { DEFAULT_BINDINGS, RESERVED_KEYS, normalizeBindings, rebind, translateKey } = await import("../src/bindings.js");
const { PAD, deadzone, readGamepad, rumbleFor, triggersToAxis } = await import("../src/gamepad.js");
const { rampSteer, stickDeadzone } = await import("../src/input.js");
const { driftAngleScale, driftCounterMult, smoothAnalogSteer } = await import("../src/systems/player.js");
const { axisVelocity, axisYaw, clamp: clampValue, distanceSq: distSq, turnToward, wrapAngle } = await import("../src/util/math.js");
const { COMBO_MAX_MULTIPLIER, comboMultiplier, heatDecayDelay, registerCombo, stepHeatDecay, tickCombo } = await import("../src/scoring.js");
const fleet = await import("../src/data/vehicles.js");
const { BODY_ARCHETYPES, SHOWCASE_OVERRIDES, archetypeFor, archetypeId, sideContour, wheelLayout } = fleet;
const THREE_LIB = await import("three");
const { createCar, createMaterial: makeMaterial } = await import("../src/vehicles.js");
const parts = await import("../src/vehicleParts.js");
const { createProfiler, installShadowCounter, mean, percentile } = await import("../src/core/profiler.js");
const { DEFAULT_SEED, currentSeed, installSeededRandom, mulberry32, restoreRandom } = await import("../src/core/rng.js");
const { createSimDt, readUrlOverrides } = await import("../src/core/urlOverrides.js");
const { createAudioDirector } = await import("../src/audio.js");
const { CONFIG, POIS } = await import("../src/config.js");
const { insideBuilding, obstacleAt } = await import("../src/world.js");
const { createFakeInput } = await import("../src/core/fakeInput.js");
const { TRAFFIC_LANE_OFFSET, laneCoordinate } = await import("../src/systems/traffic.js");
const { missionSlot } = await import("../src/systems/missions.js");
const { minimapArrowAngle, worldToMinimap } = await import("../src/util/minimap.js");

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
        fresh.upgrades.engine = 2;
        fresh.achievements.push("firstMission");
        fresh.lifetime.pickups = 9;
        saveProfile(fresh);
        const loaded = loadProfile(CAR_MODELS, UPGRADES);
        assert.equal(loaded.cash, 1234);
        assert.equal(loaded.selectedCarId, CAR_MODELS[1].id);
        assert.equal(loaded.upgrades.engine, 2);
        assert.equal(loaded.achievements.includes("firstMission"), true);
        assert.equal(loaded.lifetime.pickups, 9);

        const state = createInitialState();
        assert.equal(state.cash, 1234);
        assert.equal(state.playerModelIndex, 1);
        assert.equal(state.upgrades.engine, 2);
        assert.equal(state.achievements.includes("firstMission"), true);
        assert.equal(state.lifetime.pickups, 9);
        assert.equal(state.time.phase, "day");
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

        const graph = buildRoadGraph();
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
});

describe("missions", () => {
    it("declarative data resolves for every district and stage", () => {
        const missionHelpers = {
            getPoi: (id) => ({ name: id, x: 1, z: 2 }),
            anchor: () => ({ name: "Zone", x: 3, z: 4 }),
            route: (count) => Array.from({ length: count }, (_, i) => ({ name: `wp${i}`, x: i, z: i })),
        };
        assert.deepEqual(Object.keys(MISSION_CHAINS).sort(), DISTRICTS.map((district) => district.id).sort(), "every district needs a mission chain");
        for (const [districtId, chain] of Object.entries(MISSION_CHAINS)) {
            assert.equal(chain.length, 3, `${districtId} chain has three steps`);
            for (let stage = 1; stage <= 24; stage += 1) {
                const config = resolveMission(chain[(stage - 1) % 3], stage, missionHelpers);
                assert.ok(config.target > 0 && config.timer > 0, `${districtId} stage ${stage} needs target and timer`);
                assert.ok(config.type === "pursuit" || config.to || config.route?.length === config.target, `${districtId} stage ${stage} needs a destination`);
            }
        }
        assert.equal(resolveMission(MISSION_CHAINS.downtown[1], 1, missionHelpers).target, 3);
        assert.equal(resolveMission(MISSION_CHAINS.downtown[1], 19, missionHelpers).target, 5, "target scaling is capped");
        assert.equal(resolveMission(MISSION_CHAINS.downtown[0], 4, missionHelpers).timer, 54, "timer grows per stage block");
        assert.equal(BOSS_MISSIONS.length, 3);
        assert.ok(BOSS_MISSIONS.every((boss) => boss.isBoss && boss.bossType && boss.districtId));
        assert.ok(MISSION_MODIFIERS.every((modifier) => modifier.reward > 1), "modifiers must pay a bonus");
    });
});

describe("progression", () => {
    it("reputation tiers and race payouts", () => {
        assert.equal(reputationTier(0).index, 0);
        assert.equal(reputationTier(REPUTATION_TIERS[2].at).index, 2);
        assert.equal(reputationTier(99999).next, null, "top tier has no next tier");
        assert.ok(REPUTATION_TIERS.every((tier, i) => i === 0 || tier.at > REPUTATION_TIERS[i - 1].at), "tiers must ascend");
        assert.equal(RACE.payouts.length, RACE.rivals + 1, "one payout per finishing place");
    });

    it("graffiti tags are deterministic and lie in their district", () => {
        const fakeBuildings = [];
        for (const bx of [-39, -13, 13, 39]) for (const bz of [-39, -13, 13, 39]) {
            fakeBuildings.push({ x: bx - 4, z: bz - 4, hw: 4, hd: 4, h: 8 + ((bx + bz) % 9 + 9) % 9 });
            fakeBuildings.push({ x: bx + 4, z: bz + 4, hw: 4, hd: 4, h: 20 });
        }
        const districtOfPoint = (x, z) => DISTRICTS.find((d) => d.x === (x < 0 ? -1 : 1) && d.z === (z < 0 ? -1 : 1)).id;
        const tagList = generateTags({ buildings: fakeBuildings, districtIds: DISTRICTS.map((d) => d.id), districtIdOf: districtOfPoint });
        assert.equal(tagList.length, DISTRICTS.length * TAGS_PER_DISTRICT, "ten tags per district");
        assert.equal(new Set(tagList.map((t) => t.id)).size, tagList.length, "tag ids are unique");
        assert.ok(tagList.every((t) => districtOfPoint(t.x, t.z) === t.districtId), "tags lie in their own district");
        assert.deepEqual(tagList, generateTags({ buildings: fakeBuildings, districtIds: DISTRICTS.map((d) => d.id), districtIdOf: districtOfPoint }), "tags are deterministic");
    });

    it("reputation, tags, unlocks and contract progress persist", () => {
        const progress = createDefaultProfile(CAR_MODELS, UPGRADES);
        progress.reputation.park = 250;
        progress.tags = ["park-1", "park-2"];
        progress.unlocks = ["Lackfarbe Neon-Pink"];
        progress.contract = { id: "chaosDriver", progress: 5, claimed: false };
        saveProfile(progress);
        const reloaded = loadProfile(CAR_MODELS, UPGRADES);
        assert.equal(reloaded.reputation.park, 250);
        assert.deepEqual(reloaded.tags, ["park-1", "park-2"]);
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
        assert.equal(junk.quality, "medium");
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
        assert.equal(settingsA.values.quality, "medium", "invalid values are rejected");
        settingsA.set("music", 0.3);
        const settingsB = createSettings({ storage: { getItem: (k) => settingsStore.get(k) ?? null, setItem: () => {} } });
        assert.equal(settingsB.values.muted, true, "mute persists");
        assert.equal(settingsB.values.music, 0.3, "settings persist under their own key");
        assert.deepEqual(changes.slice(0, 2), ["quality", "muted"]);
    });

    it("the onboarding tour advances, pauses and finishes", () => {
        const tipState = { screen: "playing", paused: false, running: true, player: { speed: 0, drift: 0, nitroActive: false }, wanted: { level: 0 }, stats: { missions: 0 } };
        let finished = false;
        const tour = createOnboarding({ onComplete: () => { finished = true; } });
        assert.equal(tour.update(tipState, 0.1), ONBOARDING_STEPS[0].text);
        tipState.player.speed = 10;
        assert.equal(tour.update(tipState, 1), ONBOARDING_STEPS[0].text, "a step stays visible for a minimum time");
        assert.equal(tour.update(tipState, 3), ONBOARDING_STEPS[1].text, "then advances once the action is done");
        tipState.paused = true;
        assert.equal(tour.update(tipState, 500), ONBOARDING_STEPS[1].text, "paused time does not count");
        tipState.paused = false;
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

    it("a new car costs roughly 3-5 typical runs", () => {
        const economy = economyTable();
        assert.ok(economy.perRun > 500, "a run pays something");
        assert.ok(estimateRunCash({ missions: 6 }) > estimateRunCash({ missions: 3 }), "more missions pay more");
        assert.ok(economy.rows.every((row) => row.price > 0 && Number.isFinite(row.runs)));
        assert.ok(economy.rows.filter((row) => row.item.startsWith("Auto")).every((row) => row.runs >= 2.5 && row.runs <= 5.5), "a new car should cost roughly 3-5 typical runs");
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
        assert.equal(music.musicModeFor("gameover"), "off");
        assert.notEqual(music.chordRoot(0, "downtown"), music.chordRoot(0, "harbor"), "each district has its own key");
        assert.equal(music.chordRoot(4, "park"), music.chordRoot(0, "park"), "the progression loops every four bars");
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
        const custom = rebind(DEFAULT_BINDINGS, "nitro", "f");
        assert.equal(custom.nitro, "f");
        assert.equal(translateKey("f", custom), "shift", "the new key acts as nitro");
        assert.equal(translateKey("shift", custom), null, "the old key no longer does");
        const swapped = rebind(DEFAULT_BINDINGS, "throttle", "s");
        assert.equal(swapped.brake, "w", "binding a taken key swaps the two actions");
        assert.equal(translateKey("s", swapped), "w");
        assert.deepEqual(rebind(DEFAULT_BINDINGS, "nitro", "escape"), DEFAULT_BINDINGS, "reserved keys are refused");
        assert.deepEqual(normalizeBindings({ nitro: "f", throttle: "f" }), DEFAULT_BINDINGS, "clashing stored bindings reset");
        assert.equal(normalizeBindings({ nitro: "f" }).nitro, "f");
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

    it("old saves migrate to the current version", () => {
        const oldProfile = { version: 2, bestScore: 321, cash: 77, selectedCarId: "needle", unlockedCars: ["comet", "needle", "ghost-car"], upgrades: { engine: 9, grip: -4 }, achievements: ["firstMission"], lifetime: { missions: 4 } };
        const migrated = migrateProfile(oldProfile);
        assert.equal(migrated.version, SAVE_VERSION, "v2 saves are lifted to the current version");
        assert.deepEqual(migrated.reputation, { downtown: 0, industrial: 0, park: 0, harbor: 0 });
        assert.deepEqual([migrated.tags, migrated.unlocks, migrated.look.paint, migrated.paint, migrated.contract], [[], [], "default", undefined, null]);
        const migratedV3 = migrateProfile({ version: 3, paint: "pink" });
        assert.deepEqual(migratedV3.look, { ...DEFAULT_LOOK, paint: "pink" }, "v3 paint moves into the look");
        assert.equal(migratedV3.paint, undefined);
        assert.deepEqual(migrateProfile({ version: 4, look: { paint: "camo", rims: 3 } }).look, { paint: "camo", rims: 3 }, "v4 data is left alone");
        assert.equal(migrated.bestScore, 321, "old data survives the migration");
        assert.equal(migrateProfile({ version: 1 }).version, SAVE_VERSION, "very old saves too");
        assert.equal(migrateProfile({ ...migrated, reputation: { park: 50 } }).reputation.park, 50, "a v3 save is not touched");

        localStorage.setItem("neon-pursuit-profile-v2", JSON.stringify(oldProfile));
        const loadedOld = loadProfile(CAR_MODELS, UPGRADES);
        assert.equal(loadedOld.version, SAVE_VERSION);
        assert.equal(loadedOld.cash, 77);
        assert.equal(loadedOld.selectedCarId, "needle");
        assert.deepEqual(loadedOld.unlockedCars, ["comet", "needle"], "unknown car ids are dropped");
        assert.equal(loadedOld.upgrades.engine, UPGRADES.engine.max, "upgrade levels are clamped to the maximum");
        assert.equal(loadedOld.upgrades.grip, 0, "and to zero");
        assert.equal(loadedOld.reputation.downtown, 0);
        localStorage.setItem("neon-pursuit-profile-v2", "{ this is not json");
        assert.equal(loadProfile(CAR_MODELS, UPGRADES).cash, 0, "a corrupt save falls back to a fresh profile");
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
        assert.ok(hiddenBeacons.length >= 4, "an unmarked car starts with its lights off");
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
        assert.deepEqual(CAR_MODELS.slice(4).filter((car) => car.requires?.district).map((car) => car.requires.district).sort(), ["downtown", "harbor", "industrial", "park"], "one signature car per district");
        assert.equal(CAR_MODELS.filter((car) => !car.requires && car.unlockCost > 0).length, 4, "Bulldog, Needle, Mule and Hornet are bought with cash alone");
    });

    it("reputation gates unlock the signature cars", () => {
        const scarab = CAR_MODELS.find((car) => car.id === "scarab");
        assert.equal(carRequirement(scarab, {}).met, false, "no reputation, no Scarab");
        assert.match(carRequirement(scarab, {}).text, /Park/);
        assert.equal(carRequirement(scarab, { park: REPUTATION_TIERS[2].at }).met, true, "tier 2 in the park unlocks it");
        assert.equal(carRequirement(scarab, { downtown: 99999 }).met, false, "the wrong district does not count");
        const wraith = CAR_MODELS.find((car) => car.id === "wraith");
        assert.equal(carRequirement(wraith, { harbor: REPUTATION_TIERS[4].at }).met, true, "the Wraith accepts any district at tier 4");
        assert.equal(carRequirement(wraith, { harbor: REPUTATION_TIERS[3].at }).met, false);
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
        assert.deepEqual(readUrlOverrides(""), { seed: null, bench: null, benchMode: null, tier: null, tierRequested: null, dynres: null, audiotest: false, simdt: null });
        const bench = readUrlOverrides("?bench=docks&mode=flight&tier=high&dynres=0&audiotest");
        assert.deepEqual([bench.bench, bench.benchMode, bench.seed, bench.tier, bench.dynres, bench.audiotest], ["docks", "flight", DEFAULT_SEED, "high", false, true]);
        assert.equal(readUrlOverrides("?bench").bench, "core", "a bare ?bench measures the core scene");
        assert.equal(readUrlOverrides("?bench=core").benchMode, "poses");
        assert.equal(readUrlOverrides("?seed=42&bench=menu").seed, 42, "an explicit seed wins");
        assert.equal(readUrlOverrides("?tier=mobile").tier, "low", "mobile maps onto the old low tier until Phase 3");
        assert.equal(readUrlOverrides("?tier=ultra").tier, null);
        assert.equal(readUrlOverrides("?seed=abc").seed, null);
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
 * Police control for the CHASE tests: the first cop is held `chaseDistance` m from the player
 * (close enough to count as seen), every other cop parked at `far`. Then one step.
 */
function stepWithCops(game, input, { chaseDistance = null, far }) {
    const player = game.state.player;
    game.runtime.entities.police.forEach((agent, index) => {
        const chasing = index === 0 && chaseDistance !== null;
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

describe("garage, safehouse and the E key (BUG-POI1, GP-EXPL-*)", () => {
    it("garage with turnInReady: E completes the mission; without a claim E opens the garage", async () => {
        await withGame((game) => {
            const garage = poi("garage");
            const mission = game.state.mission;
            game.runtime.placePlayer(garage.x, garage.z, 0);
            Object.assign(mission, {
                type: "delivery", cargo: true, failed: false, timer: 60,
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
            raiseHeat(game, 2);
            game.runtime.placePlayer(safehouse.x, safehouse.z, 0);
            game.state.cash = 1000;
            for (let i = 0; i < 20; i += 1) stepWithCops(game, idle().press("e"), { chaseDistance: 8, far });
            assert.equal(game.state.wanted.status, "CHASE");
            assert.deepEqual([game.state.wanted.level, game.state.cash], [2, 1000], "no free tick and no bribe while chased");

            stepWithCops(game, idle().press("e"), { far });
            stepWithCops(game, idle().press("e"), { far });
            assert.equal(game.state.wanted.status, "SEARCH");
            assert.equal(game.state.cash, 880, "two presses inside the cooldown: one bribe of $120");
            assert.equal(game.state.wanted.level, 1);
            stepWithCops(game, idle(), { far });
            assert.equal(game.state.wanted.level, 1, "the bribe restarts the free tick instead of stacking with it");
        });
    });

    it("garage in CHASE: no repair; buying armor does not heal", async () => {
        await withGame((game) => {
            const garage = poi("garage");
            const far = { x: -60, z: 60 };
            raiseHeat(game, 2);
            // A repair pickup near the garage would heal too (the seeded layout depends on the collision boxes).
            game.runtime.entities.pickups.length = 0;
            game.runtime.placePlayer(garage.x, garage.z, 0);
            Object.assign(game.state.player, { health: 50, regenCooldown: 99 });
            for (let i = 0; i < 20; i += 1) stepWithCops(game, idle(), { chaseDistance: 8, far });
            assert.equal(game.state.wanted.status, "CHASE");
            assert.equal(game.state.player.health, 50, "no repair tick during a chase");
            stepWithCops(game, idle(), { far });
            assert.equal(game.state.player.health, 68, "unseen, the garage repairs again (+18)");

            game.state.player.health = 50;
            game.state.cash = 99999;
            const armor = game.state.upgrades.armor;
            game.runtime.buyUpgrade("armor");
            assert.equal(game.state.upgrades.armor, armor + 1);
            assert.equal(game.state.player.health, 50, "armor raises max health only");
        });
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
            state.screen = "gameover";
            game.step(1, idle().press("e").press("g"));
            assert.equal(state.screen, "gameover", "G no longer opens the garage under the game-over panel");

            // The game-over "Garage" button still opens it and takes the overlay down (BUG-R4).
            game.ui.gameOver.classList.add("show");
            game.runtime.openGarage();
            assert.equal(game.ui.gameOver.classList.contains("show"), false, "the game-over overlay is hidden");
            assert.equal(state.screen, "garage");

            game.runtime.reset({ showMenu: true });
            assert.deepEqual([state.screen, state.paused], ["menu", true]);
            game.step(1, idle().press("p"));
            assert.equal(state.paused, true, "P in the menu does not unpause");
        });
    });

    it("G and number keys mid-run only work inside the garage ring", async () => {
        await withGame((game) => {
            const { state } = game;
            state.unlockedCars.push(CAR_MODELS[1].id);
            game.step(1, idle()); // the first step greets the district via the status line
            game.step(1, idle().press("g"));
            assert.match(state.statusMessage, /Garage nur am Garagen-Ring/, "a refused G says why");
            game.runtime.switchCar(1);
            assert.deepEqual([state.screen, state.playerModelIndex], ["playing", 0], "away from the garage: no shop, no car swap");
            const garage = poi("garage");
            game.runtime.placePlayer(garage.x, garage.z, 0);
            game.step(1, idle());
            game.runtime.switchCar(1);
            assert.equal(state.playerModelIndex, 1, "inside the garage ring the number keys swap cars");
            game.step(1, idle().press("g"));
            assert.equal(state.screen, "garage");
        });
    });

    it("storm with paused: the audio proxy counts no thunder", async () => {
        await withGame((game) => {
            game.runtime.setWeather("storm");
            game.state.paused = true;
            game.step(600, idle());
            assert.equal(game.audio.counts.thunder ?? 0, 0, "no thunder over the pause menu");
            game.state.paused = false;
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
                assert.equal(game.state.paused, false);
                const resumes = context.counts.resume;
                document.hidden = true;
                fireEvent(document, "visibilitychange");
                assert.deepEqual([context.counts.suspend, context.state], [1, "suspended"]);
                assert.equal(game.state.paused, true, "the run pauses itself");

                context.advance(5);
                document.hidden = false;
                fireEvent(document, "visibilitychange");
                assert.deepEqual([context.counts.resume - resumes, context.state], [1, "running"]);
                assert.ok(Math.abs(audio.musicNextTime - (context.currentTime + 0.1)) < 1e-9, "music restarts 0.1 s ahead");
                assert.equal(game.state.paused, true, "the player resumes deliberately");
            }, { audio });
        } finally {
            document.hidden = false;
            mock.restore();
        }
    });
});

describe("traffic lanes (TRAF-1)", () => {
    it("spawned cars keep right in their own lane", async () => {
        await withGame((game) => {
            const traffic = game.runtime.entities.traffic;
            assert.ok(traffic.length > 0);
            for (const car of traffic) {
                const lateral = car.axis === "x" ? car.z : car.x;
                assert.equal(lateral, car.lane);
                const street = CONFIG.map.streets.reduce((best, value) => (Math.abs(value - lateral) < Math.abs(best - lateral) ? value : best));
                assert.ok(Math.abs(car.lane - laneCoordinate(car.axis, street, car.direction)) < 1e-9, "lane = street + right-hand offset");
            }
            assert.ok(Math.abs(laneCoordinate("x", 26, 1) - laneCoordinate("x", 26, -1) - 2 * TRAFFIC_LANE_OFFSET) < 1e-9, "the two directions are one lane width apart");
            assert.ok(laneCoordinate("x", 26, 1) > 26 && laneCoordinate("z", 26, 1) < 26, "right-hand side: +x keeps to +z, +z keeps to -x");
        });
    });

    it("two oncoming cars on the same street each drive more than 30 m in 20 s", async () => {
        await withGame((game) => {
            const traffic = game.runtime.entities.traffic;
            const [a, b] = traffic;
            traffic.length = 0;
            traffic.push(a, b);
            for (const [car, direction, start] of [[a, 1, -20], [b, -1, 20]]) {
                Object.assign(car, { axis: "x", direction, x: start, lane: laneCoordinate("x", 26, direction), speed: 6, naturalSpeed: 6, pushVx: 0, pushVz: 0 });
                car.z = car.lane;
            }
            const travelled = [0, 0];
            for (let i = 0; i < 1200; i += 1) {
                const before = [a.x, b.x];
                game.step(1, idle());
                [a, b].forEach((car, index) => {
                    const delta = Math.abs(car.x - before[index]);
                    if (delta < 5) travelled[index] += delta; // ignore the jump at the map wrap
                });
            }
            assert.ok(travelled.every((metres) => metres > 30), `travelled ${travelled.map((m) => m.toFixed(1)).join(" / ")} m`);
        });
    });

    it("a car crossing at the look-ahead point still makes traffic brake", async () => {
        await withGame((game) => {
            const traffic = game.runtime.entities.traffic;
            const [a, b] = traffic;
            traffic.length = 0;
            traffic.push(a, b);
            const lane = laneCoordinate("x", 26, 1);
            Object.assign(a, { axis: "x", direction: 1, x: 10, z: lane, lane, speed: 6, naturalSpeed: 6, pushVx: 0, pushVz: 0 });
            const lookX = a.x + 5.5 + a.speed * 0.45;
            Object.assign(b, { axis: "z", direction: 1, x: lookX, z: lane, lane: lookX, speed: 0, naturalSpeed: 0, pushVx: 0, pushVz: 0 });
            game.step(1, idle());
            assert.ok(a.speed < 6, `cross traffic ahead: speed ${a.speed.toFixed(3)} < 6`);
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

describe("mission schedule (GP-DEAD-MISSIONS)", () => {
    it("over stages 1..48 every chain entry is played and at least 4 bosses come", async () => {
        await withGame((game) => {
            const missions = game.runtime.missions;
            const mission = game.state.mission;
            missions.start();
            const played = new Set();
            const bossStages = [];
            for (let stage = 1; stage <= 48; stage += 1) {
                assert.equal(mission.stage, stage);
                if (mission.isBoss) bossStages.push(stage);
                else played.add(`${mission.districtId}:${mission.chainStep}:${mission.chainName}`);
                missions.complete();
            }
            for (const [districtId, chain] of Object.entries(MISSION_CHAINS)) {
                chain.forEach((entry, index) => {
                    const hit = [...played].some((key) => key.startsWith(`${districtId}:${index + 1}:${entry.title}`));
                    assert.ok(hit, `${entry.title} (${districtId} step ${index + 1}) is reachable`);
                });
            }
            assert.ok(bossStages.length >= 4, `bosses at ${bossStages.join(", ")}`);
            assert.equal(bossStages[0], 7, "the first boss is an extra stage after two full chains");
        });
    });

    it("the schedule is pure: a boss never takes a chain step", () => {
        assert.deepEqual(missionSlot(5, 0), { boss: false, districtId: "industrial", chainStage: 2 });
        assert.equal(missionSlot(6, 0).boss, true);
        assert.deepEqual(missionSlot(6, 1), { boss: false, districtId: "park", chainStage: 0 });
        assert.equal(BOSS_MISSIONS[missionSlot(6, 0).bossIndex].bossType, "armoredTransporter", "boss order kept");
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
        let last = game.state.popup;
        for (let i = 0; i < driftSteps + neutralSteps; i += 1) {
            const wasActive = game.state.player.driftActive;
            if (i === driftSteps) {
                input.keys.w = false;
                input.keys[" "] = false;
                input.steer = 0;
            }
            game.step(1, input);
            if (!wasActive && game.state.player.driftActive) sessions += 1;
            if (game.state.popup !== last) {
                last = game.state.popup;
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
const { BUILDING_PAD } = await import("../src/world.js");
const { armorDamageFactor, effectiveHealthMultiplier } = await import("../src/economy.js");

describe("walls, props and bodies (Phase 1 collision)", () => {
    const deg = (degrees) => (degrees * Math.PI) / 180;
    const near = (actual, expected, eps = 1e-9) => Math.abs(actual - expected) < eps;
    // A facade whose face sits at x = 2.6, right of the x = 0 street.
    const FACADE = { x: 3.6, z: 0, hw: 1, hd: 80, h: 10 };
    const FACE_X = FACADE.x - FACADE.hw;
    const CARS = CAR_MODELS.flatMap((model, index) => [0, 4].map((level) => ({ model, index, level, label: `${model.id} L${level}` })));

    /** Swaps the city for a hand-built collision layout (no grid) and removes every NPC, pickup and hazard. */
    function arena(game, { buildings = [], obstacles = [] } = {}) {
        Object.assign(game.world, { grid: null, buildings, obstacles });
        const { traffic, police, pickups, hazards } = game.runtime.entities;
        for (const list of [traffic, police, pickups, hazards]) list.length = 0;
    }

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
            otherCars.forEach((other) => Object.assign(other, { x: 60, z: -60, lane: undefined }));
            Object.assign(car, { x: -60, z: -60, lane: undefined, speed: 0, pushVx: 0, pushVz: 0 });

            game.runtime.placePlayer(0, -24, 0);
            Object.assign(cop, { x: 1, z: -24, speed: 0, cooldown: 0 });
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
            Object.assign(car, { x: 0, z: -23, axis: "z", direction: 1, lane: 0, speed: 0, cooldown: 0 });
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
            game.runtime.setHeat(2);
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
            rest.forEach((other) => Object.assign(other, { x: -60, z: 60, lane: undefined }));
            game.runtime.placePlayer(0, -24, 0);
            Object.assign(game.state.player, { vz: 14, speed: 14, speedMag: 14 });
            const playerR = playerRadius(CAR_MODELS[game.state.playerModelIndex]);
            Object.assign(car, { x: 0, z: -24 + (car.radius + playerR) * 0.91 - 0.2, axis: "z", direction: -1, lane: 0, speed: 6, pushVx: 0, pushVz: 0, cooldown: 0 });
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

    it("a weaving headless drive of 900 steps at seed 1337 survives its wall contacts and keeps moving (acceptance)", () =>
        withGame((game) => {
            const player = game.state.player;
            let distance = 0;
            let slowRun = 0;
            let longestSlow = 0;
            for (let i = 0; i < 900; i += 1) {
                const { x, z } = player;
                game.step(1);
                if (i >= 300) distance += Math.hypot(player.x - x, player.z - z);
                // The weave holds full throttle the whole time, so standing still means stuck.
                slowRun = player.speedMag < 1 ? slowRun + 1 : 0;
                longestSlow = Math.max(longestSlow, slowRun);
            }
            assert.equal(game.state.screen, "playing", "the run is still going");
            assert.equal(game.state.player.lastChanceUsed, false, "no last chance needed");
            assert.ok(game.state.player.health > 0);
            assert.ok(distance > 60, `drove ${distance.toFixed(0)} m in steps 300-900`);
            assert.ok(longestSlow / 60 < 2.5, `stuck below 1 m/s for ${(longestSlow / 60).toFixed(2)} s`);
        }));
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

            // Recycle: a car leaving the map on +x re-enters on -x.
            const car = traffic[0];
            const edge = CONFIG.map.size / 2 + 6;
            traffic.length = 1;
            Object.assign(car, { axis: "x", direction: 1, lane: 0, x: edge - 0.05, z: 0, speed: 8, naturalSpeed: 8, pushVx: 0, pushVz: 0 });
            savePose(car);
            let wrapped = false;
            for (let i = 0; i < 12 && !wrapped; i += 1) {
                frame(game, 1 / 144, input);
                wrapped = car.x < 0;
            }
            assert.ok(wrapped, "the car wrapped");
            assert.ok(Math.hypot(car.x - car.prevX, car.z - car.prevZ) < 1, "the recycle set prev = cur");
            const before = { x: car.mesh.position.x, z: car.mesh.position.z };
            assert.ok(Math.hypot(before.x - car.x, before.z - car.z) < 1, "drawn at the new spot, not lerped across the map");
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
            game.state.paused = false;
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
