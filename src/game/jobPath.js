import { findPath, nearestNode, searchPath } from "../ai/police.js";
import { DIAGONAL, distanceToSegment, lineWidth } from "../world/cityGen.js";

/** Length of the drive through `points` over the road graph (m), for the job timers. */
export function routeLength(graph, points) {
    let total = 0;
    for (let i = 1; i < points.length; i += 1) total += legLength(graph, points[i - 1], points[i]);
    return total;
}

/** True when p lies beyond node n0 towards n1: the route does not have to go back to n0. */
const beyond = (p, n0, n1) => (p.x - n0.x) * (n1.x - n0.x) + (p.z - n0.z) * (n1.z - n0.z) > 0;

/**
 * True when p is on the road from a to b and already past a, so a shown route may leave a out. Beside that road
 * (e.g. a few metres towards the side the route turns to, mid-block) a stays: the way leads to the corner first.
 */
export function passed(p, ax, az, bx, bz) {
    if (!((p.x - ax) * (bx - ax) + (p.z - az) * (bz - az) > 0)) return false;
    const width = ax === bx ? lineWidth(ax) : az === bz ? lineWidth(az) : DIAGONAL.width;
    return distanceToSegment(p.x, p.z, ax, az, bx, bz) <= width / 2;
}

function legLength(graph, a, b) {
    const nodes = findPath(graph, nearestNode(graph, a.x, a.z), nearestNode(graph, b.x, b.z));
    if (nodes.length > 1 && beyond(a, nodes[0], nodes[1])) nodes.shift();
    if (nodes.length > 1 && beyond(b, nodes[nodes.length - 1], nodes[nodes.length - 2])) nodes.pop();
    let length = 0;
    let x = a.x;
    let z = a.z;
    for (const node of nodes) {
        length += Math.hypot(node.x - x, node.z - z);
        x = node.x;
        z = node.z;
    }
    return length + Math.hypot(b.x - x, b.z - z);
}

// A route keeps one waypoint more than is shown, so a passed one can be skipped until the next check.
const ROUTE_POINTS = 5;
// Road joints closer together than this (m) count as one waypoint.
const ROUTE_MIN_STEP = 4;

/**
 * The next waypoints of a drive, in reused buffers: `points` holds x, z pairs, `count` how many. `start` and `goal`
 * are the graph node indices and `x`, `z` the target of the last search; clear() forgets them.
 */
export function newRoute() {
    const route = {
        points: new Float64Array(ROUTE_POINTS * 2),
        count: 0,
        start: -1,
        goal: -1,
        x: NaN,
        z: NaN,
        searches: 0,
        clear() {
            route.count = 0;
            route.start = -1;
            route.goal = -1;
        },
    };
    return route;
}

/**
 * Searches the road path from `from` to `to` again when the nearest node of either end or (on the same nodes) the
 * target moved by more than a few metres; returns true when it did. The last waypoint of a short route is `to`
 * itself. Uses only the graph's search scratch and allocates nothing.
 */
export function updateRoute(route, graph, from, to) {
    const start = nearestNode(graph, from.x, from.z);
    const goal = nearestNode(graph, to.x, to.z);
    const moved = !(Math.abs(to.x - route.x) + Math.abs(to.z - route.z) <= ROUTE_MIN_STEP);
    if (start.index === route.start && goal.index === route.goal && !moved) return false;
    route.start = start.index;
    route.goal = goal.index;
    route.x = to.x;
    route.z = to.z;
    route.searches += 1;
    const length = searchPath(graph, start, goal);
    const { path } = graph.search;
    const nodes = graph.nodes;
    // On one block (a single node) there is nothing to go round: straight to the target.
    let first = length > 1 ? 0 : length;
    let end = length;
    if (end - first > 1) {
        const n0 = nodes[path[first]];
        const n1 = nodes[path[first + 1]];
        if (passed(from, n0.x, n0.z, n1.x, n1.z)) first += 1;
    }
    if (end - first > 1 && beyond(to, nodes[path[end - 1]], nodes[path[end - 2]])) end -= 1;
    const { points } = route;
    let count = 0;
    for (let i = first; i < end && count < ROUTE_POINTS; i += 1) {
        const node = nodes[path[i]];
        if (count > 0 && Math.abs(node.x - points[count * 2 - 2]) + Math.abs(node.z - points[count * 2 - 1]) < ROUTE_MIN_STEP) continue;
        points[count * 2] = node.x;
        points[count * 2 + 1] = node.z;
        count += 1;
    }
    if (count < ROUTE_POINTS) {
        points[count * 2] = to.x;
        points[count * 2 + 1] = to.z;
        count += 1;
    }
    route.count = count;
    return true;
}
