import { CONFIG } from "../config.js";
import { insideBuilding, seesIntoCover } from "../world/spatial.js";

/**
 * Road graph for police and racers. From a generated city (world/cityGen.js: `nodes` at every crossing, T-junction
 * and diagonal joint, `edges` along the roads) or, for a plain list of line coordinates, the full grid of their
 * crossings. Nodes carry `links` to their neighbours and their `index` in `graph.nodes`.
 *
 * The graph also owns its search state (Phase 4b): adjacency as flat arrays, typed score arrays stamped with a
 * generation counter, a binary-heap open list and a bucket grid for nearestNode. Built once, so searchPath,
 * nearestNode and nextWaypoint allocate nothing per call. A city source also lists its cover zones (garage bays) with the graph
 * node in front of each one (`graph.covers`, data for the Phase 5 search AI).
 */
export function buildRoadGraph(source = CONFIG.map.streets) {
    const graph = Array.isArray(source) ? buildGridGraph(source) : buildCityGraph(source);
    graph.nodes.forEach((node, index) => {
        node.index = index;
    });
    graph.search = createSearchState(graph.nodes);
    graph.buckets = createNodeBuckets(graph.nodes);
    graph.waypoint = { x: 0, z: 0 };
    // [x, z] of the point after the last waypoint of nextWaypoint (used to brake before a bend).
    graph.after = new Float64Array(2);
    graph.covers = Array.isArray(source) ? [] : (source.garages ?? []).map((cover) => ({ cover, node: nearestNode(graph, cover.x, cover.z) }));
    return graph;
}

function buildCityGraph(city) {
    const nodes = city.nodes.map((node) => ({ id: node.id, x: node.x, z: node.z, links: [] }));
    for (const edge of city.edges) {
        const a = nodes[edge.a];
        const b = nodes[edge.b];
        a.links.push(b);
        b.links.push(a);
    }
    return { nodes, size: nodes.length, streets: CONFIG.map.streets };
}

function buildGridGraph(streets) {
    const nodes = [];
    const size = streets.length;
    for (let i = 0; i < size; i += 1) {
        for (let j = 0; j < size; j += 1) {
            nodes.push({ id: i * size + j, i, j, x: streets[i], z: streets[j], links: [] });
        }
    }
    for (const node of nodes) {
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const ni = node.i + di;
            const nj = node.j + dj;
            if (ni < 0 || nj < 0 || ni >= size || nj >= size) continue;
            node.links.push(nodes[ni * size + nj]);
        }
    }
    return { nodes, size, streets };
}

/**
 * Preallocated A* state: CSR adjacency (linkStart/linkTo/linkCost), node coordinates, Float32 g scores and Int32
 * parents per node, valid only
 * where `stamp` equals the current generation (no reset between searches), `closedStamp` for finished nodes and
 * a binary min-heap of (f, node) entries with lazy deletion. Every relaxation pushes at most one entry, so
 * nodes + links entries always fit.
 */
function createSearchState(nodes) {
    const count = nodes.length;
    let linkCount = 0;
    for (const node of nodes) linkCount += node.links.length;
    const linkStart = new Int32Array(count + 1);
    const linkTo = new Int32Array(linkCount);
    const linkCost = new Float32Array(linkCount);
    let k = 0;
    for (let i = 0; i < count; i += 1) {
        const node = nodes[i];
        linkStart[i] = k;
        for (const next of node.links) {
            linkTo[k] = next.index;
            linkCost[k] = Math.hypot(next.x - node.x, next.z - node.z);
            k += 1;
        }
    }
    linkStart[count] = k;
    const heapSize = count + linkCount + 1;
    return {
        x: Float64Array.from(nodes, (node) => node.x),
        z: Float64Array.from(nodes, (node) => node.z),
        linkStart,
        linkTo,
        linkCost,
        g: new Float32Array(count),
        parent: new Int32Array(count),
        stamp: new Uint32Array(count),
        closedStamp: new Uint32Array(count),
        generation: 0,
        heapF: new Float32Array(heapSize),
        heapNode: new Int32Array(heapSize),
        heapLength: 0,
        // The last route as node indices (searchPath).
        path: new Int32Array(Math.max(1, count)),
    };
}

/** Next search generation; on the (theoretical) wrap-around the stamps are cleared once. */
function nextGeneration(search) {
    if (search.generation >= 0xfffffffe) {
        search.stamp.fill(0);
        search.closedStamp.fill(0);
        search.generation = 0;
    }
    search.generation += 1;
    return search.generation;
}

function heapPush(search, f, node) {
    const heapF = search.heapF;
    const heapNode = search.heapNode;
    let i = search.heapLength;
    search.heapLength += 1;
    while (i > 0) {
        const up = (i - 1) >> 1;
        if (heapF[up] <= f) break;
        heapF[i] = heapF[up];
        heapNode[i] = heapNode[up];
        i = up;
    }
    heapF[i] = f;
    heapNode[i] = node;
}

