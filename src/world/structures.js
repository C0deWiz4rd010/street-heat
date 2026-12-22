import * as THREE from "three";
import { createMaterial } from "../vehicles.js";
import { markReflective } from "../render/materials.js";
import { build } from "./buildContext.js";
import { OVERLAYS } from "./heights.js";
import { applyOcclusionFade } from "./occlusionShader.js";

/** One-off objects: container stacks, pavilion, crane, pipes, POI markers, scanner rings and landmarks. */

// Container: 2.3 x 1.1 x 1.18 m, columns 2.45 m and rows 1.35 m apart, levels 1.12 m.
const CONTAINER = Object.freeze({ length: 2.3, height: 1.1, width: 1.18, colStep: 2.45, rowStep: 1.35, levelStep: 1.12 });

/**
 * A generated stack of rows x cols containers (levels per cell), turned by `yaw`. Returns the mesh for the city
 * mesh and its oriented box at the visible edge (hw along the columns, hd along the rows).
 */
export function createContainerStack({ x, z, yaw, rows, cols, levels }, materials) {
    const group = new THREE.Group();
    const palettes = [materials.containerBlue, materials.containerRed, materials.containerGreen];
    let topLevels = 0;
    for (let row = 0; row < rows; row += 1) {
        for (let col = 0; col < cols; col += 1) {
            const levelCount = levels[row * cols + col] ?? 1;
            topLevels = Math.max(topLevels, levelCount);
            for (let level = 0; level < levelCount; level += 1) {
                const mesh = new THREE.Mesh(
                    new THREE.BoxGeometry(CONTAINER.length, CONTAINER.height, CONTAINER.width),
                    palettes[(row + col + level) % palettes.length]
                );
                mesh.position.set((col - (cols - 1) / 2) * CONTAINER.colStep, 0.56 + level * CONTAINER.levelStep, (row - (rows - 1) / 2) * CONTAINER.rowStep);
                mesh.castShadow = true;
                mesh.receiveShadow = true;
                group.add(mesh);
            }
        }
    }
    group.position.set(x, 0, z);
    group.rotation.y = yaw;
    const box = {
        x,
        z,
        yaw,
        hw: ((cols - 1) * CONTAINER.colStep + CONTAINER.length) / 2,
        hd: ((rows - 1) * CONTAINER.rowStep + CONTAINER.width) / 2,
        h: 0.56 + (topLevels - 1) * CONTAINER.levelStep + CONTAINER.height / 2,
    };
    return { mesh: group, box };
}

export function createPavilion(x, z) {
    const group = new THREE.Group();
    const roof = new THREE.Mesh(new THREE.ConeGeometry(2.35, 1.1, 8), createMaterial("#7f5f3c", { roughness: 0.72, metalness: 0.08 }));
    roof.position.y = 2.6;
    roof.castShadow = true;
    group.add(roof);

    const deck = new THREE.Mesh(new THREE.CylinderGeometry(2, 2, 0.22, 20), createMaterial("#d9cfb0", { roughness: 0.82, metalness: 0.04 }));
    deck.position.y = 0.18;
    deck.receiveShadow = true;
    group.add(deck);

    for (const angle of [0, Math.PI / 2, Math.PI, Math.PI * 1.5]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 2.2, 8), createMaterial("#ece4cf", { roughness: 0.46, metalness: 0.06 }));
        post.position.set(Math.cos(angle) * 1.55, 1.15, Math.sin(angle) * 1.55);
        // Thin posts cast no shadow: merged into the city mesh they could not be switched per tier (GPU-R10).
        group.add(post);
    }

    group.position.set(x, 0, z);
    return group;
}

