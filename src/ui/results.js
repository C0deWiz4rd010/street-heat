// Results screen at the end of a night: counted-up totals, the way to the next car and district tier, the breakdown.
import { CAR_MODELS, DISTRICTS } from "../config.js";
import { carRequirement, reputationTier } from "../progression.js";
import { COUNT_SECONDS, countValue } from "./countUp.js";
import { setClass, setHTML, setNumber, setScaleX, setText } from "./dom.js";
import { NUM, formatCash, formatInt } from "./format.js";

export const RESULTS_MARKUP = `
        <div id="gameOver" role="dialog" aria-labelledby="gameOverTitle">
            <h2 id="gameOverTitle">GAME OVER</h2>
            <dl class="result-counts">
                <div><dt>Beute</dt><dd id="resultLoot">$0</dd></div>
                <div><dt>Bank</dt><dd id="resultBank">$0</dd></div>
                <div><dt>Punkte</dt><dd id="finalScore">0</dd></div>
                <div><dt>Ruf</dt><dd id="resultRep">+0</dd></div>
            </dl>
            <div id="resultRecord"></div>
            <div class="result-goals">
                <div><span id="carGoal"></span><i class="track"><b id="carGoalFill"></b></i></div>
                <div><span id="tierGoal"></span><i class="track"><b id="tierGoalFill"></b></i></div>
            </div>
            <div id="finalStats"></div>
            <div class="menu-actions row">
                <button id="restartBtn">Nochmal</button>
                <button id="gameOverGarageBtn">Garage</button>
                <button id="gameOverMenuBtn">Menü</button>
            </div>
        </div>
`;

/** Results screen: title and reason per ending (game/run.js). */
const RUN_ENDINGS = {
    busted: { title: "VERHAFTET", reason: "Die Polizei hat dich festgesetzt. Die ganze Beute ist weg." },
    wrecked: { title: "TOTALSCHADEN", reason: "Dein Wagen ist Schrott. Ein Viertel der Beute konntest du retten." },
    dawn: { title: "MORGENGRAUEN", reason: "Du hast die Nacht überstanden. Alle Beute ist gesichert, 10 % Zuschlag inklusive." },
};

const BREAKDOWN_LABELS = {
    drift: "Drift",
    nearMiss: "Near-Miss & Close Calls",
    pickups: "Pickups",
    props: "Zerstörte Props",
    missions: "Missionen",
    events: "Events",
    escape: "Flucht",
    other: "Sonstiges",
};

function runSummary(run, cash) {
    const rows = [
        ["Im Versteck gesichert", run.banked - run.secured],
        ["Am Ende gesichert", run.secured - run.bonus],
        ["Morgengrauen-Zuschlag", run.bonus],
        ["Verlorene Beute", run.lost],
    ]
        .filter(([, value]) => value > 0)
        .map(([label, value]) => `<li><span>${label}</span><b>$${NUM.format(value)}</b></li>`)
        .join("");
    return `<ul class="run-breakdown run-money">${rows}</ul><p class="run-cash">Heute auf die Bank: <b>$${NUM.format(run.banked)}</b> · Kontostand: <b>$${NUM.format(Math.round(cash))}</b></p>`;
}

const formatGain = (value) => `+${NUM.format(value)}`;

/** The next car to buy: how far the bank is towards its price. */
export function carGoal(state) {
    const car = CAR_MODELS.find((entry) => !state.unlockedCars.includes(entry.id));
    if (!car) return { text: "Alle Autos freigeschaltet", progress: 1 };
    const requirement = carRequirement(car, state.reputation);
    const price = state.cash >= car.unlockCost
        ? `bezahlbar ($${NUM.format(car.unlockCost)})`
        : `$${NUM.format(Math.round(state.cash))} von $${NUM.format(car.unlockCost)}`;
    const gate = requirement.met ? "" : ` · braucht ${requirement.text}`;
    return { text: `Nächstes Auto: ${car.name} · ${price}${gate}`, progress: car.unlockCost > 0 ? Math.min(1, state.cash / car.unlockCost) : 1 };
}

const gainIn = (state, id) => (state.reputation[id] ?? 0) - (state.repStart?.[id] ?? 0);

/** The next tier of the district that gained the most tonight (the current one if none did). */
export function tierGoal(state) {
    let district = DISTRICTS.find((entry) => entry.id === state.district?.id) ?? DISTRICTS[0];
    for (const entry of DISTRICTS) if (gainIn(state, entry.id) > Math.max(0, gainIn(state, district.id))) district = entry;
    const info = reputationTier(state.reputation[district.id] ?? 0);
    const text = info.next
        ? `${district.name}: noch ${NUM.format(info.toNext)} Ruf bis „${info.next.name}“`
        : `${district.name}: ${info.tier.name}, höchste Stufe`;
    return { text, progress: info.progress };
}

