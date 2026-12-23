# Street Heat 2.0 „Neon Nights“: Umbau-Plan (Fassung 3, nach Audit und Kritik)

> **Stand 23.12.2026:** Phasen 0 bis 8, 8b-1 und 8b-2 sind fertig. Der offene Rest und der Einstieg für eine neue Session stehen in [restplan/HANDOFF.md](restplan/HANDOFF.md). „Kein Push“ gilt nicht mehr.

> Stand: 04.12.2026. Diese Fassung ersetzt den Plan vom 27.11. (`docs/2026-11-27-umbau-plan-neon-nights.md`). Sie übernimmt die verifizierten Audit-Befunde aus 8 Bereichen, ordnet sie neu nach dem Vorrang **Gameplay und Performance zuerst** und arbeitet die Kritik an Fassung 2 vollständig ein. Mit der Umsetzung wurde noch nicht begonnen.
> **Ablauf:** Alle Phasen laufen in einem Durchgang, ohne Rückfragen unterwegs. Jede Phase und Teilphase bekommt genau einen Commit auf `develop`. Es wird **nicht gepusht**, denn ein Push auf `develop` deployt. Pro Phase laufen `npm test`, `npm run build` und ein Browser-Pane-Check. Am Ende steht ein ehrlicher Bericht. Der Spielstand wird auf Format v5 zurückgesetzt (neuer Key), das ist akzeptiert.
> **Rahmen:** Vanilla JS, Three.js r170 und Browser-APIs. Kein TypeScript, keine Engine, keine neuen Laufzeit-Abhängigkeiten, rein statisches Hosting.

## Kontext

**Warum umgebaut wird.** Das Audit hat 176 Befunde bestätigt, davon 4 kritisch und 36 hoch. Die Kernursachen:
1. **Das Auto fährt wie auf Schienen.** Die Geschwindigkeit dreht sich vollständig mit der Lenkung mit, es entsteht also kein Schräglauf (DRIVE-1). Die Grip-Formel wirkt verkehrt herum (DRIVE-2). Mit W+Space lassen sich Drift-Punkte farmen (DRIVE-3). Wände ziehen bei jedem Schritt Schaden ab (DRIVE-4). Die Hitboxen sind 0,8 m zu groß (DRIVE-7). Die Tests kopieren die fehlerhafte Reihenfolge und fallen deshalb nicht auf (TEST-1/phys).
2. **Das Bild ruckelt.** Die Physik läuft fest mit 60 Hz und ohne Interpolation (DRIVE-5, PERF-R1, FEEL-LOOP1). Die Kamera folgt der Ausrichtung des Autos statt seiner Fahrtrichtung und springt bei Stößen (CAM-1, CAM-2, DRIVE-M2).
3. **Fehler, die das Spiel kaputt machen.** Eine umgefahrene Laterne tötet den Spieler in unter 1 s (SIM-M1, BUG-HAZ1). Gegenverkehr blockiert sich frontal und bleibt stehen (TRAF-1). An der Garage wird die E-Taste verschluckt (BUG-POI1). Zwei Missionen sind nie spielbar (GP-DEAD-MISSIONS). Der Minimap-Pfeil zeigt in die falsche Richtung (BUG-MINIMAP-ARROW). Auf dem Handy gibt es keine Pause (MOBILE-TOUCH-1). **Alle diese Punkte werden in Phase 0 mit kleinem Diff behoben.**
4. **Ein Run hat keinen Einsatz.** Es gibt kein Busted, das Cash ist sofort gesichert (GP-STAKES-1). Safehouse, Garage und EMP lassen sich ausnutzen (GP-EXPL-*, GP-EMP-ESCAPE). Der Fluchtstatus ist nicht zu erkennen (UX-ESCAPE-1).
5. **Die Polizei-KI wirkt dumm.** Sie hat keine Körperkollision (POL-1), spawnt im Bild oder direkt auf dem Spieler (POL-2), ihre Ziele liegen in Gebäuden (POL-3) und alle Rollen zielen auf denselben Punkt (POL-R1).
6. **Die Qualitätsstufen sparen kaum Kosten.** PCFSoft, alle Lichter und die volle Post-Kette laufen auch auf „Low“ (GPU-R4). MSAA wirkt nicht (GPU-R2). Es gibt 5 Punktlichter (GPU-R3), etwa 575 Welt-Meshes (GPU-R1) und etwa 19 Draws pro NPC (GPU-R9). Das HUD schreibt jeden Frame `innerHTML` (PERF-R2).
7. **Lesbarkeit.** Es gibt nur eine Statuszeile ohne Priorität (UX-STATUS-1). Im Handy-Querformat ist das Spiel nicht nutzbar (UX-R1). Rennen haben kein HUD (GAMEPLAY-RACE-HUD).

**Was das Audit an der alten Fassung korrigiert hat** (vollständig in Anhang B): Straßen sind 5,4 m breit. Das HUD deckt bei 720p etwa 30 % ab, nicht 40 %. `setStatus` hat 76 Aufrufstellen plus 3 direkte Writes. Die Env-Map gehört nur auf reflektierende Materialien. LUT, Korn und Lens-Dirt bekommen keine eigenen Passes. Planare Spiegelung gibt es nur auf Desktop-High. Es kommen keine neuen Font-Abhängigkeiten dazu. Die Standardkamera ist eine Verfolgerkamera entlang der Fahrtrichtung.

**Entwurfsentscheidungen dieser Fassung** (verbindlich für die Umsetzung):
- **Dauer-Nacht (Neon-Noir).** Der Tageslicht-Pfad entfällt in Phase 3. `time.cycle` zählt den Fortschritt einer Nacht bis zum Morgengrauen bei 2,0. Das Morgengrauen beendet den Run (Phase 6b). In den letzten 10 % hellt sich nur die Farbe des Hemisphere-Lichts auf, ein Sonnenstand wird nicht berechnet.
- **Kamera-Pitch 62°.** Höhe 24 m, Abstand 12,8 m, FOV 56–68°. Die obere Bildkante trifft den Boden bei etwa 45 m, der Horizont ist im Gameplay nie zu sehen. Alle Draw-Call-Budgets und die Annahmen zu Himmel und Far-Plane (GPU-R13/R14) gelten für diesen Pitch. Der alte Wert war etwa 69°.
- **Nur eine Ebene.** Hochstraßenring, Rampen, Sprünge und Tunnelebenen sind gestrichen, siehe Anhang B. Physik, Kollision, Graph, Sichtlinie und Minimap bleiben 2D. Als Versteck dient eine ebenerdige, überdachte Garageneinfahrt, die als Deckungszone zählt.
- **Schriften.** Es wird ein System-Font-Stack mit `tabular-nums` verwendet: `ui-sans-serif, "Segoe UI", Roboto, system-ui, sans-serif`. Eigene OFL-Schriften müssten heruntergeladen werden, das braucht deine Freigabe. Sie stehen deshalb als Folgeschritt im Bericht.
- **Spielmengen hängen nicht vom Tier ab.** Wie viele Polizisten und Verkehrsautos aktiv sind, ist in jeder Stufe gleich, sonst ändert die Grafikeinstellung die Schwierigkeit. Die Kosten skalieren nur über NPC-LOD, Culling, Partikel, Schatten und Post-Effekte.

**Was bleibt:**
- `physics/vehicle.js` als reine Naht.
- Fester Takt mit Akkumulator.
- `input.js`, `bindings.js`, `gamepad.js`, `menuNav.js`, `settings.js`, Modal-Fokusfalle.
- `ai/police.js` (Graph, A\*, Sichtlinie in Zeitscheiben, wird optimiert) und das Rollensystem.
- Sink/Flush-Instancing, räumliches Gitter, `markShared`/`disposeObject`.
- Fahrzeug-Merge und Geometrie-Cache, `data/looks.js`.
- Ringpuffer in `effects.js`.
- Audio-Busse, `setTargetAtTime`, `siren.js`, `engineTones.js`, Lookahead-Sequencer.
- `scoring.js`, `economy.js`, `progression.js`, `save.js` (Migrationsmuster), `resolveMission`.
- F3-Panel mit `renderer.info.autoReset = false`.

## Leistungsbudget

**Ziele:** 60 FPS auf einem Mittelklasse-Desktop oder -Laptop, auch mit iGPU. 30+ FPS auf aktuellen Handys mit Touch. Die Stufen müssen echte Kosten sparen.

| Budget (Gameplay, Heat 5, Neon Core) | Desktop-High | Desktop-Low (iGPU) | Mobile |
|---|---|---|---|
| Frame-Ziel / JS-Anteil | 16,7 ms / ≤ 7 ms | 16,7 ms / ≤ 6 ms | 33 ms / ≤ 10 ms (optionaler 30-FPS-Cap) |
| davon Sim / Render-Submit / HUD+Minimap+Audio | ≤ 2,5 / ≤ 3 / ≤ 0,7 ms | ≤ 2,5 / ≤ 2,5 / ≤ 0,7 ms | ≤ 4 / ≤ 4 / ≤ 1,2 ms |
| Draw Calls Hauptpass / Schattenpass | ≤ 250 / ≤ 100 | ≤ 160 / ≤ 40 | ≤ 110 / 0 |
| Dreiecke pro Frame | ≤ 700 k | ≤ 300 k | ≤ 150 k |
| NPC-LOD (voll ≤ 9 Draws, LOD = 2 Draws) | voll bis 60 m, danach LOD | voll bis 40 m, danach LOD | immer LOD |
| Welt-Material | MeshStandard | MeshStandard, reduziert | MeshLambert in den Chunks |
| Pixel-Ratio-Deckel × dyn. Skala | min(dpr,2) × 0,75–1 | min(dpr,1,25) × 0,6–1 | min(dpr,1) × 0,6–1 |
| AA | Composer-MSAA 4 (bei DPR ≥ 1,75: 2) | FXAA im Output-Pass | FXAA im Shader-Chunk oder keins |
| Schatten | 2048 PCFSoft, Caster: Chunks, Lack+Glas, große Props | 1024 PCF, Caster: Chunks + Spieler | aus; Blob-Schatten über `splats.js` |
| Post | Szene (HalfFloat) → Bloom CSS/2, 5 Mips → GradeOutput; Spiegelung ½ | Szene → Bloom CSS/4, 3 Mips → GradeOutput | **direkt in den Default-Framebuffer** mit `renderer.toneMapping`; mit Bloom: UnsignedByte-Target, CSS/4, 2 Mips |
| Echte Lichter | Directional + Hemisphere + Spot (Spieler) = 3 | 3 | Directional + Hemisphere = 2, Scheinwerfer als Splat |
| Splats (Licht, Blob, Glow), instanziert | ≤ 2 Draws | ≤ 2 Draws | ≤ 2 Draws, halbe Dichte |
| Verkehr / Polizei (gleich in allen Tiers) | 22 im 90-m-Radius / nach `HEAT_TIERS` (≤ 14 + 2 Bonus) | gleich | gleich |
| Partikel Debris/Funken/Rauch/Regen | 512/320/96/256 | 256/160/64/160 | 128/96/32/96 |
| Skidmarks | 600, alle Autos ≤ 30 m | 400, alle Autos ≤ 20 m | 200, nur Spieler |
| HUD | Blur nur in Menüs | kein `backdrop-filter` | kein `backdrop-filter`, Minimap 30 Hz |
| Audio | Hall, 3 Sirenen-Stimmen | ohne Hall, 3 Stimmen | ohne Hall, 2 Stimmen |

**Herleitung Mobile (≤ 110 Calls):**
- 16 NPC im Bild × 2 = 32
- Spieler 9
- Welt-Chunks im Frustum ≈ 30
- Prop-Instanzen ≈ 12
- Pickups (1 InstancedMesh je Typ) 6
- Roadblocks ≤ 4
- Effekte ≈ 8
- Splats 2
- Post 0
- **Summe ≈ 103.**

**Herleitung Low (≤ 160 Calls):** 6 nahe NPC × 9 + 12 ferne × 2 = 78, dazu Welt ≈ 45 + Props 15 + Spieler 9 + Effekte 10 + Splats 2 = **≈ 159.** Nach Phase 3 und Phase 4b werden die Budgets mit gemessenen Werten neu festgesetzt.

**Für alle Stufen gilt:** null Allokationen pro Frame in Physikschritt, KI, Partikeln, HUD-Schreibpfad und Audio-Update. Dafür werden Scratch-Objekte, vorab angelegte Arrays, SoA-Pools und gecachte Farben genutzt. Statische Objekte haben `matrixAutoUpdate = false`.

**Wie gemessen wird.** Das Pane rendert in Software mit etwa 1–20 FPS. Echte FPS gibt es nur auf deiner Hardware, deshalb gibt es objektive Proxies:
- **`src/core/profiler.js`**
  - `begin/end(name)` mit `performance.now()`, Ringpuffer über 120 Frames, Mittelwert und p95 für physics, ai, particles, hud, minimap, audio und submit.
  - Schatten-Calls über einen Wrapper um `renderer.shadowMap.render` (Differenz von `renderer.info`).
  - Das F3-Panel zeigt: Calls Haupt/Schatten, Dreiecke, Programme, Geometrien, Texturen, ms pro System, Entity-Zahlen, Tier, `player.slipAngle` und die DOM-Zähler aus `dom.js`.
  - `window.__street.perf.snapshot()` liefert alles als JSON.
