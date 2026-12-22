// Speed arc with the nitro ring inside it (bottom right).
import { nitroCapacity } from "../economy.js";
import { inRun } from "../core/screens.js";
import { clamp } from "../util/math.js";
import { tok } from "./palette.js";

export const TACHO_MARKUP = `<canvas id="tacho" width="180" height="108" data-point="speed nitro" aria-label="Tempo und Nitro"></canvas>`;

const FONT = `ui-sans-serif, "Segoe UI", Roboto, system-ui, sans-serif`;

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
export function renderTacho(ui, state, carModel, last) {
    const player = state.player;
    const speedMag = inRun(state.screen) ? (player.speedMag ?? Math.abs(player.speed)) : 0;
    const kmh = Math.round(Math.abs(player.speed) * 12);
    const ratioStep = Math.round(Math.min(1, speedMag / (carModel.maxSpeed * 1.15)) * 200);
    const nitroStep = Math.round(clamp(player.nitro / nitroCapacity(state.upgrades), 0, 1) * 100);
    const nitroActive = Boolean(player.nitroActive);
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
    const cy = h - 18;
    const radius = 78;
    const start = Math.PI;
    const end = Math.PI * 2;
    const arc = (r, to) => {
        ctx.beginPath();
        ctx.arc(cx, cy, r, start, to);
        ctx.stroke();
    };

    ctx.lineWidth = 9;
    ctx.lineCap = "round";
    ctx.strokeStyle = tok("track", "rgba(255,255,255,0.1)");
    arc(radius, end);

    // Fill arc: colour shifts red above 80 %. Above 75 % a wider, translucent stroke underneath is the glow.
    const fillEnd = start + Math.PI * ratio;
    const arcColor = tachoColor(ratio);
    ctx.strokeStyle = arcColor;
    if (ratio > 0.75) {
        ctx.globalAlpha = 0.35;
        ctx.lineWidth = 15;
        arc(radius, fillEnd);
        ctx.globalAlpha = 1;
        ctx.lineWidth = 9;
    }
    arc(radius, fillEnd);

    // Nitro ring (inner arc).
    ctx.lineWidth = 7;
    ctx.strokeStyle = tok("track", "rgba(255,255,255,0.1)");
    arc(radius - 16, end);
    ctx.strokeStyle = nitroActive ? tok("orange", "#ff9c45") : tok("purple", "#c9a5ff");
    arc(radius - 16, start + Math.PI * (nitroStep / 100));

    ctx.fillStyle = tok("ink-hard", "#ffffff");
    ctx.font = `900 30px ${FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    ctx.fillText(String(kmh), cx, cy + 2);

    ctx.fillStyle = tok("muted", "rgba(245,247,251,0.62)");
    ctx.font = `700 11px ${FONT}`;
    ctx.textBaseline = "top";
    ctx.fillText("km/h · Nitro", cx, cy + 4);
}
