// Colours come from the CSS tokens (:root) so the HUD canvases and the stylesheet stay in sync.
const palette = {};

export function tok(name, fallback) {
    if (!palette[name]) palette[name] = getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim() || fallback;
    return palette[name];
}
