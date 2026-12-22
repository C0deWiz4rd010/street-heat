import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { CONFIG } from "../config.js";
import { markShared } from "../effects.js";
import { mulberry32, random, skipRandom, withPrivateRandom, withRandomSource } from "../core/rng.js";
import { applySpeedFactor } from "../physics/vehicle.js";
import { createMaterial } from "../vehicles.js";
import { nearestStreet } from "../world/spatial.js";
import { roadSurfaceAt } from "../world/heights.js";
import { clamp, distanceSq } from "../util/math.js";
import { travelDirection } from "./queries.js";

// A roadblock at least this far (m) may stand in view.
const ROADBLOCK_MIN_DISTANCE = 55;
// Roadblocks (HAZ-1): searched from here on along the travel direction, off screen if possible.
const ROADBLOCK_OFFSCREEN_DISTANCE = 30;
const ROADBLOCK_SEARCH_MAX = 140;
const ROADBLOCK_SEARCH_STEP = 6;
const ROADBLOCK_VIEW_RADIUS = 4;
// Off the road's middle by this much, so one side stays passable.
const ROADBLOCK_SIDE_OFFSET = 1.6;
// Hit box of a barrier: half depth (along the road) and half span (across), both widened by the car.
const ROADBLOCK_HALF_DEPTH = 1;
const ROADBLOCK_HALF_SPAN = 4.7;
const ROADBLOCK_BUILD_SECONDS = 0.6;
const ROADBLOCK_MIN_SCALE = 0.05;
// Roadblock meshes kept for reuse (PERF-R13); more than this many at once get their own and leave the scene.
const ROADBLOCK_POOL = 4;
const ROADBLOCK_PREWARM_SEED = 0x7c0c;
const ROADBLOCK_MESH_SEED = 0x7c0d;
// Math.random draws (three's uuids) of the former eight-mesh block, and of its shared parts on the first build.
const ROADBLOCK_LEGACY_DRAWS = 52;
const ROADBLOCK_LEGACY_PART_DRAWS = 24;

