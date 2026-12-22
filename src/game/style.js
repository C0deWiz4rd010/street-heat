import { STYLE, inWake, linkStyle, stepDriftTrail } from "../scoring.js";

/** Applies the style system (scoring.js) to the run: drift, clean passes, slipstream and their chain fill nitro. */
export function createStyle(ctx) {
    const { state, systems } = ctx;
    const { traffic, police } = ctx.entities;

    function fill(amount) {
        const player = state.player;
        const gain = amount * (1 + (state.upgrades.nitro ?? 0) * STYLE.upgradeGain);
        player.nitro = Math.min(systems.economy.getNitroMax(), player.nitro + gain);
    }

    function link() {
        const bonus = linkStyle(state.style);
        if (bonus > 0) fill(bonus);
    }

    /** One physics step of a real drift (the player system judges what counts as one). */
    function drift(dt) {
        const metres = stepDriftTrail(state.style.trail, state.player, dt);
        if (metres <= 0) return;
        fill(metres * STYLE.driftPerMetre);
        // One chain link per drift session, not one per segment.
        if (!state.style.driftLinked) link();
        state.style.driftLinked = true;
    }

    /** A clean pass of a car or cop; `closeness` 0..1. */
    function pass(closeness) {
        fill(STYLE.passBase + STYLE.passClose * closeness);
        link();
    }

    // Indexed loops: for-of allocates per element until the optimizing tier runs (PERF-2).
    function wakeOf(list) {
        if (!list) return false;
        // A finished rival is parked but keeps its cruise speed (systems/race.js): no wake behind it.
        for (let i = 0; i < list.length; i += 1) if (!list[i].finished && inWake(state.player, list[i])) return true;
        return false;
    }

    function step(dt) {
        const style = state.style;
        if (style.chainTimer > 0) style.chainTimer = Math.max(0, style.chainTimer - dt);
        if (!state.player.driftActive) style.driftLinked = false;
        const behind = wakeOf(traffic) || wakeOf(police) || wakeOf(state.race?.active ? state.race.racers : null);
        if (!behind) {
            style.wake = Math.max(0, style.wake - dt * 2);
            if (style.wake === 0) style.slipstream = false;
            return;
        }
        // Capped at the delay: a long ride leaves the wake as quickly as a short one.
        style.wake = Math.min(STYLE.slipstreamDelay, style.wake + dt);
        if (style.wake < STYLE.slipstreamDelay) return;
        if (!style.slipstream) {
            style.slipstream = true;
            link();
            systems.feedback.spawnPopup("WINDSCHATTEN", "slipstream");
        }
        fill(dt * STYLE.slipstreamPerSecond);
    }

    return { drift, pass, step };
}
