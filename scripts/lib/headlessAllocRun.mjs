/**
 * Child process for the allocation baseline: `node --expose-gc --max-semi-space-size=64
 * --min-semi-space-size=64 headlessAllocRun.mjs <seed>` prints {kb, steps, collections, gcKinds, screen}.
 * A fresh process starts on a clean heap, so old-space garbage from earlier tests cannot trigger
 * collections inside the measured windows.
 */
import { PerformanceObserver, constants } from "node:perf_hooks";
import { createHeadlessRuntime } from "./headlessRuntime.mjs";

const WINDOWS = 6;
const WINDOW_STEPS = 600;
const GC_KINDS = {
    [constants.NODE_PERFORMANCE_GC_MINOR]: "minor",
    [constants.NODE_PERFORMANCE_GC_MAJOR]: "major",
    [constants.NODE_PERFORMANCE_GC_INCREMENTAL]: "incremental",
    [constants.NODE_PERFORMANCE_GC_WEAKCB]: "weakcb",
};

if (typeof gc !== "function") throw new Error("headlessAllocRun needs --expose-gc");

const seed = Number(process.argv[2] ?? 1337);
const game = await createHeadlessRuntime({ seed });
// Keeps the run in the expensive "playing" branch: a wrecked car would end in the cheap game-over screen.
const stepAlive = (count) => {
    for (let i = 0; i < count; i += 1) {
        if (game.state.player.health < 60) game.state.player.health = 100;
        game.step(1);
    }
};
stepAlive(120); // warm up caches and pools

// performance.now is faked inside the runtime; GC entries carry real timestamps.
const realNow = () => Object.getPrototypeOf(performance).now.call(performance);
const gcEntries = [];
const observer = new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) gcEntries.push({ time: entry.startTime, kind: GC_KINDS[entry.detail?.kind ?? entry.kind] ?? "other" });
});
observer.observe({ entryTypes: ["gc"] });

// Each window starts right after a full gc(): with a 64 MB young generation no minor GC should run
// inside a window, so heapUsed growth equals the bytes allocated.
const windows = [];
let bytes = 0;
for (let chunk = 0; chunk < WINDOWS; chunk += 1) {
    gc();
    const start = realNow();
    const before = process.memoryUsage().heapUsed;
    stepAlive(WINDOW_STEPS);
    bytes += process.memoryUsage().heapUsed - before;
    windows.push([start, realNow()]);
}
await new Promise((resolve) => setTimeout(resolve, 20));
observer.disconnect();

const inside = gcEntries.filter(({ time }) => windows.some(([start, end]) => time >= start && time <= end));
const gcKinds = {};
for (const { kind } of inside) gcKinds[kind] = (gcKinds[kind] ?? 0) + 1;
process.stdout.write(JSON.stringify({
    kb: bytes / 1024,
    steps: WINDOWS * WINDOW_STEPS,
    collections: inside.length,
    gcKinds,
    screen: game.state.screen,
}));
game.dispose();
