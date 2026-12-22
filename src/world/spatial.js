import { CONFIG, POIS } from "../config.js";
import { clamp } from "../util/math.js";
import { CITY_SEED, getCity, lineWidth, nearestRoadPoint } from "./cityGen.js";
import { buildingsNear, circleTouchesObb, obbsNear, obstaclesNear, pushOutObbs } from "./collision.js";
import { random } from "../core/rng.js";

/**
 * Spatial queries of the built world (overlaps, push-outs, road snapping, cover zones). No three.js: the
 * world argument is the object world/build.js returns, or anything with the same collision lists.
 */

/** Whether a circle at (x, z) overlaps a building box or a container stack (oriented box). */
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
    const obbs = obbsNear(world, x, z);
    for (let i = 0; i < obbs.length; i += 1) {
        if (circleTouchesObb(obbs[i], x, z, radius)) return true;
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

/** The nearest road line coordinate to `value` (its middle). */
export function nearestStreet(value) {
    let best = CONFIG.map.streets[0];
    let bestDist = Infinity;
    for (const street of CONFIG.map.streets) {
        const dist = Math.abs(value - street);
        if (dist < bestDist) {
            bestDist = dist;
            best = street;
        }
    }
    return best;
}

/** The nearest road line coordinate to `value`, jittered across the lane (spawns on the line grid). */
export function snapStreet(value) {
    const best = nearestStreet(value);
    return best + (random() - 0.5) * lineWidth(best) * 0.55;
}

const roadPoint = { x: 0, z: 0, road: null };

// Open side of a garage bay per `side` (world/cityGen.js garages): the direction its entry faces.
const COVER_OPENING = { north: [0, -1], south: [0, 1], west: [-1, 0], east: [1, 0] };

// A watcher sees into a bay from in front of its open side within this distance (m).
const COVER_SIGHT_RANGE = 18;

/** The cover zone (roofed garage bay) at (x, z), or null. */
export function coverAt(world, x, z) {
    const covers = world.covers;
    if (!covers) return null;
    for (let i = 0; i < covers.length; i += 1) {
        const cover = covers[i];
        if (x >= cover.minX && x <= cover.maxX && z >= cover.minZ && z <= cover.maxZ) return cover;
    }
    return null;
}

/** Whether a watcher at (wx, wz) looks into the bay: in front of its open side and close enough. */
export function seesIntoCover(cover, wx, wz) {
    const [ox, oz] = COVER_OPENING[cover.side] ?? [0, 0];
    const dx = wx - cover.x;
    const dz = wz - cover.z;
    return dx * ox + dz * oz > 0 && dx * dx + dz * dz < COVER_SIGHT_RANGE * COVER_SIGHT_RANGE;
}

/**
 * The nearest point on any road of the city (lines, alleys, the diagonal) to (x, z), jittered across the road
 * by up to `jitter` of its width. Writes into and returns a shared scratch point {x, z, road}.
 */
export function snapToRoad(x, z, jitter = 0.55) {
    nearestRoadPoint(getCity(CITY_SEED, POIS), x, z, roadPoint);
    const road = roadPoint.road;
    const across = (random() - 0.5) * road.width * jitter;
    const length = Math.hypot(road.bx - road.ax, road.bz - road.az) || 1;
    // Across = the road direction turned by 90 degrees.
    roadPoint.x += (-(road.bz - road.az) / length) * across;
    roadPoint.z += ((road.bx - road.ax) / length) * across;
    return roadPoint;
}