- **Seed:** Mit `?seed=<n>` oder `?bench` und immer in `headlessRuntime` ersetzt `src/core/rng.js` (mulberry32) `Math.random`. Der Standard-Seed 1337 steht in `docs/perf-baseline.md`.
- **Bench mit zwei Modi:**
  - `?bench=<szene>&mode=poses`: 8 feste Kamera- und Sim-Posen. Vor jeder Pose laufen N headless Sim-Schritte mit Fake-Input, danach wird ein Frame gerendert und `renderer.info` (Calls, Dreiecke) pro Pose ausgegeben. Das ist deterministisch und dauert Sekunden. **Damit wird jede Phase im Pane geprüft.**
  - `mode=flight`: 60 s Fahrt mit Frame-ms p50/p95. **Nur für deine Hardware.**
  - Szenen: `menu`, `core` (Heat 5), `docks` (Regen).
  - URL-Overrides, die nicht gespeichert werden: `?tier=high|low|mobile`, `?dynres=0`, `?audiotest` (Master-Volume 0 statt Stumm, AudioContext läuft weiter).
- **Headless in `npm test`:**
  - Entity-Obergrenzen pro Tier.
  - `countDrawables(scene, camera)` pro Bench-Pose gegen das Budget.
  - Identitäts-Asserts für Scratch-Objekte.
  - **Allokationsrate:** `--max-semi-space-size=64`, einmal `gc()`, `heapUsed` lesen, 3600 Schritte ohne GC, erneut lesen. Per `PerformanceObserver('gc')` wird geprüft, dass dazwischen kein Minor-GC lief. Die Differenz entspricht dann ungefähr den allokierten Bytes. Phase 0 notiert nur die Baseline. Die Schwellen werden danach festgelegt: Phase 3 im Steady-State ≤ 64 KB/3600 Schritte, Phase 5 mit Spawns ≤ 256 KB.

---

## Phasen (Ausführungsreihenfolge)

**Regeln für die Reihenfolge:**
1. Erst Notfall-Gameplay und Messbasis, dann Fahrgefühl, Bildruhe, Perf-Fundament, Welt, KI, Run-Loop. Danach UI, Look, Audio, Modi und Meta.
2. Code, den eine spätere Phase ersetzt, wird nicht poliert. **Kritische und billige hohe Befunde werden aber sofort in Phase 0 mit kleinem Diff behoben und per Test festgenagelt.** Die Tests überleben den Umbau, die spätere Phase ersetzt nur die Implementierung.
3. Module, die bleiben, entstehen gleich am richtigen Ort: `src/core/`, `src/world/collision.js`, `src/ui/dom.js`, `src/render/splats.js`.
4. Große Phasen sind in Teilphasen mit je einem Commit aufgeteilt (4a–4d, 6a–6c), damit sich eine Regression per Bisect finden lässt.

### Phase 0: Messbasis, Sicherheitsnetz, Notfall-Fixes

**Ziel:** Alles wird messbar und reproduzierbar, CI wird zum Tor, und die spielzerstörenden Fehler sind beseitigt.

**Messung:**
- `src/core/profiler.js`, F3-Panel und `__street.perf` wie im Budget beschrieben.
- `src/core/rng.js` mit `installSeededRandom(seed)`, aktiv bei `?seed`/`?bench` und im Headless-Runtime.
- `?bench=<szene>&mode=poses|flight`.
- **Vor Phase 3 wird mit den bestehenden Tiers low/medium/high gemessen.** `docs/perf-baseline.md` notiert die Zuordnung: alt low → low, alt high → Vergleich für high, alt medium → Referenz. Neue Baselines entstehen am Ende von Phase 3 und nach Phase 4b, weil sich dort die Karte ändert.

**Tests und CI:**
- `scripts/logic-smoke.mjs` wird in `node:test`-Blöcke mit `describe`/`it` gegliedert. Die Datei wird direkt ausgeführt, nicht über den Test-Runner-Kindprozess.
- `package.json`: `"test": "node --expose-gc --max-semi-space-size=64 scripts/logic-smoke.mjs"`. Erster Assert: `typeof gc === 'function'`, damit ein fehlendes Flag laut fehlschlägt. (TEST-1/code)
- **`scripts/lib/domStub.mjs`** (im Repo, ohne Abhängigkeiten):
  - `globalThis.document`:
    - `createElement('canvas')` liefert `{width, height, style:{}, getContext('2d')}`.
    - Der 2D-Kontext stellt No-ops bereit: fillRect, fillText, strokeRect, clearRect, beginPath, moveTo, lineTo, arc, fill, stroke, save, restore, translate, rotate, scale, setTransform, drawImage, putImageData.
    - Rückgaben: `measureText` → `{width:0}`, `create*Gradient` → `{addColorStop(){}}`, `getImageData`/`createImageData` → `{data: new Uint8ClampedArray(w*h*4), width, height}`.
    - Dazu `addEventListener`/`removeEventListener` als No-op, `hidden: false`, `body.classList`, `documentElement.dataset`.
  - `globalThis.window = globalThis` mit `addEventListener` als No-op, `matchMedia` → `{matches:false, addEventListener(){}}` und `devicePixelRatio = 1`.
  - `localStorage` auf Basis einer Map, `navigator = {getGamepads: () => [], maxTouchPoints: 0}`.
- **`scripts/lib/audioMock.mjs`:** ein Mock-AudioContext mit AudioParams, der `setTargetAtTime` zählt und `suspend`/`resume` sowie `state` kennt.
- **`scripts/lib/headlessRuntime.mjs`:**
  - Installiert Stub und Seed, dann `createGameRuntime({ scene: new THREE.Scene(), camera, renderer, world: createWorld(...), ui, state, sharedMaterials, audio, lights, post })`.
  - `renderer` = `{info:{render:{calls:0, triangles:0}, memory:{}, programs:[]}, shadowMap:{enabled:true, type, render(){}}, compile(){}, compileAsync: async () => {}, getPixelRatio: () => 1, setPixelRatio(){}, setSize(){}, capabilities:{}}`.
  - `post` = Proxy, dessen Methoden No-ops sind (`render` inklusive).
  - `audio` = zählender Proxy.
  - `ui` = Proxy, der Element-Zugriffe auf Stub-Elemente abbildet.
  - Liefert `step(n, fakeInput)` und `stateHash()`.
  - **Abnahme für das Gerüst:** Die bestehende logic-smoke-Suite und 600 Schritte `runtime.update(1/60, input)` laufen in CI.
- **CI-1:** `npm test` vor `npm run build` in `deploy.yml` (Node 20). Neue `ci.yml` für `pull_request` und `push` ohne Deploy. `@vitejs/plugin-basic-ssl` wird entfernt, `vite` wandert in die devDependencies.

**Notfall-Fixes in Code, der vorerst bleibt:**
- **SIM-M1/BUG-HAZ1:** `updateHazards` (systems.js:421-453) bekommt für fallenLamp `hazard.hitCooldown = 1,2 s`. `applySpeedFactor` wirkt nur beim ersten Kontakt, danach schiebt ein Push-out entlang der Normalen Hazard→Spieler den Spieler heraus. Die umgefallene Laterne spawnt mit `warn: 0,6` und seitlich versetzt auf der Seite, auf der der Spieler nicht ist.
- **BUG-POI1/BUG-GARAGE-E:** `missionSystem.interact` läuft vor `updatePoiEffects`. Neuer Helfer `poiClaimedByMission(poi)`: Er ist nur wahr, wenn `turnInReady` gilt oder `failed` mit Retry an genau diesem POI. Nur dann verbraucht die Mission E. Ohne Anspruch öffnet E weiter die Garage bzw. das Safehouse.
- **BUG-FX1:** Die Nitro-Flammen hängen in `playerCar.userData.fx`, das als `userData.persistent` markiert ist. `replaceCarModel` überspringt solche Objekte beim Dispose und beim `clear()`. Dazu `markShared`.
- **AUD-1/AUDIO-VIS1:** Ein `visibilitychange`-Handler in main.js ruft `audio.setSuspended(document.hidden)` auf: `context.suspend()`/`resume()`, beim Fortsetzen `music.nextTime = now + 0,1`. Beim Verstecken wird ein laufender Run automatisch pausiert.
- **AUD-14:** Blitz und Donner nur bei `screen === 'playing' && !paused`.
- **BUG-R4/BUG-UI1/FLOW-P:** G und Ziffern wirken nur auf `garage` oder `menu` oder im Garage-Radius. P wirkt nur bei `screen === 'playing'`. `openGarage` blendet den Game-Over-Screen aus.
- **TRAF-1 (klein):** In `traffic.js` beim Spawn `laneOffset = direction * 1,35` und `car.lane` speichern. Das Wrapping behält die Spur. Look-ahead bremst nur für Autos mit gleicher Achse **und** gleicher Richtung.
- **Notfall-Gameplay:**
  - **BUG-MINIMAP-ARROW:** reine Funktion `worldToMinimap(px, pz, rot, x, z, out)`. Pfeil mit `ctx.rotate(Math.PI - r)` (ui.js:890).
  - **GP-DEAD-MISSIONS:** Bosse laufen über einen eigenen `state.mission.bossCounter`. Nach jeder zweiten abgeschlossenen Kette kommt der Boss als Zusatzstufe, ohne eine Kettenstufe zu verbrauchen.
  - **MOBILE-TOUCH-1:** In `#touchControls` kommt `<button data-key="p" aria-label="Pause">II</button>` dazu.
  - **GP-EXPL-SAFEHOUSE:** Bestechung nur bei `safehouseCooldown <= 0 && wanted.status !== 'CHASE'`. Kein Gratis-Tick während CHASE.
  - **GP-EXPL-GARAGE:** Kein Reparatur-Tick während CHASE. `buyUpgrade('armor')` heilt nicht mehr.

**Neue Tests** (alle über `headlessRuntime` mit Seed 1337):
- fallenLamp:
  - Spieler 60 Schritte innerhalb fixiert (< 1,2 s): höchstens 1 Treffer.
  - Spieler frei mit Gas für 120 Schritte: Gesamtschaden < 10 HP, und er endet außerhalb des Radius.
  - Im Schritt, in dem die Laterne bricht, verhindert `warn 0,6` einen Treffer.
- Garage mit `turnInReady`: E führt zu `complete()`. Garage ohne Anspruch: E öffnet die Garage.
- Flammen bleiben nach `reset()` und `switchCar()` Kind von `playerCar`.
- E auf `gameover` öffnet nichts. P im Menü lässt `paused` unverändert. Im Storm-Modus mit `paused` zählt der Audio-Proxy 0 Donner.
- Mock-Kontext: hidden → `suspend()`, Run pausiert. Visible → `resume()`, `nextTime` neu gesetzt.
- 2 Gegenverkehrsautos auf derselben Straße fahren in 20 s jeweils mehr als 30 m.
- `worldToMinimap`: Die Pfeilspitze zeigt für r ∈ {0, π/2, π, −π/2} in die Richtung (sin r, cos r) auf dem Canvas.
- Über Stufen 1..48 wird jeder `MISSION_CHAINS`-Eintrag mindestens einmal gewählt, und mindestens 4 Bosse kommen vor.
- Safehouse in CHASE: E ändert die Heat nicht. Zwei E-Drücke im Cooldown ergeben höchstens 1 Bestechung.
- Garage in CHASE: HP unverändert. Rüstungskauf: HP unverändert.
- Gleicher Seed ergibt nach 600 Schritten den gleichen `stateHash`.
- Profiler: p95-Berechnung stimmt.
- Allokations-Baseline wird gemessen und notiert, ohne Schwelle.

**Abnahme:**
- `npm test` ist grün und läuft im Deploy-Workflow.
- F3 zeigt Calls Haupt/Schatten und ms pro System.
- `?bench=core&mode=poses` liefert JSON.
- `docs/perf-baseline.md` enthält Seed, Tier-Zuordnung und Calls/Dreiecke pro Pose für 3 Szenen × 3 Alt-Tiers.
- Im Pane ist auf 390×844 der Pause-Button vorhanden und funktioniert.

### Phase 1: Fahrphysik und Kollision

**Ziel:** Echter Schräglauf, eine Grip-Semantik, die stimmt, keine Exploits und faire Wände.

**`src/physics/vehicle.js`:**
- `stepVehicle(p, ctl, spec, boostedMax, dt, out)` ersetzt player.js:73-117. Reihenfolge: Lenkung, dann die **unveränderte** Weltgeschwindigkeit auf die neuen Achsen projizieren, dann Motor, Grip, Neuaufbau. Schreibt `p.slipAngle`. (DRIVE-1, TEST-1/phys)
- **Grip** (DRIVE-2):
  - `applyGrip` ist eine gesättigte Reifenkraft: `maxLatAccel = tyreMu·30·weatherGrip·surfaceGrip·lerp(1, driftRearGrip, gripBlend)` mit `tyreMu ≈ 0,9` und `driftRearGrip ≈ 0,35`.
  - Gas im Drift multipliziert mit `(1 − throttleDriftSlip)`. Trail-Brake senkt den Hintergrip.
