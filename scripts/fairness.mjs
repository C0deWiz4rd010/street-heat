/**
 * Balancing tool: a bot follows the streets at about 15 m/s and never hides or repairs. Per heat level it reports
 * how long it survives (mode "hold": the heat is kept up) and whether it shakes the police off (mode "escape"),
 * with the damage taken near cops and otherwise.
 *
 *   node scripts/fairness.mjs <repoRoot> <seed> [--clean]
 *
 * Prints one JSON array. About 10 s per seed, so run several seeds in parallel. `repoRoot` may be another copy
 * of the sources (before/after comparison). `--clean` takes the civilian traffic off the road, which leaves the
 * police pressure (the bot crashes a lot).
 */
import path from "node:path";
import { pathToFileURL } from "node:url";

const RUN_SECONDS = 180;
// The heat is set after this many steps (the bot is rolling by then); times count from here.
const WARMUP_STEPS = 300;
const HEAT_LEVELS = { hold: [1, 2, 3, 4, 5], escape: [1, 2, 3, 4] };

const args = process.argv.slice(2);
const clean = args.includes("--clean");
const [rootArg = ".", seedArg = "1337"] = args.filter((arg) => !arg.startsWith("--"));
const root = path.resolve(rootArg);
const seed = Number(seedArg);
const load = (file) => import(pathToFileURL(path.join(root, file)).href);

const { createHeadlessRuntime } = await load("scripts/lib/headlessRuntime.mjs");
const { buildRoadGraph } = await load("src/ai/police.js");
const { mulberry32 } = await load("src/core/rng.js");

const game = await createHeadlessRuntime({ seed });
const { runtime, state, input } = game;
const player = state.player;
const graph = buildRoadGraph(game.world.city);

const wrapAngle = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle));
const distanceToPlayer = (spot) => Math.hypot(spot.x - player.x, spot.z - player.z);

/** Which sign of input.steer turns the car towards a larger rotation. */
function probeSteerSign() {
    input.keys.w = true;
    input.steer = 0;
    game.step(60, input);
    const before = player.rotation;
    input.steer = 0.5;
    game.step(20, input);
    return Math.sign(wrapAngle(player.rotation - before)) || 1;
}

/** Route along the road graph: the next node is a random neighbour, never straight back if avoidable. */
function createRoute(random) {
    let node = graph.nodes.reduce((best, entry) => (distanceToPlayer(entry) < distanceToPlayer(best) ? entry : best));
    let previous = null;
    return function target() {
        if (distanceToPlayer(node) < 9) {
            const inside = node.links.filter((next) => next !== previous && Math.abs(next.x) < 290 && Math.abs(next.z) < 290);
            const choices = inside.length ? inside : node.links;
            previous = node;
            node = choices[Math.floor(random() * choices.length)];
        }
        return node;
    };
}

/** Steers towards the node, brakes before turns and reverses when stuck. */
function createBot(steerSign) {
    let reverseSteps = 0;
    let stuckSteps = 0;
    return function drive(node) {
        const error = wrapAngle(Math.atan2(node.x - player.x, node.z - player.z) - player.rotation);
        const speed = Math.hypot(player.vx, player.vz);
        stuckSteps = speed < 1.5 ? stuckSteps + 1 : 0;
        if (stuckSteps > 50) {
            reverseSteps = 50;
            stuckSteps = 0;
        }
        const reversing = reverseSteps > 0;
        const slow = (Math.abs(error) > 0.5 && speed > 9) || (distanceToPlayer(node) < 22 && speed > 14);
        input.keys.w = !reversing && !slow;
        input.keys.s = reversing || slow;
        input.steer = Math.max(-1, Math.min(1, error * 2.2)) * steerSign * (reversing ? -1 : 1);
        if (reversing) reverseSteps -= 1;
        return speed;
    };
}

/** One step of the game; adds the damage taken to `result.cop` (a cop is close) or `result.other`. */
function stepAndCountDamage(result) {
    const health = player.health;
    game.step(1, input);
    const lost = health - player.health;
    if (lost <= 0) return;
    const copNear = runtime.entities.police.some((cop) => distanceToPlayer(cop) < 5.5);
    result[copNear ? "cop" : "other"] += lost;
}

/** How the run ended after this step, or null while it goes on. */
function ending(mode, step) {
    if (player.health <= 0 || state.screen !== "playing") return state.run?.result ?? "wrecked";
    if (mode === "escape" && step > WARMUP_STEPS + 30 && state.wanted.level === 0) return "escaped";
    return null;
}

function measure(mode, heat, steerSign) {
    runtime.reset();
    runtime.startRun();
    const target = createRoute(mulberry32(seed * 100 + heat));
    const drive = createBot(steerSign);
    const result = { mode, heat, t: RUN_SECONDS, end: "alive", cop: 0, other: 0, speed: 0 };
    let step = 0;
    for (; step < RUN_SECONDS * 60; step += 1) {
        if (step === WARMUP_STEPS || (mode === "hold" && step > WARMUP_STEPS && state.wanted.level < heat)) runtime.setHeat(heat);
        result.speed += drive(target());
        if (clean) runtime.entities.traffic.length = 0;
        stepAndCountDamage(result);
        const end = ending(mode, step);
        if (end) {
            result.end = end;
            break;
        }
    }
    result.t = Math.round((step - WARMUP_STEPS) / 60);
    result.speed = Number((result.speed / (step + 1)).toFixed(1));
    result.cop = Math.trunc(result.cop);
    result.other = Math.trunc(result.other);
    return result;
}

runtime.startRun();
const steerSign = probeSteerSign();
const rows = [];
for (const [mode, heats] of Object.entries(HEAT_LEVELS)) {
    for (const heat of heats) rows.push(measure(mode, heat, steerSign));
}
console.log(JSON.stringify(rows));
