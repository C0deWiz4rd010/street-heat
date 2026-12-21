import { CAR_MODELS, CONFIG, UPGRADES } from "./config.js";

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

// Balancing assumptions for a "typical" run. The formulas mirror completeMission(), the pickup table
// and the district cash multiplier, so changing a reward in the game shows up here.
export const RUN_ASSUMPTIONS = {
    missions: 3,
    stage: 3,
    bonusChance: 0.5,
    bonusReward: 240,
    cashPickups: 6,
    cashPerPickup: 60,
    partsPickups: 3,
    cashPerPart: 35,
    events: 1,
    eventCash: 260,
    districtCashMultiplier: 1.1,
};

/** Expected cash from one run under the given assumptions. */
export function estimateRunCash(assumptions = RUN_ASSUMPTIONS) {
    const a = { ...RUN_ASSUMPTIONS, ...assumptions };
    const missionReward = 850 + a.stage * 230;
    const perMission = Math.floor(missionReward * 0.34) + a.bonusChance * Math.round(a.bonusReward * 0.72);
    const chain = Math.floor(a.missions / 3) * (180 + a.stage * 35);
    const raw = a.missions * perMission + chain + a.cashPickups * a.cashPerPickup + a.partsPickups * a.cashPerPart + a.events * a.eventCash;
    return Math.round(raw * a.districtCashMultiplier);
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
