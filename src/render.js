import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { FullScreenQuad, Pass } from "three/examples/jsm/postprocessing/Pass.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { installShadowCounter, profiler } from "./core/profiler.js";
import {
    QUALITY_CHOICES,
    QUALITY_CHOICE_LABELS,
    QUALITY_LEVELS,
    createDynamicResolution,
    createStillFrameGate,
    createTierProbe,
    basePixelRatio,
    frameTimeThresholds,
    describePostChain,
    detectTier,
} from "./render/quality.js";
import { setReflectionEnvironment } from "./render/materials.js";
import { applyWorldMaterial } from "./world/cityMesh.js";
import { setHeadlightSpotEnabled, setNpcShadowsEnabled } from "./vehicles.js";

export { QUALITY_LEVELS } from "./render/quality.js";

const SHADOW_HALF_EXTENT = 35;
/** Fixed moon direction (permanent night: no sun path any more). */
export const SUN_OFFSET = Object.freeze(new THREE.Vector3(45, 58, -32));
const SHADOW_TYPES = { pcfsoft: THREE.PCFSoftShadowMap, pcf: THREE.PCFShadowMap };
const NIGHT_GRADE = { lift: [0.012, 0.0, 0.026], gain: [0.9, 0.96, 1.16], saturation: 1.22, vignette: 0.4, bloom: [0.55, 0.7, 0.78] };
const STORM_GRADE = { ...NIGHT_GRADE, saturation: 1.14, bloom: [0.5, 0.66, 0.8] };
// Sky colours of the old night end of the day/night blend.
const SKY_TOP = new THREE.Color("#150a2e");
const SKY_GLOW = new THREE.Color("#ff3fa4");

// Shadow camera basis, built like Matrix4.lookAt from the moon towards its target (camera.up = +y).
const LIGHT_Z = SUN_OFFSET.clone().normalize();
const LIGHT_X = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), LIGHT_Z).normalize();
const LIGHT_Y = new THREE.Vector3().crossVectors(LIGHT_Z, LIGHT_X);

/** Right, up and back axes of the shadow camera (unit vectors). */
export function shadowLightBasis() {
    return { x: LIGHT_X, y: LIGHT_Y, z: LIGHT_Z };
}

/**
 * Shadow texel snap in light space (GPU-R5, RENDER-1): the ground focus (x, 0, z) is projected onto the
 * shadow camera's right/up axes, both rounded to `step` (one shadow-map texel, 2·extent/mapSize), and
 * moved back. The depth along the light stays, so the focus only slides along the light direction.
 */
export function snapShadowFocus(x, z, step, out) {
    const u = Math.round((x * LIGHT_X.x + z * LIGHT_X.z) / step) * step;
    const v = Math.round((x * LIGHT_Y.x + z * LIGHT_Y.z) / step) * step;
    const w = x * LIGHT_Z.x + z * LIGHT_Z.z;
    return out.set(
        LIGHT_X.x * u + LIGHT_Y.x * v + LIGHT_Z.x * w,
        LIGHT_X.y * u + LIGHT_Y.y * v + LIGHT_Z.y * w,
        LIGHT_X.z * u + LIGHT_Y.z * v + LIGHT_Z.z * w
    );
}

/**
 * One PMREM room environment for the reflective materials only (GPU-M1). Call once right after the
 * renderer exists and before the world and cars are built, so their materials pick it up.
 */
export function installReflectionEnvironment(renderer) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const target = pmrem.fromScene(new RoomEnvironment(), 0.04);
    pmrem.dispose();
    setReflectionEnvironment(target.texture);
    return target.texture;
}

