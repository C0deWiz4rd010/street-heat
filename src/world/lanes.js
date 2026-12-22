/**
 * Pure lane graph for the ambient traffic (Phase 4c): every edge of the generated city graph (world/cityGen.js)
 * becomes two directed lanes, one per driving direction, offset to the right (right-hand traffic) by an amount
 * that depends on the road class. A lane is trimmed back from its nodes; the gap across a junction is driven on a
 * quadratic curve (turnControl). No three.js, no DOM, so `npm test` runs it headless.
 */

/** Distance of the lane centre from the road centre line, per road class (the diagonal is an avenue). */
export const LANE_OFFSETS = Object.freeze({ boulevard: 3.5, avenue: 2.3, alley: 1.2 });
/** Spacing of the candidate spots for spawning and recycling along the lanes. */
export const LANE_SAMPLE_STEP = 6;
const TRIM_MARGIN = 1.5;
const TRIM_MARGIN_DIAGONAL = 3;
// A control point farther than this from the lane end would swing the curve out of the junction.
const MAX_CONTROL_REACH = 24;
/** City edges shorter than this are swallowed by the junction. */
const MIN_LANE_EDGE = 12;
const PICK_WEIGHTS = new Float64Array(16);

export function buildLaneGraph(city) {
    const { nodes, clusterOf, members, halves } = contractShortEdges(city);
    const edges = [];
    const laneEdges = new Map();
    for (const edge of city.edges) {
        const from = clusterOf[edge.a];
        const to = clusterOf[edge.b];
        if (from === to) continue;
        // One lane pair per pair of junctions: of parallel city edges the longest one is driven.
        const key = from < to ? from * nodes.length + to : to * nodes.length + from;
        const best = laneEdges.get(key);
        if (!best || edgeLength(city, edge) > edgeLength(city, best)) laneEdges.set(key, edge);
    }
    for (const edge of laneEdges.values()) {
        const road = city.roads[edge.road];
        for (const [start, end] of [[edge.a, edge.b], [edge.b, edge.a]]) {
            const a = city.nodes[start];
            const b = city.nodes[end];
            const length = edgeLength(city, edge);
            const directed = {
                id: edges.length,
                from: clusterOf[start],
                to: clusterOf[end],
                reverse: edges.length % 2 === 0 ? edges.length + 1 : edges.length - 1,
                roadClass: road.class,
                dx: (b.x - a.x) / length,
                dz: (b.z - a.z) / length,
                // The road centre line itself (the city nodes, not the junction centroids).
                ax: a.x,
                az: a.z,
                length,
                offset: LANE_OFFSETS[road.class],
                sx: 0,
                sz: 0,
                drive: 0,
                trimEnd: 0,
            };
            // Stop short of everything that belongs to the junction at that end.
            const trim = (id, dx, dz) => {
                const node = city.nodes[id];
                const junction = nodes[clusterOf[id]];
                let reach = 0;
                for (const m of members[clusterOf[id]]) {
                    reach = Math.max(reach, (city.nodes[m].x - node.x) * dx + (city.nodes[m].z - node.z) * dz + halves[m]);
                }
                return Math.min(length * 0.4, reach + (junction.diagonal ? TRIM_MARGIN_DIAGONAL : TRIM_MARGIN));
            };
            const head = trim(start, directed.dx, directed.dz);
            directed.trimEnd = trim(end, -directed.dx, -directed.dz);
            directed.drive = length - head - directed.trimEnd;
            // Right of a heading (dx, dz) is (-dz, dx): +x keeps to +z, +z keeps to -x.
            directed.sx = a.x + directed.dx * head - directed.dz * directed.offset;
            directed.sz = a.z + directed.dz * head + directed.dx * directed.offset;
            edges.push(directed);
            nodes[directed.from].out.push(directed.id);
        }
    }
    return { nodes, edges, samples: buildSamples(edges) };
}

