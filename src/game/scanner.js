import { setFadeOpacity } from "../render/materials.js";
import { distanceSq } from "../util/math.js";

/** Scanner zones: staying inside one raises heat; the police dispatch knows while one is active. */
export function createScanner(ctx) {
    // Scanner cores light up within this distance (m) of the zone edge.
    const SCANNER_CORE_REACH = 24;

    const { world, state, systems, notify } = ctx;
    let scannerCharge = 0;
    let activeScannerZoneId = null;

    function reset() {
        scannerCharge = 0;
        activeScannerZoneId = null;
    }

    const isActive = () => Boolean(activeScannerZoneId);

    function updateScannerZones(dt) {
        if (!world.scannerZones?.length) return;
        let insideZone = null;
        for (let i = 0; i < world.scannerZones.length; i += 1) {
            const zone = world.scannerZones[i];
            zone.pulse += dt * 2;
            if (zone.ring?.material) zone.ring.material.opacity = 0.3 + Math.sin(zone.pulse) * 0.08;
            const d2 = distanceSq(state.player.x, state.player.z, zone.x, zone.z);
            if (zone.core?.material) {
                // The core glows only while the player is close; far away it fades to 0 and leaves the
                // render lists (GPU-R8). The ring keeps marking the zone.
                const near = d2 < (zone.radius + SCANNER_CORE_REACH) * (zone.radius + SCANNER_CORE_REACH) ? 1 : 0;
                zone.coreLevel += (near - zone.coreLevel) * Math.min(1, dt * 2.5);
                if (zone.coreLevel < 0.05) zone.coreLevel = near ? zone.coreLevel : 0;
                setFadeOpacity(zone.core.material, zone.coreLevel * (0.07 + Math.sin(zone.pulse * 1.2) * 0.02));
            }
            if (d2 < zone.radius * zone.radius) insideZone = zone;
        }

        if (!insideZone) {
            scannerCharge = Math.max(0, scannerCharge - dt * 0.4);
            activeScannerZoneId = null;
            return;
        }

        if (activeScannerZoneId !== insideZone.label) {
            activeScannerZoneId = insideZone.label;
            notify(`Scanner-Zone: ${insideZone.label}. Dispatch trackt dein Signal schneller.`, { duration: 1.9, key: "scanner" });
        }

        // Permanent night (Phase 3): phase is always "night", so the night value always applies (a balance change vs. the old day/night mean; Phase 6b retunes it).
        scannerCharge += dt * insideZone.heatBoost * (state.time.phase === "night" ? 0.34 : 0.24);
        if (scannerCharge >= 1) {
            scannerCharge = 0;
            systems.wanted.updateWanted(Math.min(5, state.wanted.level + 1));
            systems.feedback.spawnParticle(insideZone.x, insideZone.z, insideZone.color ?? "#63c8ff", 16);
            notify(`Scanner-Treffer: ${insideZone.label} hebt Heat an.`, { duration: 1.6, key: "scanner" });
        }
    }

    return { updateScannerZones, reset, isActive };
}
