import { CONFIG } from "../config.js";

// Uniform grid: each item is registered in every cell its (margin-expanded) box touches,
// so a lookup at (x, z) only needs the single cell containing that point.
const GRID_CELL = 8;
const GRID_OFFSET = 24;
const GRID_STRIDE = 64;
const EMPTY_CELL = [];

function gridKey(x, z) {
    return (Math.floor(x / GRID_CELL) + GRID_OFFSET) * GRID_STRIDE + Math.floor(z / GRID_CELL) + GRID_OFFSET;
}

export function buildGrid(items, margin) {
    const cells = new Map();
    for (const item of items) {
        const hw = item.hw ?? item.radius ?? 0;
        const hd = item.hd ?? item.radius ?? 0;
        const minX = Math.floor((item.x - hw - margin) / GRID_CELL);
        const maxX = Math.floor((item.x + hw + margin) / GRID_CELL);
        const minZ = Math.floor((item.z - hd - margin) / GRID_CELL);
        const maxZ = Math.floor((item.z + hd + margin) / GRID_CELL);
        for (let cx = minX; cx <= maxX; cx += 1) {
            for (let cz = minZ; cz <= maxZ; cz += 1) {
                const key = (cx + GRID_OFFSET) * GRID_STRIDE + cz + GRID_OFFSET;
                const bucket = cells.get(key);
                if (bucket) bucket.push(item);
                else cells.set(key, [item]);
            }
        }
    }
    return cells;
}

/** Building boxes in the grid cell at (x, z); the whole list while the world is still being generated. */
export function buildingsNear(world, x, z) {
    if (!world.grid) return world.buildings; // still generating the world
    return world.grid.buildings.get(gridKey(x, z)) ?? EMPTY_CELL;
}

/** Props in the grid cell at (x, z). */
export function obstaclesNear(world, x, z) {
    if (!world.grid) return world.obstacles;
    return world.grid.obstacles.get(gridKey(x, z)) ?? EMPTY_CELL;
}

// Contacts with (float-level) zero penetration do not count: a push-out leaves the circle at exactly r,
// and that resting contact must not read as a new hit on the next step (DRIVE-M3).
const CONTACT_EPSILON = 1e-6;

// The player's footprint as two circles along the heading (DRIVE-7): centres at +-circleOffsetShare * length,
// radius circleRadiusShare * width. A Comet (4.2 x 2.0 m) gets two 1.1 m circles 1.05 m ahead and behind.
const CIRCLE_OFFSET_SHARE = 0.25;
const CIRCLE_RADIUS_SHARE = 0.55;

/** Fresh contact record for pushOutBoxes / pushOutCar: {hit, nx, nz, depth, inside}. */
export function createContact() {
    return { hit: false, nx: 0, nz: 0, depth: 0, inside: false };
}

/** Fresh body-pair record for resolveBodies. */
export function createBodyContact() {
    return { hit: false, nx: 0, nz: 0, dist: 0, overlap: 0, ax: 0, az: 0, bx: 0, bz: 0 };
}

function clearContact(out) {
    out.hit = false;
    out.nx = 0;
    out.nz = 0;
    out.depth = 0;
    out.inside = false;
    return out;
}

/**
 * Pushes a circle at `pos` (radius r) out of the building boxes (AABBs) near it and moves `pos`.
 * Writes `out` = {hit, nx, nz, depth, inside}: the outward contact normal (direction of the total push),
 * the deepest penetration and whether the centre was inside a box (no usable normal from the closest point).
 * Only real penetration counts: d^2 < r^2 - 1e-6 (DRIVE-M3). Returns `out`.
 */
export function pushOutBoxes(world, pos, r, out) {
    clearContact(out);
    let pushX = 0;
    let pushZ = 0;
    const limit = r * r - CONTACT_EPSILON;
    const boxes = buildingsNear(world, pos.x, pos.z);
    for (let i = 0; i < boxes.length; i += 1) {
        const box = boxes[i];
        const minX = box.x - box.hw;
        const maxX = box.x + box.hw;
        const minZ = box.z - box.hd;
        const maxZ = box.z + box.hd;
        const dx = pos.x - Math.min(maxX, Math.max(minX, pos.x));
        const dz = pos.z - Math.min(maxZ, Math.max(minZ, pos.z));
        const d2 = dx * dx + dz * dz;
        if (d2 >= limit) continue;
        let px = 0;
        let pz = 0;
        let depth;
        if (d2 === 0) {
            // Centre inside the box: leave through the nearest face.
            const left = pos.x - minX;
            const right = maxX - pos.x;
            const near = pos.z - minZ;
            const far = maxZ - pos.z;
            if (Math.min(left, right) < Math.min(near, far)) {
                depth = Math.min(left, right) + r;
                px = left < right ? -depth : depth;
            } else {
                depth = Math.min(near, far) + r;
                pz = near < far ? -depth : depth;
            }
            out.inside = true;
        } else {
            const distance = Math.sqrt(d2);
            depth = r - distance;
            px = (dx / distance) * depth;
            pz = (dz / distance) * depth;
        }
        pos.x += px;
        pos.z += pz;
        pushX += px;
        pushZ += pz;
        out.hit = true;
        out.depth = Math.max(out.depth, depth);
    }
    if (out.hit) setNormal(out, pushX, pushZ);
    return out;
}

function setNormal(out, x, z) {
    const length = Math.hypot(x, z);
    if (length > 1e-9) {
        out.nx = x / length;
        out.nz = z / length;
    }
}

