import * as THREE from "three";
import { mulberry32, withRandomSource } from "./core/rng.js";
import { applyLook, applyTuning, createCar, replaceCarModel } from "./vehicles.js";

// Idle turning redraws the car at this rate; drag, stick and arrow keys redraw at once.
const IDLE_STEP = 1 / 20;
const IDLE_DELAY = 1.5;
const IDLE_SPEED = 0.5;
const STICK_SPEED = 2.4;
const STAGE_COLOR = "#0b0e16";
// Object uuids come from their own stream, so building the preview car never shifts the seeded game stream.
const UUID_SEED = 0x6a7a;

const BLIT_VERTEX = /* glsl */ `
    varying vec2 vUv;
    void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
    }
`;
const BLIT_FRAGMENT = /* glsl */ `
    uniform sampler2D uMap;
    varying vec2 vUv;
    void main() {
        gl_FragColor = texture2D(uMap, vUv);
        #include <colorspace_fragment>
    }
`;

/**
 * Garage turntable (GPU-R11, PERF-R14). The car lives in its own layer, a render target that is redrawn only
 * when the model, the look, the angle or the size changes. composite() copies that layer with a scissor into the
 * main canvas, at the place of `element`, after every world frame: no readback and no second canvas.
 * The car has its own copies of the shared materials, so the world's programs never see the preview lights (GPU-M3).
 */
export function createGaragePreview(options) {
    const uuids = mulberry32(UUID_SEED);
    const privately = (build) => withRandomSource(uuids, build);
    return privately(() => buildPreview(options, privately));
}

