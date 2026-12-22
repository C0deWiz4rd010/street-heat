import * as THREE from "three";
import { build, flatSurface, groundQuad } from "./buildContext.js";
import { CITY_HALF, CITY_LINES, ROAD_OVERRUN, landOf, lineWidth } from "./cityGen.js";
import { HEIGHTS, OVERLAYS, SIDEWALK_WIDTH } from "./heights.js";

/** Flat ground geometry from the city records: roads, markings, blocks, sidewalks, paths and stripes. */

const ROAD_TILE = 6;

/** Ground surface colour per block kind (vertex colour of the flat bucket). */
const BLOCK_COLORS = Object.freeze({
    towers: "#909da9",
    plaza: "#8e98a2",
    landmark: "#8e98a2",
    rowhouses: "#86786b",
    edgeRow: "#86786b",
    yard: "#74685a",
    railyard: "#6b6256",
    dock: "#64707c",
    sea: "#64707c",
    park: "#3d7140",
    lake: "#3d7140",
    villa: "#467a45",
    forest: "#335f37",
});

const SIDEWALK_COLORS = Object.freeze({ docks: "#7c8791", oldtown: "#a08f7c", foundry: "#8f8a80" });

/**
 * Asphalt: the road lines along z run through, the lines along x stop at every crossing, alleys stop at the
 * roads they join, so no two road tops overlap (they share HEIGHTS.road). The diagonal lies on the blocks a
 * half overlay higher (OVERLAYS.raisedRoad), cut into short pieces so every piece culls with its chunk.
 */
export function addRoads(city) {
    const reach = CITY_HALF + ROAD_OVERRUN;
    const crossings = [-reach, ...CITY_LINES.flatMap((line) => [line - lineWidth(line) / 2, line + lineWidth(line) / 2]), reach];
    for (const road of city.roads) {
        const half = road.width / 2;
        if (road.kind === "line") {
            if (road.along === "z") {
                build.mesh.addBox("asphalt", road.at - half, road.at + half, -reach, reach, HEIGHTS.ground, HEIGHTS.road, undefined, { uvTile: { x: road.width, z: ROAD_TILE } });
            } else {
                for (let i = 0; i < crossings.length; i += 2) {
                    build.mesh.addBox("asphalt", crossings[i], crossings[i + 1], road.at - half, road.at + half, HEIGHTS.ground, HEIGHTS.road, undefined, { uvTile: { x: ROAD_TILE, z: road.width } });
                }
            }
            addRoadMarkings(road);
        } else if (road.kind === "alley") {
            addAlley(city, road);
        } else {
            addDiagonal(road);
        }
    }
    addCrosswalks();
}

/** An alley between the road edges it joins; the second alley of an Old Town block stops at the first one. */
function addAlley(city, road) {
    const half = road.width / 2;
    const from = Math.min(road.along === "z" ? road.az : road.ax, road.along === "z" ? road.bz : road.bx);
    const to = Math.max(road.along === "z" ? road.az : road.ax, road.along === "z" ? road.bz : road.bx);
    const cuts = [from + lineWidth(from) / 2, to - lineWidth(to) / 2];
    if (road.along === "x") {
        for (const other of city.roads) {
            if (other.kind !== "alley" || other.along !== "z") continue;
            const z0 = Math.min(other.az, other.bz);
            const z1 = Math.max(other.az, other.bz);
            if (other.at > cuts[0] && other.at < cuts[1] && road.at > z0 && road.at < z1) cuts.splice(1, 0, other.at - other.width / 2, other.at + other.width / 2);
        }
    }
    for (let i = 0; i < cuts.length; i += 2) {
        if (road.along === "z") build.mesh.addBox("asphalt", road.at - half, road.at + half, cuts[i], cuts[i + 1], HEIGHTS.ground, HEIGHTS.road, ALLEY_SURFACE, { uvTile: { x: road.width, z: ROAD_TILE } });
        else build.mesh.addBox("asphalt", cuts[i], cuts[i + 1], road.at - half, road.at + half, HEIGHTS.ground, HEIGHTS.road, ALLEY_SURFACE, { uvTile: { x: ROAD_TILE, z: road.width } });
    }
}

// Alleys are a shade darker and rougher than the main roads (vertex colour on the asphalt bucket).
const ALLEY_SURFACE = Object.freeze({ color: new THREE.Color("#b8b2a8") });

const DIAGONAL_PIECES = 16;

function addDiagonal(road) {
    const dx = road.bx - road.ax;
    const dz = road.bz - road.az;
    const length = Math.hypot(dx, dz);
    const yaw = Math.atan2(dx, dz);
    const piece = length / DIAGONAL_PIECES;
    const top = OVERLAYS.raisedRoad.top;
    for (let i = 0; i < DIAGONAL_PIECES; i += 1) {
        const t = (i + 0.5) / DIAGONAL_PIECES;
        const geometry = new THREE.BoxGeometry(road.width, top - HEIGHTS.ground, piece + 0.02).rotateY(yaw).translate(road.ax + dx * t, top / 2, road.az + dz * t);
        build.mesh.addGeometry("asphalt", geometry, {}, { count: i === 0 });
    }
    // Centre dashes every 6 m along the diagonal.
    const line = sharedMarkingSurface();
    const markTop = OVERLAYS.raisedMarking.top;
    for (let s = 6; s < length - 6; s += 6) {
        const t = s / length;
        build.mesh.addGeometry("flat", groundQuad(0.22, MARKING_LENGTH, road.ax + dx * t, markTop, road.az + dz * t, yaw), line, { count: false });
    }
}

