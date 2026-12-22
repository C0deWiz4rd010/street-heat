// F3 panel.
import { setClass, setHTML } from "./dom.js";

export const DEBUG_MARKUP = `<div id="debugPanel"></div>`;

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
export function renderDebug(ui, state) {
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
