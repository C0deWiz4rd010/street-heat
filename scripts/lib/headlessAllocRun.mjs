/**
 * Child process for the allocation baseline: `node --expose-gc --max-semi-space-size=128
 * --min-semi-space-size=128 --no-concurrent-recompilation headlessAllocRun.mjs <seed> [scenario]` prints {kb, steps, collections, gcKinds, screen, ...}.
 * Scenarios: "drive" (default: the scripted drive as it comes) and "steady" (Phase 3 steady state: heat 5,
 * the cop count fixed once the cops are out, police/pickup/event spawns frozen) and "spawns" (Phase 5: heat 5
 * with everything running; in every window the heat drops to 2 for a while, so cops drive off and new ones come).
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
const scenario = process.argv[3] ?? "drive";
const steady = scenario === "steady";
const spawning = scenario === "spawns";
// "spawns": the share of a window spent at heat 2 (surplus cops leave) before heat 5 calls them back.
const LOW_HEAT_STEPS = 240;
const game = await createHeadlessRuntime({ seed });
// A measuring run must not end in an arrest (the scripted car is often held by cops).
game.runtime.setBustEnabled(false);
// Keeps the run in the expensive "playing" branch: a wrecked car would end in the cheap game-over screen.
// The steady scenario also pins heat 5 every step (the wanted level would otherwise decay or rise).
const police = () => game.runtime.entities.police;
let newestId = null;
let spawned = 0;
const stepAlive = (count) => {
    for (let i = 0; i < count; i += 1) {
        if (game.state.player.health < 60) game.state.player.health = 100;
        const heat = spawning && i < LOW_HEAT_STEPS ? 2 : 5;
        if ((steady || spawning) && game.state.wanted.level !== heat) game.runtime.setHeat(heat);
        game.step(1);
        // A new cop is appended at the end (at most one per step).
        const newest = police().length > 0 ? police()[police().length - 1].id : null;
        if (newest !== null && newest !== newestId) spawned += 1;
        newestId = newest;
    }
};
if (steady) {
    game.runtime.setHeat(5);
    stepAlive(600); // the cops of heat 5 drive in
    game.runtime.setSpawnsFrozen(true);
    stepAlive(600); // warm up caches, pools and the LOD geometry of every car on screen
} else if (spawning) {
    stepAlive(600);
    stepAlive(600); // one full leave-and-return cycle fills the car pool
} else {
    stepAlive(120); // warm up caches and pools
}
const copsBefore = game.runtime.entities.police.length;

// performance.now is faked inside the runtime; GC entries carry real timestamps.
const realNow = () => Object.getPrototypeOf(performance).now.call(performance);
const gcEntries = [];
const observer = new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) gcEntries.push({ time: entry.startTime, kind: GC_KINDS[entry.detail?.kind ?? entry.kind] ?? "other" });
});
observer.observe({ entryTypes: ["gc"] });

// Each window starts right after a full gc(): with a 128 MB young generation no minor GC should run
// inside a window, so heapUsed growth equals the bytes allocated.
const windows = [];
let bytes = 0;
spawned = 0;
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
    scenario,
    spawned,
    cops: copsBefore,
    copsAfter: game.runtime.entities.police.length,
    heat: game.state.wanted.level,
}));
game.dispose();
