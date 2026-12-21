import * as THREE from "three";
import { CONFIG, DISTRICTS, POIS } from "./config.js";
import { markShared } from "./effects.js";
import { clamp } from "./util/math.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { createMaterial } from "./vehicles.js";
import { mulberry32 } from "./core/rng.js";
import { markReflective, setFadeOpacity } from "./render/materials.js";
import { buildGrid, buildingsNear, createObb, obstaclesNear, pushOutObbs } from "./world/collision.js";
import { HARBOR, HEIGHTS, OVERLAYS, SIDEWALK_WIDTH, surfaceHeightAt } from "./world/heights.js";
import { createCityMeshBuilder, enableVertexSurface, scaleUv } from "./world/cityMesh.js";
import { createPropBuilder, instanceEmissive, lampPoolType, partMatrix, propFrame } from "./world/props.js";

// The spatial grid lives with the collision code (pure, testable); re-exported for existing callers.
export { buildGrid, buildingsNear, obstaclesNear } from "./world/collision.js";

const WORLD_SEED = 0x57ee7;
// Collision boxes reach the roof edge the top-down camera sees (the roof overhangs 0.45 m), not 0.8 m beyond the
// walls (DRIVE-7).
export const BUILDING_PAD = 0.45;
const NEON_COLORS = [[1.7, 0.18, 0.95], [0.15, 1.3, 1.7], [0.95, 0.35, 1.8]];
const LAMP_TINTS = { downtown: "#ff7ad9", industrial: "#ff9a3c", park: "#ffd9a0", harbor: "#7fc4ff" };
// The park lake: a disc in the outer quarter (+x, -z) of the corner park block (centre 39, -39), the quarter the
// seeded world leaves free of trees, benches, fences and lamps (a test checks it).
export const PARK_LAKE = Object.freeze({ x: 44.5, z: -44.5, radius: 3.6, scaleZ: 1 });

let random = mulberry32(WORLD_SEED);

// Window and neon emitters collected while the buildings are built, then merged into the city mesh
// (flushBuildingEmitters).
let sink = null;
function createSink() {
    return { windows: [], neon: [] };
}

// Lamps, destructible props and the small decor (trees, bollards, benches, antennas, beacons, puddles) are
// instanced parts (world/props.js): one InstancedMesh per part and chunk.
let props = null;

// Static geometry (ground, roads, blocks, sidewalks, markings, buildings, windows, neon, water, static decor)
// goes into the city mesh builder and is merged per 80 m chunk and material bucket (GPU-R1, world/cityMesh.js).
let city = null;
// Window and neon emitters: unlit, vertex-coloured, their level follows the night in updateVisuals.
let windowMaterial = null;
let neonMaterial = null;
const ROAD_TILE = 6;
// Water boxes get planar uv: one bump tile (repeated 3x by the texture) per 6 m, like the old 6.5 m basins.
const WATER_TILE = Object.freeze({ x: 6, z: 6 });

/** The shared bucket materials of the merged city: textures are applied once, colour comes per vertex. */
function createCityBuckets(sharedMaterials) {
    const asphalt = sharedMaterials.asphalt;
    asphalt.map = createAsphaltTexture();
    asphalt.needsUpdate = true;
    const facade = new THREE.MeshStandardMaterial({ name: "city:facade", vertexColors: true, map: getFacadeTexture(), roughness: 0.55, metalness: 0.12 });
    const roof = new THREE.MeshStandardMaterial({ name: "city:roof", vertexColors: true, map: getRoofTexture(), roughness: 0.45, metalness: 0.25 });
    return {
        flat: { material: enableVertexSurface(new THREE.MeshStandardMaterial({ name: "city:flat" })), cast: false, receive: true },
        solid: { material: enableVertexSurface(new THREE.MeshStandardMaterial({ name: "city:solid" })), cast: true, receive: true },
        asphalt: { material: asphalt, cast: false, receive: true },
        facade: { material: facade, cast: true, receive: true },
        // The body already casts the building's shadow; the thin roof slab would only add shadow work (GPU-R10).
        roof: { material: roof, cast: false, receive: true },
    };
}

/** Plain surface attributes for the city builder from a colour and material numbers. */
function flatSurface(color, roughness = 0.85, metalness = 0.05, emissive = undefined) {
    return { color: color.isColor ? color : new THREE.Color(color), roughness, metalness, emissive };
}

/** A horizontal quad (w across x, d along z) with its top at y, turned by ry. */
function groundQuad(w, d, x, y, z, ry = 0) {
    return new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2).rotateY(ry).translate(x, y, z);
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

// Hazard stripes as alternating yellow/black bands of vertex colour (was a texture: 9 repeats of 2 + 2 bands).
const HAZARD_YELLOW = flatSurface("#e8b923", 0.7, 0.04);
const HAZARD_BLACK = flatSurface("#16181b", 0.7, 0.04);
const HAZARD_BANDS = 36;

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