- **Gierraten-Grenze außerhalb von Handbremse und Drift:** `|ω| ≤ 0,95·maxLatAccel/|v|`. Das Auto untersteuert leicht, statt zu rutschen. Bei Faktor 1,1 würde ein Überschuss von etwa 2,7 m/s² in 2 s etwa 16° Schräglauf aufbauen. Der Faktor gilt mit `turnFactor` für jedes Modell.
- **Grip-Upgrade:** `tyreMu` +4 %/Stufe, Bremskraft +. `coastFriction` hängt nicht mehr von `gripLevel` ab.
- **`updateDrift`:** Drift gilt, wenn `atan2(|lat|,|fwd|) > 0,17 && |fwd| > 6`. Die Handbremse senkt nur den Hintergrip. `driftActive` hat Hysterese 0,5/0,1 und wird in player.js geführt. Das Popup zeigt den tatsächlich gebankten Score. (DRIVE-1, DRIVE-M1)
- **Bremsen** (DRIVE-3, DRIVE-10):
  - Fußbremse: `(brakeBase 15 + 2,2·lvl)·brakeFactor·weatherGrip`.
  - Handbremse: `0,55·brakeBase·brakeFactor·weatherGrip·surfaceGrip`, additiv zum Gas (×0,35 bei W).
  - Erwartete Stoppzeiten aus vmax auf Stufe 0, Fuß / Hand (Verhältnis 1,82):

    | Modell | Fuß | Hand |
    |---|---|---|
    | Comet | 1,86 s | 3,39 s |
    | Bulldog | 2,12 s | 3,85 s |
    | Needle | 1,95 s | 3,55 s |
    | Mule | 2,05 s | 3,72 s |
    | Hornet | 1,60 s | 2,91 s |
    | Scarab | 1,89 s | 3,43 s |
    | Barge | 2,30 s | 4,18 s |
    | Forge | 2,12 s | 3,86 s |
    | Tide | 1,90 s | 3,46 s |
    | Wraith | 1,96 s | 3,56 s |

  - Die Tests prüfen mit +0,15 s Toleranz, weil Rollreibung mitwirkt.
- **Tempo und Nitro** (DRIVE-6, DRIVE-M5): `overspeedDecel ≈ 7 m/s²` statt Clamp. Der Rückwärts-Clamp nutzt `spec.maxSpeed·reverseFactor`. Nitro nur bei `fwd > 2` und ohne Rückwärtsgang.
- **Langsame Fahrt** (DRIVE-11): Die Lenkung steigt mit `min(1, |fwd|/4)`. Wenderadius mindestens 0,6 Fahrzeuglängen. `lowSpeedAgility` entfällt.
- **Gierrate** (DRIVE-M2): `player.yawRate` mit `yawDamp ≈ 4`. Kicks aus traffic.js:178 und police.js:354/358 wirken auf die Gierrate.

**Einachs-Modell (Anhang B):** Es gibt keine getrennte Vorder- und Hinterachse mit Lastwechsel. Hinterachs-Faktor, Trail-Brake-Term und der Gegenlenk-Test sichern das Fahrverhalten ab.

**Eingabe:** Analoge Lenkung in player.js mit `|s|^1,6`, `lerp(1, 0,65, v/vmax)` und Glättung 18/s. Das doppelte 0,12-Gate entfällt, Touch bekommt eine Totzone von 0,1 in `input.js`. (DRIVE-13)

**`src/world/collision.js` (bleibt dauerhaft):**
- `pushOutBoxes(grid, pos, r, out)` nur für AABBs. Schreibt `{hit, nx, nz, depth}` und nutzt `d2 < r² − 1e-6`. (DRIVE-M3)
- Das Gebäude-Padding sinkt von 0,8 auf 0,45 (Dachkante). Container bleiben bis Phase 4a, was sie sind. (DRIVE-7)
- Der Spieler wird als zwei Kreise bei ±0,25·Länge mit Radius 0,55·Breite geprüft. (DRIVE-7)
- `resolveBodies(a, b)` trennt nach Masse in **jedem Schritt**. Der Cooldown begrenzt nur Schaden und Effekte. In Phase 1 wird damit Spieler↔Verkehr (traffic.js) **und Spieler↔Polizei (police.js)** verdrahtet. (DRIVE-12)
- `nudgePlayer(world, p, dx, dz)` macht einen sofortigen Push-out ohne Schaden. (DRIVE-M4)

**Wände und Props:**
- Schaden, Effekte und Shake nur bei `−velDotN > 4` und `wallHitCooldown <= 0` (0,35 s).
- Schaden `= −velDotN·1,1/(mass·0,75+0,25)`, `cameraShake = max(...)`. `cleanEscape.crashes` zählt auch Wandtreffer. (DRIVE-4)
- Beim Streifen dreht sich das Auto mit 10/s zur Wandtangente, das Substepping läuft mit dem Rest weiter. `maxSubstep` bleibt 0,5. (DRIVE-8)
- Nicht zerstörbare Props laufen über `glancingWallImpact`, danach folgt ein erneuter Gebäude-Push. `speedDamping` gilt nur für Props, die wirklich brechen. (DRIVE-9)

**Schaden zentral** in `player.damage()`: Rüstung mit `armor·0,08`. Die Terme in police.js:366 und player.js:224 entfallen, ebenso das Doppel in traffic.js:205. (BAL-ARMOR-1, BAL-ARMOR, BUG-COLLISION-DOUBLE)

**Neue Tests** (jedes Modell, Stufe 0 und 4):
- Handbremse plus voller Einschlag bei 0,9·vmax: Schräglauf > 10° für mindestens 0,3 s.
- Voller Einschlag ohne Handbremse bei vmax, **2 s gehalten**: Schräglauf < 8°.
- **Gegenlenken:** Nach Drift-Einleitung senkt Gegenlenken den Schräglauf innerhalb von 0,5 s stärker als neutrale Lenkung.
- Schräglauf auf Gras > Straße. Grip-Stufe 4 < Stufe 0.
- W+Space+Lenken 3 s ab vmax endet unter 0,85·vmax.
- Fußbremse: Stoppzeit laut Tabelle (+0,15 s). Handbremse/Fuß ≥ 1,5.
- Aus 1,4·vmax: nach 1 s > 1,1·vmax, nach 3 s ≤ vmax + 0,01.
- Gierrate bei 2 m/s ≤ `|v|/(0,6·L)`.
- 60 Schritte paralleles Schrammen: höchstens 1 Schadensereignis, Tempoverlust < 15 % bei 10°.
- Prop seitlich streifen: Tempoverlust < 20 %.
- `resolveBodies`: Rest-Überlappung < 0,05 m. **Überlappender Cop und Spieler sind nach 1 Schritt getrennt.**
- Null-Eindringtiefe: kein `headOnDamp`.
- 1,5 s Drift plus 1 s neutral ergeben genau 1 Popup.
- Gleicher roher Treffer gibt bei jeder Quelle denselben gemilderten Schaden. Max-Rüstung ergibt höchstens 2,2× EHP.
- Kein Nitro im Rückwärtsgang.

**Abnahme:**
- Alle Tests grün.
- Headless erreicht `player.slipAngle` in der Handbremsen-Kurve mehr als 15°.
- Im Pane zeigt F3 `slipAngle`, dazu ein Screenshot der Kurve.

### Phase 2: Takt, Interpolation, Kamera

**Ziel:** Ein ruhiges Bild bei jeder Bildwiederholrate und eine Kamera, die bei Stößen nicht herumreißt.

**`src/core/loop.js`:**
- Übernimmt den Akkumulator.
- `savePrev()` vor jedem Schritt für Spieler, Verkehr, Polizei, Rivalen und Event-Mover.
- `syncVisuals(alpha = acc/PHYSICS_DT)`: Lerp und Winkel-Lerp über den kürzesten Weg. Kein Lerp bei Sprüngen über 20 m.
- **Jeder Spawn, Teleport oder Recycle setzt `prev = cur`.** Die Mesh-Writes in player.js:253-254, traffic.js:119/127, police.js:297-298, race.js:112 und systems.js:1689 entfallen. (DRIVE-5, PERF-R1, FEEL-LOOP1)

**Weitere Änderungen:**
- `renderPose` als festes Objekt für Kamera und Audio-Listener. Der Karosserie-Pitch kommt aus der Physikbeschleunigung (vehicles.js:550).
- `effects.updateRain(realDt)` einmal pro Frame, `spawnRain` bleibt im Fixschritt. (PERF-M2)
- `state.nearestPoliceClosing` als radiale Relativgeschwindigkeit im Fixschritt, dazu `nearestPoliceId`. Bei einem ID-Wechsel wird das Doppler-Ziel direkt gesetzt. (AUDIO-R8, AUD-3)

**`src/systems/camera.js`:**
- Pitch 62° (Höhe 24, Abstand 12,8).
- `camYaw` aus Fahrtrichtung und Ausrichtung gemischt (70/30 ab 4 m/s), `yawFollow 2,5`, höchstens 2,5 rad/s. Nach `cameraShake > 0,4` für 0,5 s nur 1,2. (CAM-1)
- `lookTarget` mit Lerp 6/s, eigene Tempo-Glättung 3/s. (CAM-2)
- `speedRatio` aus `player.maxSpeed`, Nitro-FOV +6°, Motor-Shake ab 1,05. (CAM-4)
- Einstellung `camera: chase|north`.

**Neue Tests:**
- `interpolatePose` über ±π.
- Ein PIT-Kick von 0,6 rad dreht `camYaw` in 0,1 s um weniger als 0,15 rad.
- Ein Aufprall von 20 auf 5 m/s verschiebt `lookTarget` pro Frame um weniger als 0,6 m.
- **Beobachtbare Glätte:** konstantes Tempo, `dt` abwechselnd 1/144 und 1/60 über 1000 Frames. Jeder Frame hat eine Mesh-Verschiebung > 0, und max/min der Verschiebung pro dt liegt unter 1,5.
- **Teleport:** Spawn und Recycle setzen `prev = cur`, im Folgeframe springt das Mesh nicht über mehr als die Schrittstrecke.

**Abnahme:**
- Overlay „Schritte pro Frame“ mit einer Kurve der Mesh-Bewegung im Pane bei simuliertem 144-Hz-`dt`.
- Kamera-Screenshots vor und nach einem PIT.

### Phase 3: Render- und Frame-Budget auf der bestehenden Pipeline

**Ziel:** Tiers, die Kosten sparen, Dauer-Nacht, null Allokationen in heißen Schleifen, NPCs zum Bruchteil der Draws.

**`render.js`:**
- `QUALITY_LEVELS` für `high|low|mobile` und `auto`: `{pixelRatioCap, msaa, shadowType, shadowMap, smallCasters, bloomScale, bloomMips, reflection, npcLodDist, particleScale, hudBlur, worldMaterial, directOutput}`.
- `applyQuality` setzt Schattentyp und -größe und markiert die Materialien neu. (GPU-R4)
- **Dynamische Auflösung:** EMA von `dt`. Liegt sie 2 s über 1/50, sinkt die Skala um 0,15 (Minimum 0,6). Unter 1/58 steigt sie wieder. Mobile nutzt 1/27 und 1/32. `?dynres=0` schaltet ab.
- **Tier-Erkennung:**
  - `(pointer: coarse) && (hover: none)` → mobile. Touch-Laptops gelten damit nicht als Handy.
  - iGPU-String (`WEBGL_debug_renderer_info`, falls verfügbar) → low.
  - Danach eine 3-s-Probe.
  - `?tier=` überschreibt die Erkennung, ohne zu speichern.
  - `settings.js` migriert gespeichertes `medium` auf `auto`. (UX-SETTINGS, Teil)
- **Anti-Aliasing:** `antialias: false`, `powerPreference: 'high-performance'`. Composer-Target mit `samples` je nach Tier, FXAA im Output-Pass. (GPU-R2)
- **Post:**
  - `GradeOutputPass` vereint Grade, Vignette, Streaks, Tone Mapping, sRGB und optional FXAA. Aberration nur bei `uAberration > 0`. Die Bloom-Größe wird auf CSS-Pixel normiert. (GPU-R6)
  - **Mobile ohne Bloom:** kein Composer. Gerendert wird direkt in den Default-Framebuffer mit `renderer.toneMapping` und `outputColorSpace`. Vignette und Grade laufen als `onBeforeCompile`-Chunk in den Weltmaterialien oder entfallen.
  - Mobile mit Bloom: `UnsignedByteType`-Target.
- **Lichter:** nightGlow, crownLight und warningLight werden gelöscht, policeGlow wird zu Splats (siehe unten). Der Lichtersatz bleibt pro Tier konstant: high/low 3, mobile 2. (GPU-R3)
- `scene.environment` entfällt. `envMap` nur für Lack, Glas, Felgen, Wasser und Landmark-Glas. Hemisphere +0,1. (GPU-M1)
- **Schatten-Snap im Lichtraum** mit Schrittweite `2·extent/q.shadowMap`. (GPU-R5, RENDER-1)
- Himmel mit `renderOrder 1e6` und im Gameplay ausgeblendet. `camera.far = fog.far + 8`. (GPU-R13, GPU-R14)
- **Pause:** Nach 2 Frames wird nicht mehr gerendert, bei Resize einmal erzwungen. (GPU-M4)
- Optionaler **30-FPS-Cap** auf Mobile (rAF-Skip), Einstellung „Bildrate begrenzen“, standardmäßig an auf Mobile.

**Dauer-Nacht:**
- `setDaylight` und die Sonnenstände für den Tag werden entfernt. `time.cycle` zählt 0 → 2 als Nachtfortschritt.
- `material.visible = false` bei Opazität 0 für Pfützen bei Trockenheit, Strahlen ohne Scheinwerfer und Scanner-Kerne. (GPU-R8)

