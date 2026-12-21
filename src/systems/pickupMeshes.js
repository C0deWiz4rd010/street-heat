import * as THREE from "three";
import { markShared } from "../effects.js";
import { createMaterial } from "../vehicles.js";
import { markSmallCaster } from "../render/quality.js";

/** Instances per pickup type: more than the live maximum (CONFIG.pickups.maxCount + mission and event bursts). */
export const PICKUP_CAPACITY = 32;

const dummy = new THREE.Object3D();

/**
 * Pickups as one InstancedMesh per type (GPU-R15, PERF-R13): materials and meshes are built once; spawning and
 * collecting only change the pickup list. sync(pickups) writes every live pickup's pose (x, y, z, rx, ry) into
 * its type's batch once per frame, allocation-free. The batches are small casters (tier switch in render.js).
 */
export function createPickupMeshes(scene, { types, geometry, quality = null, capacity = PICKUP_CAPACITY }) {
    const batches = [];
    const byType = {};
    for (const type of Object.keys(types)) {
        const info = types[type];
        const material = createMaterial(info.color, {
            roughness: 0.14,
            metalness: 0.78,
            emissive: info.color,
            emissiveIntensity: 0.55,
        });
        material.name = `pickup:${type}`;
        markShared(material);
        const mesh = new THREE.InstancedMesh(geometry, material, capacity);
        mesh.name = `pickups:${type}`;
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.count = 0;
        mesh.visible = false;
        // The instances move and spread over the whole map: no bounding sphere to cull against.
        mesh.frustumCulled = false;
        markSmallCaster(mesh, quality);
        scene.add(mesh);
        batches.push(mesh);
        byType[type] = mesh;
    }

    /** Writes the pose of every pickup into its type's batch; a type beyond its capacity drops the rest. */
    function sync(pickups) {
        for (let i = 0; i < batches.length; i += 1) batches[i].count = 0;
        for (let i = 0; i < pickups.length; i += 1) {
            const pickup = pickups[i];
            const mesh = byType[pickup.type];
            if (!mesh || mesh.count >= capacity) continue;
            dummy.position.set(pickup.x, pickup.y, pickup.z);
            dummy.rotation.set(pickup.rx, pickup.ry, 0);
            dummy.updateMatrix();
            mesh.setMatrixAt(mesh.count, dummy.matrix);
            mesh.count += 1;
        }
        for (let i = 0; i < batches.length; i += 1) {
            const mesh = batches[i];
            mesh.visible = mesh.count > 0;
            if (mesh.visible) mesh.instanceMatrix.needsUpdate = true;
        }
    }

    return { batches, byType, sync };
}
