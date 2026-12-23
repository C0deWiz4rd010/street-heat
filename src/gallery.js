import * as THREE from "three";
import { CAR_MODELS } from "./config.js";
import { CIVILIAN_TYPES, MISSION_VEHICLES, POLICE_LOOKS, RIVAL_STYLES, SHOWCASE_OVERRIDES, buildCivilian } from "./data/vehicles.js";
import { applyTuning, createCar, setCarLod, setHeadlightBeamLevel, updateCarVisuals, updateSirenMaterials } from "./vehicles.js";

/**
 * Dev-only vehicle gallery (open the game with `?gallery`). Shows every model in a grid so shapes, paints and
 * parts can be reviewed without driving around. Drag to orbit, wheel to zoom, N night, T top-down, Space spin.
 * With Blender models loaded it opens on the comparison (V switches): every shape that has a model, the box car in
 * front and the model behind it, near (upper half) and from the game camera (lower half), a page at a time
 * (PageUp/PageDown or , and .). L shows the far models, U the upgrade parts. Pane scripts use show().
 */
const GALLERY_VISUALS = { speed: 4, steer: 0 };

export function createGallery({ renderer, sharedMaterials }) {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#10151d");
    const hemi = new THREE.HemisphereLight("#cfd8ff", "#29323f", 1.3);
    const sun = new THREE.DirectionalLight("#fff7df", 3.2);
    sun.position.set(14, 24, -10);
    scene.add(hemi, sun);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshStandardMaterial({ color: "#2a2f36", roughness: 0.9 }));
    floor.rotation.x = -Math.PI / 2;
    const grid = new THREE.GridHelper(200, 100, "#3b4452", "#272d36");
    scene.add(floor, grid);

    const rows = [
        { label: "Basis", models: CAR_MODELS.map((model) => ({ model, options: {} })) },
        {
            label: "Polizei",
            models: [
                ...Object.values(POLICE_LOOKS).flat().map((look) => ({
                    model: { ...look, color: look.color ?? look.colors[0], features: [...(look.features ?? [])] },
                    options: { police: true, lightbar: look.lightbar, hidden: look.hidden },
                })),
                // The unmarked car again with its lights revealed.
                {
                    model: { ...POLICE_LOOKS.unmarked[0], name: "Zivilstreife (enttarnt)", color: POLICE_LOOKS.unmarked[0].colors[0], features: [] },
                    options: { police: true, lightbar: "grille", hidden: false },
                },
            ],
        },
        {
            label: "Teile",
            models: SHOWCASE_OVERRIDES.map((override) => ({ model: { ...CAR_MODELS[override.base], ...override.model }, options: {} })),
        },
    ];

    // Civilian traffic: every type once, dressed for Downtown (types with their own palette keep it).
    let seed = 7;
    const rng = () => {
        seed = (seed * 16807) % 2147483647;
        return seed / 2147483647;
    };
    const civilians = Object.keys(CIVILIAN_TYPES).map((typeId) => ({ model: buildCivilian(typeId, "core", rng), options: {} }));
    rows.push({ label: "Zivil", models: civilians.slice(0, 8) });
    rows.push({ label: "Zivil", models: civilians.slice(8) });

    const cars = [];
    const labels = [];
    rows.forEach((row, rowIndex) => {
        row.models.forEach(({ model, options }, index) => {
            const car = createCar(model, sharedMaterials, options);
            car.position.set((index - (row.models.length - 1) / 2) * 8, 0.38, rowIndex * 9);
            scene.add(car);
            cars.push(car);
            labels.push(`${row.label}: ${model.name}`);
        });
    });

    // Old against new: one column per model car, the box car in front (z = 0) and the model behind it.
    const compare = buildComparison(sharedMaterials);
    const compareScene = new THREE.Scene();
    compareScene.add(compare.group);

    const overlay = document.createElement("div");
    overlay.style.cssText = "position:fixed;left:12px;top:12px;z-index:200;font:12px/1.5 monospace;color:#dfe8f5;background:rgba(8,12,18,.78);padding:8px 10px;border-radius:6px;pointer-events:none";
    overlay.innerHTML = "GALERIE<br>Ziehen: drehen · Rad: Zoom<br>N Nacht · T Draufsicht · Leertaste Drehung · [ ] Reihe wechseln<br>V Vergleich alt/neu · , . Seite · L Fernmodelle · U Upgrade-Teile";
    document.body.appendChild(overlay);

    const camera = new THREE.PerspectiveCamera(48, window.innerWidth / window.innerHeight, 0.3, 400);
    // The game camera: 24 m above the road, looking down at 62 degrees.
    // Half the height of the screen, so the field of view is halved: cars come out as big as in the game.
    const gameCamera = new THREE.PerspectiveCamera(THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(28)) / 2)), 1, 0.5, 200);
    let comparing = compare.count > 0;
    const view = { yaw: 0.6, pitch: 0.55, distance: 42, targetZ: 18 };
    let spin = true;
    let night = false;
    // Depth the comparison cameras look at: between the rows, or the model row alone.
    let focusZ = COMPARE_GAP / 2;
    let dragging = false;

    function applyNight() {
        hemi.intensity = night ? 0.45 : 1.3;
        sun.intensity = night ? 0.5 : 3.2;
        scene.background.set(night ? "#05080d" : "#10151d");
        compareScene.background = scene.background;
        setHeadlightBeamLevel(night ? 1 : 0);
    }

    window.addEventListener("pointerdown", () => {
        dragging = true;
    });
    window.addEventListener("pointerup", () => {
        dragging = false;
    });
    window.addEventListener("pointermove", (event) => {
        if (!dragging) return;
        view.yaw -= event.movementX * 0.006;
        view.pitch = Math.max(0.15, Math.min(1.5, view.pitch + event.movementY * 0.006));
    });
    window.addEventListener("wheel", (event) => {
        view.distance = Math.max(8, Math.min(90, view.distance * (event.deltaY > 0 ? 1.08 : 0.92)));
    });
    window.addEventListener("keydown", (event) => {
        const key = event.key.toLowerCase();
        if (key === "n") {
            night = !night;
            applyNight();
        } else if (key === "v" && compare.count > 0) {
            comparing = !comparing;
            (comparing ? compareScene : scene).add(hemi, sun, floor, grid);
        } else if (key === "pagedown" || key === ".") {
            compare.setPage(compare.page + 1);
        } else if (key === "pageup" || key === ",") {
            compare.setPage(compare.page - 1);
        } else if (key === "l") {
            compare.toggleLod();
        } else if (key === "u") {
            compare.toggleTuning();
        } else if (key === "t") {
            view.pitch = 1.45;
        } else if (key === " ") {
            spin = !spin;
        } else if (key === "[") {
            view.targetZ -= 9;
        } else if (key === "]") {
            view.targetZ += 9;
        }
    });
    window.addEventListener("resize", () => {
        camera.aspect = window.innerWidth / window.innerHeight;
        camera.updateProjectionMatrix();
    });

    /** Upper half near (orbit and zoom apply), lower half from the game camera. */
    function renderComparison(dt) {
        const width = window.innerWidth;
        const half = Math.floor(window.innerHeight / 2);
        compare.update(dt, spin);
        updateSirenMaterials(performance.now() / 1000);
        // view.distance and view.pitch are the orbit of the grid; the comparison starts closer.
        // A long lens, so the front row does not tower over the row behind it.
        const distance = view.distance * 0.75;
        const yaw = view.yaw - 0.6;
        const pitch = Math.min(1.5, view.pitch + 0.15);
        camera.fov = 24;
        camera.position.set(Math.sin(yaw) * Math.cos(pitch) * distance, Math.sin(pitch) * distance, focusZ - Math.cos(yaw) * Math.cos(pitch) * distance);
        camera.lookAt(0, 0, focusZ);
        const tilt = THREE.MathUtils.degToRad(62);
        gameCamera.position.set(0, 24, focusZ - 24 / Math.tan(tilt));
        gameCamera.lookAt(0, 0, focusZ);
        renderer.setScissorTest(true);
        for (const [view3d, bottom] of [[camera, window.innerHeight - half], [gameCamera, 0]]) {
            view3d.aspect = width / half;
            view3d.updateProjectionMatrix();
            renderer.setViewport(0, bottom, width, half);
            renderer.setScissor(0, bottom, width, half);
            renderer.render(compareScene, view3d);
        }
        renderer.setScissorTest(false);
        renderer.setViewport(0, 0, width, window.innerHeight);
    }

    if (comparing) compareScene.add(hemi, sun, floor, grid);
    applyNight();

    function render(dt) {
        if (comparing) return renderComparison(dt);
        camera.aspect = window.innerWidth / window.innerHeight;
        camera.fov = 48;
        camera.updateProjectionMatrix();
        if (spin) for (const car of cars) car.rotation.y += dt * 0.5;
        for (const car of cars) updateCarVisuals(car, dt, GALLERY_VISUALS);
        updateSirenMaterials(performance.now() / 1000);
        camera.position.set(
            Math.sin(view.yaw) * Math.cos(view.pitch) * view.distance,
            Math.sin(view.pitch) * view.distance,
            view.targetZ + Math.cos(view.yaw) * Math.cos(view.pitch) * view.distance
        );
        camera.lookAt(0, 0, view.targetZ);
        renderer.render(scene, camera);
    }

    /** Comparison view as given, for scripted screenshots: page, turn of the cars (rad), far models, upgrades. */
    function show({ page = compare.page, angle = null, lod = false, tuned = false, distance = view.distance, pitch = view.pitch, dark = night, steer = 0, onlyNew = false } = {}) {
        GALLERY_VISUALS.steer = steer;
        focusZ = onlyNew ? COMPARE_GAP : COMPARE_GAP / 2;
        compare.setPage(page);
        compare.setLod(lod);
        compare.setTuning(tuned);
        compare.showOld(!onlyNew);
        if (angle !== null) {
            spin = false;
            compare.turnTo(angle);
        }
        view.distance = distance;
        view.pitch = pitch;
        night = dark;
        applyNight();
        return { page: compare.page, pages: compare.pages, names: compare.names() };
    }

    return { render, labels, show };
}

