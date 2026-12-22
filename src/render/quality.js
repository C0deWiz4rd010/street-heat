/**
 * Quality tiers and frame scheduling without WebGL: the tier table, device detection, the auto probe,
 * dynamic resolution, the post-chain plan, the pause gate and the optional 30 FPS cap.
 * render.js turns these decisions into renderer state; everything here runs headless in `npm test`.
 */

/**
 * The tiers save real cost (GPU-R4). Fields:
 * pixelRatioCap  max device pixel ratio before the dynamic scale (dynResMin..1)
 * msaa           composer target samples (high drops to 2 at DPR >= 1.75, see msaaSamples)
 * shadowType     "pcfsoft" | "pcf" | "none";  shadowMap: map size (0 = no shadows)
 * smallCasters   whether objects tagged userData.smallCaster cast shadows
 * propCasters    whether the larger prop batches (userData.propCaster: kiosks, dumpsters, crates, tree crowns)
 *                cast shadows; the budget's low-tier casters are the city chunks and the player
 * npcShadows     whether NPC cars (paint and LOD body, userData.npcCaster) cast shadows; low casts world + player only
 * bloom          bloom pass on by default; bloomScale: bloom input size per CSS pixel; bloomMips: blur mips
 * reflection     planar reflection resolution share (Phase 8; 0 = off, then light reflections are splats)
 * rainRings      ripples on the road while it rains (splats; mobile: rain streaks only)
 * streetSteam    steam puffs from manholes near the player (the smoke pool)
 * trailCops      how many of the nearest cops draw light trails like the player (render/lightTrails.js)
 * roofObjects    whether the decorative roof objects (vents, tanks, AC boxes; 3 draws) are drawn
 * npcLodDist     NPC cars switch to the 2-draw LOD beyond this distance (0 = always LOD)
 * maxFullNpc     at most this many traffic and police cars (the nearest) are drawn in full detail
 * grain          film grain amplitude in the output pass (0 = none; off with reduced motion)
 * lensDirt       strength of the lens dirt over the bloom result (needs the bloom pass; 0 = none)
 * radialBlurTaps nitro radial blur samples in the output pass (0 = not compiled in)
 * particleScale  particle density and pool share;  hudBlur: body.hud-blur (backdrop-filter behind menus and dialogs only)
 * worldMaterial  "standard" | "standardReduced" | "lambert" (world chunks, Phase 4a; reduced: no bump or env
 *                map, constant roughness/metalness per bucket, world/cityMesh.js)
 * directOutput   without bloom the scene renders straight into the default framebuffer (no composer)
 * fxaa           FXAA in the output pass;  targetType: composer colour target ("half" | "byte")
 * playerSpot     the player's headlight is a real SpotLight (mobile: splat instead)
 * dynResMin, dynResDown, dynResUp  dynamic resolution floor and the dt EMA thresholds (s)
 * particles      pool capacities per effect (debris, sparks, smoke, rain); skids: ring capacity and the radius
 *                in which NPC cars leave marks (0 = player only)
 * splatDensity   share of the splat capacity drawn (mobile: half density)
 */
