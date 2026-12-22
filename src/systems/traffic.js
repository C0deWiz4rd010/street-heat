import { CAR_MODELS, CONFIG, DISTRICTS, districtById } from "../config.js";
import { districtBounds, districtIdAt } from "../world/cityGen.js";
import { distanceSq, wrapAngle, axisYaw } from "../util/math.js";
import { pickCivilian } from "../data/vehicles.js";
import { addCollisionSpin, vehicleRadius } from "../physics/vehicle.js";
import { createCar } from "../vehicles.js";
import { pushOutBuildings } from "../world/spatial.js";
import { createBodyContact, nudgePlayer, resolveBodies } from "../world/collision.js";
import { savePose } from "../core/loop.js";

// Lane centre distance from the street centre line (Phase 4c moves the lanes onto the graph edges with an
// offset per road class).
export const TRAFFIC_LANE_OFFSET = 1.35;
// Ambient traffic spawns on the road lines within this window around the player, at least TRAFFIC_SPAWN_MIN away
// (the 640 m city would leave the player's surroundings empty otherwise; Phase 4c recycles cars as well).
export const TRAFFIC_SPAWN_RANGE = 110;
const TRAFFIC_SPAWN_MIN = 30;
const MAX_TRAFFIC_WEIGHT = Math.max(...DISTRICTS.map((district) => district.traffic ?? 1));

/**
 * Cross-axis coordinate of the right-hand lane on `street` for a car driving along `axis` in `direction`.
 * Forward (1, 0) has its right side at +z, forward (0, 1) at -x.
 */
export function laneCoordinate(axis, street, direction) {
    const offset = direction * TRAFFIC_LANE_OFFSET;
    return axis === "x" ? street + offset : street - offset;
}

