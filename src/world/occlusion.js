import { buildingsNear } from "./collision.js";

/**
 * Camera occlusion (CAM-3), pure: which building boxes stand between the camera and the player's car, and how far
 * each one is faded out. A slab test of the sight lines car -> camera against the boxes near them (spatial grid)
 * fills at most FADE_SLOTS slots; the shader side (world/occlusionShader.js) dithers those volumes away.
 * Nothing is allocated per frame.
 */

export const FADE_SLOTS = 8;
/** Share of the way to the target per second (exponential). */
export const FADE_RATE = 6;
/** Buildings stay solid below this height (m): the wall line remains readable. */
export const FADE_KEEP_HEIGHT = 1.5;
/** The shaded volume reaches this far above the collision height: roof slab, antenna and beacon. */
const ROOF_EXTRA = 6;
// The shaded box is a little larger than the collision box, so faces exactly on its border are inside.
const SHADE_PAD = 0.05;
// Sight lines end on the car: its centre, nose, tail and both flanks (metres along / across the heading).
const TARGET_HEIGHT = 1;
const TARGETS = Object.freeze([[0, 0], [1.5, 0], [-1.5, 0], [0, 0.8], [0, -0.8]].map(Object.freeze));
// Grid cells are sampled this far apart along the sight line (the building grid's margin is 6 m).
const SAMPLE_STEP = 5;
const SNAP = 0.01;

/**
 * The uniforms every city material shares. uFadeBoxes holds vec4(minX, minZ, maxX, maxZ) per slot, flat
 * (three uploads a Float32Array as vec4[]); slots 0..uFadeCount-1 are sorted by distance to the car.
 */
export function createFadeUniforms() {
    return {
        uFadeBoxes: { value: new Float32Array(FADE_SLOTS * 4) },
        uFadeHeight: { value: new Float32Array(FADE_SLOTS) },
        uFadeAmount: { value: new Float32Array(FADE_SLOTS) },
        uFadeCount: { value: 0 },
    };
}

export const occlusionUniforms = createFadeUniforms();

/** Slab test: does the segment a -> b cross the axis-aligned box? */
export function segmentHitsBox(ax, ay, az, bx, by, bz, minX, maxX, minY, maxY, minZ, maxZ) {
    let enter = 0;
    let exit = 1;
    // Per axis: clip [enter, exit] to the part of the segment inside the slab.
    const dx = bx - ax;
    if (dx !== 0) {
        const t0 = (minX - ax) / dx;
        const t1 = (maxX - ax) / dx;
        enter = Math.max(enter, Math.min(t0, t1));
        exit = Math.min(exit, Math.max(t0, t1));
    } else if (ax < minX || ax > maxX) return false;
    const dy = by - ay;
    if (dy !== 0) {
        const t0 = (minY - ay) / dy;
        const t1 = (maxY - ay) / dy;
        enter = Math.max(enter, Math.min(t0, t1));
        exit = Math.min(exit, Math.max(t0, t1));
    } else if (ay < minY || ay > maxY) return false;
    const dz = bz - az;
    if (dz !== 0) {
        const t0 = (minZ - az) / dz;
        const t1 = (maxZ - az) / dz;
        enter = Math.max(enter, Math.min(t0, t1));
        exit = Math.min(exit, Math.max(t0, t1));
    } else if (az < minZ || az > maxZ) return false;
    return enter <= exit;
}

/**
 * Tall things that hide the car but are no building collision box: the roofs over the garage bays and the
 * Foundry's smokestack, as {x, z, hw, hd, h}.
 */
export function extraOccluders(city) {
    const boxes = [];
    for (const garage of city?.garages ?? []) {
        // The roof slab overhangs the bay by the wall thickness plus 0.2 m (world/buildings.js addGarage).
        boxes.push({ x: garage.x, z: garage.z, hw: (garage.maxX - garage.minX) / 2 + 0.7, hd: (garage.maxZ - garage.minZ) / 2 + 0.7, h: garage.roofTop });
    }
    for (const landmark of city?.landmarks ?? []) {
        if (landmark.kind === "smokestack") boxes.push({ x: landmark.x, z: landmark.z, hw: 1.6, hd: 1.6, h: 26 });
    }
    return boxes;
}

/** Whether box a comes before box b: nearer to the car first, ties by position (deterministic). */
function before(distanceA, a, distanceB, b) {
    if (distanceA !== distanceB) return distanceA < distanceB;
    return a.x !== b.x ? a.x < b.x : a.z < b.z;
}

function distanceToBox(box, x, z) {
    const dx = Math.max(0, Math.abs(x - box.x) - box.hw);
    const dz = Math.max(0, Math.abs(z - box.z) - box.hd);
    return dx * dx + dz * dz;
}

