import * as THREE from "three";
import { HEIGHTS } from "../world/heights.js";

/**
 * Instanced ground decals ("splats"): fake light pools, glows and blob shadows in exactly 2 draw calls,
 * one additive layer and one multiplicative layer. Each splat is a flat quad on the ground with a
 * procedural shape (round falloff or a headlight beam), a colour and an intensity.
 *
 * Types live in a table (registerSplatType): Phase 3 registers blob shadows, the player's headlight and the
 * red/blue police glow; Phase 4a adds one lamp pool type per lamp tint (world/props.js lampPoolType); later
 * phases add reflections and shop windows the same way, without new meshes or materials.
 *
 * Per frame: begin(), push(type, x, z, yaw, width, length, intensity) per splat (pushTable for a fixed table
 * such as the lamp pools), end(). Nothing allocates.
 */

export const SPLAT_LAYERS = Object.freeze(["add", "multiply"]);
export const SPLAT_SHAPES = Object.freeze({ round: 0, beam: 1 });
/**
 * Instances per layer before density; a tier draws `capacity * splatDensity` of them. The add layer holds the
 * lamp pools of the whole map (50 today, Phase 4a) next to police glow and the headlight, also at half density.
 */
export const SPLAT_CAPACITY = Object.freeze({ add: 160, multiply: 48 });
/** Height of the decal plane: above every flat layer (world/heights.js, lamp pool level). */
export const SPLAT_Y = HEIGHTS.lampPool;

const types = new Map();

/**
 * Registers (or replaces) a splat type. `layer`: "add" (light, glow) or "multiply" (shadow; colour unused).
 * `intensity` scales every push of this type.
 */
export function registerSplatType(id, { layer, shape = "round", color = "#ffffff", intensity = 1 }) {
    if (!SPLAT_LAYERS.includes(layer)) throw new Error(`splat type ${id}: unknown layer ${layer}`);
    if (!(shape in SPLAT_SHAPES)) throw new Error(`splat type ${id}: unknown shape ${shape}`);
    const entry = { id, layer, shape: SPLAT_SHAPES[shape], color: new THREE.Color(color), intensity };
    types.set(id, entry);
    return entry;
}

export function splatType(id) {
    return types.get(id) ?? null;
}

export function splatTypeIds() {
    return [...types.keys()];
}

// Phase 3 types. Blob shadows and the headlight pool only run on tiers without shadow maps / player spot.
registerSplatType("blobShadow", { layer: "multiply", shape: "round", intensity: 0.62 });
registerSplatType("headlight", { layer: "add", shape: "beam", color: "#fff1c4", intensity: 0.55 });
registerSplatType("policeRed", { layer: "add", shape: "round", color: "#ff2040", intensity: 0.9 });
registerSplatType("policeBlue", { layer: "add", shape: "round", color: "#2f6bff", intensity: 1.05 });

const VERTEX = /* glsl */ `
    attribute vec3 aColor;
    attribute vec2 aParams;
    varying vec2 vUv;
    varying vec3 vColor;
    varying vec2 vParams;
    #include <fog_pars_vertex>
    void main() {
        vUv = uv;
        vColor = aColor;
        vParams = aParams;
        vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
    }
`;

const FRAGMENT = /* glsl */ `
    varying vec2 vUv;
    varying vec3 vColor;
    varying vec2 vParams;
    #include <fog_pars_fragment>
    void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float mask;
        if (vParams.x < 0.5) {
            // round: soft radial falloff
            float d = 1.0 - smoothstep(0.0, 1.0, length(p));
            mask = d * d;
        } else {
            // beam: narrow at the car (along = 0), widening and fading towards the far end
            float along = 1.0 - vUv.y;
            float width = mix(0.3, 1.0, along);
            mask = (1.0 - smoothstep(0.55, 1.0, abs(p.x) / width)) * smoothstep(0.0, 0.18, along) * (1.0 - along * along);
        }
        // Fade with the fog instead of tinting towards the fog colour (that would brighten an additive layer).
        float fogFade = 1.0;
        #ifdef USE_FOG
        fogFade = 1.0 - smoothstep(fogNear, fogFar, vFogDepth);
        #endif
        float strength = mask * vParams.y * fogFade;
        #ifdef SPLAT_MULTIPLY
        gl_FragColor = vec4(vec3(1.0 - clamp(strength, 0.0, 1.0)), 1.0);
        #else
        gl_FragColor = vec4(vColor * strength, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #endif
    }
`;

function createLayerMaterial(multiply) {
    const material = new THREE.ShaderMaterial({
        name: multiply ? "StreetHeatSplatMultiply" : "StreetHeatSplatAdd",
        uniforms: THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        defines: multiply ? { SPLAT_MULTIPLY: "" } : {},
        transparent: true,
        depthWrite: false,
        fog: true,
        blending: multiply ? THREE.MultiplyBlending : THREE.AdditiveBlending,
        // A shadow factor must not be tone mapped; the additive light is.
        toneMapped: !multiply,
    });
    material.userData.shared = true;
    return material;
}