function createWaterMaterial() {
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

// Math.random draws the Phase 3 world build took from the game's stream (three's object uuids; the first build
// also created 14 cached textures and materials). The build now runs on its own generator and the game stream
// skips exactly these draws, so a seeded run (tests, ?bench poses) plays the same scenario as the Phase 3
// baseline it is measured against. Phase 4b's new city may drop this.
const LEGACY_WORLD_DRAWS = Object.freeze({ first: 5292, again: 5236 });
let worldBuilds = 0;

/**
 * Builds the city. three draws every object's uuid from Math.random, so the build runs on its own generator:
 * the game's (seeded) random stream must not depend on how many objects the city mesh happens to create.
 */
export function createWorld(scene, sharedMaterials) {
    const gameRandom = Math.random;
    Math.random = mulberry32(WORLD_SEED ^ 0x1d5);
    try {
        return buildWorld(scene, sharedMaterials);
    } finally {
        Math.random = gameRandom;
        const draws = worldBuilds === 0 ? LEGACY_WORLD_DRAWS.first : LEGACY_WORLD_DRAWS.again;
        worldBuilds += 1;
        for (let i = 0; i < draws; i += 1) gameRandom();
    }
}

function buildWorld(scene, sharedMaterials) {
    random = mulberry32(WORLD_SEED);
    sink = createSink();
    city = createCityMeshBuilder({ buckets: createCityBuckets(sharedMaterials) });
    props = createPropBuilder();
    windowMaterial = new THREE.MeshBasicMaterial({ name: "city:windows", color: "#ffffff", vertexColors: true });
    windowMaterial.userData.cityMerge = "self";
    neonMaterial = new THREE.MeshBasicMaterial({ name: "city:neon", color: "#ffffff", vertexColors: true, side: THREE.DoubleSide });
    neonMaterial.userData.cityMerge = "self";
    const buildings = [];
    const obstacles = [];
    // Container stacks: oriented boxes (DRIVE-7), checked like buildings by every car.
    const obbs = [];
    const objects = [];
    const shortcutZones = [];
    const scannerZones = [];
    const districtMaterials = createDistrictMaterials(sharedMaterials);
    // Shared by many props and chunks: never disposed with one of them (GPU-R15).
    markShared(...Object.values(districtMaterials));
    const propHandles = defineProps(districtMaterials);
    const waterMaterial = createWaterMaterial();
    waterMaterial.name = "city:water";
    waterMaterial.userData.cityMerge = "self";
    districtMaterials.harborWater = waterMaterial;
    const { size, streets, streetWidth } = CONFIG.map;

    // Ground plane: top at HEIGHTS.ground, 16 m past the map edge on every side.
    const groundHalf = size / 2 + 16;
    const grass = sharedMaterials.grass;
    city.addBox("flat", -groundHalf, groundHalf, -groundHalf, groundHalf, HEIGHTS.ground - 0.28, HEIGHTS.ground, flatSurface(grass.color, grass.roughness, grass.metalness));

    // Roads: the vertical roads run through, the horizontal ones stop at every crossing, so no two road tops
    // overlap (they share HEIGHTS.road). Planar uv: one asphalt tile per ROAD_TILE metres along the road.
    const roadHalf = (size + 16) / 2;
    const halfStreet = streetWidth / 2;
    for (const sx of streets) {
        city.addBox("asphalt", sx - halfStreet, sx + halfStreet, -roadHalf, roadHalf, HEIGHTS.ground, HEIGHTS.road, undefined, { uvTile: { x: streetWidth, z: ROAD_TILE } });
        addRoadMarkings(true, sx);
    }
    const crossings = [-roadHalf, ...streets.flatMap((sx) => [sx - halfStreet, sx + halfStreet]), roadHalf];
    for (const sz of streets) {
        for (let i = 0; i < crossings.length; i += 2) {
            city.addBox("asphalt", crossings[i], crossings[i + 1], sz - halfStreet, sz + halfStreet, HEIGHTS.ground, HEIGHTS.road, undefined, { uvTile: { x: ROAD_TILE, z: streetWidth } });
        }
        addRoadMarkings(false, sz);
    }

    for (const bx of CONFIG.map.blockCenters) {
        for (const bz of CONFIG.map.blockCenters) {
            const district = getDistrictForPosition(bx, bz);
            addDistrictSurface(district, districtMaterials, bx, bz);

            if (district.id === "downtown") {
                decorateDowntownBlock(buildings, obstacles, districtMaterials, bx, bz);
            } else if (district.id === "industrial") {
                decorateIndustrialBlock(buildings, obstacles, obbs, districtMaterials, bx, bz);
            } else if (district.id === "park") {
                decorateParkBlock(buildings, obstacles, shortcutZones, districtMaterials, bx, bz);
            } else {
                decorateHarborBlock(buildings, obstacles, obbs, districtMaterials, bx, bz);
            }
        }
    }

    for (const sx of streets) {
        for (const sz of streets) {
            const district = getDistrictForPosition(sx, sz);
            const lampTint = LAMP_TINTS[district.id] ?? district.color;
            createLamp(obstacles, sx + 8.8, sz + 8.8, lampTint);
            createLamp(obstacles, sx - 8.8, sz - 8.8, lampTint);
        }
    }

    for (const poi of POIS) city.addObject(createPoiMarker(poi));

    // Harbor: open water on the ground layer west and north of the quay edge, out to the ground edge (was buried
    // under the ground plane, GPU-R7); the moored ship floats in it. Inside the quay edge a dock-grey quay covers
    // the ground between the harbour roads and blocks, so the street lamps stand on land.
    const harborWaterTop = OVERLAYS.harborWater.top;
    const { inner, quayEdge, outer } = HARBOR;
    city.addBox(waterMaterial, outer, quayEdge, outer, inner, harborWaterTop - 0.05, harborWaterTop, undefined, { uvTile: WATER_TILE });
    city.addBox(waterMaterial, quayEdge, inner, outer, quayEdge, harborWaterTop - 0.05, harborWaterTop, undefined, { uvTile: WATER_TILE });
    city.addBox("flat", quayEdge, inner, quayEdge, inner, HEIGHTS.ground, OVERLAYS.harborQuay.top, surfaceOfMaterial(districtMaterials.harborDock));

    // Downtown: central landmark tower (skyline anchor)
    city.addObject(createLandmarkTower(38, 38));
    buildings.push({ x: 38, z: 38, hw: 5.5, hd: 5.5, h: 52 });

    // Industrial: tall smokestack
    city.addObject(createSmokestack(-38, 38));

    // Park: the lake lies on the corner park block's lawn, in its free quarter (PARK_LAKE), under ponds and paths (it used to sit under the ground's top, mostly buried by the block, GPU-R7).
    const parkLake = new THREE.Mesh(new THREE.CylinderGeometry(PARK_LAKE.radius, PARK_LAKE.radius, 0.06, 32), waterMaterial);
    parkLake.scale.z = PARK_LAKE.scaleZ;
    parkLake.position.set(PARK_LAKE.x, OVERLAYS.parkLake.top - 0.03, PARK_LAKE.z);
    city.addObject(parkLake);

    city.addObject(createShip());
    createScannerZones(scene, scannerZones);

    addStreetFurniture();
    const builtProps = props.build(scene);
    objects.push(builtProps.group);
    props = null;
    flushBuildingEmitters();
    const cityMesh = city.build(scene);
    objects.push(cityMesh.group);
    city = null;
    const handles = propHandles;
    const asphaltMaterial = sharedMaterials.asphalt;
    const windows = windowMaterial;
    const neonSigns = neonMaterial;
    const waterBump = waterMaterial.bumpMap;
    let visualTime = 0;
    const WINDOW_DAY = new THREE.Color(0.3, 0.42, 0.52);
    const WINDOW_NIGHT = new THREE.Color(2.4, 2.4, 2.4);

    /** night: 0 (day) .. 1 (night), wet: 0 .. 1. Cheap enough to call every frame. */
    function updateVisuals(dt, night, wet) {
        visualTime += dt;
        waterBump.offset.set(visualTime * 0.012, visualTime * 0.02);
        windows.color.copy(WINDOW_DAY).lerp(WINDOW_NIGHT, night);
        const neon = 0.08 + night * 1.5;
        neonSigns.color.setRGB(neon, neon, neon);
        for (let i = 0; i < 2; i += 1) {
            const pulse = Math.sin(visualTime * 3.2 + i * Math.PI) > 0.2 ? 1 : 0.12;
            const level = (0.5 + night * 2.5) * pulse;
            handles.beaconMaterials[i].color.setRGB(level, level * 0.1, level * 0.1);
        }
        asphaltMaterial.roughness = 0.92 - wet * 0.62;
        asphaltMaterial.metalness = 0.03 + wet * 0.2;
        // Dry puddles leave the render lists entirely (GPU-R8).
        if (handles.puddleMaterial) setFadeOpacity(handles.puddleMaterial, wet * 0.85);
    }

    const grid = {
        buildings: buildGrid(buildings, 6),
        obstacles: buildGrid(obstacles, 8),
        // Margin 8 like the props: the crane cover check (systems.js) looks 7.2 m around a dock stack.
        obbs: buildGrid(obbs, 8),
    };
    const lamps = obstacles.filter((obstacle) => obstacle.type === "lamp");

    /** A destroyed prop leaves the picture (instances scaled to 0) but keeps its slot and its grid entry. */
    function hideObstacle(obstacle) {
        if (obstacle.instances) builtProps.hide(obstacle.instances);
    }

    /** Brings every destroyed prop back (reset between runs, BUG-RESET1). Returns how many came back. */
    function restoreObstacles() {
        let restored = 0;
        for (const obstacle of obstacles) {
            if (!obstacle.destroyed) continue;
            obstacle.destroyed = false;
            if (obstacle.instances) builtProps.show(obstacle.instances);
            restored += 1;
        }
        return restored;
    }

    return {
        buildings, obstacles, obbs, lamps, objects, pointsOfInterest: POIS, districts: DISTRICTS, shortcutZones, scannerZones, grid,
        updateVisuals, hideObstacle, restoreObstacles, cityMesh, props: builtProps,
    };
}

export function insideBuilding(world, x, z, radius) {
    // Indexed loops: for-of allocates an iterator result per element until the optimizing tier runs (PERF-2).
    const buildings = buildingsNear(world, x, z);
    for (let i = 0; i < buildings.length; i += 1) {
        const building = buildings[i];
        const closestX = clamp(x, building.x - building.hw, building.x + building.hw);
        const closestZ = clamp(z, building.z - building.hd, building.z + building.hd);
        const dx = x - closestX;
        const dz = z - closestZ;
        if (dx * dx + dz * dz < radius * radius) return true;
    }
    return false;
}

/** Pushes an NPC circle out of the buildings and the container boxes near it; returns whether it touched one. */
export function pushOutBuildings(world, pos, radius) {
    let hit = false;
    const buildings = buildingsNear(world, pos.x, pos.z);
    for (let i = 0; i < buildings.length; i += 1) {
        const building = buildings[i];
        const cx = clamp(pos.x, building.x - building.hw, building.x + building.hw);
        const cz = clamp(pos.z, building.z - building.hd, building.z + building.hd);
        const dx = pos.x - cx;
        const dz = pos.z - cz;
        const d2 = dx * dx + dz * dz;
        if (d2 < radius * radius) {
            hit = true;
            if (d2 === 0) {
                const left = Math.abs(pos.x - (building.x - building.hw));
                const right = Math.abs((building.x + building.hw) - pos.x);
                const top = Math.abs(pos.z - (building.z - building.hd));
                const bottom = Math.abs((building.z + building.hd) - pos.z);
                const minX = Math.min(left, right);
                const minZ = Math.min(top, bottom);
                if (minX < minZ) pos.x = left < right ? building.x - building.hw - radius : building.x + building.hw + radius;
                else pos.z = top < bottom ? building.z - building.hd - radius : building.z + building.hd + radius;
                continue;
            }
            const distance = Math.sqrt(d2) || 1;
            const overlap = radius - distance;
            pos.x += (dx / distance) * overlap;
            pos.z += (dz / distance) * overlap;
        }
    }
    // Container stacks are oriented boxes (DRIVE-7): traffic, police and racers slide along them too.
    if (pushOutObbs(world, pos, radius)) hit = true;
    return hit;
}

export function obstacleAt(world, x, z, radius) {
    const obstacles = obstaclesNear(world, x, z);
    for (let i = 0; i < obstacles.length; i += 1) {
        const obstacle = obstacles[i];
        if (obstacle.destroyed) continue;
        const dx = x - obstacle.x;
        const dz = z - obstacle.z;
        const rr = radius + obstacle.radius;
        if (dx * dx + dz * dz < rr * rr) return obstacle;
    }
    return null;
}

export function snapStreet(value) {
    let best = CONFIG.map.streets[0];
    let bestDist = Infinity;
    for (const street of CONFIG.map.streets) {
        const dist = Math.abs(value - street);
        if (dist < bestDist) {
            bestDist = dist;
            best = street;
        }
    }
    return best + (Math.random() - 0.5) * CONFIG.map.streetWidth * 0.55;
}

function createDistrictMaterials(sharedMaterials) {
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

/** The block's ground slab from the ground up to HEIGHTS.block. */
function addDistrictSurface(district, materials, bx, bz) {
    let material = materials.downtown;
    if (district.id === "industrial") material = materials.industrial;
    else if (district.id === "park") material = materials.parkGrass;
    else if (district.id === "harbor") material = materials.harborDock;
    const half = CONFIG.map.blockSize / 2;
    city.addBox("flat", bx - half, bx + half, bz - half, bz + half, HEIGHTS.ground, HEIGHTS.block, surfaceOfMaterial(material));
}

function surfaceOfMaterial(material) {
    return flatSurface(material.color, material.roughness, material.metalness);
}

function decorateDowntownBlock(buildings, obstacles, materials, bx, bz) {
    const slots = shuffle([
        { x: -4.6, z: -4.8 },
        { x: 4.5, z: -4.7 },
        { x: -4.8, z: 4.6 },
        { x: 4.6, z: 4.5 },
    ]);
    const buildingCount = 2 + Math.floor(random() * 2) + (random() < 0.5 ? 1 : 0);

    for (let index = 0; index < buildingCount; index += 1) {
        const slot = slots[index];
        const width = 4.4 + random() * 2.1;
        const depth = 4.3 + random() * 2.4;
        // Towers stay below the camera height (26 m) so the view never ends up inside one.
        const height = 14 + random() * 10;
        const x = bx + slot.x + (random() - 0.5) * 0.8;
        const z = bz + slot.z + (random() - 0.5) * 0.8;
        createBuilding(width, depth, height, x, z, {
            baseHue: 0.57 + random() * 0.05,
            saturation: 0.16,
            lightness: 0.34 + random() * 0.1,
            roofColor: "#0f141b",
            windowKind: "cool",
            neon: true,
            antenna: true,
        });
        buildings.push({ x, z, hw: width / 2 + BUILDING_PAD, hd: depth / 2 + BUILDING_PAD, h: height });
    }

    const median = new THREE.Mesh(
        new THREE.BoxGeometry(CONFIG.map.blockSize * 0.18, 0.22, CONFIG.map.blockSize * 0.74),
        createMaterial("#5d676f", { roughness: 0.78, metalness: 0.1 })
    );
    median.position.set(bx, HEIGHTS.block + 0.11, bz);
    city.addObject(median);

    for (let index = 0; index < 3; index += 1) {
        const x = bx + (random() - 0.5) * (CONFIG.map.blockSize - 2.5);
        const z = bz + (random() - 0.5) * (CONFIG.map.blockSize - 2.5);
        if (!insideBuilding({ buildings }, x, z, 1.4)) obstacles.push(createStreetProp(x, z, index));
    }
}

function decorateIndustrialBlock(buildings, obstacles, obbs, materials, bx, bz) {
    // Hazard stripes lie on the lot as an overlay (they used to sit under the block top, GPU-R7).
    const stripeLength = CONFIG.map.blockSize * 0.8;
    const band = stripeLength / HAZARD_BANDS;
    const stripeTop = OVERLAYS.hazardStripe.top;
    for (const offset of [-3.8, 0, 3.8]) {
        for (let i = 0; i < HAZARD_BANDS; i += 1) {
            const z = bz - stripeLength / 2 + (i + 0.5) * band;
            city.addGeometry("flat", groundQuad(0.28, band, bx + offset, stripeTop, z), i % 2 ? HAZARD_BLACK : HAZARD_YELLOW, { count: i === 0 });
        }
    }

    {
        const tankX = bx + (random() < 0.5 ? -6.2 : 6.2);
        const tankZ = bz + (random() < 0.5 ? -6.4 : 6.4);
        const tank = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 3.6, 18), createMaterial("#8b939a", { roughness: 0.4, metalness: 0.55 }));
        tank.position.set(tankX, 1.9, tankZ);
        tank.castShadow = true;
        city.addObject(tank);
        obstacles.push({ x: tankX, z: tankZ, radius: 1.7, type: "tank", label: "Tank", reward: 0, color: "#8b939a" });
    }

    const warehouseCount = 1 + Math.floor(random() * 2);
    const warehouseSlots = shuffle([
        { x: -3.6, z: 0.8 },
        { x: 3.2, z: -2.4 },
        { x: 0, z: 3.1 },
    ]);

    for (let index = 0; index < warehouseCount; index += 1) {
        const slot = warehouseSlots[index];
        const width = 8.4 + random() * 3.5;
        const depth = 6.4 + random() * 2.7;
        const height = 5.4 + random() * 3.6;
        const x = bx + slot.x;
        const z = bz + slot.z;
        createBuilding(width, depth, height, x, z, {
            baseHue: 0.08 + random() * 0.04,
            saturation: 0.1,
            lightness: 0.38 + random() * 0.06,
            roofColor: "#252a30",
            windowKind: "warm",
        });
        buildings.push({ x, z, hw: width / 2 + BUILDING_PAD, hd: depth / 2 + BUILDING_PAD, h: height });
        const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, width, 8), createMaterial("#b8692f", { roughness: 0.5, metalness: 0.5 }));
        pipe.rotation.z = Math.PI / 2;
        pipe.position.set(x, 2.4, z + depth / 2 + 0.28);
        city.addObject(pipe);
    }

    const stacks = 3 + Math.floor(random() * 2);
    for (let index = 0; index < stacks; index += 1) {
        const x = bx + (random() - 0.5) * (CONFIG.map.blockSize - 5);
        const z = bz + (random() - 0.5) * (CONFIG.map.blockSize - 5);
        if (insideBuilding({ buildings }, x, z, 1.6)) continue;
        const stack = createContainerStack(x, z, materials, 2 + Math.floor(random() * 2));
        city.addObject(stack.mesh);
        obbs.push(createObb({ ...stack.box, type: "containerStack", label: "Container", color: "#7fa0b2" }));
    }

    for (let index = 0; index < 4; index += 1) {
        const x = bx + (random() - 0.5) * (CONFIG.map.blockSize - 3);
        const z = bz + (random() - 0.5) * (CONFIG.map.blockSize - 3);
        if (insideBuilding({ buildings }, x, z, 1.2)) continue;
        obstacles.push(random() < 0.55
            ? createCrateStackProp(x, z, 2 + Math.floor(random() * 2))
            : createConstructionBeacon(x, z, index));
    }

    obstacles.push(createFenceSegment(bx, bz - 6.1, "x", 4 + Math.floor(random() * 2)));
}

