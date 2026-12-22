import * as THREE from "three";
import { createAudioDirector } from "./audio.js";
import { createGaragePreview } from "./garagePreview.js";
import { createInput } from "./input.js";
import { countDrawables, createRenderPipeline, installReflectionEnvironment } from "./render.js";
import { createFrameCap, isTouchDevice, resolveQualityChoice } from "./render/quality.js";
import { createInitialState, currentLook } from "./state.js";
import { createGameRuntime } from "./systems.js";
import { closeModal, closeTopModal, hideGameOver, mountHud, openModal, topModalPanel } from "./ui.js";
import { ACTION_LABELS, DEFAULT_BINDINGS, keyLabel, rebind } from "./bindings.js";
import { confirmFocus, moveFocus } from "./menuNav.js";
import { createOnboarding } from "./onboarding.js";
import { createSettings } from "./settings.js";
import { CAR_MODELS } from "./config.js";
import { createWorld } from "./world/build.js";
import { createLights, createSceneAndCamera, createSharedMaterials } from "./core/sceneSetup.js";
import { installSeededRandom } from "./core/rng.js";
import { createSimDt, readUrlOverrides } from "./core/urlOverrides.js";
import { SCENARIOS } from "./core/scenario.js";
import { profiler } from "./core/profiler.js";
import { createFakeInput, weaveInput } from "./core/fakeInput.js";
import "./styles.css";

// URL switches for measuring (?seed, ?bench, ?scenario, ?tier, ?dynres, ?audiotest, ?simdt); never saved.
const overrides = readUrlOverrides(location.search);
// ?simdt (DEV only): the game advances a simulated refresh rate per frame instead of the clock delta.
const simDt = import.meta.env.DEV ? createSimDt(overrides.simdt) : null;
if (overrides.seed !== null) installSeededRandom(overrides.seed);

const app = document.getElementById("app");
const ui = mountHud(app);
const state = createInitialState();
const audio = createAudioDirector();

const { scene, camera } = createSceneAndCamera(window.innerWidth / window.innerHeight);

// No canvas MSAA: the scene is anti-aliased in the composer target (MSAA per tier) or by FXAA (GPU-R2).
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: "high-performance" });
// Shadow type and on/off come from the quality tier (render.js applyQuality).
renderer.shadowMap.enabled = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.92;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.domElement.className = "game-canvas";
document.body.appendChild(renderer.domElement);

// Reflective materials (paint, glass, rims, water) take this env map; built before the world and cars.
installReflectionEnvironment(renderer);
const lights = createLights(scene);
const sharedMaterials = createSharedMaterials();

const world = createWorld(scene, sharedMaterials);
const post = createRenderPipeline({ renderer, scene, camera, sun: lights.sun, dynres: overrides.dynres !== false });
// Optional 30 FPS cap (rAF skip), setting "Bildrate begrenzen" (default on for touch phones and tablets).
const frameCap = createFrameCap(30);
const touchDevice = isTouchDevice({
    coarsePointer: window.matchMedia?.("(pointer: coarse)").matches ?? false,
    hoverNone: window.matchMedia?.("(hover: none)").matches ?? false,
});
const runtime = createGameRuntime({
    scene, camera, renderer, world, ui, state, sharedMaterials, audio, lights, post,
    keepRunningHidden: overrides.audiotest || Boolean(overrides.bench) || Boolean(overrides.scenario),
});
// ?scenario: switched off before the first reset, so the profile is not written at all.
if (overrides.scenario) runtime.disableSaving();
const settings = createSettings({
    prefersReducedMotion: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false,
    touchDevice,
    onChange: (key) => applySetting(key),
});
state.settings = settings.values;
state.cameraMode = settings.values.cameraMode;
state.saveSettings = () => settings.save();
const onboarding = createOnboarding({
    isDone: () => settings.values.onboardingDone,
    onComplete: () => settings.set("onboardingDone", true),
});

