import { isSimulating } from "./core/screens.js";
import { inputDevice, promptKey, promptText } from "./inputGlyphs.js";

// Tip texts name the controls of the device used last, rebuilt only when that changes.
const driveText = promptText(() => {
    if (inputDevice() === "pad") return `Fahren: ${promptKey("throttle")} gibt Gas, ${promptKey("brake")} bremst, mit dem Stick lenken. Gib Gas!`;
    if (inputDevice() === "touch") return "Fahren: Stick nach oben für Gas, seitlich zum Lenken. Gib Gas!";
    const keys = ["throttle", "left", "brake", "right"].map((action) => promptKey(action)).join(" ");
    return `Fahren: ${keys} oder Pfeiltasten. Gib Gas!`;
});
const driftText = promptText(() => `Drift: ${promptKey("handbrake")} halten und lenken. Drifts bringen Punkte.`);
const nitroText = promptText(() => `Nitro: ${promptKey("nitro")} halten. Drifts, knappe Überholmanöver und Windschatten füllen die Leiste, die Tankstelle auch.`);
const phoneText = promptText(() => `Anderer Auftrag gefällig? ${promptKey("phone")}${inputDevice() === "touch" ? " antippen" : " halten"} öffnet die Angebote.`);
const garageText = promptText(() => `Garage: fahr hin und drück ${promptKey("interact")}. Dort gibt es Upgrades und neue Autos.`);

// First-run tips, shown one at a time. A step ends when the player did the thing or its time ran out.
export const ONBOARDING_STEPS = [
    { id: "drive", get text() { return driveText(); }, done: (s) => Math.abs(s.player.speed) > 6, max: 20 },
    // The tour is the first job: these tips run alongside it.
    { id: "mission", text: "Dein erster Auftrag: hol das Paket am markierten Ziel ab und liefere es ab. Ziel und Zeit stehen oben links.", done: (s) => Boolean(s.mission?.cargo) || s.stats.missions > 0, max: 30 },
    { id: "drift", get text() { return driftText(); }, done: (s) => s.player.drift > 0.3, max: 16 },
    { id: "nitro", get text() { return nitroText(); }, done: (s) => Boolean(s.player.nitroActive), max: 14 },
    { id: "heat", text: "Heat: Cops jagen dich nur mit Sichtlinie. Fahr hinter Gebäude, um sie abzuschütteln.", done: (s) => s.wanted.level > 0, max: 16 },
    { id: "phone", get text() { return phoneText(); }, done: (s) => Boolean(s.phone?.open), max: 12 },
    { id: "garage", get text() { return garageText(); }, done: (s) => s.screen === "garage", max: 12 },
];

const MIN_SHOW_SECONDS = 3;
/** The skip key (Esc, pad Start) has to be held this long. */
export const SKIP_HOLD_SECONDS = 0.8;

export function createOnboarding({ steps = ONBOARDING_STEPS, isDone = () => false, onComplete = () => {} } = {}) {
    let index = isDone() ? steps.length : 0;
    let elapsed = 0;
    let held = 0;

    function update(state, dt) {
        if (index >= steps.length) return "";
        // The clock only runs during active play, never in menus or while paused.
        if (!isSimulating(state)) return steps[index].text;
        elapsed += dt;
        const step = steps[index];
        if (elapsed >= MIN_SHOW_SECONDS && (step.done(state) || elapsed >= step.max)) {
            index += 1;
            elapsed = 0;
            if (index >= steps.length) {
                onComplete();
                return "";
            }
        }
        return steps[index].text;
    }

    function restart() {
        index = 0;
        elapsed = 0;
    }

    function skip() {
        if (index >= steps.length) return;
        index = steps.length;
        onComplete();
    }

    /** Call every frame with whether the skip key is down; true on the frame the tour was skipped. */
    function hold(dt, down) {
        held = down && index < steps.length ? held + dt : 0;
        if (held < SKIP_HOLD_SECONDS) return false;
        held = 0;
        skip();
        return true;
    }

    return { update, restart, skip, hold, get active() { return index < steps.length; }, get step() { return index; } };
}
