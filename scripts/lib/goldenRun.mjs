/**
 * Golden run (Phase 6a): one seeded headless game driven through many code paths by a fixed script, so a pure
 * refactoring can be proven to behave exactly as before.
 *
 *   node scripts/lib/goldenRun.mjs <seed> [repoRoot] [--dump=<step>] [--models]
 *
 * prints {seed, steps, checkpoints: [[step, hash]], final, paths}. `repoRoot` points at another copy of the
 * sources (e.g. an untouched one of the previous commit): its runtime, src/ and test helpers are used, so both
 * must print the same. `--models` builds from the Blender model files and adds their load status. `--dump` prints the snapshot taken after that step instead (to find a difference).
 * Needs a fresh process per seed (three.js draws object UUIDs from Math.random).
 *
 * Only public runtime handles are used. Status messages are left out: their priority rules may change.
 */
import { fileURLToPath, pathToFileURL } from "node:url";
import { resolve } from "node:path";
import * as THREE from "three";

const args = process.argv.slice(2);
const dumpArg = args.find((arg) => arg.startsWith("--dump="));
const dumpStep = dumpArg ? Number(dumpArg.slice(7)) : null;
const withModels = args.includes("--models");
const [seedArg, rootArg] = args.filter((arg) => !arg.startsWith("--"));
const seed = Number(seedArg ?? 1337);
const root = rootArg ? resolve(rootArg) : fileURLToPath(new URL("../../", import.meta.url));
const load = (path) => import(pathToFileURL(resolve(root, path)).href);

const { createHeadlessRuntime, fnv1a } = await load("scripts/lib/headlessRuntime.mjs");
const game = await createHeadlessRuntime({ seed, models: withModels });
const models = withModels ? (await load("src/render/models.js")).getModels().status : undefined;
const { POIS, UPGRADES, CAR_MODELS } = await load("src/config.js");
const { LOOK_GROUPS } = await load("src/data/looks.js");
const { state, runtime, world } = game;
const entities = runtime.entities;
// The script teleports and parks among cops: the arrest is off until the run loop part at its end.
runtime.setBustEnabled?.(false);

const TOTAL_STEPS = 5400;
const CHECKPOINT = 300;

// ---- input ----------------------------------------------------------------------------------------
const pressed = new Set();
const input = {
    keys: {},
    analog: { x: 0, y: 0 },
    steer: 0,
    consume: (key) => pressed.delete(key),
    update() {},
    rumble() {},
};
let steps = 0;
let healthUp = true;
const checkpoints = [];
const paths = {};
const mark = (name) => {
    paths[name] = (paths[name] ?? 0) + 1;
};

// ---- snapshot -------------------------------------------------------------------------------------
/** menu | playing | paused | garage | results, whether the copy keeps a paused flag or a screen for it. */
function screenName() {
    if (state.screen === "gameover") return "results";
    if (state.screen === "playing" && state.paused === true) return "paused";
    return state.screen;
}

const pick = (list, keys) => list.map((item) => keys.map((key) => item[key] ?? null));

