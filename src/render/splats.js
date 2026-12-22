import { noseZ } from "../vehicleParts.js";
import * as THREE from "three";
import { HEIGHTS } from "../world/heights.js";

/**
 * Instanced ground decals ("splats"): fake light pools, glows and blob shadows in exactly 2 draw calls,
 * one additive layer and one multiplicative layer. Each splat is a flat quad on the ground with a
 * procedural shape (round falloff or a headlight beam), a colour and an intensity.
 *
 * Types live in a table (registerSplatType): Phase 3 registers blob shadows, the player's headlight and the
 * red/blue police glow; Phase 4a adds one lamp pool type per lamp tint (world/props.js lampPoolType); Phase 8
 * adds headlight cones, police flashes, wet-road reflection streaks, shop window glow, rain rings, the target
 * marker, chevrons and sight cone fans, without new meshes or materials.
 *
 * Every type belongs to a group with a fixed instance budget (SPLAT_BUDGETS). The critical groups (police glow,
 * target, sight cones) have their budget reserved: everything else together can only fill the rest of the layer,
 * so they are never dropped, whatever the push order. Within the rest the push order is the priority.
 *
 * Per frame: begin(), push(type, x, z, yaw, width, length, intensity) per splat (pushTable, pushDecals,
 * pushStreaks for fixed tables, pushRainRings), end(). Nothing allocates.
 */

export const SPLAT_LAYERS = Object.freeze(["add", "multiply"]);
export const SPLAT_SHAPES = Object.freeze({ round: 0, beam: 1, streak: 2, chevron: 3, marker: 4, fan: 5, shop: 6, ring: 7 });
/**
 * Instances per layer before density; a tier draws `capacity * splatDensity` of them. The add layer's group
 * budgets (SPLAT_BUDGETS) add up to less than its capacity, so at full density no group starves another; at half
 * density (80) the critical reserve leaves 54 for the rest, more than the 19 lamps ever within the pool radius.
 */
export const SPLAT_CAPACITY = Object.freeze({ add: 160, multiply: 48 });
/** Height of the decal plane: above every flat layer (world/heights.js, lamp pool level). */
export const SPLAT_Y = HEIGHTS.lampPool;

/**
 * Most instances per group in one frame. police: one glow per cop (HEAT_TIERS <= 14 + 2); target: marker plus 3
 * chevrons; sight: 6 cones; cone: the player and 8 near cars; lamp: street lamp pools; the reflection groups only
 * draw on tiers without the planar reflection. Types without a group are unlimited but not reserved.
 */
export const SPLAT_BUDGETS = Object.freeze({
    police: 16,
    target: 4,
    sight: 6,
    cone: 9,
    lamp: 28,
    carReflection: 20,
    lampReflection: 16,
    neonReflection: 10,
    flash: 6,
    shop: 12,
    rain: 24,
    other: Infinity,
});
export const SPLAT_CRITICAL_GROUPS = Object.freeze(["police", "target", "sight"]);
const GROUPS = Object.keys(SPLAT_BUDGETS);
const GROUP_BUDGET = GROUPS.map((name) => SPLAT_BUDGETS[name]);
const GROUP_CRITICAL = GROUPS.map((name) => SPLAT_CRITICAL_GROUPS.includes(name));
const CRITICAL_RESERVE = SPLAT_CRITICAL_GROUPS.reduce((sum, name) => sum + SPLAT_BUDGETS[name], 0);

const types = new Map();

/**
 * Registers (or replaces) a splat type. `layer`: "add" (light, glow) or "multiply" (shadow; colour unused).
 * `intensity` scales every push of this type.
 */
