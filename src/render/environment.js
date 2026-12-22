/**
 * The scene the reflection environment is baked from (Phase 8): a dark box with neon tubes, lamp panels and a
 * cool sky panel. Unlit materials only, so what PMREM sees is exactly these colours (HDR, linear).
 */
import * as THREE from "three";

// [colour, intensity, position, size]; the camera looks down at 62°, so the upper half matters most.
const PANELS = [
    ["#cfe0ff", 2.2, [0, 9.8, 0], [15, 0.2, 15]],
    ["#ff3fa4", 9, [-9.8, 3.5, -2], [0.2, 1.4, 12]],
    ["#2ff3ff", 8, [9.8, 4.5, 2], [0.2, 1.4, 12]],
    ["#ffb45e", 7, [-3, 2, 9.8], [5, 2.2, 0.2]],
    ["#8a5cff", 8, [3, 5, -9.8], [8, 1.2, 0.2]],
    ["#ffe2b0", 10, [6, 9.8, -6], [2.2, 0.2, 2.2]],
    ["#2ff3ff", 5, [-6, 9.8, 6], [2.2, 0.2, 2.2]],
];
const WALL = { color: "#8c93c4", intensity: 2.6 };

export const ENVIRONMENT_BOX_SIZE = 20;

function glow(color, intensity, side = THREE.FrontSide) {
    return new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity), side });
}

/** Returns { scene, dispose() }. */
export function createNeonBoxScene() {
    const scene = new THREE.Scene();
    const geometry = new THREE.BoxGeometry();
    const materials = [];
    const add = (material, position, size) => {
        materials.push(material);
        const mesh = new THREE.Mesh(geometry, material);
        mesh.position.set(...position);
        mesh.scale.set(...size);
        scene.add(mesh);
    };
    add(glow(WALL.color, WALL.intensity, THREE.BackSide), [0, 0, 0], [ENVIRONMENT_BOX_SIZE, ENVIRONMENT_BOX_SIZE, ENVIRONMENT_BOX_SIZE]);
    for (const [color, intensity, position, size] of PANELS) add(glow(color, intensity), position, size);
    scene.updateMatrixWorld(true);
    return {
        scene,
        dispose() {
            geometry.dispose();
            for (const material of materials) material.dispose();
        },
    };
}
