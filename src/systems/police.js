import { CAR_MODELS, CONFIG, POLICE_UNITS } from "../config.js";
import { seesTarget } from "../ai/police.js";
import { PLAYER_CONTACT_SHARE } from "../game/run.js";
import { assignRoles, pickSirenTargets, predictSearch, rearQuarterSide } from "../ai/policeRoles.js";
import { createPoliceDriver } from "./policeDrive.js";
import { createPolicePool } from "./policePool.js";
import { createPoliceSpawner } from "./policeSpawn.js";
import { createViewFrustum } from "../util/frustum.js";
import { clamp, distanceSq } from "../util/math.js";
import { CLOSE_CALL, stepHeatDecay, stepZoneVisit, zoneCloseness } from "../scoring.js";
import { policeModelFor } from "../data/vehicles.js";
import { addCollisionSpin, addPitSpin, vehicleRadius } from "../physics/vehicle.js";
import { coverAt, pushOutBuildings } from "../world/spatial.js";
import { createBodyContact, nudgePlayer, resolveBodies } from "../world/collision.js";
import { random } from "../core/rng.js";

/**
 * Closing speed of a cop on the player (m/s, positive = getting closer): the radial relative velocity, so it is
 * smooth per step and does not jump when another unit becomes the nearest (AUDIO-R8, AUD-3).
 */
export function radialClosing(player, agent) {
    const dx = player.x - agent.x;
    const dz = player.z - agent.z;
    const d = Math.hypot(dx, dz);
    if (d < 1e-6) return 0;
    const agentVx = Math.sin(agent.rotation) * agent.speed;
    const agentVz = Math.cos(agent.rotation) * agent.speed;
    return -(((player.vx ?? 0) - agentVx) * dx + ((player.vz ?? 0) - agentVz) * dz) / d;
}

// Cops touch each other at this share of their radii and traffic at this share of their own radius.
const COP_CONTACT_SHARE = 0.95;
const TRAFFIC_CONTACT_SHARE = 0.9;
// A leaving cop this close to its leave node picks the next one.
const LEAVE_REACHED = 8;

/**
 * Police: roles, street-graph pursuit, line of sight, spawning and leaving, collisions with the player, each
 * other and traffic. `view` is the gameplay camera's frustum (util/frustum.js).
 */
