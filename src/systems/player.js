import { CAR_MODELS, CONFIG, DISTRICTS, VEHICLE_PHYSICS, WEATHER_MODES } from "../config.js";
import { cancelNormalVelocity, deriveSpec, glancingWallImpact, headOnDamp, applyOffroadPerk, damageLevel, playerRadius, stepVehicle, surfaceAt, trackDriftSession } from "../physics/vehicle.js";
import { currentLook } from "../state.js";
import { armorDamageFactor } from "../economy.js";
import { clamp, lerp, wrapAngle } from "../util/math.js";
import { createContact, propContact, pushOutCar, setCarCircles } from "../world/collision.js";
import { replaceCarModel } from "../vehicles.js";
import { showGameOver } from "../ui.js";
import { inRun, isSimulating } from "../core/screens.js";
import { random } from "../core/rng.js";

const NO_STICK = { x: 0, y: 0 };
// Drift points per banked score payout.
const DRIFT_BANK_STEP = 12;
// Drift gain per radian of slip beyond driftSlipAngle, capped at DRIFT_ANGLE_MAX_SCALE (DRIVE-3):
// a shallow slide earns little, about 30 deg of slip earns the full rate.
const DRIFT_ANGLE_GAIN = 6;
const DRIFT_ANGLE_MAX_SCALE = 2.5;
// Counter-steering a slide multiplies the gain (more at grip tier 3+).
const DRIFT_COUNTER_MULT = 1.25;
const DRIFT_COUNTER_TIER_BONUS = 0.25;
// A drift session shows its "DRIFT! +N" popup only from this much banked score (DRIVE-M1), so flicks stay quiet.
const DRIFT_POPUP_MIN = 25;
// Analog steering (DRIVE-13): response curve exponent, top-speed scale and smoothing rate (1/s).
const ANALOG_STEER_CURVE = 1.6;
const ANALOG_STEER_AT_SPEED = 0.65;
const ANALOG_STEER_RATE = 18;
// Walls and props (DRIVE-4, DRIVE-8, DRIVE-9): only more than WALL_HIT_MIN_SPEED (m/s) into the surface crashes,
// at most once per WALL_HIT_COOLDOWN (s); damage = inward speed * scale / (mass * 0.75 + 0.25).
const WALL_HIT_MIN_SPEED = 4;
const WALL_HIT_COOLDOWN = 0.35;
const WALL_DAMAGE_SCALE = 1.1;
const PROP_DAMAGE_SCALE = 0.55;
// A slide with less than this share of the speed into the wall turns the nose toward the tangent at WALL_ALIGN_RATE/s.
const WALL_GLANCE_SHARE = 0.5;
const WALL_ALIGN_RATE = 10;
// Crash effects: crashFx strength = inward speed / sound, plus a spark burst.
const WALL_FX = { sound: 22, color: "#ff6a4f", particles: 16 };
const PROP_FX = { sound: 26, color: "#ffc64d", particles: 18 };
// Damage smoke (constant options: no object per puff).
const SMOKE_WRECKED = Object.freeze({ color: "#15171c", y: 1.1, alpha: 0.55, size: 1.7, life: 0.9 });
const SMOKE_DAMAGED = Object.freeze({ color: "#4a4e57", y: 1.0, alpha: 0.38, size: 1.4, life: 0.8 });

/**
 * Stick/touch steering: |s|^1.6 response, scaled down to 65 % at top speed, smoothed at 18/s.
 * `stickX` is the raw axis (negative = left); returns the steer value (positive = left).
 */
export function smoothAnalogSteer(current, stickX, speedRatio, dt) {
    const s = -stickX;
    const shaped = Math.sign(s) * Math.pow(Math.abs(s), ANALOG_STEER_CURVE) * lerp(1, ANALOG_STEER_AT_SPEED, clamp(speedRatio, 0, 1));
    return current + (shaped - current) * (1 - Math.exp(-ANALOG_STEER_RATE * dt));
}

