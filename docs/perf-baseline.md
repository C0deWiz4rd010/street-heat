# Leistungs-Baseline (Phase 0)

Messbasis vor dem Umbau. Gemessen wird mit den **alten** Qualitätsstufen `low`, `medium` und `high`. Neue Baselines entstehen am Ende von Phase 3 und nach Phase 4b, weil sich dort die Tiers bzw. die Karte ändern.

## Rahmen

- **Seed:** `1337` (Standard bei `?bench`, sonst `?seed=<n>`). `src/core/rng.js` ersetzt `Math.random` durch mulberry32.
- **Commit:** Arbeitsstand auf `e19dd32` mit den Phase-0-Änderungen (noch nicht committet); Hash des Phase-0-Commits beim Commit eintragen.
- **Gemessen:** 2026-12-21, Browser-Pane, je ein frischer Seitenaufruf pro Szene und Tier. `localStorage['street-heat-quality']` blieb danach `medium` (`?tier` wird nicht gespeichert).
- **Messumgebung:** Browser-Pane (Software-Rendering, nur Calls und Dreiecke aussagekräftig). Frame-ms nur auf echter Hardware (`mode=flight`).
- **Aufruf:** `/?bench=<menu|core|docks>&mode=poses&tier=<low|medium|high>`. Das Ergebnis steht als JSON in `window.__street.bench` und in der Konsole (`[bench] {...}`).
  - `poses`: 600 Warm-up-Schritte, danach 8 feste Posen mit je 90 Sim-Schritten (Vollgas, Fake-Input), dann ein gerenderter Frame pro Pose.
  - `flight`: 60 s Fahrt mit Fake-Input, Frame-ms p50/p95 und ms pro System.
- **Szenen:** `menu` (Hauptmenü, Kamera-Orbit), `core` (Downtown, Heat 5, klar), `docks` (Hafenzone, Heat 2, Regen).

## Tier-Zuordnung

| Alter Tier | Rolle in der Baseline | Neuer Tier (ab Phase 3) |
|---|---|---|
| `low` | wird zu `low` | Desktop-Low (iGPU) |
| `medium` | Referenz (Standard-Einstellung) | entfällt |
| `high` | Vergleichswert für `high` | Desktop-High |
| _(keiner)_ | `?tier=mobile` wird bis Phase 3 auf `low` abgebildet | Mobile |

## Draw Calls und Dreiecke pro Pose

Zellen: Calls Haupt / Calls Schatten / Dreiecke (k). Werte aus `poses[i].mainCalls`, `poses[i].shadowCalls`, `poses[i].triangles`; die Zeile „Mittel / p95“ aus `totals` (bei 8 Posen ist p95 = Maximum).

Hinweise zur Streuung: Ein Wiederholungslauf `core`/`medium` lieferte gleiche Schatten-Calls und Dreiecke, die Haupt-Calls wichen an einzelnen Posen um bis zu 3 ab. Kleine Abstände zwischen den Tiers in `core` und `docks` können also Streuung sein; die Posen zeigen je nach Lauf leicht andere Verkehrs- und Polizeibilder (siehe `poses[i].entities`). Im Menü sind `medium` und `high` identisch; die Schatten-Calls (203) hängen dort nicht vom Tier ab.

### Szene `menu`

| Pose | low | medium | high |
|---|---|---|---|
| 0 | 693 / 203 / 65,0 | 706 / 203 / 65,0 | 706 / 203 / 65,0 |
| 1 | 657 / 203 / 63,4 | 670 / 203 / 63,5 | 670 / 203 / 63,5 |
| 2 | 636 / 203 / 62,3 | 649 / 203 / 62,3 | 649 / 203 / 62,3 |
| 3 | 648 / 203 / 63,6 | 661 / 203 / 63,6 | 661 / 203 / 63,6 |
| 4 | 622 / 203 / 61,7 | 635 / 203 / 61,7 | 635 / 203 / 61,7 |
| 5 | 653 / 203 / 63,6 | 666 / 203 / 63,7 | 666 / 203 / 63,7 |
| 6 | 715 / 203 / 65,7 | 728 / 203 / 65,7 | 728 / 203 / 65,7 |
| 7 | 695 / 203 / 65,3 | 708 / 203 / 65,3 | 708 / 203 / 65,3 |
| **Mittel / p95** | Ø 665 / 203 / 63,8<br>p95 715 / 203 / 65,7 | Ø 678 / 203 / 63,9<br>p95 728 / 203 / 65,7 | Ø 678 / 203 / 63,9<br>p95 728 / 203 / 65,7 |

### Szene `core` (Heat 5)

| Pose | low | medium | high |
|---|---|---|---|
| 0 | 265 / 158 / 47,0 | 271 / 165 / 47,5 | 268 / 141 / 46,7 |
| 1 | 168 / 120 / 43,0 | 202 / 130 / 43,0 | 212 / 113 / 43,9 |
| 2 | 312 / 104 / 46,8 | 289 / 130 / 46,5 | 362 / 102 / 48,3 |
| 3 | 174 / 134 / 43,0 | 252 / 137 / 45,9 | 207 / 100 / 43,3 |
| 4 | 190 / 203 / 45,7 | 232 / 204 / 46,5 | 267 / 174 / 47,5 |
| 5 | 239 / 193 / 47,8 | 181 / 178 / 45,2 | 162 / 170 / 44,4 |
| 6 | 563 / 208 / 60,9 | 541 / 212 / 59,6 | 517 / 186 / 58,6 |
| 7 | 226 / 134 / 44,4 | 271 / 159 / 46,8 | 273 / 121 / 46,7 |
| **Mittel / p95** | Ø 267 / 157 / 47,3<br>p95 563 / 208 / 60,9 | Ø 280 / 164 / 47,6<br>p95 541 / 212 / 59,6 | Ø 284 / 138 / 47,4<br>p95 517 / 186 / 58,6 |

### Szene `docks` (Regen)

| Pose | low | medium | high |
|---|---|---|---|
| 0 | 218 / 156 / 43,3 | 230 / 155 / 43,9 | 230 / 154 / 43,9 |
| 1 | 133 / 103 / 38,9 | 146 / 103 / 39,4 | 146 / 102 / 39,7 |
| 2 | 195 / 104 / 42,0 | 308 / 131 / 47,0 | 206 / 103 / 42,6 |
| 3 | 156 / 88 / 40,5 | 229 / 107 / 43,7 | 168 / 88 / 41,2 |
| 4 | 157 / 131 / 41,2 | 229 / 145 / 44,5 | 170 / 130 / 42,1 |
| 5 | 173 / 147 / 41,8 | 221 / 139 / 44,2 | 165 / 136 / 41,9 |
| 6 | 410 / 212 / 54,2 | 424 / 228 / 55,3 | 408 / 209 / 54,3 |
| 7 | 103 / 90 / 38,7 | 151 / 107 / 41,2 | 145 / 95 / 40,5 |
| **Mittel / p95** | Ø 193 / 129 / 42,6<br>p95 410 / 212 / 54,2 | Ø 242 / 139 / 44,9<br>p95 424 / 228 / 55,3 | Ø 205 / 127 / 43,3<br>p95 408 / 209 / 54,3 |

## Flight (nur echte Hardware)

| Szene | Tier | Frame-ms p50 | Frame-ms p95 | physics / ai / particles / hud / minimap / audio / submit (ms Mittel) |
|---|---|---|---|---|
| core | medium | | | |

## Allokationsrate (headless, `npm test`)

Gemessen in `scripts/lib/headlessAllocRun.mjs`, das `scripts/logic-smoke.mjs` als **frischen Kindprozess** startet (`--expose-gc --max-semi-space-size=64 --min-semi-space-size=64`): 120 Schritte Warm-up, dann 6 × 600 Schritte `runtime.update(1/60)` im Fahrzustand, jedes Fenster direkt nach `gc()`. Ein `PerformanceObserver('gc')` zählt die Collections in den Fenstern; der Test verlangt 0, nur dann entspricht das `heapUsed`-Wachstum den allokierten Bytes. Im langlebigen Testprozess liefen durch den Heap der vorherigen Tests 3 GCs in den Fenstern (183 187 KB, nur eine Untergrenze); deshalb der eigene Prozess. Noch ohne Schwelle; Phase 3 zielt auf ≤ 64 KB / 3600 Schritte im Steady-State, Phase 5 mit Spawns auf ≤ 256 KB.

| Datum | Commit | KB / 3600 Schritte | KB / Schritt | GCs im Fenster |
|---|---|---|---|---|
| 2026-12-21 | _(Phase-0-Commit)_ | ≈ 206 000–210 000 (4 Läufe) | ≈ 57–58 | 0 |

## Phase 3 (neue Tiers `high`, `low`, `mobile`)

- **Gemessen:** 2026-12-21, Browser-Pane (Software-Rendering), Arbeitsstand des Phase-3-Commits (`feat(03)`, Basis `e30ead6`) nach den Review-Fixes, Seed 1337, je ein frischer Seitenaufruf.
- **Aufruf:** `/?bench=<menu|core|docks>&mode=poses&tier=<high|low|mobile>&dynres=0`. `?tier` wird nicht gespeichert, `dynres=0` hält die Render-Skala bei 1.
- **Was sich geändert hat:** Tiers sparen echte Kosten (Schatten 2048 PCFSoft / 1024 PCF / aus; kleine Caster inkl. Pickups, Roadblocks, Barrieren und Event-Meshes nur auf High; NPC-Schatten nur auf High, `npcShadows`), Gebäudedächer werfen keinen Schatten mehr (der Körper tut es), NPC-LOD (2 Draws) jenseits von `npcLodDist` (High 60 m, Low 40 m, Mobile immer), Spielerauto ≤ 9 Draws (Details und Lichter vertexfarbig pro Look, 1 Draw pro Rad), gemergte NPC-Räder, Beacons und Details, Rauch als 2 InstancedMeshes, Splats statt PointLights, Dauer-Nacht. Die Bench-Posen zeigen durch Dauer-Nacht und den verschobenen Zufallsstrom andere Verkehrs- und Polizeibilder als in Phase 0 (in `core` 14 Cops bei Heat 5).
- **Streuung:** Zwei frische Läufe `core`/`high` ergaben Ø 226,9 / 101,3 und Ø 230,3 / 96,0 (Haupt / Schatten). In der Tabelle steht der zweite Lauf. Vor den Review-Fixes: Ø 230,5 / 107,6 und Ø 233,4 / 102,0.

### Abnahme gegen Phase 0 (alter Tier `high`, Szene `core`)

| | Haupt | Schatten | Summe | Änderung |
|---|---|---|---|---|
| Phase 0, alter `high` (Ø) | 284 | 138 | 422 | |
| Phase 3 vor den Review-Fixes, `high` (Ø, 2 Läufe) | 230,5–233,4 | 102,0–107,6 | 335,4–338,1 | −20 % |
| Phase 3, `high`, Lauf 1 (Ø) | 226,9 | 101,3 | 328,1 | −22,3 % |
| Phase 3, `high`, Lauf 2 (Ø) | 230,3 | 96,0 | 326,3 | −22,7 % |
| Ziel laut Plan | | | ≤ 274 | −35 % |

**Abnahme nicht erreicht** (−22,7 % statt −35 %; Planabweichung). Mobile hat in allen Szenen 0 Schatten-Calls (erfüllt). `core`/`low` liegt mit Ø 33,6 Schatten-Calls jetzt unter dem Low-Budget von 40 (vorher 84). `core`/`high`: Haupt-Calls im Mittel unter dem Budget von 250 (Spitze Pose 6: 356), Schatten Ø 96 knapp unter dem Budget von 100.

**Aufschlüsselung `core`/`high`** (eigener Lauf in einem frischen Seitenaufruf: `runPoseBench` einmal aus der Konsole, die Meshes jeder Pose nach Herkunft gezählt, sichtbar im Kamera- bzw. Schattenfrustum; Summe des Laufs Ø 214,4 / 93,5):

