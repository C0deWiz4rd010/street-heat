/**
 * Dev-only layout checker (window.__street.layout()): measures the page with getBoundingClientRect and reports
 *   overlaps      between visible HUD blocks ([data-hud-block]; the player's car counts for popups and toasts)
 *   outside       elements reaching out of the viewport
 *   smallText     text below 11 px
 *   clipped       text cut off by its box
 *   smallTargets  buttons and controls below 44 px
 */
export const MIN_FONT_PX = 11;
export const MIN_TARGET_PX = 44;
/** Blocks that must not cover the car. */
const KEEP_CLEAR_OF_CAR = ["popups", "toasts"];
const TARGETS = "button, select, input[type=range], label.check, [role=application]";

function intersection(a, b) {
    const width = Math.min(a.right, b.right) - Math.max(a.left, b.left);
    const height = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    return width > 1 && height > 1 ? { width: Math.round(width), height: Math.round(height) } : null;
}

const isOutside = (rect, viewport) => rect.left < -1 || rect.top < -1 || rect.right > viewport.width + 1 || rect.bottom > viewport.height + 1;

/** The report from measured boxes: items are { name, rect }, texts also { fontSize, clipped }. Pure. */
export function analyzeLayout({ blocks, texts, targets, viewport, car = null }) {
    const overlaps = [];
    for (let i = 0; i < blocks.length; i += 1) {
        for (let j = i + 1; j < blocks.length; j += 1) {
            const size = intersection(blocks[i].rect, blocks[j].rect);
            if (size) overlaps.push({ a: blocks[i].name, b: blocks[j].name, ...size });
        }
        if (car && KEEP_CLEAR_OF_CAR.includes(blocks[i].name)) {
            const size = intersection(blocks[i].rect, car);
            if (size) overlaps.push({ a: blocks[i].name, b: "car", ...size });
        }
    }
    return {
        overlaps,
        outside: [...blocks, ...texts, ...targets].filter((item) => isOutside(item.rect, viewport)).map((item) => item.name),
        smallText: texts.filter((item) => item.fontSize < MIN_FONT_PX).map((item) => `${item.name} ${item.fontSize}px`),
        clipped: texts.filter((item) => item.clipped).map((item) => item.name),
        smallTargets: targets
            .filter((item) => item.rect.width < MIN_TARGET_PX - 0.5 || item.rect.height < MIN_TARGET_PX - 0.5)
            .map((item) => `${item.name} ${Math.round(item.rect.width)}x${Math.round(item.rect.height)}`),
    };
}

/** Screen box of the player's car (about 4 x 2 m around `position`). */
export function projectCarRect(position, camera) {
    const corner = position.clone();
    const rect = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
    for (let i = 0; i < 8; i += 1) {
        corner.set(position.x + (i & 1 ? 1.5 : -1.5), position.y + (i & 2 ? 1 : -0.3), position.z + (i & 4 ? 1.5 : -1.5)).project(camera);
        const x = ((corner.x + 1) / 2) * window.innerWidth;
        const y = ((1 - corner.y) / 2) * window.innerHeight;
        rect.left = Math.min(rect.left, x);
        rect.right = Math.max(rect.right, x);
        rect.top = Math.min(rect.top, y);
        rect.bottom = Math.max(rect.bottom, y);
    }
    return rect;
}

function describe(element) {
    if (element.dataset.hudBlock) return element.dataset.hudBlock;
    if (element.id) return `#${element.id}`;
    const name = element.className ? `.${String(element.className).split(" ")[0]}` : element.tagName.toLowerCase();
    const owner = element.parentElement?.closest("[id]");
    return owner ? `#${owner.id} ${name}` : name;
}

