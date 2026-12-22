/**
 * Job panel (top left): title, one goal line, a large timer and the progress: two steps (fetch, deliver) and a bar
 * only where something is counted. The goal line shows the job's description for a few seconds after it changed,
 * then where to go; the bonus shows for a few seconds after it changed. A failed job is its own state (retry and
 * countdown). While racing the panel is dimmed, its clock is marked as paused and the race chip takes its place.
 */
import { GETAWAY_LOSE_SECONDS } from "../data/jobs.js";
import { promptKey, promptVersion } from "../inputGlyphs.js";
import { setClass, setScaleX, setText } from "./dom.js";
import { keyChanged } from "./format.js";

export const JOB_MARKUP = `
    <div class="hud-left">
        <section id="raceChip" class="race-chip hud-box" data-hud-block="race" aria-label="Rennen">
            <strong id="racePlace" data-race-point="place"></strong>
            <span id="raceCheckpoint" data-race-point="checkpoint"></span>
            <strong id="raceTime" data-race-point="time"></strong>
        </section>
        <section id="jobPanel" class="hud-job hud-box" data-hud-block="job">
            <div id="missionTitle" data-point="jobTitle">Street Run</div>
            <div id="missionTarget" data-point="jobGoal">Ziel wird markiert</div>
            <div id="missionTimer" data-point="jobTimer"></div>
            <div class="job-progress" data-point="jobProgress">
                <div class="job-steps" id="missionSteps"><span id="stepFirst"></span><span id="stepLast"></span></div>
                <div class="track" id="missionTrack"><b id="missionFill"></b></div>
            </div>
            <div id="missionBonus" data-point="jobBonus"></div>
        </section>
    </div>
`;

/** How long a changed description or bonus stays, in HUD ticks (30 Hz): 4 s. */
const FRESH_TICKS = 120;
const URGENT_SECONDS = 10;

/** The two steps of every job type: what to do first, then the hand-in. */
export const JOB_STEPS = Object.freeze({
    courier: ["Abholen", "Abliefern"],
    getaway: ["Abhängen", "Treffpunkt"],
    heist: ["Knacken", "Abliefern"],
    convoy: ["Stoppen", "Abliefern"],
    order: ["Übernehmen", "Abliefern"],
    bossArmored: ["Aufbrechen", "Abliefern"],
    bossHeli: ["Durchhalten", "Abtauchen"],
    bossBlockade: ["Durchbrechen", "Abliefern"],
});

/** The share done of a phase that counts something, or null (nothing to show: no made-up fill). */
export function jobProgressRatio(mission) {
    if (mission.phase === "lose") return mission.unseen / GETAWAY_LOSE_SECONDS;
    if (mission.phase === "pickup" || mission.phase === "deliver") return null;
    return mission.progress / Math.max(1, mission.target);
}

function missionTitleText(mission) {
    if (mission.failed) return "GESCHEITERT";
    if (mission.isBoss) return mission.chainName;
    return `${mission.chainName} ${mission.chainStep}/${mission.chainLength}`;
}

/** Progress of the phases that count something. */
function progressText(mission) {
    if (mission.phase === "crack") return `Tresor ${mission.progress} %`;
    if (mission.phase === "hack") return `Aufbruch ${mission.progress} %`;
    if (mission.phase === "hit") return `Treffer ${mission.progress}/${mission.target}`;
    if (mission.phase === "breach") return `Durchbrüche ${mission.progress}/${mission.target}`;
    return "";
}

function goalText(mission, place, distance) {
    const progress = progressText(mission);
    if (!place) return progress || mission.description;
    const where = `${place.name} · ${distance} m`;
    return progress ? `${progress} · ${where}` : where;
}

export function renderJobPanel(ui, state, hud) {
    const mission = state.mission;
    const keys = hud.keys;
    const job = hud.job;
    const failed = Boolean(mission.failed);
    const racing = Boolean(state.race?.active);
    setClass(ui.jobPanel, "failed", failed);
    setClass(ui.jobPanel, "dimmed", racing);
    if (keyChanged(keys.title, mission.type, mission.chainName, mission.chainStep, mission.chainLength, failed)) {
        setText(ui.missionTitle, missionTitleText(mission));
    }
    if (keyChanged(keys.description, mission.description, failed)) job.descriptionUntil = hud.ticks + FRESH_TICKS;
    const place = mission.from ?? mission.to ?? null;
    const distance = place ? Math.round(Math.hypot(state.player.x - place.x, state.player.z - place.z)) : -1;
    const describing = failed || hud.ticks < job.descriptionUntil;
    if (keyChanged(keys.goal, describing, mission.description, place, distance, mission.progress, mission.phase)) {
        setText(ui.missionTarget, describing ? mission.description : goalText(mission, place, distance));
    }
    const seconds = Math.max(0, Math.ceil(failed ? mission.failTimer : mission.timer));
    renderTimer(ui, keys, seconds, failed, racing);
    renderSteps(ui, mission, keys);
    renderBonus(ui, mission, hud, seconds);
}