function snapshot() {
    const race = state.race;
    const { active: heliActive, ...heli } = state.helicopter;
    return {
        base: { ...game.snapshotState(), screen: screenName() },
        player: state.player,
        renderPose: state.renderPose,
        running: state.running,
        score: [state.score, state.bestScore, state.cash],
        combo: state.combo,
        contract: state.contract,
        reputation: state.reputation,
        upgrades: state.carUpgrades,
        looks: state.carLooks,
        unlocks: state.unlocks,
        run: state.run ?? null,
        cars: [state.playerModelIndex, state.unlockedCars],
        achievements: state.achievements,
        lifetime: state.lifetime,
        stats: state.stats,
        tags: state.tags,
        district: state.district.id,
        heli: [heliActive, heli],
        weather: state.weather,
        time: state.time,
        mission: state.mission,
        modifiers: state.modifiers,
        worldEvent: state.worldEvent,
        wanted: state.wanted,
        provoke: state.provoke,
        cleanEscape: state.cleanEscape,
        nearMiss: state.nearMiss,
        popups: state.popups,
        style: state.style,
        prompts: [state.actionPrompt, state.cameraShake, state.garageCooldown, state.safehouseBribeCooldown, state.roadblockCooldown, state.cameraMode],
        sirens: [state.nearestPoliceDistance, state.nearestPoliceClosing, state.wallSlide],
        race: race ? [race.timer, race.player.index, race.order.length, pick(race.racers, ["x", "z", "speed", "index", "finished"])] : null,
        police: pick(entities.police, ["x", "z", "rotation", "speed", "unitType", "state", "leaving"]),
        traffic: pick(entities.traffic, ["x", "z", "rotation", "speed"]),
        pickups: pick(entities.pickups, ["type", "x", "z", "districtId"]),
        hazards: pick(entities.hazards, ["type", "kind", "x", "z", "life", "warn"]),
        roadblocks: pick(entities.roadblocks, ["x", "z", "axis", "life", "cooldown"]),
        events: pick(entities.eventPickups, ["id", "kind", "x", "z", "life"]),
        destroyed: world.obstacles.reduce((list, obstacle, index) => (obstacle.destroyed ? [...list, index] : list), []),
        counts: runtime.entityCounts(),
        camera: game.camera.position.toArray(),
        car: [runtime.playerCar.position.toArray(), runtime.playerCar.rotation.y],
        saved: localStorage.length ? Array.from({ length: localStorage.length }, (_, i) => [localStorage.key(i), localStorage.getItem(localStorage.key(i))]) : [],
        // Catches a shifted random stream; drawn identically by every copy.
        random: Math.random(),
    };
}

const serialize = (value) => JSON.stringify(value, (key, item) => (typeof item === "number" ? Number(item.toFixed(4)) : item));

// ---- script helpers -------------------------------------------------------------------------------
function tick(count = 1, keys = null) {
    for (let i = 0; i < count; i += 1) {
        input.keys = keys ?? {
            w: true,
            " ": steps % 420 > 370,
            shift: steps % 300 > 240,
        };
        input.steer = Math.sin(steps * 0.021) * 0.55;
        game.clock.advance(1000 / 60);
        runtime.update(1 / 60, input);
        pressed.clear();
        steps += 1;
        if (healthUp && state.player.health < 50) state.player.health = 100;
        if (steps % CHECKPOINT === 0 || steps === dumpStep) {
            const snap = snapshot();
            if (steps === dumpStep) {
                process.stdout.write(serialize(snap));
                process.exit(0);
            }
            if (steps % CHECKPOINT === 0) checkpoints.push([steps, fnv1a(serialize(snap))]);
        }
    }
}

const press = (key, count = 1) => {
    pressed.add(key);
    tick(count);
};
const place = (spot, rotation = 0) => runtime.placePlayer(spot.x, spot.z, rotation);
const poi = (id) => POIS.find((entry) => entry.id === id) && world.anchors.pois.find((entry) => entry.id === id);
const push = (speed) => {
    const p = state.player;
    p.vx = Math.sin(p.rotation) * speed;
    p.vz = Math.cos(p.rotation) * speed;
    p.speed = speed;
    p.speedMag = speed;
};

// ---- script ---------------------------------------------------------------------------------------
function driving() {
    tick(60);
    press("c", 10);
    press("f3", 5);
    press("f4", 5);
    press("f4", 5);
    press("q", 60);
    press("q", 5);
    for (let i = 0; i < 6 && entities.pickups.length; i += 1) {
        place(entities.pickups[0]);
        mark("pickup");
        tick(12);
    }
    runtime.setHeat(1);
    runtime.setWeather("rain", 4);
    tick(120);
    const open = world.tags.filter((tag) => !tag.collected && !tag.roof);
    for (const tag of open.slice(0, 3)) {
        place(tag);
        mark("tag");
        tick(8);
    }
    tick(100);
}

