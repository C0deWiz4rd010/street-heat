import { LOOK_GROUPS, isUnlocked } from "./data/looks.js";
import { carRequirement, reputationTier } from "./progression.js";
import { clamp } from "./util/math.js";
import { minimapArrowAngle, worldToMinimap } from "./util/minimap.js";
import { maxHealth, nitroCapacity, upgradeCost } from "./economy.js";
import { REPUTATION_TIERS } from "./config.js";
import { ACHIEVEMENTS, COMBO_TIERS, CONFIG, CAR_MODELS, CONTRACTS, UPGRADES } from "./config.js";
import { profiler } from "./core/profiler.js";
import { setAttr, setClass, setClassName, setHTML, setHidden, setNumber, setOpacity, setScaleX, setText } from "./ui/dom.js";
import { inRun, syncScreenDom } from "./core/screens.js";
import { RUN_RULES } from "./game/run.js";

// Colours come from the CSS tokens (:root) so the HUD canvas and the stylesheet stay in sync.
const palette = {};
function tok(name, fallback) {
    if (!palette[name]) palette[name] = getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim() || fallback;
    return palette[name];
}

export function mountHud(root) {
    root.innerHTML = `
        <div id="hud">
            <div class="left-stack">
                <section class="panel score-panel">
                    <div class="label">Score</div>
                    <div class="score-row">
                        <div id="score">0</div>
                        <div id="cash">$0</div>
                    </div>
                    <div class="score-subrow">
                        <span>Best</span>
                        <strong id="bestScore">0</strong>
                    </div>
                    <div class="label" id="nearestPoi">Downtown | 0 m</div>
                    <div class="meta-row">
                        <span id="districtName">Downtown</span>
                        <strong id="weatherName">Klar</strong>
                    </div>
                </section>

                <section class="panel mission-panel">
                    <div class="label">Aktive Mission</div>
                    <div id="missionTitle">Street Run</div>
                    <div id="missionText">Sammle Beute und bleib in Bewegung.</div>
                    <div class="mission-target" id="missionTarget">Ziel wird markiert</div>
                    <div class="mission-bonus" id="missionBonus">Bonusziel wird geladen</div>
                    <div class="progress-track">
                        <div class="progress-fill" id="missionFill"></div>
                    </div>
                </section>
            </div>

            <div class="center-strip">
                <div class="tacho-chip">
                    <span class="label">Tempo</span>
                    <canvas id="tacho" width="120" height="62"></canvas>
                </div>
                <div class="chip">
                    <span class="label">Heat</span>
                    <div class="wanted-stars" id="stars" role="img" aria-label="Heat 0 von 5"><span>\u2606</span><span>\u2606</span><span>\u2606</span><span>\u2606</span><span>\u2606</span></div>
                </div>
                <div class="chip combo-chip" id="comboChip">
                    <span class="label">Combo</span>
                    <strong id="comboValue">x1.0</strong>
                    <small class="combo-name" id="comboName"></small>
                    <i class="combo-bar"><b id="comboFill"></b></i>
                </div>
                <div class="chip drift-chip" id="driftChip">
                    <span class="label">Drift</span>
                    <strong id="driftValue">0</strong>
                </div>
                <div class="chip car-chip">
                    <span class="label">Auto</span>
                    <strong id="carName">Comet</strong>
                    <small class="run-loot" id="lootText"></small>
                    <i class="combo-bar bust-bar" id="bustBar"><b id="bustFill"></b></i>
                </div>
            </div>

            <div class="right-stack">
                <section class="panel right-panel">
                    <div class="bar-block">
                        <div class="bar-head">
                            <span class="label">Karosserie</span>
                            <span class="bar-value" id="healthText">100%</span>
                        </div>
                        <div class="bar-track"><div class="bar-fill" id="healthFill"></div></div>
                    </div>
                    <div class="bar-block">
                        <div class="bar-head">
                            <span class="label">Nitro</span>
                            <span class="bar-value" id="nitroText">0%</span>
                        </div>
                        <div class="bar-track"><div class="bar-fill" id="nitroFill"></div></div>
                    </div>
                    <div class="bar-block">
                        <div class="bar-head">
                            <span class="label">Fahndung</span>
                            <span class="bar-value" id="wantedText">CLEAR</span>
                        </div>
                        <div class="bar-track"><div class="bar-fill" id="heatFill"></div></div>
                    </div>
                    <div class="event-strip">
                        <span id="eventLabel">Ruhige Straßen</span>
                        <strong id="eventTimer">--</strong>
                    </div>
                    <div class="contract-strip">
                        <span id="contractLabel">Contract</span>
                        <strong id="contractProgress">0/0</strong>
                    </div>
                    <canvas id="minimap" width="220" height="184"></canvas>
                </section>
            </div>
        </div>

        <button id="muteBtn" class="mute-btn" aria-label="Ton an/aus" title="Ton an/aus">&#128266;</button>

        <div id="popup" role="status" aria-live="polite"></div>
        <div id="actionPrompt"></div>
        <div id="restartHint" role="status"></div>
        <div id="status" role="status" aria-live="polite">Direkt im Spiel. Fahre los.</div>
        <div id="tip" role="status" aria-live="polite"></div>

        <div id="touchControls" aria-label="Touch-Steuerung">
            <div id="stick" class="stick" role="application" aria-label="Lenk-Stick: nach oben Gas, nach unten Bremsen, seitlich Lenken">
                <div id="stickKnob" class="stick-knob"></div>
            </div>
            <div class="touch-actions">
                <button data-key="p" aria-label="Pause" class="touch-pause">II</button>
                <button data-key="shift" aria-label="Nitro">N2O</button>
                <button data-key=" " aria-label="Drift">DR</button>
                <button data-key="q" aria-label="Provoke">PRO</button>
                <button data-key="e" aria-label="Interagieren">E</button>
            </div>
        </div>

        <div id="pauseOverlay" role="dialog" aria-modal="true" aria-labelledby="pauseTitle">
            <div class="pause-card">
                <h2 id="pauseTitle">PAUSE</h2>
                <div class="menu-actions">
                    <button id="pauseResumeBtn">Weiter</button>
                    <button id="pauseSettingsBtn">Einstellungen</button>
                    <button id="pauseRestartBtn">Neustart</button>
                    <button id="pauseMenuBtn">Zum Menü</button>
                </div>
                <span>P oder Esc: Weiterfahren</span>
            </div>
        </div>

        <div id="mainMenu" class="menu-shell show">
            <section class="menu-panel">
                <h1 class="logo" aria-label="Street Heat"><span>STREET</span><span>HEAT</span></h1>
                <div class="menu-stats">
                    <span>Best <strong id="menuBest">0</strong></span>
                    <span>Bank <strong id="menuCash">$0</strong></span>
                    <span>Auto <strong id="menuCar">Comet</strong></span>
                </div>
                <div class="menu-contract" id="menuContract"></div>
                <div class="menu-actions">
                    <button id="startBtn">Run starten</button>
                    <button id="garageBtn">Garage</button>
                    <button id="menuSettingsBtn">Einstellungen</button>
                    <button id="menuControlsBtn">Steuerung</button>
                    <button id="wipeProfileBtn">Profil löschen</button>
                </div>
            </section>
        </div>

        <div id="garagePanel" class="side-drawer">
            <div class="drawer-head">
                <div>
                    <div class="label">Garage</div>
                    <h2>Fuhrpark & Upgrades</h2>
                </div>
                <button id="closeGarageBtn" aria-label="Garage schließen">X</button>
            </div>
            <div class="garage-cash">Bank <strong id="garageCash">$0</strong></div>
            <div class="garage-grid" id="carList"></div>
            <div class="look-studio">
                <div class="look-preview">
                    <canvas id="garagePreview" width="360" height="220" aria-label="3D-Vorschau, ziehen zum Drehen"></canvas>
                    <small>Ziehen oder Pfeiltasten zum Drehen</small>
                </div>
                <div class="look-groups" id="lookList"></div>
            </div>
            <div class="garage-upgrades" id="upgradeList"></div>
            <div class="achievement-list" id="achievementList"></div>
        </div>

        <div id="debugPanel"></div>

        <div id="gameOver" role="dialog" aria-labelledby="gameOverTitle">
            <h2 id="gameOverTitle">GAME OVER</h2>
            <div id="finalScore">Score: 0</div>
            <div id="finalStats"></div>
            <div class="menu-actions row">
                <button id="restartBtn">Nochmal</button>
                <button id="gameOverGarageBtn">Garage</button>
                <button id="gameOverMenuBtn">Menü</button>
            </div>
        </div>

        <div id="settingsPanel" class="modal" role="dialog" aria-modal="true" aria-labelledby="settingsTitle" hidden>
            <div class="modal-card">
                <h2 id="settingsTitle">Einstellungen</h2>
                <label>Gesamtlautstärke <input type="range" id="setMaster" min="0" max="1" step="0.05"></label>
                <label>Musik <input type="range" id="setMusic" min="0" max="1" step="0.05"></label>
                <label>Effekte <input type="range" id="setSfx" min="0" max="1" step="0.05"></label>
                <label>Grafikqualität
                    <select id="setQuality">
                        <option value="auto">Automatisch</option>
                        <option value="high">Hoch</option>
                        <option value="low">Niedrig</option>
                        <option value="mobile">Mobil</option>
                    </select>
                </label>
                <label>Kamera
                    <select id="setCamera">
                        <option value="near">Nah</option>
                        <option value="normal">Normal</option>
                        <option value="far">Weit</option>
                    </select>
                </label>
                <label>Kamera-Ausrichtung
                    <select id="setCameraView">
                        <option value="chase">Verfolger (Fahrtrichtung)</option>
                        <option value="north">Norden oben</option>
                    </select>
                </label>
                <label>Screen-Shake <input type="range" id="setShake" min="0" max="1.5" step="0.1"></label>
                <label class="check"><input type="checkbox" id="setFrameCap"> Bildrate begrenzen (30 FPS)</label>
                <label class="check"><input type="checkbox" id="setReduced"> Reduzierte Bewegung</label>
                <label class="check"><input type="checkbox" id="setMuted"> Ton aus</label>
                <fieldset class="bindings">
                    <legend>Tastenbelegung</legend>
                    <div id="bindingList"></div>
                    <button id="bindingReset" type="button">Standard</button>
                </fieldset>
                <div class="modal-actions">
                    <button id="setOnboarding">Tutorial zurücksetzen</button>
                    <button id="settingsCloseBtn">Schließen</button>
                </div>
            </div>
        </div>

        <div id="controlsPanel" class="modal" role="dialog" aria-modal="true" aria-labelledby="controlsTitle" hidden>
            <div class="modal-card">
                <h2 id="controlsTitle">Steuerung</h2>
                <dl class="controls-list">
                    <dt>W / ↑</dt><dd>Gas</dd>
                    <dt>S / ↓</dt><dd>Bremsen, Rückwärts</dd>
                    <dt>A D / ← →</dt><dd>Lenken</dd>
                    <dt>Leertaste</dt><dd>Handbremse und Drift</dd>
                    <dt>Shift</dt><dd>Nitro</dd>
                    <dt>Q</dt><dd>Provoke (Heat +1, mehr Punkte und Cash)</dd>
                    <dt>E</dt><dd>Interagieren (Garage, Abgabe)</dd>
                    <dt>G</dt><dd>Garage</dd>
                    <dt>C</dt><dd>Kamera wechseln</dd>
                    <dt>P / Esc</dt><dd>Pause</dd>
                    <dt>R (halten)</dt><dd>Run neu starten, ungesicherte Beute verfällt</dd>
                    <dt>F3 / F4</dt><dd>Debug / Grafikstufe</dd>
                    <dt>Controller</dt><dd>RT Gas, LT Bremse, Stick lenken, A Nitro, B Handbremse, X Interagieren, Y Provoke, Back Kamera, L3 Garage, Start Pause. D-Pad bedient die Menüs, A bestätigt, B geht zurück.</dd>
                </dl>
                <div class="modal-actions"><button id="controlsCloseBtn">Schließen</button></div>
            </div>
        </div>

        <div id="confirmPanel" class="modal" role="alertdialog" aria-modal="true" aria-labelledby="confirmTitle" hidden>
            <div class="modal-card">
                <h2 id="confirmTitle">Profil löschen?</h2>
                <p>Cash, Autos, Upgrades, Ruf und Tags gehen unwiderruflich verloren.</p>
                <div class="modal-actions">
                    <button id="confirmNoBtn">Abbrechen</button>
                    <button id="confirmYesBtn" class="danger">Ja, löschen</button>
                </div>
            </div>
        </div>
    `;

    const minimap = document.getElementById("minimap");
    const tacho = document.getElementById("tacho");
    return {
        score: document.getElementById("score"),
        bestScore: document.getElementById("bestScore"),
        cash: document.getElementById("cash"),
        nearestPoi: document.getElementById("nearestPoi"),
        districtName: document.getElementById("districtName"),
        weatherName: document.getElementById("weatherName"),
        missionTitle: document.getElementById("missionTitle"),
        missionText: document.getElementById("missionText"),
        missionTarget: document.getElementById("missionTarget"),
        missionBonus: document.getElementById("missionBonus"),
        missionFill: document.getElementById("missionFill"),
        tacho,
        tachoCtx: tacho.getContext("2d"),
        stars: document.getElementById("stars"),
        starIcons: [...document.getElementById("stars").querySelectorAll("span")],
        comboChip: document.getElementById("comboChip"),
        comboValue: document.getElementById("comboValue"),
        comboName: document.getElementById("comboName"),
        comboFill: document.getElementById("comboFill"),
        driftChip: document.getElementById("driftChip"),
        driftValue: document.getElementById("driftValue"),
        carName: document.getElementById("carName"),
        lootText: document.getElementById("lootText"),
        bustBar: document.getElementById("bustBar"),
        bustFill: document.getElementById("bustFill"),
        restartHint: document.getElementById("restartHint"),
        gameOverTitle: document.getElementById("gameOverTitle"),
        healthText: document.getElementById("healthText"),
        healthFill: document.getElementById("healthFill"),
        nitroText: document.getElementById("nitroText"),
        nitroFill: document.getElementById("nitroFill"),
        wantedText: document.getElementById("wantedText"),
        heatFill: document.getElementById("heatFill"),
        eventLabel: document.getElementById("eventLabel"),
        eventTimer: document.getElementById("eventTimer"),
        contractLabel: document.getElementById("contractLabel"),
        contractProgress: document.getElementById("contractProgress"),
        minimap,
        mapContext: minimap.getContext("2d"),
        popup: document.getElementById("popup"),
        muteBtn: document.getElementById("muteBtn"),
        actionPrompt: document.getElementById("actionPrompt"),
        status: document.getElementById("status"),
        pauseOverlay: document.getElementById("pauseOverlay"),
        mainMenu: document.getElementById("mainMenu"),
        menuBest: document.getElementById("menuBest"),
        menuCash: document.getElementById("menuCash"),
        menuCar: document.getElementById("menuCar"),
        menuContract: document.getElementById("menuContract"),
        startBtn: document.getElementById("startBtn"),
        garageBtn: document.getElementById("garageBtn"),
        wipeProfileBtn: document.getElementById("wipeProfileBtn"),
        menuSettingsBtn: document.getElementById("menuSettingsBtn"),
        menuControlsBtn: document.getElementById("menuControlsBtn"),
        pauseResumeBtn: document.getElementById("pauseResumeBtn"),
        pauseSettingsBtn: document.getElementById("pauseSettingsBtn"),
        pauseRestartBtn: document.getElementById("pauseRestartBtn"),
        pauseMenuBtn: document.getElementById("pauseMenuBtn"),
        gameOverGarageBtn: document.getElementById("gameOverGarageBtn"),
        gameOverMenuBtn: document.getElementById("gameOverMenuBtn"),
        tip: document.getElementById("tip"),
        settingsPanel: document.getElementById("settingsPanel"),
        controlsPanel: document.getElementById("controlsPanel"),
        confirmPanel: document.getElementById("confirmPanel"),
        garagePanel: document.getElementById("garagePanel"),
        closeGarageBtn: document.getElementById("closeGarageBtn"),
        garageCash: document.getElementById("garageCash"),
        carList: document.getElementById("carList"),
        lookList: document.getElementById("lookList"),
        garagePreview: document.getElementById("garagePreview"),
        upgradeList: document.getElementById("upgradeList"),
        achievementList: document.getElementById("achievementList"),
        debugPanel: document.getElementById("debugPanel"),
        gameOver: document.getElementById("gameOver"),
        finalScore: document.getElementById("finalScore"),
        finalStats: document.getElementById("finalStats"),
        restartBtn: document.getElementById("restartBtn"),
    };
}

