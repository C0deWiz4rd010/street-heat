/**
 * The one screen state of the game (FLOW-P): state.screen is "menu", "playing", "paused", "garage" or "results".
 * The rules are pure functions; createScreens performs the transitions and announces them on the bus, and the
 * DOM side (which overlay is shown, inert, focus) follows from the screen alone.
 */
import { setClass } from "../ui/dom.js";

export const SCREENS = Object.freeze(["menu", "playing", "paused", "garage", "results"]);

/** The overlay (HUD handle) each screen shows; "playing" shows none. */
export const SCREEN_ROOTS = Object.freeze([
    ["menu", "mainMenu"],
    ["paused", "pauseOverlay"],
    ["garage", "garagePanel"],
    ["results", "gameOver"],
]);

/** Whether the world advances: a live run on the playing screen. */
export function isSimulating(state) {
    return Boolean(state.running) && state.screen === "playing";
}

/** A run is on screen, driving or paused. */
export function inRun(screen) {
    return screen === "playing" || screen === "paused";
}

/** G works in menu and garage only; a run opens the garage with E at its ring (BUG-UI1, BUG-R4). */
export function garageKeysAllowed(state) {
    return state.screen === "garage" || state.screen === "menu";
}

export function createScreens({ state, bus }) {
    /** Switches the screen; returns false when it is already there. */
    function set(next) {
        if (!SCREENS.includes(next)) throw new Error(`unknown screen: ${next}`);
        const from = state.screen;
        if (from === next) return false;
        state.screen = next;
        bus.emit("screen", { from, to: next });
        return true;
    }

    /** P / Esc: only a run can be paused; menu, garage and results are left alone (FLOW-P). */
    function togglePause() {
        if (!state.running || !inRun(state.screen)) return false;
        return set(state.screen === "paused" ? "playing" : "paused");
    }

    function pause() {
        return isSimulating(state) && set("paused");
    }

    function resume() {
        return state.screen === "paused" && set("playing");
    }

    function openGarage() {
        if (state.screen !== "garage") state.lastScreen = state.screen;
        set("garage");
    }

    /** Back into the run the garage was opened from (also a paused one) or to the results, else to the menu. */
    function closeGarage() {
        if (state.lastScreen === "results") set("results");
        else set(inRun(state.lastScreen) ? "playing" : "menu");
    }

    return { set, togglePause, pause, resume, openGarage, closeGarage };
}

/**
 * Shows the screen's overlay and makes every other one inert, so hidden buttons can neither be tabbed to nor
 * pressed with Space (UX-R5). Cheap enough to call every frame: it only writes what changed.
 */
export function syncScreenDom(ui, screen) {
    for (let i = 0; i < SCREEN_ROOTS.length; i += 1) {
        const element = ui[SCREEN_ROOTS[i][1]];
        const shown = SCREEN_ROOTS[i][0] === screen;
        setClass(element, "show", shown);
        if (element.inert !== !shown) element.inert = !shown;
    }
}

/** The button that has the focus when a screen opens (UX-MENU-FLOW). */
export const PRIMARY_BUTTONS = Object.freeze({ menu: "startBtn", paused: "pauseResumeBtn", results: "restartBtn", garage: "closeGarageBtn" });

/**
 * Focus across transitions: entering the run drops the focus (Space must not press a button while driving),
 * a hidden overlay never keeps it, every screen starts on its primary button and the menu gets back the button
 * it was left from.
 */
export function createScreenFocus({ ui, doc }) {
    let menuReturn = null;
    const holds = (root, element) => Boolean(element && root?.contains?.(element));

    return function follow({ from, to }) {
        const active = doc.activeElement;
        if (from === "menu" && holds(ui.mainMenu, active)) menuReturn = active;
        const root = SCREEN_ROOTS.find((entry) => entry[0] === from)?.[1];
        if (to === "playing" || (root && holds(ui[root], active))) active?.blur?.();
        if (to === "menu" && menuReturn) menuReturn.focus?.();
        else ui[PRIMARY_BUTTONS[to]]?.focus?.();
    };
}
