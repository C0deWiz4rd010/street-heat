// Popup flashes (bounty, fail, drift, ...): two entries under the toasts, from 22 % of the height (UX-POPUP).
import { setClassName, setOpacity, setText } from "./dom.js";

export const POPUPS_MARKUP = `
    <div id="popups" data-hud-block="popups">
        <div id="popup" role="status" aria-live="polite"></div>
        <div id="popupPrev" aria-hidden="true"></div>
    </div>
`;

const POPUP_CLASSES = {};

/** Opacity fades at frame rate, class and text only change with the popup. */
function renderPopup(element, popup) {
    if (popup.timer > 0) {
        setText(element, popup.text);
        setClassName(element, POPUP_CLASSES[popup.type] ?? (POPUP_CLASSES[popup.type] = `popup-show popup-${popup.type}`));
        setOpacity(element, Math.min(1, popup.timer * 2));
    } else {
        setClassName(element, "");
        setText(element, "");
    }
}

export function renderPopups(ui, popups) {
    renderPopup(ui.popup, popups[0]);
    renderPopup(ui.popupPrev, popups[1]);
}
