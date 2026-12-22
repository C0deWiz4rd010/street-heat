import { CONFIG, SURFACES, VEHICLE_PHYSICS as P } from "../config.js";
import { roadSurfaceAt } from "../world/heights.js";

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const lerp = (a, b, t) => a + (b - a) * t;

/**
 * Derives the per-frame vehicle parameters from the car model, upgrades and the environment.
 * Pure data in, pure data out, so the physics can be tested without a renderer.
 */
export function deriveSpec(model, { upgrades = {}, weatherGrip = 1, surface, inShortcut = false, shortcutBoost = 0, noBrake = false }, out = {}) {
    const engineLevel = upgrades.engine ?? 0;
    const gripLevel = upgrades.grip ?? 0;
    const nitroLevel = upgrades.nitro ?? 0;
    const mass = model.mass ?? 1;
    const engineMult = 1 + engineLevel * P.engineSpeedPerLevel;
    const brakeFactor = model.brakeFactor ?? 0.68;
    // The grip upgrade is tyre grip (and brakes), not a sharper steering rack.
    const tyreMu = P.tyreMu * (1 + gripLevel * P.tyreMuPerLevel);
    // Written field by field into `out` (the player keeps one spec object: no 20-field object per step, PERF-R6).
    out.model = model;
    out.mass = mass;
    out.engineLevel = engineLevel;
    out.gripLevel = gripLevel;
    out.nitroLevel = nitroLevel;
    out.weatherGrip = weatherGrip;
    out.surfaceGrip = surface.grip;
    out.rolling = surface.rolling;
    out.noBrake = noBrake;
    out.reverseFactor = CONFIG.player.reverseFactor;
    out.maxSpeed = model.maxSpeed * engineMult * surface.speed + (inShortcut ? shortcutBoost : 0);
    // Steering sharpness is judged against the road top speed, so grass or nitro do not change the rack.
    out.steerRefSpeed = model.maxSpeed * engineMult;
    out.acceleration = (model.acceleration / Math.sqrt(mass)) * (1 + engineLevel * P.accelPerLevel) * (0.92 + weatherGrip * 0.08) * surface.speed;
    out.turnPower = model.turn * wheelbaseTurnFactor(model) * weatherGrip * (inShortcut ? 1.08 : 1);
    out.tyreMu = tyreMu;
    // Sideways force the tyres can hold with full rear grip (m/s^2).
    out.maxLatAccel = tyreMu * P.tyreAccel * weatherGrip * surface.grip;
    out.brakePower = (P.brakeBase + gripLevel * P.brakePerLevel) * brakeFactor * weatherGrip;
    out.handbrakePower = P.handbrakeShare * P.brakeBase * brakeFactor * weatherGrip * surface.grip;
    out.coastFriction = P.coastBase;
    out.reverseAccel = ((model.acceleration * P.reverseAccelShare) / Math.sqrt(mass)) * (1 + engineLevel * 0.1);
    out.tierEngineNitroBoost = engineLevel >= 3 ? 0.05 : 0;
    out.tierGripBonus = gripLevel >= 3 ? 1 : 0;
    return out;
}

/**
 * Longitudinal speed: throttle with a per-car torque curve, footbrake, reverse, coasting, and the handbrake
 * on top of all of them (W+Space still drags). Above the cap (nitro ends, grass, leaving a shortcut) the car
 * bleeds speed instead of hitting an invisible wall; only reverse is hard-clamped.
 * `lat` (sideways speed) counts toward the cap, so a drift cannot carry the car past its top speed.
 */
