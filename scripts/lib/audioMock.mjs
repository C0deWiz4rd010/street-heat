/**
 * Mock Web Audio for headless tests: AudioParams count their automation calls (setTargetAtTime above all),
 * the context knows `state`, `suspend()` and `resume()`. No sound, no timers.
 */

const noop = () => {};

export function createAudioParam(value = 0, counts) {
    const param = {
        value,
        defaultValue: value,
        setTargetAtTime(target) {
            counts.setTargetAtTime += 1;
            param.value = target;
            return param;
        },
        setValueAtTime(target) {
            counts.setValueAtTime += 1;
            param.value = target;
            return param;
        },
        linearRampToValueAtTime(target) {
            counts.ramps += 1;
            param.value = target;
            return param;
        },
        exponentialRampToValueAtTime(target) {
            counts.ramps += 1;
            param.value = target;
            return param;
        },
        cancelScheduledValues() {
            counts.cancels += 1;
            return param;
        },
        cancelAndHoldAtTime() {
            counts.cancels += 1;
            return param;
        },
    };
    return param;
}

// Which AudioParams each node type exposes (only what the game touches, plus common extras).
const NODE_PARAMS = {
    Gain: { gain: 1 },
    Oscillator: { frequency: 440, detune: 0 },
    BiquadFilter: { frequency: 350, Q: 1, gain: 0, detune: 0 },
    BufferSource: { playbackRate: 1, detune: 0 },
    DynamicsCompressor: { threshold: -24, knee: 30, ratio: 12, attack: 0.003, release: 0.25 },
    StereoPanner: { pan: 0 },
    Delay: { delayTime: 0 },
    ConstantSource: { offset: 1 },
};

function createNode(context, kind) {
    const counts = context.counts;
    counts.nodes[kind] = (counts.nodes[kind] ?? 0) + 1;
    const node = {
        kind,
        context,
        connect(destination) {
            counts.connects += 1;
            return destination;
        },
        disconnect() {
            counts.disconnects += 1;
        },
        start() {
            counts.starts += 1;
        },
        stop() {
            counts.stops += 1;
        },
        addEventListener: noop,
        removeEventListener: noop,
        onended: null,
        type: "",
        buffer: null,
        loop: false,
        curve: null,
        oversample: "none",
        fftSize: 2048,
        frequencyBinCount: 1024,
        getByteFrequencyData: noop,
        getByteTimeDomainData: noop,
        getFloatTimeDomainData: noop,
        setPeriodicWave: noop,
    };
    for (const [name, value] of Object.entries(NODE_PARAMS[kind] ?? {})) node[name] = createAudioParam(value, counts);
    return node;
}

export function createMockAudioContext({ state = "running", sampleRate = 8000 } = {}) {
    const counts = {
        setTargetAtTime: 0,
        setValueAtTime: 0,
        ramps: 0,
        cancels: 0,
        connects: 0,
        disconnects: 0,
        starts: 0,
        stops: 0,
        suspend: 0,
        resume: 0,
        nodes: {},
    };
    const context = {
        state,
        sampleRate,
        currentTime: 0,
        counts,
        listener: {},
        suspend() {
            counts.suspend += 1;
            context.state = "suspended";
            return Promise.resolve();
        },
        resume() {
            counts.resume += 1;
            context.state = "running";
            return Promise.resolve();
        },
        close() {
            context.state = "closed";
            return Promise.resolve();
        },
        /** Test helper: moves the audio clock forward. */
        advance(seconds) {
            context.currentTime += seconds;
        },
        createBuffer(channels, length, rate) {
            const data = Array.from({ length: channels }, () => new Float32Array(length));
            return { numberOfChannels: channels, length, sampleRate: rate, duration: length / rate, getChannelData: (i) => data[i] };
        },
        createPeriodicWave: () => ({}),
        createAnalyser: () => createNode(context, "Analyser"),
        createConvolver: () => createNode(context, "Convolver"),
        createWaveShaper: () => createNode(context, "WaveShaper"),
    };
    context.destination = createNode(context, "Destination");
    for (const kind of ["Gain", "Oscillator", "BiquadFilter", "BufferSource", "DynamicsCompressor", "StereoPanner", "Delay", "ConstantSource"]) {
        context[`create${kind}`] = () => createNode(context, kind);
    }
    return context;
}

/**
 * Installs a mock AudioContext constructor on globalThis (window === globalThis under domStub).
 * Intervals started while installed (the music scheduler) are recorded and cleared by restore(),
 * so a test cannot keep the process alive.
 * Returns { contexts, restore }: every context the code under test created, and an undo function.
 */
export function installAudioMock(options = {}) {
    const previous = globalThis.AudioContext;
    const realSetInterval = globalThis.setInterval;
    const timers = [];
    const contexts = [];
    globalThis.AudioContext = function MockAudioContext() {
        const context = createMockAudioContext(options);
        contexts.push(context);
        return context;
    };
    globalThis.setInterval = (handler, ms, ...args) => {
        const timer = realSetInterval(handler, ms, ...args);
        timer.unref?.();
        timers.push(timer);
        return timer;
    };
    return {
        contexts,
        restore() {
            globalThis.AudioContext = previous;
            globalThis.setInterval = realSetInterval;
            for (const timer of timers) clearInterval(timer);
        },
    };
}