**`src/render/splats.js` (neu, bleibt):**
- Ein instanziertes Decal-Modul mit 2 Draws: einer additiv, einer multiplikativ.
- Typen in Phase 3: Blob-Schatten für Autos (nur Mobile), Spieler-Scheinwerfer (Mobile) und Polizei-Glow rot/blau (alle Tiers).
- Phase 4a ergänzt Lamp-Pools, Phase 8 Reflexionen und Schaufenster. Die Typen werden über eine Tabelle registriert, nichts wird neu gebaut.

**Fahrzeuge (`vehicles.js`):**
- `addAmbientHeadlights` entfällt, `setNpcHeadlightLevel()` setzt das geteilte Material.
- Gecachtes Rad `wheel:${tire}:${rim}` mit 2 Gruppen, Räder statisch gemergt.
- Rücklicht über `tail:off/on`. Beacons geteilt in 2 Phasengruppen.
- Schatten nur von Lack und Glas, bei NPCs nur Lack.
- Voll höchstens 9 Draws.
- **NPC-LOD:** `createCar(..., {lod:'low'})` backt das ganze NPC in eine vertexgefärbte Geometrie plus ein Emissive-Lichtmesh (2 Draws), gecacht pro Archetyp und Look. Umgeschaltet wird nach `npcLodDist`. `matrixAutoUpdate = false` für NPC-Radgruppen. (GPU-R9, GPU-R10, PERF-R5, PERF-1)

**Effekte (`effects.js`):**
- Rauch als 2 InstancedMeshes mit Billboard-Shader. (GPU-R12)
- Debris, Funken und Regen als SoA-Pools mit Swap-Remove, Farben per Map gecacht.
- Skids in festen Slots mit `addUpdateRange`, **Skids für NPCs** nach Tier-Radius. `RAIN_CAPACITY` pro Tier. (PERF-R11)

**Allokationen entfernen** (PERF-R6, PERF-2):
- `state.resolvedLook` plus `upgradeVersion`.
- Konstante RED/BLUE.
- `weatherFx.apply()` nur bei einer Änderung über 0,002.
- Fester `bloomTarget`.
- Scratch-Objekte in police.js und traffic.js, `deriveSpec(…, out)`.
- Aktive Cops über einen Zähler.

**HUD-Infrastruktur:**
- `src/ui/dom.js` mit `setText`, `setHTML`, `setScaleX`. Jede Funktion zählt **echte DOM-Mutationen** und `innerHTML`-Writes.
- Garage und Menü-Contract werden nur im passenden Screen gerendert.
- `renderUpgradeHud`, `#speedLines` und `#garageHint` werden gelöscht. `Intl.NumberFormat` einmal.
- Text, Minimap und Tacho mit 30 Hz. Glow ohne `shadowBlur`.
- (PERF-R2, PERF-R3, GPU-M2, PERF-HUD-DOM, PERF-UI1, PERF-R7)

**CSS:** `backdrop-filter` nur bei `body.hud-blur` auf High, sonst Alpha 0,88. (PERF-R10, PERF-BACKDROP, GPU-R16)

**Audio-Kosten:** `setParam` mit Delta-Schwelle. `updateMusicLayers` nur bei einem Schlüsselwechsel. Stumm bedeutet `suspend()`. Der Analyser entfällt. (PERF-R9, AUD-11, AUD-12)

**Neue Tests:**
- Die Tier-Tabelle ist vollständig. Mobile: `shadowType none`, `msaa 0`, `directOutput true`.
- Mobile ohne Bloom: Die Pass-Liste ist leer, mit Bloom ist das Target nicht HalfFloat.
- Lichter: high/low = 3, mobile = 2.
- NPC voll ≤ 9 Meshes, Polizei ≤ 11, **LOD ≤ 2**.
- Partikel-Pool: 2000 Spawns bei Kapazität 512 ohne Wachstum.
- Allokationsrate im Steady-State (Heat 5, feste Cop-Zahl, Spawns eingefroren): ≤ 64 KB/3600 Schritte ohne Minor-GC.
- `setParam` überspringt identische Ziele (Mock-Kontext zählt 0 Aufrufe).
- `?tier`-Override wird nicht gespeichert. `medium` wird zu `auto`.

**Abnahme:**
- `?bench=core&mode=poses&tier=high&dynres=0`: Calls Haupt plus Schatten mindestens 35 % unter der Baseline aus Phase 0 (gemessen am alten high).
- Mobile: 0 Schatten-Calls.
- Neue Tier-Baselines in `perf-baseline.md`.
- `__street.perf`: Im Steady-State-Playing höchstens 12 DOM-Mutationen pro Frame und 0 `innerHTML`. Die ms-Werte sind nur informativ.
- Die Konsole ist fehlerfrei.

### Phase 4a: Performance-Architektur der Welt auf der bestehenden Karte

**Ziel:** Ein messbarer Rückgang der Draw Calls, bevor sich die Karte ändert.

- **Höhenleiter als Konstante in `src/world/heights.js`:** Straße 0,06, Block 0,10, Gehweg 0,16, Overlays wie Wege, Wasser und Streifen = Unterlage +0,02, Lamp-Pool 0,2. Dazu `surfaceHeightAt(x,z)` für Skids und Debris. Die bestehenden verdeckten Overlays werden angehoben. (GPU-R7, GPU-M5)
- **`src/world/cityMesh.js`:**
  - Merge-Pipeline für statische Teile in Chunks von 80 m. Ein Material pro Bucket, Vertex-Color, UV-Repeat im Attribut.
  - Material pro Tier: Standard bzw. Lambert auf Mobile.
  - `matrixAutoUpdate = false` plus einmal `updateMatrix()`.
  - Angewandt auf die heutige `world.js`. (GPU-R1)
- **`src/world/props.js`:**
  - InstancedMesh pro Teil, auch Laternenmast und Birne. Die Lamp-Pools laufen über `splats.js`.
  - Zerstören heißt Skala 0, `restoreObstacles()` bei `reset()`. (BUG-RESET1)
  - `markShared` für Bezirksmaterialien. Pickups als 1 InstancedMesh je Typ. Fenster als Plane. (GPU-R15)
  - Instanz-Chunks mit Bounding Sphere und `frustumCulled = true`. `smallCaster` werfen auf Low und Mobile keinen Schatten. (GPU-R10)
- **Container als OBB in eigenem Array `world.obbs`:** Kreis gegen OBB über die Transformation in den lokalen Raum (`dx,dz` um −yaw drehen, AABB-Test, Normale zurückdrehen). Container werden so nicht zu Gebäuden. (DRIVE-7)

**Neue Tests:**
- Jedes Overlay liegt über seiner Unterlage.
- `world.buildings.length` = Gebäudezahl, `world.obbs.length` = Containerstapel.
- Kreis gegen OBB: Die Längsseite blockiert nicht weiter als 0,05 m außerhalb der sichtbaren Kante.
- **`restoreObstacles` nach `reset()`:** Alle zerstörten Props sind wieder da und kollidieren.
- `countDrawables` für die Menü-Pose sinkt gegenüber Phase 3 um mindestens 60 %.

**Abnahme:**
- Bench-Posen im Pane: Menü-Orbit ≤ 300 Calls, Core-High ≤ 250/100.
- Screenshots: Hafenwasser, Parkwege und Lamp-Pools sind sichtbar.

### Phase 4b: Neue Stadt, Anker-API, Pfadsuche, Save v5

**Ziel:** Eine Stadt von etwa 640 × 640 m mit drei Straßenklassen und fünf Bezirken (Neon Core, Docks, Foundry, Old Town, Hillside Park), in der die alten Missionen weiterlaufen.

**`src/world/cityGen.js`:**
- Rein und mit Seed. Erzeugt Graph, Blöcke, Höhen, Props und Straßennamen.
- Boulevards 16 m, Avenues 10 m, Gassen 5 m, eine diagonale Achse.
- Ebenerdige, überdachte Garageneinfahrt als Deckungszone mit Flag `cover` für Sichtlinie und Hubschrauber.
- `world.js` wird zu einem dünnen Adapter auf cityGen, cityMesh und props und danach gelöscht.

**Anker-API** `world.anchors = {pois, missionPoints[district], tagSpots, bossSites, eventSpots, scannerZones, spawnNodes}`:
- **Tag-IDs sind generatorstabil:** `${district}-${n}`.
- **Kompatibilitäts-Remap** `legacyPoint(x,z)` → nächster Anker gleicher Art im zugeordneten Bezirk (downtown→core, industrial→foundry, park→hillside, harbor→docks). Damit funktionieren `data/missions.js` (z. B. Bosskoordinaten (−47,−26)), `DISTRICT_MISSION_POINTS`, POIS, Scanner und Events bis Phase 6c.

**Weitere Umstellungen:**
- `CONFIG.map.size` und alle Abhängigkeiten: Minimap-Bereich, Spawnradien, Ränder, Look-ahead der Kamera.
- **`ai/police.js` skaliert für den großen Graphen:**
  - Binär-Heap als Open List.
  - Gitter-Buckets für `nearestNode`.
  - Vorab angelegte `Float32Array`-Scores mit Generationszähler statt Reset.
  - Die Sichtlinie bleibt in Zeitscheiben.
- **Save v5** (neuer Key, kein Import von v4) mit vollständigem Schema für alle späteren Phasen:
  - `cash ≥ 0`, `unlockedCars` (leer → Standard), `selectedCarId`.
  - `upgrades: {[carId]: {engine, armor, nitro, grip}}` für Car Mastery.
  - `looks`, `unlocks`, `rep: {[district]: n}`, `districtUnlocks: {jobs, hideouts}`, `medals: {[modeId]: {[key]: rank}}`.
  - `tags: [stableId]`, `contract`, `achievements: [string]`, `bestScore`, `settingsVersion`.
  - Ghosts und Daily-Bestenliste liegen unter eigenen Keys (`streetheat.v5.ghost.<track>`, `streetheat.v5.daily`), nicht im Profil.
  - Legacy-NaN abfangen, Achievements auf Strings filtern. (BUG-SAVE1, Teil)

**Neue Tests:**
- Gleicher Seed ergibt den gleichen Hash. Alle Knoten sind erreichbar.
- Kein Prop in Gebäuden oder auf Fahrspuren.
- Für jeden Missionspunkt aus `data/missions.js` liefert `legacyPoint` eine befahrbare Position. Jede Kette ist abschließbar (Bot fährt per `nextWaypoint`).
- `findPath`: p95 < 0,3 ms über 1000 zufällige Paare, 0 Allokationen pro Aufruf nach dem Warm-up.
- Save-v5-Roundtrip mit allen Feldern. Korrupte Fälle: leere Autos, negatives Cash, NaN, unbekannte Achievements.

**Abnahme:**
- Neue Baseline pro Tier.
- Bench-Posen: Core-High ≤ 250/100, Low ≤ 160/40, Mobile ≤ 110/0.
- Stadt-Screenshots auf High und Mobile.

### Phase 4c: Verkehr auf Spuren und Recycling

**Ziel:** Der Verkehr fließt auf dem neuen Graphen und bleibt in Spielernähe dicht.

- **Spuren** (TRAF-1, vollständig): Die Spurlogik aus Phase 0 wandert auf Graph-Kanten. Rechtsverkehr mit Spur-Offset nach Straßenklasse. Look-ahead für gleiche Richtung und Querverkehr. Kreuzungen geben Vorfahrt. Spieler und Polizei sind Hindernisse.
- **Recycling** (TRAF-2):
  - Steht ein Auto 4 s, oder ist es weiter als 75 m entfernt und außerhalb des Frustums, wird das Mesh an eine Spur 45–70 m vor oder neben dem Spieler versetzt, mit `prev = cur`.
  - Seitliche Feder zurück zur Spur, Wandstrafe einmal pro Kontakt.

**Neue Tests:**
- Der Test aus Phase 0 läuft auf dem neuen Graphen: 2 Gegenverkehrsautos fahren jeweils mehr als 30 m.
- Kreuzungsszenario ohne Deadlock in 60 s.
- Recycling hält die Zahl im 90-m-Radius bei mindestens 0,6·max.
- Recycelte Autos haben `prev = cur` und liegen außerhalb des Frustums.

**Abnahme:** Headless 120 s ohne Stillstand von mehr als 2 Autos länger als 4 s. Screenshot mit fließendem Verkehr.

### Phase 4d: Verdeckung

**Ziel:** Gebäude, die die Sicht auf das Auto verdecken, werden ausgeblendet. (CAM-3)

- Die Kamera prüft das Segment Kamera→Auto per Slab-Test gegen nahe AABBs.
- **Uniform-Vertrag:** `uFadeBoxes[8]` (vec4 minX, minZ, maxX, maxZ), `uFadeHeight[8]`, `uFadeAmount[8]` (0..1, mit 6/s geglättet) und `uFadeCount`.
- **Nur Dither-Discard (Screen-Door) im Opaque-Pass**, `depthWrite` bleibt an. Die Dither-Schwelle `amount·(0,75 + 0,25·sin(time))` sorgt für den Fade. Fenster und Neon liegen im selben Chunk-Material und blenden mit aus.
- Es gibt keine Transparenz und keine Sortierung, deshalb ist das auf Mobile kostenlos.

**Neue Tests:**
- Ein Turm 4 m hinter dem Auto wird erkannt.
- Die Abbildung Slab-Test → Uniform-Arrays ist deterministisch, höchstens 8, nach Distanz sortiert.
- `amount` steigt und fällt monoton.

