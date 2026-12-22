import { Vector3 } from "three";
import { menuCameraPose } from "../systems/camera.js";
import { createFakeInput, weaveInput } from "./fakeInput.js";
import { mean, percentile, profiler } from "./profiler.js";
import { installSeededRandom, mulberry32, withRandomSource } from "./rng.js";

/**
 * In-browser benchmark (?bench=<menu|core|docks|oldtown>&mode=<poses|flight>).
 * poses:  8 fixed poses; before each one the sim runs headless steps with scripted input, then one frame
 *         is rendered and renderer.info (main/shadow calls, triangles) is recorded. Deterministic, seconds.
 * flight: 60 s of real-time driving with scripted input; frame ms p50/p95 (only meaningful on real hardware).
 * Results land in window.__street.bench and the console as JSON.
 */

export const BENCH_WARMUP_STEPS = 600;
export const BENCH_POSE_STEPS = 90;
export const BENCH_FLIGHT_SECONDS = 60;
const STEP_MS = 1000 / 60;

// Heading 0 faces +z, PI/2 faces +x. Road lines run along x and z at -300, -225, ..., 300 (75 m apart; boulevards
// at 0 and +-150). Core poses lie in Neon Core (|x|, |z| < 150), docks poses in the Docks quarter (x, z < -150).
const CORE_POSES = [
    { x: 75, z: 20, rotation: 0 },
    { x: 30, z: 75, rotation: Math.PI / 2 },
    { x: -75, z: 110, rotation: Math.PI },
    { x: 20, z: -75, rotation: Math.PI / 2 },
    { x: 75, z: 75, rotation: Math.PI / 4 },
    { x: 0, z: 40, rotation: 0 },
    { x: 110, z: 0, rotation: -Math.PI / 2 },
    { x: -75, z: -40, rotation: 0 },
];
const DOCKS_POSES = [
    { x: -225, z: -200, rotation: 0 },
    { x: -260, z: -225, rotation: Math.PI / 2 },
    { x: -300, z: -180, rotation: Math.PI },
    { x: -200, z: -150, rotation: -Math.PI / 2 },
    { x: -225, z: -225, rotation: Math.PI / 4 },
    { x: -160, z: -300, rotation: Math.PI / 2 },
    { x: -270, z: -75, rotation: -Math.PI / 2 },
    { x: -225, z: -100, rotation: Math.PI },
];

// Old Town (x, z > 0 outside the core), where most of the houses stand.
const OLDTOWN_POSES = [
    { x: 225, z: 200, rotation: 0 },
    { x: 260, z: 225, rotation: Math.PI / 2 },
    { x: 150, z: 260, rotation: Math.PI },
    { x: 200, z: 150, rotation: -Math.PI / 2 },
    { x: 225, z: 225, rotation: Math.PI / 4 },
    { x: 75, z: 225, rotation: Math.PI / 2 },
    { x: 225, z: 75, rotation: 0 },
    { x: 75, z: 170, rotation: Math.PI },
];

export const BENCH_SCENE_SETUP = {
    menu: { menu: true, heat: 0, weather: "clear", poses: Array.from({ length: 8 }, (_, i) => ({ orbit: (i * Math.PI) / 4 })) },
    core: { menu: false, heat: 5, weather: "clear", poses: CORE_POSES },
    docks: { menu: false, heat: 2, weather: "rain", poses: DOCKS_POSES },
    oldtown: { menu: false, heat: 3, weather: "clear", poses: OLDTOWN_POSES },
};

function prepareScene({ runtime, state }, setup, seed) {
    // The stored camera choice would change what is in view, so results from two browsers could not be compared.
    // A copy: the player's own settings stay as they are.
    state.settings = { ...state.settings, cameraMode: "normal", camera: "chase", shake: 1, reducedMotion: false };
    installSeededRandom(seed);
    // A measurement must not end in an arrest.
    runtime.setBustEnabled(false);
    runtime.reset({ showMenu: setup.menu });
    if (!setup.menu) {
        runtime.setWeather(setup.weather);
        runtime.setHeat(setup.heat);
    }
}

/** A wrecked car would drop the bench into the cheap game-over screen; keep it driving. */
function keepAlive(state) {
    if (state.player.health < 50) state.player.health = 100;
}

const menuLook = new Vector3();

/** The main menu's camera (systems/camera.js); `orbit` is the phase of its slow pan. */
export function placeMenuCamera(camera, orbit) {
    menuCameraPose(orbit, camera.position, menuLook);
    camera.lookAt(menuLook);
    camera.updateProjectionMatrix();
}

function readFrame(renderer, post) {
    const info = renderer.info.render;
    const shadow = post.getShadowStats?.() ?? { calls: 0, triangles: 0 };
    return {
        calls: info.calls,
        mainCalls: info.calls - shadow.calls,
        shadowCalls: shadow.calls,
        triangles: info.triangles,
        shadowTriangles: shadow.triangles,
        programs: renderer.info.programs?.length ?? 0,
    };
}