/** Drawn at all: has a box, and neither it nor an ancestor is hidden or fully transparent. */
function isVisible(element) {
    // A closed drawer or a hidden screen is inert (core/screens.js).
    if (element.closest("[inert]")) return false;
    const rect = element.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return false;
    for (let node = element; node && node !== document.documentElement; node = node.parentElement) {
        const style = getComputedStyle(node);
        if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) === 0) return false;
    }
    return true;
}

const CUTS = new Set(["hidden", "clip"]);

/** Cut off by a box that hides its overflow (the element's own or an ancestor's); scrollable boxes are fine. */
function isClipped(element) {
    const rect = element.getBoundingClientRect();
    for (let node = element; node && node !== document.body; node = node.parentElement) {
        const style = getComputedStyle(node);
        if (!CUTS.has(style.overflowX) && !CUTS.has(style.overflowY)) continue;
        if (node === element) {
            if (element.scrollWidth > element.clientWidth + 1 || element.scrollHeight > element.clientHeight + 1) return true;
            continue;
        }
        const box = node.getBoundingClientRect();
        if (rect.left < box.left - 1 || rect.right > box.right + 1 || rect.top < box.top - 1 || rect.bottom > box.bottom + 1) return true;
    }
    return false;
}

const SCROLLS = new Set(["auto", "scroll"]);

/** Scrolled (partly) out of a list that scrolls: reachable by scrolling, so not a layout fault. */
function scrolledAway(element) {
    const rect = element.getBoundingClientRect();
    for (let node = element.parentElement; node && node !== document.body; node = node.parentElement) {
        if (!SCROLLS.has(getComputedStyle(node).overflowY) || node.scrollHeight <= node.clientHeight + 1) continue;
        const box = node.getBoundingClientRect();
        if (rect.top < box.top - 1 || rect.bottom > box.bottom + 1) return true;
    }
    return false;
}

const item = (element) => ({ name: describe(element), rect: element.getBoundingClientRect() });
const hasOwnText = (element) => [...element.childNodes].some((node) => node.nodeType === 3 && node.textContent.trim());

/** Measures the live page under `root` and returns the report; `car` is the car's screen box. */
export function checkLayout({ root = document.getElementById("app"), car = null } = {}) {
    // Fade-ins are measured at their end state, not as invisible.
    for (const animation of document.getAnimations?.() ?? []) if (animation.effect?.getTiming().iterations !== Infinity) animation.finish();
    // An open menu or dialog is measured on its own: what lies behind it is not on screen.
    const cover = [...root.querySelectorAll(".modal:not([hidden]), .menu-shell.show, #pauseOverlay.show, .garage-screen.show, #gameOver.show")].at(-1);
    const scope = cover ?? root;
    const visible = [...scope.querySelectorAll("*")].filter((element) => isVisible(element) && !scrolledAway(element));
    const texts = visible.filter(hasOwnText).map((element) => {
        const style = getComputedStyle(element);
        return { ...item(element), fontSize: parseFloat(style.fontSize), clipped: isClipped(element) };
    });
    return analyzeLayout({
        // A stack without a message in it takes no space on screen.
        blocks: cover ? [] : visible.filter((element) => element.dataset.hudBlock && (element.childElementCount === 0 || element.innerText.trim() || element.querySelector("canvas"))).map(blockItem),
        texts,
        targets: visible.filter((element) => element.matches(TARGETS)).map(item),
        viewport: { width: window.innerWidth, height: window.innerHeight },
        car,
    });
}

/** Message stacks measure what they show, not their reserved box. */
function blockItem(element) {
    if (element.id !== "toasts" && element.id !== "popups") return item(element);
    const shown = [...element.children].filter((child) => child.textContent && isVisible(child)).map((child) => child.getBoundingClientRect());
    const rect = {
        left: Math.min(...shown.map((r) => r.left)),
        right: Math.max(...shown.map((r) => r.right)),
        top: Math.min(...shown.map((r) => r.top)),
        bottom: Math.max(...shown.map((r) => r.bottom)),
    };
    return { name: describe(element), rect };
}
