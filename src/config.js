export const CONFIG = {
    map: {
        // Phase 4b city (world/cityGen.js): 640 x 640 m, road lines 75 m apart on both axes (boulevards 16 m at
        // 0 and +-150, avenues 10 m, alleys 5 m inside the blocks, one diagonal avenue).
        size: 640,
        streets: [-300, -225, -150, -75, 0, 75, 150, 225, 300],
        // Avenue width: the lane and spawn jitter of the line roads (boulevards are wider, see cityGen.lineWidth).
        streetWidth: 10,
        poiRadius: 5.8,
    },
    player: {
        radius: 1.25,
        maxHealth: 100,
        nitroMax: 100,
        nitroBurn: 24,
        nitroBonus: 8,
        reverseFactor: 0.45,
    },
    traffic: {
        startCount: 18,
        collisionRadius: 2.45,
    },
    police: {
        maxCount: 16,
        // Cars that stay on the streets at heat 0 and cruise their lanes (POL-8).
        patrolUnits: 2,
        // Cops appear this far from the player (m), never on screen, at most one per spawnInterval seconds.
        spawnDistance: 34,
        farSpawnDistance: 70,
        spawnInterval: 0.7,
        // Wait before the next try when no spawn spot is valid (s).
        spawnRetry: 0.2,
        // Retired cops drive off and vanish after this long off screen (s).
        despawnAfter: 1.5,
        // A broken fence blinds the cops around it for this long (s).
        blindSeconds: 1.6,
        // Pressure waves during the heat decay: extra units on top of the heat tier, for bonusSeconds.
        maxBonusUnits: 2,
        bonusSeconds: 12,
        searchDistance: 36,
        // Cops react to what they see (game/wanted.js): line of sight within this distance (m).
        witnessRange: 35,
        // Speeding: this share of the car's normal top speed, held this long (s) in view of a patrol at heat 0.
        speedingShare: 0.85,
        speedingSeconds: 1.5,
        // Driving into a cop this fast (m/s) is a ram; a ram or a witnessed crash adds heat once per cooldown (s).
        ramSpeed: 9,
        ramCooldown: 10,
        crashCooldown: 10,
        // Traffic crashes raise the heat only up to this level: in a chase a cop sees nearly every scratch, and
        // without the cap each escape ratchets up to heat 5.
        crashHeatCap: 2,
        // EMP: nearby cops stand still this long (s); the heat decay runs at empDecayRate for empSlowSeconds.
        stunSeconds: 4,
        empSlowSeconds: 8,
        empDecayRate: 0.5,
        // Hiding in the safehouse (unseen, standing) speeds the heat decay up by this factor.
        hideoutDecayRate: 2,
        hideoutSpeed: 2,
        collisionRadius: 2.35,
        decayDelay: 6,
        // Ramming and contact damage of the cops by heat level: gentle early, full from heat 4.
        contactDamageByHeat: [0.35, 0.35, 0.35, 0.65, 0.95, 1.3],
        roadblockLevel: 3,
        roadblockMax: 4,
        roadblockCooldown: 8,
    },
    pickups: {
        // Pickups, events and mission drops spawn inside their district, within this window around the player.
        spawnRadius: 140,
        // Pickups farther than this from the player are removed (beyond the mission seeding band of 170 m).
        despawnRadius: 220,
        startCount: 20,
        maxCount: 22,
        collectRadius: 2.65,
        respawnRate: 0.7,
    },
    camera: {
        // Pitch 62 deg: 24 m up, 12.8 m back from the look point (the top screen edge meets the ground ~45 m ahead).
        height: 24,
        distance: 12.8,
        fovBase: 56,
        fovMax: 68,
        // Extra FOV while nitro burns, eased in and out.
        nitroFov: 6,
        // Camera yaw (CAM-1): 70 % travel direction + 30 % heading from blendSpeed m/s, followed at yawFollow/s,
        // turning at most maxYawRate rad/s; after a hit (cameraShake > shakeThreshold) only shakenYawRate for shakenHold s.
        travelWeight: 0.7,
        blendSpeed: 4,
        yawFollow: 2.5,
        maxYawRate: 2.5,
        shakenYawRate: 1.2,
        shakeThreshold: 0.4,
        shakenHold: 0.5,
        // Look point (CAM-2): followed at lookFollow/s; the look-ahead uses its own velocity smoothing (speedFollow/s).
        lookFollow: 6,
        speedFollow: 3,
        lookAhead: 0.24,
        steerLead: 0.18,
        // Engine shake only once the speed passes the car's normal cap (speedRatio > engineShakeFrom, CAM-4).
        engineShakeFrom: 1.05,
        // Heat and nearby cops raise the camera so more of the chase stays visible (same pitch, larger scale).
        zoomPerHeat: 0.9,
        zoomPerCop: 0.5,
        zoomMax: 5,
        // Distance presets keep the 62 deg pitch (height / distance = 24 / 12.8).
        modes: {
            near: { height: 19.5, distance: 10.4 },
            normal: { height: 24, distance: 12.8 },
            far: { height: 30, distance: 16 },
        },
    },
    ui: {
        // Metres from the player to the minimap edge (the 640 m city has 75 m blocks).
        minimapRange: 96,
    },
};

