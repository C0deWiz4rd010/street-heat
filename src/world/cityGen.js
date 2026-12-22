import { mulberry32 } from "../core/rng.js";

/**
 * Pure, seeded city generator (Phase 4b). No three.js, no DOM: the output is plain data that world/build.js turns into
 * meshes (cityMesh chunks, instanced props), collision boxes and the police road graph.
 *
 * Layout (640 x 640 m, x east, z south, the map edge at +-CITY_HALF):
 * - Nine full-length road lines per axis, 75 m apart (CITY_LINES). The lines at 0 and +-150 are boulevards
 *   (16 m), the others avenues (10 m). Alleys (5 m) split blocks; one diagonal avenue runs from the city centre
 *   to the north-east corner of Hillside Park.
 * - Five districts: Neon Core in the middle (|x|, |z| < 150), around it Docks (north-west, open sea beyond the
 *   quay), Hillside Park (north-east), Foundry (south-west) and Old Town (south-east).
 * - Blocks between the lines, the outer ring between the perimeter roads and the ground edge. Each block gets a
 *   kind by district (towers, row houses, yards, docks, parks, a lake, villas, plazas) and its buildings, props,
 *   container stacks, overlays and ground-level roofed garage entries (cover zones).
 * - A 0.5 m surface raster (ground / road / block / sidewalk / sea / raised road) answers "what is under (x, z)"
 *   in O(1) without allocation (heights.js, the vehicle surface).
 *
 * Everything comes from one mulberry32 stream: the same seed gives the same city (cityHash), another seed
 * another one. The road lines stay fixed (the traffic still drives on the line grid until Phase 4c); alleys,
 * block kinds, buildings, props, garages and names follow the seed.
 */

export const CITY_SEED = 0x57ee7;
export const CITY_SIZE = 640;
export const CITY_HALF = CITY_SIZE / 2;
/** The ground reaches this far past the map edge on every side; the road lines run 8 m past it. */
export const CITY_EDGE = 16;
export const ROAD_OVERRUN = 8;
export const CITY_LINES = Object.freeze([-300, -225, -150, -75, 0, 75, 150, 225, 300]);
export const CORE_HALF = 150;
export const ROAD_CLASSES = Object.freeze({
    boulevard: Object.freeze({ width: 16 }),
    avenue: Object.freeze({ width: 10 }),
    alley: Object.freeze({ width: 5 }),
});
const BOULEVARD_LINES = Object.freeze([-150, 0, 150]);
/** Sidewalk ring at the edge of every built block (parks, the lake, the sea and the forest have none). */
export const SIDEWALK_WIDTH = 2.2;
/** The diagonal avenue: from the central crossing to the north-east corner of Hillside Park. */
export const DIAGONAL = Object.freeze({ ax: 0, az: 0, bx: 300, bz: -300, width: ROAD_CLASSES.avenue.width });
/** Docks quay edge: open sea beyond (west of x and north of z) inside the docks quarter. */
export const QUAY_EDGE = -310;
/**
 * Collision boxes reach the roof edge the top-down camera sees (the roof overhangs 0.45 m), not 0.8 m beyond the
 * walls (DRIVE-7). world/build.js pads every building record by this; the anchors (world/anchors.js) use the same boxes.
 */
export const BUILDING_PAD = 0.45;

export const DISTRICT_IDS = Object.freeze(["core", "docks", "hillside", "foundry", "oldtown"]);

/** District at (x, z): Neon Core in the middle, the four quarters around it. Pure and allocation-free. */
export function districtIdAt(x, z) {
    if (x > -CORE_HALF && x < CORE_HALF && z > -CORE_HALF && z < CORE_HALF) return "core";
    if (x < 0) return z < 0 ? "docks" : "foundry";
    return z < 0 ? "hillside" : "oldtown";
}

/**
 * Bounding rectangle of a district (the quarters include the corner the core cuts out; sample and check with
 * districtIdAt). Map edge to map edge.
 */
export function districtBounds(id) {
    const h = CITY_HALF;
    if (id === "core") return { minX: -CORE_HALF, maxX: CORE_HALF, minZ: -CORE_HALF, maxZ: CORE_HALF };
    if (id === "docks") return { minX: -h, maxX: 0, minZ: -h, maxZ: 0 };
    if (id === "hillside") return { minX: 0, maxX: h, minZ: -h, maxZ: 0 };
    if (id === "foundry") return { minX: -h, maxX: 0, minZ: 0, maxZ: h };
    return { minX: 0, maxX: h, minZ: 0, maxZ: h };
}

/** Centre of a district's own area (the middle of the quarter outside the core). */
export function districtCenter(id) {
    if (id === "core") return { x: 0, z: 0 };
    const r = (CORE_HALF + CITY_HALF) / 2;
    if (id === "docks") return { x: -r, z: -r };
    if (id === "hillside") return { x: r, z: -r };
    if (id === "foundry") return { x: -r, z: r };
    return { x: r, z: r };
}

export function lineClass(value) {
    return BOULEVARD_LINES.includes(value) ? "boulevard" : "avenue";
}

export function lineWidth(value) {
    return ROAD_CLASSES[lineClass(value)].width;
}

// Surface raster codes.
export const SURFACE = Object.freeze({ ground: 0, road: 1, block: 2, sidewalk: 3, sea: 4, raisedRoad: 5 });
/** Raster cell size in metres. */
export const SURFACE_CELL = 0.5;

const LAMP_STEP = 42;
const LAMP_SETBACK = 0.9;
const DOCK_STACK_YAWS = Object.freeze([0.18, -0.12, 0.26, -0.22]);
const GARAGE = Object.freeze({ width: 7, depth: 9, wall: 0.5, wallHeight: 3.6, roofTop: 3.95 });
const POI_CLEAR_RADIUS = 11;

// ---- Street names ------------------------------------------------------------------------------------------

const NAME_ROOTS = Object.freeze([
    "Hafen", "Kran", "Gießerei", "Kessel", "Linden", "Mühlen", "Glocken", "Neon", "Lichter", "Kupfer", "Anker",
    "Silber", "Rosen", "Eichen", "Sternen", "Brücken", "Turm", "Funken", "Werft", "Ufer", "Markt", "Kirch",
    "Garten", "Berg", "Schmiede", "Möwen", "Kohlen", "Zinn", "Falken", "Laternen", "Nebel", "Kranich", "Schleusen",
    "Ketten", "Weber", "Bäcker", "Brunnen", "Tauben", "Holunder", "Ginster", "Salz", "Speicher", "Wind", "Kristall",
    "Chrom", "Ziegel", "Hopfen", "Fähr", "Mond", "Glut", "Asche", "Pfeffer", "Schwanen", "Dohlen", "Tor", "Rauch",
    "Lotsen", "Netz", "Kai", "Teer", "Draht", "Pumpen", "Ruß", "Kiesel", "Eisen", "Stahl", "Messing", "Leuchtturm",
    "Hafer", "Gerber", "Seiler", "Böttcher", "Zollhaus", "Kastanien", "Birken", "Flieder", "Ahorn", "Wacholder",
]);
const NAME_SUFFIXES = Object.freeze({
    boulevard: ["ring", "boulevard"],
    avenue: ["straße", "allee", "damm", "chaussee"],
    alley: ["gasse", "gang", "twete", "stiege"],
    diagonal: ["-Diagonale"],
});

function createNamer(rng) {
    const roots = shuffled(NAME_ROOTS, rng);
    let next = 0;
    return (roadClass) => {
        const root = roots[next % roots.length];
        const round = Math.floor(next / roots.length);
        next += 1;
        const suffixes = NAME_SUFFIXES[roadClass];
        const suffix = suffixes[Math.floor(rng() * suffixes.length)];
        const name = `${root}${suffix}`;
        return round > 0 ? `${name} ${round + 1}` : name;
    };
}

// ---- Small helpers -----------------------------------------------------------------------------------------

