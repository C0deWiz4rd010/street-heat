// Minimap canvas (the bottom-left HUD block): a cached city layer turned and blitted under the live markers.
// Runs on the 30 Hz HUD tick and allocates nothing after the first frame.
import { CONFIG } from "../config.js";
import { minimapArrowAngle, minimapCopStyle, minimapEdgeArrow, minimapHeadingUp, minimapRotation, worldToMinimap } from "../util/minimap.js";
import { tok } from "./palette.js";

export const MINIMAP_MARKUP = `<canvas id="minimap" width="220" height="184" data-point="minimap" data-hud-block="minimap" aria-label="Minimap"></canvas>`;

// Sharper than this is not visible on a map this small.
const MAX_DPR = 3;
// The job target turns into an edge arrow this close to the border (px).
const EDGE_INSET = 11;
const TAU = Math.PI * 2;
const SEARCH_DASH = [5, 4];
const NO_DASH = [];

// Minimap frame of the current draw: centre, scale, size (CSS px), player position and orientation.
const mapFrame = { cx: 0, cy: 0, scale: 1, width: 0, height: 0, px: 0, pz: 0, yaw: 0, headingUp: false, still: false };
// Scratch points (the HUD must not allocate).
const mapPoint = { x: 0, y: 0 };
const edgePoint = { x: 0, y: 0, angle: 0 };

// Minimap base layer: the generated city drawn once into an offscreen canvas at MAP_BASE_PPM pixels per metre
// (district tints, water, parks, buildings, streets by class); each tick blits the part around the player.
const MAP_BASE_PPM = 1.5;
let mapBase = null;

// Streets are opaque bands (UX-MINIMAP-READ), the wider classes brighter and painted last.
const ROAD_BANDS = [
    ["alley", "#2e3847"],
    ["street", "#4b576b"],
    ["avenue", "#5d6b81"],
    ["boulevard", "#75849b"],
];

function minimapBase(world) {
    if (mapBase && mapBase.world === world) return mapBase;
    const city = world.city;
    if (!city) return null;
    const extent = city.half + city.edge;
    const size = Math.ceil(extent * 2 * MAP_BASE_PPM);
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    paintCity(ctx, world, extent);
    mapBase = { world, canvas, extent, size };
    return mapBase;
}

function paintCity(ctx, world, extent) {
    const city = world.city;
    const px = (value) => (value + extent) * MAP_BASE_PPM;
    const fillRect = (r) => ctx.fillRect(px(r.minX), px(r.minZ), (r.maxX - r.minX) * MAP_BASE_PPM, (r.maxZ - r.minZ) * MAP_BASE_PPM);
    const colors = Object.fromEntries((world.districts ?? []).map((district) => [district.id, district.color]));
    for (const block of city.blocks) {
        const green = block.kind === "park" || block.kind === "lake" || block.kind === "forest" || block.kind === "villa";
        ctx.fillStyle = green ? "rgba(120,200,108,0.2)" : `${colors[block.district] ?? "#6ec3ff"}22`;
        fillRect(block);
    }
    ctx.fillStyle = "rgba(60,140,190,0.45)";
    for (const water of city.water) fillRect(water);
    for (const lake of city.lakes) {
        ctx.beginPath();
        ctx.arc(px(lake.x), px(lake.z), lake.radius * MAP_BASE_PPM, 0, TAU);
        ctx.fill();
    }
    ctx.fillStyle = "rgba(255,255,255,0.14)";
    for (const building of city.buildings) {
        ctx.fillRect(px(building.x - building.w / 2), px(building.z - building.d / 2), building.w * MAP_BASE_PPM, building.d * MAP_BASE_PPM);
    }
    ctx.lineCap = "butt";
    for (const [roadClass, color] of ROAD_BANDS) {
        ctx.strokeStyle = color;
        for (const road of city.roads) {
            if (road.class !== roadClass) continue;
            ctx.lineWidth = road.width * MAP_BASE_PPM;
            ctx.beginPath();
            ctx.moveTo(px(road.ax), px(road.az));
            ctx.lineTo(px(road.bx), px(road.bz));
            ctx.stroke();
        }
    }
}