// Police unit tuning. chaseSpeed + chaseSpeedPerHeat * heat (+ nightBonus at night) while chasing.
// Combo names by chain length (highest matching tier is shown next to the timer bar).
export const COMBO_TIERS = [
    { chain: 4, name: "Nice" },
    { chain: 8, name: "Hot" },
    { chain: 14, name: "Blazing" },
    { chain: 22, name: "Insane" },
    { chain: 32, name: "Legendary" },
];

export const REPUTATION_TIERS = [
    { name: "Unbekannt", at: 0, cashBonus: 0, unlock: null },
    { name: "Bekannt", at: 120, cashBonus: 0.05, unlock: "Lackfarbe Neon-Pink" },
    { name: "Respektiert", at: 320, cashBonus: 0.1, unlock: "Bezirks-Tagesziel" },
    { name: "Straßenlegende", at: 700, cashBonus: 0.15, unlock: "Lackfarbe Chrom" },
    { name: "Bezirkskönig", at: 1400, cashBonus: 0.2, unlock: "Kosmetik Unterboden-Neon" },
];

// Paint jobs and the other cosmetic choices live in data/looks.js.

export const REPUTATION_GAINS = { mission: 40, boss: 100, event: 15, tag: 10, tagSet: 80 };
export const TAGS_PER_DISTRICT = 10;

export const RACE = {
    checkpoints: 4,
    radius: 7,
    timeLimit: 85,
    rivals: 2,
    rivalSpeed: 12,
    // A race starts on E, standing (below startSpeed m/s) within startRadius m of its marker, against an entry
    // fee from the bank (GP-OVERLAP-RACE).
    startRadius: 7,
    startSpeed: 5,
    entryFee: 200,
    // Places 1 and 2 only; further back pays nothing (BAL-RACE-LAST).
    payouts: [
        { cash: 600, score: 900, rep: 70 },
        { cash: 300, score: 450, rep: 35 },
    ],
};

/**
 * World events in the permanent night. `payoutBonus` (score and cash) is fixed at about the mean of the old
 * day (1.0) and night (1.22) values; spawnRate and convoySpeed keep the old night values.
 */
export const EVENT_TUNING = { payoutBonus: 1.1, spawnRate: 1.15, convoySpeed: 1.08 };

/** Fixed cash rewards outside jobs and events (also read by the balancing model in economy.js). */
export const CASH_REWARDS = { tag: 40, tagSet: 500, cleanEscape: 500 };

