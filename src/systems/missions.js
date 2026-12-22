import { BOSS_MISSIONS, MISSION_CHAINS, MISSION_MODIFIERS, resolveMission } from "../data/missions.js";
import { CAR_MODELS, CONFIG, DISTRICTS, districtById } from "../config.js";
import { districtBounds } from "../world/cityGen.js";
import { anchorsOfKind, legacyPoint, legacyPoints } from "../world/anchors.js";
import { axisYaw, clamp, distanceSq } from "../util/math.js";
import { createCar } from "../vehicles.js";
import { savePose } from "../core/loop.js";
import { REPUTATION_GAINS } from "../config.js";
import { random } from "../core/rng.js";

// Checkpoint and hot-drop points, still on the old 128 m map until Phase 6c: missionPointsFor() moves them to
// the nearest mission anchors of the new districts (world/anchors.js legacyPoints), keeping their names.
export const DISTRICT_MISSION_POINTS = {
    downtown: [
        { name: "Skyline Nord", x: 41, z: 47 },
        { name: "Bankpassage", x: 16, z: 38 },
        { name: "Boulevard Mitte", x: 38, z: 16 },
        { name: "Tower Arc", x: 50, z: 28 },
    ],
    industrial: [
        { name: "Werkhof", x: -42, z: 44 },
        { name: "Containerbogen", x: -15, z: 18 },
        { name: "Rostkurve", x: -46, z: 16 },
        { name: "Schienenkante", x: -22, z: 46 },
    ],
    park: [
        { name: "Nordweg", x: 41, z: -48 },
        { name: "Pavillon", x: 15, z: -41 },
        { name: "Wiesenbogen", x: 48, z: -17 },
        { name: "Seerand", x: 24, z: -18 },
    ],
    harbor: [
        { name: "Dock West", x: -48, z: -41 },
        { name: "Kranlinie", x: -22, z: -48 },
        { name: "Pier Ost", x: -16, z: -21 },
        { name: "Slip-Rampe", x: -44, z: -15 },
    ],
};

const MISSION_DISTRICT_ORDER = ["downtown", "industrial", "park", "harbor"];

// The harbour blockade's two barriers (old map; remapped to straight road sites in the Docks).
export const BLOCKADE_POINTS = [{ name: "Dock Gap", x: -47, z: -26 }, { name: "Gate Split", x: -26, z: -47 }];
// The armored transporter starts on the Foundry road site nearest the player, at least this far (m) away.
const TRANSPORTER_MIN_DISTANCE = 40;
// Mission pickups lie on the district's road spots in this distance band (m) around the player.
const MISSION_PICKUP_RANGE = [25, 170];

// The 640 m city is five times the old map (Phase 4b): a mission's timer is at least the grid distance of its
// legs at MISSION_PACE m/s plus MISSION_SLACK s; a time attack keeps TIME_ATTACK_FLOOR of that.
export const MISSION_PACE = 10;
const MISSION_SLACK = 10;
const TIME_ATTACK_FLOOR = 0.8;
// The armored transporter: hacking (4.5 s) and catching up with it.
const TRANSPORTER_EXTRA = 20;

/** Length of a polyline in grid metres (|dx| + |dz| per leg: the city's roads run on a grid). */
export function gridLength(points) {
    let sum = 0;
    for (let i = 1; i < points.length; i += 1) sum += Math.abs(points[i].x - points[i - 1].x) + Math.abs(points[i].z - points[i - 1].z);
    return sum;
}

/** `points` in nearest-neighbour order from `start` (a short tour for the pickup missions). */
function tourFrom(start, points) {
    const left = points.slice();
    const tour = [];
    let x = start.x;
    let z = start.z;
    while (left.length) {
        let best = 0;
        for (let i = 1; i < left.length; i += 1) if (Math.hypot(left[i].x - x, left[i].z - z) < Math.hypot(left[best].x - x, left[best].z - z)) best = i;
        const next = left.splice(best, 1)[0];
        tour.push(next);
        x = next.x;
        z = next.z;
    }
    return tour;
}

/**
 * Mission data (chains, points) is still keyed by the old district ids until Phase 6c: a lookup by a new id
 * (core, foundry, hillside, docks) falls back to the old key of that district.
 */
function byDistrict(table, districtId) {
    return table[districtId] ?? table[districtById(districtId)?.legacyId];
}
const CHAIN_LENGTH = 3;
// A boss comes as an extra stage after every second finished chain (GP-DEAD-MISSIONS): it no longer
// replaces a chain step, so every chain entry (Foundry Grab, Breakwater Exit) is reachable.
const CHAINS_PER_BOSS = 2;