**Abnahme:** Screenshot beim Zurücksetzen vor einem Turm, Calls unverändert (±2).

### Phase 5: Polizei und Verkehr: Verhalten

**Ziel:** Eine lesbare, faire und gefährliche Verfolgung, die man lernen kann.

**Spawn und Pool:**
- Spawn-Warteschlange mit höchstens einem Spawn pro 0,7 s.
- Kandidaten aus `anchors.spawnNodes`, 34–70 m entfernt, nach dem Snap geprüft, außerhalb des Frustums, eher hinter oder neben dem Spieler, ausgerichtet zur Straße.
- Neue Cops bekommen `wanted.lastSeen`. (POL-2, PERF-R4, PERF-2)
- Pool pro `unitType`. Prewarm aller `POLICE_LOOKS` mit **`renderer.compileAsync` hinter dem Ladebildschirm**. Roadblock-Pool mit 4, geteilte Geometrie. (PERF-R4, PERF-R13)

**Kollisionen:** Phase 5 ergänzt **Cop↔Cop** (O(P²), höchstens 120 Paare) und **Cop↔Verkehr in beide Richtungen**. Spieler↔Cop kommt aus Phase 1. (POL-1, SIM-R12)

**Kontakt und Rollen:**
- Kontaktschaden nur bei `relVn < 0`, nicht von abziehenden Cops. PIT nur bei einem Treffer im hinteren Viertel. (POL-R2, POL-R1)
- Rollen nach `along`/`lateral`. Intercept-Vorhalt nur für pincer, block-ahead und flank, mit `ttI` pro Rolle. Der Van setzt die Sperre 30 m vor dem Spieler, nur von vorn. (POL-5, POL-R1)
- `clampToRoad`, Flanke ±2,2 m. Ohne dicke Sichtlinie fährt der Cop Wegpunkte. Wandreibung einmal pro Kontakt. Steckenbleiben: 0,5 s zurück, dann zum Wegpunkt. Der Wallhack `dist < 10` entfällt. (POL-3)

**Fahren:**
- Kurvenbremse `0,45 + 0,55·cos(err)` und Ankunftsregler für die Formationsrollen. (POL-4)
- Untergrundfaktor und Obstacle-Push-out für Cops. (POL-R4, POL-7)

**Suche und Abzug:**
- Gemeinsames `wanted.lastSeen {x,z,vx,vz,t}`, Suche mit Vorhersage und wachsendem Fächer. `nextWaypoint` wählt den Endpunkt in Fahrtrichtung. (POL-6)
- Abzug über `leaveNode` außer Sicht, Despawn außerhalb des Frustums nach 1,5 s. Abziehende Cops zählen nicht gegen `maxCount`. Druckwellen über `wanted.bonusUnits` (≤ 2, 12 s). (POL-10, POL-R3)
- `scramble` setzt `blindTimer` auf 1,6 s. Patrouillenzustand für Heat 0. (POL-8)
- `pickSirenTargets(police, player, out)` schließt unaufgedeckte und abziehende Cops aus, beim Glow und bei der Sirene. (POL-9, AUD-M1)

**Gefahren:**
- Spike-Abstand `clamp(v·(warn+1,2), 30, 70)` auf dem Knoten in Fahrtrichtung, während der Warnung halbtransparent sichtbar.
- Roadblock mindestens 55 m oder außerhalb des Frustums, Aufbau über 0,6 s. Verkehr staut sich davor. (HAZ-1)

**Hubschrauber** (HELI-1): Zustände track, lost und reacquire, höchstens 15 m/s. Der Kegel schwenkt sichtbar und schreibt `lastSeen`. Der No-op `updateWanted(5)` entfällt.

**Scoring** (TRAF-3, GP-NM1, SCORE-1): Near-Miss und Close Call zählen erst beim Verlassen der Zone und ohne Kontakt dazwischen. Relativgeschwindigkeit > 7 und vorwiegend seitlich. Nicht beim Verfolgtwerden, die Belohnung skaliert mit der Nähe.

**Verkehr weicht Sirenen aus:** Ist ein CHASE-Cop innerhalb von 20 m hinter einem Auto, wechselt es an den Rand.

**Szenario `?scenario=boxin&seed=1337`:** Der Spieler steht in einer Sackgasse, 3 Cops nähern sich, N headless Schritte laufen vor dem Screenshot.

**Neue Tests:**
- 200 Spawns mit Spieler am Rand: alle mindestens 30 m entfernt, nicht in Gebäuden, **nicht im Frustum**.
- Zwei überlappende Cops sind nach 1 Update mindestens 0,9·Σr auseinander.
- **POL-R2:** Auseinanderfahren mit `relVn > 0` macht 0 Schaden. Abziehende Cops machen 0 Schaden.
- **POL-R3:** Eine Druckwelleneinheit ist im Folgeframe nicht `leaving`.
- **POL-4:** Im 90°-Knick ist das Cop-Tempo am Scheitel ≤ 0,6·chaseSpeed.
- **POL-7:** Ein Prop-Kontakt dreht pro Frame höchstens 0,1 rad, der Cop liegt danach außerhalb des Props.
- **POL-R4:** Ein Cop auf Gras fährt ≤ 0,8·chaseSpeed.
- **HELI-1:** 1,2 s in Deckung ergeben den Zustand `lost`.
- **HAZ-1:** Ein Roadblock spawnt nicht im Frustum.
- Kontakt erhöht `closeCalls` nicht. Rammen zahlt keinen Near-Miss.
- `nextWaypoint` mitten im Segment liefert keinen Knoten hinter der Fahrtrichtung.
- Rollenziele tail/ram/pit haben `along < 0`.
- Ein Spike wird erst scharf, wenn der Spieler noch mindestens 8 m davor ist.
- `pickSirenTargets` filtert korrekt.
- **Allokationsrate inklusive Spawns** über 3600 Schritte Heat 5: ≤ 256 KB ohne Minor-GC. (TEST-1/ai)

**Abnahme:**
- Headless Heat 5 über 120 s: Cop-Überlappung über 0,3 m in höchstens 2 % der Schritte, kein Spawn im Frustum, Spike-Quote bei 20 m/s > 0.
- Boxin-Screenshot im Pane.

### Phase 6a: Architektur-Schnitt ohne Verhaltensänderung

**Ziel:** `systems.js` wird aufgelöst. Das Verhalten ist nachweislich identisch.

- **Golden-Run:** Vor dem Umbau wird `stateHash()` nach 3600 Schritten mit Seed 1337 und Skript-Input notiert, nach dem Umbau muss er identisch sein.
- **`src/core/`:**
  - `eventBus.js`.
  - `screens.js` mit `menu|playing|paused|garage|results` und `isSimulating()`. Steuert `inert`, Fokus und `activeElement.blur()` beim Wechsel nach playing. (FLOW-P, BUG-R4, BUG-UI1, UX-R5)
  - `modes.js` (`enter/update/exit/hud`).
  - `notify.js` mit Prioritäten `critical|info|flavor`, Dedupe-Key, höchstens 3. **Adapter:** Der oberste Toast wird in das bestehende `#status` gerendert, die 76 `setStatus`-Stellen werden umgestellt. (UX-STATUS-1)
- Die restlichen `Math.random`-Aufrufe der Simulation laufen über `rng.js`.
- **`src/game/`:** hazards, events, helicopter, pickups, profile, economy, vehicleVisuals, tags. Statt Reihenfolge-Abhängigkeiten gibt es `ctx.systems` mit Lazy-Lookup. Es gibt nur noch eine `upgradeCost`. (HEALTH-1)
- `resetRunState(state)` wird als reine Funktion extrahiert, zunächst mit identischer Wirkung.

**Neue Tests:**
- Golden-Hash ist gleich.
- `screens`-Übergänge.
- **UX-R5:** Ein versteckter Drawer ist `inert`. Space auf einem fokussierten Garage-Button löst im Spiel keinen Klick aus.
- Ein critical-Toast wird nicht von flavor ersetzt. Der Dedupe-Key aktualisiert statt zu stapeln.

**Abnahme:** `systems.js` hat weniger als 300 Zeilen Verdrahtung. Pane-Smoke ohne Konsolenfehler.

### Phase 6b: Run-Loop „Eine Nacht“, Heat, Exploits

**Ziel:** Ein Run hat Einsatz, Heat entsteht durch Verhalten und Flucht verlangt Können.

**`src/game/run.js`** (rein) (GP-STAKES-1):
- `run.loot` ist ungesichert. Gebankt wird im Versteck, nur außerhalb von CHASE.
- **Bust:** mindestens 2 Cops innerhalb von r+1,5 und v < 4 m/s. Nach 2,5 s ist man busted, die Beute ist weg.
- **Wrecked:** 25 % der Beute bleiben.
- **Morgengrauen** bei `time.cycle = 2`: alles gebankt +10 %.
- Neustart verfällt die Beute. R muss 0,8 s gehalten werden, die Ziffern-Autowahl gibt es nur in der Garage. (INPUT-HOTKEYS)

**Exploits:**
- **Safehouse:** Bestechung 150·Level, nur ungesehen und einmal pro Cooldown. Verstecken heißt Decay ×2, wenn ungesehen und v < 2. Clean Escape startet einmalig bei Level 4 und zählt nur natürlichen Decay. (GP-EXPL-SAFEHOUSE)
- **Garage:** Reparatur kostet Cash. Regeneration 0,4 HP/s, nicht unter 25 %. (GP-EXPL-GARAGE)
- **EMP und Intel:** EMP betäubt 4 s, die Heat bleibt, der Decay geht auf 50 %. Intel deckt 8 s lang auf. Gewichtung nach Heat, höchstens 1 EMP und 2 Intel. (GP-EMP-ESCAPE)
- **Provoke** nur auf `source === 'pickup'`. Anzeige gleich Auszahlung. (GP-EXPL-PROVOKE)
- **Sperrung:** kleiner Radius bzw. Wertung beim Durchfahren. Die Barrieren bleiben bis zum Ende der Lebenszeit, mit Cooldown und Push-out. (BUG-CLOSURE-UNREACHABLE, GAME-CLOSURE)

**Heat durch Verhalten** (GP-HEAT-1):
- Heat 0 mit 2 Patrouillen.
- Zeugen-Regeln: Rasen über 0,85·vmax für 1,5 s, Nitro, Prop zerstört, Cop gerammt.
- Cop rammen ab Heat 1 gibt +1 mit 10 s Cooldown.
- `minimumHeat` als Trigger (`onCargo|onStart`).

**Reset und Profil:**
- `resetRunState` setzt jetzt auch tier, `combo.best`, Hubschrauber, crashLog und den Wetter-Timer zurück.
- **`updateWeather` zählt nur bei `isSimulating()` herunter.** `runStartBest` für Rekorde. `resetProfile` setzt Score und Contract zurück. (BUG-RESET2, BUG-SCORE1, BUG-SAVE1)
- `persistProfile` nur bei echten Profiländerungen. (SAVE-R15)

**Minimaler HUD-Adapter:** Beute und Bust-Leiste erscheinen im bisherigen „Auto“-Chip, Fluchtstatus GESEHEN/SUCHE im Fahndungstext. So sind sie im Pane prüfbar.

**Neue Tests:**
- Bust nach 2,5 s mit 2 Cops und v = 2. Kein Bust bei v = 6.
- Busted lässt `cash` unverändert. Banken erhöht `cash`.
- 18 s im Safehouse während CHASE senken die Heat nicht.
- Clean Escape ist nicht per EMP oder Safehouse erreichbar.
- **GP-EMP-ESCAPE:** EMP senkt die Heat nicht, die Cops fahren nach 4 s weiter.
- **BUG-CLOSURE:** Erreicht man die Barriere, ist sie noch in `hazards`, und der Kontakt hat einen Cooldown.
- 60 s pausiert lassen `weather.timer` unverändert.
- `resetRunState` stellt alle verschmutzten Felder wieder her.
- `newRecord` ist nach einem Run über dem alten Rekord wahr.
- Provoke wirkt nicht auf Job-Cash.
- Ein Zeuge bei Heat 0 hebt auf 1.

**Abnahme:** Ein headless Bot-Run endet mit Seed deterministisch je einmal per Morgengrauen, Bust und Wrecked.

### Phase 6c: Jobs, Economy, Stil-System

**Ziel:** Jobs, die man wählen will, und eine Economy, die zum Spiel passt.