function garage() {
    state.cash = 60000;
    place(poi("garage"));
    press("e", 3);
    if (state.screen === "garage") mark("garageOpen");
    else runtime.openGarage();
    for (const id of Object.keys(UPGRADES)) {
        runtime.buyUpgrade(id);
        runtime.buyUpgrade(id);
        tick(2);
    }
    for (let index = 1; index < Math.min(4, CAR_MODELS.length); index += 1) {
        runtime.buyOrSelectCar(index);
        tick(2);
    }
    runtime.buyOrSelectCar(CAR_MODELS.length - 1);
    for (const group of LOOK_GROUPS) {
        runtime.setLookOption(group.key, group.options[1]?.id ?? group.options[0].id);
        runtime.setLookOption(group.key, group.options.at(-1).id);
    }
    runtime.switchCar(0);
    tick(10);
    press("g", 3);
    // Repair and refuel inside the ring, number-key car swap there and refused away from it.
    healthUp = false;
    runtime.damagePlayer(45, "crash");
    place(poi("garage"));
    state.wanted.level = 0;
    state.wanted.status = "CLEAR";
    tick(240, {});
    if (state.mission.repairCount > 0) mark("repair");
    healthUp = true;
    runtime.switchCar(1);
    place(poi("fuel"));
    state.player.nitro = 2;
    tick(60, {});
    runtime.switchCar(2);
    press("g", 2);
}

function missionRuns(count) {
    let lastDone = state.stats.missions;
    for (let i = 0; i < 90 && state.stats.missions < count; i += 1) {
        const missions = runtime.missions;
        const car = missions.mover();
        const target = missions.getNavigationTarget();
        if (target) place(target);
        // A convoy is rammed at speed; everything else wants a stop (a boss that is hacked, a while).
        if (state.mission.phase === "hit" && car) {
            place({ x: car.x + 3, z: car.z });
            push(14);
        }
        pressed.add("e");
        tick(state.mission.phase === "hack" || state.mission.phase === "crack" ? 40 : 10, {});
        if (state.stats.missions !== lastDone) {
            lastDone = state.stats.missions;
            mark("turnIn");
        } else if (i % 12 === 11) missions.complete();
    }
}

function missionFailure() {
    state.cash = Math.max(state.cash, 5000);
    state.mission.timer = 0.01;
    tick(5);
    if (state.mission.failed) mark("fail");
    press("e", 30);
    if (!state.mission.failed) mark("retry");
    state.mission.timer = 0.01;
    tick(5);
    state.cash = 0;
    press("e", 5);
    tick(500);
    state.cash = 20000;
}

function police() {
    runtime.setHeat(2);
    tick(150);
    runtime.setWeather("storm", 6);
    runtime.setHeat(3);
    tick(200);
    // On the main boulevard, so there is a road ahead for the barrier.
    runtime.placePlayer(0, -120, 0);
    push(20);
    if (runtime.spawnRoadblock({ tactical: true })) mark("roadblock");
    tick(30);
    if (entities.roadblocks.length) {
        place(entities.roadblocks[0]);
        push(20);
        tick(20);
    }
    runtime.setHeat(4);
    tick(30);
    place(poi("garage"));
    push(24);
    tick(20);
    if (runtime.spawnSpikeStrip()) mark("spike");
    tick(150);
    const strip = entities.hazards.find((hazard) => hazard.kind === "spike");
    if (strip) {
        place(strip);
        tick(5);
    }
    runtime.setHeat(5);
    runtime.setWeather("fog", 6);
    for (let i = 0; i < 12 && !state.helicopter.active; i += 1) tick(100);
    if (state.helicopter.active) mark("helicopter");
    tick(200);
    // An EMP pickup right under the car.
    const emp = () => entities.pickups.push({ type: "emp", x: state.player.x, z: state.player.z, baseY: 1.35, y: 1.35, rx: 0, ry: 0, spin: 2, t: 0, districtId: state.district.id });
    emp();
    mark("emp");
    tick(60);
    runtime.setHeat(3);
    emp();
    tick(30);
}