/**
 * The part of the base layer around the player in one drawImage. The source square reaches the canvas corners
 * at any rotation, so turning the map never uncovers them.
 */
function drawMinimapBase(ctx, world) {
    const base = minimapBase(world);
    if (!base) return;
    const reach = Math.hypot(mapFrame.width, mapFrame.height) / 2 / mapFrame.scale;
    const minX = Math.max(-base.extent, mapFrame.px - reach);
    const minZ = Math.max(-base.extent, mapFrame.pz - reach);
    const maxX = Math.min(base.extent, mapFrame.px + reach);
    const maxZ = Math.min(base.extent, mapFrame.pz + reach);
    if (maxX <= minX || maxZ <= minZ) return;
    const width = (maxX - minX) * MAP_BASE_PPM;
    const height = (maxZ - minZ) * MAP_BASE_PPM;
    const zoom = mapFrame.scale / MAP_BASE_PPM;
    ctx.save();
    ctx.translate(mapFrame.cx, mapFrame.cy);
    ctx.rotate(minimapRotation(mapFrame.yaw, mapFrame.headingUp));
    ctx.scale(zoom, zoom);
    ctx.drawImage(
        base.canvas,
        (minX + base.extent) * MAP_BASE_PPM, (minZ + base.extent) * MAP_BASE_PPM, width, height,
        (minX - mapFrame.px) * MAP_BASE_PPM, (minZ - mapFrame.pz) * MAP_BASE_PPM, width, height,
    );
    ctx.restore();
}

/**
 * CSS size of the canvas, kept by a ResizeObserver (no layout reads per frame), and the backing store that
 * matches it on high DPR screens. Returns {width, height, dpr}; the object is reused.
 */
function fitCanvas(ui) {
    const canvas = ui.minimap;
    let size = ui._mapSize;
    if (!size) {
        size = ui._mapSize = { width: canvas.clientWidth || canvas.width, height: canvas.clientHeight || canvas.height, dpr: 1 };
        if (typeof ResizeObserver === "function") {
            new ResizeObserver((entries) => {
                const rect = entries[entries.length - 1].contentRect;
                // A hidden HUD reports 0; the last real size stays.
                if (rect.width > 0 && rect.height > 0) {
                    size.width = rect.width;
                    size.height = rect.height;
                }
            }).observe(canvas);
        }
    }
    size.dpr = Math.min(MAX_DPR, window.devicePixelRatio || 1);
    const width = Math.round(size.width * size.dpr);
    const height = Math.round(size.height * size.dpr);
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    return size;
}

/** Canvas position of world point (x, z) on the player-centred minimap. Returns the shared scratch point. */
function projectMapPoint(x, z) {
    worldToMinimap(mapFrame.px, mapFrame.pz, mapFrame.yaw, x, z, mapPoint, mapFrame.headingUp);
    mapPoint.x = mapFrame.cx + mapPoint.x * mapFrame.scale;
    mapPoint.y = mapFrame.cy + mapPoint.y * mapFrame.scale;
    return mapPoint;
}

function onMap(margin) {
    return mapPoint.x >= -margin && mapPoint.x <= mapFrame.width + margin && mapPoint.y >= -margin && mapPoint.y <= mapFrame.height + margin;
}

/** Frame values of this tick: size, range (weather, night), player position and orientation. */
function setFrame(state, size, cameraYaw) {
    const visibility = state.weather?.mode === "fog"
        ? 0.68
        : state.weather?.mode === "storm"
            ? 0.82
            : 1;
    // Permanent night (Phase 3): phase is always "night", so the night value always applies (a balance change vs. the old day/night mean; Phase 6b retunes it).
    const timeRangeFactor = state.time?.phase === "night" ? 0.88 : 1;
    const range = CONFIG.ui.minimapRange * visibility * timeRangeFactor;
    mapFrame.width = size.width;
    mapFrame.height = size.height;
    mapFrame.cx = size.width / 2;
    mapFrame.cy = size.height / 2;
    mapFrame.scale = Math.min(size.width, size.height) / (range * 2);
    mapFrame.px = state.player.x;
    mapFrame.pz = state.player.z;
    mapFrame.headingUp = minimapHeadingUp(state.settings?.minimap, state.settings?.camera);
    mapFrame.yaw = cameraYaw ?? state.player.rotation;
    mapFrame.still = Boolean(state.settings?.reducedMotion);
}

