/**
 * Scripted stand-in for createInput(): same fields the runtime reads (keys, analog, steer, consume).
 * Used by the headless test runtime and the in-browser bench.
 */
export function createFakeInput({ throttle = false, steer = 0 } = {}) {
    const pending = new Set();
    const input = {
        keys: { w: throttle },
        analog: { x: 0, y: 0 },
        steer,
        /** Queue a one-shot key press (e.g. "e", "p", "g") for the next consume(). */
        press(key) {
            pending.add(key);
            return input;
        },
        consume(key) {
            return pending.delete(key);
        },
        update() {},
        rumble() {},
        setBindings() {},
        captureNextKey() {},
        padConnected: false,
    };
    return input;
}

/** A gentle weave at full throttle: deterministic per step index, keeps the car moving through traffic. */
export function weaveInput(input, stepIndex) {
    input.keys.w = true;
    input.steer = Math.sin(stepIndex * 0.021) * 0.55;
    return input;
}
