// The size list of every model the Blender tool may build, derived from the game data. Pure Node (no Blender):
// build.mjs hands it to Blender as JSON and the tests compare the committed models against it.
import { CAR_MODELS } from "../../src/config.js";
import { CIVILIAN_TYPES, MISSION_VEHICLES, POLICE_LOOKS, RIVAL_STYLES, archetypeFor, archetypeId, wheelLayout } from "../../src/data/vehicles.js";
import { RIM_STYLE_NAMES, TIRE_STYLES, partContext } from "../../src/vehicleParts.js";

/** Models with a recipe in cars/ so far (names of shapes below). 8b-2 adds the rest. */
export const PILOTS = Object.freeze(["comet", "sedan", "interceptor"]);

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
            wheels: wheelLayout(archetype, model.width, model.length).map(({ x, y, z, radius, scale }) => ({ x, y, z, radius: radius * (scale ?? 1) })),
            lights: [],
            beacons: [],
        };
        shapes.set(key, shape);
    }
    for (const style of model.lights ? [model.lights].flat() : [archetype.lights ?? "default"]) use(shape, style);
    return shape;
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
    // Race rivals dress any player body in their own lights.
    for (const shape of shapes.values()) {
        if (shape.group === "player") for (const style of RIVAL_STYLES) use(shape, style.lights);
        shape.lights.sort();
    }
    return {
        version: 1,
        shapes: [...shapes.values()],
        tires: TIRE_STYLES,
        rims: [...RIM_STYLE_NAMES],
    };
}
