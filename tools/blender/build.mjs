// `npm run art`: builds the vehicle models with Blender (headless) into src/assets/models/ and records them in
// manifest.json. Options:
//   --only <model>  builds only the file that holds this model (the whole file) and its contact sheet
//   --sheet         also renders contact sheets into tools/blender/out/
//   --check         (`npm run art:check`) builds into a temp folder and compares byte for byte, writes nothing
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";
import { PILOTS, buildSpec } from "./spec.mjs";

export const BLENDER_VERSION = "4.5.10";
export const TOOL_DIR = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(TOOL_DIR, "../..");
export const MODEL_DIR = path.join(ROOT, "src/assets/models");
export const MANIFEST = path.join(TOOL_DIR, "manifest.json");
const DEFAULT_PATHS = {
    win32: "C:/Program Files/Blender Foundation/Blender 4.5/blender.exe",
    darwin: "/Applications/Blender.app/Contents/MacOS/Blender",
    linux: "/usr/bin/blender",
};

/** SHA-256 of a text file with LF line endings (Windows checkouts and CI agree), of a .blend as it is. */
export function hashInput(file) {
    const data = readFileSync(file);
    const content = file.endsWith(".blend") ? data : data.toString("utf8").replace(/\r\n/g, "\n");
    return createHash("sha256").update(content).digest("hex");
}

/** Every file that decides what the models look like, as repo-relative path -> hash. */
export function inputHashes() {
    const files = [];
    const walk = (dir) => {
        for (const entry of readdirSync(dir, { withFileTypes: true })) {
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) {
                if (entry.name !== "out" && entry.name !== "__pycache__") walk(full);
            } else if (/\.(py|mjs|blend)$/.test(entry.name)) files.push(full);
        }
    };
    walk(TOOL_DIR);
    const relative = files.map((file) => [path.relative(ROOT, file).split(path.sep).join("/"), file]);
    relative.sort(([a], [b]) => (a < b ? -1 : 1));
    return Object.fromEntries(relative.map(([name, file]) => [name, hashInput(file)]));
}

export function specHash(spec = buildSpec()) {
    return createHash("sha256").update(JSON.stringify(spec)).digest("hex");
}

function fail(message) {
    console.error(`art: ${message}`);
    process.exit(1);
}

function findBlender() {
    const blender = process.env.BLENDER || DEFAULT_PATHS[process.platform] || "blender";
    let version;
    try {
        version = execFileSync(blender, ["--version"], { encoding: "utf8" }).match(/Blender (\d+\.\d+\.\d+)/)?.[1];
    } catch {
        fail(`Blender nicht gefunden (${blender}). Pfad über die Umgebungsvariable BLENDER setzen.`);
    }
    if (version !== BLENDER_VERSION) fail(`Blender ${BLENDER_VERSION} erwartet, gefunden: ${version ?? "unbekannt"} (${blender}).`);
    return blender;
}

function parseArgs(argv) {
    const args = { only: null, sheet: false, check: false };
    for (let i = 0; i < argv.length; i += 1) {
        if (argv[i] === "--only") args.only = argv[++i] ?? fail("--only needs a model name");
        else if (argv[i] === "--sheet") args.sheet = true;
        else if (argv[i] === "--check") args.check = true;
        else fail(`unknown argument ${argv[i]}`);
    }
    return args;
}

/** The files to build: all of them, or the one that holds `only` (a shape name; wheels live in traffic.glb). */
export function filesFor(spec, only) {
    if (!only) return ["cars", "traffic"];
    // Several names at once build every file one of them is in (contact sheets of a batch).
    if (only.includes(",")) return [...new Set(only.split(",").flatMap((name) => filesFor(spec, name)))].sort();
    // The line-ups of all player cars and of the traffic (sheets of their own).
    if (only === "lineup") return ["cars"];
    if (only === "lineup-traffic" || only === "lineup-police") return ["traffic"];
    // Sheet variants of a shape that carries other parts.
    if (only === "newsVan" || only === "taxi" || only === "cruiser") return ["traffic"];
    const pilots = spec.shapes.filter((entry) => PILOTS.includes(entry.name));
    const shape = pilots.find((entry) => entry.name === only);
    if (shape) return [shape.file];
    // Lamps are written next to their body; wheels and beacons live in traffic.glb.
    const lamps = pilots.find((entry) => only.startsWith("lights-") && only.endsWith(`-${entry.name}`));
    if (lamps) return [lamps.file];
    if (/^(tire|rim|beacons)-/.test(only)) return ["traffic"];
    // Sheets of the attachment groups and of the fully upgraded player cars.
    if (only.startsWith("parts-") || only.startsWith("upgraded")) return ["cars", "traffic"];
    fail(`unknown model "${only}" (built so far: ${PILOTS.join(", ")}, tire-*, rim-*, beacons-*, lights-*)`);
}

