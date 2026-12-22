/**
 * The real game runtime (systems.js, world, cars, AI) without a browser:
 * DOM stub, seeded Math.random, a fake clock, and stand-ins for renderer, post pipeline, audio and HUD.
 *
 *   const game = await createHeadlessRuntime({ seed: 1337 });
 *   game.step(600);             // 600 x runtime.update(1/60, input)
 *   game.stateHash();           // stable fingerprint of the simulation state
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createStubElement, createStub2dContext, installDomStub } from "./domStub.mjs";

export const HEADLESS_SEED = 1337;
const STEP = 1 / 60;

/** Proxy whose every method is a counting no-op; `returns` supplies values for selected methods. */
export function createCountingProxy(returns = {}) {
    const counts = {};
    const fns = new Map();
    return new Proxy({}, {
        get(target, prop) {
            if (prop === "counts") return counts;
            if (typeof prop === "symbol" || prop === "then" || prop === "toJSON") return undefined;
            if (!fns.has(prop)) {
                const value = returns[prop];
                // No rest parameter: the per-frame stub calls must not skew the allocation baseline.
                fns.set(prop, function countedCall(a, b, c) {
                    counts[prop] = (counts[prop] ?? 0) + 1;
                    return typeof value === "function" ? value(a, b, c) : value;
                });
            }
            return fns.get(prop);
        },
    });
}

const CANVAS_KEYS = new Set(["minimap", "tacho"]);
const CONTEXT_KEYS = new Set(["mapContext", "tachoCtx"]);
// Handles that are element lists in mountHud (the five heat-star spans, the three toasts).
const LIST_KEYS = { starIcons: 5, toastItems: 3 };

/** HUD handles: any property is a stub element (canvases and 2D contexts where the HUD expects them). */
export function createStubUi() {
    const cache = {};
    return new Proxy(cache, {
        get(target, prop) {
            if (typeof prop === "symbol") return undefined;
            if (prop in target) return target[prop];
            if (prop.startsWith("_") || prop === "then" || prop === "toJSON") return undefined;
            if (CONTEXT_KEYS.has(prop)) target[prop] = createStub2dContext();
            else if (LIST_KEYS[prop]) target[prop] = Array.from({ length: LIST_KEYS[prop] }, () => createStubElement("span"));
            else target[prop] = createStubElement(CANVAS_KEYS.has(prop) ? "canvas" : "div");
            return target[prop];
        },
        set(target, prop, value) {
            target[prop] = value;
            return true;
        },
    });
}

export function createStubRenderer(THREE) {
    // Tracks the pixel ratio, so tests can see what dynamic resolution and the post chain set.
    let pixelRatio = 1;
    let renderTarget = null;
    return {
        info: { autoReset: false, render: { calls: 0, triangles: 0, points: 0, lines: 0, frame: 0 }, memory: { geometries: 0, textures: 0 }, programs: [], reset() {} },
        shadowMap: { enabled: true, type: THREE.PCFSoftShadowMap, autoUpdate: true, needsUpdate: false, render() {} },
        domElement: createStubElement("canvas"),
        toneMapping: THREE.ACESFilmicToneMapping,
        toneMappingExposure: 1.08,
        outputColorSpace: THREE.SRGBColorSpace,
        compile() {},
        compileAsync: async () => {},
        render() {},
        getPixelRatio: () => pixelRatio,
        setPixelRatio(value) {
            pixelRatio = value;
        },
        autoClear: true,
        getRenderTarget: () => renderTarget,
        setRenderTarget(target) {
            renderTarget = target;
        },
        clear() {},
        getClearColor: (target) => target.set(0x000000),
        getClearAlpha: () => 1,
        setClearAlpha() {},
        getSize: (target) => target.set(1280, 720),
        getDrawingBufferSize: (target) => target.set(1280 * pixelRatio, 720 * pixelRatio),
        setSize() {},
        setClearColor() {},
        dispose() {},
        capabilities: { isWebGL2: true, maxTextureSize: 4096 },
    };
}

