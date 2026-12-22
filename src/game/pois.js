import { CONFIG } from "../config.js";
import { distanceSq } from "../util/math.js";
import { distanceTo, getPoi } from "./queries.js";

/** Effects of the points of interest: garage ring, safehouse contact and fuel station. */
export function createPois(ctx) {
    const { world, state, audio, systems, notify } = ctx;

    // Safehouse (GP-EXPL-SAFEHOUSE): nothing while cops see you. Standing still there doubles the heat decay
    // (systems/police.js asks isHiding), and E buys one level off for $150 per level, once per cooldown.
    const BRIBE_PER_LEVEL = 150;
    const BRIBE_COOLDOWN = 30;
    // Garage (GP-EXPL-GARAGE): repairs cost $1.5 per HP, $0.5 more per heat level. Who cannot pay is patched up
    // for free to a quarter, where the passive regeneration takes over, so an empty account is no dead end.
    const REPAIR_HP = 18;
    const REPAIR_PRICE = 1.5;
    const REPAIR_PRICE_PER_HEAT = 0.5;
    const EMERGENCY_SHARE = 0.25;

    /**
     * True when the active mission owns the E key at this POI: a hand-in that is ready there.
     * (A failed mission retries with X anywhere, so it never claims E at a POI.)
     */
    function poiClaimedByMission(poi) {
        const mission = state.mission;
        if (mission.failed || !mission.turnInReady) return false;
        const target = systems.missions.currentTurnInTarget();
        return Boolean(target) && distanceSq(target.x, target.z, poi.x, poi.z) < 1;
    }

    // Rebuilt only when the loot changes: the prompt is set every step while the player stands in the ring.
    let promptLoot = -1;
    let prompt = "";
    function bankPrompt(loot) {
        if (loot !== promptLoot) {
            promptLoot = loot;
            prompt = `E Beute sichern: $${loot}`;
        }
        return prompt;
    }

    /** Unseen or not, standing in the safehouse ring (the police only decay heat while no cop is near). */
    function isHiding() {
        const safehouse = getPoi(world, "safehouse");
        return state.player.speedMag < CONFIG.police.hideoutSpeed && distanceTo(state, safehouse.x, safehouse.z) < CONFIG.map.poiRadius;
    }

    // Rebuilt only when the level changes, like the bank prompt.
    let promptLevel = -1;
    let bribeText = "";
    function bribePrompt(level) {
        if (level !== promptLevel) {
            promptLevel = level;
            bribeText = `E Kontakt bestechen: $${level * BRIBE_PER_LEVEL} (stillstehen: Fahndung klingt doppelt so schnell ab)`;
        }
        return bribeText;
    }

    /** One repair tick: as much as fits the tick, the damage and the bank. */
    function repair() {
        const player = state.player;
        const max = systems.economy.getMaxHealth();
        const missing = max - player.health;
        if (missing <= 0) return 0;
        const price = REPAIR_PRICE + REPAIR_PRICE_PER_HEAT * state.wanted.level;
        const paid = Math.min(REPAIR_HP, missing, Math.floor(state.cash / price));
        const free = Math.max(0, Math.min(REPAIR_HP, max * EMERGENCY_SHARE - player.health));
        if (paid > free) {
            const cost = Math.ceil(paid * price);
            if (!systems.economy.spendCash(Math.min(cost, state.cash))) return 0;
            player.health = Math.min(max, player.health + paid);
            notify(`Garage: +${Math.ceil(paid)} HP für $${cost}.`, { priority: "flavor", duration: 2, key: "repair" });
            return paid;
        }
        if (free > 0) {
            player.health += free;
            notify("Garage: Notreparatur auf Kosten des Hauses.", { duration: 2, key: "repair" });
            return free;
        }
        notify("Garage: Für die Reparatur fehlt Geld auf der Bank.", { priority: "flavor", duration: 2, key: "repair" });
        return 0;
    }

    // Runs after systems.missions.interact, so a mission hand-in at a POI gets E first (BUG-POI1).
    function updatePoiEffects(dt, input) {
        state.garageCooldown = Math.max(0, state.garageCooldown - dt);
        state.safehouseBribeCooldown = Math.max(0, state.safehouseBribeCooldown - dt);

        const garage = getPoi(world, "garage");
        const safehouse = getPoi(world, "safehouse");
        const fuel = getPoi(world, "fuel");
        const nearGarage = distanceTo(state, garage.x, garage.z) < CONFIG.map.poiRadius;
        const nearSafehouse = distanceTo(state, safehouse.x, safehouse.z) < CONFIG.map.poiRadius;
        const chased = state.wanted.status === "CHASE";
        state.atGarage = nearGarage;

        if (nearGarage && !poiClaimedByMission(garage)) {
            state.actionPrompt = "E Garage öffnen";
            if (input.consume("e")) systems.garage.openGarage();

            // No service in the middle of a chase. Nitro is free, repairs are not.
            const needsNitro = state.player.nitro < systems.economy.getNitroMax() - 4;
            const needsService = needsNitro || state.player.health < systems.economy.getMaxHealth();
            if (state.garageCooldown <= 0 && !chased && needsService) {
                if (repair() > 0) state.mission.repairCount += 1;
                state.player.nitro = Math.min(systems.economy.getNitroMax(), state.player.nitro + 20);
                state.garageCooldown = 3.5;
            }
        }
        if (nearSafehouse && !poiClaimedByMission(safehouse)) {
            // Banking comes first: its E press must not also pay a bribe.
            const banked = !chased && state.run.loot > 0 && input.consume("e") && systems.run.bank() > 0;
            if (state.wanted.level > 0) updateSafehouse(input, chased);
            if (!banked && state.run.loot > 0) {
                state.actionPrompt = chased
                    ? "Safehouse: erst die Verfolger abschütteln, dann Beute sichern"
                    : bankPrompt(state.run.loot);
            }
        }
        if (distanceTo(state, fuel.x, fuel.z) < CONFIG.map.poiRadius && state.player.nitro < systems.economy.getNitroMax()) {
            state.player.nitro = Math.min(systems.economy.getNitroMax(), state.player.nitro + dt * 16);
        }
    }

    function updateSafehouse(input, chased) {
        if (chased) {
            state.actionPrompt = "Safehouse: erst die Verfolger abschütteln";
            input.consume("e");
            return;
        }
        state.actionPrompt = state.safehouseBribeCooldown > 0
            ? "Safehouse: Kontakt meldet sich gleich wieder (stillstehen: doppelter Abbau)"
            : bribePrompt(state.wanted.level);
        if (!input.consume("e")) return;
        const cost = state.wanted.level * BRIBE_PER_LEVEL;
        if (state.safehouseBribeCooldown > 0) {
            audio?.denied();
        } else if (systems.economy.spendCash(cost)) {
            systems.wanted.updateWanted(state.wanted.level - 1, "safehouse");
            state.safehouseBribeCooldown = BRIBE_COOLDOWN;
            notify(`Safehouse: Kontakt bezahlt ($${cost}), Heat reduziert.`, { duration: 2, key: "safehouse" });
            audio?.upgrade();
        } else {
            notify(`Der Safehouse-Kontakt verlangt $${cost}.`, { duration: 1.6, key: "safehouse" });
            audio?.denied();
        }
    }

    return { updatePoiEffects, isHiding };
}
