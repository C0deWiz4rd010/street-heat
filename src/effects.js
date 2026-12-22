import * as THREE from "three";
import { PARTICLE_CAPACITY_MAX } from "./render/quality.js";
import { HEIGHTS, surfaceHeightAt } from "./world/heights.js";
import { mulberry32 } from "./core/rng.js";

// Effects (PERF-R11, GPU-R12): debris, sparks, smoke and rain live in struct-of-arrays pools that are allocated
// once at the largest tier size; a tier only caps how many slots are used. Dead particles are swap-removed,
// a full pool overwrites a slot through a ring index instead of growing. Skid marks sit in fixed ring slots
// and only the slots that change are uploaded (addUpdateRange).

const EFFECTS_SEED = 0xeffec7;
const SKID_LIFE = 16;
const SKID_FADE = 4;
const SKID_SPACING = 1.4;
// Marks, debris and sparks follow the surface they land on (world/heights.js): a skid's centre sits this far
// above the surface top, so it clears every overlay (+0.02) on road, block and sidewalk (GPU-M5).
const SKID_LIFT = 0.03;
const DEBRIS_HALF = 0.07;
const SPARK_LIFT = 0.02;
// The highest surface top (the sidewalk): a particle above it plus its lift cannot touch the ground, so the
// per-particle surface lookup only runs for particles that are falling low (it returns a fresh double per call).
const SURFACE_MAX = HEIGHTS.sidewalk;

const dummy = new THREE.Object3D();
const NO_OPTIONS = Object.freeze({});

export function markShared(...resources) {
    for (const resource of resources) {
        if (resource) resource.userData.shared = true;
    }
}

// Frees GPU memory of a removed object; resources flagged via markShared stay alive.
export function disposeObject(object) {
    object.traverse((node) => {
        if (node.geometry && !node.geometry.userData.shared) node.geometry.dispose();
        const materials = Array.isArray(node.material) ? node.material : node.material ? [node.material] : [];
        for (const material of materials) {
            if (!material.userData.shared) material.dispose();
        }
    });
}

const colorCache = new Map();

/** A THREE.Color for a colour value, parsed once per distinct string/number (no parse per spawn). */
export function cachedColor(value) {
    if (value?.isColor) return value;
    let color = colorCache.get(value);
    if (!color) {
        color = new THREE.Color(value);
        colorCache.set(value, color);
    }
    return color;
}

/**
 * Struct-of-arrays particle pool: one Float32Array per field, `count` live particles in slots 0..count-1.
 * spawn() returns a free slot; when `limit` is reached it overwrites a live slot picked by a ring index, so
 * the pool never grows. kill(i) swap-removes (the last particle moves into slot i).
 */
export function createParticlePool(fields, capacity) {
    const data = {};
    const columns = [];
    for (const field of fields) {
        data[field] = new Float32Array(capacity);
        columns.push(data[field]);
    }
    const pool = {
        capacity,
        limit: capacity,
        count: 0,
        ring: 0,
        data,
        spawn() {
            if (pool.limit <= 0) return -1;
            if (pool.count < pool.limit) {
                pool.count += 1;
                return pool.count - 1;
            }
            pool.ring = (pool.ring + 1) % pool.count;
            return pool.ring;
        },
        kill(index) {
            pool.count -= 1;
            const last = pool.count;
            if (index === last) return;
            for (let k = 0; k < columns.length; k += 1) columns[k][index] = columns[k][last];
        },
        setLimit(limit) {
            pool.limit = Math.max(0, Math.min(capacity, Math.floor(limit)));
            if (pool.count > pool.limit) pool.count = pool.limit;
            if (pool.ring >= Math.max(1, pool.count)) pool.ring = 0;
        },
        clear() {
            pool.count = 0;
            pool.ring = 0;
        },
    };
    return pool;
}

function createPuffTexture() {
    const canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = 64;
    const context = canvas.getContext("2d");
    const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32);
    gradient.addColorStop(0, "rgba(255,255,255,1)");
    gradient.addColorStop(0.4, "rgba(255,255,255,0.45)");
    gradient.addColorStop(1, "rgba(255,255,255,0)");
    context.fillStyle = gradient;
    context.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(canvas);
}

function createInstanced(scene, geometry, material, capacity) {
    const mesh = new THREE.InstancedMesh(geometry, material, capacity);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.count = 0;
    scene.add(mesh);
    return mesh;
}

