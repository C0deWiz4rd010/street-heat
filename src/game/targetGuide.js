/**
 * Where to go, shown in the world (Phase 8): a light column and a ground ring at the current target and up to three
 * ground chevrons on the road towards it. Reads the simulation state only; the route search uses the road graph's
 * scratch arrays and draws no random numbers.
 */
import { CONFIG, RACE } from "../config.js";
import { inRun } from "../core/screens.js";
import { createTargetColumn } from "../render/targetColumn.js";
import { newRoute, passed, updateRoute } from "./jobPath.js";

export const TARGET_GUIDE = Object.freeze({
    // The column is gone within fadeNear and full from fadeFar, measured from the target to the ground line between
    // the car and the camera: so it also vanishes when it would stand between them.
    fadeNear: 6,
    fadeFar: 16,
    strength: 0.55,
    // Chevrons: at most `chevrons`, the first `first` m ahead on the route, then every `gap` m.
    chevrons: 3,
    first: 10,
    gap: 9,
    // Seconds between two checks whether the route changed.
    interval: 0.25,
});

/** Distance in the ground plane from `point` to the segment a-b ({ x, z }). */
export function distanceToSegment(point, a, b) {
    const abX = b.x - a.x;
    const abZ = b.z - a.z;
    const t = Math.max(0, Math.min(1, ((point.x - a.x) * abX + (point.z - a.z) * abZ) / (abX * abX + abZ * abZ || 1)));
    const dx = point.x - a.x - abX * t;
    const dz = point.z - a.z - abZ * t;
    return Math.sqrt(dx * dx + dz * dz);
}

/**
 * The target the player is heading for: the next race checkpoint, else the job's place (pickup first, then the
 * hand-in), else the active world event. Null when there is none (e.g. nothing to reach yet and no event).
 */
export function currentTarget(state, events) {
    const race = state.race;
    if (race?.active) return race.checkpoints[race.player.index] ?? null;
    const mission = state.mission;
    const job = mission.failed ? null : mission.from ?? mission.to;
    return job ?? (state.worldEvent?.active ? events[0] ?? null : null);
}

export function createTargetGuide(ctx) {
    const { scene, camera, state, splats, roadGraph, renderPose } = ctx;
    const { eventPickups } = ctx.entities;
    const column = createTargetColumn(scene);
    const route = newRoute();
    let timer = 0;

    /** Forgets the route and hides the column (run reset, menu, garage, results). */
    function reset() {
        route.clear();
        timer = 0;
        column.hide();
    }

    /** Per frame, between splats.begin() and splats.end(). */
    function draw(dt, seconds) {
        const target = inRun(state.screen) ? currentTarget(state, eventPickups) : null;
        if (!target) {
            reset();
            return;
        }
        const { fadeNear, fadeFar, strength, interval } = TARGET_GUIDE;
        const t = Math.max(0, Math.min(1, (distanceToSegment(target, renderPose, camera.position) - fadeNear) / (fadeFar - fadeNear)));
        const scroll = state.settings?.reducedMotion ? 0 : (seconds * 0.8) % 1;
        column.show(target.x, target.z, strength * t * t * (3 - 2 * t), scroll);
        // The ring lies at 0.82 of the splat's half size: as wide as the zone that counts.
        const radius = state.race?.active ? RACE.radius * 0.8 : CONFIG.map.poiRadius;
        splats.push("targetMarker", target.x, target.z, 0, radius * 2.44, radius * 2.44, 0.5);
        timer -= dt;
        if (timer <= 0) {
            timer = interval;
            updateRoute(route, roadGraph, renderPose, target);
        }
        pushChevrons(target, radius);
    }

    /**
     * Chevrons along the route's next three waypoints, at fixed distances ahead of the car, so they stay in view
     * on long blocks too. Waypoints already passed are skipped; none lies inside the target's ring.
     */
    function pushChevrons(target, clearance) {
        const { points } = route;
        const { chevrons, first, gap } = TARGET_GUIDE;
        let x = renderPose.x;
        let z = renderPose.z;
        let start = 0;
        while (start < route.count - 1) {
            if (!passed(renderPose, points[start * 2], points[start * 2 + 1], points[start * 2 + 2], points[start * 2 + 3])) break;
            start += 1;
        }
        const end = Math.min(route.count, start + 3);
        let travelled = 0;
        let next = first;
        let placed = 0;
        for (let i = start; i < end && placed < chevrons; i += 1) {
            const legX = points[i * 2] - x;
            const legZ = points[i * 2 + 1] - z;
            const length = Math.sqrt(legX * legX + legZ * legZ);
            while (placed < chevrons && next <= travelled + length) {
                const f = (next - travelled) / (length || 1);
                const px = x + legX * f;
                const pz = z + legZ * f;
                if ((px - target.x) ** 2 + (pz - target.z) ** 2 <= clearance * clearance) return;
                splats.push("chevron", px, pz, Math.atan2(legX, legZ), 2.6, 2.2, 1);
                placed += 1;
                next += gap;
            }
            travelled += length;
            x += legX;
            z += legZ;
        }
    }

    return { draw, reset, column, route };
}