/** Roadblocks: fair placement ahead of the player, the pooled barrier meshes and the hits on them. */
export function createRoadblocks(ctx) {
    const { scene, camera, renderer, state, audio, post, view, systems, notify } = ctx;
    const { roadblocks } = ctx.entities;
    const freeRoadblocks = [];
    let roadblockParts = null;
    const meshRandom = mulberry32(ROADBLOCK_MESH_SEED);

    // How far ahead of the player a police van's barrier stands (m).
    const VAN_BLOCK_AHEAD = 30;
    const VAN_LINE_REACH = 7;

    function updateRoadblocks(dt) {
        state.roadblockCooldown = Math.max(0, state.roadblockCooldown - dt);

        for (let index = roadblocks.length - 1; index >= 0; index -= 1) {
            const block = roadblocks[index];
            block.life -= dt;
            block.cooldown = Math.max(0, block.cooldown - dt);
            block.mesh.position.y = 0.12 + Math.sin(block.life * 5) * 0.015;
            // Builds up instead of popping in (HAZ-1).
            if (block.age < ROADBLOCK_BUILD_SECONDS) {
                block.age += dt;
                block.mesh.scale.y = Math.max(ROADBLOCK_MIN_SCALE, Math.min(1, block.age / ROADBLOCK_BUILD_SECONDS));
            }

            if (block.cooldown <= 0 && touchesRoadblock(block)) {
                block.cooldown = 1.4;
                systems.player.damage(6 + Math.abs(state.player.speed) * 0.38, "hazard");
                applySpeedFactor(state.player, 0.32);
                state.cameraShake = Math.max(state.cameraShake, 0.55);
                state.stats.roadblocks += 1;
                systems.feedback.crashFx(0.8, { x: block.x, z: block.z });
                systems.feedback.spawnParticle(block.x, block.z, "#ff9c45", 26);
                notify("Straßensperre getroffen. Raus aus der Linie.", { duration: 1.8, key: "roadblock" });
            }

            if (block.life <= 0 || (state.wanted.level < 2 && !block.bossOwned)) {
                systems.meshes.removeMesh(block.mesh);
                roadblocks.splice(index, 1);
            }
        }

        if (
            !state.spawnsFrozen &&
            state.wanted.level >= CONFIG.police.roadblockLevel &&
            roadblocks.length < CONFIG.police.roadblockMax &&
            state.roadblockCooldown <= 0
        ) {
            const placed = state.wanted.level >= 4 && random() < 0.45 ? systems.hazards.spawnSpikeStrip() : spawnRoadblock({ tactical: true });
            // Without a fair spot it tries again shortly.
            state.roadblockCooldown = placed ? Math.max(3.5, CONFIG.police.roadblockCooldown - state.wanted.level * 0.55) : 1;
        }
    }

    /** Returns whether a block was set; there is none when no spot is fair right now (HAZ-1). */
    function spawnRoadblock(options = {}) {
        // A van's barrier counts against the same limit as dispatch blocks.
        if (options.sourceAgent && roadblocks.length >= CONFIG.police.roadblockMax) return false;
        const target = getRoadblockPlacementTarget(options);
        if (!target) return false;
        const axis = target.axis;
        const x = clamp(target.x, -CONFIG.map.size / 2, CONFIG.map.size / 2);
        const z = clamp(target.z, -CONFIG.map.size / 2, CONFIG.map.size / 2);

        const mesh = createRoadblockMesh(axis);
        mesh.position.set(x, 0.12, z);
        mesh.scale.y = ROADBLOCK_MIN_SCALE;
        scene.add(mesh);
        roadblocks.push({
            mesh,
            x,
            z,
            axis,
            age: 0,
            radius: 3.9,
            life: 16 + state.wanted.level * 2,
            cooldown: 0,
            tactical: Boolean(options.tactical),
        });
        audio?.warning("roadblock");
        notify(options.sourceAgent?.unitType === "van" ? "Police Van: Sperre auf deiner Linie." : "Straßensperre voraus.", { duration: 1.7, key: "roadblock" });
        return true;
    }

    function getRoadblockPlacementTarget(options = {}) {
        if (options.sourceAgent) {
            // A van's barrier goes on the player's line, ahead of him (POL-5); it builds up while the van sets it.
            const player = state.player;
            const speed = Math.hypot(player.vx, player.vz);
            const dirX = speed > 0.5 ? player.vx / speed : Math.sin(player.rotation);
            const dirZ = speed > 0.5 ? player.vz / speed : Math.cos(player.rotation);
            const axis = Math.abs(dirX) > Math.abs(dirZ) ? "x" : "z";
            const spot = blockSpot(player.x + dirX * VAN_BLOCK_AHEAD, player.z + dirZ * VAN_BLOCK_AHEAD, axis);
            // No road there, or only one far beside his line (off road, driving diagonally): no barrier.
            if (!spot || Math.abs((spot.x - player.x) * dirZ - (spot.z - player.z) * dirX) > VAN_LINE_REACH) return null;
            return spot;
        }
        view.invalidate();
        const missionTarget = systems.missions.getNavigationTarget();
        if (options.tactical && missionTarget && random() < 0.45) {
            const axis = Math.abs(state.player.x - missionTarget.x) > Math.abs(state.player.z - missionTarget.z) ? "x" : "z";
            const spot = blockSpot(missionTarget.x, missionTarget.z, axis);
            if (spot && isFairBlockSpot(spot, ROADBLOCK_OFFSCREEN_DISTANCE)) return spot;
        }
        const dir = travelDirection(state);
        const axis = Math.abs(dir.x) > Math.abs(dir.z) ? "x" : "z";
        const jitter = random() * ROADBLOCK_SEARCH_STEP;
        // First choice: off screen; else anywhere far enough away.
        for (let pass = 0; pass < 2; pass += 1) {
            for (let d = ROADBLOCK_OFFSCREEN_DISTANCE + jitter; d <= ROADBLOCK_SEARCH_MAX; d += ROADBLOCK_SEARCH_STEP) {
                const spot = blockSpot(state.player.x + dir.x * d, state.player.z + dir.z * d, axis);
                if (!spot) continue;
                if (pass === 0 ? isFairBlockSpot(spot, ROADBLOCK_OFFSCREEN_DISTANCE) && !view.sees(spot.x, spot.z, ROADBLOCK_VIEW_RADIUS)
                    : isFairBlockSpot(spot, ROADBLOCK_MIN_DISTANCE)) return spot;
            }
        }
        return null;
    }

    /**
     * The block's spot on the road line nearest to (x, z): off the middle to one side, so one side of the road
     * stays open. Null when there is no road there.
     */
    function blockSpot(x, z, axis) {
        const side = random() < 0.5 ? -ROADBLOCK_SIDE_OFFSET : ROADBLOCK_SIDE_OFFSET;
        const spotX = axis === "x" ? x : nearestStreet(x) + side;
        const spotZ = axis === "x" ? nearestStreet(z) + side : z;
        const half = CONFIG.map.size / 2;
        if (Math.abs(spotX) > half || Math.abs(spotZ) > half || !roadSurfaceAt(spotX, spotZ)) return null;
        return { x: spotX, z: spotZ, axis };
    }

    /** At least `distance` m from the player, and far enough or out of the frustum (HAZ-1). */
    function isFairBlockSpot(spot, distance) {
        const d2 = distanceSq(state.player.x, state.player.z, spot.x, spot.z);
        if (d2 < distance * distance) return false;
        return d2 >= ROADBLOCK_MIN_DISTANCE * ROADBLOCK_MIN_DISTANCE || !view.sees(spot.x, spot.z, ROADBLOCK_VIEW_RADIUS);
    }

    /** Whether the player touches the barrier: a box for dispatch blocks, the circle for boss blockers. */
    function touchesRoadblock(block) {
        const player = state.player;
        const radius = player.radius ?? CONFIG.player.radius;
        if (!block.axis) return distanceSq(player.x, player.z, block.x, block.z) < (block.radius + radius) ** 2;
        const along = block.axis === "x" ? player.x - block.x : player.z - block.z;
        const across = block.axis === "x" ? player.z - block.z : player.x - block.x;
        return Math.abs(along) < ROADBLOCK_HALF_DEPTH + radius && Math.abs(across) < ROADBLOCK_HALF_SPAN;
    }

    /** A roadblock mesh turned for the road axis: pooled, else new (geometry and materials are shared). */
    function createRoadblockMesh(axis) {
        const group = freeRoadblocks.pop() ?? buildRoadblockMesh();
        group.visible = true;
        // A pooled mesh may have been released while still building up.
        group.scale.y = 1;
        group.rotation.y = axis === "x" ? Math.PI / 2 : 0;
        return group;
    }

    /** Hides a roadblock mesh and keeps it (in the scene, so tier changes reach it) for the next one. */
    function releaseRoadblockMesh(mesh) {
        if (freeRoadblocks.includes(mesh)) return;
        mesh.visible = false;
        if (freeRoadblocks.length < ROADBLOCK_POOL) freeRoadblocks.push(mesh);
        else scene.remove(mesh);
    }

    /** Barrier and cones are one mesh, the stripes a second: two draws per roadblock. */
    function createRoadblockParts() {
        const cone = new THREE.ConeGeometry(0.36, 0.9, 12);
        const box = new THREE.BoxGeometry(6.2, 0.54, 0.48);
        const stripe = new THREE.BoxGeometry(0.74, 0.6, 0.5);
        const bodyParts = [box.clone().translate(0, 0.34, 0)];
        for (const x of [-3.6, 3.6]) {
            for (const z of [-0.95, 0.95]) bodyParts.push(cone.clone().translate(x, 0.46, z));
        }
        const stripeParts = [-2.2, 0, 2.2].map((x) => stripe.clone().translate(x, 0.38, 0.02));
        const parts = {
            barrierMat: createMaterial("#f47d3f", { roughness: 0.42, metalness: 0.18, emissive: "#8a2f13", emissiveIntensity: 0.1 }),
            stripeMat: createMaterial("#f7fbff", { roughness: 0.28, metalness: 0.16 }),
            body: mergeGeometries(bodyParts, false),
            stripes: mergeGeometries(stripeParts, false),
        };
        for (const geometry of [cone, box, stripe, ...bodyParts, ...stripeParts]) geometry.dispose();
        markShared(...Object.values(parts));
        return parts;
    }

    /** Uuids come from a private stream, while the seeded game stream advances as it did before the merge. */
    function buildRoadblockMesh() {
        skipRandom(ROADBLOCK_LEGACY_DRAWS + (roadblockParts ? 0 : ROADBLOCK_LEGACY_PART_DRAWS));
        return withRandomSource(meshRandom, createRoadblockGroup);
    }

    function createRoadblockGroup() {
        roadblockParts ??= createRoadblockParts();
        const group = new THREE.Group();
        group.userData.roadblock = true;
        const body = new THREE.Mesh(roadblockParts.body, roadblockParts.barrierMat);
        const stripes = new THREE.Mesh(roadblockParts.stripes, roadblockParts.stripeMat);
        for (const mesh of [body, stripes]) {
            systems.meshes.tierCaster(mesh);
            group.add(mesh);
        }
        return group;
    }

    /**
     * Builds every police look and the roadblocks into their pools and compiles their shaders (PERF-R4, PERF-R13),
     * for the render target the post pipeline draws the scene into. Resolves when done; never rejects, so a
     * failed or missing compileAsync cannot block the start.
     */
    function prewarm() {
        try {
            // Built on a private stream like the police cars: object uuids must not shift the seeded game stream.
            const { group, blocks } = withPrivateRandom(ROADBLOCK_PREWARM_SEED, () => {
                const root = new THREE.Group();
                const built = Array.from({ length: ROADBLOCK_POOL - freeRoadblocks.length }, () => buildRoadblockMesh());
                for (const block of built) root.add(block);
                return { group: root, blocks: built };
            });
            const compiled = systems.police.prewarm(group, (cars) => {
                const previous = renderer.getRenderTarget?.() ?? null;
                renderer.setRenderTarget?.(post.getSceneTarget?.() ?? null);
                try {
                    // Phase 8: also everything already in the scene (still hidden trails and target column,
                    // holograms, splats) and the wet-road reflection of the high tier.
                    return Promise.all([
                        renderer.compileAsync?.(cars, camera, scene),
                        renderer.compileAsync?.(scene, camera),
                        post.getReflection?.()?.prewarm(),
                    ]);
                } finally {
                    renderer.setRenderTarget?.(previous);
                }
            });
            for (const block of blocks) {
                scene.add(block);
                releaseRoadblockMesh(block);
            }
            return Promise.resolve(compiled).then(() => true, (error) => {
                console.warn("[prewarm] shader compile failed", error);
                return false;
            });
        } catch (error) {
            console.warn("[prewarm] failed", error);
            return Promise.resolve(false);
        }
    }

    return { updateRoadblocks, spawnRoadblock, createRoadblockMesh, releaseRoadblockMesh, prewarm };
}
