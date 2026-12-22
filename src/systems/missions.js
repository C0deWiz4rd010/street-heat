import {
    BOSS_JOBS, BREACH_CHECKPOINT, BREACH_SPEED, GETAWAY_LOSE_SECONDS, GETAWAY_UNSPOTTED_SECONDS, HANDIN_SPEED, HEIST_CRACK_SECONDS,
    DISTRICT_JOB_TEXT, JOBS, JOB_CASH_FACTOR, JOB_CHAIN_LENGTH, JOB_DISTRICT_ORDER, JOB_MODIFIERS, QUICK_FINISH_SHARE, findJob, jobChainCash,
    jobCash, jobMinimumHeat, jobPay, jobReward, jobSlot, jobTimer, resolveJob, startDistrictFor,
} from "../data/jobs.js";
import { CAR_MODELS, CONFIG, DISTRICTS, REPUTATION_GAINS, districtById } from "../config.js";
import { districtBounds } from "../world/cityGen.js";
import { anchorsOfKind } from "../world/anchors.js";
import { axisYaw, clamp, distanceSq } from "../util/math.js";
import { createCar } from "../vehicles.js";
import { savePose } from "../core/loop.js";
import { currentSeed, mulberry32, random } from "../core/rng.js";
import { routeLength } from "../game/jobPath.js";
import { TAKEDOWN, stepTakedown } from "../game/takedown.js";
import { promptKey, promptVersion } from "../inputGlyphs.js";

// A job car or convoy starts on a road site of its district, at least this far (m) from the player.
const VEHICLE_MIN_DISTANCE = 40;
// Job places keep this distance (m) from each other and from the player, so no job is finished on the spot.
const PLACE_SPREAD = 90;
const FAR_SPREAD = 160;
const FAIL_WINDOW = 8;
// Seconds of hacking next to the armored transporter.
const HACK_SECONDS = 4.5;
const BLOCKER_RADIUS = 4.2;
// Margin (m) around the barrier in which a fast car counts as breaking through, before the barrier itself hits.
const BREACH_MARGIN = 0.8;
/** Offers on the job phone. */
export const OFFER_COUNT = 3;
// Seconds a swapped-in job keeps at least, if the stage had that much left: a swap is never an instant failure.
const SWAP_GRACE = 10;

/** Why the running job cannot be swapped (shown on the phone and as a message). */
const SWAP_BLOCKED = Object.freeze({
    failed: "Auftrag gescheitert: erst neu versuchen oder den neuen abwarten.",
    cargo: "Fracht an Bord: erst abliefern, dann gibt es einen neuen Auftrag.",
    begun: "Der Auftrag läuft schon: erst zu Ende bringen.",
});

/**
 * Jobs: schedule and selection, their phases, the hand-in with hot drop, boss encounters and the fail/retry flow.
 * Data and pure rules: src/data/jobs.js. state.mission holds the running job.
 *
 * Phases: "pickup" (go to `from`), "crack", "hit", "hack", "survive", "breach", "lose", then "deliver" (go to
 * `to`, stop, hand in) for every job.
 */
