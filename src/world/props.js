import * as THREE from "three";
import { CHUNK_SIZE, chunkIndex } from "./cityMesh.js";
import { registerSplatType } from "../render/splats.js";
import { surfaceHeightAt } from "./heights.js";

/**
 * Props as instanced parts (GPU-R1, GPU-R10, BUG-RESET1): every prop part (lamp pole, lamp bulb, kiosk base,
 * sign board, crate, fence rail, tree crown, bollard, ...) is one InstancedMesh, split per 80 m chunk when the
 * part has enough instances for culling to pay off. Each batch has a bounding sphere over its instances,
 * frustumCulled = true and a frozen matrix.
 *
 * A destructible prop keeps handles to its instances. Destroying it sets their scale to 0 (the instance stays
 * in its slot, nothing is disposed); restoring copies the original matrices back. So the city is complete again
 * after every reset.
 *
 * Thin parts are tagged userData.smallCaster, every other casting part userData.propCaster: render.js
 * applyTierToScene turns small casters off on low and mobile (GPU-R10) and prop casters off below high (the
 * budget's low-tier casters are the city chunks and the player).
 */

/** A part with fewer instances stays one batch: splitting it per chunk would add draws without culling much. */
export const PROP_CHUNK_MIN = 12;

/**
 * Ground light pool of a street lamp, one splat type per lamp tint (src/render/splats.js registry). `radius`:
 * pools are drawn for lamps this close to the drawn player: the menu orbit around the city centre
 * and the gameplay view (top edge about 45 m ahead) with room to spare.
 */
export const LAMP_POOL = Object.freeze({ size: 10, intensity: 0.38, radius: 96 });

const lampPoolTypes = new Map();

/** Splat type id of a lamp pool in `tint` (registered on first use). */
export function lampPoolType(tint) {
    let id = lampPoolTypes.get(tint);
    if (!id) {
        id = `lampPool:${tint}`;
        registerSplatType(id, { layer: "add", shape: "round", color: tint, intensity: LAMP_POOL.intensity, group: "lamp" });
        lampPoolTypes.set(tint, id);
    }
    return id;
}

/**
 * Lets the instance colour glow: emissive += instance colour * share (lamp bulbs and signs, whose emissive
 * tint differs per instance). Needs instanceColor on the mesh (setColorAt); returns the material.
 */
export function instanceEmissive(material, share) {
    const amount = Number(share).toFixed(4);
    material.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
#ifdef USE_COLOR
totalEmissiveRadiance += vColor.rgb * ${amount};
#endif`);
    };
    material.customProgramCacheKey = () => `street-heat-instance-emissive:${amount}`;
    return material;
}

const tmpPosition = new THREE.Vector3();
const tmpQuaternion = new THREE.Quaternion();
const tmpScale = new THREE.Vector3();
const tmpEuler = new THREE.Euler();
const tmpColor = new THREE.Color();

/**
 * World frame of a prop standing at (x, y, z), turned by `ry` around y. By default the prop stands on the surface
 * at (x, z) (world/heights.js): the parts are authored with their bottom at local y 0.
 */
export function propFrame(x, z, ry = 0, y = surfaceHeightAt(x, z)) {
    tmpEuler.set(0, ry, 0);
    return new THREE.Matrix4().compose(tmpPosition.set(x, y, z), tmpQuaternion.setFromEuler(tmpEuler), tmpScale.set(1, 1, 1));
}

/**
 * Matrix of a part inside a prop frame. `local`: {x, y, z, rx, ry, rz, sx, sy, sz} (all optional).
 * Without a frame the local values are world values.
 */
export function partMatrix(frame, local = {}) {
    tmpEuler.set(local.rx ?? 0, local.ry ?? 0, local.rz ?? 0);
    const matrix = new THREE.Matrix4().compose(
        tmpPosition.set(local.x ?? 0, local.y ?? 0, local.z ?? 0),
        tmpQuaternion.setFromEuler(tmpEuler),
        tmpScale.set(local.sx ?? 1, local.sy ?? 1, local.sz ?? 1),
    );
    return frame ? matrix.premultiply(frame) : matrix;
}

/**
 * Collects prop parts and builds them into instanced batches.
 *   definePart(key, {geometry, material, cast, receive, smallCaster, renderOrder, chunked})
 *   add(key, matrix, color?) -> handle {mesh, index} (filled in by build)
 *   build(scene) -> props (see createProps)
 */