/** Removes the entry with the smallest f and returns its node index. */
function heapPop(search) {
    const heapF = search.heapF;
    const heapNode = search.heapNode;
    const top = heapNode[0];
    const length = search.heapLength - 1;
    search.heapLength = length;
    if (length === 0) return top;
    const f = heapF[length];
    const node = heapNode[length];
    let i = 0;
    for (;;) {
        let child = 2 * i + 1;
        if (child >= length) break;
        if (child + 1 < length && heapF[child + 1] < heapF[child]) child += 1;
        if (heapF[child] >= f) break;
        heapF[i] = heapF[child];
        heapNode[i] = heapNode[child];
        i = child;
    }
    heapF[i] = f;
    heapNode[i] = node;
    return top;
}

// Bucket grid for nearestNode: square cells of this edge length (m) over the node bounds.
const BUCKET_CELL = 40;

/** Nodes sorted into grid cells (CSR: cellStart per cell, cellNodes node indices in ascending order). */
function createNodeBuckets(nodes) {
    let minX = Infinity;
    let minZ = Infinity;
    let maxX = -Infinity;
    let maxZ = -Infinity;
    for (const node of nodes) {
        minX = Math.min(minX, node.x);
        minZ = Math.min(minZ, node.z);
        maxX = Math.max(maxX, node.x);
        maxZ = Math.max(maxZ, node.z);
    }
    if (!nodes.length) minX = minZ = maxX = maxZ = 0;
    const cols = Math.max(1, Math.floor((maxX - minX) / BUCKET_CELL) + 1);
    const rows = Math.max(1, Math.floor((maxZ - minZ) / BUCKET_CELL) + 1);
    const buckets = { minX, minZ, cols, rows, cell: BUCKET_CELL, cellStart: new Int32Array(cols * rows + 1), cellNodes: new Int32Array(nodes.length) };
    const cellOf = nodes.map((node) => bucketRow(buckets, node.z) * cols + bucketCol(buckets, node.x));
    for (const cell of cellOf) buckets.cellStart[cell + 1] += 1;
    for (let c = 0; c < cols * rows; c += 1) buckets.cellStart[c + 1] += buckets.cellStart[c];
    const fill = buckets.cellStart.slice(0, cols * rows);
    cellOf.forEach((cell, index) => {
        buckets.cellNodes[fill[cell]] = index;
        fill[cell] += 1;
    });
    return buckets;
}

function bucketCol(buckets, x) {
    return Math.min(buckets.cols - 1, Math.max(0, Math.floor((x - buckets.minX) / buckets.cell)));
}

function bucketRow(buckets, z) {
    return Math.min(buckets.rows - 1, Math.max(0, Math.floor((z - buckets.minZ) / buckets.cell)));
}

/**
 * The graph node closest to (x, z); on equal distance the one with the lower index (like a linear scan). Searches
 * the bucket grid ring by ring from the point's (clamped) cell and stops once no unvisited ring can hold a closer
 * node: every cell of ring r + 1 is at least r cells away from the point.
 */
export function nearestNode(graph, x, z) {
    const nodes = graph.nodes;
    const buckets = graph.buckets;
    if (!buckets || !Number.isFinite(x) || !Number.isFinite(z)) return nearestNodeLinear(nodes, x, z);
    const cx = bucketCol(buckets, x);
    const cz = bucketRow(buckets, z);
    const { cols, rows, cellStart, cellNodes, cell } = buckets;
    // Coordinates from the typed copies: node objects of different graphs differ in shape and field representation.
    const nodeX = graph.search.x;
    const nodeZ = graph.search.z;
    const maxRing = Math.max(cols, rows);
    let best = -1;
    let bestDist = Infinity;
    for (let ring = 0; ring <= maxRing; ring += 1) {
        const bound = (ring - 1) * cell;
        // Ring r can only hold nodes at least (r - 1) cells away; once the best is closer, it is final.
        if (best >= 0 && ring > 0 && bestDist < bound * bound) break;
        const z0 = cz - ring;
        const z1 = cz + ring;
        for (let row = Math.max(0, z0); row <= Math.min(rows - 1, z1); row += 1) {
            const edgeRow = row === z0 || row === z1;
            // Inner rows only touch the ring's left and right cells.
            const colStep = edgeRow ? 1 : Math.max(1, 2 * ring);
            for (let col = cx - ring; col <= cx + ring; col += colStep) {
                if (col < 0 || col >= cols) continue;
                const c = row * cols + col;
                for (let k = cellStart[c]; k < cellStart[c + 1]; k += 1) {
                    const index = cellNodes[k];
                    const dx = nodeX[index] - x;
                    const dz = nodeZ[index] - z;
                    const d = dx * dx + dz * dz;
                    if (d < bestDist || (d === bestDist && index < best)) {
                        bestDist = d;
                        best = index;
                    }
                }
            }
        }
    }
    return best >= 0 ? nodes[best] : nodes[0];
}

