// Child process of the Phase 8b tests (fresh geometry caches): builds, dresses, reveals and LOD-switches cars and
// prints what it drew from Math.random and how many meshes each step left. Argument: "models" or "boxes".
import { installDomStub } from "./domStub.mjs";
import { readModelFiles } from "./headlessRuntime.mjs";

installDomStub();
const THREE = await import("three");
const { parseModels, setModels } = await import("../../src/render/models.js");
setModels(parseModels(process.argv[2] === "models" ? await readModelFiles() : {}));
const { CAR_MODELS } = await import("../../src/config.js");
const { CIVILIAN_TYPES, POLICE_LOOKS } = await import("../../src/data/vehicles.js");
const { DEFAULT_LOOK, resolveLook } = await import("../../src/data/looks.js");
const vehicles = await import("../../src/vehicles.js");

const materials = { glass: new THREE.MeshStandardMaterial(), tire: new THREE.MeshStandardMaterial(), dark: new THREE.MeshStandardMaterial() };
let draws = 0;
let state = 1;
Math.random = () => {
    draws += 1;
    state = (state * 16807) % 2147483647;
    return state / 2147483647;
};

const steps = [];
const step = (label, run) => {
    const before = draws;
    const car = run();
    let meshes = 0;
    car.traverse((node) => (meshes += node.isMesh ? 1 : 0));
    steps.push({ label, draws: draws - before, meshes, shown: vehicles.countCarDraws(car), model: Boolean(car.userData.parts.models) });
    return car;
};

const player = step("player", () => vehicles.createCar(CAR_MODELS[0], materials, { player: true, headlightSpot: true }));
for (const [label, choice] of [["look", DEFAULT_LOOK], ["rims", { ...DEFAULT_LOOK, paint: "chrome", rims: "fiveSpoke", neon: "magenta" }]]) {
    step(label, () => (vehicles.applyLook(player, resolveLook(choice)), player));
}
step("tuning", () => (vehicles.applyTuning(player, { engine: 3, grip: 1, nitro: 1, armor: 2 }, true), player));
const cops = [...POLICE_LOOKS.patrol, ...POLICE_LOOKS.unmarked].map((model) => ({ ...model, color: model.color ?? model.colors[0] }));
for (const model of [{ ...CIVILIAN_TYPES.sedan, color: "#88929c", trim: "#14181e" }, { ...CIVILIAN_TYPES.taxi, color: "#ffc23e", trim: "#4a3a0c" }, ...cops]) {
    const police = Boolean(model.lightbar);
    const options = police ? { police, lightbar: model.lightbar, hidden: model.hidden, lod: "low" } : { lod: "low" };
    const car = step(`${model.name} low`, () => vehicles.createCar(model, materials, options));
    if (police) step(`${model.name} reveal`, () => (car.userData.parts.reveal(), car));
    step(`${model.name} full`, () => (vehicles.setCarLod(car, "full"), car));
    step(`${model.name} reset`, () => (vehicles.resetNpcCar(car), car));
}
console.log(JSON.stringify(steps));