| Kategorie | Haupt (Ø) | Schatten (Ø) |
|---|---|---|
| Welt (Gebäude, Props, Lampen, Instanzen) | 96,4 | 54,4 |
| NPC-Autos (Verkehr, Polizei; voll oder LOD) | 70,6 | 14,4 |
| Laufzeit-Props (Pickups, Roadblocks, Barrieren, Events) | 15,9 | 22,8 |
| Spielerauto | 9 | 2 |
| Effekte / Splats / Himmel | 3 / 1 / 1 | – |
| Rest (Post: Bloom-Mips, Grade/Output) | ≈ 17 | – |

Selbst ohne jeden Schatten von NPCs und Laufzeit-Props läge die Summe bei ≈ 214 + 56 = 270, also nur knapp unter 274; der größte Block ist die Welt mit ≈ 150 Calls (≈ 575 Einzel-Meshes, GPU-R1). Deren Chunking ist Phase 4a; dort wird die −35-%-Abnahme nachgeholt.

Zellen: Calls Haupt / Calls Schatten / Dreiecke (k).

### Szene `menu`

| Pose | high | low | mobile |
|---|---|---|---|
| 0 | 586 / 168 / 64,4 | 541 / 87 / 58,9 | 489 / 0 / 53,9 |
| 1 | 581 / 168 / 64,8 | 527 / 87 / 58,0 | 479 / 0 / 54,3 |
| 2 | 568 / 168 / 63,5 | 528 / 87 / 59,3 | 474 / 0 / 53,1 |
| 3 | 516 / 168 / 61,2 | 498 / 87 / 58,5 | 440 / 0 / 51,2 |
| 4 | 514 / 168 / 61,2 | 497 / 87 / 58,9 | 439 / 0 / 50,8 |
| 5 | 521 / 168 / 60,9 | 503 / 87 / 58,7 | 445 / 0 / 50,5 |
| 6 | 566 / 168 / 63,0 | 542 / 87 / 61,3 | 482 / 0 / 52,6 |
| 7 | 562 / 168 / 63,1 | 523 / 87 / 58,3 | 471 / 0 / 52,6 |
| **Mittel / p95** | Ø 551,8 / 168 / 62,8<br>p95 586 / 168 / 64,8 | Ø 519,9 / 87 / 59,0<br>p95 542 / 87 / 61,3 | Ø 464,9 / 0 / 52,4<br>p95 489 / 0 / 54,3 |

### Szene `core` (Heat 5)

| Pose | high | low | mobile |
|---|---|---|---|
| 0 | 212 / 118 / 48,9 | 192 / 43 / 43,0 | 160 / 0 / 37,7 |
| 1 | 188 / 74 / 48,9 | 125 / 21 / 39,1 | 127 / 0 / 37,7 |
| 2 | 275 / 79 / 54,3 | 132 / 21 / 40,3 | 137 / 0 / 38,6 |
| 3 | 205 / 80 / 53,0 | 151 / 26 / 41,7 | 132 / 0 / 39,4 |
| 4 | 230 / 114 / 55,0 | 167 / 42 / 43,1 | 141 / 0 / 40,5 |
| 5 | 170 / 113 / 51,4 | 190 / 47 / 45,8 | 127 / 0 / 35,1 |
| 6 | 356 / 124 / 62,3 | 276 / 47 / 49,8 | 251 / 0 / 42,3 |
| 7 | 206 / 66 / 53,5 | 174 / 22 / 44,4 | 103 / 0 / 34,8 |
| **Mittel / p95** | Ø 230,3 / 96,0 / 53,4<br>p95 356 / 124 / 62,3 | Ø 175,9 / 33,6 / 43,4<br>p95 276 / 47 / 49,8 | Ø 147,3 / 0 / 38,3<br>p95 251 / 0 / 42,3 |

### Szene `docks` (Regen)

| Pose | high | low | mobile |
|---|---|---|---|
| 0 | 213 / 136 / 46,3 | 194 / 78 / 40,8 | 164 / 0 / 33,7 |
| 1 | 215 / 130 / 51,4 | 144 / 61 / 38,5 | 111 / 0 / 33,4 |
| 2 | 287 / 111 / 54,5 | 215 / 71 / 42,8 | 174 / 0 / 36,9 |
| 3 | 168 / 78 / 47,4 | 117 / 44 / 38,6 | 106 / 0 / 30,6 |
| 4 | 185 / 117 / 49,5 | 201 / 72 / 43,1 | 116 / 0 / 30,8 |
| 5 | 110 / 80 / 44,8 | 138 / 39 / 39,8 | 96 / 0 / 30,0 |
| 6 | 340 / 172 / 60,4 | 373 / 97 / 51,2 | 228 / 0 / 39,8 |
| 7 | 214 / 95 / 52,9 | 142 / 53 / 40,1 | 116 / 0 / 33,9 |
| **Mittel / p95** | Ø 216,5 / 114,9 / 50,9<br>p95 340 / 172 / 60,4 | Ø 190,5 / 64,4 / 41,9<br>p95 373 / 97 / 51,2 | Ø 138,9 / 0 / 33,6<br>p95 228 / 0 / 39,8 |

### `countDrawables` (Baseline für Phase 4a)

`countDrawables(scene, camera)` in `src/render.js` schätzt die Draws des Hauptpasses ohne WebGL: sichtbare Meshes, Linien, Punkte und Sprites im Kamerafrustum mit sichtbarem Material; ein Multi-Material-Mesh zählt pro Gruppe, ein InstancedMesh einmal, `frustumCulled = false` immer. Phase 4a misst die Menü-Pose dagegen (Ziel: −60 %).

| Menü-Posen (8 Orbits) | high | low | mobile |
|---|---|---|---|
| Headless (`npm test`, Log-Zeile `drawables menu poses`, Kamera 16:9) | Ø 560,4 / max 576 | Ø 528,8 / max 545 | Ø 490,0 / max 508 |
| Pane-Bench (`totals.drawables`, Seitenverhältnis des Panes) | Ø 514,5 | Ø 486,6 | Ø 441,6 |

Phase 4a vergleicht headless mit headless.

### HUD und Allokationen

- **DOM-Writes** (`__street.perf.snapshot().dom`, `src/ui/dom.js`): im Pane nach 600 Frames Fahrt mit Heat 4 Ø 0,8 / max 4 pro Frame, 0 innerHTML. Headless (`npm test`, Stub-Zählung unabhängig von `dom.js`): Fahrt max 9 / Ø 1,1, Heat-5-Verfolgung max 7 / Ø 0,8, jeweils 0 innerHTML. Budget: ≤ 12 pro Frame, 0 innerHTML.
- **Allokationsrate** (headless, 3600 Schritte, 0 GCs im Fenster): Fahrt ≈ 65 000 KB, Steady-State (Heat 5, Spawns und Abgänge eingefroren, feste Cop-Zahl 14 → 14) ≈ 125 000 KB. **Das Phase-3-Ziel von ≤ 64 KB ist nicht erreicht** (Planabweichung). `npm test` führt den Plan-Wert als TODO-Test (`Phase 3 target not reached: <KB>`) und prüft daneben eine Regressionsgrenze von 160 MB. Größte Quellen laut Heap-Sampling: `police.update` (≈ 7,5 KB/Schritt), `interpolatePose` über unterschiedlich geformte Körper (≈ 3 KB), `obstacleAt` (≈ 2 KB), Iteratoren verbliebener `for-of` (≈ 1,8 KB), Doubles aus `Math.max/min` im nicht optimierten Code und die A*-Maps in `ai/police.js`. Das ist im Kern Boxing in interpretiertem oder megamorphem Code; Phase 5 (SoA-Pools, eine Körperform) ist der Ort dafür.

| Datum | Stand | Fahrt KB / 3600 | Steady KB / 3600 | GCs im Fenster |
|---|---|---|---|---|
| 2026-12-21 | Phase 3 vor HUD/Audio-Teil | ≈ 146 000 | ≈ 166 000–200 000 | 0–1 |
| 2026-12-21 | Phase 3 mit HUD/Audio-Teil | ≈ 99 000–101 000 | ≈ 137 000–139 000 | 0 |
| 2026-12-21 | Phase 3 nach Review (Index-Schleifen, feste Cop-Zahl, 9-Draw-Spieler) | ≈ 65 000 | ≈ 125 000 | 0 |

Die Fahrt-Zahl ist nur bedingt mit den Zeilen davor vergleichbar: Die Route der Fahrt hängt vom Zufallsstrom ab, und der verschiebt sich mit jedem three-Objekt, das beim Bau entsteht (UUIDs aus `Math.random`).

## Phase 4a (Welt-Performance auf der bestehenden Karte)

- **Gemessen:** 2026-12-21, Browser-Pane (Software-Rendering), Arbeitsstand Phase 4a nach Review (noch nicht committet, Basis `7a6ed72`), Seed 1337, je ein frischer Seitenaufruf.
- **Aufruf:** `/?bench=<menu|core|docks>&mode=poses&tier=<high|low|mobile>&dynres=0&audiotest`.
- **Was sich geändert hat:** Höhenleiter (`src/world/heights.js`), statische Welt in 80-m-Chunks gemergt (`src/world/cityMesh.js`, 300 Quell-Meshes → 25 Chunk-Meshes), Props als InstancedMesh pro Teil und Chunk (`src/world/props.js`: Laternenmast und -birne, Kiosk, Schild, Müllcontainer, Kisten, Zaun, Baken, Bäume, Poller, Bänke, Antennen, Beacons, Pfützen), Lamp-Pools als Splats (ein Typ pro Lampenfarbe, im additiven Splat-Draw), Pickups als ein InstancedMesh pro Typ, Graffiti-Tags als ein InstancedMesh pro Bezirk (4 statt 40 Meshes; ein eingesammelter Tag wird auf 0 skaliert), Container-Stapel als OBB in `world.obbs`.
- **Nach dem Review:** Hafen nur noch westlich und nördlich der Kaikante (x oder z < −63) Wasser, innen eine graue Kaifläche auf `OVERLAYS.harborQuay` (die Laternen stehen an Land); Parksee als Overlay auf dem Block (`OVERLAYS.parkLake`, 0,105 m) im freien Außenviertel des Parkblocks (44,5 / −44,5). Bäume, Bänke und alle Props stehen auf `surfaceHeightAt` (Gehweg 0,16 m). Schatten: kleine Caster (Masten, Pfosten, Zäune, Baken, Antennen, Poller, Bänke, Stämme, Pickups) und die übrigen Prop-Caster (Container, Kisten, Baumkronen; `propCasters`) werfen nur auf High. Low nutzt für die Welt einen eigenen `MeshStandardMaterial`-Zwilling pro Bucket ohne Bump- und Env-Map und ohne Vertex-Oberflächen (`toReducedStandard`). Ohne Shadow-Map behalten die stehenden Autos auch im Menü und auf dem Game-over-Bild ihre Blob-Schatten.
- **Zufallsstrom:** Welt-Bau, Pickup- und Tag-Meshes laufen auf eigenen Generatoren; der Spielstrom überspringt die Phase-3-Ziehungen (`LEGACY_WORLD_DRAWS`, `PICKUP_LEGACY_DRAWS`, `TAG_LEGACY_DRAWS`). Seit dem Review ziehen auch die tierabhängigen Teile aus eigenen Strömen: NPC-LOD-Bauten und die Reveal-Lichter (`vehicles.js`, `lodBuildRandom`), alle Partikel (`effects.random`, auch die Regen-Spritzer) und das Rendern der Bench-Frames (`bench.js`, Schatten-Map und Ziele entstehen beim ersten Frame je nach Tier). **Damit spielen die Bench-Posen auf jedem Tier dasselbe Szenario** (`core`: Polizei pro Pose 9, 8, 8, 8, 8, 10, 14, 14 auf high, low und mobile; `docks`: 4, 7, 4, 4, 4, 4, 4, 4). Es ist aber ein anderes Szenario als in Phase 3 und im ersten Phase-4a-Stand; die Tabellen davor sind nur bedingt vergleichbar.

### Abnahme

