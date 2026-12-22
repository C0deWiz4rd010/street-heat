import * as THREE from "three";
import { applyOcclusionFade } from "./occlusionShader.js";

/**
 * Static world batching (GPU-R1): every static mesh of the city (ground, roads, block surfaces, sidewalks,
 * markings, buildings, roofs, windows, neon, water, static decor) is baked into world space and merged into
 * one mesh per (chunk, bucket). Chunks are CHUNK_SIZE squares, so each merged mesh has a tight bounding
 * sphere and frustum culling (main pass and shadow pass) works per chunk.
 *
 * Buckets are either named (a shared material with per-vertex colour, emissive and, on the standard
 * material, per-vertex roughness/metalness) or a material itself (water, windows, neon, glass): sources with
 * that exact material merge into it. One material per bucket; chunk meshes never move
 * (matrixAutoUpdate = false, matrix computed once).
 *
 * Per tier (QUALITY_LEVELS[*].worldMaterial) applyWorldMaterial swaps a chunk between its standard material,
 * a lazily built reduced MeshStandard twin (low: no bump or env map, constant roughness/metalness) and a lazily
 * built MeshLambertMaterial twin (mobile). Collision data never comes from here: world/build.js keeps
 * world.buildings and the obstacles from the same source numbers.
 */

export const CHUNK_SIZE = 80;

const WHITE = Object.freeze({ r: 1, g: 1, b: 1 });
const BLACK = Object.freeze({ r: 0, g: 0, b: 0 });

/** Chunk index of a coordinate (chunk borders at multiples of CHUNK_SIZE). */
export function chunkIndex(value, size = CHUNK_SIZE) {
    return Math.floor(value / size);
}

// ---- Per-vertex surface: colour (built in), emissive and roughness/metalness (shader chunk) ---------------

const VERTEX_SURFACE_KEY = "street-heat-city-surface";

/**
 * Adds per-vertex emissive (`aEmissive`, all materials with an emissive term) and, on standard materials,
 * per-vertex roughness/metalness (`aSurface`) to a vertex-coloured material. `surface: false` leaves the
 * material's own roughness/metalness in place (the reduced twin). Returns the material.
 */
export function enableVertexSurface(material, { surface = Boolean(material.isMeshStandardMaterial) } = {}) {
    material.vertexColors = true;
    material.userData.cityVertexSurface = true;
    material.onBeforeCompile = (shader) => {
        shader.vertexShader = shader.vertexShader
            .replace("#include <common>", `#include <common>
attribute vec3 aEmissive;
varying vec3 vCityEmissive;
${surface ? "attribute vec2 aSurface;\nvarying vec2 vCitySurface;" : ""}`)
            .replace("#include <begin_vertex>", `#include <begin_vertex>
vCityEmissive = aEmissive;
${surface ? "vCitySurface = aSurface;" : ""}`);
        shader.fragmentShader = shader.fragmentShader
            .replace("#include <common>", `#include <common>
varying vec3 vCityEmissive;
${surface ? "varying vec2 vCitySurface;" : ""}`)
            .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
totalEmissiveRadiance += vCityEmissive;`);
        if (surface) {
            shader.fragmentShader = shader.fragmentShader
                .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
roughnessFactor = vCitySurface.x;`)
                .replace("#include <metalnessmap_fragment>", `#include <metalnessmap_fragment>
metalnessFactor = vCitySurface.y;`);
        }
    };
    material.customProgramCacheKey = () => `${VERTEX_SURFACE_KEY}:${surface ? 1 : 0}`;
    return material;
}

