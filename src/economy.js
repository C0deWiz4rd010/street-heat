import { CAR_MODELS, CASH_REWARDS, CONFIG, CONTRACTS, DISTRICTS, EVENT_TUNING, PICKUP_TYPES, RACE, UPGRADES, WORLD_EVENTS } from "./config.js";
import { JOB_CASH_FACTOR, findJob, jobChainCash, jobPay, jobSlot } from "./data/jobs.js";

/** Nitro capacity grows 18 per upgrade level. One formula for the game and the HUD. */
export const UPGRADE_CAPACITY_STEP = 18;
/**
 * Armor works in one place (player.damage, BAL-ARMOR-1): each level takes 8 % off every hit and adds 12 HP.
 * Together that caps max armor at about 2.2x the effective HP of a stock car (148 HP / 0.68).
 */
export const ARMOR_HEALTH_STEP = 12;
export const ARMOR_MITIGATION_PER_LEVEL = 0.08;
export const maxHealth = (upgrades) => CONFIG.player.maxHealth + (upgrades?.armor ?? 0) * ARMOR_HEALTH_STEP;
export const nitroCapacity = (upgrades) => CONFIG.player.nitroMax + (upgrades?.nitro ?? 0) * UPGRADE_CAPACITY_STEP;
/** Share of a raw hit that gets through the armor (1 at level 0, 0.68 at level 4). */
export const armorDamageFactor = (armorLevel) => 1 - (armorLevel ?? 0) * ARMOR_MITIGATION_PER_LEVEL;
/** Effective HP relative to a stock car: max health over the damage share, divided by the base health. */
export const effectiveHealthMultiplier = (armorLevel) => maxHealth({ armor: armorLevel }) / armorDamageFactor(armorLevel) / CONFIG.player.maxHealth;

// The balancing model of one 12-minute night of a decent player. It uses the game's own reward functions and
// tables, so changing a reward there shows up here (scripts/economyTable.mjs prints it).
export const RUN_ASSUMPTIONS = {
    // Finished jobs, played in the order of the schedule (stages 1..jobs).
    jobs: 5,
    bonusChance: 0.5,
    bonusReward: 260,
    cashPickups: 6,
    partsPickups: 3,
    events: 2,
    races: 1,
    raceWinChance: 0.5,
    raceSecondChance: 0.25,
    tags: 3,
    contractChance: 0.5,
    cleanEscapeChance: 0.25,
    districtCashMultiplier: 1.1,
    // Share of the loot that reaches the bank over many nights: busts and wrecks against safehouse and dawn.
    bankedShare: 0.75,
};

/** Expected prize of one race under the given odds (the entry fee not subtracted). */
function racePrize(a) {
    return a.raceWinChance * RACE.payouts[0].cash + a.raceSecondChance * RACE.payouts[1].cash;
}

/** Expected cash of one world event: the districts' spawn weights and multipliers; races count net of the fee. */
export function averageEventCash(a = RUN_ASSUMPTIONS) {
    let total = 0;
    let weights = 0;
    for (const district of DISTRICTS) {
        for (const event of WORLD_EVENTS) {
            const weight = district.eventWeights[event.id] ?? 0;
            const cash = event.kind === "race"
                ? racePrize(a) - RACE.entryFee
                : (event.cash ?? 0) * (district.eventCashMultiplier ?? 1) * EVENT_TUNING.payoutBonus;
            total += weight * cash;
            weights += weight;
        }
    }
    return total / weights;
}

/** The night's income by source: loot (at risk until banked), secured money, fees and what ends up in the bank. */
export function nightIncome(assumptions = RUN_ASSUMPTIONS) {
    const a = { ...RUN_ASSUMPTIONS, ...assumptions };
    let jobs = 0;
    let chains = 0;
    for (let index = 0; index < a.jobs; index += 1) {
        const stage = index + 1;
        const slot = jobSlot(index, 0);
        jobs += Math.floor(jobPay(stage, findJob(slot.jobId)) * JOB_CASH_FACTOR);
        if (slot.chainStage === 2) chains += jobChainCash(stage);
    }
    const plainEvents = WORLD_EVENTS.filter((event) => event.kind !== "race");
    const eventCash = plainEvents.reduce((sum, event) => sum + event.cash, 0) / plainEvents.length * EVENT_TUNING.payoutBonus;
    const loot = {
        jobs,
        bonuses: Math.round(a.jobs * a.bonusChance * a.bonusReward * JOB_CASH_FACTOR),
        chains,
        pickups: a.cashPickups * PICKUP_TYPES.cash.cash + a.partsPickups * PICKUP_TYPES.parts.cash,
        events: Math.round(a.events * eventCash),
        races: Math.round(a.races * racePrize(a)),
        cleanEscape: Math.round(a.cleanEscapeChance * CASH_REWARDS.cleanEscape),
    };
    for (const key of Object.keys(loot)) loot[key] = Math.round(loot[key] * a.districtCashMultiplier);
    const secured = {
        tags: a.tags * CASH_REWARDS.tag,
        contract: Math.round(a.contractChance * CONTRACTS.reduce((sum, contract) => sum + contract.reward, 0) / CONTRACTS.length),
    };
    const fees = a.races * RACE.entryFee;
    const sum = (parts) => Object.values(parts).reduce((total, value) => total + value, 0);
    const banked = Math.round(sum(loot) * a.bankedShare + sum(secured) - fees);
    return { loot, secured, fees, banked };
}

/** Expected banked cash from one night under the given assumptions. */
export function estimateRunCash(assumptions = RUN_ASSUMPTIONS) {
    return nightIncome(assumptions).banked;
}

export function upgradeCost(id, level) {
    return Math.round((UPGRADES[id].baseCost * (1 + level * 0.72 + level * level * 0.18)) / 10) * 10;
}

/** Table of price / expected run cash, one row per purchasable item. */
export function economyTable(assumptions = RUN_ASSUMPTIONS) {
    const perRun = estimateRunCash(assumptions);
    const rows = [];
    for (const car of CAR_MODELS) {
        if (car.unlockCost > 0) rows.push({ item: `Auto ${car.name}`, price: car.unlockCost, runs: car.unlockCost / perRun });
    }
    for (const [id, upgrade] of Object.entries(UPGRADES)) {
        for (let level = 0; level < upgrade.max; level += 1) {
            const price = upgradeCost(id, level);
            rows.push({ item: `${upgrade.label} Stufe ${level + 1}`, price, runs: price / perRun });
        }
    }
    return { perRun, rows };
}