/** Deterministic performance.now(): advanced by step(), restored by dispose(). */
function installFakeClock() {
    const clock = { ms: 0, advance(ms) { clock.ms += ms; } };
    const hadOwn = Object.prototype.hasOwnProperty.call(performance, "now");
    const previous = performance.now;
    performance.now = () => clock.ms;
    clock.restore = () => {
        if (hadOwn) performance.now = previous;
        else delete performance.now;
    };
    return clock;
}

/** 32-bit FNV-1a over a string. */
export function fnv1a(text) {
    let hash = 0x811c9dc5;
    for (let i = 0; i < text.length; i += 1) {
        hash ^= text.charCodeAt(i);
        hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    return hash.toString(16).padStart(8, "0");
}

/** Runs `steps` headless steps in a fresh Node process and returns { hash, snapshot }. */
export function hashInFreshProcess(seed = HEADLESS_SEED, steps = 600) {
    const script = fileURLToPath(new URL("./headlessHashRun.mjs", import.meta.url));
    const output = execFileSync(process.execPath, [script, String(seed), String(steps)], { encoding: "utf8" });
    return JSON.parse(output);
}

/** The full-throttle weave drive's metrics in a fresh process (independent of earlier tests' caches). */
export function weaveInFreshProcess(seed = HEADLESS_SEED, steps = 900) {
    const script = fileURLToPath(new URL("./headlessHashRun.mjs", import.meta.url));
    const output = execFileSync(process.execPath, [script, String(seed), String(steps), "weave"], { encoding: "utf8" });
    return JSON.parse(output);
}

/** Allocation baseline in a fresh process (see headlessAllocRun.mjs). */
export function allocInFreshProcess(seed = HEADLESS_SEED, scenario = "drive") {
    const script = fileURLToPath(new URL("./headlessAllocRun.mjs", import.meta.url));
    // Synchronous JIT: with background compilation the result depends on how early the optimized code arrives,
    // so on the machine and its load (165 MB here, 177 MB on the CI runner). This way it repeats within 0.01 %.
    // The unoptimized phase lasts longer, hence larger numbers and a 128 MB young generation (no GC in a window).
    const flags = ["--expose-gc", "--max-semi-space-size=128", "--min-semi-space-size=128", "--no-concurrent-recompilation"];
    const output = execFileSync(process.execPath, [...flags, script, String(seed), scenario], { encoding: "utf8" });
    return JSON.parse(output);
}

/** The committed model files as parseModels() takes them. */
export async function readModelFiles() {
    const { MODEL_FILES } = await import("../../src/render/models.js");
    return Object.fromEntries(Object.entries(MODEL_FILES).map(([file, url]) => [file, readFileSync(fileURLToPath(url))]));
}

const round = (value) => (typeof value === "number" ? Number(value.toFixed(5)) : value);

/**
 * Options: seed, tier, freshStorage (clear localStorage), fakeClock, models (the Blender model files, read from
 * disk; default: the game's own box shapes), and `audio`: a real audio director
 * (e.g. createAudioDirector() over the audio mock) instead of the counting proxy.
 */
export async function createHeadlessRuntime({ seed = HEADLESS_SEED, tier = "high", freshStorage = true, fakeClock = true, audio: customAudio = null, models = false } = {}) {
    const dom = installDomStub();
    if (freshStorage) dom.storage.clear();
    const { installSeededRandom } = await import("../../src/core/rng.js");
    installSeededRandom(seed);
    const clock = fakeClock ? installFakeClock() : { ms: 0, advance() {}, restore() {} };

    const THREE = await import("three");
    const { QUALITY_CHOICES, QUALITY_LEVELS } = await import("../../src/render/quality.js");
    const { createLights, createSceneAndCamera, createSharedMaterials } = await import("../../src/core/sceneSetup.js");
    const { createWorld } = await import("../../src/world/build.js");
    const { createInitialState } = await import("../../src/state.js");
    const { createGameRuntime } = await import("../../src/systems.js");
    const { createFakeInput, weaveInput } = await import("../../src/core/fakeInput.js");
    const { parseModels, setModels } = await import("../../src/render/models.js");
    // Always set: a runtime without models must not inherit them from an earlier one in this process.
    setModels(parseModels(models ? await readModelFiles() : {}));

    const { scene, camera } = createSceneAndCamera(16 / 9);
    const lights = createLights(scene);
    const sharedMaterials = createSharedMaterials();
    const renderer = createStubRenderer(THREE);
    const world = createWorld(scene, sharedMaterials);
    const ui = createStubUi();
    const state = createInitialState();
    const audio = customAudio ?? createCountingProxy();
    // Stand-in for the pipeline's tier state: "auto" resolves to high (no device to probe headless).
    let choice = QUALITY_CHOICES.includes(tier) ? tier : "high";
    let quality = choice === "auto" ? "high" : choice;
    const shadowStats = { calls: 0, triangles: 0, reset() {} };
    // What the runtime last handed to post.render (the player for the nitro grade, the pose for the shadow).
    const lastRender = { player: null, pose: null };
    const post = createCountingProxy({
        render: (dt, player, pose) => {
            lastRender.player = player;
            lastRender.pose = pose;
        },
        getQuality: () => quality,
        getQualityConfig: () => QUALITY_LEVELS[quality],
        getQualityChoice: () => choice,
        setQuality: (level) => {
            if (!QUALITY_CHOICES.includes(level)) return;
            choice = level;
            quality = level === "auto" ? "high" : level;
        },
        cycleQuality: () => {
            choice = QUALITY_CHOICES[(QUALITY_CHOICES.indexOf(choice) + 1) % QUALITY_CHOICES.length];
            quality = choice === "auto" ? "high" : choice;
            return choice;
        },
        getShadowStats: () => shadowStats,
    });

    const runtime = createGameRuntime({ scene, camera, renderer, world, ui, state, sharedMaterials, audio, lights, post });
    runtime.reset();

    const input = createFakeInput({ throttle: true });
    let steps = 0;

    /** n x runtime.update(1/60, input). Without an input, a scripted full-throttle weave is used. */
    function step(n = 1, customInput = null) {
        for (let i = 0; i < n; i += 1) {
            const active = customInput ?? weaveInput(input, steps);
            clock.advance(STEP * 1000);
            runtime.update(STEP, active);
            steps += 1;
        }
        return game;
    }

    /** The simulation state that must be reproducible for a given seed. */
    function snapshotState() {
        const p = state.player;
        const entities = runtime.entities;
        const positions = (list) => list.map((item) => [round(item.x), round(item.z)]);
        return {
            steps,
            screen: state.screen,
            player: [p.x, p.z, p.rotation, p.vx, p.vz, p.speed, p.health, p.nitro, p.drift].map(round),
            score: round(state.score),
            cash: round(state.cash),
            wanted: [state.wanted.level, state.wanted.status, round(state.wanted.decay)],
            combo: [state.combo.chain, round(state.combo.multiplier)],
            weather: [state.weather.mode, round(state.weather.timer)],
            time: round(state.time.cycle),
            mission: [state.mission.stage, state.mission.type, round(state.mission.progress ?? 0), round(state.mission.timer ?? 0)],
            traffic: positions(entities.traffic),
            police: positions(entities.police),
            pickups: positions(entities.pickups),
            roadblocks: positions(entities.roadblocks),
            hazards: positions(entities.hazards),
        };
    }

    function stateHash() {
        return fnv1a(JSON.stringify(snapshotState()));
    }

    function dispose() {
        clock.restore();
    }

    const game = { runtime, state, scene, camera, renderer, world, ui, audio, post, lastRender, lights, input, clock, step, stateHash, snapshotState, dispose, get steps() { return steps; } };
    return game;
}
