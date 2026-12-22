/**
 * The neon-noir look without WebGL (Phase 8): one closed-form grade in display (sRGB) space, the 32^3 LUT the
 * output pass samples on desktop, the same formula as GLSL for the direct-output tier (render/mobileLook.js)
 * and the procedural lens dirt. All constants live in LOOK, so LUT and shader cannot drift apart.
 */
import { mulberry32 } from "../core/rng.js";

export const LOOK = Object.freeze({
    // Cool shadows: scales luma * (1 - luma)^2, so black, white and additive layers stay untouched.
    shadowTint: Object.freeze([-0.08, 0.005, 0.16]),
    // Gentle lift of the darker values (never darkens).
    lift: 0.06,
    // Saturation boost of muted colours; already saturated neon gets almost none.
    vibrance: 0.12,
    // red - blue above 1/warmth counts as warm lamp light or skin: no cool tint, no boost.
    warmth: 3,
    // Vignette of the direct-output tier (the composer tiers keep theirs in the output pass).
    directVignette: 0.16,
});

export const LUT_SIZE = 32;
export const LENS_DIRT_SIZE = 128;

const LUMA = [0.2126, 0.7152, 0.0722];
const clamp01 = (value) => (value < 0 ? 0 : value > 1 ? 1 : value);
const luma = (r, g, b) => r * LUMA[0] + g * LUMA[1] + b * LUMA[2];
const tinted = (c, tint, weight) => c + tint * weight * (tint > 0 ? 1 - c : c);
const lifted = (c) => c + LOOK.lift * c * (1 - c) * (1 - c);

/** Grades a display-space colour (0..1 per channel) into `out` (array of 3) and returns it. */
export function gradeNeonNoir(r, g, b, out = [0, 0, 0]) {
    const l0 = luma(r, g, b);
    const warm = clamp01((r - b) * LOOK.warmth);
    const shadow = l0 * (1 - l0) * (1 - l0) * (1 - warm);
    const cr = lifted(tinted(r, LOOK.shadowTint[0], shadow));
    const cg = lifted(tinted(g, LOOK.shadowTint[1], shadow));
    const cb = lifted(tinted(b, LOOK.shadowTint[2], shadow));
    const l = luma(cr, cg, cb);
    const hi = Math.max(cr, cg, cb);
    const lo = Math.min(cr, cg, cb);
    // Boost towards, but never into, the clipping limits.
    const ceiling = hi + (1 - hi) * 0.5;
    const floor = lo * 0.5;
    const boost = Math.min(
        1 + LOOK.vibrance * (1 - (hi - lo)) * (1 - warm),
        (ceiling - l) / Math.max(hi - l, 1e-4),
        (l - floor) / Math.max(l - lo, 1e-4)
    );
    out[0] = clamp01(l + (cr - l) * boost);
    out[1] = clamp01(l + (cg - l) * boost);
    out[2] = clamp01(l + (cb - l) * boost);
    return out;
}

const num = (value) => (Number.isInteger(value) ? `${value}.0` : String(value));
const vec3 = (values) => `vec3(${values.map(num).join(", ")})`;

/** gradeNeonNoir as GLSL (`vec3 streetGrade(vec3 c)`), generated from the same constants. */
export const LOOK_GLSL = /* glsl */ `
vec3 streetGrade(vec3 c) {
    const vec3 streetLuma = ${vec3(LUMA)};
    const vec3 tint = ${vec3(LOOK.shadowTint)};
    float l = dot(c, streetLuma);
    float warm = clamp((c.r - c.b) * ${num(LOOK.warmth)}, 0.0, 1.0);
    float shadow = l * (1.0 - l) * (1.0 - l) * (1.0 - warm);
    c += tint * shadow * mix(c, 1.0 - c, step(0.0, tint));
    c += ${num(LOOK.lift)} * c * (1.0 - c) * (1.0 - c);
    l = dot(c, streetLuma);
    float hi = max(c.r, max(c.g, c.b));
    float lo = min(c.r, min(c.g, c.b));
    float ceiling = hi + (1.0 - hi) * 0.5;
    float boost = min(1.0 + ${num(LOOK.vibrance)} * (1.0 - (hi - lo)) * (1.0 - warm),
        min((ceiling - l) / max(hi - l, 1e-4), (l - lo * 0.5) / max(l - lo, 1e-4)));
    return clamp(l + (c - l) * boost, 0.0, 1.0);
}
`;

/**
 * The grade as RGBA8 data for a size^3 3D texture: red runs fastest, then green, then blue
 * (the x, y, z of a THREE.Data3DTexture).
 */
export function buildLookLut(size = LUT_SIZE) {
    const data = new Uint8Array(size * size * size * 4);
    const out = [0, 0, 0];
    const step = 1 / (size - 1);
    let i = 0;
    for (let b = 0; b < size; b += 1) {
        for (let g = 0; g < size; g += 1) {
            for (let r = 0; r < size; r += 1) {
                gradeNeonNoir(r * step, g * step, b * step, out);
                data[i] = Math.round(out[0] * 255);
                data[i + 1] = Math.round(out[1] * 255);
                data[i + 2] = Math.round(out[2] * 255);
                data[i + 3] = 255;
                i += 4;
            }
        }
    }
    return data;
}

/**
 * Procedural lens dirt (RGBA8, size x size): soft specks and a few larger smudges from a private random
 * stream (the game's seeded Math.random is not touched). The output pass multiplies it with the bloom result.
 */
export function buildLensDirt(size = LENS_DIRT_SIZE, seed = 4177) {
    const random = mulberry32(seed);
    const field = new Float32Array(size * size);
    const addBlob = (radius, strength) => {
        const cx = random() * size;
        const cy = random() * size;
        const r = radius * size;
        for (let y = Math.max(0, Math.floor(cy - r)); y < Math.min(size, Math.ceil(cy + r)); y += 1) {
            for (let x = Math.max(0, Math.floor(cx - r)); x < Math.min(size, Math.ceil(cx + r)); x += 1) {
                const d = Math.hypot(x - cx, y - cy) / r;
                if (d < 1) field[y * size + x] += strength * (1 - d * d);
            }
        }
    };
    for (let i = 0; i < 90; i += 1) addBlob(0.008 + random() * 0.03, 0.2 + random() * 0.55);
    for (let i = 0; i < 12; i += 1) addBlob(0.08 + random() * 0.12, 0.08 + random() * 0.18);
    const data = new Uint8Array(size * size * 4);
    for (let i = 0; i < field.length; i += 1) {
        const value = Math.round(clamp01(field[i]) * 255);
        data[i * 4] = value;
        data[i * 4 + 1] = value;
        data[i * 4 + 2] = value;
        data[i * 4 + 3] = 255;
    }
    return data;
}
