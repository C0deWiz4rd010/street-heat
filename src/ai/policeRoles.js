/**
 * Pure police decisions (Phase 5): role assignment, role target points, rear-quarter hits, corner brake,
 * arrival speed, search prediction and siren targets. No three.js, no DOM; nothing here allocates per call.
 *
 * Player frame: `along` is the offset along the player's travel direction (dirX, dirZ), `lateral` along the
 * side vector (dirZ, -dirX); positive lateral is the "left" flank.
 */
import { CONFIG } from "../config.js";
import { clamp } from "../util/math.js";
import { lineWidth } from "../world/cityGen.js";
import { roadSurfaceAt } from "../world/heights.js";

// A cop counts as ahead from this far (m); one that already has an ahead role stays it down to AHEAD_KEEP.
const AHEAD_MIN = 10;
const AHEAD_KEEP = 4;
// A van may set its barrier when it is ahead of or beside the player.
const VAN_MIN_ALONG = -5;
const VAN_KEEP_ALONG = -9;
// The current chaser keeps the lead role unless another cop is this much (m) closer.
const LEAD_BONUS = 8;
// Flankers change sides only this far (m) over on the other side.
const FLANK_SWITCH = 3;
const FLANK_REACH = 15;
export const FLANK_OFFSET = 2.2;
const PIT_OFFSET = 1.5;
const MAX_PINCERS = 2;

/** Intercept lead (s) per role: only pincer, block-ahead and flank aim at a predicted point (POL-R1). */
export const ROLE_LEAD = Object.freeze({ tail: 0, ram: 0, pit: 0, "flank-left": 0.6, "flank-right": 0.6, pincer: 1.2, "block-ahead": 1.5 });
const ROLE_ALONG = Object.freeze({ tail: -8, ram: -1.5, pit: -2.4, "flank-left": 0, "flank-right": 0, pincer: 14, "block-ahead": 18 });
/** Roles that hold a slot next to the player and therefore match his speed (arrivalSpeed). */
export const FORMATION_ROLES = Object.freeze({ tail: true, pit: true, "flank-left": true, "flank-right": true });

const alongOf = (agent, player, dirX, dirZ) => (agent.x - player.x) * dirX + (agent.z - player.z) * dirZ;
const lateralOf = (agent, player, dirX, dirZ) => (agent.x - player.x) * dirZ - (agent.z - player.z) * dirX;
const isAheadRole = (role) => role === "pincer" || role === "block-ahead";

/**
 * Writes `agent.role` (and pincerSide) for every cop that is not leaving, from where it is relative to the
 * player's travel direction. Previous roles give some hysteresis, so cops do not flip-flop.
 */
