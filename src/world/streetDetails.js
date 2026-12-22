import { mulberry32 } from "../core/rng.js";
import { CITY_LINES, SURFACE, surfaceCodeAt } from "./cityGen.js";

/**
 * Placement of the Phase 8 city details, pure: roof objects, edge light strips, holograms and steaming manholes.
 * Every function draws from its own private stream seeded by the city seed, never from the world build stream or
 * the game stream, so the city and the simulation are the same with or without them. None of it collides.
 */

const SEEDS = Object.freeze({ roof: 0x5007, strip: 0x57e1, hologram: 0x4010, manhole: 0x3a11 });

export const ROOF_PARTS = Object.freeze(["roofVent", "roofTank", "roofAc"]);
/** Top of the roof slab over the body height (world/buildings.js). */
export const ROOF_TOP = 0.35;
const ROOF_MARGIN = 1.1;
const ROOF_SPACING = 2;

/** Buildings that get details: not the landmarks and not the garage walls. */
function detailed(city) {
    return city.buildings.filter((record) => !record.landmark && record.kind !== "garageWall");
}

/** Roof objects as { part, x, y, z, ry }: at most two per roof, clear of the edge and of an antenna. */
export function createRoofProps(city) {
    const random = mulberry32(city.seed ^ SEEDS.roof);
    const props = [];
    for (const record of detailed(city)) {
        const spanX = record.w - ROOF_MARGIN * 2;
        const spanZ = record.d - ROOF_MARGIN * 2;
        const count = Math.floor(random() * 2.6);
        if (spanX <= 0 || spanZ <= 0) continue;
        let placedX = Infinity;
        let placedZ = Infinity;
        for (let i = 0; i < count; i += 1) {
            const x = record.x + (random() - 0.5) * spanX;
            const z = record.z + (random() - 0.5) * spanZ;
            const roll = random();
            const ry = random() < 0.5 ? 0 : Math.PI / 2;
            if (record.antenna && Math.hypot(x - record.x, z - record.z) < 1.2) continue;
            if (Math.hypot(x - placedX, z - placedZ) < ROOF_SPACING) continue;
            const big = Math.min(spanX, spanZ) >= 2.5;
            const part = roll < 0.45 ? "roofVent" : roll < 0.62 && big ? "roofTank" : "roofAc";
            props.push({ part, x, y: record.h + ROOF_TOP, z, ry });
            placedX = x;
            placedZ = z;
        }
    }
    return props;
}

const STRIP_SHARE = 0.4;
const STRIP_THICKNESS = 0.14;
// The roof slab overhangs the walls by 0.45 m: the roof strip sits just off its front face.
const ROOF_LIP = 0.47;

/**
 * Light strips on some neon buildings, as quads for the neon bucket ({ x, y, z, ry, sx, sy, color }): either along
 * the front of the roof slab or up both front corners (+z, towards the camera).
 */
export function createEdgeStrips(city, colors) {
    const random = mulberry32(city.seed ^ SEEDS.strip);
    const strips = [];
    for (const record of detailed(city)) {
        if (!record.neon || random() >= STRIP_SHARE) continue;
        const base = colors[Math.floor(random() * colors.length)];
        const color = [base[0] * 0.7, base[1] * 0.7, base[2] * 0.7];
        if (random() < 0.55) {
            strips.push({ x: record.x, y: record.h + 0.18, z: record.z + record.d / 2 + ROOF_LIP, ry: 0, sx: record.w + 0.9, sy: STRIP_THICKNESS, color });
        } else {
            const height = Math.max(2, record.h - 3);
            for (const side of [-1, 1]) {
                strips.push({ x: record.x + side * (record.w / 2 - 0.1), y: 3 + height / 2, z: record.z + record.d / 2 + 0.06, ry: 0, sx: STRIP_THICKNESS, sy: height, color });
            }
        }
    }
    return strips;
}

export const MAX_HOLOGRAMS = 12;
/** A hologram hangs on a south facade from `bottom` (above every car) upwards. */
export const HOLOGRAM = Object.freeze({ bottom: 4.6, height: 4.2, maxWidth: 3.2, offset: 0.35, spacing: 24 });

/** At most MAX_HOLOGRAMS panels on Neon Core towers: { x, y, z, width, height, color, seed }. */
export function createHologramSpots(city, colors) {
    const random = mulberry32(city.seed ^ SEEDS.hologram);
    const candidates = detailed(city).filter((record) => record.district === "core" && record.neon && record.w >= 5 && record.h >= 10);
    for (let i = candidates.length - 1; i > 0; i -= 1) {
        const j = Math.floor(random() * (i + 1));
        [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
    }
    const spots = [];
    for (const record of candidates) {
        if (spots.length >= MAX_HOLOGRAMS) break;
        const z = record.z + record.d / 2 + HOLOGRAM.offset;
        if (spots.some((spot) => Math.hypot(spot.x - record.x, spot.z - z) < HOLOGRAM.spacing)) continue;
        spots.push({
            x: record.x,
            y: HOLOGRAM.bottom + HOLOGRAM.height / 2,
            z,
            width: Math.min(HOLOGRAM.maxWidth, record.w - 1.8),
            height: HOLOGRAM.height,
            color: colors[Math.floor(random() * colors.length)],
            seed: random(),
        });
    }
    return spots;
}

const MANHOLE_SHARE = 0.45;
const MANHOLE_LANE = 2.3;

/** Manhole covers on the road lines, a lane beside the centre and away from the crossings: { x, z }. */
export function createManholes(city) {
    const random = mulberry32(city.seed ^ SEEDS.manhole);
    const manholes = [];
    for (const lineX of CITY_LINES) {
        for (const lineZ of CITY_LINES) {
            if (random() >= MANHOLE_SHARE) continue;
            const alongX = random() < 0.5;
            const along = (14 + random() * 22) * (random() < 0.5 ? -1 : 1);
            const lane = random() < 0.5 ? -MANHOLE_LANE : MANHOLE_LANE;
            const x = lineX + (alongX ? along : lane);
            const z = lineZ + (alongX ? lane : along);
            if (surfaceCodeAt(city.surface, x, z) === SURFACE.road) manholes.push({ x, z });
        }
    }
    return manholes;
}
