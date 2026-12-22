import * as THREE from "three";
import { createMaterial } from "../vehicles.js";
import { mulberry32 } from "../core/rng.js";
import { markReflective } from "../render/materials.js";
import { enableVertexSurface } from "./cityMesh.js";
import { applyOcclusionFade } from "./occlusionShader.js";

/** Materials and canvas textures of the city. */

/** The shared bucket materials of the merged city: textures are applied once, colour comes per vertex. */
export function createCityBuckets(sharedMaterials) {
    const asphalt = sharedMaterials.asphalt;
    asphalt.map = createAsphaltTexture();
    asphalt.needsUpdate = true;
    const facade = new THREE.MeshStandardMaterial({ name: "city:facade", vertexColors: true, map: getFacadeTexture(), roughness: 0.55, metalness: 0.12 });
    const roof = new THREE.MeshStandardMaterial({ name: "city:roof", vertexColors: true, map: getRoofTexture(), roughness: 0.45, metalness: 0.25 });
    // Buildings (and landmarks) are spread over flat, solid, facade and roof: those fade when they hide the car
    // (CAM-3). The ground in "flat" lies below the fade's keep height; asphalt never fades.
    const flat = applyOcclusionFade(enableVertexSurface(new THREE.MeshStandardMaterial({ name: "city:flat" })));
    const solid = applyOcclusionFade(enableVertexSurface(new THREE.MeshStandardMaterial({ name: "city:solid" })));
    applyOcclusionFade(facade);
    applyOcclusionFade(roof);
    return {
        flat: { material: flat, cast: false, receive: true },
        solid: { material: solid, cast: true, receive: true },
        asphalt: { material: asphalt, cast: false, receive: true },
        facade: { material: facade, cast: true, receive: true },
        // The body already casts the building's shadow; the thin roof slab would only add shadow work (GPU-R10).
        roof: { material: roof, cast: false, receive: true },
    };
}

function canvasTexture(size, draw) {
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    draw(canvas.getContext("2d"), size);
    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    return texture;
}

let facadeTexture = null;
let roofTexture = null;

function getFacadeTexture() {
    if (!facadeTexture) {
        facadeTexture = canvasTexture(128, (ctx, size) => {
            const rng = mulberry32(21);
            ctx.fillStyle = "#e6e6e6";
            ctx.fillRect(0, 0, size, size);
            for (let i = 0; i < 400; i += 1) {
                const v = 205 + Math.floor(rng() * 40);
                ctx.fillStyle = `rgb(${v},${v},${v})`;
                ctx.fillRect(rng() * size, rng() * size, 2, 2);
            }
            ctx.strokeStyle = "rgba(0,0,0,0.28)";
            ctx.lineWidth = 2;
            ctx.strokeRect(1, 1, size - 2, size - 2);
            ctx.beginPath();
            ctx.moveTo(0, size / 2);
            ctx.lineTo(size, size / 2);
            ctx.moveTo(size / 2, 0);
            ctx.lineTo(size / 2, size);
            ctx.stroke();
        });
    }
    return facadeTexture;
}

function getRoofTexture() {
    if (!roofTexture) {
        roofTexture = canvasTexture(128, (ctx, size) => {
            const rng = mulberry32(33);
            ctx.fillStyle = "#c9c9c9";
            ctx.fillRect(0, 0, size, size);
            ctx.strokeStyle = "rgba(0,0,0,0.5)";
            ctx.lineWidth = 6;
            ctx.strokeRect(3, 3, size - 6, size - 6);
            for (let i = 0; i < 5; i += 1) {
                const x = 14 + rng() * (size - 44);
                const y = 14 + rng() * (size - 44);
                ctx.fillStyle = "#8d8d8d";
                ctx.fillRect(x, y, 18 + rng() * 10, 14 + rng() * 8);
                ctx.strokeStyle = "rgba(0,0,0,0.45)";
                ctx.lineWidth = 2;
                ctx.strokeRect(x, y, 20, 14);
            }
        });
    }
    return roofTexture;
}

