/**
 * Toasts with priorities (UX-STATUS-1): at most MAX_TOASTS wait at once, the most important one is shown, and
 * among equals the newest. A message with the key of a waiting one replaces it instead of stacking (but
 * flavor never replaces a critical one).
 * Until the toast stack of Phase 7, syncStatus renders the top toast into the single status line.
 */
export const MAX_TOASTS = 3;
export const PRIORITIES = Object.freeze({ flavor: 0, info: 1, critical: 2 });

export function createNotifier({ max = MAX_TOASTS } = {}) {
    // Oldest first.
    const toasts = [];

    /** Index of the toast that gives way when the list is full: the oldest of the lowest priority. */
    function weakest() {
        let index = 0;
        for (let i = 1; i < toasts.length; i += 1) {
            if (PRIORITIES[toasts[i].priority] < PRIORITIES[toasts[index].priority]) index = i;
        }
        return index;
    }

    /** Returns false when the message was dropped because what it would push out is more important. */
    function notify(text, { priority = "info", duration = 2, key = null } = {}) {
        const same = key === null ? -1 : toasts.findIndex((toast) => toast.key === key);
        if (same >= 0) {
            if (priority === "flavor" && toasts[same].priority === "critical") return false;
            toasts.splice(same, 1);
        } else if (toasts.length >= max) {
            const index = weakest();
            if (PRIORITIES[priority] < PRIORITIES[toasts[index].priority]) return false;
            toasts.splice(index, 1);
        }
        toasts.push({ text, priority, key, timer: duration });
        return true;
    }

    /** Every waiting toast ages, shown or not. */
    function tick(dt) {
        for (let i = toasts.length - 1; i >= 0; i -= 1) {
            toasts[i].timer -= dt;
            if (toasts[i].timer <= 0) toasts.splice(i, 1);
        }
    }

    function top() {
        let best = null;
        for (let i = 0; i < toasts.length; i += 1) {
            if (!best || PRIORITIES[toasts[i].priority] >= PRIORITIES[best.priority]) best = toasts[i];
        }
        return best;
    }

    function clear() {
        toasts.length = 0;
    }

    return { notify, tick, top, clear, list: toasts };
}

/** Adapter to the status line: state.statusMessage holds the top toast, state.statusTimer 0 hides the line. */
export function syncStatus(state, toast) {
    if (toast) state.statusMessage = toast.text;
    state.statusTimer = toast ? toast.timer : 0;
}
