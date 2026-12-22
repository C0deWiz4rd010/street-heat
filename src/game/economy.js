import { ACHIEVEMENTS, CONTRACTS, HEAT_TIERS, canonicalDistrictId, districtById } from "../config.js";
import { maxHealth, nitroCapacity } from "../economy.js";
import { registerCombo, tickCombo } from "../scoring.js";
import { reputationTier } from "../progression.js";
import { inRun } from "../core/screens.js";
import { clamp } from "../util/math.js";
import { random } from "../core/rng.js";

/** Score, cash, reputation, contracts and achievements of the running game (formulas: src/economy.js). */
export function createEconomy(ctx) {
    const { state, audio, systems, notify } = ctx;

    /**
     * New run: an unclaimed contract carries its progress into it (and across reloads), else a new one is drawn.
     * Returns the label of a contract that expired because it can no longer be fulfilled, else null.
     */
    function rollContract() {
        const previousContract = CONTRACTS.find((item) => item.id === state.contract.id);
        const open = previousContract && !state.contract.claimed;
        const expired = open && !hasEnoughTags(previousContract, state.contract.progress) ? previousContract.label : null;
        const stillValid = open && isContractAvailable(previousContract, state.contract.progress);
        if (stillValid) {
            state.contract.base = state.contract.progress;
        } else {
            const pool = CONTRACTS.filter((contract) => isContractAvailable(contract));
            state.contract.id = pool[Math.floor(random() * pool.length)].id;
            state.contract.base = 0;
            state.contract.progress = 0;
            state.contract.claimed = false;
        }
        state.contract.completed = false;
        return expired;
    }

    function addScore(amount, missionReward = false, category = missionReward ? "missions" : "other") {
        if (amount <= 0) return 0;
        registerCombo(state.combo, {
            missionReward,
            heatScore: HEAT_TIERS[state.wanted.level].score,
            provokeBonus: (state.provoke?.active ?? 0) > 0 ? 0.5 : 0,
        });
        const gained = amount * state.combo.multiplier;
        state.score += gained;
        state.stats.breakdown[category] = (state.stats.breakdown[category] ?? 0) + gained;
        refreshProgress();
        return gained;
    }

    /** Adds district reputation and announces tier-ups (with their unlock) once. */
    function addReputation(rawDistrictId, amount) {
        // Missions and data may still name an old district (downtown, park, ...): reputation is kept per new id.
        const districtId = canonicalDistrictId(rawDistrictId);
        if (!districtId || amount <= 0) return;
        const before = reputationTier(state.reputation[districtId] ?? 0).index;
        state.reputation[districtId] = (state.reputation[districtId] ?? 0) + amount;
        const after = reputationTier(state.reputation[districtId]);
        if (after.index > before) {
            const name = districtById(districtId)?.name ?? districtId;
            const unlock = after.tier.unlock;
            if (unlock && !state.unlocks.includes(unlock)) {
                state.unlocks.push(unlock);
                state.upgradeVersion = (state.upgradeVersion ?? 0) + 1;
            }
            notify(`Ruf in ${name}: ${after.tier.name}! ${unlock ? `Freigeschaltet: ${unlock}.` : ""}`, { priority: "critical", duration: 4, key: "reputation" });
            systems.feedback.spawnPopup(`RUF: ${after.tier.name.toUpperCase()}`, "bounty");
            audio?.upgrade?.();
        }
        systems.profile.persistProfile();
    }

    /**
     * Earnings. What the night brings in is loot (state.run.loot), lost on a bust and banked at the safehouse or
     * at dawn. `secured` goes straight to the bank: one-time rewards (contracts, achievements) that would
     * otherwise be gone for good after a bust, since they are marked as paid at once. Those are paid exactly as
     * announced; the district, reputation and provoke boosts apply to loot only (`source` "pickup" for provoke).
     */
    function addCash(amount, { secured = false, source = "" } = {}) {
        // Nothing is earned after the night has ended.
        if (!amount || (!secured && !state.running)) return 0;
        const boosted = !secured && inRun(state.screen);
        let multiplier = boosted ? state.district?.cashMultiplier ?? 1 : 1;
        if (boosted && state.district) {
            multiplier *= 1 + reputationTier(state.reputation[state.district.id] ?? 0).tier.cashBonus;
        }
        // Provoke boosts cash pickups only (GP-EXPL-PROVOKE).
        if (source === "pickup" && (state.provoke?.active ?? 0) > 0) multiplier *= 1.5;
        const gained = Math.round(amount * multiplier);
        state.stats.cashEarned += gained;
        if (secured) {
            state.cash += gained;
            systems.profile.persistProfile();
        } else {
            state.run.loot += gained;
        }
        return gained;
    }

    function spendCash(amount) {
        if (state.cash < amount) return false;
        state.cash -= amount;
        systems.profile.persistProfile();
        return true;
    }

    function updateCombo(dt) {
        // Only an expiring combo drops unbanked drift points. Clearing the bank on every step without a
        // combo meant a drift could never fill it, so drifting alone never scored (and never showed its popup).
        if (tickCombo(state.combo, dt) && !state.player.driftActive) state.combo.driftBank = 0;
    }

    function getMaxHealth() {
        return maxHealth(state.upgrades);
    }

    function getNitroMax() {
        return nitroCapacity(state.upgrades);
    }

    function getHeatTier() {
        return HEAT_TIERS[clamp(state.wanted.level, 0, HEAT_TIERS.length - 1)];
    }

    function isContractAvailable(contract, done = 0) {
        if (!contract.district) return true;
        return reputationTier(state.reputation[contract.district] ?? 0).index >= 2 && hasEnoughTags(contract, done);
    }

    /** False for a district tag contract with fewer uncollected tags left than it still needs. */
    function hasEnoughTags(contract, done) {
        const tags = ctx.world?.tags;
        if (!contract.district || !tags) return true;
        const left = tags.filter((tag) => tag.districtId === contract.district && !tag.collected).length;
        return left >= contract.target - done;
    }

    function refreshProgress() {
        const contract = CONTRACTS.find((item) => item.id === state.contract.id) ?? CONTRACTS[0];
        state.contract.progress = Math.min(contract.target, (state.contract.base ?? 0) + getRunMetric(contract));
        if (!state.contract.claimed && state.contract.progress >= contract.target) {
            state.contract.completed = true;
            state.contract.claimed = true;
            addCash(contract.reward, { secured: true });
            notify(`Contract abgeschlossen: ${contract.label}. +$${contract.reward}`, { priority: "critical", duration: 2.6, key: "contract" });
            audio?.mission();
        }

        for (const achievement of ACHIEVEMENTS) {
            if (state.achievements.includes(achievement.id)) continue;
            if (getLifetimeMetric(achievement.metric) >= achievement.target) {
                state.achievements.push(achievement.id);
                state.stats.unlocked.push(achievement.label);
                addCash(achievement.reward, { secured: true });
                notify(`Achievement: ${achievement.label}. +$${achievement.reward}`, { priority: "critical", duration: 3, key: `achievement:${achievement.id}` });
                audio?.achievement();
            }
        }
    }

    function getRunMetric({ metric, district }) {
        if (metric === "districtTags") return state.stats.tagsByDistrict?.[district] ?? 0;
        return state.stats[metric] ?? 0;
    }

    function getLifetimeMetric(metric) {
        if (metric === "lifetimeMissions") return state.lifetime.missions;
        if (metric === "lifetimePickups") return state.lifetime.pickups;
        if (metric === "lifetimeProps") return state.lifetime.props;
        if (metric === "bestScore") return Math.max(state.bestScore, Math.round(state.score));
        if (metric === "unlockedCars") return state.unlockedCars.length;
        return 0;
    }

    return { addScore, addReputation, addCash, spendCash, updateCombo, getHeatTier, rollContract, refreshProgress, getMaxHealth, getNitroMax };
}