function shuffled(items, rng) {
    const out = items.slice();
    for (let i = out.length - 1; i > 0; i -= 1) {
        const j = Math.floor(rng() * (i + 1));
        const value = out[i];
        out[i] = out[j];
        out[j] = value;
    }
    return out;
}

function range(rng, min, max) {
    return min + rng() * (max - min);
}

function rect(minX, maxX, minZ, maxZ) {
    return { minX, maxX, minZ, maxZ };
}

function shrink(r, by) {
    return rect(r.minX + by, r.maxX - by, r.minZ + by, r.maxZ - by);
}

/** Distance from (px, pz) to the segment a-b. */
export function distanceToSegment(px, pz, ax, az, bx, bz) {
    const dx = bx - ax;
    const dz = bz - az;
    const len2 = dx * dx + dz * dz;
    let t = len2 > 0 ? ((px - ax) * dx + (pz - az) * dz) / len2 : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const ex = px - (ax + dx * t);
    const ez = pz - (az + dz * t);
    return Math.sqrt(ex * ex + ez * ez);
}

/** Signed distance of (x, z) to the diagonal's centre line (positive on the south-east side). */
function diagonalOffset(x, z) {
    // The diagonal runs along (1, -1) / sqrt 2; its normal is (1, 1) / sqrt 2.
    return (x + z) / Math.SQRT2;
}

function rectTouchesDiagonal(r, margin) {
    const { ax, az, bx, bz } = DIAGONAL;
    if (r.maxX < Math.min(ax, bx) - margin || r.minX > Math.max(ax, bx) + margin) return false;
    if (r.maxZ < Math.min(az, bz) - margin || r.minZ > Math.max(az, bz) + margin) return false;
    const corners = [diagonalOffset(r.minX, r.minZ), diagonalOffset(r.maxX, r.minZ), diagonalOffset(r.minX, r.maxZ), diagonalOffset(r.maxX, r.maxZ)];
    const min = Math.min(...corners);
    const max = Math.max(...corners);
    return min < margin && max > -margin;
}

function rectsOverlap(a, b, margin = 0) {
    return a.minX < b.maxX + margin && a.maxX > b.minX - margin && a.minZ < b.maxZ + margin && a.maxZ > b.minZ - margin;
}

function circleHitsRect(x, z, r, box) {
    const cx = x < box.minX ? box.minX : x > box.maxX ? box.maxX : x;
    const cz = z < box.minZ ? box.minZ : z > box.maxZ ? box.maxZ : z;
    const dx = x - cx;
    const dz = z - cz;
    return dx * dx + dz * dz < r * r;
}

function footprintOf(building) {
    return rect(building.x - building.w / 2, building.x + building.w / 2, building.z - building.d / 2, building.z + building.d / 2);
}

// ---- Generator ---------------------------------------------------------------------------------------------

/**
 * Generates the city. `pois` ([{id, x, z}]) are kept free of buildings and props (radius POI_CLEAR_RADIUS), so
 * the configured points of interest sit on open lots next to a road.
 */
export function generateCity({ seed = CITY_SEED, pois = [] } = {}) {
    const rng = mulberry32(seed >>> 0);
    const nameRoad = createNamer(rng);
    const city = {
        seed: seed >>> 0,
        size: CITY_SIZE,
        half: CITY_HALF,
        edge: CITY_EDGE,
        lines: CITY_LINES,
        roads: [],
        nodes: [],
        edges: [],
        blocks: [],
        buildings: [],
        garages: [],
        props: [],
        decor: [],
        containers: [],
        water: [],
        ponds: [],
        lakes: [],
        paths: [],
        stripes: [],
        pipes: [],
        landmarks: [],
        scanners: [],
        pois: pois.map((poi) => ({ ...poi })),
        surface: null,
    };
    const reserved = pois.map((poi) => ({ x: poi.x, z: poi.z, r: POI_CLEAR_RADIUS }));
    const ctx = { city, rng, reserved, grid: new Map() };

    addLineRoads(city, nameRoad);
    const blocks = layoutBlocks(ctx, nameRoad);
    addDiagonal(city, nameRoad);
    buildGraph(city);
    assignGarages(ctx, blocks);
    for (const block of blocks) fillBlock(ctx, block);
    addLamps(ctx);
    addPuddles(ctx);
    addScanners(ctx);
    city.surface = rasterizeSurface(city);
    return city;
}

const cache = new Map();

/** The city for `seed` with the given POIs, generated once per (seed, POI layout) and shared (read-only). */
export function getCity(seed = CITY_SEED, pois = []) {
    const key = `${seed >>> 0}|${pois.map((poi) => `${poi.x},${poi.z}`).join(";")}`;
    let city = cache.get(key);
    if (!city) {
        city = generateCity({ seed, pois });
        cache.set(key, city);
    }
    return city;
}

function addLineRoads(city, nameRoad) {
    const reach = CITY_HALF + ROAD_OVERRUN;
    for (const along of ["z", "x"]) {
        for (const at of CITY_LINES) {
            const roadClass = lineClass(at);
            const road = {
                id: city.roads.length,
                name: nameRoad(roadClass),
                class: roadClass,
                width: ROAD_CLASSES[roadClass].width,
                kind: "line",
                along,
                at,
                ax: along === "z" ? at : -reach,
                az: along === "z" ? -reach : at,
                bx: along === "z" ? at : reach,
                bz: along === "z" ? reach : at,
            };
            city.roads.push(road);
        }
    }
}

function addDiagonal(city, nameRoad) {
    const road = {
        id: city.roads.length,
        name: nameRoad("diagonal"),
        class: "avenue",
        width: DIAGONAL.width,
        kind: "diagonal",
        along: "diagonal",
        at: 0,
        ax: DIAGONAL.ax,
        az: DIAGONAL.az,
        bx: DIAGONAL.bx,
        bz: DIAGONAL.bz,
    };
    city.roads.push(road);
}

function centimetres(value) {
    return Math.round(value * 100) / 100;
}

function addAlley(city, nameRoad, along, at, from, to) {
    const road = {
        id: city.roads.length,
        name: nameRoad("alley"),
        class: "alley",
        width: ROAD_CLASSES.alley.width,
        kind: "alley",
        along,
        at,
        ax: along === "z" ? at : from,
        az: along === "z" ? from : at,
        bx: along === "z" ? at : to,
        bz: along === "z" ? to : at,
    };
    city.roads.push(road);
    return road;
}

/** Block boundaries per axis: the ground edge, the nine lines, the ground edge. */
function blockBoundaries() {
    const outer = CITY_HALF + CITY_EDGE;
    return [-outer, ...CITY_LINES, outer];
}

function halfWidthAt(value) {
    return CITY_LINES.includes(value) ? lineWidth(value) / 2 : 0;
}

function chooseBlockKind(ctx, district, edge, crossed, center) {
    const { rng } = ctx;
    if (edge) {
        if (district === "docks") return "sea";
        if (district === "hillside") return "forest";
        if (district === "foundry") return "railyard";
        return "edgeRow";
    }
    if (district === "core") {
        if (crossed) return "plaza";
        if (center.x === 37.5 && center.z === 37.5) return "landmark";
        return "towers";
    }
    if (district === "oldtown") return "rowhouses";
    if (district === "foundry") return "yard";
    if (district === "docks") return "dock";
    // Hillside Park: one lake, villas on some blocks off the diagonal, park elsewhere.
    if (center.x === 187.5 && center.z === -262.5) return "lake";
    if (!crossed && rng() < 0.28) return "villa";
    return "park";
}