export const QUALITY_LEVELS = {
    high: {
        label: "Hoch",
        pixelRatioCap: 2,
        msaa: 4,
        shadowType: "pcfsoft",
        shadowMap: 2048,
        smallCasters: true,
        propCasters: true,
        npcShadows: true,
        bloom: true,
        bloomScale: 0.5,
        bloomMips: 5,
        reflection: 0.5,
        rainRings: 24,
        streetSteam: true,
        trailCops: 4,
        roofObjects: true,
        grain: 0.03,
        lensDirt: 0.6,
        radialBlurTaps: 6,
        npcLodDist: 60,
        maxFullNpc: 8,
        particleScale: 1,
        hudBlur: true,
        worldMaterial: "standard",
        directOutput: false,
        fxaa: false,
        targetType: "half",
        playerSpot: true,
        dynResMin: 0.75,
        dynResDown: 1 / 50,
        dynResUp: 1 / 58,
        particles: { debris: 512, sparks: 320, smoke: 96, rain: 256 },
        skids: { capacity: 600, npcRadius: 30 },
        splatDensity: 1,
    },
    low: {
        label: "Niedrig",
        pixelRatioCap: 1.25,
        msaa: 0,
        shadowType: "pcf",
        shadowMap: 1024,
        smallCasters: false,
        propCasters: false,
        npcShadows: false,
        bloom: true,
        bloomScale: 0.25,
        bloomMips: 3,
        reflection: 0,
        rainRings: 16,
        streetSteam: true,
        trailCops: 4,
        roofObjects: true,
        grain: 0.022,
        lensDirt: 0.45,
        radialBlurTaps: 0,
        npcLodDist: 40,
        maxFullNpc: 3,
        particleScale: 0.5,
        hudBlur: false,
        worldMaterial: "standardReduced",
        directOutput: false,
        fxaa: true,
        targetType: "half",
        playerSpot: true,
        dynResMin: 0.6,
        dynResDown: 1 / 50,
        dynResUp: 1 / 58,
        particles: { debris: 256, sparks: 160, smoke: 64, rain: 160 },
        skids: { capacity: 400, npcRadius: 20 },
        splatDensity: 1,
    },
    mobile: {
        label: "Mobil",
        pixelRatioCap: 1,
        msaa: 0,
        shadowType: "none",
        shadowMap: 0,
        smallCasters: false,
        propCasters: false,
        npcShadows: false,
        bloom: false,
        bloomScale: 0.25,
        bloomMips: 2,
        reflection: 0,
        rainRings: 0,
        streetSteam: false,
        trailCops: 0,
        roofObjects: false,
        grain: 0,
        lensDirt: 0,
        radialBlurTaps: 0,
        npcLodDist: 0,
        maxFullNpc: 0,
        particleScale: 0.25,
        hudBlur: false,
        worldMaterial: "lambert",
        directOutput: true,
        fxaa: false,
        targetType: "byte",
        playerSpot: false,
        dynResMin: 0.6,
        dynResDown: 1 / 27,
        dynResUp: 1 / 32,
        particles: { debris: 128, sparks: 96, smoke: 32, rain: 96 },
        skids: { capacity: 200, npcRadius: 0 },
        splatDensity: 0.5,
    },
};

export const QUALITY_TIERS = Object.keys(QUALITY_LEVELS);

/** Largest pool per effect over all tiers: the pools are allocated once at this size, a tier only caps them. */
export const PARTICLE_CAPACITY_MAX = Object.freeze({
    debris: Math.max(...QUALITY_TIERS.map((tier) => QUALITY_LEVELS[tier].particles.debris)),
    sparks: Math.max(...QUALITY_TIERS.map((tier) => QUALITY_LEVELS[tier].particles.sparks)),
    smoke: Math.max(...QUALITY_TIERS.map((tier) => QUALITY_LEVELS[tier].particles.smoke)),
    rain: Math.max(...QUALITY_TIERS.map((tier) => QUALITY_LEVELS[tier].particles.rain)),
    skids: Math.max(...QUALITY_TIERS.map((tier) => QUALITY_LEVELS[tier].skids.capacity)),
});

/**
 * Tags a runtime object as a small shadow caster and applies the tier at once. render.js only walks the
 * scene on a tier change (applyTierToScene), so objects spawned later must read the flag themselves.
 */
export function markSmallCaster(object, q) {
    object.userData.smallCaster = true;
    object.castShadow = Boolean(q?.smallCasters);
    return object;
}

/** NPC LOD by distance (m) to the player: full detail inside `lodDist`, the 2-draw LOD outside; 0 = always LOD. */
export const NPC_LOD_HYSTERESIS = 3;
export function npcLodLevel(current, distance, lodDist) {
    if (!(lodDist > 0)) return "low";
    if (current === "low") return distance < lodDist - NPC_LOD_HYSTERESIS ? "full" : "low";
    return distance > lodDist ? "low" : "full";
}
/** What the settings select offers: "auto" picks a tier per device. */
export const QUALITY_CHOICES = ["auto", ...QUALITY_TIERS];
export const QUALITY_CHOICE_LABELS = { auto: "Automatisch", high: "Hoch", low: "Niedrig", mobile: "Mobil" };

/** Real lights per tier: directional + hemisphere (+ the player's spot on desktop). Constant within a tier (GPU-R3). */
export function expectedLightCount(tier) {
    return QUALITY_LEVELS[tier].playerSpot ? 3 : 2;
}