const COMPARE_GAP = 6;
const COMPARE_SPACING = 3.9;
const COMPARE_PER_PAGE = 5;

/** [name, model, createCar options] of every shape the game drives, then every police look and special vehicle. */
function compareList() {
    let seed = 11;
    const rng = () => {
        seed = (seed * 16807) % 2147483647;
        return seed / 2147483647;
    };
    const police = Object.values(POLICE_LOOKS).flat().flatMap((look) => {
        const model = { ...look, color: look.color ?? look.colors[0], features: [...(look.features ?? [])] };
        const options = { police: true, lightbar: look.lightbar, hidden: look.hidden };
        const entry = [look.name, model, options];
        return look.hidden ? [entry, [`${look.name} an`, model, { ...options, hidden: false }]] : [entry];
    });
    const civilians = Object.keys(CIVILIAN_TYPES).map((typeId) => {
        const model = buildCivilian(typeId, "core", rng);
        return [model.name, model, {}];
    });
    return [
        ...CAR_MODELS.map((model) => [model.name, model, { player: true }]),
        ...civilians,
        ...police,
        ...Object.values(MISSION_VEHICLES).map((model) => [model.name, model, {}]),
        ...RIVAL_STYLES.map((style, index) => [style.name, { ...CAR_MODELS[index], ...style, trim: "#14181e" }, {}]),
        ...SHOWCASE_OVERRIDES.map(({ base, model }) => [model.name, { ...CAR_MODELS[base], ...model }, {}]),
    ];
}