function decorateParkBlock(buildings, obstacles, shortcutZones, materials, bx, bz) {
    const pathOffsetZ = (random() - 0.5) * 2;
    // Paths and ponds are overlays on the lawn (they used to sit under the block top, GPU-R7). A pond sits half
    // an overlay lower than the paths, so a path crossing it reads as a footbridge instead of z-fighting.
    const pathY = OVERLAYS.parkPath.top - 0.02;
    const pathX = new THREE.Mesh(new THREE.BoxGeometry(CONFIG.map.blockSize * 0.9, 0.04, 2.4), materials.parkPath);
    pathX.position.set(bx, pathY, bz + pathOffsetZ);
    city.addObject(pathX);
    shortcutZones.push({ x: bx, z: bz + pathOffsetZ, width: CONFIG.map.blockSize * 0.9, depth: 2.8 });

    const pathOffsetX = (random() - 0.5) * 2;
    const pathZ = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.04, CONFIG.map.blockSize * 0.9), materials.parkPath);
    pathZ.position.set(bx + pathOffsetX, pathY, bz);
    city.addObject(pathZ);
    shortcutZones.push({ x: bx + pathOffsetX, z: bz, width: 2.8, depth: CONFIG.map.blockSize * 0.9 });

    if (random() < 0.55) {
        const pond = new THREE.Mesh(
            new THREE.CylinderGeometry(2.2, 2.8, 0.08, 22),
            materials.harborWater
        );
        pond.scale.z = 1.35;
        pond.position.set(bx + (random() - 0.5) * 5, OVERLAYS.pond.top - 0.04, bz + (random() - 0.5) * 5);
        city.addObject(pond);
    }

    if (random() < 0.4) {
        const pavilion = createPavilion(bx + (random() - 0.5) * 3, bz + (random() - 0.5) * 3);
        city.addObject(pavilion);
        obstacles.push({
            x: pavilion.position.x,
            z: pavilion.position.z,
            radius: 2.3,
            type: "pavilion",
            label: "Pavillon",
            reward: 0,
            color: "#d7cfb8",
        });
    }

    for (const [bxo, bzo, ry] of [[3.4, 4.2, 0], [-4.2, -3.6, Math.PI]]) {
        const benchX = bx + bxo;
        const benchZ = bz + bzo;
        if (insideBuilding({ buildings }, benchX, benchZ, 1.2)) continue;
        // The bench legs reach 0.05 m below the part origin: it stands on the lawn.
        addDecor("bench", { x: benchX, y: surfaceHeightAt(benchX, benchZ) + 0.05, z: benchZ, ry });
        obstacles.push({ x: benchX, z: benchZ, radius: 0.9, type: "bench", label: "Bank", reward: 0, color: "#8a6a44" });
    }

    const treeCount = 6 + Math.floor(random() * 4);
    for (let index = 0; index < treeCount; index += 1) {
        const x = bx + (random() - 0.5) * (CONFIG.map.blockSize - 2);
        const z = bz + (random() - 0.5) * (CONFIG.map.blockSize - 2);
        if (!insideBuilding({ buildings }, x, z, 1.7)) {
            addTree(x, z);
            obstacles.push({ x, z, radius: 1.8, type: "tree" });
        }
    }

    if (random() < 0.55) {
        obstacles.push(createFenceSegment(bx + (random() - 0.5) * 4, bz + (random() - 0.5) * 4, random() < 0.5 ? "x" : "z", 3));
    }
}

