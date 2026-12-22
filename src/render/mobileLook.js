/**
 * The look for the direct-output tier (no composer, no pass, no texture): tone mapping happens inside each
 * material there, so the grade and a vignette live in three's CustomToneMapping hook. Only programs compiled
 * with renderer.toneMapping = CustomToneMapping contain the call; the composer tiers render into targets
 * without tone mapping, so their programs are not touched.
 *
 * The vignette needs the drawing-buffer size: one shared uniform, added to three's built-in shader uniforms
 * and the fog uniforms. Plain { x, y } objects are passed by reference when three clones uniforms, so one
 * write reaches every material. Materials without it read 0 and get no vignette.
 */
import * as THREE from "three";
import { LOOK, LOOK_GLSL } from "./look.js";

export const viewportUniform = { value: { x: 0, y: 0 } };

const STOCK_HOOK = "vec3 CustomToneMapping( vec3 color ) { return color; }";

export const DIRECT_LOOK_GLSL = /* glsl */ `
uniform vec2 streetViewport;
${LOOK_GLSL}
vec3 CustomToneMapping( vec3 color ) {
    // Vignette on the linear input, as in the output pass. Scaling keeps additive layers additive.
    if (streetViewport.x > 0.0) {
        float dist = length(gl_FragCoord.xy / streetViewport - 0.5);
        float vig = smoothstep(0.82, 0.18, dist * ${1 + LOOK.directVignette});
        color *= mix(${1 - LOOK.directVignette}, 1.0, vig);
    }
    // The grade works in display space: exact sRGB there and back (three encodes once more afterwards).
    vec3 mapped = ACESFilmicToneMapping(color);
    vec3 display = mix(pow(mapped, vec3(0.41666)) * 1.055 - 0.055, mapped * 12.92, vec3(lessThanEqual(mapped, vec3(0.0031308))));
    vec3 graded = streetGrade(display);
    return mix(pow(graded * 0.9478672986 + 0.0521327014, vec3(2.4)), graded * 0.0773993808, vec3(lessThanEqual(graded, vec3(0.04045))));
}
`;

/** Patches the tone-mapping chunk and registers the viewport uniform; safe to call twice. */
export function installDirectLook() {
    const chunk = THREE.ShaderChunk.tonemapping_pars_fragment;
    if (chunk.includes(STOCK_HOOK)) THREE.ShaderChunk.tonemapping_pars_fragment = chunk.replace(STOCK_HOOK, DIRECT_LOOK_GLSL);
    for (const shader of Object.values(THREE.ShaderLib)) shader.uniforms.streetViewport = viewportUniform;
    THREE.UniformsLib.fog.streetViewport = viewportUniform;
}
