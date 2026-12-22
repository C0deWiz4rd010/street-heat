import { CONFIG } from "../config.js";
import { NIGHT_END_CYCLE } from "../systems/night.js";
import { showGameOver } from "../ui.js";
import { bankLoot, countBustCops, settleRun, stepBust } from "./run.js";

/** The run loop of one night: bust, dawn, banking and the three endings (rules: src/game/run.js). */
export function createRunLoop(ctx) {
    const { state, ui, audio, screens, systems, notify } = ctx;
    const { police } = ctx.entities;
    // Measuring runs (bench, scenarios, allocation and acceptance drives) switch the arrest off; the rule itself
    // stays untouched. Kept here, not in state, so a reset does not turn it back on.
    let bustEnabled = true;

    /** Last part of a physics step: the arrest timer and the end of the night. */
    function step(dt) {
        if (!state.running) return;
        const player = state.player;
        const cops = bustEnabled && state.wanted.level > 0 ? countBustCops(police, player, player.radius ?? CONFIG.player.radius) : 0;
        if (stepBust(state.run, dt, cops, player.speedMag)) end("busted");
        else if (state.time.cycle >= NIGHT_END_CYCLE) end("dawn");
    }

    /** Banks the loot at the safehouse (the caller checks that no chase is on). */
    function bank() {
        const amount = bankLoot(state.run);
        if (amount <= 0) return 0;
        state.cash += amount;
        systems.profile.persistProfile();
        notify(`Beute gesichert: +$${amount} auf der Bank.`, { duration: 2.6, key: "bank" });
        systems.feedback.spawnPopup(`GESICHERT +$${amount}`, "bounty");
        audio?.upgrade();
        return amount;
    }

    /** "busted" | "wrecked" | "dawn": settles the loot, saves and shows the results screen. */
    function end(reason) {
        if (!state.running || !settleRun(state.run, reason)) return;
        state.cash += state.run.secured;
        state.running = false;
        screens.set("results");
        if (reason === "dawn") audio?.mission();
        else audio?.gameOver();
        state.stats.newRecord = Math.round(state.score) > state.runStartBest;
        state.bestScore = Math.max(state.bestScore, Math.round(state.score));
        systems.profile.persistProfile();
        systems.profile.flushProfile();
        showGameOver(ui, state);
    }

    function setBustEnabled(enabled) {
        bustEnabled = Boolean(enabled);
        if (!bustEnabled) state.run.bust = 0;
    }

    return { step, bank, end, setBustEnabled };
}
