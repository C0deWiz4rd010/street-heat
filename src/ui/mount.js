// Builds the whole UI once and collects the element handles the screen modules write to.
import { CONTROLS_MARKUP } from "./controls.js";
import { DEBUG_MARKUP } from "./debug.js";
import { GARAGE_MARKUP } from "./garage.js";
import { DRIVE_MARKUP, HEAT_MARKUP } from "./hud.js";
import { JOB_MARKUP } from "./jobPanel.js";
import { MENUS_MARKUP } from "./menus.js";
import { MINIMAP_MARKUP } from "./minimap.js";
import { PHONE_MARKUP } from "./phone.js";
import { POPUPS_MARKUP } from "./popups.js";
import { PROMPTS_MARKUP, TIP_MARKUP } from "./prompts.js";
import { RESULTS_MARKUP } from "./results.js";
import { CONFIRM_MARKUP, SETTINGS_MARKUP } from "./settings.js";
import { CORNER_MARKUP } from "./shell.js";
import { TOASTS_MARKUP } from "./toasts.js";
import { TOUCH_MARKUP } from "./touch.js";

/** What is on screen while driving (menus and dialogs excluded). */
export const DRIVING_MARKUP = `
    <div id="hud">${JOB_MARKUP}${HEAT_MARKUP}${MINIMAP_MARKUP}${DRIVE_MARKUP}</div>
`;

const UI_MARKUP = [
    DRIVING_MARKUP,
    CORNER_MARKUP,
    `<div id="centerStack">${TIP_MARKUP}${TOASTS_MARKUP}${POPUPS_MARKUP}</div>`,
    PROMPTS_MARKUP,
    TOUCH_MARKUP,
    PHONE_MARKUP,
    MENUS_MARKUP,
    GARAGE_MARKUP,
    DEBUG_MARKUP,
    RESULTS_MARKUP,
    SETTINGS_MARKUP,
    CONTROLS_MARKUP,
    CONFIRM_MARKUP,
].join("");

export function mountHud(root) {
    root.innerHTML = UI_MARKUP;
    const ui = {};
    // Every element with an id is a handle of the same name.
    for (const element of root.querySelectorAll("[id]")) ui[element.id] = element;
    ui.tachoCtx = ui.tacho.getContext("2d");
    ui.mapContext = ui.minimap.getContext("2d");
    ui.starIcons = [...ui.stars.querySelectorAll("span")];
    ui.toastItems = [...ui.toasts.querySelectorAll(".toast")];
    ui.touchPush = root.querySelector(".touch-push");
    return ui;
}
