import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { mulberry32, withRandomSource } from "../core/rng.js";
import { HEIGHTS } from "../world/heights.js";
import { applyOcclusionFade } from "../world/occlusionShader.js";

/**
 * Wet streets on the high tier (Phase 8): a planar reflection of the emissive things only, mirrored at road height
 * into one half-resolution target that the asphalt shader adds by wetness.
 *
 * The reflected set is its own small scene instead of a layer of the game scene, so the pass needs no traversal of
 * the city, no lights and no shadow pass, and costs exactly 2 draws:
 *  - one static mesh with the windows and neon signs of the whole city (their levels baked into the colours),
 *  - one InstancedMesh of small light boxes: car lights, police beacons, street lamp bulbs, roof beacons.
 * Nothing is rendered while the road is dry, behind the garage or on tiers with `reflection: 0` (splat streaks
 * there). The mirrored camera shares the main camera's projection, so a road pixel finds its reflection at the
 * same screen position with x flipped.
 */

export const REFLECTION_STRENGTH = 0.7;
export const REFLECTION_HEIGHT = HEIGHTS.road;
export const REFLECTION_LIGHT_CAPACITY = 256;
// Cars, lamps and roof beacons further than this from the player are left out (the view reaches about 60 m).
const LIGHT_RADIUS = 90;
// Object uuids of the reflection come from their own stream, never from the seeded game stream.
const UUID_SEED = 0x2e7ec7;

// Own stream too: the module may load after the game stream was seeded.
const black = withRandomSource(mulberry32(UUID_SEED ^ 0x1), () => new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1));
black.needsUpdate = true;

/** Shared by the asphalt material(s) and the reflection pass, which writes them every frame. */
export const reflectionUniforms = {
    uReflectionMap: { value: black },
    uReflectionStrength: { value: 0 },
    uReflectionScreen: { value: new THREE.Vector2(1, 1) },
};

const VERTEX_PARS = `#include <common>
varying vec3 vReflectionWorld;`;
const VERTEX_MAIN = `#include <project_vertex>
vReflectionWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;`;
const FRAGMENT_PARS = `#include <common>
varying vec3 vReflectionWorld;
uniform sampler2D uReflectionMap;
uniform float uReflectionStrength;
uniform vec2 uReflectionScreen;`;
// Six taps down the screen (towards the viewer) from the blurred mip levels: every light becomes one soft streak that
// widens with the distance. Sharp taps broke the window rows into confetti. A slow static swell bends the streaks.
const FRAGMENT_MAIN = `#include <emissivemap_fragment>
if (uReflectionStrength > 0.0) {
    vec2 wetUv = gl_FragCoord.xy / uReflectionScreen;
    wetUv.x = 1.0 - wetUv.x;
    vec2 p = vReflectionWorld.xz;
    float swell = sin(p.x * 0.9 + 1.3 * sin(p.y * 0.7)) * sin(p.y * 1.1 + 1.1 * sin(p.x * 0.6));
    wetUv.x += swell * 0.0022;
    vec3 wet = texture2D(uReflectionMap, wetUv, 1.6).rgb * 0.24
        + texture2D(uReflectionMap, wetUv + vec2(0.0, 0.014), 1.9).rgb * 0.22
        + texture2D(uReflectionMap, wetUv + vec2(0.0, 0.03), 2.2).rgb * 0.19
        + texture2D(uReflectionMap, wetUv + vec2(0.0, 0.048), 2.5).rgb * 0.15
        + texture2D(uReflectionMap, wetUv + vec2(0.0, 0.068), 2.8).rgb * 0.12
        + texture2D(uReflectionMap, wetUv + vec2(0.0, 0.09), 3.1).rgb * 0.08;
    totalEmissiveRadiance += wet * uReflectionStrength * (0.88 + 0.12 * swell);
}`;

/** Lets a MeshStandardMaterial (the asphalt) show the reflection. Returns the material. */
export function applyWetReflection(material, uniforms = reflectionUniforms) {
    material.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, uniforms);
        shader.vertexShader = shader.vertexShader
            .replace("#include <common>", VERTEX_PARS)
            .replace("#include <project_vertex>", VERTEX_MAIN);
        shader.fragmentShader = shader.fragmentShader
            .replace("#include <common>", FRAGMENT_PARS)
            .replace("#include <emissivemap_fragment>", FRAGMENT_MAIN);
    };
    material.customProgramCacheKey = () => "street-heat-wet-reflection";
    return material;
}

