// The size list of every model the Blender tool may build, derived from the game data. Pure Node (no Blender):
// build.mjs hands it to Blender as JSON and the tests compare the committed models against it.
import { CAR_MODELS } from "../../src/config.js";
import { CIVILIAN_TYPES, MISSION_VEHICLES, POLICE_LOOKS, RIVAL_STYLES, SHOWCASE_OVERRIDES, archetypeFor, archetypeId, modelWheelLayout } from "../../src/data/vehicles.js";
import { RIM_STYLE_NAMES, TIRE_STYLES, partContext } from "../../src/vehicleParts.js";

/** Models with a recipe in cars/ (names of shapes below, all of them): the three pilots first, then the rest. */
export const PILOTS = Object.freeze(["comet", "sedan", "interceptor", "bulldog", "needle", "mule", "hornet", "scarab", "barge", "forge", "tide", "wraith",
    "hatchback", "wagon", "limo", "pickup", "serviceVan", "minibus", "bus", "boxTruck", "dumpTruck", "tow", "iceCream", "scooter",
    "pursuit", "swat", "bike", "unmarked", "armored"]);

/**
 * Parts of vehicleParts.js that a model brings in its own body, per shape name: the game does not add their boxes
 * to it. (The news dish stays a part, the news van shares its body with the plain van.)
 */
export const BUILT_IN = Object.freeze({
    bulldog: ["hoodStripe", "hoodScoop"],
    mule: ["roofRack"],
    barge: ["fins"],
    forge: ["pickupBed", "hoodStripe"],
    tide: ["rollCage", "snorkel"],
    pickup: ["pickupBed"],
    tow: ["pickupBed", "towBoom"],
    boxTruck: ["cargoBox"],
    dumpTruck: ["dumpBed", "exhaustStacks"],
    iceCream: ["iceCreamCone"],
    scooter: ["rider"],
    pursuit: ["bullBar", "roofRack"],
    swat: ["bullBar", "armorPlates", "sideSteps"],
    bike: ["rider"],
});

/** One body shape per unique body, length, width and height (the key of the game's geometry cache). */
export function shapeKey(model) {
    return `${archetypeId(model)}:${model.length}:${model.width}:${model.height}`;
}

function addShape(shapes, model, name, group) {
    const key = shapeKey(model);
    const archetype = archetypeFor(model);
    let shape = shapes.get(key);
    if (!shape) {
        const { cabin, roofLength, roofZ, roofY } = partContext(model, archetype);
        shape = {
            key,
            name,
            group,
            // Player bodies go into cars.glb, everything else into traffic.glb.
            file: group === "player" ? "cars" : "traffic",
            body: archetype.id,
            length: model.length,
            width: model.width,
            height: model.height,
            cabin,
            roofLength,
            roofZ,
            roofY,
            tyreWidth: TIRE_STYLES[model.tireStyle ?? archetype.tireStyle ?? "standard"].width * (archetype.wheels.scale ?? 1),
            // In the body's own coordinates: a lifted body sits higher than its wheels.
            wheels: modelWheelLayout(archetype, model.width, model.length).map(({ x, y, z, radius, scale }) => ({ x, y: Math.round((y - (model.lift ?? 0)) * 1000) / 1000, z, radius: radius * (scale ?? 1) })),
            builtIn: BUILT_IN[name] ?? [],
            lights: [],
            beacons: [],
            // Every set of attachments the game can put on this shape (the first: the shape's own).
            dressings: [],
        };
        shapes.set(key, shape);
    }
    for (const style of model.lights ? [model.lights].flat() : [archetype.lights ?? "default"]) use(shape, style);
    dress(shape, archetype, model.features);
    for (const accessory of model.accessories ?? []) dress(shape, archetype, [...(model.features ?? []), accessory]);
    return shape;
}

/** Records a set of attachments, without what the body brings itself. */
function dress(shape, archetype, features = []) {
    const names = [...new Set([...archetype.features, ...features])].filter((name) => !shape.builtIn.includes(name)).sort();
    if (!shape.dressings.some((other) => other.join() === names.join())) shape.dressings.push(names);
}

/** Records a light layout the game can put on this shape. */
function use(shape, style) {
    if (!shape.lights.includes(style)) shape.lights.push(style);
}

export function buildSpec() {
    const shapes = new Map();
    for (const model of CAR_MODELS) addShape(shapes, model, model.id, "player");
    for (const [type, model] of Object.entries(CIVILIAN_TYPES)) addShape(shapes, model, type, "traffic");
    for (const looks of Object.values(POLICE_LOOKS)) {
        for (const look of looks) {
            const shape = addShape(shapes, look, look.id, "police");
            if (!shape.beacons.includes(look.lightbar)) shape.beacons.push(look.lightbar);
        }
    }
    for (const [name, model] of Object.entries(MISSION_VEHICLES)) addShape(shapes, model, name, "mission");
    // The gallery's show cars.
    for (const { base, model } of SHOWCASE_OVERRIDES) addShape(shapes, { ...CAR_MODELS[base], ...model }, CAR_MODELS[base].id, "player");
    // Race rivals dress any player body in their own lights.
    for (const shape of shapes.values()) {
        if (shape.group === "player") {
            const archetype = archetypeFor(CAR_MODELS.find((model) => model.id === shape.name));
            for (const style of RIVAL_STYLES) {
                use(shape, style.lights);
                dress(shape, archetype, style.features);
            }
        }
        shape.lights.sort();
        shape.parts = [...new Set(shape.dressings.flat())].sort();
    }
    return {
        version: 1,
        shapes: [...shapes.values()],
        tires: TIRE_STYLES,
        rims: [...RIM_STYLE_NAMES],
    };
}
