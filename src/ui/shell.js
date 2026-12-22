// Things around the screens rather than on them: touch mode, the sound corner of menu and pause, fullscreen.
import { setHidden } from "./dom.js";

/** Mute button and sound hint. render.js moves this box into the menu or the pause overlay, so keys and pad reach it. */
export const CORNER_MARKUP = `
    <div id="soundCorner" class="sound-corner" hidden>
        <button type="button" id="muteBtn" class="mute-btn" aria-label="Ton an/aus" title="Ton an/aus">&#128266;</button>
        <button type="button" id="soundHint" class="sound-hint" hidden>Ton aktivieren</button>
    </div>
`;

export function placeSoundCorner(ui, screen) {
    const host = screen === "menu" ? ui.mainMenu : screen === "paused" ? ui.pauseOverlay : null;
    setHidden(ui.soundCorner, !host);
    if (host) host.appendChild?.(ui.soundCorner);
}

/** The hint asks for a press while nothing can be heard although the player has not muted (AUD-18). */
export function soundHintVisible(screen, audioState, muted) {
    return !muted && audioState !== "running" && (screen === "menu" || screen === "paused");
}

/**
 * body.touch switches the touch layout on (styles.css): at once on a touch phone or tablet, else with the first
 * finger on the screen (touch laptops). The window width plays no part (MOBILE-TOUCH-1).
 */
export function watchTouchMode({ body, target, touchDevice, onTouch = () => {} }) {
    const enable = () => {
        body.classList.add("touch");
        onTouch();
    };
    if (touchDevice) {
        enable();
        return;
    }
    const first = (event) => {
        if (event.pointerType !== "touch") return;
        target.removeEventListener("pointerdown", first, true);
        enable();
    };
    target.addEventListener("pointerdown", first, true);
}

/** iPhone Safari has no element fullscreen: the button is hidden there. */
export function fullscreenSupported(doc) {
    return typeof doc?.documentElement?.requestFullscreen === "function" && doc.fullscreenEnabled !== false;
}

/** Enters or leaves fullscreen; resolves to false when the browser refuses (e.g. a pad press is no user gesture). */
export async function toggleFullscreen(doc) {
    try {
        if (doc.fullscreenElement) await doc.exitFullscreen();
        else await doc.documentElement.requestFullscreen();
        return true;
    } catch {
        return false;
    }
}
