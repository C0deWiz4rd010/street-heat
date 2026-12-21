/**
 * AudioParam automation with a delta threshold (PERF-R9, AUD-11).
 * The per-frame audio update asks for the same targets over and over; each setTargetAtTime would queue
 * another timeline event. setParam remembers the last target on the param and skips the call while the
 * new one is within max(PARAM_EPSILON, 0.5 % of the last target), so a steady state schedules nothing.
 */

export const PARAM_EPSILON = 1e-4;
export const PARAM_RELATIVE = 0.005;

/** setTargetAtTime only for a target that really differs from the last one. Returns true when it scheduled. */
export function setParam(param, value, time, timeConstant) {
    const last = param._target;
    if (last !== undefined && Math.abs(value - last) <= Math.max(PARAM_EPSILON, Math.abs(last) * PARAM_RELATIVE)) return false;
    param._target = value;
    param.setTargetAtTime(value, time, timeConstant);
    return true;
}

/** Jumps to `value` at `time` (cancels pending ramps) and keeps setParam's memory in step. */
export function jumpParam(param, value, time) {
    param.cancelScheduledValues(time);
    param.setValueAtTime(value, time);
    param._target = value;
}