// Modal handling: focus moves into the dialog, Tab stays inside, Esc/close restores focus.
const modalStack = [];

export function topModalPanel() {
    return modalStack.at(-1)?.panel ?? null;
}

export function isModalOpen() {
    return modalStack.length > 0;
}

export function openModal(panel) {
    if (!panel.hidden) return;
    panel.hidden = false;
    modalStack.push({ panel, returnTo: document.activeElement });
    panel.querySelector("input, select, button")?.focus();
}

export function closeModal(panel) {
    const index = modalStack.findIndex((entry) => entry.panel === panel);
    if (index < 0) return;
    const [entry] = modalStack.splice(index, 1);
    panel.hidden = true;
    entry.returnTo?.focus?.();
}

export function closeTopModal() {
    const top = modalStack.at(-1);
    if (top) closeModal(top.panel);
    return Boolean(top);
}

window.addEventListener("keydown", (event) => {
    if (!modalStack.length) return;
    // While a key is being captured for rebinding, the input layer takes the key.
    if (document.body.dataset.capturing === "1") return;
    if (event.key === "Escape") {
        event.preventDefault();
        event.stopImmediatePropagation();
        closeTopModal();
        return;
    }
    if (event.key === "Tab") {
        const focusable = [...modalStack.at(-1).panel.querySelectorAll("input, select, button")].filter((el) => !el.disabled);
        if (!focusable.length) return;
        const first = focusable[0];
        const last = focusable.at(-1);
        if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus();
        }
    }
    // Keep game keys (Space, arrows, letters) from steering the car behind an open dialog.
    if (event.key !== "Tab") event.stopImmediatePropagation();
}, true);

