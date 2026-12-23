import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { FINISHES, lookKey } from "./data/looks.js";
import { GLASS_COLOR, archetypeFor, archetypeId, modelWheelLayout, sideContour, wheelLayout } from "./data/vehicles.js";
import { LIGHT_STYLES, PARTS, RIM_STYLES, TIRE_STYLES, box, noseZ, partContext } from "./vehicleParts.js";
import { markReflective, setFadeOpacity } from "./render/materials.js";
import { getModels } from "./render/models.js";
import { mulberry32, withRandomSource, random } from "./core/rng.js";

// Car builder. Two kinds of cars share the cached geometry:
// - the player car (options.player or options.headlightSpot): per-car paint (looks, liveries), details and
//   lights baked per look colour (two-tone roof, head-light and neon colour), four single-draw spinning and
//   steering wheels, a real headlight spot; at most 9 draws;
// - NPC cars (traffic, police, rivals, convoys): shared materials only, details baked into one vertex-coloured
//   mesh, static merged wheels, beacons in two shared phase groups. Full detail costs at most 9 draws
//   (police 11); the LOD (`lod: "low"`, setCarLod) is one vertex-coloured body plus one emissive light mesh.
// Shapes with a Blender model (render/models.js) take their geometry from it, all others are built from boxes;
// both have the same meshes, materials and draws.

export function createMaterial(color, options = {}) {
    return new THREE.MeshStandardMaterial({
        color,
        roughness: options.roughness ?? 0.38,
        metalness: options.metalness ?? 0.25,
        emissive: options.emissive ?? "#000000",
        emissiveIntensity: options.emissiveIntensity ?? 0,
        transparent: options.transparent ?? false,
        opacity: options.opacity ?? 1,
        vertexColors: options.vertexColors ?? false,
    });
}

export function addBox(group, size, position, material, cast = true, receive = true) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(size.x, size.y, size.z), material);
    mesh.position.set(position.x, position.y, position.z);
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
    group.add(mesh);
    return mesh;
}

const geometryCache = new Map();

let beamMaterial = null;
let headlightSpotEnabled = true;

/** Whether new player cars get a visible headlight SpotLight (false on the mobile tier). */
export function setHeadlightSpotEnabled(enabled) {
    headlightSpotEnabled = Boolean(enabled);
}

let npcShadowsEnabled = true;

/**
 * Whether NPC cars cast shadows (tier npcShadows: high only). New NPC paint and LOD meshes read it when built;
 * render.js flips existing ones (userData.npcCaster) on a tier change.
 */
export function setNpcShadowsEnabled(enabled) {
    npcShadowsEnabled = Boolean(enabled);
}

function npcCaster(mesh) {
    if (!mesh) return mesh;
    mesh.castShadow = npcShadowsEnabled;
    mesh.userData.npcCaster = true;
    return mesh;
}
function getBeamMaterial() {
    if (!beamMaterial) {
        const canvas = document.createElement("canvas");
        canvas.width = 32;
        canvas.height = 64;
        const ctx = canvas.getContext("2d");
        const gradient = ctx.createLinearGradient(0, 0, 0, 64);
        gradient.addColorStop(0, "rgba(255,244,200,0.9)");
        gradient.addColorStop(1, "rgba(255,244,200,0)");
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, 32, 64);
        beamMaterial = new THREE.MeshBasicMaterial({
            map: new THREE.CanvasTexture(canvas),
            transparent: true,
            opacity: 0,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
        });
        beamMaterial.userData.shared = true;
    }
    return beamMaterial;
}

function getBeamGeometry(width) {
    return cached(`beam:${width}`, () => new THREE.PlaneGeometry(width * 0.95, 7).rotateX(-Math.PI / 2).rotateY(Math.PI));
}

/** 0 = off, 1 = full: how visible the NPC headlight decals are (hidden entirely at 0, GPU-R8). */
export function setHeadlightBeamLevel(level) {
    if (beamMaterial) setFadeOpacity(beamMaterial, Math.max(0, Math.min(1, level)) * 0.55);
}

// NPC headlights: one shared material per colour, driven together (replaces the per-car ambient
// headlight spheres, GPU-R9/PERF-R5).
const NPC_HEADLIGHT = "#fff6a8";
const NPC_HEADLIGHT_INTENSITY = 0.8;
const npcHeadlights = new Map();
let npcHeadlightLevel = 1;

function npcHeadlightMaterial(color = NPC_HEADLIGHT) {
    let material = npcHeadlights.get(color);
    if (!material) {
        material = createMaterial(color, { emissive: color === NPC_HEADLIGHT ? "#ffe56b" : color, emissiveIntensity: NPC_HEADLIGHT_INTENSITY * npcHeadlightLevel });
        material.userData.shared = true;
        npcHeadlights.set(color, material);
    }
    return material;
}

/** 0..1: brightness of every NPC headlight (one write per shared material, only when the level changes). */
export function setNpcHeadlightLevel(level) {
    const next = Math.max(0, Math.min(1, level));
    if (next === npcHeadlightLevel) return;
    npcHeadlightLevel = next;
    for (const material of npcHeadlights.values()) material.emissiveIntensity = NPC_HEADLIGHT_INTENSITY * next;
}

const NEON_CYAN = "#2ff3ff";
// Player details accent (bumper inserts, badges) and the default head-light colour (look "warm").
const PLAYER_ACCENT = "#f7f1de";
const PLAYER_HEAD_COLOR = "#fff6a8";
// Unlit head lights: the colour is boosted past the bloom threshold like the NPC LOD lights.
const PLAYER_HEAD_BOOST = 1.4;

/** A glow colour pushed past the bloom threshold; the default cyan keeps its original tuned value. */
function glowColor(hex, boost) {
    return hex === NEON_CYAN ? new THREE.Color(0.2, 1.6, 2.4).multiplyScalar(boost / 1.6) : new THREE.Color(hex).multiplyScalar(boost);
}

const liveryCache = new Map();

/**
 * A livery texture: the base colour plus a pattern in the accent colour. The texture is projected from above
 * (u across the car, v along it, nose at the top of the canvas) and replaces the material colour.
 */
function liveryTexture(id, base, accent) {
    const key = `${id}:${base}:${accent}`;
    let texture = liveryCache.get(key);
    if (texture) return texture;
    const W = 128;
    const H = 256;
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = accent;
    ctx.strokeStyle = accent;
    if (id === "stripes") {
        ctx.fillRect(44, 0, 40, H);
    } else if (id === "dualStripes") {
        ctx.fillRect(34, 0, 14, H);
        ctx.fillRect(80, 0, 14, H);
    } else if (id === "flames") {
        const tongues = [70, 104, 58, 120, 82, 112, 64, 96];
        const step = W / tongues.length;
        const draw = (scale, color) => {
            ctx.fillStyle = color;
            ctx.beginPath();
            ctx.moveTo(0, 0);
            tongues.forEach((length, index) => {
                ctx.lineTo(index * step + step * 0.5, length * scale);
                ctx.lineTo((index + 1) * step, length * scale * 0.3);
            });
            ctx.lineTo(W, 0);
            ctx.fill();
        };
        draw(1, accent);
        draw(0.5, "#ffe08a");
    } else if (id === "checker") {
        const size = 16;
        for (let y = 0; y < H / size; y += 1) for (let x = 0; x < W / size; x += 1) if ((x + y) % 2 === 0) ctx.fillRect(x * size, y * size, size, size);
    } else if (id === "hazard") {
        ctx.lineWidth = 18;
        for (let x = -H; x < W + H; x += 44) {
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x + H, H);
            ctx.stroke();
        }
    } else if (id === "camo") {
        let seed = 7;
        const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
        for (let i = 0; i < 46; i += 1) {
            ctx.fillStyle = i % 3 === 0 ? "#6f7d52" : accent;
            ctx.beginPath();
            ctx.ellipse(rnd() * W, rnd() * H, 8 + rnd() * 18, 6 + rnd() * 12, rnd() * Math.PI, 0, Math.PI * 2);
            ctx.fill();
        }
    } else if (id === "tribal") {
        ctx.lineWidth = 7;
        ctx.lineJoin = "miter";
        for (let y = 10; y < H; y += 46) {
            ctx.beginPath();
            ctx.moveTo(8, y);
            ctx.lineTo(W / 2, y + 30);
            ctx.lineTo(W - 8, y);
            ctx.stroke();
        }
        ctx.fillRect(W / 2 - 3, 0, 6, H);
    }
    texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    liveryCache.set(key, texture);
    return texture;
}

