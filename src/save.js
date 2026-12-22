import { normalizeLook } from "./data/looks.js";
import { ACHIEVEMENTS, CONTRACTS, DISTRICTS } from "./config.js";
import { SETTINGS_VERSION } from "./settings.js";

/**
 * Save v5 (Phase 4b): a new storage key and a complete schema for all later phases. Nothing is imported from
 * the v4 profile ("neon-pursuit-profile-v2") or the old best-score key; they are only removed. Ghosts and the
 * daily leaderboard live under their own keys, never inside the profile.
 */
export const SAVE_VERSION = 5;
export const PROFILE_KEY = "streetheat.v5.profile";
export const GHOST_PREFIX = "streetheat.v5.ghost.";
export const DAILY_KEY = "streetheat.v5.daily";
const LEGACY_KEYS = ["neon-pursuit-profile-v2", "neon-pursuit-best"];

/** Medal ranks per mode and key: 0 none, 1 bronze, 2 silver, 3 gold. */
export const MEDAL_MAX = 3;
const DAILY_ENTRIES = 10;
// Ghost samples are x, z, rotation triplets (Phase 10 records them at 20 Hz).
const GHOST_STRIDE = 3;

const LIFETIME_KEYS = ["missions", "pickups", "props", "events", "closeCalls"];
const ACHIEVEMENT_IDS = new Set(ACHIEVEMENTS.map((achievement) => achievement.id));
const CONTRACT_IDS = new Set(CONTRACTS.map((contract) => contract.id));
const DISTRICT_IDS = DISTRICTS.map((district) => district.id);
// Stable tag ids from world/anchors.js: `${district}-${n}`. Ids of the old map (park-1, ...) are dropped.
const TAG_ID = new RegExp(`^(${DISTRICT_IDS.join("|")})-\\d+$`);

const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
/** A finite number >= 0, else 0 (NaN, Infinity, strings and null all fall back). */
const count = (value) => (typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0);
const level = (value, max) => Math.min(max, Math.floor(count(value)));
/** Unique strings of a list, optionally only those `keep` accepts. */
function stringList(value, keep = () => true) {
    if (!Array.isArray(value)) return [];
    return [...new Set(value.filter((entry) => typeof entry === "string" && entry.length > 0 && keep(entry)))];
}

function storage() {
    try {
        return window.localStorage ?? null;
    } catch {
        return null;
    }
}

function readJson(key) {
    try {
        const raw = storage()?.getItem(key);
        return raw ? JSON.parse(raw) : null;
    } catch {
        return null;
    }
}

function writeJson(key, value) {
    try {
        storage()?.setItem(key, JSON.stringify(value));
    } catch {
        // Saving is a convenience layer; gameplay continues when storage is blocked or full.
    }
}

function removeKeys(keys) {
    try {
        const store = storage();
        for (const key of keys) store?.removeItem(key);
    } catch {
        // Nothing to recover here.
    }
}

/** Zero levels for every upgrade id. */
export function emptyUpgrades(upgrades) {
    return Object.fromEntries(Object.keys(upgrades).map((id) => [id, 0]));
}

function emptyReputation() {
    return Object.fromEntries(DISTRICT_IDS.map((id) => [id, 0]));
}

function emptyLifetime() {
    return Object.fromEntries(LIFETIME_KEYS.map((key) => [key, 0]));
}

export function createDefaultProfile(carModels, upgrades) {
    const firstCar = carModels[0]?.id ?? "comet";
    return {
        version: SAVE_VERSION,
        cash: 0,
        bestScore: 0,
        unlockedCars: [firstCar],
        selectedCarId: firstCar,
        // Car Mastery: every car keeps its own upgrade levels and look.
        upgrades: Object.fromEntries(carModels.map((car) => [car.id, emptyUpgrades(upgrades)])),
        looks: Object.fromEntries(carModels.map((car) => [car.id, normalizeLook()])),
        unlocks: [],
        rep: emptyReputation(),
        districtUnlocks: { jobs: [], hideouts: [] },
        medals: {},
        tags: [],
        contract: null,
        achievements: [],
        lifetime: emptyLifetime(),
        settingsVersion: SETTINGS_VERSION,
    };
}

/** Per-car upgrade levels: known cars only, each level an integer in 0..max. */
function sanitizeCarUpgrades(raw, carModels, upgrades) {
    const source = isObject(raw) ? raw : {};
    return Object.fromEntries(carModels.map((car) => {
        const levels = isObject(source[car.id]) ? source[car.id] : {};
        return [car.id, Object.fromEntries(Object.keys(upgrades).map((id) => [id, level(levels[id], upgrades[id].max)]))];
    }));
}

function sanitizeLooks(raw, carModels) {
    const source = isObject(raw) ? raw : {};
    return Object.fromEntries(carModels.map((car) => [car.id, normalizeLook(isObject(source[car.id]) ? source[car.id] : undefined)]));
}

/** {[modeId]: {[key]: rank}} with ranks 1..MEDAL_MAX; empty modes and rank 0 are dropped. */
function sanitizeMedals(raw) {
    const out = {};
    if (!isObject(raw)) return out;
    for (const [modeId, entries] of Object.entries(raw)) {
        if (!isObject(entries)) continue;
        const ranks = {};
        for (const [key, rank] of Object.entries(entries)) {
            const value = level(rank, MEDAL_MAX);
            if (value > 0) ranks[key] = value;
        }
        if (Object.keys(ranks).length > 0) out[modeId] = ranks;
    }
    return out;
}