/** Linear scan (graphs without buckets, non-finite points): the first node with the smallest distance. */
export function nearestNodeLinear(nodes, x, z) {
    let best = nodes[0];
    let bestDist = Infinity;
    for (let i = 0; i < nodes.length; i += 1) {
        const node = nodes[i];
        const d = (node.x - x) ** 2 + (node.z - z) ** 2;
        if (d < bestDist) {
            bestDist = d;
            best = node;
        }
    }
    return best;
}

/**
 * A* over the road graph with a binary-heap open list and the graph's preallocated scores (Euclidean
 * heuristic, admissible and consistent because every edge is a straight road). Writes the node indices from
 * `start` to `goal` (inclusive) into `graph.search.path` and returns their count; 1 (just `start`) when the goal
 * cannot be reached. Allocates nothing: the hot callers (nextWaypoint) read the indices directly.
 */
export function searchPath(graph, start, goal) {
    const search = graph.search;
    const path = search.path;
    const startIndex = start.index;
    const goalIndex = goal.index;
    path[0] = startIndex;
    if (startIndex === goalIndex) return 1;
    const { x, z, linkStart, linkTo, linkCost, g, parent, stamp, closedStamp } = search;
    const generation = nextGeneration(search);
    const gx = x[goalIndex];
    const gz = z[goalIndex];
    search.heapLength = 0;
    g[startIndex] = 0;
    parent[startIndex] = -1;
    stamp[startIndex] = generation;
    heapPush(search, distance(x[startIndex] - gx, z[startIndex] - gz), startIndex);
    let found = false;
    while (search.heapLength > 0) {
        const current = heapPop(search);
        if (closedStamp[current] === generation) continue; // stale heap entry
        if (current === goalIndex) {
            found = true;
            break;
        }
        closedStamp[current] = generation;
        const base = g[current];
        for (let k = linkStart[current]; k < linkStart[current + 1]; k += 1) {
            const next = linkTo[k];
            if (closedStamp[next] === generation) continue;
            const tentative = base + linkCost[k];
            if (stamp[next] === generation && tentative >= g[next]) continue;
            stamp[next] = generation;
            g[next] = tentative;
            parent[next] = current;
            heapPush(search, tentative + distance(x[next] - gx, z[next] - gz), next);
        }
    }
    if (!found) return 1;
    // Count the parent chain, then write it back to front.
    let count = 0;
    for (let i = goalIndex; i !== -1; i = parent[i]) count += 1;
    let slot = count;
    for (let i = goalIndex; i !== -1; i = parent[i]) {
        slot -= 1;
        path[slot] = i;
    }
    return count;
}

/**
 * A* route as a node list from `start` to `goal` (inclusive), written into `out` (a new array by default);
 * `[start]` when the goal cannot be reached. The search is searchPath; only the result array is allocated.
 */
export function findPath(graph, start, goal, out = []) {
    const count = searchPath(graph, start, goal);
    const path = graph.search.path;
    const nodes = graph.nodes;
    // Written by index: emptying and refilling `out` would reallocate its backing store on every call.
    while (out.length > count) out.pop();
    for (let i = 0; i < count; i += 1) {
        if (i < out.length) out[i] = nodes[path[i]];
        else out.push(nodes[path[i]]);
    }
    return out;
}

// Math.hypot is a builtin call that boxes its arguments; the hot loop takes the plain root.
function distance(dx, dz) {
    return Math.sqrt(dx * dx + dz * dz);
}

/**
 * Samples the segment against buildings and container stacks; true when nothing blocks the view. With a
 * `halfWidth` (a car instead of a sight line) every sample needs that much room.
 */
export function hasLineOfSight(world, ax, az, bx, bz, step = 2.5, halfWidth = 0.2) {
    const dx = bx - ax;
    const dz = bz - az;
    const samples = Math.ceil(distance(dx, dz) / step);
    for (let i = 1; i < samples; i += 1) {
        const t = i / samples;
        if (insideBuilding(world, ax + dx * t, az + dz * t, halfWidth)) return false;
    }
    return true;
}

/**
 * Whether a watcher at (ax, az) sees a target at (bx, bz): a free line of sight and, when the target is in a
 * cover zone (`cover`, e.g. world.coverAt for the target), the watcher in front of its open side.
 */
export function seesTarget(world, ax, az, bx, bz, cover = null) {
    if (cover && !seesIntoCover(cover, ax, az)) return false;
    return hasLineOfSight(world, ax, az, bx, bz);
}

