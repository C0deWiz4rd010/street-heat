import { createZoneVisit } from "../scoring.js";
import { savePose } from "../core/loop.js";
import { withPrivateRandom } from "../core/rng.js";
import { allPoliceModels } from "../data/vehicles.js";
import { vehicleRadius } from "../physics/vehicle.js";
import { createCar, resetNpcCar, setCarLod } from "../vehicles.js";

// Private stream for the cars built ahead of time, so prewarming does not shift the seeded game stream.
const PREWARM_SEED = 0x7c0b;

/**
 * Every field of a cop. The AI never adds fields of its own, so all cops share one object shape (lazily added
 * fields deoptimized the update loop: allocations per step, PERF-2), and a reused cop keeps nothing.
 */
export function agentFields(mesh, model, { id = "", x = 0, z = 0, rotation = 0, lastX = 0, lastZ = 0 }) {
    return {
        id,
        mesh,
        x,
        z,
        rotation,
        speed: 6,
        targetSpeed: 9,
        state: "search",
        lastX,
        lastZ,
        leaving: false,
        leaveNode: null,
        hiddenTimer: 0,
        bumped: false,
        los: false,
        unitType: model.unitType,
        radius: vehicleRadius(model),
        revealed: !model.hidden,
        cooldown: 0,
        closeCooldown: 0,
        visit: createZoneVisit(),
        deployCooldown: model.unitType === "van" ? 3 : 0,
        losTimer: 0,
        stuckTimer: 0,
        // Driving (policeRoles / policeDrive): role, blindness, path state and search progress.
        role: "",
        blindTimer: 0,
        // EMP: seconds the car stands dead.
        stunned: 0,
        clear: 0,
        clearTimer: 0,
        roadTimer: 0,
        reverseTimer: 0,
        wallTimer: 0,
        searchNode: -1,
        searchPrev: -1,
        searchStamp: -1,
        searchLeg: 0,
        laneEdge: -1,
        wpNextX: x,
        wpNextZ: z,
        wpTimer: 0,
        wpX: x,
        wpZ: z,
        wpGoalX: NaN,
        wpGoalZ: NaN,
        pitSide: 0,
        pincerSide: 1,
        prevX: x,
        prevZ: z,
        prevRot: rotation,
        skidX: Infinity,
        skidZ: Infinity,
    };
}

// One car per look and paint colour: heat-dependent looks stay right when a cop is reused.
const poolKey = (model) => `${model.id}:${model.color}`;

/**
 * Police cars are built once and reused (PERF-R4): a released cop keeps its mesh in the scene, hidden (so tier
 * changes still reach it). Shared geometry and materials are never disposed.
 */
export function createPolicePool({ scene, sharedMaterials }) {
    const free = new Map();

    function build(model) {
        // Built as the 2-draw LOD; the runtime switches near cops to full detail before the next render.
        const mesh = createCar(model, sharedMaterials, { police: true, lightbar: model.lightbar, hidden: model.hidden, lod: "low" });
        return agentFields(mesh, model, {});
    }

    /** A cop of `model` standing at the spot: a pooled one with every field and visual reset, or a new one. */
    function acquire(model, spot) {
        const agent = free.get(poolKey(model))?.pop() ?? build(model);
        const { mesh } = agent;
        // The mesh keeps the model it was built from; same look and colour as `model`.
        Object.assign(agent, agentFields(mesh, mesh.userData.model, spot));
        resetNpcCar(mesh);
        mesh.position.set(agent.x, 0.37, agent.z);
        mesh.rotation.y = agent.rotation;
        scene.add(mesh);
        // Spawned mid-step: drawn at its spawn point, not lerped from nowhere.
        savePose(agent);
        return agent;
    }

    function release(agent) {
        agent.mesh.visible = false;
        const key = poolKey(agent.mesh.userData.model);
        const list = free.get(key);
        if (!list) free.set(key, [agent]);
        else if (!list.includes(agent)) list.push(agent);
    }

    /**
     * Puts one car of every police look into the pool, with full detail, LOD and beacons built. `compile(group)`
     * gets them all at once (shader prewarm); its synchronous part must do the work that needs the group.
     * Returns what `compile` returned.
     */
    function prewarm(group, compile) {
        const built = withPrivateRandom(PREWARM_SEED, () => allPoliceModels()
            .filter((model) => !free.get(poolKey(model))?.length)
            .map((model) => {
                const agent = build(model);
                setCarLod(agent.mesh, "full");
                agent.mesh.userData.parts.reveal();
                group.add(agent.mesh);
                return agent;
            }));
        try {
            return compile(group);
        } finally {
            for (const agent of built) {
                resetNpcCar(agent.mesh);
                scene.add(agent.mesh);
                release(agent);
            }
        }
    }

    return { acquire, release, prewarm };
}