/** Drift gain factor for the slip angle (rad): proportional to the angle beyond driftSlipAngle, 0 at or below it. */
export function driftAngleScale(slipAngle) {
    const excess = Math.abs(slipAngle) - VEHICLE_PHYSICS.driftSlipAngle;
    return excess > 0 ? Math.min(DRIFT_ANGLE_MAX_SCALE, excess * DRIFT_ANGLE_GAIN) : 0;
}

/**
 * Counter-steer multiplier. Steering positive turns the nose positive, which leaves the velocity on the
 * negative lateral side; catching the slide means steering toward the side the car slides to, so
 * sign(turn) === sign(lat) is counter-steer.
 */
export function driftCounterMult(turnInput, latSpeed, tierGripBonus = 0) {
    const slideDir = Math.sign(latSpeed);
    const counterSteer = slideDir !== 0 && Math.sign(turnInput) === slideDir;
    return counterSteer ? DRIFT_COUNTER_MULT + tierGripBonus * DRIFT_COUNTER_TIER_BONUS : 1;
}

/** The player's car: controls to physics, collisions, nitro, drift scoring, damage and game over, provoke, car switching. */
export function createPlayerSystem({
    state,
    isInsideShortcutZone,
    getNitroMax,
    spawnParticle,
    addScore,
    spawnPopup,
    world,
    destroyObstacle,
    crashFx,
    getDistrictAt,
    playerCar,
    getMaxHealth,
    notify,
    setScreen,
    audio,
    persistProfile,
    flushProfile,
    ui,
    updateWanted,
    effects,
    sharedMaterials,
}) {
    // Scratch objects reused every step (no per-step allocation).
    const controls = { forward: false, reverse: false, handbrake: false, turn: 0, throttleAmount: 0, brakeAmount: 0 };
    const stepOut = { fwd: 0, lat: 0, fwdX: 0, fwdZ: 1, latX: 1, latZ: 0, sliding: false };
    const wallContact = createContact();
    const propHit = { obstacle: null, cx: 0, cz: 0, radius: 0 };
    // deriveSpec input and output, the off-road blended surface: one object each, rewritten every step (PERF-R6).
    const specInput = { upgrades: null, weatherGrip: 1, surface: null, inShortcut: false, shortcutBoost: 0, noBrake: false };
    const spec = {};
    const perkSurface = {};

    function update(dt, input) {
        const model = CAR_MODELS[state.playerModelIndex];
        const player = state.player;
        // The contact radius follows the car's footprint (a Needle is tighter than a Mule).
        // NPC contacts use the round radius; walls and props see the two-circle footprint (DRIVE-7).
        player.radius = playerRadius(model);
        setCarCircles(player, model);
        player.wallHitCooldown = Math.max(0, (player.wallHitCooldown ?? 0) - dt);
        const district = state.district ?? DISTRICTS[0];
        const inShortcut = district.id === "hillside" && isInsideShortcutZone(player.x, player.z);
        const surface = applyOffroadPerk(surfaceAt(player.x, player.z, district.id, inShortcut), model, perkSurface);
        const gripLevel = state.upgrades.grip;
        const nitroLevel = state.upgrades.nitro;
        const weatherGrip = WEATHER_MODES[state.weather.mode]?.grip ?? 1;
        const mass = model.mass ?? 1.0;
        specInput.upgrades = state.upgrades;
        specInput.weatherGrip = weatherGrip;
        specInput.surface = surface;
        specInput.inShortcut = inShortcut;
        specInput.shortcutBoost = district.shortcutBoost ?? 0;
        specInput.noBrake = Math.abs(state.modifiers?.noBrake ?? 0) > 0;
        deriveSpec(model, specInput, spec);
        const maxSpeed = spec.maxSpeed;
        player.surface = surface.id;
        // The car's normal cap with engine upgrades (no surface, nitro or shortcut): camera FOV and shake (CAM-4).
        player.maxSpeed = spec.steerRefSpeed;
        const nitroMax = getNitroMax();
        const keys = input.keys;
        const stick = input.analog ?? NO_STICK;
        // Keys are all-or-nothing; stick and triggers give partial gas and brake.
        const forwardAmount = keys.w || keys.arrowup ? 1 : clamp(-stick.y, 0, 1);
        const reverseAmount = keys.s || keys.arrowdown ? 1 : clamp(stick.y, 0, 1);
        const forward = forwardAmount > 0.12 ? 1 : 0;
        const reverse = reverseAmount > 0.12 ? 1 : 0;
        const handbrake = Boolean(keys[" "]);
        // Stick/pad steer through a response curve; the keyboard ramps (input.steer). The stronger one wins.
        const speedRatio = Math.min(1, Math.abs(player.speed ?? 0) / Math.max(0.1, maxSpeed));
        player.analogSteer = smoothAnalogSteer(player.analogSteer ?? 0, stick.x ?? 0, speedRatio, dt);
        const keyboardSteer = input.steer ?? 0;
        const turnInput = Math.abs(player.analogSteer) > Math.abs(keyboardSteer) ? player.analogSteer : keyboardSteer;
        state.lastTurnInput = turnInput;
        const ctl = controls;
        ctl.forward = forward === 1;
        ctl.reverse = reverse === 1;
        ctl.handbrake = handbrake;
        ctl.turn = turnInput;
        ctl.throttleAmount = forwardAmount;
        ctl.brakeAmount = reverseAmount;
        player.throttle = ctl.forward ? forwardAmount : ctl.reverse ? 0.3 : 0;

        // Nitro only pushes forward: not in reverse gear and not while backing up (DRIVE-M5).
        const fwdNow = (player.vx ?? 0) * Math.sin(player.rotation) + (player.vz ?? 0) * Math.cos(player.rotation);
        const nitro = Boolean(keys.shift && player.nitro > 0 && fwdNow > 2 && !ctl.reverse);
        player.nitroActive = nitro;
        player.braking = (reverse && fwdNow > 0.5) || handbrake;
        // Backing up on purpose: the chase camera keeps looking along the nose instead of the travel direction.
        player.reversing = ctl.reverse && fwdNow < 0.5;
        const nitroBonusSpeed = nitro ? CONFIG.player.nitroBonus + nitroLevel * 2.4 + maxSpeed * spec.tierEngineNitroBoost : 0;
        const boostedMax = maxSpeed + nitroBonusSpeed;

        // Steering, projection of the unchanged velocity onto the new heading, engine, tyre grip (DRIVE-1).
        const body = stepVehicle(player, ctl, spec, boostedMax, dt, stepOut);
        const fwdSpeed = body.fwd;
        const latSpeed = body.lat;
        const newFwdX = body.fwdX;
        const newFwdZ = body.fwdZ;
        const newLatX = body.latX;
        const newLatZ = body.latZ;

        if (nitro) {
            player.nitro = Math.max(0, player.nitro - (dt * CONFIG.player.nitroBurn) / (model.perks?.nitroTime ?? 1));
            spawnParticle(player.x - newFwdX * 2, player.z - newFwdZ * 2, currentLook(state).flame.color, 2);
        } else {
            const districtNitro = district.nitroRegenBonus ?? 0;
            const shortcutNitro = inShortcut ? 0.95 : 0;
            player.nitro = Math.min(nitroMax, player.nitro + dt * (CONFIG.player.nitroRegen + nitroLevel * 0.9 + districtNitro + shortcutNitro));
        }

        // Drift scoring: only a real slide counts (slip above the drift angle at speed), proportional to the angle beyond it.
        const driftAngle = Math.abs(player.slipAngle);
        if (player.drift > 0.1 && driftAngle > VEHICLE_PHYSICS.driftSlipAngle && Math.abs(fwdSpeed) > VEHICLE_PHYSICS.driftMinSpeed) {
            const scale = driftAngleScale(driftAngle) * driftCounterMult(turnInput, latSpeed, spec.tierGripBonus);
            const driftGain = Math.abs(fwdSpeed) * dt * (0.8 + gripLevel * 0.08) * scale;
            state.combo.driftBank += driftGain;
            state.combo.driftScore += driftGain * 10;
            state.stats.driftScore += driftGain * 10;
            if (state.combo.driftBank >= DRIFT_BANK_STEP) bankDrift(DRIFT_BANK_STEP, gripLevel);
        }

        // Drift session (hysteresis 0.5 / 0.1): the popup shows the score really banked (DRIVE-M1).
        // A session that already banked a full step banks its leftover first; a short flick keeps its leftover in
        // the bank (no extra combo hit) and shows no popup below DRIFT_POPUP_MIN.
        const sessionEnding = player.driftActive && player.drift < 0.1;
        if (sessionEnding && player.driftSessionScore > 0 && state.combo.driftBank > 0) bankDrift(state.combo.driftBank, gripLevel);
        const banked = trackDriftSession(player);
        if (banked >= DRIFT_POPUP_MIN) spawnPopup(`DRIFT! +${Math.round(banked)}`, "drift");

        // Drift smoke from rear wheels
        if (player.drift > 0.55 && random() < dt * 8) {
            const rearX = player.x - newFwdX * 1.7;
            const rearZ = player.z - newFwdZ * 1.7;
            spawnDriftSmoke(rearX + newLatX * 0.85, rearZ + newLatZ * 0.85);
            spawnDriftSmoke(rearX - newLatX * 0.85, rearZ - newLatZ * 0.85);
        }

        moveAndCollide(player, mass, boostedMax, dt);

        const nextShortcut = getDistrictAt(player.x, player.z).id === "hillside" && isInsideShortcutZone(player.x, player.z);
        if (nextShortcut && !player.inShortcut) state.mission.shortcutEntries += 1;
        player.inShortcut = nextShortcut;
        // The mesh follows in syncVisuals (interpolated between steps).

        if (player.drift > 0.2) addSkidMark();
    }

    /**
     * Moves the car by its velocity, sub-stepped so it cannot tunnel, and resolves the map edge, buildings and
     * props. After a wall contact the remaining substeps continue with the slid velocity (DRIVE-8).
     */
    function moveAndCollide(player, mass, boostedMax, dt) {
        const half = CONFIG.map.size / 2;
        const travel = Math.hypot(player.vx, player.vz) * dt;
        const substeps = Math.max(1, Math.ceil(travel / VEHICLE_PHYSICS.maxSubstep));
        // Each substep moves and aligns for its own share of the frame (the wall align stays at 10/s).
        const subDt = dt / substeps;
        for (let step = 0; step < substeps; step += 1) {
            player.x += player.vx * subDt;
            player.z += player.vz * subDt;
            // The map edge removes only the velocity component pointing out of the map.
            if (player.x < -half || player.x > half) {
                cancelNormalVelocity(player, player.x < 0 ? 1 : -1, 0);
                player.x = clamp(player.x, -half, half);
            }
            if (player.z < -half || player.z > half) {
                cancelNormalVelocity(player, 0, player.z < 0 ? 1 : -1);
                player.z = clamp(player.z, -half, half);
            }
            if (pushOutCar(world, player, wallContact).hit) wallImpact(player, wallContact, mass, boostedMax, subDt);
        }
        if (propContact(world, player, propHit)) propImpact(player, propHit, mass, boostedMax, dt);
        player.speed = Math.sin(player.rotation) * player.vx + Math.cos(player.rotation) * player.vz;
        player.speedMag = Math.hypot(player.vx, player.vz);
    }

    /**
     * Wall contact (already pushed out): the velocity into the wall is projected away (headOnDamp only when the
     * car's centre was inside the box), a glancing slide turns the nose toward the wall tangent (DRIVE-8), and
     * only the speed INTO the wall can crash (DRIVE-4, DRIVE-M3).
     */
    function wallImpact(player, contact, mass, boostedMax, dt) {
        const speed = Math.hypot(player.vx, player.vz);
        const velDotN = player.vx * contact.nx + player.vz * contact.nz;
        if (contact.inside) {
            headOnDamp(player, mass);
        } else {
            const slide = glancingWallImpact(player, contact.nx, contact.nz, speed, Math.min(1, speed / Math.max(0.1, boostedMax)), mass);
            state.wallSlide = Math.max(state.wallSlide ?? 0, slide);
            alignToWall(player, velDotN, speed, dt);
        }
        const inward = contact.inside ? speed : -velDotN;
        crashImpact(player, inward, WALL_DAMAGE_SCALE, mass, WALL_FX);
    }

    /** A glancing slide (less than half the speed into the wall) turns the heading toward the travel direction at 10/s. */
    function alignToWall(player, velDotN, speed, dt) {
        if (velDotN >= 0 || -velDotN >= speed * WALL_GLANCE_SHARE) return;
        const fwd = Math.sin(player.rotation) * player.vx + Math.cos(player.rotation) * player.vz;
        if (fwd <= 0) return;
        const tangentYaw = Math.atan2(player.vx, player.vz);
        player.rotation += wrapAngle(tangentYaw - player.rotation) * Math.min(1, WALL_ALIGN_RATE * dt);
    }

    /**
     * Prop contact (DRIVE-9): a prop that breaks only damps the speed by the share that hit it head-on; any other
     * prop acts like a wall (push-out, glancing impact), followed by another building push-out.
     */
    function propImpact(player, hit, mass, boostedMax, dt) {
        const obstacle = hit.obstacle;
        const dx = hit.cx - obstacle.x;
        const dz = hit.cz - obstacle.z;
        const distance = Math.hypot(dx, dz);
        const nx = distance > 0.001 ? dx / distance : -Math.sin(player.rotation);
        const nz = distance > 0.001 ? dz / distance : -Math.cos(player.rotation);
        const speed = Math.hypot(player.vx, player.vz);
        const velDotN = player.vx * nx + player.vz * nz;
        const inward = Math.max(0, -velDotN);
        const broken = obstacle.destructible && speed > (obstacle.minImpact ?? 6) ? destroyObstacle(obstacle, speed) : null;
        if (broken) {
            const glancing = Math.min(1, inward / Math.max(0.1, speed));
            const damping = Math.min(broken.speedDamping + mass * 0.14, 0.72);
            const factor = 1 - (1 - damping) * glancing;
            player.vx *= factor;
            player.vz *= factor;
            state.cameraShake = Math.max(state.cameraShake, Math.min(1, broken.shake ?? 0));
            crashImpact(player, inward, broken.hitDamageScale ?? PROP_DAMAGE_SCALE, mass, propFx(broken));
            return;
        }
        const overlap = obstacle.radius + hit.radius - distance;
        player.x += nx * overlap;
        player.z += nz * overlap;
        const slide = glancingWallImpact(player, nx, nz, speed, Math.min(1, speed / Math.max(0.1, boostedMax)), mass);
        state.wallSlide = Math.max(state.wallSlide ?? 0, slide);
        crashImpact(player, inward, obstacle.hitDamageScale ?? PROP_DAMAGE_SCALE, mass, propFx(obstacle));
        // The prop may have pushed the car into a facade.
        if (pushOutCar(world, player, wallContact).hit) wallImpact(player, wallContact, mass, boostedMax, dt);
    }

    function propFx(source) {
        PROP_FX.color = source.color ?? "#ffc64d";
        PROP_FX.particles = source.particleCount ?? 18;
        return PROP_FX;
    }

    /**
     * Crash from a wall or prop: damage, crash sound, shake and sparks only above WALL_HIT_MIN_SPEED into the
     * surface and at most once per WALL_HIT_COOLDOWN (DRIVE-4). Damage comes from the normal speed only.
     */
    function crashImpact(player, inward, damageScale, mass, fx) {
        if (inward <= WALL_HIT_MIN_SPEED || player.wallHitCooldown > 0) return false;
        player.wallHitCooldown = WALL_HIT_COOLDOWN;
        damage((inward * damageScale) / (mass * 0.75 + 0.25), "crash");
        crashFx(inward / fx.sound, { x: player.x, z: player.z });
        state.cameraShake = Math.max(state.cameraShake, Math.min(1, inward * 0.05));
        spawnParticle(player.x, player.z, fx.color, fx.particles);
        return true;
    }

    /** Turns `bank` drift points into score (18 + 5 per grip level per 12 points) and adds it to the session. */
    function bankDrift(bank, gripLevel) {
        state.combo.driftBank = Math.max(0, state.combo.driftBank - bank);
        const gained = addScore(((18 + gripLevel * 5) * bank) / DRIFT_BANK_STEP, false, "drift") ?? 0;
        if (state.player.driftActive) state.player.driftSessionScore = (state.player.driftSessionScore ?? 0) + gained;
    }

    /** Damaged cars show it: dark smoke from the hood below half health, sparks from the undercarriage below a quarter. */
    function damageEffects(dt) {
        const player = state.player;
        const level = damageLevel(player.health, getMaxHealth());
        if (!level || !state.running || !inRun(state.screen)) return;
        player.damageTimer = (player.damageTimer ?? 0) - dt;
        if (player.damageTimer > 0) return;
        const model = CAR_MODELS[state.playerModelIndex];
        const nose = model.length * 0.3;
        const x = player.x + Math.sin(player.rotation) * nose;
        const z = player.z + Math.cos(player.rotation) * nose;
        if (level === 2) {
            player.damageTimer = 0.16;
            effects.spawnSparks(x, z, 2, 0.4);
            effects.spawnSmoke(x, z, SMOKE_WRECKED);
        } else {
            player.damageTimer = 0.22;
            effects.spawnSmoke(x, z, SMOKE_DAMAGED);
        }
    }

    function passiveRegen(dt) {
        damageEffects(dt);
        const player = state.player;
        player.regenCooldown = Math.max(0, (player.regenCooldown ?? 0) - dt);
        if (player.regenCooldown > 0) return;
        const maxHp = getMaxHealth();
        if (player.health >= maxHp) return;
        // Slow regen, faster when heat is clear and not at critical HP
        const regenRate = state.wanted.level === 0 ? 1.1 : 0.3;
        player.health = Math.min(maxHp, player.health + regenRate * dt);
    }

    function damage(amount, source = "generic") {
        if (!state.running) return;
        // The one place that counts crashes and applies armor (BAL-ARMOR-1, BUG-COLLISION-DOUBLE).
        if (source === "crash" || source === "hazard") state.mission.collisionCount += 1;
        if (source === "crash" && state.cleanEscape) state.cleanEscape.crashes = (state.cleanEscape.crashes ?? 0) + 1;
        const mitigated = amount * armorDamageFactor(state.upgrades.armor);
        state.player.health -= mitigated;
        state.player.regenCooldown = 6.5;
        state.cameraShake = Math.max(state.cameraShake, mitigated * 0.02);
        if (state.player.health <= 0) {
            // Last chance — once per run, survive on fumes
            if (!state.player.lastChanceUsed) {
                state.player.lastChanceUsed = true;
                state.player.health = 22;
                state.player.regenCooldown = 10;
                state.score = Math.max(0, state.score * 0.7);
                state.combo.chain = 0;
                state.combo.multiplier = 1;
                state.combo.timer = 0;
                state.cameraShake = 1.2;
                notify("LETZTER AUSWEG — Karosserie kritisch! Garage ansteuern!", { priority: "critical", duration: 3.5, key: "health" });
                spawnPopup("LETZTE CHANCE!", "normal");
                return;
            }
            state.player.health = 0;
            state.running = false;
            setScreen("results");
            audio?.gameOver();
            state.stats.newRecord = Math.round(state.score) > state.bestScore;
            state.bestScore = Math.max(state.bestScore, Math.round(state.score));
            persistProfile();
            flushProfile();
            showGameOver(ui, state);
        }
    }

    // Phase 6.1: Provoke action
    function provoke() {
        if (!isSimulating(state)) return;
        if (state.provoke.cooldown > 0) {
            notify(`Provoke wieder bereit in ${state.provoke.cooldown.toFixed(0)}s.`, { duration: 1.2, key: "provoke" });
            return;
        }
        if (state.wanted.level >= 5) {
            notify("Heat maximal — Provoke nicht möglich.", { duration: 1.2, key: "provoke" });
            return;
        }
        updateWanted(state.wanted.level + 1);
        state.provoke.cooldown = 25;
        state.provoke.active = 20;
        state.provoke.fxTimer = 0.4;
        spawnPopup("PROVOKE", "drift");
        notify("Provoziert. Heat +1, Multiplikator +0.5 für 20s, Cash x1.5.", { duration: 2.2, key: "provoke" });
    }

    function addSkidMark() {
        const player = state.player;
        const model = CAR_MODELS[state.playerModelIndex];
        const driftIntensity = Math.min(1, player.drift);
        const rearX = player.x - Math.sin(player.rotation) * 1.7;
        const rearZ = player.z - Math.cos(player.rotation) * 1.7;
        effects.addSkid(rearX, rearZ, player.rotation, model.width * 0.45, 0.2 + driftIntensity * 0.1, player);
    }

    function spawnDriftSmoke(x, z) {
        effects.spawnSmoke(x, z);
    }

    /** A clean pass of a traffic car; `closeness` 0..1 (1 = almost touching) scales the reward. */
    function nearMiss(closeness = 0.5) {
        const nearMiss = state.nearMiss;
        nearMiss.count += 1;
        nearMiss.streak += 1;
        nearMiss.timer = 8;
        nearMiss.streakTimer = 6;
        const earned = Math.round((80 + state.combo.chain * 5) * (0.5 + closeness));
        addScore(earned, false, "nearMiss");
        spawnParticle(state.player.x, state.player.z, "#ffc64d", 6);
        spawnPopup(`CLOSE! +${earned}`, "nearMiss");
        audio?.nearMiss?.();
        if (nearMiss.streak >= 3) {
            notify(`Near-Miss Streak x${nearMiss.streak}! Tempo behalten.`, { priority: "flavor", duration: 1.4, key: "near-miss" });
        }
    }

    function switchCar(index) {
        if (!CAR_MODELS[index] || index === state.playerModelIndex) return;
        if (!state.unlockedCars.includes(CAR_MODELS[index].id)) {
            notify(`${CAR_MODELS[index].name} ist noch gesperrt. In der Garage freischalten.`, { duration: 1.8, key: "shop" });
            audio?.denied();
            return;
        }
        state.playerModelIndex = index;
        // Car Mastery: state.upgrades now reads the new car's levels; re-check tuning parts and the caps.
        state.upgradeVersion = (state.upgradeVersion ?? 0) + 1;
        state.player.health = Math.min(state.player.health, getMaxHealth());
        state.player.nitro = Math.min(state.player.nitro, getNitroMax());
        const oldRotation = playerCar.rotation.y;
        replaceCarModel(playerCar, CAR_MODELS[index], sharedMaterials);
        playerCar.rotation.y = oldRotation;
        persistProfile();
        notify(`Fahrzeug gewechselt: ${CAR_MODELS[index].name}.`, { duration: 1.8, key: "car" });
    }

    return { update, damage, passiveRegen, provoke, addSkidMark, spawnDriftSmoke, nearMiss, switchCar };
}
