import { CONFIG, DISTRICTS } from "../config.js";
import { clamp } from "../util/math.js";
import { districtBounds, districtIdAt } from "../world/cityGen.js";
import { insideBuilding, snapToRoad } from "../world/spatial.js";
import { harborWaterAt } from "../world/heights.js";
import { getDistrictAt } from "./queries.js";
import { random } from "../core/rng.js";

/** Where pickups and world events appear: district choice, spawn window around the player, road spots. */
export function createSpawnDirector(ctx) {
    const { state, world } = ctx;

    function chooseSpawnDistrict(kind) {
        const focusChance = kind === "event" ? 0.68 : 0.58;
        if (random() < focusChance) return state.district ?? DISTRICTS[0];
        return DISTRICTS[Math.floor(random() * DISTRICTS.length)];
    }

    /**
     * The part of a district to spawn in: its bounds, narrowed to CONFIG.pickups.spawnRadius around the player
     * when the player is close enough for the window to overlap it (the 640 m city would otherwise scatter
     * pickups and events far out of reach).
     */
    function districtSpawnWindow(district) {
        const bounds = districtBounds(district.id);
        const r = CONFIG.pickups.spawnRadius;
        const px = state.player.x;
        const pz = state.player.z;
        const near = {
            minX: Math.max(bounds.minX, px - r),
            maxX: Math.min(bounds.maxX, px + r),
            minZ: Math.max(bounds.minZ, pz - r),
            maxZ: Math.min(bounds.maxZ, pz + r),
        };
        return near.maxX - near.minX > 20 && near.maxZ - near.minZ > 20 ? near : bounds;
    }

    /** A random road spot of the district (world/anchors.js eventSpots) inside its spawn window, or null. */
    function eventSpotNear(district, accept = () => true) {
        const area = districtSpawnWindow(district);
        const spots = world.anchors.eventSpots.filter((spot) => spot.district === district.id && accept(spot)
            && spot.x >= area.minX && spot.x <= area.maxX && spot.z >= area.minZ && spot.z <= area.maxZ);
        return spots.length ? spots[Math.floor(random() * spots.length)] : null;
    }

    function sampleDistrictSpawnPosition(district, preferShortcut = false, allowOffroad = false) {
        if (preferShortcut && district.id === "hillside" && world.shortcutZones?.length) {
            const localZones = world.shortcutZones.filter((zone) => getDistrictAt(zone.x, zone.z).id === district.id);
            if (localZones.length > 0 && random() < 0.72) {
                const zone = localZones[Math.floor(random() * localZones.length)];
                return {
                    x: clamp(zone.x + (random() - 0.5) * (zone.width - 0.8), -CONFIG.map.size / 2, CONFIG.map.size / 2),
                    z: clamp(zone.z + (random() - 0.5) * (zone.depth - 0.8), -CONFIG.map.size / 2, CONFIG.map.size / 2),
                };
            }
        }

        const area = districtSpawnWindow(district);
        let x = 0;
        let z = 0;
        for (let tries = 0; tries < 30; tries += 1) {
            const rawX = area.minX + random() * (area.maxX - area.minX);
            const rawZ = area.minZ + random() * (area.maxZ - area.minZ);
            if (allowOffroad && random() < 0.55) {
                x = rawX;
                z = rawZ;
            } else {
                const point = snapToRoad(rawX, rawZ);
                x = point.x;
                z = point.z;
            }
            x = clamp(x, -CONFIG.map.size / 2, CONFIG.map.size / 2);
            z = clamp(z, -CONFIG.map.size / 2, CONFIG.map.size / 2);
            if (districtIdAt(x, z) === district.id && !insideBuilding(world, x, z, 1.5) && !harborWaterAt(x, z)) return { x, z };
        }
        // The window can miss the district entirely (a quarter seen from the core): never leave the point indoors.
        const road = snapToRoad(x, z);
        return { x: road.x, z: road.z };
    }

    function pickWeightedKey(weights) {
        const entries = Object.entries(weights ?? {});
        let total = 0;
        for (const [, value] of entries) total += value;
        let roll = random() * total;
        for (const [key, value] of entries) {
            roll -= value;
            if (roll <= 0) return key;
        }
        return entries[0]?.[0] ?? "cash";
    }

    return { chooseSpawnDistrict, eventSpotNear, sampleDistrictSpawnPosition, pickWeightedKey };
}