export const POLICE_UNITS = {
    patrol: { turnRate: 2.35, mass: 1.1, damageFactor: 0.9, wallSpeedFactor: 0.7, hitSpeedFactor: 0.42, chaseSpeed: 11.5, chaseSpeedPerHeat: 1.4, nightBonus: 0.8, idleSpeed: 8 },
    unmarked: { turnRate: 2.35, mass: 1.0, damageFactor: 0.85, wallSpeedFactor: 0.7, hitSpeedFactor: 0.42, chaseSpeed: 11.8, chaseSpeedPerHeat: 1.4, nightBonus: 0.8, idleSpeed: 8 },
    suv: { turnRate: 1.85, mass: 1.65, damageFactor: 1.1, wallSpeedFactor: 0.78, hitSpeedFactor: 0.42, chaseSpeed: 10.8, chaseSpeedPerHeat: 1.1, nightBonus: 0, idleSpeed: 8 },
    van: { turnRate: 1.55, mass: 1.9, damageFactor: 1.2, wallSpeedFactor: 0.7, hitSpeedFactor: 0.42, chaseSpeed: 9.2, chaseSpeedPerHeat: 0.85, nightBonus: 0, idleSpeed: 8 },
    motorcycle: { turnRate: 3.2, mass: 0.62, damageFactor: 0.7, wallSpeedFactor: 0.62, hitSpeedFactor: 0.12, chaseSpeed: 13.5, chaseSpeedPerHeat: 1.35, nightBonus: 0.8, idleSpeed: 9.5 },
};

// Single-axle car model (physics/vehicle.js). Accelerations in m/s^2, rates in 1/s.
export const VEHICLE_PHYSICS = {
    engineSpeedPerLevel: 0.12,
    accelPerLevel: 0.13,
    // Footbrake: (brakeBase + brakePerLevel * grip level) * brakeFactor * weather grip.
    brakeBase: 15,
    brakePerLevel: 2.2,
    // Handbrake drag: handbrakeShare * brakeBase * brakeFactor * weather * surface grip, on top of the
    // throttle (only handbrakeThrottleShare of it while W is held). Its real job is breaking the rear loose.
    handbrakeShare: 0.55,
    handbrakeThrottleShare: 0.35,
    // Locked rear wheels: share of the engine drive that still reaches the road while the handbrake is pulled.
    handbrakeDriveShare: 0.25,
    coastBase: 2.4,
    reverseAccelShare: 0.45,
    // Above the cap (nitro ends, grass, leaving a shortcut) the car loses this share of the cap per second.
    overspeedDecelShare: 0.2,
    // Tyre force limit: tyreMu * tyreAccel * weather * surface * rear factor; the grip upgrade adds tyreMuPerLevel.
    tyreMu: 0.9,
    tyreAccel: 30,
    tyreMuPerLevel: 0.04,
    // Rear grip while drifting (divided by the car's driftSlip); a running slide holds driftHoldGrip of the loss.
    driftRearGrip: 0.35,
    driftHoldGrip: 0.9,
    gripBlendTime: 0.075,
    // Outside a drift the yaw is capped at this share of what the tyres can hold: slight understeer, no slide.
    yawGripMargin: 0.95,
    // Rear stability: how fast the nose turns back toward the direction of travel (per radian of slip).
    yawAlign: 12,
    driftYawBoost: 1.55,
    // Low speed: steering fades in up to fullSteerSpeed; the turn circle is never tighter than this many car lengths.
    fullSteerSpeed: 4,
    minTurnRadiusLengths: 0.6,
    // With the throttle held, steering sees at least this speed (m/s, times throttle), so a car pinned
    // nose-first against a wall can still turn away from it.
    pinnedSteerSpeed: 2,
    // A drift is a real slide: slip angle above driftSlipAngle (rad) at more than driftMinSpeed forward.
    driftSlipAngle: 0.17,
    driftMinSpeed: 6,
    driftBuild: 4,
    driftDecay: 2.8,
    trailBrakeTurn: 0.35,
    trailBrakeRearGrip: 0.25,
    throttleDriftSlip: 0.2,
    // Collision spin: kicks add to player.yawRate, which decays with yawDamp.
    yawDamp: 4,
    collisionYawKick: 0.09,
    pitYawKick: 3.2,
    maxSubstep: 0.5,
};

// Ground profiles: grip scales lateral grip, rolling is extra drag (m/s^2), speed caps top speed and acceleration.
export const SURFACES = {
    road: { id: "road", grip: 1, rolling: 0, speed: 1 },
    paving: { id: "paving", grip: 0.96, rolling: 0.2, speed: 0.98 },
    gravel: { id: "gravel", grip: 0.84, rolling: 1.6, speed: 0.92 },
    dock: { id: "dock", grip: 0.9, rolling: 0.6, speed: 0.95 },
    grass: { id: "grass", grip: 0.72, rolling: 3.2, speed: 0.78 },
};