/** Tier pixel ratio before the dynamic scale: min(device pixel ratio, tier cap). MSAA is chosen from this. */
export function basePixelRatio(q, devicePixelRatio = 1) {
    return Math.min(devicePixelRatio || 1, q.pixelRatioCap);
}

/**
 * Frame-time thresholds for dynamic resolution and the auto probe. Without a frame cap they are the tier's
 * (down 1/50, up 1/58 on desktop). With a cap (`budget` = capped frame interval in s, e.g. 1/30) every drawn
 * frame takes at least the budget, so the thresholds are raised relative to it: down 10 % over the budget,
 * up 3.4 % over it (the uncapped 1/58 vs 1/60 ratio). A capped machine that holds its 30 FPS keeps scale 1.
 */
export const BUDGET_DOWN_FACTOR = 1.1;
export const BUDGET_UP_FACTOR = 60 / 58;
export function frameTimeThresholds(q, budget = null) {
    if (!(budget > 0)) return { down: q.dynResDown, up: q.dynResUp };
    return { down: Math.max(q.dynResDown, budget * BUDGET_DOWN_FACTOR), up: Math.max(q.dynResUp, budget * BUDGET_UP_FACTOR) };
}

/** Composer MSAA samples from the base pixel ratio: high halves its samples when the device already supersamples. */
export function msaaSamples(q, pixelRatio) {
    if (!q.msaa) return 0;
    return pixelRatio >= 1.75 ? Math.min(q.msaa, 2) : q.msaa;
}

/**
 * What the pipeline builds for a tier. Without a composer (`composer: false`) the scene goes straight into
 * the default framebuffer with renderer.toneMapping; otherwise RenderPass, optional bloom and the merged
 * grade/output pass (GPU-R6) into a `targetType` colour target with `samples` MSAA.
 * `look` says where the neon-noir grade runs: "lut" (3D LUT in the output pass) or "chunk" (closed form in
 * each material's tone mapping, with a vignette, render/mobileLook.js). `grain`, `lensDirt` and
 * `radialBlurTaps` are what the output pass compiles and draws for this chain.
 */
export function describePostChain(q, { bloom = q.bloom, pixelRatio = 1 } = {}) {
    // pixelRatio is the base ratio (basePixelRatio), never the dynamically scaled one: a dynres step must not
    // change the samples and rebuild the composer.
    if (q.directOutput && !bloom) {
        return { composer: false, passes: [], targetType: null, samples: 0, fxaa: false, look: "chunk", grain: 0, lensDirt: 0, radialBlurTaps: 0 };
    }
    const passes = ["render"];
    if (bloom) passes.push("bloom");
    passes.push("gradeOutput");
    return {
        composer: true,
        passes,
        targetType: q.targetType,
        samples: msaaSamples(q, pixelRatio),
        fxaa: q.fxaa,
        look: "lut",
        grain: q.grain,
        lensDirt: bloom ? q.lensDirt : 0,
        radialBlurTaps: q.radialBlurTaps,
    };
}

// Integrated or software GPUs (WEBGL_debug_renderer_info strings).
const INTEGRATED_GPU = /intel|iris|uhd graphics|hd graphics|radeon\(tm\) graphics|radeon graphics|vega \d+ graphics|llvmpipe|swiftshader|softpipe|software|microsoft basic render/i;

/**
 * First guess for "auto": a touch phone or tablet ((pointer: coarse) and (hover: none), so touch laptops stay
 * desktop) is mobile; an integrated or software GPU is low; everything else starts high. The probe can lower it.
 */
export function detectTier({ coarsePointer = false, hoverNone = false, gpu = "" } = {}) {
    if (coarsePointer && hoverNone) return "mobile";
    if (gpu && INTEGRATED_GPU.test(gpu)) return "low";
    return "high";
}

/** True when the device counts as a touch phone/tablet (also the default for the 30 FPS cap). */
export function isTouchDevice({ coarsePointer = false, hoverNone = false } = {}) {
    return coarsePointer && hoverNone;
}

/** The URL ?tier wins over the saved choice for this session only; the saved choice is never rewritten. */
export function resolveQualityChoice(saved, urlTier = null) {
    if (urlTier && QUALITY_LEVELS[urlTier]) return { choice: urlTier, persist: false };
    return { choice: QUALITY_CHOICES.includes(saved) ? saved : "auto", persist: true };
}

export const PROBE_SECONDS = 3;
const PROBE_SETTLE_SECONDS = 0.5;

