import { CONFIG, WEATHER_MODES } from "../config.js";
import { reputationTier } from "../progression.js";
import { advanceNight } from "../systems/night.js";
import { getDistrictAt } from "./queries.js";
import { isSimulating } from "../core/screens.js";
import { random } from "../core/rng.js";

/** District changes, the night clock and the weather (its look: src/systems/weather.js). */
export function createEnvironment(ctx) {
    const { state, effects, post, systems, notify } = ctx;
    const { pickups } = ctx.entities;

    /** Forces a weather mode and holds it for `hold` seconds (bench scenes, tests). */
    function setWeather(mode, hold = 600) {
        if (!WEATHER_MODES[mode]) return;
        state.weather.mode = mode;
        state.weather.label = WEATHER_MODES[mode].label;
        state.weather.timer = hold;
        state.weather.intensity = mode === "clear" ? 0 : 1;
        systems.weather.apply();
    }

    function updateDistrict() {
        const nextDistrict = getDistrictAt(state.player.x, state.player.z);
        if (nextDistrict.id !== state.district.id) {
            state.district = nextDistrict;
            const tier = reputationTier(state.reputation[nextDistrict.id] ?? 0);
            notify(`${nextDistrict.name}: Bezirksbonus ${nextDistrict.bonus}. Ruf: ${tier.tier.name}.`, { duration: 1.9, key: "district" });
        }
    }

    /** Permanent night: the clock runs from 22:00 (cycle 0) to dawn (cycle 2) while the run is live. */
    function updateTimeOfDay(dt, passive = false) {
        if (passive) return;
        advanceNight(state.time, dt);
    }

    function updateWeather(dt, passive = false) {
        // The forecast stands still in pause, garage and menu (BUG-RESET2).
        if (!passive && isSimulating(state)) state.weather.timer -= dt;
        if (state.weather.timer <= 0 && !passive) {
            const modes = Object.keys(WEATHER_MODES);
            const current = modes.indexOf(state.weather.mode);
            const nextMode = modes[(current + 1 + Math.floor(random() * (modes.length - 1))) % modes.length];
            state.weather.mode = nextMode;
            state.weather.label = WEATHER_MODES[nextMode].label;
            state.weather.timer = 32 + random() * 34;
            state.weather.intensity = nextMode === "clear" ? 0 : 1;
            systems.weather.apply();
            notify(`Wetterwechsel: ${state.weather.label}.`, { duration: 1.8, key: "weather" });
        }

        if (state.weather.mode === "rain" || state.weather.mode === "storm") {
            // 180 (rain) / 300 (storm) drops per second, independent of the step size
            const rainRate = state.weather.mode === "storm" ? 300 : 180;
            // Tier-scaled: drawn from the effects' stream, so the game's stream is the same on every tier.
            const fxRandom = effects.random;
            const rainBursts = Math.floor(rainRate * (post.getQualityConfig().particleScale ?? 1) * dt + fxRandom());
            for (let i = 0; i < rainBursts; i += 1) {
                effects.spawnRain(
                    state.player.x + (fxRandom() - 0.5) * 54,
                    state.player.z + (fxRandom() - 0.5) * 54
                );
            }
        }
        if (
            !passive &&
            !state.spawnsFrozen &&
            state.weather.mode === "storm" &&
            pickups.length < CONFIG.pickups.maxCount &&
            random() < dt * 0.16 &&
            systems.pickups.roomFor("emp")
        ) {
            const { x, z } = systems.spawnDirector.sampleDistrictSpawnPosition(state.district, false, true);
            systems.pickups.createPickupAt("emp", x, z, state.district);
            notify("Gewitterfenster: EMP-Signal im Bezirk aufgetaucht.", { duration: 1.6, key: "weather-emp" });
        }
    }

    return { updateDistrict, updateTimeOfDay, updateWeather, setWeather };
}