function applyPaint(parts, model, job) {
    const finish = FINISHES[job.finish] ?? FINISHES.gloss;
    const base = job.color ?? model.color;
    let mat = parts.bodyMat;
    const wantPhysical = Boolean(finish.physical);
    if (wantPhysical !== Boolean(mat.isMeshPhysicalMaterial)) {
        const next = markReflective(wantPhysical ? new THREE.MeshPhysicalMaterial({ color: base, vertexColors: true }) : createMaterial(base, { vertexColors: true }));
        parts.meshes.paint.material = next;
        mat.dispose();
        parts.bodyMat = next;
        mat = next;
    }
    mat.roughness = finish.roughness;
    mat.metalness = finish.metalness;
    if (wantPhysical) {
        mat.clearcoat = finish.physical.clearcoat ?? 0;
        mat.clearcoatRoughness = finish.physical.clearcoatRoughness ?? 0;
        mat.iridescence = finish.physical.iridescence ?? 0;
        mat.iridescenceIOR = finish.physical.iridescenceIOR ?? 1.3;
    }
    const map = job.livery ? liveryTexture(job.livery, base, job.color2 ?? "#f2f2f2") : null;
    if (mat.map !== map) mat.needsUpdate = true;
    mat.map = map;
    mat.color.set(map ? "#ffffff" : base);

}

/** Two-tone: the roof panel (trim part of the details mesh) takes the second colour. */
function trimColorFor(parts, job) {
    return job.color2 && !job.livery ? job.color2 : parts.trimColor;
}

function applyRims(parts, choice) {
    const style = choice.style ?? parts.rimStyle;
    const geometry = sourced(parts.models, (store) => solidWheelGeometry(parts.tireStyle, style, parts.tireColor, store));
    const material = solidWheelMaterial(style);
    for (const wheel of parts.wheels) {
        if (!wheel.mesh) continue;
        wheel.mesh.geometry = geometry;
        wheel.mesh.material = material;
    }
}

/**
 * Applies the player's cosmetic look (a resolved look from data/looks.js): paint finish, livery, two-tone roof,
 * rims, underglow and headlight colour. Cheap no-op when the same resolved look object is passed again.
 */
export function applyLook(car, look) {
    const parts = car.userData.parts;
    const model = car.userData.model;
    if (!parts?.player || !parts.meshes || !model || !look) return;
    if (parts.lookRef === look) return;
    parts.lookRef = look;
    const key = lookKey(look);
    if (parts.lookKey === key) return;
    parts.lookKey = key;
    applyPaint(parts, model, look.paint);
    applyRims(parts, look.rims);
    // Trim (two-tone roof), head-light and neon colours are baked into cached vertex-coloured geometry.
    setPlayerColors(parts, { trim: trimColorFor(parts, look.paint), head: look.lights.color, neon: look.neon.color });
    if (parts.spot) parts.spot.color.set(look.lights.beam);
    parts.neonColor = look.neon.color;
    parts.tuneState = null;
}

function cached(key, build) {
    let entry = geometryCache.get(key);
    if (!entry) {
        entry = build();
        entry.userData.shared = true;
        geometryCache.set(key, entry);
    }
    return entry;
}

const isFarKey = (key) => key.startsWith("lod:") || key.startsWith("lodLights:");

/**
 * Frees the far (LOD) geometries, which are cached per paint colour and so grow with every run. Called on restart.
 * A pooled car that still holds one stays valid: three.js uploads a disposed geometry again when it is drawn.
 */
export function releaseFarModels() {
    for (const [key, geometry] of geometryCache) {
        if (!isFarKey(key)) continue;
        geometry.dispose();
        geometryCache.delete(key);
    }
}

export function farModelCount() {
    let count = 0;
    for (const key of geometryCache.keys()) if (isFarKey(key)) count += 1;
    return count;
}

/** Extrudes a side profile (x = along the car, y = up) across the car's width. */
function extrudeProfile(points, width, bevel = 0.05) {
    const shape = new THREE.Shape();
    points.forEach(([x, y], index) => (index ? shape.lineTo(x, y) : shape.moveTo(x, y)));
    shape.closePath();
    const geometry = new THREE.ExtrudeGeometry(shape, {
        depth: Math.max(0.05, width - bevel * 2),
        bevelEnabled: true,
        bevelThickness: bevel,
        bevelSize: bevel,
        bevelSegments: 1,
        curveSegments: 1,
    });
    geometry.rotateY(-Math.PI / 2);
    geometry.translate(width / 2 - bevel, 0, 0);
    return geometry;
}

function bodyGeometry(model, archetype) {
    return cached(`body:${archetypeId(model)}:${model.length}:${model.width}:${model.height}`, () =>
        extrudeProfile(sideContour(archetype, model.length, model.height), model.width)
    );
}

function cabinGeometry(model, archetype) {
    const { from, to, height, rake } = archetype.cabin;
    return cached(`cabin:${archetypeId(model)}:${model.length}:${model.width}:${model.height}`, () => {
        const L = model.length;
        const base = model.height / 2;
        const slope = rake * L;
        return extrudeProfile(
            [
                [from * L, base],
                [to * L, base],
                [to * L - slope, base + height],
                [from * L + slope * 0.8, base + height],
            ],
            model.width * 0.88,
            0.03
        );
    });
}

/** Top-down planar UVs (u across the car, v along it) so livery textures read from the camera's point of view. */
function projectUVs(geometry, width, length) {
    const position = geometry.attributes.position;
    const uv = new Float32Array(position.count * 2);
    for (let i = 0; i < position.count; i += 1) {
        uv[i * 2] = position.getX(i) / width + 0.5;
        uv[i * 2 + 1] = position.getZ(i) / length + 0.5;
    }
    geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
}

/**
 * The one vehicle geometry format: index, position, normal and a white `color` (the baked shading of the models
 * later on); `uv` is only added to the merged paint by projectUVs(). mergeGeometries() returns null for mixed
 * attribute sets and a paint material with vertexColors renders black without `color`. Set in place: a new
 * geometry object would draw a uuid from the game's seeded stream.
 */
function toVehicleFormat(geometry) {
    if (geometry.attributes.color) return geometry;
    const count = geometry.attributes.position.count;
    if (!geometry.index) {
        const index = count > 65535 ? new Uint32Array(count) : new Uint16Array(count);
        for (let i = 0; i < count; i += 1) index[i] = i;
        geometry.setIndex(new THREE.BufferAttribute(index, 1));
    }
    geometry.deleteAttribute("uv");
    geometry.setAttribute("color", new THREE.BufferAttribute(new Float32Array(count * 3).fill(1), 3));
    return geometry;
}

function mergeAll(list) {
    if (!list.length) return null;
    list.forEach(toVehicleFormat);
    const merged = list.length === 1 ? list[0] : mergeGeometries(list, false);
    if (list.length > 1) for (const g of list) g.dispose();
    return merged;
}

const packMatrix = new THREE.Matrix4();
const packNormal = new THREE.Matrix3();
const packVector = new THREE.Vector3();
const WHITE = Object.freeze({ r: 1, g: 1, b: 1 });

/**
 * Concatenates geometries (build time only) into one geometry in the vehicle format (toVehicleFormat): the
 * linear `color` of an entry (white without one) times the source's own, and with `groups` one draw group per
 * `group`, counted in indices. Entries: { geometry, matrix?, color?, group? }. The sources are neither changed
 * nor disposed.
 */
