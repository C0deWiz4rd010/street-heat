// `npm test`: runs scripts/logic-smoke.mjs as several processes at once, one share of the top-level suites each.
// Suites with wall-clock thresholds run afterwards in a process of their own, so load cannot distort them.
// At the end the runner checks that every top-level suite ran exactly once.
// One process with everything: `npm run test:serial`. Fewer or more processes: TEST_SHARDS=2 npm test.
import { spawn } from "node:child_process";
import { availableParallelism } from "node:os";
import { fileURLToPath } from "node:url";

const SUITE = fileURLToPath(new URL("./logic-smoke.mjs", import.meta.url));
const NODE_FLAGS = ["--expose-gc", "--max-semi-space-size=64", "--min-semi-space-size=64"];

const wanted = Number(process.env.TEST_SHARDS);
// Half the logical cores: some suites start child processes of their own.
const shardCount = wanted >= 1 ? Math.floor(wanted) : Math.max(1, Math.min(6, Math.floor(availableParallelism() / 2)));

function runShard(shard) {
    return new Promise((resolve) => {
        const child = spawn(process.execPath, [...NODE_FLAGS, SUITE], { env: { ...process.env, TEST_SHARD: shard } });
        let output = "";
        child.stdout.on("data", (chunk) => { output += chunk; });
        child.stderr.on("data", (chunk) => { output += chunk; });
        child.on("error", (error) => resolve({ shard, output: `${output}\n${error.stack}`, code: 1 }));
        child.on("close", (code) => resolve({ shard, output, code: code ?? 1 }));
    });
}

const count = (output, key) => Number(output.match(new RegExp(`^(?:ℹ|#) ${key} (\\d+)`, "m"))?.[1] ?? 0);

const started = performance.now();
const results = await Promise.all(Array.from({ length: shardCount }, (_, i) => runShard(`${i}/${shardCount}`)));
results.push(await runShard("timing"));

for (const { shard, output, code } of results) console.log(`\n=== shard ${shard} (exit ${code}) ===\n${output.trimEnd()}`);

const totals = Object.fromEntries(["tests", "pass", "fail", "cancelled", "skipped", "todo"]
    .map((key) => [key, results.reduce((sum, { output }) => sum + count(output, key), 0)]));
const shares = results.map(({ output }) => output.match(/\[shard\] suites (\d+) of (\d+)/));
const ran = shares.reduce((sum, match) => sum + Number(match?.[1] ?? 0), 0);
const complete = shares.every((match) => match && Number(match[2]) === ran);

console.log("\n=== total ===");
for (const [key, value] of Object.entries(totals)) console.log(`ℹ ${key} ${value}`);
console.log(`ℹ suites ${ran}${complete ? "" : " (INCOMPLETE: not every top-level suite ran exactly once)"}`);
console.log(`ℹ seconds ${((performance.now() - started) / 1000).toFixed(1)}`);
const failedShards = results.filter(({ code }) => code !== 0).map(({ shard }) => shard);
if (failedShards.length) console.log(`✖ failed shards: ${failedShards.join(", ")}`);
if (failedShards.length || totals.fail || !totals.tests || !complete) process.exitCode = 1;
