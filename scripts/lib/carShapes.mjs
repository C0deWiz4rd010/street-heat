// A fingerprint of where every triangle of the box cars sits, independent of triangle order and indexing: the
// Phase 8b anchors must not move a single part of a car without a model.

/** Triangles of all meshes of `car` in car space, rounded to 0.1 mm and sorted. */
export function carTriangles(THREE, car) {
    const out = [];
    const v = new THREE.Vector3();
    car.updateMatrixWorld(true);
    car.traverse((node) => {
        if (!node.isMesh) return;
        node.updateWorldMatrix(true, false);
        const position = node.geometry.getAttribute("position");
        const index = node.geometry.index;
        const count = index ? index.count : position.count;
        for (let i = 0; i < count; i += 3) {
            const corners = [0, 1, 2].map((k) => {
                v.fromBufferAttribute(position, index ? index.getX(i + k) : i + k).applyMatrix4(node.matrixWorld);
                return `${Math.round(v.x * 1e4)},${Math.round(v.y * 1e4)},${Math.round(v.z * 1e4)}`;
            });
            out.push(corners.sort().join(" "));
        }
    });
    return out.sort();
}

/** Every car the box builder has to show unchanged: all parts, light layouts, beacons, upgrades and the LOD. */
export function boxCarCases({ CAR_MODELS }, data, parts) {
    const cases = [];
    const upgrades = { engine: 3, grip: 1, nitro: 1, armor: 2 };
    for (const model of CAR_MODELS) cases.push({ model, options: { player: true }, upgrades });
    for (const override of data.SHOWCASE_OVERRIDES) cases.push({ model: { ...CAR_MODELS[override.base], ...override.model }, options: {} });
    for (const style of data.RIVAL_STYLES) cases.push({ model: { ...CAR_MODELS[0], ...style }, options: {} });
    for (const feature of parts.PART_NAMES) cases.push({ model: { ...CAR_MODELS[0], features: [feature] }, options: {} });
    for (const lights of parts.LIGHT_STYLE_NAMES) cases.push({ model: { ...CAR_MODELS[0], lights }, options: {} });
    for (const type of Object.keys(data.CIVILIAN_TYPES)) cases.push({ model: data.buildCivilian(type, "core", () => 0.1), options: {} });
    for (const model of data.allPoliceModels()) cases.push({ model, options: { police: true, lightbar: model.lightbar } });
    return cases;
}