function sanitizeContract(raw) {
    if (!isObject(raw) || !CONTRACT_IDS.has(raw.id)) return null;
    return { id: raw.id, progress: count(raw.progress), claimed: raw.claimed === true };
}

/**
 * Turns any parsed value into a valid v5 profile: unknown fields are dropped, every known field is filled from
 * the default when it is missing, of the wrong type, NaN/Infinity or negative (BUG-SAVE1).
 */
export function sanitizeProfile(raw, carModels, upgrades) {
    const fallback = createDefaultProfile(carModels, upgrades);
    const parsed = isObject(raw) ? raw : {};
    const knownCars = new Set(carModels.map((car) => car.id));
    const unlocked = stringList(parsed.unlockedCars, (id) => knownCars.has(id));
    const unlockedCars = unlocked.length > 0 ? unlocked : fallback.unlockedCars;
    const rep = isObject(parsed.rep) ? parsed.rep : {};
    const districtUnlocks = isObject(parsed.districtUnlocks) ? parsed.districtUnlocks : {};
    const lifetime = isObject(parsed.lifetime) ? parsed.lifetime : {};
    return {
        version: SAVE_VERSION,
        cash: Math.round(count(parsed.cash)),
        bestScore: Math.round(count(parsed.bestScore)),
        unlockedCars,
        selectedCarId: unlockedCars.includes(parsed.selectedCarId) ? parsed.selectedCarId : unlockedCars[0],
        upgrades: sanitizeCarUpgrades(parsed.upgrades, carModels, upgrades),
        looks: sanitizeLooks(parsed.looks, carModels),
        unlocks: stringList(parsed.unlocks),
        rep: Object.fromEntries(DISTRICT_IDS.map((id) => [id, count(rep[id])])),
        districtUnlocks: { jobs: stringList(districtUnlocks.jobs), hideouts: stringList(districtUnlocks.hideouts) },
        medals: sanitizeMedals(parsed.medals),
        tags: stringList(parsed.tags, (id) => TAG_ID.test(id)),
        contract: sanitizeContract(parsed.contract),
        achievements: stringList(parsed.achievements, (id) => ACHIEVEMENT_IDS.has(id)),
        lifetime: Object.fromEntries(LIFETIME_KEYS.map((key) => [key, count(lifetime[key])])),
        settingsVersion: Number.isInteger(parsed.settingsVersion) && parsed.settingsVersion >= 0 ? parsed.settingsVersion : SETTINGS_VERSION,
    };
}

/** Loads the v5 profile. Without one, old v4 keys are removed (no import) and a fresh profile is returned. */
export function loadProfile(carModels, upgrades) {
    const raw = readJson(PROFILE_KEY);
    if (raw === null) removeKeys(LEGACY_KEYS);
    return sanitizeProfile(raw, carModels, upgrades);
}

export function saveProfile(profile) {
    writeJson(PROFILE_KEY, profile);
}

/** Wipes the profile (and any leftover v4 keys). Ghosts and the daily leaderboard are records and stay. */
export function clearProfile() {
    removeKeys([PROFILE_KEY, ...LEGACY_KEYS]);
}

/** Storage key of a track's ghost; the track id is reduced to [a-z0-9_-]. */
export function ghostKey(track) {
    return `${GHOST_PREFIX}${String(track).toLowerCase().replace(/[^a-z0-9_-]/g, "")}`;
}

/** Stores a ghost run: `samples` holds x, z, rotation triplets (array or Float32Array). */
export function saveGhost(track, { time, carId, samples }) {
    writeJson(ghostKey(track), { version: SAVE_VERSION, time: count(time), carId: String(carId ?? ""), samples: Array.from(samples ?? [], (v) => (Number.isFinite(v) ? v : 0)) });
}

/** A stored ghost as {time, carId, samples: Float32Array}, or null when missing or unusable. */
export function loadGhost(track) {
    const raw = readJson(ghostKey(track));
    if (!isObject(raw) || !Array.isArray(raw.samples) || raw.samples.length === 0 || raw.samples.length % GHOST_STRIDE !== 0) return null;
    if (!raw.samples.every((v) => typeof v === "number" && Number.isFinite(v))) return null;
    return { time: count(raw.time), carId: typeof raw.carId === "string" ? raw.carId : "", samples: Float32Array.from(raw.samples) };
}

/** The daily leaderboard {date, entries: [{score, carId}]}: best first, at most DAILY_ENTRIES. */
export function loadDaily() {
    const raw = readJson(DAILY_KEY);
    const date = isObject(raw) && typeof raw.date === "string" ? raw.date : "";
    const entries = isObject(raw) && Array.isArray(raw.entries) ? raw.entries : [];
    return {
        date,
        entries: entries
            .filter(isObject)
            .map((entry) => ({ score: Math.round(count(entry.score)), carId: typeof entry.carId === "string" ? entry.carId : "" }))
            .sort((a, b) => b.score - a.score)
            .slice(0, DAILY_ENTRIES),
    };
}

/** Adds a run to the board of `date`; a new date starts a fresh board. Returns the stored board. */
export function recordDaily(date, score, carId) {
    const board = loadDaily();
    const entries = board.date === date ? board.entries : [];
    entries.push({ score: Math.round(count(score)), carId: String(carId ?? "") });
    entries.sort((a, b) => b.score - a.score);
    const next = { date: String(date), entries: entries.slice(0, DAILY_ENTRIES) };
    writeJson(DAILY_KEY, next);
    return next;
}
