import * as THREE from "three";

// Geometry-only parts library for the car builder (src/vehicles.js). Every builder returns plain
// geometries sorted by material group, so a whole car can be merged into a few meshes:
//   paint = body colour, trim = roof/wing colour, dark = rubber and bars, accent = stripes,
//   head = front lights (emissive), tail = rear lights (emissive, brake light).
// Coordinates: x across, y up, z along the car (+z is the front).

/** A box as non-indexed geometry (mergeable with extrusions), already moved into place. */
export function box(size, position) {
    return new THREE.BoxGeometry(size.x, size.y, size.z).toNonIndexed().translate(position.x, position.y, position.z);
}

/** A box tilted around the x axis (dump beds, tow booms), as non-indexed geometry. */
export function tiltedBox(size, position, tiltX) {
    return new THREE.BoxGeometry(size.x, size.y, size.z).toNonIndexed().rotateX(tiltX).translate(position.x, position.y, position.z);
}

/** A cylinder (vertical by default) as non-indexed geometry. */
export function cylinder(radius, height, position, segments = 10, tilt = { x: 0, z: 0 }) {
    const geometry = new THREE.CylinderGeometry(radius, radius, height, segments).toNonIndexed();
    if (tilt.x) geometry.rotateX(tilt.x);
    if (tilt.z) geometry.rotateZ(tilt.z);
    return geometry.translate(position.x, position.y, position.z);
}

const both = [-1, 1];

// Anchors (Phase 8b): the points of a body that attachments, lights and effects hang on. The Blender models bring
// their own (tools/blender); the box cars derive the same twelve from their measurements, so every builder reads
// anchors only. `roof` is the top of the roof panel, the bumper anchors are the outer bumper faces.
const ROOF_PANEL = 0.035;
/** A bumper anchor lies this far beyond the body end (the box bumper's front face). */
export const BUMPER_DEPTH = 0.11;
/** How far attachments reach into a model body; its surfaces curve away from the anchor points. */
const MODEL_SINK = 0.1;

function boxAnchors(L, W, H, cabin, roofY, roofZ) {
    const sill = -H / 2 + 0.1;
    return {
        roof: [0, roofY + ROOF_PANEL, roofZ],
        hood: [0, H / 2, (cabin.to * L + L / 2) / 2],
        tail: [0, H / 2, (cabin.from * L - L / 2) / 2],
        frontBumper: [0, -H / 2 + 0.12, L / 2 + BUMPER_DEPTH],
        rearBumper: [0, -H / 2 + 0.12, -L / 2 - BUMPER_DEPTH],
        sideL: [-W / 2, sill, 0],
        sideR: [W / 2, sill, 0],
        // The box light bar sits in the middle of the car, not over the roof panel.
        lightbar: [0, roofY + ROOF_PANEL, 0],
        exhaustL: [-W * 0.3, -0.05, -L / 2],
        exhaustR: [W * 0.3, -0.05, -L / 2],
        trailL: [-W * 0.3, 0.06, -L / 2],
        trailR: [W * 0.3, 0.06, -L / 2],
    };
}

/** How far in front of the centre the headlights sit: spot, road cones and the head light layouts. */
export function noseZ(anchors) {
    return anchors.frontBumper[2] - BUMPER_DEPTH;
}

/**
 * Shared measurements every part builder needs. `modelAnchors` are those of a Blender body; without them the box
 * car's own. `sink` (0 on box cars) and `foot()` let attachments reach a model's curved surfaces.
 */
export function partContext(model, archetype, modelAnchors = null) {
    const L = model.length;
    const W = model.width;
    const H = model.height;
    const cabin = archetype.cabin;
    const roofLength = Math.max(0.4, (cabin.to - cabin.from) * L - cabin.rake * L * 1.9);
    const anchors = modelAnchors ?? boxAnchors(L, W, H, cabin, H / 2 + cabin.height + 0.02, ((cabin.from + cabin.to) / 2) * L - cabin.rake * L * 0.1);
    const rearDeck = anchors.trailL[1] + 0.04;
    return {
        L, W, H, cabin, roofLength, anchors,
        roofY: anchors.roof[1] - ROOF_PANEL,
        roofZ: anchors.roof[2],
        hoodY: anchors.hood[1],
        tailY: anchors.tail[1],
        side: anchors.sideR[0],
        sill: anchors.sideR[1] - 0.1,
        front: noseZ(anchors),
        rear: anchors.rearBumper[2] + BUMPER_DEPTH,
        sink: modelAnchors ? MODEL_SINK : 0,
        /** The lower end of a support that stands on the tail: on a model down to the deck at the very end. */
        foot: (y) => (modelAnchors ? Math.min(y, rearDeck) : y),
    };
}