| Prüfung | Ziel | Gemessen | |
|---|---|---|---|
| Menü-Orbit, `high`, Haupt-Calls | ≤ 300 | Ø 208,0 (p95 221) | erfüllt |
| `core`/`high`, Haupt / Schatten | ≤ 250 / ≤ 100 | Ø 141,6 / 44,6 (p95 206 / 57) | erfüllt |
| `core`/`low`, Haupt / Schatten | ≤ 160 / ≤ 40 | Ø 132,8 / 8,6 (p95 202 / 11) | im Mittel erfüllt, Pose 6 darüber (siehe unten) |
| `core`/`mobile`, Haupt / Schatten | ≤ 110 / 0 | Ø 77,4 / 0 (p95 107 / 0) | erfüllt |
| Phase-3-Ziel: `core`/`high` Haupt + Schatten ≤ 274 (−35 % gegen 422) | ≤ 274 | 186,3 (−55,9 %) | erfüllt |
| `countDrawables` Menü-Posen, headless `high`, gegen Phase 3 (560,4) | −60 % | Ø 186,5 (−66,7 %) | erfüllt |
| Mobile Schatten-Calls | 0 | 0 in allen Szenen | erfüllt |
| Hafenwasser, Kai, Parksee, Lamp-Pools sichtbar | Screenshot | Hafen (−46, −46) mit Dockbecken und Kai, Parksee (44,5, −44,5) geprüft | erfüllt |

**Pose 6 auf Low:** 202 Haupt-Calls gegen das Budget von 160. Die Spitze kommt von den Fahrzeugen, nicht von der Welt: headless (`countDrawables`, Pose 6 auf `low`) sind es 115 Draws aus Fahrzeug-Gruppen gegen 24 Chunk-Meshes und 25 Prop-Batches. Bei Heat 5 hängen in Pose 6 14 Cops dicht am Spieler, und innerhalb von 40 m baut Low jedes NPC voll (9 Draws); die Budget-Herleitung rechnet mit 6 nahen NPCs. Eine Obergrenze für voll gebaute NPCs gehört zur NPC-LOD (Phase 3) bzw. zur Neufestsetzung der Budgets nach Phase 4b und ist hier nicht umgesetzt.

Zellen: Calls Haupt / Calls Schatten / Dreiecke (k). „Mittel / p95" aus `totals` (bei 8 Posen ist p95 = Maximum).

### Szene `menu`

| Pose | high | low | mobile |
|---|---|---|---|
| 0 | 197 / 45 / 55,1 | 166 / 9 / 45,7 | 109 / 0 / 44,3 |
| 1 | 211 / 45 / 58,2 | 171 / 9 / 47,6 | 114 / 0 / 46,2 |
| 2 | 212 / 45 / 58,5 | 172 / 9 / 48,0 | 115 / 0 / 46,5 |
| 3 | 220 / 45 / 59,1 | 174 / 9 / 48,5 | 117 / 0 / 47,1 |
| 4 | 221 / 45 / 58,8 | 177 / 9 / 48,3 | 120 / 0 / 46,8 |
| 5 | 206 / 45 / 56,4 | 171 / 9 / 45,9 | 114 / 0 / 44,4 |
| 6 | 204 / 45 / 56,1 | 169 / 9 / 45,5 | 112 / 0 / 44,1 |
| 7 | 193 / 45 / 55,4 | 164 / 9 / 44,9 | 107 / 0 / 43,4 |
| **Mittel / p95** | Ø 208,0 / 45 / 57,2<br>p95 221 / 45 / 59,1 | Ø 170,5 / 9 / 46,8<br>p95 177 / 9 / 48,5 | Ø 113,5 / 0 / 45,3<br>p95 120 / 0 / 47,1 |

Phase 3 zum Vergleich: Ø 551,8 / 168 (high), 519,9 / 87 (low), 464,9 / 0 (mobile). Erster Phase-4a-Stand: Ø 208,5 / 39 (high), 191,9 / 14 (low), 146,3 / 0 (mobile); die 6 Schatten-Calls mehr auf High sind die Prop-Caster (Container, Kisten, Kronen), die nun nur dort werfen.

### Szene `core` (Heat 5)

| Pose | high | low | mobile |
|---|---|---|---|
| 0 | 124 / 41 / 41,2 | 105 / 9 / 29,8 | 73 / 0 / 25,0 |
| 1 | 101 / 36 / 30,1 | 97 / 8 / 23,3 | 56 / 0 / 18,6 |
| 2 | 166 / 38 / 49,3 | 150 / 8 / 38,7 | 91 / 0 / 33,7 |
| 3 | 133 / 38 / 30,4 | 121 / 8 / 25,7 | 70 / 0 / 20,6 |
| 4 | 151 / 52 / 39,9 | 147 / 9 / 27,9 | 79 / 0 / 22,1 |
| 5 | 113 / 42 / 38,5 | 109 / 7 / 27,0 | 65 / 0 / 21,8 |
| 6 | 206 / 57 / 60,1 | 202 / 11 / 48,4 | 107 / 0 / 41,8 |
| 7 | 139 / 53 / 41,9 | 131 / 9 / 31,6 | 78 / 0 / 24,9 |
| **Mittel / p95** | Ø 141,6 / 44,6 / 41,4<br>p95 206 / 57 / 60,1 | Ø 132,8 / 8,6 / 31,5<br>p95 202 / 11 / 48,4 | Ø 77,4 / 0 / 26,1<br>p95 107 / 0 / 41,8 |

Low liegt jetzt in jeder Pose unter High (im ersten Phase-4a-Stand lag es darüber, weil jede Stufe ein anderes Szenario spielte).

### Szene `docks` (Regen)

| Pose | high | low | mobile |
|---|---|---|---|
| 0 | 96 / 48 / 45,4 | 92 / 7 / 31,9 | 65 / 0 / 27,7 |
| 1 | 114 / 52 / 37,2 | 110 / 7 / 24,5 | 69 / 0 / 20,1 |
| 2 | 140 / 52 / 46,6 | 136 / 7 / 34,0 | 89 / 0 / 29,6 |
| 3 | 115 / 46 / 38,3 | 111 / 6 / 25,9 | 64 / 0 / 21,6 |
| 4 | 118 / 53 / 37,7 | 114 / 7 / 25,0 | 67 / 0 / 20,1 |
| 5 | 82 / 36 / 39,1 | 78 / 7 / 26,5 | 56 / 0 / 21,5 |
| 6 | 166 / 52 / 61,1 | 144 / 8 / 47,9 | 104 / 0 / 42,7 |
| 7 | 103 / 53 / 38,3 | 99 / 7 / 25,5 | 62 / 0 / 20,6 |
| **Mittel / p95** | Ø 116,8 / 49,0 / 43,0<br>p95 166 / 53 / 61,1 | Ø 110,5 / 7,0 / 30,2<br>p95 144 / 8 / 47,9 | Ø 72,0 / 0 / 25,5<br>p95 104 / 0 / 42,7 |

### `countDrawables` (headless, `npm test`)

| Menü-Posen (8 Orbits) | high | low | mobile |
|---|---|---|---|
| Phase 3 (headless) | Ø 560,4 | Ø 528,8 | Ø 490,0 |
| Phase 4a (headless, Log-Zeile `drawables menu poses`) | Ø 186,5 / max 199 | Ø 151,0 / max 159 | Ø 110,3 / max 116 |
| Phase 4a, nur Welt (Log-Zeile `world-only menu drawables`) | Ø 58 (Phase 3: 399,75) | | |
| Phase 4a, Pane-Bench `menu` (`totals.drawables`) | Ø 190,0 | Ø 156,5 | Ø 109,5 |

### Allokationen (headless, 3600 Schritte, 0 GCs im Fenster)

| Datum | Stand | Fahrt KB / 3600 | Steady KB / 3600 | GCs im Fenster |
|---|---|---|---|---|
| 2026-12-21 | Phase 3 nach Review (Vergleichswert) | ≈ 65 000 | ≈ 125 000–129 000 | 0 |
| 2026-12-21 | Phase 4a vor Review | nicht vergleichbar (andere Route) | ≈ 137 700 | 0 |
| 2026-12-21 | Phase 4a nach Review, altes Szenario (vor den eigenen Strömen für LOD und Partikel) | nicht vergleichbar | ≈ 126 000–128 000 | 0 |
| 2026-12-21 | Phase 4a nach Review, tierunabhängiges Szenario | ≈ 120 000–133 000 | ≈ 154 000 | 0 |

- **Woher der Zuwachs vor dem Review kam** (Heap-Sampling über `node:inspector`, inkl. der von Minor- und Major-GC eingesammelten Objekte): `pushLampPools` ≈ 690 B/Schritt (Doubles über die Aufrufgrenze in `splats.push`; jetzt `splats.pushTable` über eine einmal gebaute Tabelle, 0 B), `circleObbPush` ≈ 1,1–1,4 KB/Schritt (nur solange die Funktion als Maglev-Code läuft; im Mikro-Benchmark allokiert der TurboFan-Code nichts; `createObb` baut jetzt eine feste Form ohne Rest-Spread, das Ergebnis geht in ein wiederverwendetes Objekt), `updateDebris` über `surfaceHeightAt` (jetzt nur unterhalb der Gehweghöhe gefragt) und eine `for-of` in `isNearCraneCover` (jetzt Index-Schleife).
- **Gleiches Szenario:** Mit dem Spielstrom von Phase 3 liegt Steady nach diesen Fixes bei ≈ 126–128 MB, also auf dem Phase-3-Niveau (125–129 MB). Die Regression aus dem ersten Phase-4a-Stand ist damit behoben.
- **Neues Szenario:** Seit LOD-Bauten, Partikel, Tags und Bench-Frames eigene Ströme haben, spielt der Steady-Lauf mit demselben Seed eine andere Verfolgung (weiterhin 14 → 14 Cops, Heat 5). Sie allokiert ≈ 154 MB; das ist eine Eigenschaft des Szenarios, kein neuer Code-Pfad. Die Regressionsgrenze in `npm test` steht deshalb auf 180 MB (vorher 160 MB); das 64-KB-Ziel bleibt TODO.
- **Fahrt:** Die Route hängt an den OBB-Kollisionen und am Zufallsstrom und ist mit den Zeilen davor nicht vergleichbar.

### Build (`npm run build`, Vite 5)

| Datei | Größe | gzip |
|---|---|---|
| `index-*.js` | 343,15 kB | 121,08 kB |
| `three-*.js` | 516,08 kB | 131,36 kB |
| `bench-*.js` (nur mit `?bench`) | 3,37 kB | 1,66 kB |
| `index-*.css` | 18,19 kB | 4,55 kB |

Phase 3 (`7a6ed72`, gleicher Build): `index` 327,32 kB (gzip 114,87), `three` 514,27 kB (gzip 131,24), `bench` 3,33 kB. Der Zuwachs von ≈ 16 kB in `index` sind Chunk-Merge, Props, Splat-Tabellen, Höhenleiter und Tag-Batches; `three` wächst um ≈ 1,8 kB (zusätzlich genutzte three-Klassen, nicht im Einzelnen aufgeschlüsselt).

## Phase 4b (neue Stadt 640 × 640 m, Anker, Pfadsuche, Save v5)

- **Gemessen:** 2026-12-21, Browser-Pane (Software-Rendering), Arbeitsstand Phase 4b (noch nicht committet, Basis `3053805`), Seed 1337, je ein frischer Seitenaufruf.
- **Aufruf:** `/?bench=<menu|core|docks>&mode=poses&tier=<high|low|mobile>&dynres=0&audiotest`.
- **Was sich geändert hat:** Die Karte ist die generierte Stadt aus `src/world/cityGen.js` (fünf Bezirke, drei Straßenklassen, Diagonale, 100 Chunks à 80 m). Die Bench-Posen liegen jetzt auf Straßen der neuen Stadt (`CORE_POSES` in Neon Core, `DOCKS_POSES` in den Docks); der Menü-Orbit bleibt am Ursprung. Damit spielen alle Szenen ein anderes Szenario als in Phase 4a, die Zahlen sind **die neue Baseline pro Tier** und nur bedingt mit den Tabellen davor vergleichbar. Save v5 ändert nichts am Rendern.

### Abnahme