// Text, bars, tacho and minimap refresh at 30 Hz; popup fades and screen switches follow every frame (PERF-R3, PERF-R7).
export const HUD_HZ = 30;
const HUD_INTERVAL = 1 / HUD_HZ;

// Created once (PERF-R3): Intl formatting per call is expensive, and these only run when the number changed.
const NUM = new Intl.NumberFormat("de-DE");
const formatInt = (value) => NUM.format(value);
const formatCash = (value) => `$${NUM.format(value)}`;
const formatSeconds = (value) => `${value}s`;
const COMBO_TIERS_DESC = [...COMBO_TIERS].reverse();
const HEAT_LABELS = [0, 1, 2, 3, 4, 5].map((level) => `Heat ${level} von 5`);
const POPUP_CLASSES = {};
// Escape status next to the heat tier (UX-ESCAPE-1): seen by a cop, or being searched for.
const ESCAPE_LABELS = { CHASE: "GESEHEN", SEARCH: "SUCHE" };
const RESTART_LABELS = Array.from({ length: 11 }, (_, i) => `R halten für Neustart … ${i * 10} %`);
const formatLoot = (value) => `Beute $${NUM.format(value)}`;
/** Results screen: title and reason per ending (game/run.js). */
const RUN_ENDINGS = {
    busted: { title: "VERHAFTET", reason: "Die Polizei hat dich festgesetzt. Die ganze Beute ist weg." },
    wrecked: { title: "TOTALSCHADEN", reason: "Dein Wagen ist Schrott. Ein Viertel der Beute konntest du retten." },
    dawn: { title: "MORGENGRAUEN", reason: "Du hast die Nacht überstanden. Alle Beute ist gesichert, 10 % Zuschlag inklusive." },
};

/** Per-HUD scratch state: the 30 Hz clock, the screen last rendered and the change keys of composite texts. */
function hudState(ui) {
    if (!ui._hud) {
        const slot = () => ({ a: undefined, b: undefined, c: undefined, d: undefined, e: undefined, f: undefined });
        ui._hud = {
            timer: 0,
            ticks: 0,
            screen: null,
            heatLevel: -1,
            contract: null,
            garageKey: null,
            nearest: { poi: null, distance: 0 },
            tacho: { kmh: -1, ratio: -1, nitro: -1, nitroActive: null },
            keys: {
                district: slot(), weather: slot(), health: slot(), nitro: slot(), combo: slot(),
                poi: slot(), target: slot(), bonus: slot(), title: slot(), text: slot(),
                contract: slot(), menuContract: slot(), wanted: slot(),
            },
        };
    }
    return ui._hud;
}

/** True when any value differs from the ones stored in `slot` (and stores them). Allocation-free. */
function keyChanged(slot, a, b, c, d, e, f) {
    if (slot.a === a && slot.b === b && slot.c === c && slot.d === d && slot.e === e && slot.f === f) return false;
    slot.a = a;
    slot.b = b;
    slot.c = c;
    slot.d = d;
    slot.e = e;
    slot.f = f;
    return true;
}

/**
 * The HUD for one frame. `view` holds { world, traffic, police, roadblocks, eventPickups, hazards, helicopter }.
 * `dt` drives the 30 Hz clock; without it (reset) everything renders at once. A screen change also renders at once.
 * Garage and menu panels are only built while their screen is up (PERF-R2).
 */
export function renderHud(ui, state, view, dt) {
    const hud = hudState(ui);
    const screenChanged = hud.screen !== state.screen;
    if (screenChanged) {
        hud.screen = state.screen;
        // Opening the garage always starts from a fresh build.
        hud.garageKey = null;
    }
    const force = dt === undefined || screenChanged;
    if (!force) hud.timer += dt;
    if (force || hud.timer >= HUD_INTERVAL - 1e-6) {
        hud.timer = force ? 0 : Math.min(hud.timer - HUD_INTERVAL, HUD_INTERVAL);
        hud.ticks += 1;
        const selectedCar = CAR_MODELS[state.playerModelIndex];
        renderHudText(ui, state, hud, selectedCar, view.world.pointsOfInterest);
        renderTacho(ui, state, selectedCar, hud);
        if (state.screen === "menu") renderProfileHud(ui, state, hud);
        if (state.screen === "garage") renderGarageHud(ui, state, hud);
        // The minimap is measured on its own; the caller measures the rest of the HUD as "hud".
        // It only moves while driving; other screens draw it once when they open.
        if (force || state.screen === "playing") {
            profiler.end("hud");
            profiler.begin("minimap");
            renderMinimap(ui, state, view);
            profiler.end("minimap");
            profiler.begin("hud");
        }
    }
    renderPopup(ui, state);
    renderRestartHint(ui, state);
    renderDebug(ui, state);
    setClass(ui.tip, "show", Boolean(state.tip) && state.screen === "playing");
    syncScreenDom(ui, state.screen);
}