function edgeLength(city, edge) {
    const a = city.nodes[edge.a];
    const b = city.nodes[edge.b];
    return Math.hypot(b.x - a.x, b.z - a.z);
}

/**
 * City nodes joined by a very short edge (the diagonal cutting close to a crossing) are one junction: a lane on
 * such a stub would have no room, and both ends would hand out right of way for the same spot. The city graph
 * itself stays as it is (police path search).
 */
function contractShortEdges(city) {
    const parent = city.nodes.map((_, i) => i);
    const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
    const halves = city.nodes.map(() => 0);
    const diagonal = city.nodes.map(() => false);
    for (const edge of city.edges) {
        const road = city.roads[edge.road];
        for (const id of [edge.a, edge.b]) {
            halves[id] = Math.max(halves[id], road.width / 2);
            if (road.kind === "diagonal") diagonal[id] = true;
        }
        if (edgeLength(city, edge) < MIN_LANE_EDGE) parent[find(edge.a)] = find(edge.b);
    }
    const nodes = [];
    const members = [];
    const ids = new Map();
    const clusterOf = city.nodes.map((_, i) => {
        const root = find(i);
        if (!ids.has(root)) {
            ids.set(root, nodes.length);
            nodes.push({ x: 0, z: 0, out: [], half: 0, diagonal: false });
            members.push([]);
        }
        members[ids.get(root)].push(i);
        return ids.get(root);
    });
    nodes.forEach((node, index) => {
        for (const m of members[index]) {
            node.x += city.nodes[m].x / members[index].length;
            node.z += city.nodes[m].z / members[index].length;
            node.half = Math.max(node.half, halves[m]);
            node.diagonal ||= diagonal[m];
        }
    });
    return { nodes, clusterOf, members, halves };
}

function buildSamples(edges) {
    const x = [];
    const z = [];
    const edgeIds = [];
    const along = [];
    for (const edge of edges) {
        // Not right before the junction: a fresh car has room to see it coming.
        for (let s = 1; s <= edge.drive - 6; s += LANE_SAMPLE_STEP) {
            x.push(edge.sx + edge.dx * s);
            z.push(edge.sz + edge.dz * s);
            edgeIds.push(edge.id);
            along.push(s);
        }
    }
    return { count: x.length, x: Float64Array.from(x), z: Float64Array.from(z), edge: Int32Array.from(edgeIds), s: Float64Array.from(along) };
}

/** Heading change between two directed edges: 1 straight on, 0 a right angle, -1 back. */
export function turnDot(graph, edgeId, nextId) {
    const a = graph.edges[edgeId];
    const b = graph.edges[nextId];
    return a.dx * b.dx + a.dz * b.dz;
}

/**
 * The lane a car takes after `edgeId`: straight on is most likely, alleys are less busy, very sharp turns (the
 * diagonal) are rare and turning back happens only at a dead end. `rng` returns [0, 1).
 */
export function chooseNextEdge(graph, edgeId, rng) {
    const edge = graph.edges[edgeId];
    const out = graph.nodes[edge.to].out;
    let total = 0;
    for (let i = 0; i < out.length; i += 1) {
        let weight = 0;
        if (out[i] !== edge.reverse) {
            const dot = turnDot(graph, edgeId, out[i]);
            weight = dot > 0.9 ? 3 : dot < -0.4 ? 0.05 : 1;
            if (graph.edges[out[i]].roadClass === "alley") weight *= 0.35;
        }
        PICK_WEIGHTS[i] = weight;
        total += weight;
    }
    if (total <= 0) return edge.reverse;
    let roll = rng() * total;
    for (let i = 0; i < out.length; i += 1) {
        roll -= PICK_WEIGHTS[i];
        if (roll < 0 && PICK_WEIGHTS[i] > 0) return out[i];
    }
    return edge.reverse;
}

/**
 * Control point of the junction curve from the end of lane `edgeId` to the start of lane `nextId`: where the two
 * lane lines cross (a tight right turn, a wide left turn), else the middle of the gap. Writes into out.cx/out.cz.
 */
