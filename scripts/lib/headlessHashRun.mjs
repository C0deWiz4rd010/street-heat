/**
 * Child process for the determinism test: `node headlessHashRun.mjs <seed> <steps>` prints {hash, snapshot}.
 * A fresh process is needed because three.js draws object UUIDs from Math.random, so warm geometry
 * caches in a long-lived process shift the random stream (a fresh browser page behaves like a fresh process).
 */
import { createHeadlessRuntime } from "./headlessRuntime.mjs";

const seed = Number(process.argv[2] ?? 1337);
const steps = Number(process.argv[3] ?? 600);
const game = await createHeadlessRuntime({ seed });
game.step(steps);
process.stdout.write(JSON.stringify({ hash: game.stateHash(), snapshot: game.snapshotState() }));
game.dispose();
