import { CAR_MODELS, UPGRADES } from "../config.js";
import { upgradeCost } from "../economy.js";
import { carRequirement, reputationMissing, unlockMissing } from "../progression.js";
import { LOOK_GROUPS, isUnlocked } from "../data/looks.js";
import { currentLook } from "../state.js";
import { formatCash } from "../ui/format.js";

/** The garage screen and its shop: upgrades, cars and cosmetics. */
export function createGarage(ctx) {
    const { state, audio, screens, systems, notify } = ctx;
    /** The last refused purchase ({ key, text }); the garage shows it in that card (UX-GARAGE). */
    let refusal = null;

    function refuse(key, text) {
        refusal = { key, text };
        audio?.denied?.();
    }

    const missingCash = (cost) => `Fehlen ${formatCash(Math.ceil(cost - state.cash))}`;

    function openGarage() {
        refusal = null;
        // Leaving "results" takes the game-over overlay down with it (BUG-R4).
        screens.openGarage();
        systems.profile.persistProfile();
    }

    function closeGarage() {
        screens.closeGarage();
    }

    function toggleGarage() {
        if (state.screen === "garage") closeGarage();
        else openGarage();
    }

    function buyUpgrade(id) {
        if (!UPGRADES[id]) return;
        const level = state.upgrades[id] ?? 0;
        if (level >= UPGRADES[id].max) {
            notify(`${UPGRADES[id].label} ist bereits voll ausgebaut.`, { duration: 1.5, key: "shop" });
            refuse(`upgrade:${id}`, "Schon voll ausgebaut");
            return;
        }
        const cost = upgradeCost(id, level);
        if (!systems.economy.spendCash(cost)) {
            notify(`Garage: ${formatCash(cost)} benötigt für ${UPGRADES[id].label}.`, { duration: 1.8, key: "shop" });
            refuse(`upgrade:${id}`, missingCash(cost));
            return;
        }
        refusal = null;
        state.upgrades[id] += 1;
        state.upgradeVersion = (state.upgradeVersion ?? 0) + 1;
        // Armor raises max health only; it is no instant repair (GP-EXPL-GARAGE).
        if (id === "nitro") state.player.nitro = Math.min(systems.economy.getNitroMax(), state.player.nitro + 34);
        systems.feedback.spawnParticle(state.player.x, state.player.z, "#c9a5ff", 18);
        notify(`${UPGRADES[id].label} Level ${state.upgrades[id]} installiert.`, { duration: 2, key: "shop" });
        audio?.upgrade();
        systems.profile.persistProfile();
    }

    function buyOrSelectCar(index) {
        const car = CAR_MODELS[index];
        if (!car) return;
        if (!state.unlockedCars.includes(car.id)) {
            const requirement = carRequirement(car, state.reputation);
            if (!requirement.met) {
                notify(`${car.name}: ${requirement.text} nötig.`, { duration: 2.2, key: "shop" });
                refuse(`car:${car.id}`, `Fehlen ${reputationMissing(car, state.reputation)} Ruf`);
                return;
            }
            if (!systems.economy.spendCash(car.unlockCost)) {
                notify(`${car.name} kostet ${formatCash(car.unlockCost)}.`, { duration: 1.8, key: "shop" });
                refuse(`car:${car.id}`, missingCash(car.unlockCost));
                return;
            }
            state.unlockedCars.push(car.id);
            notify(`${car.name} freigeschaltet.`, { duration: 2, key: "shop" });
            audio?.upgrade();
            systems.economy.refreshProgress();
        }
        refusal = null;
        systems.player.switchCar(index);
        systems.profile.persistProfile();
    }

    /** Picks one cosmetic option (paint, rims, neon, flame, lights) from the garage. Locked options are refused. */
    function setLookOption(key, id) {
        const group = LOOK_GROUPS.find((entry) => entry.key === key);
        const option = group?.options.find((entry) => entry.id === id);
        if (!option) return;
        if (!isUnlocked(option, state.unlocks)) {
            notify(`${option.label}: noch gesperrt (${option.unlock}).`, { duration: 1.8, key: "look" });
            refuse(`look:${key}:${id}`, `${option.label}: ${option.unlock}, fehlen ${unlockMissing(option.unlock, state.reputation)} Ruf`);
            return;
        }
        refusal = null;
        state.look = { ...state.look, [key]: option.id };
        currentLook(state);
        systems.profile.persistProfile();
        notify(`${group.label}: ${option.label}.`, { duration: 1.4, key: "look" });
    }

    return {
        openGarage, closeGarage, toggleGarage, buyUpgrade, buyOrSelectCar, setLookOption,
        get refusal() {
            return refusal;
        },
    };
}
