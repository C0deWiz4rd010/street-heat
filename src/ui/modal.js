// Modal handling: focus moves into the dialog, Tab stays inside, Esc/close restores focus.
const modalStack = [];

export function topModalPanel() {
    return modalStack.at(-1)?.panel ?? null;
}

export function isModalOpen() {
    return modalStack.length > 0;
}

export function openModal(panel) {
    if (!panel.hidden) return;
    panel.hidden = false;
    modalStack.push({ panel, returnTo: document.activeElement });
    panel.querySelector("input, select, button")?.focus();
}

export function closeModal(panel) {
    const index = modalStack.findIndex((entry) => entry.panel === panel);
    if (index < 0) return;
    const [entry] = modalStack.splice(index, 1);
    panel.hidden = true;
    entry.returnTo?.focus?.();
}

export function closeTopModal() {
    const top = modalStack.at(-1);
    if (top) closeModal(top.panel);
    return Boolean(top);
}

window.addEventListener("keydown", (event) => {
    if (!modalStack.length) return;
    // While a key is being captured for rebinding, the input layer takes the key.
    if (document.body.dataset.capturing === "1") return;
    if (event.key === "Escape") {
        event.preventDefault();
        event.stopImmediatePropagation();
        closeTopModal();
        return;
    }
    if (event.key === "Tab") {
        const focusable = [...modalStack.at(-1).panel.querySelectorAll("input, select, button")].filter((el) => !el.disabled);
        if (!focusable.length) return;
        const first = focusable[0];
        const last = focusable.at(-1);
        if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus();
        }
    }
    // Keep game keys (Space, arrows, letters) from steering the car behind an open dialog.
    if (event.key !== "Tab") event.stopImmediatePropagation();
}, true);
