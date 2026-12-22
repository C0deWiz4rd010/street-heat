import { findPath, nearestNode } from "../ai/police.js";

/** Length of the drive through `points` over the road graph (m), for the job timers. */
export function routeLength(graph, points) {
    let total = 0;
    for (let i = 1; i < points.length; i += 1) total += legLength(graph, points[i - 1], points[i]);
    return total;
}

/** True when p lies beyond node n0 towards n1: the route does not have to go back to n0. */
const beyond = (p, n0, n1) => (p.x - n0.x) * (n1.x - n0.x) + (p.z - n0.z) * (n1.z - n0.z) > 0;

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