/** Blocks between the boundaries, their kind, alleys and sub-blocks. Returns the block list. */
function layoutBlocks(ctx, nameRoad) {
    const { city, rng } = ctx;
    const bounds = blockBoundaries();
    const blocks = [];
    for (let i = 0; i < bounds.length - 1; i += 1) {
        for (let j = 0; j < bounds.length - 1; j += 1) {
            const area = rect(
                bounds[i] + halfWidthAt(bounds[i]),
                bounds[i + 1] - halfWidthAt(bounds[i + 1]),
                bounds[j] + halfWidthAt(bounds[j]),
                bounds[j + 1] - halfWidthAt(bounds[j + 1]),
            );
            const center = { x: (bounds[i] + bounds[i + 1]) / 2, z: (bounds[j] + bounds[j + 1]) / 2 };
            const edge = i === 0 || j === 0 || i === bounds.length - 2 || j === bounds.length - 2;
            const district = districtIdAt(center.x, center.z);
            const crossed = !edge && rectTouchesDiagonal(area, DIAGONAL.width / 2 + 1);
            const kind = chooseBlockKind(ctx, district, edge, crossed, center);
            const block = { id: blocks.length, i, j, ...area, cx: center.x, cz: center.z, district, kind, edge, crossed, subBlocks: [] };
            // Alleys: Old Town splits every block in four, Neon Core in two (along x), some Foundry and Docks
            // blocks get a service lane (along z). Blocks on the diagonal stay whole.
            let splitX = null;
            let splitZ = null;
            if (!edge && !crossed) {
                if (kind === "rowhouses") {
                    splitX = center.x + range(rng, -5, 5);
                    splitZ = center.z + range(rng, -5, 5);
                } else if (kind === "towers") {
                    splitZ = center.z + range(rng, -6, 6);
                } else if ((kind === "yard" || kind === "dock") && rng() < 0.4) {
                    splitX = center.x + range(rng, -8, 8);
                }
            }
            // On a centimetre grid: graph nodes are merged by centimetre keys, so every node on an alley lies on it.
            if (splitX !== null) splitX = centimetres(splitX);
            if (splitZ !== null) splitZ = centimetres(splitZ);
            const half = ROAD_CLASSES.alley.width / 2;
            if (splitX !== null) addAlley(city, nameRoad, "z", splitX, bounds[j], bounds[j + 1]);
            if (splitZ !== null) addAlley(city, nameRoad, "x", splitZ, bounds[i], bounds[i + 1]);
            const xs = splitX === null ? [[area.minX, area.maxX]] : [[area.minX, splitX - half], [splitX + half, area.maxX]];
            const zs = splitZ === null ? [[area.minZ, area.maxZ]] : [[area.minZ, splitZ - half], [splitZ + half, area.maxZ]];
            for (const [minX, maxX] of xs) {
                for (const [minZ, maxZ] of zs) {
                    block.subBlocks.push({ ...rect(minX, maxX, minZ, maxZ), block, garage: null });
                }
            }
            block.sidewalk = !["park", "lake", "sea", "forest", "plaza"].includes(kind);
            city.blocks.push(block);
            blocks.push(block);
        }
    }
    return blocks;
}

/** Road graph: nodes at every crossing, T-junction and diagonal joint; edges along the roads between them. */
function buildGraph(city) {
    const nodes = new Map();
    const nodeAt = (x, z) => {
        const key = `${Math.round(x * 100)},${Math.round(z * 100)}`;
        let node = nodes.get(key);
        if (!node) {
            node = { id: nodes.size, x, z };
            nodes.set(key, node);
        }
        return node;
    };
    const onRoad = new Map();
    const addPoint = (road, node) => {
        if (!onRoad.has(road)) onRoad.set(road, new Set());
        onRoad.get(road).add(node);
    };
    const lines = city.roads.filter((road) => road.kind === "line");
    for (const a of lines) {
        if (a.along !== "z") continue;
        for (const b of lines) {
            if (b.along !== "x") continue;
            const node = nodeAt(a.at, b.at);
            addPoint(a, node);
            addPoint(b, node);
        }
    }
    const alleys = city.roads.filter((road) => road.kind === "alley");
    for (const alley of alleys) {
        // Both ends meet the bounding road lines (alleys never reach the ground edge).
        for (const [x, z] of [[alley.ax, alley.az], [alley.bx, alley.bz]]) {
            const end = alley.along === "z" ? z : x;
            const line = lines.find((road) => road.along !== alley.along && road.at === end);
            if (!line) continue;
            const node = nodeAt(x, z);
            addPoint(alley, node);
            addPoint(line, node);
        }
    }
    // The two alleys of an Old Town block cross in its middle.
    for (const a of alleys) {
        if (a.along !== "z") continue;
        for (const b of alleys) {
            if (b.along !== "x") continue;
            const x = a.at;
            const z = b.at;
            if (z <= Math.min(a.az, a.bz) || z >= Math.max(a.az, a.bz) || x <= Math.min(b.ax, b.bx) || x >= Math.max(b.ax, b.bx)) continue;
            const node = nodeAt(x, z);
            addPoint(a, node);
            addPoint(b, node);
        }
    }
    const diagonal = city.roads.find((road) => road.kind === "diagonal");
    for (let k = 0; k * 75 <= DIAGONAL.bx; k += 1) addPoint(diagonal, nodeAt(k * 75, -k * 75));

    const edges = [];
    const seen = new Set();
    for (const [road, set] of onRoad) {
        const list = [...set].sort((a, b) => (road.along === "z" ? a.z - b.z : a.x - b.x));
        for (let k = 0; k + 1 < list.length; k += 1) {
            const a = list[k];
            const b = list[k + 1];
            const key = a.id < b.id ? `${a.id}-${b.id}` : `${b.id}-${a.id}`;
            if (seen.has(key)) continue;
            seen.add(key);
            edges.push({ a: a.id, b: b.id, road: road.id, length: Math.hypot(a.x - b.x, a.z - b.z) });
        }
    }
    city.nodes = [...nodes.values()].sort((a, b) => a.id - b.id).map((node) => ({ id: node.id, x: node.x, z: node.z }));
    city.edges = edges;
}

/** Ground-level roofed garage entries: three per built district, on sub-blocks facing a line road. */
function assignGarages(ctx, blocks) {
    const { rng } = ctx;
    const byDistrict = new Map();
    for (const block of blocks) {
        if (!["towers", "rowhouses", "yard", "dock"].includes(block.kind)) continue;
        for (const sub of block.subBlocks) {
            const sides = facingLineSides(sub, block);
            if (!sides.length) continue;
            if (!byDistrict.has(block.district)) byDistrict.set(block.district, []);
            byDistrict.get(block.district).push({ sub, sides });
        }
    }
    for (const district of DISTRICT_IDS) {
        const candidates = shuffled(byDistrict.get(district) ?? [], rng);
        let placed = 0;
        for (const { sub, sides } of candidates) {
            if (placed >= 3) break;
            const side = sides[Math.floor(rng() * sides.length)];
            const garage = garageRect(sub, side, rng);
            if (!garage || ctx.reserved.some((r) => circleHitsRect(r.x, r.z, r.r + 2, garage))) continue;
            sub.garage = { ...garage, side };
            placed += 1;
        }
    }
}

/** Sides of a sub-block that face a full road line (not an alley, not the ground edge). */
function facingLineSides(sub, block) {
    const sides = [];
    const near = (value, line) => Math.abs(value - line) < 0.01;
    for (const line of CITY_LINES) {
        const half = lineWidth(line) / 2;
        if (near(sub.minX, line + half)) sides.push("west");
        if (near(sub.maxX, line - half)) sides.push("east");
        if (near(sub.minZ, line + half)) sides.push("north");
        if (near(sub.maxZ, line - half)) sides.push("south");
    }
    return block.edge ? [] : sides;
}