export function createPoliceSystem({
    police,
    state,
    distanceTo,
    getHeatTier,
    world,
    refreshProgress,
    addScore,
    roadGraph,
    getDistrictAt,
    spawnRoadblock,
    traffic,
    spawnPopup,
    damagePlayer,
    crashFx,
    spawnParticle,
    addCash,
    notify,
    isInEscapeCover,
    updateWanted,
    reportRam = () => {},
    isHiding = () => false,
    sharedMaterials,
    scene,
    camera,
    view = createViewFrustum(camera),
    isSpotBlocked = () => false,
    stylePass,
}) {
    const pool = createPolicePool({ scene, sharedMaterials });
    const spawner = createPoliceSpawner({ world, roadGraph, view, isBlocked: isSpawnBlocked });
    // Spawn queue: seconds until the next cop may appear, pressure wave motorcycles still to come, sim clock.
    let spawnTimer = 0;
    let pendingWave = 0;
    let clock = 0;
    // The cops that collide with each other (at most maxCount, so at most 120 pairs).
    const bodies = new Array(CONFIG.police.maxCount).fill(null);
    const bodyContact = createBodyContact();
    let nextPoliceId = 0;
    const fan = { x: 0, z: 0, radius: 0 };
    // Scratch objects reused every step (PERF-R6, PERF-2): the settle target, the retired list, the siren
    // targets and the offset to the nearest of them (state.nearestPoliceOffset points at it while one exists).
    const next = { x: 0, z: 0 };
    const retiredAgents = [];
    const nearestOffset = { x: 0, z: 0 };
    const sirenTargets = [];
    const driver = createPoliceDriver({ police, state, world, roadGraph, getDistrictAt });

    /** Cops that are not driving off (counted with a loop, no filtered array). */
    function countActive() {
        let active = 0;
        for (let i = 0; i < police.length; i += 1) if (!police[i].leaving) active += 1;
        return active;
    }

    /** Cops outside the view and furthest away are the ones that leave; they drive off instead of vanishing. */
    function retireExcessPolice(targetPolice) {
        let active = countActive();
        while (active > targetPolice) {
            let pick = null;
            let pickScore = -Infinity;
            for (let iAgent = 0; iAgent < police.length; iAgent += 1) {
                const agent = police[iAgent];
                if (agent.leaving) continue;
                const score = distanceTo(agent.x, agent.z) + (agent.los ? 0 : 60);
                if (score > pickScore) {
                    pickScore = score;
                    pick = agent;
                }
            }
            if (!pick) break;
            pick.leaving = true;
            active -= 1;
        }
    }

    /** At most one spawn per spawnInterval; without a valid spot it tries again next step. */
    function stepSpawnQueue(dt, targetPolice) {
        spawnTimer = Math.max(0, spawnTimer - dt);
        if (spawnTimer > 1e-9 || countActive() >= targetPolice) return;
        if (!spawnPolice(pendingWave > 0 ? "motorcycle" : null)) {
            // No fair spot right now: retry shortly instead of building a unit model every step.
            spawnTimer = CONFIG.police.spawnRetry;
            return;
        }
        if (pendingWave > 0) pendingWave -= 1;
        spawnTimer = CONFIG.police.spawnInterval;
    }

    /** Pressure wave units expire after bonusSeconds; a cleared heat ends them at once. */
    function stepBonusUnits(dt) {
        const wanted = state.wanted;
        wanted.bonusTimer = Math.max(0, wanted.bonusTimer - dt);
        if (wanted.bonusTimer > 0 && wanted.level > 0) return;
        wanted.bonusUnits = 0;
        wanted.bonusTimer = 0;
        pendingWave = 0;
    }

    function startPressureWave() {
        if (state.wanted.bonusUnits >= CONFIG.police.maxBonusUnits) return;
        state.wanted.bonusUnits += 1;
        state.wanted.bonusTimer = CONFIG.police.bonusSeconds;
        pendingWave += 1;
    }

    function update(dt) {
        clock += dt;
        if (state.wanted.level <= 0) state.wanted.lastSeen.t = -1;
        if (!state.spawnsFrozen) stepBonusUnits(dt);
        const heatTier = getHeatTier();
        const visibilityFactor = getPoliceVisibilityFactor();
        retiredAgents.length = 0;
        state.wanted.emp = Math.max(0, state.wanted.emp - dt);
        state.wanted.intel = Math.max(0, state.wanted.intel - dt);
        // Heat 0 keeps a few patrol cars on the streets; they join the chase when heat rises.
        const units = state.wanted.level > 0 ? heatTier.police + state.wanted.bonusUnits : CONFIG.police.patrolUnits;
        const targetPolice = clamp(units, 0, CONFIG.police.maxCount);
        // Frozen spawns (bench/steady-state tests): the cop count stays as it is.
        if (!state.spawnsFrozen) {
            stepSpawnQueue(dt, targetPolice);
            retireExcessPolice(targetPolice);
        }

        const player = state.player;
        const playerVx = player.vx ?? 0;
        const playerVz = player.vz ?? 0;
        const playerSpeed = Math.hypot(playerVx, playerVz);
        const dirX = playerSpeed > 0.5 ? playerVx / playerSpeed : Math.sin(player.rotation);
        const dirZ = playerSpeed > 0.5 ? playerVz / playerSpeed : Math.cos(player.rotation);

        // Roles from where the cops are, renewed about every 2 s and whenever a cop has none yet.
        state.policeAssignmentTimer -= dt;
        let unassigned = false;
        for (let i = 0; i < police.length; i += 1) if (!police[i].leaving && !police[i].role) unassigned = true;
        if (state.policeAssignmentTimer <= 0 || unassigned) {
            assignRoles(police, player, dirX, dirZ, state.wanted.level);
            state.policeAssignmentTimer = 2;
        }

        let near = false;
        // Under a garage roof (cover zone) only a cop in front of the open side sees the player.
        const playerCover = coverAt(world, player.x, player.z);
        const sight = CONFIG.police.searchDistance * visibilityFactor;
        for (let iAgent = 0; iAgent < police.length; iAgent += 1) {
            const agent = police[iAgent];
            agent.cooldown = Math.max(0, agent.cooldown - dt);
            agent.closeCooldown = Math.max(0, agent.closeCooldown - dt);
            agent.deployCooldown = Math.max(0, agent.deployCooldown - dt);
            agent.blindTimer = Math.max(0, agent.blindTimer - dt);
            const dx = player.x - agent.x;
            const dz = player.z - agent.z;
            const dist = Math.sqrt(dx * dx + dz * dz);
            agent.losTimer -= dt;
            if (agent.losTimer <= 0) {
                agent.los = dist < CONFIG.police.searchDistance * 1.45 && seesTarget(world, agent.x, agent.z, player.x, player.z, playerCover);
                agent.losTimer = 0.2 + random() * 0.1;
            }
            const unit = POLICE_UNITS[agent.unitType] ?? POLICE_UNITS.patrol;
            if (agent.stunned > 0) {
                // Dead in the water (EMP): no sight, no driving; still a solid body.
                agent.stunned = Math.max(0, agent.stunned - dt);
                agent.speed = 0;
                agent.los = false;
                agent.losTimer = 0;
                collidePlayer(agent, unit);
                continue;
            }
            // Cops only pursue what they can see; hiding behind buildings works.
            const sees = !agent.leaving && state.wanted.level > 0 && agent.blindTimer <= 0 && agent.los && dist < sight;
            if (dist < 34 * visibilityFactor && sees) near = true;
            if (agent.leaving) {
                agent.state = "leave";
            } else if (state.wanted.level <= 0) {
                // Back on patrol: the lane is picked again from where the chase ended.
                if (agent.state !== "patrol") agent.laneEdge = -1;
                agent.state = "patrol";
            } else if (sees) {
                const seen = state.wanted.lastSeen;
                seen.x = player.x;
                seen.z = player.z;
                seen.vx = playerVx;
                seen.vz = playerVz;
                seen.t = clock;
                agent.state = "chase";
                agent.searchNode = -1;
                if (!agent.revealed) {
                    agent.revealed = true;
                    agent.mesh.userData.parts?.reveal?.();
                    notify("Zivilstreife enttarnt!", { duration: 1.6, key: "unmasked" });
                }
                agent.lastX = player.x;
                agent.lastZ = player.z;
            } else if (agent.state !== "search") {
                agent.state = "search";
                agent.searchNode = -1;
            }

            if (agent.leaving) updateLeaving(agent, dt);
            // The mesh follows in syncVisuals (interpolated between steps).
            driver.drive(agent, dt, dirX, dirZ, dist, clock);

            // A van ahead of the player sets a barrier on his line (30 m ahead, game/roadblocks.js).
            if (agent.unitType === "van" && agent.role === "block-ahead" && agent.state === "chase" && dist < 34
                && (agent.x - player.x) * dirX + (agent.z - player.z) * dirZ > 0
                && state.roadblockCooldown <= 0 && agent.deployCooldown <= 0) {
                spawnRoadblock({ sourceAgent: agent, tactical: true });
                agent.deployCooldown = 10;
            }

            const touched = collidePlayer(agent, unit);
            stepCloseCall(agent, touched);
        }

        separateCops();
        collideTraffic();
        settleBumped();

        // Frozen spawns (bench/steady-state tests) also freeze removals: leaving cops keep driving and knocked-out
        // motorcycles stay, so the cop count is fixed for the measurement.
        if (!state.spawnsFrozen) {
            for (let i = 0; i < retiredAgents.length; i += 1) {
                const agent = retiredAgents[i];
                const agentIndex = police.indexOf(agent);
                if (agentIndex >= 0) remove(agentIndex);
            }
        }

        if (state.wanted.level > 0 && !near) {
            // Phase 5.4: decay delay scales with heat level
            // Hiding in the safehouse doubles the pace, an EMP halves it for a while.
            const hiding = isHiding();
            // Progress made in a hideout is not natural decay: it ends a running clean escape.
            if (hiding && state.cleanEscape) state.cleanEscape.active = false;
            const rate = (hiding ? CONFIG.police.hideoutDecayRate : 1) * (state.wanted.emp > 0 ? CONFIG.police.empDecayRate : 1);
            const decayStep = stepHeatDecay({
                decay: state.wanted.decay,
                dt: dt * rate,
                level: state.wanted.level,
                covered: isInEscapeCover(state.player.x, state.player.z),
                baseDelay: CONFIG.police.decayDelay,
            });
            state.wanted.decay = decayStep.decay;
            // Mini-pursuit wave during decay at heat >= 3
            state.miniPursuitTimer = (state.miniPursuitTimer ?? 0) + dt;
            if (!state.spawnsFrozen && state.wanted.level >= 3 && state.miniPursuitTimer > 5 && random() < 0.1) {
                state.miniPursuitTimer = 0;
                startPressureWave();
            }
            if (decayStep.drop) updateWanted(state.wanted.level - 1, hiding ? "safehouse" : "decay");
        } else {
            state.wanted.decay = 0;
            state.miniPursuitTimer = 0;
        }

        state.wanted.status = state.wanted.level <= 0 ? "CLEAR" : near ? "CHASE" : "SEARCH";

        // Siren and Doppler follow the nearest audible cop (no unrevealed or leaving units, AUD-M1).
        const nearestAgent = pickSirenTargets(police, state.player, sirenTargets) > 0 ? sirenTargets[0] : null;
        state.nearestPoliceDistance = nearestAgent ? distanceTo(nearestAgent.x, nearestAgent.z) : Infinity;
        if (nearestAgent) {
            nearestOffset.x = nearestAgent.x - state.player.x;
            nearestOffset.z = nearestAgent.z - state.player.z;
        }
        state.nearestPoliceOffset = nearestAgent ? nearestOffset : null;
        state.nearestPoliceClosing = nearestAgent ? radialClosing(state.player, nearestAgent) : 0;
        state.nearestPoliceId = nearestAgent ? nearestAgent.id : null;
    }

    /**
     * Close call (SCORE-1): paid when the player leaves a cop's zone again without having touched it, after a fast,
     * sideways pass. A cop coming from behind (tailing) or driving off never pays.
     */
    function stepCloseCall(agent, touched) {
        const player = state.player;
        const dx = agent.x - player.x;
        const dz = agent.z - player.z;
        const distSq = dx * dx + dz * dz;
        const visit = agent.visit;
        if (!visit.inside && distSq >= CLOSE_CALL.enter * CLOSE_CALL.enter) return;
        const vx = Math.sin(agent.rotation) * agent.speed;
        const vz = Math.cos(agent.rotation) * agent.speed;
        const closest = stepZoneVisit(visit, CLOSE_CALL, player, dx, dz, vx, vz, touched || agent.leaving);
        if (closest < 0 || agent.leaving || agent.revealed === false || state.wanted.level <= 0 || agent.closeCooldown > 0) return;
        agent.closeCooldown = 2.5;
        const contactDist = (agent.radius + (player.radius ?? CONFIG.player.radius)) * PLAYER_CONTACT_SHARE;
        const closeness = zoneCloseness(closest, contactDist, CLOSE_CALL.enter);
        state.stats.closeCalls += 1;
        state.lifetime.closeCalls += 1;
        if (state.wanted.level >= 3) state.stats.highHeatCloseCalls += 1;
        refreshProgress();
        addScore(Math.round((45 + state.wanted.level * 12) * (0.5 + closeness)), false, "nearMiss");
        stylePass(closeness);
    }

    /**
     * Player <-> cop: the bodies separate every step (DRIVE-12, POL-1). Impulse, damage and effects need the two
     * to be closing in, are gated by the cooldown and never come from a leaving cop (POL-R2).
     */
    function collidePlayer(agent, unit) {
        const player = state.player;
        const playerModel = CAR_MODELS[state.playerModelIndex];
        const playerMass = playerModel.mass ?? 1.0;
        const contactDist = (agent.radius + (player.radius ?? CONFIG.player.radius)) * PLAYER_CONTACT_SHARE;
        // Most cops are nowhere near: decided here, without passing doubles into a call (PERF-2).
        const gapX = player.x - agent.x;
        const gapZ = player.z - agent.z;
        if (gapX * gapX + gapZ * gapZ >= contactDist * contactDist) return false;
        const contact = resolveBodies(agent, player, unit.mass, playerMass, contactDist, bodyContact);
        if (!contact.hit) return false;
        agent.x += contact.ax;
        agent.z += contact.az;
        agent.bumped = true;
        nudgePlayer(world, player, contact.bx, contact.bz);
        if (agent.leaving || agent.cooldown > 0 || agent.stunned > 0) return true;

        // The normal points from the cop toward the player; negative relVn means they are closing in.
        const cnx = contact.nx;
        const cnz = contact.nz;
        const policeVx = Math.sin(agent.rotation) * agent.speed;
        const policeVz = Math.cos(agent.rotation) * agent.speed;
        const relVn = (player.vx - policeVx) * cnx + (player.vz - policeVz) * cnz;
        if (relVn >= 0) return true;

        agent.cooldown = 0.9;
        // Ramming is the player's doing: fast into the cop, more than twice as fast as the cop came at him.
        const playerInto = -(player.vx * cnx + player.vz * cnz);
        if (playerInto > CONFIG.police.ramSpeed && playerInto > 2 * (policeVx * cnx + policeVz * cnz)) reportRam();
        const playerSpeedMag = player.speedMag ?? Math.abs(player.speed);
        const copSpeed = agent.speed;
        const agentMass = unit.mass;
        const restitution = 0.28;
        const impulse = -(1 + restitution) * relVn / (1 / playerMass + 1 / agentMass);
        player.vx += (impulse / playerMass) * cnx;
        player.vz += (impulse / playerMass) * cnz;
        agent.speed *= unit.hitSpeedFactor;

        // Phase 3.2: police-side collision yaw-kicks player
        const cross = Math.sin(player.rotation) * cnz - Math.cos(player.rotation) * cnx;
        addCollisionSpin(player, cross, impulse, playerMass, 1.1);

        // PIT manoeuvre: only a hit on the rear quarter at speed spins the player out (POL-R1).
        const side = agent.role === "pit" ? rearQuarterSide(player, agent.x, agent.z) : 0;
        if (side !== 0 && copSpeed > 6 && playerSpeedMag > 6 && copSpeed > playerSpeedMag - 2) {
            addPitSpin(player, side);
            spawnPopup("PIT-Manöver!", "bounty");
        }

        const impactSpeed = -relVn;
        // Raw hit; armor is applied once, in player.damage (BAL-ARMOR-1).
        const crashDamage = impactSpeed * unit.damageFactor * (agentMass / playerMass) * 0.5 * CONFIG.police.contactDamageByHeat[state.wanted.level];
        if (crashDamage > 0.5) {
            damagePlayer(crashDamage, "crash");
            crashFx(impactSpeed / 14, { x: agent.x, z: agent.z });
            state.cameraShake = Math.min(0.9, impactSpeed * 0.05);
            spawnParticle((player.x + agent.x) * 0.5, (player.z + agent.z) * 0.5, "#ff5a4c", 20);
        }

        player.speed = Math.sin(player.rotation) * player.vx + Math.cos(player.rotation) * player.vz;
        player.speedMag = Math.sqrt(player.vx ** 2 + player.vz ** 2);

        // Phase 3.2 + 6.2: only heavier cars can knock out motorcycles at higher speed; reward player
        if (agent.unitType === "motorcycle" && playerSpeedMag > 10 && playerMass >= 1.2 && state.wanted.level >= 2) {
            retiredAgents.push(agent);
            const bounty = 30 + state.wanted.level * 15;
            const paid = addCash(bounty);
            addScore(80 + state.wanted.level * 25);
            spawnPopup(`BOUNTY +$${paid}`, "bounty");
            notify(`Motorrad-Einheit ausgeschaltet. Kopfgeld +$${paid}.`, { duration: 1.6, key: "bounty" });
        } else if (agent.unitType === "motorcycle" && playerSpeedMag > 14) {
            retiredAgents.push(agent);
            notify("Motorrad-Einheit ausgeschaltet.", { duration: 1.2, key: "bounty" });
        }
        return true;
    }

    /** A retired cop drives to a road node away from the player and is removed once it stayed off screen. */
    function updateLeaving(agent, dt) {
        const node = agent.leaveNode;
        if (!node || distanceSq(agent.x, agent.z, node.x, node.z) < LEAVE_REACHED * LEAVE_REACHED) {
            agent.leaveNode = spawner.leaveNode(agent, state.player);
        }
        agent.hiddenTimer = view.sees(agent.x, agent.z, agent.radius) ? 0 : agent.hiddenTimer + dt;
        if (agent.hiddenTimer >= CONFIG.police.despawnAfter) retiredAgents.push(agent);
    }

    /** Cop <-> cop by mass (POL-1, SIM-R12): chasing cops first, leaving ones fill the free slots. */
    function separateCops() {
        let count = 0;
        for (let pass = 0; pass < 2; pass += 1) {
            const leaving = pass === 1;
            for (let i = 0; i < police.length && count < bodies.length; i += 1) {
                if (Boolean(police[i].leaving) === leaving) bodies[count++] = police[i];
            }
        }
        for (let i = 0; i < count; i += 1) {
            const a = bodies[i];
            const massA = (POLICE_UNITS[a.unitType] ?? POLICE_UNITS.patrol).mass;
            for (let j = i + 1; j < count; j += 1) {
                const b = bodies[j];
                const minDist = (a.radius + b.radius) * COP_CONTACT_SHARE;
                const gapX = b.x - a.x;
                const gapZ = b.z - a.z;
                if (gapX * gapX + gapZ * gapZ >= minDist * minDist) continue;
                const massB = (POLICE_UNITS[b.unitType] ?? POLICE_UNITS.patrol).mass;
                const contact = resolveBodies(a, b, massA, massB, minDist, bodyContact);
                if (!contact.hit) continue;
                a.x += contact.ax;
                a.z += contact.az;
                b.x += contact.bx;
                b.z += contact.bz;
                a.bumped = true;
                b.bumped = true;
            }
        }
    }

    /** Cop <-> traffic in both directions by mass: the car is shoved aside, the cop loses speed. */
    function collideTraffic() {
        for (let iAgent = 0; iAgent < police.length; iAgent += 1) {
            const agent = police[iAgent];
            const copMass = (POLICE_UNITS[agent.unitType] ?? POLICE_UNITS.patrol).mass;
            for (let iCar = 0; iCar < traffic.length; iCar += 1) {
                const car = traffic[iCar];
                const carMass = car.model?.mass ?? 1;
                const minDist = (car.radius ?? 2.1) + agent.radius * TRAFFIC_CONTACT_SHARE;
                const gapX = car.x - agent.x;
                const gapZ = car.z - agent.z;
                if (gapX * gapX + gapZ * gapZ >= minDist * minDist) continue;
                const contact = resolveBodies(agent, car, copMass, carMass, minDist, bodyContact);
                if (!contact.hit) continue;
                agent.x += contact.ax;
                agent.z += contact.az;
                car.x += contact.bx;
                car.z += contact.bz;
                agent.bumped = true;
                const carShare = carMass / (copMass + carMass);
                const push = Math.min(contact.overlap * 3.8, 7) * 2 * (1 - carShare);
                car.pushVx += contact.nx * push;
                car.pushVz += contact.nz * push;
                const closing = (Math.sin(agent.rotation) * agent.speed - (car.vx ?? 0)) * contact.nx
                    + (Math.cos(agent.rotation) * agent.speed - (car.vz ?? 0)) * contact.nz;
                if (closing > 0 && agent.speed > 0) agent.speed = Math.max(0, agent.speed - closing * carShare * 0.5);
            }
        }
    }

    /** Cops moved by another body are pushed back out of the buildings and kept on the map. */
    function settleBumped() {
        const half = CONFIG.map.size / 2;
        for (let i = 0; i < police.length; i += 1) {
            const agent = police[i];
            if (!agent.bumped) continue;
            agent.bumped = false;
            next.x = agent.x;
            next.z = agent.z;
            pushOutBuildings(world, next, Math.max(1, agent.radius * 0.9));
            agent.x = clamp(next.x, -half, half);
            agent.z = clamp(next.z, -half, half);
        }
    }

    /** Cars and props a new cop must not appear inside. */
    function isSpawnBlocked(x, z, radius) {
        for (let i = 0; i < police.length; i += 1) {
            const agent = police[i];
            if (distanceSq(x, z, agent.x, agent.z) < (radius + agent.radius + 1) ** 2) return true;
        }
        for (let i = 0; i < traffic.length; i += 1) {
            const car = traffic[i];
            if (distanceSq(x, z, car.x, car.z) < (radius + (car.radius ?? 2.1)) ** 2) return true;
        }
        return isSpotBlocked(x, z, radius);
    }

    /**
     * One new cop off screen (POL-2), heading along the road toward where the player was last seen (the player's
     * position only while nobody has seen them). Returns it, or null when no spot is valid right now.
     */
    function spawnPolice(forcedUnitType = null) {
        const unitType = forcedUnitType ?? pickPoliceUnitType();
        const model = createPoliceUnitModel(unitType);
        const spot = spawner.pickSpot(state.player, vehicleRadius(model));
        if (!spot) return null;
        const seen = state.wanted.lastSeen;
        const goal = seen.t >= 0 ? seen : state.player;
        nextPoliceId += 1;
        const agent = pool.acquire(model, {
            id: `cop-${nextPoliceId}`,
            x: spot.x,
            z: spot.z,
            rotation: spawner.roadHeading(spot, goal.x, goal.z),
            lastX: goal.x,
            lastZ: goal.z,
        });
        police.push(agent);
        return agent;
    }

    /** Takes the cop at `index` off the street and back into the car pool. */
    function remove(index) {
        pool.release(police[index]);
        police.splice(index, 1);
    }

    /** EMP: every cop within `radius` of (x, z) stands dead for CONFIG.police.stunSeconds; returns how many. */
    function stun(x, z, radius) {
        let stunned = 0;
        for (let i = 0; i < police.length; i += 1) {
            const agent = police[i];
            if (distanceSq(x, z, agent.x, agent.z) >= radius * radius) continue;
            agent.stunned = CONFIG.police.stunSeconds;
            agent.speed = 0;
            agent.state = "search";
            agent.searchNode = -1;
            stunned += 1;
        }
        return stunned;
    }

    /** Tests and measurements: takes every cop within `radius` of (x, z); returns how many. */
    function disable(x, z, radius) {
        let disabled = 0;
        for (let i = police.length - 1; i >= 0; i -= 1) {
            if (distanceSq(x, z, police[i].x, police[i].z) >= radius * radius) continue;
            remove(i);
            disabled += 1;
        }
        return disabled;
    }

    /** Run reset: every cop back into the pool, spawn queue, wave units and the last sighting cleared. */
    function reset() {
        for (let i = police.length - 1; i >= 0; i -= 1) remove(i);
        bodies.fill(null);
        spawnTimer = 0;
        pendingWave = 0;
        clock = 0;
        state.wanted.bonusUnits = 0;
        state.wanted.bonusTimer = 0;
        state.wanted.lastSeen.t = -1;
    }

    function pickPoliceUnitType() {
        const heat = state.wanted.level;
        // Heat 0 patrols are always marked cars.
        if (heat <= 0) return "patrol";
        const roll = random();
        if (heat >= 4 && roll < 0.24) return "van";
        if (heat >= 3 && roll < 0.52) return "suv";
        if (heat >= 2 && roll < 0.78) return "motorcycle";
        // Early on, some patrols are unmarked: dark cars with hidden lights that reveal themselves in a chase.
        return heat <= 3 && random() < 0.3 ? "unmarked" : "patrol";
    }

    function createPoliceUnitModel(unitType) {
        return policeModelFor(unitType, state.wanted.level);
    }

    function getPoliceVisibilityFactor() {
        let factor = 1;
        // Permanent night (Phase 3): phase is always "night", so the night value always applies (a balance change vs. the old day/night mean; Phase 6b retunes it).
        if (state.time.phase === "night") factor += 0.14;
        if (state.weather.mode === "fog") factor -= 0.34;
        if (state.weather.mode === "storm") factor -= 0.16;
        if (isInEscapeCover(state.player.x, state.player.z)) factor -= 0.16;
        if (state.helicopter.active && state.helicopter.detected) factor += 0.22;
        return clamp(factor, 0.55, 1.45) * (CAR_MODELS[state.playerModelIndex]?.perks?.policeSight ?? 1);
    }

    /** A broken fence: the cops around it are blind for a moment (POL-8). */
    function scramble(x, z, radius = 24) {
        const radiusSq = radius * radius;
        for (let i = 0; i < police.length; i += 1) {
            const agent = police[i];
            if (distanceSq(x, z, agent.x, agent.z) >= radiusSq) continue;
            agent.blindTimer = CONFIG.police.blindSeconds;
            if (agent.state === "chase") agent.state = "search";
            agent.searchNode = -1;
            agent.speed *= 0.78;
        }
    }

    /** A sighting from the air (helicopter): the ground units converge on it like on their own. */
    function report(target) {
        const seen = state.wanted.lastSeen;
        seen.x = target.x;
        seen.z = target.z;
        seen.vx = target.vx ?? 0;
        seen.vz = target.vz ?? 0;
        seen.t = clock;
    }

    /** Radius (m) of the search fan around the last sighting, 0 before anyone has seen the player (minimap). */
    function searchRadius() {
        const seen = state.wanted.lastSeen;
        return seen.t < 0 ? 0 : predictSearch(seen, clock, fan).radius;
    }

    return { update, searchRadius, scramble, reset, stun, disable, report, spawn: spawnPolice, prewarm: pool.prewarm };
}
