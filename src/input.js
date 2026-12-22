import { DEFAULT_BINDINGS, translateKey } from "./bindings.js";
import { PAD_TO_LOGICAL, readGamepad, rumbleFor, triggersToAxis } from "./gamepad.js";
import { setInputDevice, setPromptBindings } from "./inputGlyphs.js";

// A key press stays consumable only briefly, so an unused E/G/Q press cannot fire later.
const PRESS_WINDOW_MS = 250;

// Keyboard steering ramps up (and back) instead of snapping to full lock.
const STEER_RISE = 4.5;
const STEER_RETURN = 7;
const STEER_FLIP = 10;

// R restarts a running night only after being held this long (INPUT-HOTKEYS).
export const RESTART_HOLD_MS = 800;

// While the job phone is held open: D-pad directions and number keys pick an offer.
const PHONE_PICKS = { left: "job1", up: "job2", right: "job3" };

/** Moves `current` toward `target` (both -1..1): gentle build-up, quicker return, fastest when reversing. */
export function rampSteer(current, target, dt) {
    if (target === 0) {
        const step = STEER_RETURN * dt;
        return Math.abs(current) <= step ? 0 : current - Math.sign(current) * step;
    }
    const rate = Math.sign(current) === -target && current !== 0 ? STEER_FLIP : STEER_RISE;
    return Math.max(-1, Math.min(1, current + target * rate * dt));
}

// Radial dead centre of the touch stick (the pad has its own in gamepad.js).
export const TOUCH_DEADZONE = 0.1;

/** Radial deadzone for a stick vector of length <= 1: zero inside `zone`, rescaled so the rim still gives 1. */
export function stickDeadzone(x, y, zone = TOUCH_DEADZONE) {
    const length = Math.hypot(x, y);
    if (length <= zone) return { x: 0, y: 0 };
    const scale = Math.min(1, (length - zone) / (1 - zone)) / length;
    return { x: x * scale, y: y * scale };
}

/**
 * Input layer. Everything (keyboard, touch stick, gamepad) ends up as:
 *   keys / consume(key)   logical keys for buttons and one-shot actions
 *   analog {x, y}         x = steer (negative = left), y = throttle/brake (negative = forward)
 *   steer                 smoothed keyboard steering, positive = left
 */