const SMOKE_VERTEX = /* glsl */ `
    attribute vec3 aColor;
    attribute float aOpacity;
    varying vec2 vUv;
    varying vec3 vColor;
    varying float vOpacity;
    #include <fog_pars_vertex>
    void main() {
        vUv = uv;
        vColor = aColor;
        vOpacity = aOpacity;
        // Billboard: the instance matrix carries only position and size; the quad faces the camera in view space.
        vec3 center = instanceMatrix[3].xyz;
        float size = length(instanceMatrix[0].xyz);
        vec4 mvPosition = modelViewMatrix * vec4(center, 1.0);
        mvPosition.xy += position.xy * size;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
    }
`;

const SMOKE_FRAGMENT = /* glsl */ `
    uniform sampler2D map;
    varying vec2 vUv;
    varying vec3 vColor;
    varying float vOpacity;
    #include <fog_pars_fragment>
    void main() {
        gl_FragColor = vec4(vColor, vOpacity * texture2D(map, vUv).a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
    }
`;

function createSmokeMaterial(texture, additive) {
    return new THREE.ShaderMaterial({
        name: additive ? "StreetHeatSmokeAdd" : "StreetHeatSmoke",
        uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { map: { value: null } }]),
        vertexShader: SMOKE_VERTEX,
        fragmentShader: SMOKE_FRAGMENT,
        transparent: true,
        depthWrite: false,
        fog: true,
        blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
}

/** Smoke: 2 instanced billboard meshes (normal and additive) instead of one sprite and material per puff (GPU-R12). */
function createSmokeLayer(scene, texture, additive, capacity) {
    const geometry = new THREE.PlaneGeometry(1, 1);
    const colors = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3).setUsage(THREE.DynamicDrawUsage);
    const opacity = new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute("aColor", colors);
    geometry.setAttribute("aOpacity", opacity);
    const material = createSmokeMaterial(texture, additive);
    material.uniforms.map.value = texture;
    const mesh = createInstanced(scene, geometry, material, capacity);
    mesh.instanceMatrix.array.fill(0);
    mesh.renderOrder = additive ? 6 : 5;
    mesh.name = additive ? "smoke:add" : "smoke";
    return { mesh, colors, opacity, count: 0 };
}

function finishSmokeLayer(layer) {
    layer.mesh.count = layer.count;
    if (layer.count === 0) return;
    layer.mesh.instanceMatrix.needsUpdate = true;
    layer.colors.needsUpdate = true;
    layer.opacity.needsUpdate = true;
}

/**
 * All particle effects of a run. `configure(q)` applies a tier's capacities (QUALITY_LEVELS[*].particles and
 * .skids); call it every frame, it only acts when the tier object changes.
 */