function renderHudText(ui, state, hud, selectedCar, pois) {
    const player = state.player;
    const keys = hud.keys;
    setNumber(ui.score, Math.round(state.score), formatInt);
    setNumber(ui.bestScore, Math.round(state.bestScore), formatInt);
    setNumber(ui.cash, Math.round(state.cash), formatCash);
    setText(ui.carName, selectedCar.name);

    const district = state.district;
    const tierIndex = district ? reputationTier(state.reputation[district.id] ?? 0).index : -1;
    if (keyChanged(keys.district, district, tierIndex)) {
        setText(ui.districtName, district ? `${district.name} · ${REPUTATION_TIERS[tierIndex].name}` : "Downtown");
    }
    const timeLabel = state.time?.label ?? "Nacht";
    const weatherLabel = state.weather?.label ?? "Klar";
    if (keyChanged(keys.weather, timeLabel, weatherLabel)) setText(ui.weatherName, `${timeLabel} | ${weatherLabel}`);

    const healthMax = maxHealth(state.upgrades);
    const nitroMax = nitroCapacity(state.upgrades);
    const health = Math.round(player.health);
    const nitro = Math.round(player.nitro);
    if (keyChanged(keys.health, health, healthMax)) setText(ui.healthText, `${health}/${healthMax}`);
    setScaleX(ui.healthFill, player.health / healthMax);
    if (keyChanged(keys.nitro, nitro, nitroMax)) setText(ui.nitroText, `${nitro}/${nitroMax}`);
    setScaleX(ui.nitroFill, player.nitro / nitroMax);
    const wanted = state.wanted;
    if (keyChanged(keys.wanted, wanted.tier, wanted.status)) {
        const label = wanted.tier ?? wanted.status;
        const sight = ESCAPE_LABELS[wanted.status];
        setText(ui.wantedText, sight ? `${label} · ${sight}` : label);
    }
    renderRun(ui, state);
    setScaleX(ui.heatFill, state.wanted.level / 5);
    renderHeatStars(ui, state.wanted.level, hud);

    const combo = state.combo;
    const comboLive = combo.timer > 0;
    const multiplierTenths = Math.round(combo.multiplier * 10);
    if (keyChanged(keys.combo, multiplierTenths)) setText(ui.comboValue, `x${(multiplierTenths / 10).toFixed(1)}`);
    setClass(ui.comboChip, "live", comboLive);
    setText(ui.comboName, comboLive ? comboTierName(combo.chain) : "");
    setScaleX(ui.comboFill, comboLive ? combo.timer / (combo.maxTimer || 4.2) : 0);
    setNumber(ui.driftValue, Math.round(combo.driftScore));
    setClass(ui.driftChip, "live", player.drift > 0);

    const nearest = nearestPoi(pois, player, hud.nearest);
    const poiDistance = Math.round(nearest.distance);
    if (keyChanged(keys.poi, nearest.poi, poiDistance)) setText(ui.nearestPoi, `${nearest.poi.name} | ${poiDistance} m`);
    renderMissionHud(ui, state, keys);
    renderEventHud(ui, state);
    renderContractHud(ui, state, hud);

    setText(ui.status, state.statusMessage);
    setOpacity(ui.status, state.statusTimer > 0 ? 1 : 0);
    setText(ui.tip, state.tip ?? "");
    setText(ui.actionPrompt, state.actionPrompt);
    setClass(ui.actionPrompt, "show", Boolean(state.actionPrompt));
}

function comboTierName(chain) {
    for (let i = 0; i < COMBO_TIERS_DESC.length; i += 1) {
        if (chain >= COMBO_TIERS_DESC[i].chain) return COMBO_TIERS_DESC[i].name;
    }
    return "";
}

/** The run adapter in the car chip: unsecured loot and, while cops hold the car, the arrest bar. */
function renderRun(ui, state) {
    setNumber(ui.lootText, state.run.loot, formatLoot);
    const bust = state.run.bust / RUN_RULES.bustSeconds;
    setClass(ui.bustBar, "show", bust > 0);
    setScaleX(ui.bustFill, bust);
}

/** Hint while R is held, in steps of 10 %; above the pause overlay. */
function renderRestartHint(ui, state) {
    const hold = state.restartHold ?? 0;
    setClass(ui.restartHint, "show", hold > 0);
    if (hold > 0) setText(ui.restartHint, RESTART_LABELS[Math.min(10, Math.floor(hold * 10))]);
}

/** Five fixed star spans; a heat change toggles classes and glyphs, never innerHTML. */
function renderHeatStars(ui, level, hud) {
    if (hud.heatLevel === level) return;
    hud.heatLevel = level;
    const icons = ui.starIcons;
    for (let index = 0; index < icons.length; index += 1) {
        const active = index < level;
        setClass(icons[index], "active", active);
        setText(icons[index], active ? "\u2605" : "\u2606");
    }
    setAttr(ui.stars, "aria-label", HEAT_LABELS[Math.max(0, Math.min(5, level))]);
    setClass(ui.stars.parentElement, "heat-critical", level >= 4);
}

/** Popup flash (near-miss, drift, ...): opacity fades at frame rate, class and text only change with the popup. */
function renderPopup(ui, state) {
    const popup = state.popup;
    if (popup && popup.timer > 0) {
        setText(ui.popup, popup.text);
        setClassName(ui.popup, POPUP_CLASSES[popup.type] ?? (POPUP_CLASSES[popup.type] = `popup-show popup-${popup.type}`));
        setOpacity(ui.popup, Math.min(1, popup.timer * 2));
    } else {
        setClassName(ui.popup, "");
        setText(ui.popup, "");
    }
}

const BREAKDOWN_LABELS = {
    drift: "Drift",
    nearMiss: "Near-Miss & Close Calls",
    pickups: "Pickups",
    props: "Zerstörte Props",
    missions: "Missionen",
    events: "Events",
    escape: "Flucht",
    other: "Sonstiges",
};

function runSummary(run, cash) {
    const rows = [
        ["Im Versteck gesichert", run.banked - run.secured],
        ["Am Ende gesichert", run.secured - run.bonus],
        ["Morgengrauen-Zuschlag", run.bonus],
        ["Verlorene Beute", run.lost],
    ]
        .filter(([, value]) => value > 0)
        .map(([label, value]) => `<li><span>${label}</span><b>$${NUM.format(value)}</b></li>`)
        .join("");
    return `<ul class="run-breakdown run-money">${rows}</ul><p class="run-cash">Heute auf die Bank: <b>$${NUM.format(run.banked)}</b> · Kontostand: <b>$${NUM.format(Math.round(cash))}</b></p>`;
}

export function showGameOver(ui, state) {
    const ending = RUN_ENDINGS[state.run.result];
    setText(ui.gameOverTitle, ending?.title ?? "GAME OVER");
    setText(ui.finalScore, `Score: ${NUM.format(Math.round(state.score))}${state.stats.newRecord ? "  ★ NEUER REKORD" : ""}`);
    const rows = Object.entries(state.stats.breakdown)
        .filter(([, value]) => value > 0.5)
        .sort((a, b) => b[1] - a[1])
        .map(([key, value]) => `<li><span>${BREAKDOWN_LABELS[key] ?? key}</span><b>${NUM.format(Math.round(value))}</b></li>`)
        .join("");
    const unlocked = state.stats.unlocked.length ? `<p class="run-unlocked">Achievements: ${state.stats.unlocked.join(", ")}</p>` : "";
    setHTML(ui.finalStats, `
        ${ending ? `<p class="run-reason">${ending.reason}</p>` : ""}
        ${runSummary(state.run, state.cash)}
        <p>${state.stats.missions} Missionen | ${state.stats.pickups} Pickups | ${state.stats.propsDestroyed} Props | Beste Combo ${state.combo.best}</p>
        <ul class="run-breakdown">${rows}</ul>
        <p class="run-cash">Verdientes Cash: <b>$${NUM.format(Math.round(state.stats.cashEarned))}</b></p>
        ${unlocked}`);
    setClass(ui.gameOver, "show", true);
}

// Tacho arc colours, built once per hue (the redraw must not format colour strings).
const HOT_COLORS = [];
const WARM_COLORS = [];

function tachoColor(ratio) {
    if (ratio > 0.8) {
        const hue = Math.round(16 - ratio * 16);
        return HOT_COLORS[hue] ?? (HOT_COLORS[hue] = `hsl(${hue},100%,60%)`);
    }
    if (ratio > 0.5) {
        const hue = Math.round(48 - (ratio - 0.5) * 64);
        return WARM_COLORS[hue] ?? (WARM_COLORS[hue] = `hsl(${hue},100%,62%)`);
    }
    return tok("blue", "#63c8ff");
}

