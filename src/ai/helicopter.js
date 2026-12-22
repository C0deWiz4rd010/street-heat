/**
 * The police helicopter (HELI-1) as pure state: it flies at most MAX_SPEED, its searchlight sweeps ahead of it, and
 * only what that light circle covers is detected. track -> lost (1.2 s in cover or out of the light) -> reacquire
 * (found again) -> track. Allocates nothing per step.
 */
import { clamp, turnToward, wrapAngle } from "../util/math.js";

export const HELI_MAX_SPEED = 15;
export const HELI_LOSE_SECONDS = 1.2;
export const HELI_REACQUIRE_SECONDS = 1;
/** Radius of the light circle on the ground (m); the drawn cone and the detection share it. */
export const HELI_LIGHT_RADIUS = 9;
// The light lies this far ahead of the helicopter and swings this far to the sides.
const LIGHT_AHEAD = 6;
const LIGHT_SWEEP = 4.5;
const SWEEP_RATE = 1.8;
const TURN_RATE = 2.4;
// Lost: the light circles the last sighting; the circle grows this fast (m/s) up to the maximum, then anew.
const SEARCH_GROWTH = 4;
const SEARCH_MAX_RADIUS = 45;
// How far ahead (s) of a seen player the helicopter aims.
const LEAD_SECONDS = 0.6;

export function createHelicopterState() {
    return {
        active: false, mode: "track", x: 0, z: 0, heading: 0, lightX: 0, lightZ: 0, sweep: 0, detected: false,
        outTimer: 0, foundTimer: 0, lostTime: 0, seenX: 0, seenZ: 0, pressure: 0, cooldown: 0,
    };
}

function placeLight(heli) {
    const fx = Math.sin(heli.heading);
    const fz = Math.cos(heli.heading);
    const side = Math.sin(heli.sweep) * LIGHT_SWEEP;
    heli.lightX = heli.x + fx * LIGHT_AHEAD - fz * side;
    heli.lightZ = heli.z + fz * LIGHT_AHEAD + fx * side;
}

/** Back to idle (run reset, heat below 5). */
export function resetHelicopter(heli) {
    Object.assign(heli, createHelicopterState());
}

/** Heli arrives: behind the player, already knowing where to look. */
export function activateHelicopter(heli, player) {
    heli.active = true;
    heli.mode = "reacquire";
    heli.heading = player.rotation;
    heli.x = player.x - Math.sin(player.rotation) * 30;
    heli.z = player.z - Math.cos(player.rotation) * 30;
    heli.seenX = player.x;
    heli.seenZ = player.z;
    heli.outTimer = 0;
    heli.foundTimer = 0;
    heli.lostTime = 0;
    placeLight(heli);
}

/** Loses the player at once (EMP). */
export function blindHelicopter(heli) {
    heli.mode = "lost";
    heli.detected = false;
    heli.lostTime = 0;
    heli.foundTimer = 0;
}

/** One step. `covered` hides the player from the light. */
export function stepHelicopter(heli, dt, player, covered) {
    heli.sweep = (heli.sweep + dt * SWEEP_RATE) % (Math.PI * 2);

    let focusX;
    let focusZ;
    if (heli.mode === "lost") {
        heli.lostTime += dt;
        // A widening circle that starts over at the middle, so a player who stayed put is found again.
        const radius = (heli.lostTime * SEARCH_GROWTH) % SEARCH_MAX_RADIUS;
        const angle = heli.lostTime * 1.1;
        focusX = heli.seenX + Math.cos(angle) * radius;
        focusZ = heli.seenZ + Math.sin(angle) * radius;
    } else {
        focusX = heli.seenX + (heli.detected ? (player.vx ?? 0) * LEAD_SECONDS : 0);
        focusZ = heli.seenZ + (heli.detected ? (player.vz ?? 0) * LEAD_SECONDS : 0);
    }

    // Fly so that the light (ahead of the nose) lies on the focus.
    const toX = focusX - heli.x;
    const toZ = focusZ - heli.z;
    const distance = Math.hypot(toX, toZ);
    if (distance > 1) {
        heli.heading = wrapAngle(turnToward(heli.heading, heli.x, heli.z, focusX, focusZ, TURN_RATE * dt));
        const speed = clamp((distance - LIGHT_AHEAD) * 2, -HELI_MAX_SPEED, HELI_MAX_SPEED);
        const step = speed * dt / distance;
        heli.x += toX * step;
        heli.z += toZ * step;
    }
    placeLight(heli);

    const dx = player.x - heli.lightX;
    const dz = player.z - heli.lightZ;
    heli.detected = !covered && dx * dx + dz * dz < HELI_LIGHT_RADIUS * HELI_LIGHT_RADIUS;
    if (heli.detected) {
        heli.seenX = player.x;
        heli.seenZ = player.z;
        heli.outTimer = 0;
    } else {
        heli.outTimer += dt;
    }

    if (heli.mode === "lost") {
        if (heli.detected) {
            heli.mode = "reacquire";
            heli.foundTimer = 0;
        }
        return heli;
    }
    if (heli.mode === "reacquire") {
        heli.foundTimer = heli.detected ? heli.foundTimer + dt : 0;
        if (heli.foundTimer >= HELI_REACQUIRE_SECONDS) heli.mode = "track";
    }
    if (heli.outTimer >= HELI_LOSE_SECONDS - 1e-9) {
        heli.mode = "lost";
        heli.lostTime = 0;
        heli.foundTimer = 0;
    }
    return heli;
}
