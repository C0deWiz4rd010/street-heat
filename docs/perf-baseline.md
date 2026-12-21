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
