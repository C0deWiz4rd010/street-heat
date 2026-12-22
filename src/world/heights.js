import { POIS } from "../config.js";
import { CITY_SEED, QUAY_EDGE, SIDEWALK_WIDTH, SURFACE, getCity, surfaceCodeAt } from "./cityGen.js";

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

/** Sidewalk ring width at the block edge (world/cityGen.js). */
export { SIDEWALK_WIDTH };

/** Top of an overlay on `parentTop`; `share` < 1 slots a layer between the parent and a full overlay. */
export function overlayTop(parentTop, share = 1) {
    return parentTop + HEIGHTS.overlay * share;
}

/**
 * Every overlay of the current map with its parent layer and its top height (one table for the mesh builders and the
 * tests: each overlay must lie above its parent). A share below 1 slots a layer under a full overlay: puddles
 * under the markings, ponds under the park paths (a path crossing a pond reads as a footbridge).
 */
export const OVERLAYS = Object.freeze({
    // The open sea beyond the docks quay (the road lines run over it like piers).
    harborWater: { parent: "ground", top: overlayTop(HEIGHTS.ground) },
    puddle: { parent: "road", top: overlayTop(HEIGHTS.road, 0.5) },
    roadMarking: { parent: "road", top: overlayTop(HEIGHTS.road) },
    crosswalk: { parent: "road", top: overlayTop(HEIGHTS.road) },
    // The park lake lies under the ponds (a pond that reaches into it does not z-fight) and the paths.
    parkLake: { parent: "block", top: overlayTop(HEIGHTS.block, 0.25) },
    pond: { parent: "block", top: overlayTop(HEIGHTS.block, 0.5) },
    parkPath: { parent: "block", top: overlayTop(HEIGHTS.block) },
    hazardStripe: { parent: "block", top: overlayTop(HEIGHTS.block) },
    dockWater: { parent: "block", top: overlayTop(HEIGHTS.block) },
    // The diagonal avenue crosses blocks (plazas, park lawns): it lies on them, above the road crossings, with
    // its centre dashes one half overlay higher (no path or pond reaches the diagonal).
    raisedRoad: { parent: "block", top: overlayTop(HEIGHTS.block, 0.5) },
    raisedMarking: { parent: "block", top: overlayTop(HEIGHTS.block) },
    // The roofed garage bays: their concrete floor over the lot.
    garageFloor: { parent: "block", top: overlayTop(HEIGHTS.block, 0.5) },
    scannerCore: { parent: "sidewalk", top: overlayTop(HEIGHTS.sidewalk) },
    lampPool: { parent: "sidewalk", top: HEIGHTS.lampPool },
});

/**
 * The active city's surface raster (world/cityGen.js). world/build.js installs the city it builds; until then (pure
 * tests, effects before the world) the default city with the configured POIs is used.
 */
let surface = null;

export function setSurfaceCity(city) {
    surface = city.surface;
}

function activeSurface() {
    if (!surface) surface = getCity(CITY_SEED, POIS).surface;
    return surface;
}

/** The docks quay: open sea west of and north of QUAY_EDGE inside the docks quarter (world/cityGen.js). */
export const HARBOR = Object.freeze({ quayEdge: QUAY_EDGE });

/** Whether (x, z) lies on the harbour's open water. */
export function harborWaterAt(x, z) {
    return surfaceCodeAt(activeSurface(), x, z) === SURFACE.sea;
}

/** Whether (x, z) lies on a road (lines, alleys and the raised diagonal). Pure and allocation-free. */
export function roadSurfaceAt(x, z) {
    const code = surfaceCodeAt(activeSurface(), x, z);
    return code === SURFACE.road || code === SURFACE.raisedRoad;
}

/**
 * Top height of the drivable surface at (x, z): road, raised diagonal, sidewalk ring, block surface, sea or
 * ground. Pure and allocation-free (skids and debris call it per mark and per particle).
 */
export function surfaceHeightAt(x, z) {
    const code = surfaceCodeAt(activeSurface(), x, z);
    if (code === SURFACE.road) return HEIGHTS.road;
    if (code === SURFACE.block) return HEIGHTS.block;
    if (code === SURFACE.sidewalk) return HEIGHTS.sidewalk;
    if (code === SURFACE.raisedRoad) return OVERLAYS.raisedRoad.top;
    if (code === SURFACE.sea) return OVERLAYS.harborWater.top;
    return HEIGHTS.ground;
}