/** Runs `steps` sim steps with a frozen fake clock so time-based effects stay reproducible. */
function withFakeClock(run) {
    const realNow = performance.now.bind(performance);
    let fakeMs = realNow();
    performance.now = () => fakeMs;
    try {
        return run(() => {
            fakeMs += STEP_MS;
        });
    } finally {
        delete performance.now;
        if (performance.now === undefined) performance.now = realNow;
    }
}

function summarize(values) {
    const array = Float64Array.from(values);
    return { mean: mean(array), p50: percentile(array, 0.5), p95: percentile(array, 0.95), max: array.length ? Math.max(...array) : 0 };
}

export function runPoseBench(context, { scene: sceneName, seed }) {
    const { runtime, renderer, post, camera, state } = context;
    const setup = BENCH_SCENE_SETUP[sceneName];
    const input = createFakeInput({ throttle: !setup.menu });
    const started = performance.now();
    // The pipeline builds GPU resources lazily on its first frames (shadow map, targets: three uuids from
    // Math.random), and which ones depends on the tier: rendering draws from its own stream, so the seeded
    // scenario is the same on every tier.
    const renderRandom = mulberry32((seed ?? 0) ^ 0x5eed);
    const poses = withFakeClock((tick) => {
        prepareScene(context, setup, seed);
        if (!setup.menu) {
            for (let i = 0; i < BENCH_WARMUP_STEPS; i += 1) {
                weaveInput(input, i);
                keepAlive(state);
                tick();
                runtime.simulate(1, input);
            }
        }
        return setup.poses.map((pose, index) => {
            if (setup.menu) {
                runtime.simulate(1, input);
                placeMenuCamera(camera, pose.orbit);
            } else {
                runtime.placePlayer(pose.x, pose.z, pose.rotation);
                runtime.setHeat(setup.heat);
                input.keys.w = true;
                input.steer = 0;
                for (let i = 0; i < BENCH_POSE_STEPS; i += 1) {
                    keepAlive(state);
                    tick();
                    runtime.simulate(1, input);
                }
            }
            withRandomSource(renderRandom, () => post.render(1 / 60, setup.menu ? null : state.player));
            // Headless estimate of the main-pass draws (render.js countDrawables), the Phase 4a baseline.
            const drawables = context.countDrawables?.() ?? null;
            return { index, ...pose, screen: state.screen, ...readFrame(renderer, post), drawables, entities: runtime.entityCounts() };
        });
    });
    // The headless steps never closed a profiler frame; drop that time so F3 and perf.snapshot() start clean.
    profiler.reset();
    const totals = {
        mainCalls: summarize(poses.map((pose) => pose.mainCalls)),
        shadowCalls: summarize(poses.map((pose) => pose.shadowCalls)),
        triangles: summarize(poses.map((pose) => pose.triangles)),
        shadowTriangles: summarize(poses.map((pose) => pose.shadowTriangles)),
        drawables: summarize(poses.map((pose) => pose.drawables ?? 0)),
    };
    return { scene: sceneName, mode: "poses", seed, tier: post.getQuality(), poses, totals, wallMs: Math.round(performance.now() - started) };
}

/** Real-time flight: returns a controller the frame loop feeds; it reports once 60 s have passed. */
export function startFlightBench(context, { scene: sceneName, seed, onDone }) {
    const { runtime, post, state } = context;
    const setup = BENCH_SCENE_SETUP[sceneName];
    prepareScene(context, setup, seed);
    if (!setup.menu) {
        const pose = setup.poses[0];
        runtime.placePlayer(pose.x, pose.z, pose.rotation);
    }
    const input = createFakeInput({ throttle: !setup.menu });
    const frameMs = [];
    let elapsed = 0;
    let frameIndex = 0;
    return {
        input,
        /** Call once per animation frame with the unclamped frame time in seconds. Returns true when done. */
        frame(rawDt) {
            if (frameIndex > 0) frameMs.push(rawDt * 1000);
            frameIndex += 1;
            elapsed += rawDt;
            if (!setup.menu) {
                weaveInput(input, frameIndex);
                keepAlive(state);
                if (state.wanted.level < setup.heat) runtime.setHeat(setup.heat);
            }
            if (elapsed < BENCH_FLIGHT_SECONDS) return false;
            onDone({
                scene: sceneName,
                mode: "flight",
                seed,
                tier: post.getQuality(),
                frames: frameMs.length,
                frameMs: summarize(frameMs),
                screen: state.screen,
                systems: runtime.perfSnapshot().systems,
                entities: runtime.entityCounts(),
            });
            return true;
        },
    };
}