export function createInput({
    onRestart,
    /** Whether a restart needs R held (a run is on screen); else R restarts at once. */
    restartNeedsHold = () => false,
    onSwitchCar,
    onUserGesture,
    bindings: initialBindings = DEFAULT_BINDINGS,
    menuActive = () => false,
    onMenuMove = () => {},
    onMenuConfirm = () => {},
    onMenuBack = () => {},
    /** LB / RB in a menu: the previous (-1) or next (+1) tab. */
    onMenuTab = () => {},
    onPadConnection = () => {},
    /** The car is being driven: Tab belongs to the job phone and must not move the browser focus. */
    driving = () => false,
}) {
    const keys = Object.create(null);
    const pressed = Object.create(null);
    let bindings = { ...initialBindings };
    let capture = null;
    setPromptBindings(bindings);
    let padWasMenu = false;
    let lastRumble = 0;
    const padState = { buttons: {}, nav: { x: 0, y: 0 }, connected: false };
    const touch = { x: 0, y: 0 };
    const analog = { x: 0, y: 0 };
    // restartHold: 0..1 while R is held for a restart, for the on-screen hint.
    const api = { keys, analog, steer: 0, restartHold: 0, lookX: 0 };
    let holdStart = null;
    const cancelHold = () => {
        holdStart = null;
        api.restartHold = 0;
    };

    window.addEventListener("keydown", (event) => {
        const physical = event.key.toLowerCase();
        if (capture) {
            // Rebinding mode: the next key becomes the new binding (Escape cancels).
            event.preventDefault();
            event.stopImmediatePropagation();
            const done = capture;
            capture = null;
            document.body.dataset.capturing = "0";
            done(physical === "escape" ? null : physical);
            return;
        }
        setInputDevice("keyboard");
        const key = translateKey(physical, bindings);
        if (key === null) return;
        const wasDown = Boolean(keys[key]);
        if (!wasDown) pressed[key] = performance.now();
        keys[key] = true;
        onUserGesture?.();

        // Menus keep their keyboard behaviour: Space/arrows must still reach focused controls.
        const onControl = event.target?.closest?.("button, input, select, textarea, a");
        if (!onControl && ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " ", "F3", "F4"].includes(event.key)) {
            event.preventDefault();
        }

        if (key === "r" && !wasDown) {
            if (restartNeedsHold()) holdStart = performance.now();
            else onRestart();
        }
        if (physical === "tab" && driving()) event.preventDefault();
        if (keys.tab && driving() && event.key >= "1" && event.key <= "3") {
            pressed[`job${event.key}`] = performance.now();
            return;
        }
        if (event.key >= "1" && event.key <= "9") onSwitchCar(Number(event.key) - 1);
        if (event.key === "0") onSwitchCar(9);
    }, true);

    window.addEventListener("keyup", (event) => {
        const key = translateKey(event.key.toLowerCase(), bindings);
        if (key !== null) keys[key] = false;
        if (key === "r") cancelHold();
    });

    // A finger anywhere (menus included) switches the prompts to touch.
    window.addEventListener("pointerdown", (event) => {
        if (event.pointerType === "touch") setInputDevice("touch");
    }, true);

    window.addEventListener("blur", () => {
        for (const key of Object.keys(keys)) keys[key] = false;
        cancelHold();
    });

    for (const control of document.querySelectorAll("[data-key]")) {
        const key = control.dataset.key;
        const press = (event) => {
            event.preventDefault();
            setInputDevice("touch");
            keys[key] = true;
            pressed[key] = performance.now();
            onUserGesture?.();
        };
        const release = (event) => {
            event.preventDefault();
            keys[key] = false;
        };
        control.addEventListener("pointerdown", press);
        control.addEventListener("pointerup", release);
        control.addEventListener("pointercancel", release);
        control.addEventListener("pointerleave", release);
    }

    // Analog virtual stick (touch): x = steer (-1 left .. 1 right), y = throttle (-1 forward .. 1 brake).
    const stick = document.getElementById("stick");
    if (stick) {
        const knob = document.getElementById("stickKnob");
        let activePointer = null;
        const move = (event) => {
            const rect = stick.getBoundingClientRect();
            const radius = rect.width / 2;
            let dx = (event.clientX - (rect.left + radius)) / radius;
            let dy = (event.clientY - (rect.top + radius)) / radius;
            const length = Math.hypot(dx, dy);
            if (length > 1) {
                dx /= length;
                dy /= length;
            }
            const live = stickDeadzone(dx, dy);
            touch.x = live.x;
            touch.y = live.y;
            knob.style.transform = `translate(${dx * radius * 0.55}px, ${dy * radius * 0.55}px)`;
        };
        const release = (event) => {
            if (event.pointerId !== activePointer) return;
            activePointer = null;
            touch.x = 0;
            touch.y = 0;
            knob.style.transform = "";
        };
        stick.addEventListener("pointerdown", (event) => {
            event.preventDefault();
            activePointer = event.pointerId;
            setInputDevice("touch");
            stick.setPointerCapture(event.pointerId);
            onUserGesture?.();
            move(event);
        });
        stick.addEventListener("pointermove", (event) => {
            if (event.pointerId === activePointer) move(event);
        });
        stick.addEventListener("pointerup", release);
        stick.addEventListener("pointercancel", release);
        // A hidden stick (pause, results) may never get the pointerup.
        stick.addEventListener("lostpointercapture", release);
    }

    window.addEventListener("gamepadconnected", (event) => {
        padState.connected = true;
        onPadConnection(true, event.gamepad?.id ?? "");
    });
    window.addEventListener("gamepaddisconnected", () => {
        padState.connected = false;
        onPadConnection(false, "");
    });

    function activePad() {
        const pads = navigator.getGamepads?.() ?? [];
        for (const pad of pads) if (pad?.connected) return pad;
        return null;
    }

    function press(logical) {
        if (!keys[logical]) pressed[logical] = performance.now();
        keys[logical] = true;
    }

    function pollGamepad() {
        const pad = activePad();
        let padSteer = 0;
        let padAxis = 0;
        if (pad) {
            padState.connected = true;
            const read = readGamepad(pad);
            const inMenu = menuActive();
            padSteer = read.steer;
            padAxis = triggersToAxis(read.throttle, read.brake);
            // A connected pad that lies still does not take over the prompts.
            if (padSteer !== 0 || padAxis !== 0) setInputDevice("pad");
            const prev = padState.buttons;
            for (const [name, down] of Object.entries(read.buttons)) {
                const was = Boolean(prev[name]);
                if (down && !was) {
                    setInputDevice("pad");
                    onUserGesture?.();
                }
                if (inMenu) {
                    // Menus: D-pad / stick move the focus, A confirms, B goes back.
                    if (down && !was) {
                        if (name === "up") onMenuMove("up");
                        else if (name === "down") onMenuMove("down");
                        else if (name === "left") onMenuMove("left");
                        else if (name === "right") onMenuMove("right");
                        else if (name === "a") onMenuConfirm();
                        else if (name === "b") onMenuBack();
                        else if (name === "lb") onMenuTab(-1);
                        else if (name === "rb") onMenuTab(1);
                    }
                    const logical = PAD_TO_LOGICAL[name];
                    if (logical === "p" && down && !was) press("p");
                    if (logical === "p" && !down) keys.p = false;
                    // A held phone button must not stay down across a menu.
                    if (logical === "tab" && !down && was) keys.tab = false;
                } else {
                    if (PHONE_PICKS[name] && keys.tab && down && !was) pressed[PHONE_PICKS[name]] = performance.now();
                    const logical = PAD_TO_LOGICAL[name];
                    if (logical) {
                        if (down && !was) press(logical);
                        if (!down && was) keys[logical] = false;
                    }
                }
            }
            api.lookX = inMenu ? read.look : 0;
            if (api.lookX !== 0) setInputDevice("pad");
            // Left stick Y also navigates menus (edge-triggered at 0.6).
            if (inMenu) {
                const direction = read.navY < -0.6 ? "up" : read.navY > 0.6 ? "down" : null;
                if (direction && direction !== padState.nav.dir) onMenuMove(direction);
                padState.nav.dir = direction;
            }
            padState.buttons = read.buttons;
            // Leaving a menu must not leave a button logically held.
            if (padWasMenu && !inMenu) padState.buttons = { ...read.buttons };
            padWasMenu = inMenu;
        } else if (padState.connected) {
            padState.connected = false;
            padState.buttons = {};
            api.lookX = 0;
        }
        return { steer: padSteer, axis: padAxis };
    }

    /** Call once per frame before the game update. */
    api.update = (dt) => {
        const pad = pollGamepad();
        const left = keys.a || keys.arrowleft ? 1 : 0;
        const right = keys.d || keys.arrowright ? 1 : 0;
        api.steer = rampSteer(api.steer, left - right, dt);
        // The stronger of touch stick and pad wins, per axis.
        analog.x = Math.abs(pad.steer) > Math.abs(touch.x) ? pad.steer : touch.x;
        analog.y = Math.abs(pad.axis) > Math.abs(touch.y) ? pad.axis : touch.y;
        updateRestartHold();
    };

    // Wall-clock time, not dt: the hold lasts 0.8 s at any frame rate.
    function updateRestartHold() {
        if (holdStart === null) return;
        // Left the run while holding (menu, results): no restart from this press.
        if (!keys.r || !restartNeedsHold()) {
            cancelHold();
            return;
        }
        api.restartHold = Math.min(1, (performance.now() - holdStart) / RESTART_HOLD_MS);
        if (api.restartHold >= 1) {
            cancelHold();
            onRestart();
        }
    }

    api.consume = (key) => {
        const stamp = pressed[key] ?? 0;
        pressed[key] = 0;
        return stamp > 0 && performance.now() - stamp < PRESS_WINDOW_MS;
    };

    api.setBindings = (next) => {
        bindings = { ...next };
        setPromptBindings(bindings);
        for (const key of Object.keys(keys)) keys[key] = false;
    };

    /** Rebinding: the next physical key is passed to `callback` (null = cancelled). */
    api.captureNextKey = (callback) => {
        capture = callback;
        document.body.dataset.capturing = "1";
    };

    api.rumble = (force) => {
        const pad = activePad();
        const actuator = pad?.vibrationActuator;
        const now = performance.now();
        if (!actuator || now - lastRumble < 120) return;
        lastRumble = now;
        const { strong, weak, duration } = rumbleFor(force);
        actuator.playEffect?.("dual-rumble", { duration, strongMagnitude: strong, weakMagnitude: weak }).catch?.(() => {});
    };

    Object.defineProperty(api, "padConnected", { get: () => padState.connected });
    return api;
}