/** The covered bay (inside the sidewalk ring) opening onto `side`. */
function garageRect(sub, side, rng) {
    const inner = shrink(sub, SIDEWALK_WIDTH);
    const along = side === "north" || side === "south" ? inner.maxX - inner.minX : inner.maxZ - inner.minZ;
    const across = side === "north" || side === "south" ? inner.maxZ - inner.minZ : inner.maxX - inner.minX;
    if (along < GARAGE.width + 8 || across < GARAGE.depth + 6) return null;
    const offset = range(rng, -0.3, 0.3) * (along - GARAGE.width - 6);
    const w = GARAGE.width / 2;
    if (side === "north" || side === "south") {
        const cx = (inner.minX + inner.maxX) / 2 + offset;
        const minZ = side === "north" ? inner.minZ : inner.maxZ - GARAGE.depth;
        return rect(cx - w, cx + w, minZ, minZ + GARAGE.depth);
    }
    const cz = (inner.minZ + inner.maxZ) / 2 + offset;
    const minX = side === "west" ? inner.minX : inner.maxX - GARAGE.depth;
    return rect(minX, minX + GARAGE.depth, cz - w, cz + w);
}

// ---- Placement checks --------------------------------------------------------------------------------------

const GRID_CELL = 20;

function gridKey(cx, cz) {
    return `${cx},${cz}`;
}

function indexFootprint(ctx, box, item) {
    for (let cx = Math.floor(box.minX / GRID_CELL); cx <= Math.floor(box.maxX / GRID_CELL); cx += 1) {
        for (let cz = Math.floor(box.minZ / GRID_CELL); cz <= Math.floor(box.maxZ / GRID_CELL); cz += 1) {
            const key = gridKey(cx, cz);
            if (!ctx.grid.has(key)) ctx.grid.set(key, []);
            ctx.grid.get(key).push(item);
        }
    }
}

function solidsNear(ctx, box) {
    const out = new Set();
    for (let cx = Math.floor(box.minX / GRID_CELL); cx <= Math.floor(box.maxX / GRID_CELL); cx += 1) {
        for (let cz = Math.floor(box.minZ / GRID_CELL); cz <= Math.floor(box.maxZ / GRID_CELL); cz += 1) {
            for (const item of ctx.grid.get(gridKey(cx, cz)) ?? []) out.add(item);
        }
    }
    return out;
}

/** Clearance of (x, z) to the nearest road edge (negative on a road). */
export function roadClearance(roads, x, z) {
    let best = Infinity;
    for (let i = 0; i < roads.length; i += 1) {
        const road = roads[i];
        const d = distanceToSegment(x, z, road.ax, road.az, road.bx, road.bz) - road.width / 2;
        if (d < best) best = d;
    }
    return best;
}

function reservedHit(ctx, x, z, r) {
    for (const zone of ctx.reserved) {
        const dx = x - zone.x;
        const dz = z - zone.z;
        if (dx * dx + dz * dz < (zone.r + r) ** 2) return true;
    }
    return false;
}

function reservedHitsRect(ctx, box) {
    return ctx.reserved.some((zone) => circleHitsRect(zone.x, zone.z, zone.r, box));
}

/** Whether a circle at (x, z) is free: off roads, buildings, containers, garages, water and reserved spots. */
function circleFree(ctx, x, z, r, { roads = true, water = true } = {}) {
    const box = rect(x - r, x + r, z - r, z + r);
    for (const item of solidsNear(ctx, box)) {
        if (item.circle) {
            const dx = x - item.x;
            const dz = z - item.z;
            if (dx * dx + dz * dz < (item.r + r) ** 2) return false;
        } else if (circleHitsRect(x, z, r, item.box)) return false;
    }
    if (reservedHit(ctx, x, z, r)) return false;
    if (water && inWater(ctx.city, x, z, r)) return false;
    if (roads && roadClearance(ctx.city.roads, x, z) < r) return false;
    return true;
}

function inWater(city, x, z, r) {
    for (const water of city.water) if (circleHitsRect(x, z, r, water)) return true;
    for (const lake of city.lakes) if (Math.hypot(x - lake.x, z - lake.z) < lake.radius + r) return true;
    for (const pond of city.ponds) if (Math.hypot(x - pond.x, z - pond.z) < pond.r + r) return true;
    return false;
}

/** Adds a building if its footprint is free (with `gap`); returns it or null. */
function tryBuilding(ctx, building, gap = 0.8) {
    const box = footprintOf(building);
    for (const item of solidsNear(ctx, rect(box.minX - gap, box.maxX + gap, box.minZ - gap, box.maxZ + gap))) {
        const other = item.circle ? rect(item.x - item.r, item.x + item.r, item.z - item.r, item.z + item.r) : item.box;
        if (rectsOverlap(box, other, gap)) return null;
    }
    if (reservedHitsRect(ctx, box)) return null;
    // Footprints stay off every road (the diagonal included) and out of the water.
    for (const road of ctx.city.roads) {
        if (road.kind === "diagonal") {
            if (rectTouchesDiagonal(box, road.width / 2 + 1.5)) return null;
        } else {
            const half = road.width / 2;
            const roadBox = road.along === "z"
                ? rect(road.at - half, road.at + half, Math.min(road.az, road.bz), Math.max(road.az, road.bz))
                : rect(Math.min(road.ax, road.bx), Math.max(road.ax, road.bx), road.at - half, road.at + half);
            if (rectsOverlap(box, roadBox, 0.5)) return null;
        }
    }
    for (const water of ctx.city.water) if (rectsOverlap(box, water)) return null;
    building.id = ctx.city.buildings.length;
    ctx.city.buildings.push(building);
    indexFootprint(ctx, box, { box, building });
    return building;
}

function addSolidRect(ctx, box) {
    indexFootprint(ctx, box, { box });
}

function addSolidCircle(ctx, x, z, r) {
    indexFootprint(ctx, rect(x - r, x + r, z - r, z + r), { circle: true, x, z, r });
}

/** Adds a prop when its circle is free; it then blocks later props. */
function tryProp(ctx, prop, options) {
    if (!circleFree(ctx, prop.x, prop.z, prop.radius, options)) return null;
    ctx.city.props.push(prop);
    addSolidCircle(ctx, prop.x, prop.z, prop.radius);
    return prop;
}

function randomPoint(rng, box, margin = 0) {
    return { x: range(rng, box.minX + margin, box.maxX - margin), z: range(rng, box.minZ + margin, box.maxZ - margin) };
}

// ---- Block content -----------------------------------------------------------------------------------------

const STYLE = Object.freeze({
    core: { hue: [0.55, 0.63], sat: 0.16, light: [0.3, 0.42], roof: "#0f141b", windows: "cool" },
    oldtown: { hue: [0.02, 0.1], sat: 0.28, light: [0.36, 0.5], roof: "#3a2620", windows: "warm" },
    foundry: { hue: [0.07, 0.12], sat: 0.1, light: [0.34, 0.44], roof: "#252a30", windows: "warm" },
    docks: { hue: [0.54, 0.58], sat: 0.11, light: [0.38, 0.46], roof: "#24303a", windows: "cool" },
    hillside: { hue: [0.1, 0.16], sat: 0.2, light: [0.55, 0.66], roof: "#4a3a30", windows: "mixed" },
});

function makeBuilding(ctx, district, kind, x, z, w, d, h, extra = {}) {
    const { rng } = ctx;
    const style = STYLE[district] ?? STYLE.core;
    return {
        x, z, w, d, h, kind, district,
        hue: range(rng, style.hue[0], style.hue[1]),
        saturation: style.sat,
        lightness: range(rng, style.light[0], style.light[1]),
        roofColor: style.roof,
        windowKind: style.windows,
        neon: false,
        antenna: false,
        ...extra,
    };
}