**`data/jobs.js`** mit `resolveMission`-Muster: Kurier, Getaway, Heist, Konvoi-Überfall, Auto auf Bestellung. Die Ziele sind direkt Anker, der Kompatibilitäts-Remap aus 4b entfällt.
- **Bosse** über den `bossCounter` aus Phase 0, jetzt als eigene Job-Stufe. Jeder Job ist auswählbar, die Auswahl-UI folgt in Phase 7. (GP-DEAD-MISSIONS)
- **Fehlschlag:** Dieselbe Stufe wird neu gewürfelt. Der erste Retry ist gratis über die Interaktionstaste (`poiClaimedByMission` mit `failed`). Ketten-Bonus nur ohne Fehlschlag. Ein Fehlschlag gibt Heat +1 und setzt die Combo zurück. (GP-FAIL-1, INPUT-RETRY-X)
- **Timer** `pathLength/(0,6·vRef) + slack`, Quick-Finish bei 30 %. (BAL-TIMER-1)
- **Abgabe** nur bei v < 5 in der Zone. Weiterpushen per eigener Taste. Ziele sind Bezirkspunkte plus Versteck. (GP-HOTDROP-1)
- **Getaway** mit Phase „abhängen“ (3 s SEARCH) vor „raus“. (GP-ESCAPE-MISSION)
- **Blockade-Boss:** Der Durchbruch entfernt den Blocker, der Checkpoint liegt 7 m dahinter. (BUG-BOSS-BLOCKADE)
- **Rennen** per E starten, der Job-Timer pausiert. Nur Platz 1 und 2 zahlen, es gibt Startgeld. (GP-OVERLAP-RACE, BAL-RACE-LAST)
- **Konvoi** braucht 3 Treffer und erzeugt Heat. Job-Cash-Faktor 0,5. `RUN_ASSUMPTIONS` mit Rennen, Tags und Escape. (BAL-REWARD-1)
- **Startbezirk** ist der mit dem niedrigsten Ruf oder wählbar. (PROG-DISTRICT-1)
- **Tag-Contracts pro Bezirk** mit stabilen IDs. Nicht mehr erfüllbare Contracts verfallen. (BUG-CONTRACT-TAGS)

**Stil-System in `scoring.js`:** Drift, Near-Miss, Windschatten und Kette füllen Nitro, ohne Auto-Regeneration. `state.popups` hat 2 Einträge. (UX-POPUP, Logik)

**Gestrichen:** Scanner-Zonen, „Letzte Chance“, parallele Events (höchstens 1 neben dem Job), Garage-Hotkey im Spiel.

**Neue Tests:**
- Über die Stufen 1..48 wird jeder Job gewählt.
- Timer/Pfad im Bereich. Kein Ziel auf der Garage.
- **GP-HOTDROP-1:** Durchfahren mit 15 m/s macht die Abgabe nicht scharf.
- **GP-OVERLAP-RACE:** Kein Auto-Start, der Job-Timer pausiert.
- **BUG-BOSS-BLOCKADE:** Durchbruch mit 14 m/s, der Blocker ist entfernt, `collisionCount` = 0.
- Ein durchschnittlicher Job zahlt mindestens das durchschnittliche Event.
- Der Tag-Contract verfällt, wenn zu wenige Tags übrig sind.
- Der Ketten-Bonus fällt nach einem Fehlschlag weg.

**Abnahme:** Der Bot-Run aus 6b läuft mit Jobs weiter deterministisch. Im Pane: Job abgeben, Retry per E.

### Phase 7: HUD, Menüs, Mobile-UX

**Ziel:** Beim Fahren höchstens 15 Datenpunkte, eine lesbare Flucht und vollständige Unterstützung für Touch und Gamepad.

**Grundlage `src/ui/`:**
- Komponenten pro Screen auf Basis von `dom.js`.
- `styles.css` mit Tokens: Typo mindestens 11 px, `tabular-nums`, System-Font-Stack, nur Token-Farben, deutsche Texte. (UX-TYPO-CONSISTENCY)
- Motion-Tokens (`--t-fast 120ms`, `--t-screen 240ms`). Screen-Übergänge per Opacity und Transform, bei reduzierter Bewegung abgeschaltet.

**HUD:**
- Tacho mit Nitro unten rechts.
- Heat oben mittig mit Flucht-Leiste `decay/heatDecayDelay`, GESEHEN/SUCHE und „In Deckung“. (UX-ESCAPE-1, HUD-OVERLOAD-1)
- Bust-Leiste, Beute, Stil-Multiplikator.
- Toasts oben mittig. Der Adapter aus 6a entfällt.
- Ohne Rev-Ring, Auto-Chip, Best und POI-Zeile.

**Job-Panel:**
- Titel, eine Zielzeile, großer Timer mit `.urgent` unter 10 s.
- Fortschritt bzw. Zweischritt-Anzeige. Bonus nur 4 s nach einer Änderung.
- Fehlschlag als Zustand mit Retry-Prompt und Countdown. (UX-MISSION-PANEL, UX-R3, UI-2)

**Telefon-Menü (Jobwahl):** Halten von Tab bzw. Pad-Select bzw. Touch-Button öffnet eine Liste mit 3 Jobangeboten (Typ, Ziel-Bezirk, Lohn, Mindest-Heat). Die Auswahl startet den Job.

**Ergebnis-Screen (`results`):** Count-up von Beute, Bank, Score und Ruf, Fortschrittsbalken zum nächsten Auto bzw. Bezirks-Tier. Von hier geht es zu Neustart, Garage (zurück zum Ergebnis) und Menü.

**Rennen:** `#raceChip` mit P, CP und Zeit, das Job-Panel wird gedimmt. (GAMEPLAY-RACE-HUD)

**Minimap unten links:**
- Ausrichtung passend zum Kameramodus über `worldToMinimap`.
- Randpfeil zum Ziel, Heli-Glyphe getrennt.
- Straßen als Bänder, Gebäude-Cache, DPR und ResizeObserver.
- Cops nach Zustand eingefärbt, Suchring um `lastSeen`.
- (BUG-MINIMAP-ARROW, UX-MINIMAP-READ, UX-1, POL-9)

**Popups:** Typen bounty, fail und race gestylt, bei 22 % Höhe. (UX-POPUP)

**Eingabe-Glyphen:** `src/inputGlyphs.js` mit `promptKey(action)` für alle Prompts, das Onboarding und die Steuerungsliste. (INPUT-RETRY-X)

**Onboarding:** als erster Job, Esc halten oder das Pause-Menü überspringt, Tipps oben. (UX-ONBOARDING)

**Mobile:**
- `body.touch`, ein zusammengeführter 640-px-Block, die Combo bleibt sichtbar.
- `viewport-fit=cover` und safe-area.
- Querformat bei `max-height: 500px`: Stick 104 px, Buttons 48 px.
- Der Pause-Button aus Phase 0 wird ins Layout integriert.
- (MOBILE-TOUCH-1, UX-R1)

**Garage als Vollbild:**
- Vorschau per Scissor mit Layer, nur bei Änderung, Leerlauf 20 fps. Welt dahinter mit 30 fps ohne Bloom, eigene Material-Klone, `compileAsync`. (GPU-R11, PERF-R14, PERF-GARAGE-PREVIEW, GPU-M3)
- Tabs mit LB/RB, Fokus-Wiederherstellung, Esc, rechter Stick dreht, Geisterbalken, „Gewicht“ richtig herum, Ablehnung direkt in der Karte. (UX-GARAGE, UX-R2)

**Menüs:**
- Das Hauptmenü nutzt eine Dachkamera-Pose über Neon Core statt des Orbits, ohne neue Geometrie.
- Primärfokus beim Öffnen, „Profil löschen“ in den Einstellungen.
- Mute nur in Pause und Menü. Ton-Hinweis, solange der Kontext nicht läuft. `unlock()` greift auch bei `interrupted`.
- (UX-MENU-FLOW, BUG-MUTE-OVERLAP, AUD-18)

**Einstellungen:** `body.reduced-motion`, HUD-Größe 90/100/115, Vollbild, Minimap-Ausrichtung, Grafik „Auto“, Bildrate begrenzen. (UX-SETTINGS)

**Pad-Test-Stub:** `navigator.getGamepads` liefert ein Fake-Pad, das eine D-Pad- und A-Sequenz über `PAD_TO_LOGICAL` sendet. Nach jeder Garage-Auswahl wird `document.activeElement` geprüft.

**Neue Tests:**
- `worldToMinimap` im Chase-Modus: Bei r = 0 zeigt die Fahrtrichtung nach oben.
- Zielpfeil am Rand.
- `promptKey` für Tastatur, Pad und Touch.
- Toast-Queue.
- Fokus-Wiederherstellung per Schlüssel.
- Höchstens 15 HUD-Datenpunkte im Zustand playing.
- Ergebnis-Count-up endet auf den exakten Werten.
- Das Telefon-Menü bietet 3 gültige Jobs an.

**Abnahme:**
- Pane-Screenshots bei 1920×1080, 1280×720, 390×844 und 844×390. Keine Überlappung (Skript mit `getBoundingClientRect`), Pause per Touch erreichbar.
- Pad-Stub-Durchlauf durch die Garage ohne Fokusverlust.
- **DOM-Zähler:** höchstens 12 Mutationen pro Frame und 0 `innerHTML` im Steady-State-Playing.

### Phase 8: Neon-Noir-Look mit Ausweichlösungen pro Tier

**Ziel:** Der Look aus der alten Fassung, aber nur im Rahmen des Budgets.

**Output-Pass:** `GradeOutputPass` mit LUT als 32³-3D-Textur, Korn, Lens-Dirt auf der Bloom-Textur, Vignette und FXAA. Radiale Unschärfe bei Nitro nur auf High (6 Taps). Auf Mobile kommen nur LUT und Vignette als Material-Chunk dazu. Es gibt keinen zusätzlichen Pass.

**Nasse Straßen:** High bekommt eine planare Spiegelung mit ½ Auflösung, nur für die Emissive-Ebene. Low und Mobile bekommen Reflexions-Splats als neuen Typ in `splats.js`.

**Neue Splat-Typen:** Scheinwerferkegel (Desktop), Blaulicht-Flackern, Schaufenster, Ziel-Marker. Weiter höchstens 2 Draws.

**Ziel und Sicht im 3D-Raum:**
- **Ziel-Lichtsäule** als ein additiver Zylinder mit Scroll-Shader und **Boden-Chevrons** (Splats) entlang der nächsten 3 Wegpunkte.
- **Sichtkegel der Cops**: Splat-Fächer in Zustandsfarbe, nur für Cops mit Sichtlinie innerhalb von 40 m, höchstens 6.

**Weitere Elemente:**
- Env-Map über `PMREMGenerator.fromScene` aus einer Neon-Box, nur auf reflektierenden Materialien.
- Gebäude-Shader:
  - prozedurale Fenster mit Flackern
  - Dachinhalte als Instanzen
  - Kantenleisten
  - höchstens 12 Hologramme
  - Dampf und Regenringe auf High und Low, auf Mobile nur Regenstriche
- Fahrzeuge:
  - Leuchtstreifen über ein Emissive-Material
  - Lichtspuren für den Spieler plus höchstens 4 Cops (Mobile nur Spieler)
  - Neue Silhouetten nur, wenn ein NPC höchstens 9 Draws behält und LOD 2

**Neue Tests:**
- Tier-Matrix: keine Spiegelung auf Mobile.
- Composer auf Desktop höchstens 3 Passes, auf Mobile ohne Bloom 0.
- Lichtspur-Pool fest. Ziel-Chevrons ≤ 3.
- Sichtkegel nur für Cops mit Sichtlinie.

**Abnahme:**
- Bench-Calls gegenüber Phase 7 höchstens +15 auf High und +5 auf Mobile.
- Screenshots von Regen, Neon und Ziel auf High und Mobile.

### Phase 8b: Die Stadt aus Blender

Autos, Personen, Gebäude und Straßenobjekte als Modelle aus Blender, in sechs Teilphasen mit je einem Commit. Der ganze Plan steht in [2026-12-22-phase-8b-blender.md](2026-12-22-phase-8b-blender.md).

### Phase 9: Audio

**Motor** in `src/engineSim.js` (rein):
- Gänge mit Hysterese 0,92/0,32 und 0,25 s Sperre, Drehzahl aus Gas und Schlupf, Gangkarte aus `spec.maxSpeed`.
- `gears` pro Ton, Elektro mit 1 Gang. Sanfter Tonwechsel.
- Zündimpulse, Turbo-Abblasen, Fehlzündungen bei niedriger HP, Nitro-Zündung.
- (AUD-2, AUD-16, AUD-10)

**Reifen:** Bandpass-Rauschen plus AM, Bremsquietschen, Rollgeräusch, Untergrund, nasses Zischen. (AUD-8)

**Sirenen:** 3 Stimmen nach `pickSirenTargets` mit eigenem Pan, Filter und Doppler. Dämpfung für Cops hinter dem Spieler und per `setOcclusion` ohne Sichtlinie. Musik in SEARCH ausgedünnt. Equalpower-Panning. (AUD-4, AUD-M2)

**Mix:** mix → master → Safety-Limiter (−3 dB), Glue nur auf der Musik, `duck()`. Hall auf High und Low. Pause-Tiefpass auf der Musik. (AUD-7, AUD-19)

**Musik:** A/A′/B/Fill über 8–16 Takte, Varianten pro Bezirk, eigene Ebene für Heat 5. Wechsel an Takt- bzw. Phrasengrenzen, verpasste Steps werden verworfen. (AUD-5, AUD-6, AUD-M4)

**Ereignisse:**
- Near-Miss als Whoosh mit Streak, eigener Checkpoint-Chime. (AUD-9)
- Crash-Material, kraftbasierter Cooldown. (AUD-13)
- Gerichtete Warnungen. (AUD-15)
- Noise-Offset begrenzt. (AUD-17)
- Ambience. (AUD-M3)
- **Stinger für Busted, Entkommen (CHASE→CLEAR) und Morgengrauen**, jeweils mit `duck()`.

**Polizeifunk** über `speechSynthesis` mit Straßennamen aus dem Seed, auf Mobile standardmäßig aus.

