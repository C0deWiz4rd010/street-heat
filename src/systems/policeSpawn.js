import { CONFIG } from "../config.js";
import { insideBuilding, obstacleAt } from "../world/spatial.js";
import { random } from "../core/rng.js";

// Road edges at least this long (m) also offer their middle as a spawn spot: the crossings alone lie 75 m apart.
const MIN_MID_EDGE = 20;
// Spots this far ahead of the travel direction (cosine) or less count as behind or beside the player.
const BESIDE_DOT = 0.35;
// A leaving cop heads for a node this far (m) from itself.
const LEAVE_MIN = 40;
const LEAVE_MAX = 170;

/** The spawn spots: the city's spawn nodes and the middle of the longer road edges. Built once. */
function collectSpots(anchors, roadGraph) {
    const half = CONFIG.map.size / 2;
    const spots = [];
    const add = (x, z, node, dirX, dirZ) => {
        if (Math.abs(x) <= half && Math.abs(z) <= half) spots.push({ x, z, node, dirX, dirZ });
    };
    for (const anchor of anchors.spawnNodes) add(anchor.x, anchor.z, roadGraph.nodes[anchor.node], 0, 0);
    for (const node of roadGraph.nodes) {
        for (const link of node.links) {
            if (link.index < node.index) continue;
            const length = Math.hypot(link.x - node.x, link.z - node.z);
            if (length < MIN_MID_EDGE) continue;
            add((node.x + link.x) / 2, (node.z + link.z) / 2, null, (link.x - node.x) / length, (link.z - node.z) / length);
        }
    }
    return spots;
}

/** Heading along the road at `spot` that points most toward (goalX, goalZ). */
function roadHeading(spot, goalX, goalZ) {
    const toX = goalX - spot.x;
    const toZ = goalZ - spot.z;
    if (!spot.node) {
        const sign = spot.dirX * toX + spot.dirZ * toZ < 0 ? -1 : 1;
        return Math.atan2(spot.dirX * sign, spot.dirZ * sign);
    }
    let best = Math.atan2(toX, toZ);
    let bestDot = -Infinity;
    for (const link of spot.node.links) {
        const dx = link.x - spot.x;
        const dz = link.z - spot.z;
        const dot = (dx * toX + dz * toZ) / (Math.hypot(dx, dz) || 1);
        if (dot > bestDot) {
            bestDot = dot;
            best = Math.atan2(dx, dz);
        }
    }
    return best;
}

/**
 * Where cops appear and where they drive off to (POL-2, POL-10). `view.sees(x, z, radius)` is the gameplay
 * camera's frustum; `isBlocked(x, z, radius)` reports cars and props on a spot. Allocates nothing per call.
 */
export function createPoliceSpawner({ world, roadGraph, view, isBlocked }) {
    let spots = null;
    let candidates = null;

    function isValid(spot, radius) {
        // Margin over the body, so no corner of a new car shows at the screen edge.
        if (view.sees(spot.x, spot.z, radius + 2)) return false;
        if (insideBuilding(world, spot.x, spot.z, radius) || obstacleAt(world, spot.x, spot.z, radius)) return false;
        return !isBlocked(spot.x, spot.z, radius);
    }

    /** A random valid entry of candidates[from, from + count), or null; rejected entries are swapped out. */
    function pickFrom(from, count, radius) {
        while (count > 0) {
            const at = from + Math.floor(random() * count);
            const spot = spots[candidates[at]];
            if (isValid(spot, radius)) return spot;
            count -= 1;
            candidates[at] = candidates[from + count];
        }
        return null;
    }

    /**
     * A spawn spot CONFIG.police.spawnDistance..farSpawnDistance from the player, off screen, preferably behind
     * or beside the travel direction; null when there is none right now (the caller waits).
     */
    function pickSpot(player, radius) {
        if (!spots) {
            spots = collectSpots(world.anchors, roadGraph);
            candidates = new Int32Array(spots.length);
        }
        const min = CONFIG.police.spawnDistance;
        const max = CONFIG.police.farSpawnDistance;
        const moving = (player.speedMag ?? 0) > 3;
        const speed = moving ? Math.hypot(player.vx, player.vz) || 1 : 1;
        const fx = moving ? player.vx / speed : Math.sin(player.rotation);
        const fz = moving ? player.vz / speed : Math.cos(player.rotation);
        // Preferred spots fill the array from the front, spots ahead from the back.
        let preferred = 0;
        let ahead = 0;
        for (let i = 0; i < spots.length; i += 1) {
            const dx = spots[i].x - player.x;
            const dz = spots[i].z - player.z;
            const d2 = dx * dx + dz * dz;
            if (d2 < min * min || d2 > max * max) continue;
            if (dx * fx + dz * fz <= BESIDE_DOT * Math.sqrt(d2)) {
                candidates[preferred] = i;
                preferred += 1;
            } else {
                ahead += 1;
                candidates[spots.length - ahead] = i;
            }
        }
        return pickFrom(0, preferred, radius) ?? pickFrom(spots.length - ahead, ahead, radius);
    }

    /** The road node a retired cop drives to: far from the player, not too far from itself, off screen. */
    function leaveNode(agent, player) {
        const nodes = roadGraph.nodes;
        let best = nodes[0];
        let bestScore = -Infinity;
        for (let i = 0; i < nodes.length; i += 1) {
            const node = nodes[i];
            const own = Math.hypot(node.x - agent.x, node.z - agent.z);
            if (own < LEAVE_MIN || own > LEAVE_MAX) continue;
            const score = Math.hypot(node.x - player.x, node.z - player.z) - own * 0.8 - (view.sees(node.x, node.z, 3) ? 200 : 0);
            if (score > bestScore) {
                bestScore = score;
                best = node;
            }
        }
        return best;
    }

    return { pickSpot, roadHeading, leaveNode };
}