export function createPropBuilder({ chunkSize = CHUNK_SIZE, chunkMin = PROP_CHUNK_MIN } = {}) {
    const parts = new Map();

    function definePart(key, { geometry, material, cast = false, receive = false, smallCaster = false, renderOrder = 0, chunked = true, roofObject = false }) {
        if (parts.has(key)) throw new Error(`props: part ${key} defined twice`);
        parts.set(key, { key, geometry, material, cast, receive, smallCaster, renderOrder, chunked, roofObject, instances: [] });
    }

    function add(key, matrix, color = null) {
        const part = parts.get(key);
        if (!part) throw new Error(`props: unknown part ${key}`);
        const handle = { part: key, mesh: null, index: -1 };
        part.instances.push({ matrix, color, handle });
        return handle;
    }

    function build(scene) {
        const group = new THREE.Group();
        group.name = "props";
        const batches = [];
        for (const part of parts.values()) {
            if (!part.instances.length) continue;
            for (const [cell, instances] of splitByChunk(part, chunkSize, chunkMin)) batches.push(createBatch(part, cell, instances, group));
        }
        group.matrixAutoUpdate = false;
        group.updateMatrix();
        scene.add(group);
        return createProps(group, batches);
    }

    return {
        definePart,
        add,
        build,
        /** Instances added per part so far (tests, stats). */
        count(key) {
            return parts.get(key)?.instances.length ?? 0;
        },
    };
}

function splitByChunk(part, chunkSize, chunkMin) {
    if (!part.chunked || part.instances.length < chunkMin) return [["all", part.instances]];
    const cells = new Map();
    for (const instance of part.instances) {
        const e = instance.matrix.elements;
        const cell = `${chunkIndex(e[12], chunkSize)},${chunkIndex(e[14], chunkSize)}`;
        if (!cells.has(cell)) cells.set(cell, []);
        cells.get(cell).push(instance);
    }
    return cells;
}

function createBatch(part, cell, instances, group) {
    const mesh = new THREE.InstancedMesh(part.geometry, part.material, instances.length);
    mesh.name = `props:${part.key}:${cell}`;
    instances.forEach((instance, index) => {
        mesh.setMatrixAt(index, instance.matrix);
        if (instance.color !== null) mesh.setColorAt(index, tmpColor.set(instance.color));
        instance.handle.mesh = mesh;
        instance.handle.index = index;
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.castShadow = part.cast;
    mesh.receiveShadow = part.receive;
    if (part.smallCaster) mesh.userData.smallCaster = true;
    else if (part.cast) mesh.userData.propCaster = true;
    mesh.renderOrder = part.renderOrder;
    // Culled per batch: the sphere covers every instance at its original (largest) size.
    mesh.frustumCulled = true;
    mesh.computeBoundingSphere();
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    mesh.userData.propPart = part.key;
    // Decorative roof objects: hidden on tiers without them (render.js applyTierToScene).
    if (part.roofObject) mesh.userData.roofObject = true;
    mesh.userData.baseMatrices = Float32Array.from(mesh.instanceMatrix.array);
    group.add(mesh);
    return mesh;
}

/**
 * The built props: {group, batches, hide(handles), show(handles), restoreAll(), isHidden(handle)}.
 * hide scales the instances to 0 around their position; show copies the original matrix back.
 */
export function createProps(group, batches) {
    function setHidden(handle, hidden) {
        const mesh = handle.mesh;
        if (!mesh) return;
        const e = mesh.instanceMatrix.array;
        const base = mesh.userData.baseMatrices;
        const o = handle.index * 16;
        // Scale 0: the rotation/scale columns go to 0, the translation stays (no degenerate w).
        for (let i = 0; i < 12; i += 1) e[o + i] = hidden ? 0 : base[o + i];
        mesh.instanceMatrix.needsUpdate = true;
    }

    return {
        group,
        batches,
        hide(handles) {
            for (let i = 0; i < handles.length; i += 1) setHidden(handles[i], true);
        },
        show(handles) {
            for (let i = 0; i < handles.length; i += 1) setHidden(handles[i], false);
        },
        /** Every instance back at its original matrix. */
        restoreAll() {
            for (const mesh of batches) {
                mesh.instanceMatrix.array.set(mesh.userData.baseMatrices);
                mesh.instanceMatrix.needsUpdate = true;
            }
        },
        /** Whether an instance is scaled to 0 (destroyed prop). */
        isHidden(handle) {
            const e = handle.mesh.instanceMatrix.array;
            const o = handle.index * 16;
            for (let i = 0; i < 11; i += 1) if (i !== 3 && i !== 7 && e[o + i] !== 0) return false;
            return true;
        },
    };
}
