/**
 * Write-if-changed DOM helpers for the HUD (PERF-HUD-DOM, PERF-R3, GPU-M2).
 * Every helper compares against the last value it wrote and only touches the DOM on a real change.
 * Real writes are counted (mutations, and innerHTML writes separately); `domCounter.frame()` closes a
 * frame, `domCounter.snapshot()` gives mean and max per frame over the last DOM_FRAMES frames
 * (shown in the F3 panel and in window.__street.perf.snapshot()).
 * Allocation-free on the unchanged path; scale and opacity strings are prebuilt.
 */

export const DOM_FRAMES = 120;

// Bars are quantised to 0.5 % steps, opacity to 2 % steps: smaller changes are invisible.
const SCALE_STEPS = 200;
const OPACITY_STEPS = 50;
const SCALE_STRINGS = Array.from({ length: SCALE_STEPS + 1 }, (_, i) => `scaleX(${i / SCALE_STEPS})`);
const OPACITY_STRINGS = Array.from({ length: OPACITY_STEPS + 1 }, (_, i) => String(i / OPACITY_STEPS));

/** Per-frame counter of real DOM mutations and innerHTML writes (ring over the last `frames` frames). */
export function createDomCounter(frames = DOM_FRAMES) {
    const mutationRing = new Uint32Array(frames);
    const htmlRing = new Uint32Array(frames);
    let head = 0;
    let filled = 0;
    const counter = {
        /** Mutations and innerHTML writes of the frame still open. */
        mutations: 0,
        html: 0,
        /** Totals since the last reset. */
        totalMutations: 0,
        totalHtml: 0,
        mutation() {
            counter.mutations += 1;
            counter.totalMutations += 1;
        },
        htmlWrite() {
            counter.html += 1;
            counter.totalHtml += 1;
            counter.mutation();
        },
        frame() {
            mutationRing[head] = counter.mutations;
            htmlRing[head] = counter.html;
            counter.mutations = 0;
            counter.html = 0;
            head = (head + 1) % frames;
            if (filled < frames) filled += 1;
        },
        snapshot() {
            return {
                frames: filled,
                mutationsPerFrame: ringStats(mutationRing, filled),
                htmlPerFrame: ringStats(htmlRing, filled),
                totalMutations: counter.totalMutations,
                totalHtml: counter.totalHtml,
            };
        },
        reset() {
            mutationRing.fill(0);
            htmlRing.fill(0);
            head = 0;
            filled = 0;
            counter.mutations = 0;
            counter.html = 0;
            counter.totalMutations = 0;
            counter.totalHtml = 0;
        },
    };
    return counter;
}

function ringStats(ring, count) {
    let sum = 0;
    let max = 0;
    for (let i = 0; i < count; i += 1) {
        sum += ring[i];
        if (ring[i] > max) max = ring[i];
    }
    return { mean: count ? sum / count : 0, max };
}

/** The HUD's shared counter (systems.presentFrame closes the frame). */
export const domCounter = createDomCounter();

/** textContent, only when the string differs from the last one written. Returns true on a write. */
export function setText(element, value) {
    if (element._text === value) return false;
    element._text = value;
    element.textContent = value;
    domCounter.mutation();
    return true;
}

/** innerHTML, only when the markup differs from the last one written. */
export function setHTML(element, html) {
    if (element._html === html) return false;
    element._html = html;
    element.innerHTML = html;
    domCounter.htmlWrite();
    return true;
}

/**
 * Number text: `format(value)` only runs when the number changed, so an unchanged score builds no string.
 * Without a formatter the number is written as is.
 */
export function setNumber(element, value, format = null) {
    if (element._number === value) return false;
    element._number = value;
    return setText(element, format ? format(value) : String(value));
}

/** Bar fill as transform: scaleX(ratio) (no layout), ratio clamped to 0..1 and quantised to 0.5 %. */
export function setScaleX(element, ratio) {
    const step = Math.round((ratio > 1 ? 1 : ratio > 0 ? ratio : 0) * SCALE_STEPS);
    if (element._scaleStep === step) return false;
    element._scaleStep = step;
    element.style.transform = SCALE_STRINGS[step];
    domCounter.mutation();
    return true;
}

/** style.opacity, quantised to 2 % steps. */
export function setOpacity(element, value) {
    const step = Math.round((value > 1 ? 1 : value > 0 ? value : 0) * OPACITY_STEPS);
    if (element._opacityStep === step) return false;
    element._opacityStep = step;
    element.style.opacity = OPACITY_STRINGS[step];
    domCounter.mutation();
    return true;
}

/** classList toggle that only writes when the class state actually changes. */
export function setClass(element, name, on) {
    const wanted = Boolean(on);
    if (element.classList.contains(name) === wanted) return false;
    element.classList.toggle(name, wanted);
    domCounter.mutation();
    return true;
}

/** className as a whole (one write when the set of classes changes). */
export function setClassName(element, value) {
    if (element._className === value) return false;
    element._className = value;
    element.className = value;
    domCounter.mutation();
    return true;
}

export function setHidden(element, hidden) {
    const wanted = Boolean(hidden);
    if (element.hidden === wanted) return false;
    element.hidden = wanted;
    domCounter.mutation();
    return true;
}

export function setAttr(element, name, value) {
    if (element.getAttribute(name) === value) return false;
    element.setAttribute(name, value);
    domCounter.mutation();
    return true;
}
