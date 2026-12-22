import { distanceSq } from "../util/math.js";
import { buildingsNear, obbsNear, obstaclesNear } from "../world/collision.js";
import { coverAt } from "../world/spatial.js";
import { getDistrictAt } from "./queries.js";

// Escape cover: within this squared distance (7.2 m) of a crane or a dock container stack.
const CRANE_COVER_RADIUS_SQ = 7.2 * 7.2;

/** Escape cover: places that hide the car from the cops and the helicopter's searchlight. */
export function createCover(ctx) {
    const { state, world } = ctx;

    function isInEscapeCover(x, z) {
        if (isNearCraneCover(x, z)) return true;
        // Under the roof of a garage bay (cover zone): out of sight.
        if (coverAt(world, x, z)) return true;
        const district = getDistrictAt(x, z);
        if (district.id !== "core" && district.id !== "foundry" && district.id !== "oldtown") return false;
        const near = buildingsNear(world, x, z);
        for (let i = 0; i < near.length; i += 1) {
            const building = near[i];
            if ((building.h ?? 0) < 12) continue;
            const edgeDx = Math.max(0, Math.abs(x - building.x) - building.hw);
            const edgeDz = Math.max(0, Math.abs(z - building.z) - building.hd);
            const edgeDistance = Math.sqrt(edgeDx * edgeDx + edgeDz * edgeDz);
            if (edgeDistance < 3.4) return true;
        }
        return false;
    }

    function isNearCraneCover(x, z) {
        // Indexed loops: a for-of iterator allocates per element until the optimizing tier runs (PERF-2).
        const obstacles = obstaclesNear(world, x, z);
        for (let i = 0; i < obstacles.length; i += 1) {
            const obstacle = obstacles[i];
            if (obstacle.destroyed || obstacle.type !== "crane") continue;
            if (distanceSq(x, z, obstacle.x, obstacle.z) < CRANE_COVER_RADIUS_SQ) return true;
        }
        // Dock containers are oriented boxes now (world.obbs), not props.
        const boxes = obbsNear(world, x, z);
        for (let i = 0; i < boxes.length; i += 1) {
            const box = boxes[i];
            if (box.type === "dockContainer" && distanceSq(x, z, box.x, box.z) < CRANE_COVER_RADIUS_SQ) return true;
        }
        return false;
    }

    function getHeliCoverFactor() {
        // A garage roof hides the car from the helicopter's searchlight best.
        if (coverAt(world, state.player.x, state.player.z)) return 0.3;
        if (isNearCraneCover(state.player.x, state.player.z)) return 0.42;
        if (isInEscapeCover(state.player.x, state.player.z)) return 0.62;
        if (state.player.inShortcut) return 0.82;
        return 1;
    }

    return { isInEscapeCover, getHeliCoverFactor };
}
