import * as THREE from "three";
import { CAR_MODELS, EVENT_TUNING, RACE, REPUTATION_GAINS, WORLD_EVENTS, districtById } from "../config.js";
import { markShared } from "../effects.js";
import { savePose } from "../core/loop.js";
import { districtBounds } from "../world/cityGen.js";
import { clamp, distanceSq, axisYaw } from "../util/math.js";
import { createCar, createMaterial } from "../vehicles.js";
import { random } from "../core/rng.js";
import { TAKEDOWN, stepTakedown } from "./takedown.js";
import { promptKey, promptText } from "../inputGlyphs.js";

/** World events (stash, cash drop, convoys, road closure, street race): spawn, movement, reward, removal. */
export function createEvents(ctx) {
    const { scene, state, audio, sharedMaterials, systems, notify, modes } = ctx;
    const { eventPickups, hazards } = ctx.entities;
    const eventGeo = new THREE.DodecahedronGeometry(0.85, 0);
    markShared(eventGeo);

    function updateWorldEvents(dt) {
        // One event at most next to the job; a running race counts as that one.
        if (!state.worldEvent.active && !state.race?.active) {
            state.worldEvent.timer -= dt * (state.district?.eventRate ?? 1) * EVENT_TUNING.spawnRate;
            if (state.worldEvent.timer <= 0 && !state.spawnsFrozen) spawnWorldEvent();
        }

        for (let index = eventPickups.length - 1; index >= 0; index -= 1) {
            const event = eventPickups[index];
            event.life -= dt;
            if (event.kind === "convoy") {
                advanceEventMover(event, dt);
            } else {
                event.mesh.rotation.y += dt * 1.8;
                event.mesh.position.y = event.baseY + Math.sin(event.life * 3) * 0.18;
            }
            state.worldEvent.timer = Math.max(0, event.life);
            state.worldEvent.x = event.x;
            state.worldEvent.z = event.z;
            // A race is never collected: offerRace() starts it on E.
            // A convoy is not collected but rammed (BAL-REWARD-1): three hits, each raising the heat.
            const done = event.kind === "convoy" ? ramConvoy(event, dt)
                : event.kind !== "race" && distanceSq(state.player.x, state.player.z, event.x, event.z) < (event.collectRadius ?? 13) ** 2;
            if (done) {
                systems.economy.addReputation(event.districtId, REPUTATION_GAINS.event);
                systems.economy.addScore(event.score, true, "events");
                const cashGain = systems.economy.addCash(event.cash || 0);
                if (event.heal) state.player.health = Math.min(systems.economy.getMaxHealth(), state.player.health + event.heal);
                if (event.emp) systems.wanted.triggerEmp(event.x, event.z);
                if (event.pickupBurst) systems.pickups.spawnDistrictPickup(event.pickupBurst, event.districtId, event.x, event.z);
                // A convoy has raised the heat with its hits already.
                if (event.kind !== "convoy") systems.wanted.updateWanted(state.wanted.level + event.heat);
                state.stats.events += 1;
                state.lifetime.events += 1;
                systems.economy.refreshProgress();
                systems.feedback.spawnParticle(event.x, event.z, event.color, 34);
                notify(`${event.label} erledigt. Beute +$${cashGain}.`, { duration: 2.5, key: "event" });
                removeWorldEvent(index);
                audio?.mission();
            } else if (event.life <= 0) {
                removeWorldEvent(index);
                notify("Event verpasst. Dispatch ist weitergezogen.", { duration: 1.6, key: "event" });
            }
        }
    }

    const racePrompt = promptText(() => `${promptKey("interact")} Rennen starten (Startgeld $${RACE.entryFee} von der Bank)`);
    // Rebuilt only when the bank changes: the prompt is set every step while the player waits at the marker.
    let brokeCash = -1;
    let brokeText = "";
    function brokePrompt(cash) {
        if (cash !== brokeCash) {
            brokeCash = cash;
            brokeText = `Rennen: Startgeld $${RACE.entryFee}, auf der Bank nur $${cash}`;
        }
        return brokeText;
    }

    /**
     * Race opt-in (GP-OVERLAP-RACE): standing at the marker, E pays the entry fee from the bank and starts it.
     * Runs after the job and the POIs, so it stays out of the way when either owns the prompt.
     */
    function offerRace(input) {
        if (!state.running || state.actionPrompt || state.race?.active) return;
        let index = -1;
        for (let i = 0; i < eventPickups.length; i += 1) {
            const event = eventPickups[i];
            if (event.kind === "race" && distanceSq(state.player.x, state.player.z, event.x, event.z) < RACE.startRadius ** 2) index = i;
        }
        if (index < 0) return;
        if (state.player.speedMag >= RACE.startSpeed) {
            state.actionPrompt = "Zum Rennstart anhalten";
            return;
        }
        state.actionPrompt = state.cash < RACE.entryFee ? brokePrompt(state.cash) : racePrompt();
        if (!input.consume("e")) return;
        if (!systems.economy.spendCash(RACE.entryFee)) {
            notify(`Rennen abgelehnt: Das Startgeld von $${RACE.entryFee} kommt von der Bank, dort liegen nur $${state.cash}. Sichere erst Beute im Safehouse.`, { priority: "critical", duration: 3, key: "race" });
            audio?.denied();
            return;
        }
        modes.start("race", eventPickups[index]);
        removeWorldEvent(index);
    }

    /** True with the hit that takes the convoy down. */
    function ramConvoy(event, dt) {
        if (!stepTakedown(event, state.player, dt)) return false;
        state.cameraShake = Math.max(state.cameraShake, 0.3);
        systems.feedback.spawnParticle(event.x, event.z, event.color, 18);
        systems.wanted.updateWanted(state.wanted.level + 1);
        const down = event.hits >= TAKEDOWN.hits;
        notify(down ? `${event.label} gestoppt (Heat +1).` : `Treffer ${event.hits}/${TAKEDOWN.hits}: ${event.label} ruft die Polizei (Heat +1).`, { priority: "critical", duration: 2, key: "mission-heat" });
        return down;
    }

    function spawnWorldEvent() {
        if (eventPickups.length > 0) return;
        const district = systems.spawnDirector.chooseSpawnDistrict("event");
        const eventId = systems.spawnDirector.pickWeightedKey(district.eventWeights);
        const event = WORLD_EVENTS.find((entry) => entry.id === eventId) ?? WORLD_EVENTS[0];
        const life = district.id === "docks" ? 34 : 38;
        const eventState = createWorldEventState(event, district, life);
        if (!eventState) return;
        scene.add(eventState.mesh);
        eventPickups.push(eventState);
        state.worldEvent.active = true;
        state.worldEvent.label = event.label;
        state.worldEvent.timer = life;
        state.worldEvent.x = eventState.x;
        state.worldEvent.z = eventState.z;
        const hint = event.kind === "closure" ? " Fahr durch die Lücke." : event.kind === "convoy" ? " Ramm ihn dreimal."
            : event.kind === "race" ? ` Am Marker anhalten und ${promptKey("interact")} drücken (Startgeld $${RACE.entryFee}).` : "";
        notify(`Event entdeckt: ${event.label}.${hint}`, { duration: 2, key: "event" });
    }

    function createWorldEventState(event, district, life) {
        const common = {
            ...event,
            districtId: district.id,
            score: Math.round(event.score * (district.eventScoreMultiplier ?? 1) * EVENT_TUNING.payoutBonus),
            cash: Math.round((event.cash || 0) * (district.eventCashMultiplier ?? 1) * EVENT_TUNING.payoutBonus),
            heat: (event.heat || 0) + (district.eventHeatBonus ?? 0),
            life,
            maxLife: life,
            // A closure pays only for threading the gap between its barriers (BUG-CLOSURE-UNREACHABLE).
            collectRadius: event.kind === "closure" ? 2.5 : 13,
        };

        if (event.kind === "convoy") {
            const direction = random() < 0.5 ? -1 : 1;
            // On a straight road near the player, so it can be caught; anywhere in the district as a fallback.
            const spot = systems.spawnDirector.eventSpotNear(district, (entry) => entry.axis === "x" || entry.axis === "z");
            let axis = spot?.axis;
            let x = spot?.x;
            let z = spot?.z;
            if (!spot) {
                axis = random() < 0.5 ? "x" : "z";
                const streetOptions = systems.traffic.streets(axis, district);
                const street = streetOptions[Math.floor(random() * streetOptions.length)];
                const pos = systems.traffic.position(axis, district);
                x = axis === "x" ? pos : street;
                z = axis === "z" ? pos : street;
            }
            const model = event.id === "hotVan"
                ? { ...CAR_MODELS[3], name: "Hot Van", color: "#ff6a4f", trim: "#2b1515" }
                : { ...CAR_MODELS[2], name: "VIP", color: "#7fd6ff", trim: "#102534", roof: "sport" };
            // Headlights in the event colour (shared NPC headlight material per colour); LOD chosen per frame.
            const mesh = createCar(model, sharedMaterials, { bodyColor: model.color, trimColor: model.trim, headlightColor: event.color, lod: "low" });
            mesh.position.set(x, 0.36, z);
            mesh.rotation.y = axisYaw(axis, direction);
            const mover = {
                mesh,
                x,
                z,
                rotation: mesh.rotation.y,
                axis,
                direction,
                speed: (event.speed ?? 5.2) * EVENT_TUNING.convoySpeed,
                baseY: 0.36,
                ...common,
            };
            savePose(mover);
            return mover;
        }

        // Stashes (and everything in Hillside Park) may lie off the road; the rest sits on a road spot near the player.
        const offroad = district.id === "hillside" || event.kind === "stash";
        const spot = offroad ? null : systems.spawnDirector.eventSpotNear(district);
        const { x, z } = spot ?? systems.spawnDirector.sampleDistrictSpawnPosition(district, offroad, offroad);
        let mesh = null;
        const eventMaterial = createMaterial(event.color, {
            roughness: 0.18,
            metalness: 0.7,
            emissive: event.color,
            emissiveIntensity: 0.55,
        });

        if (event.kind === "closure") {
            mesh = new THREE.Group();
            const core = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.1, 0.8), eventMaterial);
            core.position.y = 1.1;
            systems.meshes.tierCaster(core);
            mesh.add(core);
            const ring = new THREE.Mesh(new THREE.TorusGeometry(2.2, 0.16, 12, 28), createMaterial("#f7fbff", {
                emissive: event.color,
                emissiveIntensity: 0.4,
                roughness: 0.18,
                metalness: 0.62,
            }));
            ring.rotation.x = Math.PI / 2;
            ring.position.y = 1.5;
            mesh.add(ring);
            mesh.position.set(x, 0, z);
            // The barrier line lies across the spot's road.
            createClosureEventBlocks(x, z, spot ? (spot.axis === "z" ? "x" : "z") : null, life);
            return { mesh, x, z, baseY: 1.4, ...common };
        }

        mesh = new THREE.Mesh(
            event.kind === "stash" ? new THREE.BoxGeometry(1.25, 1.05, 1.25) : eventGeo,
            eventMaterial
        );
        mesh.position.set(x, 1.4, z);
        systems.meshes.tierCaster(mesh);
        return {
            mesh,
            x,
            z,
            baseY: 1.4,
            emp: event.id === "cashDrop" && state.weather.mode === "storm" && random() < 0.26,
            pickupBurst: event.id === "hiddenCache" ? "parts" : null,
            ...common,
        };
    }

    function removeWorldEvent(index) {
        const event = eventPickups[index];
        if (!event) return;
        systems.meshes.removeMesh(event.mesh);
        eventPickups.splice(index, 1);
        state.worldEvent.active = false;
        state.worldEvent.label = "Ruhige Straßen";
        state.worldEvent.timer = 18 + random() * 28;
    }

    /** Two barriers with a gap in the middle. They are hazards of their own and stay until their time is up. */
    function createClosureEventBlocks(x, z, acrossAxis, life) {
        const axis = acrossAxis ?? (random() < 0.5 ? "x" : "z");
        for (const offset of [-4.2, 4.2]) {
            const bx = axis === "x" ? x + offset : x;
            const bz = axis === "z" ? z + offset : z;
            const mesh = new THREE.Mesh(
                axis === "x" ? new THREE.BoxGeometry(2.4, 1.1, 0.6) : new THREE.BoxGeometry(0.6, 1.1, 2.4),
                createMaterial("#ff9c45", {
                    roughness: 0.42,
                    metalness: 0.16,
                    emissive: "#7e3614",
                    emissiveIntensity: 0.16,
                    transparent: true,
                    opacity: 0.88,
                })
            );
            mesh.position.set(bx, 0.56, bz);
            systems.meshes.tierCaster(mesh);
            scene.add(mesh);
            hazards.push({
                mesh,
                x: bx,
                z: bz,
                radius: axis === "x" ? 1.5 : 1.3,
                life,
                maxLife: life,
                type: "closureBarrier",
                hitCooldown: 0,
                touched: false,
            });
        }
    }

    function advanceEventMover(event, dt) {
        const move = event.speed * event.direction * dt;
        if (event.axis === "x") event.x += move;
        else event.z += move;

        const bounds = districtBounds(districtById(event.districtId)?.id ?? "core");
        // Only the driving axis turns around: the road itself may lie on the district border.
        const along = event.axis === "x" ? "x" : "z";
        const min = (along === "x" ? bounds.minX : bounds.minZ) + 2;
        const max = (along === "x" ? bounds.maxX : bounds.maxZ) - 2;
        if (event[along] <= min || event[along] >= max) {
            event.direction = event[along] <= min ? 1 : -1;
            event[along] = clamp(event[along], min, max);
        }
        // The mesh follows in syncVisuals (interpolated).
        event.rotation = axisYaw(event.axis, event.direction);
    }

    return { updateWorldEvents, offerRace };
}