/** A box standing on the body: its lower end reaches `sink` further down. */
export function standing(size, position, sink) {
    return box({ x: size.x, y: size.y + sink, z: size.z }, { x: position.x, y: position.y - sink / 2, z: position.z });
}

/** A box on a flank (side -1 | 1, `x` = distance from the centre line): its inner face reaches `sink` further in. */
export function flank(side, size, x, y, z, sink) {
    return box({ x: size.x + sink, y: size.y, z: size.z }, { x: side * (x - sink / 2), y, z });
}

/** A box from height `bottom` to `top`. */
export function strut(x, z, width, depth, bottom, top) {
    return box({ x: width, y: top - bottom, z: depth }, { x, y: (bottom + top) / 2, z });
}

/** Body features. Each returns { group: [geometry, ...] }. */
const BODY_PARTS = {
    spoiler({ L, W, tailY, foot }) {
        return {
            trim: [
                box({ x: W * 0.94, y: 0.06, z: 0.38 }, { x: 0, y: tailY + 0.32, z: -L * 0.46 }),
                ...both.map((side) => strut(side * W * 0.38, -L * 0.46, 0.06, 0.3, foot(tailY + 0.02), tailY + 0.3)),
            ],
        };
    },
    spoilerGT({ L, W, tailY, foot }) {
        return {
            trim: [
                box({ x: W * 1.04, y: 0.07, z: 0.5 }, { x: 0, y: tailY + 0.56, z: -L * 0.5 }),
                ...both.map((side) => strut(side * W * 0.4, -L * 0.5, 0.07, 0.36, foot(tailY + 0.05), tailY + 0.55)),
            ],
        };
    },
    hoodStripe({ L, W, hoodY, sink }) {
        return { accent: [standing({ x: W * 0.36, y: 0.1, z: L * 0.22 }, { x: 0, y: hoodY + 0.05, z: L * 0.2 }, sink)] };
    },
    hoodScoop({ L, W, hoodY, sink }) {
        return { paint: [standing({ x: W * 0.3, y: 0.14, z: L * 0.16 }, { x: 0, y: hoodY + 0.07, z: L * 0.2 }, sink)] };
    },
    roofRack({ W, roofLength, roofZ, roofY }) {
        const y = roofY + 0.08;
        return {
            dark: [
                ...both.map((side) => box({ x: 0.05, y: 0.05, z: roofLength * 0.92 }, { x: side * W * 0.34, y, z: roofZ })),
                ...[-0.35, 0, 0.35].map((k) => box({ x: W * 0.7, y: 0.05, z: 0.06 }, { x: 0, y: y + 0.04, z: roofZ + k * roofLength })),
            ],
        };
    },
    lightBar({ W, roofLength, roofZ, roofY }) {
        const z = roofZ + roofLength * 0.42;
        return {
            dark: [box({ x: W * 0.6, y: 0.1, z: 0.16 }, { x: 0, y: roofY + 0.09, z })],
            head: [box({ x: W * 0.56, y: 0.06, z: 0.05 }, { x: 0, y: roofY + 0.09, z: z + 0.1 })],
        };
    },
    bullBar({ W, sill, front, sink }) {
        const z = front + 0.2 - sink / 2;
        return {
            dark: [
                ...both.map((side) => box({ x: 0.08, y: 0.4, z: 0.08 + sink }, { x: side * W * 0.3, y: sill + 0.3, z })),
                box({ x: W * 0.7, y: 0.08, z: 0.08 }, { x: 0, y: sill + 0.5, z: front + 0.2 - sink }),
                box({ x: W * 0.8, y: 0.12, z: 0.1 + sink }, { x: 0, y: sill + 0.2, z }),
            ],
        };
    },
    fins({ L, side: half, tailY, sink }) {
        return { paint: both.map((side) => standing({ x: 0.08, y: 0.42, z: 0.95 }, { x: side * (half - 0.04), y: tailY + 0.2, z: -L * 0.36 }, sink)) };
    },
    exhaustStacks({ L, W, hoodY, sink }) {
        return { dark: both.map((side) => cylinder(0.07, 0.5 + sink, { x: side * W * 0.33, y: hoodY + 0.25 - sink / 2, z: L * 0.14 }, 8)) };
    },
    snorkel({ side, hoodY, cabin, L }) {
        return { dark: [cylinder(0.06, 0.9, { x: side + 0.02, y: hoodY + 0.4, z: cabin.to * L - 0.2 }, 8)] };
    },
    sideSteps({ L, side: half, sill, sink }) {
        return { dark: both.map((side) => flank(side, { x: 0.1, y: 0.06, z: L * 0.4 }, half + 0.06, sill + 0.08, 0, sink)) };
    },
};

