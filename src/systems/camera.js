import * as THREE from "three";
import { CAR_MODELS, CONFIG } from "../config.js";
import { clamp, distanceSq, wrapAngle } from "../util/math.js";

// "north" keeps -z at the top of the screen, like the north-up minimap.
export const NORTH_YAW = Math.PI;
// Fly-in from the menu orbit to the chase position (s).
const INTRO_SECONDS = 1.1;

/** Frame-rate independent share of the way to a target at `rate`/s. */
export function smoothFactor(rate, dt) {
    return 1 - Math.exp(-rate * dt);
}

/**
 * Where the chase camera wants to look (CAM-1): the heading while slow or reversing; from cfg.blendSpeed m/s
 * cfg.travelWeight (70 %) of the travel direction and the rest heading, faded in from half that speed.
 * A spin or a PIT kick changes the heading but not the travel direction, so the view stays steady.
 * The two directions are blended as unit vectors, not as angles: an angle lerp flips sides when the heading
 * passes 180 deg from the travel direction (a spin while sliding), the vector sum stays continuous there.
 */
export function cameraYawTarget(heading, vx, vz, speedMag, reversing = false, cfg = CONFIG.camera) {
    if (reversing) return heading;
    const half = cfg.blendSpeed * 0.5;
    const weight = cfg.travelWeight * clamp((speedMag - half) / half, 0, 1);
    const travel = Math.hypot(vx, vz);
    if (weight <= 0 || travel < 1e-6) return heading;
    const x = (weight * vx) / travel + (1 - weight) * Math.sin(heading);
    const z = (weight * vz) / travel + (1 - weight) * Math.cos(heading);
    return Math.atan2(x, z);
}

/** Follows `target` at `follow`/s over the shortest way, turning at most `maxRate` rad/s. */
export function stepCameraYaw(yaw, target, dt, follow, maxRate) {
    const limit = maxRate * dt;
    return yaw + clamp(wrapAngle(target - yaw) * smoothFactor(follow, dt), -limit, limit);
}

/**
 * Speed reference for FOV and shake (CAM-4): the car's real cap with engine upgrades (player.maxSpeed,
 * published by the player system). 1 = normal top speed, above 1 only with nitro or downhill pushes.
 */
export function cameraSpeedRatio(speed, maxSpeed) {
    return clamp(speed / Math.max(1, maxSpeed), 0, 1.3);
}

/** Main menu: a rooftop above Neon Core looking across the city; no extra geometry, only a slow pan. */
export const MENU_VIEW = Object.freeze({ x: -68, y: 44, z: 78, lookX: 4, lookY: 8, lookZ: -6, pan: 0.14, panSpeed: 0.00012 });

/** Camera position and look target of the menu at `phase` (rad; 0 = the middle of the pan). */
export function menuCameraPose(phase, position, look) {
    const dx = MENU_VIEW.lookX - MENU_VIEW.x;
    const dz = MENU_VIEW.lookZ - MENU_VIEW.z;
    const turn = Math.sin(phase) * MENU_VIEW.pan;
    const cos = Math.cos(turn);
    const sin = Math.sin(turn);
    position.set(MENU_VIEW.x, MENU_VIEW.y, MENU_VIEW.z);
    look.set(MENU_VIEW.x + dx * cos + dz * sin, MENU_VIEW.lookY, MENU_VIEW.z - dx * sin + dz * cos);
}

/**
 * Chase camera on the interpolated player pose (state.renderPose): smoothed yaw from the travel direction,
 * a smoothed look point with speed look-ahead, 62 deg pitch, heat zoom, FOV and shake (the shake never feeds
 * back into the smoothing). Setting `camera`: "chase" (default) or "north" (fixed north-up yaw).
 */