/** Redrawn on the 30 Hz tick, and only when speed, nitro or the nitro state changed. Glow without shadowBlur (PERF-R7). */
function renderTacho(ui, state, carModel, hud) {
    const player = state.player;
    const speedMag = inRun(state.screen) ? (player.speedMag ?? Math.abs(player.speed)) : 0;
    const kmh = Math.round(Math.abs(player.speed) * 12);
    const ratioStep = Math.round(Math.min(1, speedMag / (carModel.maxSpeed * 1.15)) * 200);
    const nitroStep = Math.round(clamp(player.nitro / nitroCapacity(state.upgrades), 0, 1) * 100);
    const nitroActive = Boolean(player.nitroActive);
    const last = hud.tacho;
    if (last.kmh === kmh && last.ratio === ratioStep && last.nitro === nitroStep && last.nitroActive === nitroActive) return;
    last.kmh = kmh;
    last.ratio = ratioStep;
    last.nitro = nitroStep;
    last.nitroActive = nitroActive;

    const ctx = ui.tachoCtx;
    const w = ui.tacho.width;
    const h = ui.tacho.height;
    ctx.clearRect(0, 0, w, h);
    const ratio = ratioStep / 200;
    const cx = w / 2;
    const cy = h - 10;
    const radius = 46;
    const startAngle = Math.PI;
    const sweepAngle = Math.PI;
    const endAngle = startAngle + sweepAngle;

    ctx.lineWidth = 7;
    ctx.lineCap = "round";

    // Track
    ctx.strokeStyle = "rgba(255,255,255,0.1)";
    ctx.beginPath();
    ctx.arc(cx, cy, radius, startAngle, endAngle);
    ctx.stroke();

    // Fill arc: colour shifts red above 80 %. Above 75 % a wider, translucent stroke underneath is the glow.
    const fillEnd = startAngle + sweepAngle * ratio;
    const arcColor = tachoColor(ratio);
    ctx.strokeStyle = arcColor;
    if (ratio > 0.75) {
        ctx.globalAlpha = 0.35;
        ctx.lineWidth = 13;
        ctx.beginPath();
        ctx.arc(cx, cy, radius, startAngle, fillEnd);
        ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.lineWidth = 7;
    }
    ctx.beginPath();
    ctx.arc(cx, cy, radius, startAngle, fillEnd);
    ctx.stroke();

    // Tick marks
    ctx.lineWidth = 2;
    for (let index = 0; index <= 8; index += 1) {
        const t = index / 8;
        const angle = startAngle + sweepAngle * t;
        const inner = index % 4 === 0 ? radius - 10 : radius - 6;
        ctx.strokeStyle = t <= ratio ? arcColor : "rgba(255,255,255,0.28)";
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(angle) * inner, cy + Math.sin(angle) * inner);
        ctx.lineTo(cx + Math.cos(angle) * (radius + 2), cy + Math.sin(angle) * (radius + 2));
        ctx.stroke();
    }

    // Nitro ring (inner arc) and rev ring (outer arc, simulated five gears).
    ctx.lineWidth = 4;
    ctx.strokeStyle = "rgba(255,255,255,0.1)";
    ctx.beginPath();
    ctx.arc(cx, cy, radius - 15, startAngle, endAngle);
    ctx.stroke();
    ctx.strokeStyle = nitroActive ? tok("orange", "#ff9c45") : tok("purple", "#c9a5ff");
    ctx.beginPath();
    ctx.arc(cx, cy, radius - 15, startAngle, startAngle + sweepAngle * (nitroStep / 100));
    ctx.stroke();
    const rev = (ratio * 5) % 1;
    ctx.lineWidth = 3;
    ctx.strokeStyle = rev > 0.85 ? tok("warn", "#ff3b3b") : "rgba(255,255,255,0.35)";
    ctx.beginPath();
    ctx.arc(cx, cy, radius + 6, startAngle, startAngle + sweepAngle * rev);
    ctx.stroke();

    // Speed text
    ctx.fillStyle = tok("ink-hard", "#ffffff");
    ctx.font = "900 20px 'Segoe UI', system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    ctx.fillText(String(kmh), cx, cy + 2);

    ctx.fillStyle = "rgba(245,247,251,0.55)";
    ctx.font = "700 9px 'Segoe UI', system-ui, sans-serif";
    ctx.textBaseline = "top";
    ctx.fillText("km/h", cx, cy + 3);
}

function missionFillRatio(mission) {
    switch (mission.type) {
        case "pickup":
        case "checkpoint":
        case "pursuit":
            return mission.progress / mission.target;
        case "delivery":
            return mission.cargo ? 0.55 : 0.2;
        case "heist":
            return mission.cargo ? 0.62 : 0.22;
        case "bossArmored":
        case "bossHeli":
        case "bossBlockade":
            return mission.progress / Math.max(1, mission.target);
        default:
            return 1 - mission.timer / (34 + mission.stage * 4);
    }
}

function missionTitleText(mission) {
    if (mission.type === "bossArmored" || mission.type === "bossHeli" || mission.type === "bossBlockade") return mission.chainName;
    return `${mission.chainName} ${mission.chainStep}/${mission.chainLength}`;
}

function missionBodyText(mission, timer) {
    switch (mission.type) {
        case "pickup":
            return `${mission.description} Fortschritt ${mission.progress}/${mission.target}. Zeit ${timer}s.`;
        case "delivery":
            return mission.cargo
                ? `${mission.description} Ziel ${mission.to.name}. Zeit ${timer}s.`
                : `${mission.description} Treffpunkt ${mission.from.name}. Zeit ${timer}s.`;
        case "checkpoint":
        case "pursuit":
            return `${mission.description} ${mission.progress}/${mission.target}. Zeit ${timer}s.`;
        case "heist":
            return mission.cargo
                ? `${mission.description} Ziel ${mission.to.name}. Zeit ${timer}s.`
                : `${mission.description} Einstieg ${mission.from.name}. Zeit ${timer}s.`;
        case "bossArmored":
            return mission.cargo
                ? `${mission.description} Drop ${mission.to.name}. Zeit ${timer}s.`
                : `${mission.description} Hackfortschritt ${mission.progress}/${mission.target}. Zeit ${timer}s.`;
        case "bossHeli":
            return `${mission.description} Fortschritt ${mission.progress}/${mission.target}. Zeit ${timer}s.`;
        case "bossBlockade":
            return `${mission.description} Durchbrüche ${mission.progress}/${mission.target}. Zeit ${timer}s.`;
        default:
            return `${mission.description} Ziel ${mission.to.name}. Zeit ${timer}s.`;
    }
}

/** Mission panel: every text is rebuilt only when one of the values it shows changed. */
function renderMissionHud(ui, state, keys) {
    const mission = state.mission;
    const timer = Math.max(0, Math.ceil(mission.timer));
    const target = currentMissionTarget(state);
    const targetDistance = target ? Math.round(distanceTo(state.player, target)) : -1;
    if (keyChanged(keys.target, target, targetDistance)) {
        setText(ui.missionTarget, target ? `Ziel: ${target.name} | ${targetDistance} m` : "Ziel: offene Straßen");
    }
    const bonus = mission.bonus;
    if (keyChanged(keys.bonus, bonus, bonus?.progress, bonus?.completed, mission.cashoutMultiplier)) {
        setText(ui.missionBonus, formatMissionBonus(mission));
    }
    if (keyChanged(keys.title, mission.type, mission.chainName, mission.chainStep, mission.chainLength)) {
        setText(ui.missionTitle, missionTitleText(mission));
    }
    const place = mission.cargo ? mission.to : mission.from;
    if (keyChanged(keys.text, mission.type, mission.description, mission.progress, mission.target, timer * 2 + (mission.cargo ? 1 : 0), place)) {
        setText(ui.missionText, missionBodyText(mission, timer));
    }
    setScaleX(ui.missionFill, missionFillRatio(mission));
}