export function assignRoles(agents, player, dirX, dirZ, heat) {
    // The lead chaser: the closest patrol car behind the player.
    let lead = null;
    let leadScore = Infinity;
    for (let i = 0; i < agents.length; i += 1) {
        const agent = agents[i];
        if (agent.leaving || (agent.unitType !== "patrol" && agent.unitType !== "unmarked")) continue;
        const along = alongOf(agent, player, dirX, dirZ);
        if (along > (isAheadRole(agent.role) ? AHEAD_KEEP : AHEAD_MIN)) continue;
        const held = agent.role === (heat >= 3 ? "pit" : "tail");
        const score = Math.hypot(agent.x - player.x, agent.z - player.z) - (held ? LEAD_BONUS : 0);
        if (score < leadScore) {
            leadScore = score;
            lead = agent;
        }
    }
    let pincers = 0;
    let left = 0;
    let right = 0;
    let tails = lead && heat < 3 ? 1 : 0;
    for (let i = 0; i < agents.length; i += 1) {
        const agent = agents[i];
        if (agent.leaving) continue;
        const previous = agent.role;
        const along = alongOf(agent, player, dirX, dirZ);
        const lateral = lateralOf(agent, player, dirX, dirZ);
        const ahead = along > (isAheadRole(previous) ? AHEAD_KEEP : AHEAD_MIN);
        let role;
        if (agent === lead) {
            role = heat >= 3 ? "pit" : "tail";
        } else if (agent.unitType === "van") {
            role = along > (previous === "block-ahead" ? VAN_KEEP_ALONG : VAN_MIN_ALONG) ? "block-ahead" : "tail";
        } else if (ahead) {
            role = heat >= 3 && pincers < MAX_PINCERS ? "pincer" : "block-ahead";
        } else if (agent.unitType === "motorcycle") {
            let side = lateral > 0 ? 1 : -1;
            if (previous === "flank-left" && lateral > -FLANK_SWITCH) side = 1;
            else if (previous === "flank-right" && lateral < FLANK_SWITCH) side = -1;
            else if (Math.abs(lateral) < FLANK_SWITCH) side = left <= right ? 1 : -1;
            role = side > 0 ? "flank-left" : "flank-right";
        } else if (agent.unitType === "suv") {
            role = "ram";
        } else if (Math.abs(lateral) > FLANK_SWITCH && Math.abs(lateral) < FLANK_REACH && (lateral > 0 ? left : right) === 0) {
            role = lateral > 0 ? "flank-left" : "flank-right";
        } else if (tails < 2) {
            role = "tail";
            tails += 1;
        } else {
            role = "ram";
        }
        if (role === "pincer") {
            agent.pincerSide = pincers % 2 === 0 ? -1 : 1;
            pincers += 1;
        } else if (role === "flank-left") {
            left += 1;
        } else if (role === "flank-right") {
            right += 1;
        }
        agent.role = role;
    }
}

/**
 * The point a cop of `role` aims for. Tail, ram and pit use the live player position and lie behind him
 * (along < 0); `pitSide` is the side the pit car is already on. Writes {x, z} into `out`.
 */
export function roleTarget(role, player, dirX, dirZ, pitSide, out) {
    const lead = ROLE_LEAD[role] ?? 0;
    const along = ROLE_ALONG[role] ?? ROLE_ALONG.tail;
    let lateral = 0;
    if (role === "flank-left") lateral = FLANK_OFFSET;
    else if (role === "flank-right") lateral = -FLANK_OFFSET;
    else if (role === "pit") lateral = pitSide * PIT_OFFSET;
    out.x = player.x + (player.vx ?? 0) * lead + dirX * along + dirZ * lateral;
    out.z = player.z + (player.vz ?? 0) * lead + dirZ * along - dirX * lateral;
    return out;
}

// An offset target this close (m) to a road edge is pulled onto the road; farther out it is left alone (parks).
const ROAD_SNAP_REACH = 8;

/**
 * Keeps a role target out of the facades: an off-road point next to a road line is clamped into the road,
 * a car radius inside its edge. Moves `point` and returns it.
 */
export function clampToRoad(point, radius) {
    if (roadSurfaceAt(point.x, point.z)) return point;
    const streets = CONFIG.map.streets;
    let lineX = streets[0];
    let lineZ = streets[0];
    for (let i = 1; i < streets.length; i += 1) {
        if (Math.abs(point.x - streets[i]) < Math.abs(point.x - lineX)) lineX = streets[i];
        if (Math.abs(point.z - streets[i]) < Math.abs(point.z - lineZ)) lineZ = streets[i];
    }
    const useX = Math.abs(point.x - lineX) < Math.abs(point.z - lineZ);
    const line = useX ? lineX : lineZ;
    const half = lineWidth(line) / 2;
    const offset = (useX ? point.x : point.z) - line;
    if (Math.abs(offset) > half + ROAD_SNAP_REACH) return point;
    const reach = Math.max(0, half - radius);
    if (useX) point.x = line + clamp(offset, -reach, reach);
    else point.z = line + clamp(offset, -reach, reach);
    return point;
}

/**
 * Side (+1 left, -1 right) of a hit on the player's rear quarter, from the other car's position in the player's
 * heading frame; 0 for front, side and straight rear hits (POL-R1).
 */