export const HEAT_TIERS = [
    { level: 0, name: "CLEAR", score: 1, police: 0, tactics: "Patrouille" },
    { level: 1, name: "WATCH", score: 1.08, police: 2, tactics: "Sichtung" },
    { level: 2, name: "PURSUIT", score: 1.18, police: 3, tactics: "Direkte Verfolgung" },
    { level: 3, name: "LOCKDOWN", score: 1.34, police: 6, tactics: "Roadblocks" },
    { level: 4, name: "SWAT", score: 1.55, police: 10, tactics: "Rammen und Spikes" },
    { level: 5, name: "MAYHEM", score: 1.8, police: 14, tactics: "Alles auf dich" },
];

// Five districts of the Phase 4b city (world/cityGen.js districtIdAt: Neon Core in the middle, the quarters around
// it). The four old ids stay valid through LEGACY_DISTRICT_IDS (districtById, canonicalDistrictId), so data and
// saves that still name downtown, industrial, park or harbor resolve to Neon Core, Foundry, Hillside Park and Docks.
export const DISTRICTS = [
    {
        id: "core",
        legacyId: "downtown",
        name: "Neon Core",
        color: "#6ec3ff",
        bonus: "Cash-Bonus",
        traffic: 1.55,
        cashMultiplier: 1.28,
        healMultiplier: 1,
        shortcutBoost: 0,
        eventRate: 1.04,
        eventCashMultiplier: 1.08,
        eventScoreMultiplier: 1.08,
        eventHeatBonus: 0,
        pickupWeights: { cash: 0.34, repair: 0.11, nitro: 0.14, intel: 0.13, parts: 0.14, emp: 0.14 },
        eventWeights: { cashDrop: 0.24, partsCache: 0.08, hotVan: 0.18, roadClosure: 0.08, vipConvoy: 0.18, streetRace: 0.14, hiddenCache: 0.1 },
    },
    {
        id: "docks",
        legacyId: "harbor",
        name: "Docks",
        color: "#5a9bb0",
        bonus: "High-Risk-Events",
        traffic: 0.9,
        cashMultiplier: 1,
        healMultiplier: 1,
        shortcutBoost: 0,
        eventRate: 1.35,
        eventCashMultiplier: 1.18,
        eventScoreMultiplier: 1.22,
        eventHeatBonus: 1,
        pickupWeights: { cash: 0.24, repair: 0.11, nitro: 0.14, intel: 0.15, parts: 0.12, emp: 0.24 },
        eventWeights: { cashDrop: 0.1, partsCache: 0.08, hotVan: 0.3, roadClosure: 0.14, vipConvoy: 0.22, streetRace: 0.08, hiddenCache: 0.08 },
    },
    {
        id: "foundry",
        legacyId: "industrial",
        name: "Foundry",
        color: "#d39a54",
        bonus: "Teile, Repair und Drift-Höfe",
        traffic: 1.1,
        cashMultiplier: 1,
        healMultiplier: 1.35,
        shortcutBoost: 0,
        eventRate: 1,
        eventCashMultiplier: 1,
        eventScoreMultiplier: 1,
        eventHeatBonus: 0,
        pickupWeights: { cash: 0.14, repair: 0.26, nitro: 0.12, intel: 0.1, parts: 0.3, emp: 0.08 },
        eventWeights: { cashDrop: 0.1, partsCache: 0.26, hotVan: 0.18, roadClosure: 0.24, vipConvoy: 0.06, streetRace: 0.04, hiddenCache: 0.12 },
    },
    {
        id: "oldtown",
        legacyId: null,
        name: "Old Town",
        color: "#e07a5f",
        bonus: "Gassen und Verstecke",
        traffic: 0.8,
        cashMultiplier: 1.1,
        healMultiplier: 1,
        shortcutBoost: 0,
        eventRate: 1.1,
        eventCashMultiplier: 1.05,
        eventScoreMultiplier: 1.1,
        eventHeatBonus: 0,
        pickupWeights: { cash: 0.24, repair: 0.14, nitro: 0.14, intel: 0.2, parts: 0.12, emp: 0.16 },
        eventWeights: { cashDrop: 0.16, partsCache: 0.12, hotVan: 0.14, roadClosure: 0.1, vipConvoy: 0.1, streetRace: 0.08, hiddenCache: 0.3 },
    },
    {
        id: "hillside",
        legacyId: "park",
        name: "Hillside Park",
        color: "#78c86c",
        bonus: "Nitro und Abkürzungen",
        traffic: 0.45,
        cashMultiplier: 1,
        healMultiplier: 1,
        shortcutBoost: 2.1,
        eventRate: 0.92,
        eventCashMultiplier: 1,
        eventScoreMultiplier: 1,
        eventHeatBonus: 0,
        // Phase 6.4: off-road penalty on grass — stay on the streets/shortcuts
        offRoadPenalty: true,
        offRoadFactor: 0.78,
        pickupWeights: { cash: 0.17, repair: 0.1, nitro: 0.39, intel: 0.12, parts: 0.06, emp: 0.16 },
        eventWeights: { cashDrop: 0.18, partsCache: 0.12, hotVan: 0.08, roadClosure: 0.06, vipConvoy: 0.08, streetRace: 0.28, hiddenCache: 0.2 },
    },
];

