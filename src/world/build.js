import * as THREE from "three";
import { DISTRICTS, POIS } from "../config.js";
import { markShared } from "../effects.js";
import { mulberry32, skipRandom, withPrivateRandom } from "../core/rng.js";
import { setFadeOpacity } from "../render/materials.js";
import { getAnchors } from "./anchors.js";
import { NEON_COLORS, addDecor, build, flatSurface } from "./buildContext.js";
import { addGarage, addGarageWall, createBuilding, flushBuildingEmitters } from "./buildings.js";
import { createNeonStreakTable, createShopTable } from "./wetLights.js";
import { BUILDING_PAD, CITY_EDGE, CITY_HALF, CITY_SEED, getCity } from "./cityGen.js";
import { CHUNK_SIZE, createCityMeshBuilder } from "./cityMesh.js";
import { buildGrid, createObb } from "./collision.js";
import { applyOcclusionFade } from "./occlusionShader.js";
import { HEIGHTS, OVERLAYS, setSurfaceCity, surfaceHeightAt } from "./heights.js";
import { applyWindowFlicker, createCityBuckets, createDistrictMaterials, createWaterMaterial, windowUniforms } from "./materials.js";
import { createProp, defineProps } from "./propKinds.js";
import { createPropBuilder } from "./props.js";
import { createHolograms } from "./holograms.js";
import { createEdgeStrips, createHologramSpots, createManholes, createRoofProps } from "./streetDetails.js";
import { createContainerStack, addPipe, createLandmarkTower, createPoiMarker, createShip, createSmokestack } from "./structures.js";
import { addBlockSurfaces, addHazardStripe, addRoads } from "./surfaces.js";
import { addWater } from "./water.js";

/**
 * The adapter between the pure city generator (world/cityGen.js: roads, blocks, buildings, props, garages, water
 * as plain data) and the renderer and the simulation: it turns the generated records into merged chunk meshes
 * (world/cityMesh.js), instanced props (world/props.js), collision boxes (world.buildings, world.obbs) and
 * obstacles. Placement lives in cityGen; the queries on the built world live in world/spatial.js.
 */

/**
 * Builds the city. three draws every object's uuid from Math.random, so the build runs on its own generator:
 * the game's (seeded) random stream must not depend on how many objects the city mesh happens to create.
 */
export function createWorld(scene, sharedMaterials) {
    try {
        return withPrivateRandom(CITY_SEED ^ 0x1d5, () => buildWorld(scene, sharedMaterials));
    } finally {
        const draws = worldBuilds === 0 ? LEGACY_WORLD_DRAWS.first : LEGACY_WORLD_DRAWS.again;
        worldBuilds += 1;
        skipRandom(draws);
    }
}

// Math.random draws the Phase 3 world build took from the game's stream; the game stream still skips exactly
// these draws, so seeded runs keep the stream layout the earlier baselines were measured with.
const LEGACY_WORLD_DRAWS = Object.freeze({ first: 5292, again: 5236 });

let worldBuilds = 0;

