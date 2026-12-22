import { DISTRICTS, TAGS_PER_DISTRICT } from "../config.js";
import { generateTags } from "../progression.js";
import {
    BUILDING_PAD, CITY_HALF, CITY_LINES, CORE_HALF, SURFACE, districtCenter, districtIdAt, distanceToSegment, nearestRoadPoint, surfaceCodeAt,
} from "./cityGen.js";

/**
 * Anchor API (Phase 4b): the places gameplay uses, derived from a generated city (world/cityGen.js). Pure, no
 * three.js; every anchor has a stable id that follows from the generator alone (same seed, same ids).
 *
 *   anchors = getAnchors(city)
 *   anchors.pois                points of interest (garage, safehouse, ...) with their road access
 *   anchors.missionPoints[d]    mission targets per district, mid-block on a road, named after the street
 *   anchors.tagSpots            graffiti tags, ids `${district}-${n}`
 *   anchors.bossSites           mid-block points of the straight road lines (with their axis) per district
 *   anchors.eventSpots          every mid-block road point (events, races, mission pickups)
 *   anchors.spawnNodes          the road graph nodes with their district
 *   anchors.playerSpawn         the run start (the central boulevard crossing)
 */

export const MISSION_POINTS_PER_DISTRICT = 12;
// Road anchors keep this distance (m) to a POI lot.
const POI_GAP = 14;
// A road anchor needs an edge at least this long (mid-block, not squeezed between two joints).
const MIN_EDGE = 20;
// A road anchor lies inside its district: the district reaches this far (m) around it (half a boulevard), so
// the boulevards on the district borders carry none.
const DISTRICT_MARGIN = 8;
// A tag counts as reachable when a car (this radius) fits somewhere within TAG_REACH of it.
const CAR_RADIUS = 1.3;
const TAG_REACH = 3.4;

const cache = new WeakMap();

/** The anchors of `city`, built once per city object. */
export function getAnchors(city) {
    let anchors = cache.get(city);
    if (!anchors) {
        anchors = buildAnchors(city);
        cache.set(city, anchors);
    }
    return anchors;
}

export function buildAnchors(city) {
    const roadPoints = collectRoadPoints(city);
    const eventSpots = roadPoints.map((point, index) => ({ ...point, id: `${point.district}-spot-${index}`, kind: "eventSpot" }));
    const bossSites = roadPoints
        .filter((point) => point.axis === "x" || point.axis === "z")
        .map((point, index) => ({ ...point, id: `${point.district}-site-${index}`, kind: "bossSite" }));
    const missionPoints = {};
    for (const district of DISTRICTS) missionPoints[district.id] = pickMissionPoints(roadPoints, district.id);
    return {
        seed: city.seed,
        pois: city.pois.map((poi) => ({ ...poi, kind: "poi", district: districtIdAt(poi.x, poi.z), access: roadAccess(city, poi.x, poi.z) })),
        missionPoints,
        tagSpots: buildTagSpots(city),
        bossSites,
        eventSpots,
        spawnNodes: city.nodes.map((node) => ({ id: `node-${node.id}`, kind: "spawnNode", node: node.id, x: node.x, z: node.z, district: districtIdAt(node.x, node.z) })),
        playerSpawn: { x: 0, z: 0, rotation: 0 },
    };
}

// ---- Road points -------------------------------------------------------------------------------------------

/**
 * The middle of every road edge of the line roads and the diagonal (alleys are too narrow for a target) inside a
 * district, away from the POI lots. In edge order, so the order follows the generator.
 */
function collectRoadPoints(city) {
    const points = [];
    for (const edge of city.edges) {
        const road = city.roads[edge.road];
        if (road.kind === "alley" || edge.length < MIN_EDGE) continue;
        const a = city.nodes[edge.a];
        const b = city.nodes[edge.b];
        const x = (a.x + b.x) / 2;
        const z = (a.z + b.z) / 2;
        if (Math.abs(x) > CITY_HALF || Math.abs(z) > CITY_HALF) continue;
        const district = districtIdAt(x, z);
        if (!insideDistrict(district, x, z)) continue;
        if (city.pois.some((poi) => Math.hypot(poi.x - x, poi.z - z) < POI_GAP)) continue;
        points.push({
            x,
            z,
            district,
            road: road.id,
            roadName: road.name,
            roadClass: road.class,
            axis: road.along,
            edge: [edge.a, edge.b],
            access: { x, z },
        });
    }
    return points;
}