function createAsphaltTexture() {
    return canvasTexture(256, (ctx, size) => {
        const rng = mulberry32(5);
        ctx.fillStyle = "#d4d4d4";
        ctx.fillRect(0, 0, size, size);
        for (let i = 0; i < 2600; i += 1) {
            const v = 150 + Math.floor(rng() * 90);
            ctx.fillStyle = `rgba(${v},${v},${v},0.7)`;
            ctx.fillRect(rng() * size, rng() * size, 1 + rng() * 2, 1 + rng() * 2);
        }
        ctx.strokeStyle = "rgba(40,40,40,0.5)";
        ctx.lineWidth = 1.2;
        for (let i = 0; i < 6; i += 1) {
            let x = rng() * size;
            let y = rng() * size;
            ctx.beginPath();
            ctx.moveTo(x, y);
            for (let step = 0; step < 6; step += 1) {
                x += (rng() - 0.5) * 34;
                y += (rng() - 0.3) * 30;
                ctx.lineTo(x, y);
            }
            ctx.stroke();
        }
    });
}

export function createWaterMaterial() {
    const bumpMap = canvasTexture(128, (ctx, size) => {
        const rng = mulberry32(7);
        ctx.fillStyle = "#808080";
        ctx.fillRect(0, 0, size, size);
        for (let i = 0; i < 260; i += 1) {
            const x = rng() * size;
            const y = rng() * size;
            const r = 3 + rng() * 9;
            const g = ctx.createRadialGradient(x, y, 0, x, y, r);
            const v = rng() < 0.5 ? 255 : 0;
            g.addColorStop(0, `rgba(${v},${v},${v},0.35)`);
            g.addColorStop(1, "rgba(128,128,128,0)");
            ctx.fillStyle = g;
            ctx.fillRect(x - r, y - r, r * 2, r * 2);
        }
    });
    bumpMap.repeat.set(3, 3);
    return markReflective(new THREE.MeshStandardMaterial({
        color: "#15506f",
        roughness: 0.12,
        metalness: 0.6,
        emissive: "#0a2c42",
        emissiveIntensity: 0.4,
        bumpMap,
        bumpScale: 2.2,
    }));
}

export function createDistrictMaterials(sharedMaterials) {
    return {
        downtown: createMaterial("#909da9", { roughness: 0.82, metalness: 0.08 }),
        industrial: createMaterial("#74685a", { roughness: 0.9, metalness: 0.06 }),
        parkGrass: createMaterial("#3d7140", { roughness: 0.94, metalness: 0.02 }),
        parkPath: createMaterial("#b8ac92", { roughness: 0.88, metalness: 0.04 }),
        harborDock: createMaterial("#64707c", { roughness: 0.86, metalness: 0.12 }),
        harborWater: createMaterial("#2a6380", { roughness: 0.24, metalness: 0.48, emissive: "#0b3146", emissiveIntensity: 0.26 }),
        harborEdge: createMaterial("#f7fbff", { roughness: 0.24, metalness: 0.5 }),
        skylineGlass: createMaterial("#9fdcff", { roughness: 0.12, metalness: 0.62, emissive: "#25506d", emissiveIntensity: 0.14 }),
        crane: createMaterial("#d29549", { roughness: 0.5, metalness: 0.22, emissive: "#6c461c", emissiveIntensity: 0.14 }),
        containerBlue: createMaterial("#4b8ab1", { roughness: 0.52, metalness: 0.18 }),
        containerRed: createMaterial("#a3554a", { roughness: 0.56, metalness: 0.14 }),
        containerGreen: createMaterial("#5f8b60", { roughness: 0.6, metalness: 0.1 }),
        ramp: createMaterial("#7e8d99", { roughness: 0.58, metalness: 0.18 }),
        kioskAccent: createMaterial("#63c8ff", { roughness: 0.22, metalness: 0.28, emissive: "#1d6f96", emissiveIntensity: 0.32 }),
    };
}
