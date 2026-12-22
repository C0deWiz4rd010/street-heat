import { FADE_KEEP_HEIGHT, FADE_SLOTS, occlusionUniforms } from "./occlusion.js";

/**
 * Screen-door fade of the occluding buildings (CAM-3): fragments inside a faded box are discarded by a fixed 4x4
 * ordered dither in the opaque pass. No transparency, no sorting, depth is written as before. The threshold does
 * not move with time, so the pattern cannot shimmer or pulse. The shadow (depth) material stays untouched, so a
 * faded building still casts its shadow.
 */

const KEY = "street-heat-occlusion";
/** Share of the pixels discarded at amount 1 (13 of 16): a faint remnant of the building stays. */
export const FADE_MAX_SHARE = 0.8125;

const VERTEX_PARS = `#include <common>
varying vec3 vFadeWorld;`;

const VERTEX_MAIN = `#include <project_vertex>
vec4 fadeWorld = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
fadeWorld = instanceMatrix * fadeWorld;
#endif
vFadeWorld = (modelMatrix * fadeWorld).xyz;`;

const FRAGMENT_PARS = `#include <common>
varying vec3 vFadeWorld;
uniform vec4 uFadeBoxes[${FADE_SLOTS}];
uniform float uFadeHeight[${FADE_SLOTS}];
uniform float uFadeAmount[${FADE_SLOTS}];
uniform int uFadeCount;
float fadeBayer2(vec2 p) {
    p = floor(p);
    return fract(p.x * 0.5 + p.y * p.y * 0.75);
}
float fadeBayer4(vec2 p) {
    return fadeBayer2(0.5 * p) * 0.25 + fadeBayer2(p);
}`;

const FRAGMENT_MAIN = `#include <clipping_planes_fragment>
if (uFadeCount > 0 && vFadeWorld.y > ${FADE_KEEP_HEIGHT.toFixed(2)}) {
    float fade = 0.0;
    for (int i = 0; i < ${FADE_SLOTS}; i++) {
        if (i >= uFadeCount) break;
        vec4 box = uFadeBoxes[i];
        if (vFadeWorld.x >= box.x && vFadeWorld.z >= box.y && vFadeWorld.x <= box.z && vFadeWorld.z <= box.w
            && vFadeWorld.y <= uFadeHeight[i]) fade = max(fade, uFadeAmount[i]);
    }
    if (fadeBayer4(gl_FragCoord.xy) < fade * ${FADE_MAX_SHARE}) discard;
}`;

/**
 * Adds the occlusion fade to a material that belongs to buildings, on top of its own onBeforeCompile. All
 * materials share the one uniform set. Returns the material.
 */
export function applyOcclusionFade(material, uniforms = occlusionUniforms) {
    if (material.userData.occlusionFade) return material;
    const compile = material.onBeforeCompile;
    // Read before replacing the hook: three's default key is the source text of onBeforeCompile.
    const key = `${material.customProgramCacheKey()}|${KEY}:${material.type}`;
    material.onBeforeCompile = function onBeforeCompile(shader, renderer) {
        compile.call(this, shader, renderer);
        shader.uniforms = Object.assign(shader.uniforms ?? {}, uniforms);
        shader.vertexShader = shader.vertexShader
            .replace("#include <common>", VERTEX_PARS)
            .replace("#include <project_vertex>", VERTEX_MAIN);
        shader.fragmentShader = shader.fragmentShader
            .replace("#include <common>", FRAGMENT_PARS)
            .replace("#include <clipping_planes_fragment>", FRAGMENT_MAIN);
    };
    material.customProgramCacheKey = () => key;
    material.userData.occlusionFade = true;
    return material;
}