export function createDockCrane(x, z, material) {
    const group = new THREE.Group();
    const tower = new THREE.Mesh(new THREE.BoxGeometry(0.9, 7.8, 0.9), material);
    tower.position.y = 3.9;
    tower.castShadow = true;
    group.add(tower);

    const arm = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.48, 0.48), material);
    arm.position.set(2.3, 7.1, 0);
    arm.castShadow = true;
    group.add(arm);

    const hook = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.4, 0.12), createMaterial("#f7fbff", { roughness: 0.16, metalness: 0.62 }));
    hook.position.set(4.7, 5.7, 0);
    group.add(hook);
    group.position.set(x, 0, z);
    return group;
}

/** A pipe run (decor) along x or z at height y. */
export function addPipe(pipe) {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, pipe.length, 8), createMaterial("#b8692f", { roughness: 0.5, metalness: 0.5 }));
    if (pipe.axis === "x") mesh.rotation.z = Math.PI / 2;
    else mesh.rotation.x = Math.PI / 2;
    mesh.position.set(pipe.x, pipe.y, pipe.z);
    build.mesh.addObject(mesh);
}

export function createPoiMarker(poi) {
    const group = new THREE.Group();
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(3.3, 3.3, 0.18, 28), createMaterial(poi.color, {
        roughness: 0.32,
        metalness: 0.36,
        emissive: poi.color,
        emissiveIntensity: 0.28,
    }));
    pad.receiveShadow = true;
    group.add(pad);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(4.1, 0.13, 10, 32), createMaterial("#f7fbff", {
        roughness: 0.18,
        metalness: 0.7,
        emissive: poi.color,
        emissiveIntensity: 0.25,
    }));
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.2;
    group.add(ring);
    const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 5.6, 10), createMaterial("#f7fbff", {
        emissive: poi.color,
        emissiveIntensity: 0.7,
    }));
    beacon.position.y = 2.9;
    group.add(beacon);
    group.position.set(poi.x, 0.12, poi.z);
    group.userData.poi = poi;
    return group;
}

/** Scanner rings on the generated crossings (Neon Core, Foundry, Docks). */
export function createScannerZones(scene, scannerZones, definitions) {
    for (const zone of definitions) {
        const ring = new THREE.Mesh(
            new THREE.TorusGeometry(zone.radius, 0.2, 12, 42),
            createMaterial(zone.color, {
                roughness: 0.18,
                metalness: 0.56,
                emissive: zone.color,
                emissiveIntensity: 0.24,
                transparent: true,
                opacity: 0.42,
            })
        );
        ring.rotation.x = Math.PI / 2;
        ring.position.set(zone.x, 0.18, zone.z);
        scene.add(ring);

        const core = new THREE.Mesh(
            new THREE.CylinderGeometry(zone.radius * 0.78, zone.radius * 0.78, 0.04, 28),
            createMaterial(zone.color, {
                roughness: 0.92,
                metalness: 0.04,
                transparent: true,
                opacity: 0.08,
            })
        );
        // The (transparent) core covers road, blocks and sidewalks: its top sits just above the sidewalk layer.
        core.position.set(zone.x, OVERLAYS.scannerCore.top - 0.02, zone.z);
        scene.add(core);

        // coreLevel 0..1: the core only glows while the player is near (game/scanner.js fades it, GPU-R8).
        scannerZones.push({ ...zone, ring, core, pulse: build.random() * Math.PI * 2, coreLevel: 0 });
    }
}