**Neue Tests** (Mock-Kontext, headless):
- `stepEngine` pendelt bei ±0,01 nicht. Drehzahl steigt mit Gas bei v = 0.
- Jeder Ton hat `gears ≥ 1`.
- Heat 5 liegt über Heat 4 auf mindestens einer Ebene. Arrangement ≥ 8 Takte (der Test zur 4-Takt-Schleife wird angepasst).
- Der Bezirkswechsel greift erst bei `inBar === 0`. Resync verwirft Steps.
- **Unveränderter Zustand ergibt 0 `setTargetAtTime`-Aufrufe** pro `update`.
- **AUD-1-Regression** mit dem neuen Graphen: hidden → `suspend`, visible → `resume`.
- Jeder Stinger löst genau einen `duck()` aus.

**Abnahme:**
- Im Pane mit `?audiotest`: Der F3-Zähler für Automationen bleibt bei Stillstand nahe 0.
- Hören kann nur bei dir geprüft werden.

### Phase 10: Modi I (über das Modus-Interface)

1. **Drift Gauntlet** in der Foundry: Zonen, Linienbewertung, Medaillen in `profile.medals`.
2. **Time Trial mit Ghost:** `Float32Array` mit x, z und rot bei 20 Hz unter einem eigenen Key, Ghost als 1 Mesh.
3. **Daily Run:** Datum als Seed, lokale Bestenliste unter eigenem Key.
4. **Bomb Run:** Tempo-Untergrenze, Nitro-Pickups.
5. **Paint the City:** Render-Target am Boden mit 1024² auf High und 512² sonst, Aktualisierung mit 20 Hz, KI-Crews.

- **Tests:** Ghost deterministisch, Daily-Seed stabil, Bomb-Schwelle, Prozentzählung beim Einfärben. Die Save-v5-Felder bleiben kompatibel, es gibt keine neue Formatversion.
- **Abnahme:** Jeder Modus ist headless startbar und beendbar, Bench im Budget.

### Phase 11: Modi II und Showcase

6. **Cop Mode:** KI-Raser, gleiche Rollen-Logik umgekehrt.
7. **Replay und Kill-Cam:** 20-s-SoA-Ringpuffer, automatisch bei Bust oder Wrecked.
8. **Clip-Export:** `captureStream` plus `MediaRecorder` mit Feature-Erkennung, Web Share.
9. **Fotomodus:** freie Kamera, Filter, PNG. Tiefenunschärfe nur auf High.
10. **Mobile-APIs:** Gyro mit Erlaubnis, Vibration, Fullscreen, Wake Lock.

- **Tests:** Speicher des Replay-Puffers konstant über 10 min, Endbedingungen im Cop Mode.
- **Abnahme:** Replay läuft im Pane, `MediaRecorder` wird sauber übersprungen, wenn er fehlt.

### Phase 12: Meta, Balancing, Abschluss

- **Progression:**
  - Ruf pro Bezirk schaltet Jobs, Verstecke und Autos frei. Car Mastery über `upgrades[carId]`, Medaillen schalten Looks frei.
  - Fuhrpark-Ziel gleich `CAR_MODELS.length`, Belohnung etwa 3000. (BUG-ACH-GARAGE, DATA-ACH)
- **Economy-Simulation** gegen die Preise.
- **Doku:** README, `architecture.md`, `perf-baseline.md` mit Endwerten.
- **Tests:** Achievement-Ziele passen zu den Daten, Runs pro Auto im Zielbereich, v5-Roundtrip mit Mastery und Medaillen.
- **Abnahme:** Abschlussbericht laut Prüfung.

### Nicht enthalten / Folgeideen (werden im Bericht genannt)

- **Splitscreen Cops & Robbers:** nur Desktop-High, zwei Kameras per `setScissor`.
- **Eigene OFL-Schriften:** nur mit deiner Freigabe für Datei, Quelle und Lizenz. Bis dahin der System-Font-Stack.
- **Hochstraßenring, Rampen, Sprünge, Tunnel als zweite Ebene:** Das bräuchte y-Physik und Kollision, Graph und Sichtlinie mit Ebenen.
- **Hauptmenü als eigene 3D-Dachszene mit Set-Dressing:** Umgesetzt ist nur die Dachkamera-Pose.

---

## Prüfung

**Pro Phase und Teilphase (Pflicht vor jedem Commit):**
1. `npm test` ist grün, einschließlich der neuen Tests der Phase und der Allokationsrate ab Phase 3.
2. `npm run build` läuft fehlerfrei. Die Bundle-Größe wird notiert.
3. Browser-Pane (`preview_start street-heat`, URL mit `?seed=1337&dynres=0&audiotest`):
   - Skriptfahrt über `__street.runtime.update(1/60, fakeInput)`, Konsole ohne Fehler, Screenshots der betroffenen Bereiche.
   - `?bench=<menu|core|docks>&mode=poses&tier=<…>` für 3 Szenen × 3 Tiers (vor Phase 3: alt low/medium/high).
   - Calls und Dreiecke liegen im Budget, die Werte werden in `docs/perf-baseline.md` fortgeschrieben.
   - Es werden keine FPS gemessen, weil das Pane in Software rendert.
4. Die Abnahmekriterien der Phase werden geprüft. Was nicht erreicht ist, steht im Commit-Text und im Bericht.
5. Ein Commit auf `develop` mit Präfix `feat(04a):` bzw. `fix(00):`. **Kein Push.** Reihenfolge der Commits: 00, 01, 02, 03, 04a, 04b, 04c, 04d, 05, 06a, 06b, 06c, 07, 08, 08b-1 bis 08b-6, 09, 10, 11, 12.

**End-to-End (nach Phase 12):**
- **Bot-Läufe:** Ein headless Bot spielt 3 Nächte mit Seed 1337 und endet je einmal mit Bust, Wrecked und Morgengrauen. Geprüft werden Cash-Bilanz, Save-v5-Roundtrip, keine Fehler und die Allokationsrate.
- **Bench-Matrix:** 3 Szenen × 3 Tiers, Baseline (Phase 0 bzw. 3 bzw. 4b) gegen Endwerte bei Calls und Dreiecken. Die ms-Proxies sind informativ.
- **Viewports und Eingabewege:** 4 Viewport-Größen ohne Überlappungen. Pause, Retry, Garage, Abgabe und Jobwahl über Tastatur, Pad-Stub und Touch-Events.
- **Ehrlicher Bericht:**
  - Klar getrennt: Was gemessen ist (Calls, Dreiecke, DOM-Zähler, Automationszähler, Allokationsrate, Tests) und was nur auf deiner Hardware prüfbar ist (echte FPS auf iGPU und Handy, Fahrgefühl, Klang).
  - Eine Anleitung für `?bench=core&mode=flight&tier=…` auf deinem Gerät mit Zielwerten.
  - Die Folgeideen aus „Nicht enthalten“.

---

## Anhang A: Befund → Phase

Schwere: K = kritisch, H = hoch, M = mittel, N = niedrig. TEST-1 kommt dreimal vor und ist mit /phys, /ai und /code unterschieden. „0/x“ heißt: Notfall-Fix in Phase 0, vollständige Lösung in Phase x.