function packGeometries(entries, { groups = false } = {}) {
    const list = entries.filter((entry) => entry.geometry);
    if (groups) list.sort((a, b) => (a.group ?? 0) - (b.group ?? 0));
    // Raw indexed primitives (the wheel sources) are expanded first, as they always were: that object's uuid comes
    // from the game's stream when a look change builds a wheel.
    const sources = list.map(({ geometry }) => (geometry.index && !geometry.attributes.color ? geometry.toNonIndexed() : geometry));
    let total = 0;
    let indexTotal = 0;
    for (const source of sources) {
        total += source.attributes.position.count;
        indexTotal += source.index ? source.index.count : source.attributes.position.count;
    }
    const position = new Float32Array(total * 3);
    const normal = new Float32Array(total * 3);
    const color = new Float32Array(total * 3);
    const index = total > 65535 ? new Uint32Array(indexTotal) : new Uint16Array(indexTotal);
    const merged = new THREE.BufferGeometry();
    let offset = 0;
    let indexOffset = 0;
    let groupIndex = null;
    let groupStart = 0;
    list.forEach((entry, n) => {
        const source = sources[n];
        const pos = source.attributes.position;
        const nor = source.attributes.normal;
        const shade = source.attributes.color;
        const tint = entry.color ?? WHITE;
        if (entry.matrix) {
            packMatrix.copy(entry.matrix);
            packNormal.getNormalMatrix(packMatrix);
        }
        if (groups && groupIndex !== (entry.group ?? 0)) {
            if (groupIndex !== null) merged.addGroup(groupStart, indexOffset - groupStart, groupIndex);
            groupIndex = entry.group ?? 0;
            groupStart = indexOffset;
        }
        for (let v = 0; v < pos.count; v += 1) {
            const o = (offset + v) * 3;
            packVector.fromBufferAttribute(pos, v);
            if (entry.matrix) packVector.applyMatrix4(packMatrix);
            position[o] = packVector.x;
            position[o + 1] = packVector.y;
            position[o + 2] = packVector.z;
            if (nor) {
                packVector.fromBufferAttribute(nor, v);
                if (entry.matrix) packVector.applyMatrix3(packNormal).normalize();
                normal[o] = packVector.x;
                normal[o + 1] = packVector.y;
                normal[o + 2] = packVector.z;
            }
            color[o] = tint.r * (shade ? shade.getX(v) : 1);
            color[o + 1] = tint.g * (shade ? shade.getY(v) : 1);
            color[o + 2] = tint.b * (shade ? shade.getZ(v) : 1);
        }
        const count = source.index ? source.index.count : pos.count;
        for (let i = 0; i < count; i += 1) index[indexOffset + i] = offset + (source.index ? source.index.getX(i) : i);
        offset += pos.count;
        indexOffset += count;
        if (source !== entry.geometry) source.dispose();
    });
    if (groups && groupIndex !== null) merged.addGroup(groupStart, indexOffset - groupStart, groupIndex);
    merged.setAttribute("position", new THREE.BufferAttribute(position, 3));
    merged.setAttribute("normal", new THREE.BufferAttribute(normal, 3));
    merged.setAttribute("color", new THREE.BufferAttribute(color, 3));
    merged.setIndex(new THREE.BufferAttribute(index, 1));
    merged.computeBoundingSphere();
    return merged;
}

/** How much of the models' baked shading (ambient occlusion) reaches the car: 0 none, 1 as baked. */
export const AO_STRENGTH = 0.55;

/** The body shape a model file is looked up by (and the size the box geometry is cached for). */
function shapeKey(model, archetype) {
    return `${archetype.id}:${model.length}:${model.width}:${model.height}`;
}

/**
 * The store a car is built from, or null for box shapes: no body model or options.models === false. A race rival
 * on a player shape uses the player's model (same budget), with the NPC wheels.
 */
function modelStore(model, archetype, options) {
    if (options.models === false) return null;
    const store = getModels();
    const key = shapeKey(model, archetype);
    return store.body(key, "full") && store.body(key, "lod") ? store : null;
}

const storeIds = new WeakMap();
/** Part of every cache key: the source of the geometry. */
function sourceKey(store) {
    if (!store) return "box";
    if (!storeIds.has(store)) storeIds.set(store, storeIds.size + 1);
    return `model${storeIds.get(store)}`;
}

// The random rule (Phase 8b): three draws a uuid per geometry from Math.random, the game's seeded stream. The box
// geometry is therefore always built as without models, and the model geometry on its own stream afterwards.
const modelRandom = mulberry32(0x3d0de16);

function sourced(store, build) {
    const boxed = build(null);
    return store ? withRandomSource(modelRandom, () => build(store)) : boxed;
}

/** A clone of a model template with its shading weakened to AO_STRENGTH; undefined for a part it does not have. */
function fromTemplate(template) {
    if (!template) return undefined;
    const geometry = template.clone();
    // three copies userData by reference: without its own, the clone counts as shared and is never disposed.
    geometry.userData = {};
    const shade = geometry.attributes.color.array;
    for (let i = 0; i < shade.length; i += 1) shade[i] = 1 - (1 - shade[i]) * AO_STRENGTH;
    return geometry;
}

const GROUP_NAMES = ["paint", "trim", "dark", "accent", "head", "tail", "glow", "strip"];

function emptyGroups() {
    return Object.fromEntries(GROUP_NAMES.map((name) => [name, []]));
}

function addGroups(groups, built) {
    for (const [name, list] of Object.entries(built)) groups[name].push(...list);
}

/** Head and tail lights of boxes, with the light strips of Phase 8. */
function addBoxLights(groups, ctx, style) {
    addGroups(groups, (LIGHT_STYLES[style] ?? LIGHT_STYLES.default)(ctx));
    const { W, front, rear } = ctx;
    groups.head.push(box({ x: W * 0.7, y: 0.025, z: 0.05 }, { x: 0, y: -0.075, z: front + 0.05 }));
    groups.tail.push(box({ x: W * 0.88, y: 0.025, z: 0.05 }, { x: 0, y: 0.145, z: rear - 0.045 }));
}

/** The box body: extruded profile, roof panel, bumpers, mirrors, lights and the player's waist lines. */
function boxGroups(model, archetype, ctx, lightStyle) {
    const { L, W, H, cabin } = ctx;
    const groups = emptyGroups();
    groups.paint.push(bodyGeometry(model, archetype));
    groups.trim.push(box({ x: W * 0.84, y: 0.07, z: ctx.roofLength }, { x: 0, y: ctx.roofY, z: ctx.roofZ }));
    groups.dark.push(box({ x: W * 1.02, y: 0.16, z: 0.22 }, { x: 0, y: -H / 2 + 0.12, z: L / 2 }));
    groups.dark.push(box({ x: W * 1.02, y: 0.16, z: 0.22 }, { x: 0, y: -H / 2 + 0.12, z: -L / 2 }));
    for (const side of [-1, 1]) {
        groups.paint.push(box({ x: 0.14, y: 0.1, z: 0.18 }, { x: side * (W * 0.5 + 0.08), y: H / 2 + 0.14, z: cabin.to * L - 0.1 }));
    }
    addBoxLights(groups, ctx, lightStyle);
    // Waist lines on the player car in its neon colour. No extra draw, no new silhouette.
    for (const side of [-1, 1]) groups.strip.push(box({ x: 0.03, y: 0.03, z: L * 0.56 }, { x: side * (ctx.side + 0.012), y: H / 2 - 0.09, z: 0 }));
    return { groups, glass: toVehicleFormat(cabinGeometry(model, archetype)) };
}

/** The same groups from the Blender body; a light layout without a model keeps its boxes. */
function modelGroups(store, shape, level, ctx, lightStyle) {
    const body = store.body(shape, level);
    const lights = store.lights(lightStyle, shape, level);
    const groups = emptyGroups();
    for (const name of GROUP_NAMES) {
        const part = fromTemplate(name === "head" || name === "tail" ? lights?.[name] : body[name]);
        if (part) groups[name].push(part);
    }
    // Lit things that belong to the body (amber bar, serving hatch, route display) glow like head lamps.
    const lit = fromTemplate(body.head);
    if (lit) groups.head.push(lit);
    // The lamp housings come with their light layout.
    const housing = fromTemplate(lights?.dark);
    if (housing) groups.dark.push(housing);
    if (!lights) addBoxLights(groups, ctx, lightStyle);
    return { groups, glass: fromTemplate(body.glass) };
}

/**
 * Every static part of a model, merged per material group (paint, trim, dark, accent, lights).
 * One cache entry per source, body shape and size; cars of the same model share the geometry. `store` selects the
 * Blender body (`level` "full" | "lod"), without it the box shapes are built.
 */
