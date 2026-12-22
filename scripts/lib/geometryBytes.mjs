/**
 * Geometry memory (attribute and index bytes) of the cars, the instanced props and the static city, headless.
 *
 *   node scripts/lib/geometryBytes.mjs [models]   prints { cars, props, city } in bytes and geometry counts
 *                                             (`models`: cars and props built from the Blender files)
 *
 * Cars are a fixed catalog: every player car, every civilian type and every police look, each in full detail,
 * NPCs also as LOD. Geometries are counted once, however many meshes share them.
 */
import { fileURLToPath } from "node:url";
import { installDomStub } from "./domStub.mjs";
import { readModelFiles } from "./headlessRuntime.mjs";

/** Sum of the attribute and index array bytes of the given geometries (each counted once). */
export function geometryBytes(geometries) {
    let bytes = 0;
    for (const geometry of new Set(geometries)) {
        for (const attribute of Object.values(geometry.attributes)) bytes += attribute.array.byteLength;
        if (geometry.index) bytes += geometry.index.array.byteLength;
    }
    return bytes;
}

/** The geometries of every mesh under `root`, split by instanced (props) and single meshes. */
export function collectGeometries(root) {
    const instanced = new Set();
    const single = new Set();
    root.traverse((node) => {
        if (node.isMesh) (node.isInstancedMesh ? instanced : single).add(node.geometry);
    });
    return { instanced, single };
}

const report = (set) => ({ bytes: geometryBytes(set), geometries: set.size });

/** { cars, props, city }, each { bytes, geometries }. */
export async function measureGeometry({ models = false } = {}) {
    installDomStub();
    const THREE = await import("three");
    const { parseModels, setModels } = await import("../../src/render/models.js");
    setModels(parseModels(models ? await readModelFiles() : {}));
    const { CAR_MODELS } = await import("../../src/config.js");
    const fleet = await import("../../src/data/vehicles.js");
    const { createCar } = await import("../../src/vehicles.js");
    const { createSharedMaterials } = await import("../../src/core/sceneSetup.js");
    const { createWorld } = await import("../../src/world/build.js");
    const materials = createSharedMaterials();

    const cars = new Set();
    const add = (car) => {
        const { instanced, single } = collectGeometries(car);
        for (const geometry of [...instanced, ...single]) cars.add(geometry);
    };
    for (const model of CAR_MODELS) add(createCar(model, materials, { player: true }));
    const civilians = Object.keys(fleet.CIVILIAN_TYPES).map((typeId) => fleet.buildCivilian(typeId, "core", () => 0.5));
    for (const model of civilians) for (const lod of ["full", "low"]) add(createCar(model, materials, { lod }));
    for (const model of fleet.allPoliceModels()) {
        for (const lod of ["full", "low"]) add(createCar(model, materials, { police: true, lightbar: model.lightbar, hidden: model.hidden, lod }));
    }

    const scene = new THREE.Scene();
    createWorld(scene, materials);
    const world = collectGeometries(scene);
    return { cars: report(cars), props: report(world.instanced), city: report(world.single) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(JSON.stringify(await measureGeometry({ models: process.argv[2] === "models" })));
