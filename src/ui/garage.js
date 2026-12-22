// Garage screen: the car preview beside four tabs (cars, look, upgrades, achievements).
import { ACHIEVEMENTS, CAR_MODELS, UPGRADES } from "../config.js";
import { LOOK_GROUPS, isUnlocked } from "../data/looks.js";
import { ARMOR_HEALTH_STEP, armorDamageFactor, maxHealth, nitroCapacity, upgradeCost } from "../economy.js";
import { deriveSpec } from "../physics/vehicle.js";
import { carRequirement } from "../progression.js";
import { setAttr, setHTML, setHidden, setNumber } from "./dom.js";
import { formatCash } from "./format.js";
import { tok } from "./palette.js";

export const GARAGE_TABS = Object.freeze([
    { id: "cars", label: "Autos", panel: "carList" },
    { id: "look", label: "Look", panel: "lookList" },
    { id: "upgrades", label: "Upgrades", panel: "upgradeList" },
    { id: "achievements", label: "Erfolge", panel: "achievementList" },
]);

export const GARAGE_TAB_MARKUP = GARAGE_TABS.map(({ id, label, panel }, index) =>
    `<button type="button" role="tab" data-tab="${id}" data-focus-key="tab:${id}" aria-controls="${panel}" aria-selected="${index === 0}">${label}</button>`
).join("");

export const GARAGE_MARKUP = `
        <div id="garagePanel" class="garage-screen">
            <div id="garagePreview" class="garage-preview" tabindex="0" role="application" aria-label="3D-Vorschau, ziehen oder Pfeiltasten zum Drehen">
                <small>Ziehen zum Drehen</small>
            </div>
            <div class="garage-head">
                <div>
                    <div class="label">Garage</div>
                    <h2>Fuhrpark & Upgrades</h2>
                </div>
                <div class="garage-cash">Bank <strong id="garageCash">$0</strong></div>
                <button type="button" id="closeGarageBtn" aria-label="Garage schließen">X</button>
            </div>
            <div class="garage-side">
                <div class="garage-tabs" id="garageTabs" role="tablist" aria-label="Garage-Bereiche">${GARAGE_TAB_MARKUP}</div>
                <div class="garage-body">
                    <div class="garage-grid" id="carList" role="tabpanel"></div>
                    <div class="look-groups" id="lookList" role="tabpanel" hidden></div>
                    <div class="garage-upgrades" id="upgradeList" role="tabpanel" hidden></div>
                    <div class="achievement-list" id="achievementList" role="tabpanel" hidden></div>
                </div>
            </div>
        </div>
`;

export const currentGarageTab = (ui) => ui._garageTab ?? GARAGE_TABS[0].id;

export function selectGarageTab(ui, id) {
    if (!GARAGE_TABS.some((tab) => tab.id === id)) return;
    ui._garageTab = id;
    for (const button of ui.garageTabs.querySelectorAll("[data-tab]")) setAttr(button, "aria-selected", String(button.dataset.tab === id));
    for (const tab of GARAGE_TABS) setHidden(ui[tab.panel], tab.id !== id);
}

/** The entry of a tab that takes the focus: the selected one, else the first. */
function tabEntry(ui, id) {
    const panel = ui[GARAGE_TABS.find((tab) => tab.id === id).panel];
    return panel.querySelector?.(".selected") ?? panel.querySelector?.("button");
}

/** Clicks and keys of the garage screen. main.js and the tests wire it once. */
export function createGarageControls({ ui, runtime }) {
    const delegate = (element, attribute, handler) => element.addEventListener("click", (event) => {
        const button = event.target.closest(`[${attribute}]`);
        if (button) handler(button.dataset);
    });
    delegate(ui.carList, "data-car-index", (data) => runtime.buyOrSelectCar(Number(data.carIndex)));
    delegate(ui.lookList, "data-look-key", (data) => runtime.setLookOption(data.lookKey, data.lookId));
    delegate(ui.upgradeList, "data-upgrade-id", (data) => runtime.buyUpgrade(data.upgradeId));
    delegate(ui.garageTabs, "data-tab", (data) => selectGarageTab(ui, data.tab));

    /** LB/RB, Q/E: the next tab; the focus goes to its current entry, so the D-pad goes on from there. */
    function cycle(delta) {
        const index = GARAGE_TABS.findIndex((tab) => tab.id === currentGarageTab(ui));
        const next = GARAGE_TABS[(index + delta + GARAGE_TABS.length) % GARAGE_TABS.length];
        selectGarageTab(ui, next.id);
        tabEntry(ui, next.id)?.focus();
        return next.id;
    }

    ui.garageTabs.addEventListener("keydown", (event) => {
        const delta = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
        if (!delta) return;
        event.preventDefault();
        const id = cycle(delta);
        ui.garageTabs.querySelector(`[data-tab="${id}"]`)?.focus();
    });

    /** Q and E switch tabs (their driving actions rest here), unless the player moved the garage key onto one. */
    function handleKey(event, bindings) {
        const key = event.key.toLowerCase();
        if ((key !== "q" && key !== "e") || event.repeat || bindings.garage === key) return false;
        cycle(key === "q" ? -1 : 1);
        return true;
    }

    return { cycle, handleKey };
}

