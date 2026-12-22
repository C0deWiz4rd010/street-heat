import * as THREE from "three";
import { CASH_REWARDS, DISTRICTS, REPUTATION_GAINS, TAGS_PER_DISTRICT, districtById } from "../config.js";
import { skipRandom, withPrivateRandom } from "../core/rng.js";

// Until Phase 4a every tag was its own mesh (40 meshes, 4 materials, 1 geometry: 45 three.js uuids of 4
// Math.random draws each). The batches are built on a private stream and the game stream skips those draws,
// so a seeded run keeps its scenario (like PICKUP_LEGACY_DRAWS in game/pickups.js).
const TAG_LEGACY_DRAWS = 180;
const TAG_MESH_SEED = 0x7a65;
const TAG_SIZE = Object.freeze({ width: 2.4, depth: 1.5 });

// Scratch for the instance matrices. No Object3D: it would draw a uuid from Math.random at import time.
const tagMatrix = new THREE.Matrix4();
const tagPosition = new THREE.Vector3();
const tagQuaternion = new THREE.Quaternion();
const tagScale = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

/**
 * Graffiti tags: 10 per district, picked up by driving close. Collected ids live in state.tags (saved).
 * Drawn as one InstancedMesh per district (GPU-R1: 4 draws instead of 40 meshes); a tag record keeps a handle
 * {mesh, index}. A collected tag scales its instance to 0, the roof bob writes the instance's y.
 */
export function createTagSystem({ state, scene, world, addCash, addReputation, addScore, refreshProgress, notify, spawnParticle, spawnPopup }) {
    // ---- Graffiti tags: 10 per district, picked up by driving close. -------------------------------
    // The spots and their generator-stable ids (`${district}-${n}`) come from the city anchors (world/anchors.js).
    const tagDefs = world.anchors.tagSpots;
    const { batches, materials: tagMaterialList } = withPrivateRandom(TAG_MESH_SEED, () => createTagBatches(scene, tagDefs));
    skipRandom(TAG_LEGACY_DRAWS);
    const tags = tagDefs.map((def, index) => {
        const batch = batches[def.districtId];
        const handle = { mesh: batch.mesh, index: batch.next };
        batch.next += 1;
        const tag = { ...def, ry: (index * 1.7) % Math.PI, handle, collected: state.tags.includes(def.id) };
        writeTag(tag, def.y, !tag.collected);
        return tag;
    });
    for (const district of Object.keys(batches)) finishBatch(batches[district].mesh);
    world.tags = tags;

    /** Shows or hides a tag's instance (a collected tag is scaled to 0). */
    function setTagVisible(tag, visible) {
        writeTag(tag, tag.y, visible);
        tag.handle.mesh.instanceMatrix.needsUpdate = true;
    }

    /** Every tag uncollected and visible again (profile reset). */
    function resetTags() {
        for (let i = 0; i < tags.length; i += 1) {
            tags[i].collected = false;
            setTagVisible(tags[i], true);
        }
    }

    function update(dt) {
        const now = performance.now();
        const pulse = 0.7 + 0.3 * Math.sin(now / 280);
        // Indexed loops: for-of allocates an iterator result per element until the optimizing tier runs (PERF-2).
        for (let i = 0; i < tagMaterialList.length; i += 1) tagMaterialList[i].opacity = 0.55 + 0.4 * pulse;
        const playerX = state.player.x;
        const playerZ = state.player.z;
        for (let i = 0; i < tags.length; i += 1) {
            const tag = tags[i];
            if (tag.collected) continue;
            if (tag.roof) {
                // Only the instance's y changes: one float in the batch, no matrix rebuild.
                tag.handle.mesh.instanceMatrix.array[tag.handle.index * 16 + 13] = tag.y + Math.sin(now / 500 + tag.x) * 0.12;
                tag.handle.mesh.instanceMatrix.needsUpdate = true;
            }
            // Inline distance: a call per tag and step would box its double arguments (PERF-2).
            const dx = playerX - tag.x;
            const dz = playerZ - tag.z;
            if (dx * dx + dz * dz > 4.2 * 4.2) continue;
            tag.collected = true;
            setTagVisible(tag, false);
            state.tags.push(tag.id);
            state.stats.tagsRun += 1;
            state.stats.tagsByDistrict[tag.districtId] = (state.stats.tagsByDistrict[tag.districtId] ?? 0) + 1;
            const district = districtById(tag.districtId);
            const owned = tags.filter((entry) => entry.districtId === tag.districtId && entry.collected).length;
            addScore(150, false, "other");
            // Secured: a tag counts once and is saved at once, so its reward must not be lost with the loot.
            const cash = addCash(CASH_REWARDS.tag, { secured: true });
            addReputation(tag.districtId, REPUTATION_GAINS.tag);
            spawnParticle(tag.x, tag.z, district?.color ?? "#ffffff", 14);
            notify(`Graffiti-Tag ${owned}/${TAGS_PER_DISTRICT} in ${district?.name}. +$${cash}`, { priority: "flavor", duration: 1.8, key: "tag" });
            if (owned === TAGS_PER_DISTRICT) {
                addCash(CASH_REWARDS.tagSet, { secured: true });
                addReputation(tag.districtId, REPUTATION_GAINS.tagSet);
                spawnPopup(`${district?.name.toUpperCase()} KOMPLETT`, "bounty");
                notify(`Alle Tags in ${district?.name} gesprüht! Bonus +$${CASH_REWARDS.tagSet}.`, { duration: 3.5, key: "tag" });
            }
            refreshProgress();
        }
    }

    return { tags, update, setTagVisible, resetTags, batches: Object.values(batches).map((batch) => batch.mesh) };
}

/** One InstancedMesh per district (shared plane geometry, the district's material), sized to its tags. */
function createTagBatches(scene, tagDefs) {
    const geometry = new THREE.PlaneGeometry(TAG_SIZE.width, TAG_SIZE.depth).rotateX(-Math.PI / 2);
    const batches = {};
    const materials = [];
    for (const district of DISTRICTS) {
        const count = tagDefs.filter((def) => def.districtId === district.id).length;
        if (count === 0) continue;
        const material = new THREE.MeshBasicMaterial({ color: new THREE.Color(district.color).multiplyScalar(2.2), side: THREE.DoubleSide, transparent: true, opacity: 0.9 });
        material.name = `tags:${district.id}`;
        const mesh = new THREE.InstancedMesh(geometry, material, count);
        mesh.name = `tags:${district.id}`;
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.matrixAutoUpdate = false;
        mesh.updateMatrix();
        scene.add(mesh);
        batches[district.id] = { mesh, next: 0 };
        materials.push(material);
    }
    return { batches, materials };
}

/** Writes a tag's instance: at (x, y, z) turned by its yaw, or scaled to 0 when hidden. */
function writeTag(tag, y, visible) {
    tagQuaternion.setFromAxisAngle(UP, tag.ry);
    tagScale.setScalar(visible ? 1 : 0);
    tagMatrix.compose(tagPosition.set(tag.x, y, tag.z), tagQuaternion, tagScale);
    tag.handle.mesh.setMatrixAt(tag.handle.index, tagMatrix);
}

/** Culling per district batch: the sphere covers every tag (a roof tag bobs 0.12 m, well inside it). */
function finishBatch(mesh) {
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    mesh.boundingSphere.radius += 0.5;
    mesh.frustumCulled = true;
}
