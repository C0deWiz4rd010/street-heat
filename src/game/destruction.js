import * as THREE from "three";
import { createMaterial } from "../vehicles.js";
import { random } from "../core/rng.js";

/** Destructible props: reward, and what the broken prop leaves on the road. */
export function createDestruction(ctx) {
    const { scene, world, state, systems, notify } = ctx;
    const { hazards } = ctx.entities;

    // The pole (5.8 m) falls sideways, away from the car that hit it: its contact circle sits beside the
    // car's line instead of on top of it, and a short warning keeps the breaking impact from also counting as a hit.
    const FALLEN_LAMP = { length: 5.8, offset: 3.6, radius: 2, warn: 0.6 };

    /**
     * A destructible prop breaks: its instances are scaled to 0 and it stops colliding (destroyed), but it keeps
     * its place in world.obstacles and the grid, so reset() can bring it back (BUG-RESET1).
     */
    function destroyObstacle(obstacle, impact) {
        if (!obstacle.destructible || obstacle.destroyed) return;
        obstacle.destroyed = true;
        world.hideObstacle?.(obstacle);
        const reward = obstacle.reward ?? Math.round(20 + impact * 5);
        systems.economy.addScore(reward, false, "props");
        state.stats.propsDestroyed += 1;
        state.lifetime.props += 1;
        systems.economy.refreshProgress();
        const reaction = {
            color: obstacle.color ?? "#ffc64d",
            particleCount: obstacle.particleCount ?? 14,
            hitDamageScale: obstacle.hitDamageScale ?? 0.55,
            speedDamping: obstacle.speedDamping ?? 0.34,
            shake: obstacle.shake ?? 0.22,
        };
        triggerObstacleChainReaction(obstacle, impact, reaction);
        systems.wanted.reportDestruction();
        systems.feedback.spawnParticle(obstacle.x, obstacle.z, reaction.color, reaction.particleCount);
        notify(getDestructionMessage(obstacle, reward), { priority: "flavor", duration: 1.4, key: "prop" });
        return reaction;
    }

    function getDestructionMessage(obstacle, reward) {
        if (obstacle.type === "sign") return `Schild umgerissen. +${reward} Punkte.`;
        if (obstacle.type === "crate") return `Kisten zerplatzt. +${reward} Punkte.`;
        if (obstacle.type === "harborCrate") return `Hafenkisten aufgebrochen. +${reward} Punkte.`;
        if (obstacle.type === "fence") return `Zaun durchbrochen. +${reward} Punkte.`;
        if (obstacle.type === "lamp") return `Laterne umgefahren. +${reward} Punkte.`;
        if (obstacle.type === "dumpster") return `Müllcontainer weggeschoben. +${reward} Punkte.`;
        if (obstacle.type === "constructionBeacon") return `Baustellenbake zerlegt. +${reward} Punkte.`;
        return `${obstacle.label ?? "Prop"} zerlegt. +${reward} Punkte.`;
    }

    function triggerObstacleChainReaction(obstacle, impact, reaction) {
        if (obstacle.type === "lamp") {
            spawnFallenLampHazard(obstacle, reaction.color);
            return;
        }
        if (obstacle.type === "crate" || obstacle.type === "harborCrate") {
            spawnCrateDebrisField(obstacle, obstacle.type === "harborCrate" ? "#8bc7df" : "#d9a06a");
            return;
        }
        if (obstacle.type === "fence") {
            spawnFenceGapDebris(obstacle);
            if (state.wanted.level > 0) {
                systems.police.scramble(obstacle.x, obstacle.z, 26);
                state.wanted.decay += 1.4;
                notify("Zaun durchbrochen. Sichtlinie kurz gestört.", { duration: 1.4, key: "sight" });
            }
            return;
        }
        if (obstacle.type === "dumpster" && impact > 11) {
            spawnHeavyDebris(obstacle, "#7b8790", 2);
        }
    }

    function spawnFallenLampHazard(obstacle, color) {
        const player = state.player;
        const moving = (player.speedMag ?? 0) > 0.5;
        const travelX = moving ? player.vx / player.speedMag : Math.sin(player.rotation);
        const travelZ = moving ? player.vz / player.speedMag : Math.cos(player.rotation);
        // Perpendicular to the travel direction, flipped to the side the player is not on.
        let sideX = travelZ;
        let sideZ = -travelX;
        if ((player.x - obstacle.x) * sideX + (player.z - obstacle.z) * sideZ > 0) {
            sideX = -sideX;
            sideZ = -sideZ;
        }
        const mesh = new THREE.Mesh(
            new THREE.BoxGeometry(0.34, 0.22, FALLEN_LAMP.length),
            createMaterial("#2d333b", {
                roughness: 0.52,
                metalness: 0.22,
                emissive: color,
                emissiveIntensity: 0.12,
                transparent: true,
                opacity: 0.82,
            })
        );
        // The pole's foot stays at the lamp's base; the box's long axis points along the fall direction.
        mesh.position.set(obstacle.x + sideX * FALLEN_LAMP.length / 2, 0.18, obstacle.z + sideZ * FALLEN_LAMP.length / 2);
        mesh.rotation.y = Math.atan2(sideX, sideZ);
        scene.add(mesh);
        hazards.push({
            mesh,
            x: obstacle.x + sideX * FALLEN_LAMP.offset,
            z: obstacle.z + sideZ * FALLEN_LAMP.offset,
            radius: FALLEN_LAMP.radius,
            life: 8.5,
            maxLife: 8.5,
            warn: FALLEN_LAMP.warn,
            hitCooldown: 0,
            touched: false,
            type: "fallenLamp",
            color,
            slowdown: 0.42,
        });
    }

    function spawnCrateDebrisField(obstacle, color) {
        const pieces = 3 + Math.floor(random() * 3);
        for (let index = 0; index < pieces; index += 1) {
            const mesh = new THREE.Mesh(
                new THREE.BoxGeometry(0.6 + random() * 0.35, 0.26, 0.6 + random() * 0.35),
                createMaterial(color, {
                    roughness: 0.82,
                    metalness: 0.04,
                    transparent: true,
                    opacity: 0.82,
                })
            );
            const x = obstacle.x + (random() - 0.5) * 3.2;
            const z = obstacle.z + (random() - 0.5) * 3.2;
            mesh.position.set(x, 0.16, z);
            scene.add(mesh);
            hazards.push({
                mesh,
                x,
                z,
                radius: 0.58,
                life: 7.2,
                maxLife: 7.2,
                type: "debris",
                color,
                damage: 2.6,
                slowdown: 0.7,
                message: "Kistensplitter liegen auf der Fahrbahn.",
            });
        }
    }

    function spawnFenceGapDebris(obstacle) {
        const mesh = new THREE.Mesh(
            new THREE.BoxGeometry(1.8, 0.16, 0.36),
            createMaterial("#c2d2da", {
                roughness: 0.58,
                metalness: 0.18,
                transparent: true,
                opacity: 0.72,
            })
        );
        mesh.position.set(obstacle.x, 0.1, obstacle.z);
        mesh.rotation.y = random() * Math.PI;
        scene.add(mesh);
        hazards.push({
            mesh,
            x: obstacle.x,
            z: obstacle.z,
            radius: 0.9,
            life: 3.8,
            maxLife: 3.8,
            type: "debris",
            color: "#c2d2da",
            damage: 1.5,
            slowdown: 0.82,
            message: "Zaunreste schlittern über den Asphalt.",
        });
    }

    function spawnHeavyDebris(obstacle, color, count = 2) {
        for (let index = 0; index < count; index += 1) {
            const mesh = new THREE.Mesh(
                new THREE.BoxGeometry(0.9, 0.32, 0.9),
                createMaterial(color, {
                    roughness: 0.74,
                    metalness: 0.08,
                    transparent: true,
                    opacity: 0.8,
                })
            );
            const x = obstacle.x + (random() - 0.5) * 2.1;
            const z = obstacle.z + (random() - 0.5) * 2.1;
            mesh.position.set(x, 0.18, z);
            scene.add(mesh);
            hazards.push({
                mesh,
                x,
                z,
                radius: 0.74,
                life: 6.5,
                maxLife: 6.5,
                type: "debris",
                color,
                damage: 3.2,
                slowdown: 0.64,
                message: "Schwerer Schrott liegt im Weg.",
            });
        }
    }

    return { destroyObstacle };
}