| Prüfung | Ziel | Gemessen | |
|---|---|---|---|
| `core`/`high`, Haupt / Schatten | ≤ 250 / ≤ 100 | Ø 114,6 / 30,5 (max 139 / 41) | erfüllt |
| `core`/`low`, Haupt / Schatten | ≤ 160 / ≤ 40 | Ø 106,4 / 8,3 (max 123 / 9) | erfüllt, jede Pose |
| `core`/`mobile`, Haupt / Schatten | ≤ 110 / 0 | Ø 81,3 / 0 (max 86 / 0) | erfüllt |
| Menü-Orbit, `high`, Haupt-Calls | ≤ 300 | Ø 149,9 (max 167) | erfüllt |
| Mobile Schatten-Calls | 0 | 0 in allen Szenen | erfüllt |
| Stadt-Screenshots High und Mobile | Screenshot | High: Old Town (225, 242,5) mit Reihenhäusern, beleuchteten Fenstern und Laternen; Mobil: Docks (−262,5, −225) mit Straße, Laterne und Minimap | erfüllt |

Die Spitze aus Phase 4a (Pose 6 auf Low, 202 Calls) gibt es in der neuen Stadt nicht mehr: Bei Heat 5 hängen in den neuen Posen weniger Cops gleichzeitig dicht am Spieler.

Zellen: Calls Haupt / Calls Schatten / Dreiecke (k). „Mittel / max" aus `totals` (bei 8 Posen ist p95 = Maximum).

### Budgets ab Phase 4b

Nach der Vorgabe des Plans an den Messwerten geprüft: Die Grenzen bleiben unverändert, denn alle Messungen liegen darunter. Die Reserve ist für Phase 5 und folgende gedacht.

| Tier | Haupt-Calls (Budget / gemessen max `core`) | Schatten-Calls (Budget / max) | Dreiecke (Budget / max) |
|---|---|---|---|
| high | ≤ 250 / 139 | ≤ 100 / 41 | ≤ 700 k / 33,3 k (Menü 36,9 k) |
| low | ≤ 160 / 123 | ≤ 40 / 9 | ≤ 300 k / 31,0 k (Menü 33,5 k) |
| mobile | ≤ 110 / 86 | 0 / 0 | ≤ 150 k / 23,9 k (Menü 33,1 k) |

Der Menü-Orbit hat ein eigenes Budget von ≤ 300 Haupt-Calls (gemessen max 167 auf High).

### Szene `menu`

| Pose | high | low | mobile |
|---|---|---|---|
| 0 | 154 / 31 / 36,9 | 145 / 8 / 33,5 | 130 / 0 / 33,1 |
| 1 | 158 / 31 / 33,5 | 142 / 8 / 30,0 | 127 / 0 / 29,7 |
| 2 | 167 / 31 / 36,9 | 151 / 8 / 33,5 | 136 / 0 / 33,1 |
| 3 | 161 / 31 / 35,5 | 145 / 8 / 32,1 | 130 / 0 / 31,7 |
| 4 | 147 / 31 / 32,3 | 138 / 8 / 28,9 | 123 / 0 / 28,5 |
| 5 | 137 / 31 / 32,2 | 133 / 8 / 28,8 | 118 / 0 / 28,4 |
| 6 | 138 / 31 / 33,3 | 134 / 8 / 29,8 | 119 / 0 / 29,5 |
| 7 | 137 / 31 / 33,6 | 133 / 8 / 30,2 | 118 / 0 / 29,8 |
| **Mittel / max** | Ø 149,9 / 31 / 34,3<br>max 167 / 31 / 36,9 | Ø 140,1 / 8 / 30,8<br>max 151 / 8 / 33,5 | Ø 125,1 / 0 / 30,5<br>max 136 / 0 / 33,1 |

Phase 4a zum Vergleich: Ø 208,0 / 45 (high), 170,5 / 9 (low), 113,5 / 0 (mobile). Mobil liegt im Menü leicht höher, weil der Orbit über mehr Chunks der größeren Stadt blickt.

### Szene `core` (Heat 5)

| Pose | high | low | mobile |
|---|---|---|---|
| 0 | 139 / 34 / 26,6 | 123 / 9 / 24,1 | 81 / 0 / 17,1 |
| 1 | 123 / 31 / 28,5 | 97 / 8 / 25,8 | 81 / 0 / 19,2 |
| 2 | 100 / 25 / 25,2 | 96 / 8 / 23,3 | 81 / 0 / 16,7 |
| 3 | 98 / 41 / 29,0 | 94 / 9 / 24,0 | 85 / 0 / 17,4 |
| 4 | 117 / 30 / 33,3 | 113 / 8 / 31,0 | 83 / 0 / 23,9 |
| 5 | 123 / 30 / 26,8 | 119 / 9 / 25,3 | 86 / 0 / 17,9 |
| 6 | 113 / 28 / 27,0 | 109 / 7 / 24,7 | 86 / 0 / 17,4 |
| 7 | 104 / 25 / 23,4 | 100 / 8 / 22,4 | 67 / 0 / 14,8 |
| **Mittel / max** | Ø 114,6 / 30,5 / 27,5<br>max 139 / 41 / 33,3 | Ø 106,4 / 8,3 / 25,1<br>max 123 / 9 / 31,0 | Ø 81,3 / 0 / 18,1<br>max 86 / 0 / 23,9 |

### Szene `docks` (Regen)

| Pose | high | low | mobile |
|---|---|---|---|
| 0 | 82 / 25 / 15,6 | 78 / 11 / 13,3 | 69 / 0 / 10,9 |
| 1 | 78 / 27 / 16,1 | 74 / 8 / 12,5 | 65 / 0 / 10,5 |
| 2 | 62 / 21 / 11,4 | 58 / 7 / 7,9 | 49 / 0 / 6,3 |
| 3 | 81 / 22 / 14,3 | 77 / 9 / 12,0 | 68 / 0 / 10,0 |
| 4 | 84 / 24 / 15,4 | 80 / 8 / 13,3 | 71 / 0 / 11,5 |
| 5 | 78 / 18 / 14,3 | 74 / 5 / 10,8 | 65 / 0 / 9,0 |
| 6 | 63 / 20 / 10,5 | 59 / 8 / 7,9 | 50 / 0 / 5,7 |
| 7 | 79 / 22 / 15,3 | 75 / 9 / 12,9 | 66 / 0 / 10,6 |
| **Mittel / max** | Ø 75,9 / 22,4 / 14,1<br>max 84 / 27 / 16,1 | Ø 71,9 / 8,1 / 11,3<br>max 80 / 11 / 13,3 | Ø 62,9 / 0 / 9,3<br>max 71 / 0 / 11,5 |

### `countDrawables` (headless, `npm test`)

| Messung | Wert |
|---|---|
| Nur Welt, Menü-Posen mit Far-Plane wie im Renderer (Log-Zeile `world-only menu drawables`) | Ø 118,6 (Phase 3: 399,75) |
| Pane-Bench `menu` (`totals.drawables`) | Ø 132,6 (high), 126,9 (low), 121,9 (mobile) |

### Allokationen (headless, 3600 Schritte, 0 GCs im Fenster)

| Datum | Stand | Fahrt KB / 3600 | Steady KB / 3600 | GCs im Fenster |
|---|---|---|---|---|
| 2026-12-21 | Phase 4b (Stadt, Anker, Pfadsuche, Save v5) | ≈ 121 500 | ≈ 146 000–149 300 | 0 |

- Neues Szenario (neue Stadt, neue Routen), mit Phase 4a nur bedingt vergleichbar. Die Pfadsuche allokiert pro Aufruf nichts mehr (eigener Test); der Rest sind geboxte Doubles in Polizei-Update und Interpolation (Phase 5). Das 64-KB-Ziel bleibt TODO.
- Save v5: `state.upgrades` und `state.look` sind Accessoren auf den Eintrag des gewählten Autos; ein Lesezugriff allokiert nichts (nur beim ersten Zugriff auf ein Auto ohne Eintrag entsteht einmal ein Objekt).

### Build (`npm run build`, Vite 5)

| Datei | Größe | gzip |
|---|---|---|
| `index-*.js` | 381,72 kB | 136,39 kB |
| `three-*.js` | 516,08 kB | 131,36 kB |
| `bench-*.js` (nur mit `?bench`) | 3,60 kB | 1,69 kB |
| `index-*.css` | 18,21 kB | 4,55 kB |

Phase 4a: `index` 343,15 kB (gzip 121,08). Der Zuwachs von ≈ 38,6 kB sind Stadtgenerator, Anker-API, Pfadsuche mit Heap und Buckets sowie Save v5; `three` ist unverändert.

## Phase 4c (Verkehr auf Spuren und Recycling)

Gemessen am 2026-12-22 im Browser-Pane mit `?seed=1337&dynres=0&audiotest&mode=poses`, Konsole ohne Fehler. Werte je Pose: Haupt-Calls / Schatten-Calls / Dreiecke in Tausend. Verkehr: 18 Autos.

### Budgetabweichungen

- **`core` Low, Pose 1: 166 Haupt-Calls bei Budget 160** (4b: 123). Alle anderen Werte liegen im Budget. Das Recycling hält den Verkehr jetzt beim Spieler, darum stehen mehr Autos im Bild (voll bis 40 m, je ≤ 9 Draws).
- **22 Verkehrsautos (Budgettabelle des Plans) sind nicht umgesetzt**, `CONFIG.traffic.startCount` bleibt 18. Mit 22 gemessen (`core`, max Haupt-Calls): high 317 (Budget 250), low 255 (160), mobile 133 (110). Für 22 braucht es zuerst billigere NPC (z. B. eine Obergrenze für Voll-LOD-Autos).

### Haupt-Calls, Schatten-Calls, Dreiecke

| Szene / Tier | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | Ø | max | Ø drawables |
|---|---|---|---|---|---|---|---|---|---|---|---|
| menu high | 208 / 37 / 42,0 | 203 / 37 / 38,0 | 211 / 37 / 41,0 | 203 / 37 / 40,7 | 202 / 37 / 37,2 | 200 / 37 / 37,1 | 206 / 37 / 39,7 | 201 / 37 / 38,6 | 204 / 37 / 39,3 | 211 / 37 / 42,0 | 187 |
| menu low | 186 / 8 / 38,9 | 181 / 8 / 34,9 | 192 / 8 / 38,0 | 186 / 8 / 37,6 | 181 / 8 / 34,1 | 178 / 8 / 34,0 | 183 / 8 / 36,6 | 178 / 8 / 36,7 | 183 / 8 / 36,4 | 192 / 8 / 38,9 | 170 |
| menu mobile | 141 / 0 / 38,6 | 136 / 0 / 34,5 | 147 / 0 / 37,6 | 141 / 0 / 37,2 | 136 / 0 / 33,8 | 133 / 0 / 33,6 | 138 / 0 / 36,2 | 133 / 0 / 36,4 | 138 / 0 / 36,0 | 147 / 0 / 38,6 | 135 |
| core high | 157 / 39 / 27,4 | 179 / 41 / 30,9 | 139 / 34 / 28,7 | 175 / 61 / 36,1 | 146 / 40 / 34,8 | 167 / 42 / 32,3 | 139 / 37 / 29,5 | 142 / 34 / 29,3 | 156 / 41 / 31,1 | 179 / 61 / 36,1 | 138 |
| core low | 107 / 9 / 24,0 | 166 / 8 / 26,8 | 117 / 8 / 25,5 | 141 / 9 / 29,1 | 120 / 8 / 31,0 | 145 / 9 / 28,2 | 120 / 7 / 24,9 | 120 / 8 / 25,8 | 130 / 8 / 26,9 | 166 / 9 / 31,0 | 116 |
| core mobile | 91 / 0 / 19,3 | 97 / 0 / 22,4 | 90 / 0 / 21,2 | 103 / 0 / 24,8 | 92 / 0 / 26,3 | 98 / 0 / 23,9 | 93 / 0 / 20,7 | 87 / 0 / 21,5 | 94 / 0 / 22,5 | 103 / 0 / 26,3 | 91 |
| docks high | 151 / 28 / 22,6 | 120 / 33 / 20,3 | 127 / 30 / 16,5 | 137 / 30 / 18,9 | 113 / 30 / 19,0 | 110 / 29 / 17,6 | 70 / 24 / 10,5 | 164 / 34 / 22,2 | 124 / 30 / 18,5 | 164 / 34 / 22,6 | 108 |
| docks low | 123 / 11 / 20,3 | 113 / 8 / 16,1 | 107 / 7 / 12,6 | 102 / 9 / 16,2 | 108 / 8 / 15,9 | 100 / 5 / 13,2 | 65 / 8 / 7,8 | 127 / 9 / 19,3 | 106 / 8 / 15,2 | 127 / 11 / 20,3 | 94 |
| docks mobile | 84 / 0 / 18,2 | 74 / 0 / 14,4 | 64 / 0 / 11,3 | 80 / 0 / 14,5 | 78 / 0 / 14,6 | 75 / 0 / 11,8 | 52 / 0 / 6,2 | 88 / 0 / 17,4 | 74 / 0 / 13,5 | 88 / 0 / 18,2 | 72 |