// A point this close (m) to the line between two linked nodes is on that road segment.
const SEGMENT_REACH = 7;

/**
 * The node ahead of a car that drives along a road segment, mid-way between two linked nodes (both farther than
 * `reachRadius`); null near a node, off the segments or heading across them.
 */
function nodeAhead(graph, x, z, heading, reachRadius) {
    const node = nearestNode(graph, x, z);
    const hx = Math.sin(heading);
    const hz = Math.cos(heading);
    let best = null;
    let bestAcross = SEGMENT_REACH;
    for (let i = 0; i < node.links.length; i += 1) {
        const other = node.links[i];
        const ex = other.x - node.x;
        const ez = other.z - node.z;
        const length = distance(ex, ez);
        if (length < 1e-6) continue;
        const along = ((x - node.x) * ex + (z - node.z) * ez) / length;
        if (along <= reachRadius || along >= length - reachRadius) continue;
        const across = Math.abs((x - node.x) * ez - (z - node.z) * ex) / length;
        const facing = (hx * ex + hz * ez) / length;
        if (across >= bestAcross || Math.abs(facing) < 0.5) continue;
        bestAcross = across;
        best = facing > 0 ? other : node;
    }
    return best;
}

/**
 * Next point a cop should steer to when it has no clear line to `target`: the first graph node on the
 * A* route that is not already reached. Falls back to the target itself on the same block. With the car's
 * `heading`, a cop mid-way on a road never gets the node behind it (POL-6). Writes {x, z} into
 * `out` (by default the graph's shared waypoint, so read it before the next call), the point after it into
 * `graph.after`, and allocates nothing.
 */
export function nextWaypoint(graph, fromX, fromZ, targetX, targetZ, reachRadius = 5, out = graph.waypoint, heading = NaN) {
    const goal = nearestNode(graph, targetX, targetZ);
    const ahead = Number.isNaN(heading) ? null : nodeAhead(graph, fromX, fromZ, heading, reachRadius);
    if (ahead) {
        const found = searchPath(graph, ahead, goal);
        const hx = ahead.x - fromX;
        const hz = ahead.z - fromZ;
        const length = distance(hx, hz) || 1;
        const along = ((targetX - fromX) * hx + (targetZ - fromZ) * hz) / length;
        const across = Math.abs((targetX - fromX) * hz - (targetZ - fromZ) * hx) / length;
        // The target itself lies on the way to that node.
        const direct = along > 0 && along < length && across < SEGMENT_REACH;
        const after = !direct && found > 1 ? graph.nodes[graph.search.path[1]] : null;
        out.x = direct ? targetX : ahead.x;
        out.z = direct ? targetZ : ahead.z;
        graph.after[0] = after ? after.x : targetX;
        graph.after[1] = after ? after.z : targetZ;
        return out;
    }
    const start = nearestNode(graph, fromX, fromZ);
    const count = searchPath(graph, start, goal);
    const { path, x, z } = graph.search;
    const reach2 = reachRadius * reachRadius;
    // Already on the way from the first node to the next one (or to the target): do not turn back to it.
    const first = path[0];
    // Joints and junctions can sit a few decimetres apart: the leg goes to the first node clearly past them.
    let next = 1;
    while (next < count - 1 && Math.abs(x[path[next]] - x[first]) + Math.abs(z[path[next]] - z[first]) < 2) next += 1;
    let ex;
    let ez;
    if (count > 1) {
        ex = x[path[next]] - x[first];
        ez = z[path[next]] - z[first];
    } else {
        ex = targetX - x[first];
        ez = targetZ - z[first];
    }
    const along = (fromX - x[first]) * ex + (fromZ - z[first]) * ez;
    const across = (fromX - x[first]) * ez - (fromZ - z[first]) * ex;
    // Within 30 degrees of that leg and within half a boulevard (8 m) of its line.
    const onLeg = along > 0 && along * along > 3 * across * across && across * across < 64 * (ex * ex + ez * ez);
    for (let i = onLeg ? next : 0; i < count; i += 1) {
        const index = path[i];
        const dx = x[index] - fromX;
        const dz = z[index] - fromZ;
        if (dx * dx + dz * dz > reach2) {
            out.x = x[index];
            out.z = z[index];
            // Plain branches: a ternary mixing a typed-array read and an argument would box the number.
            if (i + 1 < count) {
                graph.after[0] = x[path[i + 1]];
                graph.after[1] = z[path[i + 1]];
            } else {
                graph.after[0] = targetX;
                graph.after[1] = targetZ;
            }
            return out;
        }
    }
    out.x = targetX;
    out.z = targetZ;
    graph.after[0] = targetX;
    graph.after[1] = targetZ;
    return out;
}