function fillBlock(ctx, block) {
    if (block.kind === "sea") return fillSea(ctx, block);
    if (block.kind === "forest") return fillForest(ctx, block);
    if (block.kind === "park" || block.kind === "lake") return fillPark(ctx, block);
    for (const sub of block.subBlocks) {
        if (sub.garage) addGarage(ctx, sub, block.district);
        const inner = shrink(sub, block.sidewalk ? SIDEWALK_WIDTH : 0);
        if (block.kind === "towers") fillTowers(ctx, inner, block.district);
        else if (block.kind === "landmark") fillLandmark(ctx, inner, block.district);
        else if (block.kind === "plaza") fillPlaza(ctx, inner, block.district);
        else if (block.kind === "rowhouses") fillRowHouses(ctx, inner, block.district, 7, 9);
        else if (block.kind === "edgeRow") fillRowHouses(ctx, inner, block.district, 8, 11);
        else if (block.kind === "yard") fillYard(ctx, inner, block.district);
        else if (block.kind === "railyard") fillRailYard(ctx, inner, block.district);
        else if (block.kind === "dock") fillDock(ctx, inner, block.district, block);
        else if (block.kind === "villa") fillVillas(ctx, inner, block.district);
    }
    // The Foundry's smokestack (landmark) stands on a free spot of the yard nearest the district centre.
    if (block.kind === "yard" && block.cx === -187.5 && block.cz === 187.5) addSmokestack(ctx, block);
}

function addSmokestack(ctx, block) {
    const { rng } = ctx;
    const inner = shrink(block.subBlocks[0], SIDEWALK_WIDTH);
    for (let tries = 0; tries < 40; tries += 1) {
        const p = randomPoint(rng, inner, 4);
        if (!tryProp(ctx, { type: "smokestack", x: p.x, z: p.z, yaw: 0, radius: 3, district: block.district })) continue;
        ctx.city.landmarks.push({ kind: "smokestack", x: p.x, z: p.z, district: block.district });
        return;
    }
}

function addGarage(ctx, sub, district) {
    const g = sub.garage;
    const { city } = ctx;
    const alongX = g.side === "north" || g.side === "south";
    const t = GARAGE.wall;
    // Two side walls (collision boxes) carry the roof; the bay between them is open to the road.
    const walls = alongX
        ? [rect(g.minX - t, g.minX, g.minZ, g.maxZ), rect(g.maxX, g.maxX + t, g.minZ, g.maxZ)]
        : [rect(g.minX, g.maxX, g.minZ - t, g.minZ), rect(g.minX, g.maxX, g.maxZ, g.maxZ + t)];
    const garage = {
        id: `${district}-garage-${city.garages.filter((entry) => entry.district === district).length}`,
        district,
        cover: true,
        side: g.side,
        minX: g.minX,
        maxX: g.maxX,
        minZ: g.minZ,
        maxZ: g.maxZ,
        x: (g.minX + g.maxX) / 2,
        z: (g.minZ + g.maxZ) / 2,
        roofTop: GARAGE.roofTop,
        walls: [],
    };
    for (const wall of walls) {
        const building = {
            x: (wall.minX + wall.maxX) / 2,
            z: (wall.minZ + wall.maxZ) / 2,
            w: wall.maxX - wall.minX,
            d: wall.maxZ - wall.minZ,
            h: GARAGE.wallHeight,
            kind: "garageWall",
            district,
            hue: 0.6,
            saturation: 0.05,
            lightness: 0.22,
            roofColor: "#1a1f26",
            windowKind: "none",
            neon: false,
            antenna: false,
        };
        building.id = city.buildings.length;
        city.buildings.push(building);
        indexFootprint(ctx, wall, { box: wall, building });
        garage.walls.push(building.id);
    }
    // The bay itself stays clear of buildings and props.
    addSolidRect(ctx, rect(g.minX, g.maxX, g.minZ, g.maxZ));
    city.garages.push(garage);
}

function scatterStreetProps(ctx, box, district, count) {
    const { rng } = ctx;
    for (let i = 0, placed = 0; placed < count && i < count * 4; i += 1) {
        const p = randomPoint(rng, box, 1.5);
        const roll = rng();
        const prop = roll < 0.34
            ? { type: "kiosk", radius: 1.15 }
            : roll < 0.68
                ? { type: "sign", radius: 0.95, color: i % 2 ? "#ffc64d" : "#ff6a4f" }
                : { type: "dumpster", radius: 1.55 };
        if (tryProp(ctx, { ...prop, x: p.x, z: p.z, yaw: rng() * Math.PI, district })) placed += 1;
    }
}

function fillTowers(ctx, box, district) {
    const { rng } = ctx;
    const spanX = box.maxX - box.minX;
    const spanZ = box.maxZ - box.minZ;
    const alongX = spanX >= spanZ;
    const long = alongX ? spanX : spanZ;
    const short = alongX ? spanZ : spanX;
    const slots = Math.max(1, Math.min(3, Math.round(long / 24)));
    const slot = long / slots;
    for (let k = 0; k < slots; k += 1) {
        const w = Math.min(22, slot - range(rng, 3, 6));
        const d = Math.min(24, short - range(rng, 2, 5));
        if (w < 6 || d < 6) continue;
        const along = (alongX ? box.minX : box.minZ) + slot * (k + 0.5) + range(rng, -1, 1);
        const across = (alongX ? (box.minZ + box.maxZ) / 2 : (box.minX + box.maxX) / 2) + range(rng, -1, 1) * Math.max(0, (short - d) / 2 - 0.5);
        const x = alongX ? along : across;
        const z = alongX ? across : along;
        // Towers stay below the camera height (24 m) so the view never ends up inside one (Phase 4d fades them).
        tryBuilding(ctx, makeBuilding(ctx, district, "tower", x, z, alongX ? w : d, alongX ? d : w, range(rng, 14, 26), { neon: true, antenna: rng() < 0.6 }), 1.2);
    }
    scatterStreetProps(ctx, box, district, 2);
}

function fillLandmark(ctx, box, district) {
    const x = (box.minX + box.maxX) / 2;
    const z = (box.minZ + box.maxZ) / 2;
    ctx.city.landmarks.push({ kind: "tower", x, z, district });
    // The landmark's collision box (11 m base, 52 m high); world/structures.js draws it from the landmark record.
    tryBuilding(ctx, { ...makeBuilding(ctx, district, "landmark", x, z, 10.1, 10.1, 52), landmark: true }, 0);
    scatterStreetProps(ctx, box, district, 3);
    for (const [dx, dz] of [[-14, 0], [14, 0], [0, 14], [0, -14]]) {
        tryProp(ctx, { type: "bench", x: x + dx, z: z + dz, yaw: Math.atan2(dx, dz), radius: 0.9, district });
    }
}

function fillPlaza(ctx, box, district) {
    const { rng } = ctx;
    // Towers in the corners away from the diagonal, kiosks, benches and a few trees on the open plaza.
    for (const [fx, fz] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        const w = range(rng, 10, 16);
        const d = range(rng, 10, 16);
        const x = fx ? box.maxX - w / 2 - 1.5 : box.minX + w / 2 + 1.5;
        const z = fz ? box.maxZ - d / 2 - 1.5 : box.minZ + d / 2 + 1.5;
        tryBuilding(ctx, makeBuilding(ctx, district, "tower", x, z, w, d, range(rng, 14, 24), { neon: true, antenna: rng() < 0.5 }), 1.2);
    }
    scatterStreetProps(ctx, box, district, 3);
    for (let i = 0; i < 12; i += 1) {
        const p = randomPoint(rng, box, 2);
        tryProp(ctx, { type: "tree", x: p.x, z: p.z, radius: 1.8, cone: rng() < 0.4, scale: range(rng, 0.85, 1.4), hue: range(rng, 0.3, 0.36), district });
    }
    for (let i = 0; i < 4; i += 1) {
        const p = randomPoint(rng, box, 2);
        tryProp(ctx, { type: "bench", x: p.x, z: p.z, yaw: rng() * Math.PI * 2, radius: 0.9, district });
    }
}

