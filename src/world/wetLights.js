import { registerSplatType, splatType } from "../render/splats.js";
import { BUILDING_PAD } from "./cityGen.js";

/**
 * Fixed ground light tables of the city for the splats (Phase 8), built once from the generated records without
 * drawing any random number (the build stream and the simulation stay untouched).
 */

/** One reflection streak per neon sign: { types, xz } for splats.pushStreaks. `signs`: the neon quads. */
export function createNeonStreakTable(signs) {
    const types = [];
    const xz = new Float64Array(signs.length * 2);
    signs.forEach((sign, i) => {
        const [r, g, b] = sign.color;
        const peak = Math.max(r, g, b, 1);
        const id = `neonStreak:${sign.color.join(",")}`;
        if (!splatType(id)) {
            const channel = (v) => Math.round((v / peak) * 255).toString(16).padStart(2, "0");
            registerSplatType(id, { layer: "add", shape: "streak", color: `#${channel(r)}${channel(g)}${channel(b)}`, intensity: 0.45, group: "neonReflection" });
        }
        types.push(id);
        xz[i * 2] = sign.x;
        xz[i * 2 + 1] = sign.z;
    });
    return { types, xz };
}

const SHOP_DEPTH = 3.2;

/**
 * Shop windows glowing on the sidewalk: every neon building shows one on its south face (+z, towards the camera),
 * warm or cool by its position. { types, rows: x, z, yaw, width, length } for splats.pushDecals.
 */
export function createShopTable(buildings) {
    const shops = buildings.filter((record) => record.neon && !record.landmark);
    const types = [];
    const rows = new Float64Array(shops.length * 5);
    shops.forEach((record, i) => {
        types.push(Math.abs(Math.round(record.x * 7 + record.z * 13)) % 3 === 0 ? "shopCool" : "shopWarm");
        rows[i * 5] = record.x;
        rows[i * 5 + 1] = record.z + record.d / 2 + BUILDING_PAD + SHOP_DEPTH / 2 - 0.3;
        rows[i * 5 + 3] = Math.max(2, Math.min(6, record.w - 1.5));
        rows[i * 5 + 4] = SHOP_DEPTH;
    });
    return { types, rows };
}
