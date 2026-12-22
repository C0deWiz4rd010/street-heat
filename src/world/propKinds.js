import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { markShared } from "../effects.js";
import { createMaterial } from "../vehicles.js";
import { addDecor, build } from "./buildContext.js";
import { surfaceHeightAt } from "./heights.js";
import { applyOcclusionFade } from "./occlusionShader.js";
import { instanceEmissive, lampPoolType, partMatrix, propFrame } from "./props.js";
import { createDockCrane, createPavilion } from "./structures.js";

/** Every prop type of the city: its shared instanced parts and its collision record (obstacle). */

// Emissive share of the instance colour for parts whose glow differs per instance (props.js instanceEmissive).
const BULB_GLOW = 0.82;

const SIGN_GLOW = 0.06;

/**
 * Every prop part as a shared geometry and material (GPU-R15: built once, marked shared). Thin parts are small
 * casters (no shadow on low and mobile, GPU-R10). Returns the handles updateVisuals animates.
 */
export function defineProps(materials) {
    const part = (key, geometry, material, options = {}) => {
        markShared(geometry, material);
        build.props.definePart(key, { geometry, material, ...options });
    };
    const white = (roughness, metalness) => createMaterial("#ffffff", { roughness, metalness });

    // Street lamps: pole and bulb; the light pool is a splat (lampPoolType).
    part("lampPole", new THREE.CylinderGeometry(0.08, 0.12, 4.5, 8), createMaterial("#10151c", { roughness: 0.45, metalness: 0.25 }), { cast: true, smallCaster: true });
    part("lampBulb", new THREE.SphereGeometry(0.28, 10, 8), instanceEmissive(white(0.38, 0.25), BULB_GLOW));

    // Destructible street props.
    part("kioskBase", new THREE.BoxGeometry(1.6, 0.72, 1.05), createMaterial("#26313a", { roughness: 0.64, metalness: 0.18 }), { cast: true });
    part("kioskTop", new THREE.BoxGeometry(1.76, 0.12, 1.18), materials.kioskAccent);
    part("signPost", new THREE.CylinderGeometry(0.08, 0.12, 2.9, 8), createMaterial("#151a21", { roughness: 0.5, metalness: 0.4 }), { cast: true, smallCaster: true });
    part("signBoard", new THREE.BoxGeometry(2.3, 1.0, 0.14), instanceEmissive(white(0.24, 0.22), SIGN_GLOW));
    part("dumpster", new THREE.BoxGeometry(2.2, 0.88, 1.35), createMaterial("#7b8790", { roughness: 0.72, metalness: 0.08 }), { cast: true });
    part("dumpsterLid", new THREE.BoxGeometry(2.32, 0.12, 1.45), createMaterial("#10151c", { roughness: 0.5, metalness: 0.28 }));
    part("crate", new THREE.BoxGeometry(1.15, 0.72, 1.15), createMaterial("#9a6d42", { roughness: 0.84, metalness: 0.04 }), { cast: true, receive: true });
    part("fencePost", new THREE.BoxGeometry(0.14, 1.2, 0.14), createMaterial("#3e454d", { roughness: 0.66, metalness: 0.16 }), { cast: true, smallCaster: true });
    // A unit-long rail along x, scaled to the fence length (turned for fences along z).
    part("fenceRail", new THREE.BoxGeometry(1, 0.09, 0.12), createMaterial("#9eb2bd", { roughness: 0.38, metalness: 0.24 }), { cast: true, smallCaster: true });
    part("beaconCone", new THREE.ConeGeometry(0.34, 0.82, 12), createMaterial("#ff9c45", { roughness: 0.48, metalness: 0.08 }), { cast: true, smallCaster: true });
    part("beaconBand", new THREE.CylinderGeometry(0.24, 0.3, 0.12, 12), white(0.3, 0.16));

    // Decor.
    // Roof props fade with their building (CAM-3), else they would float above a faded tower.
    // Roof objects (Phase 8): placeholder shapes, origin at the bottom. Phase 8b swaps in modelled geometry. Three
    // parts, each one batch over the whole map (3 draws, not on mobile).
    const roofMaterial = (color, metalness) => applyOcclusionFade(new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness }));
    part("roofVent", new THREE.CylinderGeometry(0.34, 0.42, 0.6, 7).translate(0, 0.3, 0), roofMaterial("#56616c", 0.5), { chunked: false, roofObject: true });
    part("roofTank", new THREE.CylinderGeometry(0.8, 0.8, 1.5, 8).translate(0, 0.75, 0), roofMaterial("#6d5646", 0.2), { chunked: false, roofObject: true });
    part("roofAc", new THREE.BoxGeometry(1.5, 0.65, 1.0).translate(0, 0.325, 0), roofMaterial("#7d8791", 0.35), { chunked: false, roofObject: true });
    part("antenna", new THREE.CylinderGeometry(0.05, 0.08, 1, 6), applyOcclusionFade(new THREE.MeshStandardMaterial({ color: "#2a323a", roughness: 0.5, metalness: 0.6 })), { cast: true, smallCaster: true });
    const beaconGeometry = new THREE.SphereGeometry(0.22, 8, 6);
    const beaconMaterials = [new THREE.MeshBasicMaterial({ color: "#ff2a2a" }), new THREE.MeshBasicMaterial({ color: "#ff2a2a" })];
    beaconMaterials.forEach((material) => applyOcclusionFade(material));
    part("beaconA", beaconGeometry, beaconMaterials[0]);
    part("beaconB", beaconGeometry, beaconMaterials[1]);
    part("trunk", new THREE.CylinderGeometry(0.2, 0.32, 2.2, 8), new THREE.MeshStandardMaterial({ color: "#77583a", roughness: 0.8 }), { cast: true, smallCaster: true });
    const crownMaterial = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.78 });
    part("crownSphere", new THREE.SphereGeometry(1.7, 12, 10), crownMaterial, { cast: true, receive: true });
    part("crownCone", new THREE.ConeGeometry(1.4, 3.6, 10), crownMaterial, { cast: true, receive: true });
    part("bollard", new THREE.CylinderGeometry(0.18, 0.22, 0.8, 8), new THREE.MeshStandardMaterial({ color: "#c9a23a", roughness: 0.5, metalness: 0.4 }), { cast: true, smallCaster: true });
    const benchGeometry = mergeGeometries([
        new THREE.BoxGeometry(1.6, 0.12, 0.5).translate(0, 0.28, 0),
        new THREE.BoxGeometry(1.6, 0.5, 0.1).translate(0, 0.6, -0.24),
        new THREE.BoxGeometry(0.1, 0.3, 0.45).translate(-0.7, 0.1, 0),
        new THREE.BoxGeometry(0.1, 0.3, 0.45).translate(0.7, 0.1, 0),
    ]);
    part("bench", benchGeometry, new THREE.MeshStandardMaterial({ color: "#8a6a44", roughness: 0.8 }), { cast: true, smallCaster: true });
    const puddleMaterial = new THREE.MeshStandardMaterial({
        color: "#0a0f16",
        roughness: 0.04,
        metalness: 0.3,
        transparent: true,
        opacity: 0,
        depthWrite: false,
    });
    puddleMaterial.visible = false;
    part("puddle", new THREE.CircleGeometry(1, 16).rotateX(-Math.PI / 2), puddleMaterial, { receive: true, renderOrder: 2 });
    return { beaconMaterials, puddleMaterial };
}