/** Row houses around the edge of the lot, a courtyard in the middle (gaps lead into it). */
function fillRowHouses(ctx, box, district, minDepth, maxDepth) {
    const { rng } = ctx;
    const depth = range(rng, minDepth, maxDepth);
    const spanX = box.maxX - box.minX;
    const spanZ = box.maxZ - box.minZ;
    const rows = [];
    // North and south rows over the full width, west and east rows between them.
    rows.push({ alongX: true, from: box.minX, to: box.maxX, at: box.minZ + depth / 2 });
    if (spanZ > depth * 2 + 4) rows.push({ alongX: true, from: box.minX, to: box.maxX, at: box.maxZ - depth / 2 });
    if (spanX > depth * 2 + 4 && spanZ > depth * 2 + 8) {
        rows.push({ alongX: false, from: box.minZ + depth + 0.8, to: box.maxZ - depth - 0.8, at: box.minX + depth / 2 });
        rows.push({ alongX: false, from: box.minZ + depth + 0.8, to: box.maxZ - depth - 0.8, at: box.maxX - depth / 2 });
    }
    for (const row of rows) {
        let cursor = row.from;
        while (row.to - cursor > 5) {
            const width = Math.min(row.to - cursor, range(rng, 6, 10.5));
            if (width < 5) break;
            const center = cursor + width / 2;
            if (rng() > 0.14) {
                const x = row.alongX ? center : row.at;
                const z = row.alongX ? row.at : center;
                tryBuilding(ctx, makeBuilding(ctx, district, "house", x, z, row.alongX ? width - 0.3 : depth, row.alongX ? depth : width - 0.3, range(rng, 6, 12.5), { neon: rng() < 0.12 }), 0.1);
            }
            cursor += width;
        }
    }
    const courtyard = shrink(box, depth + 1);
    if (courtyard.maxX - courtyard.minX > 4 && courtyard.maxZ - courtyard.minZ > 4) {
        for (let i = 0; i < 3; i += 1) {
            const p = randomPoint(rng, courtyard, 1);
            if (rng() < 0.5) tryProp(ctx, { type: "dumpster", x: p.x, z: p.z, yaw: rng() * Math.PI, radius: 1.55, district });
            else tryProp(ctx, { type: "tree", x: p.x, z: p.z, radius: 1.8, cone: false, scale: range(rng, 0.8, 1.1), hue: range(rng, 0.28, 0.34), district });
        }
    }
    scatterStreetProps(ctx, box, district, 1);
}

function fillYard(ctx, box, district) {
    const { rng } = ctx;
    const spanX = box.maxX - box.minX;
    const spanZ = box.maxZ - box.minZ;
    // One big hall against a corner; the rest is open asphalt for drifting (tanks, stacks and crates at the rim).
    const w = Math.min(spanX - 4, spanX * range(rng, 0.45, 0.6));
    const d = Math.min(spanZ - 4, spanZ * range(rng, 0.35, 0.5));
    const east = rng() < 0.5;
    const south = rng() < 0.5;
    const x = east ? box.maxX - w / 2 - 1 : box.minX + w / 2 + 1;
    const z = south ? box.maxZ - d / 2 - 1 : box.minZ + d / 2 + 1;
    const hall = w > 8 && d > 8 ? tryBuilding(ctx, makeBuilding(ctx, district, "warehouse", x, z, w, d, range(rng, 7, 11)), 1) : null;
    if (hall) {
        // A pipe run along the hall's yard side (decor, 2.4 m up).
        const pz = south ? z - d / 2 - 0.3 : z + d / 2 + 0.3;
        ctx.city.pipes.push({ x, z: pz, length: w, axis: "x", y: 2.4 });
        // Hazard stripes on the yard in front of the hall.
        const sz = south ? z - d / 2 - 5 : z + d / 2 + 5;
        for (const offset of [-0.3, 0, 0.3]) ctx.city.stripes.push({ x: x + offset * w, z: sz, length: Math.min(14, (spanZ - d) * 0.5), axis: "z" });
    }
    const corner = { x: east ? box.minX + 4 : box.maxX - 4, z: south ? box.minZ + 4 : box.maxZ - 4 };
    const tanks = 1 + Math.floor(rng() * 2);
    for (let i = 0; i < tanks; i += 1) {
        tryProp(ctx, { type: "tank", x: corner.x + (east ? i * 4.2 : -i * 4.2), z: corner.z, yaw: 0, radius: 1.7, district });
    }
    addContainerStacks(ctx, box, district, 2 + Math.floor(rng() * 2), false);
    for (let i = 0; i < 6; i += 1) {
        const p = randomPoint(rng, box, 1.5);
        if (rng() < 0.55) tryProp(ctx, { type: "crate", x: p.x, z: p.z, yaw: rng() * Math.PI, levels: 2 + Math.floor(rng() * 2), radius: 1.05, district });
        else tryProp(ctx, { type: "beacon", x: p.x, z: p.z, yaw: 0, radius: 0.48, variant: i, district });
    }
    const fx = (box.minX + box.maxX) / 2 + range(rng, -6, 6);
    const fz = (south ? box.minZ + 2 : box.maxZ - 2);
    tryProp(ctx, { type: "fence", x: fx, z: fz, yaw: 0, axis: "x", sections: 5, radius: 2.6, district });
}

function fillRailYard(ctx, box, district) {
    const { rng } = ctx;
    // Long sheds along the outer edge and container rows: the city's southern and western rim.
    const alongX = box.maxX - box.minX > box.maxZ - box.minZ;
    const long = alongX ? box.maxX - box.minX : box.maxZ - box.minZ;
    const short = alongX ? box.maxZ - box.minZ : box.maxX - box.minX;
    for (let cursor = 0; cursor + 20 < long; cursor += range(rng, 26, 40)) {
        const len = range(rng, 16, 24);
        const along = (alongX ? box.minX : box.minZ) + cursor + len / 2;
        const across = (alongX ? box.maxZ : box.maxX) - short * 0.3;
        const x = alongX ? along : across;
        const z = alongX ? across : along;
        tryBuilding(ctx, makeBuilding(ctx, district, "warehouse", x, z, alongX ? len : short * 0.45, alongX ? short * 0.45 : len, range(rng, 6, 9)), 1);
    }
    addContainerStacks(ctx, box, district, 4, false);
}

function fillDock(ctx, box, district, block) {
    const { rng } = ctx;
    const w = Math.min(box.maxX - box.minX - 4, range(rng, 16, 26));
    const d = Math.min(box.maxZ - box.minZ - 4, range(rng, 12, 16));
    const east = rng() < 0.5;
    const x = east ? box.maxX - w / 2 - 1 : box.minX + w / 2 + 1;
    const z = box.maxZ - d / 2 - 1;
    if (w > 8 && d > 8) tryBuilding(ctx, makeBuilding(ctx, district, "warehouse", x, z, w, d, range(rng, 6, 9)), 1);
    // A dock basin on the north side of blocks that border the quay (overlay water on the block).
    const basin = rect(box.minX + 6, box.maxX - 6, box.minZ + 2, box.minZ + 9);
    if (block.j === 1 && rng() < 0.7 && !ctx.city.garages.some((garage) => rectsOverlap(garage, basin, 1))) {
        ctx.city.water.push({ ...basin, kind: "basin" });
        for (let bx = basin.minX + 1; bx < basin.maxX; bx += 2.6) ctx.city.decor.push({ type: "bollard", x: bx, z: basin.maxZ + 0.8 });
    }
    addContainerStacks(ctx, box, district, 3 + Math.floor(rng() * 3), true);
    const crane = { x: east ? box.minX + 6 : box.maxX - 12, z: box.minZ + 14 };
    if (tryProp(ctx, { type: "crane", x: crane.x, z: crane.z, yaw: 0, radius: 1.45, district })) {
        ctx.city.decor.push({ type: "beaconA", x: crane.x + 4.9, y: 7.6, z: crane.z }, { type: "beaconB", x: crane.x, y: 8.1, z: crane.z });
    }
    for (let i = 0; i < 4; i += 1) {
        const p = randomPoint(rng, box, 1.5);
        tryProp(ctx, { type: "harborCrate", x: p.x, z: p.z, yaw: rng() * Math.PI, levels: 2 + (i % 2), radius: 1.05, district });
    }
}

