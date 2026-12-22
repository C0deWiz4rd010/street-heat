import { blindHelicopter } from "../ai/helicopter.js";
import { CONFIG } from "../config.js";
import { clamp, distanceSq } from "../util/math.js";

// Traffic crashes within this time count together: the third one calls the police even without a witness.
const CRASH_WINDOW = 10;
const CRASH_CALL = 3;
// EMP reach (m).
const EMP_RADIUS = 34;

/**
 * Heat level: every change, the witness rules that raise it through behaviour (GP-HEAT-1) and the EMP that
 * stalls the police. All timers run on simulation time and live in state.wanted, so a reset clears them.
 */
export function createWanted(ctx) {
    const { state, audio, systems, notify } = ctx;
    const { police, hazards } = ctx.entities;

    /**
     * `source` says why the level changes: only "decay" (shaken off by driving) keeps a clean escape alive when
     * the level drops.
     */
    function updateWanted(level, source) {
        const previous = state.wanted.level;
        state.wanted.level = clamp(Math.round(level), 0, 5);
        state.wanted.tier = systems.economy.getHeatTier().name;
        if (state.wanted.level < previous && source !== "decay" && state.cleanEscape) state.cleanEscape.active = false;
        if (state.wanted.level > previous) {
            state.cameraShake = Math.max(state.cameraShake, 0.12 + state.wanted.level * 0.03);
            if (state.running) audio?.stinger(state.wanted.level, true);
        } else if (state.wanted.level < previous && state.running) {
            audio?.stinger(state.wanted.level, false);
        }
    }

    /**
     * The one witness rule: a cop on duty (not leaving, stunned or blinded) with line of sight within
     * CONFIG.police.witnessRange of the player.
     */
    function witnessed() {
        const range = CONFIG.police.witnessRange;
        for (let i = 0; i < police.length; i += 1) {
            const agent = police[i];
            if (agent.leaving || !agent.los || agent.stunned > 0 || agent.blindTimer > 0) continue;
            const dx = agent.x - state.player.x;
            const dz = agent.z - state.player.z;
            if (dx * dx + dz * dz < range * range) return true;
        }
        return false;
    }

    /** Raises the heat to `level` and tells the player why. */
    function raise(level, reason) {
        if (level <= state.wanted.level || state.wanted.level >= 5) return;
        updateWanted(level);
        notify(reason, { priority: "critical", duration: 2.6, key: "witness" });
    }

    /** Per physics step, after the player moved: at heat 0 a patrol that sees speeding or nitro raises it. */
    function step(dt) {
        const wanted = state.wanted;
        wanted.clock += dt;
        wanted.ramCooldown = Math.max(0, wanted.ramCooldown - dt);
        wanted.crashCooldown = Math.max(0, wanted.crashCooldown - dt);
        if (wanted.level > 0) {
            wanted.speeding = 0;
            return;
        }
        const player = state.player;
        const speeding = player.speedMag > CONFIG.police.speedingShare * (player.maxSpeed ?? Infinity);
        if (!speeding && !player.nitroActive) {
            wanted.speeding = 0;
            return;
        }
        if (!witnessed()) {
            wanted.speeding = 0;
            return;
        }
        if (player.nitroActive) {
            raise(1, "Streife hat dich mit Nitro gesehen.");
            return;
        }
        wanted.speeding += dt;
        if (wanted.speeding >= CONFIG.police.speedingSeconds) raise(1, "Streife hat dich beim Rasen gesehen.");
    }

    /** A prop broke: at heat 0 a patrol that sees it reacts. */
    function reportDestruction() {
        if (state.wanted.level === 0 && witnessed()) raise(1, "Streife hat die Sachbeschädigung gesehen.");
    }

    /** The player drove into a cop (who is the witness): heat 0 -> 1, from there +1 once per cooldown. */
    function reportRam() {
        if (state.wanted.level > 0 && state.wanted.ramCooldown > 0) return;
        state.wanted.ramCooldown = CONFIG.police.ramCooldown;
        raise(state.wanted.level + 1, "Streife gerammt! Die Fahndung wird verschärft.");
    }

    /**
     * A traffic crash raises heat if a cop saw it (once per cooldown), or on the third crash within 10 s, but
     * never above CONFIG.police.crashHeatCap.
     */
    function registerTrafficCrash() {
        const wanted = state.wanted;
        const log = wanted.crashLog;
        log.push(wanted.clock);
        while (log.length && wanted.clock - log[0] > CRASH_WINDOW) log.shift();
        if (wanted.level >= CONFIG.police.crashHeatCap) return;
        const seen = witnessed();
        if ((!seen && log.length < CRASH_CALL) || wanted.crashCooldown > 0) return;
        wanted.crashCooldown = CONFIG.police.crashCooldown;
        log.length = 0;
        raise(wanted.level + 1, seen ? "Streife hat deinen Unfall gesehen." : "Unfallserie: Zeugen haben die Polizei gerufen.");
    }

    function triggerEmp(x, z) {
        audio?.emp();
        const stunned = systems.police.stun(x, z, EMP_RADIUS);
        for (let index = hazards.length - 1; index >= 0; index -= 1) {
            const hazard = hazards[index];
            if (distanceSq(x, z, hazard.x, hazard.z) < EMP_RADIUS * EMP_RADIUS) {
                systems.meshes.removeMesh(hazard.mesh);
                hazards.splice(index, 1);
            }
        }
        if (state.helicopter.active) {
            state.helicopter.pressure = 0;
            state.helicopter.cooldown = 8;
            blindHelicopter(state.helicopter);
        }
        // The heat stays; only its decay slows down for a while (GP-EMP-ESCAPE).
        state.wanted.emp = CONFIG.police.empSlowSeconds;
        // An EMP shakes the cops off for you: no clean escape after it.
        if (state.cleanEscape) state.cleanEscape.active = false;
        systems.scanner.reset();
        state.cameraShake = Math.max(state.cameraShake, 0.36);
        systems.feedback.spawnParticle(x, z, "#f7fbff", 42);
        notify(`EMP gezündet: ${stunned} Einheiten ${CONFIG.police.stunSeconds} s betäubt. Die Fahndung bleibt.`, { duration: 2.4, key: "emp" });
    }

    return { updateWanted, step, reportDestruction, reportRam, registerTrafficCrash, triggerEmp };
}
