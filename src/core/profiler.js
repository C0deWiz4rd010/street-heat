/**
 * Frame profiler: begin/end(name) per system, a ring buffer over the last frames, mean and p95.
 * `frame()` closes the current frame; systems that did not run in it record 0 ms.
 * Allocation-free after a system's first measurement (one slot per name, preallocated ring).
 */

export const PROFILER_FRAMES = 120;
export const PROFILED_SYSTEMS = ["physics", "ai", "particles", "hud", "minimap", "audio", "submit"];

/** p-th percentile (0..1) of the first `count` values, nearest-rank on a sorted copy. */
export function percentile(values, p, count = values.length, scratch = null) {
    if (count <= 0) return 0;
    const sorted = scratch ?? new Float64Array(count);
    for (let i = 0; i < count; i += 1) sorted[i] = values[i];
    const view = sorted.length === count ? sorted : sorted.subarray(0, count);
    view.sort();
    const rank = Math.min(count - 1, Math.max(0, Math.ceil(p * count) - 1));
    return view[rank];
}

export function mean(values, count = values.length) {
    if (count <= 0) return 0;
    let sum = 0;
    for (let i = 0; i < count; i += 1) sum += values[i];
    return sum / count;
}

export function createProfiler({ frames = PROFILER_FRAMES, now = () => performance.now() } = {}) {
    const slots = new Map();
    const scratch = new Float64Array(frames);
    let filled = 0;
    let head = 0;

    function slot(name) {
        let entry = slots.get(name);
        if (!entry) {
            entry = { name, start: 0, open: false, current: 0, ring: new Float64Array(frames) };
            slots.set(name, entry);
        }
        return entry;
    }

    for (const name of PROFILED_SYSTEMS) slot(name);

    function begin(name) {
        const entry = slot(name);
        entry.start = now();
        entry.open = true;
    }

    function end(name) {
        const entry = slots.get(name);
        if (!entry || !entry.open) return;
        entry.current += now() - entry.start;
        entry.open = false;
    }

    /** Adds an externally measured duration (ms) to the current frame. */
    function add(name, ms) {
        slot(name).current += ms;
    }

    function frame() {
        for (const entry of slots.values()) {
            entry.ring[head] = entry.current;
            entry.current = 0;
        }
        head = (head + 1) % frames;
        if (filled < frames) filled += 1;
    }

    function stats(name) {
        const entry = slots.get(name);
        if (!entry || filled === 0) return { mean: 0, p95: 0 };
        return { mean: mean(entry.ring, filled), p95: percentile(entry.ring, 0.95, filled, scratch) };
    }

    function snapshot() {
        const out = {};
        for (const name of slots.keys()) out[name] = stats(name);
        return out;
    }

    function reset() {
        for (const entry of slots.values()) {
            entry.ring.fill(0);
            entry.current = 0;
            entry.open = false;
        }
        filled = 0;
        head = 0;
    }

    return { begin, end, add, frame, stats, snapshot, reset, get frames() { return filled; } };
}

/** The game's shared profiler (systems, HUD and the render pipeline report into it). */
export const profiler = createProfiler();

/**
 * Counts the shadow pass separately: wraps renderer.shadowMap.render and diffs renderer.info around it.
 * Call `reset()` once per frame together with renderer.info.reset().
 */
export function installShadowCounter(renderer) {
    const shadowMap = renderer.shadowMap;
    const info = renderer.info.render;
    const counter = { calls: 0, triangles: 0, reset() { counter.calls = 0; counter.triangles = 0; } };
    if (!shadowMap || typeof shadowMap.render !== "function" || shadowMap.render.__counted) return shadowMap?.render?.__counter ?? counter;
    const original = shadowMap.render;
    const wrapped = function countedShadowRender(lights, scene, camera) {
        const calls = info.calls;
        const triangles = info.triangles;
        const result = original.call(this, lights, scene, camera);
        counter.calls += info.calls - calls;
        counter.triangles += info.triangles - triangles;
        return result;
    };
    wrapped.__counted = true;
    wrapped.__counter = counter;
    shadowMap.render = wrapped;
    return counter;
}
