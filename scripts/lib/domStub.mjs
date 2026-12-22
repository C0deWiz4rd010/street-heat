/**
 * Minimal browser stand-in for headless tests (no dependencies).
 * installDomStub() puts document, window (= globalThis), localStorage, navigator, matchMedia and
 * getComputedStyle on globalThis. Event listeners are recorded so tests can fire them (fireEvent).
 */

const noop = () => {};

/** 2D canvas context: every drawing call is a no-op, the few value-returning calls return inert objects. */
export function createStub2dContext(canvas = null) {
    const gradient = () => ({ addColorStop: noop });
    const imageData = (w = 1, h = 1) => ({ data: new Uint8ClampedArray(Math.max(1, w * h * 4)), width: w, height: h });
    const ctx = {
        canvas,
        measureText: () => ({ width: 0 }),
        createLinearGradient: gradient,
        createRadialGradient: gradient,
        createConicGradient: gradient,
        createPattern: () => ({}),
        getImageData: (x, y, w, h) => imageData(w, h),
        createImageData: (w, h) => imageData(w, h),
        isPointInPath: () => false,
        getLineDash: () => [],
    };
    for (const name of [
        "fillRect", "fillText", "strokeRect", "strokeText", "clearRect", "beginPath", "closePath", "moveTo", "lineTo",
        "arc", "arcTo", "ellipse", "rect", "roundRect", "quadraticCurveTo", "bezierCurveTo", "fill", "stroke", "clip",
        "save", "restore", "translate", "rotate", "scale", "setTransform", "resetTransform", "transform", "drawImage",
        "putImageData", "setLineDash",
    ]) ctx[name] = noop;
    return ctx;
}

function createEventTarget(target) {
    const listeners = new Map();
    target.addEventListener = (type, handler) => {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type).add(handler);
    };
    target.removeEventListener = (type, handler) => listeners.get(type)?.delete(handler);
    target.dispatchEvent = (event) => {
        for (const handler of [...(listeners.get(event.type) ?? [])]) handler.call(target, event);
        return true;
    };
    target.__listeners = listeners;
    return target;
}

/** Calls every listener of `type` registered on target (document, window or a stub element). */
export function fireEvent(target, type, init = {}) {
    const event = { type, target, defaultPrevented: false, preventDefault() { event.defaultPrevented = true; }, stopPropagation: noop, stopImmediatePropagation: noop, ...init };
    target.dispatchEvent(event);
    return event;
}

/**
 * Every DOM write made on stub elements, counted independently of the game's own helpers (src/ui/dom.js).
 * textContent, innerHTML, className, hidden, style and setAttribute count every assignment (a browser
 * mutates on those even when the value is the same); classList counts only real changes, as in a browser.
 */
export const domWrites = { text: 0, html: 0, className: 0, hidden: 0, style: 0, classList: 0, attributes: 0 };

export function resetDomWrites() {
    for (const key of Object.keys(domWrites)) domWrites[key] = 0;
}

/** All counted writes (innerHTML included). */
export function totalDomWrites() {
    let total = 0;
    for (const key of Object.keys(domWrites)) total += domWrites[key];
    return total;
}

function createClassList() {
    const set = new Set();
    const change = (name, on) => {
        if (set.has(name) === on) return;
        domWrites.classList += 1;
        if (on) set.add(name);
        else set.delete(name);
    };
    return {
        add: (...names) => names.forEach((name) => change(name, true)),
        remove: (...names) => names.forEach((name) => change(name, false)),
        toggle(name, force) {
            const on = force === undefined ? !set.has(name) : Boolean(force);
            change(name, on);
            return on;
        },
        contains: (name) => set.has(name),
        get length() { return set.size; },
    };
}

/** A plain property whose every assignment counts as one DOM write of `kind`. */
function defineCountedProperty(element, name, initial, kind) {
    let value = initial;
    Object.defineProperty(element, name, {
        get: () => value,
        set(next) {
            domWrites[kind] += 1;
            value = next;
        },
        enumerable: true,
        configurable: true,
    });
}

/** element.style: any property, every assignment counted. */
function createCountedStyle() {
    return new Proxy({}, {
        set(target, prop, value) {
            domWrites.style += 1;
            target[prop] = value;
            return true;
        },
    });
}

/** A forgiving element: text, html, style, classes, attributes, children, canvas context. */
export function createStubElement(tagName = "div") {
    const attributes = new Map();
    let parent = null;
    const element = createEventTarget({
        tagName: tagName.toUpperCase(),
        id: "",
        value: "",
        checked: false,
        disabled: false,
        width: tagName === "canvas" ? 300 : 0,
        height: tagName === "canvas" ? 150 : 0,
        style: createCountedStyle(),
        dataset: {},
        children: [],
        classList: createClassList(),
        get parentElement() {
            if (!parent) parent = createStubElement("div");
            return parent;
        },
        setAttribute: (name, value) => {
            domWrites.attributes += 1;
            attributes.set(name, String(value));
        },
        getAttribute: (name) => attributes.get(name) ?? null,
        removeAttribute: (name) => attributes.delete(name),
        hasAttribute: (name) => attributes.has(name),
        append: (...nodes) => element.children.push(...nodes),
        appendChild: (node) => {
            element.children.push(node);
            return node;
        },
        remove: noop,
        closest: () => null,
        querySelector: () => null,
        querySelectorAll: () => [],
        getBoundingClientRect: () => ({ left: 0, top: 0, right: element.width, bottom: element.height, width: element.width, height: element.height }),
        focus: noop,
        blur: noop,
        click: noop,
    });
    defineCountedProperty(element, "textContent", "", "text");
    defineCountedProperty(element, "innerHTML", "", "html");
    defineCountedProperty(element, "className", "", "className");
    defineCountedProperty(element, "hidden", false, "hidden");
    if (tagName === "canvas") {
        let context = null;
        element.getContext = (kind) => {
            if (kind !== "2d") return null;
            if (!context) context = createStub2dContext(element);
            return context;
        };
        element.toDataURL = () => "data:,";
    }
    return element;
}

