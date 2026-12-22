import { CONFIG } from "../config.js";

// Uniform grid: each item is registered in every cell its (margin-expanded) box touches,
// so a lookup at (x, z) only needs the single cell containing that point. Offset and stride cover cell
// indices -64..63 (+-512 m), so the 640 m city and its +-400 m sea border never alias two cells onto one key.
const GRID_CELL = 8;
const GRID_OFFSET = 64;
const GRID_STRIDE = 128;
const EMPTY_CELL = [];

function gridKey(x, z) {
    return (Math.floor(x / GRID_CELL) + GRID_OFFSET) * GRID_STRIDE + Math.floor(z / GRID_CELL) + GRID_OFFSET;
}

export function buildGrid(items, margin) {
    const cells = new Map();
    for (const item of items) {
        // An oriented box registers its world AABB (ex, ez), a building box its half extents, a prop its radius.
        const hw = item.ex ?? item.hw ?? item.radius ?? 0;
        const hd = item.ez ?? item.hd ?? item.radius ?? 0;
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

/** Oriented boxes (container stacks) in the grid cell at (x, z); the whole list without a grid. */
export function obbsNear(world, x, z) {
    if (!world.grid) return world.obbs ?? EMPTY_CELL;
    return world.grid.obbs?.get(gridKey(x, z)) ?? EMPTY_CELL;
}

/**
 * An oriented box on the ground (DRIVE-7): centre (x, z), half extents hw (local x) and hd (local z), turned
 * by `yaw` like a mesh's rotation.y. Adds the rotation (cos, sin) and the world AABB half extents (ex, ez) for
 * the grid. Every box gets the same fixed field list (no rest spread), so the hot circle tests
 * (circleObbPush, pushOutObbs, pushOutBoxes) see one object shape.
 */
export function createObb({ x, z, hw, hd, yaw = 0, h = 0, type = "obb", label = "", color = "" }) {
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    return {
        x,
        z,
        hw,
        hd,
        yaw,
        cos,
        sin,
        ex: Math.abs(cos) * hw + Math.abs(sin) * hd,
        ez: Math.abs(sin) * hw + Math.abs(cos) * hd,
        h,
        type,
        label,
        color,
    };
}

/** Whether a circle at (x, z) with radius r overlaps an oriented box (no push; sight and spawn checks). */
export function circleTouchesObb(obb, x, z, r) {
    const dx = x - obb.x;
    const dz = z - obb.z;
    const lx = dx * obb.cos - dz * obb.sin;
    const lz = dx * obb.sin + dz * obb.cos;
    const ox = lx - Math.min(obb.hw, Math.max(-obb.hw, lx));
    const oz = lz - Math.min(obb.hd, Math.max(-obb.hd, lz));
    return ox * ox + oz * oz < r * r;
}

const obbPush = { x: 0, z: 0, depth: 0, inside: false };

/**
 * Circle (centre `pos` {x, z}, radius r) against an oriented box: the offset is turned into the box's local
 * frame (by -yaw), tested against the local AABB, and the push is turned back. Writes the world push into `out`
 * ({x, z, depth, inside}) and returns true when the circle penetrates (d^2 < r^2 - epsilon). The centre comes
 * as an object and the limit as r and a constant, so a hot caller passes no freshly computed doubles (no boxing
 * at the call). Heap sampling (docs/perf-baseline.md, Phase 4a) still finds ~1 KB per step here while the
 * function runs as Maglev code; once TurboFan has it, it allocates nothing.
 */
export function circleObbPush(obb, pos, r, epsilon, out) {
    const limit = r * r - epsilon;
    const dx = pos.x - obb.x;
    const dz = pos.z - obb.z;
    // World -> local: the inverse of rotation.y (x' = x cos - z sin, z' = x sin + z cos).
    const lx = dx * obb.cos - dz * obb.sin;
    const lz = dx * obb.sin + dz * obb.cos;
    const ox = lx - Math.min(obb.hw, Math.max(-obb.hw, lx));
    const oz = lz - Math.min(obb.hd, Math.max(-obb.hd, lz));
    const d2 = ox * ox + oz * oz;
    if (d2 >= limit) return false;
    let localX = 0;
    let localZ = 0;
    if (d2 === 0) {
        // Centre inside: leave through the nearest face.
        const left = lx + obb.hw;
        const right = obb.hw - lx;
        const near = lz + obb.hd;
        const far = obb.hd - lz;
        if (Math.min(left, right) < Math.min(near, far)) {
            out.depth = Math.min(left, right) + r;
            localX = left < right ? -out.depth : out.depth;
        } else {
            out.depth = Math.min(near, far) + r;
            localZ = near < far ? -out.depth : out.depth;
        }
        out.inside = true;
    } else {
        const distance = Math.sqrt(d2);
        out.depth = r - distance;
        localX = (ox / distance) * out.depth;
        localZ = (oz / distance) * out.depth;
        out.inside = false;
    }
    // Local -> world (rotation.y): x = x' cos + z' sin, z = -x' sin + z' cos.
    out.x = localX * obb.cos + localZ * obb.sin;
    out.z = -localX * obb.sin + localZ * obb.cos;
    return true;
}

/**
 * Pushes a circle at `pos` (radius r) out of the oriented boxes near it and moves `pos` (traffic, police and
 * racers through world.pushOutBuildings). Returns whether it touched one.
 */
export function pushOutObbs(world, pos, r) {
    const obbs = obbsNear(world, pos.x, pos.z);
    let hit = false;
    for (let i = 0; i < obbs.length; i += 1) {
        if (!circleObbPush(obbs[i], pos, r, 0, obbPush)) continue;
        pos.x += obbPush.x;
        pos.z += obbPush.z;
        hit = true;
    }
    return hit;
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
 * Pushes a circle at `pos` (radius r) out of the building boxes (AABBs) and the oriented container boxes near it
 * and moves `pos`.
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
    // Container stacks: oriented boxes, same contact rules (DRIVE-7).
    const obbs = obbsNear(world, pos.x, pos.z);
    for (let i = 0; i < obbs.length; i += 1) {
        if (!circleObbPush(obbs[i], pos, r, CONTACT_EPSILON, obbPush)) continue;
        pos.x += obbPush.x;
        pos.z += obbPush.z;
        pushX += obbPush.x;
        pushZ += obbPush.z;
        out.hit = true;
        out.inside = out.inside || obbPush.inside;
        out.depth = Math.max(out.depth, obbPush.depth);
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
