/**
 * What a player presses for an action, on the device used last (INPUT-RETRY-X). Every prompt, onboarding text
 * and the controls list ask promptKey(action); no key name is written into a text anywhere else.
 * The device is set by input.js (keyboard, gamepad, touch), the bindings by input.setBindings.
 */
import { DEFAULT_BINDINGS, keyLabel } from "./bindings.js";
import { PAD_TO_LOGICAL } from "./gamepad.js";

export const DEVICES = Object.freeze(["keyboard", "pad", "touch"]);

// Keys that are not rebindable. job1..3 pick on the open job phone, skip is held to end the tutorial.
const FIXED_KEYS = { pause: "P", restart: "R", phone: "Tab", job1: "1", job2: "2", job3: "3", skip: "Esc" };

// Pad: the button named for an action is the first one PAD_TO_LOGICAL maps to its logical key.
const PAD_NAMES = { a: "A", b: "B", x: "X", y: "Y", lb: "LB", rb: "RB", back: "Select", down: "D-Pad ↓", ls: "L3", rs: "R3", start: "Start" };
const PAD_AXES = { throttle: "RT", brake: "LT", left: "Stick links", right: "Stick rechts", job1: "D-Pad ←", job2: "D-Pad ↑", job3: "D-Pad →", skip: "Start" };
// Pad actions without a bindings entry.
const PAD_LOGICAL = { pause: "p", phone: "tab" };

/** Labels of the on-screen buttons (ui/touch.js prints exactly these) and stick gestures. */
export const TOUCH_LABELS = Object.freeze({
    throttle: "Stick nach oben",
    brake: "Stick nach unten",
    left: "Stick links",
    right: "Stick rechts",
    handbrake: "DRIFT",
    nitro: "N2O",
    provoke: "REIZEN",
    interact: "AKTION",
    push: "WEITER",
    pause: "II",
    phone: "JOBS",
});

let device = "keyboard";
let bindings = DEFAULT_BINDINGS;
let version = 0;

export function inputDevice() {
    return device;
}

/** Changes whenever a prompt may read differently (device or bindings). */
export function promptVersion() {
    return version;
}

export function setInputDevice(next) {
    if (next === device || !DEVICES.includes(next)) return false;
    device = next;
    version += 1;
    return true;
}

export function setPromptBindings(next) {
    const value = next ?? DEFAULT_BINDINGS;
    const same = Object.keys(DEFAULT_BINDINGS).every((action) => value[action] === bindings[action]);
    if (same) return false;
    bindings = { ...value };
    version += 1;
    return true;
}

function padLabel(action) {
    if (PAD_AXES[action]) return PAD_AXES[action];
    const logical = PAD_LOGICAL[action] ?? DEFAULT_BINDINGS[action];
    const button = Object.keys(PAD_TO_LOGICAL).find((name) => PAD_TO_LOGICAL[name] === logical);
    return button ? PAD_NAMES[button] : null;
}

/**
 * Label for `action` (a bindings action or one of the fixed ones) on `on` (default: the device used last).
 * An action the device has no control for falls back to the keyboard key.
 */
export function promptKey(action, on = device) {
    const fixed = FIXED_KEYS[action];
    const key = fixed ?? keyLabel(bindings[action] ?? DEFAULT_BINDINGS[action] ?? "?");
    if (on === "pad") return padLabel(action) ?? key;
    if (on === "touch") return TOUCH_LABELS[action] ?? key;
    return key;
}

/**
 * A prompt text that is only rebuilt when its values, the device or the bindings changed: prompts are set every
 * physics step, so the unchanged path must not allocate.
 */
export function promptText(build) {
    let seen = -1;
    let first;
    let second;
    let text = "";
    return (a, b) => {
        if (seen !== version || first !== a || second !== b) {
            seen = version;
            first = a;
            second = b;
            text = build(a, b);
        }
        return text;
    };
}