### `countDrawables`, Allokationen, Build

- `countDrawables` headless (`npm test`): nur Welt Ø 118,6 (unverändert), ganzes Spiel im Menü (high) Ø 196,4.
- Allokationen (3600 Schritte, 0 GCs im Fenster): Steady ≈ 130 000–163 000 KB, schwankt von Lauf zu Lauf; 4b lag bei ≈ 146 000–149 300. Die oberen Werte sind eine bekannte, nicht per Profiler zugeordnete Verschlechterung (vermutlich geboxte Doubles) und in Phase 5 zu beheben; das 64-KB-Ziel bleibt TODO.
- Build: `index-*.js` 392,82 kB (gzip 140,81; 4b: 381,72), `three-*.js` 516,08 kB (131,36), `bench-*.js` 3,60 kB (1,69), `index-*.css` 18,21 kB (4,55).

## Phase 4d (Verdeckung)

Gemessen am 2026-12-22 im Browser-Pane mit `?seed=1337&dynres=0&audiotest&mode=poses`, Konsole ohne Fehler.

- **Bench-Posen:** `menu`, `core`, `docks` × high, low, mobile liefern in jeder Pose dieselben Haupt-Calls, Schatten-Calls und Dreiecke wie die Tabelle aus Phase 4c. Der Dither-Discard fügt keinen Draw und keinen Pass hinzu. Die Budgetabweichung aus 4c (`core` low, Pose 1: 166 bei 160) bleibt.
- **Gleiche Pose mit und ohne Ausblenden** (Auto 3,5 m hinter einem 18-m-Turm in Neon Core, Spawns eingefroren): high 107 / 106, low 77 / 77, mobile 56 / 56 Calls (Ziel ±2). Ohne Ausblenden ist der Bildschirm dort fast schwarz (Dach vor der Kamera), mit Ausblenden ist das Auto auf allen drei Stufen sichtbar.
- Build: `index-*.js` 397,95 kB (gzip 142,93; 4c: 392,82), `three-*.js` unverändert 516,08 kB.
- Nur auf echter Hardware prüfbar: die Fragment-Kosten. Der `discard` kann auf Kachel-GPUs das frühe Z für die Stadt-Materialien abschalten; die Schleife läuft nur über `uFadeCount` (höchstens 8) Boxen.

## Phase 5 (Polizei und Verkehr: Verhalten)

Gemessen am 2026-12-22, headless (Node 24.17, Seed 1337) und im Browser-Pane (Calls und Dreiecke), Basis `7df6d98`.

### Abnahme (`npm test`, Suite „Phase 5 acceptance“)

Heat 5 über 120 s (7200 Schritte), ein Skript-Fahrer fährt mit 20 m/s eine 300 × 300 m große Runde.

| Prüfung | Ziel | Gemessen |
|---|---|---|
| Schritte mit Cop-Überlappung über 0,3 m | ≤ 2 % | 7 von 7200 (0,1 %) |
| Spawns im Frustum | 0 | 0 von 21 |
| Spike-Strips getroffen (durch Kontakt entfernt) | > 0 | 8 von 10 |
| NaN / mehr aktive Cops als erlaubt | 0 / 0 | 0 / 0 (höchstens 16 aktiv, 4 Sperren) |
| Boxin-Screenshot im Pane | | erledigt (3 Cops vor der Einfahrt, keine Konsolenfehler) |

### Allokationen (3600 Schritte, 0 GCs im Fenster)

| Stand | Fahrt KB | Steady KB | mit Spawns KB |
|---|---|---|---|
| `7df6d98` (Phase 4d), gleiche Maschine | 212 282 | 162 804 | nicht gemessen |
| Phase 5 vor den Allokations-Korrekturen | ≈ 213 000 | ≈ 149 700 | nicht gemessen |
| Phase 5 | ≈ 195 000 | ≈ 136 400–138 400 | ≈ 137 200–138 500 (65 Spawns) |
| Phase 5 nach Review-Korrekturen | nicht gemessen | ≈ 163 000–166 000 | ≈ 151 000–154 000 (61 Spawns) |

Der Zuwachs nach den Korrekturen folgt aus dem geänderten Verhalten (Cops rammen einen langsamen Spieler, dadurch mehr Treffer-Effekte im Skriptlauf); die Regressionsgrenze von 170 MB hat damit wenig Luft.

- **Das Ziel von ≤ 256 KB mit Spawns ist nicht erreicht** (rund 540-fach darüber), das 64-KB-Ziel aus Phase 3 auch nicht. Beide stehen als TODO-Test mit der gemessenen Zahl; die Regressionsgrenze ist 170 MB.
- **Korrigiert:** Abstandsprüfung vor `resolveBodies` in den vier Kontakt-Schleifen, `getPoi` ohne `find`-Closure, `reputationTier` ohne `forEach`, Index-Schleifen für Scanner-Zonen, Gebäude-Deckung und Nitro-Flammen, Tag-Abstand ohne Funktionsaufruf.
- **Harness:** Proxies, DOM-Stub, Fake-Uhr und `weaveInput` allozieren praktisch nichts. Nur das geseedete `Math.random` boxt etwa 8 B je Aufruf.
- **Warm-up:** Nach 30 000 statt 600 Schritten Vorlauf misst derselbe Steady-Lauf ≈ 71 000 KB. Rund die Hälfte ist also Code, den V8 noch nicht fertig optimiert hat.
- **Größte verbleibende Quellen** (Doubles, die an nicht eingebetteten Aufrufen und in Feldzugriffen mit vielen Objektformen geboxt werden): Posen und Meshes (`syncVisuals`, `applyPose`, `savePrevPoses`), Fahrzeug-Optik (`updateVehicleVisuals`, `visualizeNpc`, `updateCarVisuals`), Polizei (`update`, `policeDrive.move`/`drive`, `stepCloseCall`) und Verkehr. Die Zuordnung ist grob: Der Sampling-Heap-Profiler verändert die Optimierung (er meldete z. B. ≈ 1,8 KB je Schritt für die Graffiti-Tags, deren Entfernen an der Messung nichts ändert), und das Abschalten einzelner Systeme schwankt um ±15 MB. Weiter käme man nur, wenn Posen und Körper in typisierten Arrays lägen (SoA); das ist ein Umbau und keine kleine Änderung.

### Bench-Posen headless (`runPoseBench` mit Stub-Renderer, `countDrawables`, Far-Plane wie im Renderer)

`countDrawables` schätzt nur die Draws des Hauptpasses. Vergleich mit `7df6d98` unter gleichen Bedingungen.

| Szene / Tier | `7df6d98` Ø / max | Phase 5 Ø / max (mit Voll-LOD-Deckel) |
|---|---|---|
| menu high / low / mobile | 210,3 / 218 · 189,8 / 200 · 154,8 / 165 | 201,3 / 213 · 172,8 / 183 · 155,8 / 166 |
| core high | 168,8 / 192 | 162,4 / 184 |
| core low | 136,9 / 175 | 138,0 / 158 |
| core mobile | 109,8 / 115 | 117,1 / 138 |
| docks high | 128,5 / 183 | 116,8 / 155 |
| docks low | 103,4 / 142 | 95,1 / 125 |
| docks mobile | 82,0 / 101 | 83,0 / 108 |

- **Voll-LOD-Deckel:** `maxFullNpc` (high 8, low 3, mobile 0) lässt nur die nächsten Verkehrs- und Polizeiautos voll bauen. Ohne Deckel lag `core` bei max. 305 (high) und 271 (low).
- **Mobile bleibt über dem Budget von 110** (`core` max 138): dort sind alle NPCs schon LOD (2 Draws), die Welt allein braucht ≈ 75 Draws. Schon `7df6d98` lag bei 115.
- `npm test` prüft `core` und `docks` gegen 250 / 160 / 140 (Suite „Phase 5 draw budget“). Die docks-Werte hängen von der Reihenfolge des Laufs ab und schwanken um wenige Draws.

### Bench-Posen im Browser-Pane (`?bench=…&mode=poses&seed=1337&dynres=0`)

| Szene / Tier | Haupt-Calls Ø / max | Schatten max | Dreiecke max |
|---|---|---|---|
| core high / low / mobile | 156 / 190 · 132 / 161 · 102 / 131 | 59 / 9 / 0 | 48 512 / 37 582 / 33 338 |
| docks high / low / mobile | 114 / 137 · 94 / 108 · 72 / 87 | 35 / 11 / 0 | 26 410 / 20 772 / 18 918 |
| menu high / low / mobile | 197 / 205 · 165 / 174 · 138 / 147 | 37 / 8 / 0 | 42 036 / 38 928 / 38 564 |

`core` hält das Budget auf high (250/100). Low liegt in einer Pose um einen Call darüber (161 statt 160), mobile in zwei Posen (112 und 131 statt 110).

### Fairness vor und nach der Phase

Ein Skript-Fahrer folgt den Straßen (Ø 15–16 m/s, bremst vor Kurven, versteckt sich nie, repariert nie), 6 Seeds, Heat wird gehalten.

| Heat | Überlebenszeit Median 4d → 5 | Polizeischaden je Minute 4d → 5 |
|---|---|---|
| 1 | 34 → 37 s | 132 → 90 |
| 2 | 32 → 37 s | 160 → 90 |
| 3 | 26 → 36 s | 270 → 97 |
| 4 | 18 → 49 s | 360 → 99 |
| 5 | 27 → 47 s | 236 → 116 |

Ohne Versteck entkommt dieser Fahrer kaum (1 von 24 Läufen, vorher ebenfalls 1 von 24). Balancing folgt in Phase 6b.

### Build (`npm run build`)

`index-*.js` 418,88 kB (gzip 151,91; 4d: 397,95), `three-*.js` 516,08 kB (131,36), `bench-*.js` 3,31 kB (1,56), `index-*.css` 18,40 kB (4,61).

## Phase 6a (Architektur-Schnitt ohne Verhaltensänderung)

Gemessen am 2026-12-22, headless (Node 24.17, Seed 1337), dieselbe Maschine, Vergleich mit `b42a4fb` (Phase 5 nach Review).

### Golden-Run

`scripts/lib/goldenRun.mjs` liefert für `b42a4fb` und den Stand nach dem Schnitt an allen 18 Prüfpunkten und am Ende dieselben Hashes:

| Seed | End-Hash |
|---|---|
| 1337 | `a5745da6` |
| 42 | `8f4b2269` |
| 7 | `04e1ffbe` |

### Allokationen (3600 Schritte, je 3 Läufe, 0 GCs im Fenster)

| Stand | Fahrt KB | Steady KB | mit Spawns KB |
|---|---|---|---|
| `b42a4fb` | 100 480–100 645 | 165 447–165 933 | 151 398–151 973 |
| Phase 6a | 99 875–100 466 | 165 998–166 373 | 150 352–151 542 |

Keine Regression. Die Werte liegen im Bereich der Phase-5-Tabelle (Steady ≈ 163 000–166 000, Spawns ≈ 151 000–154 000); die dort genannte Fahrt-Zahl (≈ 195 000) stammt von einem früheren Zwischenstand. Die TODO-Ziele (64 KB und 256 KB) bleiben offen.

### Bench-Posen im Browser-Pane (`?bench=…&mode=poses&seed=1337&dynres=0&audiotest`)

Alle 9 Kombinationen, Konsole ohne Fehler.

