/**
 * How a cop drives (Phase 5): where it steers in each state (chase, search, patrol, leave), its speed (corner
 * brake, arrival controller, surface) and how buildings and props stop it. The decisions themselves are pure
 * functions in ai/policeRoles.js. Allocates nothing per step.
 */
import { CONFIG, POLICE_UNITS, SURFACES } from "../config.js";
import { hasLineOfSight, nearestNode, nextWaypoint } from "../ai/police.js";
import { FORMATION_ROLES, arrivalSpeed, clampToRoad, cornerFactor, pickSearchNode, predictSearch, roleTarget } from "../ai/policeRoles.js";
import { surfaceAt } from "../physics/vehicle.js";
import { PLAYER_CONTACT_SHARE, RUN_RULES } from "../game/run.js";
import { roadSurfaceAt } from "../world/heights.js";
import { buildLaneGraph, chooseNextEdge, nearestLane } from "../world/lanes.js";
import { pushOutBuildings } from "../world/spatial.js";
import { obstaclesNear } from "../world/collision.js";
import { clamp, distanceSq, turnToward, wrapAngle } from "../util/math.js";
import { random } from "../core/rng.js";

// Corner brake look-ahead: this close (m) to a waypoint the bend behind it already counts.
const BRAKE_DISTANCE = 14;
// Speed response per second: braking is much quicker than accelerating.
const ACCEL_RATE = 2.4;
const BRAKE_RATE = 6;
// Arrival control applies this close to the player (m) and this close beside the slot.
const ARRIVAL_RANGE = 25;
const ARRIVAL_LATERAL = 6;
// A player slower than this (m/s) is not paced: close cops drive into him, at RAM_SPEED so hits stay survivable.
const STANDING_SPEED = RUN_RULES.bustSpeed;
const RAM_SPEED = 9;
// Once an arrest is under way (game/run.js) they hold him instead: wished speed per metre left until contact.
const CLOSE_IN_RATE = 3;
// Stuck: slower than this (m/s) for STUCK_AFTER s while wanting to move: reverse, then use the roads.
const STUCK_SPEED = 1.2;
const STUCK_AFTER = 0.6;
const REVERSE_SECONDS = 0.5;
const REVERSE_SPEED = 4;
const ROAD_ONLY_SECONDS = 1.5;
// Obstacle contact: the heading is deflected by at most this much per step, and all turning is capped.
const DEFLECT_STEP = 0.05;
const MAX_CONTACT_TURN = 0.1;
// A contact within this time of the last one is the same contact (friction once).
const CONTACT_MEMORY = 0.2;
// Fresh sighting: searching cops still hurry for this long (s).
const HOT_SEARCH_SECONDS = 4;
const SEARCH_REACHED = 9;
// A searching cop farther than this (m) from the search area drives there at chase pace.
const HURRY_DISTANCE = 45;
// Catching up in a straight chase: up to this much faster, ramping in from this distance over this span (m).
const CATCH_UP_BOOST = 0.2;
const CATCH_UP_FROM = 12;
const CATCH_UP_SPAN = 25;
// Cars see a gap as drivable when a corridor of this share of their radius to each side is free.
const SIGHT_WIDTH_SHARE = 0.7;