/** Old district id -> Phase 4b district id. */
export const LEGACY_DISTRICT_IDS = Object.freeze({ downtown: "core", industrial: "foundry", park: "hillside", harbor: "docks" });

/** The current id for a district id that may be an old one (downtown, industrial, park, harbor). */
export function canonicalDistrictId(id) {
    return LEGACY_DISTRICT_IDS[id] ?? id;
}

/** District record by current or old id; null when unknown. */
export function districtById(id) {
    const canonical = canonicalDistrictId(id);
    for (let i = 0; i < DISTRICTS.length; i += 1) if (DISTRICTS[i].id === canonical) return DISTRICTS[i];
    return null;
}

// Extra contracts that unlock with a district's reputation tier 2. They count that district's tags only and
// expire once too few of its tags are left (BUG-CONTRACT-TAGS). The ids are saved in the profile: keep them.
export const DISTRICT_CONTRACTS = [
    { id: "tagsDowntown", district: "core", label: "Neon-Writer", description: "Sprühe 3 Graffiti-Tags in Neon Core.", metric: "districtTags", target: 3, reward: 520 },
    { id: "tagsIndustrial", district: "foundry", label: "Rost-Writer", description: "Sprühe 3 Graffiti-Tags in der Foundry.", metric: "districtTags", target: 3, reward: 520 },
    { id: "tagsPark", district: "hillside", label: "Park-Writer", description: "Sprühe 3 Graffiti-Tags im Hillside Park.", metric: "districtTags", target: 3, reward: 520 },
    { id: "tagsHarbor", district: "docks", label: "Hafen-Writer", description: "Sprühe 3 Graffiti-Tags in den Docks.", metric: "districtTags", target: 3, reward: 520 },
    { id: "tagsOldtown", district: "oldtown", label: "Gassen-Writer", description: "Sprühe 3 Graffiti-Tags in der Old Town.", metric: "districtTags", target: 3, reward: 520 },
];

export const WEATHER_MODES = {
    clear: { label: "Klar", grip: 1, visibility: 1, color: "#111720" },
    rain: { label: "Regen", grip: 0.82, visibility: 0.92, color: "#101924" },
    fog: { label: "Nebel", grip: 0.94, visibility: 0.72, color: "#18202a" },
    storm: { label: "Gewitter", grip: 0.86, visibility: 0.84, color: "#0d1520" },
};

export const WORLD_EVENTS = [
    { id: "cashDrop", label: "Cash Drop", color: "#ffc64d", score: 500, cash: 260, heat: 1, kind: "pickup" },
    { id: "partsCache", label: "Teilelager", color: "#c9a5ff", score: 380, cash: 120, heal: 24, heat: 0, kind: "pickup" },
    { id: "hotVan", label: "Geldtransporter", color: "#ff6a4f", score: 760, cash: 420, heat: 2, kind: "convoy", speed: 5.4 },
    { id: "roadClosure", label: "Straßensperrung", color: "#ff9c45", score: 560, cash: 280, heat: 2, kind: "closure" },
    { id: "vipConvoy", label: "VIP-Konvoi", color: "#7fd6ff", score: 920, cash: 520, heat: 3, kind: "convoy", speed: 6.2 },
    { id: "streetRace", label: "Illegales Rennen", color: "#79ffb3", score: 700, kind: "race" },
    { id: "hiddenCache", label: "Versteckte Teilekiste", color: "#b988ff", score: 460, cash: 150, heal: 18, heat: 0, kind: "stash" },
];