async function main() {
    const args = parseArgs(process.argv.slice(2));
    const blender = findBlender();
    const spec = buildSpec();
    const files = filesFor(spec, args.only);
    const temp = mkdtempSync(path.join(tmpdir(), "street-heat-art-"));
    try {
        const out = args.check ? temp : MODEL_DIR;
        mkdirSync(out, { recursive: true });
        const specFile = path.join(temp, "spec.json");
        writeFileSync(specFile, JSON.stringify({ ...spec, pilots: PILOTS }));
        const report = path.join(temp, "report.json");
        const script = ["--spec", specFile, "--out", out, "--files", files.join(","), "--report", report];
        if (args.sheet && !args.check) {
            const { writeSheetData } = await import("./lib/sheetData.mjs");
            const sheetData = path.join(temp, "sheet.json");
            await writeSheetData(sheetData);
            const sheetDir = path.join(TOOL_DIR, "out");
            mkdirSync(sheetDir, { recursive: true });
            script.push("--sheet", sheetDir, "--sheet-data", sheetData);
            if (args.only) script.push("--only", args.only);
        }
        const run = spawnSync(blender, [
            "--background", "--factory-startup", "--python-exit-code", "1", "--python", path.join(TOOL_DIR, "lib/main.py"), "--", ...script,
        ], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
        const output = `${run.stdout}\n${run.stderr}`;
        for (const line of output.split(/\r?\n/)) if (line.startsWith("[art]")) console.log(line);
        if (run.status !== 0) {
            console.error(output.slice(-4000));
            fail("Blender-Lauf fehlgeschlagen (siehe Ausgabe oben).");
        }
        const { triangles } = JSON.parse(readFileSync(report, "utf8"));
        const outputs = {};
        for (const file of files) {
            const data = readFileSync(path.join(out, `${file}.glb`));
            outputs[`${file}.glb`] = {
                sha256: createHash("sha256").update(data).digest("hex"),
                bytes: data.length,
                gzip: gzipSync(data, { level: 9 }).length,
                inputs: inputHashes(),
                spec: specHash(spec),
                triangles: triangles[file],
            };
        }
        const previous = existsSync(MANIFEST) ? JSON.parse(readFileSync(MANIFEST, "utf8")) : { outputs: {} };
        if (args.check) {
            let differs = false;
            for (const file of files) {
                const name = `${file}.glb`;
                const committed = path.join(MODEL_DIR, name);
                const same = existsSync(committed) && readFileSync(committed).equals(readFileSync(path.join(out, name)));
                const recorded = JSON.stringify(previous.outputs[name]) === JSON.stringify(outputs[name]);
                console.log(`art:check ${name}: ${same ? "byte-identical" : "DIFFERS"}, manifest ${recorded ? "current" : "STALE"}`);
                differs ||= !same || !recorded;
            }
            if (differs) fail("Modelle oder Manifest sind veraltet: npm run art ausführen.");
        } else {
            const merged = { ...previous.outputs, ...outputs };
            const manifest = { blender: BLENDER_VERSION, outputs: Object.fromEntries(Object.keys(merged).sort().map((key) => [key, merged[key]])) };
            writeFileSync(MANIFEST, `${JSON.stringify(manifest, null, 2)}\n`);
            for (const file of files) {
                const { bytes, gzip } = outputs[`${file}.glb`];
                console.log(`art: ${file}.glb ${bytes} bytes, ${gzip} gzipped`);
            }
        }
    } finally {
        rmSync(temp, { recursive: true, force: true });
    }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
