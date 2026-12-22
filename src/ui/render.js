// One frame of the UI: what refreshes at 30 Hz, what follows every frame, and which screen is up.
import { CAR_MODELS } from "../config.js";
import { profiler } from "../core/profiler.js";
import { inRun, syncScreenDom } from "../core/screens.js";
import { renderDebug } from "./debug.js";
import { setClass } from "./dom.js";
import { keySlot } from "./format.js";
import { renderGarageHud } from "./garage.js";
import { renderDrivingHud } from "./hud.js";
import { renderJobPanel, renderRaceChip } from "./jobPanel.js";
import { renderMainMenu, renderPauseMenu } from "./menus.js";
import { renderMinimap } from "./minimap.js";
import { renderPhone } from "./phone.js";
import { renderPopups } from "./popups.js";
import { renderHints, renderPrompts } from "./prompts.js";
import { renderResults } from "./results.js";
import { placeSoundCorner } from "./shell.js";
import { renderTacho } from "./tacho.js";
import { renderToasts } from "./toasts.js";
import { renderTouch } from "./touch.js";

// Text, bars, tacho and minimap refresh at 30 Hz; popup fades and screen switches follow every frame (PERF-R3, PERF-R7).
export const HUD_HZ = 30;
const HUD_INTERVAL = 1 / HUD_HZ;

/** Per-HUD scratch state: the 30 Hz clock, the screen last rendered and the change keys of composite texts. */
function hudState(ui) {
    if (!ui._hud) {
        ui._hud = {
            timer: 0,
            ticks: 0,
            screen: null,
            heatLevel: -1,
            contract: null,
            garageKey: null,
            job: { descriptionUntil: 0, bonusUntil: 0 },
            tacho: { kmh: -1, ratio: -1, nitro: -1, nitroActive: null },
            keys: {
                district: keySlot(), weather: keySlot(), health: keySlot(), title: keySlot(), description: keySlot(),
                goal: keySlot(), timer: keySlot(), bonus: keySlot(), menuContract: keySlot(), pauseContract: keySlot(),
                pauseHint: keySlot(), steps: keySlot(), race: keySlot(), phone: keySlot(), menuDistrict: keySlot(),
            },
        };
    }
    return ui._hud;
}

/**
 * The HUD for one frame. `view` holds { world, traffic, police, roadblocks, eventPickups, hazards, helicopter,
 * toasts, inCover, race }.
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
        setClass(ui.hud, "off", !inRun(state.screen));
        // Stick and buttons belong to driving only; pause, menu, garage and results have their own buttons.
        setClass(ui.touchControls, "off", state.screen !== "playing");
        placeSoundCorner(ui, state.screen);
        // Over menu, garage and pause, messages go to the bottom edge, clear of titles, tabs and the pause card
        // (styles.css drops the popups there), so feedback from the settings stays readable.
        setClass(ui.centerStack, "low", state.screen === "menu" || state.screen === "garage" || state.screen === "paused");
        // The results say it all themselves; late messages and popups would lie on their title and buttons.
        setClass(ui.centerStack, "off", state.screen === "results");
    }
    const force = dt === undefined || screenChanged;
    if (!force) hud.timer += dt;
    if (force || hud.timer >= HUD_INTERVAL - 1e-6) {
        hud.timer = force ? 0 : Math.min(hud.timer - HUD_INTERVAL, HUD_INTERVAL);
        hud.ticks += 1;
        renderDrivingHud(ui, state, hud, view);
        renderJobPanel(ui, state, hud);
        renderRaceChip(ui, view.race?.() ?? null, hud);
        renderPhone(ui, state, hud);
        renderTouch(ui, state);
        renderToasts(ui, view.toasts);
        renderPrompts(ui, state);
        renderTacho(ui, state, CAR_MODELS[state.playerModelIndex], hud.tacho);
        if (state.screen === "menu") renderMainMenu(ui, state, hud);
        if (state.screen === "paused") renderPauseMenu(ui, state, hud);
        if (state.screen === "garage") renderGarageHud(ui, state, hud, view.shopRefusal);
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
    // The count-up runs at the display's rate.
    if (state.screen === "results") renderResults(ui, state, dt ?? 0);
    renderPopups(ui, state.popups);
    renderHints(ui, state);
    renderDebug(ui, state);
    syncScreenDom(ui, state.screen);
}
