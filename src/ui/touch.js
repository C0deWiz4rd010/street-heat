// On-screen stick and buttons (input.js reads them through data-key).
import { TOUCH_LABELS } from "../inputGlyphs.js";
import { setHidden } from "./dom.js";

export const TOUCH_MARKUP = `
    <div id="touchControls" aria-label="Touch-Steuerung">
        <div id="stick" class="stick" data-hud-block="stick" role="application" aria-label="Lenk-Stick: nach oben Gas, nach unten Bremsen, seitlich Lenken">
            <div id="stickKnob" class="stick-knob"></div>
        </div>
        <div class="touch-actions" data-hud-block="touch">
            <button data-key="p" aria-label="Pause" class="touch-pause">${TOUCH_LABELS.pause}</button>
            <button data-key="shift" aria-label="Nitro">${TOUCH_LABELS.nitro}</button>
            <button data-key=" " aria-label="Drift">${TOUCH_LABELS.handbrake}</button>
            <button data-key="q" aria-label="Provozieren">${TOUCH_LABELS.provoke}</button>
            <button data-key="e" aria-label="Interagieren">${TOUCH_LABELS.interact}</button>
            <button data-key="f" aria-label="Weiterziehen" class="touch-push" hidden>${TOUCH_LABELS.push}</button>
            <button type="button" id="phoneBtn" aria-label="Aufträge">${TOUCH_LABELS.phone}</button>
        </div>
    </div>
`;

/** Touch has no push key: the button shows only while a hot drop is on offer, in the job button's place. */
export function renderTouch(ui, state) {
    const mission = state.mission;
    const push = mission.turnInReady && !mission.failed && mission.riskLevel < mission.maxRiskLevel;
    setHidden(ui.touchPush, !push);
    setHidden(ui.phoneBtn, push);
}