export function createLandmarkTower(x, z) {
    const group = new THREE.Group();

    // Wide base section
    const base = new THREE.Mesh(
        new THREE.BoxGeometry(9.5, 18, 9.5),
        new THREE.MeshStandardMaterial({ color: "#1a2438", roughness: 0.32, metalness: 0.55 })
    );
    base.position.y = 9;
    base.castShadow = true;
    base.receiveShadow = true;
    group.add(base);

    // Mid section with glass
    const mid = new THREE.Mesh(
        new THREE.BoxGeometry(7, 16, 7),
        new THREE.MeshStandardMaterial({ color: "#1e3558", roughness: 0.22, metalness: 0.65 })
    );
    mid.position.y = 26;
    mid.castShadow = true;
    group.add(mid);

    // Glass facade accents: one shared material, merged into its own chunk mesh.
    const glassMaterial = markReflective(new THREE.MeshStandardMaterial({ color: "#63c8ff", roughness: 0.08, metalness: 0.72, emissive: "#1a4d6e", emissiveIntensity: 0.3, transparent: true, opacity: 0.72 }));
    glassMaterial.name = "city:landmarkGlass";
    glassMaterial.userData.cityMerge = "self";
    applyOcclusionFade(glassMaterial);
    for (const side of [-1, 1]) {
        const glass = new THREE.Mesh(new THREE.BoxGeometry(5.6, 14, 0.1), glassMaterial);
        glass.position.set(0, 26, side * 3.55);
        group.add(glass);
        const glassX = glass.clone();
        glassX.position.set(side * 3.55, 26, 0);
        glassX.rotation.y = Math.PI / 2;
        group.add(glassX);
    }

    // Narrow upper tower
    const top = new THREE.Mesh(
        new THREE.BoxGeometry(4, 14, 4),
        new THREE.MeshStandardMaterial({ color: "#10192e", roughness: 0.18, metalness: 0.72 })
    );
    top.position.y = 41;
    top.castShadow = true;
    group.add(top);

    // Neon crown — red emissive ring
    const crownMat = createMaterial("#ff3055", { emissive: "#ff3055", emissiveIntensity: 1.2, roughness: 0.14, metalness: 0.4 });
    const crown = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.6, 5.2), crownMat);
    crown.position.y = 48.5;
    group.add(crown);

    // Spire
    const spire = new THREE.Mesh(
        new THREE.CylinderGeometry(0.15, 0.5, 7, 8),
        createMaterial("#e0e8f0", { roughness: 0.24, metalness: 0.68 })
    );
    spire.position.y = 52.5;
    spire.castShadow = true;
    group.add(spire);

    group.position.set(x, 0, z);
    return group;
}

export function createSmokestack(x, z) {
    const group = new THREE.Group();

    // Chimney body
    const chimney = new THREE.Mesh(
        new THREE.CylinderGeometry(1.05, 1.55, 26, 14),
        createMaterial("#2a2522", { roughness: 0.82, metalness: 0.12 })
    );
    chimney.position.y = 13;
    chimney.castShadow = true;
    group.add(chimney);

    // Red warning band
    const band = new THREE.Mesh(
        new THREE.CylinderGeometry(1.12, 1.12, 0.6, 14),
        createMaterial("#c23030", { roughness: 0.42, metalness: 0.18 })
    );
    band.position.y = 23.5;
    group.add(band);

    // Base platform
    const basePlatform = new THREE.Mesh(
        new THREE.BoxGeometry(5.5, 1.8, 5.5),
        createMaterial("#38322e", { roughness: 0.78, metalness: 0.14 })
    );
    basePlatform.position.y = 0.9;
    basePlatform.castShadow = true;
    group.add(basePlatform);

    group.position.set(x, 0, z);
    return group;
}

export function createShip(x, z) {
    const group = new THREE.Group();
    const hull = new THREE.Mesh(new THREE.BoxGeometry(4, 2.4, 24), createMaterial("#7a2b2b", { roughness: 0.6, metalness: 0.3 }));
    hull.position.y = 0.6;
    hull.castShadow = true;
    group.add(hull);
    const deck = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.2, 22), createMaterial("#3a3f45", { roughness: 0.8 }));
    deck.position.y = 1.9;
    group.add(deck);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(3, 3, 4), createMaterial("#e6ebef", { roughness: 0.5 }));
    cabin.position.set(0, 3.5, 8);
    cabin.castShadow = true;
    group.add(cabin);
    const funnel = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.7, 2.2, 10), createMaterial("#d9a43a", { roughness: 0.5 }));
    funnel.position.set(0, 5.6, 8.6);
    group.add(funnel);
    group.position.set(x, 0, z);
    return group;
}
