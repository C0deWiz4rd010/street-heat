import * as THREE from "three";
import { NEON_COLORS, addDecor, build, flatSurface } from "./buildContext.js";
import { CHUNK_SIZE, scaleUv } from "./cityMesh.js";
import { OVERLAYS } from "./heights.js";
import { WINDOW_SIZE } from "./materials.js";

/** Buildings and garages into the city mesh, with their window and neon quads. */

/** A garage side wall: plain facade, no windows (it carries the bay's roof). */
export function addGarageWall(record) {
    const body = new THREE.BoxGeometry(record.w, record.h, record.d).translate(record.x, record.h / 2, record.z);
    build.mesh.addGeometry("facade", body, { color: new THREE.Color().setHSL(record.hue, record.saturation, record.lightness) });
}

/** The roof over a garage bay, its concrete floor and a neon strip over the opening. */
export function addGarage(garage) {
    const t = 0.5;
    const roof = new THREE.BoxGeometry(garage.maxX - garage.minX + t * 2 + 0.4, 0.3, garage.maxZ - garage.minZ + t * 2 + 0.4)
        .translate(garage.x, garage.roofTop - 0.15, garage.z);
    build.mesh.addGeometry("roof", roof, { color: new THREE.Color("#1b2129") });
    const floorTop = OVERLAYS.garageFloor.top;
    build.mesh.addBox("flat", garage.minX, garage.maxX, garage.minZ, garage.maxZ, floorTop - 0.02, floorTop, flatSurface("#3a3f46", 0.7, 0.05));
    const alongX = garage.side === "north" || garage.side === "south";
    const front = garage.side === "north" ? garage.minZ : garage.side === "south" ? garage.maxZ : garage.side === "west" ? garage.minX : garage.maxX;
    const out = garage.side === "north" || garage.side === "west" ? -1 : 1;
    build.sink.neon.push({
        x: alongX ? garage.x : front + out * 0.08,
        y: garage.roofTop - 0.55,
        z: alongX ? front + out * 0.08 : garage.z,
        ry: alongX ? 0 : Math.PI / 2,
        sx: (alongX ? garage.maxX - garage.minX : garage.maxZ - garage.minZ) - 1,
        sy: 0.22,
        color: NEON_COLORS[1],
    });
}

// Windows are flat quads just off the facade (were 12-triangle boxes, GPU-R15).
const WINDOW_OFFSET = 0.02;

/**
 * A building into the city mesh: facade body (colour per vertex, texture repeat baked into the uv), windows,
 * neon signs, antenna and roof. The caller registers the collision box (world.buildings) from the same numbers.
 */
export function createBuilding(record) {
    const { x, z } = record;
    const width = record.w;
    const depth = record.d;
    const height = record.h;
    const style = record;
    const baseHue = record.hue;
    const saturation = record.saturation;
    const lightness = record.lightness;
    const body = new THREE.BoxGeometry(width, height, depth).translate(x, height / 2, z);
    scaleUv(body, Math.max(1, Math.round(width / 3)), Math.max(1, Math.round(height / 3)));
    build.mesh.addGeometry("facade", body, { color: new THREE.Color().setHSL(baseHue, saturation, lightness) });

    const floors = Math.max(1, Math.floor(height / 2.4));
    const columns = Math.max(1, Math.floor(width / 2.2));
    const sideColumns = Math.max(1, Math.floor(depth / 2.2));
    const kind = style.windowKind ?? "mixed";

    const addWindow = (wx, wy, wz, ry) => {
        const warm = kind === "warm" || (kind === "mixed" && build.random() < 0.35);
        const on = build.random() > 0.28;
        const base = warm ? [1, 0.72, 0.38] : [0.55, 0.85, 1];
        const k = on ? 0.6 + build.random() * 0.4 : 0.12;
        build.sink.windows.push({ x: x + wx, y: wy, z: z + wz, ry, color: [base[0] * k, base[1] * k, base[2] * k] });
    };

    for (let floor = 0; floor < floors; floor += 1) {
        const wy = 1.35 + floor * 2.25;
        for (let column = 0; column < columns; column += 1) {
            const wx = -width / 2 + 1 + column * 2.1;
            if (wx > width / 2 - 0.7 || build.random() < 0.22) continue;
            addWindow(wx, wy, depth / 2 + WINDOW_OFFSET, 0);
            addWindow(wx, wy, -depth / 2 - WINDOW_OFFSET, Math.PI);
        }
        for (let column = 0; column < sideColumns; column += 1) {
            const wz = -depth / 2 + 1 + column * 2.1;
            if (wz > depth / 2 - 0.7 || build.random() < 0.22) continue;
            addWindow(width / 2 + WINDOW_OFFSET, wy, wz, Math.PI / 2);
            addWindow(-width / 2 - WINDOW_OFFSET, wy, wz, -Math.PI / 2);
        }
    }

    if (style.neon) {
        const signCount = 1 + Math.floor(build.random() * 2);
        for (let i = 0; i < signCount; i += 1) {
            const color = NEON_COLORS[Math.floor(build.random() * NEON_COLORS.length)];
            const onFront = build.random() < 0.5;
            const wy = 4 + build.random() * Math.max(2, height - 9);
            build.sink.neon.push({
                x: x + (onFront ? (build.random() - 0.5) * (width - 2) : width / 2 + 0.12),
                y: wy,
                z: onFront ? z + depth / 2 + 0.12 : z + (build.random() - 0.5) * (depth - 2),
                ry: onFront ? 0 : Math.PI / 2,
                sx: 1.2 + build.random() * 1.2,
                sy: 0.45 + build.random() * 0.35,
                color,
            });
        }
    }

    if (style.antenna) {
        const antennaHeight = 2.6 + build.random() * 2.2;
        addDecor("antenna", { x, y: height + 0.34 + antennaHeight / 2, z, sy: antennaHeight });
        addDecor(build.random() < 0.5 ? "beaconA" : "beaconB", { x, y: height + 0.34 + antennaHeight + 0.1, z });
    }

    const roof = new THREE.BoxGeometry(width + 0.9, 0.34, depth + 0.9).translate(x, height + 0.18, z);
    build.mesh.addGeometry("roof", roof, { color: new THREE.Color(style.roofColor ?? "#10151c") });
}