/** The counted values of the night, read live: a purchase in the garage shows on return. */
export function resultTotals(state) {
    return {
        loot: state.run.banked,
        bank: Math.round(state.cash),
        score: Math.round(state.score),
        rep: DISTRICTS.reduce((sum, entry) => sum + gainIn(state, entry.id), 0),
    };
}

/** One frame of the results screen: the count-up and the two goals. */
export function renderResults(ui, state, dt) {
    const count = ui._count ?? (ui._count = { time: COUNT_SECONDS });
    if (count.time < COUNT_SECONDS) count.time = state.settings?.reducedMotion ? COUNT_SECONDS : count.time + dt;
    const t = count.time / COUNT_SECONDS;
    const totals = resultTotals(state);
    setNumber(ui.resultLoot, countValue(totals.loot, t), formatCash);
    setNumber(ui.resultBank, countValue(totals.bank, t), formatCash);
    setNumber(ui.finalScore, countValue(totals.score, t), formatInt);
    setNumber(ui.resultRep, countValue(totals.rep, t), formatGain);
    const car = carGoal(state);
    setText(ui.carGoal, car.text);
    setScaleX(ui.carGoalFill, car.progress);
    const tier = tierGoal(state);
    setText(ui.tierGoal, tier.text);
    setScaleX(ui.tierGoalFill, tier.progress);
}

const PRESS_KEYS = ["Enter", " ", "Escape"];
/** Screens on which a held Enter or Space (handbrake into an arrest) must not press the focused button. */
const HOLD_GUARDED = ["results", "garage"];

/**
 * Keys and pointer on the results screen (main.js wires the listeners, keys and clicks in the capture phase):
 * while the totals count up, the first press only jumps to the end (`skip` returns true then), and the
 * auto-repeat of a key held since the run is swallowed. `screen` returns the current screen.
 */
export function createResultsPress({ screen, skip }) {
    let skippedPointer = false;
    return {
        keydown(event) {
            if (!PRESS_KEYS.includes(event.key)) return;
            skippedPointer = false;
            const held = event.repeat && event.key !== "Escape" && HOLD_GUARDED.includes(screen());
            if (held || skip()) event.preventDefault();
        },
        pointerdown() {
            skippedPointer = skip();
        },
        /** The click that belongs to a press which only skipped the count. */
        click(event) {
            if (!skippedPointer) return;
            skippedPointer = false;
            event.preventDefault();
            event.stopImmediatePropagation();
        },
    };
}

export const isCounting = (ui) => Boolean(ui._count) && ui._count.time < COUNT_SECONDS;

/** Jumps to the final values (click, key or pad A while counting). */
export function skipCount(ui, state) {
    ui._count = { time: COUNT_SECONDS };
    renderResults(ui, state, 0);
}

export function showGameOver(ui, state) {
    const ending = RUN_ENDINGS[state.run.result];
    setText(ui.gameOverTitle, ending?.title ?? "GAME OVER");
    setText(ui.resultRecord, state.stats.newRecord ? "★ NEUER REKORD" : "");
    ui._count = { time: state.settings?.reducedMotion ? COUNT_SECONDS : 0 };
    renderResults(ui, state, 0);
    const rows = Object.entries(state.stats.breakdown)
        .filter(([, value]) => value > 0.5)
        .sort((a, b) => b[1] - a[1])
        .map(([key, value]) => `<li><span>${BREAKDOWN_LABELS[key] ?? key}</span><b>${NUM.format(Math.round(value))}</b></li>`)
        .join("");
    const unlocked = state.stats.unlocked.length ? `<p class="run-unlocked">Erfolge: ${state.stats.unlocked.join(", ")}</p>` : "";
    setHTML(ui.finalStats, `
        ${ending ? `<p class="run-reason">${ending.reason}</p>` : ""}
        ${runSummary(state.run, state.cash)}
        <p>${state.stats.missions} Missionen | ${state.stats.pickups} Pickups | ${state.stats.propsDestroyed} Props | Beste Combo ${state.combo.best}</p>
        <ul class="run-breakdown">${rows}</ul>
        <p class="run-cash">Verdientes Cash: <b>$${NUM.format(Math.round(state.stats.cashEarned))}</b></p>
        ${unlocked}`);
    setClass(ui.gameOver, "show", true);
}
