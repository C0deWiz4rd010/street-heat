import { CAR_MODELS, CONFIG, DISTRICTS, districtById } from "../config.js";
import { districtBounds, districtIdAt } from "../world/cityGen.js";
import { distanceSq, wrapAngle } from "../util/math.js";
import { createViewFrustum } from "../util/frustum.js";
import { buildLaneGraph, chooseNextEdge, movementsConflict, nearestLane, turnControl, turnDot } from "../world/lanes.js";
import { pickCivilian } from "../data/vehicles.js";
import { addCollisionSpin, vehicleRadius } from "../physics/vehicle.js";
import { createCar } from "../vehicles.js";
import { pushOutBuildings } from "../world/spatial.js";
import { createBodyContact, nudgePlayer, resolveBodies } from "../world/collision.js";
import { savePose } from "../core/loop.js";
import { createZoneVisit, stepZoneVisit, zoneCloseness } from "../scoring.js";
import { ROAD_CLASSES } from "../world/cityGen.js";
import { random } from "../core/rng.js";

// A junction is asked for this far before the end of the lane.
const JUNCTION_REACH = 9;
const TURN_SPEED = 5.5;
const ACCELERATION = 2.2;
const BRAKING = 7.5;
// Look-ahead: bodies within this distance ahead and this far to the side of the own path count.
const LOOK_RANGE = 18;
const CORRIDOR = 2.1;
const NEAR_SQ = (LOOK_RANGE + 2) ** 2;
// Police (at most CONFIG.police.maxCount) and the player.
const MAX_OBSTACLES = CONFIG.police.maxCount + 8;
// x, z, radius, vx, vz, siren (1: a chasing cop with its siren on).
const OBSTACLE_STRIDE = 6;
const STANDING_SPEED = 0.6;
// Ground a car has to cover to count as driving again (STANDING_SPEED over the recycle time).
const STAND_RADIUS = 2.4;
const PULL_AWAY_SPEED = 1;
// Mutual waits (junctions, crossing paths) are broken after this long: the car creeps on for FORCE_TIME.
const DEADLOCK_AFTER = 2.5;
const FORCE_TIME = 1.5;
const FORCE_SPEED = 2.5;
// Sideways spring back into the lane (share per second, at most SPRING_MAX m/s).
const SPRING_RATE = 1.5;
const SPRING_MAX = 3;
// Near miss (TRAF-3): the zone reaches this far beyond contact, and the pass pays once this far again.
const NEAR_MISS_BAND = 2.8;
const NEAR_MISS_EXIT = 3.5;
// Giving way: a chasing cop this close behind (and this close to the side) sends the car to the road edge.
const YIELD_RANGE = 20;
const YIELD_WIDTH = 6;
const YIELD_HOLD = 1.2;
// Damage of a crash with a civilian car per m/s of closing speed (at equal mass).
const TRAFFIC_DAMAGE = 0.34;
const YIELD_SPEED = 2.5;
const YIELD_RATE = 2.5;
const YIELD_MAX = 3;
// A roadblock within this of the car's path (half its width with cones) stops it.
const ROADBLOCK_HALF = 4.2;
/** Recycling (TRAF-2): a car that stood this long, or is this far away and off screen, moves near the player. */
export const RECYCLE_STAND_SECONDS = 4;
/** A car the player can see only vanishes after standing this long (a real jam). */
export const RECYCLE_JAM_SECONDS = 12;
export const RECYCLE_DISTANCE = 75;
export const RECYCLE_RING = Object.freeze({ min: 45, max: 70 });
const SPAWN_RING = Object.freeze({ min: 18, max: 85 });
const SPAWN_CLEARANCE = 2.6;
const MAX_TRAFFIC_WEIGHT = Math.max(...DISTRICTS.map((district) => district.traffic ?? 1));
const BASE_SPEEDS = Object.freeze({ hillside: 3.1, docks: 3.8, foundry: 4.2, oldtown: 3.6 });

/**
 * Ambient traffic on the lanes of the city graph (world/lanes.js): right-hand traffic, junction right of way,
 * look-ahead braking, separation, near misses and recycling around the player. Reuses the meshes and allocates
 * nothing per step. `camera` decides what is on screen; `isSpotBlocked(x, z, radius)` reports roadblocks, event,
 * race and boss vehicles so recycled cars never land on them.
 */