/** Ambient traffic: spawning per district, street-axis driving, braking for obstacles, separation and near misses. */
export function createTrafficSystem({
    traffic,
    state,
    world,
    triggerNearMiss,
    damagePlayer,
    crashFx,
    spawnParticle,
    registerTrafficCrash,
    sharedMaterials,
    scene,
}) {
    // Scratch position for the building push-out (no object per car and step, PERF-2).
    const trafficPos = { x: 0, z: 0 };

    function resolveTrafficSeparation() {
        for (let i = 0; i < traffic.length; i++) {
            const a = traffic[i];
            for (let j = i + 1; j < traffic.length; j++) {
                const b = traffic[j];
                // Oncoming cars in their own lanes pass side by side; the round contact radius
                // (longer than half a car width) would otherwise shove them apart and brake them.
                if (a.axis === b.axis && a.direction !== b.direction && a.lane !== undefined && b.lane !== undefined && Math.abs(a.lane - b.lane) > TRAFFIC_LANE_OFFSET) continue;
                const dx = b.x - a.x;
                const dz = b.z - a.z;
                const d2 = dx * dx + dz * dz;
                const minDist = (a.radius ?? 2.1) + (b.radius ?? 2.1);
                if (d2 >= minDist * minDist || d2 < 0.0001) continue;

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

                const avx = a.axis === "x" ? a.speed * a.direction + a.pushVx : a.pushVx;
                const avz = a.axis === "z" ? a.speed * a.direction + a.pushVz : a.pushVz;
                const bvx = b.axis === "x" ? b.speed * b.direction + b.pushVx : b.pushVx;
                const bvz = b.axis === "z" ? b.speed * b.direction + b.pushVz : b.pushVz;
                const relVn = (bvx - avx) * nx + (bvz - avz) * nz;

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
    function bumpPlayer(car, nx, nz, axisVx, axisVz, trafficMass, playerMass) {
        const player = state.player;
        // Full traffic velocity (axis + push)
        const tvx = axisVx + car.pushVx;
        const tvz = axisVz + car.pushVz;
        // Relative velocity along normal
        const relVn = (player.vx - tvx) * nx + (player.vz - tvz) * nz;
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
            damagePlayer(impactSpeed * 0.48 * (trafficMass / playerMass) * sideHit, "crash");
            crashFx(impactSpeed / 14, { x: car.x, z: car.z });
            state.cameraShake = Math.min(0.85, impactSpeed * 0.045);
            spawnParticle((player.x + car.x) * 0.5, (player.z + car.z) * 0.5, "#ffb14c", 18);
            registerTrafficCrash();
        }

        player.speed = Math.sin(player.rotation) * player.vx + Math.cos(player.rotation) * player.vz;
        player.speedMag = Math.hypot(player.vx, player.vz);
    }

    function update(dt) {
        const playerModel = CAR_MODELS[state.playerModelIndex];
        const playerMass = playerModel.mass ?? 1.0;
        const playerSpeedMag = state.player.speedMag ?? Math.abs(state.player.speed);
        const pushDecay = Math.max(0, 1 - dt * 5.5);

        for (let iCar = 0; iCar < traffic.length; iCar += 1) {
            const car = traffic[iCar];
            car.cooldown = Math.max(0, car.cooldown - dt);
            car.nearMissCooldown = Math.max(0, car.nearMissCooldown - dt);

            // Recover speed toward natural cruise speed
            if (car.speed < car.naturalSpeed) {
                car.speed = Math.min(car.naturalSpeed, car.speed + dt * 2.2);
            }

            // Look-ahead braking: slow down for a car ahead in the same lane or crossing at an intersection;
            // oncoming cars (same axis, other direction) use the other lane and must not trigger a head-on standoff.
            const lookDist = 5.5 + car.speed * 0.45;
            const lookX = car.axis === "x" ? car.x + car.direction * lookDist : car.x;
            const lookZ = car.axis === "z" ? car.z + car.direction * lookDist : car.z;
            for (let iOther = 0; iOther < traffic.length; iOther += 1) {
                const other = traffic[iOther];
                if (other === car || (other.axis === car.axis && other.direction !== car.direction)) continue;
                const ldx = other.x - lookX;
                const ldz = other.z - lookZ;
                if (ldx * ldx + ldz * ldz < 9) {
                    car.speed = Math.max(0.4, car.speed - dt * 7.5);
                    break;
                }
            }

            // Decay transient push velocity
            car.pushVx *= pushDecay;
            car.pushVz *= pushDecay;

            // Axis-direction movement + any push (axisVelocity inlined: no object per car and step)
            const axisVx = car.axis === "x" ? car.speed * car.direction : 0;
            const axisVz = car.axis === "z" ? car.speed * car.direction : 0;
            car.x += (axisVx + car.pushVx) * dt;
            car.z += (axisVz + car.pushVz) * dt;

            // Building collision — traffic can be knocked into walls by player
            trafficPos.x = car.x;
            trafficPos.z = car.z;
            if (pushOutBuildings(world, trafficPos, car.radius ?? 2.1)) {
                car.x = trafficPos.x;
                car.z = trafficPos.z;
                car.speed *= 0.55;
                car.pushVx *= 0.3;
                car.pushVz *= 0.3;
            }

            // Drift back into the lane once a push has faded (collisions can shove a car sideways).
            if (car.lane !== undefined && Math.abs(car.axis === "x" ? car.pushVz : car.pushVx) < 0.5) {
                const pull = Math.min(1, dt * 1.5);
                if (car.axis === "x") car.z += (car.lane - car.z) * pull;
                else car.x += (car.lane - car.x) * pull;
            }

            // Map wrap: re-enter on the other side in the same lane.
            const edge = CONFIG.map.size / 2 + 6;
            if (car.x > edge || car.x < -edge || car.z > edge || car.z < -edge) {
                if (car.x > edge) car.x = -edge;
                else if (car.x < -edge) car.x = edge;
                if (car.z > edge) car.z = -edge;
                else if (car.z < -edge) car.z = edge;
                if (car.lane !== undefined) {
                    if (car.axis === "x") car.z = car.lane;
                    else car.x = car.lane;
                }
                // Recycled on the far side: no lerp across the map.
                savePose(car);
            }

            // Smoothly turn toward the actual velocity direction when pushed (the mesh follows in syncVisuals).
            const totalVx = axisVx + car.pushVx;
            const totalVz = axisVz + car.pushVz;
            const totalSpeed = Math.sqrt(totalVx * totalVx + totalVz * totalVz);
            if (totalSpeed > 0.5) {
                const targetAngle = Math.atan2(totalVx, totalVz);
                car.rotation += wrapAngle(targetAngle - car.rotation) * Math.min(1, dt * 6.5);
            }

            const distToPlayer = Math.sqrt(distanceSq(state.player.x, state.player.z, car.x, car.z));
            // Contact distance follows the footprint: a scooter is hit later than a bus (0.91 keeps the old feel for cars).
            const hitDist = (car.radius + (state.player.radius ?? CONFIG.player.radius)) * 0.91;

            // Near-miss
            if (distToPlayer > hitDist && distToPlayer < hitDist + 2.8 && playerSpeedMag > 8) {
                if (car.nearMissCooldown <= 0) {
                    car.nearMissCooldown = 2.2;
                    triggerNearMiss();
                }
            }

            // Player <-> traffic: bodies separate every step (DRIVE-12); the cooldown only gates the impulse,
            // damage and effects. The normal points from the traffic car toward the player.
            const trafficMass = car.model?.mass ?? 1.0;
            const contact = resolveBodies(car, state.player, trafficMass, playerMass, hitDist, bodyContact);
            if (contact.hit && car.cooldown <= 0) {
                car.cooldown = 0.75;
                bumpPlayer(car, contact.nx, contact.nz, axisVx, axisVz, trafficMass, playerMass);
            }
            if (contact.hit) {
                car.x += contact.ax;
                car.z += contact.az;
                nudgePlayer(world, state.player, contact.bx, contact.bz);
            }
        }

        // Resolve all traffic-traffic overlaps after movement
        resolveTrafficSeparation();
    }

    function spawn() {
        const axis = Math.random() < 0.5 ? "x" : "z";
        const direction = Math.random() < 0.5 ? -1 : 1;
        const { street, pos, district } = pickSpawnSpot(axis);
        const model = pickCivilian(district.id);
        // Spawned as the 2-draw LOD; the runtime switches near cars to full detail before the next render.
        const mesh = createCar(model, sharedMaterials, { lod: "low" });
        // Right-hand traffic: each direction keeps its own lane (TRAF-1).
        const lane = laneCoordinate(axis, street, direction);
        const x = axis === "x" ? pos : lane;
        const z = axis === "z" ? pos : lane;
        mesh.position.set(x, 0.35, z);
        mesh.rotation.y = axisYaw(axis, direction);
        scene.add(mesh);
        const baseSpeed = district.id === "hillside" ? 3.1 : district.id === "docks" ? 3.8 : district.id === "foundry" ? 4.2 : district.id === "oldtown" ? 3.6 : 5.1;
        const naturalSpeed = baseSpeed + Math.random() * 3.2;
        const carRadius = vehicleRadius(model);
        const car = { mesh, x, z, rotation: mesh.rotation.y, axis, direction, lane, speed: naturalSpeed, naturalSpeed, pushVx: 0, pushVz: 0, radius: carRadius, model, cooldown: 0, nearMissCooldown: 0, districtId: district.id, skidX: Infinity, skidZ: Infinity };
        savePose(car);
        traffic.push(car);
        return car;
    }

    /**
     * A spot on a road line near the player: a line within TRAFFIC_SPAWN_RANGE across, a point within it along,
     * not closer than TRAFFIC_SPAWN_MIN. Busy districts accept more spots (district.traffic).
     */
    function pickSpawnSpot(axis) {
        const px = state.player.x;
        const pz = state.player.z;
        const across = axis === "x" ? pz : px;
        const alongCenter = axis === "x" ? px : pz;
        const lines = CONFIG.map.streets;
        const limit = CONFIG.map.size * 0.46;
        let spot = null;
        for (let tries = 0; tries < 8; tries += 1) {
            const near = lines.filter((line) => Math.abs(line - across) <= TRAFFIC_SPAWN_RANGE);
            const options = near.length ? near : lines;
            const street = options[Math.floor(Math.random() * options.length)];
            const pos = Math.max(-limit, Math.min(limit, alongCenter + (Math.random() * 2 - 1) * TRAFFIC_SPAWN_RANGE));
            const x = axis === "x" ? pos : street;
            const z = axis === "z" ? pos : street;
            const district = districtById(districtIdAt(x, z)) ?? DISTRICTS[0];
            spot = { street, pos, district };
            if (Math.hypot(x - px, z - pz) < TRAFFIC_SPAWN_MIN) continue;
            if (Math.random() * MAX_TRAFFIC_WEIGHT <= (district.traffic ?? 1)) break;
        }
        return spot;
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
        return lo + Math.random() * (hi - lo);
    }

    return { update, spawn, streets: getDistrictTrafficStreets, position: getDistrictTrafficPosition };
}
