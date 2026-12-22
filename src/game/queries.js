/** Small read-only questions about the city and the player, shared by the game modules. */
import { DISTRICTS, districtById } from "../config.js";
import { distanceSq } from "../util/math.js";
import { districtIdAt } from "../world/cityGen.js";

export function getDistrictAt(x, z) {
    return districtById(districtIdAt(x, z)) ?? DISTRICTS[0];
}

export function isInsideShortcutZone(world, x, z) {
    if (!world.shortcutZones?.length) return false;
    for (const zone of world.shortcutZones) {
        if (Math.abs(x - zone.x) <= zone.width / 2 && Math.abs(z - zone.z) <= zone.depth / 2) return true;
    }
    return false;
}

/** A point of interest by id: the city anchor (world/anchors.js), with its road access. */
// A loop: a find callback would be a new closure on every call, three times per step (PERF-2).
export function getPoi(world, id) {
    const pois = world.anchors.pois;
    for (let i = 0; i < pois.length; i += 1) if (pois[i].id === id) return pois[i];
    return undefined;
}

export function distanceTo(state, x, z) {
    return Math.sqrt(distanceSq(state.player.x, state.player.z, x, z));
}

/** Travel direction of the player: the velocity, or the heading while (nearly) standing. */
export function travelDirection(state) {
    const player = state.player;
    const speed = Math.hypot(player.vx, player.vz);
    if (speed > 3) return { x: player.vx / speed, z: player.vz / speed, speed };
    return { x: Math.sin(player.rotation), z: Math.cos(player.rotation), speed };
}
