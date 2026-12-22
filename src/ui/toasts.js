/**
 * Toast stack under the heat display (UX-STATUS-1): the waiting messages of core/notify.js, the most important
 * first and among equals the newest. The container is the game's aria-live region for status messages.
 */
import { MAX_TOASTS } from "../core/notify.js";
import { setClassName, setText } from "./dom.js";

export const TOASTS_MARKUP = `
    <div id="toasts" role="status" aria-live="polite" data-hud-block="toasts">
        ${`<div class="toast"></div>`.repeat(MAX_TOASTS)}
    </div>
`;

const PRIORITY_ORDER = ["critical", "info", "flavor"];
const CLASSES = { critical: "toast show critical", info: "toast show info", flavor: "toast show flavor" };

/** `toasts` is the notifier's list (oldest first). Allocation-free. */
export function renderToasts(ui, toasts) {
    const items = ui.toastItems;
    let slot = 0;
    for (let rank = 0; toasts && rank < PRIORITY_ORDER.length; rank += 1) {
        for (let i = toasts.length - 1; i >= 0 && slot < items.length; i -= 1) {
            if (toasts[i].priority !== PRIORITY_ORDER[rank]) continue;
            setText(items[slot], toasts[i].text);
            setClassName(items[slot], CLASSES[toasts[i].priority]);
            slot += 1;
        }
    }
    for (; slot < items.length; slot += 1) {
        setText(items[slot], "");
        setClassName(items[slot], "toast");
    }
}
