/**
 * Declarative job data and the pure rules around it (Phase 6c). Numbers can be scaled by stage:
 * { base, perStage, cap } = base + min(cap, stageScale * perStage). Places name a kind of anchor, never a
 * coordinate: "district" is a road point of the job's district, "far" one of any district, "hideout" the safehouse.
 * The garage is never a job target (it owns the E key).
 */

export const JOB_CHAIN_LENGTH = 3;
/** A boss comes as an extra stage after every second finished chain (GP-DEAD-MISSIONS). */
export const CHAINS_PER_BOSS = 2;
export const JOB_DISTRICT_ORDER = ["core", "foundry", "hillside", "docks", "oldtown"];

/** Timer (BAL-TIMER-1): pathLength / (JOB_PACE * JOB_VREF) + slack. JOB_VREF is the top speed of a stock car. */
export const JOB_VREF = 19;
export const JOB_PACE = 0.6;
/** Share of the timer that has to be left for the quick-finish bonus. */
export const QUICK_FINISH_SHARE = 0.3;
/** Time-attack modifier: this share of the normal timer. */
export const TIME_ATTACK_FACTOR = 0.8;

/** Hand-in: the player has to be slower than this inside the zone (GP-HOTDROP-1). */
export const HANDIN_SPEED = 5;
/** Getaway: seconds without being seen before the way out opens (GP-ESCAPE-MISSION). */
export const GETAWAY_LOSE_SECONDS = 3;
/** A getaway nobody ever spotted counts as lost track of after this many seconds. */
export const GETAWAY_UNSPOTTED_SECONDS = 25;
/** Heist: seconds standing at the vault. */
export const HEIST_CRACK_SECONDS = 2.5;
/** A blockade breaks only for a car at least this fast (m/s); the checkpoint lies this far behind it (m). */
export const BREACH_SPEED = 10;
export const BREACH_CHECKPOINT = 7;

/**
 * Job cash (BAL-REWARD-1): JOB_CASH_FACTOR of the job's pay, which grows slower than its score (jobReward), so a
 * night's income stays in proportion to the prices. src/economy.js models a night with the same functions.
 */
export const JOB_CASH_FACTOR = 0.5;
export const JOB_PAY = { base: 640, perStage: 40, boss: 520, chainBase: 80, chainPerStage: 10 };

export const JOBS = [
    {
        id: "courier",
        type: "courier",
        title: "Kurier",
        description: "Hol das Paket und liefere es ab.",
        from: "district",
        to: "district",
        maxRiskLevel: 3,
        bonus: { id: "quickFinish", label: "Tempo-Bonus", description: "Mit Zeitreserve abgeben.", reward: 220 },
    },
    {
        id: "getaway",
        type: "getaway",
        title: "Getaway",
        description: "Erst die Verfolger abhängen, dann raus zum Treffpunkt.",
        to: "far",
        minimumHeat: { base: 2, perStage: 1, cap: 1 },
        heatReason: "Fluchtwagen erkannt, die Polizei ist dran.",
        extraTime: 30,
        maxRiskLevel: 1,
        bonus: { id: "quickFinish", label: "Schneller Abgang", description: "Früh raus sein.", reward: 280 },
    },
    {
        id: "heist",
        type: "heist",
        title: "Heist",
        description: "Halte am Tresor an und bring die Beute ins Versteck.",
        from: "district",
        to: "hideout",
        minimumHeat: 3,
        heatOn: "onCargo",
        heatReason: "Alarm am Tresor ausgelöst.",
        extraTime: 4,
        rewardBonus: 600,
        maxRiskLevel: 2,
        bonus: { id: "noCrash", label: "Keine Dellen", description: "Ohne Einschlag rausfahren.", reward: 300 },
    },
    {
        id: "convoy",
        type: "convoy",
        title: "Konvoi-Überfall",
        description: "Ramm den Konvoi-Wagen dreimal und bring die Ladung ins Versteck.",
        to: "hideout",
        extraTime: 35,
        maxRiskLevel: 2,
        bonus: { id: "noRepair", label: "Werkstattverbot", description: "Keine Garage während des Auftrags.", reward: 260 },
    },
    {
        id: "order",
        type: "order",
        title: "Auto auf Bestellung",
        description: "Halte am bestellten Wagen und bring ihn zum Käufer.",
        from: "district",
        to: "far",
        minimumHeat: 2,
        heatOn: "onCargo",
        heatReason: "Der Besitzer meldet den Wagen gestohlen.",
        extraTime: 3,
        maxRiskLevel: 2,
        bonus: { id: "noCrash", label: "Lackschonend", description: "Ohne Einschlag zum Käufer.", reward: 280 },
    },
];

