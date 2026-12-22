// Action prompt, onboarding tip and the restart hold hint.
import { inputDevice, promptKey, promptText } from "../inputGlyphs.js";
import { setClass, setText } from "./dom.js";

export const PROMPTS_MARKUP = `
    <div id="actionPrompt" data-hud-block="prompt"></div>
    <div id="restartHint" role="status"></div>
`;

/** Tutorial tips sit on top, above the toasts, clear of the interaction prompt. */
export const TIP_MARKUP = `<div id="tip" role="status" aria-live="polite" data-hud-block="tip"></div>`;

const restartLabel = promptText((tenth) => `${promptKey("restart")} halten für Neustart … ${tenth * 10} %`);

const tipText = promptText((tip) => {
    const skip = inputDevice() === "touch" ? "Überspringen im Pause-Menü" : `${promptKey("skip")} halten: überspringen`;
    return `${tip} (${skip})`;
});

export function renderPrompts(ui, state) {
    setText(ui.tip, state.tip ? tipText(state.tip) : "");
    setText(ui.actionPrompt, state.actionPrompt);
    setClass(ui.actionPrompt, "show", Boolean(state.actionPrompt));
}

/** Every frame: the tip's visibility follows the screen, the hint follows the held key. */
export function renderHints(ui, state) {
    const hold = state.restartHold ?? 0;
    setClass(ui.restartHint, "show", hold > 0);
    // In steps of 10 %; above the pause overlay.
    if (hold > 0) setText(ui.restartHint, restartLabel(Math.min(10, Math.floor(hold * 10))));
    setClass(ui.tip, "show", Boolean(state.tip) && state.screen === "playing");
}
