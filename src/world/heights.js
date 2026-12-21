import { CONFIG, DISTRICTS } from "../config.js";

/**
 * Height ladder of the flat world (GPU-R7, GPU-M5): every ground layer has a fixed top height, and overlays
 * (paths, water, stripes, markings) sit OVERLAY above their parent layer. Nothing flat shares a height with
 * the layer under it, so there is no z-fighting and nothing is buried under a block or the ground.
 *
 * ground 0  <  road 0.06  <  block 0.10  <  sidewalk 0.16  <  lamp pool / splats 0.20
 */
export const HEIGHTS = Object.freeze({
    /** Top of the grass ground plane. */
    ground: 0,
    /** Top of the asphalt. */
    road: 0.06,
    /** Top of a block surface (plaza, lot, park lawn, dock). */
    block: 0.1,
    /** Top of the sidewalk ring around a (non-park) block. */
    sidewalk: 0.16,
    /** An overlay sits this far above its parent layer. */
    overlay: 0.02,
    /** Additive ground light (lamp pools, splats): above every flat layer. */
    lampPool: 0.2,
});

/** Sidewalk ring width at the block edge (world.js addStreetFurniture). */
export const SIDEWALK_WIDTH = 1.1;

/** Top of an overlay on `parentTop`; `share` < 1 slots a layer between the parent and a full overlay. */
export function overlayTop(parentTop, share = 1) {
    return parentTop + HEIGHTS.overlay * share;
}

/**
 * Every overlay of the current map with its parent layer and its top height (one table for world.js and the
 * tests: each overlay must lie above its parent). A share below 1 slots a layer under a full overlay: puddles
 * under the markings, ponds under the park paths (a path crossing a pond reads as a footbridge).
 */
export const OVERLAYS = Object.freeze({
    harborWater: { parent: "ground", top: overlayTop(HEIGHTS.ground) },
    // The dock-grey quay between the harbour roads and blocks, next to the open water (never overlapping it).
    harborQuay: { parent: "ground", top: overlayTop(HEIGHTS.ground) },
    puddle: { parent: "road", top: overlayTop(HEIGHTS.road, 0.5) },
    roadMarking: { parent: "road", top: overlayTop(HEIGHTS.road) },
    crosswalk: { parent: "road", top: overlayTop(HEIGHTS.road) },
    // The park lake lies under the ponds (a pond that reaches into it does not z-fight) and the paths.
    parkLake: { parent: "block", top: overlayTop(HEIGHTS.block, 0.25) },
    pond: { parent: "block", top: overlayTop(HEIGHTS.block, 0.5) },
    parkPath: { parent: "block", top: overlayTop(HEIGHTS.block) },
    hazardStripe: { parent: "block", top: overlayTop(HEIGHTS.block) },
    dockWater: { parent: "block", top: overlayTop(HEIGHTS.block) },
    scannerCore: { parent: "sidewalk", top: overlayTop(HEIGHTS.sidewalk) },
    lampPool: { parent: "sidewalk", top: HEIGHTS.lampPool },
});

const HALF_STREET = CONFIG.map.streetWidth / 2;
const HALF_BLOCK = CONFIG.map.blockSize / 2;
// Roads run 8 m past the map edge on both ends (world.js road length = size + 16).
const ROAD_HALF_LENGTH = (CONFIG.map.size + 16) / 2;
// The ground plane reaches 16 m past the map edge on every side (world.js).
const GROUND_HALF = CONFIG.map.size / 2 + 16;

/**
 * The harbour quadrant (x and z below -HALF_STREET): open sea west of and north of the quay edge, out to the
 * ground edge; the quay (dock grey) between the quay edge and the central roads. The quay edge lies past the
 * outer road and its street lamps (8.8 m beyond the road centre), so no lamp stands in the water; the moored
 * ship (world.js createShip) floats beyond it.
 */
export const HARBOR = Object.freeze({
    inner: -HALF_STREET,
    quayEdge: -63,
    outer: -GROUND_HALF,
});

/** Whether (x, z) lies on the harbour's open water (west or north of the quay edge). */
export function harborWaterAt(x, z) {
    if (x > HARBOR.inner || z > HARBOR.inner || x < HARBOR.outer || z < HARBOR.outer) return false;
    return x < HARBOR.quayEdge || z < HARBOR.quayEdge;
}

function nearestWithin(value, centers, halfSize) {
    for (let i = 0; i < centers.length; i += 1) {
        const d = value - centers[i];
        if (d >= -halfSize && d <= halfSize) return centers[i];
    }
    return null;
}

function isParkAt(x, z) {
    const sx = x < 0 ? -1 : 1;
    const sz = z < 0 ? -1 : 1;
    for (let i = 0; i < DISTRICTS.length; i += 1) {
        const district = DISTRICTS[i];
        if (district.x === sx && district.z === sz) return district.id === "park";
    }
    return false;
}

/**
 * Top height of the drivable surface at (x, z): road, sidewalk ring, block surface or ground.
 * Pure and allocation-free (skids and debris call it per mark and per particle).
 */
export function surfaceHeightAt(x, z) {
    const { streets, blockCenters } = CONFIG.map;
    if (Math.abs(z) <= ROAD_HALF_LENGTH && nearestWithin(x, streets, HALF_STREET) !== null) return HEIGHTS.road;
    if (Math.abs(x) <= ROAD_HALF_LENGTH && nearestWithin(z, streets, HALF_STREET) !== null) return HEIGHTS.road;
    const bx = nearestWithin(x, blockCenters, HALF_BLOCK);
    const bz = bx === null ? null : nearestWithin(z, blockCenters, HALF_BLOCK);
    if (bx === null || bz === null) return HEIGHTS.ground;
    const edge = HALF_BLOCK - SIDEWALK_WIDTH;
    if ((Math.abs(x - bx) >= edge || Math.abs(z - bz) >= edge) && !isParkAt(bx, bz)) return HEIGHTS.sidewalk;
    return HEIGHTS.block;
}
