import * as THREE from "three";
import { partMatrix } from "./props.js";

/** State of the world build in progress, shared by the mesh builders (world/build.js resets it per build). */
export const build = {
    // Visual-only randomness (window lights, neon, sign boards): seeded per build from the city seed.
    random: null,
    // City mesh builder (world/cityMesh.js): static geometry, merged per 80 m chunk and material bucket (GPU-R1).
    mesh: null,
    // Prop builder (world/props.js): lamps, destructible props and small decor as instanced parts.
    props: null,
    // Window and neon emitters collected while the buildings are built, then merged into the city mesh.
    sink: null,
    // Their materials: unlit, vertex-coloured, the level follows the night in updateVisuals.
    windowMaterial: null,
    neonMaterial: null,
};

export const NEON_COLORS = [[1.7, 0.18, 0.95], [0.15, 1.3, 1.7], [0.95, 0.35, 1.8]];

/** Plain surface attributes for the city builder from a colour and material numbers. */
export function flatSurface(color, roughness = 0.85, metalness = 0.05, emissive = undefined) {
    return { color: color.isColor ? color : new THREE.Color(color), roughness, metalness, emissive };
}

/** A horizontal quad (w across x, d along z) with its top at y, turned by ry. */
export function groundQuad(w, d, x, y, z, ry = 0) {
    return new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2).rotateY(ry).translate(x, y, z);
}

/** One instance of a decor part at a world position: {x, y, z, ry, sx, sy, sz}. */
export function addDecor(key, placement, color = null) {
    return build.props.add(key, partMatrix(null, placement), color);
}
