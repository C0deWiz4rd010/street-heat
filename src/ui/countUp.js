// Count-up of the results screen: eases towards the target and ends on exactly that value.
export const COUNT_SECONDS = 1.4;

/** The value shown at progress `t` (0..1) of a count to `target`. */
export function countValue(target, t) {
    if (t >= 1) return target;
    const left = 1 - Math.max(0, t);
    return Math.trunc(target * (1 - left * left * left)) || 0;
}
