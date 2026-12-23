// The box cars the game builds today, as plain triangle lists, so the contact sheets show old next to new.
import { writeFileSync } from "node:fs";
import { CAR_MODELS } from "../../../src/config.js";
import { CIVILIAN_TYPES, MISSION_VEHICLES, POLICE_LOOKS, archetypeFor, shadeColor, wheelLayout } from "../../../src/data/vehicles.js";
import { PARTS, RIM_STYLES, TIRE_STYLES, partContext } from "../../../src/vehicleParts.js";
import { staticGeometry } from "../../../src/vehicles.js";
import { parseModels } from "../../../src/render/models.js";
import { readModelFiles } from "../../../scripts/lib/headlessRuntime.mjs";
import { BUILT_IN } from "../spec.mjs";
import * as THREE from "three";

function positions(geometry) {
    const flat = geometry.index ? geometry.toNonIndexed() : geometry;
    return Array.from(flat.getAttribute("position").array, (value) => Math.round(value * 10000) / 10000);
}

function wheels(model, rimStyle) {
    // Body coordinates: a lifted body sits higher over its wheels.
    const lift = model.lift ?? 0;
    const archetype = archetypeFor(model);
    const spec = TIRE_STYLES[model.tireStyle ?? "standard"];
    const out = [];
    for (const spot of wheelLayout(archetype, model.width, model.length)) {
        const tire = new THREE.CylinderGeometry(spec.radius, spec.radius, spec.width, 14).rotateZ(Math.PI / 2);
        out.push({ part: "tire", positions: positions(tire.translate(spot.x, spot.y - lift, spot.z)) });
        out.push({ part: "rim", positions: positions(RIM_STYLES[rimStyle]().translate(spot.x, spot.y - lift, spot.z)) });
    }
    return out;
}

// The parts sit on the model's anchors, as in the game. They come from the files of the previous build.
function car(model, features = [], player = false, store = null) {
    const archetype = archetypeFor(model);
    // Only the player car has the neon waist lines.
    const fixed = staticGeometry(model, archetype);
    const parts = [];
    for (const part of ["paint", "glass", "trim", "dark", "accent", "head", "tail", "glow", "strip"]) {
        if (fixed[part] && (player || part !== "strip")) parts.push({ part, positions: positions(fixed[part]) });
    }
    // The boxes of the attachments, for the old car.
    const attach = [];
    for (const name of features) {
        const key = `${archetype.id}:${model.length}:${model.width}:${model.height}`;
        const anchors = store?.body(key, "full")?.anchors ?? null;
        for (const [part, list] of Object.entries(PARTS[name](partContext(model, archetype, anchors)))) {
            for (const geometry of list) attach.push({ part, positions: positions(geometry) });
        }
    }
    return {
        old: [...parts, ...wheels(model, model.wheelStyle ?? "disc")],
        attach,
        // The attachments the model wears (the sheets add the ones that have a model for this shape).
        parts: [...new Set([...archetype.features, ...features])],
        length: model.length,
        lights: model.lights ?? "default",
        rim: model.wheelStyle ?? "disc",
        tire: model.tireStyle ?? "standard",
    };
}

// Paint colours of the traffic sheets, from the game's palettes.
const TRAFFIC_PAINT = {
    hatchback: "#4f8a52", wagon: "#9ec7d9", limo: "#1a1d24", pickup: "#c9622b", serviceVan: "#e9edf0", minibus: "#d8c7a4", bus: "#2d6cb0",
    boxTruck: "#8e1f2c", dumpTruck: "#e8b923", tow: "#d9822b", iceCream: "#f7c6d9", scooter: "#c8362c",
};

/** Every traffic shape with the parts its type always carries (the model's own ones are not attached twice). */
function traffic(store) {
    const entry = (name, shape, type, paint) => {
        const model = { ...type, features: type.features ?? [] };
        const attach = model.features.filter((feature) => !BUILT_IN[shape]?.includes(feature));
        return { name, shape, ...car(model, attach, false, store), paint, trim: shadeColor(paint, 0.22), accent: "#f7f1de" };
    };
    return [
        ...Object.entries(TRAFFIC_PAINT).map(([name, paint]) => entry(name, name, CIVILIAN_TYPES[name], paint)),
        entry("newsVan", "serviceVan", CIVILIAN_TYPES.newsVan, "#d8433a"),
    ];
}

/** The police shapes of their own; the unmarked car as it drives around (dark) and once it gives chase. */
function police(store) {
    const entry = (name, look, extra) => ({
        name, shape: look.id,
        ...car({ ...look, features: [] }, (look.features ?? []).filter((feature) => !BUILT_IN[look.id]?.includes(feature)), false, store),
        paint: look.color ?? look.colors[0], trim: look.trim, accent: "#f5f7fb", ...extra,
    });
    const unmarked = POLICE_LOOKS.unmarked[0];
    return [
        entry("pursuit", POLICE_LOOKS.suv[0], { beacons: "bar" }),
        entry("swat", POLICE_LOOKS.van[0], { beacons: "bar" }),
        entry("bike", POLICE_LOOKS.motorcycle[0], { beacons: "dome" }),
        entry("unmarked", unmarked, {}),
        entry("unmarked-lit", unmarked, { beacons: "grille" }),
    ];
}

export async function writeSheetData(file) {
    const store = parseModels(await readModelFiles().catch(() => ({})));
    const [patrol, interceptor] = POLICE_LOOKS.patrol;
    const sedan = CIVILIAN_TYPES.sedan;
    writeFileSync(file, JSON.stringify({
        cars: [
            // Every player car with the parts the game still adds to it.
            ...CAR_MODELS.map((model) => ({
                name: model.id,
                shape: model.id,
                ...car(model, [...archetypeFor(model).features, ...(model.features ?? [])], true, store),
                paint: model.color,
                trim: model.trim,
                accent: "#f7f1de",
                strip: "#2ff3ff",
            })),
            { name: "sedan", shape: "sedan", ...car({ ...sedan, features: [] }), paint: "#c8ccd2", trim: "#3a3f48", accent: "#f7f1de" },
            { name: "taxi", shape: "sedan", ...car({ ...sedan, features: [] }, ["taxiSign"]), paint: "#ffc23e", trim: "#38300f", accent: "#f7f1de" },
            { name: "cruiser", shape: "sedan", ...car({ ...patrol, features: [] }, []), paint: patrol.color, trim: patrol.trim, accent: "#f5f7fb", beacons: "bar" },
            ...traffic(store),
            ...police(store),
            { name: "armored", shape: "armored", ...car(MISSION_VEHICLES.armored, [], false, store), paint: MISSION_VEHICLES.armored.color, trim: MISSION_VEHICLES.armored.trim, accent: "#f7f1de", head: "#ffc64d" },
            { name: "interceptor", shape: "interceptor", ...car({ ...interceptor, features: [] }, ["spoiler"]), paint: interceptor.color, trim: interceptor.trim, accent: "#f5f7fb", beacons: "grille" },
        ],
    }));
}
