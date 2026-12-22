import { currentSeed } from "../core/rng.js";
import { profiler } from "../core/profiler.js";
import { domCounter } from "../ui/dom.js";

/** Numbers for the F3 panel and window.__street.perf. */
export function createPerfStats(ctx) {
    const { renderer, state, post, frameTrace } = ctx;
    const { traffic, police, pickups, roadblocks, hazards, eventPickups } = ctx.entities;
    const debugClock = { frames: 0, timer: 0 };

    function updateDebug(dt) {
        debugClock.frames += 1;
        debugClock.timer += dt;
        if (debugClock.timer >= 0.5) {
            state.debug.fps = debugClock.frames / debugClock.timer;
            state.debug.entities = traffic.length + police.length + pickups.length + roadblocks.length + hazards.length + eventPickups.length;
            state.debug.drawCalls = renderer.info.render.calls;
            state.debug.triangles = renderer.info.render.triangles;
            state.debug.geometries = renderer.info.memory.geometries;
            state.debug.textures = renderer.info.memory.textures;
            // The full snapshot (ms per system, shadow calls, programs) only while the F3 panel is open.
            if (state.debug.enabled) {
                state.debug.perf = perfSnapshot();
                state.debug.revision = (state.debug.revision ?? 0) + 1;
            }
            debugClock.frames = 0;
            debugClock.timer = 0;
        }
    }

    function entityCounts() {
        return {
            traffic: traffic.length,
            police: police.length,
            pickups: pickups.length,
            roadblocks: roadblocks.length,
            hazards: hazards.length,
            eventPickups: eventPickups.length,
        };
    }

    /** Everything the F3 panel shows, as plain JSON (window.__street.perf.snapshot()). */
    function perfSnapshot() {
        const info = renderer.info;
        const shadow = post.getShadowStats?.() ?? null;
        const shadowCalls = shadow?.calls ?? 0;
        const shadowTriangles = shadow?.triangles ?? 0;
        return {
            tier: post.getQuality?.() ?? null,
            renderScale: post.getRenderScale?.() ?? 1,
            seed: currentSeed(),
            fps: state.debug.fps,
            calls: { total: info.render.calls, main: info.render.calls - shadowCalls, shadow: shadowCalls },
            triangles: { total: info.render.triangles, main: info.render.triangles - shadowTriangles, shadow: shadowTriangles },
            programs: info.programs?.length ?? 0,
            geometries: info.memory?.geometries ?? 0,
            textures: info.memory?.textures ?? 0,
            systems: profiler.snapshot(),
            profiledFrames: profiler.frames,
            entities: entityCounts(),
            slipAngle: state.player.slipAngle ?? null,
            stepsPerFrame: frameTrace.summary(),
            // Real DOM writes per frame from src/ui/dom.js (mean / max over the last 120 frames).
            dom: domCounter.snapshot(),
        };
    }

    return { updateDebug, perfSnapshot, entityCounts };
}