/** Collision record (obstacle) and instanced parts of a generated prop. */
export function createProp(record, materials) {
    const { x, z } = record;
    switch (record.type) {
        case "lamp":
            return createLamp(x, z, record.tint);
        case "kiosk":
        case "sign":
        case "dumpster":
            return createStreetProp(record);
        case "crate":
            return createCrateStackProp(x, z, record.levels, CRATE_INFO, record.yaw);
        case "harborCrate":
            return createHarborCrateProp(x, z, record.levels, record.yaw);
        case "beacon":
            return createConstructionBeacon(x, z, record.variant);
        case "fence":
            return createFenceSegment(x, z, record.axis, record.sections);
        case "bench":
            // The bench legs reach 0.05 m below the part origin: it stands on the surface.
            addDecor("bench", { x, y: surfaceHeightAt(x, z) + 0.05, z, ry: record.yaw });
            return { x, z, radius: 0.9, type: "bench", label: "Bank", reward: 0, color: "#8a6a44" };
        case "tree":
            addTree(record);
            return { x, z, radius: 1.8, type: "tree" };
        case "tank": {
            const tank = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 3.6, 18), createMaterial("#8b939a", { roughness: 0.4, metalness: 0.55 }));
            tank.position.set(x, 1.9, z);
            tank.castShadow = true;
            build.mesh.addObject(tank);
            return { x, z, radius: 1.7, type: "tank", label: "Tank", reward: 0, color: "#8b939a" };
        }
        case "pavilion":
            build.mesh.addObject(createPavilion(x, z));
            return { x, z, radius: 2.3, type: "pavilion", label: "Pavillon", reward: 0, color: "#d7cfb8" };
        case "crane":
            build.mesh.addObject(createDockCrane(x, z, materials.crane));
            return { x, z, radius: 1.45, type: "crane", label: "Kran", reward: 0, color: "#d29549" };
        case "smokestack":
            // The chimney's base platform (5.5 m) is solid; the mesh comes with the landmark record.
            return { x, z, radius: 3, type: "smokestack", label: "Schlot", reward: 0, color: "#38322e" };
        default:
            return null;
    }
}

