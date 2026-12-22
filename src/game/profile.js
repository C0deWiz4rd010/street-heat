import { CAR_MODELS, UPGRADES } from "../config.js";
import { clearProfile, createDefaultProfile, saveProfile } from "../save.js";
import { applyProfile, currentLook, profileFromState } from "../state.js";
import { replaceCarModel } from "../vehicles.js";

const PROFILE_FLUSH_MS = 2000;

/** The saved profile: throttled writes, flush on leave, reset. */
export function createProfile(ctx) {
    const { state, sharedMaterials, playerCar, systems, notify } = ctx;
    let profileDirty = false;
    let savingDisabled = false;
    let lastProfileFlush = 0;
    window.addEventListener("pagehide", () => saveNow());

    /** Once per frame: writes a dirty profile when the throttle window is over. */
    function tick() {
        if (profileDirty && performance.now() - lastProfileFlush >= PROFILE_FLUSH_MS) flushProfile();
    }

    function resetProfile() {
        clearProfile();
        applyProfile(state, createDefaultProfile(CAR_MODELS, UPGRADES));
        systems.tags.resetTags();
        state.upgradeVersion = (state.upgradeVersion ?? 0) + 1;
        // Nothing of the current run carries into the fresh profile (BUG-SAVE1).
        state.score = 0;
        state.run.loot = 0;
        Object.assign(state.contract, { base: 0, progress: 0, completed: false, claimed: false });
        systems.runReset.reset({ showMenu: true });
        notify("Profil gelöscht. Neustart bereit.", { duration: 2, key: "profile" });
    }

    // Saves are throttled: callers only mark the profile dirty, the actual localStorage
    // write happens at most every PROFILE_FLUSH_MS (plus on tab hide / close).
    /** Developer scenarios (?scenario) play on the loaded profile but never write it. */
    function disableSaving() {
        savingDisabled = true;
        profileDirty = false;
    }

    function persistProfile() {
        if (savingDisabled) return;
        profileDirty = true;
        if (performance.now() - lastProfileFlush >= PROFILE_FLUSH_MS) flushProfile();
    }

    /** Leaving the page or hiding the tab: whatever changed since the last write is saved. */
    function saveNow() {
        persistProfile();
        flushProfile();
    }

    function flushProfile() {
        if (!profileDirty) return;
        profileDirty = false;
        lastProfileFlush = performance.now();
        state.profile = profileFromState(state);
        state.bestScore = state.profile.bestScore;
        saveProfile(state.profile);
    }

    return { persistProfile, flushProfile, saveNow, disableSaving, resetProfile, tick };
}