function renderEventHud(ui, state) {
    // The event strip only shows while an event is actually running.
    const event = state.worldEvent;
    setHidden(ui.eventLabel.parentElement, !event.active);
    if (!event.active) return;
    setText(ui.eventLabel, event.label);
    setNumber(ui.eventTimer, Math.ceil(event.timer), formatSeconds);
}

function currentContract(state, hud) {
    if (hud.contract?.id !== state.contract.id) hud.contract = CONTRACTS.find((item) => item.id === state.contract.id) ?? CONTRACTS[0];
    return hud.contract;
}

/** The contract strip in the HUD; the menu card is only built on the menu screen (renderProfileHud). */
function renderContractHud(ui, state, hud) {
    const contract = currentContract(state, hud);
    const { progress, claimed } = state.contract;
    setHidden(ui.contractLabel.parentElement, claimed);
    setText(ui.contractLabel, contract.label);
    if (keyChanged(hud.keys.contract, contract, progress, claimed)) {
        setText(ui.contractProgress, claimed ? "Done" : `${progress}/${contract.target}`);
    }
}

function renderProfileHud(ui, state, hud) {
    setNumber(ui.menuBest, Math.round(state.bestScore), formatInt);
    setNumber(ui.menuCash, Math.round(state.cash), formatCash);
    setText(ui.menuCar, CAR_MODELS[state.playerModelIndex].name);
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

/** What the garage drawer shows, as one string (built on the garage screen only, at 30 Hz). */
function garageKey(state) {
    return [
        state.unlockedCars.join(","),
        state.playerModelIndex,
        Object.values(state.upgrades).join(","),
        Object.values(state.look).join(","),
        state.unlocks.join(","),
        Object.values(state.reputation).join(","),
        state.achievements.length,
    ].join("|");
}

function renderGarageHud(ui, state, hud) {
    setNumber(ui.garageCash, Math.round(state.cash), formatCash);
    // Rebuilding the buttons drops keyboard focus, so the lists only change when what they show changed.
    const key = garageKey(state);
    if (hud.garageKey === key) return;
    hud.garageKey = key;
    setHTML(ui.lookList, LOOK_GROUPS.map((group) => `
        <div class="look-group">
            <h3>${group.label}</h3>
            <div class="paint-list" role="group" aria-label="${group.label}">
                ${group.options.map((option) => {
                    const locked = !isUnlocked(option, state.unlocks);
                    const active = state.look[group.key] === option.id;
                    const swatch = option.color ?? "#888";
                    return `<button class="paint-swatch ${active ? "selected" : ""}" data-look-key="${group.key}" data-look-id="${option.id}" aria-pressed="${active}" ${locked ? `disabled title="Gesperrt: ${option.unlock}"` : ""} style="--swatch:${swatch}">${option.label}</button>`;
                }).join("")}
            </div>
        </div>`).join(""));
    setHTML(ui.carList, CAR_MODELS.map((car, index) => {
        const unlocked = state.unlockedCars.includes(car.id);
        const selected = index === state.playerModelIndex;
        const requirement = carRequirement(car, state.reputation);
        const action = unlocked ? (selected ? "Aktiv" : "Wählen") : requirement.met ? `$${car.unlockCost}` : `${requirement.text} · $${car.unlockCost}`;
        const stats = [
            { label: "Speed", value: car.maxSpeed / 24, color: tok("blue", "#63c8ff") },
            { label: "Accel", value: car.acceleration / 32, color: tok("green", "#57d68d") },
            { label: "Turn", value: car.turn / 4.3, color: tok("purple", "#c9a5ff") },
            { label: "Masse", value: 1 - (car.mass - 0.72) / 1.18, color: tok("gold", "#ffc64d") },
        ];
        const statHtml = stats.map(({ label, value, color }) =>
            `<div class="stat-bar-row">
                <span class="stat-bar-label">${label}</span>
                <div class="stat-bar-track">
                    <div class="stat-bar-fill" style="width:${Math.round(Math.min(1, Math.max(0, value)) * 100)}%;background:${color}"></div>
                </div>
            </div>`
        ).join("");
        return `
            <button class="garage-card ${selected ? "selected" : ""} ${!unlocked && !requirement.met ? "gated" : ""}" data-car-index="${index}">
                <span>${car.name}</span>
                <small>${car.description}</small>
                <div class="stat-bars">${statHtml}</div>
                <strong>${action}</strong>
            </button>
        `;
    }).join(""));

    // Car Mastery: upgrades belong to the selected car (state.upgrades is that car's entry).
    const tunedCar = CAR_MODELS[state.playerModelIndex] ?? CAR_MODELS[0];
    setHTML(ui.upgradeList, `<h3>Tuning: ${tunedCar.name}</h3>` + Object.entries(UPGRADES).map(([id, upgrade]) => {
        const level = state.upgrades[id] ?? 0;
        const capped = level >= upgrade.max;
        const cost = upgradeCost(id, level);
        return `
            <button class="upgrade-card" data-upgrade-id="${id}" ${capped ? "disabled" : ""}>
                <span>${upgrade.label} ${level}/${upgrade.max}</span>
                <small>${upgrade.effect}</small>
                <strong>${capped ? "Max" : `$${cost}`}</strong>
            </button>
        `;
    }).join(""));

    setHTML(ui.achievementList, `
        <h3>Achievements</h3>
        ${ACHIEVEMENTS.map((achievement) => {
            const unlocked = state.achievements.includes(achievement.id);
            return `
                <div class="achievement-row ${unlocked ? "unlocked" : ""}">
                    <span>${achievement.label}</span>
                    <small>${achievement.description}</small>
                    <strong>${unlocked ? "Done" : `$${achievement.reward}`}</strong>
                </div>
            `;
        }).join("")}
    `);
}

const msText = (entry) => `${entry.mean.toFixed(2)} / ${entry.p95.toFixed(2)}`;

/** Sparkline of the player mesh's on-screen speed (m/s per frame) over the traced frames. */
function motionCurve(values) {
    if (!values || values.length < 2) return "";
    const max = Math.max(0.001, ...values);
    const step = 120 / (values.length - 1);
    const points = values.map((value, i) => `${(i * step).toFixed(1)},${(23 - (value / max) * 21).toFixed(1)}`).join(" ");
    return `<svg width="120" height="24" viewBox="0 0 120 24" role="img" aria-label="Mesh-Bewegung"><polyline points="${points}" fill="none" stroke="#63c8ff" stroke-width="1"/></svg> max ${max.toFixed(1)} m/s`;
}

/** F3 line: physics steps in the last frame, share of 0/1/2/3+ step frames, and the mesh motion curve. */
function stepsText(trace) {
    if (!trace || trace.frames === 0) return "";
    const [none, one, two, more] = trace.histogram.map((share) => Math.round(share * 100));
    return `Schritte/Frame ${trace.last} (0: ${none}% | 1: ${one}% | 2: ${two}% | 3+: ${more}%)<br>${motionCurve(trace.motion)}<br>`;
}

/** F3 line: real DOM writes per frame (mean / max over the last frames) and innerHTML writes. */
function domText(dom) {
    if (!dom) return "";
    const writes = dom.mutationsPerFrame;
    const html = dom.htmlPerFrame;
    return `DOM ${writes.mean.toFixed(1)} / max ${writes.max} pro Frame | innerHTML ${html.mean.toFixed(2)} / max ${html.max}<br>`;
}

/** F3 panel: rewritten only when updateDebug publishes a new snapshot (twice a second), not every frame. */
function renderDebug(ui, state) {
    setClass(ui.debugPanel, "show", state.debug.enabled);
    if (!state.debug.enabled) {
        ui._debugRevision = -1;
        return;
    }
    const perf = state.debug.perf;
    if (!perf || ui._debugRevision === state.debug.revision) return;
    ui._debugRevision = state.debug.revision;
    const systems = Object.entries(perf.systems).map(([name, entry]) => `${name} ${msText(entry)}`).join("<br>");
    const entities = Object.entries(perf.entities).map(([name, count]) => `${name} ${count}`).join(" | ");
    const slip = perf.slipAngle === null ? "" : `Slip ${(perf.slipAngle * 180 / Math.PI).toFixed(1)}°<br>`;
    setHTML(ui.debugPanel, `
        FPS ${Math.round(state.debug.fps)} | Tier ${perf.tier ?? "?"} x${(perf.renderScale ?? 1).toFixed(2)}${perf.seed === null ? "" : ` | Seed ${perf.seed}`}<br>
        Calls ${perf.calls.main} Haupt / ${perf.calls.shadow} Schatten<br>
        Dreiecke ${Math.round(perf.triangles.total / 1000)}k | Programme ${perf.programs}<br>
        Geometrien ${perf.geometries} | Texturen ${perf.textures}<br>
        <b>ms Mittel / p95</b><br>${systems}<br>
        ${domText(perf.dom)}${entities}<br>
        ${stepsText(perf.stepsPerFrame)}${slip}Zeit ${state.time.label} | ${state.weather.label}<br>
        Heat ${state.wanted.level} ${state.wanted.tier ?? ""}<br>
        Heli ${state.helicopter.active ? state.helicopter.pressure.toFixed(2) : "off"}<br>
        Pos ${state.player.x.toFixed(1)}, ${state.player.z.toFixed(1)}
    `);
}

// Minimap frame: centre, scale and size of the current draw, plus the player pose it is centred on.
const mapFrame = { cx: 0, cy: 0, scale: 1, width: 0, height: 0, px: 0, pz: 0, rotation: 0 };
// Scratch point for the projection (the HUD must not allocate).
const mapPoint = { x: 0, y: 0 };
// Minimap base layer: the generated city drawn once into an offscreen canvas at MAP_BASE_PPM pixels per metre
// (district tints, water, parks, roads by class, buildings); each tick copies the player's window out of it.
const MAP_BASE_PPM = 1.5;
let mapBase = null;

function minimapBase(world) {
    if (mapBase && mapBase.world === world) return mapBase;
    const city = world.city;
    if (!city) return null;
    const extent = city.half + city.edge;
    const size = Math.ceil(extent * 2 * MAP_BASE_PPM);
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    const px = (value) => (value + extent) * MAP_BASE_PPM;
    const fillRect = (r) => ctx.fillRect(px(r.minX), px(r.minZ), (r.maxX - r.minX) * MAP_BASE_PPM, (r.maxZ - r.minZ) * MAP_BASE_PPM);
    const colors = Object.fromEntries((world.districts ?? []).map((district) => [district.id, district.color]));
    for (const block of city.blocks) {
        const green = block.kind === "park" || block.kind === "lake" || block.kind === "forest" || block.kind === "villa";
        ctx.fillStyle = green ? "rgba(120,200,108,0.2)" : districtTint(colors[block.district] ?? "#6ec3ff");
        fillRect(block);
    }
    ctx.fillStyle = "rgba(60,140,190,0.45)";
    for (const water of city.water) fillRect(water);
    for (const lake of city.lakes) {
        ctx.beginPath();
        ctx.arc(px(lake.x), px(lake.z), lake.radius * MAP_BASE_PPM, 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.fillStyle = "rgba(255,255,255,0.11)";
    for (const building of city.buildings) {
        ctx.fillRect(px(building.x - building.w / 2), px(building.z - building.d / 2), building.w * MAP_BASE_PPM, building.d * MAP_BASE_PPM);
    }
    ctx.lineCap = "butt";
    for (const road of city.roads) {
        ctx.strokeStyle = road.class === "alley" ? "rgba(255,255,255,0.12)" : road.class === "boulevard" ? "rgba(255,255,255,0.3)" : "rgba(255,255,255,0.22)";
        ctx.lineWidth = Math.max(1, road.width * MAP_BASE_PPM * 0.7);
        ctx.beginPath();
        ctx.moveTo(px(road.ax), px(road.az));
        ctx.lineTo(px(road.bx), px(road.bz));
        ctx.stroke();
    }
    mapBase = { world, canvas, extent, size };
    return mapBase;
}

/** Copies the part of the base layer under the minimap (clipped to the base canvas) in one drawImage. */
function drawMinimapBase(ctx, world, width, height) {
    const base = minimapBase(world);
    if (!base) return;
    const metresX = width / mapFrame.scale;
    const metresZ = height / mapFrame.scale;
    let minX = mapFrame.px - metresX / 2;
    let minZ = mapFrame.pz - metresZ / 2;
    let maxX = minX + metresX;
    let maxZ = minZ + metresZ;
    const dx0 = Math.max(0, (-base.extent - minX) * mapFrame.scale);
    const dz0 = Math.max(0, (-base.extent - minZ) * mapFrame.scale);
    minX = Math.max(minX, -base.extent);
    minZ = Math.max(minZ, -base.extent);
    maxX = Math.min(maxX, base.extent);
    maxZ = Math.min(maxZ, base.extent);
    if (maxX <= minX || maxZ <= minZ) return;
    ctx.drawImage(
        base.canvas,
        (minX + base.extent) * MAP_BASE_PPM, (minZ + base.extent) * MAP_BASE_PPM, (maxX - minX) * MAP_BASE_PPM, (maxZ - minZ) * MAP_BASE_PPM,
        dx0, dz0, (maxX - minX) * mapFrame.scale, (maxZ - minZ) * mapFrame.scale,
    );
}

// District tint strings ("#rrggbb22"), built once per colour.
const tintCache = new Map();

function districtTint(color) {
    let tint = tintCache.get(color);
    if (!tint) {
        tint = `${color}22`;
        tintCache.set(color, tint);
    }
    return tint;
}

/** Canvas pixel position of world point (x, z) on the player-centred minimap. Returns the shared scratch point. */
function projectMapPoint(x, z) {
    worldToMinimap(mapFrame.px, mapFrame.pz, mapFrame.rotation, x, z, mapPoint);
    mapPoint.x = mapFrame.cx + mapPoint.x * mapFrame.scale;
    mapPoint.y = mapFrame.cy + mapPoint.y * mapFrame.scale;
    return mapPoint;
}

function onMap(margin) {
    return mapPoint.x >= -margin && mapPoint.x <= mapFrame.width + margin && mapPoint.y >= -margin && mapPoint.y <= mapFrame.height + margin;
}

/**
 * Minimap on the 30 Hz tick. Dots of one kind share a path and a single fill, the street grid is one
 * stroke (PERF-R7): about 15 draw calls instead of 50-70.
 */
function renderMinimap(ui, state, view) {
    const { world, traffic, police, roadblocks, eventPickups, hazards, helicopter } = view;
    const ctx = ui.mapContext;
    const width = ui.minimap.width;
    const height = ui.minimap.height;
    const visibility = state.weather?.mode === "fog"
        ? 0.68
        : state.weather?.mode === "storm"
            ? 0.82
            : 1;
    // Permanent night (Phase 3): phase is always "night", so the night value always applies (a balance change vs. the old day/night mean; Phase 6b retunes it).
    const timeRangeFactor = state.time?.phase === "night" ? 0.88 : 1;
    const minimapRange = CONFIG.ui.minimapRange * visibility * timeRangeFactor;
    mapFrame.cx = width / 2;
    mapFrame.cy = height / 2;
    mapFrame.scale = Math.min(width, height) / (minimapRange * 2);
    mapFrame.width = width;
    mapFrame.height = height;
    mapFrame.px = state.player.x;
    mapFrame.pz = state.player.z;
    mapFrame.rotation = state.player.rotation;

    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = tok("map-bg", "#091017");
    ctx.fillRect(0, 0, width, height);

    // The city (district tints, water, parks, roads, buildings) from the cached base layer: one drawImage.
    drawMinimapBase(ctx, world, width, height);

    const zones = world.scannerZones ?? [];
    for (let i = 0; i < zones.length; i += 1) drawMapScannerZone(ctx, zones[i]);
    const pois = world.pointsOfInterest;
    for (let i = 0; i < pois.length; i += 1) fillDot(ctx, pois[i].x, pois[i].z, pois[i].color, 4.5);
    fillDots(ctx, traffic, tok("traffic", "#e8e2ce"), 2);
    fillPoliceDots(ctx, police, state.wanted.intel > 0);
    fillDots(ctx, roadblocks, tok("orange", "#ff9c45"), 3.5);
    for (let i = 0; i < eventPickups.length; i += 1) drawMapRing(ctx, eventPickups[i].x, eventPickups[i].z, eventPickups[i].color);
    drawHazards(ctx, hazards);
    drawNearbyTags(ctx, world.tags ?? [], state.player);
    if (state.race?.active) {
        const nextCheckpoint = state.race.checkpoints[state.race.player.index];
        if (nextCheckpoint) drawMapRing(ctx, nextCheckpoint.x, nextCheckpoint.z, tok("mint", "#79ffb3"));
        ctx.fillStyle = tok("mint", "#79ffb3");
        ctx.beginPath();
        const racers = state.race.racers;
        for (let i = 0; i < racers.length; i += 1) pathDiamond(ctx, racers[i].x, racers[i].z);
        ctx.fill();
    }
    if (helicopter?.visible) drawMapRing(ctx, state.helicopter.x, state.helicopter.z, tok("ice", "#f7fbff"));

    const target = currentMissionTarget(state);
    if (target) drawMapRing(ctx, target.x, target.z, tok("ink-hard", "#ffffff"));

    ctx.save();
    ctx.translate(mapFrame.cx, mapFrame.cy);
    ctx.rotate(minimapArrowAngle(state.player.rotation));
    ctx.fillStyle = tok("ink-hard", "#ffffff");
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(5, 6);
    ctx.lineTo(-5, 6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
}

/** Adds a dot to the open path when it is on the map. */
function pathDot(ctx, x, z, radius) {
    projectMapPoint(x, z);
    if (!onMap(10)) return;
    ctx.moveTo(mapPoint.x + radius, mapPoint.y);
    ctx.arc(mapPoint.x, mapPoint.y, radius, 0, Math.PI * 2);
}

/** Every entity of a list as a dot: one path, one fill. */
function fillDots(ctx, list, color, radius) {
    if (!list.length) return;
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let i = 0; i < list.length; i += 1) pathDot(ctx, list[i].x, list[i].z, radius);
    ctx.fill();
}

/**
 * Cops are red; an unrevealed unmarked car looks like any other traffic (POL-9). With scanner intel every cop
 * shows as one, with the ring inside which it can see the player.
 */
function fillPoliceDots(ctx, police, intel) {
    for (let i = 0; i < police.length; i += 1) {
        const agent = police[i];
        if (intel && !agent.leaving) drawMapSight(ctx, agent.x, agent.z);
        if (agent.revealed === false && !intel) fillDot(ctx, agent.x, agent.z, tok("traffic", "#e8e2ce"), 2);
        else fillDot(ctx, agent.x, agent.z, tok("red", "#ff5a4c"), 3);
    }
}

function drawMapSight(ctx, x, z) {
    projectMapPoint(x, z);
    const radius = CONFIG.police.searchDistance * mapFrame.scale;
    if (!onMap(radius)) return;
    ctx.strokeStyle = tok("red", "#ff5a4c");
    ctx.globalAlpha = 0.3;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(mapPoint.x, mapPoint.y, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
}

function fillDot(ctx, x, z, color, radius) {
    ctx.fillStyle = color;
    ctx.beginPath();
    pathDot(ctx, x, z, radius);
    ctx.fill();
}

// Shapes differ (triangle = warning, diamond = collectible/rival) so the map does not rely on colour alone.
function drawHazards(ctx, hazards) {
    let dots = 0;
    for (let i = 0; i < hazards.length; i += 1) {
        if (hazards[i].warn > 0) drawMapWarning(ctx, hazards[i].x, hazards[i].z);
        else dots += 1;
    }
    if (!dots) return;
    ctx.fillStyle = tok("ice", "#f7fbff");
    ctx.beginPath();
    for (let i = 0; i < hazards.length; i += 1) {
        if (!(hazards[i].warn > 0)) pathDot(ctx, hazards[i].x, hazards[i].z, 2.5);
    }
    ctx.fill();
}

function drawMapWarning(ctx, x, z) {
    projectMapPoint(x, z);
    if (!onMap(12)) return;
    const mx = mapPoint.x;
    const my = mapPoint.y;
    const blink = Math.floor(performance.now() / 220) % 2 === 0;
    ctx.fillStyle = blink ? tok("warn", "#ff3b3b") : tok("warn-alt", "#ffd24d");
    ctx.beginPath();
    ctx.moveTo(mx, my - 7);
    ctx.lineTo(mx + 6, my + 5);
    ctx.lineTo(mx - 6, my + 5);
    ctx.closePath();
    ctx.fill();
}

/** Graffiti tags only show up when you are close; all of them share one fill. */
function drawNearbyTags(ctx, tags, player) {
    ctx.fillStyle = tok("pink", "#ff7ad9");
    ctx.beginPath();
    for (let i = 0; i < tags.length; i += 1) {
        const tag = tags[i];
        if (tag.collected) continue;
        const dx = tag.x - player.x;
        const dz = tag.z - player.z;
        if (dx * dx + dz * dz > 34 * 34) continue;
        pathDiamond(ctx, tag.x, tag.z);
    }
    ctx.fill();
}

function pathDiamond(ctx, x, z) {
    projectMapPoint(x, z);
    if (!onMap(10)) return;
    const mx = mapPoint.x;
    const my = mapPoint.y;
    ctx.moveTo(mx, my - 4.5);
    ctx.lineTo(mx + 4.5, my);
    ctx.lineTo(mx, my + 4.5);
    ctx.lineTo(mx - 4.5, my);
    ctx.closePath();
}

function drawMapRing(ctx, x, z, color) {
    projectMapPoint(x, z);
    if (!onMap(12)) return;
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(mapPoint.x, mapPoint.y, 8, 0, Math.PI * 2);
    ctx.stroke();
}

function drawMapScannerZone(ctx, zone) {
    projectMapPoint(zone.x, zone.z);
    const radius = zone.radius * mapFrame.scale;
    if (!onMap(radius)) return;
    ctx.strokeStyle = zone.color ?? tok("blue", "#63c8ff");
    ctx.globalAlpha = 0.24;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(mapPoint.x, mapPoint.y, Math.max(4, radius), 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
}

function formatMissionBonus(mission) {
    const bonus = mission.bonus;
    if (!bonus) return "Bonusziel: offline";
    const complete = bonus.completed ? "Done" : `${bonus.progress}/${bonus.target}`;
    const hotDrop = mission.cashoutMultiplier > 1 ? ` | Hot Drop x${mission.cashoutMultiplier.toFixed(2)}` : "";
    return `Bonus: ${bonus.label} | ${complete} | $${bonus.reward}${hotDrop}`;
}

function currentMissionTarget(state) {
    const mission = state.mission;
    if (mission.type === "pickup") return mission.to;
    if (mission.type === "bossArmored") return mission.cargo ? mission.to : mission.from;
    if (mission.type === "bossHeli" || mission.type === "bossBlockade") return mission.to;
    if (mission.type === "delivery" || mission.type === "heist") return mission.cargo ? mission.to : mission.from;
    if (mission.type === "escape") return mission.to;
    if (mission.type === "checkpoint") return mission.route[mission.routeIndex] ?? null;
    return null;
}

function distanceTo(player, target) {
    const dx = player.x - target.x;
    const dz = player.z - target.z;
    return Math.sqrt(dx * dx + dz * dz);
}

/** Nearest POI into `out` ({ poi, distance }), no allocation. */
function nearestPoi(pois, player, out) {
    let best = pois[0];
    let bestD = Infinity;
    for (let i = 0; i < pois.length; i += 1) {
        const poi = pois[i];
        const dx = player.x - poi.x;
        const dz = player.z - poi.z;
        const distanceSq = dx * dx + dz * dz;
        if (distanceSq < bestD) {
            bestD = distanceSq;
            best = poi;
        }
    }
    out.poi = best;
    out.distance = Math.sqrt(bestD);
    return out;
}
