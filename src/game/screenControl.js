import { garageKeysAllowed, inRun } from "../core/screens.js";

/** Player-facing screen changes: menu, pause, tab hiding and the number-key car swap. */
export function createScreenControl(ctx) {
    const { state, audio, screens, systems, notify, keepRunningHidden } = ctx;
    document.addEventListener("visibilitychange", () => setHidden(document.hidden));

    function openMenu() {
        screens.set("menu");
        systems.profile.persistProfile();
    }

    function togglePause() {
        if (!screens.togglePause()) return;
        notify(state.screen === "paused" ? "Pause." : "Zurück auf der Straße.", { duration: 1.4, key: "pause" });
    }

    /** The pause menu's "Weiter" button and the pad's back button. */
    function resume() {
        screens.resume();
    }

    /** Number-key car swap: refused mid-run away from the garage. */
    function switchCarByKey(index) {
        if (!garageKeysAllowed(state)) {
            if (inRun(state.screen)) notify("Autowechsel nur in der Garage.", { duration: 1.4, key: "garage" });
            return;
        }
        systems.player.switchCar(index);
    }

    /**
     * Tab hidden: flush the save, pause a running run (rAF stops, the chase must not continue unseen)
     * and suspend the audio context. Visible again: audio resumes, the run stays paused until the player continues.
     * With keepRunningHidden (?audiotest, ?bench) only the save is flushed.
     */
    function setHidden(hidden) {
        if (hidden) systems.profile.flushProfile();
        // ?audiotest / ?bench: the Browser pane is often hidden; scripted checks need a live run and audio graph.
        if (keepRunningHidden) return;
        if (hidden && screens.pause()) {
            notify("Pause.", { duration: 1.4, key: "pause" });
        }
        audio?.setSuspended?.(hidden);
    }

    return { openMenu, togglePause, resume, switchCarByKey, setHidden };
}
