import { CONFIG } from "../config.js";
import { PHYSICS_DT } from "../core/loop.js";
import { profiler } from "../core/profiler.js";
import { garageKeysAllowed, inRun, isSimulating } from "../core/screens.js";

/** One rendered frame (hotkeys, fixed steps, particles, presentation) and the render-free bench variant. */
export function createFrameLoop(ctx) {
    const { state, post, effects, notifier, loop, frameTrace, playerCar, systems, notify } = ctx;

    function update(realDt, input) {
        systems.profile.tick();
        notifier.tick(realDt);
        handleHotkeys(input);
        systems.perfStats.updateDebug(realDt);
        // Particle pools and skid capacity follow the tier (allocated once at the largest size).
        effects.configure(post.getQualityConfig());
        systems.weather.update(realDt);

        if (!isSimulating(state)) {
            // The accumulator keeps its leftover while paused, so resuming does not hop the meshes back.
            state.debug.stepsPerFrame = 0;
            profiler.begin("particles");
            effects.updateParticles(realDt);
            effects.updateRain(realDt);
            profiler.end("particles");
            systems.environment.updateTimeOfDay(realDt, true);
            systems.environment.updateWeather(realDt, true);
            // Menu, garage and game over: the lamp pools still light the view and the standing cars keep their blob
            // shadows on tiers without a shadow map (a paused run keeps its frame).
            if (!inRun(state.screen)) systems.vehicleVisuals.updateIdleSplats();
            systems.camera.update(realDt);
            systems.presentation.presentFrame(realDt);
            return;
        }

        const lastX = playerCar.position.x;
        const lastZ = playerCar.position.z;
        const steps = loop.advance(realDt, input);
        state.debug.stepsPerFrame = steps;
        systems.presentation.syncVisuals(loop.alpha());
        frameTrace.record(steps, Math.hypot(playerCar.position.x - lastX, playerCar.position.z - lastZ), realDt);

        profiler.begin("particles");
        effects.updateParticles(realDt);
        effects.updateSkids(realDt);
        // Rain drops fall once per frame; new drops still spawn in the fixed step (PERF-M2).
        effects.updateRain(realDt);
        profiler.end("particles");
        systems.vehicleVisuals.updateVehicleVisuals(realDt);
        systems.camera.update(realDt);
        systems.presentation.presentFrame(realDt);
    }

    function handleHotkeys(input) {
        if (input.consume("f3")) state.debug.enabled = !state.debug.enabled;
        if (input.consume("f4")) {
            // F4 cycles the saved choice (auto, high, low, mobile).
            const choice = post.cycleQuality();
            if (state.settings) state.settings.quality = choice;
            state.saveSettings?.();
            notify(`Grafik: ${post.getQualityLabel?.() ?? post.getQualityConfig().label}`, { duration: 1.6, key: "settings" });
        }
        if (input.consume("g") && garageKeysAllowed(state)) systems.garage.toggleGarage();
        // Esc: the garage goes back to where it was opened from, a run pauses or resumes.
        if (input.consume("escape")) {
            if (state.screen === "garage") systems.garage.closeGarage();
            else systems.screenControl.togglePause();
        }
        if (input.consume("c")) {
            const order = Object.keys(CONFIG.camera.modes);
            const current = state.settings?.cameraMode ?? state.cameraMode ?? "normal";
            const nextMode = order[(order.indexOf(current) + 1) % order.length];
            state.cameraMode = nextMode;
            if (state.settings) state.settings.cameraMode = nextMode;
            state.saveSettings?.();
            notify(`Kamera: ${{ near: "Nah", normal: "Normal", far: "Weit" }[nextMode]}`, { duration: 1.4, key: "camera" });
        }
        // P only toggles the in-run pause; menu, garage and results have none (FLOW-P).
        if (input.consume("p")) systems.screenControl.togglePause();
        // Phase 6.1: Provoke key (Q) — handled outside physics step so it triggers once per real frame
        // In the garage Q switches tabs, so the press must not provoke anyone.
        if (input.consume("q") && state.screen !== "garage") systems.player.provoke();
        systems.phone.update(input);
    }

    /**
     * Bench support: runs `steps` fixed physics steps without rendering (camera and car meshes follow),
     * so a pose can be reached quickly and then rendered once.
     */
    function simulate(steps, input) {
        for (let i = 0; i < steps; i += 1) {
            if (isSimulating(state)) {
                systems.simStep.savePrevPoses();
                systems.simStep.stepPhysics(PHYSICS_DT, input);
            }
            systems.presentation.syncVisuals(1);
            effects.updateParticles(PHYSICS_DT);
            effects.updateSkids(PHYSICS_DT);
            effects.updateRain(PHYSICS_DT);
            systems.vehicleVisuals.updateVehicleVisuals(PHYSICS_DT);
            systems.camera.update(PHYSICS_DT);
            systems.presentation.updateOcclusion(PHYSICS_DT);
        }
        systems.pickups.sync();
    }

    return { update, simulate };
}