export const CONTRACTS = [
    {
        id: "cleanRun",
        label: "Saubere Flucht",
        description: "Schließe 2 Missionen mit Heat 2 oder niedriger ab.",
        metric: "missionsLowHeat",
        target: 2,
        reward: 420,
    },
    {
        id: "chaosDriver",
        label: "Chaosfahrer",
        description: "Zerlege 8 Props in einem Run.",
        metric: "propsDestroyed",
        target: 8,
        reward: 360,
    },
    {
        id: "heatSurfer",
        label: "Heat Surfer",
        description: "Sammle 5 Close-Calls bei Heat 3+.",
        metric: "highHeatCloseCalls",
        target: 5,
        reward: 500,
    },
    {
        id: "eventRunner",
        label: "Event Runner",
        description: "Sichere 2 Welt-Events in einem Run.",
        metric: "events",
        target: 2,
        reward: 460,
    },
];

export const ACHIEVEMENTS = [
    { id: "firstMission", label: "Erster Auftrag", description: "Schließe deine erste Mission ab.", metric: "lifetimeMissions", target: 1, reward: 250 },
    { id: "collector", label: "Sammler", description: "Sammle 30 Pickups insgesamt.", metric: "lifetimePickups", target: 30, reward: 300 },
    { id: "demolition", label: "Abrissbirne", description: "Zerstöre 25 Props insgesamt.", metric: "lifetimeProps", target: 25, reward: 360 },
    { id: "highRoller", label: "High Roller", description: "Erreiche 10.000 Punkte in einem Run.", metric: "bestScore", target: 10000, reward: 600 },
    { id: "fullGarage", label: "Fuhrpark", description: "Schalte alle Autos frei.", metric: "unlockedCars", target: 4, reward: 900 },
];

export const UPGRADES = {
    engine: {
        label: "Motor",
        max: 4,
        baseCost: 420,
        effect: "Mehr Tempo und Beschleunigung",
    },
    armor: {
        label: "Panzerung",
        max: 4,
        baseCost: 390,
        effect: "Mehr Karosserie und weniger Crash-Schaden",
    },
    nitro: {
        label: "Nitro",
        max: 4,
        baseCost: 360,
        effect: "Größerer Tank und stärkerer Boost",
    },
    grip: {
        label: "Grip",
        max: 4,
        baseCost: 330,
        effect: "Stabileres Driften und besseres Bremsen",
    },
};

