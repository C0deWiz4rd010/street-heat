/** Minimal synchronous publish/subscribe, so modules can react to each other without knowing each other. */
export function createEventBus() {
    const handlers = new Map();

    /** Subscribes; returns the function that unsubscribes again. */
    function on(type, handler) {
        if (!handlers.has(type)) handlers.set(type, new Set());
        handlers.get(type).add(handler);
        return () => handlers.get(type).delete(handler);
    }

    function emit(type, payload) {
        const list = handlers.get(type);
        if (!list) return;
        for (const handler of list) handler(payload);
    }

    return { on, emit };
}
