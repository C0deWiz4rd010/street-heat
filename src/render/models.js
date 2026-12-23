import * as THREE from "three";
import { withPrivateRandom } from "../core/rng.js";

// The Blender models (src/assets/models, written by tools/blender; the contract is in tools/blender/lib/glb.py).
// loadBytes() fetches the files, parseModels() reads them into immutable three.js templates. A file that fails to
// load or is truncated, outdated or broken falls back as a whole: its accessors return null and the game builds
// its own box shapes. An own reader: GLTFLoader costs 17 KB gzipped and does not run in the Node tests.

/** One switch for all models (?models=0 does the same for one page load). */
export const MODELS_ENABLED = true;
/** asset.extras.contract of the files this reader takes. */
export const MODEL_CONTRACT = 1;
export const LOAD_TIMEOUT_MS = 6000;
export const MODEL_LOADED = "geladen";
export const MODEL_FALLBACK = "Rückfall";

// Literal new URL() calls: Vite emits the files with hashed names under the base path.
export const MODEL_FILES = Object.freeze({
    cars: new URL("../assets/models/cars.glb", import.meta.url).href,
    traffic: new URL("../assets/models/traffic.glb", import.meta.url).href,
});

/**
 * Fetches all model files at once: { cars, traffic } with an ArrayBuffer each, or null for a file that failed or
 * had not arrived after `timeoutMs`. Requests still open then are aborted and their late answers dropped.
 */
export async function loadBytes({ fetch = globalThis.fetch, timeoutMs = LOAD_TIMEOUT_MS } = {}) {
    const abort = new AbortController();
    let timer;
    const deadline = new Promise((resolve) => {
        timer = setTimeout(() => {
            abort.abort();
            resolve(null);
        }, timeoutMs);
    });
    const load = async (url) => {
        try {
            const response = await fetch(url, { signal: abort.signal });
            return response.ok ? await response.arrayBuffer() : null;
        } catch {
            return null;
        }
    };
    const entries = await Promise.all(Object.entries(MODEL_FILES).map(async ([file, url]) => [file, await Promise.race([load(url), deadline])]));
    clearTimeout(timer);
    return Object.fromEntries(entries);
}

const GLB_MAGIC = 0x46546c67;
// glTF component types and the array that reads them. Typed arrays read little-endian on every machine the game
// runs on, and are far quicker than a DataView call per value.
const BYTE = [5120, Int8Array];
const UNSIGNED_BYTE = [5121, Uint8Array];
const SHORT = [5122, Int16Array];
const UNSIGNED_SHORT = [5123, Uint16Array];
// Parts a node of a kind cannot do without; the others are left out when they have no triangles.
const REQUIRED_PARTS = {
    body: ["paint", "glass", "trim", "dark"],
    lights: ["head", "tail"],
    beacons: ["red", "blue"],
    tire: ["tire"],
    rim: ["rim"],
    // Attachments carry whatever groups they need; upgrade parts are one dark mesh each.
    part: [],
    upgrade: ["dark"],
};
// Templates are shared by every car: in DEV (and in the tests) these methods throw, so a missing clone() shows up.
const MUTATORS = ["setAttribute", "deleteAttribute", "setIndex", "addGroup", "clearGroups", "applyMatrix4", "applyQuaternion", "dispose"];
const GUARD = typeof import.meta.env === "undefined" || import.meta.env.DEV;
const MODEL_SEED = 0x3d0de15;

function refuseChange() {
    throw new Error("model templates are immutable: clone() the geometry first");
}

function check(condition, message) {
    if (!condition) throw new Error(message);
}

function readContainer(buffer) {
    const view = new DataView(buffer);
    check(view.byteLength >= 28 && view.getUint32(0, true) === GLB_MAGIC && view.getUint32(4, true) === 2, "not a glTF 2.0 binary");
    check(view.getUint32(8, true) === view.byteLength, "truncated");
    const jsonLength = view.getUint32(12, true);
    const json = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, jsonLength)));
    check(json.asset?.extras?.contract === MODEL_CONTRACT, "outdated file (run npm run art)");
    return { json, view, binary: 28 + jsonLength };
}

/** One accessor as an `Out` array, every value times `scale`. */
function readAccessor({ json, view, binary }, index, [componentType, Source], components, Out, scale) {
    const accessor = json.accessors[index];
    check(accessor?.componentType === componentType, "unexpected number format");
    const bytes = Source.BYTES_PER_ELEMENT;
    const { byteOffset, byteStride = bytes * components } = json.bufferViews[accessor.bufferView];
    const step = byteStride / bytes;
    const { count } = accessor;
    const source = new Source(view.buffer, binary + byteOffset, count ? (count - 1) * step + components : 0);
    const out = new Out(count * components);
    for (let i = 0; i < count; i += 1) {
        for (let c = 0; c < components; c += 1) out[i * components + c] = source[i * step + c] * scale;
    }
    return out;
}

