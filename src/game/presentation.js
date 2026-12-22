import { applyPose, interpolatePose, savePose } from "../core/loop.js";
import { profiler } from "../core/profiler.js";
import { renderHud } from "../ui.js";
import { domCounter } from "../ui/dom.js";

// Behind the garage the world is redrawn at 30 fps (PERF-R14).
const BACKDROP_INTERVAL = 1 / 30;

// Ride heights of the car meshes (the sim is 2D; syncVisuals puts the meshes at these heights).
export const RIDE_HEIGHT = { player: 0.38, traffic: 0.35, police: 0.37, racer: 0.37, boss: 0.38 };

/** Between sim and screen: interpolated car poses, occlusion, audio, HUD and the render submit. */
export function createPresentation(ctx) {
    const { camera, state, ui, audio, post, hudView, occlusion, playerCar, renderPose, systems } = ctx;
    const { traffic, police, eventPickups } = ctx.entities;
    const poseScratch = { x: 0, z: 0, rotation: 0 };
    // Scratch options for occlusion.update, so the per-frame call allocates nothing.
    const occlusionOptions = { active: false, instant: false };
    // Time since the last world frame behind the garage; full = the next frame draws.
    let backdropTime = BACKDROP_INTERVAL;

    /** The player was placed (reset, bench pose): no lerp from the old spot, no fake acceleration. */
    function snapPlayerPose() {
        savePose(state.player);
        state.player.prevSpeed = state.player.speed;
        renderPose.x = state.player.x;
        renderPose.z = state.player.z;
        renderPose.rotation = state.player.rotation;
        // A reset or teleport, however short, must not leave a light trail behind.
        systems.vehicleVisuals.lightTrails.clear();
    }

    /**
     * Writes every moving car mesh from the pose between the last two steps (alpha 0..1), so motion is smooth
     * at any refresh rate (DRIVE-5, PERF-R1, FEEL-LOOP1). The steps themselves never touch these meshes.
     */
    function syncVisuals(alpha) {
        interpolatePose(state.player, alpha, renderPose);
        playerCar.position.set(renderPose.x, RIDE_HEIGHT.player, renderPose.z);
        playerCar.rotation.y = renderPose.rotation;
        for (let i = 0; i < traffic.length; i += 1) applyPose(traffic[i].mesh, traffic[i], alpha, RIDE_HEIGHT.traffic, poseScratch);
        for (let i = 0; i < police.length; i += 1) applyPose(police[i].mesh, police[i], alpha, RIDE_HEIGHT.police, poseScratch);
        const racers = state.race?.racers;
        if (racers) for (let i = 0; i < racers.length; i += 1) applyPose(racers[i].mesh, racers[i], alpha, RIDE_HEIGHT.racer, poseScratch);
        for (let i = 0; i < eventPickups.length; i += 1) {
            const event = eventPickups[i];
            if (event.kind === "convoy") applyPose(event.mesh, event, alpha, event.baseY, poseScratch);
        }
        const boss = systems.missions.mover();
        if (boss) applyPose(boss.mesh, boss, alpha, RIDE_HEIGHT.boss, poseScratch);
    }

    /** Audio, HUD and the render submit, each measured, then the profiler frame is closed. */
    function presentFrame(realDt) {
        systems.pickups.sync();
        updateOcclusion(realDt);
        // Paused in a run the picture is still: the pipeline stops submitting after 2 frames (GPU-M4).
        post.setStill?.(state.screen === "paused");
        // The sky is only visible from the menu and garage orbit (GPU-R13).
        post.setSkyVisible?.(state.screen === "menu" || state.screen === "garage");
        profiler.begin("audio");
        audio?.update(state, realDt);
        profiler.end("audio");
        profiler.begin("hud");
        renderHud(ui, state, hudView, realDt);
        profiler.end("hud");
        // The nitro grade reads the player; the shadow focus follows the drawn (interpolated) pose.
        submit(realDt);
        profiler.frame();
        domCounter.frame();
    }

    function submit(realDt) {
        const backdrop = state.screen === "garage";
        post.setBackdrop?.(backdrop);
        if (!backdrop) {
            backdropTime = BACKDROP_INTERVAL;
            post.render(realDt, state.player, renderPose);
            return;
        }
        backdropTime += realDt;
        if (backdropTime < BACKDROP_INTERVAL - 1e-4) return;
        // The first frame after opening passes its own delta, later ones the time they cover.
        post.render(Math.min(backdropTime, BACKDROP_INTERVAL + realDt), state.player, renderPose);
        backdropTime = 0;
    }

    /** Fades the buildings that hide the drawn car from the camera; off in menu and garage. */
    function updateOcclusion(dt) {
        occlusionOptions.active = state.screen !== "menu" && state.screen !== "garage";
        occlusionOptions.instant = Boolean(state.settings?.reducedMotion);
        occlusion.update(dt, camera.position, renderPose, occlusionOptions);
    }

    /** Places the player (bench poses): position, heading, standing still. */
    function placePlayer(x, z, rotation) {
        const player = state.player;
        player.x = x;
        player.z = z;
        player.rotation = rotation;
        player.vx = 0;
        player.vz = 0;
        player.speed = 0;
        player.speedMag = 0;
        player.yawRate = 0;
        player.slipAngle = 0;
        player.wallHitCooldown = 0;
        playerCar.position.set(x, RIDE_HEIGHT.player, z);
        playerCar.rotation.y = rotation;
        snapPlayerPose();
        systems.camera.cut();
        occlusion.reset();
    }

    return { snapPlayerPose, syncVisuals, presentFrame, updateOcclusion, placePlayer };
}