/**
 * What the mission schedule plays next. `chainIndex` counts regular missions already left (completed or
 * skipped), `bossCounter` the bosses already left. Pure, so the schedule can be tested without a runtime.
 */
export function missionSlot(chainIndex, bossCounter) {
    if (Math.floor(chainIndex / (CHAIN_LENGTH * CHAINS_PER_BOSS)) > bossCounter) {
        // Same boss order as before: transporter, helicopter, blockade.
        return { boss: true, bossIndex: (bossCounter + 1) % BOSS_MISSIONS.length };
    }
    return {
        boss: false,
        districtId: MISSION_DISTRICT_ORDER[Math.floor(chainIndex / CHAIN_LENGTH) % MISSION_DISTRICT_ORDER.length],
        chainStage: chainIndex % CHAIN_LENGTH,
    };
}

/** Missions: chain selection from data, modifiers, bonus goals, cash-out, boss encounters and the fail/retry flow. */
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
    pickups,
    createPickupAt,
    sharedMaterials,
    scene,
    createRoadblockMesh,
    roadblocks,
    spawnParticle,
    removeMesh,
}) {
    let missionBoss = null;
    let missionPickups = [];
    const missionPointCache = new Map();

    /**
     * Checkpoint and hot-drop points of a district: the old table remapped onto the mission anchors (distinct
     * anchors, old names), or the district's own anchors where no old table exists (Old Town).
     */
    function missionPointsFor(districtId) {
        const id = districtById(districtId)?.id ?? districtId;
        if (!missionPointCache.has(id)) {
            const legacy = byDistrict(DISTRICT_MISSION_POINTS, id);
            missionPointCache.set(id, legacy ? legacyPoints(anchors, legacy, "missionPoint") : anchorsOfKind(anchors, "missionPoint", id).slice(0, 4));
        }
        return missionPointCache.get(id);
    }

    /** New run: the schedule starts at the first downtown mission. */
    function start() {
        state.mission.chainIndex = 0;
        state.mission.bossCounter = 0;
        set(1);
    }

    /** Leaving the current mission (completed or skipped) moves the schedule on, then the next stage starts. */
    function advance() {
        if (state.mission.isBoss) state.mission.bossCounter = (state.mission.bossCounter ?? 0) + 1;
        else state.mission.chainIndex = (state.mission.chainIndex ?? 0) + 1;
        set(state.mission.stage + 1);
    }

    /** Sets up `stage` from the schedule (a retry calls it again with the same stage and schedule). */
    function set(stage, options = {}) {
        clearBoss();
        state.mission.failed = false;
        const slot = missionSlot(state.mission.chainIndex ?? 0, state.mission.bossCounter ?? 0);
        const bossMission = slot.boss;
        const chainStage = bossMission ? 0 : slot.chainStage;
        const baseDistrictId = bossMission ? BOSS_MISSIONS[slot.bossIndex].districtId : slot.districtId;
        const missionConfig = bossMission
            ? resolveMission(BOSS_MISSIONS[slot.bossIndex], stage, missionHelpers(baseDistrictId))
            : buildMissionConfig(stage, baseDistrictId, chainStage);
        const missionDistrict = districtById(missionConfig.districtId ?? baseDistrictId) ?? DISTRICTS[0];
        state.mission.stage = stage;
        applyMissionModifier(missionConfig, chainStage, bossMission, options.keepModifier);
        state.mission.progress = 0;
        state.mission.cargo = false;
        state.mission.route = [];
        state.mission.routeIndex = 0;
        state.mission.type = missionConfig.type;
        state.mission.target = missionConfig.target;
        state.mission.timer = missionConfig.timer;
        state.mission.startTimer = missionConfig.timer;
        state.mission.from = missionConfig.from ?? null;
        state.mission.to = missionConfig.to ?? null;
        state.mission.route = missionConfig.route ?? [];
        state.mission.routeIndex = 0;
        state.mission.districtId = missionDistrict.id;
        state.mission.districtName = missionDistrict.name;
        state.mission.chainName = state.modifiers.label ? `${missionConfig.title} [${state.modifiers.label}]` : missionConfig.title;
        // A boss is its own one-step finale (and keeps the chain bonus it used to get as step 3).
        state.mission.chainStep = bossMission ? 1 : chainStage + 1;
        state.mission.chainLength = bossMission ? 1 : CHAIN_LENGTH;
        state.mission.description = missionConfig.description;
        state.mission.collisionCount = 0;
        state.mission.repairCount = 0;
        state.mission.shortcutEntries = 0;
        state.mission.turnInReady = false;
        state.mission.cashoutMultiplier = 1;
        state.mission.riskLevel = 0;
        state.mission.maxRiskLevel = missionConfig.maxRiskLevel ?? 2;
        state.mission.isBoss = Boolean(missionConfig.isBoss);
        state.mission.bossType = missionConfig.bossType ?? null;
        state.mission.bonus = {
            ...missionConfig.bonus,
            progress: missionConfig.bonus.id === "quickFinish" ? missionConfig.timer : 0,
            completed: false,
        };

        if (missionConfig.route?.length) state.mission.to = missionConfig.route[0];
        // A pickup mission seeds at least as many pickups as it asks for.
        missionPickups = missionConfig.pickupSeed ? seedMissionDistrictPickups(missionDistrict, Math.max(missionConfig.pickupSeed, missionConfig.target), stage) : [];
        // The mission's heat is a trigger: at the start, or once the cargo is on board (GP-HEAT-1).
        state.mission.minimumHeat = missionConfig.minimumHeat ?? 0;
        state.mission.heatOn = missionConfig.heatOn ?? "onStart";
        raiseMissionHeat("onStart");
        if (missionConfig.bossType) spawnMissionBoss(missionConfig, missionDistrict);
        applyTravelFloor();
        updateMissionBonusProgress();
    }

    function raiseMissionHeat(trigger) {
        const mission = state.mission;
        if (mission.heatOn !== trigger || mission.minimumHeat <= state.wanted.level) return;
        updateWanted(mission.minimumHeat);
        notify(`Auftrag: Die Polizei ist alarmiert (Heat ${mission.minimumHeat}).`, { priority: "critical", duration: 2.6, key: "mission-heat" });
    }

    /** Seconds the mission's legs take at MISSION_PACE (0 for a pursuit: it has no place). */
    function travelSeconds() {
        const mission = state.mission;
        const start = state.player;
        if (mission.type === "delivery" || mission.type === "heist") return gridLength([start, mission.from, mission.to]) / MISSION_PACE;
        if (mission.type === "checkpoint") return gridLength([start, ...mission.route]) / MISSION_PACE;
        if (mission.type === "escape") return gridLength([start, mission.to]) / MISSION_PACE;
        if (mission.type === "pickup") return gridLength([start, ...tourFrom(start, missionPickups)]) / MISSION_PACE;
        if (mission.type === "bossArmored") return gridLength([start, mission.from, mission.to]) / MISSION_PACE + TRANSPORTER_EXTRA;
        if (mission.type === "bossHeli") return Math.max(missionBoss.maxSurviveTime, gridLength([start, mission.to]) / MISSION_PACE);
        if (mission.type === "bossBlockade") return gridLength([start, ...missionBoss.checkpoints, getPoi("safehouse")]) / MISSION_PACE;
        return 0;
    }

    /** Raises the timer to the travel floor of the 640 m city (never lowers it). */
    function applyTravelFloor() {
        const seconds = travelSeconds();
        if (seconds <= 0) return;
        const floor = Math.ceil((seconds + MISSION_SLACK) * (state.modifiers.timeAttack ? TIME_ATTACK_FLOOR : 1));
        if (floor <= state.mission.timer) return;
        state.mission.timer = floor;
        state.mission.startTimer = floor;
    }

    function failMission() {
        const mission = state.mission;
        mission.failed = true;
        mission.failTimer = 8;
        mission.failCost = Math.round(60 + mission.stage * 12);
        clearBoss();
        audio?.denied?.();
        spawnPopup("MISSION GESCHEITERT", "bounty");
        notify(`Zeit abgelaufen. [X] Erneut für $${mission.failCost}, sonst geht es in ${mission.failTimer}s weiter.`, { priority: "critical", duration: 8, key: "mission" });
    }

    function retryMission() {
        const mission = state.mission;
        if (!spendCash(mission.failCost)) {
            notify(`Zu wenig Cash für einen neuen Versuch ($${mission.failCost}).`, { priority: "critical", duration: 1.8, key: "mission-retry" });
            audio?.denied?.();
            return;
        }
        set(mission.stage, { keepModifier: state.modifiers.id ?? null });
        notify("Neuer Versuch. Gleiche Mission, gleiche Regeln.", { duration: 2, key: "mission" });
    }

    function update(dt) {
        if (state.mission.failed) {
            state.mission.failTimer -= dt;
            if (state.mission.failTimer <= 0 && state.running) {
                notify("Mission übersprungen. Nächster Auftrag.", { duration: 2, key: "mission" });
                advance();
            }
            return;
        }
        state.mission.timer -= dt;
        updateMissionBonusProgress();
        updateMissionBoss(dt);
        if (state.modifiers.forcedPursuit && state.wanted.level < 2) updateWanted(2);
        if (state.mission.timer <= 0) {
            failMission();
            return;
        }

        if (state.mission.type === "delivery") {
            if (!state.mission.cargo && distanceTo(state.mission.from.x, state.mission.from.z) < CONFIG.map.poiRadius) {
                state.mission.cargo = true;
                notify("Paket geladen. Ziel aktualisiert.", { duration: 2.2, key: "mission-step" });
                raiseMissionHeat("onCargo");
            }
            if (state.mission.cargo && distanceTo(state.mission.to.x, state.mission.to.z) < CONFIG.map.poiRadius) {
                state.mission.turnInReady = true;
            }
        }

        if (state.mission.type === "checkpoint") {
            const target = state.mission.route[state.mission.routeIndex];
            if (target && distanceTo(target.x, target.z) < CONFIG.map.poiRadius) {
                state.mission.progress += 1;
                state.mission.routeIndex += 1;
                state.mission.to = state.mission.route[state.mission.routeIndex] ?? target;
                addScore(120 + state.mission.stage * 10);
                notify(target ? `${target.name} passiert. Nächster Marker aktualisiert.` : "Checkpoint passiert.", { duration: 1.6, key: "mission-step" });
                if (state.mission.progress >= state.mission.target) complete();
            }
        }

        if (state.mission.type === "heist") {
            if (!state.mission.cargo && distanceTo(state.mission.from.x, state.mission.from.z) < CONFIG.map.poiRadius) {
                state.mission.cargo = true;
                raiseMissionHeat("onCargo");
                updateWanted(Math.max(state.wanted.level, 4));
                notify("Beute geladen, Alarm ausgelöst. Bring sie ins Safehouse.", { priority: "critical", duration: 2.6, key: "mission-step" });
            }
            if (state.mission.cargo && distanceTo(state.mission.to.x, state.mission.to.z) < CONFIG.map.poiRadius) {
                state.mission.turnInReady = true;
            }
        }

        if (state.mission.type === "escape") {
            if (state.wanted.level < 1) updateWanted(1);
            if (distanceTo(state.mission.to.x, state.mission.to.z) < CONFIG.map.poiRadius) {
                state.mission.turnInReady = true;
            }
        }
    }

    function complete() {
        if (state.mission.failed) return;
        updateMissionBonusProgress();
        const bonus = state.mission.bonus;
        const bonusAchieved = Boolean(bonus?.completed);
        const baseReward = 850 + state.mission.stage * 230 + (state.mission.type === "heist" ? 600 : 0) + (state.mission.isBoss ? 520 : 0);
        const hotMultiplier = state.mission.cashoutMultiplier ?? 1;
        const reward = Math.round(baseReward * hotMultiplier * (state.modifiers.reward ?? 1));
        addScore(reward, true);
        const cashGain = addCash(Math.floor(reward * 0.34));
        let bonusCash = 0;
        if (bonusAchieved) {
            addScore(bonus.reward, true);
            bonusCash = addCash(Math.round(bonus.reward * 0.72));
        }
        let chainCash = 0;
        if (state.mission.chainStep === state.mission.chainLength) {
            addScore(340 + state.mission.stage * 45, true);
            chainCash = addCash(180 + state.mission.stage * 35);
        }
        if (state.mission.type === "escape" || state.mission.type === "bossHeli") {
            updateWanted(Math.max(0, state.wanted.level - 2), "mission");
        }
        state.player.nitro = Math.min(getNitroMax(), state.player.nitro + 30);
        addReputation(state.mission.districtId, state.mission.isBoss ? REPUTATION_GAINS.boss : REPUTATION_GAINS.mission);
        state.stats.missions += 1;
        state.lifetime.missions += 1;
        if (state.wanted.level <= 2) state.stats.missionsLowHeat += 1;
        refreshProgress();
        audio?.mission();
        const missionName = state.mission.chainName;
        const statusParts = [`${missionName} abgeschlossen.`, `Beute +$${cashGain}`];
        if (hotMultiplier > 1) statusParts.push(`Hot Drop x${hotMultiplier.toFixed(2)}`);
        if ((state.modifiers.reward ?? 1) > 1) statusParts.push(`${state.modifiers.label} x${state.modifiers.reward.toFixed(2)}`);
        if (bonusCash > 0) statusParts.push(`Bonus +$${bonusCash}`);
        if (chainCash > 0) statusParts.push(`Chain +$${chainCash}`);
        notify(statusParts.join(" "), { duration: 3, key: "mission" });
        advance();
    }

    function missionHelpers(districtId) {
        const district = districtById(districtId) ?? DISTRICTS[0];
        // Old-map places of one mission land on distinct anchors (a delivery never starts at its drop).
        const used = new Set();
        return {
            getPoi,
            anchor: () => createDistrictAnchor(district),
            route: (count) => getDistrictWaypointRoute(districtId, count, state.mission.stage),
            legacy: (spec) => {
                const anchor = legacyPoint(anchors, spec.x, spec.z, "missionPoint", { exclude: used });
                used.add(anchor.id);
                return { ...anchor, name: spec.name ?? anchor.name };
            },
        };
    }

    function buildMissionConfig(stage, districtId, chainStage) {
        const chain = byDistrict(MISSION_CHAINS, districtId) ?? MISSION_CHAINS.downtown;
        return resolveMission(chain[chainStage] ?? chain[0], stage, missionHelpers(districtId));
    }

    /** The last step of every chain rolls a modifier (kept on a retry) that pays a reward bonus. */
    function applyMissionModifier(config, chainStage, boss, keepId) {
        const modifiers = state.modifiers;
        modifiers.nightOnly = false;
        modifiers.noBrake = false;
        modifiers.forcedPursuit = false;
        modifiers.timeAttack = false;
        modifiers.label = "";
        modifiers.reward = 1;
        if (boss) return config;
        const rolled = keepId !== undefined ? keepId : chainStage === CHAIN_LENGTH - 1 ? MISSION_MODIFIERS[Math.floor(random() * MISSION_MODIFIERS.length)].id : null;
        const modifier = MISSION_MODIFIERS.find((entry) => entry.id === rolled);
        modifiers.id = modifier?.id ?? null;
        if (!modifier) return config;
        modifiers[modifier.id] = true;
        modifiers.label = modifier.label;
        modifiers.reward = modifier.reward;
        if (modifier.id === "timeAttack") config.timer = Math.round(config.timer * 0.7);
        if (modifier.id === "forcedPursuit") config.minimumHeat = Math.max(config.minimumHeat ?? 0, 3);
        // "nightOnly" needs no time change any more: every run is a night (permanent night, Phase 3).
        return config;
    }

    /** The district's hub: its mission anchor nearest the district centre. */
    function createDistrictAnchor(district) {
        const hub = anchorsOfKind(anchors, "missionPoint", district.id)[0];
        return { ...hub, name: `${district.name} Zone` };
    }

    function getDistrictWaypointRoute(districtId, count, stage) {
        const points = missionPointsFor(districtId);
        const route = [];
        for (let index = 0; index < count; index += 1) {
            const point = points[(stage + index) % points.length];
            route.push({ ...point });
        }
        return route;
    }

    /**
     * Mission pickups on the district's road spots (world/anchors.js eventSpots) within MISSION_PICKUP_RANGE of
     * the player, else the nearest spots. Returns the pickups it created.
     */
    function seedMissionDistrictPickups(district, count, stage) {
        const preferred = Object.entries(district.pickupWeights ?? {})
            .sort((left, right) => right[1] - left[1])
            .map(([key]) => key)
            .filter((type) => type !== "intel" && type !== "emp");
        const spots = pickupSpots(district, count);
        const created = [];
        // Make room: the pickups farthest from the player give way to the mission's own.
        const limit = CONFIG.pickups.maxCount + 4;
        while (pickups.length && pickups.length + spots.length > limit) {
            let far = 0;
            for (let i = 1; i < pickups.length; i += 1) {
                if (distanceTo(pickups[i].x, pickups[i].z) > distanceTo(pickups[far].x, pickups[far].z)) far = i;
            }
            pickups.splice(far, 1);
        }
        for (let index = 0; index < spots.length; index += 1) {
            if (pickups.length >= limit) break;
            const type = preferred[index % preferred.length] ?? "cash";
            const pickup = createPickupAt(type, spots[index].x, spots[index].z, district);
            if (!pickup) continue;
            // Kept while this stage runs, however far away (game/pickups.js updatePickups).
            pickup.missionStage = stage;
            created.push(pickup);
        }
        return created;
    }

    function pickupSpots(district, count) {
        const [near, far] = MISSION_PICKUP_RANGE;
        const spots = anchorsOfKind(anchors, "eventSpot", district.id).map((spot) => ({ spot, d: distanceTo(spot.x, spot.z) }));
        const band = spots.filter((entry) => entry.d >= near && entry.d <= far);
        for (let i = band.length - 1; i > 0; i -= 1) {
            const j = Math.floor(random() * (i + 1));
            [band[i], band[j]] = [band[j], band[i]];
        }
        const rest = spots.filter((entry) => !band.includes(entry)).sort((left, right) => left.d - right.d);
        return [...band, ...rest].slice(0, count).map((entry) => entry.spot);
    }

    function updateMissionBonusProgress() {
        const bonus = state.mission.bonus;
        if (!bonus) return;
        if (bonus.id === "quickFinish") {
            bonus.progress = Math.max(0, Math.ceil(state.mission.timer));
            bonus.completed = bonus.progress >= bonus.target;
            return;
        }
        if (bonus.id === "highHeat") {
            bonus.progress = Math.min(bonus.target, state.wanted.level);
            bonus.completed = state.wanted.level >= bonus.target;
            return;
        }
        if (bonus.id === "shortcut") {
            bonus.progress = Math.min(bonus.target, state.mission.shortcutEntries);
            bonus.completed = state.mission.shortcutEntries >= bonus.target;
            return;
        }
        if (bonus.id === "noRepair") {
            bonus.progress = state.mission.repairCount === 0 ? 1 : 0;
            bonus.completed = state.mission.repairCount === 0;
            return;
        }
        bonus.progress = state.mission.collisionCount === 0 ? 1 : 0;
        bonus.completed = state.mission.collisionCount === 0;
    }

    function canCashOutMission() {
        return state.mission.turnInReady && currentMissionTurnInTarget();
    }

    function currentMissionTurnInTarget() {
        return state.mission.to ?? null;
    }

    function pushMissionCashout() {
        const nextTier = state.mission.riskLevel + 1;
        state.mission.riskLevel = nextTier;
        state.mission.turnInReady = false;
        state.mission.cashoutMultiplier = 1 + nextTier * 0.35;
        updateWanted(Math.min(5, state.wanted.level + 1));
        const nextTarget = chooseHotDropTarget(state.mission.districtId, state.mission.to);
        // Enough time to reach the next drop in the 640 m city.
        const travel = nextTarget ? gridLength([state.player, nextTarget]) / MISSION_PACE + 4 : 0;
        state.mission.timer += Math.max(10 + nextTier * 2, travel);
        if (nextTarget) state.mission.to = nextTarget;
        notify(`Hot Drop verlängert. Multiplikator x${state.mission.cashoutMultiplier.toFixed(2)}. Heat steigt.`, { duration: 2.2, key: "mission-step" });
        audio?.upgrade();
    }

    function chooseHotDropTarget(districtId, previousTarget) {
        const options = [...missionPointsFor(districtId), ...anchors.pois].filter((target) => {
            if (!previousTarget) return true;
            return distanceSq(target.x, target.z, previousTarget.x, previousTarget.z) > 18 * 18;
        });
        if (!options.length) return previousTarget;
        const target = options[Math.floor(random() * options.length)];
        return { ...target };
    }

    function spawnMissionBoss(config, district) {
        if (config.bossType === "armoredTransporter") {
            // On a straight Foundry road near the player (the old random street could lie 400 m away).
            const site = transporterSite(district);
            const axis = site.axis;
            const direction = random() < 0.5 ? -1 : 1;
            const x = site.x;
            const z = site.z;
            const model = { ...CAR_MODELS[3], name: "APC Van", color: "#626b76", trim: "#171b21", width: 2.38, length: 5.3 };
            // Amber escort headlights through the shared NPC headlight material; LOD chosen per frame.
            const mesh = createCar(model, sharedMaterials, { bodyColor: model.color, trimColor: model.trim, headlightColor: "#ffc64d", lod: "low" });
            mesh.position.set(x, 0.38, z);
            mesh.rotation.y = axisYaw(axis, direction);
            scene.add(mesh);
            missionBoss = {
                type: "armoredTransporter",
                mesh,
                x,
                z,
                rotation: mesh.rotation.y,
                axis,
                direction,
                speed: 6.8,
                hackProgress: 0,
                hacked: false,
            };
            savePose(missionBoss);
            state.mission.from = { name: "APC Van", x, z };
            state.mission.to = { ...getPoi("safehouse") };
            notify("Boss-Dispatch: Gepanzerter Transporter gesichtet.", { priority: "critical", duration: 2.4, key: "boss" });
            return;
        }

        if (config.bossType === "helicopterHunt") {
            missionBoss = {
                type: "helicopterHunt",
                surviveTime: 18,
                maxSurviveTime: 18,
            };
            state.mission.progress = 0;
            state.mission.target = 18;
            notify("Boss-Dispatch: Helikopter setzt zur Volljagd an.", { priority: "critical", duration: 2.4, key: "boss" });
            return;
        }

        const blockers = [];
        // The old barrier spots, remapped to straight road sites in the Docks; a barrier lies across its road.
        const barrierPoints = legacyPoints(anchors, BLOCKADE_POINTS, "bossSite");
        for (const point of barrierPoints) {
            const mesh = createRoadblockMesh(point.axis);
            mesh.position.set(point.x, 0.14, point.z);
            scene.add(mesh);
            const blocker = { mesh, x: point.x, z: point.z, radius: 4.2, life: 62, cooldown: 0, bossOwned: true };
            roadblocks.push(blocker);
            blockers.push(blocker);
        }
        missionBoss = {
            type: "harborBlockade",
            blockers,
            checkpoints: barrierPoints.map((point) => ({ id: point.id, name: point.name, x: point.x, z: point.z })),
            checkpointIndex: 0,
        };
        state.mission.to = { ...missionBoss.checkpoints[0] };
        state.mission.progress = 0;
        state.mission.target = missionBoss.checkpoints.length;
        notify("Boss-Dispatch: Hafenblockade aktiv. Durchbruch markieren.", { priority: "critical", duration: 2.4, key: "boss" });
    }

    /** The district's straight road site nearest the player but at least TRANSPORTER_MIN_DISTANCE away. */
    function transporterSite(district) {
        const sites = anchorsOfKind(anchors, "bossSite", district.id);
        let best = sites[0];
        let bestD = Infinity;
        for (const site of sites) {
            const d = distanceTo(site.x, site.z);
            if (d >= TRANSPORTER_MIN_DISTANCE && d < bestD) {
                bestD = d;
                best = site;
            }
        }
        return best;
    }

    function updateMissionBoss(dt) {
        if (!missionBoss) return;

        if (missionBoss.type === "armoredTransporter") {
            const move = missionBoss.speed * missionBoss.direction * dt;
            if (missionBoss.axis === "x") missionBoss.x += move;
            else missionBoss.z += move;
            const bounds = districtBounds("foundry");
            const minX = bounds.minX + 4;
            const maxX = bounds.maxX - 4;
            const minZ = bounds.minZ + 4;
            const maxZ = bounds.maxZ - 4;
            if (missionBoss.x <= minX || missionBoss.x >= maxX) {
                missionBoss.direction *= -1;
                missionBoss.x = clamp(missionBoss.x, minX, maxX);
            }
            if (missionBoss.z <= minZ || missionBoss.z >= maxZ) {
                missionBoss.direction *= -1;
                missionBoss.z = clamp(missionBoss.z, minZ, maxZ);
            }
            // The mesh follows in syncVisuals (interpolated between steps).
            missionBoss.rotation = axisYaw(missionBoss.axis, missionBoss.direction);
            state.mission.from = { name: "APC Van", x: missionBoss.x, z: missionBoss.z };

            if (!missionBoss.hacked) {
                const close = distanceTo(missionBoss.x, missionBoss.z) < 8.5;
                missionBoss.hackProgress = close ? Math.min(4.5, missionBoss.hackProgress + dt) : Math.max(0, missionBoss.hackProgress - dt * 0.45);
                state.mission.progress = Math.round((missionBoss.hackProgress / 4.5) * 100);
                state.mission.target = 100;
                if (close) state.actionPrompt = "Bleib dran: Transporter wird aufgebrochen";
                if (missionBoss.hackProgress >= 4.5) {
                    missionBoss.hacked = true;
                    state.mission.cargo = true;
                    state.mission.progress = 1;
                    state.mission.target = 1;
                    state.mission.from = null;
                    state.mission.to = { ...getPoi("safehouse") };
                    notify("Transporter geknackt. Bring die Fracht zum Safehouse.", { duration: 2.4, key: "boss" });
                    raiseMissionHeat("onCargo");
                }
            } else if (distanceTo(state.mission.to.x, state.mission.to.z) < CONFIG.map.poiRadius) {
                state.mission.turnInReady = true;
            }
            return;
        }

        if (missionBoss.type === "helicopterHunt") {
            updateWanted(Math.max(state.wanted.level, 5));
            missionBoss.surviveTime = Math.max(0, missionBoss.surviveTime - dt);
            state.mission.progress = Math.round((missionBoss.maxSurviveTime - missionBoss.surviveTime) * 10);
            state.mission.target = Math.round(missionBoss.maxSurviveTime * 10);
            if (missionBoss.surviveTime <= 0 && distanceTo(state.mission.to.x, state.mission.to.z) < CONFIG.map.poiRadius) {
                state.mission.turnInReady = true;
            }
            if (missionBoss.surviveTime > 0) {
                state.mission.description = `Ueberlebe im Suchlicht. Noch ${Math.ceil(missionBoss.surviveTime)}s, dann zum Safehouse.`;
            }
            return;
        }

        if (missionBoss.type === "harborBlockade") {
            const nextCheckpoint = missionBoss.checkpoints[missionBoss.checkpointIndex];
            if (nextCheckpoint) {
                state.mission.to = { ...nextCheckpoint };
                if (distanceTo(nextCheckpoint.x, nextCheckpoint.z) < CONFIG.map.poiRadius) {
                    missionBoss.checkpointIndex += 1;
                    state.mission.progress += 1;
                    spawnParticle(nextCheckpoint.x, nextCheckpoint.z, "#ff9c45", 18);
                    notify(`${nextCheckpoint.name} durchbrochen.`, { duration: 1.8, key: "boss" });
                    if (missionBoss.checkpointIndex >= missionBoss.checkpoints.length) {
                        state.mission.to = { ...getPoi("safehouse") };
                        state.mission.description = "Blockade offen. Bring den Run jetzt ins Safehouse.";
                    }
                }
            } else if (distanceTo(state.mission.to.x, state.mission.to.z) < CONFIG.map.poiRadius) {
                state.mission.turnInReady = true;
            }
        }
    }

    function clearBoss() {
        if (!missionBoss) return;
        if (missionBoss.mesh) removeMesh(missionBoss.mesh);
        if (missionBoss.blockers) {
            for (const blocker of missionBoss.blockers) {
                // An expired blocker already gave its mesh back to the pool, which may have reissued it.
                const roadblockIndex = roadblocks.indexOf(blocker);
                if (roadblockIndex < 0) continue;
                removeMesh(blocker.mesh);
                roadblocks.splice(roadblockIndex, 1);
            }
        }
        missionBoss = null;
    }

    function interact(input) {
        if (state.mission.failed) {
            if (input.consume("x")) retryMission();
            return;
        }
        if (!canCashOutMission()) return;
        const target = currentMissionTurnInTarget();
        if (!target) return;

        const dist = distanceTo(target.x, target.z);
        const inZone = dist < CONFIG.map.poiRadius;
        if (inZone) {
            const nextHot = state.mission.riskLevel < state.mission.maxRiskLevel
                ? ` | Weiterziehen für x${(state.mission.cashoutMultiplier + 0.35).toFixed(2)}`
                : "";
            state.actionPrompt = `E Auftrag abgeben${nextHot}`;
            if (input.consume("e")) {
                complete();
                return;
            }
        }

        if (state.mission.turnInReady && !inZone && dist > CONFIG.map.poiRadius * 2.1 && state.mission.riskLevel < state.mission.maxRiskLevel) {
            pushMissionCashout();
        }
    }

    function getMissionNavigationTarget() {
        if (state.mission.type === "checkpoint") return state.mission.route[state.mission.routeIndex] ?? state.mission.to;
        return state.mission.to ?? state.mission.from ?? null;
    }

    /** The boss that drives (armored transporter) for the interpolated mesh sync, else null. */
    function mover() {
        return missionBoss?.type === "armoredTransporter" ? missionBoss : null;
    }

    return { start, set, update, complete, interact, clearBoss, mover, retry: retryMission, getNavigationTarget: getMissionNavigationTarget, currentTurnInTarget: currentMissionTurnInTarget, getDistrictWaypointRoute };
}
