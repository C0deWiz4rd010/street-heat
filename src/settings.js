import { DEFAULT_BINDINGS, normalizeBindings } from "./bindings.js";
import { QUALITY_CHOICES } from "./render/quality.js";

const SETTINGS_KEY = "street-heat-settings";
/**
 * Format version of the stored settings (Save v5). 1 = everything before Save v5 (no field). A stored value below
 * the current one runs the migrations in normalizeSettings once and is written back.
 */
export const SETTINGS_VERSION = 2;

export const SETTINGS_DEFAULTS = {
    master: 0.8,
    music: 0.7,
    sfx: 0.9,
    // "auto" picks high/low/mobile per device (render/quality.js); the old "medium" migrates to it.
    quality: "auto",
    cameraMode: "normal",
    // Camera orientation: "chase" follows the travel direction, "north" keeps north up like the minimap.
    camera: "chase",
    // Minimap orientation: "auto" follows `camera` (chase: driving direction up), "north" keeps north up.
    minimap: "auto",
    shake: 1,
    // "HUD-Größe" in percent (styles.css --hud-scale).
    hudScale: 100,
    reducedMotion: false,
    // "Bildrate begrenzen": 30 FPS cap; the default is on for touch phones and tablets (see normalizeSettings).
    frameCap: false,
    muted: false,
    onboardingDone: false,
    bindings: { ...DEFAULT_BINDINGS },
    settingsVersion: SETTINGS_VERSION,
};

// Saved values from before the Phase 3 tiers.
const LEGACY_QUALITY = { medium: "auto" };
const CAMERA_MODES = ["near", "normal", "far"];
export const CAMERA_VIEWS = ["chase", "north"];
export const MINIMAP_ORIENTATIONS = ["auto", "north"];
export const HUD_SCALES = [90, 100, 115];
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const number = (value, fallback, min, max) => (Number.isFinite(Number(value)) && value !== null && value !== "" ? clamp(Number(value), min, max) : fallback);

/** The stored format version: a missing or broken field counts as 1 (before Save v5). */
export function storedSettingsVersion(raw) {
    const version = raw?.settingsVersion;
    return Number.isInteger(version) && version >= 1 ? version : 1;
}

function normalizeQuality(value, fallback) {
    const migrated = LEGACY_QUALITY[value] ?? value;
    return QUALITY_CHOICES.includes(migrated) ? migrated : fallback;
}

/**
 * Validates untrusted stored values; anything unusable falls back to the default.
 * `touchDevice` turns the frame cap on by default.
 */
export function normalizeSettings(raw = {}, prefersReducedMotion = false, touchDevice = false) {
    const defaults = { ...SETTINGS_DEFAULTS, reducedMotion: prefersReducedMotion, frameCap: touchDevice };
    return {
        master: number(raw.master, defaults.master, 0, 1),
        music: number(raw.music, defaults.music, 0, 1),
        sfx: number(raw.sfx, defaults.sfx, 0, 1),
        quality: normalizeQuality(raw.quality, defaults.quality),
        cameraMode: CAMERA_MODES.includes(raw.cameraMode) ? raw.cameraMode : defaults.cameraMode,
        camera: CAMERA_VIEWS.includes(raw.camera) ? raw.camera : defaults.camera,
        minimap: MINIMAP_ORIENTATIONS.includes(raw.minimap) ? raw.minimap : defaults.minimap,
        shake: number(raw.shake, defaults.shake, 0, 1.5),
        hudScale: HUD_SCALES.includes(Number(raw.hudScale)) ? Number(raw.hudScale) : defaults.hudScale,
        reducedMotion: typeof raw.reducedMotion === "boolean" ? raw.reducedMotion : defaults.reducedMotion,
        frameCap: typeof raw.frameCap === "boolean" ? raw.frameCap : defaults.frameCap,
        muted: raw.muted === true,
        onboardingDone: raw.onboardingDone === true,
        bindings: normalizeBindings(raw.bindings),
        settingsVersion: SETTINGS_VERSION,
    };
}

/**
 * Settings live under their own storage key (separate from the game profile).
 * `values` is one mutable object so game code can read it every frame.
 */
export function createSettings({ storage = null, prefersReducedMotion = false, touchDevice = false, onChange = () => {} } = {}) {
    let store = storage;
    if (!store) {
        try {
            store = window.localStorage;
        } catch {
            store = null;
        }
    }
    let stored = {};
    try {
        stored = JSON.parse(store?.getItem(SETTINGS_KEY) ?? "{}") ?? {};
    } catch {
        stored = {};
    }
    const values = normalizeSettings(stored, prefersReducedMotion, touchDevice);
    // An older format (e.g. the legacy quality "medium" -> "auto") is written back right away, once.
    // Nothing stored yet: nothing to migrate, the defaults are written with the first change.
    const outdated = Object.keys(stored).length > 0 && storedSettingsVersion(stored) < SETTINGS_VERSION;
    if (outdated || LEGACY_QUALITY[stored.quality]) save();

    function save() {
        try {
            store?.setItem(SETTINGS_KEY, JSON.stringify(values));
        } catch {
            // Settings are a convenience; a blocked storage must never break the game.
        }
    }

    function set(key, value) {
        if (!(key in SETTINGS_DEFAULTS) || key === "settingsVersion") return;
        Object.assign(values, normalizeSettings({ ...values, [key]: value }, prefersReducedMotion, touchDevice));
        save();
        onChange(key, values[key], values);
    }

    return { values, set, save };
}