const GRADE_FXAA = /* glsl */ `
    // Compact FXAA (Lottes' console variant), luma taken from a cheap tone curve so it works on HDR input.
    float fxaaLuma(vec3 c) { return dot(c / (1.0 + c), vec3(0.299, 0.587, 0.114)); }
    vec3 fxaaSample(vec2 uv) {
        vec3 rgbNW = texture2D(tDiffuse, uv + vec2(-1.0, -1.0) * uTexel).rgb;
        vec3 rgbNE = texture2D(tDiffuse, uv + vec2(1.0, -1.0) * uTexel).rgb;
        vec3 rgbSW = texture2D(tDiffuse, uv + vec2(-1.0, 1.0) * uTexel).rgb;
        vec3 rgbSE = texture2D(tDiffuse, uv + vec2(1.0, 1.0) * uTexel).rgb;
        vec3 rgbM = texture2D(tDiffuse, uv).rgb;
        float lumaNW = fxaaLuma(rgbNW);
        float lumaNE = fxaaLuma(rgbNE);
        float lumaSW = fxaaLuma(rgbSW);
        float lumaSE = fxaaLuma(rgbSE);
        float lumaM = fxaaLuma(rgbM);
        float lumaMin = min(lumaM, min(min(lumaNW, lumaNE), min(lumaSW, lumaSE)));
        float lumaMax = max(lumaM, max(max(lumaNW, lumaNE), max(lumaSW, lumaSE)));
        if (lumaMax - lumaMin < max(0.0312, lumaMax * 0.125)) return rgbM;
        vec2 dir = vec2(-((lumaNW + lumaNE) - (lumaSW + lumaSE)), (lumaNW + lumaSW) - (lumaNE + lumaSE));
        float dirReduce = max((lumaNW + lumaNE + lumaSW + lumaSE) * (0.25 / 8.0), 1.0 / 128.0);
        float rcpDirMin = 1.0 / (min(abs(dir.x), abs(dir.y)) + dirReduce);
        dir = clamp(dir * rcpDirMin, vec2(-8.0), vec2(8.0)) * uTexel;
        vec3 rgbA = 0.5 * (texture2D(tDiffuse, uv + dir * (1.0 / 3.0 - 0.5)).rgb + texture2D(tDiffuse, uv + dir * (2.0 / 3.0 - 0.5)).rgb);
        vec3 rgbB = rgbA * 0.5 + 0.25 * (texture2D(tDiffuse, uv - dir * 0.5).rgb + texture2D(tDiffuse, uv + dir * 0.5).rgb);
        float lumaB = fxaaLuma(rgbB);
        return (lumaB < lumaMin || lumaB > lumaMax) ? rgbA : rgbB;
    }
`;

const GRADE_OUTPUT_SHADER = {
    vertexShader: /* glsl */ `
        precision highp float;
        uniform mat4 modelViewMatrix;
        uniform mat4 projectionMatrix;
        attribute vec3 position;
        attribute vec2 uv;
        varying vec2 vUv;
        void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
    `,
    fragmentShader: /* glsl */ `
        precision highp float;
        uniform sampler2D tDiffuse;
        uniform vec2 uTexel;
        uniform float uVignette;
        uniform float uAberration;
        uniform float uSpeed;
        uniform float uTime;
        uniform float uSaturation;
        uniform vec3 uLift;
        uniform vec3 uGain;
        #include <tonemapping_pars_fragment>
        #include <colorspace_pars_fragment>
        varying vec2 vUv;
        #ifdef FXAA
        ${GRADE_FXAA}
        #endif
        void main() {
            vec2 fromCenter = vUv - 0.5;
            float dist = length(fromCenter);
            #ifdef FXAA
            vec3 col = fxaaSample(vUv);
            #else
            vec3 col = texture2D(tDiffuse, vUv).rgb;
            #endif
            // The two extra aberration taps only while nitro is on.
            if (uAberration > 0.0001) {
                vec2 shift = fromCenter * uAberration * dist;
                col.r = texture2D(tDiffuse, vUv + shift).r;
                col.b = texture2D(tDiffuse, vUv - shift).b;
            }
            col = col * uGain + uLift;
            float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
            col = mix(vec3(luma), col, uSaturation);
            float vig = smoothstep(0.82, 0.18, dist * (1.0 + uVignette));
            col *= mix(1.0 - uVignette, 1.0, vig);
            if (uSpeed > 0.01) {
                float angle = atan(fromCenter.y, fromCenter.x);
                float cell = floor(angle * 70.0);
                float h = fract(sin(cell * 91.7 + floor(uTime * 14.0) * 17.3) * 43758.5453);
                float streak = step(0.86, h) * smoothstep(0.28, 0.62, dist) * uSpeed;
                col += vec3(0.55, 0.7, 1.0) * streak * 0.35;
            }
            gl_FragColor = vec4(max(col, 0.0), 1.0);
            #ifdef ACES_FILMIC_TONE_MAPPING
            gl_FragColor.rgb = ACESFilmicToneMapping(gl_FragColor.rgb);
            #elif defined(AGX_TONE_MAPPING)
            gl_FragColor.rgb = AgXToneMapping(gl_FragColor.rgb);
            #elif defined(NEUTRAL_TONE_MAPPING)
            gl_FragColor.rgb = NeutralToneMapping(gl_FragColor.rgb);
            #elif defined(REINHARD_TONE_MAPPING)
            gl_FragColor.rgb = ReinhardToneMapping(gl_FragColor.rgb);
            #elif defined(LINEAR_TONE_MAPPING)
            gl_FragColor.rgb = LinearToneMapping(gl_FragColor.rgb);
            #endif
            #ifdef SRGB_TRANSFER
            gl_FragColor = sRGBTransferOETF(gl_FragColor);
            #endif
        }
    `,
};