/** Parts of work and city vehicles: beds, cargo boxes, flair on the roof. */
const CIVILIAN_PARTS = {
    pickupBed({ L, W, cabin, tailY, side: half, rear, sink }) {
        const front = cabin.from * L;
        const length = front - rear;
        const wallY = tailY + 0.15;
        return {
            paint: [
                ...both.map((side) => flank(side, { x: 0.08, y: 0.32, z: length }, half - 0.04, wallY, front - length / 2, sink)),
                standing({ x: W * 0.94, y: 0.32, z: 0.08 }, { x: 0, y: wallY, z: rear + 0.04 }, sink),
                standing({ x: W * 0.94, y: 0.4, z: 0.08 }, { x: 0, y: wallY + 0.04, z: front - 0.04 }, sink),
            ],
            dark: [standing({ x: W * 0.84, y: 0.03, z: length * 0.94 }, { x: 0, y: tailY + 0.02, z: front - length / 2 }, sink)],
        };
    },
    cargoBox({ L, W, H, tailY, sink }) {
        const height = H * 1.15;
        return {
            paint: [standing({ x: W * 0.98, y: height, z: L * 0.56 }, { x: 0, y: tailY + height / 2, z: -L * 0.22 }, sink)],
            accent: [box({ x: W * 0.99, y: 0.12, z: L * 0.56 }, { x: 0, y: tailY + height * 0.55, z: -L * 0.22 })],
        };
    },
    dumpBed({ L, W, tailY, sink }) {
        return { paint: [tiltedBox({ x: W * 0.96, y: 0.85 + sink, z: L * 0.5 }, { x: 0, y: tailY + 0.5 - sink / 2, z: -L * 0.22 }, -0.1)] };
    },
    rider({ L, tailY, sink }) {
        return {
            dark: [standing({ x: 0.36, y: 0.5, z: 0.26 }, { x: 0, y: tailY + 0.4, z: -L * 0.05 }, sink)],
            accent: [box({ x: 0.28, y: 0.28, z: 0.28 }, { x: 0, y: tailY + 0.82, z: -L * 0.04 })],
        };
    },
    taxiSign({ W, roofZ, roofY }) {
        return { head: [box({ x: W * 0.36, y: 0.14, z: 0.4 }, { x: 0, y: roofY + 0.12, z: roofZ })] };
    },
    iceCreamCone({ roofZ, roofY }) {
        return {
            accent: [
                new THREE.ConeGeometry(0.3, 0.7, 8).toNonIndexed().translate(0, roofY + 0.45, roofZ),
                new THREE.SphereGeometry(0.26, 8, 6).toNonIndexed().translate(0, roofY + 0.95, roofZ),
            ],
        };
    },
    towBoom({ L, tailY }) {
        return { dark: [tiltedBox({ x: 0.2, y: 0.2, z: L * 0.42 }, { x: 0, y: tailY + 0.5, z: -L * 0.2 }, 0.45)], head: [box({ x: 0.3, y: 0.1, z: 0.3 }, { x: 0, y: tailY + 0.95, z: -L * 0.36 })] };
    },
    newsDish({ roofZ, roofY }) {
        return {
            dark: [cylinder(0.04, 0.5, { x: 0, y: roofY + 0.28, z: roofZ }, 6)],
            trim: [cylinder(0.45, 0.06, { x: 0, y: roofY + 0.55, z: roofZ }, 12, { x: 0.5, z: 0 })],
        };
    },
    doorPanels({ L, H, side: half, sink }) {
        return { accent: both.map((side) => flank(side, { x: 0.04, y: H * 0.56, z: L * 0.36 }, half + 0.01, -H * 0.02, -L * 0.03, sink)) };
    },
    armorPlates({ L, W, H, side: half, roofZ, roofY, sink }) {
        return {
            dark: [
                ...both.map((side) => flank(side, { x: 0.08, y: H * 0.5, z: L * 0.34 }, half + 0.03, 0, -L * 0.02, sink)),
                box({ x: W * 0.5, y: 0.07, z: L * 0.2 }, { x: 0, y: roofY + 0.06, z: roofZ - 0.2 }),
            ],
        };
    },
    blower({ L, hoodY, sink }) {
        const y = hoodY - sink / 2;
        return {
            dark: [
                cylinder(0.17, 0.4, { x: 0, y: y + 0.2, z: L * 0.2 }, 10, { x: 0, z: Math.PI / 2 }),
                box({ x: 0.26, y: 0.12, z: 0.32 }, { x: 0, y: y + 0.44, z: L * 0.2 }),
            ],
        };
    },
    rollCage({ L, W, tailY, roofZ, sink }) {
        const top = tailY + 0.58;
        return {
            dark: [
                ...both.flatMap((side) => [
                    strut(side * W * 0.38, roofZ + L * 0.12, 0.05, 0.05, tailY - sink, top),
                    strut(side * W * 0.38, roofZ - L * 0.12, 0.05, 0.05, tailY - sink, top),
                    box({ x: 0.05, y: 0.05, z: L * 0.25 }, { x: side * W * 0.38, y: top, z: roofZ }),
                ]),
                box({ x: W * 0.76, y: 0.05, z: 0.05 }, { x: 0, y: top, z: roofZ }),
            ],
        };
    },
    edgeGlow({ L, side: half, sill, sink }) {
        return { glow: both.map((side) => flank(side, { x: 0.03, y: 0.04, z: L * 0.7 }, half + 0.01, sill + 0.12, 0, sink)) };
    },
    neonBars({ L, W, hoodY, tailY, side: half, sill, front, rear, sink }) {
        return {
            glow: [
                standing({ x: W * 0.8, y: 0.05, z: 0.06 }, { x: 0, y: hoodY + 0.05, z: front - 0.1 }, sink),
                standing({ x: W * 0.8, y: 0.05, z: 0.06 }, { x: 0, y: tailY + 0.05, z: rear + 0.1 }, sink),
                ...both.map((side) => flank(side, { x: 0.04, y: 0.05, z: L * 0.7 }, half + 0.02, sill + 0.1, 0, sink)),
            ],
        };
    },
    surfboard({ L, roofZ, roofY }) {
        return { accent: [box({ x: 0.34, y: 0.04, z: L * 0.72 }, { x: 0, y: roofY + 0.14, z: roofZ })] };
    },
    roofBox({ W, roofLength, roofZ, roofY }) {
        return { dark: [box({ x: W * 0.6, y: 0.22, z: roofLength * 0.7 }, { x: 0, y: roofY + 0.17, z: roofZ })] };
    },
};