function insideDistrict(district, x, z) {
    const m = DISTRICT_MARGIN;
    return districtIdAt(x - m, z - m) === district && districtIdAt(x + m, z - m) === district
        && districtIdAt(x - m, z + m) === district && districtIdAt(x + m, z + m) === district;
}

/**
 * Mission points of one district: farthest-point sampling over its road points, starting next to the district
 * centre, so the points spread over the whole district. Named after their street (with a compass suffix when a
 * street carries two of them).
 */
function pickMissionPoints(roadPoints, districtId) {
    const own = roadPoints.filter((point) => point.district === districtId);
    if (!own.length) return [];
    const center = districtCenter(districtId);
    const picked = [nearestTo(own, center.x, center.z)];
    const gap = own.map((point) => Math.hypot(point.x - picked[0].x, point.z - picked[0].z));
    while (picked.length < Math.min(MISSION_POINTS_PER_DISTRICT, own.length)) {
        let best = -1;
        for (let i = 0; i < own.length; i += 1) if (best < 0 || gap[i] > gap[best]) best = i;
        const next = own[best];
        picked.push(next);
        for (let i = 0; i < own.length; i += 1) gap[i] = Math.min(gap[i], Math.hypot(own[i].x - next.x, own[i].z - next.z));
    }
    const names = new Set();
    return picked.map((point, index) => {
        let name = point.roadName;
        if (names.has(name)) name = `${point.roadName} ${compassSuffix(point, center)}`;
        for (let n = 2; names.has(name); n += 1) name = `${point.roadName} ${n}`;
        names.add(name);
        return { ...point, id: `${districtId}-mission-${index}`, kind: "missionPoint", name };
    });
}

function compassSuffix(point, center) {
    if (point.axis === "z") return point.z < center.z ? "Nord" : "Süd";
    return point.x < center.x ? "West" : "Ost";
}

function nearestTo(list, x, z, exclude = null) {
    let best = null;
    let bestD = Infinity;
    for (const item of list) {
        if (exclude?.has(item.id)) continue;
        const d = (item.x - x) * (item.x - x) + (item.z - z) * (item.z - z);
        if (d < bestD) {
            bestD = d;
            best = item;
        }
    }
    return best;
}

const roadEdgeCache = new WeakMap();

/** Edges per road id (for roadAccess), built once per city. */
function edgesByRoad(city) {
    let byRoad = roadEdgeCache.get(city);
    if (!byRoad) {
        byRoad = new Map();
        for (const edge of city.edges) {
            if (!byRoad.has(edge.road)) byRoad.set(edge.road, []);
            byRoad.get(edge.road).push(edge);
        }
        roadEdgeCache.set(city, byRoad);
    }
    return byRoad;
}

/**
 * Where (x, z) meets the road network: the nearest road point and the graph edge [a, b] it lies on (both node
 * ids, so a route can join the graph at either end).
 */
export function roadAccess(city, x, z) {
    const point = nearestRoadPoint(city, x, z, { x: 0, z: 0, road: null });
    let edge = null;
    let best = Infinity;
    for (const candidate of edgesByRoad(city).get(point.road.id) ?? []) {
        const a = city.nodes[candidate.a];
        const b = city.nodes[candidate.b];
        const d = distanceToSegment(point.x, point.z, a.x, a.z, b.x, b.z);
        if (d < best) {
            best = d;
            edge = candidate;
        }
    }
    return { x: point.x, z: point.z, road: point.road.id, edge: edge ? [edge.a, edge.b] : [] };
}

// ---- Tags --------------------------------------------------------------------------------------------------

/**
 * Graffiti tags (progression.generateTags on the city's collision boxes): ten per district, ids
 * `${district}-${n}`. Ground tags stay out of the water and the container stacks; every tag has a spot a car
 * fits on within TAG_REACH (the pickup radius is 4.2 m).
 */
