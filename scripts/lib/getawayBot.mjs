/**
 * Headless getaway bot (Phase 6c, GP-ESCAPE-MISSION): drives the real car through the real input against the
 * real police, with the bust enabled and no health cheats. It flees over the road graph to the node that is
 * farthest from the cops until the way out opens, then drives there, stops and hands in.
 */
import * as cityGen from "../../src/world/cityGen.js";
import { roadAccess } from "../../src/world/anchors.js";
import { buildRoadGraph, findPath } from "../../src/ai/police.js";
import { POIS } from "../../src/config.js";
import { createFakeInput } from "../../src/core/fakeInput.js";
import { createHeadlessRuntime } from "./headlessRuntime.mjs";

// Seconds after which a flight target is chosen again.
const REPLAN = 12;
// A route point counts as passed within this distance (m).
const PASS = 9;

function route(city, graph, from, to) {
    const a = roadAccess(city, from.x, from.z);
    const b = roadAccess(city, to.x, to.z);
    if (a.edge[0] === b.edge[0] && a.edge[1] === b.edge[1]) return [b, to];
    let best = null;
    for (const na of a.edge) {
        for (const nb of b.edge) {
            const path = findPath(graph, graph.nodes[na], graph.nodes[nb]).map(({ x, z }) => ({ x, z }));
            const points = [a, ...path, b];
            let length = 0;
            for (let i = 1; i < points.length; i += 1) length += Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z);
            if (!best || length < best.length) best = { length, path };
        }
    }
    return [...best.path, b, to];
}

/** A node 120 to 260 m away that keeps the most distance to the cops, preferably not through them. */
function fleeTarget(graph, player, police) {
    let best = null;
    let bestScore = -Infinity;
    for (const node of graph.nodes) {
        const d = Math.hypot(node.x - player.x, node.z - player.z);
        if (d < 120 || d > 260) continue;
        let score = 400;
        for (const cop of police) {
            const away = Math.hypot(node.x - cop.x, node.z - cop.z);
            const towards = ((cop.x - player.x) * (node.x - player.x) + (cop.z - player.z) * (node.z - player.z)) / (d * (Math.hypot(cop.x - player.x, cop.z - player.z) || 1));
            score = Math.min(score, away - Math.max(0, towards) * 80);
        }
        if (score > bestScore) {
            best = node;
            bestScore = score;
        }
    }
    return best;
}

/** Plays one getaway; `result` is "done", "timeout", "busted", "wrecked" or "stalled". */
export async function runGetaway(seed, { stage = 1, limit = 240 } = {}) {
    const game = await createHeadlessRuntime({ seed });
    try {
        const { state, runtime } = game;
        const city = cityGen.getCity(cityGen.CITY_SEED, POIS);
        const graph = buildRoadGraph(city);
        state.mission.stage = stage;
        runtime.selectJob("getaway");
        const input = createFakeInput({ throttle: true });
        const player = state.player;
        const mission = state.mission;
        let path = [];
        let goal = null;
        let age = 0;
        let stuck = 0;
        let reverse = 0;
        let heat = state.wanted.level;
        let lostAt = null;
        const report = (result, time) => ({ seed, result, time: Math.round(time), lostAt, heat, health: Math.round(player.health) });

        for (let i = 0; i < limit * 60; i += 1) {
            const time = i / 60;
            age += 1 / 60;
            heat = Math.max(heat, state.wanted.level);
            const fleeing = mission.phase === "lose";
            if (!fleeing && lostAt === null) lostAt = Math.round(time);
            const next = fleeing ? null : mission.to;
            if (next ? goal !== next : !path.length || age > REPLAN) {
                goal = next ?? fleeTarget(graph, player, runtime.entities.police);
                path = route(city, graph, player, goal);
                age = 0;
            }
            while (path.length > 1 && Math.hypot(path[0].x - player.x, path[0].z - player.z) < PASS) path.shift();
            const aim = path[0] ?? goal;
            const distance = Math.hypot(aim.x - player.x, aim.z - player.z);
            const angle = Math.atan2(aim.x - player.x, aim.z - player.z) - player.rotation;
            let error = Math.atan2(Math.sin(angle), Math.cos(angle));
            const speed = player.speedMag;
            const arriving = next && path.length <= 1;
            // Slow down for corners and for the hand-in.
            const corner = path.length > 1
                ? Math.abs(Math.atan2(Math.sin(Math.atan2(path[1].x - aim.x, path[1].z - aim.z) - Math.atan2(aim.x - player.x, aim.z - player.z)),
                    Math.cos(Math.atan2(path[1].x - aim.x, path[1].z - aim.z) - Math.atan2(aim.x - player.x, aim.z - player.z))))
                : 0;
            let wanted = 30;
            if (Math.abs(error) > 0.5) wanted = 9;
            else if (corner > 0.5 && distance < 28) wanted = 11;
            if (arriving) wanted = Math.min(wanted, distance < 4 ? 0 : 3 + distance * 0.5);

            stuck = speed < 1.5 && wanted > 0 ? stuck + 1 / 60 : 0;
            if (stuck > 1) {
                reverse = 0.9;
                stuck = 0;
            }
            if (reverse > 0) {
                reverse -= 1 / 60;
                input.keys.w = false;
                input.keys.s = true;
                input.steer = error > 0 ? -1 : 1;
            } else {
                input.keys.w = speed < wanted;
                input.keys.s = speed > wanted + 3;
                input.steer = Math.max(-1, Math.min(1, error * 2.2));
                input.keys.shift = Math.abs(error) < 0.15 && corner < 0.3;
            }
            if (mission.turnInReady) {
                input.press("e");
                input.keys.w = false;
            }
            const stagesBefore = mission.stage;
            game.step(1, input);
            if (mission.stage > stagesBefore) return report("done", time);
            if (mission.failed) return report("timeout", time);
            if (state.run.result === "busted") return report("busted", time);
            if (state.screen !== "playing") return report("wrecked", time);
        }
        return report("stalled", limit);
    } finally {
        game.dispose();
    }
}
