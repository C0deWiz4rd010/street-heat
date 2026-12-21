import * as THREE from "three";
import { markShared } from "../effects.js";
import { createMaterial } from "../vehicles.js";

/** Scene with background and fog, plus the gameplay camera. Shared by main.js and the headless test runtime. */
export function createSceneAndCamera(aspect = 16 / 9) {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#111720");
    scene.fog = new THREE.Fog("#111720", 48, 130);
    const camera = new THREE.PerspectiveCamera(56, aspect, 0.3, 260);
    camera.position.set(0, 26, 10);
    return { scene, camera };
}

/** Hemisphere fill, shadow-casting sun and the cyan night glow that follows the player. */
export function createLights(scene) {
    const ambient = new THREE.HemisphereLight("#cfd8ff", "#29323f", 1.25);
    scene.add(ambient);

    const sun = new THREE.DirectionalLight("#fff7df", 4.8);
    sun.position.set(45, 58, -32);
    sun.castShadow = true;
    sun.shadow.bias = -0.00035;
    scene.add(sun);

    const nightGlow = new THREE.PointLight("#63c8ff", 0.9, 120);
    nightGlow.position.set(0, 22, 0);
    scene.add(nightGlow);
    return { ambient, sun, nightGlow };
}

/** Materials and geometry shared by the world and every car; marked so dispose passes skip them. */
export function createSharedMaterials() {
    const sharedMaterials = {
        asphalt: new THREE.MeshStandardMaterial({ color: "#30343a", roughness: 0.92, metalness: 0.03 }),
        sidewalk: new THREE.MeshStandardMaterial({ color: "#aaa89f", roughness: 0.72, metalness: 0.02 }),
        line: new THREE.MeshStandardMaterial({ color: "#eee9da", roughness: 0.5 }),
        grass: new THREE.MeshStandardMaterial({ color: "#2c5538", roughness: 0.84 }),
        tire: new THREE.MeshStandardMaterial({ color: "#08090a", roughness: 0.9 }),
        glass: new THREE.MeshStandardMaterial({
            color: "#a9d9ff",
            roughness: 0.08,
            metalness: 0.55,
            transparent: true,
            opacity: 0.72,
        }),
        wheelGeometry: new THREE.CylinderGeometry(0.42, 0.42, 0.34, 14),
        dark: createMaterial("#10151c", { roughness: 0.45, metalness: 0.25 }),
    };
    markShared(...Object.values(sharedMaterials));
    return sharedMaterials;
}