export function applyEngine(fwd, ctl, spec, boostedMax, dt, lat = 0) {
    const ratio = Math.min(1, Math.abs(fwd) / Math.max(0.1, boostedMax));
    const fwdCap = lat === 0 ? boostedMax : Math.sqrt(Math.max(0, boostedMax * boostedMax - lat * lat));
    const peakAt = spec.model.torquePeak ?? 0.45;
    const peakGauss = Math.exp(-(((ratio - peakAt) / 0.32) ** 2));
    const torque = Math.max(0.2, 1.25 * peakGauss + (1 - ratio) * 0.35);
    // A pulled handbrake locks the driven rear wheels, so only a share of the drive gets through.
    const drive = ctl.handbrake ? P.handbrakeDriveShare : 1;
    const throttle = spec.acceleration * torque * drive * dt * (ctl.throttleAmount ?? 1);

    if (spec.noBrake && (ctl.reverse || !ctl.forward)) {
        if (ctl.forward) fwd = throttleUpTo(fwd, throttle, fwdCap);
        else fwd -= Math.sign(fwd) * Math.min(Math.abs(fwd), spec.coastFriction * 0.4 * dt);
    } else if (ctl.forward && !ctl.reverse) {
        fwd = throttleUpTo(fwd, throttle, fwdCap);
    } else if (ctl.reverse && !ctl.forward) {
        if (fwd > 0.3) {
            fwd = Math.max(0, fwd - spec.brakePower * dt * (ctl.brakeAmount ?? 1));
        } else {
            fwd -= spec.reverseAccel * torque * dt * (ctl.brakeAmount ?? 1);
        }
    } else if (!ctl.handbrake) {
        fwd -= Math.sign(fwd) * Math.min(Math.abs(fwd), spec.coastFriction * dt);
    }

    if (ctl.handbrake && !spec.noBrake) {
        const drag = spec.handbrakePower * (ctl.forward ? P.handbrakeThrottleShare : 1);
        fwd -= Math.sign(fwd) * Math.min(Math.abs(fwd), drag * dt);
    }

    if (fwd > fwdCap) fwd = Math.max(fwdCap, fwd - boostedMax * P.overspeedDecelShare * dt);

    // Soft ground (grass, gravel) adds rolling resistance on top of the speed cap.
    if (spec.rolling > 0) fwd -= Math.sign(fwd) * Math.min(Math.abs(fwd), spec.rolling * dt);
    // Reverse is capped by the plain top speed, so nitro cannot raise it.
    return Math.max(fwd, -spec.maxSpeed * spec.reverseFactor);
}

/** Throttle never pushes past the cap; above it the overspeed bleed in applyEngine takes over. */
function throttleUpTo(fwd, gain, cap) {
    return fwd < cap ? Math.min(cap, fwd + gain) : fwd;
}

/** Slip angle of a velocity split into forward and lateral parts: 0 = rolling straight, signed toward the lateral axis. */
export function slipAngleOf(fwd, lat) {
    return Math.atan2(lat, Math.max(0.5, Math.abs(fwd)));
}

/**
 * Updates `p.drift` (0..1, builds while the car really slides: slip > driftSlipAngle above driftMinSpeed)
 * and `p.gripBlend` (smoothed 0..1 rear-grip loss: the handbrake kicks it to 1 once the car is fast enough
 * for its class, a running slide holds part of it). Returns whether the car is sliding this step.
 */
export function updateDrift(p, fwd, lat, ctl, spec, dt) {
    const slip = Math.atan2(Math.abs(lat), Math.abs(fwd));
    const sliding = slip > P.driftSlipAngle && Math.abs(fwd) > P.driftMinSpeed;
    p.drift = sliding ? Math.min(1, (p.drift ?? 0) + dt * P.driftBuild) : Math.max(0, (p.drift ?? 0) - dt * P.driftDecay);
    // Heavy cars need more speed before the handbrake breaks the rear loose.
    const kickSpeed = Math.max(1, (spec.model.driftThreshold ?? 0.38) * spec.maxSpeed);
    const handbrakeTarget = ctl.handbrake ? Math.min(1, Math.abs(fwd) / kickSpeed) : 0;
    const target = Math.max(handbrakeTarget, p.drift * P.driftHoldGrip);
    p.gripBlend = (p.gripBlend ?? 0) + (target - (p.gripBlend ?? 0)) * (1 - Math.exp(-dt / P.gripBlendTime));
    return sliding;
}

/**
 * Sideways force the tyres can hold right now (m/s^2), single-axle model: the rear factor drops toward
 * driftRearGrip / driftSlip while drifting, throttle in a drift widens the angle, trail-braking unloads the rear.
 */