/** Lambert twin of a world material (mobile tier): same colour, maps, emissive and blend state. */
export function toLambert(material) {
    if (!material.isMeshStandardMaterial) return material;
    const lambert = new THREE.MeshLambertMaterial({
        name: `${material.name || "city"}:lambert`,
        color: material.color,
        map: material.map,
        emissive: material.emissive,
        emissiveIntensity: material.emissiveIntensity,
        emissiveMap: material.emissiveMap,
        bumpMap: material.bumpMap,
        bumpScale: material.bumpScale,
        vertexColors: material.vertexColors,
        side: material.side,
        transparent: material.transparent,
        opacity: material.opacity,
        depthWrite: material.depthWrite,
        fog: material.fog,
    });
    if (material.userData.cityVertexSurface) enableVertexSurface(lambert);
    if (material.userData.occlusionFade) applyOcclusionFade(lambert);
    lambert.userData.shared = true;
    return lambert;
}

// Constant roughness/metalness of the reduced twin of a per-vertex surface bucket (flat, solid): the
// middle of the city's ground and wall values.
export const REDUCED_SURFACE = Object.freeze({ roughness: 0.8, metalness: 0.1 });

/** A property of `twin` that reads `source`'s value (it follows per-frame changes such as the wet asphalt). */
function linkProperty(twin, source, key) {
    Object.defineProperty(twin, key, { get: () => source[key], set() {}, configurable: true, enumerable: true });
}

/**
 * Reduced twin of a world material (low tier): still MeshStandard, but without bump map and env map, and on a
 * per-vertex surface bucket with the constant REDUCED_SURFACE instead of the `aSurface` shader chunk. Colour,
 * emissive, roughness and metalness of other buckets stay linked to the source material.
 */
export function toReducedStandard(material) {
    if (!material.isMeshStandardMaterial) return material;
    const reduced = new THREE.MeshStandardMaterial({
        name: `${material.name || "city"}:reduced`,
        map: material.map,
        emissiveIntensity: material.emissiveIntensity,
        emissiveMap: material.emissiveMap,
        vertexColors: material.vertexColors,
        side: material.side,
        transparent: material.transparent,
        opacity: material.opacity,
        depthWrite: material.depthWrite,
        fog: material.fog,
    });
    reduced.color = material.color;
    reduced.emissive = material.emissive;
    if (material.userData.cityVertexSurface) {
        reduced.roughness = REDUCED_SURFACE.roughness;
        reduced.metalness = REDUCED_SURFACE.metalness;
        enableVertexSurface(reduced, { surface: false });
    } else {
        linkProperty(reduced, material, "roughness");
        linkProperty(reduced, material, "metalness");
    }
    if (material.userData.occlusionFade) applyOcclusionFade(reduced);
    reduced.userData.shared = true;
    return reduced;
}

/**
 * Puts a chunk mesh on the material of `kind`: "lambert" (mobile), "standardReduced" (low) or "standard". The
 * twins are built once per bucket and shared by all its chunks.
 */
export function applyWorldMaterial(mesh, kind) {
    const bucket = mesh.userData.cityBucket;
    if (!bucket) return;
    if (kind === "lambert") {
        bucket.lambert ??= toLambert(bucket.standard);
        mesh.material = bucket.lambert;
    } else if (kind === "standardReduced") {
        bucket.reduced ??= toReducedStandard(bucket.standard);
        mesh.material = bucket.reduced;
    } else {
        mesh.material = bucket.standard;
    }
}

// ---- Geometry helpers -----------------------------------------------------------------------------------

/** Rewrites a geometry's uv as a planar top-down projection: u = x / tileX, v = -z / tileZ (world metres). */
export function planarUv(geometry, tileX, tileZ) {
    const position = geometry.attributes.position;
    const uv = new Float32Array(position.count * 2);
    for (let i = 0; i < position.count; i += 1) {
        uv[i * 2] = position.getX(i) / tileX;
        uv[i * 2 + 1] = -position.getZ(i) / tileZ;
    }
    geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    return geometry;
}

/** Multiplies a geometry's uv by (rx, ry): a texture repeat baked into the attribute. */
export function scaleUv(geometry, rx, ry) {
    const uv = geometry.attributes.uv;
    if (!uv) return geometry;
    for (let i = 0; i < uv.count; i += 1) uv.setXY(i, uv.getX(i) * rx, uv.getY(i) * ry);
    return geometry;
}