const TONE_MAPPING_DEFINES = {
    [THREE.ACESFilmicToneMapping]: "ACES_FILMIC_TONE_MAPPING",
    [THREE.AgXToneMapping]: "AGX_TONE_MAPPING",
    [THREE.NeutralToneMapping]: "NEUTRAL_TONE_MAPPING",
    [THREE.ReinhardToneMapping]: "REINHARD_TONE_MAPPING",
    [THREE.LinearToneMapping]: "LINEAR_TONE_MAPPING",
};

/**
 * Grade, vignette, speed streaks, tone mapping, sRGB and optional FXAA in one full-screen pass (GPU-R6);
 * replaces the old grade ShaderPass plus OutputPass. Defines follow renderer.toneMapping/outputColorSpace.
 */
class GradeOutputPass extends Pass {
    constructor() {
        super();
        this.uniforms = {
            tDiffuse: { value: null },
            toneMappingExposure: { value: 1 },
            uTexel: { value: new THREE.Vector2(1, 1) },
            uVignette: { value: 0.32 },
            uAberration: { value: 0 },
            uSpeed: { value: 0 },
            uTime: { value: 0 },
            uSaturation: { value: 1.08 },
            uLift: { value: new THREE.Color(0, 0, 0) },
            uGain: { value: new THREE.Color(1, 1, 1) },
        };
        this.material = new THREE.RawShaderMaterial({
            name: "StreetHeatGradeOutput",
            uniforms: this.uniforms,
            vertexShader: GRADE_OUTPUT_SHADER.vertexShader,
            fragmentShader: GRADE_OUTPUT_SHADER.fragmentShader,
        });
        this.fsQuad = new FullScreenQuad(this.material);
        this.fxaa = false;
        this._colorSpace = null;
        this._toneMapping = null;
        this._fxaa = null;
    }

    setSize(width, height) {
        this.uniforms.uTexel.value.set(1 / Math.max(1, width), 1 / Math.max(1, height));
    }

    render(renderer, writeBuffer, readBuffer) {
        this.uniforms.tDiffuse.value = readBuffer.texture;
        this.uniforms.toneMappingExposure.value = renderer.toneMappingExposure;
        if (this._colorSpace !== renderer.outputColorSpace || this._toneMapping !== renderer.toneMapping || this._fxaa !== this.fxaa) {
            this._colorSpace = renderer.outputColorSpace;
            this._toneMapping = renderer.toneMapping;
            this._fxaa = this.fxaa;
            const defines = {};
            if (THREE.ColorManagement.getTransfer(this._colorSpace) === THREE.SRGBTransfer) defines.SRGB_TRANSFER = "";
            const toneDefine = TONE_MAPPING_DEFINES[this._toneMapping];
            if (toneDefine) defines[toneDefine] = "";
            if (this.fxaa) defines.FXAA = "";
            this.material.defines = defines;
            this.material.needsUpdate = true;
        }
        if (this.renderToScreen) {
            renderer.setRenderTarget(null);
        } else {
            renderer.setRenderTarget(writeBuffer);
            if (this.clear) renderer.clear(renderer.autoClearColor, renderer.autoClearDepth, renderer.autoClearStencil);
        }
        this.fsQuad.render(renderer);
    }