function applySetting(key) {
    const v = settings.values;
    // ?audiotest: master at 0 instead of muting, so the audio graph keeps running for measurements.
    if (["master", "music", "sfx"].includes(key)) audio.setVolumes({ master: overrides.audiotest ? 0 : v.master, music: v.music, sfx: v.sfx });
    if (key === "muted") {
        audio.setMuted(overrides.audiotest ? false : v.muted);
        syncMuteButton();
    }
    // ?tier wins over the saved choice for this session and is never written back.
    if (key === "quality") post.setQuality(resolveQualityChoice(v.quality, overrides.tier).choice);
    if (key === "frameCap") {
        frameCap.enabled = v.frameCap;
        // Capped frames are slow by design: dynres and the auto probe must not read them as a slow GPU.
        post.setFrameBudget(v.frameCap ? frameCap.budgetSeconds : null);
    }
    if (key === "reducedMotion") post.setReducedMotion(v.reducedMotion);
    if (key === "cameraMode") state.cameraMode = v.cameraMode;
}

function syncMuteButton() {
    ui.muteBtn.textContent = settings.values.muted ? "🔇" : "🔊";
    ui.muteBtn.classList.toggle("muted", settings.values.muted);
    ui.muteBtn.setAttribute("aria-pressed", String(settings.values.muted));
}

for (const key of ["master", "music", "sfx", "muted", "quality", "frameCap", "reducedMotion"]) applySetting(key);
syncMuteButton();
if (overrides.audiotest) audio.unlock();

// Which dialog or menu currently owns the controller (null while driving).
function menuScope() {
    const modal = topModalPanel();
    if (modal) return modal;
    if (state.screen === "garage") return ui.garagePanel;
    if (state.screen === "gameover") return ui.gameOver;
    if (state.screen === "menu") return ui.mainMenu;
    if (state.paused && state.screen === "playing") return ui.pauseOverlay;
    return null;
}

const input = createInput({
    bindings: settings.values.bindings,
    onRestart: () => {
        if (state.screen === "playing" || state.screen === "gameover") runtime.reset();
    },
    onSwitchCar: (index) => runtime.switchCar(index),
    onUserGesture: () => audio.unlock(),
    menuActive: () => menuScope() !== null,
    onMenuMove: (direction) => {
        const scope = menuScope();
        if (scope) moveFocus(scope, direction);
    },
    onMenuConfirm: () => {
        const scope = menuScope();
        if (scope) confirmFocus(scope);
    },
    onMenuBack: () => {
        if (topModalPanel()) closeTopModal();
        else if (state.screen === "garage") runtime.closeGarage();
        else if (state.paused && state.screen === "playing") state.paused = false;
    },
    onPadConnection: (connected) => {
        state.statusMessage = connected ? "Controller verbunden." : "Controller getrennt.";
        state.statusTimer = 2.5;
    },
});
state.rumble = (force) => input.rumble(force);

// Key rebinding list inside the settings dialog.
const bindingList = document.getElementById("bindingList");
function renderBindings() {
    bindingList.innerHTML = "";
    for (const action of Object.keys(DEFAULT_BINDINGS)) {
        const row = document.createElement("div");
        row.className = "binding-row";
        const label = document.createElement("span");
        label.textContent = ACTION_LABELS[action];
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = keyLabel(settings.values.bindings[action]);
        button.setAttribute("aria-label", `${ACTION_LABELS[action]}: Taste ${keyLabel(settings.values.bindings[action])}, zum Ändern drücken`);
        button.addEventListener("click", () => {
            button.textContent = "Taste drücken …";
            input.captureNextKey((key) => {
                if (key) {
                    const next = rebind(settings.values.bindings, action, key);
                    settings.set("bindings", next);
                    input.setBindings(settings.values.bindings);
                }
                renderBindings();
            });
        });
        row.append(label, button);
        bindingList.append(row);
    }
}
renderBindings();
document.getElementById("bindingReset").addEventListener("click", () => {
    settings.set("bindings", { ...DEFAULT_BINDINGS });
    input.setBindings(settings.values.bindings);
    renderBindings();
});

