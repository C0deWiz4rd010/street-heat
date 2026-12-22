import { DEFAULT_SEED } from "./rng.js";

export const BENCH_SCENES = ["menu", "core", "docks", "oldtown"];
export const BENCH_MODES = ["poses", "flight"];
export const SCENARIO_NAMES = ["boxin"];
// The quality tiers of render/quality.js (Phase 3); "auto" is a settings choice, not a measurable tier.
const BENCH_TIERS = ["high", "low", "mobile"];

/**
 * Developer URL switches. Nothing here is saved:
 * ?seed=<n>  seeded Math.random      ?bench=<menu|core|docks|oldtown>&mode=<poses|flight>
 * ?tier=<high|low|mobile>    ?dynres=0      ?audiotest (master volume 0, audio keeps running)
 * ?models=0  no Blender models, the game's own box shapes (to compare)
 * ?scenario=boxin  a prepared scene (core/scenario.js), seeded like a bench, never saved
 * ?simdt=<hz|mix>  DEV only: every frame advances a fixed 1/hz s (10..1000), or alternates 1/144 and 1/60
 *                  ("mix"), instead of the clock delta, to see the step histogram of another refresh rate
 */
export function readUrlOverrides(search = "") {
    const params = new URLSearchParams(search);
    const benchRaw = params.has("bench") ? (params.get("bench") || "core") : null;
    const bench = benchRaw ? (BENCH_SCENES.includes(benchRaw) ? benchRaw : "core") : null;
    const mode = BENCH_MODES.includes(params.get("mode")) ? params.get("mode") : "poses";
    const seedRaw = params.get("seed");
    const seedValue = seedRaw !== null && seedRaw !== "" && Number.isFinite(Number(seedRaw)) ? Number(seedRaw) >>> 0 : null;
    const scenario = SCENARIO_NAMES.includes(params.get("scenario")) ? params.get("scenario") : null;
    const seed = seedValue ?? (bench || scenario ? DEFAULT_SEED : null);
    const tierRaw = params.get("tier");
    const simRaw = params.get("simdt");
    const simHz = Number(simRaw);
    const simdt = simRaw === "mix" ? "mix" : simRaw && Number.isFinite(simHz) && simHz >= 10 && simHz <= 1000 ? simHz : null;
    return {
        seed,
        scenario,
        bench,
        benchMode: bench ? mode : null,
        tier: BENCH_TIERS.includes(tierRaw) ? tierRaw : null,
        tierRequested: tierRaw,
        dynres: params.get("dynres") === "0" ? false : null,
        audiotest: params.has("audiotest"),
        models: params.get("models") !== "0",
        simdt,
    };
}

/**
 * Frame dt source for ?simdt: returns a function giving the next frame's dt (fixed 1/hz, or 1/144 and 1/60
 * alternating for "mix"), or null without the switch.
 */
export function createSimDt(simdt) {
    if (simdt === "mix") {
        let frame = 0;
        return () => (frame++ % 2 === 0 ? 1 / 144 : 1 / 60);
    }
    if (typeof simdt === "number") return () => 1 / simdt;
    return null;
}
