import { CONFIG } from "../config.js";
import { distanceSq } from "../util/math.js";
import { distanceTo, getPoi } from "./queries.js";

/** Effects of the points of interest: garage ring, safehouse contact and fuel station. */
export function createPois(ctx) {
    const { world, state, audio, systems, notify } = ctx;

    // Safehouse contact (GP-EXPL-SAFEHOUSE): nothing while cops are on you. Otherwise heat drops by one
    // every 4.5 s, and E pays $120 to skip that wait, at most once per bribe cooldown.
    const SAFEHOUSE_TICK = 4.5;
    const SAFEHOUSE_BRIBE_COOLDOWN = 1.8;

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

    // Runs after systems.missions.interact, so a mission hand-in at a POI gets E first (BUG-POI1).
    function updatePoiEffects(dt, input) {
        state.garageCooldown = Math.max(0, state.garageCooldown - dt);
        state.safehouseCooldown = Math.max(0, state.safehouseCooldown - dt);
        state.safehouseBribeCooldown = Math.max(0, (state.safehouseBribeCooldown ?? 0) - dt);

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

            // No free repairs in the middle of a chase (GP-EXPL-GARAGE).
            const needsService = state.player.health < systems.economy.getMaxHealth() || state.player.nitro < systems.economy.getNitroMax() - 4;
            if (state.garageCooldown <= 0 && !chased && needsService) {
                state.mission.repairCount += 1;
                state.player.health = Math.min(systems.economy.getMaxHealth(), state.player.health + 18);
                state.player.nitro = Math.min(systems.economy.getNitroMax(), state.player.nitro + 20);
                state.garageCooldown = 3.5;
                notify("Garage: Reparatur und Nitro aufgefüllt.", { priority: "flavor", duration: 2, key: "repair" });
            }
        }
        if (nearSafehouse && state.wanted.level > 0 && !poiClaimedByMission(safehouse)) {
            updateSafehouse(input, chased);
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
            ? "Safehouse: Kontakt meldet sich gleich wieder"
            : "E Safehouse: Kontakt für $120 bestechen";
        if (input.consume("e")) {
            if (state.safehouseBribeCooldown > 0) {
                audio?.denied();
            } else if (systems.economy.spendCash(120)) {
                systems.wanted.updateWanted(state.wanted.level - 1);
                state.safehouseBribeCooldown = SAFEHOUSE_BRIBE_COOLDOWN;
                // The bribe replaces the free tick instead of stacking with it.
                state.safehouseCooldown = SAFEHOUSE_TICK;
                notify("Safehouse: Heat reduziert.", { duration: 2, key: "safehouse" });
                audio?.upgrade();
            } else {
                notify("Nicht genug Cash für den Safehouse-Kontakt.", { duration: 1.6, key: "safehouse" });
                audio?.denied();
            }
            return;
        }
        if (state.safehouseCooldown <= 0) {
            systems.wanted.updateWanted(state.wanted.level - 1);
            state.safehouseCooldown = SAFEHOUSE_TICK;
            notify("Safehouse: Heat reduziert.", { duration: 2, key: "safehouse" });
        }
    }

    return { updatePoiEffects };
}