ui.restartBtn.addEventListener("click", () => runtime.reset());
ui.muteBtn.addEventListener("click", () => {
    audio.unlock();
    settings.set("muted", !settings.values.muted);
});

// Pause menu
ui.pauseResumeBtn.addEventListener("click", () => {
    state.paused = false;
});
ui.pauseSettingsBtn.addEventListener("click", () => openSettings());
ui.pauseRestartBtn.addEventListener("click", () => runtime.reset());
ui.pauseMenuBtn.addEventListener("click", () => runtime.openMenu());

// Game over
ui.gameOverGarageBtn.addEventListener("click", () => {
    hideGameOver(ui);
    runtime.openGarage();
});
ui.gameOverMenuBtn.addEventListener("click", () => {
    hideGameOver(ui);
    runtime.openMenu();
});

// Settings, controls, wipe confirmation
const controlsById = (id) => document.getElementById(id);
const settingControls = {
    master: controlsById("setMaster"),
    music: controlsById("setMusic"),
    sfx: controlsById("setSfx"),
    quality: controlsById("setQuality"),
    cameraMode: controlsById("setCamera"),
    camera: controlsById("setCameraView"),
    shake: controlsById("setShake"),
    reducedMotion: controlsById("setReduced"),
    frameCap: controlsById("setFrameCap"),
    muted: controlsById("setMuted"),
};

function syncSettingsPanel() {
    for (const [key, control] of Object.entries(settingControls)) {
        if (control.type === "checkbox") control.checked = Boolean(settings.values[key]);
        else control.value = settings.values[key];
    }
}

function openSettings() {
    audio.unlock();
    syncSettingsPanel();
    openModal(ui.settingsPanel);
}

for (const [key, control] of Object.entries(settingControls)) {
    control.addEventListener("input", () => {
        settings.set(key, control.type === "checkbox" ? control.checked : control.type === "range" ? Number(control.value) : control.value);
    });
}
controlsById("settingsCloseBtn").addEventListener("click", () => closeModal(ui.settingsPanel));
controlsById("setOnboarding").addEventListener("click", () => {
    settings.set("onboardingDone", false);
    onboarding.restart();
    state.statusMessage = "Tutorial zurückgesetzt. Es startet im nächsten Run.";
    state.statusTimer = 2.5;
});
ui.menuSettingsBtn.addEventListener("click", () => openSettings());
ui.menuControlsBtn.addEventListener("click", () => openModal(ui.controlsPanel));
controlsById("controlsCloseBtn").addEventListener("click", () => closeModal(ui.controlsPanel));
controlsById("confirmNoBtn").addEventListener("click", () => closeModal(ui.confirmPanel));
controlsById("confirmYesBtn").addEventListener("click", () => {
    closeModal(ui.confirmPanel);
    runtime.resetProfile();
});

// UI sounds: a tick when the pointer enters a button, a click when it is pressed.
let lastHovered = null;
document.addEventListener("mouseover", (event) => {
    const button = event.target.closest?.("button");
    if (button && button !== lastHovered && !button.disabled) audio.uiHover();
    lastHovered = button ?? null;
});
document.addEventListener("click", (event) => {
    if (event.target.closest?.("button")) audio.uiClick();
});

// Buttons keep focus after a click; drop it while driving so Space (drift) cannot re-trigger them.
document.addEventListener("click", (event) => {
    if (state.screen === "playing" && !state.paused) event.target.closest?.("button")?.blur();
});
ui.startBtn.addEventListener("click", () => {
    audio.unlock();
    runtime.startRun();
});
ui.garageBtn.addEventListener("click", () => runtime.openGarage());
ui.closeGarageBtn.addEventListener("click", () => runtime.closeGarage());
ui.wipeProfileBtn.addEventListener("click", () => openModal(ui.confirmPanel));
ui.lookList.addEventListener("click", (event) => {
    const button = event.target.closest("[data-look-key]");
    if (button) runtime.setLookOption(button.dataset.lookKey, button.dataset.lookId);
});
ui.carList.addEventListener("click", (event) => {
    const button = event.target.closest("[data-car-index]");
    if (!button) return;
    runtime.buyOrSelectCar(Number(button.dataset.carIndex));
});
ui.upgradeList.addEventListener("click", (event) => {
    const button = event.target.closest("[data-upgrade-id]");
    if (!button) return;
    runtime.buyUpgrade(button.dataset.upgradeId);
});
runtime.reset({ showMenu: true });
const garagePreview = createGaragePreview({ renderer, canvas: ui.garagePreview, sharedMaterials });