/** A text label that faces every camera. */
function labelSprite(text) {
    const canvas = document.createElement("canvas");
    canvas.width = 384;
    canvas.height = 64;
    const context = canvas.getContext("2d");
    context.font = "600 34px monospace";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillStyle = "#e8f0ff";
    context.fillText(text, 192, 32);
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas), depthTest: false }));
    sprite.scale.set(3.6, 0.6, 1);
    return sprite;
}

/** Old and new side by side for every car that comes from a model, a page at a time; `count` 0 without the files. */
function buildComparison(sharedMaterials) {
    const group = new THREE.Group();
    const list = compareList().filter(([, model, options]) => createCar(model, sharedMaterials, options).userData.parts.models);
    const pages = Math.ceil(list.length / COMPARE_PER_PAGE);
    let cars = [];
    let page = 0;
    let lod = false;
    let tuned = false;
    let angle = 0.5;

    function dress() {
        for (const { car, player } of cars) {
            if (!player) setCarLod(car, lod ? "low" : "full");
            else applyTuning(car, tuned ? { engine: 3, grip: 1, nitro: 1, armor: 2 } : {}, tuned);
        }
    }

    function build() {
        group.clear();
        cars = [];
        const columns = list.slice(page * COMPARE_PER_PAGE, (page + 1) * COMPARE_PER_PAGE);
        columns.forEach(([name, model, options], index) => {
            const x = ((columns.length - 1) / 2 - index) * COMPARE_SPACING;
            for (const models of [false, true]) {
                const car = createCar(model, sharedMaterials, { ...options, models });
                car.position.set(x, 0.38, models ? COMPARE_GAP : 0);
                car.rotation.y = angle;
                const label = labelSprite(`${name} ${models ? "neu" : "alt"}`);
                label.position.set(x, 0.2, models ? COMPARE_GAP + 2.9 : -2.9);
                group.add(car, label);
                cars.push({ car, player: Boolean(options.player) });
            }
        });
        dress();
    }

    if (list.length) build();
    return {
        group,
        count: list.length,
        pages,
        get page() {
            return page;
        },
        names: () => list.slice(page * COMPARE_PER_PAGE, (page + 1) * COMPARE_PER_PAGE).map(([name]) => name),
        setPage(next) {
            const wanted = ((next % pages) + pages) % pages;
            if (wanted === page) return;
            page = wanted;
            build();
        },
        showOld(on) {
            for (const node of group.children) if (node.position.z <= 0) node.visible = on;
        },
        turnTo(next) {
            angle = next;
            for (const { car } of cars) car.rotation.y = angle;
        },
        update(dt, spin) {
            for (const { car } of cars) {
                if (spin) car.rotation.y += dt * 0.5;
                updateCarVisuals(car, dt, GALLERY_VISUALS);
            }
        },
        setLod(on) {
            lod = on;
            dress();
        },
        toggleLod() {
            this.setLod(!lod);
        },
        setTuning(on) {
            tuned = on;
            dress();
        },
        toggleTuning() {
            this.setTuning(!tuned);
        },
    };
}
