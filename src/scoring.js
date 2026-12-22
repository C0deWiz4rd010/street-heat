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

/**
 * Style system (Phase 6c): the only ways driving fills the nitro tank; there is no passive regeneration. Drifting,
 * clean passes, riding in a wake and chaining these moves pay. Nitro units (the tank holds 100 and up).
 */
export const STYLE = Object.freeze({
    driftPerMetre: 0.7,
    passBase: 6,
    passClose: 8,
    slipstreamPerSecond: 9,
    // Seconds in a wake before it pays.
    slipstreamDelay: 0.35,
    // Every style move within this window of the last one adds a chain bonus of `chainStep` per link.
    chainSeconds: 5,
    chainStep: 2,
    chainMaxLinks: 4,
    // Share added per nitro upgrade level.
    upgradeGain: 0.1,
});

// Drift pays per segment of this length (m), and only when it ends on new ground: farther than DRIFT_FRESH_RADIUS
// from the ends of the last DRIFT_TRAIL_LENGTH segments, the DRIFT_TRAIL_SKIP newest aside (those are just behind
// on a straight slide too). A donut stays within reach of its own older segments and stops paying.
export const DRIFT_SEGMENT = 10;
const DRIFT_FRESH_RADIUS = 20;
const DRIFT_TRAIL_LENGTH = 12;
const DRIFT_TRAIL_SKIP = 2;

/** Wake of a vehicle: distances along and across its heading (m), minimum speed (m/s) and speed tolerance. */
export const SLIPSTREAM = Object.freeze({ near: 2.5, far: 13, halfWidth: 2.2, minSpeed: 7, tolerance: 2, align: 0.92 });

export function createStyleState() {
    return {
        trail: { travel: 0, count: 0, next: 0, x: new Array(DRIFT_TRAIL_LENGTH).fill(0.5), z: new Array(DRIFT_TRAIL_LENGTH).fill(0.5) },
        chain: 0,
        chainTimer: 0,
        // The running drift session has been counted as a chain link.
        driftLinked: false,
        // Seconds spent in a wake (drains twice as fast outside one) and whether it pays already.
        wake: 0,
        slipstream: false,
    };
}

/**
 * One step of drifting by `body` ({x, z, speedMag}). Returns the metres that pay: a whole segment when it ends on
 * new ground, else 0.
 */
export function stepDriftTrail(trail, body, dt) {
    trail.travel += body.speedMag * dt;
    if (trail.travel < DRIFT_SEGMENT) return 0;
    const travel = trail.travel;
    trail.travel = 0;
    let fresh = true;
    for (let back = DRIFT_TRAIL_SKIP + 1; back <= trail.count; back += 1) {
        const i = (trail.next - back + DRIFT_TRAIL_LENGTH) % DRIFT_TRAIL_LENGTH;
        const dx = body.x - trail.x[i];
        const dz = body.z - trail.z[i];
        if (dx * dx + dz * dz < DRIFT_FRESH_RADIUS * DRIFT_FRESH_RADIUS) {
            fresh = false;
            break;
        }
    }
    trail.x[trail.next] = body.x;
    trail.z[trail.next] = body.z;
    trail.next = (trail.next + 1) % DRIFT_TRAIL_LENGTH;
    trail.count = Math.min(DRIFT_TRAIL_LENGTH, trail.count + 1);
    return fresh ? travel : 0;
}

/** Links one style move to the chain and returns the chain bonus (nitro); the first move of a chain has none. */
export function linkStyle(style) {
    style.chain = style.chainTimer > 0 ? style.chain + 1 : 1;
    style.chainTimer = STYLE.chainSeconds;
    return Math.min(style.chain - 1, STYLE.chainMaxLinks) * STYLE.chainStep;
}

/**
 * Whether `player` rides in the wake of `body` ({x, z, rotation, speed}): close behind it, both heading the same
 * way at speed, the body no slower than the player (within the tolerance).
 */
export function inWake(player, body) {
    const vx = player.vx;
    const vz = player.vz;
    const own = Math.sqrt(vx * vx + vz * vz);
    const speed = body.speed;
    if (own < SLIPSTREAM.minSpeed || speed < SLIPSTREAM.minSpeed || speed < own - SLIPSTREAM.tolerance) return false;
    const hx = Math.sin(body.rotation);
    const hz = Math.cos(body.rotation);
    const dx = body.x - player.x;
    const dz = body.z - player.z;
    const along = dx * hx + dz * hz;
    if (along < SLIPSTREAM.near || along > SLIPSTREAM.far || Math.abs(dx * hz - dz * hx) > SLIPSTREAM.halfWidth) return false;
    return (vx * hx + vz * hz) / own >= SLIPSTREAM.align;
}
