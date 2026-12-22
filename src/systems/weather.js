import * as THREE from "three";
import { WEATHER_MODES } from "../config.js";
import { distanceSq } from "../util/math.js";
import { dawnFactor } from "./night.js";
import { isSimulating } from "../core/screens.js";
import { random } from "../core/rng.js";

// Top of the Foundry smokestack mesh (world/structures.js createSmokestack: a 26 m chimney on the ground).
const SMOKESTACK_TOP = 26;

/**
 * Atmosphere under permanent night: weather colours and fog, moonlight and hemisphere fill, wet roads,
 * storm lightning, industrial steam. Over the last 10 % of the night only the hemisphere colour brightens
 * towards dawn (no sun path). `apply()` re-evaluates the visuals; `update(dt)` runs every frame.
 */
export function createWeatherSystem({ state, scene, renderer, lights, post, audio, world, effects }) {
    const visualColor = new THREE.Color();
    const NIGHT_TINT = new THREE.Color("#071018");
    const HEMI_NIGHT = new THREE.Color("#cfd8ff");
    const HEMI_DAWN = new THREE.Color("#ffd9b8");
    const MOON = new THREE.Color("#fff7df");
    let lightningTimer = 0;
    let secondFlash = 0;
    // The per-frame call only re-evaluates when the weather mode or the dawn factor changed (no garbage).
    let appliedMode = null;
    let appliedDawn = -1;

    /** `force` false: skip unless the mode changed or dawn moved by more than 0.002. */
    function apply(force = true) {
        const mode = state.weather.mode;
        const dawn = dawnFactor(state.time.cycle ?? 0);
        if (!force && mode === appliedMode && Math.abs(dawn - appliedDawn) <= 0.002) return;
        appliedMode = mode;
        appliedDawn = dawn;
        const weather = WEATHER_MODES[mode] ?? WEATHER_MODES.clear;
        visualColor.set(weather.color).lerp(NIGHT_TINT, 0.38);
        scene.background = visualColor;
        if (scene.fog) {
            scene.fog.color.copy(visualColor);
            const fogNear = mode === "fog" ? 20 : mode === "storm" ? 28 : 48;
            const fogFar = mode === "fog" ? 72 : mode === "storm" ? 102 : 130;
            scene.fog.near = fogNear * 0.92;
            scene.fog.far = fogFar * 0.9;
        }
        if (lights) {
            // +0.1 over the old night fill: it replaces the ambient specular of the removed scene.environment (GPU-M1).
            lights.ambient.intensity = 0.8;
            lights.ambient.color.copy(HEMI_NIGHT).lerp(HEMI_DAWN, dawn);
            lights.sun.intensity = mode === "storm" ? 0.85 : 0.55;
            lights.sun.color.copy(MOON);
        }
        renderer.toneMappingExposure = 0.92;
        post.setAtmosphere(visualColor, mode);
    }

    /** Per-frame: ease wetness, run storm lightning, animate the world. */
    // Industrial steam: the Foundry smokestack (a city landmark, 26 m chimney) and tank vents puff while the player
    // is nearby.
    const stacks = (world.city?.landmarks ?? []).filter((landmark) => landmark.kind === "smokestack").map((landmark) => ({ x: landmark.x, z: landmark.z, y: SMOKESTACK_TOP }));
    const steamSources = [...stacks, ...world.obstacles.filter((o) => o.type === "tank").map((o) => ({ x: o.x, z: o.z, y: 3.9 }))];
    // Puff options per source, built once (no object per puff).
    for (const source of steamSources) {
        const tall = source.y > 8;
        source.puff = Object.freeze({ y: source.y, color: "#dfe4ea", alpha: 0.22, size: tall ? 3.2 : 1.6, grow: 2.4, life: 2.2, rise: tall ? 2.2 : 1.1 });
    }
    let steamTimer = 0;
    // Manhole steam (Phase 8, high and low): low wisps near the player only, from the same smoke pool.
    const manholes = world.manholes ?? [];
    const MANHOLE_PUFF = Object.freeze({ y: 0.25, color: "#c9d4e2", alpha: 0.16, size: 1.1, grow: 2.2, life: 1.8, rise: 0.8 });
    const MANHOLE_RADIUS_SQ = 36 * 36;
    let manholeTimer = 0;

    function updateManholeSteam(dt) {
        manholeTimer -= dt;
        if (manholeTimer > 0) return;
        manholeTimer = 0.42;
        if (!post.getQualityConfig().streetSteam || state.settings?.reducedMotion) return;
        for (let i = 0; i < manholes.length; i += 1) {
            const manhole = manholes[i];
            if (distanceSq(state.player.x, state.player.z, manhole.x, manhole.z) > MANHOLE_RADIUS_SQ) continue;
            effects.spawnSmoke(manhole.x, manhole.z, MANHOLE_PUFF);
        }
    }

    function updateSteam(dt) {
        steamTimer -= dt;
        if (steamTimer > 0) return;
        steamTimer = 0.32 / Math.max(0.3, post.getQualityConfig().particleScale ?? 1);
        for (const source of steamSources) {
            if (distanceSq(state.player.x, state.player.z, source.x, source.z) > 70 * 70) continue;
            effects.spawnSmoke(source.x, source.z, source.puff);
        }
    }

    function update(dt) {
        updateSteam(dt);
        updateManholeSteam(dt);

        const mode = state.weather.mode;
        const wetTarget = mode === "rain" || mode === "storm" ? 1 : mode === "fog" ? 0.35 : 0;
        const wet = state.weather.wetness ?? wetTarget;
        state.weather.wetness = wet < wetTarget ? Math.min(wetTarget, wet + dt * 0.12) : Math.max(wetTarget, wet - dt * 0.05);

        // Lightning and thunder only during live play: never over the pause menu, garage or game over (AUD-14).
        const live = isSimulating(state);
        if (mode === "storm" && live) {
            lightningTimer -= dt;
            if (lightningTimer <= 0) {
                post.flashLightning(1);
                audio?.thunder(0.3 + random() * 0.9);
                secondFlash = 0.16 + random() * 0.12;
                lightningTimer = 3 + random() * 7;
            }
        }
        if (secondFlash > 0) {
            secondFlash -= dt;
            if (secondFlash <= 0) post.flashLightning(0.7);
        }

        apply(false);
        world.updateVisuals(dt, 1, state.weather.wetness, Boolean(state.settings?.reducedMotion));
        // The planar reflection renders only while the road is wet.
        post.setWetness?.(state.weather.wetness);
    }

    return { apply, update };
}