/** What the garage shows, as one string (built on the garage screen only, at 30 Hz). Cash is not part of it. */
function garageKey(state, refusal) {
    return [
        state.unlockedCars.join(","),
        state.playerModelIndex,
        Object.values(state.upgrades).join(","),
        Object.values(state.look).join(","),
        state.unlocks.join(","),
        Object.values(state.reputation).join(","),
        state.achievements.length,
        refusal ? `${refusal.key}=${refusal.text}` : "",
    ].join("|");
}

const percent = (value) => Math.round(Math.min(1, Math.max(0, value)) * 100);

/** One bar: the value as fill, the compared value as ghost with a line at its end. */
function statBar(label, value, ghost, color, text = "") {
    return `<span class="stat-bar-row">
        <span class="stat-bar-label">${label}</span>
        <span class="stat-bar-track">
            <span class="stat-bar-fill" style="width:${percent(value)}%;background:${color}"></span>
            <span class="stat-ghost" style="width:${percent(ghost)}%"></span>
        </span>
        ${text ? `<span class="stat-bar-value">${text}</span>` : ""}
    </span>`;
}

const MASSES = CAR_MODELS.map((car) => car.mass ?? 1);
const LIGHTEST = Math.min(...MASSES);
const HEAVIEST = Math.max(...MASSES);

/** A car's bars, 0..1. "Gewicht" grows with the mass (the lightest car keeps a stub). */
export function carStats(car) {
    return [
        { label: "Tempo", value: car.maxSpeed / 24, color: tok("blue", "#63c8ff") },
        { label: "Antritt", value: car.acceleration / 32, color: tok("green", "#57d68d") },
        { label: "Lenkung", value: car.turn / 4.3, color: tok("purple", "#c9a5ff") },
        { label: "Gewicht", value: 0.1 + (0.9 * ((car.mass ?? 1) - LIGHTEST)) / (HEAVIEST - LIGHTEST), color: tok("gold", "#ffc64d") },
    ];
}

const FLAT_ROAD = Object.freeze({ grip: 1, speed: 1, rolling: 0 });
const specAt = (car, upgrades) => deriveSpec(car, { upgrades, surface: FLAT_ROAD });

/** What each upgrade raises, from the game's own formulas, so the bars cannot drift from the driving. */
const UPGRADE_STATS = {
    engine: { label: "Tempo", at: (car, level) => specAt(car, { engine: level }).maxSpeed },
    armor: { label: "Robust", at: (car, level) => maxHealth({ armor: level }) / armorDamageFactor(level) },
    nitro: { label: "Tank", at: (car, level) => nitroCapacity({ nitro: level }) },
    grip: { label: "Haftung", at: (car, level) => specAt(car, { grip: level }).tyreMu },
};

/** The bar of one upgrade: now as fill, after the next level as ghost, both as a share of the maxed value. */
export function upgradeStat(id, car, level) {
    const stat = UPGRADE_STATS[id];
    const max = UPGRADES[id].max;
    const top = stat.at(car, max);
    const base = stat.at(car, 0);
    const next = Math.min(max, level + 1);
    const gain = (at) => `+${Math.round((stat.at(car, at) / base - 1) * 100)} %`;
    return {
        label: stat.label,
        value: stat.at(car, level) / top,
        ghost: stat.at(car, next) / top,
        text: next === level ? gain(level) : `${gain(level)} → ${gain(next)}`,
    };
}

function refusalLine(refusal, key) {
    return refusal?.key === key ? `<span class="refusal" role="alert">${refusal.text}</span>` : "";
}

const refused = (refusal, key) => (refusal?.key === key ? "refused" : "");

function lookMarkup(state, refusal) {
    return LOOK_GROUPS.map((group) => `
        <div class="look-group">
            <h3>${group.label}</h3>
            <div class="paint-list" role="group" aria-label="${group.label}">
                ${group.options.map((option) => {
                    const locked = !isUnlocked(option, state.unlocks);
                    const active = state.look[group.key] === option.id;
                    const key = `look:${group.key}:${option.id}`;
                    const swatch = option.color ?? tok("muted", "#888888");
                    return `<button type="button" class="paint-swatch ${active ? "selected" : ""} ${refused(refusal, key)}" data-look-key="${group.key}" data-look-id="${option.id}" data-focus-key="${key}" aria-pressed="${active}" ${locked ? `aria-disabled="true" title="Gesperrt: ${option.unlock}"` : ""} style="--swatch:${swatch}">${option.label}</button>`;
                }).join("")}
            </div>
            ${refusal?.key.startsWith(`look:${group.key}:`) ? refusalLine(refusal, refusal.key) : ""}
        </div>`).join("");
}