/** The job's clock; after a failure the countdown to the new roll, during a race the paused time. */
function renderTimer(ui, keys, seconds, failed, racing) {
    if (keyChanged(keys.timer, seconds, failed, racing)) {
        let text = seconds > 0 ? `${seconds}s` : "";
        if (racing && !failed) text = `Uhr steht · ${seconds}s`;
        setText(ui.missionTimer, text);
    }
    setClass(ui.missionTimer, "paused", racing && !failed);
    setClass(ui.missionTimer, "urgent", !failed && !racing && seconds > 0 && seconds < URGENT_SECONDS);
}

function renderSteps(ui, mission, keys) {
    const second = mission.phase === "deliver";
    if (keyChanged(keys.steps, mission.type, second)) {
        const [first, last] = JOB_STEPS[mission.type] ?? JOB_STEPS.courier;
        setText(ui.stepFirst, second ? `✓ ${first}` : first);
        setText(ui.stepLast, last);
        setClass(ui.stepFirst, "done", second);
        setClass(ui.stepFirst, "active", !second);
        setClass(ui.stepLast, "active", second);
    }
    const ratio = jobProgressRatio(mission);
    setClass(ui.missionTrack, "show", ratio !== null);
    setScaleX(ui.missionFill, ratio ?? 0);
}

/** The bonus line, 4 s after it changed; on a failed job it holds the retry prompt instead. */
function renderBonus(ui, mission, hud, seconds) {
    const bonus = mission.bonus;
    if (mission.failed) {
        if (keyChanged(hud.keys.bonus, true, mission.failCost, seconds, promptVersion())) {
            const cost = mission.failCost ? `$${mission.failCost}` : "gratis";
            setText(ui.missionBonus, `${promptKey("interact")} Erneut versuchen (${cost}) · neu in ${seconds}s`);
        }
        setClass(ui.missionBonus, "show", true);
        return;
    }
    // The quick-finish progress is the clock itself: only reaching or losing the target is a change.
    const progress = bonus?.id === "quickFinish" ? 0 : bonus?.progress;
    if (keyChanged(hud.keys.bonus, false, bonus, progress, bonus?.completed, mission.cashoutMultiplier)) {
        hud.job.bonusUntil = hud.ticks + FRESH_TICKS;
        setText(ui.missionBonus, formatMissionBonus(mission));
    }
    setClass(ui.missionBonus, "show", hud.ticks < hud.job.bonusUntil);
}

function formatMissionBonus(mission) {
    const bonus = mission.bonus;
    if (!bonus) return "";
    let status = bonus.completed ? "erledigt" : `${bonus.progress}/${bonus.target}`;
    if (bonus.id === "quickFinish") status = bonus.completed ? `ab ${bonus.target}s Rest` : "verpasst";
    const hotDrop = mission.cashoutMultiplier > 1 ? ` · Hot Drop x${mission.cashoutMultiplier.toFixed(2)}` : "";
    return `Bonus: ${bonus.label} · ${status} · $${bonus.reward}${hotDrop}`;
}

/** Position, checkpoint and time while racing; `race` is the race mode's hud() or null. */
export function renderRaceChip(ui, race, hud) {
    setClass(ui.raceChip, "show", Boolean(race));
    if (!race) return;
    const seconds = Math.max(0, Math.ceil(race.timer));
    if (!keyChanged(hud.keys.race, race.place, race.field, race.checkpoint, race.total, seconds)) return;
    setText(ui.racePlace, `P${race.place}/${race.field}`);
    setText(ui.raceCheckpoint, `CP ${race.checkpoint}/${race.total}`);
    setText(ui.raceTime, `${seconds}s`);
    setClass(ui.raceTime, "urgent", seconds < URGENT_SECONDS);
}