const staticCache = new Map();
export function staticGeometry(model, archetype, store = null, level = "full") {
    const features = [...archetype.features, ...(model.features ?? [])];
    const lightStyle = model.lights ?? archetype.lights ?? "default";
    const shape = shapeKey(model, archetype);
    const source = store ? `${sourceKey(store)}:${level}` : "box";
    const key = `${source}:${shape}:${features.join("+")}:${lightStyle}`;
    let entry = staticCache.get(key);
    if (entry) return entry;
    const ctx = partContext(model, archetype, store ? store.body(shape, level).anchors : null);
    const { groups, glass } = store ? modelGroups(store, shape, level, ctx, lightStyle) : boxGroups(model, archetype, ctx, lightStyle);
    const builtIn = store?.body(shape, level).builtIn;
    for (const name of features) {
        if (builtIn?.includes(name)) continue;
        // The attachment fitted to this body; a file without it keeps the boxes.
        const fitted = store?.part(name, shape, level);
        if (fitted) {
            for (const [group, geometry] of Object.entries(fitted)) groups[group].push(fromTemplate(geometry));
        } else {
            const built = PARTS[name]?.(ctx);
            if (built) addGroups(groups, built);
        }
    }

    entry = { glass };
    for (const [name, list] of Object.entries(groups)) entry[name] = mergeAll(list);
    for (const geometry of Object.values(entry)) if (geometry) geometry.userData.shared = true;
    if (entry.paint) projectUVs(entry.paint, ctx.W, ctx.L);
    entry.key = key;
    staticCache.set(key, entry);
    return entry;
}

// Materials that do not change per car are shared instead of created again for every vehicle.
const sharedPartMaterials = {};
function sharedPart(key, build) {
    if (!sharedPartMaterials[key]) {
        sharedPartMaterials[key] = build();
        sharedPartMaterials[key].userData.shared = true;
    }
    return sharedPartMaterials[key];
}

/** Brake lights: two shared materials swapped per car instead of a per-car material (GPU-R9). */
const tailMaterials = { off: null, on: null };
function tailMaterial(on) {
    if (!tailMaterials.off) {
        tailMaterials.off = sharedPart("tail:off", () => createMaterial("#ff394b", { emissive: "#ff394b", emissiveIntensity: 0.65 }));
        tailMaterials.on = sharedPart("tail:on", () => createMaterial("#ff394b", { emissive: "#ff394b", emissiveIntensity: 3 }));
    }
    return on ? tailMaterials.on : tailMaterials.off;
}

// Police beacons: shared red/blue materials in two phase groups; updateSirenMaterials flashes them once per frame.
export const SIREN_PHASES = 2;
const BEACON_HEX = { red: "#ff344c", blue: "#326dff" };
const beaconMaterials = Array.from({ length: SIREN_PHASES }, () => ({ red: null, blue: null }));

function beaconMaterial(color, phase) {
    const slot = beaconMaterials[phase];
    if (!slot[color]) {
        slot[color] = createMaterial(BEACON_HEX[color], { emissive: BEACON_HEX[color], emissiveIntensity: 0.9 });
        slot[color].userData.shared = true;
    }
    return slot[color];
}

/** True while the red beacons of phase group `phase` are lit at `seconds` (the other group is offset by one flash). */
export function sirenRedLit(seconds, phase) {
    return Math.floor(seconds * 7 + phase) % 2 === 0;
}

/** 0.25..1 flash brightness at `seconds`. */
export function sirenPulse(seconds, phase) {
    return 0.25 + 0.75 * Math.abs(Math.sin((seconds * 7 + phase) * Math.PI));
}

/** Flashes every police beacon (both phase groups): call once per frame, not per car. */
export function updateSirenMaterials(seconds) {
    for (let phase = 0; phase < SIREN_PHASES; phase += 1) {
        const slot = beaconMaterials[phase];
        const redLit = sirenRedLit(seconds, phase);
        const lit = 0.2 + sirenPulse(seconds, phase) * 3.2;
        if (slot.red) slot.red.emissiveIntensity = redLit ? lit : 0.15;
        if (slot.blue) slot.blue.emissiveIntensity = redLit ? 0.15 : lit;
    }
}

const beaconCache = new Map();

/** The light bar of boxes: { red, blue, base } lists. */
function boxBeacons(style, ctx) {
    const { L, W, cabin, front, anchors } = ctx;
    const red = [];
    const blue = [];
    const base = [];
    const [, top, barZ] = anchors.lightbar;
    if (style === "bar") {
        const barY = top + 0.065;
        base.push(box({ x: W * 0.75, y: 0.12, z: 0.46 }, { x: 0, y: barY, z: barZ }));
        blue.push(box({ x: W * 0.35, y: 0.13, z: 0.4 }, { x: -W * 0.18, y: barY + 0.08, z: barZ }));
        red.push(box({ x: W * 0.35, y: 0.13, z: 0.4 }, { x: W * 0.18, y: barY + 0.08, z: barZ }));
    } else if (style === "dome") {
        const y = top + 0.145;
        red.push(new THREE.CylinderGeometry(0.2, 0.2, 0.16, 10, 1, false, 0, Math.PI).toNonIndexed().translate(0, y, barZ + 0.1));
        blue.push(new THREE.CylinderGeometry(0.2, 0.2, 0.16, 10, 1, false, Math.PI, Math.PI).toNonIndexed().translate(0, y, barZ + 0.1));
    } else {
        // grille: strobes on the nose and behind the rear window, no roof bar
        for (const [side, list] of [[-1, blue], [1, red]]) {
            list.push(box({ x: 0.24, y: 0.08, z: 0.08 }, { x: side * W * 0.24, y: ctx.hoodY - 0.1, z: front - 0.14 }));
            list.push(box({ x: 0.3, y: 0.07, z: 0.07 }, { x: side * W * 0.2, y: ctx.tailY + cabin.height * 0.5, z: cabin.from * L + 0.22 }));
        }
    }
    return { red, blue, base };
}

/** The same from the Blender file, or null without a model for this style and shape. */
function modelBeacons(store, style, shape, level) {
    const node = store.beacons(style, shape, level);
    if (!node) return null;
    return Object.fromEntries(["red", "blue", "base"].map((name) => [name, node[name] ? [fromTemplate(node[name])] : []]));
}

/** Light bar geometry per source and style, merged per colour: { red, blue, base } (base = housing, accent colour). */
function beaconGeometry(model, archetype, style, store = null, level = "full") {
    const shape = shapeKey(model, archetype);
    const key = `beacons:${store ? `${sourceKey(store)}:${level}` : "box"}:${style}:${shape}`;
    let entry = beaconCache.get(key);
    if (entry) return entry;
    const lists = (store && modelBeacons(store, style, shape, level)) || boxBeacons(style, partContext(model, archetype, store?.body(shape, level).anchors));
    entry = { red: mergeAll(lists.red), blue: mergeAll(lists.blue), base: mergeAll(lists.base) };
    for (const geometry of [entry.red, entry.blue, entry.base]) if (geometry) geometry.userData.shared = true;
    beaconCache.set(key, entry);
    return entry;
}

let rimMaterial = null;

function rimMaterialFor(rimStyle) {
    if (rimStyle === "neonRing") return sharedPart("rim:neon", () => new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 2.2, 2.6), vertexColors: true }));
    if (!rimMaterial) {
        // Vertex colours carry the models' baked shading; the box wheels are white.
        rimMaterial = markReflective(createMaterial("#c9d2dc", { roughness: 0.22, metalness: 0.85, vertexColors: true }));
        rimMaterial.userData.shared = true;
    }
    return rimMaterial;
}

/** Fresh tyre and rim geometries (axis = x), for packing; the caller disposes them. */
function wheelSources(tireStyle, rimStyle, store = null, level = "full") {
    // Most models name no tyre style: the standard one.
    const spec = TIRE_STYLES[tireStyle] ?? TIRE_STYLES.standard;
    const tire = store?.tire(TIRE_STYLES[tireStyle] ? tireStyle : "standard", level);
    const rim = store?.rim(RIM_STYLES[rimStyle] ? rimStyle : "disc", level);
    if (tire && rim) return { tire: fromTemplate(tire.tire), rim: fromTemplate(rim.rim), radius: spec.radius };
    const rimBuilder = RIM_STYLES[rimStyle] ?? RIM_STYLES.disc;
    return {
        tire: new THREE.CylinderGeometry(spec.radius, spec.radius, spec.width, 14).rotateZ(Math.PI / 2),
        rim: rimBuilder(),
        radius: spec.radius,
    };
}