function createStorage() {
    const map = new Map();
    return {
        getItem: (key) => (map.has(key) ? map.get(key) : null),
        setItem: (key, value) => map.set(key, String(value)),
        removeItem: (key) => map.delete(key),
        clear: () => map.clear(),
        key: (index) => [...map.keys()][index] ?? null,
        get length() { return map.size; },
    };
}

function defineGlobal(name, value) {
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true, enumerable: true });
}

let installed = null;

/** Installs the stubs once; later calls return the same handles. */
export function installDomStub() {
    if (installed) return installed;
    const elements = new Map();
    const body = createStubElement("body");
    const documentElement = createStubElement("html");
    const document = createEventTarget({
        hidden: false,
        visibilityState: "visible",
        body,
        documentElement,
        activeElement: null,
        createElement: (tag) => createStubElement(tag),
        createElementNS: (ns, tag) => createStubElement(tag),
        getElementById(id) {
            if (!elements.has(id)) {
                const element = createStubElement(id.toLowerCase().includes("canvas") ? "canvas" : "div");
                element.id = id;
                elements.set(id, element);
            }
            return elements.get(id);
        },
        querySelector: () => null,
        querySelectorAll: () => [],
    });
    const storage = createStorage();

    defineGlobal("window", globalThis);
    createEventTarget(globalThis);
    defineGlobal("document", document);
    defineGlobal("localStorage", storage);
    defineGlobal("navigator", { getGamepads: () => [], maxTouchPoints: 0, userAgent: "headless" });
    defineGlobal("matchMedia", () => ({ matches: false, addEventListener: noop, removeEventListener: noop }));
    defineGlobal("getComputedStyle", () => ({ getPropertyValue: () => "" }));
    defineGlobal("devicePixelRatio", 1);
    defineGlobal("innerWidth", 1280);
    defineGlobal("innerHeight", 720);
    if (typeof globalThis.requestAnimationFrame !== "function") defineGlobal("requestAnimationFrame", noop);

    installed = { document, window: globalThis, storage, elements };
    return installed;
}

/** Matches the few selector shapes the menus use: "a, b" of tag, tag.class, .class, [attr] and [attr="value"]. */
function matchesSelector(element, selector) {
    return selector.split(",").some((part) => {
        const [, tag, className, name, value] = part.trim().match(/^([a-z]+)?(?:\.([\w-]+))?(?:\[([\w-]+)(?:="([^"]*)")?\])?$/) ?? [null, "none"];
        if (tag && element.tagName !== tag.toUpperCase()) return false;
        if (className && !element.classList.contains(className)) return false;
        if (name && (value === undefined ? !element.hasAttribute(name) : element.getAttribute(name) !== value)) return false;
        return true;
    });
}

/**
 * Stub elements that can hold the focus, for menus written with innerHTML. A list turns the <button> tags of its
 * markup into child buttons; rewriting it removes the old ones, and a focused one drops the focus to the body,
 * as in a browser.
 */
export function createFocusTree(document) {
    const walk = (node) => node.children.flatMap((child) => [child, ...walk(child)]);

    function element(tagName = "div") {
        const node = createStubElement(tagName);
        node.parent = null;
        node.focus = () => {
            document.activeElement = node;
        };
        node.blur = () => {
            if (document.activeElement === node) document.activeElement = document.body;
        };
        node.contains = (other) => other === node || walk(node).includes(other);
        node.getClientRects = () => {
            for (let at = node; at; at = at.parent) if (at.hidden) return [];
            return [{}];
        };
        node.closest = (selector) => {
            for (let at = node; at; at = at.parent) if (matchesSelector(at, selector)) return at;
            return null;
        };
        node.querySelectorAll = (selector) => walk(node).filter((child) => matchesSelector(child, selector));
        node.querySelector = (selector) => node.querySelectorAll(selector)[0] ?? null;
        node.append = node.appendChild = (...added) => {
            for (const child of added) {
                child.parent = node;
                node.children.push(child);
            }
        };
        // A press bubbles to the ancestors with the button as target.
        node.click = () => {
            for (let at = node; at; at = at.parent) fireEvent(at, "click", { target: node });
        };
        return node;
    }

    function button(source) {
        const node = element("button");
        for (const [, name, value] of source.matchAll(/\s([\w-]+)(?:="([^"]*)")?/g)) {
            node.setAttribute(name, value ?? "");
            if (name === "class") for (const entry of value.split(/\s+/).filter(Boolean)) node.classList.add(entry);
            if (name.startsWith("data-")) node.dataset[name.slice(5).replace(/-(\w)/g, (_, letter) => letter.toUpperCase())] = value;
        }
        return node;
    }

    /** An element whose innerHTML builds its buttons. */
    function list(markup = "") {
        const node = element("div");
        let html = "";
        Object.defineProperty(node, "innerHTML", {
            get: () => html,
            set(next) {
                domWrites.html += 1;
                html = next;
                if (node.children.includes(document.activeElement)) document.activeElement = document.body;
                node.children.length = 0;
                node.append(...[...next.matchAll(/<button\b([^>]*)>/g)].map((match) => button(match[1])));
            },
            configurable: true,
        });
        node.innerHTML = markup;
        return node;
    }

    return { element, list, button };
}
