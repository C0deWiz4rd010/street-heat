import * as THREE from "three";
import { HELI_LIGHT_RADIUS, activateHelicopter, resetHelicopter, stepHelicopter } from "../ai/helicopter.js";
import { skipRandom, withPrivateRandom } from "../core/rng.js";
import { createMaterial } from "../vehicles.js";
import { clamp } from "../util/math.js";

const HELI_HEIGHT = 17;
const HELI_MESH_SEED = 0x4e11;
// The helicopter's former built-in cone (geometry, material, mesh: three uuids) drew this many random numbers.
const HELI_LEGACY_DRAWS = 12;
const HELI_DISC_HEIGHT = 0.3;
// A ground sighting this far (m) from the helicopter's own moves a lost helicopter's search there.
const HELI_RELOCATE_DISTANCE = 8;

/** The police helicopter of heat 5: its meshes, searchlight detection and the pressure it builds up. */
export function createHelicopter(ctx) {
    const { scene, state, systems, notify } = ctx;
    const { police } = ctx.entities;
    const helicopter = createHelicopterMesh();
    // On a private random stream (object uuids draw from Math.random), so seeded runs stay the measured ones.
    const heliLight = withPrivateRandom(HELI_MESH_SEED, createHeliLight);
    scene.add(helicopter);
    scene.add(heliLight);
    helicopter.visible = false;
    heliLight.visible = false;

    function reset() {
        resetHelicopter(state.helicopter);
        helicopter.visible = false;
        heliLight.visible = false;
    }

    /** HELI-1: the light circle detects, the ground units hear of it, a long enough sweep over the car hurts. */
    function updateHelicopter(dt) {
        const heli = state.helicopter;
        const shouldBeActive = state.wanted.level >= 5 && state.running;
        helicopter.visible = shouldBeActive;
        heliLight.visible = shouldBeActive;
        if (!shouldBeActive) {
            if (heli.active) resetHelicopter(heli);
            return;
        }
        const player = state.player;
        if (!heli.active) activateHelicopter(heli, player);
        if (heli.mode === "lost") hearGroundUnits(heli);
        stepHelicopter(heli, dt, player, systems.cover.isInEscapeCover(player.x, player.z));
        helicopter.position.set(heli.x, HELI_HEIGHT, heli.z);
        helicopter.rotation.y = heli.heading;
        helicopter.userData.rotor.rotation.y += dt * 18;
        heliLight.userData.aim(heli);
        if (heli.detected) systems.police.report(player);

        // Permanent night (Phase 3): phase is always "night", so the night value always applies (a balance change vs. the old day/night mean; Phase 6b retunes it).
        const searchlightPressure = state.time.phase === "night" ? 0.4 : 0.28;
        heli.pressure = clamp(heli.pressure + (heli.detected ? dt * searchlightPressure * systems.cover.getHeliCoverFactor() : -dt * 0.22), 0, 1);
        heli.cooldown = Math.max(0, heli.cooldown - dt);
        if (heli.pressure >= 1 && heli.cooldown <= 0) {
            heli.cooldown = 3.4;
            heli.pressure = 0.38;
            systems.player.damage(9, "air");
            state.cameraShake = Math.max(state.cameraShake, 0.25);
            systems.feedback.spawnParticle(player.x, player.z, "#f7fbff", 18);
            notify("Helikopter-Suchlicht: Deckung suchen oder EMP sammeln.", { duration: 1.8, key: "helicopter" });
        }
    }

    /** A lost helicopter flies to where the ground units see the player now (HELI-1). */
    function hearGroundUnits(heli) {
        const seen = state.wanted.lastSeen;
        const movedX = seen.x - heli.seenX;
        const movedZ = seen.z - heli.seenZ;
        if (movedX * movedX + movedZ * movedZ < HELI_RELOCATE_DISTANCE * HELI_RELOCATE_DISTANCE) return;
        for (let i = 0; i < police.length; i += 1) {
            if (police[i].state !== "chase" || police[i].leaving) continue;
            heli.seenX = seen.x;
            heli.seenZ = seen.z;
            // The search circle starts over at the new sighting.
            heli.lostTime = 0;
            return;
        }
    }

    function createHelicopterMesh() {
        const group = new THREE.Group();
        const bodyMat = createMaterial("#10151c", { roughness: 0.38, metalness: 0.38 });
        const glassMat = createMaterial("#8fd8ff", { roughness: 0.12, metalness: 0.48, emissive: "#285a78", emissiveIntensity: 0.32 });

        const body = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.7, 4.2), bodyMat);
        body.castShadow = true;
        group.add(body);

        const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.52, 1.3), glassMat);
        cabin.position.z = 1.2;
        cabin.position.y = 0.18;
        group.add(cabin);

        const tail = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.26, 3.4), bodyMat);
        tail.position.z = -3.2;
        tail.castShadow = true;
        group.add(tail);

        skipRandom(HELI_LEGACY_DRAWS);

        const rotor = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.08, 0.34), createMaterial("#f7fbff", { roughness: 0.3, metalness: 0.44 }));
        rotor.position.y = 0.62;
        group.add(rotor);
        group.userData.rotor = rotor;

        group.scale.setScalar(1.15);
        return group;
    }

    /**
     * The searchlight as its own object: a beam from the helicopter to a disc on the ground that covers exactly the
     * detecting circle (ai/helicopter.js). userData.aim(heli) places it.
     */
    function createHeliLight() {
        const group = new THREE.Group();
        const material = (opacity) => new THREE.MeshBasicMaterial({ color: "#dff1ff", transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide });
        // Unit cone: apex at +0.5, base of radius 1 at -0.5.
        const beam = new THREE.Mesh(new THREE.ConeGeometry(1, 1, 28, 1, true), material(0.09));
        const disc = new THREE.Mesh(new THREE.CircleGeometry(1, 40), material(0.16));
        disc.rotation.x = -Math.PI / 2;
        disc.scale.setScalar(HELI_LIGHT_RADIUS);
        group.add(beam, disc);
        const up = new THREE.Vector3(0, 1, 0);
        const axis = new THREE.Vector3();
        group.userData.disc = disc;
        group.userData.aim = (heli) => {
            disc.position.set(heli.lightX, HELI_DISC_HEIGHT, heli.lightZ);
            axis.set(heli.x - heli.lightX, HELI_HEIGHT - HELI_DISC_HEIGHT, heli.z - heli.lightZ);
            const length = axis.length();
            beam.quaternion.setFromUnitVectors(up, axis.divideScalar(length));
            beam.scale.set(HELI_LIGHT_RADIUS, length, HELI_LIGHT_RADIUS);
            beam.position.set((heli.x + heli.lightX) / 2, (HELI_HEIGHT + HELI_DISC_HEIGHT) / 2, (heli.z + heli.lightZ) / 2);
        };
        return group;
    }

    return { mesh: helicopter, heliLight, reset, updateHelicopter };
}