/**
 * One player wheel as a single draw: tyre and rim vertex-coloured in one geometry, cached per source, tyre, rim
 * and tyre colour. Metal rims share a reflective material with the tyre (the black tyre colour keeps the metal
 * term dark); the neon ring is unlit with an over-bright rim colour that blooms.
 */
function solidWheelGeometry(tireStyle, rimStyle, tireColor, store = null) {
    return cached(`wheelSolid:${sourceKey(store)}:${tireStyle}:${rimStyle}:${tireColor.getHexString()}`, () => {
        const { tire, rim } = wheelSources(tireStyle, rimStyle, store, "player");
        const rimColor = rimStyle === "neonRing" ? LOD_RIM_NEON : LOD_RIM;
        const geometry = packGeometries([{ geometry: tire, color: tireColor }, { geometry: rim, color: rimColor }]);
        tire.dispose();
        rim.dispose();
        return geometry;
    });
}

function solidWheelMaterial(rimStyle) {
    if (rimStyle === "neonRing") return sharedPart("wheel:neon", () => new THREE.MeshBasicMaterial({ vertexColors: true }));
    return sharedPart("wheel:metal", () => markReflective(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.8 })));
}

function wheelTireColor(sharedMaterials) {
    return sharedMaterials.tire?.color ? sharedMaterials.tire.color.clone() : new THREE.Color("#08090a");
}

function wheelMatrix(spot) {
    const scale = spot.scale ?? 1;
    return new THREE.Matrix4().makeScale(scale, scale, scale).setPosition(spot.x, spot.y, spot.z);
}

/** The wheel positions of a car: model wheels sit a little further in. */
function wheelSpots(archetype, width, length, store) {
    return (store ? modelWheelLayout : wheelLayout)(archetype, width, length);
}

/**
 * The matrices one wheel is drawn with. A model wheel has only its outer face (+x): left wheels are turned round,
 * a wheel on the centre line (bikes) is drawn from both sides.
 */
function wheelMatrices(spot, store) {
    if (!store) return [wheelMatrix(spot)];
    const turned = () => wheelMatrix(spot).multiply(new THREE.Matrix4().makeRotationY(Math.PI));
    if (spot.x < 0) return [turned()];
    return spot.x > 0 ? [wheelMatrix(spot)] : [wheelMatrix(spot), turned()];
}

/** All wheels of an NPC merged in place (they do not spin or steer): 2 groups, tyres and rims. */
function staticWheelsGeometry(archetype, W, L, tireStyle, rimStyle, store = null) {
    return cached(`wheels:${sourceKey(store)}:${archetype.id}:${W}:${L}:${tireStyle}:${rimStyle}`, () => {
        const { tire, rim } = wheelSources(tireStyle, rimStyle, store);
        const entries = [];
        for (const spot of wheelSpots(archetype, W, L, store)) {
            for (const matrix of wheelMatrices(spot, store)) entries.push({ geometry: tire, matrix, group: 0 }, { geometry: rim, matrix, group: 1 });
        }
        const geometry = packGeometries(entries, { groups: true });
        tire.dispose();
        rim.dispose();
        return geometry;
    });
}

/** Trim, bumpers, accents (and a police bar housing) as one vertex-coloured mesh for NPC cars. */
function detailsGeometry(fixed, beacons, colors) {
    const key = `details:${fixed.key}:${colors.trim.getHexString()}:${colors.dark.getHexString()}:${colors.accent.getHexString()}:${beacons?.base ? beacons.base.uuid : ""}`;
    return cached(key, () =>
        packGeometries(
            [
                { geometry: fixed.trim, color: colors.trim },
                { geometry: fixed.dark, color: colors.dark },
                { geometry: fixed.accent, color: colors.accent },
                { geometry: beacons?.base, color: colors.accent },
            ]
        )
    );
}

function detailsMaterial() {
    return sharedPart("details", () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.34, metalness: 0.4 }));
}

function npcPaintMaterial(color) {
    return sharedPart(`paint:${color}`, () => markReflective(createMaterial(color, { roughness: 0.24, metalness: 0.36, vertexColors: true })));
}

// The opaque far glass, as bright as the blended glass of the full car over a dark interior.
const LOD_GLASS = new THREE.Color(GLASS_COLOR).multiplyScalar(0.7);
const LOD_RIM = new THREE.Color("#c9d2dc");
const LOD_RIM_NEON = new THREE.Color(0.3, 2.2, 2.6);
const LOD_TAIL = new THREE.Color("#ff394b").multiplyScalar(0.9);
const LOD_GLOW = new THREE.Color(0.3, 2, 2.4);
const LOD_BEACON = { red: new THREE.Color(BEACON_HEX.red).multiplyScalar(1.6), blue: new THREE.Color(BEACON_HEX.blue).multiplyScalar(1.6) };

/** Colours an NPC is built in (shared by the full details mesh and the LOD). */
function npcColors(model, options, sharedMaterials) {
    const trim = new THREE.Color(options.trimColor ?? model.trim);
    return {
        paint: new THREE.Color(options.bodyColor ?? model.color),
        trim,
        dark: sharedMaterials.dark?.color ? sharedMaterials.dark.color.clone() : trim.clone(),
        accent: new THREE.Color(options.police ? "#f5f7fb" : "#f7f1de"),
        tire: sharedMaterials.tire?.color ? sharedMaterials.tire.color.clone() : new THREE.Color("#08090a"),
        head: new THREE.Color(options.headlightColor ?? "#ffe9a0").multiplyScalar(1.4),
    };
}

/** LOD body: paint, glass, details and wheels in one vertex-coloured geometry, cached per archetype and look. */
function lodBodyGeometry(model, archetype, options, colors, beacons, rimStyle, tireStyle, store = null) {
    const fixed = staticGeometry(model, archetype, store, "lod");
    const lift = model.lift ?? 0;
    const key = `lod:${fixed.key}:${colors.paint.getHexString()}:${colors.trim.getHexString()}:${colors.dark.getHexString()}:${colors.accent.getHexString()}:${colors.tire.getHexString()}:${rimStyle}:${tireStyle}:${lift}:${beacons?.base ? beacons.base.uuid : ""}`;
    return cached(key, () => {
        const chassis = new THREE.Matrix4().makeTranslation(0, lift, 0);
        const entries = [
            { geometry: fixed.paint, matrix: chassis, color: colors.paint },
            { geometry: fixed.glass, matrix: chassis, color: LOD_GLASS },
            { geometry: fixed.trim, matrix: chassis, color: colors.trim },
            { geometry: fixed.dark, matrix: chassis, color: colors.dark },
            { geometry: fixed.accent, matrix: chassis, color: colors.accent },
            { geometry: beacons?.base, matrix: chassis, color: colors.accent },
        ];
        const { tire, rim } = wheelSources(tireStyle, rimStyle, store, "lod");
        const rimColor = rimStyle === "neonRing" ? LOD_RIM_NEON : LOD_RIM;
        for (const spot of wheelSpots(archetype, model.width, model.length, store)) {
            for (const matrix of wheelMatrices(spot, store)) {
                entries.push({ geometry: tire, matrix, color: colors.tire }, { geometry: rim, matrix, color: rimColor });
            }
        }
        const geometry = packGeometries(entries);
        tire.dispose();
        rim.dispose();
        return geometry;
    });
}

