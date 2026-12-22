/**
 * The job phone: held open with Tab or pad Select, toggled by the touch button. It lists the stage's offers
 * (systems/missions.js offers) while the game keeps running; 1-3, the D-pad or a tap picks one.
 */
import { isSimulating } from "../core/screens.js";

export const newPhone = () => ({ open: false, pinned: false, offers: [], note: "" });

export function createPhone(ctx) {
    const { state, systems, notify } = ctx;
    // What the list was built for, so it is rebuilt when the job or the stage moves on.
    let stage = 0;
    let jobId = "";

    function refresh() {
        stage = state.mission.stage;
        jobId = state.mission.jobId;
        state.phone.offers = systems.missions.offers();
    }

    const stale = () => stage !== state.mission.stage || jobId !== state.mission.jobId;

    function close() {
        state.phone.open = false;
        state.phone.pinned = false;
    }

    /** Takes offer `index` (0..2); false when there is none or the running job cannot be swapped. */
    function pick(index) {
        if (!isSimulating(state)) return false;
        if (!state.phone.offers.length || stale()) refresh();
        const offer = state.phone.offers[index];
        if (!offer) return false;
        const same = offer.id === state.mission.jobId;
        if (!systems.missions.select(offer.id)) return false;
        state.phone.pinned = false;
        if (!same) notify(`Neuer Auftrag: ${offer.title}.`, { duration: 2, key: "mission" });
        refresh();
        return true;
    }

    /** The touch button: opens and closes the list. */
    function toggle() {
        if (isSimulating(state)) state.phone.pinned = !state.phone.pinned;
    }

    /** Once per frame, with the other hotkeys. */
    function update(input) {
        const phone = state.phone;
        if (!isSimulating(state)) {
            if (phone.open || phone.pinned) close();
            return;
        }
        if (input.consume("job1")) pick(0);
        if (input.consume("job2")) pick(1);
        if (input.consume("job3")) pick(2);
        const open = phone.pinned || Boolean(input.keys.tab);
        if (open) {
            if (!phone.open || stale()) refresh();
            phone.note = systems.missions.swapBlocker();
        }
        phone.open = open;
    }

    return { update, pick, toggle, close };
}
