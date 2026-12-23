import * as THREE from "three";
import { createAudioDirector } from "./audio.js";
import { createGaragePreview } from "./garagePreview.js";
import { createInput } from "./input.js";
import { countDrawables, createRenderPipeline, installReflectionEnvironment } from "./render.js";
import { createFrameCap, isTouchDevice, resolveQualityChoice } from "./render/quality.js";
import { createInitialState, currentLook } from "./state.js";
import { inRun } from "./core/screens.js";
import { installSafeCompile } from "./core/safeCompile.js";
import { createGameRuntime } from "./systems.js";
import { NEON_UNLOCK } from "./game/vehicleVisuals.js";
import { closeModal, closeTopModal, createResultsPress, isCounting, mountHud, openModal, renderControls, skipCount, topModalPanel } from "./ui.js";
import { setInputDevice } from "./inputGlyphs.js";
import { fullscreenSupported, soundHintVisible, toggleFullscreen, watchTouchMode } from "./ui/shell.js";
import { setHidden } from "./ui/dom.js";
import { ACTION_LABELS, DEFAULT_BINDINGS, keyLabel, rebind } from "./bindings.js";
import { confirmFocus, moveFocus } from "./menuNav.js";
import { createGarageControls } from "./ui/garage.js";
import { createOnboarding } from "./onboarding.js";
import { createSettings } from "./settings.js";
import { CAR_MODELS } from "./config.js";
import { createWorld } from "./world/build.js";
import { createLights, createSceneAndCamera, createSharedMaterials } from "./core/sceneSetup.js";
import { installSeededRandom } from "./core/rng.js";
import { createSimDt, readUrlOverrides } from "./core/urlOverrides.js";
import { SCENARIOS } from "./core/scenario.js";
import { LOAD_TIMEOUT_MS, MODELS_ENABLED, loadBytes, parseModels, setModels } from "./render/models.js";
import { createLoadingScreen } from "./ui/loading.js";
import { profiler } from "./core/profiler.js";
import { createFakeInput, weaveInput } from "./core/fakeInput.js";
import "./styles.css";

// URL switches for measuring (?seed, ?bench, ?scenario, ?tier, ?dynres, ?audiotest, ?simdt); never saved.
const overrides = readUrlOverrides(location.search);
// ?simdt (DEV only): the game advances a simulated refresh rate per frame instead of the clock delta.
const simDt = import.meta.env.DEV ? createSimDt(overrides.simdt) : null;
if (overrides.seed !== null) installSeededRandom(overrides.seed);

const prefersReducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
const touchDevice = isTouchDevice({
    coarsePointer: window.matchMedia?.("(pointer: coarse)").matches ?? false,
    hoverNone: window.matchMedia?.("(hover: none)").matches ?? false,
});
// boot() takes over the reaction to a changed setting once the game is built.
let onSettingChange = () => {};
const settings = createSettings({ prefersReducedMotion, touchDevice, onChange: (key) => onSettingChange(key) });
document.body.classList.toggle("reduced-motion", settings.values.reducedMotion);
// Up before anything else: it covers the model files and the shader preparation.
const loading = createLoadingScreen();