/** LOD lights: head, tail, neon strips and (once revealed) the beacons, unlit and vertex-coloured past the bloom threshold. */
function lodLightGeometry(model, archetype, colors, beacons, revealed, store = null) {
    const fixed = staticGeometry(model, archetype, store, "lod");
    const lift = model.lift ?? 0;
    const showBeacons = Boolean(beacons) && revealed;
    const key = `lodLights:${fixed.key}:${colors.head.getHexString()}:${lift}:${showBeacons && beacons ? beacons.red?.uuid : ""}`;
    return cached(key, () => {
        const chassis = new THREE.Matrix4().makeTranslation(0, lift, 0);
        return packGeometries(
            [
                { geometry: fixed.head, matrix: chassis, color: colors.head },
                { geometry: fixed.tail, matrix: chassis, color: LOD_TAIL },
                { geometry: fixed.glow, matrix: chassis, color: LOD_GLOW },
                { geometry: showBeacons ? beacons.red : null, matrix: chassis, color: LOD_BEACON.red },
                { geometry: showBeacons ? beacons.blue : null, matrix: chassis, color: LOD_BEACON.blue },
            ]
        );
    });
}

/** Fixes a static object's local matrix (NPC parts never move relative to the car, PERF-R5). */
function freeze(object) {
    object.updateMatrix();
    object.matrixAutoUpdate = false;
    return object;
}

function addMesh(parent, geometry, material, cast, receive, name, meshes) {
    if (!geometry) return null;
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
    parent.add(mesh);
    if (name) meshes[name] = mesh;
    return mesh;
}

/** Colours of the player's details mesh; `trimHex` is the trim or, for a two-tone paint job, the roof colour. */
function playerDetailColors(parts, trimHex) {
    const dark = parts.sharedMaterials.dark?.color;
    return {
        trim: new THREE.Color(trimHex),
        dark: dark ? dark.clone() : new THREE.Color(trimHex),
        accent: new THREE.Color(PLAYER_ACCENT),
    };
}

/** Player head lights and neon strips in one unlit vertex-coloured mesh, cached per light and neon colour. */
function playerLightsGeometry(fixed, headHex, neonHex) {
    return cached(`playerLights:${fixed.key}:${headHex}:${neonHex}`, () =>
        packGeometries(
            [
                { geometry: fixed.head, color: new THREE.Color(headHex).multiplyScalar(PLAYER_HEAD_BOOST) },
                { geometry: fixed.glow, color: glowColor(neonHex, 2.4) },
                { geometry: fixed.strip, color: glowColor(neonHex, 1.8) },
            ]
        )
    );
}

function playerLightsMaterial() {
    return sharedPart("lights:player", () => new THREE.MeshBasicMaterial({ vertexColors: true }));
}

function playerDetails(parts, trimHex, store) {
    const fixed = staticGeometry(parts.model, archetypeFor(parts.model), store);
    return detailsGeometry(fixed, null, playerDetailColors(parts, trimHex));
}

function playerLights(parts, headHex, neonHex, store) {
    return playerLightsGeometry(staticGeometry(parts.model, archetypeFor(parts.model), store), headHex, neonHex);
}

/** Points the player's details and lights meshes at the geometry for these colours (look changes only). */
function setPlayerColors(parts, { trim, head, neon }) {
    const { meshes, models } = parts;
    if (meshes.details) meshes.details.geometry = sourced(models, (store) => playerDetails(parts, trim, store));
    if (meshes.lights) meshes.lights.geometry = sourced(models, (store) => playerLights(parts, head, neon, store));
}

/**
 * The player car (and the garage preview), at most 9 draws (GPU-R9): per-look paint, glass, one
 * vertex-coloured details mesh (trim or two-tone roof, bumpers, accents), one unlit lights mesh (head lights
 * and neon strips), the tail lights (brake swap) and four single-draw spinning wheels.
 */
function buildPlayerFull(car, parts) {
    const { model, sharedMaterials, options, models } = parts;
    const archetype = archetypeFor(model);
    const chassis = new THREE.Group();
    chassis.position.y = model.lift ?? 0;
    car.add(chassis);
    const fixed = sourced(models, (store) => staticGeometry(model, archetype, store));
    const bodyMat = markReflective(createMaterial(options.bodyColor ?? model.color, { roughness: 0.24, metalness: 0.36, vertexColors: true }));
    const trimColor = options.trimColor ?? model.trim;
    const meshes = {};
    // Shadows only from paint and glass (GPU-R10): trim, bumpers and accents sit inside the silhouette.
    addMesh(chassis, fixed.paint, bodyMat, true, true, "paint", meshes);
    addMesh(chassis, fixed.glass, sharedMaterials.glass, true, false, "glass", meshes);
    addMesh(chassis, sourced(models, (store) => playerDetails(parts, trimColor, store)), detailsMaterial(), false, true, "details", meshes);
    // Head lights and neon strips glow beyond the bloom threshold.
    addMesh(chassis, sourced(models, (store) => playerLights(parts, PLAYER_HEAD_COLOR, NEON_CYAN, store)), playerLightsMaterial(), false, false, "lights", meshes);
    addMesh(chassis, fixed.tail, tailMaterial(false), false, false, "tail", meshes);

    // Wheels: pivot (steering) > spin (rolling) > one single-draw mesh (tyre and rim vertex-coloured).
    const rimStyle = options.wheelStyle ?? model.wheelStyle ?? archetype.wheelStyle;
    const tireStyle = model.tireStyle ?? archetype.tireStyle;
    const tireColor = wheelTireColor(sharedMaterials);
    const geometry = sourced(models, (store) => solidWheelGeometry(tireStyle, rimStyle, tireColor, store));
    const material = solidWheelMaterial(rimStyle);
    const wheels = [];
    const objects = [chassis];
    const spots = wheelSpots(archetype, model.width, model.length, models);
    for (const spot of spots) {
        const pivot = new THREE.Group();
        pivot.position.set(spot.x, spot.y, spot.z);
        if (spot.scale && spot.scale !== 1) pivot.scale.setScalar(spot.scale);
        const spin = new THREE.Group();
        pivot.add(spin);
        const mesh = new THREE.Mesh(geometry, material);
        // Model wheels have only their outer face: turn the left ones round (the spin stays on the parent).
        if (models && spot.x < 0) mesh.rotation.y = Math.PI;
        spin.add(mesh);
        car.add(pivot);
        objects.push(pivot);
        wheels.push({ pivot, spin, front: spot.front, mesh });
    }
    const tireRadius = (TIRE_STYLES[tireStyle] ?? TIRE_STYLES.standard).radius;
    Object.assign(parts, {
        bodyMat, meshes, fixed, trimColor, tireColor, rimStyle, tireStyle, chassis, wheels,
        staticWheels: false,
        wheelRadius: tireRadius * (spots[0]?.scale ?? 1),
        fullObjects: objects,
    });
}

/** NPC full detail: at most 9 draws (police 11), shared materials only, static parts frozen. */
function buildNpcFull(car, parts) {
    const { model, sharedMaterials, options, models } = parts;
    const archetype = archetypeFor(model);
    const chassis = new THREE.Group();
    chassis.position.y = model.lift ?? 0;
    car.add(chassis);
    const fixed = sourced(models, (store) => staticGeometry(model, archetype, store));
    const colors = npcColors(model, options, sharedMaterials);
    const beacons = options.police ? sourced(models, (store) => beaconGeometry(model, archetype, options.lightbar ?? "bar", store)) : null;
    const meshes = {};
    // NPCs cast shadows from the paint only (GPU-R10), and only on tiers with npcShadows.
    npcCaster(addMesh(chassis, fixed.paint, npcPaintMaterial(options.bodyColor ?? model.color), true, true, "paint", meshes));
    addMesh(chassis, fixed.glass, sharedMaterials.glass, false, false, "glass", meshes);
    const details = sourced(models, (store) => detailsGeometry(
        staticGeometry(model, archetype, store),
        options.police ? beaconGeometry(model, archetype, options.lightbar ?? "bar", store) : null,
        colors
    ));
    addMesh(chassis, details, detailsMaterial(), false, true, "details", meshes);
    addMesh(chassis, fixed.head, npcHeadlightMaterial(options.headlightColor), false, false, "head", meshes);
    addMesh(chassis, fixed.tail, tailMaterial(false), false, false, "tail", meshes);
    addMesh(chassis, fixed.glow, sharedPart("glow:cyan", () => new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 2, 2.4) })), false, false, "glow", meshes);
    if (beacons) {
        const phase = parts.siren.phase;
        parts.beacons = [
            addMesh(chassis, beacons.red, beaconMaterial("red", phase), false, false, "beaconRed", meshes),
            addMesh(chassis, beacons.blue, beaconMaterial("blue", phase), false, false, "beaconBlue", meshes),
        ].filter(Boolean);
        for (const mesh of parts.beacons) mesh.visible = parts.revealed;
    }
    for (const child of chassis.children) freeze(child);
    freeze(chassis);

    const rimStyle = options.wheelStyle ?? model.wheelStyle ?? archetype.wheelStyle;
    const tireStyle = model.tireStyle ?? archetype.tireStyle;
    const wheels = sourced(models, (store) => staticWheelsGeometry(archetype, model.width, model.length, tireStyle, rimStyle, store));
    const wheelsMesh = new THREE.Mesh(wheels, [sharedMaterials.tire, rimMaterialFor(rimStyle)]);
    wheelsMesh.name = "wheels";
    car.add(freeze(wheelsMesh));
    const spots = wheelLayout(archetype, model.width, model.length);
    Object.assign(parts, {
        meshes, chassis, rimStyle, tireStyle,
        wheels: spots.map((spot) => ({ front: spot.front, static: true })),
        staticWheels: true,
        wheelsMesh,
        wheelRadius: (TIRE_STYLES[tireStyle] ?? TIRE_STYLES.standard).radius * (spots[0]?.scale ?? 1),
        fullObjects: [chassis, wheelsMesh],
    });
}