/**
 * Writes into `mirrored` the camera seen below the plane y = height: reflected position and axes, with its local x
 * flipped back so it stays a right-handed camera (no winding flip).
 */
export function mirrorCamera(camera, mirrored, height = REFLECTION_HEIGHT) {
    const source = camera.matrixWorld.elements;
    const e = mirrored.matrixWorld.elements;
    for (let column = 0; column < 4; column += 1) {
        const o = column * 4;
        const sign = column === 0 ? -1 : 1;
        e[o] = source[o] * sign;
        e[o + 1] = (column === 3 ? 2 * height - source[o + 1] : -source[o + 1] * sign);
        e[o + 2] = source[o + 2] * sign;
        e[o + 3] = source[o + 3];
    }
    mirrored.matrixWorldInverse.copy(mirrored.matrixWorld).invert();
    mirrored.projectionMatrix.copy(camera.projectionMatrix);
    mirrored.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    return mirrored;
}

/** The reflection pass of one renderer. `setSource(world.reflection)` hands it the city's emitters. */
export function createWetReflection({ renderer }) {
    const uuids = mulberry32(UUID_SEED);
    const privately = (build) => withRandomSource(uuids, build);
    const size = new THREE.Vector2();
    let source = null;
    let staticMesh = null;
    let target = null;
    let count = 0;

    const { scene, mirrored, lights } = privately(() => {
        const scene = new THREE.Scene();
        scene.matrixWorldAutoUpdate = false;
        scene.fog = new THREE.Fog(0x000000, 40, 120);
        const mirrored = new THREE.PerspectiveCamera();
        mirrored.matrixAutoUpdate = false;
        mirrored.matrixWorldAutoUpdate = false;
        const lights = new THREE.InstancedMesh(new THREE.BoxGeometry(0.42, 0.3, 0.42), new THREE.MeshBasicMaterial({ name: "reflection:lights" }), REFLECTION_LIGHT_CAPACITY);
        lights.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(REFLECTION_LIGHT_CAPACITY * 3), 3);
        lights.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        lights.instanceColor.setUsage(THREE.DynamicDrawUsage);
        lights.frustumCulled = false;
        lights.count = 0;
        lights.name = "reflection:lights";
        scene.add(lights);
        return { scene, mirrored, lights };
    });
    const cityMaterial = privately(() => applyOcclusionFade(new THREE.MeshBasicMaterial({ name: "reflection:city", vertexColors: true })));
    const matrices = lights.instanceMatrix.array;
    const colors = lights.instanceColor.array;

    /** Windows and neon of the city as one mesh, each part's current material level baked into its colours. */
    function buildStatic() {
        if (staticMesh || !source?.meshes.length) return;
        privately(() => {
            const parts = source.meshes.map((mesh) => {
                const geometry = new THREE.BufferGeometry();
                geometry.setAttribute("position", mesh.geometry.getAttribute("position"));
                const color = mesh.geometry.getAttribute("color").clone();
                const level = mesh.material.color;
                for (let i = 0; i < color.count; i += 1) color.setXYZ(i, color.getX(i) * level.r, color.getY(i) * level.g, color.getZ(i) * level.b);
                geometry.setAttribute("color", color);
                geometry.setIndex(mesh.geometry.index);
                return geometry;
            });
            staticMesh = new THREE.Mesh(mergeGeometries(parts), cityMaterial);
            staticMesh.name = "reflection:city";
            staticMesh.frustumCulled = false;
            staticMesh.matrixAutoUpdate = false;
            scene.add(staticMesh);
        });
    }

    function box(x, y, z, r, g, b) {
        if (count >= REFLECTION_LIGHT_CAPACITY) return;
        const o = count * 16;
        matrices.fill(0, o, o + 16);
        matrices[o] = 1;
        matrices[o + 5] = 1;
        matrices[o + 10] = 1;
        matrices[o + 12] = x;
        matrices[o + 13] = y;
        matrices[o + 14] = z;
        matrices[o + 15] = 1;
        colors[count * 3] = r;
        colors[count * 3 + 1] = g;
        colors[count * 3 + 2] = b;
        count += 1;
    }

    /** Head and tail lights of a car mesh; `beacon`: 0 none, 1 red, 2 blue. */
    function addCar(mesh, beacon = 0) {
        const model = mesh.userData.model;
        if (!model) return;
        const s = Math.sin(mesh.rotation.y);
        const c = Math.cos(mesh.rotation.y);
        const x = mesh.position.x;
        const z = mesh.position.z;
        const half = model.length / 2;
        const side = model.width * 0.3;
        for (let k = -1; k <= 1; k += 2) {
            const ox = c * side * k;
            const oz = -s * side * k;
            box(x + s * half + ox, 0.75, z + c * half + oz, 2.6, 2.3, 1.6);
            box(x - s * half + ox, 0.8, z - c * half + oz, 2, 0.18, 0.24);
        }
        if (beacon === 1) box(x, 1.7, z, 4, 0.25, 0.5);
        else if (beacon === 2) box(x, 1.7, z, 0.35, 1, 4.2);
    }

    /** The fixed lights near (cx, cz): standing street lamp bulbs and the pulsing roof beacons. */
    function addCityLights(cx, cz) {
        if (!source) return;
        const radiusSq = LIGHT_RADIUS * LIGHT_RADIUS;
        const { lamps, lampColors, beacons } = source;
        for (let i = 0; i < lamps.length; i += 1) {
            const lamp = lamps[i];
            const dx = lamp.x - cx;
            const dz = lamp.z - cz;
            if (lamp.destroyed || dx * dx + dz * dz > radiusSq) continue;
            box(lamp.x, 4.7, lamp.z, lampColors[i * 3] * 2.4, lampColors[i * 3 + 1] * 2.4, lampColors[i * 3 + 2] * 2.4);
        }
        for (let i = 0; i < beacons.length; i += 1) {
            const beacon = beacons[i];
            const dx = beacon.x - cx;
            const dz = beacon.z - cz;
            if (dx * dx + dz * dz > radiusSq) continue;
            const color = beacon.material.color;
            box(beacon.x, beacon.y, beacon.z, color.r, color.g, color.b);
        }
    }

    function off() {
        reflectionUniforms.uReflectionStrength.value = 0;
        reflectionUniforms.uReflectionMap.value = black;
        return false;
    }

    return {
        /** `next`: { meshes, lamps, lampColors, beacons } (world/build.js). */
        setSource(next) {
            source = next;
        },
        /** Starts this frame's light list; end() closes it with the fixed lights around (cx, cz). */
        begin() {
            count = 0;
        },
        addCar,
        /**
         * Compiles both programs before the first wet frame. The city mesh itself is merged only then (it bakes the
         * night levels of that moment), so a one-triangle stand-in carries its material here.
         */
        prewarm() {
            const standIn = privately(() => {
                const geometry = new THREE.BufferGeometry();
                geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(9), 3));
                geometry.setAttribute("color", new THREE.BufferAttribute(new Float32Array(9), 3));
                return new THREE.Mesh(geometry, cityMaterial);
            });
            scene.add(standIn);
            try {
                return renderer.compileAsync?.(scene, mirrored);
            } finally {
                scene.remove(standIn);
                standIn.geometry.dispose();
            }
        },
        end(cx, cz) {
            addCityLights(cx, cz);
            lights.count = count;
            lights.instanceMatrix.needsUpdate = true;
            lights.instanceColor.needsUpdate = true;
        },
        /**
         * Renders the mirrored emitters for this frame. `share` is the tier's resolution share (0 = no reflection),
         * `fog` the game's fog. Returns false when nothing was rendered.
         */
        render(camera, wetness, share, fog) {
            if (!(share > 0) || !(wetness > 0.001)) return off();
            buildStatic();
            renderer.getDrawingBufferSize(size);
            const width = Math.max(1, Math.round(size.x * share));
            const height = Math.max(1, Math.round(size.y * share));
            if (!target) target = privately(() => new THREE.WebGLRenderTarget(width, height, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }));
            else if (target.width !== width || target.height !== height) target.setSize(width, height);
            if (fog) {
                scene.fog.near = fog.near;
                scene.fog.far = fog.far;
            }
            camera.updateMatrixWorld();
            mirrorCamera(camera, mirrored);
            const previous = renderer.getRenderTarget();
            // The scene has no lights and no background: no shadow pass, cleared to black.
            renderer.setRenderTarget(target);
            renderer.render(scene, mirrored);
            renderer.setRenderTarget(previous);
            reflectionUniforms.uReflectionMap.value = target.texture;
            reflectionUniforms.uReflectionStrength.value = Math.min(1, wetness) * REFLECTION_STRENGTH;
            reflectionUniforms.uReflectionScreen.value.copy(size);
            return true;
        },
        /** Frees the target (tiers without reflection). */
        release() {
            off();
            target?.dispose();
            target = null;
        },
        scene,
        camera: mirrored,
        get target() {
            return target;
        },
    };
}