    dispose() {
        this.material.dispose();
        this.fsQuad.dispose();
    }
}

const SKY_VERTEX = /* glsl */ `
    varying vec3 vDir;
    void main() {
        vDir = normalize(position);
        vec4 pos = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = pos.xyww;
    }
`;

const SKY_FRAGMENT = /* glsl */ `
    uniform vec3 uTop;
    uniform vec3 uHorizon;
    uniform vec3 uGlow;
    uniform float uGlowAmount;
    varying vec3 vDir;
    void main() {
        float h = clamp(vDir.y * 1.6 + 0.12, 0.0, 1.0);
        vec3 col = mix(uHorizon, uTop, pow(h, 0.7));
        col += uGlow * uGlowAmount * pow(1.0 - h, 3.0);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
    }
`;

const BLOOM_MAX_MIPS = 5;
const ONE = new THREE.Vector3(1, 1, 1);

/**
 * Limits UnrealBloomPass to `mips` blur levels: the loops in render/setSize run over nMips, and the unused
 * levels get a zero tint so the composite ignores their stale targets.
 */
function setBloomMips(bloomPass, mips) {
    bloomPass.nMips = Math.max(1, Math.min(BLOOM_MAX_MIPS, mips));
    bloomPass.bloomTintColors.forEach((tint, index) => {
        if (index < bloomPass.nMips) tint.copy(ONE);
        else tint.set(0, 0, 0);
    });
}

