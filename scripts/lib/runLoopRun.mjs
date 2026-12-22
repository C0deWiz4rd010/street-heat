/**
 * Child process for the Phase 6b acceptance: one seeded bot night on the real runtime that ends in the given way.
 *
 *   node scripts/lib/runLoopRun.mjs <dawn|bust|wrecked> [seed]
 *
 * prints {ending, result, steps, loot, secured, lost, banked, cash, hash}. A fresh process per run (three.js draws
 * object UUIDs from Math.random), so two runs of one seed must print the same.
 */
import { createFakeInput, weaveInput } from "../../src/core/fakeInput.js";
import { createHeadlessRuntime, fnv1a } from "./headlessRuntime.mjs";

const ending = process.argv[2] ?? "dawn";
const seed = Number(process.argv[3] ?? 1337);
// Ten minutes of simulated driving at most; every ending arrives far earlier.
const MAX_STEPS = 36000;

const game = await createHeadlessRuntime({ seed });
const { state, runtime } = game;
const input = createFakeInput({ throttle: true });
let steps = 0;
const tick = (active) => {
    game.step(1, active);
    steps += 1;
};

// Every bot earns something first: it takes the pickups lying around.
function collect() {
    for (let i = 0; i < 8 && runtime.entities.pickups.length; i += 1) {
        const pickup = runtime.entities.pickups[0];
        runtime.placePlayer(pickup.x, pickup.z, 0);
        tick(createFakeInput({ throttle: false }));
    }
}

collect();
if (ending === "dawn") {
    // Lies low on the boulevard for the last half minute (the clock is moved on; the running clock brings dawn).
    state.time.cycle = 1.9;
    runtime.placePlayer(0, 0, 0);
    const idle = createFakeInput({ throttle: false });
    while (state.running && steps < MAX_STEPS) tick(idle);
} else if (ending === "bust") {
    // Stops at heat 3 and waits for the police.
    runtime.setHeat(3);
    const idle = createFakeInput({ throttle: false });
    while (state.running && steps < MAX_STEPS) tick(idle);
} else {
    // Keeps the pedal down at heat 5 with a damaged car until it is scrap.
    runtime.setHeat(5);
    runtime.damagePlayer(70, "crash");
    while (state.running && steps < MAX_STEPS) {
        if (state.wanted.level < 5) runtime.setHeat(5);
        tick(weaveInput(input, steps));
    }
}

const run = state.run;
const result = {
    ending,
    result: run.result,
    screen: state.screen,
    steps,
    earned: state.stats.cashEarned,
    loot: run.loot,
    secured: run.secured,
    bonus: run.bonus,
    lost: run.lost,
    cash: state.cash,
};
process.stdout.write(JSON.stringify({ ...result, hash: fnv1a(JSON.stringify([result, game.snapshotState()])) }));
game.dispose();