function buildPreview({ renderer, element, sharedMaterials }, privately) {

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(32, 1.6, 0.1, 80);
    scene.add(new THREE.HemisphereLight("#9fb6e8", "#1a1d28", 1.1));
    const key = new THREE.DirectionalLight("#fff3dc", 2.4);
    key.position.set(5, 8, 6);
    scene.add(key);
    const rimA = new THREE.PointLight("#2ff3ff", 70, 18, 1.6);
    rimA.position.set(-5, 2.5, -4);
    scene.add(rimA);
    const rimB = new THREE.PointLight("#ff3fa4", 60, 18, 1.6);
    rimB.position.set(5, 2, -5);
    scene.add(rimB);

    const stage = new THREE.Group();
    scene.add(stage);
    const floor = new THREE.Mesh(
        new THREE.RingGeometry(2.6, 3.0, 48).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(0.2, 1.4, 2) })
    );
    floor.position.y = 0.02;
    scene.add(floor);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(3, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: "#10141c", roughness: 0.6, metalness: 0.4 }));
    scene.add(disc);

    const blitMaterial = new THREE.ShaderMaterial({
        uniforms: { uMap: { value: null } },
        vertexShader: BLIT_VERTEX,
        fragmentShader: BLIT_FRAGMENT,
        depthTest: false,
        depthWrite: false,
    });
    const blitScene = new THREE.Scene();
    const blitQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), blitMaterial);
    blitQuad.frustumCulled = false;
    blitScene.add(blitQuad);
    const blitCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    /** Shared material -> the preview's own copy. */
    const clones = new Map();
    const shared = new Set(Object.values(sharedMaterials));
    let car = null;
    let target = null;
    let yaw = 0.6;
    let idle = 0;
    let idleStep = 0;
    let dragging = false;
    let lastX = 0;
    let dirty = true;
    let drawn = false;
    let lookRef = null;
    const rect = { x: 0, y: 0, width: 0, height: 0 };
    const clearColor = new THREE.Color();
    const stats = { renders: 0, composites: 0 };

    const turn = (angle) => {
        yaw += angle;
        idle = 0;
        dirty = true;
    };
    element.addEventListener("pointerdown", (event) => {
        dragging = true;
        lastX = event.clientX;
        element.setPointerCapture?.(event.pointerId);
    });
    element.addEventListener("pointermove", (event) => {
        if (!dragging) return;
        turn((event.clientX - lastX) * 0.012);
        lastX = event.clientX;
    });
    const release = () => {
        dragging = false;
    };
    element.addEventListener("pointerup", release);
    element.addEventListener("pointercancel", release);
    element.addEventListener("keydown", (event) => {
        if (event.key === "ArrowLeft") turn(-0.18);
        else if (event.key === "ArrowRight") turn(0.18);
        else return;
        event.preventDefault();
    });

    function cloneOf(material) {
        if (material.userData.previewClone || !(material.userData.shared || shared.has(material))) return material;
        let clone = clones.get(material);
        if (!clone) {
            clone = material.clone();
            // "shared": the car builder's dispose passes leave it alone; dispose() below frees it.
            clone.userData = { shared: true, previewClone: true };
            clones.set(material, clone);
        }
        return clone;
    }

    /** Swaps every shared material on the preview car for the preview's copy. */
    function isolate() {
        car.traverse((node) => {
            if (!node.material) return;
            node.material = Array.isArray(node.material) ? node.material.map(cloneOf) : cloneOf(node.material);
        });
    }

    /** Frames the bare car: the upgrade parts (the underglow hangs below the wheels) must not move it. */
    function frameCar() {
        const tune = car.userData.parts.tune;
        const holder = tune?.parent;
        tune?.removeFromParent();
        car.rotation.y = 0;
        car.position.y = 0;
        const box = new THREE.Box3().setFromObject(car);
        car.position.y = -box.min.y;
        const size = box.getSize(new THREE.Vector3());
        // A narrow box needs more distance, so the length of the car still fits.
        // Never closer than the turntable ring (radius 3) needs to be seen whole.
        const reach = Math.max((Math.max(size.x, size.z) * 1.05 + 1.5) * 1.4, 9.2) * Math.max(1, 1.3 / camera.aspect);
        camera.position.set(0, reach * 0.42 + size.y, reach * 0.9);
        camera.lookAt(0, size.y * 0.2, 0);
        holder?.add(tune);
    }

    function setCar(model, look) {
        const changedModel = !car || car.userData.model !== model;
        if (!changedModel && lookRef === look) return;
        lookRef = look;
        privately(() => {
            if (!car) {
                car = createCar(model, sharedMaterials, { player: true, headlightSpot: false });
                stage.add(car);
            } else if (changedModel) {
                replaceCarModel(car, model, sharedMaterials);
            }
            // The NPC headlight decal would inflate the bounding box and is meaningless here.
            car.userData.parts.beam?.removeFromParent();
            applyLook(car, look);
            isolate();
        });
        if (changedModel) frameCar();
        dirty = true;
    }

    /** The bought upgrade parts, as the car carries them in the game (applyTuning is a no-op if unchanged). */
    function setTuning(upgrades, neon) {
        const before = car.userData.parts.tune;
        privately(() => applyTuning(car, upgrades, neon));
        if (car.userData.parts.tune !== before) dirty = true;
    }

    /** The element's box in CSS pixels, and the layer sized to it in device pixels. */
    function measure() {
        const box = element.getBoundingClientRect();
        rect.x = box.left;
        rect.y = window.innerHeight - box.bottom;
        rect.width = box.width;
        rect.height = box.height;
        if (box.width < 2 || box.height < 2) return false;
        const ratio = renderer.getPixelRatio();
        const width = Math.max(1, Math.round(box.width * ratio));
        const height = Math.max(1, Math.round(box.height * ratio));
        if (!target) {
            target = privately(() => new THREE.WebGLRenderTarget(width, height, { samples: 4 }));
            target.texture.colorSpace = THREE.SRGBColorSpace;
            dirty = true;
        } else if (target.width !== width || target.height !== height) {
            target.setSize(width, height);
            dirty = true;
        } else {
            return true;
        }
        camera.aspect = box.width / box.height;
        camera.updateProjectionMatrix();
        if (car) frameCar();
        drawn = false;
        return true;
    }

    function renderLayer() {
        car.rotation.y = yaw;
        const previous = renderer.getRenderTarget();
        renderer.getClearColor(clearColor);
        const clearAlpha = renderer.getClearAlpha();
        renderer.setRenderTarget(target);
        renderer.setClearColor(STAGE_COLOR, 1);
        renderer.clear();
        renderer.render(scene, camera);
        renderer.setRenderTarget(previous);
        renderer.setClearColor(clearColor, clearAlpha);
        blitMaterial.uniforms.uMap.value = target.texture;
        dirty = false;
        drawn = true;
        stats.renders += 1;
    }

    /**
     * Called every frame while the garage is open: follows the selected model and look and redraws the layer if
     * something changed. `spin` (-1..1) is the right stick; `still` (reduced motion) stops the idle turning;
     * `upgrades` and `neon` are the player's upgrade levels and underglow unlock.
     */
    function update(dt, model, look, { spin = 0, still = false, upgrades = null, neon = false } = {}) {
        setCar(model, look);
        if (upgrades) setTuning(upgrades, neon);
        if (spin) turn(spin * dt * STICK_SPEED);
        else idle += dt;
        if (!still && !dragging && idle > IDLE_DELAY) {
            idleStep += dt;
            if (idleStep >= IDLE_STEP - 1e-6) {
                yaw += idleStep * IDLE_SPEED;
                idleStep = 0;
                dirty = true;
            }
        } else idleStep = 0;
        if (measure() && dirty) renderLayer();
    }

    /** Copies the layer into the main canvas; call after the world has been drawn into it. */
    function composite() {
        if (!drawn) return;
        const autoClear = renderer.autoClear;
        renderer.autoClear = false;
        renderer.setRenderTarget(null);
        renderer.setScissorTest(true);
        renderer.setScissor(rect.x, rect.y, rect.width, rect.height);
        renderer.setViewport(rect.x, rect.y, rect.width, rect.height);
        renderer.render(blitScene, blitCamera);
        renderer.setScissorTest(false);
        renderer.setViewport(0, 0, window.innerWidth, window.innerHeight);
        renderer.autoClear = autoClear;
        stats.composites += 1;
    }

    /** Compiles the preview's programs before the garage is first shown. */
    function prewarm(model, look) {
        try {
            setCar(model, look);
            const probe = privately(() => new THREE.WebGLRenderTarget(4, 4, { samples: 4 }));
            probe.texture.colorSpace = THREE.SRGBColorSpace;
            const previous = renderer.getRenderTarget();
            // The programs depend on the colour space of the target they draw into.
            renderer.setRenderTarget(probe);
            const layer = renderer.compileAsync(scene, camera);
            renderer.setRenderTarget(null);
            const blit = renderer.compileAsync(blitScene, blitCamera);
            renderer.setRenderTarget(previous);
            return Promise.all([layer, blit])
                .then(() => true, (error) => {
                    console.warn("[garage] shader compile failed", error);
                    return false;
                })
                .finally(() => probe.dispose());
        } catch (error) {
            console.warn("[garage] prewarm failed", error);
            return Promise.resolve(false);
        }
    }

    /** Garage closed: the layer's memory goes, the car and its programs stay for the next visit. */
    function releaseLayer() {
        if (!target) return;
        target.dispose();
        target = null;
        drawn = false;
        dragging = false;
        blitMaterial.uniforms.uMap.value = null;
    }

    function dispose() {
        releaseLayer();
        for (const clone of clones.values()) clone.dispose();
        clones.clear();
        car?.traverse((node) => {
            if (node.geometry && !node.geometry.userData.shared) node.geometry.dispose();
            if (node.material && !Array.isArray(node.material) && !node.material.userData.shared) node.material.dispose();
        });
        car?.removeFromParent();
        car = null;
        lookRef = null;
        for (const mesh of [floor, disc, blitQuad]) {
            mesh.geometry.dispose();
            mesh.material.dispose();
        }
    }

    return {
        update,
        composite,
        prewarm,
        release: releaseLayer,
        dispose,
        stats,
        /** The preview car (tests, dev hook). */
        get car() {
            return car;
        },
    };
}