/** Their own job tier, scheduled by the bossCounter. */
export const BOSS_JOBS = [
    {
        id: "bossArmored",
        type: "bossArmored",
        title: "Boss: Gepanzerter Transporter",
        description: "Bleib am Transporter, brich ihn auf und bring die Fracht heim.",
        districtId: "foundry",
        to: "hideout",
        minimumHeat: 4,
        heatOn: "onCargo",
        heatReason: "Der Transporter funkt Alarm.",
        extraTime: 20,
        boss: true,
        maxRiskLevel: 3,
        bonus: { id: "highHeat", label: "Großwild", description: "Mit Heat 4+ abgeben.", target: 4, reward: 420 },
    },
    {
        id: "bossHeli",
        type: "bossHeli",
        title: "Boss: Helikopterjagd",
        description: "Halte die Jagd aus, dann tauch im Versteck ab.",
        districtId: "core",
        to: "hideout",
        minimumHeat: 5,
        heatReason: "Der Helikopter ruft alle Einheiten.",
        surviveTime: 18,
        boss: true,
        maxRiskLevel: 2,
        bonus: { id: "quickFinish", label: "Aus dem Licht", description: "Finde früh den Ausstieg.", reward: 400 },
    },
    {
        id: "bossBlockade",
        type: "bossBlockade",
        title: "Boss: Hafenblockade",
        description: "Brich mit Schwung durch beide Sperren und bring den Run heim.",
        districtId: "docks",
        to: "hideout",
        minimumHeat: 4,
        heatReason: "Die Blockade steht, die Polizei wartet.",
        boss: true,
        maxRiskLevel: 2,
        bonus: { id: "noCrash", label: "Sauberer Durchbruch", description: "Ohne Einschlag durch die Blockade.", target: 1, reward: 430 },
    },
];

// The last step of every chain rolls one of these; the reward multiplier applies to the cash-out.
export const JOB_MODIFIERS = [
    { id: "nightOnly", label: "Nachtfahrt", reward: 1.25 },
    { id: "noBrake", label: "Keine Bremse", reward: 1.35 },
    { id: "forcedPursuit", label: "Erzwungene Verfolgung", reward: 1.3 },
    { id: "timeAttack", label: "Zeitangriff", reward: 1.4 },
];

/** A district's own names for the jobs; a job without an entry keeps the common text. Old Town has its own. */
export const DISTRICT_JOB_TEXT = {
    oldtown: {
        courier: { title: "Gassenpost", description: "Hol den Umschlag aus der Altstadt und bring ihn weiter." },
        getaway: { title: "Gassenflucht", description: "Verlier die Verfolger in der Altstadt, dann raus zum Treffpunkt." },
        heist: { title: "Pfandhaus-Bruch", description: "Halte am Pfandhaus an und bring die Beute ins Versteck." },
        convoy: { title: "Antiquitäten-Transport", description: "Ramm den Kunsttransporter dreimal und bring die Ware ins Versteck." },
        order: { title: "Oldtimer auf Bestellung", description: "Halte am bestellten Klassiker und bring ihn zum Sammler." },
    },
};

/** The heat a job asks for at `stage`; the forced-pursuit modifier raises it to at least 3. */
export function jobMinimumHeat(entry, stage, modifierId = null) {
    const heat = scaleValue(entry.minimumHeat, Math.floor((stage - 1) / 3)) ?? 0;
    return modifierId === "forcedPursuit" ? Math.max(heat, 3) : heat;
}

