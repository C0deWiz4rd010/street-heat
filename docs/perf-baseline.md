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