export function createEffects(scene, capacity = PARTICLE_CAPACITY_MAX) {
    // Particles draw from their own stream, not Math.random: how many a burst spawns depends on the tier
    // (particleScale, pool sizes), and the game's seeded stream must be the same on every tier (?bench).
    const random = mulberry32(EFFECTS_SEED);
    // Skid marks: fixed ring slots, one draw call. A slot's matrix is written when the mark is laid and again
    // only while it fades; dead slots are scaled to zero.
    const skidGeometry = new THREE.BoxGeometry(1, 0.018, 2.1);
    const skidMaterial = new THREE.MeshBasicMaterial({ color: "#040506", transparent: true, opacity: 0.48 });
    const skidMesh = createInstanced(scene, skidGeometry, skidMaterial, capacity.skids);
    const skidMatrix = skidMesh.instanceMatrix;
    skidMatrix.array.fill(0);
    const skidBirth = new Float32Array(capacity.skids);
    const skidWidth = new Float32Array(capacity.skids);
    const skidX = new Float32Array(capacity.skids);
    const skidZ = new Float32Array(capacity.skids);
    const skidRot = new Float32Array(capacity.skids);
    const skidY = new Float32Array(capacity.skids);
    const skidRange = { start: 0, count: 0 };
    const lastSkid = { skidX: Infinity, skidZ: Infinity };
    let skidLimit = capacity.skids;
    let skidHead = 0;
    let skidTail = 0;
    let skidLive = 0;
    let skidUsed = 0;
    let skidClock = 0;
    let dirtyLo = Infinity;
    let dirtyHi = -1;

    // Debris: one instanced mesh, per-instance colour, fade by shrinking.
    const debris = createParticlePool(["x", "y", "z", "vx", "vy", "vz", "life", "age", "rx", "ry", "spinX", "spinY", "r", "g", "b"], capacity.debris);
    const debrisMesh = createInstanced(scene, new THREE.BoxGeometry(0.14, 0.14, 0.14), new THREE.MeshBasicMaterial({ color: "#ffffff" }), capacity.debris);
    debrisMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity.debris * 3), 3).setUsage(THREE.DynamicDrawUsage);

    // Smoke / glow puffs: soft radial billboards in two instanced layers (normal, additive).
    const puffTexture = createPuffTexture();
    const smoke = createParticlePool(["x", "y", "z", "vx", "vy", "vz", "life", "age", "size", "alpha", "grow", "r", "g", "b", "additive"], capacity.smoke);
    const smokeLayers = { normal: createSmokeLayer(scene, puffTexture, false, capacity.smoke), additive: createSmokeLayer(scene, puffTexture, true, capacity.smoke) };

    // Sparks: additive points with per-vertex colour, gravity and a floor bounce.
    const sparks = createParticlePool(["x", "y", "z", "vx", "vy", "vz", "age", "life", "hot"], capacity.sparks);
    const sparkPositions = new Float32Array(capacity.sparks * 3);
    const sparkColors = new Float32Array(capacity.sparks * 3);
    const sparkGeometry = new THREE.BufferGeometry();
    sparkGeometry.setAttribute("position", new THREE.BufferAttribute(sparkPositions, 3).setUsage(THREE.DynamicDrawUsage));
    sparkGeometry.setAttribute("color", new THREE.BufferAttribute(sparkColors, 3).setUsage(THREE.DynamicDrawUsage));
    const sparkMaterial = new THREE.PointsMaterial({
        size: 0.32,
        vertexColors: true,
        map: puffTexture,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
    });
    const sparkPoints = new THREE.Points(sparkGeometry, sparkMaterial);
    sparkPoints.frustumCulled = false;
    sparkGeometry.setDrawRange(0, 0);
    scene.add(sparkPoints);

    // Rain: one instanced mesh; instance matrices are identity plus a translation.
    const rain = createParticlePool(["x", "y", "z", "life"], capacity.rain);
    const rainMesh = createInstanced(scene, new THREE.BoxGeometry(0.035, 1.1, 0.035), new THREE.MeshBasicMaterial({ color: "#8fd8ff", transparent: true, opacity: 0.45 }), capacity.rain);

    let configured = null;

    /** Applies a tier's pool capacities (no-op for the same tier object). */
    function configure(q) {
        if (!q || q === configured) return;
        configured = q;
        const limits = q.particles ?? capacity;
        debris.setLimit(limits.debris ?? capacity.debris);
        sparks.setLimit(limits.sparks ?? capacity.sparks);
        smoke.setLimit(limits.smoke ?? capacity.smoke);
        rain.setLimit(limits.rain ?? capacity.rain);
        const nextSkids = Math.max(2, Math.min(capacity.skids, q.skids?.capacity ?? capacity.skids));
        if (nextSkids !== skidLimit) {
            skidLimit = nextSkids;
            clearSkids();
        }
    }

    function markSkidDirty(slot) {
        if (slot < dirtyLo) dirtyLo = slot;
        if (slot > dirtyHi) dirtyHi = slot;
    }

    function writeSkid(slot, scaleX) {
        const c = Math.cos(skidRot[slot]);
        const s = Math.sin(skidRot[slot]);
        const e = skidMatrix.array;
        const o = slot * 16;
        e[o] = c * scaleX;
        e[o + 1] = 0;
        e[o + 2] = -s * scaleX;
        e[o + 3] = 0;
        e[o + 4] = 0;
        e[o + 5] = 1;
        e[o + 6] = 0;
        e[o + 7] = 0;
        e[o + 8] = s;
        e[o + 9] = 0;
        e[o + 10] = c;
        e[o + 11] = 0;
        e[o + 12] = skidX[slot];
        e[o + 13] = skidY[slot];
        e[o + 14] = skidZ[slot];
        e[o + 15] = 1;
        markSkidDirty(slot);
    }

    function hideSkid(slot) {
        skidMatrix.array.fill(0, slot * 16, slot * 16 + 16);
        markSkidDirty(slot);
    }

    function layMark(x, z, rotation, width) {
        const slot = skidHead;
        if (skidLive === skidLimit) {
            // Full ring: the oldest mark is overwritten.
            skidTail = (skidTail + 1) % skidLimit;
            skidLive -= 1;
        }
        skidX[slot] = x;
        skidZ[slot] = z;
        skidRot[slot] = rotation;
        skidY[slot] = surfaceHeightAt(x, z) + SKID_LIFT;
        skidWidth[slot] = width;
        skidBirth[slot] = skidClock;
        writeSkid(slot, width);
        skidHead = (skidHead + 1) % skidLimit;
        skidLive += 1;
        skidUsed = Math.max(skidUsed, slot + 1);
    }

    /**
     * Two tracks (left and right wheel) behind (x, z). `emitter` (the player state, a cop, a traffic car) keeps
     * its own spacing in emitter.skidX/skidZ, so several cars can draw marks at once.
     */
    function addSkid(x, z, rotation, halfTrack, width, emitter = lastSkid) {
        const dx = x - (emitter.skidX ?? Infinity);
        const dz = z - (emitter.skidZ ?? Infinity);
        if (dx * dx + dz * dz < SKID_SPACING * SKID_SPACING) return;
        emitter.skidX = x;
        emitter.skidZ = z;
        const sideX = Math.cos(rotation);
        const sideZ = -Math.sin(rotation);
        layMark(x - sideX * halfTrack, z - sideZ * halfTrack, rotation, width);
        layMark(x + sideX * halfTrack, z + sideZ * halfTrack, rotation, width);
    }

    /** Ages the marks: only the oldest ones (inside their last SKID_FADE seconds) are rewritten or hidden. */
    function updateSkids(dt) {
        skidClock += dt;
        let slot = skidTail;
        let remaining = skidLive;
        while (remaining > 0) {
            const age = skidClock - skidBirth[slot];
            if (age < SKID_LIFE - SKID_FADE) break;
            const fade = (SKID_LIFE - age) / SKID_FADE;
            if (fade <= 0) {
                hideSkid(slot);
                skidTail = (skidTail + 1) % skidLimit;
                skidLive -= 1;
            } else {
                writeSkid(slot, skidWidth[slot] * fade);
            }
            slot = (slot + 1) % skidLimit;
            remaining -= 1;
        }
        flushSkids();
        skidMesh.count = skidUsed;
    }

    /** Uploads only the dirty slot range; a range not yet uploaded (frame skipped) is widened, never lost. */
    function flushSkids() {
        if (dirtyHi < 0) return;
        const start = dirtyLo * 16;
        const end = (dirtyHi + 1) * 16;
        const ranges = skidMatrix.updateRanges;
        if (ranges.length === 0) {
            skidRange.start = start;
            skidRange.count = end - start;
            ranges.push(skidRange);
        } else {
            const from = Math.min(skidRange.start, start);
            skidRange.count = Math.max(skidRange.start + skidRange.count, end) - from;
            skidRange.start = from;
        }
        skidMatrix.needsUpdate = true;
        dirtyLo = Infinity;
        dirtyHi = -1;
    }

    function clearSkids() {
        skidMatrix.array.fill(0);
        skidMatrix.clearUpdateRanges();
        skidMatrix.needsUpdate = true;
        skidHead = 0;
        skidTail = 0;
        skidLive = 0;
        skidUsed = 0;
        dirtyLo = Infinity;
        dirtyHi = -1;
        lastSkid.skidX = Infinity;
        lastSkid.skidZ = Infinity;
        skidMesh.count = 0;
    }

    function spawnDebris(x, z, color, count) {
        const tint = cachedColor(color);
        const d = debris.data;
        for (let n = 0; n < count; n += 1) {
            const i = debris.spawn();
            if (i < 0) return;
            d.x[i] = x;
            d.y[i] = 0.8 + random() * 0.8;
            d.z[i] = z;
            d.vx[i] = (random() - 0.5) * 10;
            d.vy[i] = 3 + random() * 7;
            d.vz[i] = (random() - 0.5) * 10;
            d.life[i] = 0.8 + random() * 0.9;
            d.age[i] = 0;
            d.rx[i] = random() * 6;
            d.ry[i] = random() * 6;
            d.spinX[i] = (random() - 0.5) * 14;
            d.spinY[i] = (random() - 0.5) * 14;
            d.r[i] = tint.r;
            d.g[i] = tint.g;
            d.b[i] = tint.b;
        }
    }

    /** Options (pass a constant object): color, additive, alpha, size, grow, life, rise, y, vx, vz. */
    function spawnSmoke(x, z, options = NO_OPTIONS) {
        const i = smoke.spawn();
        if (i < 0) return;
        const s = smoke.data;
        const tint = cachedColor(options.color ?? "#c8cdd6");
        s.vx[i] = (random() - 0.5) * 1.4 + (options.vx ?? 0);
        s.vy[i] = (options.rise ?? 0.8) + random() * 0.7;
        s.vz[i] = (random() - 0.5) * 1.4 + (options.vz ?? 0);
        s.life[i] = (options.life ?? 0.7) + random() * 0.5;
        s.age[i] = 0;
        s.size[i] = (options.size ?? 1.5) * (0.7 + random() * 0.6);
        s.alpha[i] = options.alpha ?? 0.3;
        s.grow[i] = options.grow ?? 1.8;
        s.r[i] = tint.r;
        s.g[i] = tint.g;
        s.b[i] = tint.b;
        s.additive[i] = options.additive ? 1 : 0;
        s.x[i] = x;
        s.y[i] = options.y ?? 0.3;
        s.z[i] = z;
    }

    function spawnSparks(x, z, count, y = 0.5) {
        const s = sparks.data;
        for (let n = 0; n < count; n += 1) {
            const i = sparks.spawn();
            if (i < 0) return;
            const angle = random() * Math.PI * 2;
            const speed = 3 + random() * 8;
            s.x[i] = x;
            s.y[i] = y + random() * 0.5;
            s.z[i] = z;
            s.vx[i] = Math.cos(angle) * speed;
            s.vy[i] = 2 + random() * 5;
            s.vz[i] = Math.sin(angle) * speed;
            s.age[i] = 0;
            s.life[i] = 0.35 + random() * 0.45;
            s.hot[i] = random();
        }
    }

    function updateDebris(dt) {
        const d = debris.data;
        let i = 0;
        while (i < debris.count) {
            d.age[i] += dt;
            if (d.age[i] >= d.life[i]) {
                debris.kill(i);
                continue;
            }
            d.vy[i] -= 14 * dt;
            d.x[i] += d.vx[i] * dt;
            d.y[i] += d.vy[i] * dt;
            d.z[i] += d.vz[i] * dt;
            if (d.vy[i] < 0 && d.y[i] < SURFACE_MAX + DEBRIS_HALF && d.y[i] < surfaceHeightAt(d.x[i], d.z[i]) + DEBRIS_HALF) {
                d.y[i] = surfaceHeightAt(d.x[i], d.z[i]) + DEBRIS_HALF;
                d.vy[i] *= -0.45;
                d.vx[i] *= 0.7;
                d.vz[i] *= 0.7;
                d.spinX[i] *= 0.5;
                d.spinY[i] *= 0.5;
            }
            d.rx[i] += d.spinX[i] * dt;
            d.ry[i] += d.spinY[i] * dt;
            const scale = Math.min(1, (1 - d.age[i] / d.life[i]) * 3);
            dummy.position.set(d.x[i], d.y[i], d.z[i]);
            dummy.rotation.set(d.rx[i], d.ry[i], 0);
            dummy.scale.setScalar(scale);
            dummy.updateMatrix();
            debrisMesh.setMatrixAt(i, dummy.matrix);
            debrisMesh.instanceColor.setXYZ(i, d.r[i], d.g[i], d.b[i]);
            i += 1;
        }
        debrisMesh.count = debris.count;
        if (debris.count > 0) {
            debrisMesh.instanceMatrix.needsUpdate = true;
            debrisMesh.instanceColor.needsUpdate = true;
        }
    }

    function updateSmoke(dt) {
        const s = smoke.data;
        const normal = smokeLayers.normal;
        const additive = smokeLayers.additive;
        normal.count = 0;
        additive.count = 0;
        let i = 0;
        while (i < smoke.count) {
            s.age[i] += dt;
            if (s.age[i] >= s.life[i]) {
                smoke.kill(i);
                continue;
            }
            const t = s.age[i] / s.life[i];
            s.vx[i] *= 0.96;
            s.vz[i] *= 0.96;
            s.x[i] += s.vx[i] * dt;
            s.y[i] += s.vy[i] * dt;
            s.z[i] += s.vz[i] * dt;
            // Written here, not through a helper: no double crosses a call per puff (no garbage).
            const layer = s.additive[i] > 0 ? additive : normal;
            const n = layer.count;
            layer.count = n + 1;
            const size = s.size[i] * (1 + t * s.grow[i]);
            const e = layer.mesh.instanceMatrix.array;
            const o = n * 16;
            e[o] = size;
            e[o + 5] = size;
            e[o + 10] = size;
            e[o + 12] = s.x[i];
            e[o + 13] = s.y[i];
            e[o + 14] = s.z[i];
            e[o + 15] = 1;
            layer.colors.array[n * 3] = s.r[i];
            layer.colors.array[n * 3 + 1] = s.g[i];
            layer.colors.array[n * 3 + 2] = s.b[i];
            layer.opacity.array[n] = s.alpha[i] * (1 - t);
            i += 1;
        }
        finishSmokeLayer(normal);
        finishSmokeLayer(additive);
    }

    function updateSparks(dt) {
        const s = sparks.data;
        let i = 0;
        while (i < sparks.count) {
            s.age[i] += dt;
            if (s.age[i] >= s.life[i]) {
                sparks.kill(i);
                continue;
            }
            s.vy[i] -= 16 * dt;
            s.x[i] += s.vx[i] * dt;
            s.y[i] += s.vy[i] * dt;
            s.z[i] += s.vz[i] * dt;
            if (s.vy[i] < 0 && s.y[i] < SURFACE_MAX + SPARK_LIFT && s.y[i] < surfaceHeightAt(s.x[i], s.z[i]) + SPARK_LIFT) {
                s.y[i] = surfaceHeightAt(s.x[i], s.z[i]) + SPARK_LIFT;
                s.vy[i] *= -0.4;
            }
            const fade = 1 - s.age[i] / s.life[i];
            const o = i * 3;
            sparkPositions[o] = s.x[i];
            sparkPositions[o + 1] = s.y[i];
            sparkPositions[o + 2] = s.z[i];
            // HDR-ish colours so the bloom pass catches them: white-hot fading to orange.
            sparkColors[o] = 2.6 * fade + 0.4;
            sparkColors[o + 1] = (0.9 + s.hot[i] * 1.4) * fade;
            sparkColors[o + 2] = s.hot[i] * 0.5 * fade * fade;
            i += 1;
        }
        sparkGeometry.setDrawRange(0, sparks.count);
        if (sparks.count > 0) {
            sparkGeometry.attributes.position.needsUpdate = true;
            sparkGeometry.attributes.color.needsUpdate = true;
        }
    }

    function updateParticles(dt) {
        updateDebris(dt);
        updateSmoke(dt);
        updateSparks(dt);
    }

    function spawnRain(x, z) {
        // A full rain pool drops the new drop (older drops are still falling) instead of recycling one.
        if (rain.count >= rain.limit) return;
        const i = rain.spawn();
        rain.data.x[i] = x;
        rain.data.y[i] = 12 + random() * 12;
        rain.data.z[i] = z;
        rain.data.life[i] = 0.55 + random() * 0.35;
    }

    function updateRain(dt) {
        const r = rain.data;
        const e = rainMesh.instanceMatrix.array;
        let i = 0;
        while (i < rain.count) {
            r.life[i] -= dt;
            r.y[i] -= dt * 24;
            if (r.life[i] <= 0 || r.y[i] <= 0.35) {
                rain.kill(i);
                continue;
            }
            // Identity rotation and scale were written once; only the translation changes.
            e[i * 16 + 12] = r.x[i];
            e[i * 16 + 13] = r.y[i];
            e[i * 16 + 14] = r.z[i];
            i += 1;
        }
        rainMesh.count = rain.count;
        if (rain.count > 0) rainMesh.instanceMatrix.needsUpdate = true;
    }

    function clear() {
        clearSkids();
        debris.clear();
        debrisMesh.count = 0;
        rain.clear();
        rainMesh.count = 0;
        sparks.clear();
        sparkGeometry.setDrawRange(0, 0);
        smoke.clear();
        smokeLayers.normal.mesh.count = 0;
        smokeLayers.additive.mesh.count = 0;
    }

    return {
        configure,
        addSkid,
        updateSkids,
        spawnDebris,
        spawnSmoke,
        spawnSparks,
        updateParticles,
        spawnRain,
        updateRain,
        clear,
        /** The effects' own random stream, for tier-scaled visual randomness elsewhere (rain bursts). */
        random,
        /** The pools (tests, F3): debris, sparks, smoke, rain. */
        pools: { debris, sparks, smoke, rain },
        meshes: { skids: skidMesh, debris: debrisMesh, smoke: smokeLayers.normal.mesh, smokeAdditive: smokeLayers.additive.mesh, sparks: sparkPoints, rain: rainMesh },
        get rainCount() {
            return rain.count;
        },
        get skidCount() {
            return skidLive;
        },
        get skidLimit() {
            return skidLimit;
        },
    };
}