function hideouts() {
    runtime.setHeat(3);
    emp();
    place(poi("safehouse"));
    tick(30, {});
    const heat = state.wanted.level;
    press("e", 5);
    press("e", 5);
    tick(320, {});
    if (state.wanted.level < heat) mark("safehouse");
    state.cash = 0;
    state.safehouseBribeCooldown = 0;
    press("e", 5);
    state.cash = 20000;
}

/** Riding in the wake of a traffic car, then a long handbrake slide: the two style moves the script does not hit by itself. */
function style() {
    healthUp = true;
    runtime.setHeat(0);
    for (const car of entities.traffic.slice(0, 6)) {
        for (let i = 0; i < 40; i += 1) {
            car.speed = 12;
            runtime.placePlayer(car.x - Math.sin(car.rotation) * 6, car.z - Math.cos(car.rotation) * 6, car.rotation);
            push(11);
            tick(1, {});
        }
        if (state.style.slipstream) {
            mark("slipstream");
            break;
        }
    }
    runtime.placePlayer(0, -120, 0);
    state.player.nitro = 5;
    const nitro = state.player.nitro;
    // The script's steering is too gentle to break the tail loose: the velocity is held well off the nose instead.
    for (let i = 0; i < 90; i += 1) {
        const p = state.player;
        Object.assign(p, { vx: Math.sin(p.rotation + 0.7) * 18, vz: Math.cos(p.rotation + 0.7) * 18, speed: 14, speedMag: 18 });
        tick(1, { w: true, " ": true });
    }
    if (state.player.nitro > nitro) mark("driftNitro");
}

function emp() {
    entities.pickups.push({ type: "emp", x: state.player.x, z: state.player.z, baseY: 1.35, y: 1.35, rx: 0, ry: 0, spin: 2, t: 0, districtId: state.district.id });
    tick(2);
}

function debris() {
    runtime.setHeat(1);
    for (const type of ["crate", "harborCrate", "fence", "lamp", "dumpster", "sign"]) {
        const obstacle = world.obstacles.find((entry) => entry.type === type && entry.destructible && !entry.destroyed);
        if (!obstacle) continue;
        runtime.placePlayer(obstacle.x, obstacle.z - 3, 0);
        push(28);
        tick(12);
        if (obstacle.destroyed) mark(`destroy:${type}`);
        const hazard = entities.hazards.find((entry) => entry.type === "debris" || entry.type === "fallenLamp");
        if (hazard) {
            tick(40);
            place(hazard);
            push(10);
            tick(10);
            mark("hazard");
        }
    }
}

function events() {
    for (let round = 0; round < 45; round += 1) {
        // Another district each round: its event weights decide what spawns.
        const spots = world.anchors.eventSpots;
        place(spots[(round * 97) % spots.length]);
        state.worldEvent.timer = 0;
        tick(20);
        const event = entities.eventPickups[0];
        if (!event) continue;
        mark(`event:${event.kind ?? "drop"}`);
        if (round % 7 === 5 && event.kind !== "closure") {
            event.life = 0.01;
            tick(10);
            continue;
        }
        if (event.kind === "closure") mark("closure");
        place(event);
        tick(20);
        if (event.kind === "convoy") ramConvoy(event);
        if (event.kind === "race") startRace(event);
        if (state.race?.active) driveRace(false);
    }
}

/** Three hits on an event convoy, with room between them; a convoy that survives them is let go. */
function ramConvoy(event) {
    for (let hit = 0; hit < 3 && entities.eventPickups.includes(event); hit += 1) {
        place({ x: event.x + 3, z: event.z });
        push(14);
        tick(5);
        place({ x: event.x + 20, z: event.z });
        tick(60);
    }
    if (entities.eventPickups.includes(event)) event.life = 0.01;
    else mark("convoyTaken");
    tick(5);
}