/** Container stacks (oriented boxes): 1-2 x 1-2 containers, 1-3 high. Dock stacks stand a little askew. */
function addContainerStacks(ctx, box, district, count, dock) {
    const { rng, city } = ctx;
    for (let i = 0, tries = 0; i < count && tries < count * 6; tries += 1) {
        const rows = 1 + Math.floor(rng() * 2);
        const cols = 1 + Math.floor(rng() * 2);
        const levels = [];
        const base = 2 + Math.floor(rng() * 2);
        for (let k = 0; k < rows * cols; k += 1) levels.push(Math.max(1, base - Math.floor(rng() * 2)));
        const yaw = dock ? DOCK_STACK_YAWS[i % DOCK_STACK_YAWS.length] : 0;
        const hw = ((cols - 1) * 2.45 + 2.3) / 2;
        const hd = ((rows - 1) * 1.35 + 1.18) / 2;
        const r = Math.hypot(hw, hd);
        const p = randomPoint(rng, box, r + 0.5);
        if (!circleFree(ctx, p.x, p.z, r + 0.3)) continue;
        city.containers.push({ x: p.x, z: p.z, yaw, rows, cols, levels, hw, hd, dock, district });
        addSolidCircle(ctx, p.x, p.z, r);
        i += 1;
    }
}

function fillVillas(ctx, box, district) {
    const { rng } = ctx;
    for (let i = 0; i < 3; i += 1) {
        const p = randomPoint(rng, box, 8);
        tryBuilding(ctx, makeBuilding(ctx, district, "villa", p.x, p.z, range(rng, 8, 12), range(rng, 8, 12), range(rng, 5, 8)), 4);
    }
    for (let i = 0; i < 8; i += 1) {
        const p = randomPoint(rng, box, 2);
        tryProp(ctx, { type: "tree", x: p.x, z: p.z, radius: 1.8, cone: rng() < 0.5, scale: range(rng, 0.85, 1.45), hue: range(rng, 0.3, 0.36), district });
    }
}

function fillPark(ctx, block) {
    const { rng, city } = ctx;
    const box = rect(block.minX, block.maxX, block.minZ, block.maxZ);
    const district = block.district;
    if (block.kind === "lake") {
        const radius = Math.min(box.maxX - box.minX, box.maxZ - box.minZ) / 2 - 9;
        city.lakes.push({ x: (box.minX + box.maxX) / 2, z: (box.minZ + box.maxZ) / 2, radius, scaleZ: 1 });
    } else if (!block.crossed) {
        // Two crossing footpaths (shortcut zones), a pond on most lawns.
        const pz = (box.minZ + box.maxZ) / 2 + range(rng, -8, 8);
        const px = (box.minX + box.maxX) / 2 + range(rng, -8, 8);
        city.paths.push({ ...rect(box.minX + 1, box.maxX - 1, pz - 1.2, pz + 1.2), x: (box.minX + box.maxX) / 2, z: pz, width: box.maxX - box.minX - 2, depth: 2.4 });
        city.paths.push({ ...rect(px - 1.2, px + 1.2, box.minZ + 1, box.maxZ - 1), x: px, z: (box.minZ + box.maxZ) / 2, width: 2.4, depth: box.maxZ - box.minZ - 2 });
        if (rng() < 0.55) {
            const q = randomPoint(rng, shrink(box, 12), 0);
            const r = range(rng, 3.5, 6);
            if (Math.abs(q.x - px) > r + 2 && Math.abs(q.z - pz) > r + 2) city.ponds.push({ x: q.x, z: q.z, r, scaleZ: 1.3 });
        }
        if (rng() < 0.35) {
            const q = randomPoint(rng, shrink(box, 10), 0);
            tryProp(ctx, { type: "pavilion", x: q.x, z: q.z, yaw: 0, radius: 2.3, district });
        }
    }
    const trees = 14 + Math.floor(rng() * 8);
    for (let i = 0, tries = 0; i < trees && tries < trees * 4; tries += 1) {
        const p = randomPoint(rng, box, 1.5);
        if (onPath(city, p.x, p.z, 1.9)) continue;
        if (tryProp(ctx, { type: "tree", x: p.x, z: p.z, radius: 1.8, cone: rng() < 0.4, scale: range(rng, 0.85, 1.45), hue: range(rng, 0.3, 0.36), district })) i += 1;
    }
    for (let i = 0; i < 3; i += 1) {
        const p = randomPoint(rng, box, 3);
        tryProp(ctx, { type: "bench", x: p.x, z: p.z, yaw: rng() < 0.5 ? 0 : Math.PI, radius: 0.9, district });
    }
    if (rng() < 0.4) {
        const p = randomPoint(rng, box, 4);
        const alongX = rng() < 0.5;
        tryProp(ctx, { type: "fence", x: p.x, z: p.z, yaw: alongX ? 0 : Math.PI / 2, axis: alongX ? "x" : "z", sections: 3, radius: 1.45, district });
    }
}

function onPath(city, x, z, r) {
    for (const path of city.paths) if (circleHitsRect(x, z, r, path)) return true;
    return false;
}

function fillSea(ctx, block) {
    const { city } = ctx;
    // Open water beyond the quay edge, quay land (block surface) between the perimeter road and the edge.
    const west = block.i === 0;
    const north = block.j === 0;
    // The corner block is all sea; the side blocks keep a quay strip next to the perimeter road.
    const sea = west && north
        ? rect(block.minX, block.maxX, block.minZ, block.maxZ)
        : rect(block.minX, west ? QUAY_EDGE : block.maxX, block.minZ, north ? QUAY_EDGE : block.maxZ);
    city.water.push({ ...sea, kind: "sea" });
    if (west && north) return;
    if (west) {
        for (let z = block.minZ + 4; z < block.maxZ; z += 4) city.decor.push({ type: "bollard", x: QUAY_EDGE + 0.9, z });
        if (block.j === 4) city.landmarks.push({ kind: "ship", x: (block.minX + QUAY_EDGE) / 2 - 2, z: (block.minZ + block.maxZ) / 2, district: "docks" });
    } else {
        for (let x = block.minX + 4; x < block.maxX; x += 4) city.decor.push({ type: "bollard", x, z: QUAY_EDGE + 0.9 });
    }
}

function fillForest(ctx, block) {
    const { rng } = ctx;
    const box = rect(block.minX, block.maxX, block.minZ, block.maxZ);
    const count = Math.round(((box.maxX - box.minX) * (box.maxZ - box.minZ)) / 90);
    for (let i = 0; i < count; i += 1) {
        const p = randomPoint(rng, box, 2);
        tryProp(ctx, { type: "tree", x: p.x, z: p.z, radius: 1.8, cone: rng() < 0.7, scale: range(rng, 1, 1.6), hue: range(rng, 0.28, 0.34), district: block.district });
    }
}

/** Street lamps on the sidewalks of the road lines, staggered left and right, kept clear of crossings. */
function addLamps(ctx) {
    const { city, rng } = ctx;
    const tints = { core: "#ff7ad9", foundry: "#ff9a3c", hillside: "#ffd9a0", docks: "#7fc4ff", oldtown: "#ffc27a" };
    for (const road of city.roads) {
        if (road.kind !== "line") continue;
        const offset = road.width / 2 + LAMP_SETBACK;
        let side = rng() < 0.5 ? -1 : 1;
        for (let s = -CITY_HALF + 6 + rng() * 10; s < CITY_HALF - 4; s += LAMP_STEP) {
            side = -side;
            const x = road.along === "z" ? road.at + side * offset : s;
            const z = road.along === "z" ? s : road.at + side * offset;
            const district = districtIdAt(x, z);
            tryProp(ctx, { type: "lamp", x, z, yaw: 0, radius: 0.75, tint: tints[district], district });
        }
    }
}

