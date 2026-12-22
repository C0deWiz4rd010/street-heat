/** Deterministic randomness: mulberry32 and a seedable replacement for Math.random (benchmarks, headless tests). */

export const DEFAULT_SEED = 1337;

/** Small, fast 32-bit PRNG; returns a function yielding floats in [0, 1). */
export function mulberry32(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const nativeRandom = Math.random;
let activeSeed = null;

/** Replaces Math.random with a seeded mulberry32 stream. Returns a function that restores the native one. */
export function installSeededRandom(seed = DEFAULT_SEED) {
    activeSeed = seed >>> 0;
    Math.random = mulberry32(activeSeed);
    return restoreRandom;
}

export function restoreRandom() {
    Math.random = nativeRandom;
    activeSeed = null;
}

/**
 * The simulation's random draws; game code calls this instead of Math.random. It reads Math.random at call time,
 * so the seed (and a private stream around a build) applies and the draw order stays that of one shared stream.
 */
export function random() {
    return Math.random();
}

/** The seed currently driving Math.random, or null when the native generator is active. */
export function currentSeed() {
    return activeSeed;
}

/**
 * Runs `build` with Math.random on a private mulberry32(seed) stream and restores the caller's generator after.
 * three draws every object's uuid from Math.random: objects built here do not shift the game's (seeded) stream.
 */
export function withPrivateRandom(seed, build) {
    return withRandomSource(mulberry32(seed), build);
}

/**
 * Runs `build` with Math.random on `source` (a generator such as mulberry32(seed) that the caller keeps across
 * calls, so object uuids stay unique) and restores the caller's generator after.
 */
export function withRandomSource(source, build) {
    const outer = Math.random;
    Math.random = source;
    try {
        return build();
    } finally {
        Math.random = outer;
    }
}

/** Draws and drops `count` values of Math.random (keeps a seeded stream aligned with an older build). */
export function skipRandom(count) {
    for (let i = 0; i < count; i += 1) Math.random();
}
