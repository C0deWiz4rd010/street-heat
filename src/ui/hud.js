/**
 * The driving HUD (HUD-OVERLOAD-1, UX-ESCAPE-1): heat with the escape state top centre, loot, style multiplier,
 * tacho and health bottom right. Every value a player reads while driving carries data-point="..."; job panel,
 * tacho and minimap included there are at most 15 (tested).
 */
import { CONFIG } from "../config.js";
import { maxHealth } from "../economy.js";
import { RUN_RULES } from "../game/run.js";
import { heatDecayDelay } from "../scoring.js";
import { setAttr, setClass, setNumber, setScaleX, setText } from "./dom.js";
import { NUM, keyChanged } from "./format.js";
import { TACHO_MARKUP } from "./tacho.js";

export const HEAT_MARKUP = `
    <div class="hud-heat hud-box" data-hud-block="heat">
        <div class="wanted-stars" id="stars" role="img" aria-label="Heat 0 von 5" data-point="heat"><span>\u2606</span><span>\u2606</span><span>\u2606</span><span>\u2606</span><span>\u2606</span></div>
        <div class="escape" data-point="escape">
            <span id="sightText"></span>
            <i class="track escape-bar" id="escapeBar"><b id="escapeFill"></b></i>
        </div>
        <div class="bust" id="bustBar" data-point="bust">
            <span>Festnahme</span>
            <i class="track"><b id="bustFill"></b></i>
        </div>
    </div>
`;

export const DRIVE_MARKUP = `
    <div class="hud-drive" data-hud-block="drive">
        <div id="lootText" class="hud-box loot" data-point="loot"></div>
        <div class="hud-box style-chip" id="comboChip" data-point="combo">
            <strong id="comboValue">x1.0</strong>
            <i class="track combo-bar"><b id="comboFill"></b></i>
        </div>
        <div class="hud-box style-chip" id="driftChip" data-point="drift">
            <span class="label">Drift</span>
            <strong id="driftValue">0</strong>
        </div>
        <div class="hud-box dashboard">
            ${TACHO_MARKUP}
            <div class="health" data-point="health">
                <div class="bar-head"><span class="label">Karosserie</span><span class="bar-value" id="healthText">100%</span></div>
                <div class="track"><b id="healthFill"></b></div>
            </div>
        </div>
    </div>
`;

const HEAT_LABELS = [0, 1, 2, 3, 4, 5].map((level) => `Heat ${level} von 5`);
const formatLoot = (value) => `Beute $${NUM.format(value)}`;

/** The escape word next to the stars: seen by a cop, being searched for, or searched for while hidden. */
function escapeWord(status, covered) {
    if (status === "CHASE") return "GESEHEN";
    if (status !== "SEARCH") return "";
    return covered ? "IN DECKUNG" : "SUCHE";
}

export function renderDrivingHud(ui, state, hud, view) {
    renderEscape(ui, state, view);
    renderHeatStars(ui, state.wanted.level, hud);
    renderRun(ui, state);
    renderStyle(ui, state);
    renderHealth(ui, state, hud);
}

/** GESEHEN / SUCHE / IN DECKUNG and, while searched, how far the next star is from dropping. */
function renderEscape(ui, state, view) {
    const wanted = state.wanted;
    const searching = wanted.status === "SEARCH" && wanted.level > 0;
    const covered = searching && Boolean(view.inCover?.());
    setText(ui.sightText, escapeWord(wanted.status, covered));
    setClass(ui.sightText, "seen", wanted.status === "CHASE");
    setClass(ui.sightText, "covered", covered);
    setClass(ui.escapeBar, "show", searching);
    setScaleX(ui.escapeFill, searching ? wanted.decay / heatDecayDelay(CONFIG.police.decayDelay, wanted.level) : 0);
}

/** Unsecured loot and, while cops hold the car, the arrest bar. */
function renderRun(ui, state) {
    setNumber(ui.lootText, state.run.loot, formatLoot);
    setClass(ui.lootText, "show", state.run.loot > 0);
    const bust = state.run.bust / RUN_RULES.bustSeconds;
    setClass(ui.bustBar, "show", bust > 0);
    setScaleX(ui.bustFill, bust);
}

/** Style multiplier with its timer, and the drift score while drifting. */
function renderStyle(ui, state) {
    const combo = state.combo;
    const live = combo.timer > 0;
    const tenths = Math.round(combo.multiplier * 10);
    if (ui.comboValue._number !== tenths) {
        ui.comboValue._number = tenths;
        setText(ui.comboValue, `x${(tenths / 10).toFixed(1)}`);
    }
    setClass(ui.comboChip, "show", live);
    setScaleX(ui.comboFill, live ? combo.timer / (combo.maxTimer || 4.2) : 0);
    setNumber(ui.driftValue, Math.round(combo.driftScore));
    setClass(ui.driftChip, "show", state.player.drift > 0);
}

function renderHealth(ui, state, hud) {
    const healthMax = maxHealth(state.upgrades);
    const health = Math.round(state.player.health);
    if (keyChanged(hud.keys.health, health, healthMax)) setText(ui.healthText, `${health}/${healthMax}`);
    setScaleX(ui.healthFill, state.player.health / healthMax);
    setClass(ui.healthFill, "low", health < healthMax * 0.3);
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
    setClass(ui.stars, "heat-critical", level >= 4);
}
