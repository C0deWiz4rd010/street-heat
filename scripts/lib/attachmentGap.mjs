// How far attachments float over a body: distances between sampled surfaces (Phase 8b: at most 5 cm).

const STEP = 0.04;

function triangles(THREE, geometry, matrix) {
    const position = geometry.getAttribute("position");
    const index = geometry.index;
    const count = index ? index.count : position.count;
    const out = [];
    for (let i = 0; i < count; i += 3) {
        const corners = [0, 1, 2].map((k) => {
            const v = new THREE.Vector3().fromBufferAttribute(position, index ? index.getX(i + k) : i + k);
            return matrix ? v.applyMatrix4(matrix) : v;
        });
        const triangle = new THREE.Triangle(...corners);
        triangle.box = new THREE.Box3().setFromPoints(corners);
        out.push(triangle);
    }
    return out;
}

function samples(list) {
    const points = [];
    for (const { a, b, c } of list) {
        const n = Math.max(1, Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) / STEP));
        for (let i = 0; i <= n; i += 1) {
            for (let j = 0; j <= n - i; j += 1) points.push(a.clone().addScaledVector(b.clone().sub(a), i / n).addScaledVector(c.clone().sub(a), j / n));
        }
    }
    return points;
}

/** Whether any point lies within `limit` of the triangles. */
function reaches(points, list, limit) {
    const reach = new points[0].constructor();
    const around = list.length ? list[0].box.clone().setFromPoints(points).expandByScalar(limit) : null;
    for (const triangle of list) {
        if (!around.intersectsBox(triangle.box)) continue;
        for (const point of points) {
            if (triangle.box.distanceToPoint(point) <= limit && triangle.closestPointToPoint(point, reach).distanceTo(point) <= limit) return true;
        }
    }
    return false;
}

/** Shortest distance from the points to the triangles (for the report of a floating piece). */
function distance(points, list) {
    let best = Infinity;
    const near = new points[0].constructor();
    for (const triangle of list) {
        for (const point of points) {
            if (triangle.box.distanceToPoint(point) >= best) continue;
            best = Math.min(best, triangle.closestPointToPoint(point, near).distanceTo(point));
        }
    }
    return best;
}

/**
 * The pieces (geometries, with optional matrices) that do not reach the body within `limit`, neither directly nor
 * over other pieces. Returns [{ name, gap }] with the gap to the body.
 */
export function floatingPieces(THREE, bodyGeometries, pieces, limit = 0.05) {
    const body = bodyGeometries.flatMap((geometry) => triangles(THREE, geometry));
    const open = pieces.map(({ name, geometry, matrix }) => {
        const surface = triangles(THREE, geometry, matrix);
        return { name, surface, points: samples(surface) };
    });
    const supports = [...body];
    let found = true;
    while (found) {
        found = false;
        for (let i = open.length - 1; i >= 0; i -= 1) {
            if (!reaches(open[i].points, supports, limit)) continue;
            supports.push(...open[i].surface);
            open.splice(i, 1);
            found = true;
        }
    }
    return open.map(({ name, points }) => ({ name, gap: Number(distance(points, body).toFixed(3)) }));
}

/** The connected pieces of a geometry (vertices closer than 1 mm count as one), each as a non-indexed geometry. */
export function looseParts(THREE, geometry) {
    const position = geometry.getAttribute("position");
    const index = geometry.index;
    const count = index ? index.count : position.count;
    const parent = [];
    const find = (i) => {
        while (parent[i] !== i) i = parent[i] = parent[parent[i]];
        return i;
    };
    const ids = new Map();
    const id = (i) => {
        const key = [position.getX(i), position.getY(i), position.getZ(i)].map((v) => Math.round(v * 1000)).join();
        if (!ids.has(key)) {
            ids.set(key, parent.length);
            parent.push(parent.length);
        }
        return ids.get(key);
    };
    const faces = [];
    for (let i = 0; i < count; i += 3) {
        const vertices = [0, 1, 2].map((k) => (index ? index.getX(i + k) : i + k));
        const [a, b, c] = vertices.map(id);
        parent[find(a)] = find(c);
        parent[find(b)] = find(c);
        faces.push({ vertices, root: a });
    }
    const loose = new Map();
    for (const { vertices, root } of faces) {
        const key = find(root);
        if (!loose.has(key)) loose.set(key, []);
        for (const i of vertices) loose.get(key).push(position.getX(i), position.getY(i), position.getZ(i));
    }
    return [...loose.values()].map((list) => new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(list, 3)));
}

/**
 * The share of a part's surface that can be seen: from points on it, a ray to the sky or to the side gets past the
 * body. 0 = the part is buried in the body.
 */
export function visibleShare(THREE, bodyGeometries, partGeometries) {
    const body = bodyGeometries.flatMap((geometry) => triangles(THREE, geometry));
    const directions = [[0, 1, 0], [1, 0.3, 0], [-1, 0.3, 0], [0, 0.3, 1], [0, 0.3, -1], [0.7, 0.7, 0], [-0.7, 0.7, 0], [0, 0.7, 0.7], [0, 0.7, -0.7]]
        .map((d) => new THREE.Vector3(...d).normalize());
    const ray = new THREE.Ray();
    const hit = new THREE.Vector3();
    const normal = new THREE.Vector3();
    const escapes = (origin) => directions.some((direction) => {
        ray.set(origin, direction);
        return body.every((t) => !ray.intersectsBox(t.box) || !ray.intersectTriangle(t.a, t.b, t.c, false, hit));
    });
    let seen = 0;
    let total = 0;
    for (const surface of partGeometries.flatMap((geometry) => triangles(THREE, geometry))) {
        surface.getNormal(normal);
        // The middle and a point near each corner, a centimetre off the face.
        for (const [u, v] of [[1 / 3, 1 / 3], [0.8, 0.1], [0.1, 0.8], [0.1, 0.1]]) {
            const point = surface.a.clone().multiplyScalar(u).addScaledVector(surface.b, v).addScaledVector(surface.c, 1 - u - v);
            total += 1;
            if (escapes(point.addScaledVector(normal, 0.01))) seen += 1;
        }
    }
    return total ? seen / total : 0;
}

/** How many faces of the part pass through a face of the glass (touching an edge does not count). */
export function glassCuts(THREE, glass, partGeometries) {
    const panes = triangles(THREE, glass);
    const ray = new THREE.Ray();
    const hit = new THREE.Vector3();
    const direction = new THREE.Vector3();
    // An edge of `a` passes through the inside of `b`, at least 1 cm from the edge's ends.
    const pierces = (a, b) => [[a.a, a.b], [a.b, a.c], [a.c, a.a]].some(([from, to]) => {
        const length = direction.subVectors(to, from).length();
        if (length < 0.02) return false;
        ray.set(from, direction.divideScalar(length));
        if (!ray.intersectTriangle(b.a, b.b, b.c, false, hit)) return false;
        const at = hit.distanceTo(from);
        return at > 0.01 && at < length - 0.01;
    });
    let cuts = 0;
    for (const face of partGeometries.flatMap((geometry) => triangles(THREE, geometry))) {
        if (panes.some((pane) => pane.box.intersectsBox(face.box) && (pierces(face, pane) || pierces(pane, face)))) cuts += 1;
    }
    return cuts;
}