function decorateHarborBlock(buildings, obstacles, obbs, materials, bx, bz) {
    const isWestEdge = bx < -20;
    const isNorthEdge = bz < -20;
    // Basin water on the dock as an overlay (it used to sit under the block top, GPU-R7). In the corner block
    // the north basin starts where the west basin ends, so the two never overlap.
    const waterTop = OVERLAYS.dockWater.top;
    const basinHalfWidth = CONFIG.map.blockSize * 0.17;
    const basinHalfLength = CONFIG.map.blockSize * 0.51;
    const westBasinEnd = bx - 5.8 + basinHalfWidth;

    if (isWestEdge) {
        city.addBox(materials.harborWater, bx - 5.8 - basinHalfWidth, westBasinEnd, bz - basinHalfLength, bz + basinHalfLength, HEIGHTS.block, waterTop, undefined, { uvTile: WATER_TILE });

        for (let i = -3; i <= 3; i += 1) addDecor("bollard", { x: bx - 2.9, y: 0.4, z: bz + i * 2.6 });
        const edge = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.26, CONFIG.map.blockSize * 0.96), materials.harborEdge);
        edge.position.set(bx - 2.6, 0.18, bz);
        edge.castShadow = true;
        city.addObject(edge);
    }

    if (isNorthEdge) {
        const fromX = isWestEdge ? westBasinEnd : bx - basinHalfLength;
        city.addBox(materials.harborWater, fromX, bx + basinHalfLength, bz - 5.8 - basinHalfWidth, bz - 5.8 + basinHalfWidth, HEIGHTS.block, waterTop, undefined, { uvTile: WATER_TILE });

        for (let i = -3; i <= 3; i += 1) addDecor("bollard", { x: bx + i * 2.6, y: 0.4, z: bz - 2.9 });
        const edge = new THREE.Mesh(new THREE.BoxGeometry(CONFIG.map.blockSize * 0.96, 0.26, 0.28), materials.harborEdge);
        edge.position.set(bx, 0.18, bz - 2.6);
        edge.castShadow = true;
        city.addObject(edge);
    }

    const warehouseWidth = 8 + random() * 2.4;
    const warehouseDepth = 6.2 + random() * 2;
    const warehouseHeight = 5.6 + random() * 2.6;
    const warehouseX = bx + 3.3;
    const warehouseZ = bz + 2.2;
    createBuilding(warehouseWidth, warehouseDepth, warehouseHeight, warehouseX, warehouseZ, {
        baseHue: 0.56,
        saturation: 0.11,
        lightness: 0.42,
        roofColor: "#24303a",
        windowKind: "cool",
    });
    buildings.push({ x: warehouseX, z: warehouseZ, hw: warehouseWidth / 2 + BUILDING_PAD, hd: warehouseDepth / 2 + BUILDING_PAD, h: warehouseHeight });

    const stacks = 2 + Math.floor(random() * 3);
    for (let index = 0; index < stacks; index += 1) {
        const x = bx + (random() - 0.5) * 8 - 2;
        const z = bz + (random() - 0.5) * 7 + 1;
        if (insideBuilding({ buildings }, x, z, 1.6)) continue;
        // Dock stacks stand a little askew (a fixed angle per slot: no extra draw from the world generator).
        const stack = createContainerStack(x, z, materials, 2 + Math.floor(random() * 2), DOCK_STACK_YAWS[index % DOCK_STACK_YAWS.length]);
        city.addObject(stack.mesh);
        obbs.push(createObb({ ...stack.box, type: "dockContainer", label: "Dock-Container", color: "#5a8ba8" }));
    }

    if (random() < 0.8) {
        const crane = createDockCrane(bx - 3.6, bz + 3.5, materials.crane);
        city.addObject(crane);
        addDecor("beaconA", { x: bx - 3.6 + 4.9, y: 7.6, z: bz + 3.5 });
        addDecor("beaconB", { x: bx - 3.6, y: 8.1, z: bz + 3.5 });
        obstacles.push({ x: bx - 3.6, z: bz + 3.5, radius: 1.45, type: "crane", label: "Kran", reward: 0, color: "#d29549" });
    }

    if (random() < 0.7) {
        city.addObject(createDockRamp(bx - 0.4, bz - 3.6, materials.ramp));
    }

    for (let index = 0; index < 3; index += 1) {
        const x = bx + (random() - 0.5) * 9 - 1.5;
        const z = bz + (random() - 0.5) * 7 + 0.5;
        if (insideBuilding({ buildings }, x, z, 1.1)) continue;
        obstacles.push(createHarborCrateProp(x, z, index));
    }
}

