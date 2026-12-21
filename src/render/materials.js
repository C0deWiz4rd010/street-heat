/**
 * Material helpers shared by world, cars and the render pipeline (no WebGL needed).
 *
 * Reflections (GPU-M1): there is no scene.environment any more. Only materials that visibly reflect
 * (car paint, glass, rims, water, landmark glass) get the PMREM room environment as envMap. render.js
 * installs the texture once at startup (before the world is built); in Node it stays null and
 * markReflective is a no-op.
 */

export const REFLECTION_INTENSITY = 0.35;
let environment = null;

export function setReflectionEnvironment(texture) {
    environment = texture;
}

export function getReflectionEnvironment() {
    return environment;
}

/** Gives a reflective material the shared environment map; returns the material for chaining. */
export function markReflective(material, intensity = REFLECTION_INTENSITY) {
    if (!material || !environment) return material;
    if (material.envMap !== environment) {
        material.envMap = environment;
        material.needsUpdate = true;
    }
    material.envMapIntensity = intensity;
    return material;
}

/** Below this opacity a fading layer is taken out of the render lists entirely. */
export const FADE_HIDE_OPACITY = 0.01;

/**
 * Sets a fading transparent layer's opacity and hides the material at (near) zero, so three never adds
 * it to a render list (GPU-R8: dry puddles, beams without headlights, faded scanner cores).
 */
export function setFadeOpacity(material, opacity) {
    material.opacity = opacity;
    material.visible = opacity > FADE_HIDE_OPACITY;
}