export function lateralGripAccel(p, fwd, ctl, spec) {
    const blend = p.gripBlend ?? 0;
    let rear = lerp(1, P.driftRearGrip / (spec.model.driftSlip ?? 1), blend);
    if (ctl.forward) rear *= 1 - P.throttleDriftSlip * (ctl.throttleAmount ?? 1) * blend;
    const braking = ctl.reverse && fwd > 0.3 ? (ctl.brakeAmount ?? 1) : 0;
    rear *= 1 - clamp(braking * Math.abs(ctl.turn) * P.trailBrakeRearGrip * (spec.model.weightTransfer ?? 1), 0, 0.6);
    return spec.maxLatAccel * rear;
}

/**
 * Steering yaw rate (rad/s) for the current speed. Below fullSteerSpeed the steering fades in, the turn circle
 * never gets tighter than minTurnRadiusLengths car lengths, and outside a drift or handbrake turn the yaw is
 * capped at what the tyres can hold (yawGripMargin * maxLatAccel / |v|), so the car understeers instead of sliding.
 * Trail-braking (brake while steering) loads the front and sharpens the turn-in.
 * Held throttle counts as at least pinnedSteerSpeed for the speed terms, so a car pushed nose-first into a
 * wall (forward speed ~0) can still steer away; the grip cap keeps using the real speed.
 */
export function steeringYawRate(p, fwd, ctl, spec) {
    const driven = ctl.forward && !ctl.reverse ? P.pinnedSteerSpeed * (ctl.throttleAmount ?? 1) : 0;
    const speed = Math.max(Math.abs(fwd), driven);
    if (speed < 1e-3 || ctl.turn === 0) return 0;
    const ratio = Math.min(1, speed / Math.max(0.1, spec.steerRefSpeed ?? spec.maxSpeed));
    const baseTurn = Math.pow(1 - ratio, 0.55) * 0.6 + 0.4;
    const lowSpeed = Math.min(1, speed / P.fullSteerSpeed);
    // Negative gripBalance (sport) oversteers, positive understeers.
    const balanceMult = 1 - (spec.model.gripBalance ?? 0) * 0.18;
    const blend = p.gripBlend ?? 0;
    const driftBoost = 1 + (P.driftYawBoost - 1) * blend;
    const braking = ctl.reverse && fwd > 0.3 ? 1 : 0;
    const trailBrake = 1 + braking * ratio * P.trailBrakeTurn * (spec.model.weightTransfer ?? 1);
    let omega = ctl.turn * spec.turnPower * baseTurn * lowSpeed * balanceMult * driftBoost * trailBrake * (driven > Math.abs(fwd) ? 1 : Math.sign(fwd));
    const radiusCap = speed / (P.minTurnRadiusLengths * (spec.model.length ?? 4.2));
    omega = clamp(omega, -radiusCap, radiusCap);
    const speedMag = Math.hypot(p.vx ?? 0, p.vz ?? 0);
    const gripCap = (P.yawGripMargin * spec.maxLatAccel) / Math.max(0.5, speedMag);
    return lerp(clamp(omega, -gripCap, gripCap), omega, blend);
}

/**
 * Rear stability: the rear tyres turn the nose back toward the direction of travel, weaker the less rear grip
 * there is (that is what lets a drift hold an angle). Understeering classes (gripBalance > 0) settle faster.
 */
export function alignYawRate(fwd, lat, p, ctl, spec) {
    if (fwd < 1) return 0;
    const rearShare = lateralGripAccel(p, fwd, ctl, spec) / (P.tyreMu * P.tyreAccel);
    return P.yawAlign * rearShare * (1 + (spec.model.gripBalance ?? 0) * 0.4) * slipAngleOf(fwd, lat);
}

/** Lateral grip as a saturated tyre force: removes at most `accel * dt` of sideways speed. Returns the new lateral speed. */
export function applyGrip(lat, accel, dt) {
    return lat - Math.sign(lat) * Math.min(Math.abs(lat), accel * dt);
}

const STEP_OUT = { fwd: 0, lat: 0, fwdX: 0, fwdZ: 1, latX: 1, latZ: 0, sliding: false };

/**
 * One physics step of a car body (single-axle model). The order matters (DRIVE-1):
 *   1. drift state from the slip at the start of the step,
 *   2. yaw: steering + rear stability + collision spin (`p.yawRate`, damped by yawDamp),
 *   3. the UNCHANGED world velocity is projected onto the NEW axes, so turning faster than the tyres
 *      can follow leaves sideways speed (slip),
 *   4. engine/brakes on the forward part, saturated tyre force on the lateral part,
 *   5. rebuild vx/vz.
 * Writes p.rotation, p.vx, p.vz, p.speed, p.speedMag, p.slipAngle, p.drift, p.gripBlend, p.yawRate.
 * Fills `out` (forward/lateral speeds and axes; reused, no allocation) and returns it.
 */