/**
 * Minimap on the 30 Hz tick. Dots of one kind share a path and a single fill, the city is one blit (PERF-R7).
 * `view.cameraYaw` turns the heading-up map with the camera, `view.searchRadius()` sizes the search ring.
 * Order: ground marks, cars, warnings, target, player.
 */
export function renderMinimap(ui, state, view) {
    const { world, traffic, police, roadblocks, eventPickups, hazards, helicopter } = view;
    const ctx = ui.mapContext;
    const size = fitCanvas(ui);
    setFrame(state, size, view.cameraYaw);

    ctx.setTransform(size.dpr, 0, 0, size.dpr, 0, 0);
    ctx.fillStyle = tok("map-bg", "#091017");
    ctx.clearRect(0, 0, size.width, size.height);
    ctx.fillRect(0, 0, size.width, size.height);
    drawMinimapBase(ctx, world);

    const pois = world.pointsOfInterest;
    for (let i = 0; i < pois.length; i += 1) fillDot(ctx, pois[i].x, pois[i].z, pois[i].color, 4.5);
    drawSearchRing(ctx, state, view);
    drawTraffic(ctx, traffic, police, state.wanted.intel > 0);
    drawPolice(ctx, police, state.wanted.intel > 0);
    fillDots(ctx, roadblocks, tok("orange", "#ff9c45"), 3.5);
    for (let i = 0; i < eventPickups.length; i += 1) drawMapRing(ctx, eventPickups[i].x, eventPickups[i].z, eventPickups[i].color);
    drawNearbyTags(ctx, world.tags ?? [], state.player);
    drawRace(ctx, state.race);
    if (helicopter?.visible) drawHelicopter(ctx, state.helicopter);
    drawHazards(ctx, hazards);
    drawTarget(ctx, state);
    drawPlayer(ctx, state.player);
}

/** While searched: a dashed ring around the last sighting, as wide as the cops' search fan. */
function drawSearchRing(ctx, state, view) {
    const wanted = state.wanted;
    const seen = wanted.lastSeen;
    if (wanted.level <= 0 || wanted.status !== "SEARCH" || !(seen.t >= 0)) return;
    const radius = (view.searchRadius?.() ?? 0) * mapFrame.scale;
    if (!(radius > 0)) return;
    projectMapPoint(seen.x, seen.z);
    ctx.strokeStyle = tok("orange", "#ff9c45");
    ctx.lineWidth = 1.5;
    ctx.setLineDash(SEARCH_DASH);
    ctx.beginPath();
    ctx.arc(mapPoint.x, mapPoint.y, radius, 0, TAU);
    ctx.stroke();
    ctx.setLineDash(NO_DASH);
}

/** Traffic and unrevealed unmarked cars share one path and one look (POL-9). */
function drawTraffic(ctx, traffic, police, intel) {
    ctx.fillStyle = tok("traffic", "#e8e2ce");
    ctx.beginPath();
    for (let i = 0; i < traffic.length; i += 1) pathDot(ctx, traffic[i].x, traffic[i].z, 2);
    for (let i = 0; i < police.length; i += 1) {
        if (minimapCopStyle(police[i], intel) === "hidden") pathDot(ctx, police[i].x, police[i].z, 2);
    }
    ctx.fill();
}

/**
 * Cops by state (UX-1): chasing is a red dot with a heading tick, searching a hollow orange ring, leaving a
 * faded grey dot, patrolling a small blue one. With scanner intel each shows how far it can see.
 */
function drawPolice(ctx, police, intel) {
    if (!police.length) return;
    if (intel) {
        for (let i = 0; i < police.length; i += 1) if (!police[i].leaving) drawMapSight(ctx, police[i].x, police[i].z);
    }
    ctx.globalAlpha = 0.5;
    fillCops(ctx, police, intel, "leaving", tok("cop-leave", "#8a93a6"), 2.5);
    ctx.globalAlpha = 1;
    fillCops(ctx, police, intel, "patrol", tok("blue", "#63c8ff"), 2.5);
    ringSearchingCops(ctx, police, intel);
    drawChaseTicks(ctx, police, intel);
    fillCops(ctx, police, intel, "chase", tok("red", "#ff5a4c"), 3.5);
}

