/**
 * Permanent night (Neon-Noir): there is no day path any more. state.time.cycle counts one night from
 * 0 (22:00) to NIGHT_END_CYCLE (dawn, 06:00); Phase 6b ends the run there. The phase stays "night".
 */

// One night of driving (the clock stands still in pause and menus): 12 minutes, GP-STAKES-1.
export const NIGHT_SECONDS = 720;
export const NIGHT_END_CYCLE = 2;
const START_MINUTES = 22 * 60;
const NIGHT_MINUTES = 8 * 60;
// The HUD clock moves in 10-minute steps, so the label string is rebuilt once every 10 s, not per step.
const LABEL_STEP_MINUTES = 10;
// Last 10 % of the night: only the hemisphere colour brightens towards dawn.
const DAWN_START = 0.9;

/** Clock minutes since midnight for a cycle value, snapped to the label step. */
function clockMinutes(cycle) {
    const progress = Math.min(1, Math.max(0, cycle / NIGHT_END_CYCLE));
    const minutes = START_MINUTES + Math.floor((progress * NIGHT_MINUTES) / LABEL_STEP_MINUTES) * LABEL_STEP_MINUTES;
    return minutes % (24 * 60);
}

/** HUD label: "Nacht 23:40", and "Morgengrauen" once the night is over. */
export function nightLabel(cycle) {
    if (cycle >= NIGHT_END_CYCLE) return "Morgengrauen";
    const minutes = clockMinutes(cycle);
    const hh = String(Math.floor(minutes / 60)).padStart(2, "0");
    const mm = String(minutes % 60).padStart(2, "0");
    return `Nacht ${hh}:${mm}`;
}

/** 0 for most of the night, rising to 1 over the last 10 % (hemisphere colour only). */
export function dawnFactor(cycle) {
    const progress = cycle / NIGHT_END_CYCLE;
    return Math.min(1, Math.max(0, (progress - DAWN_START) / (1 - DAWN_START)));
}

/** A fresh night: cycle 0, phase "night", label 22:00. */
export function resetNight(time) {
    time.phase = "night";
    time.cycle = 0;
    time.timer = NIGHT_SECONDS;
    time.labelKey = -1;
    time.label = nightLabel(0);
}

/**
 * Advances the night by dt seconds (clamped at dawn). `timer` is the seconds left until dawn. The label is
 * only rebuilt when the 10-minute clock step changes. Returns true when dawn was reached in this call.
 */
export function advanceNight(time, dt) {
    if (time.cycle >= NIGHT_END_CYCLE) return false;
    time.cycle = Math.min(NIGHT_END_CYCLE, time.cycle + (dt * NIGHT_END_CYCLE) / NIGHT_SECONDS);
    time.timer = ((NIGHT_END_CYCLE - time.cycle) / NIGHT_END_CYCLE) * NIGHT_SECONDS;
    const key = time.cycle >= NIGHT_END_CYCLE ? Infinity : clockMinutes(time.cycle);
    if (key !== time.labelKey) {
        time.labelKey = key;
        time.label = nightLabel(time.cycle);
    }
    return time.cycle >= NIGHT_END_CYCLE;
}