/** Browser hints for the auto tier: touch phone, GPU renderer string. */
function readDeviceHints(renderer) {
    const media = (query) => window.matchMedia?.(query).matches ?? false;
    let gpu = "";
    try {
        const gl = renderer.getContext();
        const debugInfo = gl.getExtension("WEBGL_debug_renderer_info");
        gpu = String(gl.getParameter(debugInfo ? debugInfo.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? "");
    } catch {
        gpu = "";
    }
    return { coarsePointer: media("(pointer: coarse)"), hoverNone: media("(hover: none)"), gpu };
}

/**
 * Render pipeline over the existing scene: tier state (GPU-R4), composer chain or direct output, merged
 * grade/output pass, dynamic resolution, shadow follow, sky, pause gate. `dynres: false` (URL ?dynres=0)
 * keeps the scale at 1.
 */
export function createRenderPipeline({ renderer, scene, camera, sun, dynres: dynresEnabled = true }) {
    renderer.info.autoReset = false;
    const shadowStats = installShadowCounter(renderer);
    const hints = readDeviceHints(renderer);

    let choice = "auto";
    let tier = detectTier(hints);
    let probe = null;
    let bloomOverride = null;
    // Frame-cap interval in s (null = uncapped): dynres and the probe judge frame times against it.
    let frameBudget = null;
    const dynres = createDynamicResolution({ ...dynresConfig(QUALITY_LEVELS[tier]), enabled: dynresEnabled });
    const gate = createStillFrameGate(2);
    let still = false;
    let skyVisible = true;
    // Garage: the world is only a backdrop (no bloom, its slower frames are not judged); `overlay` draws on top.
    let backdrop = false;
    let overlay = null;

    const renderPass = new RenderPass(scene, camera);
    const bloomPass = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.3, 0.55, 0.95);
    // Bloom size follows CSS pixels times the tier's bloomScale, never the device pixel ratio (GPU-R6).
    // All five targets are always sized, so raising the mip count later finds them ready.
    const bloomSetSize = bloomPass.setSize.bind(bloomPass);
    bloomPass.setSize = () => {
        const scale = QUALITY_LEVELS[tier].bloomScale;
        const mips = bloomPass.nMips;
        bloomPass.nMips = BLOOM_MAX_MIPS;
        bloomSetSize(Math.max(2, Math.round(window.innerWidth * scale * 2)), Math.max(2, Math.round(window.innerHeight * scale * 2)));
        bloomPass.nMips = mips;
    };
    const gradePass = new GradeOutputPass();
    const grade = gradePass.uniforms;
    let composer = null;
    let chainKey = "";
    let chain = null;

    // Sky dome follows the camera; drawn last among opaques so only uncovered pixels shade it (GPU-R13).
    const skyUniforms = {
        uTop: { value: new THREE.Color("#0b1020") },
        uHorizon: { value: new THREE.Color("#111720") },
        uGlow: { value: SKY_GLOW.clone() },
        uGlowAmount: { value: 0.1 },
    };
    const sky = new THREE.Mesh(
        new THREE.SphereGeometry(200, 24, 12),
        new THREE.ShaderMaterial({
            uniforms: skyUniforms,
            vertexShader: SKY_VERTEX,
            fragmentShader: SKY_FRAGMENT,
            side: THREE.BackSide,
            depthWrite: false,
            fog: false,
        })
    );
    sky.frustumCulled = false;
    sky.renderOrder = 1e6;
    scene.add(sky);
    scene.add(sun.target);

    const target = { lift: new THREE.Color(), gain: new THREE.Color(), saturation: 1, vignette: 0.3 };
    const bloomTarget = [0.3, 0.55, 0.95];
    const shadowFocus = new THREE.Vector3();
    let nitroBlend = 0;
    let lightning = 0;
    let reducedMotion = false;
    let speedTarget = 0;
    let speedBlend = 0;
    let shadowStep = 0;

    function dynresConfig(q) {
        const { down, up } = frameTimeThresholds(q, frameBudget);
        return { down, up, min: q.dynResMin };
    }

    function config() {
        return QUALITY_LEVELS[tier];
    }

    function bloomOn() {
        return bloomOverride ?? config().bloom;
    }

    function disposeComposer() {
        if (!composer) return;
        composer.renderTarget1.dispose();
        composer.renderTarget2.dispose();
        composer = null;
    }

    /**
     * (Re)builds the composer when the chain plan changed: passes, target type, MSAA samples, FXAA.
     * `pixelRatio` is the tier's base ratio, so dynamic-resolution steps never rebuild the chain.
     */
    function buildChain(pixelRatio) {
        const plan = describePostChain(config(), { bloom: bloomOn(), pixelRatio });
        const key = `${plan.composer}|${plan.passes.join(",")}|${plan.targetType}|${plan.samples}|${plan.fxaa}`;
        if (key === chainKey) return;
        chainKey = key;
        chain = plan;
        disposeComposer();
        if (!plan.composer) return;
        const byte = plan.targetType === "byte";
        const renderTarget = new THREE.WebGLRenderTarget(1, 1, {
            type: byte ? THREE.UnsignedByteType : THREE.HalfFloatType,
            samples: plan.samples,
        });
        // An 8-bit target stores sRGB-encoded values (hardware encode/decode) to avoid dark banding.
        if (byte) renderTarget.texture.colorSpace = THREE.SRGBColorSpace;
        renderTarget.texture.name = "StreetHeat.scene";
        composer = new EffectComposer(renderer, renderTarget);
        composer.addPass(renderPass);
        if (plan.passes.includes("bloom")) composer.addPass(bloomPass);
        gradePass.fxaa = plan.fxaa;
        composer.addPass(gradePass);
    }

    /** Pixel ratio = min(dpr, tier cap) x dynamic scale; sizes the canvas and the composer. */
    function applyResolution() {
        const q = config();
        const base = basePixelRatio(q, window.devicePixelRatio);
        renderer.setPixelRatio(base * dynres.scale);
        buildChain(base);
        const w = window.innerWidth;
        const h = window.innerHeight;
        renderer.setSize(w, h);
        if (composer) {
            composer.setPixelRatio(renderer.getPixelRatio());
            composer.setSize(w, h);
        }
        gate.force();
    }

    /** Applies the active tier: shadows, light set, casters, bloom, chain and resolution (GPU-R4). */
    function applyQuality() {
        const q = config();
        const shadows = q.shadowType !== "none";
        renderer.shadowMap.enabled = shadows;
        renderer.shadowMap.type = SHADOW_TYPES[q.shadowType] ?? THREE.PCFShadowMap;
        sun.castShadow = shadows;
        if (shadows && sun.shadow.mapSize.x !== q.shadowMap) {
            sun.shadow.mapSize.set(q.shadowMap, q.shadowMap);
            sun.shadow.map?.dispose();
            sun.shadow.map = null;
        }
        shadowStep = shadows ? (SHADOW_HALF_EXTENT * 2) / q.shadowMap : 0;
        setHeadlightSpotEnabled(q.playerSpot);
        setNpcShadowsEnabled(q.npcShadows);
        applyTierToScene(scene, q);
        setBloomMips(bloomPass, q.bloomMips);
        dynres.configure(dynresConfig(q));
        if (typeof document !== "undefined" && document.body) {
            document.body.classList.toggle("hud-blur", q.hudBlur);
            for (const name of Object.keys(QUALITY_LEVELS)) document.body.classList.toggle(`quality-${name}`, name === tier);
        }
        applyResolution();
    }

    /** `next`: "auto" | "high" | "low" | "mobile". Auto guesses from the device and then runs the 3 s probe. */
    function setQuality(next) {
        if (!QUALITY_CHOICES.includes(next)) return;
        choice = next;
        if (next === "auto") {
            tier = detectTier(hints);
            probe = createTierProbe(tier, { budget: frameBudget });
        } else {
            tier = next;
            probe = null;
        }
        applyQuality();
    }

    function cycleQuality() {
        setQuality(QUALITY_CHOICES[(QUALITY_CHOICES.indexOf(choice) + 1) % QUALITY_CHOICES.length]);
        return choice;
    }

    function qualityLabel() {
        const label = QUALITY_CHOICE_LABELS[choice];
        return choice === "auto" ? `${label} (${config().label})` : label;
    }

    /** Called from the weather visuals: fog colour and weather mode (permanent night). */
    function setAtmosphere(color, weatherMode) {
        skyUniforms.uHorizon.value.copy(color);
        skyUniforms.uTop.value.copy(color).multiplyScalar(0.35).lerp(SKY_TOP, 0.5);
        const g = weatherMode === "storm" || weatherMode === "fog" ? STORM_GRADE : NIGHT_GRADE;
        target.lift.setRGB(g.lift[0], g.lift[1], g.lift[2]);
        target.gain.setRGB(g.gain[0], g.gain[1], g.gain[2]);
        target.saturation = g.saturation;
        target.vignette = g.vignette;
        bloomTarget[0] = g.bloom[0];
        bloomTarget[1] = g.bloom[1];
        bloomTarget[2] = g.bloom[2];
    }

    function setReducedMotion(value) {
        reducedMotion = Boolean(value);
    }

    function setSpeed(ratio) {
        speedTarget = ratio;
    }

    function flashLightning(amount) {
        lightning = Math.max(lightning, amount);
    }

    function updateShadowFollow(pose) {
        snapShadowFocus(pose.x, pose.z, shadowStep, shadowFocus);
        sun.target.position.copy(shadowFocus);
        sun.position.copy(shadowFocus).add(SUN_OFFSET);
        sun.target.updateMatrixWorld();
    }

    /** Far plane just behind the fog end: fully fogged geometry is culled (GPU-R14). */
    function updateFarPlane() {
        if (!scene.fog) return;
        const far = scene.fog.far + 8;
        if (camera.far === far) return;
        camera.far = far;
        camera.updateProjectionMatrix();
    }

    /** `player` drives the nitro grade; `pose` (default: the player) is where the shadow focus follows. */
    function render(dt, player, pose = player) {
        if (!gate.shouldRender(still)) return;
        if (probe && !backdrop) {
            const verdict = probe.feed(dt);
            if (verdict) {
                probe = null;
                if (verdict !== tier) {
                    tier = verdict;
                    applyQuality();
                }
            }
        }
        if (!backdrop && dynres.update(dt)) applyResolution();

        const k = 1 - Math.exp(-dt * 3);
        grade.uLift.value.lerp(target.lift, k);
        grade.uGain.value.lerp(target.gain, k);
        grade.uSaturation.value += (target.saturation - grade.uSaturation.value) * k;
        grade.uVignette.value += (target.vignette - grade.uVignette.value) * k;

        const nitro = player?.nitroActive ? 1 : 0;
        nitroBlend += (nitro - nitroBlend) * (1 - Math.exp(-dt * 6));
        grade.uAberration.value = reducedMotion || nitroBlend < 0.01 ? 0 : nitroBlend * 0.014;
        speedBlend += (speedTarget - speedBlend) * (1 - Math.exp(-dt * 4));
        grade.uSpeed.value = reducedMotion ? 0 : Math.max(0, (speedBlend - 0.6) / 0.4);
        grade.uTime.value += dt;

        lightning = Math.max(0, lightning - dt * 2.4);
        bloomPass.strength += (bloomTarget[0] + lightning * 0.5 - bloomPass.strength) * k;
        bloomPass.radius = bloomTarget[1];
        bloomPass.threshold = bloomTarget[2];
        const baseExposure = renderer.toneMappingExposure;
        renderer.toneMappingExposure = baseExposure + lightning * 0.9;

        if (pose && shadowStep > 0) updateShadowFollow(pose);
        updateFarPlane();
        sky.visible = skyVisible;
        sky.position.copy(camera.position);

        renderer.info.reset();
        shadowStats.reset();
        profiler.begin("submit");
        if (composer) {
            composer.render(dt);
        } else {
            // Mobile without bloom: straight into the default framebuffer, tone mapped by the renderer.
            renderer.setRenderTarget(null);
            renderer.render(scene, camera);
        }
        overlay?.();
        profiler.end("submit");
        renderer.toneMappingExposure = baseExposure;
    }

    function resize() {
        applyResolution();
    }

    // Shadow frustum is fixed to the tight follow box.
    const sc = sun.shadow.camera;
    sc.left = -SHADOW_HALF_EXTENT;
    sc.right = SHADOW_HALF_EXTENT;
    sc.top = SHADOW_HALF_EXTENT;
    sc.bottom = -SHADOW_HALF_EXTENT;
    sc.near = 20;
    sc.far = 140;
    sc.updateProjectionMatrix();

    setQuality("auto");

    return {
        render,
        resize,
        setQuality,
        cycleQuality,
        /** The active tier ("high" | "low" | "mobile"), also when the choice is "auto". */
        getQuality: () => tier,
        /** The selected choice ("auto" | tier). */
        getQualityChoice: () => choice,
        getQualityLabel: qualityLabel,
        getQualityConfig: () => QUALITY_LEVELS[tier],
        getRenderScale: () => dynres.scale,
        /**
         * Frame-cap interval in s (1/30) or null. Capped frames are long by design, so dynres and the auto
         * probe raise their thresholds relative to it instead of reading the cap as a slow GPU.
         */
        setFrameBudget(seconds) {
            frameBudget = seconds > 0 ? seconds : null;
            if (probe) probe.budget = frameBudget;
            dynres.configure(dynresConfig(config()));
        },
        getFrameBudget: () => frameBudget,
        /** The target the scene is drawn into (null = default framebuffer): shader prewarm must compile for it. */
        getSceneTarget: () => composer?.readBuffer ?? null,
        /** The current post chain plan ({ composer, passes, targetType, samples, fxaa }). */
        getPostChain: () => chain,
        /** Draw calls and triangles of the shadow pass in the last rendered frame. */
        getShadowStats: () => shadowStats,
        /** Dev/override: force bloom on or off for the tier (null = tier default). */
        setBloom(enabled) {
            bloomOverride = enabled === null ? null : Boolean(enabled);
            applyResolution();
        },
        setDynamicResolution(enabled) {
            dynres.enabled = Boolean(enabled);
            if (!dynres.enabled && dynres.scale !== 1) {
                dynres.scale = 1;
                applyResolution();
            }
        },
        /** True while the picture is frozen (run paused): 2 more frames, then nothing until it moves or resizes. */
        setStill(value) {
            still = Boolean(value);
        },
        /** Forces one frame through the pause gate (resize, settings change). */
        requestFrame: () => gate.force(),
        setSkyVisible(value) {
            skyVisible = Boolean(value);
        },
        /** The world as a backdrop: bloom pass off (the chain and its programs stay). */
        setBackdrop(value) {
            backdrop = Boolean(value);
            bloomPass.enabled = !backdrop;
        },
        /** `draw` runs after every drawn world frame (the garage preview). */
        setOverlay(draw) {
            overlay = draw;
        },
        setAtmosphere,
        setSpeed,
        setReducedMotion,
        flashLightning,
    };
}