function addTree({ x, z, cone, scale, hue }) {
    const color = new THREE.Color().setHSL(hue, 0.45, 0.22 + build.random() * 0.1);
    // The trunk (2.2 m, scaled) stands on the surface it grows from; the crown follows it.
    const ground = surfaceHeightAt(x, z);
    addDecor("trunk", { x, y: ground + 1.1 * scale, z, sy: scale });
    if (cone) {
        addDecor("crownCone", { x, y: ground + 1.6 + 2.4 * scale, z, sx: scale, sy: scale, sz: scale }, color);
    } else {
        addDecor("crownSphere", { x, y: ground + 2.7 * scale, z, sx: scale, sy: scale * 0.76, sz: scale }, color);
    }
}

/** Obstacle record of a destructible prop at (x, z) made of the instanced parts behind `instances`. */
function destructibleProp(x, z, instances, info) {
    return { x, z, ...info, destructible: true, instances };
}

function createStreetProp({ type, x, z, yaw, color: signColor }) {
    if (type === "kiosk") {
        const frame = propFrame(x, z, yaw);
        return destructibleProp(x, z, [
            build.props.add("kioskBase", partMatrix(frame, { y: 0.38 })),
            build.props.add("kioskTop", partMatrix(frame, { y: 0.82 })),
        ], {
            radius: 1.15,
            type: "kiosk",
            label: "Kiosk",
            reward: 90,
            color: "#63c8ff",
            minImpact: 8.5,
            hitDamageScale: 0.42,
            speedDamping: 0.42,
            particleCount: 16,
        });
    }
    if (type === "sign") {
        const color = signColor ?? "#ffc64d";
        // The board turns on its post (drawn before the prop's own turn, as before).
        const boardYaw = build.random() * Math.PI;
        const frame = propFrame(x, z, yaw);
        return destructibleProp(x, z, [
            build.props.add("signPost", partMatrix(frame, { y: 1.45 })),
            build.props.add("signBoard", partMatrix(frame, { y: 2.6, ry: boardYaw }), color),
        ], {
            radius: 0.95,
            type: "sign",
            label: "Werbeschild",
            reward: 70,
            color,
            minImpact: 5.4,
            hitDamageScale: 0.18,
            speedDamping: 0.7,
            particleCount: 12,
        });
    }
    const frame = propFrame(x, z, yaw);
    return destructibleProp(x, z, [
        build.props.add("dumpster", partMatrix(frame, { y: 0.45 })),
        build.props.add("dumpsterLid", partMatrix(frame, { y: 0.94 })),
    ], {
        radius: 1.55,
        type: "dumpster",
        label: "Müllcontainer",
        reward: 80,
        color: "#7b8790",
        minImpact: 10.2,
        hitDamageScale: 0.74,
        speedDamping: 0.24,
        particleCount: 20,
        shake: 0.65,
    });
}