function fillCops(ctx, police, intel, style, color, radius) {
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let i = 0; i < police.length; i += 1) {
        if (minimapCopStyle(police[i], intel) === style) pathDot(ctx, police[i].x, police[i].z, radius);
    }
    ctx.fill();
}

function ringSearchingCops(ctx, police, intel) {
    ctx.strokeStyle = tok("orange", "#ff9c45");
    ctx.lineWidth = 1.75;
    ctx.beginPath();
    for (let i = 0; i < police.length; i += 1) {
        if (minimapCopStyle(police[i], intel) === "search") pathDot(ctx, police[i].x, police[i].z, 3);
    }
    ctx.stroke();
}

function drawChaseTicks(ctx, police, intel) {
    const length = 9 / mapFrame.scale;
    ctx.strokeStyle = tok("red", "#ff5a4c");
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < police.length; i += 1) {
        const agent = police[i];
        if (minimapCopStyle(agent, intel) !== "chase") continue;
        projectMapPoint(agent.x, agent.z);
        if (!onMap(10)) continue;
        ctx.moveTo(mapPoint.x, mapPoint.y);
        projectMapPoint(agent.x + Math.sin(agent.rotation) * length, agent.z + Math.cos(agent.rotation) * length);
        ctx.lineTo(mapPoint.x, mapPoint.y);
    }
    ctx.stroke();
}

function drawMapSight(ctx, x, z) {
    projectMapPoint(x, z);
    const radius = CONFIG.police.searchDistance * mapFrame.scale;
    if (!onMap(radius)) return;
    ctx.strokeStyle = tok("red", "#ff5a4c");
    ctx.globalAlpha = 0.3;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(mapPoint.x, mapPoint.y, radius, 0, TAU);
    ctx.stroke();
    ctx.globalAlpha = 1;
}

/** Adds a dot to the open path when it is on the map. */
function pathDot(ctx, x, z, radius) {
    projectMapPoint(x, z);
    if (!onMap(10)) return;
    ctx.moveTo(mapPoint.x + radius, mapPoint.y);
    ctx.arc(mapPoint.x, mapPoint.y, radius, 0, TAU);
}

/** Every entity of a list as a dot: one path, one fill. */
function fillDots(ctx, list, color, radius) {
    if (!list.length) return;
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let i = 0; i < list.length; i += 1) pathDot(ctx, list[i].x, list[i].z, radius);
    ctx.fill();
}

function fillDot(ctx, x, z, color, radius) {
    ctx.fillStyle = color;
    ctx.beginPath();
    pathDot(ctx, x, z, radius);
    ctx.fill();
}

function drawRace(ctx, race) {
    if (!race?.active) return;
    const next = race.checkpoints[race.player.index];
    if (next) drawMapRing(ctx, next.x, next.z, tok("mint", "#79ffb3"));
    ctx.fillStyle = tok("mint", "#79ffb3");
    ctx.beginPath();
    for (let i = 0; i < race.racers.length; i += 1) pathDiamond(ctx, race.racers[i].x, race.racers[i].z);
    ctx.fill();
}

/** A rotor cross with a hub, so the helicopter is not one more ring. */
function drawHelicopter(ctx, heli) {
    projectMapPoint(heli.x, heli.z);
    if (!onMap(10)) return;
    const mx = mapPoint.x;
    const my = mapPoint.y;
    ctx.strokeStyle = tok("ice", "#f7fbff");
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(mx - 7, my - 7);
    ctx.lineTo(mx + 7, my + 7);
    ctx.moveTo(mx + 7, my - 7);
    ctx.lineTo(mx - 7, my + 7);
    ctx.stroke();
    ctx.fillStyle = tok("ice", "#f7fbff");
    ctx.beginPath();
    ctx.arc(mx, my, 3, 0, TAU);
    ctx.fill();
}