/** Surface attributes of a source material: colour, emissive (x intensity), roughness, metalness. */
export function surfaceOf(material) {
    const emissive = material.emissive && material.emissiveIntensity > 0
        ? { r: material.emissive.r * material.emissiveIntensity, g: material.emissive.g * material.emissiveIntensity, b: material.emissive.b * material.emissiveIntensity }
        : BLACK;
    return {
        color: material.color ?? WHITE,
        emissive,
        roughness: material.roughness ?? 1,
        metalness: material.metalness ?? 0,
    };
}

// ---- Builder --------------------------------------------------------------------------------------------

/**
 * Collects static geometry and merges it per chunk and bucket.
 * `buckets`: { name: { material, cast, receive } } for the named buckets (materials with enableVertexSurface
 * get the per-vertex emissive/surface attributes). Sources added with a Material instead of a bucket name
 * merge into a bucket of that material (cast/receive from the source mesh).
 */
export function createCityMeshBuilder({ buckets = {}, chunkSize = CHUNK_SIZE } = {}) {
    const named = new Map();
    for (const [name, def] of Object.entries(buckets)) {
        named.set(name, { key: name, standard: def.material, reduced: null, lambert: null, cast: Boolean(def.cast), receive: def.receive !== false });
    }
    const materialBuckets = new Map();
    // key "bucket|cx|cz" -> { bucket, cx, cz, pieces: [] }
    const cells = new Map();
    const kept = [];
    const stats = { sourceMeshes: 0, pieces: 0, keptMeshes: 0 };

    function bucketFor(target, cast, receive) {
        if (typeof target === "string") {
            const bucket = named.get(target);
            if (!bucket) throw new Error(`cityMesh: unknown bucket ${target}`);
            return bucket;
        }
        const key = `${target.uuid}|${cast ? 1 : 0}`;
        let bucket = materialBuckets.get(key);
        if (!bucket) {
            bucket = { key: `${target.name || `${target.type}:${target.uuid.slice(0, 8)}`}${cast ? ":cast" : ""}`, standard: target, reduced: null, lambert: null, cast, receive };
            materialBuckets.set(key, bucket);
        }
        return bucket;
    }

    /**
     * Adds a world-space geometry (consumed: it is merged, then dropped) to a bucket (name or Material).
     * `surface`: { color, emissive, roughness, metalness } (defaults white, no emissive, 1, 0).
     */
    function addGeometry(target, geometry, surface = {}, { cast = false, receive = true, count = true } = {}) {
        const bucket = bucketFor(target, cast, receive);
        geometry.computeBoundingBox();
        const box = geometry.boundingBox;
        const cx = chunkIndex((box.min.x + box.max.x) / 2, chunkSize);
        const cz = chunkIndex((box.min.z + box.max.z) / 2, chunkSize);
        const cellKey = `${bucket.key}|${cx}|${cz}`;
        let cell = cells.get(cellKey);
        if (!cell) {
            cell = { bucket, cx, cz, pieces: [] };
            cells.set(cellKey, cell);
        }
        cell.pieces.push({
            geometry,
            color: surface.color ?? WHITE,
            emissive: surface.emissive ?? BLACK,
            roughness: surface.roughness ?? 1,
            metalness: surface.metalness ?? 0,
        });
        stats.pieces += 1;
        if (count) stats.sourceMeshes += 1;
    }

    /**
     * Axis-aligned box [minX..maxX] x [bottom..top] x [minZ..maxZ], split at chunk borders so a long road or
     * the ground plane never spans chunks. `uvTile` {x, z}: planar uv in metres per texture tile.
     */
    function addBox(target, minX, maxX, minZ, maxZ, bottom, top, surface = {}, { uvTile = null, cast = false, receive = true } = {}) {
        const xs = splitRange(minX, maxX, chunkSize);
        const zs = splitRange(minZ, maxZ, chunkSize);
        for (let i = 0; i < xs.length - 1; i += 1) {
            for (let j = 0; j < zs.length - 1; j += 1) {
                const w = xs[i + 1] - xs[i];
                const d = zs[j + 1] - zs[j];
                const geometry = new THREE.BoxGeometry(w, top - bottom, d)
                    .translate((xs[i] + xs[i + 1]) / 2, (top + bottom) / 2, (zs[j] + zs[j + 1]) / 2);
                if (uvTile) planarUv(geometry, uvTile.x, uvTile.z);
                addGeometry(target, geometry, surface, { cast, receive, count: false });
            }
        }
        stats.sourceMeshes += 1;
    }

    /**
     * Adds every mesh under `root` (a Mesh or Group, not necessarily in the scene) with its world transform.
     * Bucket per mesh: material.userData.cityMerge === "self" merges into that material; other transparent
     * or unlit materials are kept as single meshes; casters go to "solid", the rest to "flat".
     */
    function addObject(root) {
        root.updateMatrixWorld(true);
        const meshes = [];
        root.traverse((object) => {
            if (object.isMesh && !object.isInstancedMesh) meshes.push(object);
        });
        for (const mesh of meshes) {
            const material = mesh.material;
            if (Array.isArray(material)) {
                keep(mesh);
                continue;
            }
            let target;
            if (material.userData.cityMerge === "self") target = material;
            else if (material.transparent || !(material.isMeshStandardMaterial || material.isMeshLambertMaterial)) {
                keep(mesh);
                continue;
            } else {
                target = mesh.castShadow ? "solid" : "flat";
            }
            const geometry = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
            addGeometry(target, geometry, surfaceOf(material), { cast: mesh.castShadow, receive: true });
        }
    }

    function keep(mesh) {
        kept.push(mesh);
        stats.keptMeshes += 1;
        stats.sourceMeshes += 1;
    }

    /**
     * Merges everything into a "cityMesh" group added to `scene`. Returns { group, meshes, stats }.
     * Kept meshes are attached to the scene with their world transform and frozen as well.
     */
    function build(scene) {
        const group = new THREE.Group();
        group.name = "cityMesh";
        const meshes = [];
        for (const cell of cells.values()) {
            const geometry = mergePieces(cell.pieces, Boolean(cell.bucket.standard.userData.cityVertexSurface));
            const mesh = new THREE.Mesh(geometry, cell.bucket.standard);
            mesh.name = `city:${cell.bucket.key}:${cell.cx},${cell.cz}`;
            mesh.castShadow = cell.bucket.cast;
            mesh.receiveShadow = cell.bucket.receive;
            mesh.userData.cityBucket = cell.bucket;
            mesh.userData.cityChunk = [cell.cx, cell.cz];
            freeze(mesh);
            group.add(mesh);
            meshes.push(mesh);
        }
        freeze(group);
        scene.add(group);
        for (const mesh of kept) {
            scene.attach(mesh);
            freeze(mesh);
        }
        cells.clear();
        const chunks = new Set(meshes.map((mesh) => mesh.userData.cityChunk.join(",")));
        const result = { ...stats, drawables: meshes.length + kept.length, chunkMeshes: meshes.length, chunks: chunks.size };
        return { group, meshes, kept: [...kept], stats: result };
    }

    return {
        addGeometry,
        addBox,
        addObject,
        build,
        get stats() {
            return { ...stats };
        },
    };
}