export function createOcclusion(world, uniforms = occlusionUniforms) {
    const extras = extraOccluders(world.city);
    // Occluders of the current frame, nearest first.
    const found = new Array(FADE_SLOTS).fill(null);
    const foundDistance = new Float64Array(FADE_SLOTS);
    let foundCount = 0;
    // A box keeps its slot until it has faded back in completely.
    const slots = new Array(FADE_SLOTS).fill(null);
    const amounts = new Float64Array(FADE_SLOTS);
    const order = new Int32Array(FADE_SLOTS);
    const orderDistance = new Float64Array(FADE_SLOTS);
    // Last frame a box was tested (several grid cells list the same building).
    const tested = new Map();
    let frame = 0;

    function reset() {
        slots.fill(null);
        amounts.fill(0);
        uniforms.uFadeAmount.value.fill(0);
        uniforms.uFadeCount.value = 0;
        foundCount = 0;
    }

    function blocksSight(box, eye, pose, sin, cos) {
        for (let i = 0; i < TARGETS.length; i += 1) {
            const along = TARGETS[i][0];
            const across = TARGETS[i][1];
            if (segmentHitsBox(
                pose.x + sin * along + cos * across, TARGET_HEIGHT, pose.z + cos * along - sin * across,
                eye.x, eye.y, eye.z,
                box.x - box.hw, box.x + box.hw, FADE_KEEP_HEIGHT, box.h, box.z - box.hd, box.z + box.hd,
            )) return true;
        }
        return false;
    }

    function consider(box, eye, pose, sin, cos) {
        if (tested.get(box) === frame) return;
        tested.set(box, frame);
        if (!blocksSight(box, eye, pose, sin, cos)) return;
        const distance = distanceToBox(box, pose.x, pose.z);
        let at = foundCount;
        while (at > 0 && before(distance, box, foundDistance[at - 1], found[at - 1])) at -= 1;
        if (at >= FADE_SLOTS) return;
        for (let i = Math.min(foundCount, FADE_SLOTS - 1); i > at; i -= 1) {
            found[i] = found[i - 1];
            foundDistance[i] = foundDistance[i - 1];
        }
        found[at] = box;
        foundDistance[at] = distance;
        foundCount = Math.min(FADE_SLOTS, foundCount + 1);
    }

    function detect(eye, pose) {
        frame += 1;
        foundCount = 0;
        const sin = Math.sin(pose.rotation);
        const cos = Math.cos(pose.rotation);
        const steps = Math.max(1, Math.ceil(Math.hypot(eye.x - pose.x, eye.z - pose.z) / SAMPLE_STEP));
        for (let step = 0; step <= steps; step += 1) {
            const t = step / steps;
            const boxes = buildingsNear(world, pose.x + (eye.x - pose.x) * t, pose.z + (eye.z - pose.z) * t);
            for (let i = 0; i < boxes.length; i += 1) consider(boxes[i], eye, pose, sin, cos);
        }
        for (let i = 0; i < extras.length; i += 1) consider(extras[i], eye, pose, sin, cos);
    }

    function occludes(box) {
        for (let i = 0; i < foundCount; i += 1) if (found[i] === box) return true;
        return false;
    }

    function fade(k) {
        // Running fades first (a box that stopped occluding frees its slot once it is solid again) ...
        for (let s = 0; s < FADE_SLOTS; s += 1) {
            const box = slots[s];
            if (!box) continue;
            const target = occludes(box) ? 1 : 0;
            amounts[s] += (target - amounts[s]) * k;
            if (Math.abs(target - amounts[s]) < SNAP) amounts[s] = target;
            if (target === 0 && amounts[s] === 0) slots[s] = null;
        }
        // ... then new occluders, nearest first, into the free slots.
        for (let i = 0; i < foundCount; i += 1) {
            if (slots.indexOf(found[i]) >= 0) continue;
            const s = slots.indexOf(null);
            if (s < 0) return;
            slots[s] = found[i];
            amounts[s] = 1 - k < SNAP ? 1 : k;
        }
    }

    function write(pose) {
        let count = 0;
        for (let s = 0; s < FADE_SLOTS; s += 1) {
            if (!slots[s] || amounts[s] <= 0) continue;
            const distance = distanceToBox(slots[s], pose.x, pose.z);
            let at = count;
            while (at > 0 && before(distance, slots[s], orderDistance[at - 1], slots[order[at - 1]])) {
                order[at] = order[at - 1];
                orderDistance[at] = orderDistance[at - 1];
                at -= 1;
            }
            order[at] = s;
            orderDistance[at] = distance;
            count += 1;
        }
        const boxes = uniforms.uFadeBoxes.value;
        for (let i = 0; i < count; i += 1) {
            const box = slots[order[i]];
            boxes[i * 4] = box.x - box.hw - SHADE_PAD;
            boxes[i * 4 + 1] = box.z - box.hd - SHADE_PAD;
            boxes[i * 4 + 2] = box.x + box.hw + SHADE_PAD;
            boxes[i * 4 + 3] = box.z + box.hd + SHADE_PAD;
            uniforms.uFadeHeight.value[i] = box.h + ROOF_EXTRA;
            uniforms.uFadeAmount.value[i] = amounts[order[i]];
        }
        uniforms.uFadeCount.value = count;
    }

    /**
     * Once per presented frame. `eye`: camera position, `pose`: the drawn player pose {x, z, rotation}.
     * `active` false (menu, garage) switches the fade off; `instant` (reduced motion) skips the dissolve.
     */
    function update(dt, eye, pose, { active = true, instant = false } = {}) {
        if (!active) {
            reset();
            return;
        }
        detect(eye, pose);
        fade(instant ? 1 : 1 - Math.exp(-FADE_RATE * Math.max(0, dt)));
        write(pose);
    }

    return { update, reset, uniforms };
}