// Shapes differ (triangle = warning, diamond = collectible/rival) so the map does not rely on colour alone.
function drawHazards(ctx, hazards) {
    let dots = 0;
    for (let i = 0; i < hazards.length; i += 1) {
        if (hazards[i].warn > 0) drawMapWarning(ctx, hazards[i].x, hazards[i].z);
        else dots += 1;
    }
    if (!dots) return;
    ctx.fillStyle = tok("ice", "#f7fbff");
    ctx.beginPath();
    for (let i = 0; i < hazards.length; i += 1) {
        if (!(hazards[i].warn > 0)) pathDot(ctx, hazards[i].x, hazards[i].z, 2.5);
    }
    ctx.fill();
}

/** A warning triangle with a dark rim; it blinks unless motion is reduced. */
function drawMapWarning(ctx, x, z) {
    projectMapPoint(x, z);
    if (!onMap(12)) return;
    const mx = mapPoint.x;
    const my = mapPoint.y;
    const blink = !mapFrame.still && Math.floor(performance.now() / 220) % 2 === 0;
    ctx.fillStyle = blink ? tok("warn", "#ff3b3b") : tok("warn-alt", "#ffd24d");
    ctx.strokeStyle = tok("map-bg", "#091017");
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(mx, my - 8);
    ctx.lineTo(mx + 7, my + 5);
    ctx.lineTo(mx - 7, my + 5);
    ctx.closePath();
    ctx.stroke();
    ctx.fill();
}

/**
 * The job target (the next checkpoint while racing): a double ring, the outer one pulsing, or an arrow at the
 * edge pointing to it while it is off the map.
 */
function drawTarget(ctx, state) {
    const target = state.race?.active ? state.race.checkpoints[state.race.player.index] : state.mission.from ?? state.mission.to;
    if (!target) return;
    projectMapPoint(target.x, target.z);
    const color = tok("objective", "#ffe14d");
    if (minimapEdgeArrow(mapPoint.x, mapPoint.y, mapFrame.width, mapFrame.height, EDGE_INSET, edgePoint)) {
        drawArrow(ctx, edgePoint.x, edgePoint.y, edgePoint.angle, color);
        return;
    }
    const pulse = mapFrame.still ? 0 : Math.sin(performance.now() / 180) * 1.5;
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(mapPoint.x, mapPoint.y, 5, 0, TAU);
    ctx.moveTo(mapPoint.x + 10 + pulse, mapPoint.y);
    ctx.arc(mapPoint.x, mapPoint.y, 10 + pulse, 0, TAU);
    ctx.stroke();
}

/** An arrow head with a dark rim at (x, y), turned by `angle` from pointing up. */
function drawArrow(ctx, x, y, angle, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.fillStyle = color;
    ctx.strokeStyle = tok("map-bg", "#091017");
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(6, 6);
    ctx.lineTo(0, 3);
    ctx.lineTo(-6, 6);
    ctx.closePath();
    ctx.stroke();
    ctx.fill();
    ctx.restore();
}

function drawPlayer(ctx, player) {
    const angle = minimapArrowAngle(player.rotation) + minimapRotation(mapFrame.yaw, mapFrame.headingUp);
    drawArrow(ctx, mapFrame.cx, mapFrame.cy, angle, tok("ink-hard", "#ffffff"));
}

/** Graffiti tags only show up when you are close; all of them share one fill. */
function drawNearbyTags(ctx, tags, player) {
    ctx.fillStyle = tok("pink", "#ff7ad9");
    ctx.beginPath();
    for (let i = 0; i < tags.length; i += 1) {
        const tag = tags[i];
        if (tag.collected) continue;
        const dx = tag.x - player.x;
        const dz = tag.z - player.z;
        if (dx * dx + dz * dz > 34 * 34) continue;
        pathDiamond(ctx, tag.x, tag.z);
    }
    ctx.fill();
}

function pathDiamond(ctx, x, z) {
    projectMapPoint(x, z);
    if (!onMap(10)) return;
    const mx = mapPoint.x;
    const my = mapPoint.y;
    ctx.moveTo(mx, my - 4.5);
    ctx.lineTo(mx + 4.5, my);
    ctx.lineTo(mx, my + 4.5);
    ctx.lineTo(mx - 4.5, my);
    ctx.closePath();
}

function drawMapRing(ctx, x, z, color) {
    projectMapPoint(x, z);
    if (!onMap(12)) return;
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(mapPoint.x, mapPoint.y, 8, 0, TAU);
    ctx.stroke();
}