function createLayer(quad, multiply, capacity) {
    const geometry = quad.clone();
    const colors = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3).setUsage(THREE.DynamicDrawUsage);
    const params = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 2), 2).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute("aColor", colors);
    geometry.setAttribute("aParams", params);
    const mesh = new THREE.InstancedMesh(geometry, createLayerMaterial(multiply), capacity);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.count = 0;
    mesh.frustumCulled = false;
    // Shadows first, then the light on top of them.
    mesh.renderOrder = multiply ? 3 : 4;
    mesh.name = multiply ? "splats:multiply" : "splats:add";
    return { mesh, colors, params, capacity, limit: capacity, count: 0 };
}

/**
 * The splat renderer: two InstancedMeshes added to `scene`. `setDensity(d)` caps every layer at
 * capacity * d (mobile draws half). Pushing beyond the cap is ignored (returns false).
 */
export function createSplats(scene, capacity = SPLAT_CAPACITY) {
    // Unit quad in the ground plane: x across, z along (+z = forward), uv.y = 1 at the back edge.
    const quad = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const layers = {
        multiply: createLayer(quad, true, capacity.multiply),
        add: createLayer(quad, false, capacity.add),
    };
    quad.dispose();
    for (const layer of Object.values(layers)) scene?.add(layer.mesh);
    let density = 1;

    function setDensity(value) {
        const next = Math.max(0, Math.min(1, Number(value) || 0));
        if (next === density) return;
        density = next;
        for (const layer of Object.values(layers)) layer.limit = Math.floor(layer.capacity * density);
    }

    function begin() {
        layers.add.count = 0;
        layers.multiply.count = 0;
    }

    /**
     * Adds one splat of a registered type at ground position (x, z), turned by `yaw` (0 = +z, like a car's
     * rotation.y), `width` across and `length` along. Returns false when the type is unknown or the layer is full.
     */
    function push(typeId, x, z, yaw, width, length, intensity = 1) {
        const type = types.get(typeId);
        if (!type) return false;
        const layer = type.layer === "add" ? layers.add : layers.multiply;
        if (layer.count >= layer.limit) return false;
        const i = layer.count;
        layer.count += 1;
        // Matrix = translate * rotateY(yaw) * scale(width, 1, length), column-major.
        const c = Math.cos(yaw);
        const s = Math.sin(yaw);
        const e = layer.mesh.instanceMatrix.array;
        const o = i * 16;
        e[o] = c * width;
        e[o + 1] = 0;
        e[o + 2] = -s * width;
        e[o + 3] = 0;
        e[o + 4] = 0;
        e[o + 5] = 1;
        e[o + 6] = 0;
        e[o + 7] = 0;
        e[o + 8] = s * length;
        e[o + 9] = 0;
        e[o + 10] = c * length;
        e[o + 11] = 0;
        e[o + 12] = x;
        e[o + 13] = SPLAT_Y;
        e[o + 14] = z;
        e[o + 15] = 1;
        writeLook(layer, i, type, intensity);
        return true;
    }

    /** Colour, shape and intensity of instance `i`. */
    function writeLook(layer, i, type, intensity) {
        const color = type.color;
        layer.colors.array[i * 3] = color.r;
        layer.colors.array[i * 3 + 1] = color.g;
        layer.colors.array[i * 3 + 2] = color.b;
        layer.params.array[i * 2] = type.shape;
        layer.params.array[i * 2 + 1] = type.intensity * intensity;
    }

    /**
     * One flat splat (yaw 0, `size` square) per table row within sqrt(radiusSq) of (cx, cz): row i lies at
     * (xz[2i], xz[2i + 1]) with type typeIds[i] and is skipped while records[i].destroyed. The loop, the distance
     * test and the instance writes stay in this one function: no double crosses a call per row (lamp pools).
     * Returns how many were pushed.
     */
    function pushTable(typeIds, xz, records, cx, cz, radiusSq, size) {
        let pushed = 0;
        for (let row = 0; row < typeIds.length; row += 1) {
            if (records[row].destroyed) continue;
            const x = xz[row * 2];
            const z = xz[row * 2 + 1];
            const dx = x - cx;
            const dz = z - cz;
            if (dx * dx + dz * dz > radiusSq) continue;
            const type = types.get(typeIds[row]);
            if (!type) continue;
            const layer = type.layer === "add" ? layers.add : layers.multiply;
            if (layer.count >= layer.limit) continue;
            const i = layer.count;
            layer.count += 1;
            const e = layer.mesh.instanceMatrix.array;
            const o = i * 16;
            e.fill(0, o, o + 16);
            e[o] = size;
            e[o + 5] = 1;
            e[o + 10] = size;
            e[o + 12] = x;
            e[o + 13] = SPLAT_Y;
            e[o + 14] = z;
            e[o + 15] = 1;
            writeLook(layer, i, type, 1);
            pushed += 1;
        }
        return pushed;
    }

    function finishLayer(layer) {
        layer.mesh.count = layer.count;
        if (layer.count === 0) return;
        layer.mesh.instanceMatrix.needsUpdate = true;
        layer.colors.needsUpdate = true;
        layer.params.needsUpdate = true;
    }

    function end() {
        finishLayer(layers.add);
        finishLayer(layers.multiply);
    }

    return {
        setDensity,
        begin,
        push,
        pushTable,
        end,
        /** The two meshes (draw calls): { add, multiply }. */
        meshes: { add: layers.add.mesh, multiply: layers.multiply.mesh },
        count(layer) {
            return layers[layer]?.count ?? 0;
        },
        limit(layer) {
            return layers[layer]?.limit ?? 0;
        },
        get density() {
            return density;
        },
    };
}