export const CAR_MODELS = [
    {
        id: "comet",
        name: "Comet",
        description: "Ausgewogener Starter mit gutem Driftfenster.",
        unlockCost: 0,
        color: "#e94d41",
        trim: "#151a21",
        length: 4.2,
        width: 2.0,
        height: 0.72,
        maxSpeed: 19,
        acceleration: 25,
        turn: 3.7,
        roof: "coupe",
        mass: 1.0,
        driftThreshold: 0.38,
        brakeFactor: 0.68,
        torquePeak: 0.45,
        gripBalance: 0,
        weightTransfer: 1.0,
        driftSlip: 1.0,
        enginePitchBase: 60,
        engineTone: "turbo",
    },
    {
        id: "bulldog",
        name: "Bulldog",
        description: "Schwerer Muscle-Wagen, prallt Polizei weg und hält mehr aus.",
        unlockCost: 9000,
        color: "#ffb13c",
        trim: "#252015",
        length: 4.9,
        width: 2.22,
        height: 0.86,
        maxSpeed: 16.5,
        acceleration: 20,
        turn: 2.9,
        roof: "muscle",
        mass: 1.65,
        driftThreshold: 0.55,
        brakeFactor: 0.52,
        torquePeak: 0.35,
        gripBalance: 0.3,
        weightTransfer: 0.6,
        driftSlip: 1.15,
        enginePitchBase: 48,
        engineTone: "v8",
    },
    {
        id: "needle",
        name: "Needle",
        description: "Sehr schnell und leicht — explosiv, aber empfindlich.",
        unlockCost: 14000,
        color: "#4fc3ff",
        trim: "#0f2330",
        length: 3.75,
        width: 1.82,
        height: 0.58,
        maxSpeed: 24,
        acceleration: 32,
        turn: 4.3,
        roof: "sport",
        mass: 0.72,
        driftThreshold: 0.28,
        brakeFactor: 0.82,
        torquePeak: 0.55,
        gripBalance: -0.4,
        weightTransfer: 1.35,
        driftSlip: 0.8,
        enginePitchBase: 78,
        engineTone: "electric",
    },
    {
        id: "mule",
        name: "Mule",
        description: "Langsam, aber stabil — verzeiht Fehler und räumt alles ab.",
        unlockCost: 11000,
        color: "#76d18f",
        trim: "#172116",
        length: 5.4,
        width: 2.25,
        height: 1.05,
        maxSpeed: 13.5,
        acceleration: 17,
        turn: 2.6,
        roof: "van",
        mass: 1.9,
        driftThreshold: 0.62,
        brakeFactor: 0.44,
        torquePeak: 0.30,
        gripBalance: 0.5,
        weightTransfer: 0.4,
        driftSlip: 1.3,
        enginePitchBase: 42,
        engineTone: "diesel",
    },
    {
        id: "hornet",
        name: "Hornet",
        description: "Kompakter Hot-Hatch: wendig, driftet früh, leicht.",
        unlockCost: 8000,
        color: "#f2c230",
        trim: "#14161a",
        body: "hatchback",
        features: ["spoilerGT"],
        lights: "quad",
        wheelStyle: "fiveSpoke",
        length: 3.5,
        width: 1.78,
        height: 0.7,
        maxSpeed: 18,
        acceleration: 27,
        turn: 4.2,
        mass: 0.8,
        driftThreshold: 0.3,
        brakeFactor: 0.75,
        torquePeak: 0.5,
        gripBalance: -0.25,
        weightTransfer: 1.25,
        driftSlip: 0.85,
        enginePitchBase: 70,
        engineTone: "twoStroke",
    },
    {
        id: "scarab",
        name: "Scarab",
        description: "Rallye-Crossover mit Bodenfreiheit. Park-Signatur.",
        unlockCost: 12000,
        requires: { district: "hillside", tier: 2 },
        color: "#3f8f4f",
        trim: "#1a2018",
        body: "suv",
        features: ["roofRack", "lightBar"],
        tireStyle: "fat",
        lift: 0.14,
        length: 4.7,
        width: 2.05,
        height: 0.95,
        maxSpeed: 17,
        acceleration: 22,
        turn: 3.2,
        mass: 1.35,
        driftThreshold: 0.45,
        brakeFactor: 0.6,
        torquePeak: 0.4,
        gripBalance: 0.15,
        weightTransfer: 0.8,
        driftSlip: 1.05,
        enginePitchBase: 52,
        engineTone: "turbo",
        perks: { offroad: 0.7 },
    },
    {
        id: "barge",
        name: "Barge",
        description: "Heckflossen-Kreuzer: schwer, stabil, riesiger Wendekreis. Downtown-Signatur.",
        unlockCost: 13000,
        requires: { district: "core", tier: 2 },
        color: "#b02f3a",
        trim: "#d9dee6",
        body: "cruiser",
        features: ["fins"],
        lights: "slit",
        wheelStyle: "turbine",
        length: 5.6,
        width: 2.15,
        height: 0.8,
        maxSpeed: 15.5,
        acceleration: 18,
        turn: 2.5,
        mass: 1.75,
        driftThreshold: 0.6,
        brakeFactor: 0.45,
        torquePeak: 0.3,
        gripBalance: 0.45,
        weightTransfer: 0.45,
        driftSlip: 1.25,
        enginePitchBase: 44,
        engineTone: "v8",
    },
    {
        id: "forge",
        name: "Forge",
        description: "Hot-Rod-Pickup mit Kompressor und Auspuffstacks. Industrial-Signatur.",
        unlockCost: 15000,
        requires: { district: "foundry", tier: 2 },
        color: "#d1561f",
        trim: "#1c1410",
        body: "pickup",
        features: ["exhaustStacks", "blower", "hoodStripe"],
        tireStyle: "fat",
        wheelStyle: "turbine",
        length: 5,
        width: 2.1,
        height: 0.9,
        maxSpeed: 17.5,
        acceleration: 24,
        turn: 2.9,
        mass: 1.55,
        driftThreshold: 0.5,
        brakeFactor: 0.55,
        torquePeak: 0.38,
        gripBalance: 0.35,
        weightTransfer: 0.7,
        driftSlip: 1.1,
        enginePitchBase: 46,
        engineTone: "v8",
        perks: { nitroTime: 1.35 },
    },
    {
        id: "tide",
        name: "Tide",
        description: "Dachloser Strand-Buggy mit Neon: leicht, schnell, rollt in Kurven. Harbor-Signatur.",
        unlockCost: 12500,
        requires: { district: "docks", tier: 2 },
        color: "#ff6f61",
        trim: "#0e3b43",
        body: "buggy",
        features: ["snorkel", "neonBars"],
        tireStyle: "fat",
        wheelStyle: "neonRing",
        lights: "ledBar",
        length: 3.6,
        width: 1.9,
        height: 0.5,
        maxSpeed: 20,
        acceleration: 30,
        turn: 4,
        mass: 0.7,
        driftThreshold: 0.32,
        brakeFactor: 0.7,
        torquePeak: 0.5,
        gripBalance: -0.15,
        weightTransfer: 1.5,
        driftSlip: 0.9,
        enginePitchBase: 82,
        engineTone: "twoStroke",
    },
    {
        id: "wraith",
        name: "Wraith",
        description: "Facettierter Stealth-Keil: sehr schnell, empfindlich. Endgame, Ruf-Stufe 4.",
        unlockCost: 17000,
        requires: { tier: 4 },
        color: "#15171c",
        trim: "#07080a",
        body: "wedge",
        features: ["edgeGlow"],
        lights: "slit",
        wheelStyle: "turbine",
        length: 4.4,
        width: 1.95,
        height: 0.52,
        maxSpeed: 23.5,
        acceleration: 30,
        turn: 4,
        mass: 0.85,
        driftThreshold: 0.3,
        brakeFactor: 0.8,
        torquePeak: 0.55,
        gripBalance: -0.3,
        weightTransfer: 1.3,
        driftSlip: 0.85,
        enginePitchBase: 74,
        engineTone: "electric",
        perks: { policeSight: 0.85 },
    },
];

