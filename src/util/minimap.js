// Minimap geometry, kept pure so the HUD and the tests share one definition.
// The map is north-up: world x runs along canvas x, world z along canvas y. A car's forward
// vector is (sin r, cos r), so on the canvas "ahead of the player" is (sin r, cos r) as well.

/**
 * Canvas offset (in world metres, before scaling) of world point (x, z) relative to the player at (px, pz).
 * `rot` is the player heading; the north-up map ignores it (a heading-up mode would rotate here).
 * Writes into `out` ({x, y}) and returns it, so the per-frame HUD does not allocate.
 */
export function worldToMinimap(px, pz, rot, x, z, out) {
    out.x = x - px;
    out.y = z - pz;
    return out;
}

/**
 * Canvas rotation for the player arrow, whose tip is drawn at (0, -len) before rotating.
 * ctx.rotate(a) maps (0, -len) to (len sin a, -len cos a); with a = PI - r that is (len sin r, len cos r),
 * the direction of travel on the north-up map (BUG-MINIMAP-ARROW: it used to be -r, pointing backwards).
 */
export function minimapArrowAngle(rot) {
    return Math.PI - rot;
}