/**
 * Tier state that lives on scene objects: small and prop shadow casters, the player's headlight spot (light
 * count constant per tier, GPU-R3), the world chunk material (standard, reduced or Lambert) and a material
 * refresh so programs pick up the new shadow type (GPU-R4).
 */
export function applyTierToScene(scene, q) {
    scene.traverse((object) => {
        if (object.userData.smallCaster) object.castShadow = q.smallCasters;
        // Larger props (kiosks, dumpsters, crates, tree crowns) cast on high only: low casts chunks and player.
        if (object.userData.propCaster) object.castShadow = Boolean(q.propCasters);
        if (object.userData.npcCaster) object.castShadow = q.npcShadows;
        if (object.isSpotLight) object.visible = q.playerSpot;
        // Merged city chunks: MeshStandard on high, its reduced twin on low, the Lambert twin on mobile
        // (Phase 4a, worldMaterial).
        if (object.userData.cityBucket) applyWorldMaterial(object, q.worldMaterial);
        const material = object.material;
        if (!material) return;
        if (Array.isArray(material)) for (const entry of material) entry.needsUpdate = true;
        else material.needsUpdate = true;
    });
}

const drawFrustum = new THREE.Frustum();
const drawMatrix = new THREE.Matrix4();

/**
 * Headless draw-call estimate of the main pass (no WebGL): visible meshes, lines, points and sprites in the
 * camera frustum with a visible material. A multi-material mesh counts one draw per group with a visible
 * material; an InstancedMesh counts like a mesh (one draw for all instances). Objects with
 * frustumCulled = false always count. Phase 4a compares the menu pose against the Phase 3 baseline.
 */
export function countDrawables(scene, camera) {
    scene.updateMatrixWorld();
    camera.updateMatrixWorld();
    drawMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    drawFrustum.setFromProjectionMatrix(drawMatrix);
    let draws = 0;
    scene.traverseVisible((object) => {
        if (!(object.isMesh || object.isLine || object.isPoints || object.isSprite)) return;
        if (object.isInstancedMesh && object.count === 0) return;
        if (object.frustumCulled && !drawFrustum.intersectsObject(object)) return;
        const material = object.material;
        if (Array.isArray(material)) {
            const groups = object.geometry.groups;
            if (!groups.length) {
                draws += material.some((entry) => entry.visible) ? 1 : 0;
                return;
            }
            for (let i = 0; i < groups.length; i += 1) if (material[groups[i].materialIndex]?.visible) draws += 1;
            return;
        }
        if (material?.visible) draws += 1;
    });
    return draws;
}

/** Real lights that three would upload for this scene (visible, in a visible parent chain). */
export function countActiveLights(scene) {
    let count = 0;
    scene.traverseVisible((object) => {
        if (object.isLight) count += 1;
    });
    return count;
}
