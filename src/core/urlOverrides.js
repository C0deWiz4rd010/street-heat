import { DEFAULT_SEED } from "./rng.js";

export const BENCH_SCENES = ["menu", "core", "docks"];
export const BENCH_MODES = ["poses", "flight"];
// Phase 0 still measures the old tiers; the new names map onto them until Phase 3 replaces the tiers.
const TIER_ALIASES = { low: "low", medium: "medium", high: "high", mobile: "low" };

/**
 * Developer URL switches. Nothing here is saved:
 * ?seed=<n>  seeded Math.random      ?bench=<menu|core|docks>&mode=<poses|flight>
 * ?tier=<low|medium|high|mobile>     ?dynres=0      ?audiotest (master volume 0, audio keeps running)
 */
export function readUrlOverrides(search = "") {
    const params = new URLSearchParams(search);
    const benchRaw = params.has("bench") ? (params.get("bench") || "core") : null;
    const bench = benchRaw ? (BENCH_SCENES.includes(benchRaw) ? benchRaw : "core") : null;
    const mode = BENCH_MODES.includes(params.get("mode")) ? params.get("mode") : "poses";
    const seedRaw = params.get("seed");
    const seedValue = seedRaw !== null && seedRaw !== "" && Number.isFinite(Number(seedRaw)) ? Number(seedRaw) >>> 0 : null;
    const seed = seedValue ?? (bench ? DEFAULT_SEED : null);
    const tierRaw = params.get("tier");
    return {
        seed,
        bench,
        benchMode: bench ? mode : null,
        tier: tierRaw && TIER_ALIASES[tierRaw] ? TIER_ALIASES[tierRaw] : null,
        tierRequested: tierRaw,
        dynres: params.get("dynres") === "0" ? false : null,
        audiotest: params.has("audiotest"),
    };
}
