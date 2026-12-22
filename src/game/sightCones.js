/**
 * Which cops see the player, shown on the ground (Phase 8): a splat fan from the cop towards the car in the
 * minimap's state colour. It reuses the line of sight the police step already computed (agent.los); nothing is
 * cast here. An unmarked car that has not been revealed gets no fan.
 */
import { inRun } from "../core/screens.js";
import { minimapCopStyle } from "../util/minimap.js";

export const SIGHT_CONES = Object.freeze({ range: 40, max: 6, minLength: 4, maxLength: 14, widthRatio: 0.7 });

const TYPE_BY_STYLE = Object.freeze({ patrol: "sightCone", chase: "sightConeChase", search: "sightConeSearch" });

/**
 * The nearest cops (at most SIGHT_CONES.max) with line of sight to `from` within range, nearest first, written
 * into `out` with their squared distances into `distances`; returns the count.
 */
export function pickSightCops(police, from, out, distances) {
    const { range, max } = SIGHT_CONES;
    let count = 0;
    for (let i = 0; i < police.length; i += 1) {
        const agent = police[i];
        if (!agent.los || agent.blindTimer > 0 || agent.stunned > 0) continue;
        if (TYPE_BY_STYLE[minimapCopStyle(agent, false)] === undefined) continue;
        const dx = agent.mesh.position.x - from.x;
        const dz = agent.mesh.position.z - from.z;
        const distance = dx * dx + dz * dz;
        if (distance > range * range || (count === max && distance >= distances[max - 1])) continue;
        let at = count < max ? count : max - 1;
        while (at > 0 && distances[at - 1] > distance) {
            distances[at] = distances[at - 1];
            out[at] = out[at - 1];
            at -= 1;
        }
        distances[at] = distance;
        out[at] = agent;
        if (count < max) count += 1;
    }
    return count;
}

export function createSightCones(ctx) {
    const { state, splats, renderPose } = ctx;
    const { police } = ctx.entities;
    const cops = new Array(SIGHT_CONES.max).fill(null);
    const distances = new Float64Array(SIGHT_CONES.max);

    /** Per frame, between splats.begin() and splats.end(). */
    function draw() {
        if (!inRun(state.screen)) return;
        const count = pickSightCops(police, renderPose, cops, distances);
        const { minLength, maxLength, widthRatio } = SIGHT_CONES;
        // Stops short of the player's car, so it never washes it out (splats.pushFan).
        for (let i = 0; i < count; i += 1) {
            splats.pushFan(TYPE_BY_STYLE[minimapCopStyle(cops[i], false)], cops[i].mesh, renderPose, minLength, maxLength, widthRatio);
        }
    }

    return { draw };
}