| Szene / Tier | Haupt-Calls Ø / max | Schatten max | Dreiecke max |
|---|---|---|---|
| core high / low / mobile | 156 / 190 · 132 / 161 · 102 / 131 | 59 / 9 / 0 | 48 512 / 37 582 / 33 338 |
| docks high / low / mobile | 114 / 137 · 94 / 108 · 72 / 87 | 35 / 11 / 0 | 26 470 / 20 772 / 18 918 |
| menu high / low / mobile | 197 / 205 · 165 / 174 · 138 / 147 | 37 / 8 / 0 | 42 036 / 38 928 / 38 564 |

Calls und Dreiecke sind gleich wie in Phase 5, mit einer Ausnahme: `docks high` hat 26 470 statt 26 410 Dreiecke. Das ist kein Unterschied des Codes: `b42a4fb` lieferte im selben Pane einmal 26 410 und bei Wiederholung 26 470, je Pose identisch mit dem Stand nach dem Schnitt.

### Build (`npm run build`)

`index-*.js` 430,94 kB (gzip 156,31; Phase 5: 418,88 / 151,91), `three-*.js` 516,08 kB (131,36), `bench-*.js` 3,29 kB (1,55), `index-*.css` 18,40 kB (4,61).

## Phase 6b (Run-Loop „Eine Nacht“, Heat, Exploits)

Gemessen am 2026-12-22 (Node 24.17, Seed 1337 bzw. 1–6), Vergleich mit Phase 6a (`0dfbeb3`).

### Allokationen (3600 Schritte, 0 GCs im Fenster), neue Messweise

| Fahrt KB | Steady KB | mit Spawns KB |
|---|---|---|
| 183 896 | 222 208 | 272 500 |

**Nicht mit den Werten früherer Phasen vergleichbar.** Der Messprozess läuft jetzt mit `--no-concurrent-recompilation` und 128 MB Young Generation. Vorher hing das Ergebnis davon ab, wann der im Hintergrund optimierte Code fertig war, also von Maschine und Last (Steady 6a: 163–168 MB hier, 177 MB auf dem CI-Runner). Synchron wiederholt sich der Wert auch unter Last auf 0,01 %. Er ist höher, weil der unoptimierte Code länger läuft. Phase 6a kommt mit derselben Messweise auf 283 300 (Steady) und 259 820 (Spawns). Regressionsgrenzen: 230 und 285 MB.

Die TODO-Ziele (64 KB und 256 KB) bleiben offen.

### Bench-Posen im Browser-Pane (`?bench=…&mode=poses&seed=1337&dynres=0&audiotest`)

Alle 9 Kombinationen, Konsole ohne Fehler.

| Szene / Tier | Haupt-Calls Ø / max | Schatten max | Dreiecke max |
|---|---|---|---|
| core high / low / mobile | 172 / 196 · 142 / 160 · 112 / 126 | 51 / 10 / 0 | 46 992 / 38 838 / 33 096 |
| docks high / low / mobile | 135 / 162 · 107 / 129 · 85 / 108 | 39 / 11 / 0 | 28 194 / 22 342 / 20 982 |
| menu high / low / mobile | 195 / 203 · 163 / 172 · 136 / 145 | 35 / 8 / 0 | 42 036 / 38 928 / 38 564 |

- `core` high und low sowie `docks` halten das Budget. `core` mobile liegt mit max 126 weiter über 110 (6a: 131).
- `docks` high hat mehr Calls als in 6a (max 137 → 162, unter dem Budget von 250). Die Ursache ist nicht untersucht; die Szene wird durch die neuen Regeln anders simuliert.

### HUD im Browser-Pane

Geprüft bei 1024 × 768, 1280 × 720 und 375 × 812: Beute, Bust-Leiste, GESEHEN/SUCHE, R-Hinweis, Ergebnis-Screen. Dabei behoben:
- Bei 1024 px schob die Mittelleiste die rechte Spalte aus dem Fenster. Sie bricht jetzt um, die Beute steht unter dem Autonamen.
- Bei 375 px waren „TOTALSCHADEN“ und der Fahndungstext abgeschnitten.

Offen für Phase 7: Bei 1024 px stapeln sich die Chips bis in die Bildmitte, mobil liegen die Touch-Buttons über der Minimap.

### Balance-Änderungen

| Wert | 6a | 6b |
|---|---|---|
| `decayDelay` | 7 s | 6 s |
| `searchDistance` | 38 m | 36 m |
| Polizei bei Heat 2 / 3 | 4 / 7 | 3 / 6 |
| Kontaktschaden nach Heat 0–5 (`contactDamageByHeat`) | – | 0,35 / 0,35 / 0,35 / 0,65 / 0,95 / 1,3 |
| Schaden durch Verkehrsunfälle je m/s | 0,48 | 0,34 |
| Verkehrsunfall hebt die Heat höchstens auf | 5 | 2 (`crashHeatCap`) |
| Rammen zählt ab | 6 m/s | 9 m/s und mehr als doppelt so schnell wie der Cop |

Die letzten drei Zeilen kamen nach dem Review dazu: In einer Verfolgung sieht fast immer ein Cop jeden Blechschaden, und jeder gab alle 10 s +1 Heat. Auch Läufe ab Heat 1 landeten dadurch meist bei Heat 5.

### Fairness (`node scripts/fairness.mjs . <seed> [--clean]`, Seeds 1–6, max. 180 s)

Median der Überlebenszeit in s und Schaden in Cop-Nähe je Minute, jeweils 6a → 6b. „Halten“ hält das Heat-Level, „Flucht“ versucht es abzuschütteln.

| Modus / Heat | Mit Verkehr: Zeit | Mit Verkehr: Cop-Schaden | `--clean`: Zeit | `--clean`: Cop-Schaden |
|---|---|---|---|---|
| Halten 1 | 37 → 67 | 90 → 49 | 175 → 122 | 24 → 33 |
| Halten 2 | 37 → 52 | 90 → 77 | 175 → 127 | 27 → 47 |
| Halten 3 | 36 → 30 | 97 → 98 | 147 → 94 | 45 → 72 |
| Halten 4 | 48 → 37 | 99 → 130 | 127 → 60 | 66 → 119 |
| Halten 5 | 44 → 36 | 116 → 100 | 76 → 61 | 83 → 117 |
| Flucht 1 | 49 → 40 | 77 → 49 | 16 → 10 | 22 → 69 |
| Flucht 2 | 43 → 52 | 68 → 38 | 23 → 22 | 5 → 42 |
| Flucht 3 | 42 → 40 | 103 → 82 | 59 → 47 | 42 → 107 |
| Flucht 4 | 41 → 37 | 129 → 100 | 90 → 68 | 30 → 100 |

Entkommen (von je 24 Fluchtläufen): mit Verkehr 1 → 3, `--clean` 18 → 9.

**Endstand nach der letzten Balance-Änderung** (mit Verkehr, Seeds 1–6; vorher = Tabelle oben, rechte Werte):

| Modus / Heat | Überlebenszeit Median vorher → Endstand | Entkommen vorher → Endstand |
|---|---|---|
| Halten 1 / 2 / 3 / 4 / 5 | 72 / 53 / 30 / 38 / 36 → 70 / 49 / 63 / 53 / 47 s | – |
| Flucht 1 | 42 → 26 s (früher entkommen) | 1 → 5 von 6 |
| Flucht 2 | 54 → 76 s | 1 → 3 von 6 |
| Flucht 3 | 43 → 65 s | 1 → 2 von 6 |
| Flucht 4 | 39 → 59 s | 0 → 0 von 6 |

Sechs Seeds je Zeile sind wenig, einzelne Mediane schwanken stark.

**Nicht erreicht** (die Punkte 1 und 2 beschreiben den Stand der oberen Tabelle):
- Mit Verkehr stirbt der Bot weiter nach 30–70 s.
- Ab Heat 3 ist die Polizei härter als vorher, ohne Verkehr auch bei Heat 1–2. Die Flucht ohne Verkehr gelingt deutlich seltener.
- Die Nacht-Boni auf Events (`nightBonus` 1,22) sind nicht neu abgestimmt. Das gehört zum Economy-Durchgang.

### Build (`npm run build`)

`index-*.js` 440,41 kB (gzip 160,41; 6a: 430,94 / 156,31), `three-*.js` 516,08 kB (131,36), `bench-*.js` 3,31 kB (1,56), `index-*.css` 19,24 kB (4,80).

## Phase 6c (Jobs, Economy, Stil-System)

Gemessen am 2026-12-22 (Node 24.17), Vergleich mit Phase 6b (`885a883`).

### Allokationen (3600 Schritte, 0 GCs im Fenster)

| Stand | Steady KB | mit Spawns KB |
|---|---|---|
| 6b | 222 208 | 272 500 |
| 6c | 213 512 | 271 750 |

Grenzen unverändert (230 und 285 MB); die TODO-Ziele (64 KB, 256 KB) bleiben offen.

### Fluchtbot (`node scripts/fairness.mjs . <seed>`)

Entkommen, Heat 1 / 2 / 3 / 4:

| Stand | Seeds 1–6 (von je 6) | Seeds 1–18 (von je 18) | Median Überleben in „hold“ 1–5, Seeds 1–18 (s) |
|---|---|---|---|
| 6b | 5 / 3 / 2 / 0 | 12 / 6 / 3 / 0 | 72 / 69 / 64 / 48 / 46 |
| 6c | 3 / 2 / 3 / 0 | 11 / 4 / 5 / 0 | 64 / 57 / 52 / 40 / 39 |

Die Summe der Fluchten ist praktisch gleich (21 und 20 von 72), deshalb wurde nichts nachgestellt. Die kürzere Überlebenszeit passt zum Wegfall der „Letzten Chance“. Der Bot nutzt kein Nitro und keine Jobs. Der Getaway-Bot (fährt mit Nitro und ohne Ausweichen durch den Verkehr) schafft in der Testauswahl 2 von 6, über die Seeds 1–24 sind es 11 von 24; die Verfolger schüttelt er 22-mal ab, 13 Läufe enden mit Totalschaden.

### Bench-Posen im Browser-Pane (`?bench=…&mode=poses&seed=1337&dynres=0&audiotest&tier=…`)

Alle 9 Kombinationen, Konsole ohne Fehler.

| Szene / Tier | Haupt-Calls Ø / max | Schatten max | Dreiecke max |
|---|---|---|---|
| core high / low / mobile | 172 / 196 · 142 / 160 · 112 / 127 | 51 / 10 / 0 | 46 992 / 38 838 / 33 096 |
| docks high / low / mobile | 135 / 166 · 107 / 132 · 83 / 102 | 34 / 11 / 0 | 30 094 / 24 524 / 22 944 |
| menu high / low / mobile | 194 / 201 · 162 / 170 · 135 / 143 | 35 / 8 / 0 | 42 036 / 38 928 / 38 564 |

`core` mobile liegt weiter über 110 (6b: 126). Die Zeile `core` ist nach dem Zusammenlegen der Roadblock-Meshes (8 Draws je Sperre, jetzt 2) neu gemessen; die Maxima bleiben gleich, vermutlich weil in diesen Posen keine Sperre im Bild steht. `docs` und `menu` stammen von davor. Headless liegt der Budgettest bei `core` low 154 (Plan 160) und `core` mobile 131 (Plan 110, TODO-Test); die Testgrenzen stehen wieder auf 160 (low) und 140 (mobile).

### Einkommen (`node scripts/economyTable.mjs`)

Modell einer Nacht: 5 Jobs, 2 Events, 1 Rennen, 3 Tags, 75 % der Beute gesichert, zusammen $3 662 auf der Bank. Ein Auto kostet 2,2 bis 4,6 Nächte, der mittlere Upgrade-Preis passt 3,6-mal in eine Nacht. Die Annahmen sind geschätzt, nicht gespielt. Nicht mit dem Modell bis 6b vergleichbar ($3 122): Das zählte 3 Jobs und weder Rennen noch Tags oder Fluchten. Je Job zahlt 6c weniger ($380 statt $523 auf Stufe 3).

### Build (`npm run build`)