function carMarkup(state, refusal) {
    const current = CAR_MODELS[state.playerModelIndex] ?? CAR_MODELS[0];
    const reference = carStats(current);
    return `<p class="stat-legend">Strich = aktuelles Auto (${current.name})</p>` + CAR_MODELS.map((car, index) => {
        const unlocked = state.unlockedCars.includes(car.id);
        const selected = index === state.playerModelIndex;
        const requirement = carRequirement(car, state.reputation);
        const action = unlocked ? (selected ? "Aktiv" : "Wählen") : requirement.met ? formatCash(car.unlockCost) : `${requirement.text} · ${formatCash(car.unlockCost)}`;
        const key = `car:${car.id}`;
        const bars = carStats(car).map((stat, i) => statBar(stat.label, stat.value, reference[i].value, stat.color)).join("");
        return `
            <button type="button" class="garage-card ${selected ? "selected" : ""} ${!unlocked && !requirement.met ? "gated" : ""} ${refused(refusal, key)}" data-car-index="${index}" data-focus-key="${key}">
                <span>${car.name}</span>
                <small>${car.description}</small>
                <span class="stat-bars">${bars}</span>
                <strong>${action}</strong>
                ${refusalLine(refusal, key)}
            </button>
        `;
    }).join("");
}

/** Car Mastery: upgrades belong to the selected car (state.upgrades is that car's entry). */
function upgradeMarkup(state, refusal) {
    const car = CAR_MODELS[state.playerModelIndex] ?? CAR_MODELS[0];
    return `<h3>Tuning: ${car.name}</h3>` + Object.entries(UPGRADES).map(([id, upgrade]) => {
        const level = state.upgrades[id] ?? 0;
        const capped = level >= upgrade.max;
        const cost = upgradeCost(id, level);
        const key = `upgrade:${id}`;
        const stat = upgradeStat(id, car, level);
        const extra = id === "armor" && !capped ? ` · +${ARMOR_HEALTH_STEP} HP` : "";
        return `
            <button type="button" class="upgrade-card ${refused(refusal, key)}" data-upgrade-id="${id}" data-focus-key="${key}" ${capped ? `aria-disabled="true"` : ""}>
                <span>${upgrade.label} ${level}/${upgrade.max}</span>
                <small>${upgrade.effect}${extra}</small>
                <span class="stat-bars">${statBar(stat.label, stat.value, stat.ghost, tok("blue", "#63c8ff"), stat.text)}</span>
                <strong>${capped ? "Max" : formatCash(cost)}</strong>
                ${refusalLine(refusal, key)}
            </button>
        `;
    }).join("");
}

function achievementMarkup(state) {
    return ACHIEVEMENTS.map((achievement) => {
        const unlocked = state.achievements.includes(achievement.id);
        // A button, so the D-pad can walk (and scroll) through the list.
        return `
            <button type="button" class="achievement-row ${unlocked ? "unlocked" : ""}" data-focus-key="achievement:${achievement.id}">
                <span>${achievement.label}</span>
                <small>${achievement.description}</small>
                <strong>${unlocked ? "Erledigt" : formatCash(achievement.reward)}</strong>
            </button>
        `;
    }).join("");
}

/** `refusal`: { key, text } of the last refused purchase (game/garage.js), shown in its card. */
export function renderGarageHud(ui, state, hud, refusal = null) {
    setNumber(ui.garageCash, Math.round(state.cash), formatCash);
    const key = garageKey(state, refusal);
    if (hud.garageKey === key) return;
    const opened = hud.garageKey === null;
    hud.garageKey = key;
    // Rewriting a list drops the focused button: remember it by key and give the focus back (UX-R2).
    const active = document.activeElement;
    const focusKey = ui.garagePanel.contains?.(active) ? active.dataset?.focusKey : null;
    setHTML(ui.carList, carMarkup(state, refusal));
    setHTML(ui.lookList, lookMarkup(state, refusal));
    setHTML(ui.upgradeList, upgradeMarkup(state, refusal));
    setHTML(ui.achievementList, achievementMarkup(state));
    if (focusKey && document.activeElement !== active) {
        ui.garagePanel.querySelector(`[data-focus-key="${focusKey}"]`)?.focus({ preventScroll: true });
    }
    // The first build after opening: Enter or pad A act on the tab's entry, not on the X button.
    if (opened) tabEntry(ui, currentGarageTab(ui))?.focus({ preventScroll: true });
}
