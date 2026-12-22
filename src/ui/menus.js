/**
 * Main menu and pause card. Contract, district, score, cash and weather are not on the driving HUD; they are
 * shown here (and on the results screen).
 */
import { CAR_MODELS, CONTRACTS, DISTRICTS, REPUTATION_TIERS } from "../config.js";
import { inputDevice, promptKey, promptVersion } from "../inputGlyphs.js";
import { reputationTier } from "../progression.js";
import { setHTML, setHidden, setNumber, setText } from "./dom.js";
import { formatCash, formatInt, keyChanged } from "./format.js";

export const MENUS_MARKUP = `
    <div id="pauseOverlay" role="dialog" aria-modal="true" aria-labelledby="pauseTitle">
        <div class="pause-card">
            <h2 id="pauseTitle">PAUSE</h2>
            <dl class="pause-info">
                <dt>Punkte</dt><dd id="pauseScore">0</dd>
                <dt>Bank</dt><dd id="pauseCash">$0</dd>
                <dt>Rekord</dt><dd id="pauseBest">0</dd>
                <dt>Bezirk</dt><dd id="pauseDistrict"></dd>
                <dt>Wetter</dt><dd id="pauseWeather"></dd>
                <dt>Tagesziel</dt><dd id="pauseContract"></dd>
            </dl>
            <div class="menu-actions">
                <button id="pauseResumeBtn">Weiter</button>
                <button id="pauseSettingsBtn">Einstellungen</button>
                <button id="pauseRestartBtn">Neustart</button>
                <button id="pauseMenuBtn">Zum Menü</button>
                <button id="pauseSkipBtn" hidden>Tipps überspringen</button>
            </div>
            <span id="pauseHint"></span>
        </div>
    </div>

    <div id="mainMenu" class="menu-shell show">
        <section class="menu-panel">
            <h1 class="logo" aria-label="Street Heat"><span>STREET</span><span>HEAT</span></h1>
            <div class="menu-stats">
                <span>Rekord <strong id="menuBest">0</strong></span>
                <span>Bank <strong id="menuCash">$0</strong></span>
                <span>Auto <strong id="menuCar">Comet</strong></span>
            </div>
            <div class="menu-contract" id="menuContract"></div>
            <label class="menu-district">Startbezirk
                <select id="menuDistrict">
                    <option value="">Automatisch (niedrigster Ruf)</option>
                    ${DISTRICTS.map((district) => `<option value="${district.id}">${district.name}</option>`).join("")}
                </select>
            </label>
            <div class="menu-actions">
                <button id="startBtn">Run starten</button>
                <button id="garageBtn">Garage</button>
                <button id="menuSettingsBtn">Einstellungen</button>
                <button id="menuControlsBtn">Steuerung</button>
            </div>
        </section>
    </div>
`;

function currentContract(state, hud) {
    if (hud.contract?.id !== state.contract.id) hud.contract = CONTRACTS.find((item) => item.id === state.contract.id) ?? CONTRACTS[0];
    return hud.contract;
}

export function renderMainMenu(ui, state, hud) {
    setNumber(ui.menuBest, Math.round(state.bestScore), formatInt);
    setNumber(ui.menuCash, Math.round(state.cash), formatCash);
    setText(ui.menuCar, CAR_MODELS[state.playerModelIndex].name);
    if (keyChanged(hud.keys.menuDistrict, state.startDistrict)) ui.menuDistrict.value = state.startDistrict ?? "";
    const contract = currentContract(state, hud);
    const { progress, claimed } = state.contract;
    if (keyChanged(hud.keys.menuContract, contract, progress, claimed)) {
        setHTML(ui.menuContract, `
        <span>${contract.label}</span>
        <small>${contract.description}</small>
        <strong>${claimed ? "Abgeschlossen" : `${progress}/${contract.target} | $${contract.reward}`}</strong>
    `);
    }
}

export function renderPauseMenu(ui, state, hud) {
    const keys = hud.keys;
    setHidden(ui.pauseSkipBtn, !state.tip);
    setNumber(ui.pauseScore, Math.round(state.score), formatInt);
    setNumber(ui.pauseCash, Math.round(state.cash), formatCash);
    setNumber(ui.pauseBest, Math.round(state.bestScore), formatInt);
    const district = state.district;
    const tier = district ? reputationTier(state.reputation[district.id] ?? 0).index : -1;
    if (keyChanged(keys.district, district, tier)) {
        setText(ui.pauseDistrict, district ? `${district.name} · ${REPUTATION_TIERS[tier].name}` : "Downtown");
    }
    const time = state.time?.label ?? "Nacht";
    const weather = state.weather?.label ?? "Klar";
    if (keyChanged(keys.weather, time, weather)) setText(ui.pauseWeather, `${time} · ${weather}`);
    const contract = currentContract(state, hud);
    const { progress, claimed } = state.contract;
    if (keyChanged(keys.pauseContract, contract, progress, claimed)) {
        setText(ui.pauseContract, `${contract.label}: ${claimed ? "abgeschlossen" : `${progress}/${contract.target}`}`);
    }
    if (keyChanged(keys.pauseHint, promptVersion())) {
        // A touch player has no Esc key.
        setText(ui.pauseHint, inputDevice() === "touch" ? "Weiter antippen" : `${promptKey("pause")} oder Esc: Weiterfahren`);
    }
}