/** Cash a finished job pays before the hot-drop, modifier and district multipliers. */
export const jobCash = (stage, job) => Math.floor(jobPay(stage, job) * JOB_CASH_FACTOR);

export const findJob = (id) => JOBS.find((job) => job.id === id) ?? BOSS_JOBS.find((job) => job.id === id) ?? null;

export function scaleValue(value, stageScale) {
    if (value === undefined || value === null || typeof value === "number") return value;
    return value.base + Math.min(value.cap ?? Infinity, stageScale * (value.perStage ?? 1));
}

const stageScaleOf = (stage) => Math.floor((stage - 1) / 3);

/**
 * District a new run starts in (PROG-DISTRICT-1): the chosen one, else the one with the lowest reputation
 * (ties: JOB_DISTRICT_ORDER).
 */
export function startDistrictFor(reputation = {}, chosen = null) {
    if (JOB_DISTRICT_ORDER.includes(chosen)) return chosen;
    return JOB_DISTRICT_ORDER.reduce((best, id) => ((reputation[id] ?? 0) < (reputation[best] ?? 0) ? id : best));
}

/**
 * What the schedule plays next. `chainIndex` counts the regular jobs already left, `bossCounter` the bosses.
 * The job types rotate independently of the chain of three, so every type turns up in every chain position.
 */
export function jobSlot(chainIndex, bossCounter, startDistrictId = JOB_DISTRICT_ORDER[0]) {
    if (Math.floor(chainIndex / (JOB_CHAIN_LENGTH * CHAINS_PER_BOSS)) > bossCounter) {
        const job = BOSS_JOBS[bossCounter % BOSS_JOBS.length];
        return { boss: true, jobId: job.id, districtId: job.districtId, chainStage: 0 };
    }
    return {
        boss: false,
        jobId: JOBS[chainIndex % JOBS.length].id,
        districtId: JOB_DISTRICT_ORDER[(Math.max(0, JOB_DISTRICT_ORDER.indexOf(startDistrictId)) + Math.floor(chainIndex / JOB_CHAIN_LENGTH)) % JOB_DISTRICT_ORDER.length],
        chainStage: chainIndex % JOB_CHAIN_LENGTH,
    };
}

/**
 * Turns a declarative entry into a job config.
 * `helpers`: { place(spec, avoid) } with avoid = places already taken by this job.
 */
export function resolveJob(entry, stage, helpers) {
    const stageScale = stageScaleOf(stage);
    const { from, to, minimumHeat, ...rest } = entry;
    const config = { ...rest, stage };
    if (minimumHeat !== undefined) config.minimumHeat = scaleValue(minimumHeat, stageScale);
    if (from) config.from = helpers.place(from, []);
    if (to) config.to = helpers.place(to, config.from ? [config.from] : []);
    return config;
}

/** Seconds of spare time; less on later stages. */
export const jobSlack = (stage) => Math.max(6, 14 - stageScaleOf(stage) * 2);

/** The timer of a route of `pathLength` m; `extra` covers what is not driving (cracking, chasing, shaking off). */
export function jobTimer(pathLength, stage, { extra = 0, timeAttack = false } = {}) {
    const seconds = pathLength / (JOB_PACE * JOB_VREF) + jobSlack(stage) + extra;
    return Math.ceil(seconds * (timeAttack ? TIME_ATTACK_FACTOR : 1));
}

/** Score of a finished job before the hot-drop and modifier multipliers. */
export function jobReward(stage, job) {
    return 850 + stage * 230 + (job?.rewardBonus ?? 0) + (job?.boss ? 520 : 0);
}

/** Cash base of a finished job before the multipliers and JOB_CASH_FACTOR. */
export function jobPay(stage, job) {
    return JOB_PAY.base + stage * JOB_PAY.perStage + (job?.rewardBonus ?? 0) + (job?.boss ? JOB_PAY.boss : 0);
}

/** Cash for finishing a chain without a failure. */
export const jobChainCash = (stage) => JOB_PAY.chainBase + stage * JOB_PAY.chainPerStage;