export function stepVehicle(p, ctl, spec, boostedMax, dt, out = STEP_OUT) {
    const sin0 = Math.sin(p.rotation);
    const cos0 = Math.cos(p.rotation);
    const vx = p.vx ?? 0;
    const vz = p.vz ?? 0;
    const fwd0 = vx * sin0 + vz * cos0;
    const lat0 = vx * cos0 - vz * sin0;
    out.sliding = updateDrift(p, fwd0, lat0, ctl, spec, dt);

    const yawRate = p.yawRate ?? 0;
    const omega = steeringYawRate(p, fwd0, ctl, spec) + alignYawRate(fwd0, lat0, p, ctl, spec) + yawRate;
    p.rotation += omega * dt;
    p.yawRate = yawRate * Math.exp(-P.yawDamp * dt);

    const fwdX = Math.sin(p.rotation);
    const fwdZ = Math.cos(p.rotation);
    const latX = fwdZ;
    const latZ = -fwdX;
    let fwd = vx * fwdX + vz * fwdZ;
    let lat = vx * latX + vz * latZ;

    fwd = applyEngine(fwd, ctl, spec, boostedMax, dt, lat);
    lat = applyGrip(lat, lateralGripAccel(p, fwd, ctl, spec), dt);

    p.vx = fwdX * fwd + latX * lat;
    p.vz = fwdZ * fwd + latZ * lat;
    p.speed = fwd;
    p.speedMag = Math.hypot(p.vx, p.vz);
    p.slipAngle = p.speedMag > 1 ? slipAngleOf(fwd, lat) : 0;

    out.fwd = fwd;
    out.lat = lat;
    out.fwdX = fwdX;
    out.fwdZ = fwdZ;
    out.latX = latX;
    out.latZ = latZ;
    return out;
}

const DRIFT_SESSION_ON = 0.5;
const DRIFT_SESSION_OFF = 0.1;

/**
 * Drift session with hysteresis (DRIVE-M1): starts once `p.drift` passes 0.5 and ends below 0.1.
 * `p.driftSessionScore` collects the score actually banked during the session. Returns that score when a
 * session ends (the caller shows it as the "DRIFT! +N" popup), else 0.
 */
export function trackDriftSession(p) {
    if (!p.driftActive) {
        if ((p.drift ?? 0) > DRIFT_SESSION_ON) {
            p.driftActive = true;
            p.driftSessionScore = 0;
        }
        return 0;
    }
    if ((p.drift ?? 0) >= DRIFT_SESSION_OFF) return 0;
    p.driftActive = false;
    const banked = p.driftSessionScore ?? 0;
    p.driftSessionScore = 0;
    return banked;
}

/**
 * Collision spin (DRIVE-M2): a side hit adds angular velocity (`p.yawRate`, decays with yawDamp in
 * stepVehicle) instead of teleporting the heading. `cross` is the side of the hit, `scale` tunes the source.
 */
export function addCollisionSpin(p, cross, impulse, mass, scale = 1) {
    p.yawRate = (p.yawRate ?? 0) + (cross * impulse * P.collisionYawKick * scale) / Math.max(0.1, mass);
}

/** PIT manoeuvre: spins the car toward `side` (+1/-1) through the yaw rate. */
export function addPitSpin(p, side) {
    p.yawRate = (p.yawRate ?? 0) + side * P.pitYawKick;
}

/** The player's contact radius: slightly tighter than the raw footprint (0.9 keeps the Comet at its old 1.25). */
export function playerRadius(model) {
    return vehicleRadius(model) * 0.9;
}

/** Long cars turn wider, short ones tighter (gentle: 0.9 to 1.1 around a 4.6 m reference). */
export function wheelbaseTurnFactor(model) {
    return clamp(Math.pow(4.6 / (model.length ?? 4.6), 0.3), 0.9, 1.1);
}

/** Collision radius of a vehicle from its footprint (the same formula traffic has always used). */
export function vehicleRadius(model) {
    return ((model.length ?? 4.2) * 0.42 + (model.width ?? 2) * 0.5) * 0.5;
}

