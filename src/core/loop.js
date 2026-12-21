import { wrapAngle } from "../util/math.js";

// Fixed simulation clock (DRIVE-5, PERF-R1, FEEL-LOOP1): physics always steps at 60 Hz; the render frame
// shows the pose between the last two steps, so motion is smooth at any refresh rate.
export const PHYSICS_DT = 1 / 60;
// More steps than this in one frame (a long stall) drops the backlog instead of spiralling.
export const PHYSICS_MAX_STEPS = 5;
// A body that moved farther than this in one step was teleported (map wrap, respawn): it is shown at its new pose.
export const TELEPORT_DISTANCE = 20;
const TELEPORT_DISTANCE_SQ = TELEPORT_DISTANCE * TELEPORT_DISTANCE;

/**
 * prev = cur for a body with { x, z, rotation }. Called before every step, and after every spawn,
 * teleport or recycle so the next frame does not lerp across the jump.
 */
export function savePose(body) {
    body.prevX = body.x;
    body.prevZ = body.z;
    body.prevRot = body.rotation ?? 0;
}

/** Angle lerp over the shortest way (a and b may be unwrapped; the result stays near a). */
export function lerpAngle(a, b, t) {
    return a + wrapAngle(b - a) * t;
}

/**
 * Pose between the previous and the current step: alpha 0 = previous, 1 = current.
 * Bodies without a saved pose, or that jumped more than TELEPORT_DISTANCE, show their current pose.
 * Writes { x, z, rotation } into `out` and returns it (no allocation).
 */
export function interpolatePose(body, alpha, out) {
    const rotation = body.rotation ?? 0;
    const prevX = body.prevX;
    const prevZ = body.prevZ;
    if (prevX === undefined || prevZ === undefined) {
        out.x = body.x;
        out.z = body.z;
        out.rotation = rotation;
        return out;
    }
    const dx = body.x - prevX;
    const dz = body.z - prevZ;
    if (dx * dx + dz * dz > TELEPORT_DISTANCE_SQ) {
        out.x = body.x;
        out.z = body.z;
        out.rotation = rotation;
        return out;
    }
    out.x = prevX + dx * alpha;
    out.z = prevZ + dz * alpha;
    out.rotation = lerpAngle(body.prevRot ?? rotation, rotation, alpha);
    return out;
}

/** Places `mesh` at the interpolated pose of `body` at ride height `y`; `scratch` receives the pose. */
export function applyPose(mesh, body, alpha, y, scratch) {
    interpolatePose(body, alpha, scratch);
    mesh.position.set(scratch.x, y, scratch.z);
    mesh.rotation.y = scratch.rotation;
    return scratch;
}

/**
 * Fixed-step accumulator. advance(realDt, input) runs as many whole steps as the frame time allows,
 * calling savePrev() right before each step(dt, input), and returns the number of steps.
 * alpha() is the leftover fraction of a step, the blend factor for syncVisuals.
 */
export function createFixedLoop({ step, savePrev, dt = PHYSICS_DT, maxSteps = PHYSICS_MAX_STEPS }) {
    let accumulator = 0;
    let lastSteps = 0;

    function advance(realDt, input) {
        accumulator += realDt;
        let steps = 0;
        while (accumulator >= dt && steps < maxSteps) {
            savePrev();
            step(dt, input);
            accumulator -= dt;
            steps += 1;
        }
        // Still a whole step behind after maxSteps: drop the backlog (a stall must not snowball).
        if (accumulator >= dt) accumulator = 0;
        lastSteps = steps;
        return steps;
    }

    return {
        advance,
        alpha: () => accumulator / dt,
        reset() {
            accumulator = 0;
            lastSteps = 0;
        },
        get accumulator() {
            return accumulator;
        },
        get lastSteps() {
            return lastSteps;
        },
    };
}

/**
 * F3 trace of the last `size` frames: physics steps per frame and the on-screen speed of the player mesh
 * (displacement / frame time). Fixed arrays, no allocation per frame.
 */
export function createFrameTrace(size = 120) {
    const steps = new Uint8Array(size);
    const motion = new Float32Array(size);
    let head = 0;
    let count = 0;
    return {
        size,
        steps,
        motion,
        record(stepCount, displacement, frameDt) {
            steps[head] = Math.min(255, stepCount);
            motion[head] = frameDt > 0 ? displacement / frameDt : 0;
            head = (head + 1) % size;
            count = Math.min(size, count + 1);
        },
        /** Steps of the last frame, share of frames with 0 / 1 / 2 / 3+ steps, and the motion curve oldest first. */
        summary() {
            const histogram = [0, 0, 0, 0];
            const curve = new Array(count);
            for (let i = 0; i < count; i += 1) {
                const index = (head - count + i + size) % size;
                histogram[Math.min(3, steps[index])] += 1;
                curve[i] = motion[index];
            }
            const last = count > 0 ? steps[(head - 1 + size) % size] : 0;
            return { last, frames: count, histogram: histogram.map((n) => (count > 0 ? n / count : 0)), motion: curve };
        },
        reset() {
            head = 0;
            count = 0;
        },
    };
}