| ID | Kurztitel | Schwere | Phase |
|---|---|---|---|
| DRIVE-1 | Geschwindigkeit dreht mit, kein Schräglauf | K | 1 |
| DRIVE-2 | Grip-Formel invertiert | H | 1 |
| DRIVE-3 | Space+W-Drift-Exploit | H | 1 |
| DRIVE-4 | Wandschaden pro Schritt | H | 1 |
| DRIVE-5 | Keine Render-Interpolation | H | 2 |
| DRIVE-6 | Harter Tempo-Clamp | M | 1 |
| DRIVE-7 | Hitboxen zu groß (Gebäude, Container, Auto) | M | 1/4a |
| DRIVE-8 | Wandgleiten richtet nicht aus | M | 1 |
| DRIVE-9 | Props kosten 50 % Tempo | M | 1 |
| DRIVE-10 | Handbremse bremst stärker | M | 1 |
| DRIVE-11 | Drehen auf der Stelle | M | 1 |
| CAM-1 | Kamera folgt Ausrichtung | M | 2 |
| CAM-2 | Look-at ungeglättet | M | 2 |
| CAM-3 | Keine Verdeckung | M | 4d |
| DRIVE-12 | Körpertrennung fehlt | N | 1/5 |
| CAM-4 | Kamera-Tempobezug | N | 2 |
| DRIVE-13 | Analoglenkung ohne Kurve | N | 1 |
| GP-NM1 | Near-Miss vor dem Crash | N | 5 |
| TEST-1/phys | Physik-Tests kopieren Fehler | M | 1 |
| DRIVE-M1 | Drift-Popup feuert nie | M | 1 |
| DRIVE-M2 | Gier-Kicks teleportieren | M | 1 |
| DRIVE-M3 | Paralleler Kontakt als Frontalcrash | M | 1 |
| DRIVE-M4 | Verkehr schiebt in Gebäude | N | 1 |
| DRIVE-M5 | Nitro rückwärts | N | 1 |
| GPU-R1 | ~575 Einzel-Meshes | H | 4a |
| GPU-R2 | MSAA erreicht Szene nicht | H | 3 |
| GPU-R3 | 5 Punktlichter | H | 3 |
| GPU-R4 | Tiers sparen kaum | H | 3 |
| GPU-R5 | Schatten-Snap 2048 | M | 3 |
| GPU-R6 | 3 Fullscreen-Passes | M | 3 |
| GPU-R7 | Verdeckte Overlays | M | 4a |
| GPU-R8 | Transparenz bei Opazität 0 | N | 3 |
| GPU-R9 | NPC ~19 Calls | M | 3 |
| GPU-R10 | Zu viele Schatten-Caster | N | 3/4a |
| GPU-R11 | Garage-Readback synchron | M | 7 |
| GPU-R12 | Rauch als 64 Sprites | M | 3 |
| GPU-R13 | Himmel im Gameplay | N | 3 |
| GPU-R14 | Far-Plane zu weit | N | 3 |
| GPU-R15 | Materialien pro Spawn | N | 4a |
| GPU-R16 | Backdrop-Blur im HUD | N | 3 |
| GPU-M1 | IBL auf allen Materialien | M | 3 |
| GPU-M2 | HUD-innerHTML pro Frame | M | 3 |
| GPU-M3 | Garage wechselt Programme | N | 7 |
| GPU-M4 | Pause rendert weiter | N | 3 |
| GPU-M5 | Skids unter Blockflächen | N | 4a |
| PERF-R1 | Keine Interpolation (CPU) | H | 2 |
| PERF-R2 | HUD innerHTML, Garage-Rebuild | H | 3 |
| PERF-R3 | ~45 ungecachte HUD-Writes | M | 3 |
| PERF-R4 | Polizei-Spawn-Burst | M | 5 |
| PERF-R5 | NPC-Doppel-Scheinwerfer | M | 3 |
| PERF-R6 | Allokationen pro Frame | N | 3 |
| PERF-R7 | Minimap/Tacho voll neu | N | 3 |
| AUDIO-R8 | Doppler aus Frame-Differenz | N | 2 |
| PERF-R9 | ~23 Automationen/Frame | N | 3 |
| PERF-R10 | 9 Blur-Regionen | M | 3 |
| PERF-R11 | Partikel shift/splice | N | 3 |
| SIM-R12 | Keine Cop-Cop-Trennung | M | 5 |
| PERF-R13 | Pickups/Roadblocks eigene Geometrie | N | 4a/5 |
| PERF-R14 | Garage-Readback 30 Hz | N | 7 |
| SAVE-R15 | Profil alle 2 s | N | 6b |
| SIM-M1 | Gefahren ohne Cooldown | K | 0 |
| PERF-M2 | Regen im Fixschritt | N | 2 |
| GP-STAKES-1 | Run ohne Einsatz | H | 6b |
| GP-EXPL-SAFEHOUSE | Safehouse gratis, Bestechung | H | 0/6b |
| GP-EXPL-GARAGE | Gratis-Reparatur, Hotkey | H | 0/6b |
| BUG-GARAGE-E | Garage verschluckt E | M | 0 |
| GP-FAIL-1 | Scheitern ohne Folgen | M | 6c |
| GP-HEAT-1 | Heat geskriptet | M | 6b |
| UX-ESCAPE-1 | Fluchtstatus unsichtbar | M | 6b/7 |
| BUG-CONTRACT-TAGS | Tag-Contracts falsch | M | 6c |
| BAL-REWARD-1 | Missionen zahlen zu wenig | M | 6c |
| BAL-TIMER-1 | Timer zu lang | M | 6c |
| GP-HOTDROP-1 | Hot-Drop per Vorbeifahren | M | 6c |
| GP-OVERLAP-RACE | Rennen per Vorbeifahren | M | 6c |
| BUG-BOSS-BLOCKADE | Blockade auf Checkpoint | M | 6c |
| GP-ESCAPE-MISSION | Escape ohne Abhängen | M | 6c |
| BAL-ARMOR-1 | Rüstung mehrfach | M | 1 |
| PROG-DISTRICT-1 | Start immer Downtown | N | 6c |
| GP-EXPL-PROVOKE | Provoke ×1,5 auf alles | M | 6b |
| BUG-ACH-GARAGE | Fuhrpark bei 4 Autos | N | 12 |
| GP-DEAD-MISSIONS | 2 Missionen nie spielbar | H | 0/6c |
| GP-EMP-ESCAPE | EMP/Intel entwerten Flucht | H | 6b |
| BUG-CLOSURE-UNREACHABLE | Sperrbarrieren unerreichbar | M | 6b |
| BAL-RACE-LAST | Letzter Platz zahlt | N | 6c |
| BUG-COLLISION-DOUBLE | Verkehrscrash doppelt | N | 1 |
| TRAF-1 | Keine Spuren, Deadlock | K | 0/4c |
| POL-1 | Keine Cop-Kollision | H | 1/5 |
| POL-2 | Spawn auf Spieler/im Bild | H | 5 |
| POL-3 | Ziele in Gebäuden | H | 5 |
| TRAF-2 | Kein Recycling | M | 4c |
| POL-4 | Keine Tempo-Regelung | M | 5 |
| POL-5 | Rollen ohne Position | M | 5 |
| POL-6 | Suche nicht geteilt | M | 5 |
| SCORE-1 | Close Call bei Rammen | M | 5 |
| TRAF-3 | Near-Miss ohne Vorbeifahrt | M | 5 |
| HAZ-1 | Spike zu spät, Pop-in | M | 5 |
| HELI-1 | Heli perfekt | M | 5 |
| POL-7 | Prop dreht Cops 92° | M | 5 |
| POL-8 | Scramble wirkungslos | N | 5 |
| POL-9 | Zivilstreife verraten | N | 5/7 |
| UX-1 | Minimap ohne Cop-Zustand | N | 7 |
| PERF-1 | NPC-Draw-Calls (KI-Sicht) | M | 3 |
| PERF-2 | Burst-Spawn, Allokationen | N | 3/5 |
| POL-10 | Abzug in Wände | N | 5 |
| TEST-1/ai | Keine KI-Systemtests | N | 5 |
| POL-R1 | Vorhalt überdeckt Rollen | H | 5 |
| POL-R2 | Schaden beim Auseinanderfahren | M | 5 |
| POL-R3 | Druckwelle sofort abgezogen | M | 5 |
| POL-R4 | Cops ignorieren Untergrund | M | 5 |
| UX-STATUS-1 | Statuszeile ohne Priorität | H | 6a/7 |
| BUG-MINIMAP-ARROW | Minimap-Pfeil 180° | H | 0/7 |
| INPUT-RETRY-X | Retry auf rohem „x“ | M | 6c/7 |
| MOBILE-TOUCH-1 | Touch ohne Pause | H | 0/7 |
| GAMEPLAY-RACE-HUD | Rennen ohne HUD | H | 7 |
| HUD-OVERLOAD-1 | ~36 Datenpunkte | M | 7 |
| PERF-HUD-DOM | HUD-DOM pro Frame | M | 3 |
| PERF-BACKDROP | ~10 Backdrop-Blurs | M | 3 |
| PERF-GARAGE-PREVIEW | Garage-Readback | N | 7 |
| UX-MISSION-PANEL | Timer in Prosa | M | 7 |
| UX-ONBOARDING | Feste Tasten | M | 7 |
| UX-MINIMAP-READ | Ziel verschwindet | M | 7 |
| INPUT-HOTKEYS | R sofort, Ziffern-Swap | M | 6b |
| UX-GARAGE | Garage-Layout, Esc, Pad | M | 7 |
| UX-POPUP | Ungestylte Popups | N | 6c/7 |
| UX-SETTINGS | Reduzierte Bewegung, Auto | N | 3/7 |
| BUG-MUTE-OVERLAP | Mute verdeckt HP | N | 7 |
| UX-MENU-FLOW | Kein Startfokus | N | 7 |
| UX-TYPO-CONSISTENCY | Typo, Tokens, Sprache | N | 7 |
| UX-R1 | Handy-Querformat | H | 7 |
| UX-R2 | Garage verliert Fokus | M | 7 |
| UX-R3 | Kein Fehlschlag-Zustand | M | 7 |
| BUG-R4 | G auf Game-Over | N | 0 |
| UX-R5 | Versteckte Drawer per Tab | N | 6a |
| AUD-1 | Ton im versteckten Tab | H | 0 |
| AUD-2 | Motorpitch nur aus Tempo | H | 9 |
| AUD-3 | Doppler-Spitze | N | 2 |
| AUD-4 | Nur eine Sirene | M | 9 |
| AUD-5 | Musikschleife 9,2 s | M | 9 |
| AUD-6 | Wechsel mitten im Takt | M | 9 |
| AUD-7 | Gain nach Limiter | M | 9 |
| AUD-8 | Reifen als Sinus | M | 9 |
| AUD-9 | Near-Miss-Laser | M | 9 |
| AUD-10 | Kein Ton für HP/Nitro/Gang | M | 9 |
| AUD-11 | ~24 Automationen | N | 3 |
| AUD-12 | Stumm rendert weiter | N | 3 |
| AUD-13 | Crash-Sound gleich | N | 9 |
| AUD-14 | Donner in Pause | N | 0 |
| AUD-15 | Warnungen ungerichtet | N | 9 |
| AUD-16 | Elektro mit Schaltpausen | N | 9 |
| AUD-17 | Noise-Offset schneidet ab | N | 9 |
| AUD-18 | Kein Ton nur mit Pad | N | 7 |
| AUD-19 | Musik in Pause voll | N | 9 |
| AUD-M1 | Sirene verrät Zivilstreife | M | 5 |
| AUD-M2 | Audio ignoriert Sichtlinie | M | 9 |
| AUD-M3 | Keine Atmo | M | 9 |
| AUD-M4 | Notenstau nach Stalls | N | 9 |
| BUG-HAZ1 | Laternen-Gefahr tötet | K | 0 |
| BUG-POI1 | E an Garage | H | 0 |
| BUG-FX1 | Nitro-Flammen entfernt | M | 0 |
| BUG-SCORE1 | Neuer Rekord nie | M | 6b |
| FEEL-LOOP1 | Takt ohne Interpolation | H | 2 |
| BUG-RESET1 | Props kommen nie zurück | M | 4a |
| BUG-RESET2 | Reset hinterlässt Reste | N | 6b |
| BUG-UI1 | G/Ziffern in der Jagd | M | 0/6a |
| BUG-SAVE1 | Profil-Wipe, Save-Ränder | N | 4b/6b |
| AUDIO-VIS1 | Tab versteckt | M | 0 |
| CI-1 | Deploy ohne Tests | M | 0 |
| TEST-1/code | Kein Runtime-Test | M | 0/1 |
| HEALTH-1 | systems.js 1855 Zeilen | M | 6a |
| PERF-UI1 | HUD-Arbeit pro Frame | M | 3 |
| RENDER-1 | Schatten-Snap (Code) | N | 3 |
| UI-2 | Escape-Balken feste Formel | N | 7 |
| GAME-CLOSURE | Sperre löscht Barrieren | M | 6b |
| BAL-ARMOR | Rüstung je Quelle | N | 1 |
| DATA-ACH | Fuhrpark-Ziel 4 | N | 12 |
| FLOW-P | P toggelt im Menü | N | 0/6a |

## Anhang B: Widerlegte bzw. korrigierte Aussagen und bewusste Streichungen

**Korrigierte Aussagen** (aus der alten Fassung oder aus Audit-Vorschlägen):
- „Korridore 7 m“: Straßen sind 5,4 m breit (config.js:6), befahrbar sind etwa 7 m zwischen den Blöcken.
- „HUD rund 40 %“: etwa 30 % bei 720p und 14 % bei 1080p. Es sind etwa 36 Datenpunkte. `setStatus` hat 76 Stellen plus 3 direkte Writes.
- Türme verdecken die Straße vor allem beim Zurücksetzen, Abbiegen und auf Plätzen.
- „Env-Map global“: zu teuer (GPU-M1), nur auf reflektierenden Materialien.
- „LUT, Korn, Dirt, Unschärfe als Passes“: alles in einem Output-Pass (GPU-R6).
- „`@fontsource`“ bzw. „selbst gehostete woff2“: Es gibt keine Font-Dateien und kein Subsetting-Werkzeug im Stack. Stattdessen der System-Font-Stack, eigene Schriften nur mit deiner Freigabe.
- „Feste Nordausrichtung“: Standard ist die Verfolgerkamera, Norden ist eine Option.
- `maxSubstep` 0,3 (DRIVE-8): unnötig, bei 1,25 m Radius ist kein Durchtunneln möglich.
- „Leftover-Akkumulator verworfen“ (DRIVE-5): Er wird übertragen, nur nicht interpoliert.
- „FOV schnappt“ (DRIVE-6): FOV und Basis sind geglättet, nur Anheben und Look-ahead springen.
- „Volle Lenkung ab 13 %“ (DRIVE-13): Die Abbildung ist linear, es fehlen Kurve, Glättung und Skalierung.
- „Traffic trennt jeden Schritt“ (DRIVE-12): Auch der Verkehr trennt nur einmal pro Kontakt.
- „575 Calls jeden Frame“ (GPU-R1): nur im Menü-Orbit, im Gameplay etwa 150–200 plus Schatten.
- „650 Auto-Calls“ (GPU-R9/PERF-1): mit Culling etwa 200–380.
- Polizei-Spawn „langer Hänger“ (PERF-R4): etwa 1–3 ms.
- „150–250 Objekte pro Frame“ (PERF-R6): etwa 60–70 pro Schritt plus 10–40 pro Frame.
- Minimap- und Tacho-Kosten (PERF-R7): etwa 0,1–0,4 ms.
- Sirenen-„Vibrato“ (AUD-3/AUDIO-R8): durch `setTargetAtTime` geglättet, real ist nur die Spitze beim Wechsel.
- Musik „stottert im Hintergrund“ (AUD-1): Real ist der eingefrorene Mix über dem gestoppten Spiel.
- policeGlow „vernachlässigbar“ (GPU-R3): Er ist sichtbar, deshalb Ersatz durch Splats.
- Schatten-Fix „nur Schrittweite“ (GPU-R5/RENDER-1): Der Snap muss im Lichtraum passieren.
- „Closure-Barrieren töten“ (BUG-HAZ1): Sie sind unerreichbar (GAME-CLOSURE), tödlich ist nur die Laterne.
- „Rüstung dreifach“ (BAL-ARMOR-1): Polizei und Wand werden doppelt gerechnet, der Rest einfach.
- „Game-Over nur Score“ (GP-STAKES-1): Es zeigt auch Aufschlüsselung und Cash, „Letzte Chance“ war ein kleiner Einsatz.
- „Mission an Garage nie abgebbar“ (BUG-GARAGE-E): Der Hot-Drop ist meist ein Ausweg.
- „Absichtliches Scheitern beschleunigt“ (GP-FAIL-1): Es ist langsamer als Abschließen.
- „Events risikofrei“ (BAL-REWARD-1): Der VIP-Konvoi gibt +3 Heat, Stufe-3-Missionen mit Bonus schlagen Konvois.
- „Ruf kaum erreichbar“ (PROG-DISTRICT-1): Der Engpass ist Cash.
- „Van nie vorn“ (POL-5): Etwa die Hälfte spawnt vorn.
- „Pincer-Ziele in Gebäuden“ (POL-3): Sie liegen bereits auf der Querstraße.
- „Verkehr friert an jeder Wand“ (TRAF-2): nur bei Versatz in einer Kreuzung.
- „Heat nie aus Verhalten“ (GP-HEAT-1): Scanner, Events, Crash-Serien, Rennen und Heist erzeugen Heat. Es fehlen Streifen und Zeugen.
- „Klickzahl Garage“ (UX-MENU-FLOW): gleich, verloren gehen Kontext und Zusammenfassung.
- `heatDecayDelay` „exportieren“: Es ist bereits exportiert (scoring.js:39).
- „Breite-Transitions bei jedem Write“: Nur echte Änderungen starten Übergänge.
- „Garage-Readback immer“: nur in der Garage mit 360×220, der Menü-Hintergrund wiegt schwerer.
- „Gierraten-Grenze 1,1·maxLatAccel/|v|“ (Kritik): Bei 1,1 baut sich in 2 s etwa 16° Schräglauf auf, deshalb 0,95.

**Bewusste Streichungen und Änderungen gegenüber der alten Fassung:**
- **Vorder- und Hinterachse mit Lastwechsel:** ersetzt durch eine gesättigte Einachs-Kraft mit Hinterachs-Faktor und Trail-Brake-Term. Das ist einfacher zu tunen und zu testen. Der Gegenlenk-Test in Phase 1 sichert das Verhalten.
- **Kamera-Tilt 55–65°:** festgelegt auf 62°, die Budgets basieren darauf.
- **Hochstraßenring, Rampen, Sprünge, Tunnelebene:** gestrichen, siehe „Nicht enthalten“. Auch die Sprung-Wertung im Stil-System entfällt.
- **Splitscreen:** keine Rückfrage unterwegs mehr, verschoben nach „Nicht enthalten“.
- **Dauer-Nacht:** umgesetzt (Phase 3). Tagespfade entfallen, `time.cycle` zählt bis zum Morgengrauen.
- **Tier-abhängige Polizei- und Verkehrsmengen:** verworfen. Die Mengen sind in allen Tiers gleich, die Kosten sinken über LOD.
- **Weiterhin enthalten und nun Phasen zugeordnet:**
  - Jobwahl im Telefon-Menü, Ergebnis-Screen mit Count-ups, Screen-Übergänge und Motion-Tokens (7)
  - Ziel-Lichtsäule, Boden-Chevrons, sichtbare Sichtkegel (8)
  - Skidmarks für alle Autos (3)
  - Stinger für Bust, Entkommen und Morgengrauen (9)
  - Hauptmenü mit Dachkamera-Pose (7)