export function createTrafficSystem({
    traffic,
    police,
    state,
    world,
    roadblocks = [],
    camera,
    view = createViewFrustum(camera),
    isSpotBlocked,
    triggerNearMiss,
    damagePlayer,
    crashFx,
    spawnParticle,
    registerTrafficCrash,
    sharedMaterials,
    scene,
}) {
    const graph = buildLaneGraph(world.city);
    const { edges, samples } = graph;
    const candidates = new Int32Array(samples.count);
    const obstacles = new Float64Array(MAX_OBSTACLES * OBSTACLE_STRIDE);
    let obstacleCount = 0;
    // Scratch objects (no object per car and step, PERF-2).
    const trafficPos = { x: 0, z: 0 };
    const control = { cx: 0, cz: 0 };
    const zone = { enter: 0.5, exit: 0.5 };

    // ---- Path: a lane (piece 0) or the curve through a junction (piece 1) ----

    /** Writes the path point (tx, tz) and heading (hx, hz) for the car's lane position. */
    function samplePath(car) {
        const edge = edges[car.edge];
        if (car.piece === 0) {
            car.tx = edge.sx + edge.dx * car.s;
            car.tz = edge.sz + edge.dz * car.s;
            car.hx = edge.dx;
            car.hz = edge.dz;
            return;
        }
        const next = edges[car.next];
        const x0 = edge.sx + edge.dx * edge.drive;
        const z0 = edge.sz + edge.dz * edge.drive;
        const u = Math.min(1, car.s / car.turnLength);
        const v = 1 - u;
        car.tx = v * v * x0 + 2 * v * u * car.cx + u * u * next.sx;
        car.tz = v * v * z0 + 2 * v * u * car.cz + u * u * next.sz;
        const hx = v * (car.cx - x0) + u * (next.sx - car.cx);
        const hz = v * (car.cz - z0) + u * (next.sz - car.cz);
        const length = Math.sqrt(hx * hx + hz * hz);
        if (length > 1e-6) {
            car.hx = hx / length;
            car.hz = hz / length;
        }
    }

    function startTurn(car) {
        const edge = edges[car.edge];
        const next = edges[car.next];
        turnControl(graph, car.edge, car.next, control);
        car.cx = control.cx;
        car.cz = control.cz;
        const x0 = edge.sx + edge.dx * edge.drive;
        const z0 = edge.sz + edge.dz * edge.drive;
        // Curve length: the mean of the chord and the control polygon is within a few percent for these bends.
        const chord = Math.hypot(next.sx - x0, next.sz - z0);
        const polygon = Math.hypot(car.cx - x0, car.cz - z0) + Math.hypot(next.sx - car.cx, next.sz - car.cz);
        car.turnLength = Math.max(0.5, (chord + polygon) / 2);
        car.piece = 1;
    }

    function advance(car, distance) {
        car.s += distance;
        if (car.piece === 0) {
            const drive = edges[car.edge].drive;
            if (car.s < drive) return;
            if (car.holdNode !== edges[car.edge].to) {
                // Stop line: the junction is not ours yet.
                car.s = drive;
                car.speed = 0;
                return;
            }
            car.s -= drive;
            startTurn(car);
        }
        // Past the crossing paths: the junction is free for the next one before the curve ends.
        if (car.s > car.turnLength * 0.75) car.holdNode = -1;
        if (car.s < car.turnLength) return;
        car.s -= car.turnLength;
        car.edge = car.next;
        car.next = chooseNextEdge(graph, car.edge, random);
        car.piece = 0;
        car.holdNode = -1;
    }

    /** Puts the car on lane `edgeId` at `s` (spawn, recycle, tests), standing on the lane with prev = cur. */
    function placeOnEdge(car, edgeId, s) {
        car.edge = edgeId;
        car.next = chooseNextEdge(graph, edgeId, random);
        car.piece = 0;
        car.s = Math.min(s, edges[edgeId].drive);
        car.holdNode = -1;
        car.pushVx = 0;
        car.pushVz = 0;
        car.standTime = 0;
        car.blockedTime = 0;
        car.forceTime = 0;
        car.wallContact = false;
        car.cooldown = 0;
        car.nearMissCooldown = 0;
        car.visit.inside = false;
        car.yield = 0;
        car.yieldHold = 0;
        car.skidX = Infinity;
        car.skidZ = Infinity;
        samplePath(car);
        car.x = car.tx;
        car.z = car.tz;
        car.anchorX = car.x;
        car.anchorZ = car.z;
        car.vx = car.hx * car.speed;
        car.vz = car.hz * car.speed;
        car.rotation = Math.atan2(car.hx, car.hz);
        car.mesh.position.set(car.x, 0.35, car.z);
        car.mesh.rotation.y = car.rotation;
        savePose(car);
    }

    /** Keeps (x, z) and joins the nearest lane heading along `yaw`; the spring then pulls the car in (tests). */
    function place(car, x, z, yaw) {
        const lane = nearestLane(graph, x, z, Math.sin(yaw), Math.cos(yaw));
        placeOnEdge(car, lane.edge, lane.s);
        car.x = x;
        car.z = z;
        car.rotation = yaw;
        savePose(car);
    }

    // ---- Right of way and look-ahead ----

    /**
     * Grants the junction ahead when no holder's path crosses the car's own, nobody with a crossing path has been
     * waiting clearly longer, and the exit lane is free (no blocked box). A forced car (deadlock breaker) ignores
     * the other cars' claims, but never enters a junction it cannot leave.
     */
    function requestJunction(car, forced) {
        const node = edges[car.edge].to;
        for (let i = 0; i < traffic.length; i += 1) {
            const other = traffic[i];
            if (other === car) continue;
            if (other.edge === car.next && other.piece === 0 && other.s < car.radius + other.radius + 1 && other.speed < STANDING_SPEED) return false;
            if (forced) continue;
            const holds = other.holdNode === node;
            const waitsLonger = !holds && other.standTime > car.standTime + 0.5 && other.piece === 0 && edges[other.edge].to === node;
            if ((holds || waitsLonger) && movementsConflict(graph, car.edge, car.next, other.edge, other.next)) return false;
        }
        car.holdNode = node;
        return true;
    }

    // look[0]: speed the car wants; look[1]: limit from the body just checked. A typed scratch: passing these
    // numbers through locals and returns would box a double per body and step.
    const look = new Float64Array(2);

    /**
     * Whether a body with contact radius `radius` is on the car's path ahead; its speed limit (for a standing
     * body) goes into look[1]. The caller adds the body's own speed along the path.
     */
    function gapLimit(car, body, radius) {
        const dx = body.x - car.x;
        const dz = body.z - car.z;
        const ahead = dx * car.hx + dz * car.hz;
        if (ahead <= 0 || ahead > LOOK_RANGE || Math.abs(dz * car.hx - dx * car.hz) > CORRIDOR) return false;
        const gap = ahead - car.radius - radius;
        look[1] = gap > 0.8 ? (gap - 0.8) * 1.6 : 0;
        return true;
    }

    /** Whether `other` yields to `car`: it waits at this junction, or both see each other crossing and `car` is first. */
    function hasPriority(car, other, carIndex, otherIndex) {
        if (car.holdNode >= 0 && other.holdNode < 0 && other.piece === 0 && other.edge !== car.edge && edges[other.edge].to === car.holdNode) return true;
        const parallel = Math.abs(car.hx * other.hx + car.hz * other.hz) > 0.7;
        if (parallel || carIndex > otherIndex) return false;
        const dx = car.x - other.x;
        const dz = car.z - other.z;
        return dx * other.hx + dz * other.hz > 0 && Math.abs(dz * other.hx - dx * other.hz) <= CORRIDOR;
    }

    /**
     * Slows look[0] down for every traffic car in the way (crossing blockers set car.crossBlocked). A forced car
     * only still respects cars driving its own way.
     */
    function lookAtTraffic(car, index, forced) {
        for (let i = 0; i < traffic.length; i += 1) {
            const other = traffic[i];
            if (other === car) continue;
            const dx = other.x - car.x;
            const dz = other.z - car.z;
            if (dx * dx + dz * dz >= NEAR_SQ || (forced && car.hx * other.hx + car.hz * other.hz <= 0.7)) continue;
            if (!gapLimit(car, other, other.radius)) continue;
            if (look[1] > 0) look[1] += Math.max(0, other.vx * car.hx + other.vz * car.hz);
            if (look[1] >= look[0] || hasPriority(car, other, index, i)) continue;
            look[0] = look[1];
            car.crossBlocked = car.hx * other.hx + car.hz * other.hz < 0.7 || (car.piece === 1 && other.piece === 1);
        }
    }

    /**
     * Police and player copied into flat rows (see OBSTACLE_STRIDE) once per step: 18 cars reading a dozen agent
     * objects of changing shapes each would cost far more than one pass over them.
     */
    function readObstacles(playerRadiusNow) {
        obstacleCount = 0;
        for (let i = 0; i < police.length && obstacleCount < MAX_OBSTACLES - 1; i += 1) {
            const agent = police[i];
            const speed = agent.speed ?? 0;
            const siren = agent.state === "chase" && !agent.leaving && agent.revealed !== false;
            writeObstacle(agent, agent.radius ?? 1.8, Math.sin(agent.rotation) * speed, Math.cos(agent.rotation) * speed);
            obstacles[obstacleCount * OBSTACLE_STRIDE - 1] = siren ? 1 : 0;
        }
        writeObstacle(state.player, playerRadiusNow, state.player.vx ?? 0, state.player.vz ?? 0);
    }

    function writeObstacle(body, radius, vx, vz) {
        const at = obstacleCount * OBSTACLE_STRIDE;
        obstacles[at] = body.x;
        obstacles[at + 1] = body.z;
        obstacles[at + 2] = radius;
        obstacles[at + 3] = vx;
        obstacles[at + 4] = vz;
        obstacles[at + 5] = 0;
        obstacleCount += 1;
    }

    /** The same for police and the player: traffic never forces its way past them. */
    function lookAtObstacles(car) {
        for (let at = 0; at < obstacleCount * OBSTACLE_STRIDE; at += OBSTACLE_STRIDE) {
            const dx = obstacles[at] - car.x;
            const dz = obstacles[at + 1] - car.z;
            if (dx * dx + dz * dz >= NEAR_SQ) continue;
            const ahead = dx * car.hx + dz * car.hz;
            if (ahead <= 0 || ahead > LOOK_RANGE || Math.abs(dz * car.hx - dx * car.hz) > CORRIDOR) continue;
            const gap = ahead - car.radius - obstacles[at + 2];
            const along = gap > 0.8 ? Math.max(0, obstacles[at + 3] * car.hx + obstacles[at + 4] * car.hz) : 0;
            const limit = gap > 0.8 ? (gap - 0.8) * 1.6 + along : 0;
            if (limit < look[0]) {
                look[0] = limit;
                car.crossBlocked = false;
            }
        }
    }

    /** Cars queue in front of a roadblock across their path (HAZ-1). */
    function lookAtRoadblocks(car) {
        for (let i = 0; i < roadblocks.length; i += 1) {
            const block = roadblocks[i];
            const dx = block.x - car.x;
            const dz = block.z - car.z;
            const ahead = dx * car.hx + dz * car.hz;
            if (ahead <= 0 || ahead > LOOK_RANGE || Math.abs(dz * car.hx - dx * car.hz) > ROADBLOCK_HALF) continue;
            const gap = ahead - car.radius - 1;
            const limit = gap > 0.8 ? (gap - 0.8) * 1.6 : 0;
            if (limit < look[0]) {
                look[0] = limit;
                car.crossBlocked = false;
            }
        }
    }

    /** Whether a chasing cop with its siren on comes up from behind (same direction). */
    function sirenBehind(car) {
        for (let at = 0; at < obstacleCount * OBSTACLE_STRIDE; at += OBSTACLE_STRIDE) {
            if (obstacles[at + 5] !== 1) continue;
            const dx = obstacles[at] - car.x;
            const dz = obstacles[at + 1] - car.z;
            if (dx * dx + dz * dz > YIELD_RANGE * YIELD_RANGE) continue;
            if (dx * car.hx + dz * car.hz >= 0 || Math.abs(dz * car.hx - dx * car.hz) > YIELD_WIDTH) continue;
            if (obstacles[at + 3] * car.hx + obstacles[at + 4] * car.hz > 1) return true;
        }
        return false;
    }

    /** Moves the lane offset toward the road edge while a siren is behind, and back afterwards. */
    function stepYield(car, dt, behind) {
        car.yieldHold = behind ? YIELD_HOLD : Math.max(0, car.yieldHold - dt);
        const edge = edges[car.edge];
        const room = ROAD_CLASSES[edge.roadClass].width / 2 - edge.offset - 0.8;
        const target = car.yieldHold > 0 && car.piece === 0 && room > 0 ? (room < YIELD_MAX ? room : YIELD_MAX) : 0;
        const step = YIELD_RATE * dt;
        const missing = target - car.yield;
        if (missing !== 0) car.yield = missing > step ? car.yield + step : missing < -step ? car.yield - step : target;
    }

    /**
     * Writes the speed the car wants this step into look[0]: cruise speed, slower in turns, stopping at a junction
     * it may not enter and behind whatever is in the way (traffic, police, the player).
     */
    function planSpeed(car, index) {
        const forced = car.forceTime > 0;
        look[0] = forced ? Math.min(car.naturalSpeed, FORCE_SPEED) : car.naturalSpeed;
        car.crossBlocked = false;
        lookAtTraffic(car, index, forced);
        lookAtObstacles(car);
        lookAtRoadblocks(car);
        if (car.yieldHold > 0) look[0] = Math.min(look[0], YIELD_SPEED);

        const edge = edges[car.edge];
        const toEnd = edge.drive - car.s;
        const turning = turnDot(graph, car.edge, car.next) < 0.9;
        if (turning && (car.piece === 1 || toEnd < 8)) look[0] = Math.min(look[0], TURN_SPEED);
        if (car.piece !== 0 || toEnd >= JUNCTION_REACH || car.holdNode === edge.to) return;
        if (look[0] < 1 || !requestJunction(car, forced)) {
            look[0] = Math.min(look[0], Math.sqrt(10 * Math.max(0, toEnd)));
            if (toEnd < 1) car.crossBlocked = true;
        }
    }

    function resolveTrafficSeparation() {
        for (let i = 0; i < traffic.length; i++) {
            const a = traffic[i];
            for (let j = i + 1; j < traffic.length; j++) {
                const b = traffic[j];
                const dx = b.x - a.x;
                const dz = b.z - a.z;
                const d2 = dx * dx + dz * dz;
                const minDist = (a.radius ?? 2.1) + (b.radius ?? 2.1);
                if (d2 >= minDist * minDist || d2 < 0.0001) continue;
                // Oncoming cars in their own lanes pass side by side; the round contact radius (longer than half a
                // car width) would otherwise shove them apart.
                if (a.hx * b.hx + a.hz * b.hz < -0.7 && Math.abs(dz * a.hx - dx * a.hz) > 1.8) continue;

                const dist = Math.sqrt(d2);
                const nx = dx / dist;
                const nz = dz / dist;
                const overlap = minDist - dist;
                const massA = a.model?.mass ?? 1.0;
                const massB = b.model?.mass ?? 1.0;
                const total = massA + massB;

                a.x -= nx * overlap * (massB / total);
                a.z -= nz * overlap * (massB / total);
                b.x += nx * overlap * (massA / total);
                b.z += nz * overlap * (massA / total);

                const relVn = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz;
                if (relVn < 0) {
                    const impulse = -0.55 * relVn;
                    a.pushVx -= (impulse * nx) / massA;
                    a.pushVz -= (impulse * nz) / massA;
                    b.pushVx += (impulse * nx) / massB;
                    b.pushVz += (impulse * nz) / massB;
                    a.speed = Math.max(0, a.speed - Math.abs(relVn) * 0.35);
                    b.speed = Math.max(0, b.speed - Math.abs(relVn) * 0.35);
                }
            }
        }
    }

    const bodyContact = createBodyContact();

    /** Momentum exchange of a player <-> traffic hit (normal nx/nz from the car toward the player), with damage. */
    function bumpPlayer(car, nx, nz, trafficMass, playerMass) {
        const player = state.player;
        // Relative velocity along the normal (car.vx/vz is the full traffic velocity, lane plus push).
        const relVn = (player.vx - car.vx) * nx + (player.vz - car.vz) * nz;
        if (relVn >= 0) return;

        const restitution = 0.32;
        const impulse = (-(1 + restitution) * relVn) / (1 / playerMass + 1 / trafficMass);
        player.vx += (impulse / playerMass) * nx;
        player.vz += (impulse / playerMass) * nz;

        // Side hits spin the player through the yaw rate (T-bones can spin the car).
        const cross = Math.sin(player.rotation) * nz - Math.cos(player.rotation) * nx;
        addCollisionSpin(player, cross, impulse, playerMass);

        // Apply impulse to traffic car as push velocity
        car.pushVx -= (impulse / trafficMass) * nx;
        car.pushVz -= (impulse / trafficMass) * nz;
        car.speed *= 0.72;

        // Damage proportional to closing speed; player.damage counts the crash (BUG-COLLISION-DOUBLE).
        const impactSpeed = Math.abs(relVn);
        if (impactSpeed > 2.5) {
            const sideHit = Math.abs(cross) > 0.7 ? 1.35 : 1;
            damagePlayer(impactSpeed * TRAFFIC_DAMAGE * (trafficMass / playerMass) * sideHit, "crash");
            crashFx(impactSpeed / 14, { x: car.x, z: car.z });
            state.cameraShake = Math.min(0.85, impactSpeed * 0.045);
            spawnParticle((player.x + car.x) * 0.5, (player.z + car.z) * 0.5, "#ffb14c", 18);
            registerTrafficCrash();
        }

        player.speed = Math.sin(player.rotation) * player.vx + Math.cos(player.rotation) * player.vz;
        player.speedMag = Math.hypot(player.vx, player.vz);
    }

    /** Moves the car one step along its path; outside pushes stay as an offset that springs back into the lane. */
    function drive(car, dt, pushDecay) {
        // What moved the car from outside since the last step (separation, police, the player): along the lane it
        // counts as progress, sideways it is an offset from the lane.
        let ox = car.x - car.tx;
        let oz = car.z - car.tz;
        if (car.piece === 0) {
            const along = ox * car.hx + oz * car.hz;
            const s = Math.max(0, Math.min(edges[car.edge].drive, car.s + along));
            ox -= car.hx * (s - car.s);
            oz -= car.hz * (s - car.s);
            car.s = s;
        }

        car.pushVx *= pushDecay;
        car.pushVz *= pushDecay;
        advance(car, car.speed * dt);
        samplePath(car);
        // Right of the heading (hx, hz) is (-hz, hx).
        if (car.yield > 0) {
            car.tx -= car.hz * car.yield;
            car.tz += car.hx * car.yield;
        }

        const offset = Math.sqrt(ox * ox + oz * oz);
        if (offset > 1e-4 && Math.abs(car.pushVz * car.hx - car.pushVx * car.hz) < 0.5) {
            const keep = 1 - Math.min(offset * SPRING_RATE, SPRING_MAX) * dt / offset;
            ox *= keep;
            oz *= keep;
        }
        car.x = car.tx + ox + car.pushVx * dt;
        car.z = car.tz + oz + car.pushVz * dt;

        // Building collision: a car can be knocked into walls by the player. The speed penalty applies once per
        // contact, so a car scraping along a facade can still drive off.
        trafficPos.x = car.x;
        trafficPos.z = car.z;
        const wall = pushOutBuildings(world, trafficPos, car.radius ?? 2.1);
        if (wall) {
            car.x = trafficPos.x;
            car.z = trafficPos.z;
            if (!car.wallContact) {
                car.speed *= 0.55;
                car.pushVx *= 0.3;
                car.pushVz *= 0.3;
            }
        }
        car.wallContact = wall;

        car.vx = car.hx * car.speed + car.pushVx;
        car.vz = car.hz * car.speed + car.pushVz;
        // The body turns toward the velocity (the mesh follows in syncVisuals).
        if (car.vx * car.vx + car.vz * car.vz > 0.25) {
            car.rotation += wrapAngle(Math.atan2(car.vx, car.vz) - car.rotation) * Math.min(1, dt * 9);
        }
    }

    function update(dt) {
        const playerModel = CAR_MODELS[state.playerModelIndex];
        const playerMass = playerModel.mass ?? 1.0;
        const playerRadiusNow = state.player.radius ?? CONFIG.player.radius;
        const pushDecay = Math.max(0, 1 - dt * 5.5);
        view.invalidate();
        readObstacles(playerRadiusNow);

        for (let iCar = 0; iCar < traffic.length; iCar += 1) {
            const car = traffic[iCar];
            car.cooldown = Math.max(0, car.cooldown - dt);
            car.nearMissCooldown = Math.max(0, car.nearMissCooldown - dt);
            car.forceTime = Math.max(0, car.forceTime - dt);

            const behind = sirenBehind(car);
            if (behind || car.yieldHold > 0 || car.yield > 0) stepYield(car, dt, behind);
            planSpeed(car, iCar);
            car.speed = car.speed < look[0] ? Math.min(look[0], car.speed + dt * ACCELERATION) : Math.max(look[0], car.speed - dt * BRAKING);

            drive(car, dt, pushDecay);

            const distToPlayer = Math.sqrt(distanceSq(state.player.x, state.player.z, car.x, car.z));
            // Contact distance follows the footprint: a scooter is hit later than a bus (0.91 keeps the old feel for cars).
            const hitDist = (car.radius + playerRadiusNow) * 0.91;

            // Player <-> traffic: bodies separate every step (DRIVE-12); the cooldown only gates the impulse,
            // damage and effects. The normal points from the traffic car toward the player.
            const trafficMass = car.model?.mass ?? 1.0;
            // The call (and the boxing of its double arguments) only for cars that are close enough (PERF-2).
            const touching = distToPlayer < hitDist && resolveBodies(car, state.player, trafficMass, playerMass, hitDist, bodyContact).hit;
            if (touching && car.cooldown <= 0) {
                car.cooldown = 0.75;
                bumpPlayer(car, bodyContact.nx, bodyContact.nz, trafficMass, playerMass);
            }
            if (touching) {
                car.x += bodyContact.ax;
                car.z += bodyContact.az;
                nudgePlayer(world, state.player, bodyContact.bx, bodyContact.bz);
            }

            // Near miss: paid on leaving the zone after a clean, fast, sideways pass (TRAF-3, GP-NM1).
            if (car.visit.inside || distToPlayer < hitDist + NEAR_MISS_BAND) {
                zone.enter = hitDist + NEAR_MISS_BAND;
                zone.exit = hitDist + NEAR_MISS_EXIT;
                const closest = stepZoneVisit(car.visit, zone, state.player, car.x - state.player.x, car.z - state.player.z, car.vx, car.vz, touching);
                if (closest >= 0 && car.nearMissCooldown <= 0) {
                    car.nearMissCooldown = 2.2;
                    triggerNearMiss(zoneCloseness(closest, hitDist, zone.enter));
                }
            }

            // Standing: less than STAND_RADIUS of ground covered since the anchor. A car pinned against the player
            // jitters every step, so the step length alone would never call it stuck.
            if ((car.x - car.anchorX) ** 2 + (car.z - car.anchorZ) ** 2 > STAND_RADIUS * STAND_RADIUS) {
                car.anchorX = car.x;
                car.anchorZ = car.z;
                car.standTime = 0;
            } else if (car.speed < PULL_AWAY_SPEED) {
                // Pulling away again pauses the clock, so a car that just got a green light is not taken off.
                car.standTime += dt;
            }
            const standing = car.speed < STANDING_SPEED;
            car.blockedTime = standing && car.crossBlocked ? car.blockedTime + dt : 0;
            if (car.blockedTime >= DEADLOCK_AFTER) {
                car.blockedTime = 0;
                car.forceTime = FORCE_TIME;
            }
        }

        // Resolve all traffic-traffic overlaps after movement
        resolveTrafficSeparation();
        recycle(dt);
    }

    // ---- Spawning and recycling ----

    /** Whether a car at (x, z) is on screen (camera frustum, with a margin for its body). */
    function isOnScreen(x, z, radius) {
        return view.sees(x, z, radius);
    }

    function isFree(x, z, radius, self) {
        for (let i = 0; i < traffic.length; i += 1) {
            const other = traffic[i];
            if (other !== self && distanceSq(x, z, other.x, other.z) < (radius + other.radius + 3) ** 2) return false;
        }
        for (let i = 0; i < police.length; i += 1) {
            const agent = police[i];
            if (distanceSq(x, z, agent.x, agent.z) < (radius + (agent.radius ?? 1.8) + 3) ** 2) return false;
        }
        if (distanceSq(x, z, state.player.x, state.player.z) < (radius + 8) ** 2) return false;
        return !isSpotBlocked(x, z, radius);
    }

    /**
     * A random free lane spot in the ring around the player, or -1. `ahead` keeps to spots ahead of or beside the
     * travel direction, `hidden` to spots off screen. Busy districts accept more spots (district.traffic).
     */
    function pickSpot(ring, radius, self, { ahead, hidden }) {
        const player = state.player;
        const moving = (player.speedMag ?? 0) > 3;
        const speed = moving ? Math.hypot(player.vx, player.vz) || 1 : 1;
        const fx = moving ? player.vx / speed : Math.sin(player.rotation);
        const fz = moving ? player.vz / speed : Math.cos(player.rotation);
        let count = 0;
        for (let i = 0; i < samples.count; i += 1) {
            const dx = samples.x[i] - player.x;
            const dz = samples.z[i] - player.z;
            const d2 = dx * dx + dz * dz;
            if (d2 < ring.min * ring.min || d2 > ring.max * ring.max) continue;
            if (ahead && dx * fx + dz * fz < -0.25 * Math.sqrt(d2)) continue;
            candidates[count] = i;
            count += 1;
        }
        for (let tries = 0; tries < 24 && count > 0; tries += 1) {
            const pick = Math.floor(random() * count);
            const i = candidates[pick];
            const x = samples.x[i];
            const z = samples.z[i];
            const district = districtById(districtIdAt(x, z)) ?? DISTRICTS[0];
            if (tries < 12 && random() * MAX_TRAFFIC_WEIGHT > (district.traffic ?? 1)) continue;
            if ((hidden && isOnScreen(x, z, radius)) || !isFree(x, z, radius, self)) {
                count -= 1;
                candidates[pick] = candidates[count];
                continue;
            }
            return i;
        }
        return -1;
    }

    /** Moves stuck and far-off cars onto a lane ahead of or beside the player, out of sight; at most one per step. */
    function recycle(dt) {
        for (let i = 0; i < traffic.length; i += 1) {
            const car = traffic[i];
            car.retry = Math.max(0, car.retry - dt);
            if (car.retry > 0) continue;
            const stood = car.standTime >= RECYCLE_STAND_SECONDS - dt;
            if (!stood && distanceSq(state.player.x, state.player.z, car.x, car.z) <= RECYCLE_DISTANCE * RECYCLE_DISTANCE) continue;
            if (car.standTime < RECYCLE_JAM_SECONDS - dt && isOnScreen(car.x, car.z, car.radius)) continue;
            const spot = pickSpot(RECYCLE_RING, car.radius, car, { ahead: true, hidden: true });
            if (spot < 0) {
                car.retry = 0.5;
                continue;
            }
            car.speed = car.naturalSpeed;
            placeOnEdge(car, samples.edge[spot], samples.s[spot]);
            return;
        }
    }

    function spawn() {
        // The spot is searched with room for the longest vehicle; the model then follows the spot's district.
        let spot = pickSpot(SPAWN_RING, SPAWN_CLEARANCE, null, { ahead: false, hidden: false });
        if (spot < 0) spot = Math.floor(random() * samples.count);
        const district = districtById(districtIdAt(samples.x[spot], samples.z[spot])) ?? DISTRICTS[0];
        const model = pickCivilian(district.id);
        const radius = vehicleRadius(model);
        // Spawned as the 2-draw LOD; the runtime switches near cars to full detail before the next render.
        const mesh = createCar(model, sharedMaterials, { lod: "low" });
        scene.add(mesh);
        const naturalSpeed = (BASE_SPEEDS[district.id] ?? 5.1) + random() * 3.2;
        const car = {
            mesh, x: 0, z: 0, rotation: 0, radius, model, districtId: district.id, speed: naturalSpeed, naturalSpeed,
            vx: 0, vz: 0, pushVx: 0, pushVz: 0, edge: 0, next: 0, piece: 0, s: 0, tx: 0, tz: 0, hx: 0, hz: 1,
            cx: 0, cz: 0, turnLength: 1, holdNode: -1, standTime: 0, anchorX: 0, anchorZ: 0, blockedTime: 0, forceTime: 0, retry: 0,
            crossBlocked: false, wallContact: false, cooldown: 0, nearMissCooldown: 0, skidX: Infinity, skidZ: Infinity,
            visit: createZoneVisit(), yield: 0, yieldHold: 0,
        };
        placeOnEdge(car, samples.edge[spot], samples.s[spot]);
        traffic.push(car);
        return car;
    }

    /** Road lines inside the district's bounds that a car driving along `axis` can use. */
    function getDistrictTrafficStreets(axis, district) {
        const bounds = districtBounds(district.id);
        const lo = axis === "x" ? bounds.minZ : bounds.minX;
        const hi = axis === "x" ? bounds.maxZ : bounds.maxX;
        const options = CONFIG.map.streets.filter((street) => street >= lo && street <= hi);
        return options.length > 0 ? options : CONFIG.map.streets;
    }

    /** A coordinate along `axis` inside the district's bounds (and inside the map). */
    function getDistrictTrafficPosition(axis, district) {
        const bounds = districtBounds(district.id);
        const limit = CONFIG.map.size * 0.46;
        const lo = Math.max(-limit, axis === "x" ? bounds.minX : bounds.minZ);
        const hi = Math.min(limit, axis === "x" ? bounds.maxX : bounds.maxZ);
        return lo + random() * (hi - lo);
    }

    return {
        update,
        spawn,
        place,
        placeOnEdge,
        isOnScreen,
        graph,
        streets: getDistrictTrafficStreets,
        position: getDistrictTrafficPosition,
    };
}