function buildFull(car) {
    const parts = car.userData.parts;
    const { model, options } = parts;
    if (parts.player) buildPlayerFull(car, parts);
    else buildNpcFull(car, parts);

    if (options.headlightSpot) {
        const spot = new THREE.SpotLight("#fff1c4", 0, 42, 0.5, 0.6, 1.2);
        // Mobile has no real headlight (light count 2, GPU-R3); render.js flips existing spots on tier changes.
        spot.visible = headlightSpotEnabled;
        const front = noseZ(parts.anchors);
        spot.position.set(0, 0.3, front);
        spot.target.position.set(0, -1.2, front + 14);
        parts.chassis.add(spot);
        parts.chassis.add(spot.target);
        parts.spot = spot;
    } else {
        // NPC cars light the road ahead with a soft additive decal instead of a real light.
        const beam = new THREE.Mesh(getBeamGeometry(model.width), getBeamMaterial());
        beam.position.set(0, -0.3, noseZ(parts.anchors) + 3.6);
        beam.renderOrder = 1;
        car.add(beam);
        if (!parts.player) freeze(beam);
        parts.beam = beam;
        parts.fullObjects.push(beam);
    }
}

/** The LOD body of one source. */
function lowBody(parts, colors, store) {
    const { model, options } = parts;
    const archetype = archetypeFor(model);
    const beacons = options.police ? beaconGeometry(model, archetype, options.lightbar ?? "bar", store, "lod") : null;
    const rimStyle = options.wheelStyle ?? model.wheelStyle ?? archetype.wheelStyle;
    const tireStyle = model.tireStyle ?? archetype.tireStyle;
    return lodBodyGeometry(model, archetype, options, colors, beacons, rimStyle, tireStyle, store);
}

/** The LOD lights of the car in its present beacon state. */
function lowLights(parts, colors) {
    const { model, options } = parts;
    const archetype = archetypeFor(model);
    return sourced(parts.models, (store) => {
        const beacons = options.police ? beaconGeometry(model, archetype, options.lightbar ?? "bar", store, "lod") : null;
        return lodLightGeometry(model, archetype, colors, beacons, parts.revealed, store);
    });
}

function buildLow(car) {
    const parts = car.userData.parts;
    const { model, sharedMaterials, options } = parts;
    const colors = npcColors(model, options, sharedMaterials);
    const low = new THREE.Group();
    low.name = "lod";
    const body = new THREE.Mesh(
        sourced(parts.models, (store) => lowBody(parts, colors, store)),
        sharedPart("lod:body", () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.3 }))
    );
    npcCaster(body);
    const lights = new THREE.Mesh(lowLights(parts, colors), sharedPart("lod:lights", () => new THREE.MeshBasicMaterial({ vertexColors: true })));
    low.add(freeze(body), freeze(lights));
    car.add(freeze(low));
    parts.low = low;
    parts.lowLights = lights;
    parts.lowColors = colors;
}

function setVisible(objects, visible) {
    if (!objects) return;
    for (let i = 0; i < objects.length; i += 1) objects[i].visible = visible;
}

// Which representation a car builds, and when, depends on the tier (npcLodDist) and the camera; three draws a
// uuid per built object from Math.random. The builds therefore run on their own stream, so the game's seeded
// stream (and with it every ?bench scenario) is the same on every tier.
const lodBuildRandom = mulberry32(0x10d5eed);

/**
 * Switches an NPC between full detail and the 2-draw LOD (GPU-R9/PERF-1). The missing representation is built
 * on first use from cached geometry. The player car always stays full. Returns true when the level changed.
 */
export function setCarLod(car, level) {
    const parts = car.userData.parts;
    if (!parts || parts.lod === level) return false;
    if (level === "low" && parts.player) return false;
    if (level === "low") {
        if (!parts.low) withRandomSource(lodBuildRandom, () => buildLow(car));
        parts.low.visible = true;
        setVisible(parts.fullObjects, false);
    } else {
        if (!parts.fullObjects) withRandomSource(lodBuildRandom, () => buildFull(car));
        setVisible(parts.fullObjects, true);
        if (parts.low) parts.low.visible = false;
    }
    parts.lod = level;
    return true;
}

/** Unmarked police switch their beacons on when they start a chase (full detail and LOD). */
function revealParts(parts) {
    parts.revealed = true;
    if (parts.beacons) for (const mesh of parts.beacons) mesh.visible = true;
    if (parts.lowLights) {
        // Only a car that has its LOD built (tier and distance dependent) builds this geometry: own stream too.
        parts.lowLights.geometry = withRandomSource(lodBuildRandom, () => lowLights(parts, parts.lowColors));
    }
}

/**
 * A pooled NPC car as if freshly built: visible, LOD, beacons hidden again on unmarked cars, lights off, no
 * body tilt.
 */
export function resetNpcCar(car) {
    const parts = car.userData.parts;
    const vis = car.userData.vis;
    car.visible = true;
    vis.steer = 0;
    vis.roll = 0;
    vis.pitch = 0;
    vis.prevSpeed = 0;
    vis.accel = 0;
    parts.revealed = !parts.options.hidden;
    if (parts.beacons) for (const mesh of parts.beacons) mesh.visible = parts.revealed;
    if (parts.lowLights) {
        parts.lowLights.geometry = withRandomSource(lodBuildRandom, () => lowLights(parts, parts.lowColors));
    }
    if (parts.meshes?.tail) parts.meshes.tail.material = tailMaterial(false);
    setCarLod(car, "low");
}

/**
 * Builds a car. Options: player (per-car paint, spinning wheels), headlightSpot (player: real SpotLight),
 * police + lightbar + hidden, bodyColor, trimColor, wheelStyle, headlightColor (NPC), lod ("full" | "low", NPC only),
 * models (false forces the box shapes). parts.anchors: where attachments, lights and effects hang.
 */
export function createCar(model, sharedMaterials, options = {}) {
    const group = new THREE.Group();
    const archetype = archetypeFor(model);
    const player = Boolean(options.player || options.headlightSpot);
    const models = modelStore(model, archetype, options);
    const anchors = models ? models.body(shapeKey(model, archetype), "full").anchors : partContext(model, archetype).anchors;
    const parts = {
        model,
        sharedMaterials,
        options,
        player,
        archetype: archetype.id,
        models,
        anchors,
        lod: null,
        low: null,
        lowLights: null,
        fullObjects: null,
        meshes: null,
        wheels: [],
        chassis: null,
        beam: null,
        spot: null,
        beacons: null,
        lookKey: null,
        lookRef: null,
        neonColor: NEON_CYAN,
        tune: null,
        tuneState: null,
        // Police: one of two shared phase groups (one random draw, as the old per-car offset).
        siren: options.police ? { phase: random() < 0.5 ? 0 : 1 } : null,
        revealed: !options.hidden,
    };
    if (options.police) parts.reveal = () => revealParts(parts);
    group.userData.model = model;
    group.userData.parts = parts;
    group.userData.vis = { steer: 0, roll: 0, pitch: 0, prevSpeed: 0, accel: 0 };
    setCarLod(group, !player && options.lod === "low" ? "low" : "full");
    return group;
}