function driveRace(lose) {
    mark("race");
    tick(30);
    if (lose) {
        state.race.timer = 0.01;
        tick(10);
        return;
    }
    for (let i = 0; i < 12 && state.race?.active; i += 1) {
        const next = state.race.checkpoints[state.race.player.index];
        if (next) place(next);
        tick(10);
    }
}

/** Stops at the race marker and pays the entry fee with E (6c: races are no longer started by driving past). */
function startRace(event) {
    state.cash = Math.max(state.cash, 1000);
    place(event);
    press("e", 2);
    if (state.race?.active) mark("raceStart");
}

/** A race start of our own, whatever the event dice rolled. */
function raceEvent(lose) {
    const mesh = new THREE.Group();
    const x = state.player.x;
    const z = state.player.z;
    mesh.position.set(x, 1.4, z);
    game.scene.add(mesh);
    entities.eventPickups.push({ id: "streetRace", kind: "race", label: "Rennen", color: "#79ffb3", mesh, x, z, baseY: 1.4, life: 30, maxLife: 30, score: 0, districtId: state.district.id });
    state.worldEvent.active = true;
    startRace(entities.eventPickups[entities.eventPickups.length - 1]);
    if (state.race?.active) driveRace(lose);
}

function screens() {
    press("p", 30);
    if (screenName() === "paused") mark("pause");
    press("p", 5);
    press("escape", 30);
    press("escape", 5);
    press("p", 5);
    runtime.openGarage();
    tick(10);
    runtime.closeGarage();
    tick(10);
    runtime.setHidden(true);
    tick(10);
    runtime.setHidden(false);
    press("p", 20);
    press("g", 3);
}

function gameOver() {
    healthUp = false;
    runtime.setHeat(2);
    runtime.damagePlayer(1000, "crash");
    if (screenName() === "results") mark("gameOver");
    tick(30);
    press("e", 2);
    press("p", 2);
    press("g", 2);
    press("escape", 2);
    runtime.openGarage();
    tick(10);
    runtime.closeGarage();
    tick(10);
    press("g", 10);
    runtime.buyUpgrade("engine");
    press("g", 10);
    press("p", 5);
    healthUp = true;
    runtime.startRun();
    mark("restart");
    tick(200);
    runtime.openMenu();
    tick(30);
    runtime.startRun();
    tick(100);
}

/** Phase 6b: loot banked at the safehouse, then an arrest and a restart. */
function runLoop() {
    healthUp = true;
    runtime.startRun();
    // Parked in the safehouse ring at heat 0 with loot in the trunk.
    runtime.setHeat(0);
    state.run.loot = 800;
    place(poi("safehouse"));
    press("e", 5);
    if (state.run.banked > 0) mark("bank");
    runtime.setBustEnabled?.(true);
    runtime.setHeat(3);
    state.run.loot = 300;
    place(world.anchors.playerSpawn);
    for (let i = 0; i < 40 && state.running; i += 1) {
        // Two cops pulled right onto the standing car.
        entities.police.slice(0, 2).forEach((agent, index) => Object.assign(agent, { x: state.player.x + (index ? -2.5 : 2.5), z: state.player.z, speed: 0, leaving: false }));
        tick(10, {});
    }
    if (state.run.result === "busted") mark("bust");
    runtime.startRun();
}

driving();
garage();
missionRuns(state.stats.missions + 3);
missionFailure();
police();
hideouts();
style();
debris();
events();
raceEvent(false);
raceEvent(true);
screens();
gameOver();
missionRuns(3);
runtime.setHeat(4);
// Fill up to the fixed length, with the heat going up and down and the dice deciding the rest.
while (steps < TOTAL_STEPS) {
    if (steps % 400 === 0) runtime.setHeat((steps / 400) % 6);
    tick(Math.min(TOTAL_STEPS - steps, 100 - (steps % 100) || 100));
}
runLoop();
runtime.resetProfile();
tick(30);
const final = fnv1a(serialize(snapshot()));
process.stdout.write(JSON.stringify({ seed, steps, checkpoints, final, paths, models }));
game.dispose();
