import * as THREE from "three";
import { applyOcclusionFade } from "./occlusionShader.js";

/**
 * The holograms (Phase 8): all panels are one InstancedMesh with an additive scanline shader, so they cost one
 * draw. The symbols are procedural (no texture). They fade with their building (CAM-3) and with the fog; with
 * reduced motion the time stands still.
 */

const VERTEX = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
attribute vec3 aColor;
attribute float aSeed;
varying vec2 vUv;
varying vec3 vColor;
varying float vSeed;
void main() {
    vUv = uv;
    vColor = aColor;
    vSeed = aSeed;
    #include <begin_vertex>
    #include <project_vertex>
    #include <fog_vertex>
}
`;

const FRAGMENT = /* glsl */ `
#include <common>
#include <fog_pars_fragment>
uniform float uHoloTime;
varying vec2 vUv;
varying vec3 vColor;
varying float vSeed;
void main() {
    #include <clipping_planes_fragment>
    vec2 p = vUv * 2.0 - 1.0;
    // A thin frame, a ring emblem in the upper half and rows of blocks below it.
    float frame = step(0.92, max(abs(p.x), abs(p.y)));
    float radius = length((vUv - vec2(0.5, 0.68)) * vec2(1.0, 1.35));
    float ring = 1.0 - smoothstep(0.02, 0.05, abs(radius - 0.24 - 0.06 * fract(vSeed * 7.0)));
    float core = 1.0 - smoothstep(0.04, 0.11, radius);
    vec2 cell = floor(vec2(vUv.x * 6.0, vUv.y * 11.0));
    float block = step(0.5, fract(sin(dot(cell, vec2(12.9898, 78.233)) + vSeed * 43.7) * 43758.5453));
    float rows = block * step(vUv.y, 0.38) * step(0.1, vUv.y) * step(abs(p.x), 0.72) * step(0.25, fract(vUv.y * 11.0));
    float shape = max(max(frame * 0.55, ring), max(core * 0.8, rows * 0.7)) + 0.09;
    float scan = 0.68 + 0.32 * sin(vUv.y * 95.0 - uHoloTime * 5.0);
    float shimmer = 0.92 + 0.08 * sin(uHoloTime * 2.3 + vSeed * 40.0);
    float fogFade = 1.0;
    #ifdef USE_FOG
    fogFade = 1.0 - smoothstep(fogNear, fogFar, vFogDepth);
    #endif
    gl_FragColor = vec4(vColor * (shape * scan * shimmer * fogFade * 0.42), 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
}
`;

/** `spots` from world/streetDetails.js. Returns { mesh, update(seconds, still) }. */
export function createHolograms(spots) {
    const geometry = new THREE.PlaneGeometry(1, 1);
    const colors = new Float32Array(spots.length * 3);
    const seeds = new Float32Array(spots.length);
    spots.forEach((spot, i) => {
        colors.set(spot.color, i * 3);
        seeds[i] = spot.seed;
    });
    geometry.setAttribute("aColor", new THREE.InstancedBufferAttribute(colors, 3));
    geometry.setAttribute("aSeed", new THREE.InstancedBufferAttribute(seeds, 1));
    const material = new THREE.ShaderMaterial({
        name: "city:holograms",
        // The fog uniforms carry the shared viewport of the direct-output look (render/mobileLook.js).
        uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uHoloTime: { value: 0 } },
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        transparent: true,
        depthWrite: false,
        fog: true,
        blending: THREE.AdditiveBlending,
    });
    material.userData.shared = true;
    applyOcclusionFade(material);
    const mesh = new THREE.InstancedMesh(geometry, material, spots.length);
    mesh.name = "holograms";
    const matrix = new THREE.Matrix4();
    spots.forEach((spot, i) => mesh.setMatrixAt(i, matrix.makeScale(spot.width, spot.height, 1).setPosition(spot.x, spot.y, spot.z)));
    mesh.computeBoundingSphere();
    mesh.matrixAutoUpdate = false;
    mesh.renderOrder = 6;

    function update(seconds, still) {
        material.uniforms.uHoloTime.value = still ? 0 : seconds;
    }

    return { mesh, update };
}
