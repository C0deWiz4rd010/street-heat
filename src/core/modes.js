/**
 * Game modes behind one interface, so a new one plugs in without touching the step loop:
 *   enter(payload)  starts it
 *   update(dt)      one fixed step
 *   exit()          aborts it without result (run reset)
 *   hud()           what the HUD should show for it, or null
 *   isActive()      false once the mode has finished on its own
 * At most one mode runs at a time.
 */
export function createModeHost() {
    const modes = new Map();
    let activeId = null;
    let active = null;

    function register(id, mode) {
        modes.set(id, mode);
    }

    function clear() {
        activeId = null;
        active = null;
    }

    function stop() {
        const mode = active;
        clear();
        mode?.exit();
    }

    function start(id, payload) {
        const mode = modes.get(id);
        if (!mode) throw new Error(`unknown mode: ${id}`);
        stop();
        activeId = id;
        active = mode;
        mode.enter(payload);
    }

    function update(dt) {
        if (!active) return;
        active.update(dt);
        if (active && !active.isActive()) clear();
    }

    return {
        register,
        start,
        stop,
        update,
        hud: () => active?.hud() ?? null,
        get activeId() {
            return activeId;
        },
    };
}