export const PARTS = { ...BODY_PARTS, ...CIVILIAN_PARTS };
export const PART_NAMES = Object.keys(PARTS);

/** Head- and tail-light layouts. `default` is the original look of the first four cars. */
export const LIGHT_STYLES = {
    default({ W, front, rear }) {
        return {
            head: both.map((side) => box({ x: W * 0.26, y: 0.13, z: 0.1 }, { x: side * W * 0.3, y: 0.02, z: front + 0.06 })),
            tail: both.map((side) => box({ x: W * 0.26, y: 0.13, z: 0.1 }, { x: side * W * 0.3, y: 0.06, z: rear - 0.05 })),
        };
    },
    slit({ W, front, rear }) {
        return {
            head: both.map((side) => box({ x: W * 0.36, y: 0.05, z: 0.1 }, { x: side * W * 0.26, y: 0.06, z: front + 0.06 })),
            tail: [box({ x: W * 0.9, y: 0.06, z: 0.08 }, { x: 0, y: 0.08, z: rear - 0.05 })],
        };
    },
    quad({ W, front, rear }) {
        const xs = [0.16, 0.36];
        return {
            head: both.flatMap((side) => xs.map((k) => box({ x: 0.2, y: 0.12, z: 0.1 }, { x: side * W * k, y: 0.03, z: front + 0.06 }))),
            tail: both.flatMap((side) => xs.map((k) => box({ x: 0.2, y: 0.1, z: 0.08 }, { x: side * W * k, y: 0.06, z: rear - 0.05 }))),
        };
    },
    ledBar({ W, front, rear }) {
        return {
            head: [box({ x: W * 0.8, y: 0.05, z: 0.08 }, { x: 0, y: 0.02, z: front + 0.06 })],
            tail: both.map((side) => box({ x: W * 0.4, y: 0.04, z: 0.08 }, { x: side * W * 0.24, y: 0.07, z: rear - 0.05 })),
        };
    },
};

