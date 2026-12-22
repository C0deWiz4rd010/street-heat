// Minimap geometry and marker rules, kept pure so the HUD and the tests share one definition.
// North-up, world x runs along canvas x and world z along canvas y. A car's forward vector is (sin r, cos r).
// Heading-up (the chase camera), the whole map is turned so that the camera yaw points up.

/**
 * Canvas rotation of the north-up map for a camera yaw of `yaw`: heading-up, (sin yaw, cos yaw) ends up at
 * (0, -1); north-up (also the fixed north camera, yaw = PI) it is 0.
 */
export function minimapRotation(yaw, headingUp) {
    return headingUp ? yaw - Math.PI : 0;
}

/** Which way up: the setting "north" forces north-up; "auto" follows the camera setting. */
export function minimapHeadingUp(orientation, camera) {
    return orientation !== "north" && camera !== "north";
}

/**
 * Canvas offset (in world metres, before scaling) of world point (x, z) relative to the player at (px, pz).
 * `rot` is the yaw that points up when `headingUp` (the chase view); the north-up map ignores it.
 * Writes into `out` ({x, y}) and returns it, so the per-frame HUD does not allocate.
 */
export function worldToMinimap(px, pz, rot, x, z, out, headingUp = false) {
    const dx = x - px;
    const dz = z - pz;
    if (!headingUp) {
        out.x = dx;
        out.y = dz;
        return out;
    }
    const sin = Math.sin(rot);
    const cos = Math.cos(rot);
    out.x = dz * sin - dx * cos;
    out.y = -(dx * sin + dz * cos);
    return out;
}

/**
 * Canvas rotation for the player arrow, whose tip is drawn at (0, -len) before rotating.
 * ctx.rotate(a) maps (0, -len) to (len sin a, -len cos a); with a = PI - r that is (len sin r, len cos r),
 * the direction of travel on the north-up map (BUG-MINIMAP-ARROW: it used to be -r, pointing backwards).
 * A turned map adds its own rotation on top (minimapRotation).
 */
export function minimapArrowAngle(rot) {
    return Math.PI - rot;
}

/**
 * Edge arrow for a marker at canvas point (x, y). False while it is at least `inset` px inside the map; else
 * writes the point on the inset border towards it and the rotation of an upward arrow into `out`.
 */
export function minimapEdgeArrow(x, y, width, height, inset, out) {
    if (x >= inset && x <= width - inset && y >= inset && y <= height - inset) return false;
    const dx = x - width / 2;
    const dy = y - height / 2;
    const share = Math.min((width / 2 - inset) / Math.max(1e-6, Math.abs(dx)), (height / 2 - inset) / Math.max(1e-6, Math.abs(dy)));
    out.x = width / 2 + dx * share;
    out.y = height / 2 + dy * share;
    out.angle = Math.atan2(dx, -dy);
    return true;
}

/**
 * How a cop shows on the map: "hidden" (an unmarked car not yet revealed looks like traffic, POL-9; scanner
 * intel lifts that), "leaving", "chase", "search" or "patrol".
 */
export function minimapCopStyle(agent, intel) {
    if (agent.revealed === false && !intel) return "hidden";
    if (agent.leaving) return "leaving";
    if (agent.state === "chase") return "chase";
    return agent.state === "patrol" ? "patrol" : "search";
}
