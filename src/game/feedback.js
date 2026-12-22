

/** The popup slots at run start: newest first (UX-POPUP). */
export function newPopups() {
    return [{ text: "", timer: 0, type: "normal" }, { text: "", timer: 0, type: "normal" }];
}

/** Impact feedback shared by the game modules: popup text, crash sound and rumble, debris and sparks. */
export function createFeedback(ctx) {
    const { state, audio, effects, post } = ctx;

    function spawnPopup(text, type = "normal") {
        // Two slots (UX-POPUP): the newest first, the one it pushed out of the top spot second.
        state.popups[1] = state.popups[0];
        state.popups[0] = { text, timer: 1.6, type };
    }

    /** Impact feedback: sound plus controller rumble, both scaled by the force (0..1). */
    function crashFx(force, at) {
        audio?.crash(force, at);
        state.rumble?.(Math.max(0.1, Math.min(1, force)));
    }

    function spawnParticle(x, z, color, count) {
        const density = post.getQualityConfig().particleScale ?? 1;
        const scaled = Math.max(1, Math.round(count * density));
        effects.spawnDebris(x, z, color, scaled);
        if (count >= 14) effects.spawnSparks(x, z, Math.round(count * 1.4 * density));
    }

    return { spawnPopup, crashFx, spawnParticle };
}
