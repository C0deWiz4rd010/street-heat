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