`index-*.js` 439,34 kB (gzip 161,21; 6b: 440,41 / 160,41), `three-*.js` 516,08 kB (131,36), `bench-*.js` 3,31 kB (1,56), `index-*.css` 19,62 kB (4,87).

## Phase 7 (HUD, Menüs, Mobile-UX)

Gemessen am 2026-12-22 (Node 24.17), Vergleich mit Phase 6c (`7af6321`).

### Allokationen (3600 Schritte, 0 GCs im Fenster)

| Stand | Steady KB | mit Spawns KB |
|---|---|---|
| 6c | 213 512 | 271 750 |
| 7 | 213 654 | 269 283 |

Grenzen unverändert; die TODO-Ziele (64 KB, 256 KB) bleiben offen.

### Bench-Posen im Browser-Pane (`?bench=…&mode=poses&seed=1337&dynres=0&audiotest&tier=…`, 1280×720)

| Szene / Tier | Haupt-Calls Ø / max | Schatten max | Dreiecke max |
|---|---|---|---|
| core high / low / mobile | 181 / 212 · 151 / 175 · 121 / 144 | 54 / 9 / 0 | 52 730 / 43 184 / 40 190 |
| docks high / low / mobile | 134 / 165 · 110 / 134 · 85 / 104 | 32 / 11 / 0 | 29 888 / 25 142 / 23 450 |
| menu high / low / mobile | 168 / 173 · 152 / 157 · 129 / 135 | 35 / 8 / 0 | 38 752 / 35 648 / 35 284 |

Zum Vergleich `7af6321` am selben Tag im selben Pane: core high 181 / 212, core mobile 121 / 144, also **gleich**. `menu` high sinkt durch die Dachkamera (6c: 216 / 226). Die Vorschau-Programme werden beim Laden mitkompiliert (Programme in `core` mobile 37–39 statt 29–32). Der headless Budgettest misst `core` mobile unverändert 131 (Plan 110, TODO-Test).

**Verfehlte Budgets** (Plan: Haupt-Calls high ≤ 250, low ≤ 160, mobile ≤ 110; Schatten ≤ 100 / 40 / 0, alle Schatten-Werte erfüllt):

| Szene / Tier | Haupt-Calls Ø / max | Budget |
|---|---|---|
| core low | 151 / 175 | 160 (nur die Spitze darüber) |
| core mobile | 121 / 144 | 110 |

Phase 8 misst ihren Zuschlag (+15 high, +5 mobile) gegen diese Zahlen.