function buildWorld(scene, sharedMaterials) {
    const city = getCity(CITY_SEED, POIS);
    const anchors = getAnchors(city);
    setSurfaceCity(city);
    build.random = mulberry32(city.seed ^ 0x2f1d);
    build.sink = { windows: [], neon: [] };
    build.mesh = createCityMeshBuilder({ buckets: createCityBuckets(sharedMaterials) });
    build.props = createPropBuilder();
    build.windowMaterial = new THREE.MeshBasicMaterial({ name: "city:windows", color: "#ffffff", vertexColors: true });
    build.windowMaterial.userData.cityMerge = "self";
    build.neonMaterial = new THREE.MeshBasicMaterial({ name: "city:neon", color: "#ffffff", vertexColors: true, side: THREE.DoubleSide });
    build.neonMaterial.userData.cityMerge = "self";
    applyWindowFlicker(build.windowMaterial);
    applyOcclusionFade(build.windowMaterial);
    applyOcclusionFade(build.neonMaterial);
    const buildings = [];
    const obstacles = [];
    // Container stacks: oriented boxes (DRIVE-7), checked like buildings by every car.
    const obbs = [];
    const objects = [];
    const districtMaterials = createDistrictMaterials(sharedMaterials);
    // Shared by many props and chunks: never disposed with one of them (GPU-R15).
    markShared(...Object.values(districtMaterials));
    const propHandles = defineProps(districtMaterials);
    const waterMaterial = createWaterMaterial();
    waterMaterial.name = "city:water";
    waterMaterial.userData.cityMerge = "self";
    districtMaterials.harborWater = waterMaterial;

    // Ground plane: top at HEIGHTS.ground, out to the border of the outermost 80 m chunks (the chase camera sees
    // about 45 m past the player, who can reach the map edge; no extra chunks, the edge chunks just grow).
    const groundHalf = Math.ceil((CITY_HALF + CITY_EDGE) / CHUNK_SIZE) * CHUNK_SIZE;
    const grass = sharedMaterials.grass;
    build.mesh.addBox("flat", -groundHalf, groundHalf, -groundHalf, groundHalf, HEIGHTS.ground - 0.28, HEIGHTS.ground, flatSurface(grass.color, grass.roughness, grass.metalness));

    addRoads(city);
    addBlockSurfaces(city);
    addWater(city, waterMaterial, districtMaterials, groundHalf);

    for (const record of city.buildings) {
        if (record.landmark) {
            buildings.push({ x: record.x, z: record.z, hw: record.w / 2 + BUILDING_PAD, hd: record.d / 2 + BUILDING_PAD, h: record.h });
            continue;
        }
        if (record.kind === "garageWall") addGarageWall(record);
        else createBuilding(record);
        buildings.push({ x: record.x, z: record.z, hw: record.w / 2 + BUILDING_PAD, hd: record.d / 2 + BUILDING_PAD, h: record.h });
    }
    for (const garage of city.garages) addGarage(garage);
    // Phase 8 details, each from its own private stream (world/streetDetails.js): no collision, nothing of the
    // build stream drawn.
    for (const roof of createRoofProps(city)) addDecor(roof.part, roof);
    const manholes = createManholes(city);
    for (const manhole of manholes) addManhole(manhole);
    for (const record of city.props) {
        const obstacle = createProp(record, districtMaterials);
        if (obstacle) obstacles.push(obstacle);
    }
    for (const record of city.containers) {
        const stack = createContainerStack(record, districtMaterials);
        build.mesh.addObject(stack.mesh);
        obbs.push(createObb({ ...stack.box, ...(record.dock
            ? { type: "dockContainer", label: "Dock-Container", color: "#5a8ba8" }
            : { type: "containerStack", label: "Container", color: "#7fa0b2" }) }));
    }
    for (const decor of city.decor) {
        if (decor.type === "bollard") addDecor("bollard", { x: decor.x, y: surfaceHeightAt(decor.x, decor.z) + 0.4, z: decor.z });
        else if (decor.type === "beaconA" || decor.type === "beaconB") addDecor(decor.type, { x: decor.x, y: decor.y, z: decor.z });
        else if (decor.type === "puddle") addDecor("puddle", { x: decor.x, y: OVERLAYS.puddle.top, z: decor.z, ry: decor.ry, sx: decor.sx, sz: decor.sz });
    }
    for (const pipe of city.pipes) addPipe(pipe);
    for (const stripe of city.stripes) addHazardStripe(stripe);
    for (const landmark of city.landmarks) {
        if (landmark.kind === "tower") build.mesh.addObject(createLandmarkTower(landmark.x, landmark.z));
        else if (landmark.kind === "smokestack") build.mesh.addObject(createSmokestack(landmark.x, landmark.z));
        else if (landmark.kind === "ship") build.mesh.addObject(createShip(landmark.x, landmark.z));
    }
    for (const poi of anchors.pois) build.mesh.addObject(createPoiMarker(poi));

    const builtProps = build.props.build(scene);
    objects.push(builtProps.group);
    build.props = null;
    // Fixed ground light of Phase 8: reflection streaks under the neon signs, the glow of shop windows.
    const neonStreaks = createNeonStreakTable(build.sink.neon);
    const shopGlows = createShopTable(city.buildings);
    flushBuildingEmitters(createEdgeStrips(city, NEON_COLORS));
    const holograms = createHolograms(createHologramSpots(city, NEON_COLORS));
    scene.add(holograms.mesh);
    objects.push(holograms.mesh);
    const cityMesh = build.mesh.build(scene);
    objects.push(cityMesh.group);
    build.mesh = null;
    const handles = propHandles;
    const asphaltMaterial = sharedMaterials.asphalt;
    const windows = build.windowMaterial;
    const neonSigns = build.neonMaterial;
    const waterBump = waterMaterial.bumpMap;
    const lamps = obstacles.filter((obstacle) => obstacle.type === "lamp");
    // What the planar reflection mirrors (render/reflection.js): windows and neon, lamp bulbs and roof beacons.
    const reflection = createReflectionSource(cityMesh.meshes, [windows, neonSigns], lamps, builtProps.batches);
    let visualTime = 0;
    const WINDOW_DAY = new THREE.Color(0.3, 0.42, 0.52);
    const WINDOW_NIGHT = new THREE.Color(2.4, 2.4, 2.4);

    /**
     * night: 0 (day) .. 1 (night), wet: 0 .. 1, still: reduced motion (no window flicker, frozen holograms). Cheap
     * enough to call every frame.
     */
    function updateVisuals(dt, night, wet, still = false) {
        visualTime += dt;
        // Wrapped: the shader hashes this clock, which must stay small.
        windowUniforms.uWindowTime.value = visualTime % 3600;
        windowUniforms.uWindowMotion.value = still ? 0 : 1;
        holograms.update(visualTime % 3600, still);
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
        // Margin 8 like the props: the crane cover check (game/cover.js) looks 7.2 m around a dock stack.
        obbs: buildGrid(obbs, 8),
    };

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
        buildings, obstacles, obbs, lamps, objects, pointsOfInterest: anchors.pois, districts: DISTRICTS,
        // Park footpaths (Hillside Park shortcuts), the roofed garage bays (cover zones) and the generated city.
        shortcutZones: city.paths, covers: city.garages, grid, city,
        // Gameplay places (world/anchors.js).
        anchors,
        updateVisuals, hideObstacle, restoreObstacles, cityMesh, props: builtProps,
        reflection, neonStreaks, shopGlows,
        manholes,
    };
}

/** A manhole cover: a flat disc on the road, merged into the city mesh. */
function addManhole({ x, z }) {
    const disc = new THREE.CircleGeometry(0.55, 10).rotateX(-Math.PI / 2).translate(x, OVERLAYS.roadMarking.top, z);
    build.mesh.addGeometry("flat", disc, flatSurface("#12161b", 0.45, 0.55), { count: false });
}

function createReflectionSource(meshes, materials, lamps, batches) {
    const color = new THREE.Color();
    const lampColors = new Float32Array(lamps.length * 3);
    lamps.forEach((lamp, i) => color.set(lamp.color).toArray(lampColors, i * 3));
    const beacons = [];
    const matrix = new THREE.Matrix4();
    for (const batch of batches) {
        if (!batch.userData.propPart?.startsWith("beacon") || !batch.material.isMeshBasicMaterial) continue;
        for (let i = 0; i < batch.count; i += 1) {
            batch.getMatrixAt(i, matrix);
            const e = matrix.elements;
            beacons.push({ x: e[12], y: e[13], z: e[14], material: batch.material });
        }
    }
    return { meshes: meshes.filter((mesh) => materials.includes(mesh.userData.cityBucket.standard)), lamps, lampColors, beacons };
}