export const LIGHT_STYLE_NAMES = Object.keys(LIGHT_STYLES);

/** Rim shapes: a geometry whose axis is x (the wheel axle), built around the origin. */
export const RIM_STYLES = {
    disc: () => new THREE.CylinderGeometry(0.27, 0.27, 0.36, 8).rotateZ(Math.PI / 2),
    turbine: () => {
        const parts = [
            new THREE.CylinderGeometry(0.27, 0.27, 0.34, 16).toNonIndexed().rotateZ(Math.PI / 2),
            new THREE.ConeGeometry(0.11, 0.16, 6).toNonIndexed().rotateZ(-Math.PI / 2).translate(0.2, 0, 0),
        ];
        return mergeSimple(parts);
    },
    fiveSpoke: () => {
        const parts = [new THREE.TorusGeometry(0.25, 0.035, 5, 14).toNonIndexed().rotateY(Math.PI / 2)];
        for (let i = 0; i < 5; i += 1) {
            const spoke = new THREE.BoxGeometry(0.1, 0.5, 0.06).toNonIndexed().rotateX((i * Math.PI * 2) / 5);
            parts.push(spoke);
        }
        parts.push(new THREE.CylinderGeometry(0.07, 0.07, 0.12, 8).toNonIndexed().rotateZ(Math.PI / 2));
        return mergeSimple(parts);
    },
    neonRing: () => new THREE.TorusGeometry(0.25, 0.04, 6, 18).rotateY(Math.PI / 2),
};

export const RIM_STYLE_NAMES = Object.keys(RIM_STYLES);

/** Tyre widths: `fat` is a chunkier tyre for buggies and trucks. */
export const TIRE_STYLES = {
    standard: { radius: 0.42, width: 0.34 },
    fat: { radius: 0.44, width: 0.48 },
};

function mergeSimple(list) {
    const merged = new THREE.BufferGeometry();
    let count = 0;
    for (const g of list) count += g.attributes.position.count;
    const position = new Float32Array(count * 3);
    const normal = new Float32Array(count * 3);
    const uv = new Float32Array(count * 2);
    let offset = 0;
    for (const g of list) {
        position.set(g.attributes.position.array, offset * 3);
        normal.set(g.attributes.normal.array, offset * 3);
        if (g.attributes.uv) uv.set(g.attributes.uv.array, offset * 2);
        offset += g.attributes.position.count;
        g.dispose();
    }
    merged.setAttribute("position", new THREE.BufferAttribute(position, 3));
    merged.setAttribute("normal", new THREE.BufferAttribute(normal, 3));
    merged.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    return merged;
}