const CRATE_INFO = Object.freeze({
    radius: 1.05,
    type: "crate",
    label: "Kistenstapel",
    reward: 65,
    color: "#d9a06a",
    minImpact: 4.8,
    hitDamageScale: 0.1,
    speedDamping: 0.76,
    particleCount: 18,
});

/** A crate stack: `levels` crates, every other one shifted, turned by `yaw`. */
function createCrateStackProp(x, z, levels = 2, info = CRATE_INFO, yaw = 0) {
    const frame = propFrame(x, z, yaw);
    const instances = [];
    for (let level = 0; level < levels; level += 1) {
        instances.push(build.props.add("crate", partMatrix(frame, { x: (level % 2) * 0.18, y: 0.36 + level * 0.74, z: level % 2 ? -0.14 : 0.14 })));
    }
    return destructibleProp(x, z, instances, info);
}

function createHarborCrateProp(x, z, levels, yaw) {
    return createCrateStackProp(x, z, levels, {
        ...CRATE_INFO,
        type: "harborCrate",
        label: "Hafenkiste",
        reward: 78,
        color: "#8bc7df",
        minImpact: 5.6,
        hitDamageScale: 0.14,
        speedDamping: 0.68,
        particleCount: 20,
        shake: 0.3,
    }, yaw);
}

/** A fence of `sections` posts along `axis` with two rails. */
function createFenceSegment(x, z, axis = "x", sections = 4) {
    const spacing = 1.15;
    const total = (sections - 1) * spacing;
    const frame = propFrame(x, z, axis === "x" ? 0 : Math.PI / 2);
    const instances = [];
    // Along the frame's local x (turned onto z for a fence along z).
    for (let index = 0; index < sections; index += 1) {
        instances.push(build.props.add("fencePost", partMatrix(frame, { x: index * spacing - total / 2, y: 0.6 })));
    }
    for (const height of [0.48, 0.84]) {
        instances.push(build.props.add("fenceRail", partMatrix(frame, { y: height, sx: total + 0.35 })));
    }
    return destructibleProp(x, z, instances, {
        radius: Math.max(0.8, total / 2 + 0.3),
        type: "fence",
        label: "Zaun",
        reward: 58,
        color: "#c2d2da",
        minImpact: 6.2,
        hitDamageScale: 0.2,
        speedDamping: 0.62,
        particleCount: 16,
    });
}

function createConstructionBeacon(x, z, variant) {
    const frame = propFrame(x, z);
    return destructibleProp(x, z, [
        build.props.add("beaconCone", partMatrix(frame, { y: 0.41 })),
        build.props.add("beaconBand", partMatrix(frame, { y: 0.45 }), variant % 2 ? "#f7fbff" : "#10151c"),
    ], {
        radius: 0.48,
        type: "constructionBeacon",
        label: "Baustellenbake",
        reward: 32,
        color: "#ffb25c",
        minImpact: 2.8,
        hitDamageScale: 0.04,
        speedDamping: 0.9,
        particleCount: 10,
    });
}

/** A street lamp: instanced pole and bulb; its ground light is a splat of the tint's lamp pool type. */
function createLamp(x, z, tint = "#ffc64d") {
    const frame = propFrame(x, z);
    return {
        x,
        z,
        radius: 0.75,
        type: "lamp",
        label: "Laterne",
        reward: 45,
        color: tint,
        destructible: true,
        minImpact: 6.8,
        hitDamageScale: 0.34,
        speedDamping: 0.58,
        particleCount: 18,
        shake: 0.48,
        instances: [
            build.props.add("lampPole", partMatrix(frame, { y: 2.25 })),
            build.props.add("lampBulb", partMatrix(frame, { y: 4.55 }), tint),
        ],
        // Light pool on the ground instead of a PointLight (hundreds of real lights would make every shader loop over all).
        poolType: lampPoolType(tint),
    };
}
