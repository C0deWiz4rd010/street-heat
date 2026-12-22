/**
 * Pure camera frustum test (no three.js): the same code decides what is on screen in the browser and in the
 * headless runtime. Matrices are column-major 16-element arrays, as in three's Matrix4.elements.
 */

// Scratch for projection * view.
const clip = new Float64Array(16);

/**
 * The six planes (a, b, c, d; normals pointing inwards, unit length) of the camera with the given projection and
 * view (matrixWorldInverse) matrices, written into `out` (24 entries).
 */
export function frustumPlanes(projection, view, out) {
    for (let column = 0; column < 4; column += 1) {
        for (let row = 0; row < 4; row += 1) {
            let sum = 0;
            for (let k = 0; k < 4; k += 1) sum += projection[k * 4 + row] * view[column * 4 + k];
            clip[column * 4 + row] = sum;
        }
    }
    // Left, right, bottom, top, near, far: row 3 plus or minus row 0, 1, 2.
    for (let plane = 0; plane < 6; plane += 1) {
        const row = plane >> 1;
        const sign = plane % 2 === 0 ? 1 : -1;
        const a = clip[3] + sign * clip[row];
        const b = clip[7] + sign * clip[4 + row];
        const c = clip[11] + sign * clip[8 + row];
        const d = clip[15] + sign * clip[12 + row];
        const length = Math.sqrt(a * a + b * b + c * c) || 1;
        out[plane * 4] = a / length;
        out[plane * 4 + 1] = b / length;
        out[plane * 4 + 2] = c / length;
        out[plane * 4 + 3] = d / length;
    }
    return out;
}

/** Whether a sphere touches the frustum (conservative near the corners). */
export function sphereInFrustum(planes, x, y, z, radius) {
    for (let i = 0; i < 24; i += 4) {
        if (planes[i] * x + planes[i + 1] * y + planes[i + 2] * z + planes[i + 3] < -radius) return false;
    }
    return true;
}

/**
 * The camera's planes, computed on first use after invalidate() and shared by everyone who asks in one step
 * (traffic recycling, police spawn and retirement). sees(): whether a body at road height touches the view.
 */
export function createViewFrustum(camera) {
    const planes = new Float64Array(24);
    let fresh = false;
    return {
        invalidate() {
            fresh = false;
        },
        sees(x, z, radius) {
            if (!fresh) {
                camera.updateMatrixWorld();
                frustumPlanes(camera.projectionMatrix.elements, camera.matrixWorldInverse.elements, planes);
                fresh = true;
            }
            return sphereInFrustum(planes, x, 1, z, radius + 1);
        },
    };
}
