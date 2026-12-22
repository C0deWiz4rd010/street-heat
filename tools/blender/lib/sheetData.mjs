// The box cars the game builds today, as plain triangle lists, so the contact sheets show old next to new.
// The interceptor's `spoiler` comes from its archetype: staticGeometry() includes it in the old car already, the
// model does not have it, so it is listed as an attachment too.
import { writeFileSync } from "node:fs";
import { CAR_MODELS } from "../../../src/config.js";
import { CIVILIAN_TYPES, POLICE_LOOKS, archetypeFor, wheelLayout } from "../../../src/data/vehicles.js";
import { PARTS, RIM_STYLES, TIRE_STYLES, partContext } from "../../../src/vehicleParts.js";
import { staticGeometry } from "../../../src/vehicles.js";
import * as THREE from "three";

function positions(geometry) {
    const flat = geometry.index ? geometry.toNonIndexed() : geometry;
    return Array.from(flat.getAttribute("position").array, (value) => Math.round(value * 10000) / 10000);
}

function wheels(model, rimStyle) {
    const archetype = archetypeFor(model);
    const spec = TIRE_STYLES[model.tireStyle ?? "standard"];
    const out = [];
    for (const spot of wheelLayout(archetype, model.width, model.length)) {
        const tire = new THREE.CylinderGeometry(spec.radius, spec.radius, spec.width, 14).rotateZ(Math.PI / 2);
        out.push({ part: "tire", positions: positions(tire.translate(spot.x, spot.y, spot.z)) });
        out.push({ part: "rim", positions: positions(RIM_STYLES[rimStyle]().translate(spot.x, spot.y, spot.z)) });
    }
    return out;
}

function car(model, features = [], player = false) {
    const archetype = archetypeFor(model);
    // Only the player car has the neon waist lines.
    const fixed = staticGeometry(model, archetype);
    const parts = [];
    for (const part of ["paint", "glass", "trim", "dark", "accent", "head", "tail", "glow", "strip"]) {
        if (fixed[part] && (player || part !== "strip")) parts.push({ part, positions: positions(fixed[part]) });
    }
    // What the game still adds as boxes on top of a model (attachments move to Blender in 8b-2).
    const attach = [];
    for (const name of features) {
        for (const [part, list] of Object.entries(PARTS[name](partContext(model, archetype)))) {
            for (const geometry of list) attach.push({ part, positions: positions(geometry) });
        }
    }
    return { old: [...parts, ...wheels(model, "disc")], attach };
}

export function writeSheetData(file) {
    const [patrol, interceptor] = POLICE_LOOKS.patrol;
    const sedan = CIVILIAN_TYPES.sedan;
    writeFileSync(file, JSON.stringify({
        cars: [
            { name: "comet", shape: "comet", ...car(CAR_MODELS[0], [], true), paint: CAR_MODELS[0].color, trim: CAR_MODELS[0].trim, accent: "#f7f1de", strip: "#2ff3ff" },
            { name: "sedan", shape: "sedan", ...car({ ...sedan, features: [] }), paint: "#c8ccd2", trim: "#3a3f48", accent: "#f7f1de" },
            { name: "taxi", shape: "sedan", ...car({ ...sedan, features: [] }, ["taxiSign"]), paint: "#ffc23e", trim: "#38300f", accent: "#f7f1de" },
            { name: "cruiser", shape: "sedan", ...car({ ...patrol, features: [] }, ["doorPanels"]), paint: patrol.color, trim: patrol.trim, accent: "#f5f7fb", beacons: "bar" },
            { name: "interceptor", shape: "interceptor", ...car({ ...interceptor, features: [] }, ["spoiler", "doorPanels"]), paint: interceptor.color, trim: interceptor.trim, accent: "#f5f7fb", beacons: "grille" },
        ],
    }));
}