/**
 * 3 s probe after the auto guess: the mean frame time over the window (after 0.5 s of shader warm-up)
 * decides whether to step one tier down. feed(dt) returns null while measuring, then the final tier once.
 * `budget` (s, settable) is the frame-cap interval: capped frames are slow by design, so the limits are
 * raised with frameTimeThresholds and a machine that holds the cap keeps its tier.
 */
export function createTierProbe(tier, { seconds = PROBE_SECONDS, settle = PROBE_SETTLE_SECONDS, budget = null } = {}) {
    let elapsed = 0;
    let measured = 0;
    let frames = 0;
    let done = false;
    const probe = {
        budget,
        get done() {
            return done;
        },
        feed(dt) {
            if (done) return null;
            elapsed += dt;
            if (elapsed <= settle) return null;
            measured += dt;
            frames += 1;
            if (measured < seconds) return null;
            done = true;
            const mean = measured / frames;
            if (tier === "high" && mean > frameTimeThresholds(QUALITY_LEVELS.high, probe.budget).down) return "low";
            if (tier === "low" && mean > frameTimeThresholds(QUALITY_LEVELS.mobile, probe.budget).down) return "mobile";
            return tier;
        },
    };
    return probe;
}

export const DYNRES_STEP = 0.15;
export const DYNRES_HOLD_SECONDS = 2;

/**
 * Dynamic resolution from an EMA of the frame time: 2 s above `down` lowers the scale by 0.15 (not below
 * `min`), 2 s below `up` raises it again (max 1). update(dt) returns true when the scale changed.
 */
export function createDynamicResolution({ down, up, min, step = DYNRES_STEP, hold = DYNRES_HOLD_SECONDS, enabled = true } = {}) {
    let ema = null;
    let slowFor = 0;
    let fastFor = 0;
    const control = {
        scale: 1,
        enabled,
        get ema() {
            return ema;
        },
        configure(next) {
            down = next.down ?? down;
            up = next.up ?? up;
            min = next.min ?? min;
            control.scale = Math.max(min, Math.min(1, control.scale));
            control.reset();
        },
        reset() {
            ema = null;
            slowFor = 0;
            fastFor = 0;
        },
        update(dt) {
            if (!control.enabled || !(dt > 0)) return false;
            ema = ema === null ? dt : ema + (dt - ema) * 0.1;
            slowFor = ema > down ? slowFor + dt : 0;
            fastFor = ema < up ? fastFor + dt : 0;
            let next = control.scale;
            if (slowFor >= hold) next = Math.max(min, control.scale - step);
            else if (fastFor >= hold) next = Math.min(1, control.scale + step);
            if (slowFor >= hold || fastFor >= hold) {
                slowFor = 0;
                fastFor = 0;
            }
            if (Math.abs(next - control.scale) < 1e-6) return false;
            control.scale = Math.round(next * 100) / 100;
            return true;
        },
    };
    return control;
}

/**
 * Pause gate (GPU-M4): while the picture is still, render `frames` more frames (particles settle), then
 * skip until it moves again or force() asks for one frame (resize).
 */
export function createStillFrameGate(frames = 2) {
    let stillFrames = 0;
    let forced = false;
    return {
        force() {
            forced = true;
        },
        shouldRender(still) {
            if (!still) {
                stillFrames = 0;
                forced = false;
                return true;
            }
            if (forced) {
                forced = false;
                return true;
            }
            if (stillFrames >= frames) return false;
            stillFrames += 1;
            return true;
        },
    };
}

/**
 * Optional frame cap (rAF skip): with `fps` 30 every rAF closer than one 30 Hz interval (minus a quarter
 * of a 60 Hz frame of slack for timer jitter) to the last drawn frame is skipped.
 */
export function createFrameCap(fps = 30) {
    const interval = 1000 / fps;
    const slack = 1000 / 240;
    let last = null;
    const cap = {
        enabled: false,
        /** The capped frame interval in s (the pipeline's frame budget while enabled). */
        budgetSeconds: 1 / fps,
        /** `now` is the rAF timestamp in ms. */
        shouldSkip(now) {
            if (!cap.enabled) {
                last = now;
                return false;
            }
            if (last !== null && now - last < interval - slack) return true;
            last = now;
            return false;
        },
    };
    return cap;
}
