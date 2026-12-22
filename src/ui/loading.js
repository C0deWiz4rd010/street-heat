import { setAttr, setScaleX, setText } from "./dom.js";

/** The loading screen: one bar over model files and shader preparation, or the message of a failed start. */
export function createLoadingScreen(parent = document.body) {
    const screen = document.createElement("div");
    screen.className = "loading-screen";
    const label = document.createElement("div");
    setText(label, "Lädt …");
    const bar = document.createElement("div");
    bar.className = "loading-bar";
    bar.setAttribute("role", "progressbar");
    bar.setAttribute("aria-label", "Ladefortschritt");
    const fill = document.createElement("div");
    fill.className = "loading-bar-fill";
    bar.append(fill);
    screen.append(label, bar);
    parent.appendChild(screen);
    // A failed start keeps its message: the timers of boot() still call hide().
    let failed = false;

    return {
        /** 0..1 of the start that is done. */
        progress(fraction) {
            setScaleX(fill, fraction);
            setAttr(bar, "aria-valuenow", String(Math.round(fraction * 100)));
        },
        /** Removes the screen; true the first time. */
        hide() {
            if (failed) return false;
            const shown = screen.isConnected;
            screen.remove();
            return shown;
        },
        fail() {
            failed = true;
            setText(label, "Das Spiel konnte nicht gestartet werden. Bitte die Seite neu laden.");
            label.setAttribute("role", "alert");
            bar.remove();
            parent.appendChild(screen);
        },
    };
}
