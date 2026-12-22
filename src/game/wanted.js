import { blindHelicopter } from "../ai/helicopter.js";
import { clamp, distanceSq } from "../util/math.js";
import { distanceTo } from "./queries.js";

/** Heat level: changes, traffic crashes that raise it and the EMP that shakes the police off. */
export function createWanted(ctx) {
    const { state, audio, systems, notify } = ctx;
    const { police, hazards } = ctx.entities;
    const crashLog = [];

    function updateWanted(level) {
        const previous = state.wanted.level;
        state.wanted.level = clamp(Math.round(level), 0, 5);
        state.wanted.tier = systems.economy.getHeatTier().name;
        if (state.wanted.level > previous) {
            state.cameraShake = Math.max(state.cameraShake, 0.12 + state.wanted.level * 0.03);
            if (state.running) audio?.stinger(state.wanted.level, true);
        } else if (state.wanted.level < previous && state.running) {
            audio?.stinger(state.wanted.level, false);
        }
    }

    /** A traffic crash raises heat only if a cop saw it, or on the third crash within 10 s. */
    function registerTrafficCrash() {
        const now = performance.now() / 1000;
        crashLog.push(now);
        while (crashLog.length && now - crashLog[0] > 10) crashLog.shift();
        const witnessed = police.some((agent) => !agent.leaving && agent.los && distanceTo(state, agent.x, agent.z) < 45);
        if (witnessed || crashLog.length >= 3) updateWanted(state.wanted.level + 1);
    }

    function triggerEmp(x, z) {
        audio?.emp();
        let disabled = 0;
        // Frozen spawns (bench/steady-state measurements) also freeze removals, like police.update does.
        if (!state.spawnsFrozen) disabled = systems.police.disable(x, z, 34);
        for (let index = hazards.length - 1; index >= 0; index -= 1) {
            const hazard = hazards[index];
            if (distanceSq(x, z, hazard.x, hazard.z) < 34 * 34) {
                systems.meshes.removeMesh(hazard.mesh);
                hazards.splice(index, 1);
            }
        }
        if (state.helicopter.active) {
            state.helicopter.pressure = 0;
            state.helicopter.cooldown = 8;
            blindHelicopter(state.helicopter);
        }
        state.wanted.emp = 5;
        systems.scanner.reset();
        state.cameraShake = Math.max(state.cameraShake, 0.36);
        systems.feedback.spawnParticle(x, z, "#f7fbff", 42);
        notify(`EMP gezündet. ${disabled} Einheiten deaktiviert.`, { duration: 2, key: "emp" });
    }

    return { updateWanted, registerTrafficCrash, triggerEmp };
}