export function turnControl(graph, edgeId, nextId, out) {
    const a = graph.edges[edgeId];
    const b = graph.edges[nextId];
    const ex = a.sx + a.dx * a.drive;
    const ez = a.sz + a.dz * a.drive;
    if (nextId === a.reverse) {
        out.cx = (ex + b.sx) / 2 + a.dx * a.trimEnd;
        out.cz = (ez + b.sz) / 2 + a.dz * a.trimEnd;
        return out;
    }
    const cross = a.dx * b.dz - a.dz * b.dx;
    if (Math.abs(cross) > 0.15) {
        const t = ((b.sx - ex) * b.dz - (b.sz - ez) * b.dx) / cross;
        const cx = ex + a.dx * t;
        const cz = ez + a.dz * t;
        // The crossing point must lie ahead on the way in and behind on the way out, else the curve doubles back.
        if (t > 0 && t < MAX_CONTROL_REACH && (b.sx - cx) * b.dx + (b.sz - cz) * b.dz > 0) {
            out.cx = cx;
            out.cz = cz;
            return out;
        }
    }
    out.cx = (ex + b.sx) / 2;
    out.cz = (ez + b.sz) / 2;
    return out;
}

// Two junction paths closer than this somewhere cross or merge.
const PATH_CLEARANCE = 3.4;
const PATH_POINTS = 13;
const pathScratch = new Float64Array(PATH_POINTS * 4);
const controlScratch = { cx: 0, cz: 0 };

function writeJunctionPath(graph, edgeId, nextId, at) {
    const a = graph.edges[edgeId];
    const b = graph.edges[nextId];
    turnControl(graph, edgeId, nextId, controlScratch);
    const x0 = a.sx + a.dx * a.drive;
    const z0 = a.sz + a.dz * a.drive;
    for (let i = 0; i < PATH_POINTS; i += 1) {
        const u = i / (PATH_POINTS - 1);
        const v = 1 - u;
        pathScratch[at + i * 2] = v * v * x0 + 2 * v * u * controlScratch.cx + u * u * b.sx;
        pathScratch[at + i * 2 + 1] = v * v * z0 + 2 * v * u * controlScratch.cz + u * u * b.sz;
    }
}

/**
 * Whether two movements through a junction (lane in, lane out) get in each other's way. Cars from the same lane
 * follow each other and never conflict.
 */
export function movementsConflict(graph, inA, outA, inB, outB) {
    if (inA === inB) return false;
    if (outA === outB) return true;
    writeJunctionPath(graph, inA, outA, 0);
    writeJunctionPath(graph, inB, outB, PATH_POINTS * 2);
    for (let i = 0; i < PATH_POINTS * 2; i += 2) {
        for (let j = PATH_POINTS * 2; j < PATH_POINTS * 4; j += 2) {
            const dx = pathScratch[i] - pathScratch[j];
            const dz = pathScratch[i + 1] - pathScratch[j + 1];
            if (dx * dx + dz * dz < PATH_CLEARANCE * PATH_CLEARANCE) return true;
        }
    }
    return false;
}

/**
 * The directed lane closest to (x, z) that runs in the direction of (hx, hz) (tests and placement). Returns
 * { edge, s, distance }.
 */
export function nearestLane(graph, x, z, hx, hz) {
    let best = { edge: 0, s: 0, distance: Infinity };
    for (const edge of graph.edges) {
        if (edge.dx * hx + edge.dz * hz < 0.7) continue;
        const s = Math.max(0, Math.min(edge.drive, (x - edge.sx) * edge.dx + (z - edge.sz) * edge.dz));
        const distance = Math.hypot(x - edge.sx - edge.dx * s, z - edge.sz - edge.dz * s);
        if (distance < best.distance) best = { edge: edge.id, s, distance };
    }
    return best;
}