/** Draw calls of a car as built now: visible meshes, one per material group for multi-material meshes. */
export function countCarDraws(car) {
    let draws = 0;
    car.traverseVisible((node) => {
        if (!node.isMesh) return;
        draws += Array.isArray(node.material) ? Math.max(1, node.geometry.groups.length) : 1;
    });
    return draws;
}

/**
 * Adds or removes visible upgrade parts on the player car. Cheap no-op (no allocation) if nothing changed.
 * `neon`: the underglow unlock.
 */
export function applyTuning(car, upgrades = {}, neon = Boolean(upgrades.neon)) {
    const parts = car.userData.parts;
    const model = car.userData.model;
    if (!parts || !model) return;
    const engine = upgrades.engine ?? 0;
    const grip = upgrades.grip ?? 0;
    const nitro = upgrades.nitro ?? 0;
    const armor = upgrades.armor ?? 0;
    const glow = Boolean(neon);
    const last = parts.tuneState;
    if (last && last.model === model && last.engine === engine && last.grip === grip && last.nitro === nitro && last.armor === armor && last.neon === glow && last.neonColor === parts.neonColor) return;
    parts.tuneState = { model, engine, grip, nitro, armor, neon: glow, neonColor: parts.neonColor };
    if (parts.tune) {
        parts.chassis.remove(parts.tune);
        parts.tune.traverse((node) => {
            node.geometry?.dispose();
            node.material?.dispose();
        });
    }
    const tune = new THREE.Group();
    const ctx = partContext(model, archetypeFor(model), parts.models ? parts.anchors : null);
    const { L, W, hoodY, tailY, sill, side: half, front, sink, foot } = ctx;
    // Vertex colours carry the models' baked shading; the boxes are white.
    const dark = createMaterial("#0c1016", { roughness: 0.4, metalness: 0.4, vertexColors: true });
    // Model bodies taper to the nose and drop to the tail: some upgrade parts sit differently on them.
    const modelled = Boolean(parts.models);
    // Every bar is one BoxGeometry, as before: the same draws from the game's stream with and without models.
    const bar = (part, size, position) => {
        const mesh = addBox(tune, size, position, dark, false);
        toVehicleFormat(mesh.geometry);
        const fitted = parts.models?.upgrade(part, shapeKey(model, archetypeFor(model)));
        if (!fitted) return;
        // The part fitted to this body, in its own coordinates; on the models' random stream (Phase 8b).
        mesh.geometry.dispose();
        mesh.geometry = withRandomSource(modelRandom, () => fromTemplate(fitted.dark));
        mesh.position.set(0, 0, 0);
    };
    if (grip >= 1) {
        for (const side of [-1, 1]) bar(side < 0 ? "skirtL" : "skirtR", { x: 0.1 + sink, y: 0.1, z: L * 0.42 }, { x: side * (half + 0.04 - sink / 2), y: sill + 0.1, z: 0 });
    }
    if (engine >= 2) {
        const wingY = tailY + (modelled ? 0.3 : 0.52);
        bar("wing", { x: W * 1.0, y: 0.07, z: 0.4 }, { x: 0, y: wingY, z: -L * 0.5 });
        const bottom = foot(tailY + 0.1);
        const top = wingY - 0.02;
        for (const side of [-1, 1]) bar(side < 0 ? "postL" : "postR", { x: 0.07, y: top - bottom, z: 0.3 }, { x: side * W * 0.42, y: (bottom + top) / 2, z: -L * 0.5 });
    }
    if (engine >= 3) {
        // On a model lower and smaller than the box scoop, so the modelled hood stays visible around it.
        const [width, height, length] = modelled ? [W * 0.2, 0.08, L * 0.11] : [W * 0.3, 0.14, L * 0.2];
        bar("scoop", { x: width, y: height + sink, z: length }, { x: 0, y: hoodY + height / 2 - sink / 2, z: L * 0.24 });
    }
    if (nitro >= 1 || glow) {
        const underglow = new THREE.Mesh(
            new THREE.PlaneGeometry(W * 0.95, L * 0.85).rotateX(-Math.PI / 2),
            new THREE.MeshBasicMaterial({ color: glowColor(parts.neonColor ?? NEON_CYAN, 1.6), transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending })
        );
        underglow.position.y = -0.62;
        tune.add(underglow);
    }
    if (armor >= 2) {
        const [width, depth, z] = modelled ? [W * 0.9, 0.16, parts.anchors.frontBumper[2]] : [W * 1.06, 0.3, front + 0.1];
        bar("bumper", { x: width, y: 0.24, z: depth }, { x: 0, y: sill + 0.16, z });
    }
    parts.tune = tune;
    parts.chassis.add(tune);
}

const NO_VISUAL_OPTIONS = Object.freeze({});

/**
 * Per-frame body animation. `speed` is signed forward speed (m/s); `steer`/`turn` are -1..1 (+ = left).
 * `tilt` enables body roll and pitch (player only); `night` (0..1) drives the headlight spot.
 * `accel` (m/s^2) is the physics acceleration for the body pitch; without it the speed change per frame is used.
 * Pass a reused options object: a literal per call allocates. LOD cars and static NPC wheels are skipped;
 * the police beacons flash through updateSirenMaterials (once per frame for all cars).
 */
export function updateCarVisuals(car, dt, { speed = 0, steer = 0, turn = 0, braking = false, night = 0, tilt = false, accel = null } = NO_VISUAL_OPTIONS) {
    const parts = car.userData.parts;
    const vis = car.userData.vis;
    if (!parts || !vis || dt <= 0 || parts.lod === "low") return;

    if (!parts.staticWheels) {
        const spinStep = (speed * dt) / parts.wheelRadius;
        vis.steer += (steer * 0.45 - vis.steer) * Math.min(1, dt * 12);
        for (const wheel of parts.wheels) {
            wheel.spin.rotation.x += spinStep;
            if (wheel.front) wheel.pivot.rotation.y = vis.steer;
        }
    }

    if (tilt) {
        const frameAccel = accel ?? (speed - vis.prevSpeed) / dt;
        vis.prevSpeed = speed;
        vis.accel += (frameAccel - vis.accel) * Math.min(1, dt * 6);
        const speedFactor = Math.min(1, Math.abs(speed) / 10);
        const pitchTarget = Math.max(-0.07, Math.min(0.07, -vis.accel * 0.0045));
        const rollTarget = -turn * speedFactor * 0.09;
        vis.pitch += (pitchTarget - vis.pitch) * Math.min(1, dt * 7);
        vis.roll += (rollTarget - vis.roll) * Math.min(1, dt * 6);
        parts.chassis.rotation.x = vis.pitch;
        parts.chassis.rotation.z = vis.roll;
    }

    const tail = parts.meshes?.tail;
    if (tail) tail.material = tailMaterial(braking);

    if (parts.spot) parts.spot.intensity = night * 70;
}

function disposeNode(node) {
    if (node.geometry && !node.geometry.userData.shared) node.geometry.dispose();
    const materials = Array.isArray(node.material) ? node.material : node.material ? [node.material] : [];
    for (const material of materials) if (!material.userData.shared) material.dispose();
}

/**
 * Swaps the car model inside `target` in place (the player car). Direct children flagged `userData.persistent`
 * (the player's effect group) stay attached and are not disposed.
 */
export function replaceCarModel(target, nextModel, sharedMaterials, options = {}) {
    const hadSpot = Boolean(target.userData.parts?.spot);
    for (let index = target.children.length - 1; index >= 0; index -= 1) {
        const child = target.children[index];
        if (child.userData.persistent) continue;
        child.traverse(disposeNode);
        target.remove(child);
    }
    const next = createCar(nextModel, sharedMaterials, { ...options, player: true, headlightSpot: hadSpot || options.headlightSpot });
    while (next.children.length > 0) {
        target.add(next.children[0]);
    }
    target.userData.model = nextModel;
    target.userData.parts = next.userData.parts;
    target.userData.vis = next.userData.vis;
}
