import { GLASS_COLOR } from "../data/vehicles.js";
import * as THREE from "three";
import { markShared } from "../effects.js";
import { createMaterial } from "../vehicles.js";
import { markReflective } from "../render/materials.js";

/** Scene with background and fog, plus the gameplay camera. Shared by main.js and the headless test runtime. */
export function createSceneAndCamera(aspect = 16 / 9) {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#111720");
    scene.fog = new THREE.Fog("#111720", 48, 130);
    const camera = new THREE.PerspectiveCamera(56, aspect, 0.3, 260);
    camera.position.set(0, 26, 10);
    return { scene, camera };
}

/**
 * The fixed light set (GPU-R3): hemisphere fill and the shadow-casting moon. The player's headlight spot
 * (desktop tiers) is the third and last real light; everything else glows through emissive materials,
 * bloom and splats. Intensities are the permanent-night values (weather.js keeps them up to date).
 */
export function createLights(scene) {
    const ambient = new THREE.HemisphereLight("#cfd8ff", "#29323f", 0.8);
    scene.add(ambient);

    const sun = new THREE.DirectionalLight("#fff7df", 0.55);
    sun.position.set(45, 58, -32);
    sun.castShadow = true;
    sun.shadow.bias = -0.00035;
    scene.add(sun);
    return { ambient, sun };
}

/** Materials and geometry shared by the world and every car; marked so dispose passes skip them. */
export function createSharedMaterials() {
    const sharedMaterials = {
        asphalt: new THREE.MeshStandardMaterial({ color: "#30343a", roughness: 0.92, metalness: 0.03 }),
        sidewalk: new THREE.MeshStandardMaterial({ color: "#aaa89f", roughness: 0.72, metalness: 0.02 }),
        line: new THREE.MeshStandardMaterial({ color: "#eee9da", roughness: 0.5 }),
        grass: new THREE.MeshStandardMaterial({ color: "#2c5538", roughness: 0.84 }),
        // Vertex colours: the baked shading of the model tyres (box wheels are white).
        tire: new THREE.MeshStandardMaterial({ color: "#08090a", roughness: 0.9, vertexColors: true }),
        glass: markReflective(new THREE.MeshStandardMaterial({
            color: GLASS_COLOR,
            roughness: 0.08,
            metalness: 0.55,
            transparent: true,
            opacity: 0.72,
        })),
        wheelGeometry: new THREE.CylinderGeometry(0.42, 0.42, 0.34, 14),
        dark: createMaterial("#10151c", { roughness: 0.45, metalness: 0.25 }),
    };
    markShared(...Object.values(sharedMaterials));
    return sharedMaterials;
}