const MARKING_LENGTH = 2.8;

/** Dashed centre line as overlay quads on the road; dashes that would lie in a crossing are left out. */
function addRoadMarkings(vertical, pos) {
    const line = sharedMarkingSurface();
    const clearance = CONFIG.map.streetWidth / 2 + MARKING_LENGTH / 2;
    const top = OVERLAYS.roadMarking.top;
    let first = true;
    for (let value = -CONFIG.map.size / 2; value <= CONFIG.map.size / 2; value += 6) {
        if (CONFIG.map.streets.some((street) => Math.abs(value - street) < clearance)) continue;
        const geometry = vertical ? groundQuad(0.22, MARKING_LENGTH, pos, top, value) : groundQuad(MARKING_LENGTH, 0.22, value, top, pos);
        city.addGeometry("flat", geometry, line, { count: first });
        first = false;
    }
}

let markingSurface = null;
function sharedMarkingSurface() {
    markingSurface ??= flatSurface("#eee9da", 0.5, 0);
    return markingSurface;
}

function addStreetFurniture() {
    const width = CONFIG.map.streetWidth;
    const barCount = Math.floor(width / 0.95);
    const crosswalk = flatSurface("#d8d4c6", 0.6, 0);
    const crosswalkTop = OVERLAYS.crosswalk.top;
    let first = true;
    for (const sx of CONFIG.map.streets) {
        for (const sz of CONFIG.map.streets) {
            for (const dir of [-1, 1]) {
                const offset = width / 2 + 1.5;
                for (let i = 0; i < barCount; i += 1) {
                    const across = (i - (barCount - 1) / 2) * 0.95;
                    city.addGeometry("flat", groundQuad(1.7, 0.5, sx + dir * offset, crosswalkTop, sz + across), crosswalk, { count: first });
                    city.addGeometry("flat", groundQuad(0.5, 1.7, sx + across, crosswalkTop, sz + dir * offset), crosswalk, { count: false });
                    first = false;
                }
            }
        }
    }
    // Sidewalk ring on every non-park block: from the block top up to HEIGHTS.sidewalk.
    const half = CONFIG.map.blockSize / 2;
    const ring = SIDEWALK_WIDTH;
    for (const bx of CONFIG.map.blockCenters) {
        for (const bz of CONFIG.map.blockCenters) {
            const id = getDistrictForPosition(bx, bz).id;
            if (id === "park") continue;
            const shade = flatSurface(id === "harbor" ? "#7c8791" : "#9a978f", 0.78, 0.02);
            const bottom = HEIGHTS.block;
            const top = HEIGHTS.sidewalk;
            city.addBox("flat", bx - half, bx + half, bz - half, bz - half + ring, bottom, top, shade);
            city.addBox("flat", bx - half, bx + half, bz + half - ring, bz + half, bottom, top, shade);
            city.addBox("flat", bx - half, bx - half + ring, bz - half + ring, bz + half - ring, bottom, top, shade);
            city.addBox("flat", bx + half - ring, bx + half, bz - half + ring, bz + half - ring, bottom, top, shade);
        }
    }
    for (let i = 0; i < 46; i += 1) {
        const onVertical = random() < 0.5;
        const street = CONFIG.map.streets[Math.floor(random() * CONFIG.map.streets.length)];
        const along = (random() - 0.5) * (CONFIG.map.size - 16);
        const across = (random() - 0.5) * (width - 1.6);
        const size = 0.9 + random() * 1.4;
        addDecor("puddle", {
            x: onVertical ? street + across : along,
            // Between the asphalt and the markings (the puddle layer is transparent and fades out when dry).
            y: OVERLAYS.puddle.top,
            z: onVertical ? along : street + across,
            ry: random() * Math.PI,
            sx: size * (1.2 + random() * 0.8),
            sz: size,
        });
    }
}

