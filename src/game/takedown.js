/**
 * Ramming a convoy (BAL-REWARD-1): three hits at speed take it down. Pure; used by the convoy job and the
 * convoy events. A hit needs the car to come apart from the target before the next one counts.
 */
export const TAKEDOWN = Object.freeze({ hits: 3, minSpeed: 8, radius: 3.6, clearance: 1, cooldown: 0.8, slowdown: 0.55 });

/**
 * Advances `target` ({x, z, hits, hitCooldown, touching}) by dt. True when a new hit lands; the player is then
 * slowed by the impact.
 */
export function stepTakedown(target, player, dt) {
    target.hitCooldown = Math.max(0, (target.hitCooldown ?? 0) - dt);
    const dx = player.x - target.x;
    const dz = player.z - target.z;
    const d2 = dx * dx + dz * dz;
    if (d2 > (TAKEDOWN.radius + TAKEDOWN.clearance) ** 2) {
        target.touching = false;
        return false;
    }
    if (d2 > TAKEDOWN.radius ** 2 || target.touching || target.hitCooldown > 0 || player.speedMag <= TAKEDOWN.minSpeed) return false;
    target.touching = true;
    target.hitCooldown = TAKEDOWN.cooldown;
    target.hits = (target.hits ?? 0) + 1;
    player.vx *= TAKEDOWN.slowdown;
    player.vz *= TAKEDOWN.slowdown;
    player.speed *= TAKEDOWN.slowdown;
    player.speedMag *= TAKEDOWN.slowdown;
    return true;
}