/** Scales every velocity component, so hazards really slow the car (speed is derived from velocity). */
export function applySpeedFactor(p, factor) {
    p.vx *= factor;
    p.vz *= factor;
    p.speed *= factor;
    p.speedMag *= factor;
}

// Wall friction: tangential speed lost per m/s of speed into the wall (Coulomb-like, so a near-parallel
// scrape barely brakes while a hard angled hit scrubs a little; DRIVE-8).
const WALL_FRICTION = 0.08;

/**
 * Glancing/hard wall hit: projects the normal component away (with a little bounce for hard hits) and
 * scrubs tangential speed in proportion to the speed into the wall. Returns the wall-slide signal (0..1) for audio.
 */
export function glancingWallImpact(p, nx, nz, impactMag, speedRatioWall, mass) {
    const velDotN = p.vx * nx + p.vz * nz;
    if (velDotN >= 0) return 0;
    const restitution = clamp(0.1 + mass * 0.05 + speedRatioWall * 0.1, 0.1, 0.35);
    const glancing = Math.min(1, Math.abs(velDotN) / Math.max(0.1, impactMag));
    const effective = restitution * glancing;
    const tx = p.vx - velDotN * nx;
    const tz = p.vz - velDotN * nz;
    const tangent = Math.hypot(tx, tz);
    const keep = tangent > 1e-6 ? Math.max(0, tangent + WALL_FRICTION * velDotN) / tangent : 0;
    p.vx = tx * keep - effective * velDotN * nx;
    p.vz = tz * keep - effective * velDotN * nz;
    return Math.min(1, Math.abs(impactMag - Math.abs(velDotN)) * 0.18);
}

/** Wall hit without a usable normal (corner): heavy damping scaled by mass. */
export function headOnDamp(p, mass) {
    const factor = Math.min(0.5, 0.22 + mass * 0.18);
    p.vx *= factor;
    p.vz *= factor;
}

/** Removes the velocity component pointing into a surface with the given outward normal. */
export function cancelNormalVelocity(p, nx, nz) {
    const into = p.vx * nx + p.vz * nz;
    if (into < 0) {
        p.vx -= into * nx;
        p.vz -= into * nz;
    }
}

/**
 * Pulls a soft surface toward asphalt by the car's `perks.offroad` share (0 = no help, 1 = grass drives like road).
 * Returns the surface unchanged for cars without the perk.
 */
export function applyOffroadPerk(surface, model, out = null) {
    const share = model?.perks?.offroad ?? 0;
    if (!share) return surface;
    const road = SURFACES.road;
    // `out` (optional) receives the blended surface instead of a new object.
    const target = out ?? {};
    for (const key in surface) target[key] = surface[key];
    target.grip = surface.grip + (road.grip - surface.grip) * share;
    target.rolling = surface.rolling + (road.rolling - surface.rolling) * share;
    target.speed = surface.speed + (road.speed - surface.speed) * share;
    return target;
}

/** 0 = fine, 1 = smoking (below half health), 2 = sparking (below a quarter). */
export function damageLevel(health, maxHealth) {
    const ratio = maxHealth > 0 ? health / maxHealth : 1;
    if (ratio < 0.25) return 2;
    return ratio < 0.5 ? 1 : 0;
}

/** Surface under a point: streets and plazas grip, soft ground drags. */
export function surfaceAt(x, z, districtId, inShortcut) {
    // Roads of the generated city (lines, alleys, the diagonal) from its surface raster (world/heights.js).
    if (inShortcut || roadSurfaceAt(x, z)) return SURFACE_ROAD;
    if (districtId === "hillside" || districtId === "park") return SURFACE_GRASS;
    if (districtId === "docks" || districtId === "harbor") return SURFACE_DOCK;
    if (districtId === "foundry" || districtId === "industrial") return SURFACE_GRAVEL;
    return SURFACE_PAVING;
}

const SURFACE_ROAD = SURFACES.road;
const SURFACE_GRASS = SURFACES.grass;
const SURFACE_DOCK = SURFACES.dock;
const SURFACE_GRAVEL = SURFACES.gravel;
const SURFACE_PAVING = SURFACES.paving;