/** A primitive in the vehicle geometry format: index, position and normal as Float32, the baked shading as color. */
function readGeometry(file, primitive, scale) {
    const { POSITION, NORMAL, COLOR_0 } = primitive.attributes;
    const position = readAccessor(file, POSITION, SHORT, 3, Float32Array, scale);
    const normal = readAccessor(file, NORMAL, BYTE, 3, Float32Array, 1 / 127);
    const color = readAccessor(file, COLOR_0, UNSIGNED_BYTE, 3, Float32Array, 1 / 255);
    const index = readAccessor(file, primitive.indices, UNSIGNED_SHORT, 1, Uint16Array, 1);
    const vertices = position.length / 3;
    check(normal.length === position.length && color.length === position.length, "attribute lengths differ");
    check(index.length > 0 && index.length % 3 === 0 && index.every((i) => i < vertices), "broken index");
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(position, 3));
    geometry.setAttribute("normal", new THREE.BufferAttribute(normal, 3));
    geometry.setAttribute("color", new THREE.BufferAttribute(color, 3));
    geometry.setIndex(new THREE.BufferAttribute(index, 1));
    geometry.computeBoundingSphere();
    geometry.userData.shared = true;
    if (GUARD) for (const name of MUTATORS) geometry[name] = refuseChange;
    return geometry;
}

/** node name -> frozen { <part>: geometry, anchors? } of one file; throws if anything is missing or broken. */
function readFile(data) {
    const file = readContainer(new Uint8Array(data).buffer);
    const nodes = new Map();
    for (const node of file.json.nodes) {
        const { kind, anchors, builtIn } = node.extras;
        const entry = {};
        for (const primitive of file.json.meshes[node.mesh].primitives) entry[primitive.extras.part] = readGeometry(file, primitive, node.scale[0]);
        const missing = REQUIRED_PARTS[kind]?.find((part) => !entry[part]);
        check(REQUIRED_PARTS[kind] && !missing, `${node.name}: missing part ${missing ?? kind}`);
        if (kind === "body") {
            check(anchors, `${node.name}: missing anchors`);
            for (const point of Object.values(anchors)) Object.freeze(point);
            entry.anchors = Object.freeze(anchors);
            // Parts of vehicleParts.js that this body brings itself.
            if (builtIn) entry.builtIn = Object.freeze(builtIn);
        }
        nodes.set(node.name, Object.freeze(entry));
    }
    check(nodes.size > 0, "no models");
    for (const name of nodes.keys()) {
        // Upgrade parts are only ever worn by the player's car, which has no far model.
        if (name.startsWith("upgrade/")) continue;
        const stem = name.slice(0, name.lastIndexOf("/"));
        check(nodes.has(`${stem}/full`) && nodes.has(`${stem}/lod`), `${stem}: missing level`);
    }
    return nodes;
}

/** Accessors by body shape (`key` = body:length:width:height) and level ("full" | "lod", wheels also "player"); null = not modelled. */
function createStore(nodes, status) {
    const node = (name) => nodes.get(name) ?? null;
    return Object.freeze({
        /** Per file: MODEL_LOADED or MODEL_FALLBACK. */
        status: Object.freeze(status),
        body: (key, level) => node(`body/${key}/${level}`),
        lights: (style, key, level) => node(`lights/${style}/${key}/${level}`),
        beacons: (style, key, level) => node(`beacons/${style}/${key}/${level}`),
        /** An attachment (vehicleParts.js) fitted to this body: its material groups. */
        part: (name, key, level) => node(`part/${name}/${key}/${level}`),
        /** One upgrade part of the player's car (applyTuning). */
        upgrade: (name, key) => node(`upgrade/${name}/${key}/full`),
        // Wheels have a third level for the player's car; a file without it serves the full one.
        tire: (style, level) => node(`tire/${style}/${level}`) ?? (level === "player" ? node(`tire/${style}/full`) : null),
        rim: (style, level) => node(`rim/${style}/${level}`) ?? (level === "player" ? node(`rim/${style}/full`) : null),
    });
}

/**
 * Reads the bytes of loadBytes() (missing or null entries fall back). Synchronous and on a private random stream:
 * three draws a uuid per geometry from Math.random, which is the game's stream in tests and with ?seed.
 */
export function parseModels(bytes = {}) {
    return withPrivateRandom(MODEL_SEED, () => {
        const nodes = new Map();
        const status = {};
        for (const file of Object.keys(MODEL_FILES)) {
            status[file] = MODEL_FALLBACK;
            if (!bytes[file]) continue;
            try {
                for (const [name, entry] of readFile(bytes[file])) nodes.set(name, entry);
                status[file] = MODEL_LOADED;
            } catch (error) {
                console.warn(`[models] ${file}.glb: ${error.message}`);
            }
        }
        return createStore(nodes, status);
    });
}

let active = parseModels();

/** The store the game builds from; boot() and the headless runtime set it before the first car. */
export function setModels(store) {
    active = store;
}

export function getModels() {
    return active;
}
