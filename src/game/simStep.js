import { savePose } from "../core/loop.js";
import { profiler } from "../core/profiler.js";

/** The fixed 60 Hz physics step: timers, then every system in a fixed order. */
export function createSimStep(ctx) {
    const { state, modes, systems, notify } = ctx;
    const { traffic, police, eventPickups } = ctx.entities;

    function stepPhysics(dt, input) {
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
        systems.missions.update(dt);
        systems.environment.updateDistrict();
        systems.scanner.updateScannerZones(dt);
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
        profiler.end("physics");
    }

    function tickTimers(dt) {
        systems.economy.updateCombo(dt);
        if (state.popup?.timer > 0) state.popup.timer = Math.max(0, state.popup.timer - dt);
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

    function tickCleanEscape(dt) {
        // Phase 6.2: Clean-Escape tracking (Heat 4+ -> 0 without crash in 60s = $500)
        if (state.cleanEscape) {
            if (!state.cleanEscape.active && state.wanted.level >= 4) {
                state.cleanEscape.active = true;
                state.cleanEscape.elapsed = 0;
                state.cleanEscape.crashes = 0;
            } else if (state.cleanEscape.active) {
                state.cleanEscape.elapsed += dt;
                const elapsed = state.cleanEscape.elapsed;
                if (state.wanted.level === 0 && state.cleanEscape.crashes === 0 && elapsed < 60) {
                    systems.economy.addCash(500);
                    systems.economy.addScore(700, true, "escape");
                    systems.feedback.spawnPopup("CLEAN ESCAPE +$500", "bounty");
                    notify("Saubere Flucht: Heat 4 -> 0 ohne Crash. +$500.", { duration: 2.6, key: "escape" });
                    state.cleanEscape.active = false;
                } else if (elapsed > 60 || state.cleanEscape.crashes > 0) {
                    state.cleanEscape.active = false;
                }
            }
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