export function createPoliceDriver({ police, state, world, roadGraph, getDistrictAt }) {
    let lanes = null;
    const aim = { x: 0, z: 0 };
    const area = { x: 0, z: 0, radius: 0 };
    const own = { x: 0, z: 0, vx: 0, vz: 0, t: 0 };
    const next = { x: 0, z: 0 };
    // Result of the steering: the point to head for, the wished speed and whether it is a road waypoint.
    const plan = { x: 0, z: 0, speed: 0, road: false, boost: 1 };

    const chaseSpeedOf = (unit) => unit.chaseSpeed + state.wanted.level * unit.chaseSpeedPerHeat
        + (state.time.phase === "night" ? unit.nightBonus : 0);

    /** Heads along the road graph to the goal; the waypoint is renewed every 0.35 s or when it is stale. */
    function followRoad(agent, goalX, goalZ) {
        const stale = agent.wpTimer <= 0
            || !(distanceSq(goalX, goalZ, agent.wpGoalX, agent.wpGoalZ) < 36)
            || distanceSq(agent.x, agent.z, agent.wpX, agent.wpZ) < 25;
        if (stale) {
            const wp = nextWaypoint(roadGraph, agent.x, agent.z, goalX, goalZ, 5, undefined, agent.rotation);
            agent.wpX = wp.x;
            agent.wpZ = wp.z;
            agent.wpNextX = roadGraph.after[0];
            agent.wpNextZ = roadGraph.after[1];
            agent.wpGoalX = goalX;
            agent.wpGoalZ = goalZ;
            agent.wpTimer = 0.35;
        }
        plan.x = agent.wpX;
        plan.z = agent.wpZ;
        plan.road = true;
    }

    /** Whether a car fits straight from the cop to (x, z). */
    function clearPath(agent, x, z) {
        return hasLineOfSight(world, agent.x, agent.z, x, z, 1.5, agent.radius * SIGHT_WIDTH_SHARE);
    }

    function chase(agent, dirX, dirZ, dist) {
        const player = state.player;
        const role = agent.role || "tail";
        if (role === "pit") {
            const lateral = (agent.x - player.x) * dirZ - (agent.z - player.z) * dirX;
            // Stays on the side it is on; only a clear crossing over switches it.
            if (!agent.pitSide || Math.abs(lateral) > 1) agent.pitSide = lateral < 0 ? -1 : 1;
        }
        roleTarget(role, player, dirX, dirZ, agent.pitSide, aim);
        if (role === "pincer" && dist > 14) {
            const crossing = nearestNode(roadGraph, player.x + dirX * 22, player.z + dirZ * 22);
            aim.x = crossing.x + dirZ * agent.pincerSide * 6;
            aim.z = crossing.z - dirX * agent.pincerSide * 6;
        }
        clampToRoad(aim, agent.radius);
        if (agent.clearTimer <= 0) {
            agent.clearTimer = 0.2;
            // 2: straight to the slot, 1: straight at the player, 0: the roads.
            agent.clear = clearPath(agent, aim.x, aim.z) ? 2 : dist < 15 && clearPath(agent, player.x, player.z) ? 1 : 0;
        }
        const unit = POLICE_UNITS[agent.unitType] ?? POLICE_UNITS.patrol;
        plan.speed = chaseSpeedOf(unit);
        if (agent.clear === 0 || agent.roadTimer > 0) {
            followRoad(agent, player.x, player.z);
            return;
        }
        // A (nearly) standing player: no slot to hold, the cop closes in until the bodies touch.
        if (dist < ARRIVAL_RANGE && player.speedMag < STANDING_SPEED) {
            plan.x = player.x;
            plan.z = player.z;
            plan.speed = Math.min(plan.speed, RAM_SPEED);
            // Ramming on would shove him around until he is scrap before the arrest is complete.
            if (state.run.bust > 0) {
                const gap = dist - (agent.radius + (player.radius ?? CONFIG.player.radius)) * PLAYER_CONTACT_SHARE;
                plan.speed = Math.min(plan.speed, Math.max(0, gap * CLOSE_IN_RATE));
            }
            return;
        }
        // A clear run at a player who is well ahead: the cop floors it (only on tarmac, see drive()).
        plan.boost = 1 + CATCH_UP_BOOST * clamp((dist - CATCH_UP_FROM) / CATCH_UP_SPAN, 0, 1);
        plan.x = agent.clear === 2 ? aim.x : player.x;
        plan.z = agent.clear === 2 ? aim.z : player.z;
        if (agent.clear !== 2 || !FORMATION_ROLES[role] || dist >= ARRIVAL_RANGE) return;
        const lateralError = (aim.x - agent.x) * dirZ - (aim.z - agent.z) * dirX;
        if (Math.abs(lateralError) > ARRIVAL_LATERAL) return;
        const alongError = (aim.x - agent.x) * dirX + (aim.z - agent.z) * dirZ;
        const playerPace = (player.vx ?? 0) * dirX + (player.vz ?? 0) * dirZ;
        plan.speed = arrivalSpeed(playerPace, alongError, plan.speed);
        // In the slot: keep the player's heading instead of circling the slot point.
        if (Math.abs(alongError) < 6) {
            plan.x = aim.x + dirX * 8;
            plan.z = aim.z + dirZ * 8;
        }
    }

    function search(agent, now) {
        let seen = state.wanted.lastSeen;
        if (seen.t < 0) {
            // Nobody has seen the player yet: the spot the cop was sent to.
            own.x = agent.lastX;
            own.z = agent.lastZ;
            own.t = now;
            seen = own;
        }
        predictSearch(seen, now, area);
        const reached = agent.searchNode >= 0
            && distanceSq(agent.x, agent.z, roadGraph.nodes[agent.searchNode].x, roadGraph.nodes[agent.searchNode].z) < SEARCH_REACHED * SEARCH_REACHED;
        const fresh = seen.t - agent.searchStamp > 1.5;
        if (agent.searchNode < 0 || reached || fresh) {
            agent.searchLeg = fresh ? 0 : agent.searchLeg + (reached ? 1 : 0);
            const node = pickSearchNode(roadGraph, area, seen, agent, police);
            agent.searchPrev = agent.searchNode;
            agent.searchNode = node;
            agent.searchStamp = seen.t;
        }
        const goal = roadGraph.nodes[agent.searchNode];
        followRoad(agent, goal.x, goal.z);
        const unit = POLICE_UNITS[agent.unitType] ?? POLICE_UNITS.patrol;
        // Hurry to the area (and after a fresh sighting), comb it slowly.
        const hot = state.wanted.lastSeen.t >= 0 && now - state.wanted.lastSeen.t < HOT_SEARCH_SECONDS;
        const far = distanceSq(agent.x, agent.z, area.x, area.z) > HURRY_DISTANCE * HURRY_DISTANCE;
        plan.speed = hot || far ? chaseSpeedOf(unit) : unit.idleSpeed;
    }

    /** Heat 0: cruise the right-hand lanes of the city calmly. */
    function patrol(agent) {
        lanes ??= buildLaneGraph(world.city);
        if (agent.laneEdge < 0) agent.laneEdge = nearestLane(lanes, agent.x, agent.z, Math.sin(agent.rotation), Math.cos(agent.rotation)).edge;
        let edge = lanes.edges[agent.laneEdge];
        let s = (agent.x - edge.sx) * edge.dx + (agent.z - edge.sz) * edge.dz;
        if (s > edge.drive - 4) {
            agent.laneEdge = chooseNextEdge(lanes, agent.laneEdge, random);
            edge = lanes.edges[agent.laneEdge];
            s = 0;
        }
        const ahead = clamp(s + 8, 0, edge.drive);
        plan.x = edge.sx + edge.dx * ahead;
        plan.z = edge.sz + edge.dz * ahead;
        const unit = POLICE_UNITS[agent.unitType] ?? POLICE_UNITS.patrol;
        plan.speed = unit.idleSpeed * 0.7;
    }

    function leave(agent) {
        followRoad(agent, agent.leaveNode.x, agent.leaveNode.z);
        const unit = POLICE_UNITS[agent.unitType] ?? POLICE_UNITS.patrol;
        plan.speed = unit.idleSpeed * 0.8;
    }

    /** Turns and accelerates the cop toward what its state asks for, then moves it through the world. */
    function drive(agent, dt, dirX, dirZ, dist, now) {
        agent.wpTimer -= dt;
        agent.clearTimer -= dt;
        agent.roadTimer = Math.max(0, agent.roadTimer - dt);
        agent.wallTimer = Math.max(0, agent.wallTimer - dt);
        plan.road = false;
        plan.boost = 1;
        if (agent.state === "leave") leave(agent);
        else if (agent.state === "patrol") patrol(agent);
        else if (agent.state === "chase") chase(agent, dirX, dirZ, dist);
        else search(agent, now);

        const unit = POLICE_UNITS[agent.unitType] ?? POLICE_UNITS.patrol;
        // The district only matters off the road (and looking it up allocates).
        const surface = roadSurfaceAt(agent.x, agent.z) ? SURFACES.road : surfaceAt(agent.x, agent.z, getDistrictAt(agent.x, agent.z).id, false);
        const startRotation = agent.rotation;
        let speed;
        if (agent.reverseTimer > 0) {
            agent.reverseTimer -= dt;
            if (agent.reverseTimer <= 0) {
                agent.roadTimer = ROAD_ONLY_SECONDS;
                agent.wpTimer = 0;
            }
            agent.speed = -REVERSE_SPEED;
            agent.targetSpeed = -REVERSE_SPEED;
            speed = agent.speed;
        } else {
            let error = Math.abs(wrapAngle(Math.atan2(plan.x - agent.x, plan.z - agent.z) - agent.rotation));
            const turnRate = (unit.turnRate + state.wanted.level * 0.2) * surface.grip * (agent.blindTimer > 0 ? 0.6 : 1);
            agent.rotation = turnToward(agent.rotation, agent.x, agent.z, plan.x, plan.z, turnRate * dt);
            if (plan.road && distanceSq(agent.x, agent.z, plan.x, plan.z) < BRAKE_DISTANCE * BRAKE_DISTANCE) {
                const inX = plan.x - agent.x;
                const inZ = plan.z - agent.z;
                const outX = agent.wpNextX - plan.x;
                const outZ = agent.wpNextZ - plan.z;
                if (outX * outX + outZ * outZ > 36) error = Math.max(error, Math.abs(wrapAngle(Math.atan2(outX, outZ) - Math.atan2(inX, inZ))));
            }
            agent.targetSpeed = plan.speed * cornerFactor(error) * surface.speed * (surface.speed >= 1 && error < 0.2 ? plan.boost : 1);
            const rate = agent.targetSpeed < agent.speed ? BRAKE_RATE : ACCEL_RATE;
            agent.speed += (agent.targetSpeed - agent.speed) * Math.min(1, rate * dt);
            speed = agent.speed;
        }
        move(agent, unit, speed, startRotation, dt);
    }

    /** Pushes `next` out of the unbroken props around it; returns whether it touched one. */
    function pushOutProps(radius) {
        const obstacles = obstaclesNear(world, next.x, next.z);
        let hit = false;
        for (let i = 0; i < obstacles.length; i += 1) {
            const obstacle = obstacles[i];
            if (obstacle.destroyed) continue;
            const dx = next.x - obstacle.x;
            const dz = next.z - obstacle.z;
            const reach = radius + obstacle.radius;
            const d2 = dx * dx + dz * dz;
            if (d2 >= reach * reach) continue;
            const d = Math.sqrt(d2);
            next.x = obstacle.x + (d > 1e-6 ? dx / d : 1) * reach;
            next.z = obstacle.z + (d > 1e-6 ? dz / d : 0) * reach;
            hit = true;
        }
        return hit;
    }

    function move(agent, unit, speed, startRotation, dt) {
        const preX = agent.x + Math.sin(agent.rotation) * speed * dt;
        const preZ = agent.z + Math.cos(agent.rotation) * speed * dt;
        next.x = preX;
        next.z = preZ;
        const wallHit = pushOutBuildings(world, next, Math.max(1, agent.radius * 0.9));
        const propHit = pushOutProps(Math.max(0.9, agent.radius * 0.8));
        if (wallHit || propHit) contact(agent, unit, next.x - preX, next.z - preZ, startRotation);

        const half = CONFIG.map.size / 2;
        const x = clamp(next.x, -half, half);
        const z = clamp(next.z, -half, half);
        const moved = Math.sqrt(distanceSq(x, z, agent.x, agent.z));
        agent.x = x;
        agent.z = z;

        if (agent.reverseTimer <= 0 && agent.targetSpeed > 3 && moved < STUCK_SPEED * dt) {
            agent.stuckTimer += dt;
            if (agent.stuckTimer > STUCK_AFTER) {
                agent.reverseTimer = REVERSE_SECONDS;
                agent.stuckTimer = 0;
            }
        } else {
            agent.stuckTimer = 0;
        }
    }

    /** Wall or prop contact: friction once per contact and a gentle turn along the surface (POL-7). */
    function contact(agent, unit, pushX, pushZ, startRotation) {
        const length = Math.sqrt(pushX * pushX + pushZ * pushZ);
        if (length < 1e-6) return;
        const nx = pushX / length;
        const nz = pushZ / length;
        const hx = Math.sin(agent.rotation);
        const hz = Math.cos(agent.rotation);
        const into = hx * nx + hz * nz;
        if (into >= 0 || agent.speed < 0) return;
        if (agent.wallTimer <= 0) agent.speed *= 1 - (1 - unit.wallSpeedFactor) * Math.min(1, -into);
        agent.wallTimer = CONTACT_MEMORY;
        const tx = hx - into * nx;
        const tz = hz - into * nz;
        const turn = tx * tx + tz * tz > 1e-4 ? clamp(wrapAngle(Math.atan2(tx, tz) - agent.rotation) * 0.6, -DEFLECT_STEP, DEFLECT_STEP) : DEFLECT_STEP;
        const total = wrapAngle(agent.rotation + turn - startRotation);
        agent.rotation = startRotation + clamp(total, -MAX_CONTACT_TURN, MAX_CONTACT_TURN);
    }

    return { drive };
}