export function registerSplatType(id, { layer, shape = "round", color = "#ffffff", intensity = 1, group = "other" }) {
    if (!SPLAT_LAYERS.includes(layer)) throw new Error(`splat type ${id}: unknown layer ${layer}`);
    if (!(shape in SPLAT_SHAPES)) throw new Error(`splat type ${id}: unknown shape ${shape}`);
    if (!(group in SPLAT_BUDGETS)) throw new Error(`splat type ${id}: unknown group ${group}`);
    const entry = { id, layer, shape: SPLAT_SHAPES[shape], color: new THREE.Color(color), intensity, group: GROUPS.indexOf(group) };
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
registerSplatType("headlight", { layer: "add", shape: "beam", color: "#fff1c4", intensity: 0.55, group: "cone" });
registerSplatType("policeRed", { layer: "add", shape: "round", color: "#ff2040", intensity: 0.9, group: "police" });
registerSplatType("policeBlue", { layer: "add", shape: "round", color: "#2f6bff", intensity: 1.05, group: "police" });
// Phase 8. Headlight cones (desktop): faint ahead of the player's spot, the road light of near NPC cars.
registerSplatType("headlightCone", { layer: "add", shape: "beam", color: "#fff1c4", intensity: 0.09, group: "cone" });
registerSplatType("npcCone", { layer: "add", shape: "beam", color: "#ffedb0", intensity: 0.42, group: "cone" });
// The short double strobe on top of the police glow (off with reduced motion).
registerSplatType("policeFlashRed", { layer: "add", shape: "round", color: "#ff5a70", intensity: 0.9, group: "flash" });
registerSplatType("policeFlashBlue", { layer: "add", shape: "round", color: "#6f9bff", intensity: 1, group: "flash" });
// Wet-road reflections of lights (tiers without the planar reflection), stretched towards the camera.
registerSplatType("headStreak", { layer: "add", shape: "streak", color: "#fff1c4", intensity: 0.55, group: "carReflection" });
registerSplatType("tailStreak", { layer: "add", shape: "streak", color: "#ff394b", intensity: 0.6, group: "carReflection" });
registerSplatType("sirenStreakRed", { layer: "add", shape: "streak", color: "#ff2040", intensity: 0.8, group: "carReflection" });
registerSplatType("sirenStreakBlue", { layer: "add", shape: "streak", color: "#2f6bff", intensity: 0.95, group: "carReflection" });
registerSplatType("shopWarm", { layer: "add", shape: "shop", color: "#ffbe6e", intensity: 0.34, group: "shop" });
registerSplatType("shopCool", { layer: "add", shape: "shop", color: "#7fd8ff", intensity: 0.3, group: "shop" });
registerSplatType("rainRing", { layer: "add", shape: "ring", color: "#9fc4e8", intensity: 0.34, group: "rain" });
// Target marker, waypoint chevrons and the cops' sight cones (apex at the back edge, width = far width). The cones
// use the minimap's cop colours: patrol blue, chase red, search orange.
registerSplatType("targetMarker", { layer: "add", shape: "marker", color: "#ffe14d", intensity: 1, group: "target" });
registerSplatType("chevron", { layer: "add", shape: "chevron", color: "#ffe14d", intensity: 0.8, group: "target" });
registerSplatType("sightCone", { layer: "add", shape: "fan", color: "#63c8ff", intensity: 0.2, group: "sight" });
registerSplatType("sightConeChase", { layer: "add", shape: "fan", color: "#ff5a4c", intensity: 0.26, group: "sight" });
registerSplatType("sightConeSearch", { layer: "add", shape: "fan", color: "#ff9c45", intensity: 0.24, group: "sight" });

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
        } else if (vParams.x < 1.5) {
            // beam: narrow at the car (along = 0), widening and fading towards the far end
            float along = 1.0 - vUv.y;
            float width = mix(0.3, 1.0, along);
            mask = (1.0 - smoothstep(0.55, 1.0, abs(p.x) / width)) * smoothstep(0.0, 0.18, along) * (1.0 - along * along);
        } else if (vParams.x < 2.5) {
            // streak: a reflection from under the light (along = 0) towards the camera, broken by ripples
            float along = 1.0 - vUv.y;
            float side = 1.0 - smoothstep(0.0, 1.0, abs(p.x));
            float fall = smoothstep(0.0, 0.12, along) * (1.0 - along) * (1.0 - along);
            mask = side * side * fall * (0.75 + 0.25 * sin(along * 31.0));
        } else if (vParams.x < 3.5) {
            // chevron: a V pointing forward
            float along = 1.0 - vUv.y;
            float band = abs(along - (0.74 - 0.45 * abs(p.x)));
            mask = (1.0 - smoothstep(0.09, 0.17, band)) * (1.0 - smoothstep(0.82, 1.0, abs(p.x)));
        } else if (vParams.x < 4.5) {
            // marker: ring with a soft centre dot
            float r = length(p);
            mask = (1.0 - smoothstep(0.05, 0.13, abs(r - 0.82))) + 0.5 * (1.0 - smoothstep(0.08, 0.34, r));
        } else if (vParams.x < 5.5) {
            // fan: apex at the back edge, opening to the full width, rounded far end
            float along = 1.0 - vUv.y;
            float angle = abs(p.x) / max(along, 0.001);
            float reach = length(vec2(p.x * 0.5, along));
            mask = (1.0 - smoothstep(0.82, 1.0, angle)) * (1.0 - smoothstep(0.78, 1.0, reach)) * (1.0 - 0.6 * along);
        } else if (vParams.x < 6.5) {
            // shop window: a pane-striped patch on the sidewalk, brightest at the wall (back edge)
            float along = 1.0 - vUv.y;
            float pane = 0.72 + 0.28 * step(0.1, abs(fract(p.x * 1.5) - 0.5));
            mask = (1.0 - smoothstep(0.55, 1.0, abs(p.x))) * (1.0 - along) * pane;
        } else {
            // ring: a rain drop's ripple
            mask = 1.0 - smoothstep(0.04, 0.16, abs(length(p) - 0.8));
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
    // Add layer: instances per group and of all groups that are not critical, this frame.
    const groupCounts = new Int32Array(GROUPS.length);
    let ordinary = 0;

    /** Takes the next instance for `type`, or -1 when its layer or group budget is full. */
    function claim(layer, type) {
        if (layer.count >= layer.limit) return -1;
        if (layer === layers.add) {
            const group = type.group;
            if (groupCounts[group] >= GROUP_BUDGET[group]) return -1;
            if (!GROUP_CRITICAL[group]) {
                if (ordinary >= layer.limit - CRITICAL_RESERVE) return -1;
                ordinary += 1;
            }
            groupCounts[group] += 1;
        }
        const i = layer.count;
        layer.count += 1;
        return i;
    }

    function setDensity(value) {
        const next = Math.max(0, Math.min(1, Number(value) || 0));
        if (next === density) return;
        density = next;
        for (const layer of Object.values(layers)) layer.limit = Math.floor(layer.capacity * density);
    }

    function begin() {
        layers.add.count = 0;
        layers.multiply.count = 0;
        groupCounts.fill(0);
        ordinary = 0;
    }

    /**
     * Adds one splat of a registered type at ground position (x, z), turned by `yaw` (0 = +z, like a car's
     * rotation.y), `width` across and `length` along. Returns false when the type is unknown or the layer or the
     * type's group is full.
     */
    function push(typeId, x, z, yaw, width, length, intensity = 1) {
        const type = types.get(typeId);
        if (!type) return false;
        const layer = type.layer === "add" ? layers.add : layers.multiply;
        const i = claim(layer, type);
        if (i < 0) return false;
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
            const i = claim(layer, type);
            if (i < 0) continue;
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

    /**
     * A beam on the road ahead of a car: from its front bumper `length` metres on. Reads the pose and the model
     * length from the mesh itself, so no double crosses a call per car and frame.
     */
    function pushAhead(typeId, mesh, width, length) {
        const type = types.get(typeId);
        const model = mesh.userData.model;
        if (!type || !model) return;
        const i = claim(layers.add, type);
        if (i < 0) return;
        const c = Math.cos(mesh.rotation.y);
        const s = Math.sin(mesh.rotation.y);
        const ahead = noseZ(mesh.userData.parts.anchors) + length / 2 - 0.5;
        const e = layers.add.mesh.instanceMatrix.array;
        const m = i * 16;
        e.fill(0, m, m + 16);
        e[m] = c * width;
        e[m + 2] = -s * width;
        e[m + 5] = 1;
        e[m + 8] = s * length;
        e[m + 10] = c * length;
        e[m + 12] = mesh.position.x + s * ahead;
        e[m + 13] = SPLAT_Y;
        e[m + 14] = mesh.position.z + c * ahead;
        e[m + 15] = 1;
        writeLook(layers.add, i, type, 1);
    }

    /**
     * A sight fan from the car `mesh` towards `toward` ({ x, z }): it ends 2.5 m short of it, within
     * [minLength, maxLength] m, `widthRatio` times as wide as long. Like pushAhead, no double crosses the call.
     */
    function pushFan(typeId, mesh, toward, minLength, maxLength, widthRatio) {
        const type = types.get(typeId);
        if (!type) return;
        const i = claim(layers.add, type);
        if (i < 0) return;
        const dx = toward.x - mesh.position.x;
        const dz = toward.z - mesh.position.z;
        const distance = Math.sqrt(dx * dx + dz * dz);
        const s = distance > 0 ? dx / distance : 0;
        const c = distance > 0 ? dz / distance : 1;
        const length = Math.max(minLength, Math.min(maxLength, distance - 2.5));
        const e = layers.add.mesh.instanceMatrix.array;
        const m = i * 16;
        e.fill(0, m, m + 16);
        e[m] = c * length * widthRatio;
        e[m + 2] = -s * length * widthRatio;
        e[m + 5] = 1;
        e[m + 8] = s * length;
        e[m + 10] = c * length;
        e[m + 12] = mesh.position.x + s * length * 0.5;
        e[m + 13] = SPLAT_Y;
        e[m + 14] = mesh.position.z + c * length * 0.5;
        e[m + 15] = 1;
        writeLook(layers.add, i, type, 1);
    }

    /**
     * Fixed decals (shop windows): row i of `rows` is x, z, yaw, width, length (5 values), typeIds[i] its type;
     * only rows within sqrt(radiusSq) of (cx, cz) are pushed.
     */
    function pushDecals(typeIds, rows, cx, cz, radiusSq) {
        for (let row = 0; row < typeIds.length; row += 1) {
            const o = row * 5;
            const x = rows[o];
            const z = rows[o + 1];
            const dx = x - cx;
            const dz = z - cz;
            if (dx * dx + dz * dz > radiusSq) continue;
            const type = types.get(typeIds[row]);
            if (!type) continue;
            const layer = type.layer === "add" ? layers.add : layers.multiply;
            const i = claim(layer, type);
            if (i < 0) continue;
            const c = Math.cos(rows[o + 2]);
            const s = Math.sin(rows[o + 2]);
            const e = layer.mesh.instanceMatrix.array;
            const m = i * 16;
            e.fill(0, m, m + 16);
            e[m] = c * rows[o + 3];
            e[m + 2] = -s * rows[o + 3];
            e[m + 5] = 1;
            e[m + 8] = s * rows[o + 4];
            e[m + 10] = c * rows[o + 4];
            e[m + 12] = x;
            e[m + 13] = SPLAT_Y;
            e[m + 14] = z;
            e[m + 15] = 1;
            writeLook(layer, i, type, 1);
        }
    }

    /**
     * Reflection streaks under fixed lights (street lamps, neon signs): for each table row near (cx, cz) a streak
     * starting below the light (xz[2i], xz[2i + 1]) and running `length` towards the camera at (camX, camZ).
     * Rows with records[i].destroyed are skipped.
     */
    function pushStreaks(typeIds, xz, records, cx, cz, radiusSq, camX, camZ, width, length, intensity) {
        for (let row = 0; row < typeIds.length; row += 1) {
            if (records !== null && records[row].destroyed) continue;
            const x = xz[row * 2];
            const z = xz[row * 2 + 1];
            const dx = x - cx;
            const dz = z - cz;
            if (dx * dx + dz * dz > radiusSq) continue;
            const type = types.get(typeIds[row]);
            if (!type) continue;
            const i = claim(layers.add, type);
            if (i < 0) continue;
            const tx = camX - x;
            const tz = camZ - z;
            const distance = Math.sqrt(tx * tx + tz * tz) || 1;
            const s = tx / distance;
            const c = tz / distance;
            const e = layers.add.mesh.instanceMatrix.array;
            const m = i * 16;
            e.fill(0, m, m + 16);
            e[m] = c * width;
            e[m + 2] = -s * width;
            e[m + 5] = 1;
            e[m + 8] = s * length;
            e[m + 10] = c * length;
            e[m + 12] = x + s * length * 0.5;
            e[m + 13] = SPLAT_Y;
            e[m + 14] = z + c * length * 0.5;
            e[m + 15] = 1;
            writeLook(layers.add, i, type, intensity);
        }
    }

    /**
     * Rain ripples around (cx, cz): `count` rings, each living 0.5 s at a spot hashed from its index and cycle
     * (no random numbers, nothing stored). The spots tile the world in `span` metres, so a ring stays where it
     * fell while the player drives on.
     */
    function pushRainRings(count, seconds, cx, cz, span, intensity) {
        const type = types.get("rainRing");
        for (let ring = 0; ring < count; ring += 1) {
            const i = claim(layers.add, type);
            if (i < 0) return;
            const time = seconds * 2 + ring * 0.618034;
            const cycle = Math.floor(time);
            const age = time - cycle;
            const hx = Math.sin(ring * 127.1 + (cycle % 997) * 311.7) * 43758.5453;
            const hz = Math.sin(ring * 269.5 + (cycle % 997) * 183.3) * 24634.6345;
            let ox = ((hx - Math.floor(hx)) * span - cx) % span;
            let oz = ((hz - Math.floor(hz)) * span - cz) % span;
            if (ox < 0) ox += span;
            if (oz < 0) oz += span;
            const size = 0.25 + age * 1.1;
            const e = layers.add.mesh.instanceMatrix.array;
            const m = i * 16;
            e.fill(0, m, m + 16);
            e[m] = size;
            e[m + 5] = 1;
            e[m + 10] = size;
            e[m + 12] = cx + ox - span * 0.5;
            e[m + 13] = SPLAT_Y;
            e[m + 14] = cz + oz - span * 0.5;
            e[m + 15] = 1;
            writeLook(layers.add, i, type, intensity * (1 - age));
        }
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
        pushAhead,
        pushFan,
        pushDecals,
        pushStreaks,
        pushRainRings,
        end,
        /** The two meshes (draw calls): { add, multiply }. */
        meshes: { add: layers.add.mesh, multiply: layers.multiply.mesh },
        count(layer) {
            return layers[layer]?.count ?? 0;
        },
        /** Add-layer instances of a budget group this frame (tests). */
        groupCount(group) {
            return groupCounts[GROUPS.indexOf(group)] ?? 0;
        },
        limit(layer) {
            return layers[layer]?.limit ?? 0;
        },
        get density() {
            return density;
        },
    };
}