/** Writes a car model's two-circle footprint onto the body: p.circleOffset (along the heading) and p.circleRadius. */
export function setCarCircles(p, model) {
    p.circleOffset = (model?.length ?? 4.2) * CIRCLE_OFFSET_SHARE;
    p.circleRadius = (model?.width ?? 2) * CIRCLE_RADIUS_SHARE;
    return p;
}

const circle = { x: 0, z: 0 };
const circleContact = createContact();

/**
 * Pushes a car body out of the buildings as two circles along its heading (front, then rear; each push moves
 * the whole body). Reads p.x, p.z, p.rotation, p.circleOffset and p.circleRadius (falls back to one circle of
 * p.radius). Moves p.x/p.z and writes `out` like pushOutBoxes, with the normal of the total push.
 */
export function pushOutCar(world, p, out) {
    clearContact(out);
    const offset = p.circleOffset ?? 0;
    const radius = p.circleRadius ?? p.radius ?? CONFIG.player.radius;
    const fx = Math.sin(p.rotation ?? 0) * offset;
    const fz = Math.cos(p.rotation ?? 0) * offset;
    let pushX = 0;
    let pushZ = 0;
    for (let side = 1; side >= -1; side -= 2) {
        circle.x = p.x + fx * side;
        circle.z = p.z + fz * side;
        pushOutBoxes(world, circle, radius, circleContact);
        if (!circleContact.hit) continue;
        const dx = circle.x - (p.x + fx * side);
        const dz = circle.z - (p.z + fz * side);
        p.x += dx;
        p.z += dz;
        pushX += dx;
        pushZ += dz;
        out.hit = true;
        out.inside = out.inside || circleContact.inside;
        out.depth = Math.max(out.depth, circleContact.depth);
        // Two opposite pushes (a tight gap) cancel out; keep the last contact's normal then.
        out.nx = circleContact.nx;
        out.nz = circleContact.nz;
        if (offset === 0) break;
    }
    if (out.hit) setNormal(out, pushX, pushZ);
    return out;
}

/**
 * First unbroken prop touching the car's footprint circles (front first). Fills `out` with
 * {obstacle, cx, cz, radius} (the touching circle) and returns the obstacle, or null.
 */
export function propContact(world, p, out) {
    const offset = p.circleOffset ?? 0;
    const radius = p.circleRadius ?? p.radius ?? CONFIG.player.radius;
    const fx = Math.sin(p.rotation ?? 0) * offset;
    const fz = Math.cos(p.rotation ?? 0) * offset;
    for (let side = 1; side >= -1; side -= 2) {
        const cx = p.x + fx * side;
        const cz = p.z + fz * side;
        const obstacles = obstaclesNear(world, cx, cz);
        for (let i = 0; i < obstacles.length; i += 1) {
            const obstacle = obstacles[i];
            if (obstacle.destroyed) continue;
            const dx = cx - obstacle.x;
            const dz = cz - obstacle.z;
            const rr = radius + obstacle.radius;
            if (dx * dx + dz * dz < rr * rr - CONTACT_EPSILON) {
                out.obstacle = obstacle;
                out.cx = cx;
                out.cz = cz;
                out.radius = radius;
                return obstacle;
            }
        }
        if (offset === 0) break;
    }
    out.obstacle = null;
    return null;
}

/**
 * Mass-based separation of two round bodies (DRIVE-12), meant to run every physics step; cooldowns only gate
 * damage and effects. Computes the shares but does not move anything, so the player's share can go through
 * nudgePlayer: a moves by (out.ax, out.az), b by (out.bx, out.bz), the lighter body further.
 * `out.nx/nz` is the unit normal from a to b. Returns `out` (out.hit false when they do not overlap).
 */
export function resolveBodies(a, b, massA, massB, minDist, out) {
    let dx = b.x - a.x;
    let dz = b.z - a.z;
    const d2 = dx * dx + dz * dz;
    out.hit = d2 < minDist * minDist;
    if (!out.hit) {
        out.overlap = 0;
        out.ax = out.az = out.bx = out.bz = 0;
        return out;
    }
    let dist = Math.sqrt(d2);
    if (dist < 1e-6) {
        // Dead centre: separate along +x (deterministic).
        dx = 1;
        dz = 0;
        dist = 0;
    }
    const length = dist > 0 ? dist : 1;
    out.nx = dx / length;
    out.nz = dz / length;
    out.dist = dist;
    out.overlap = minDist - dist;
    const total = Math.max(1e-6, massA + massB);
    const shareA = (out.overlap * massB) / total;
    const shareB = (out.overlap * massA) / total;
    out.ax = -out.nx * shareA;
    out.az = -out.nz * shareA;
    out.bx = out.nx * shareB;
    out.bz = out.nz * shareB;
    return out;
}

const nudgeContact = createContact();

/**
 * External position correction for the player (traffic/police separation, hazards): moves by (dx, dz) and
 * immediately pushes the car back out of any building, without damage (DRIVE-M4). The velocity part into
 * the wall is dropped too, so the next player step does not read the shove as a crash of its own.
 */
export function nudgePlayer(world, p, dx, dz) {
    p.x += dx;
    p.z += dz;
    pushOutCar(world, p, nudgeContact);
    if (nudgeContact.hit) {
        const into = (p.vx ?? 0) * nudgeContact.nx + (p.vz ?? 0) * nudgeContact.nz;
        if (into < 0) {
            p.vx -= into * nudgeContact.nx;
            p.vz -= into * nudgeContact.nz;
            p.speed = Math.sin(p.rotation ?? 0) * p.vx + Math.cos(p.rotation ?? 0) * p.vz;
            p.speedMag = Math.hypot(p.vx, p.vz);
        }
    }
    return nudgeContact.hit;
}
