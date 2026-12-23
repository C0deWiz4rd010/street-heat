// Every attachment the game can put on a body (Phase 8b-2): player cars with their own, showcase and rival
// dressings, traffic with its accessories, police and job vehicles.

export function attachmentCases(data, CAR_MODELS) {
    const cases = new Map();
    const add = (model, features) => {
        const archetype = data.archetypeFor(model);
        const key = `${archetype.id}:${model.length}:${model.width}:${model.height}`;
        const entry = cases.get(key) ?? { key, model, archetype, parts: new Set(), label: model.name ?? archetype.id };
        for (const name of [...archetype.features, ...features]) entry.parts.add(name);
        cases.set(key, entry);
    };
    for (const model of CAR_MODELS) {
        add(model, model.features ?? []);
        for (const style of data.RIVAL_STYLES) add(model, style.features);
    }
    for (const { base, model } of data.SHOWCASE_OVERRIDES) add({ ...CAR_MODELS[base], ...model }, model.features ?? []);
    for (const type of Object.values(data.CIVILIAN_TYPES)) add(type, [...(type.features ?? []), ...type.accessories]);
    for (const look of [...Object.values(data.POLICE_LOOKS).flat(), ...Object.values(data.MISSION_VEHICLES)]) add(look, look.features ?? []);
    return [...cases.values()];
}
