import * as THREE from "three";
import { build } from "./buildContext.js";
import { HEIGHTS, OVERLAYS } from "./heights.js";

/** Water geometry from the city records. */

// Water boxes get planar uv: one bump tile (repeated 3x by the texture) per 6 m, like the old 6.5 m basins.
const WATER_TILE = Object.freeze({ x: 6, z: 6 });

/** The open sea, dock basins, the park lake and the ponds (one shared water material). */
export function addWater(city, waterMaterial, materials, groundHalf) {
    addOpenSea(city, waterMaterial, groundHalf);
    for (const water of city.water) {
        if (water.kind === "sea") {
            const top = OVERLAYS.harborWater.top;
            build.mesh.addBox(waterMaterial, water.minX, water.maxX, water.minZ, water.maxZ, top - 0.05, top, undefined, { uvTile: WATER_TILE });
        } else {
            const top = OVERLAYS.dockWater.top;
            build.mesh.addBox(waterMaterial, water.minX, water.maxX, water.minZ, water.maxZ, HEIGHTS.block, top, undefined, { uvTile: WATER_TILE });
            const edge = new THREE.Mesh(new THREE.BoxGeometry(water.maxX - water.minX, 0.26, 0.28), materials.harborEdge);
            edge.position.set((water.minX + water.maxX) / 2, 0.18, water.maxZ + 0.3);
            edge.castShadow = true;
            build.mesh.addObject(edge);
        }
    }
    for (const lake of city.lakes) {
        // The lake lies on its park block's lawn, under the ponds and paths.
        const mesh = new THREE.Mesh(new THREE.CylinderGeometry(lake.radius, lake.radius, 0.06, 48), waterMaterial);
        mesh.scale.z = lake.scaleZ;
        mesh.position.set(lake.x, OVERLAYS.parkLake.top - 0.03, lake.z);
        build.mesh.addObject(mesh);
    }
    for (const pond of city.ponds) {
        // A pond sits half an overlay lower than the paths, so a path crossing it reads as a footbridge.
        const mesh = new THREE.Mesh(new THREE.CylinderGeometry(pond.r * 0.8, pond.r, 0.08, 22), waterMaterial);
        mesh.scale.z = pond.scaleZ;
        mesh.position.set(pond.x, OVERLAYS.pond.top - 0.04, pond.z);
        build.mesh.addObject(mesh);
    }
}

/**
 * Open sea past the map edge (out to the ground's border): the harbour does not end in a lawn. One box west of
 * the sea strips on the west edge, one north of those on the north edge (the docks' corner joins both).
 */
function addOpenSea(city, waterMaterial, groundHalf) {
    const edge = city.half + city.edge;
    if (groundHalf <= edge) return;
    const sea = city.water.filter((water) => water.kind === "sea");
    const west = sea.filter((water) => water.minX <= -edge + 1e-6);
    const north = sea.filter((water) => water.minZ <= -edge + 1e-6);
    const top = OVERLAYS.harborWater.top;
    const box = (minX, maxX, minZ, maxZ) => build.mesh.addBox(waterMaterial, minX, maxX, minZ, maxZ, top - 0.05, top, undefined, { uvTile: WATER_TILE });
    if (west.length) box(-groundHalf, -edge, -groundHalf, Math.max(...west.map((water) => water.maxZ)));
    if (north.length) box(-edge, Math.max(...north.map((water) => water.maxX)), -groundHalf, -edge);
}
