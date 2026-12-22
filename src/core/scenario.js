/**
 * ?scenario=boxin (Phase 5): the player stands in a real dead end of the city, three cops close in, a fixed number
 * of headless steps runs before the first frame. The road graph itself has no dead ends (every road joins another at
 * both ends), so the dead end is a garage bay: three walls and one open side. Nothing is saved.
 */
import { createFakeInput } from "./fakeInput.js";
import { savePose } from "./loop.js";
import { insideBuilding, obstacleAt } from "../world/spatial.js";
import { roadSurfaceAt } from "../world/heights.js";

export const BOXIN_STEPS = 90;
export const BOXIN_COPS = 3;
const OPENING = { north: [0, -1], south: [0, 1], west: [-1, 0], east: [1, 0] };
// The cops wait on the road in front of the bay, this far to either side and one farther out.
const COP_SLOTS = [[-22, 0], [22, 0], [-36, 0]];

/** The garage and the three road spots in front of it, for the first bay that has them. */
function findBoxin(world) {
    for (const garage of world.city.garages) {
        const [ox, oz] = OPENING[garage.side];
        for (let out = 6; out <= 24; out += 1) {
            const rx = garage.x + ox * out;
            const rz = garage.z + oz * out;
            if (!roadSurfaceAt(rx, rz)) continue;
            // Two metres further, so the cops stand on the road rather than on its edge.
            const spots = COP_SLOTS.map(([along]) => ({ x: rx + ox * 2 - oz * along, z: rz + oz * 2 + ox * along }));
            const free = spots.every((spot) => roadSurfaceAt(spot.x, spot.z) && !insideBuilding(world, spot.x, spot.z, 2) && !obstacleAt(world, spot.x, spot.z, 1.5));
            if (free) return { garage, spots, rotation: Math.atan2(ox, oz) };
            break;
        }
    }
    return null;
}

/**
 * Sets up the scene on a live runtime and runs `simSteps` steps. Returns { garage, cops } or null when the city offers
 * no fitting bay.
 */
export function setupBoxin({ runtime, state, world, simSteps = BOXIN_STEPS }) {
    runtime.disableSaving();
    // The scene is for looking at the cops closing in: no arrest (turn it on in the pane with setBustEnabled(true)).
    runtime.setBustEnabled(false);
    runtime.startRun();
    const boxin = findBoxin(world);
    if (!boxin) return null;
    const { garage, spots, rotation } = boxin;
    // Only the three cops of the scene: no queue, roadblocks or events on top.
    runtime.setSpawnsFrozen(true);
    runtime.setHeat(2);
    runtime.placePlayer(garage.x, garage.z, rotation);
    // Dispatch knows where the player went.
    Object.assign(state.wanted.lastSeen, { x: garage.x, z: garage.z, vx: 0, vz: 0, t: 0 });
    const cops = [];
    for (const spot of spots.slice(0, BOXIN_COPS)) {
        const agent = runtime.police.spawn("patrol");
        if (!agent) continue;
        const heading = Math.atan2(garage.x - spot.x, garage.z - spot.z);
        Object.assign(agent, { x: spot.x, z: spot.z, rotation: heading, lastX: garage.x, lastZ: garage.z });
        savePose(agent);
        cops.push(agent);
    }
    runtime.simulate(simSteps, createFakeInput({ throttle: false }));
    return { garage, cops };
}

export const SCENARIOS = Object.freeze({ boxin: setupBoxin });