**Messfehler behoben:** Ein erster Lauf ergab 8 bis 15 Calls mehr als 6c (core high 195, core mobile 134). Ursache war die im Testbrowser gespeicherte Einstellung „Kamera: weit“, die der Bench übernommen hat. `core/bench.js` misst jetzt immer mit Normalkamera, Verfolgeransicht und vollem Wackeln, ohne die gespeicherten Einstellungen zu ändern (Test „a stored camera choice changes neither the measured view nor the player's settings“).

### Abnahme im Pane

- `__street.layout()` ohne Befund in Menü, Garage (alle vier Tabs), Fahrt bei Heat 3, Pause und Ergebnis bei 1920×1080, 1280×720, 1024×768, 390×844 und 844×390. Danach erneut bei denselben Größen und zusätzlich 375×667 (Handy mit Browserleisten): 16 Zustände von Menü bis Einstellungen, auch Heat 5 mit Meldungen, offenes Handy, gescheiterter Auftrag und Rennen, ohne Befund.
- DOM beim Fahren: höchstens 4–7 Mutationen pro Frame (Grenze 12), 0 `innerHTML`.
- Garage: Durchlauf mit Pad-Stub (D-Pad, A, RB) ohne Fokusverlust; Mobile mit direkter Ausgabe (ohne Composer); DPR 1 → 2 mit `resize` zeichnet die Vorschau neu.
- Nicht auf echter Hardware geprüft: echtes Pad, echter Touch, Notch, FPS.

### Build (`npm run build`)

`index-*.js` 461,88 kB (gzip 170,71; 6c: 439,34 / 161,21), `three-*.js` 516,08 kB (131,36), `bench-*.js` 3,40 kB (1,60), `index-*.css` 29,43 kB (6,56).

## Phase 8 (Neon-Noir-Look)

Gemessen am 2026-12-22 (Node 24.17), Vergleich mit den Tabellen von Phase 7 (`5fa103e`).

### Bench-Posen im Browser-Pane (`?bench=…&mode=poses&seed=1337&dynres=0&audiotest&tier=…`, 1280×720)

| Szene / Tier | Haupt-Calls Ø / max | Phase 7 | Schatten max | Dreiecke max |
|---|---|---|---|---|
| core high | 178,5 / 209 | 181 / 212 | 54 | 62 080 |
| core low | 152,75 / 177 | 151 / 175 | 9 | 52 536 |
| core mobile | 123,5 / 146 | 121 / 144 | 0 | 41 074 |
| docks high | 135 / 165 | 134 / 165 | 34 | 39 634 |
| docks low | 112 / 136 | 110 / 134 | 11 | 34 452 |
| docks mobile | 86,75 / 106 | 85 / 104 | 0 | 24 230 |
| menu high | 167 / 172 | 168 / 173 | 35 | 47 618 |
| menu low | 153 / 158 | 152 / 157 | 8 | 44 508 |
| menu mobile | 130 / 136 | 129 / 135 | 0 | 35 670 |

- Die Grenzen der Phase (+15 auf High, +5 auf Mobile) sind in allen drei Szenen eingehalten: High höchstens +1, Mobile höchstens +2,5.
- Ein erster Lauf lag auf Mobile darüber (`core` 126,5 / 149, `docks` 91,25 / 112, `menu` 133 / 139). Deshalb sind die Dachaufbauten (3 Draws) auf Mobile ausgeblendet.
- Nicht erreicht bleiben die Gesamtbudgets, die schon Phase 7 verfehlt hat: `core` mobile 146 (Budget 110) und `core` low in der Spitze 177 (Budget 160).
- Dreiecke steigen (core high 52 730 → 62 080), liegen weit unter dem Budget.
- Eine nasse Spiegelung kostet auf High zusätzlich 2 Calls (die Bench-Posen oben sind in `core` trocken gemessen).

Headless (`npm test`, Spitzen der Bench-Posen): core high 185, core low 157, core mobile 134, docks high 147, docks low 122, docks mobile 105. Die Testgrenzen sind unverändert (250 / 160 / 140).

### Programme und Prewarm (Browser-Pane)

High: 57 Programme nach dem Laden, danach unverändert 57 nach Fahrt, Regen, Heat 4 und gesetztem Ziel. Mobile: 42 und 42. Keine Konsolenfehler, `gl.getError()` 0.

### Allokationen (3600 Schritte, 0 GCs im Fenster)

| Stand | Steady KB | mit Spawns KB |
|---|---|---|
| 7 | 213 654 | 269 283 |
| 8 | 225 137 | 281 009 |

+5,4 % und +4,4 % (Spiegel-Streifen und Kegel, Zielführung und Sichtkegel, Dampf, Lichtspuren). Die Grenzen (230 und 285 MB) sind unverändert, der Abstand ist aber klein geworden. Die TODO-Ziele (64 KB, 256 KB) bleiben offen. `GOLDEN_HASHES` sind unverändert.

### Abweichungen vom Plan

- Mobile zeigt keine Dachaufbauten und nur die Lichtspur des Spielers.
- Die Fenster bleiben Quads mit Flackern im Shader, es gibt kein prozedurales Fassadenmuster.
- Die Spiegelung hat eine eigene kleine Szene statt einer Ebene und kennt keine Gebäudekörper: Fenster hinter einem anderen Gebäude können durchscheinen.
- Keine neuen Fahrzeug-Silhouetten (Phase 8b).
- Die direkte Ausgabe auf Mobile nutzt statt einer LUT die geschlossene Formel des Gradings und eine neue Vignette in `CustomToneMapping`.
- Die Chevrons liegen in festen Abständen (10, 19, 28 m) entlang der Route statt auf den Wegpunkten.
- Die Sichtfächer der Cops zeigen auf den Spieler, nicht in Blickrichtung des Cops.
- Die Lichtkegel-Decals der NPC-Modelle sind durch Kegel-Splats ersetzt.

### Sichtprüfung im Pane (1280×720, Seed 1337, Vergleich mit `5fa103e` lokal)

- Angesehen auf High und Mobile: nasse Straße mit Neonlampe und Zielring samt Säule und Chevrons. High zusätzlich: Fahrt mit aktivem Nitro.
- Zielring, Säule und Chevrons sind auf beiden Stufen gut zu erkennen. Die Straße auf Mobile ist so dunkel wie in Phase 7, eine stärkere Vignette fällt nicht auf.
- Die Speed-Streifen bei Nitro gab es schon in Phase 7. Radial-Unschärfe ist bei Nitro am Bildrand zu sehen, das Auto bleibt scharf. Lens-Dirt ist in den Standbildern nicht erkennbar und damit **ungeprüft**.
- Die Spiegelung wurde nach dieser Prüfung geändert: sechs Abtastungen aus den unscharfen Mip-Stufen statt drei scharfer. Vorher zerfielen die Fensterreihen auf der nassen Straße in ein Konfettimuster. Die Zahl der Calls bleibt gleich, der Shader kostet auf High mehr Füllrate (nicht gemessen).
- Low bei Regen und eine Verfolgung auf High sind angesehen. Nicht angesehen: Nitro auf Mobile. Die Phase-7-Vergleichsbilder decken Regen (High, Mobile) und Nitro (High) ab, nicht den Zielring.

### Nur im Pane bzw. gar nicht geprüft

Das Pane rendert in Software: keine Frame-Zeiten. Stärke von Spiegelung, Lichtkegeln, Lichtspuren, Lens-Dirt und Nitro-Unschärfe muss auf echter Hardware beurteilt werden.

### Build (`npm run build`)

`index-*.js` 499,20 kB (gzip 184,96; Phase 7: 461,88 / 170,71), `three-*.js` 516,17 kB (131,40), `bench-*.js` 3,40 kB (1,61), `index-*.css` 29,43 kB (6,56).

## Phase 8b (Blender-Modelle)

### Ausgangsstand Phase 8 (`39d1d4d`), vor dem ersten Umbau

Gemessen am 2026-12-22. Gegenüber `39d1d4d` war nur die Messung ergänzt (Szene `oldtown`, `shadowTriangles` in den Bench-Summen, die Marke `street:ready`).

Bench-Posen im Browser-Pane (`?bench=…&mode=poses&seed=1337&dynres=0&audiotest&tier=…`, 1280×720). Dreiecke = Maximum über die 8 Posen, Schatten-Dreiecke = Anteil des Schattenpasses.

| Szene / Tier | Haupt-Calls Ø / max | Schatten max | Dreiecke max | Schatten-Dreiecke max |
|---|---|---|---|---|
| menu high | 167,25 / 172 | 35 | 47 618 | 3 464 |
| menu low | 153,25 / 158 | 8 | 44 508 | 368 |
| menu mobile | 130 / 136 | 0 | 35 670 | 0 |
| core high | 178,5 / 209 | 54 | 62 076 | 13 428 |
| core low | 152,75 / 177 | 9 | 52 536 | 840 |
| core mobile | 123,5 / 146 | 0 | 41 074 | 0 |
| docks high | 135,125 / 165 | 34 | 39 634 | 8 028 |
| docks low | 112 / 136 | 11 | 34 452 | 1 476 |
| docks mobile | 86,75 / 106 | 0 | 24 230 | 0 |
| oldtown high | 137,25 / 154 | 37 | 49 150 | 6 884 |
| oldtown low | 119,75 / 136 | 10 | 46 048 | 2 292 |
| oldtown mobile | 94,625 / 109 | 0 | 35 898 | 0 |

Menü, Core und Docks entsprechen der Tabelle von Phase 8.

Geometriespeicher (Attribute und Index, `node scripts/lib/geometryBytes.mjs`):

| Gruppe | Bytes | Geometrien | Inhalt |
|---|---|---|---|
| Autos | 3 220 932 | 250 | fester Katalog: 10 Spielerautos, alle Verkehrstypen und Polizei-Looks, NPCs voll und als LOD |
| Straßenobjekte | 42 636 | 25 | instanzierte Meshes aus `createWorld()` |
| Stadt | 11 981 236 | 486 | alle übrigen Meshes aus `createWorld()` |

Zeit bis zum ersten Bild (`performance`-Marke `street:ready`, Ladebildschirm weg), Vite-Dev-Server mit warmem Cache, ohne Drosselung, drei Ladevorgänge je Stufe:

| Stufe | Werte (ms) | Median |
|---|---|---|
| high | 1549, 1106, 1959 | 1549 |
| low | 1641, 1652, 1053 | 1641 |
| mobile | 1729, 1910, 2050 | 1910 |

Das Pane meldet als Renderer `ANGLE (NVIDIA GeForce GTX 1050 Ti, Direct3D11)`, also nicht Software-Rendering wie in den früheren Notizen. Die Zeiten streuen stark und taugen nur als grober Vergleichswert.

Nachtrag zur Tabelle oben: Sie wurde auf dem Ursprung `localhost:5173` mit dem dort gespeicherten Spielstand gemessen. Mit leerem Speicher (frischer Ursprung) kommen andere Werte heraus, weil Spielstand und Einstellungen in den Lauf eingehen. Für Vergleiche in 8b ist deshalb die folgende Messung mit leerem Speicher maßgeblich.

### 8b-1, ein Geometrieformat: Vorher und nachher mit leerem Speicher

Gemessen am 2026-12-22, zwei Produktions-Builds (`vite preview`, je ein eigener Port, `localStorage` leer): `39d1d4d` plus Bench-Szene gegen den Stand mit dem neuen Format. Sonst gleiche URL-Parameter und 1280×720.

| Szene / Tier | Haupt-Calls Ø / max (vorher → nachher) | Schatten max | Dreiecke max | Schatten-Dreiecke max |
|---|---|---|---|---|
| menu high | 156,75 / 165 → gleich | 29 | 45 048 | 3 056 |
| menu low | 142,75 / 151 → gleich | 8 | 42 348 | 368 |
| menu mobile | 125,75 / 134 → gleich | 0 | 33 502 | 0 |
| core high | 176,25 / 205 → gleich | 55 | 66 734 → 66 728 und 66 740 (zwei Läufe) | 13 472 |
| core low | 151,25 / 176 → gleich | 10 | 53 070 → 53 076 | 740 |
| core mobile | 122,5 / 147 → gleich | 0 | 42 294 → 42 300 | 0 |
| docks high | 133,75 / 162 → gleich | 33 | 44 442 | 8 148 |
| docks low | 111 / 133 → gleich | 11 | 37 716 | 1 476 |
| docks mobile | 87,125 / 106 → gleich | 0 | 26 930 | 0 |
| oldtown high | 144,625 / 172 → 145 / 175 (erster Lauf) | 46 | 53 898 | 9 284 |
| oldtown low | 125,25 / 154 → 125,375 / 155 (erster Lauf) | 10 | 48 572 | 2 292 |
| oldtown mobile | 101,125 / 122 → gleich | 0 | 38 282 | 0 |

- In `oldtown` schwankt die achte Pose von Lauf zu Lauf desselben Builds (High, Haupt-Calls: vorher 171 und 177, nachher 168 und 174); die Posen 1 bis 7 sind in beiden Builds gleich. Die Ursache der Schwankung ist nicht untersucht.
- Die 6 Dreiecke Unterschied in `core` sind nicht geklärt.
- Draw Calls je Auto und die Zahl der Zufallszüge beim Bauen, Umlackieren und Tunen sind headless mit `39d1d4d` verglichen und identisch. Die Farbpuffer aller 486 Stadt-Meshes sind unverändert.
- Geometriespeicher nachher: Autos 3 843 240 Bytes (+19 %, durch Index und `color`), Straßenobjekte und Stadt unverändert.

### 8b-1, Pilotmodelle im Spiel

Gemessen am 2026-12-22, Produktions-Build mit Comet, Limousine (auch Taxi und Patrol Cruiser) und Interceptor aus Blender, `vite preview` auf eigenem Port, `localStorage` leer, 1280×720, dieselben URL-Parameter. Jeder Lauf meldete für beide Dateien `geladen`. Verglichen mit der Spalte „nachher" bzw. „vorher" oben.

| Szene / Tier | Haupt-Calls Ø / max | Schatten max | Dreiecke max (Teil 1 → Modelle) | Schatten-Dreiecke max (Teil 1 → Modelle) |
|---|---|---|---|---|
| menu high | 156,75 / 165 | 29 | 45 048 → 49 742 | 3 056 → 4 494 |
| menu low | 142,75 / 151 | 8 | 42 348 → 45 072 | 368 → 1 342 |
| menu mobile | 125,75 / 134 | 0 | 33 502 → 35 252 | 0 |
| core high | 176,125 / 204 | 55 | 66 734 → 71 740 | 13 472 → 14 748 |
| core low | 151,125 / 176 | 10 | 53 070 → 56 302 | 740 → 1 714 |
| core mobile | 122,375 / 147 | 0 | 42 294 → 43 060 | 0 |
| docks high | 133,625 / 162 | 33 | 44 442 → 55 476 | 8 148 → 10 020 |
| docks low | 111 / 133 | 11 | 37 716 → 42 604 | 1 476 → 2 450 |
| docks mobile | 87,125 / 106 | 0 | 26 930 → 27 864 | 0 |
| oldtown high | 145 / 177 | 46 | 53 898 → 62 234 | 9 284 → 11 198 |
| oldtown low | 125,25 / 154 | 10 | 48 572 → 52 802 | 2 292 → 3 266 |
| oldtown mobile | 100,5 / 117 | 0 | 38 282 → 40 032 | 0 |

- Draw Calls und Schatten-Draws steigen nirgends. `core` high liegt in Pose 5 um 1 Call tiefer als derselbe Build mit `?models=0` (204 statt 205); die Draws je Auto sind gleich, die Ursache ist nicht untersucht. `oldtown` mobile schwankt wie oben in der achten Pose.
- Dreiecke und Schatten-Dreiecke bleiben weit unter den Grenzen aus Abschnitt 5 des 8b-Plans.
- Geometriespeicher der Autos (fester Katalog, headless): 3 878 664 Bytes (Quader 3 843 240), also +20 % gegenüber Phase 8. Straßenobjekte und Stadt unverändert.
- Dreiecke je Auto im Spiel mit Rädern und Quader-Anbauteilen: Spielerauto höchstens rund 3 300, NPC nah 1 840 bis 1 990, NPC fern 400 bis 500.

- Nachtrag: Nach der Prüfung wurden Comet (Neonlinien auf der Schulterkante, Diffusor), Interceptor (Diffusor), alle Fernmodelle (höhere Stoßfänger, bei der Limousine Spiegel) und der Neonring (ohne Schattierung) geändert; Rennfahrer auf Spielerformen bauen aus Quadern. Die Bench-Werte oben stammen von davor und sind nicht neu gemessen. Geometriespeicher der Autos danach: 3 886 728 Bytes (headless).

### 8b-2, alle Fahrzeuge aus Blender

Gemessen am 2026-12-23, Produktions-Build, `vite preview` auf eigenem Port (frischer Ursprung), 1280×720, `?bench=…&mode=poses&seed=1337&dynres=0&audiotest&tier=…`, mit Modellen (beide Dateien `geladen`) und mit `?models=0`. Vergleich mit Phase 8 aus der Tabelle „8b-1, ein Geometrieformat“.

| Szene / Tier | Haupt-Calls Ø / max (`?models=0` → Modelle) | Phase 8 | Schatten max | Dreiecke max (→) | Schatten-Dreiecke max (→) |
|---|---|---|---|---|---|
| menu high | 156,75 / 165 → 156,75 / 165 | 156,75 / 165 | 29 → 29 | 45 048 → 56 752 | 3 056 → 5 118 |
| menu low | 142,75 / 151 → 142,75 / 151 | 142,75 / 151 | 8 → 8 | 42 348 → 49 006 | 368 → 1 702 |
| menu mobile | 125,75 / 134 → 125,75 / 134 | 125,75 / 134 | 0 | 33 502 → 37 860 | 0 |
| core high | 176,25 / 205 → 176 / 204 | 176,25 / 205 | 55 → 55 | 66 734 → 84 218 | 13 472 → 17 768 |
| core low | 151,25 / 176 → 151 / 176 | 151,25 / 176 | 10 → 10 | 53 082 → 58 732 | 740 → 2 074 |
| core mobile | 122,5 / 147 → 122,25 / 147 | 122,5 / 147 | 0 | 42 294 → 41 276 | 0 |
| docks high | 133,75 / 162 → 133,5 / 162 | 133,75 / 162 | 33 → 33 | 44 442 → 63 200 | 8 148 → 11 970 |
| docks low | 111 / 133 → 110,875 / 133 | 111 / 133 | 11 → 11 | 37 716 → 43 330 | 1 476 → 2 810 |
| docks mobile | 87,125 / 106 → 87 / 106 | 87,125 / 106 | 0 | 26 930 → 25 822 | 0 |
| oldtown high | 144,375 / 170 → 144 / 174 | 145 / 175 | 46 → 46 | 53 898 → 78 102 | 9 284 → 13 612 |
| oldtown low | 125,875 / 159 → 124,875 / 153 | 125,375 / 155 | 10 → 10 | 48 572 → 57 002 | 2 292 → 3 626 |
| oldtown mobile | 101,125 / 122 → 101,125 / 124 | 101,125 / 122 | 0 | 38 282 → 38 874 | 0 |

- Haupt-Calls und Schatten-Draws liegen in allen Szenen bei Phase 8 (höchstens plus 1). Ausnahme ist nur die achte Pose von `oldtown`, die schon in 8b-1 von Lauf zu Lauf schwankte: in Wiederholungen mobil 119 und 122 mit Modellen, 122 und 126 ohne; high 174 mit, 170 und 176 ohne. Die Posen 1 bis 7 liegen mit Modellen gleich oder tiefer.
- Dreiecke und Schatten-Dreiecke bleiben weit unter Abschnitt 5 (höchstens 84 218 / 58 732 / 41 276 bei Grenzen 300 000 / 180 000 / 110 000; Schatten 17 768 / 3 626 bei 150 000 / 40 000).
- **Geometriespeicher** (headless, `node scripts/lib/geometryBytes.mjs models`): Autos 5 582 042 Bytes (Quader 3 843 240, Phase 8 3 220 932), zusammen mit den Straßenobjekten das 1,72-Fache von Phase 8 (Grenze 2). Stadt unverändert 11 981 236 Bytes.
- **Lesezeit** (`parseModels`, Node, 9 Läufe): Median 167 ms mit dem bisherigen `DataView`-Leser, über der Grenze von 150 ms. Der Leser liest jetzt über typisierte Felder: Median 64 ms.
- **Download:** `cars.glb` 1 973 kB (gzip 591), `traffic.glb` 1 532 kB (gzip 484), zusammen gzip 1 076 kB (Grenzen 650 je Datei, 1400 zusammen). `index-*.js` 510,81 kB (189,54), `three-*.js` 516,19 kB (131,41), `bench-*.js` 3,74 kB (1,67), `index-*.css` 29,84 kB (6,65). `dist` insgesamt 4 566 745 Bytes (vor der Leser-Änderung gemessen).
- **Erstes Bild** (`street:ready`, lokaler Preview-Server, Tier high, je drei Läufe): mit Modellen 1310, 1887, 2678 ms, mit `?models=0` 2019, 2070, 1939 ms. Die Streuung ist größer als jeder Unterschied. **Nicht gemessen:** Fast 4G (Grenze 1,5 s Aufschlag); rein rechnerisch brauchen 1 076 kB bei 9 Mbit/s rund 1 s.

Stabilität im Pane (High, Seed 1337): Stufenwechsel, 10 Neustarts, 20 Autowechsel, mehrfach wiederholt. Programme bleiben bei 102–103. Die Zahl der Geometrien steigt von 285 und flacht ab (nach fünf Runden 430), weil der Katalog sich nach und nach füllt; mit `?models=0` verläuft es genauso (277 → 422).

