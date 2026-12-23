// Compares the test names in scripts/logic-smoke.mjs with a commit, so that no test vanishes unnoticed.
// Usage: node docs/restplan/werkzeuge/testnamen.mjs [commit = HEAD]. Exits with 1 if a test was removed or renamed.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const FILE = "scripts/logic-smoke.mjs";
const commit = process.argv[2] ?? "HEAD";
const names = (text) => new Set([...text.matchAll(/^\s*it\((["'`])(.*?)\1,/gm)].map((match) => match[2]));

const root = execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" }).trim();
const before = names(execFileSync("git", ["show", `${commit}:${FILE}`], { cwd: root, encoding: "utf8", maxBuffer: 1 << 26 }));
const after = names(readFileSync(`${root}/${FILE}`, "utf8"));
const removed = [...before].filter((name) => !after.has(name));
const added = [...after].filter((name) => !before.has(name));

console.log(`${commit}: ${before.size} names, working tree: ${after.size}`);
console.log(`\nREMOVED (${removed.length})\n${removed.join("\n")}`);
console.log(`\nADDED (${added.length})\n${added.join("\n")}`);
process.exitCode = removed.length ? 1 : 0;
