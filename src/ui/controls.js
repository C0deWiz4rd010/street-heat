// The controls dialog: built from the action list and promptKey when it opens, so it follows rebinding and device.
import { ACTION_LABELS, DEFAULT_BINDINGS } from "../bindings.js";
import { inputDevice, promptKey } from "../inputGlyphs.js";
import { setHTML, setText } from "./dom.js";

export const CONTROLS_MARKUP = `
    <div id="controlsPanel" class="modal" role="dialog" aria-modal="true" aria-labelledby="controlsTitle" hidden>
        <div class="modal-card">
            <h2 id="controlsTitle">Steuerung</h2>
            <p class="hint" id="controlsHint"></p>
            <dl class="controls-list" id="controlsList"></dl>
            <div class="modal-actions"><button id="controlsCloseBtn">Schließen</button></div>
        </div>
    </div>
`;

const DEVICE_NAMES = { keyboard: "Tastatur", pad: "Controller", touch: "Touch" };
// Touch has no button for these.
const NOT_ON_TOUCH = ["garage", "camera"];

/** [key, what it does] rows for the device used last. */
export function controlRows(device = inputDevice()) {
    const rows = Object.keys(DEFAULT_BINDINGS)
        .filter((action) => !(device === "touch" && NOT_ON_TOUCH.includes(action)))
        .map((action) => [promptKey(action, device), ACTION_LABELS[action]]);
    const picks = ["job1", "job2", "job3"].map((action) => promptKey(action, device));
    rows.push([promptKey("phone", device), device === "touch" ? "Auftragsliste öffnen und schließen" : "Auftragsliste (halten)"]);
    rows.push([device === "touch" ? "Angebot antippen" : picks.join(" / "), "Auftrag wählen"]);
    rows.push([device === "keyboard" ? `${promptKey("pause", device)} / Esc` : promptKey("pause", device), "Pause"]);
    if (device === "keyboard") {
        rows.push([`${promptKey("restart", device)} (halten)`, "Run neu starten, ungesicherte Beute verfällt"]);
        rows.push(["Pfeiltasten", "Fahren und lenken"]);
        rows.push(["F3 / F4", "Debug / Grafikstufe"]);
    }
    if (device === "pad") rows.push(["D-Pad, A, B", "Menüs bedienen, bestätigen, zurück"]);
    return rows;
}

export function renderControls(ui) {
    const device = inputDevice();
    setText(ui.controlsHint, `Anzeige für: ${DEVICE_NAMES[device]}`);
    setHTML(ui.controlsList, controlRows(device).map(([key, label]) => `<dt>${key}</dt><dd>${label}</dd>`).join(""));
}