export function createMissionSystem({
    state,
    updateWanted,
    audio,
    spawnPopup,
    notify,
    spendCash,
    distanceTo,
    addScore,
    addCash,
    getNitroMax,
    addReputation,
    refreshProgress,
    getPoi,
    anchors,
    roadGraph,
    sharedMaterials,
    scene,
    createRoadblockMesh,
    roadblocks,
    spawnParticle,
    removeMesh,
}) {
    // Job rolls have their own stream under a seed, so picking places never shifts the traffic and police
    // spawns of a seeded run.
    const roll = currentSeed() === null ? random : mulberry32(currentSeed() ^ 0x6a6f62);

    // The job's own car (convoy, transporter, ordered car) and the barriers of the blockade.
    let vehicle = null;
    let blockade = null;
    // What the running job was rolled as, so a retry can play exactly the same again.
    let current = null;
    // The current try of this stage: time used up, the rolled modifier and every job looked at, so that swapping
    // away and back gives neither a fresh timer nor new places.
    let attempt = newAttempt();
    // The phone's offers have their own seed: drawing them never moves the game's or the job stream.
    const offerSeed = currentSeed() === null ? Math.floor(random() * 0x100000000) : (currentSeed() ^ 0x70686f) >>> 0;
    let shownPrompt = "";
    let promptKind = "";
    let promptFirst = null;
    let promptSecond = null;
    let promptSeen = -1;

    const playerDistance = (point) => distanceTo(point.x, point.z);

    function newAttempt() {
        return { spent: 0, modifierId: null, jobs: new Map() };
    }

    // ---- Schedule and selection -------------------------------------------------------------------------

    /** New run: the schedule starts at the first job. */
    function start() {
        const mission = state.mission;
        mission.chainIndex = 0;
        mission.bossCounter = 0;
        mission.chainFailed = false;
        mission.retryUsed = false;
        mission.startDistrict = startDistrictFor(state.reputation, state.startDistrict);
        // Nothing of the last run's job (a picked one included) carries over.
        current = null;
        set(1);
    }

    /**
     * Chooses the district new runs start in; null = the one with the lowest reputation. A run that has not got
     * anywhere yet starts over there.
     */
    function setStartDistrict(id) {
        if (id !== null && !JOB_DISTRICT_ORDER.includes(id)) return false;
        state.startDistrict = id;
        const mission = state.mission;
        if (mission.stage === 1 && !mission.failed && !mission.cargo && !mission.progress) start();
        return true;
    }

    /** Leaving a finished job moves the schedule on, then the next stage starts. */
    function advance() {
        const mission = state.mission;
        // Another job played in the boss slot leaves the boss due.
        if (mission.slotBoss && mission.isBoss) mission.bossCounter = (mission.bossCounter ?? 0) + 1;
        else if (!mission.slotBoss) mission.chainIndex = (mission.chainIndex ?? 0) + 1;
        // A new chain (and the boss stage) starts without the failures of the last one.
        if (mission.slotBoss || mission.chainIndex % JOB_CHAIN_LENGTH === 0) mission.chainFailed = false;
        mission.retryUsed = false;
        set(mission.stage + 1);
    }

    /** Every job there is. */
    function listJobs() {
        return [...JOBS, ...BOSS_JOBS].map((job) => ({ id: job.id, title: job.title, description: job.description, boss: Boolean(job.boss) }));
    }

    /** The reason the running job cannot be swapped, or "" while it can. */
    function swapBlocker() {
        const mission = state.mission;
        if (mission.failed) return SWAP_BLOCKED.failed;
        if (mission.cargo || mission.turnInReady) return SWAP_BLOCKED.cargo;
        return mission.progress > 0 ? SWAP_BLOCKED.begun : "";
    }

    /**
     * Plays the job `id` in the current slot of the schedule. Refused for an unknown id, while failed (that is
     * what the paid retry is for) and once the running job has begun (cargo on board, hits landed, ...), so
     * nothing is given away for free. Picking the running job again changes nothing; a swap keeps the time used.
     */
    function select(id) {
        if (!findJob(id)) return false;
        const blocked = swapBlocker();
        if (blocked) {
            notify(blocked, { duration: 2.4, key: "mission-swap" });
            return false;
        }
        const mission = state.mission;
        if (current && id === mission.jobId) return true;
        set(mission.stage, { jobId: id, swap: true });
        return true;
    }

    /**
     * The phone's job offers for this stage: the scheduled job (the boss, when one is due) and two other regular
     * jobs, fixed per stage. `pay` is what complete() pays before any multiplier.
     */
    function offers() {
        const mission = state.mission;
        const slot = jobSlot(mission.chainIndex ?? 0, mission.bossCounter ?? 0, mission.startDistrict);
        const pick = mulberry32((offerSeed ^ Math.imul(mission.stage, 0x9e3779b1)) >>> 0);
        const pool = JOBS.map((job) => job.id).filter((id) => id !== slot.jobId);
        const ids = [slot.jobId];
        while (ids.length < OFFER_COUNT) ids.push(pool.splice(Math.floor(pick() * pool.length), 1)[0]);
        return ids.map((id) => {
            const entry = findJob(id);
            const districtId = entry.districtId ?? slot.districtId;
            const modifierId = !entry.boss && slot.chainStage === JOB_CHAIN_LENGTH - 1 ? attempt.modifierId : null;
            return {
                id,
                title: (DISTRICT_JOB_TEXT[districtId]?.[id] ?? entry).title,
                boss: Boolean(entry.boss),
                districtId,
                districtName: (districtById(districtId) ?? DISTRICTS[0]).name,
                pay: jobCash(mission.stage, entry),
                minimumHeat: jobMinimumHeat(entry, mission.stage, modifierId),
                current: id === mission.jobId,
            };
        });
    }

    /**
     * Sets up `stage`. `jobId` picks a job other than the scheduled one, `replay` repeats the running job with
     * the same places and modifier (retry), `swap` carries the running try of the stage over to the new job.
     */
    function set(stage, { jobId = null, replay = false, swap = false } = {}) {
        clearBoss();
        const mission = state.mission;
        const left = mission.timer;
        const dents = swap ? mission.collisionCount : 0;
        const repairs = swap ? mission.repairCount : 0;
        if (!swap) attempt = newAttempt();
        const slot = jobSlot(mission.chainIndex ?? 0, mission.bossCounter ?? 0, mission.startDistrict);
        const same = mission.stage === stage && current;
        const entry = findJob(jobId ?? (same ? current.job.id : slot.jobId));
        const districtId = entry.districtId ?? slot.districtId;
        const district = districtById(districtId) ?? DISTRICTS[0];
        const keep = replay && same;
        const known = attempt.jobs.get(entry.id) ?? { config: null, full: 0, sites: null };
        attempt.jobs.set(entry.id, known);
        const config = keep ? current.config : known.config ?? resolveJob(entry, stage, { place: (spec, avoid) => pickPlace(spec, district.id, avoid) });
        known.config = config;
        const chainStage = slot.chainStage;
        let modifierId = null;
        if (keep) modifierId = current.modifierId;
        else if (!entry.boss && chainStage === JOB_CHAIN_LENGTH - 1) modifierId = attempt.modifierId ?? JOB_MODIFIERS[Math.floor(roll() * JOB_MODIFIERS.length)].id;
        if (modifierId) attempt.modifierId = modifierId;
        current = { job: entry, config, modifierId };
        const modifier = applyModifier(modifierId);

        mission.stage = stage;
        mission.slotBoss = slot.boss;
        mission.jobId = entry.id;
        mission.type = entry.type;
        mission.isBoss = Boolean(entry.boss);
        mission.failed = false;
        mission.cargo = false;
        mission.progress = 0;
        mission.target = 1;
        mission.unseen = 0;
        mission.spotted = false;
        mission.elapsed = 0;
        mission.from = config.from ? { ...config.from } : null;
        // A getaway's way out is revealed only once the cops are shaken off.
        mission.to = config.to && entry.type !== "getaway" ? { ...config.to } : null;
        mission.districtId = district.id;
        mission.districtName = district.name;
        const text = DISTRICT_JOB_TEXT[district.id]?.[entry.id] ?? entry;
        mission.chainName = modifier ? `${text.title} [${modifier.label}]` : text.title;
        // A boss in the boss slot is its own one-step finale (and keeps the chain bonus); picked in a regular slot,
        // it counts as that step of the chain.
        const finale = entry.boss && slot.boss;
        mission.chainStep = finale ? 1 : chainStage + 1;
        mission.chainLength = finale ? 1 : JOB_CHAIN_LENGTH;
        mission.description = text.description;
        mission.collisionCount = dents;
        mission.repairCount = repairs;
        mission.turnInReady = false;
        mission.cashoutMultiplier = 1;
        mission.riskLevel = 0;
        mission.maxRiskLevel = entry.maxRiskLevel ?? 2;
        mission.minimumHeat = jobMinimumHeat(entry, stage, modifierId);
        mission.heatOn = entry.heatOn ?? "onStart";
        mission.heatReason = entry.heatReason ?? "Die Polizei ist alarmiert.";

        startPhase(entry, config, district, known);
        if (!known.full) {
            known.full = jobTimer(routeLength(roadGraph, legs(entry, config)), stage, { extra: entry.extraTime ?? 0, timeAttack: state.modifiers.timeAttack });
            if (entry.type === "bossHeli") known.full = Math.max(known.full, entry.surviveTime + jobTimer(0, stage));
        }
        // A swap goes on where the clock of this stage stands.
        mission.timer = swap ? Math.max(known.full - attempt.spent, Math.min(left, SWAP_GRACE)) : known.full;
        mission.startTimer = known.full;
        const bonus = entry.bonus;
        mission.bonus = {
            ...bonus,
            target: bonus.id === "quickFinish" ? Math.ceil(known.full * QUICK_FINISH_SHARE) : bonus.target ?? 1,
            progress: 0,
            completed: false,
        };
        raiseJobHeat("onStart");
        updateBonus();
    }

    /** The last step of every chain rolls a modifier (kept on a retry) that pays a reward bonus. */
    function applyModifier(id) {
        const modifiers = state.modifiers;
        for (const entry of JOB_MODIFIERS) modifiers[entry.id] = false;
        const modifier = JOB_MODIFIERS.find((entry) => entry.id === id) ?? null;
        modifiers.id = modifier?.id ?? null;
        modifiers.label = modifier?.label ?? "";
        modifiers.reward = modifier?.reward ?? 1;
        if (modifier) modifiers[modifier.id] = true;
        return modifier;
    }

    /** A road point for `spec` (data/jobs.js): spread out from the player and the places already taken. */
    function pickPlace(spec, districtId, avoid) {
        if (spec === "hideout") return { ...getPoi("safehouse") };
        const far = spec === "far";
        const points = anchorsOfKind(anchors, "missionPoint", far ? null : districtId);
        const spread = far ? FAR_SPREAD : PLACE_SPREAD;
        const room = (point) => Math.min(playerDistance(point), ...avoid.map((other) => Math.hypot(point.x - other.x, point.z - other.z)));
        const open = points.filter((point) => room(point) >= spread);
        if (open.length) return { ...open[Math.floor(roll() * open.length)] };
        return { ...points.reduce((best, point) => (room(point) > room(best) ? point : best)) };
    }

    /** The nearest job point at least FAR_SPREAD away: a real last leg, but not a second chase across the city. */
    function nextWayOut() {
        let best = null;
        let bestD = Infinity;
        for (const point of anchorsOfKind(anchors, "missionPoint", null)) {
            const d = playerDistance(point);
            if (d >= FAR_SPREAD && d < bestD) {
                best = point;
                bestD = d;
            }
        }
        return best ? { ...best } : pickPlace("far", state.mission.districtId, []);
    }

    // ---- Phases -----------------------------------------------------------------------------------------

    function startPhase(entry, config, district, known) {
        const mission = state.mission;
        const type = entry.type;
        mission.phase = "pickup";
        if (type === "getaway") {
            mission.phase = "lose";
            mission.description = "Häng die Verfolger ab, dann geht es raus.";
        } else if (type === "heist") {
            mission.phase = "crack";
            mission.target = 100;
        } else if (type === "convoy") {
            mission.phase = "hit";
            mission.target = TAKEDOWN.hits;
            jobSites(known, () => [roadSite(district)]);
            spawnVehicle(district, known.sites[0], { ...CAR_MODELS[2], name: "Konvoi-Wagen", color: "#7fd6ff", trim: "#102534", roof: "sport" }, "#7fd6ff", 6.2);
            notify("Konvoi gesichtet. Ramm ihn dreimal.", { duration: 2.4, key: "mission-step" });
        } else if (type === "order") {
            spawnParkedCar(config.from);
        } else if (type === "bossArmored") {
            mission.phase = "hack";
            mission.target = 100;
            // Amber escort headlights through the shared NPC headlight material; LOD chosen per frame.
            jobSites(known, () => [roadSite(district)]);
            spawnVehicle(district, known.sites[0], { ...CAR_MODELS[3], name: "APC Van", color: "#626b76", trim: "#171b21", width: 2.38, length: 5.3 }, "#ffc64d", 6.8);
            notify("Boss-Dispatch: Gepanzerter Transporter gesichtet.", { priority: "critical", duration: 2.4, key: "boss" });
        } else if (type === "bossHeli") {
            mission.phase = "survive";
            mission.target = entry.surviveTime * 10;
            mission.description = `Überlebe im Suchlicht. Noch ${entry.surviveTime}s, dann ins Versteck.`;
            notify("Boss-Dispatch: Helikopter setzt zur Volljagd an.", { priority: "critical", duration: 2.4, key: "boss" });
        } else if (type === "bossBlockade") {
            mission.phase = "breach";
            jobSites(known, () => {
                const first = roadSite(district);
                return [first, roadSite(district, first, 60, first.id)];
            });
            spawnBlockade(known.sites);
            mission.target = blockade.length;
            notify("Boss-Dispatch: Hafenblockade aktiv. Mit Schwung durchbrechen.", { priority: "critical", duration: 2.4, key: "boss" });
        }
    }

    /**
     * The try's vehicle or barrier sites: the same after a swap back, unless the player stands near one of them
     * by now; a car or barrier never appears on top of him.
     */
    function jobSites(known, pick) {
        const tooClose = (site) => playerDistance(site) < VEHICLE_MIN_DISTANCE;
        if (!known.sites || known.sites.some(tooClose)) known.sites = pick();
    }

    /** The places the timer has to cover, from the player on. */
    function legs(entry, config) {
        const points = [state.player];
        if (vehicle) points.push(vehicle);
        else if (config.from) points.push(config.from);
        if (blockade) points.push(...blockade.map((gate) => gate.blocker));
        if (config.to) points.push(config.to);
        return points;
    }

    /** The goods are on board (or the way is free): from here on every job is a hand-in at `to`. */
    function deliver(description) {
        const mission = state.mission;
        mission.phase = "deliver";
        mission.cargo = true;
        mission.from = null;
        mission.to = { ...current.config.to };
        mission.progress = 1;
        mission.target = 1;
        mission.description = description;
        raiseJobHeat("onCargo");
    }

    function raiseJobHeat(trigger) {
        const mission = state.mission;
        if (mission.heatOn !== trigger || mission.minimumHeat <= state.wanted.level) return;
        updateWanted(mission.minimumHeat);
        notify(`${mission.heatReason} Heat ${mission.minimumHeat}.`, { priority: "critical", duration: 2.6, key: "mission-heat" });
    }

    const PHASES = {
        pickup() {
            const mission = state.mission;
            if (playerDistance(mission.from) >= CONFIG.map.poiRadius) return;
            if (mission.type === "order") {
                if (state.player.speedMag >= HANDIN_SPEED) {
                    state.actionPrompt = "Zum Übernehmen anhalten";
                    return;
                }
                removeVehicle();
                deliver("Bring den bestellten Wagen heil zum Käufer.");
                notify("Wagen übernommen. Ab zum Käufer.", { duration: 2.2, key: "mission-step" });
                return;
            }
            deliver("Paket an Bord. Liefere es ab.");
            notify("Paket geladen. Ziel aktualisiert.", { duration: 2.2, key: "mission-step" });
        },
        crack(dt) {
            const mission = state.mission;
            const inside = playerDistance(mission.from) < CONFIG.map.poiRadius;
            const working = inside && state.player.speedMag < HANDIN_SPEED;
            mission.elapsed = working ? mission.elapsed + dt : Math.max(0, mission.elapsed - dt);
            mission.progress = Math.round(Math.min(1, mission.elapsed / HEIST_CRACK_SECONDS) * 100);
            if (inside) state.actionPrompt = working ? "Stehen bleiben: Tresor wird geknackt" : "Zum Knacken anhalten";
            if (mission.elapsed >= HEIST_CRACK_SECONDS) {
                deliver("Beute an Bord. Bring sie ins Versteck.");
                notify("Tresor offen. Ab ins Versteck.", { duration: 2.4, key: "mission-step" });
            }
        },
        lose(dt) {
            const mission = state.mission;
            const status = state.wanted.status;
            mission.elapsed += dt;
            if (status === "CHASE") mission.spotted = true;
            // Before the first sighting the cops have simply not arrived yet: that is no getaway.
            const gone = status === "CLEAR" || (status === "SEARCH" && (mission.spotted || mission.elapsed >= GETAWAY_UNSPOTTED_SECONDS));
            mission.unseen = gone ? mission.unseen + dt : 0;
            if (mission.unseen < GETAWAY_LOSE_SECONDS) return;
            // The way out was picked from where the job started; the chase may have led right next to it.
            if (playerDistance(current.config.to) < FAR_SPREAD) {
                current.config = { ...current.config, to: nextWayOut() };
            }
            deliver("Abgehängt. Jetzt raus zum Treffpunkt.");
            const rest = jobTimer(routeLength(roadGraph, [state.player, mission.to]), mission.stage, { timeAttack: state.modifiers.timeAttack });
            mission.timer = Math.max(mission.timer, rest);
            notify(`Verfolger abgehängt. Raus nach ${mission.to.name}.`, { duration: 2.4, key: "mission-step" });
        },
        hit(dt) {
            const mission = state.mission;
            driveVehicle(dt);
            mission.from = vehicle.spot;
            if (!stepTakedown(vehicle, state.player, dt)) return;
            mission.progress = vehicle.hits;
            state.cameraShake = Math.max(state.cameraShake, 0.3);
            spawnParticle(vehicle.x, vehicle.z, "#ffb04d", 18);
            updateWanted(Math.min(5, state.wanted.level + 1));
            if (vehicle.hits < TAKEDOWN.hits) {
                notify(`Treffer ${vehicle.hits}/${TAKEDOWN.hits}. Der Konvoi funkt um Hilfe (Heat +1).`, { priority: "critical", duration: 2, key: "mission-heat" });
                return;
            }
            vehicle.speed = 0;
            deliver("Ladung an Bord. Bring sie ins Versteck.");
            mission.progress = TAKEDOWN.hits;
            mission.target = TAKEDOWN.hits;
            notify("Konvoi gestoppt (Heat +1). Bring die Ladung ins Versteck.", { priority: "critical", duration: 2.4, key: "mission-heat" });
        },
        hack(dt) {
            const mission = state.mission;
            driveVehicle(dt);
            mission.from = vehicle.spot;
            const close = distanceTo(vehicle.x, vehicle.z) < 8.5;
            mission.elapsed = close ? Math.min(HACK_SECONDS, mission.elapsed + dt) : Math.max(0, mission.elapsed - dt * 0.45);
            mission.progress = Math.round((mission.elapsed / HACK_SECONDS) * 100);
            if (close) state.actionPrompt = "Bleib dran: Transporter wird aufgebrochen";
            if (mission.elapsed >= HACK_SECONDS) {
                vehicle.speed = 0;
                deliver("Fracht an Bord. Bring sie ins Versteck.");
                notify("Transporter geknackt. Bring die Fracht ins Versteck.", { duration: 2.4, key: "boss" });
            }
        },
        survive(dt) {
            const mission = state.mission;
            const total = current.job.surviveTime;
            if (state.wanted.level < 5) updateWanted(5);
            const seconds = Math.ceil(total - mission.elapsed);
            mission.elapsed = Math.min(total, mission.elapsed + dt);
            mission.progress = Math.round(mission.elapsed * 10);
            if (Math.ceil(total - mission.elapsed) !== seconds) mission.description = `Überlebe im Suchlicht. Noch ${Math.ceil(total - mission.elapsed)}s, dann ins Versteck.`;
            if (mission.elapsed >= total - 1e-9) {
                deliver("Aus dem Licht. Jetzt ins Versteck.");
                notify("Durchgehalten. Ab ins Versteck.", { duration: 2.4, key: "boss" });
            }
        },
        breach() {
            const mission = state.mission;
            const gate = blockade[mission.progress];
            const blocker = gate.blocker;
            if (!gate.broken) {
                const reach = BLOCKER_RADIUS + (state.player.radius ?? CONFIG.player.radius) + BREACH_MARGIN;
                const hit = state.player.speedMag >= BREACH_SPEED && playerDistance(blocker) < reach;
                if (hit || !roadblocks.includes(blocker)) breakBlocker(gate);
                mission.to = gate.broken ? gate.checkpoint : gate.spot;
                return;
            }
            mission.to = gate.checkpoint;
            if (playerDistance(gate.checkpoint) >= CONFIG.map.poiRadius) return;
            mission.progress += 1;
            if (mission.progress < blockade.length) {
                mission.to = blockade[mission.progress].spot;
                return;
            }
            const count = blockade.length;
            deliver("Blockade offen. Bring den Run ins Versteck.");
            mission.progress = count;
            mission.target = count;
            notify("Blockade durchbrochen. Ab ins Versteck.", { duration: 2.4, key: "boss" });
        },
        deliver() {
            const mission = state.mission;
            // Driving through does not arm the hand-in: stop inside the zone once (GP-HOTDROP-1).
            const inside = mission.to && playerDistance(mission.to) < CONFIG.map.poiRadius;
            mission.turnInReady = Boolean(inside) && (mission.turnInReady || state.player.speedMag < HANDIN_SPEED);
        },
    };

    // ---- Job vehicles and barriers ------------------------------------------------------------------------

    /** The district's straight road site nearest the player but at least VEHICLE_MIN_DISTANCE away. */
    function roadSite(district, from = state.player, minimum = VEHICLE_MIN_DISTANCE, skip = null) {
        const sites = anchorsOfKind(anchors, "bossSite", district.id);
        let best = null;
        let bestD = Infinity;
        for (const site of sites) {
            if (site.id === skip) continue;
            const d = Math.hypot(site.x - from.x, site.z - from.z);
            if (d >= minimum && d < bestD) {
                bestD = d;
                best = site;
            }
        }
        return best ?? sites[0];
    }

    function createJobCar(model, headlightColor, x, z, rotation) {
        const mesh = createCar(model, sharedMaterials, { bodyColor: model.color, trimColor: model.trim, headlightColor, lod: "low" });
        mesh.position.set(x, 0.38, z);
        mesh.rotation.y = rotation;
        scene.add(mesh);
        return mesh;
    }

    /** A car that patrols a straight road of the district (convoy, transporter). */
    function spawnVehicle(district, site, model, headlightColor, speed) {
        const direction = roll() < 0.5 ? -1 : 1;
        const { x, z, axis } = site;
        const rotation = axisYaw(axis, direction);
        const mesh = createJobCar(model, headlightColor, x, z, rotation);
        vehicle = { mesh, x, z, rotation, axis, direction, speed, districtId: district.id, hits: 0, spot: { name: model.name, x, z } };
        savePose(vehicle);
        state.mission.from = vehicle.spot;
    }

    function spawnParkedCar(place) {
        const model = CAR_MODELS[1 + Math.floor(roll() * (CAR_MODELS.length - 1))];
        const mesh = createJobCar(model, "#ffc64d", place.x, place.z, 0);
        vehicle = { mesh, x: place.x, z: place.z, rotation: 0, speed: 0, parked: true };
        savePose(vehicle);
    }

    function driveVehicle(dt) {
        const move = vehicle.speed * vehicle.direction * dt;
        const along = vehicle.axis === "x" ? "x" : "z";
        vehicle[along] += move;
        const bounds = districtBounds(vehicle.districtId);
        const min = (along === "x" ? bounds.minX : bounds.minZ) + 4;
        const max = (along === "x" ? bounds.maxX : bounds.maxZ) - 4;
        if (vehicle[along] <= min || vehicle[along] >= max) {
            vehicle.direction *= -1;
            vehicle[along] = clamp(vehicle[along], min, max);
        }
        // The mesh follows in syncVisuals (interpolated between steps).
        vehicle.rotation = axisYaw(vehicle.axis, vehicle.direction);
        vehicle.spot.x = vehicle.x;
        vehicle.spot.z = vehicle.z;
    }

    function removeVehicle() {
        if (!vehicle) return;
        removeMesh(vehicle.mesh);
        vehicle = null;
    }

    /** Two barriers across straight roads of the district, one after the other. */
    function spawnBlockade(sites) {
        blockade = sites.map((site) => {
            const mesh = createRoadblockMesh(site.axis);
            mesh.position.set(site.x, 0.14, site.z);
            scene.add(mesh);
            // It stands until it is broken or the job ends.
            const blocker = { mesh, x: site.x, z: site.z, radius: BLOCKER_RADIUS, life: 1e9, cooldown: 0, bossOwned: true };
            roadblocks.push(blocker);
            return { blocker, axis: site.axis, spot: { name: `Sperre ${site.roadName}`, x: site.x, z: site.z }, checkpoint: null, broken: false };
        });
        state.mission.to = blockade[0].spot;
    }

    /** The barrier is gone; the checkpoint lies behind it, seen from where the car came. */
    function breakBlocker(gate) {
        const { blocker, axis } = gate;
        const player = state.player;
        const speed = axis === "x" ? player.vx : player.vz;
        const offset = axis === "x" ? blocker.x - player.x : blocker.z - player.z;
        const sign = Math.sign(speed) || Math.sign(offset) || 1;
        gate.checkpoint = {
            name: "Durchbruch",
            x: blocker.x + (axis === "x" ? sign * BREACH_CHECKPOINT : 0),
            z: blocker.z + (axis === "x" ? 0 : sign * BREACH_CHECKPOINT),
        };
        gate.broken = true;
        removeBlocker(blocker);
        state.cameraShake = Math.max(state.cameraShake, 0.4);
        spawnParticle(blocker.x, blocker.z, "#ff9c45", 24);
        notify("Sperre durchbrochen.", { duration: 1.8, key: "boss" });
    }

    function removeBlocker(blocker) {
        // A blocker no longer in the list already gave its mesh back to the pool, which may have reissued it.
        const index = roadblocks.indexOf(blocker);
        if (index < 0) return;
        removeMesh(blocker.mesh);
        roadblocks.splice(index, 1);
    }

    /** Removes everything the running job put into the world. */
    function clearBoss() {
        removeVehicle();
        if (!blockade) return;
        for (const gate of blockade) removeBlocker(gate.blocker);
        blockade = null;
    }

    // ---- Step, failure, hand-in ---------------------------------------------------------------------------

    function update(dt) {
        const mission = state.mission;
        if (mission.failed) {
            mission.failTimer -= dt;
            if (mission.failTimer <= 0 && state.running) {
                notify("Neu ausgewürfelt: gleiche Stufe, neue Ziele.", { duration: 2, key: "mission" });
                set(mission.stage);
            }
            return;
        }
        // Not set up yet (tests that drive the system by hand).
        if (!current) return;
        // A running race holds the job's clock (GP-OVERLAP-RACE).
        if (!state.race?.active) {
            mission.timer -= dt;
            attempt.spent += dt;
        }
        updateBonus();
        if (state.modifiers.forcedPursuit && state.wanted.level < 2) {
            updateWanted(2);
            notify("Erzwungene Verfolgung: Heat 2.", { duration: 2, key: "mission-heat" });
        }
        if (mission.timer <= 0) {
            fail();
            return;
        }
        PHASES[mission.phase]?.(dt);
    }

    /** Failure (GP-FAIL-1): heat +1, combo gone, no chain bonus; the same stage again, the first retry free. */
    function fail() {
        const mission = state.mission;
        mission.failed = true;
        mission.turnInReady = false;
        mission.failTimer = FAIL_WINDOW;
        mission.failCost = mission.retryUsed ? Math.round(60 + mission.stage * 12) : 0;
        mission.chainFailed = true;
        mission.description = "Gescheitert. Die Ketten-Prämie ist verloren.";
        clearBoss();
        Object.assign(state.combo, { chain: 0, multiplier: 1, timer: 0, driftBank: 0 });
        if (state.wanted.level < 5) updateWanted(state.wanted.level + 1);
        audio?.denied?.();
        spawnPopup("AUFTRAG GESCHEITERT", "fail");
        notify("Zeit abgelaufen. Der Auftraggeber hat dich verpfiffen: Heat +1, Combo weg.", { priority: "critical", duration: 4, key: "mission" });
    }

    function retry() {
        const mission = state.mission;
        if (!mission.failed) return false;
        if (mission.failCost > 0 && !spendCash(mission.failCost)) {
            notify(`Zu wenig Cash für einen neuen Versuch ($${mission.failCost}).`, { priority: "critical", duration: 1.8, key: "mission-retry" });
            audio?.denied?.();
            return false;
        }
        mission.retryUsed = true;
        set(mission.stage, { replay: true });
        notify("Neuer Versuch. Gleicher Auftrag, gleiche Regeln.", { duration: 2, key: "mission" });
        return true;
    }

    function complete() {
        const mission = state.mission;
        if (mission.failed) return;
        updateBonus();
        const job = findJob(mission.jobId);
        const bonus = mission.bonus;
        const hotMultiplier = mission.cashoutMultiplier ?? 1;
        const multiplier = hotMultiplier * (state.modifiers.reward ?? 1);
        addScore(Math.round(jobReward(mission.stage, job) * multiplier), true);
        const cashGain = addCash(Math.floor(jobPay(mission.stage, job) * multiplier * JOB_CASH_FACTOR));
        let bonusCash = 0;
        if (bonus?.completed) {
            addScore(bonus.reward, true);
            bonusCash = addCash(Math.round(bonus.reward * JOB_CASH_FACTOR));
        }
        let chainCash = 0;
        if (mission.chainStep === mission.chainLength && !mission.chainFailed) {
            addScore(340 + mission.stage * 45, true);
            chainCash = addCash(jobChainCash(mission.stage));
        }
        if (mission.type === "getaway" || mission.type === "bossHeli") updateWanted(Math.max(0, state.wanted.level - 2), "mission");
        state.player.nitro = Math.min(getNitroMax(), state.player.nitro + 30);
        addReputation(mission.districtId, mission.isBoss ? REPUTATION_GAINS.boss : REPUTATION_GAINS.mission);
        state.stats.missions += 1;
        state.lifetime.missions += 1;
        if (state.wanted.level <= 2) state.stats.missionsLowHeat += 1;
        refreshProgress();
        audio?.mission();
        const parts = [`${mission.chainName} abgeschlossen.`, `Beute +$${cashGain}`];
        if (hotMultiplier > 1) parts.push(`Hot Drop x${hotMultiplier.toFixed(2)}`);
        if ((state.modifiers.reward ?? 1) > 1) parts.push(`${state.modifiers.label} x${state.modifiers.reward.toFixed(2)}`);
        if (bonusCash > 0) parts.push(`Bonus +$${bonusCash}`);
        if (chainCash > 0) parts.push(`Kette +$${chainCash}`);
        notify(parts.join(" "), { duration: 3, key: "mission" });
        advance();
    }

    function updateBonus() {
        const mission = state.mission;
        const bonus = mission.bonus;
        if (!bonus) return;
        if (bonus.id === "quickFinish") {
            bonus.progress = Math.max(0, Math.ceil(mission.timer));
            bonus.completed = bonus.progress >= bonus.target;
        } else if (bonus.id === "highHeat") {
            bonus.progress = Math.min(bonus.target, state.wanted.level);
            bonus.completed = state.wanted.level >= bonus.target;
        } else {
            const count = bonus.id === "noRepair" ? mission.repairCount : mission.collisionCount;
            bonus.progress = count === 0 ? 1 : 0;
            bonus.completed = count === 0;
        }
    }

    /** True while another push is allowed (and the hand-in is armed). */
    function canPush() {
        const mission = state.mission;
        return !mission.failed && mission.turnInReady && mission.riskLevel < mission.maxRiskLevel;
    }

    /** Hot drop: a new target among the district points and the hideout, more money, more heat. */
    function push() {
        const mission = state.mission;
        const previous = mission.to;
        const options = [...anchorsOfKind(anchors, "missionPoint", mission.districtId), getPoi("safehouse")]
            .filter((target) => distanceSq(target.x, target.z, previous.x, previous.z) > 18 * 18 && playerDistance(target) > 18);
        if (!options.length) return;
        mission.riskLevel += 1;
        mission.turnInReady = false;
        mission.cashoutMultiplier = 1 + mission.riskLevel * 0.35;
        mission.to = { ...options[Math.floor(roll() * options.length)] };
        mission.timer += jobTimer(routeLength(roadGraph, [state.player, mission.to]), mission.stage, { timeAttack: state.modifiers.timeAttack });
        updateWanted(Math.min(5, state.wanted.level + 1));
        notify(`Hot Drop: x${mission.cashoutMultiplier.toFixed(2)}, neues Ziel ${mission.to.name}. Die Polizei hört mit (Heat +1).`, { priority: "critical", duration: 2.6, key: "mission-heat" });
        audio?.upgrade();
    }

    // Prompts are set every physics step: the text is rebuilt only when what it shows changes, and the check
    // allocates nothing (no string keys or closures).
    function prompt(kind, first, second) {
        if (kind !== promptKind || first !== promptFirst || second !== promptSecond || promptSeen !== promptVersion()) {
            promptSeen = promptVersion();
            promptKind = kind;
            promptFirst = first;
            promptSecond = second;
            shownPrompt = kind === "fail" ? failText(first, second) : handInText(first, second);
        }
        state.actionPrompt = shownPrompt;
    }

    function failText(cost, seconds) {
        return `${promptKey("interact")} Erneut versuchen (${cost ? `$${cost}` : "gratis"}) | neu gewürfelt in ${seconds}s`;
    }

    function handInText(pushable, multiplier) {
        const handIn = `${promptKey("interact")} Auftrag abgeben`;
        return pushable ? `${handIn} | ${promptKey("push")} Weiterziehen x${(multiplier + 0.35).toFixed(2)} (Heat +1)` : handIn;
    }

    function interact(input) {
        const mission = state.mission;
        if (mission.failed) {
            const seconds = Math.max(0, Math.ceil(mission.failTimer));
            prompt("fail", mission.failCost, seconds);
            if (input.consume("e")) retry();
            return;
        }
        if (mission.phase === "deliver" && mission.to && !mission.turnInReady && playerDistance(mission.to) < CONFIG.map.poiRadius) {
            state.actionPrompt = "Zum Abgeben anhalten";
        }
        if (!mission.turnInReady || !mission.to || playerDistance(mission.to) >= CONFIG.map.poiRadius) return;
        const pushable = canPush();
        prompt("ready", pushable, mission.cashoutMultiplier);
        if (input.consume("e")) {
            complete();
            return;
        }
        if (pushable && input.consume("f")) push();
    }

    function getNavigationTarget() {
        return state.mission.from ?? state.mission.to ?? null;
    }

    /** The job's own car (convoy, transporter, ordered car) for the interpolated mesh sync, else null. */
    function mover() {
        return vehicle;
    }

    return {
        start, setStartDistrict, set, update, complete, interact, clearBoss, mover, retry, select, swapBlocker, offers, listJobs, canPush, getNavigationTarget,
        currentTurnInTarget: () => state.mission.to ?? null,
    };
}
