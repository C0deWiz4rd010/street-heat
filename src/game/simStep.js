import { CASH_REWARDS } from "../config.js";
import { savePose } from "../core/loop.js";
import { profiler } from "../core/profiler.js";

// Natural decay from 4 to 0 alone takes about 45 s unseen, on top of getting away.
const CLEAN_ESCAPE_SECONDS = 90;

/** The fixed 60 Hz physics step: timers, then every system in a fixed order. */
export function createSimStep(ctx) {
    const { state, modes, systems, notify } = ctx;
    const { traffic, police, eventPickups } = ctx.entities;

    function stepPhysics(dt, input) {
        // A night that ended in an earlier step of this frame does not go on.
        if (!state.running) return;
        profiler.begin("physics");
        // Prompts are rebuilt every step by whoever owns the spot (boss mission, hand-in, garage, safehouse).
        state.actionPrompt = "";
        tickTimers(dt);
        tickCleanEscape(dt);
        // Phase 7.1: wall-slide signal decays for audio
        if (state.wallSlide) state.wallSlide = Math.max(0, state.wallSlide - dt * 2.5);
        profiler.end("physics");

        profiler.begin("ai");
        systems.traffic.update(dt);
        systems.police.update(dt);
        systems.vehicleVisuals.emitNpcSkids();
        profiler.end("ai");
        profiler.begin("physics");
        systems.player.update(dt, input);
        systems.player.passiveRegen(dt);
        systems.style.step(dt);
        // The witnesses judge how the player just drove.
        systems.wanted.step(dt);
        systems.missions.update(dt);
        systems.environment.updateDistrict();
        systems.environment.updateTimeOfDay(dt);
        systems.environment.updateWeather(dt);
        systems.events.updateWorldEvents(dt);
        modes.update(dt);
        systems.tags.update(dt);
        systems.pickups.updatePickups(dt);
        systems.roadblocks.updateRoadblocks(dt);
        systems.hazards.updateHazards(dt);
        systems.helicopter.updateHelicopter(dt);
        systems.missions.interact(input);
        systems.pois.updatePoiEffects(dt, input);
        // After the job and the POIs: a race only gets E (and the prompt) when neither wants it.
        systems.events.offerRace(input);
        // Last: the arrest and the dawn see the step's final positions.
        systems.run.step(dt);
        profiler.end("physics");
    }

    function tickTimers(dt) {
        systems.economy.updateCombo(dt);
        for (let i = 0; i < state.popups.length; i += 1) {
            const popup = state.popups[i];
            if (popup.timer > 0) popup.timer = Math.max(0, popup.timer - dt);
        }
        if (state.nearMiss?.streakTimer > 0) {
            state.nearMiss.streakTimer -= dt;
            if (state.nearMiss.streakTimer <= 0) state.nearMiss.streak = 0;
        }
        // Phase 6.1: Provoke timers
        if (state.provoke) {
            state.provoke.cooldown = Math.max(0, state.provoke.cooldown - dt);
            state.provoke.active = Math.max(0, state.provoke.active - dt);
            state.provoke.fxTimer = Math.max(0, state.provoke.fxTimer - dt);
        }
    }

    /**
     * Clean escape: starts once when the heat first reaches 4 and pays when it has decayed to 0 in time without
     * a crash. Any other drop (bribe, hideout, mission) ends it (game/wanted.js); it is armed again at heat 0.
     */
    function tickCleanEscape(dt) {
        const escape = state.cleanEscape;
        if (!escape) return;
        if (escape.active) {
            escape.elapsed += dt;
            if (escape.crashes > 0 || escape.elapsed > CLEAN_ESCAPE_SECONDS) escape.active = false;
        }
        if (state.wanted.level === 0) {
            if (escape.active) {
                const cash = systems.economy.addCash(CASH_REWARDS.cleanEscape);
                systems.economy.addScore(700, true, "escape");
                systems.feedback.spawnPopup(`SAUBER ENTKOMMEN +$${cash}`, "bounty");
                notify(`Saubere Flucht: Heat 4 -> 0 ohne Crash. +$${cash}.`, { duration: 2.6, key: "escape" });
            }
            escape.active = false;
            escape.spent = false;
        } else if (!escape.spent && state.wanted.level >= 4) {
            escape.spent = true;
            escape.active = true;
            escape.elapsed = 0;
            escape.crashes = 0;
        }
    }

    /** prev = cur for everything that moves in the step and is drawn interpolated (called before each step). */
    function savePrevPoses() {
        savePose(state.player);
        state.player.prevSpeed = state.player.speed;
        // Indexed loops: for-of allocates an iterator result per element until the optimizing tier runs (PERF-2).
        for (let i = 0; i < traffic.length; i += 1) savePose(traffic[i]);
        for (let i = 0; i < police.length; i += 1) savePose(police[i]);
        const racers = state.race?.racers;
        if (racers) for (let i = 0; i < racers.length; i += 1) savePose(racers[i]);
        for (let i = 0; i < eventPickups.length; i += 1) if (eventPickups[i].kind === "convoy") savePose(eventPickups[i]);
        const boss = systems.missions.mover();
        if (boss) savePose(boss);
    }

    return { stepPhysics, savePrevPoses };
}
