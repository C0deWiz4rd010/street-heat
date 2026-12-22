// Number formatting and change keys shared by the HUD modules.

// Created once (PERF-R3): Intl formatting per call is expensive, and these only run when the number changed.
export const NUM = new Intl.NumberFormat("de-DE");
export const formatInt = (value) => NUM.format(value);
export const formatCash = (value) => `$${NUM.format(value)}`;

/** One stored change key for keyChanged. */
export const keySlot = () => ({ a: undefined, b: undefined, c: undefined, d: undefined, e: undefined, f: undefined });

/** True when any value differs from the ones stored in `slot` (and stores them). Allocation-free. */
export function keyChanged(slot, a, b, c, d, e, f) {
    if (slot.a === a && slot.b === b && slot.c === c && slot.d === d && slot.e === e && slot.f === f) return false;
    slot.a = a;
    slot.b = b;
    slot.c = c;
    slot.d = d;
    slot.e = e;
    slot.f = f;
    return true;
}