function buildTagSpots(city) {
    const buildings = city.buildings.map((b) => ({ x: b.x, z: b.z, hw: b.w / 2 + BUILDING_PAD, hd: b.d / 2 + BUILDING_PAD, h: b.h }));
    const open = (x, z, r) => !inWater(city, x, z, r) && !inContainer(city, x, z, r);
    const carFits = (x, z) => open(x, z, CAR_RADIUS) && !buildings.some((b) => Math.abs(x - b.x) < b.hw + CAR_RADIUS && Math.abs(z - b.z) < b.hd + CAR_RADIUS);
    const reachable = (x, z) => {
        for (let k = 0; k < 16; k += 1) {
            const angle = (k / 16) * Math.PI * 2;
            if (carFits(x + Math.cos(angle) * TAG_REACH, z + Math.sin(angle) * TAG_REACH)) return true;
        }
        return false;
    };
    const blockCenters = CITY_LINES.slice(1).map((line, index) => (line + CITY_LINES[index]) / 2);
    return generateTags({
        buildings,
        districtIds: DISTRICTS.map((district) => district.id),
        districtIdOf: districtIdAt,
        perDistrict: TAGS_PER_DISTRICT,
        blockCenters,
        isOpen: (x, z) => open(x, z, 0.6),
        reachable,
    }).map((tag) => ({ ...tag, kind: "tagSpot", district: tag.districtId }));
}

export function inWater(city, x, z, r = 0) {
    if (surfaceCodeAt(city.surface, x, z) === SURFACE.sea) return true;
    for (const water of city.water) {
        if (x > water.minX - r && x < water.maxX + r && z > water.minZ - r && z < water.maxZ + r) return true;
    }
    for (const lake of city.lakes) if (Math.hypot(x - lake.x, (z - lake.z) / (lake.scaleZ ?? 1)) < lake.radius + r) return true;
    for (const pond of city.ponds) if (Math.hypot(x - pond.x, (z - pond.z) / (pond.scaleZ ?? 1)) < pond.r + r) return true;
    return false;
}

/** Container stacks as their bounding circles (conservative for the askew dock stacks). */
export function inContainer(city, x, z, r = 0) {
    for (const stack of city.containers) {
        if (Math.hypot(x - stack.x, z - stack.z) < Math.hypot(stack.hw, stack.hd) + r) return true;
    }
    return false;
}

// ---- Queries -----------------------------------------------------------------------------------------------

/** Anchors of one kind, optionally only those in `district`. */
export function anchorsOfKind(anchors, kind, district = null) {
    let list;
    if (kind === "missionPoint") list = district ? anchors.missionPoints[district] ?? [] : Object.values(anchors.missionPoints).flat();
    else if (kind === "poi") list = anchors.pois;
    else if (kind === "tagSpot") list = anchors.tagSpots;
    else if (kind === "bossSite") list = anchors.bossSites;
    else if (kind === "eventSpot") list = anchors.eventSpots;
    else if (kind === "spawnNode") list = anchors.spawnNodes;
    else throw new Error(`unknown anchor kind ${kind}`);
    return district && kind !== "missionPoint" ? list.filter((anchor) => anchor.district === district) : list;
}

// ---- Routes ------------------------------------------------------------------------------------------------

/**
 * Race checkpoints from (startX, startZ): a chain of the district's road spots, each about `step` m (at least
 * `minStep` m) from the last, so the race runs from street to street over the road graph.
 */
export function raceRoute(anchors, districtId, startX, startZ, count, { step = 95, minStep = 45 } = {}) {
    const spots = anchorsOfKind(anchors, "eventSpot", districtId);
    const used = new Set();
    const route = [];
    let x = startX;
    let z = startZ;
    for (let i = 0; i < count; i += 1) {
        let best = null;
        let bestScore = Infinity;
        for (const spot of spots) {
            if (used.has(spot.id)) continue;
            const d = Math.hypot(spot.x - x, spot.z - z);
            if (d < minStep) continue;
            const score = Math.abs(d - step);
            if (score < bestScore) {
                bestScore = score;
                best = spot;
            }
        }
        best ??= nearestTo(spots, x, z, used);
        if (!best) break;
        used.add(best.id);
        route.push({ id: best.id, name: best.roadName, x: best.x, z: best.z });
        x = best.x;
        z = best.z;
    }
    return route;
}