// Emissive share of the instance colour for parts whose glow differs per instance (props.js instanceEmissive).
const BULB_GLOW = 0.82;
const SIGN_GLOW = 0.06;

/**
 * Every prop part as a shared geometry and material (GPU-R15: built once, marked shared). Thin parts are small
 * casters (no shadow on low and mobile, GPU-R10). Returns the handles updateVisuals animates.
 */
function defineProps(materials) {
    const part = (key, geometry, material, options = {}) => {
        markShared(geometry, material);
        props.definePart(key, { geometry, material, ...options });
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
    part("antenna", new THREE.CylinderGeometry(0.05, 0.08, 1, 6), new THREE.MeshStandardMaterial({ color: "#2a323a", roughness: 0.5, metalness: 0.6 }), { cast: true, smallCaster: true });
    const beaconGeometry = new THREE.SphereGeometry(0.22, 8, 6);
    const beaconMaterials = [new THREE.MeshBasicMaterial({ color: "#ff2a2a" }), new THREE.MeshBasicMaterial({ color: "#ff2a2a" })];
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

/** One instance of a decor part at a world position: {x, y, z, ry, sx, sy, sz}. */
function addDecor(key, placement, color = null) {
    return props.add(key, partMatrix(null, placement), color);
}

// Windows are flat quads just off the facade (were 12-triangle boxes, GPU-R15).
const WINDOW_OFFSET = 0.02;

/**
 * A building into the city mesh: facade body (colour per vertex, texture repeat baked into the uv), windows,
 * neon signs, antenna and roof. The caller registers the collision box (world.buildings) from the same numbers.
 */
function createBuilding(width, depth, height, x, z, style = {}) {
    const baseHue = style.baseHue ?? 0.54 + random() * 0.1;
    const saturation = style.saturation ?? 0.18;
    const lightness = style.lightness ?? 0.38 + random() * 0.16;
    const body = new THREE.BoxGeometry(width, height, depth).translate(x, height / 2, z);
    scaleUv(body, Math.max(1, Math.round(width / 3)), Math.max(1, Math.round(height / 3)));
    city.addGeometry("facade", body, { color: new THREE.Color().setHSL(baseHue, saturation, lightness) });

    const floors = Math.max(1, Math.floor(height / 2.4));
    const columns = Math.max(1, Math.floor(width / 2.2));
    const sideColumns = Math.max(1, Math.floor(depth / 2.2));
    const kind = style.windowKind ?? "mixed";

    const addWindow = (wx, wy, wz, ry) => {
        const warm = kind === "warm" || (kind === "mixed" && random() < 0.35);
        const on = random() > 0.28;
        const base = warm ? [1, 0.72, 0.38] : [0.55, 0.85, 1];
        const k = on ? 0.6 + random() * 0.4 : 0.12;
        sink.windows.push({ x: x + wx, y: wy, z: z + wz, ry, color: [base[0] * k, base[1] * k, base[2] * k] });
    };

    for (let floor = 0; floor < floors; floor += 1) {
        const wy = 1.35 + floor * 2.25;
        for (let column = 0; column < columns; column += 1) {
            const wx = -width / 2 + 1 + column * 2.1;
            if (wx > width / 2 - 0.7 || random() < 0.22) continue;
            addWindow(wx, wy, depth / 2 + WINDOW_OFFSET, 0);
            addWindow(wx, wy, -depth / 2 - WINDOW_OFFSET, Math.PI);
        }
        for (let column = 0; column < sideColumns; column += 1) {
            const wz = -depth / 2 + 1 + column * 2.1;
            if (wz > depth / 2 - 0.7 || random() < 0.22) continue;
            addWindow(width / 2 + WINDOW_OFFSET, wy, wz, Math.PI / 2);
            addWindow(-width / 2 - WINDOW_OFFSET, wy, wz, -Math.PI / 2);
        }
    }

    if (style.neon) {
        const signCount = 1 + Math.floor(random() * 2);
        for (let i = 0; i < signCount; i += 1) {
            const color = NEON_COLORS[Math.floor(random() * NEON_COLORS.length)];
            const onFront = random() < 0.5;
            const wy = 4 + random() * Math.max(2, height - 9);
            sink.neon.push({
                x: x + (onFront ? (random() - 0.5) * (width - 2) : width / 2 + 0.12),
                y: wy,
                z: onFront ? z + depth / 2 + 0.12 : z + (random() - 0.5) * (depth - 2),
                ry: onFront ? 0 : Math.PI / 2,
                sx: 1.2 + random() * 1.2,
                sy: 0.45 + random() * 0.35,
                color,
            });
        }
    }

    if (style.antenna) {
        const antennaHeight = 2.6 + random() * 2.2;
        addDecor("antenna", { x, y: height + 0.34 + antennaHeight / 2, z, sy: antennaHeight });
        addDecor(random() < 0.5 ? "beaconA" : "beaconB", { x, y: height + 0.34 + antennaHeight + 0.1, z });
    }

    const roof = new THREE.BoxGeometry(width + 0.9, 0.34, depth + 0.9).translate(x, height + 0.18, z);
    city.addGeometry("roof", roof, { color: new THREE.Color(style.roofColor ?? "#10151c") });
}

/** Windows and neon signs of all buildings into the city mesh (unlit, vertex colour; level set per frame). */
function flushBuildingEmitters() {
    const windowGeometry = new THREE.PlaneGeometry(0.55, 0.85);
    const neonGeometry = new THREE.PlaneGeometry(1, 1);
    for (const item of sink.windows) {
        const geometry = windowGeometry.clone().rotateY(item.ry).translate(item.x, item.y, item.z);
        city.addGeometry(windowMaterial, geometry, { color: rgb(item.color) }, { count: false });
    }
    for (const item of sink.neon) {
        const geometry = neonGeometry.clone().scale(item.sx, item.sy, 1).rotateY(item.ry).translate(item.x, item.y, item.z);
        city.addGeometry(neonMaterial, geometry, { color: rgb(item.color) }, { count: false });
    }
}

function rgb(values) {
    return { r: values[0], g: values[1], b: values[2] };
}

function addTree(x, z) {
    const cone = random() < 0.4;
    const scale = 0.85 + random() * 0.6;
    const color = new THREE.Color().setHSL(0.3 + random() * 0.06, 0.45, 0.22 + random() * 0.1);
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

function createStreetProp(x, z, variant) {
    const roll = random();

    if (roll < 0.34) {
        const frame = propFrame(x, z, random() * Math.PI);
        return destructibleProp(x, z, [
            props.add("kioskBase", partMatrix(frame, { y: 0.38 })),
            props.add("kioskTop", partMatrix(frame, { y: 0.82 })),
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
    if (roll < 0.68) {
        const color = variant % 2 ? "#ffc64d" : "#ff6a4f";
        // The board turns on its post (drawn before the prop's own turn, as before).
        const boardYaw = random() * Math.PI;
        const frame = propFrame(x, z, random() * Math.PI);
        return destructibleProp(x, z, [
            props.add("signPost", partMatrix(frame, { y: 1.45 })),
            props.add("signBoard", partMatrix(frame, { y: 2.6, ry: boardYaw }), color),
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
    const frame = propFrame(x, z, random() * Math.PI);
    return destructibleProp(x, z, [
        props.add("dumpster", partMatrix(frame, { y: 0.45 })),
        props.add("dumpsterLid", partMatrix(frame, { y: 0.94 })),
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

// Container: 2.3 x 1.1 x 1.18 m, columns 2.45 m and rows 1.35 m apart, levels 1.12 m.
const CONTAINER = Object.freeze({ length: 2.3, height: 1.1, width: 1.18, colStep: 2.45, rowStep: 1.35, levelStep: 1.12 });
// Fixed angles for the harbour stacks by slot (rad).
const DOCK_STACK_YAWS = Object.freeze([0.18, -0.12, 0.26, -0.22]);

/**
 * A stack of 1-2 x 1-2 containers, 1..levels high, turned by `yaw`. Returns the mesh for the city mesh and its
 * oriented box at the visible edge (hw along the columns, hd along the rows).
 */
function createContainerStack(x, z, materials, levels = 2, yaw = 0) {
    const group = new THREE.Group();
    const palettes = [materials.containerBlue, materials.containerRed, materials.containerGreen];
    const rows = 1 + Math.floor(random() * 2);
    const cols = 1 + Math.floor(random() * 2);
    let topLevels = 0;

    for (let row = 0; row < rows; row += 1) {
        for (let col = 0; col < cols; col += 1) {
            const levelCount = Math.max(1, levels - Math.floor(random() * 2));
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

/** A crate stack: `levels` crates, every other one shifted; the stack is turned at random. */
function createCrateStackProp(x, z, levels = 2, info = CRATE_INFO) {
    const frame = propFrame(x, z, random() * Math.PI);
    const instances = [];
    for (let level = 0; level < levels; level += 1) {
        instances.push(props.add("crate", partMatrix(frame, { x: (level % 2) * 0.18, y: 0.36 + level * 0.74, z: level % 2 ? -0.14 : 0.14 })));
    }
    return destructibleProp(x, z, instances, info);
}

function createHarborCrateProp(x, z, variant) {
    return createCrateStackProp(x, z, 2 + (variant % 2), {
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
    });
}

/** A fence of `sections` posts along `axis` with two rails. */
function createFenceSegment(x, z, axis = "x", sections = 4) {
    const spacing = 1.15;
    const total = (sections - 1) * spacing;
    const frame = propFrame(x, z, axis === "x" ? 0 : Math.PI / 2);
    const instances = [];
    // Along the frame's local x (turned onto z for a fence along z).
    for (let index = 0; index < sections; index += 1) {
        instances.push(props.add("fencePost", partMatrix(frame, { x: index * spacing - total / 2, y: 0.6 })));
    }
    for (const height of [0.48, 0.84]) {
        instances.push(props.add("fenceRail", partMatrix(frame, { y: height, sx: total + 0.35 })));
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
        props.add("beaconCone", partMatrix(frame, { y: 0.41 })),
        props.add("beaconBand", partMatrix(frame, { y: 0.45 }), variant % 2 ? "#f7fbff" : "#10151c"),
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

function createPavilion(x, z) {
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

function createDockCrane(x, z, material) {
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

function createDockRamp(x, z, material) {
    const group = new THREE.Group();
    const deck = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.3, 5.2), material);
    deck.position.y = 0.6;
    deck.rotation.x = -0.34;
    deck.castShadow = true;
    deck.receiveShadow = true;
    group.add(deck);

    const support = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.46, 1.2), createMaterial("#424d58", { roughness: 0.68, metalness: 0.12 }));
    support.position.set(0, 0.24, -2.1);
    group.add(support);
    group.position.set(x, 0, z);
    return group;
}

/** A street lamp: instanced pole and bulb; its ground light is a splat of the tint's lamp pool type. */
function createLamp(obstacles, x, z, tint = "#ffc64d") {
    const frame = propFrame(x, z);
    obstacles.push({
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
            props.add("lampPole", partMatrix(frame, { y: 2.25 })),
            props.add("lampBulb", partMatrix(frame, { y: 4.55 }), tint),
        ],
        // Light pool on the ground instead of a PointLight (~50 real lights would make every shader loop over all).
        poolType: lampPoolType(tint),
    });
}

function createPoiMarker(poi) {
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

function getDistrictForPosition(x, z) {
    const sx = x < 0 ? -1 : 1;
    const sz = z < 0 ? -1 : 1;
    return DISTRICTS.find((district) => district.x === sx && district.z === sz) ?? DISTRICTS[0];
}

function shuffle(items) {
    const next = [...items];
    for (let index = next.length - 1; index > 0; index -= 1) {
        const swapIndex = Math.floor(random() * (index + 1));
        const value = next[index];
        next[index] = next[swapIndex];
        next[swapIndex] = value;
    }
    return next;
}
function createScannerZones(scene, scannerZones) {
    const definitions = [
        { x: 26, z: 26, radius: 8.4, districtId: "downtown", label: "Downtown Scan", heatBoost: 0.9, color: "#63c8ff" },
        { x: -26, z: 26, radius: 9.2, districtId: "industrial", label: "Werkhof Scan", heatBoost: 1.05, color: "#ffb25c" },
        { x: -26, z: -26, radius: 8.8, districtId: "harbor", label: "Harbor Customs", heatBoost: 1.15, color: "#7fd6ff" },
    ];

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

        // coreLevel 0..1: the core only glows while the player is near (systems.js fades it, GPU-R8).
        scannerZones.push({ ...zone, ring, core, pulse: random() * Math.PI * 2, coreLevel: 0 });
    }
}

function createLandmarkTower(x, z) {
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

function createSmokestack(x, z) {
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

function createShip() {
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
    group.position.set(-CONFIG.map.size / 2 - 4.5, 0, -14);
    return group;
}
