import { clamp } from "./util/math.js";

export const COMBO_MAX_MULTIPLIER = 4.3;
const HIT_SECONDS = 4.2;
const MISSION_SECONDS = 6;

/** Multiplier for a chain: the heat tier's base, +0.25 for every four chained hits, plus any provoke bonus. */
export function comboMultiplier(chain, heatScore, provokeBonus = 0) {
    return clamp(heatScore + Math.floor(Math.max(0, chain - 1) / 4) * 0.25 + provokeBonus, 1, COMBO_MAX_MULTIPLIER);
}

/** Registers one scoring event: mission rewards count as three hits and keep the combo alive longer. */
export function registerCombo(combo, { missionReward = false, heatScore = 1, provokeBonus = 0 } = {}) {
    combo.chain += missionReward ? 3 : 1;
    combo.timer = missionReward ? MISSION_SECONDS : HIT_SECONDS;
    combo.maxTimer = combo.timer;
    combo.best = Math.max(combo.best, combo.chain);
    combo.multiplier = comboMultiplier(combo.chain, heatScore, provokeBonus);
    return combo;
}

/** Ticks the combo timer; returns true when the combo just ran out. */
export function tickCombo(combo, dt) {
    if (combo.timer <= 0) {
        combo.chain = 0;
        combo.multiplier = 1;
        return false;
    }
    combo.timer = Math.max(0, combo.timer - dt);
    if (combo.timer === 0) {
        combo.chain = 0;
        combo.multiplier = 1;
        return true;
    }
    return false;
}

/** Seconds out of sight before one heat level drops; higher heat takes longer to shake. */
export function heatDecayDelay(baseDelay, level) {
    return baseDelay * (1 + level * 0.3);
}

/** Advances the out-of-sight timer (faster inside escape cover). Returns the new timer and whether heat drops now. */
export function stepHeatDecay({ decay, dt, level, covered = false, baseDelay }) {
    const next = decay + dt * (covered ? 1.45 : 1);
    if (next > heatDecayDelay(baseDelay, level)) return { decay: 0, drop: true };
    return { decay: next, drop: false };
}

/** Near-miss zones: a pass starts inside `enter` and pays once the other body is beyond `exit` again (m). */
export const CLOSE_CALL = Object.freeze({ enter: 7, exit: 9 });
/** Relative speed (m/s) a pass needs at its closest point, and the own speed below which nothing pays. */
export const PASS_RELATIVE_SPEED = 7;
export const PASS_OWN_SPEED = 6;
// Share of the offset at the closest point that must be sideways to the player's travel direction. (The relative
// velocity is always perpendicular to that offset at a distance minimum, so it cannot be the measure.)
const PASS_SIDEWAYS = 0.7;
// A body that entered the zone from farther behind than this (cosine to the heading) is tailing.
const TAIL_DOT = -0.3;

/** Per traffic car or cop: the state of the current visit inside its zone. */
export function createZoneVisit() {
    return { inside: false, touched: false, tailed: false, closest: 0.5, relative: 0.5, sideways: 0.5, ownSpeed: 0.5 };
}

/**
 * One step of a zone visit (TRAF-3, GP-NM1, SCORE-1). `(dx, dz)` is the offset from the player to the other body,
 * `(vx, vz)` the body's velocity and `touched` whether both collide now. `zone` holds { enter, exit }. Returns the
 * closest distance in the one step a clean, fast, sideways pass ends, else -1.
 */
export function stepZoneVisit(visit, zone, player, dx, dz, vx, vz, touched) {
    const dist = Math.sqrt(dx * dx + dz * dz);
    const ownX = player.vx ?? 0;
    const ownZ = player.vz ?? 0;
    const speed = Math.sqrt(ownX * ownX + ownZ * ownZ);
    if (!visit.inside) {
        if (dist >= zone.enter) return -1;
        const fx = speed > 0.5 ? ownX / speed : Math.sin(player.rotation);
        const fz = speed > 0.5 ? ownZ / speed : Math.cos(player.rotation);
        visit.inside = true;
        visit.touched = false;
        visit.tailed = dx * fx + dz * fz < TAIL_DOT * dist;
        visit.closest = Infinity;
    }
    if (touched) visit.touched = true;
    if (dist < visit.closest) {
        const relX = vx - ownX;
        const relZ = vz - ownZ;
        const relative = Math.sqrt(relX * relX + relZ * relZ);
        visit.closest = dist;
        visit.relative = relative;
        const headX = speed > 0.5 ? ownX / speed : Math.sin(player.rotation);
        const headZ = speed > 0.5 ? ownZ / speed : Math.cos(player.rotation);
        visit.sideways = dist > 0 ? Math.abs(dx * headZ - dz * headX) / dist : 0;
        visit.ownSpeed = speed;
    }
    if (dist <= zone.exit) return -1;
    visit.inside = false;
    const clean = !visit.touched && !visit.tailed && visit.relative > PASS_RELATIVE_SPEED
        && visit.sideways > PASS_SIDEWAYS && visit.ownSpeed > PASS_OWN_SPEED;
    return clean ? visit.closest : -1;
}

/** 1 for a pass at contact distance, 0 at the edge of the zone. */
export function zoneCloseness(closest, contact, enter) {
    return clamp(1 - (closest - contact) / Math.max(0.1, enter - contact), 0, 1);
}