/** Model files first, then the world and everything else. No top-level await: the build target has none. */
async function boot() {
    loading.progress(0.1);
    const bytes = MODELS_ENABLED && overrides.models ? await loadBytes({ timeoutMs: LOAD_TIMEOUT_MS }) : {};
    const models = parseModels(bytes);
    setModels(models);

    const app = document.getElementById("app");
    const ui = mountHud(app);
    const state = createInitialState();
    const audio = createAudioDirector();

    const { scene, camera } = createSceneAndCamera(window.innerWidth / window.innerHeight);

    // No canvas MSAA: the scene is anti-aliased in the composer target (MSAA per tier) or by FXAA (GPU-R2).
    const renderer = installSafeCompile(new THREE.WebGLRenderer({ antialias: false, powerPreference: "high-performance" }));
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
    const runtime = createGameRuntime({
        scene, camera, renderer, world, ui, state, sharedMaterials, audio, lights, post,
        keepRunningHidden: overrides.audiotest || Boolean(overrides.bench) || Boolean(overrides.scenario),
    });
    // ?scenario: switched off before the first reset, so the profile is not written at all.
    if (overrides.scenario || overrides.bench) runtime.disableSaving();
    // Touch layout and prompts in touch terms on a phone, else from the first touch; the first key or pad button
    // switches the prompts back (inputGlyphs.js).
    watchTouchMode({ body: document.body, target: window, touchDevice, onTouch: () => setInputDevice("touch") });
    // A long press on stick or buttons must not open the browser's context menu.
    ui.touchControls.addEventListener("contextmenu", (event) => event.preventDefault());
    onSettingChange = applySetting;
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
        if (key === "reducedMotion") {
            post.setReducedMotion(v.reducedMotion);
            // styles.css switches its transitions and animations off.
            document.body.classList.toggle("reduced-motion", v.reducedMotion);
        }
        if (key === "cameraMode") state.cameraMode = v.cameraMode;
        if (key === "hudScale") document.body.style.setProperty("--hud-size", String(v.hudScale / 100));
    }

    function syncMuteButton() {
        ui.muteBtn.textContent = settings.values.muted ? "🔇" : "🔊";
        ui.muteBtn.classList.toggle("muted", settings.values.muted);
        ui.muteBtn.setAttribute("aria-pressed", String(settings.values.muted));
    }

    for (const key of ["master", "music", "sfx", "muted", "quality", "frameCap", "reducedMotion", "hudScale"]) applySetting(key);
    syncMuteButton();
    if (overrides.audiotest) audio.unlock();

    // Which dialog or menu currently owns the controller (null while driving).
    function menuScope() {
        const modal = topModalPanel();
        if (modal) return modal;
        if (state.screen === "garage") return ui.garagePanel;
        if (state.screen === "results") return ui.gameOver;
        if (state.screen === "menu") return ui.mainMenu;
        if (state.screen === "paused") return ui.pauseOverlay;
        return null;
    }

    const input = createInput({
        bindings: settings.values.bindings,
        onRestart: () => {
            if (inRun(state.screen) || state.screen === "results") runtime.reset();
        },
        restartNeedsHold: () => inRun(state.screen),
        onSwitchCar: (index) => runtime.switchCar(index),
        onUserGesture: () => audio.unlock(),
        menuActive: () => menuScope() !== null,
        onMenuMove: (direction) => {
            const scope = menuScope();
            if (scope) moveFocus(scope, direction);
        },
        driving: () => state.screen === "playing" && !topModalPanel(),
        onMenuConfirm: () => {
            if (skipResultsCount()) return;
            const scope = menuScope();
            if (scope) confirmFocus(scope);
        },
        onMenuBack: () => {
            if (topModalPanel()) closeTopModal();
            else if (state.screen === "garage") runtime.closeGarage();
            else runtime.resume();
        },
        onMenuTab: (delta) => {
            if (state.screen === "garage" && !topModalPanel()) garageControls.cycle(delta);
        },
        onPadConnection: (connected) => {
            runtime.notify(connected ? "Controller verbunden." : "Controller getrennt.", { duration: 2.5, key: "pad" });
        },
    });
    state.rumble = (force) => input.rumble(force);

    /** While the results count up, the first press jumps to the end instead of pressing a button. */
    function skipResultsCount() {
        if (state.screen !== "results" || topModalPanel() || !isCounting(ui)) return false;
        skipCount(ui, state);
        return true;
    }
    const resultsPress = createResultsPress({ screen: () => state.screen, skip: skipResultsCount });
    window.addEventListener("keydown", resultsPress.keydown, true);
    ui.gameOver.addEventListener("pointerdown", resultsPress.pointerdown);
    ui.gameOver.addEventListener("click", resultsPress.click, true);

    // Job phone (touch): the button opens and closes the list, a tap on an offer takes it. pointerdown, because a
    // second finger (the stick is held) gets no click.
    ui.phoneBtn.addEventListener("pointerdown", (event) => {
        event.preventDefault();
        runtime.phone.toggle();
    });
    ui.phone.addEventListener("pointerdown", (event) => {
        const offer = event.target.closest("[data-offer]");
        if (!offer) return;
        event.preventDefault();
        runtime.phone.pick(Number(offer.dataset.offer));
    });

    ui.menuDistrict.addEventListener("input", () => runtime.setStartDistrict(ui.menuDistrict.value || null));
    ui.pauseSkipBtn.addEventListener("click", () => {
        onboarding.skip();
        state.tip = "";
        runtime.resume();
    });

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
    // Any click is a gesture the browser accepts for sound; the hint in menu and pause is one of them.
    document.addEventListener("click", () => audio.unlock(), true);

    // Pause menu
    ui.pauseResumeBtn.addEventListener("click", () => runtime.resume());
    ui.pauseSettingsBtn.addEventListener("click", () => openSettings());
    ui.pauseRestartBtn.addEventListener("click", () => runtime.reset());
    ui.pauseMenuBtn.addEventListener("click", () => runtime.openMenu());

    // Game over
    ui.gameOverGarageBtn.addEventListener("click", () => runtime.openGarage());
    ui.gameOverMenuBtn.addEventListener("click", () => runtime.openMenu());

    // Settings, controls, wipe confirmation
    const controlsById = (id) => document.getElementById(id);
    const settingControls = {
        master: controlsById("setMaster"),
        music: controlsById("setMusic"),
        sfx: controlsById("setSfx"),
        quality: controlsById("setQuality"),
        cameraMode: controlsById("setCamera"),
        camera: controlsById("setCameraView"),
        minimap: controlsById("setMinimap"),
        shake: controlsById("setShake"),
        hudScale: controlsById("setHudScale"),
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
        // The profile is only wiped from the main menu, never in the middle of a run.
        ui.wipeProfileBtn.hidden = state.screen !== "menu";
        openModal(ui.settingsPanel);
    }

    for (const [key, control] of Object.entries(settingControls)) {
        control.addEventListener("input", () => {
            settings.set(key, control.type === "checkbox" ? control.checked : control.type === "range" || key === "hudScale" ? Number(control.value) : control.value);
        });
    }
    controlsById("settingsCloseBtn").addEventListener("click", () => closeModal(ui.settingsPanel));
    controlsById("setOnboarding").addEventListener("click", () => {
        settings.set("onboardingDone", false);
        onboarding.restart();
        runtime.notify("Tutorial zurückgesetzt. Es startet im nächsten Run.", { duration: 2.5, key: "settings" });
    });
    ui.menuSettingsBtn.addEventListener("click", () => openSettings());
    ui.menuControlsBtn.addEventListener("click", () => {
        renderControls(ui);
        openModal(ui.controlsPanel);
    });
    controlsById("controlsCloseBtn").addEventListener("click", () => closeModal(ui.controlsPanel));
    controlsById("confirmNoBtn").addEventListener("click", () => closeModal(ui.confirmPanel));
    controlsById("confirmYesBtn").addEventListener("click", () => {
        closeModal(ui.confirmPanel);
        closeModal(ui.settingsPanel);
        runtime.resetProfile();
        ui.startBtn.focus();
    });

    // Fullscreen: offered only where the browser can (not on iPhone).
    ui.fullscreenBtn.hidden = !fullscreenSupported(document);
    ui.fullscreenBtn.addEventListener("click", async () => {
        if (!(await toggleFullscreen(document))) runtime.notify("Vollbild wurde vom Browser abgelehnt.", { duration: 2.5, key: "settings" });
    });
    document.addEventListener("fullscreenchange", () => {
        ui.fullscreenBtn.textContent = document.fullscreenElement ? "Vollbild beenden" : "Vollbild";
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
        if (state.screen === "playing") event.target.closest?.("button")?.blur();
    });
    ui.startBtn.addEventListener("click", () => {
        audio.unlock();
        runtime.startRun();
    });
    ui.garageBtn.addEventListener("click", () => runtime.openGarage());
    ui.closeGarageBtn.addEventListener("click", () => runtime.closeGarage());
    ui.wipeProfileBtn.addEventListener("click", () => openModal(ui.confirmPanel));
    const garageControls = createGarageControls({ ui, runtime });
    window.addEventListener("keydown", (event) => {
        if (state.screen === "garage" && !topModalPanel() && garageControls.handleKey(event, settings.values.bindings)) event.preventDefault();
    });
    runtime.reset({ showMenu: true });
    ui.startBtn.focus();
    // The preview's layer is copied over the world after each world frame, while the garage is up.
    const garagePreview = createGaragePreview({ renderer, element: ui.garagePreview, sharedMaterials });
    post.setOverlay(() => {
        if (state.screen === "garage") garagePreview.composite();
    });

    const clock = new THREE.Clock();

    // The bar stays while the police shaders compile; gone after 6 s at the latest, so the start never hangs.
    loading.progress(0.6);
    const shown = new Promise((resolve) => {
        const hideLoading = () => {
            // The first picture the player sees; performance.getEntriesByName("street:ready") reads it for the load times.
            if (loading.hide()) performance.mark("street:ready");
            resolve();
        };
        setTimeout(hideLoading, 6000);
        Promise.all([runtime.prewarm(), garagePreview.prewarm(CAR_MODELS[state.playerModelIndex], currentLook(state))]).then(hideLoading);
    });

    // Dev-only vehicle gallery: open the game with ?gallery.
    let gallery = null;
    if (import.meta.env.DEV && new URLSearchParams(location.search).has("gallery")) {
        import("./gallery.js").then(({ createGallery }) => {
            gallery = createGallery({ renderer, sharedMaterials });
            window.__street.gallery = gallery;
            document.getElementById("app").style.display = "none";
        });
    }

    // ?bench: poses run once synchronously before the loop starts; flight drives the loop for 60 s.
    let flight = null;
    function publishBench(result) {
        window.__street = window.__street ?? {};
        // A measurement with an unexpected fallback does not count.
        window.__street.bench = { ...result, models: models.status };
        console.log("[bench]", JSON.stringify(window.__street.bench));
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
        state.restartHold = input.restartHold;
        // Held Esc or pause skips the tutorial; the press itself has paused the run, so it goes on.
        if (inRun(state.screen) && onboarding.hold(dt, Boolean(input.keys.escape || input.keys.p))) runtime.resume();
        state.tip = onboarding.update(state, dt);
        // Before the world frame, which copies the preview layer into the canvas.
        if (state.screen === "garage") {
            const neon = state.unlocks.includes(NEON_UNLOCK);
            garagePreview.update(dt, CAR_MODELS[state.playerModelIndex], currentLook(state), { spin: input.lookX, still: settings.values.reducedMotion, upgrades: state.upgrades, neon });
        } else garagePreview.release();
        runtime.update(dt, activeInput);
        setHidden(ui.soundHint, !soundHintVisible(state.screen, audio.state, settings.values.muted));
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
        runtime.notify("Grafik-Kontext verloren. Bitte Seite neu laden.", { priority: "critical", duration: 99, key: "context" });
    });

    const perf = { snapshot: () => runtime.perfSnapshot(), profiler };
    // Pane scripts drive the loop with __street.runtime.update(1 / 60, __street.fakeInput.create({ throttle: true })),
    // or with the real `input` to exercise touch buttons and keys.
    if (import.meta.env.DEV) {
        const fakeInput = { create: createFakeInput, weave: weaveInput };
        Object.assign(window.__street, { state, post, runtime, renderer, ui, audio, input, perf, overrides, fakeInput, garagePreview, models: models.status, bench: null });
        // __street.layout(): overlaps, off-screen and clipped elements, small text and touch targets (core/layoutCheck.js).
        import("./core/layoutCheck.js").then(({ checkLayout, projectCarRect }) => {
            window.__street.layout = () => checkLayout({ car: projectCarRect(runtime.playerCar.position, camera) });
        });
    }

    if (overrides.bench) {
        await import("./core/bench.js").then(({ runPoseBench, startFlightBench }) => {
            if (!import.meta.env.DEV) window.__street = { perf, models: models.status, bench: null };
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
    await shown;
}

// DEV: __street.ready is there at once and resolves when the game is built and on screen (browser checks await it).
if (import.meta.env.DEV) window.__street = {};
const ready = boot();
if (import.meta.env.DEV) window.__street.ready = ready;
ready.catch((error) => {
    console.error("[boot] failed", error);
    loading.fail();
});