function freeze(object) {
    object.matrixAutoUpdate = false;
    object.updateMatrix();
}

function splitRange(min, max, size) {
    const out = [min];
    for (let edge = (Math.floor(min / size) + 1) * size; edge < max; edge += size) out.push(edge);
    out.push(max);
    return out;
}

/** Concatenates pieces into one indexed geometry: position, normal, uv, color (+ aEmissive, aSurface). */
function mergePieces(pieces, vertexSurface) {
    let vertexCount = 0;
    let indexCount = 0;
    for (const piece of pieces) {
        const geometry = piece.geometry;
        vertexCount += geometry.attributes.position.count;
        indexCount += geometry.index ? geometry.index.count : geometry.attributes.position.count;
    }
    const position = new Float32Array(vertexCount * 3);
    const normal = new Float32Array(vertexCount * 3);
    const uv = new Float32Array(vertexCount * 2);
    const color = new Float32Array(vertexCount * 3);
    const emissive = vertexSurface ? new Float32Array(vertexCount * 3) : null;
    const surface = vertexSurface ? new Float32Array(vertexCount * 2) : null;
    const index = vertexCount > 65535 ? new Uint32Array(indexCount) : new Uint16Array(indexCount);
    let v = 0;
    let n = 0;
    for (const piece of pieces) {
        const geometry = piece.geometry;
        const p = geometry.attributes.position;
        const nn = geometry.attributes.normal;
        const t = geometry.attributes.uv;
        // A piece may carry its own vertex colours (batched windows and neon): they replace the piece colour.
        const c = geometry.attributes.color;
        // Baked shading of the models: it darkens the colour (the piece's or the own one) instead of replacing it.
        const ao = geometry.attributes.ao;
        for (let i = 0; i < p.count; i += 1) {
            const o = v + i;
            position[o * 3] = p.getX(i);
            position[o * 3 + 1] = p.getY(i);
            position[o * 3 + 2] = p.getZ(i);
            if (nn) {
                normal[o * 3] = nn.getX(i);
                normal[o * 3 + 1] = nn.getY(i);
                normal[o * 3 + 2] = nn.getZ(i);
            } else {
                normal[o * 3 + 1] = 1;
            }
            if (t) {
                uv[o * 2] = t.getX(i);
                uv[o * 2 + 1] = t.getY(i);
            }
            if (c) {
                color[o * 3] = c.getX(i);
                color[o * 3 + 1] = c.getY(i);
                color[o * 3 + 2] = c.getZ(i);
            } else {
                color[o * 3] = piece.color.r;
                color[o * 3 + 1] = piece.color.g;
                color[o * 3 + 2] = piece.color.b;
            }
            if (ao) {
                const shade = ao.getX(i);
                color[o * 3] *= shade;
                color[o * 3 + 1] *= shade;
                color[o * 3 + 2] *= shade;
            }
            if (vertexSurface) {
                emissive[o * 3] = piece.emissive.r;
                emissive[o * 3 + 1] = piece.emissive.g;
                emissive[o * 3 + 2] = piece.emissive.b;
                surface[o * 2] = piece.roughness;
                surface[o * 2 + 1] = piece.metalness;
            }
        }
        if (geometry.index) {
            const source = geometry.index;
            for (let i = 0; i < source.count; i += 1) index[n + i] = source.getX(i) + v;
            n += source.count;
        } else {
            for (let i = 0; i < p.count; i += 1) index[n + i] = v + i;
            n += p.count;
        }
        v += p.count;
        geometry.dispose();
    }
    const merged = new THREE.BufferGeometry();
    merged.setAttribute("position", new THREE.BufferAttribute(position, 3));
    merged.setAttribute("normal", new THREE.BufferAttribute(normal, 3));
    merged.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    merged.setAttribute("color", new THREE.BufferAttribute(color, 3));
    if (vertexSurface) {
        merged.setAttribute("aEmissive", new THREE.BufferAttribute(emissive, 3));
        merged.setAttribute("aSurface", new THREE.BufferAttribute(surface, 2));
    }
    merged.setIndex(new THREE.BufferAttribute(index, 1));
    merged.computeBoundingBox();
    merged.computeBoundingSphere();
    return merged;
}