export function createCameraSystem({ state, camera, post, police }) {
    const cfg = CONFIG.camera;
    const lookTarget = new THREE.Vector3();
    const rawLook = new THREE.Vector3();
    const desired = new THREE.Vector3();
    const look = new THREE.Vector3();
    const blendFrom = new THREE.Vector3();
    const blendLookFrom = new THREE.Vector3();
    const tempTarget = new THREE.Vector3();
    let ready = false;
    let blend = 1;
    let camYaw = 0;
    let smoothVx = 0;
    let smoothVz = 0;
    let shakenTimer = 0;
    let nitroFov = 0;
    let cameraZoom = 0;

    function update(dt) {
        // Menu: the rooftop view (still with reduced motion). Garage: a slow orbit round the city centre.
        if (state.screen === "menu" || state.screen === "garage") {
            if (state.screen === "menu") {
                const phase = state.settings?.reducedMotion ? 0 : performance.now() * MENU_VIEW.panSpeed;
                menuCameraPose(phase, tempTarget, blendLookFrom);
            } else {
                const t = performance.now() * 0.00025;
                tempTarget.set(Math.cos(t) * 58, 42, Math.sin(t) * 58);
                blendLookFrom.set(0, 0, 0);
            }
            camera.position.lerp(tempTarget, smoothFactor(1.2, dt));
            camera.lookAt(blendLookFrom);
            camera.fov += (cfg.fovBase - camera.fov) * smoothFactor(2, dt);
            camera.updateProjectionMatrix();
            // Back on the street the camera flies in from here.
            ready = false;
            blend = 0;
            blendFrom.copy(camera.position);
            return;
        }

        const player = state.player;
        const pose = state.renderPose ?? player;
        const vx = player.vx ?? 0;
        const vz = player.vz ?? 0;
        const speedMag = Math.hypot(vx, vz);
        const north = state.settings?.camera === "north";
        const yawTarget = north ? NORTH_YAW : cameraYawTarget(pose.rotation, vx, vz, speedMag, Boolean(player.reversing), cfg);
        const steer = state.lastTurnInput ?? 0;

        if (!ready) {
            camYaw = yawTarget;
            smoothVx = vx;
            smoothVz = vz;
            shakenTimer = 0;
            lookPoint(pose, steer, rawLook);
            lookTarget.copy(rawLook);
            ready = true;
        }

        // Yaw (CAM-1): a hard hit slows the camera's turn for a moment so impacts do not spin the view.
        if ((state.cameraShake ?? 0) > cfg.shakeThreshold) shakenTimer = cfg.shakenHold;
        else shakenTimer = Math.max(0, shakenTimer - dt);
        const shaken = shakenTimer > 0;
        camYaw = stepCameraYaw(camYaw, yawTarget, dt, shaken ? cfg.shakenYawRate : cfg.yawFollow, shaken ? cfg.shakenYawRate : cfg.maxYawRate);

        // Look point (CAM-2): own velocity smoothing for the look-ahead, then the point itself follows at 6/s.
        const speedK = smoothFactor(cfg.speedFollow, dt);
        smoothVx += (vx - smoothVx) * speedK;
        smoothVz += (vz - smoothVz) * speedK;
        lookPoint(pose, steer, rawLook);
        lookTarget.lerp(rawLook, smoothFactor(cfg.lookFollow, dt));

        // Heat and cops close by raise the camera (same pitch, larger scale) so more of the chase stays visible.
        let copsNear = 0;
        for (let i = 0; i < police.length; i += 1) {
            const agent = police[i];
            if (distanceSq(pose.x, pose.z, agent.x, agent.z) < 30 * 30) copsNear += 1;
        }
        const zoomTarget = Math.min(cfg.zoomMax, state.wanted.level * cfg.zoomPerHeat + copsNear * cfg.zoomPerCop);
        cameraZoom += (zoomTarget - cameraZoom) * smoothFactor(1.5, dt);

        const smoothSpeed = Math.hypot(smoothVx, smoothVz);
        const maxSpeed = player.maxSpeed ?? CAR_MODELS[state.playerModelIndex]?.maxSpeed ?? 22;
        const speedRatio = cameraSpeedRatio(smoothSpeed, maxSpeed);
        const mode = cfg.modes[state.settings?.cameraMode ?? state.cameraMode] ?? cfg.modes.normal;
        const speedLift = Math.min(3.5, smoothSpeed * smoothSpeed * 0.0055);
        const scale = 1 + (cameraZoom + speedLift) / mode.height;
        const backX = Math.sin(camYaw) * mode.distance * scale;
        const backZ = Math.cos(camYaw) * mode.distance * scale;
        desired.set(lookTarget.x - backX, mode.height * scale, lookTarget.z - backZ);

        if (blend < 1) {
            blend = Math.min(1, blend + dt / INTRO_SECONDS);
            const w = blend * blend * (3 - 2 * blend);
            camera.position.lerpVectors(blendFrom, desired, w);
            look.lerpVectors(blendLookFrom, lookTarget, w);
        } else {
            camera.position.copy(desired);
            look.copy(lookTarget);
        }
        post.setSpeed(Math.min(1, speedRatio));

        // Shake profile: impact + engine (only over the normal cap, CAM-4) + drift.
        const driftFactor = Math.min(1, player.drift ?? 0);
        const engineShake = speedRatio > cfg.engineShakeFrom ? (speedRatio - cfg.engineShakeFrom) * 0.4 : 0;
        const driftShake = driftFactor > 0.7 ? (driftFactor - 0.7) * 0.55 : 0;
        const shakeScale = state.settings ? (state.settings.reducedMotion ? 0 : state.settings.shake) : 1;
        const composite = ((state.cameraShake ?? 0) + engineShake + driftShake) * shakeScale;
        if (state.cameraShake > 0) {
            state.cameraShake = Math.max(0, state.cameraShake - dt * 3.2);
        }
        if (composite > 0.01) {
            const shakeTime = performance.now() * 0.018;
            camera.position.x += Math.sin(shakeTime * 7.3) * composite * 0.55;
            camera.position.z += Math.sin(shakeTime * 5.9 + 1.2) * composite * 0.55;
        }

        // FOV widens with speed up to the normal cap; nitro adds its own kick (CAM-4), provoke a flash.
        nitroFov += ((player.nitroActive ? cfg.nitroFov : 0) - nitroFov) * smoothFactor(4, dt);
        const provokeFovKick = (state.provoke?.fxTimer ?? 0) > 0 ? 6 : 0;
        const targetFov = cfg.fovBase + Math.min(1, speedRatio) * (cfg.fovMax - cfg.fovBase) + nitroFov + provokeFovKick;
        camera.fov += (targetFov - camera.fov) * smoothFactor(2.8, dt);
        camera.updateProjectionMatrix();

        camera.lookAt(look);
        if (composite > 0.01) {
            camera.rotateZ(Math.sin(performance.now() * 0.13) * composite * 0.018);
        }
    }

    /**
     * Raw look point: the pose plus the smoothed velocity times the look-ahead, plus a steering lead
     * to the side the car turns to (positive steer = left of the heading).
     */
    function lookPoint(pose, steer, out) {
        const lead = steer * Math.hypot(smoothVx, smoothVz) * cfg.steerLead;
        const latX = Math.cos(pose.rotation);
        const latZ = -Math.sin(pose.rotation);
        return out.set(
            pose.x + smoothVx * cfg.lookAhead + latX * lead,
            0,
            pose.z + smoothVz * cfg.lookAhead + latZ * lead
        );
    }

    /**
     * Next frame re-seeds look point and yaw from the current pose (run start, restart). A fly-in the menu
     * orbit armed is kept, so starting a run from the menu still flies down to the car.
     */
    function snap() {
        ready = false;
    }

    /** Like snap(), and drops any pending fly-in: a hard cut to the chase position (teleports, bench poses). */
    function cut() {
        ready = false;
        blend = 1;
    }

    return {
        update,
        snap,
        cut,
        lookTarget,
        get yaw() {
            return camYaw;
        },
    };
}