const MARKING_LENGTH = 2.8;

/** Dashed centre line as overlay quads on a road line; dashes that would lie in a crossing are left out. */
function addRoadMarkings(road) {
    const line = sharedMarkingSurface();
    const top = OVERLAYS.roadMarking.top;
    const reach = CITY_HALF + ROAD_OVERRUN;
    let first = true;
    for (let value = -reach + 3; value <= reach - 3; value += 6) {
        if (CITY_LINES.some((other) => Math.abs(value - other) < lineWidth(other) / 2 + MARKING_LENGTH / 2)) continue;
        const geometry = road.along === "z" ? groundQuad(0.22, MARKING_LENGTH, road.at, top, value) : groundQuad(MARKING_LENGTH, 0.22, value, top, road.at);
        build.mesh.addGeometry("flat", geometry, line, { count: first });
        first = false;
    }
}

let markingSurface = null;

function sharedMarkingSurface() {
    markingSurface ??= flatSurface("#eee9da", 0.5, 0);
    return markingSurface;
}

/** Zebra crossings on all four arms of every line crossing inside the map. */
function addCrosswalks() {
    const crosswalk = flatSurface("#d8d4c6", 0.6, 0);
    const top = OVERLAYS.crosswalk.top;
    let first = true;
    for (const sx of CITY_LINES) {
        for (const sz of CITY_LINES) {
            const wx = lineWidth(sx);
            const wz = lineWidth(sz);
            // Bars across the x-line's road (arms north and south of the crossing), then across the z-line's road.
            const barsX = Math.floor(wx / 0.95);
            const barsZ = Math.floor(wz / 0.95);
            for (const dir of [-1, 1]) {
                for (let i = 0; i < barsX; i += 1) {
                    const across = (i - (barsX - 1) / 2) * 0.95;
                    build.mesh.addGeometry("flat", groundQuad(0.5, 1.7, sx + across, top, sz + dir * (wz / 2 + 1.5)), crosswalk, { count: first });
                    first = false;
                }
                for (let i = 0; i < barsZ; i += 1) {
                    const across = (i - (barsZ - 1) / 2) * 0.95;
                    build.mesh.addGeometry("flat", groundQuad(1.7, 0.5, sx + dir * (wx / 2 + 1.5), top, sz + across), crosswalk, { count: false });
                }
            }
        }
    }
}

/** Block slabs (ground up to HEIGHTS.block) and the sidewalk rings (block top up to HEIGHTS.sidewalk). */
export function addBlockSurfaces(city) {
    const ring = SIDEWALK_WIDTH;
    for (const block of city.blocks) {
        const surface = flatSurface(BLOCK_COLORS[block.kind] ?? "#909da9", block.kind === "park" || block.kind === "forest" ? 0.94 : 0.85, 0.05);
        const shade = flatSurface(SIDEWALK_COLORS[block.district] ?? "#9a978f", 0.78, 0.02);
        for (const sub of block.subBlocks) {
            const land = landOf(sub, city);
            if (!land) continue;
            build.mesh.addBox("flat", land.minX, land.maxX, land.minZ, land.maxZ, HEIGHTS.ground, HEIGHTS.block, surface);
            if (!block.sidewalk) continue;
            const bottom = HEIGHTS.block;
            const top = HEIGHTS.sidewalk;
            build.mesh.addBox("flat", land.minX, land.maxX, land.minZ, land.minZ + ring, bottom, top, shade);
            build.mesh.addBox("flat", land.minX, land.maxX, land.maxZ - ring, land.maxZ, bottom, top, shade);
            build.mesh.addBox("flat", land.minX, land.minX + ring, land.minZ + ring, land.maxZ - ring, bottom, top, shade);
            build.mesh.addBox("flat", land.maxX - ring, land.maxX, land.minZ + ring, land.maxZ - ring, bottom, top, shade);
        }
    }
    const pathSurface = flatSurface("#b8ac92", 0.88, 0.04);
    const pathTop = OVERLAYS.parkPath.top;
    for (const path of city.paths) build.mesh.addBox("flat", path.minX, path.maxX, path.minZ, path.maxZ, pathTop - 0.04, pathTop, pathSurface);
}

// Hazard stripes as alternating yellow/black bands of vertex colour (was a texture: 9 repeats of 2 + 2 bands).
const HAZARD_YELLOW = flatSurface("#e8b923", 0.7, 0.04);

const HAZARD_BLACK = flatSurface("#16181b", 0.7, 0.04);
const HAZARD_BANDS = 36;

/** Hazard stripes lie on the lot as an overlay: alternating yellow/black bands along `axis`. */
export function addHazardStripe(stripe) {
    const band = stripe.length / HAZARD_BANDS;
    const top = OVERLAYS.hazardStripe.top;
    for (let i = 0; i < HAZARD_BANDS; i += 1) {
        const along = -stripe.length / 2 + (i + 0.5) * band;
        const geometry = stripe.axis === "z"
            ? groundQuad(0.28, band, stripe.x, top, stripe.z + along)
            : groundQuad(band, 0.28, stripe.x + along, top, stripe.z);
        build.mesh.addGeometry("flat", geometry, i % 2 ? HAZARD_BLACK : HAZARD_YELLOW, { count: i === 0 });
    }
}
