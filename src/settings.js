import { DEFAULT_BINDINGS, normalizeBindings } from "./bindings.js";
import { QUALITY_CHOICES } from "./render/quality.js";

const SETTINGS_KEY = "street-heat-settings";

export const SETTINGS_DEFAULTS = {
    master: 0.8,
    music: 0.7,
    sfx: 0.9,
    // "auto" picks high/low/mobile per device (render/quality.js); the old "medium" migrates to it.
    quality: "auto",
    cameraMode: "normal",
    // Camera orientation: "chase" follows the travel direction, "north" keeps north up like the minimap.
    camera: "chase",
    shake: 1,
    reducedMotion: false,
    // "Bildrate begrenzen": 30 FPS cap; the default is on for touch phones and tablets (see normalizeSettings).
    frameCap: false,
    muted: false,
    onboardingDone: false,
    bindings: { ...DEFAULT_BINDINGS },
};

// Saved values from before the Phase 3 tiers.
const LEGACY_QUALITY = { medium: "auto" };
const CAMERA_MODES = ["near", "normal", "far"];
export const CAMERA_VIEWS = ["chase", "north"];
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const number = (value, fallback, min, max) => (Number.isFinite(Number(value)) && value !== null && value !== "" ? clamp(Number(value), min, max) : fallback);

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
        shake: number(raw.shake, defaults.shake, 0, 1.5),
        reducedMotion: typeof raw.reducedMotion === "boolean" ? raw.reducedMotion : defaults.reducedMotion,
        frameCap: typeof raw.frameCap === "boolean" ? raw.frameCap : defaults.frameCap,
        muted: raw.muted === true,
        onboardingDone: raw.onboardingDone === true,
        bindings: normalizeBindings(raw.bindings),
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
    // Write a migrated legacy quality ("medium" -> "auto") back right away.
    if (LEGACY_QUALITY[stored.quality]) save();

    function save() {
        try {
            store?.setItem(SETTINGS_KEY, JSON.stringify(values));
        } catch {
            // Settings are a convenience; a blocked storage must never break the game.
        }
    }

    function set(key, value) {
        if (!(key in SETTINGS_DEFAULTS)) return;
        Object.assign(values, normalizeSettings({ ...values, [key]: value }, prefersReducedMotion, touchDevice));
        save();
        onChange(key, values[key], values);
    }

    return { values, set, save };
}
