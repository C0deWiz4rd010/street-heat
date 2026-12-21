/**
 * Child process for seed-dependent runs:
 * - `node headlessHashRun.mjs <seed> <steps>` prints {hash, snapshot} (determinism test);
 * - `node headlessHashRun.mjs <seed> <steps> weave` prints the weave drive's metrics (wall acceptance test).
 * A fresh process is needed because three.js draws object UUIDs from Math.random, so warm geometry
 * caches in a long-lived process shift the random stream (a fresh browser page behaves like a fresh process).
 */
import { createHeadlessRuntime } from "./headlessRuntime.mjs";

const seed = Number(process.argv[2] ?? 1337);
const steps = Number(process.argv[3] ?? 600);
const mode = process.argv[4] ?? "hash";
const game = await createHeadlessRuntime({ seed });

if (mode === "weave") {
    // Full-throttle scripted weave: distance over the last two thirds and the longest run below 1 m/s.
    const player = game.state.player;
    const from = Math.floor(steps / 3);
    let distance = 0;
    let slowRun = 0;
    let longestSlow = 0;
    for (let i = 0; i < steps; i += 1) {
        const { x, z } = player;
        game.step(1);
        if (i >= from) distance += Math.hypot(player.x - x, player.z - z);
        slowRun = player.speedMag < 1 ? slowRun + 1 : 0;
        longestSlow = Math.max(longestSlow, slowRun);
    }
    process.stdout.write(JSON.stringify({
        screen: game.state.screen,
        lastChanceUsed: player.lastChanceUsed,
        health: player.health,
        distance,
        longestSlowSeconds: longestSlow / 60,
    }));
} else {
    game.step(steps);
    process.stdout.write(JSON.stringify({ hash: game.stateHash(), snapshot: game.snapshotState() }));
}
game.dispose();
