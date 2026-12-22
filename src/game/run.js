/**
 * The rules of one night (GP-STAKES-1). Pure: plain objects in, plain numbers out. The wiring (who calls what,
 * toasts, screens) is src/game/runLoop.js.
 *
 * run.loot is what the night has earned and not secured yet; state.cash is the banked money of the profile.
 */

export const RUN_RULES = Object.freeze({
    /** Bust: this many cops within reach of a slow player for bustSeconds. */
    bustCops: 2,
    bustReach: 1.5,
    bustSpeed: 4,
    bustSeconds: 2.5,
    /** The bust bar drains this many times faster than it fills. */
    bustDrain: 2,
    /** Share of the loot that survives a wrecked car. */
    wreckedKeep: 0.25,
    /** Extra on the loot banked at dawn. */
    dawnBonus: 0.1,
});

/** Cops and player touch at this share of their summed radii (also the police contact code). */
export const PLAYER_CONTACT_SHARE = 0.91;

/** A fresh night: nothing earned, nothing secured, no result yet. */
export function newRun() {
    return { loot: 0, banked: 0, bust: 0, result: null, secured: 0, lost: 0, bonus: 0 };
}

/** Cops (not driving off or stunned) within their contact radius + bustReach of the player. */
export function countBustCops(police, player, playerRadius) {
    let count = 0;
    for (let i = 0; i < police.length; i += 1) {
        const agent = police[i];
        if (agent.leaving || agent.stunned > 0) continue;
        const reach = (agent.radius + playerRadius) * PLAYER_CONTACT_SHARE + RUN_RULES.bustReach;
        const dx = agent.x - player.x;
        const dz = agent.z - player.z;
        if (dx * dx + dz * dz <= reach * reach) count += 1;
    }
    return count;
}

/**
 * Advances the bust timer by dt: it fills while `cops` cops hold a player slower than bustSpeed, else it drains.
 * Returns true once it is full.
 */
export function stepBust(run, dt, cops, speed) {
    if (cops >= RUN_RULES.bustCops && speed < RUN_RULES.bustSpeed) run.bust = Math.min(RUN_RULES.bustSeconds, run.bust + dt);
    else run.bust = Math.max(0, run.bust - dt * RUN_RULES.bustDrain);
    // The epsilon absorbs the float error of summing fixed steps (150 x 1/60).
    return run.bust >= RUN_RULES.bustSeconds - 1e-9;
}

/** Moves the loot into the bank (safehouse); returns the amount, which the caller adds to the cash. */
export function bankLoot(run) {
    const amount = run.loot;
    run.loot = 0;
    run.banked += amount;
    return amount;
}

/**
 * Ends the night for "busted", "wrecked" or "dawn" and splits the loot: run.secured is added to the cash by the
 * caller, run.lost is gone, run.bonus is the dawn extra inside secured. A second end is ignored (returns false).
 */
export function settleRun(run, reason) {
    if (run.result) return false;
    let secured = 0;
    let bonus = 0;
    if (reason === "wrecked") secured = Math.round(run.loot * RUN_RULES.wreckedKeep);
    if (reason === "dawn") {
        bonus = Math.round(run.loot * RUN_RULES.dawnBonus);
        secured = run.loot + bonus;
    }
    run.result = reason;
    run.secured = secured;
    run.bonus = bonus;
    run.lost = Math.max(0, run.loot - secured);
    run.banked += secured;
    run.loot = 0;
    run.bust = 0;
    return true;
}