/** Puddle decals on the road lines (decor: drawn only in the wet). */
function addPuddles(ctx) {
    const { city, rng } = ctx;
    const lines = city.roads.filter((road) => road.kind === "line");
    for (let i = 0; i < 180; i += 1) {
        const road = lines[Math.floor(rng() * lines.length)];
        const along = range(rng, -CITY_HALF + 8, CITY_HALF - 8);
        const across = (rng() - 0.5) * (road.width - 1.6);
        const size = range(rng, 0.9, 2.3);
        city.decor.push({
            type: "puddle",
            x: road.along === "z" ? road.at + across : along,
            z: road.along === "z" ? along : road.at + across,
            ry: rng() * Math.PI,
            sx: size * range(rng, 1.2, 2),
            sz: size,
        });
    }
}

/** Scanner zones on a crossing in Neon Core, Foundry and Docks. */
function addScanners(ctx) {
    const { city, rng } = ctx;
    const defs = [
        { districtId: "core", label: "Core-Scan", heatBoost: 0.9, color: "#63c8ff", radius: 9.4 },
        { districtId: "foundry", label: "Werkhof-Scan", heatBoost: 1.05, color: "#ffb25c", radius: 10.2 },
        { districtId: "docks", label: "Hafenzoll", heatBoost: 1.15, color: "#7fd6ff", radius: 9.8 },
    ];
    for (const def of defs) {
        const crossings = city.nodes.filter((node) => districtIdAt(node.x, node.z) === def.districtId
            && CITY_LINES.includes(node.x) && CITY_LINES.includes(node.z) && Math.abs(node.x) < CITY_HALF - 40 && Math.abs(node.z) < CITY_HALF - 40
            && !(node.x === 0 && node.z === 0) && !city.pois.some((poi) => Math.hypot(poi.x - node.x, poi.z - node.z) < 30));
        const node = crossings[Math.floor(rng() * crossings.length)];
        city.scanners.push({ ...def, x: node.x, z: node.z });
    }
}

// ---- Surface raster ----------------------------------------------------------------------------------------

/** 0.5 m raster of the surface code under every point (ground, road, block, sidewalk, sea, raised road). */
function rasterizeSurface(city) {
    const extent = CITY_HALF + CITY_EDGE;
    const n = Math.round((extent * 2) / SURFACE_CELL);
    const data = new Uint8Array(n * n);
    const fill = (minX, maxX, minZ, maxZ, code) => {
        const i0 = Math.max(0, Math.round((minX + extent) / SURFACE_CELL));
        const i1 = Math.min(n, Math.round((maxX + extent) / SURFACE_CELL));
        const j0 = Math.max(0, Math.round((minZ + extent) / SURFACE_CELL));
        const j1 = Math.min(n, Math.round((maxZ + extent) / SURFACE_CELL));
        for (let j = j0; j < j1; j += 1) data.fill(code, j * n + i0, j * n + i1);
    };
    for (const water of city.water) if (water.kind === "sea") fill(water.minX, water.maxX, water.minZ, water.maxZ, SURFACE.sea);
    for (const block of city.blocks) {
        for (const sub of block.subBlocks) {
            const land = clipSea(sub, city);
            if (!land) continue;
            fill(land.minX, land.maxX, land.minZ, land.maxZ, block.sidewalk ? SURFACE.sidewalk : SURFACE.block);
            if (block.sidewalk) {
                const inner = shrink(sub, SIDEWALK_WIDTH);
                fill(inner.minX, inner.maxX, inner.minZ, inner.maxZ, SURFACE.block);
            }
        }
    }
    for (const road of city.roads) {
        if (road.kind === "diagonal") continue;
        const half = road.width / 2;
        if (road.along === "z") fill(road.at - half, road.at + half, Math.min(road.az, road.bz), Math.max(road.az, road.bz), SURFACE.road);
        else fill(Math.min(road.ax, road.bx), Math.max(road.ax, road.bx), road.at - half, road.at + half, SURFACE.road);
    }
    const diagonal = city.roads.find((road) => road.kind === "diagonal");
    const half = diagonal.width / 2;
    for (let j = 0; j < n; j += 1) {
        const z = -extent + (j + 0.5) * SURFACE_CELL;
        if (z < Math.min(diagonal.az, diagonal.bz) - half || z > Math.max(diagonal.az, diagonal.bz) + half) continue;
        for (let i = 0; i < n; i += 1) {
            const x = -extent + (i + 0.5) * SURFACE_CELL;
            if (distanceToSegment(x, z, diagonal.ax, diagonal.az, diagonal.bx, diagonal.bz) <= half) data[j * n + i] = SURFACE.raisedRoad;
        }
    }
    return { extent, cell: SURFACE_CELL, n, data };
}

/** The land part of a sub-block (the sea blocks keep only their quay strip). */
function clipSea(sub, city) {
    let land = rect(sub.minX, sub.maxX, sub.minZ, sub.maxZ);
    for (const water of city.water) {
        if (water.kind !== "sea" || !rectsOverlap(land, water)) continue;
        if (water.maxX >= land.maxX && water.minX <= land.minX) {
            if (water.maxZ < land.maxZ) land = rect(land.minX, land.maxX, water.maxZ, land.maxZ);
            else return null;
        } else if (water.maxZ >= land.maxZ && water.minZ <= land.minZ) {
            land = rect(water.maxX, land.maxX, land.minZ, land.maxZ);
        }
    }
    return land.maxX > land.minX && land.maxZ > land.minZ ? land : null;
}

/** Surface code at (x, z) from a city raster. Pure and allocation-free. */
export function surfaceCodeAt(surface, x, z) {
    const i = Math.floor((x + surface.extent) / surface.cell);
    const j = Math.floor((z + surface.extent) / surface.cell);
    if (i < 0 || j < 0 || i >= surface.n || j >= surface.n) return SURFACE.ground;
    return surface.data[j * surface.n + i];
}

/** The land rectangle of a block's sub-block (for the mesh: sea blocks keep their quay strip only). */
export function landOf(sub, city) {
    return clipSea(sub, city);
}

// ---- Queries -----------------------------------------------------------------------------------------------

/** Nearest point on any road centre line to (x, z); writes {x, z, road} into `out`. */
export function nearestRoadPoint(city, x, z, out = { x: 0, z: 0, road: null }) {
    let best = Infinity;
    for (let i = 0; i < city.roads.length; i += 1) {
        const road = city.roads[i];
        const dx = road.bx - road.ax;
        const dz = road.bz - road.az;
        const len2 = dx * dx + dz * dz;
        let t = len2 > 0 ? ((x - road.ax) * dx + (z - road.az) * dz) / len2 : 0;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const px = road.ax + dx * t;
        const pz = road.az + dz * t;
        const d = (px - x) * (px - x) + (pz - z) * (pz - z);
        if (d < best) {
            best = d;
            out.x = px;
            out.z = pz;
            out.road = road;
        }
    }
    return out;
}

/** FNV-1a fingerprint of the generated content (roads, graph, buildings, props, containers, garages). */
export function cityHash(city) {
    const round = (value) => Math.round(value * 1000) / 1000;
    const parts = [
        city.roads.map((r) => [r.name, r.class, round(r.ax), round(r.az), round(r.bx), round(r.bz)]),
        city.nodes.map((n) => [round(n.x), round(n.z)]),
        city.edges.map((e) => [e.a, e.b]),
        city.blocks.map((b) => [b.kind, b.district]),
        city.buildings.map((b) => [round(b.x), round(b.z), round(b.w), round(b.d), round(b.h)]),
        city.props.map((p) => [p.type, round(p.x), round(p.z)]),
        city.containers.map((c) => [round(c.x), round(c.z), c.rows, c.cols]),
        city.garages.map((g) => [round(g.x), round(g.z), g.side]),
    ];
    const text = JSON.stringify(parts);
    let hash = 0x811c9dc5;
    for (let i = 0; i < text.length; i += 1) {
        hash ^= text.charCodeAt(i);
        hash = Math.imul(hash, 0x01000193);
    }
    return (hash >>> 0).toString(16).padStart(8, "0");
}