export const PICKUP_TYPES = {
    cash: { color: "#ffc64d", score: 120, cash: 60, wanted: 1, label: "Cash" },
    repair: { color: "#57d68d", score: 90, heal: 24, wanted: 0, label: "Repair" },
    intel: { color: "#63c8ff", score: 160, reveal: 8, wanted: 0, label: "Scanner" },
    nitro: { color: "#ff6a4f", score: 120, nitro: 48, wanted: 0, label: "Nitro" },
    parts: { color: "#c9a5ff", score: 140, cash: 35, heal: 10, wanted: 0, label: "Teile" },
    emp: { color: "#f7fbff", score: 180, emp: true, wanted: 0, label: "EMP" },
};

// Points of interest on open lots beside a road (world/cityGen.js keeps 11 m around each free of buildings and
// props): Safehouse in the Docks, Garage and Tankstelle in Neon Core, Precinct and Baustelle in the Foundry,
// Depot in Old Town.
export const POIS = [
    { id: "safehouse", name: "Safehouse", x: -187.5, z: -168, color: "#57d68d" },
    { id: "garage", name: "Garage", x: 52, z: -17, color: "#ffc64d" },
    { id: "precinct", name: "Precinct", x: -112.5, z: 168, color: "#63c8ff" },
    { id: "depot", name: "Depot", x: 168, z: 112.5, color: "#ff6a4f" },
    { id: "fuel", name: "Tankstelle", x: -37.5, z: 17, color: "#fff08a" },
    { id: "yard", name: "Baustelle", x: -187.5, z: 89, color: "#c9a5ff" },
];

CONTRACTS.push(...DISTRICT_CONTRACTS);