const clock = new THREE.Clock();

// Loading screen while the police shaders compile; gone after 6 s at the latest, so the start never hangs.
const loading = document.createElement("div");
loading.className = "loading-screen";
loading.textContent = "Lädt …";
document.body.appendChild(loading);
const hideLoading = () => loading.remove();
setTimeout(hideLoading, 6000);
runtime.prewarm().then(hideLoading);

// Dev-only vehicle gallery: open the game with ?gallery.
let gallery = null;
if (import.meta.env.DEV && new URLSearchParams(location.search).has("gallery")) {
    import("./gallery.js").then(({ createGallery }) => {
        gallery = createGallery({ renderer, sharedMaterials });
        document.getElementById("app").style.display = "none";
    });
}

// ?bench: poses run once synchronously before the loop starts; flight drives the loop for 60 s.
let flight = null;
function publishBench(result) {
    window.__street = window.__street ?? {};
    window.__street.bench = result;
    console.log("[bench]", JSON.stringify(result));
}

function animate(now = performance.now()) {
    requestAnimationFrame(animate);
    // The cap skips whole rAFs; the clock keeps running, so the next drawn frame gets the full delta.
    if (frameCap.shouldSkip(now)) return;
    const rawDt = clock.getDelta();
    const dt = simDt ? simDt() : Math.min(rawDt, 0.05);
    if (gallery) {
        gallery.render(dt);
        return;
    }
    if (flight?.frame(rawDt)) flight = null;
    const activeInput = flight?.input ?? input;
    input.update(dt);
    state.tip = onboarding.update(state, dt);
    runtime.update(dt, activeInput);
    if (state.screen === "garage") garagePreview.update(dt, CAR_MODELS[state.playerModelIndex], currentLook(state));
}

window.addEventListener("resize", () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    // Also lets one frame through the pause gate, so a paused game redraws at the new size (GPU-M4).
    post.resize();
});

renderer.domElement.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    state.running = false;
    state.statusMessage = "Grafik-Kontext verloren. Bitte Seite neu laden.";
    state.statusTimer = 99;
});

const perf = { snapshot: () => runtime.perfSnapshot(), profiler };
// Pane scripts drive the loop with __street.runtime.update(1 / 60, __street.fakeInput.create({ throttle: true })),
// or with the real `input` to exercise touch buttons and keys.
if (import.meta.env.DEV) {
    const fakeInput = { create: createFakeInput, weave: weaveInput };
    window.__street = { state, post, runtime, renderer, ui, audio, input, perf, overrides, fakeInput, bench: null };
}

if (overrides.bench) {
    import("./core/bench.js").then(({ runPoseBench, startFlightBench }) => {
        if (!import.meta.env.DEV) window.__street = { perf, bench: null };
        const context = { runtime, renderer, post, camera, state, countDrawables: () => countDrawables(scene, camera) };
        const options = { scene: overrides.bench, seed: overrides.seed };
        if (overrides.benchMode === "flight") flight = startFlightBench(context, { ...options, onDone: publishBench });
        else publishBench(runPoseBench(context, options));
    })
        .catch((error) => console.error("[bench] failed", error))
        .finally(() => {
            clock.getDelta();
            animate();
        });
} else {
    // ?scenario: the scene is prepared headless (no frame drawn), then the loop shows it.
    if (overrides.scenario) {
        SCENARIOS[overrides.scenario]({ runtime, state, world });
        clock.getDelta();
    }
    animate();
}