/**
 * Windows and neon signs of all buildings into the city mesh (unlit, vertex colour; level set per frame). The
 * quads are written straight into one geometry per 80 m chunk (tens of thousands of windows: no geometry per
 * window), each quad keeping its own vertex colour. `strips` (edge light strips) join the neon quads, but only
 * in chunks that have a neon mesh anyway, so they never add a draw.
 */
export function flushBuildingEmitters(strips = []) {
    for (const [items, material, w, h, extra] of [[build.sink.windows, build.windowMaterial, WINDOW_SIZE.width, WINDOW_SIZE.height, []], [build.sink.neon, build.neonMaterial, 1, 1, strips]]) {
        const cells = new Map();
        for (const item of items) {
            const key = cellKey(item);
            let list = cells.get(key);
            if (!list) cells.set(key, (list = []));
            list.push(item);
        }
        for (const item of extra) cells.get(cellKey(item))?.push(item);
        for (const list of cells.values()) build.mesh.addGeometry(material, quadBatch(list, w, h), {}, { count: false });
    }
}

function cellKey(item) {
    return `${Math.floor(item.x / CHUNK_SIZE)},${Math.floor(item.z / CHUNK_SIZE)}`;
}

/** Vertical quads (w x h, scaled by sx/sy, facing +z turned by ry) with per-quad colour, as one geometry. */
function quadBatch(items, w, h) {
    const count = items.length;
    const position = new Float32Array(count * 12);
    const normal = new Float32Array(count * 12);
    const uv = new Float32Array(count * 8);
    const color = new Float32Array(count * 12);
    const index = new Uint32Array(count * 6);
    const corners = [[-0.5, 0.5, 0, 1], [0.5, 0.5, 1, 1], [-0.5, -0.5, 0, 0], [0.5, -0.5, 1, 0]];
    items.forEach((item, q) => {
        const hw = w * (item.sx ?? 1);
        const hh = h * (item.sy ?? 1);
        const cos = Math.cos(item.ry);
        const sin = Math.sin(item.ry);
        for (let c = 0; c < 4; c += 1) {
            const v = q * 4 + c;
            const lx = corners[c][0] * hw;
            // Local x turned around y: (cos, 0, -sin); the face normal (sin, 0, cos).
            position[v * 3] = item.x + lx * cos;
            position[v * 3 + 1] = item.y + corners[c][1] * hh;
            position[v * 3 + 2] = item.z - lx * sin;
            normal[v * 3] = sin;
            normal[v * 3 + 2] = cos;
            uv[v * 2] = corners[c][2];
            uv[v * 2 + 1] = corners[c][3];
            color[v * 3] = item.color[0];
            color[v * 3 + 1] = item.color[1];
            color[v * 3 + 2] = item.color[2];
        }
        index.set([q * 4, q * 4 + 2, q * 4 + 1, q * 4 + 2, q * 4 + 3, q * 4 + 1], q * 6);
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(position, 3));
    geometry.setAttribute("normal", new THREE.BufferAttribute(normal, 3));
    geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    geometry.setAttribute("color", new THREE.BufferAttribute(color, 3));
    geometry.setIndex(new THREE.BufferAttribute(index, 1));
    return geometry;
}