export function rearQuarterSide(player, x, z) {
    const fx = Math.sin(player.rotation);
    const fz = Math.cos(player.rotation);
    const dx = x - player.x;
    const dz = z - player.z;
    const distance = Math.hypot(dx, dz) || 1;
    const along = (dx * fx + dz * fz) / distance;
    const lateral = (dx * fz - dz * fx) / distance;
    if (along > -0.35 || Math.abs(lateral) < 0.3) return 0;
    return Math.sign(lateral);
}

/** Share of the speed kept for a turn of `error` rad (POL-4). */
export function cornerFactor(error) {
    return 0.45 + 0.55 * Math.max(0, Math.cos(error));
}

/** Speed of a formation cop near its slot: the player's pace plus the gap (negative: the cop is past it). */
export function arrivalSpeed(playerSpeed, alongError, maxSpeed) {
    return clamp(playerSpeed + alongError * 1.2, 0, maxSpeed);
}

// Search: the sighting is extrapolated this long (s); the fan grows from its start radius (m) at this rate (m/s).
const PREDICT_SECONDS = 4;
const FAN_START = 8;
const FAN_GROWTH = 6;
const FAN_MAX = 90;

/** Where to search `now` for a player last seen as `seen` {x, z, vx, vz, t}: writes {x, z, radius} into `out`. */
export function predictSearch(seen, now, out) {
    const elapsed = Math.max(0, now - seen.t);
    const lead = Math.min(PREDICT_SECONDS, elapsed);
    const half = CONFIG.map.size / 2;
    out.x = clamp(seen.x + seen.vx * lead, -half, half);
    out.z = clamp(seen.z + seen.vz * lead, -half, half);
    out.radius = Math.min(FAN_MAX, FAN_START + FAN_GROWTH * elapsed);
    return out;
}

/**
 * The graph node index a searching cop should check: near the predicted point on its first leg, on the fan's
 * edge afterwards, preferring the travel direction of the sighting and skipping nodes other searching cops
 * have claimed, so they spread out.
 */
export function pickSearchNode(graph, area, seen, agent, agents) {
    const nodes = graph.nodes;
    const speed = Math.hypot(seen.vx, seen.vz) || 1;
    const ring = agent.searchLeg > 0 ? area.radius : 0;
    let best = 0;
    let bestScore = Infinity;
    for (let i = 0; i < nodes.length; i += 1) {
        const dx = nodes[i].x - area.x;
        const dz = nodes[i].z - area.z;
        const distance = Math.sqrt(dx * dx + dz * dz);
        if (distance - ring > bestScore + 15 + 0.6 * ring) continue;
        // The fan leans forward: a runner more likely kept going than turned back.
        let score = Math.abs(distance - ring) - ((15 + 0.6 * ring) * (dx * seen.vx + dz * seen.vz)) / (speed * (distance || 1));
        if (i === agent.searchNode || i === agent.searchPrev) score += 200;
        for (let k = 0; k < agents.length; k += 1) {
            const other = agents[k];
            if (other !== agent && other.searchNode === i && other.state === "search") score += 60;
        }
        if (score < bestScore) {
            bestScore = score;
            best = i;
        }
    }
    return best;
}

/**
 * The cops that may be heard and glow, nearest first (POL-9, AUD-M1): not leaving, not patrolling and not an
 * unrevealed unmarked car. Fills `out` from index 0 and returns the count (entries past it are stale).
 */
// Squared distances of the entries of `out` (scratch, no boxed numbers per step; at most this many cops sorted).
const sirenDistances = new Float64Array(64);

export function pickSirenTargets(police, player, out) {
    let count = 0;
    for (let i = 0; i < police.length; i += 1) {
        const agent = police[i];
        if (agent.leaving || agent.revealed === false || agent.state === "patrol") continue;
        const dx = agent.x - player.x;
        const dz = agent.z - player.z;
        const d = dx * dx + dz * dz;
        let at = count;
        while (at > 0 && sirenDistances[at - 1] > d) {
            out[at] = out[at - 1];
            sirenDistances[at] = sirenDistances[at - 1];
            at -= 1;
        }
        out[at] = agent;
        sirenDistances[at] = d;
        count += 1;
    }
    return count;
}
