# Architektur

Stand nach Phase 8 des Verbesserungsplans. Alles ist Vanilla-JavaScript (ES Modules), Three.js und DOM-HUD.

## Überblick

```
main.js            verdrahtet Renderer, Welt, Runtime, Input, Settings, Audio und Menüs
 ├─ render.js      EffectComposer (Bloom, Grading, Speed-Lines), Himmel, Env-Map, Schatten-Follow, Qualitätsstufen
 ├─ world.js       Karte (seeded), Instancing, Wasser, Tag/Nacht-Visuals der Welt
 │   └─ world/collision.js  Räumliches Gitter, Push-out aus Gebäuden, Props am Auto, Körpertrennung, nudgePlayer
 ├─ systems.js     Spiellogik in einer Closure: createGameRuntime(...); fester 60-Hz-Takt über core/loop.js, danach syncVisuals(alpha)
 │   ├─ systems/camera.js   Verfolgerkamera (62°, Gier aus Fahrtrichtung, geglätteter Blickpunkt), Heat-Zoom, FOV, Shake; Einstellung chase|north
 │   ├─ systems/traffic.js  Verkehr: Spawning je Bezirk, Achsenfahrt, Trennung, Beinahe-Treffer
 │   ├─ systems/police.js   Polizei: Rollen, Straßenverfolgung, Sichtlinie, Abgang, Kollisionen
 │   ├─ systems/player.js   Spielerauto: Steuerung zu Physik, Kollisionen, Nitro, Drift-Score, Schaden, Game Over, Provoke, Autowechsel
 │   ├─ systems/missions.js Missionen: Auswahl aus Daten, Modifier, Bonusziele, Abgabe, Bosse, Fail und Retry
 │   ├─ systems/weather.js  Tag/Nacht, Wetterfarben und -licht, Blitze, Dampf
 │   ├─ systems/tags.js     Graffiti-Tags
 │   └─ systems/race.js     illegales Straßenrennen
 ├─ vehicles.js    Fahrzeug-Builder: baut aus Archetyp und Modell wenige gemergte Meshes plus Räder (gallery.js: Dev-Galerie mit ?gallery)
 ├─ ui.js          HUD, Menüs, Modals, Minimap (rein lesend auf dem State)
 ├─ input.js       Tastatur, Touch-Stick, Gamepad -> logische Tasten und analoge Achsen
 ├─ audio.js       Web-Audio-Mix, Motor, Effekte, Musik-Sequencer, setSuspended() für verborgene Tabs
 └─ settings.js    Einstellungen (eigener Storage-Key)
```

Das Datenmodell lebt in `state.js` (`createInitialState`), der Spielstand in `save.js`. Alle Werte zum Balancing stehen in `config.js`.

## Reine Logikmodule

Diese Module kennen weder DOM noch Three.js und laufen in `npm test` headless:

| Modul | Inhalt |
| --- | --- |
| `physics/vehicle.js` | `stepVehicle` (Einachs-Modell: Lenkung, dann die unveränderte Geschwindigkeit auf die neuen Achsen projizieren, Motor/Bremsen, gesättigte Reifenkraft, `slipAngle`), Drift-Zustand und Drift-Session, Gierrate aus Stößen, Wandreaktion, Untergründe, Hitbox aus der Form (`vehicleRadius`, `playerRadius`) |
| `world/collision.js` | Räumliches Gitter (`buildGrid`, `buildingsNear`, `obstaclesNear`, von `world.js` re-exportiert). `pushOutBoxes(world, pos, r, out)` schreibt `{hit, nx, nz, depth, inside}` und zählt nur echtes Eindringen (`d² < r² − 1e-6`). `pushOutCar` prüft das Auto als zwei Kreise (±0,25·Länge, Radius 0,55·Breite, `setCarCircles`), `propContact` findet den ersten Prop an diesen Kreisen. `resolveBodies(a, b, massA, massB, minDist, out)` rechnet die Trennung nach Masse aus (Anteile `ax/az`, `bx/bz`), `nudgePlayer(world, p, dx, dz)` verschiebt den Spieler und schiebt ihn sofort ohne Schaden aus Fassaden |
| `ai/police.js` | Straßengraph, A\*, Sichtlinie, Wegpunkte |
| `data/missions.js` | deklarative Missionen, Boss-Aufträge, Modifier, `resolveMission` |
| `scoring.js` | Combo-Multiplikator und -Timer, Heat-Abklingen |
| `economy.js` | Kapazitäten (Karosserie +12 HP je Rüstungsstufe, Nitro +18), Rüstung (`armorDamageFactor`: −8 % Schaden je Stufe, max. ≈ 2,2× effektive HP), Cash pro Run, Preistabelle |
| `progression.js` | Ruf-Stufen, Graffiti-Tag-Verteilung, Auto-Freischaltung über Ruf (`carRequirement`) |
| `save.js` | Format-Version (4), Migration (`paint` wird zu `look`), Laden mit Prüfung |
| `engineTones.js` | Motorstimmen (Wellenformen, Obertöne, Filterresonanz) pro Auto, von `audio.js` beim Autowechsel gesetzt |
| `data/looks.js`, `garagePreview.js` | Kosmetik-Daten (`PAINT_JOBS`, `FINISHES`, `LIVERIES`, Felgen, Neon, Flamme, Licht), `resolveLook` mit Freischaltungs-Fallback; Garage-Drehteller, der mit dem Spiel-Renderer in ein Render-Target zeichnet und in ein 2D-Canvas kopiert |
| `bindings.js`, `gamepad.js` | Tasten-Mapping, Gamepad-Lesen, Rumble-Stärke |
| `music.js`, `siren.js` | Notendaten, Ebenen je Heat, Sirenen-Muster (Synthese in `audio.js`/`siren.js`) |
| `onboarding.js`, `settings.js` | Tutorial-Schritte, Einstellungen mit Validierung |
| `data/vehicles.js`, `vehicleParts.js` | Karosserie-Archetypen (Kontur, Kabine, Radlayout, auch Zweirad), Zivilflotte pro Bezirk (`CIVILIAN_TYPES`, `DISTRICT_FLEETS`, `PALETTES`, `pickCivilian`), Polizei-Looks (`POLICE_LOOKS`, `policeModelFor`, Zivilstreife mit verdeckten Lichtern), Rennrivalen (`pickRivalModels`), Teile-Bibliothek (Spoiler, Racks, Lichtbalken, Beds, Dachextras ...), Lichtstile, Felgenstile |
| `util/math.js` | `clamp`, `wrapAngle`, `turnToward`, Achsen-Helfer |
| `core/loop.js` | Fester Takt: `createFixedLoop({ step, savePrev })` führt pro Frame ganze 1/60-s-Schritte aus und ruft vor jedem `savePrev()` (prev = cur für Spieler, Verkehr, Polizei, Rivalen, Event-Mover, Boss-Transporter); `alpha()` = Rest/Schritt. `interpolatePose` (Winkel über den kürzesten Weg, kein Lerp über 20 m), `savePose` (auch nach jedem Spawn, Teleport und Recycle), `createFrameTrace` (F3: Schritte/Frame, Mesh-Bewegung). Die Schritte schreiben keine Auto-Meshes, das macht nur `syncVisuals`; `state.renderPose` ist die gezeichnete Spielerpose für Kamera, Audio-Listener und Schatten |
| `systems/camera.js` (Helfer) | `cameraYawTarget` (70 % Fahrtrichtung + 30 % Ausrichtung ab 4 m/s, im Rückwärtsgang die Ausrichtung), `stepCameraYaw` (Folgen 2,5/s, max. 2,5 rad/s; nach `cameraShake > 0,4` für 0,5 s nur 1,2), `cameraSpeedRatio` (Bezug `player.maxSpeed` mit Motor-Upgrades) |
| `util/minimap.js` | Minimap-Geometrie, von HUD und Tests geteilt: `worldToMinimap` (Nord-oben, schreibt in ein Scratch-Objekt, keine Allokation pro Frame) und `minimapArrowAngle` (`PI - r`, Pfeil zeigt in Fahrtrichtung) |
| `systems/missions.js` (`missionSlot`) | Missionsplan, rein: `missionSlot(chainIndex, bossCounter)` liefert die nächste Kettenmission (Bezirk, Stufe) oder einen Boss. `chainIndex` zählt verlassene reguläre Missionen, `bossCounter` verlassene Bosse; ein Boss ist eine zusätzliche Stufe (Anzeige 1/1) und verbraucht nie einen Kettenschritt |
| `systems/traffic.js` (`laneCoordinate`) | Fahrspuren: `laneCoordinate(axis, street, direction)` = Straßenmitte + `direction * TRAFFIC_LANE_OFFSET` (1,35 m, Rechtsverkehr) |

## Muster für ausgelagerte Systeme

Neue Teile aus `systems.js` bekommen eine Fabrik mit einem Kontextobjekt und geben ein kleines Interface zurück:

```js
const raceSystem = createRaceSystem({ state, scene, world, audio, ...helferfunktionen });
raceSystem.update(dt);
```

Helferfunktionen (`addScore`, `setStatus`, `spawnPopup` …) sind Funktionsdeklarationen in der Runtime und stehen deshalb schon vor ihrer Textstelle zur Verfügung. Nach jedem Auslagern prüft ein Test-Run, dass nichts fehlt (Import-Check per Parser, Browser-Lauf, `npm test`).

Noch in `systems.js`: Pickups, Welt-Events, Roadblocks und Gefahren, Helikopter, Scanner-Zonen, zerstörbare Props, Garage und Economy-Aktionen, Speichern, dazu die gemeinsamen Helfer (`addScore`, `setStatus`, `spawnParticle` ...), die alle Systeme hineingereicht bekommen. Die Datei ist damit vor allem noch Verdrahtung plus diese kleineren Systeme. `traffic`, `police`, `pickups` und `roadblocks` sind weiter Arrays der Runtime, die Kamera, Minimap und Audio mitlesen.

Regeln an den Nahtstellen (Phase 0):
- **E-Taste an POIs:** `missionSystem.interact(input)` läuft im Physikschritt vor `updatePoiEffects`. Eine abgabebereite Mission am POI bekommt E zuerst; `poiClaimedByMission(poi)` hält Garage und Safehouse dann still. Safehouse: kein Effekt während einer Verfolgung, sonst Heat −1 alle 4,5 s; E besticht für $120 (Sperre 1,8 s) und startet den Gratis-Takt neu, statt mit ihm zu stapeln.
- **Hotkeys:** G und die Zifferntasten wirken in Menü und Garage, im Run nur innerhalb des Garagen-Rings (`state.atGarage`, `garageKeysAllowed()`); sonst meldet die Statuszeile den Grund. P schaltet nur die Run-Pause um (`state.running && state.screen === "playing"`), Menüs, Garage und Game Over behalten ihr eigenes `paused`. `openGarage()` nimmt das Game-Over-Overlay herunter.
- **Verborgener Tab:** `visibilitychange` ruft `setHidden()`: Profil speichern, laufenden Run pausieren (bleibt nach dem Zurückkehren pausiert), `audio.setSuspended(hidden)`. Mit `keepRunningHidden` (main.js setzt es bei `?audiotest` und `?bench`) wird nur gespeichert, damit Pane-Skripte im verborgenen Pane weiterlaufen.
- **Kollision (Phase 1):** Wände und Props schaden nur mit der Geschwindigkeit *in* die Fläche (> 4 m/s) und höchstens alle 0,35 s (`player.wallHitCooldown`); Schaden `= v_n·1,1/(Masse·0,75+0,25)`. Beim Streifen dreht die Nase mit 10/s zur Wandtangente, das Substepping läuft weiter, Wandreibung ist proportional zur Normalgeschwindigkeit. Nicht zerstörbare Props verhalten sich wie Wände; nur ein Prop, der bricht, bremst (anteilig zum frontalen Anteil). Spieler↔Verkehr und Spieler↔Polizei trennen sich in jedem Schritt über `resolveBodies`, der Cooldown begrenzt nur Impuls, Schaden und Effekte. Jede Positionskorrektur von außen (Verkehr, Polizei, Gefahren) läuft über `nudgePlayer`.
- **Schaden:** `player.damage(amount, source)` ist die einzige Stelle für Rüstung (`armorDamageFactor`), `mission.collisionCount` (crash/hazard) und `cleanEscape.crashes` (crash). Aufrufer übergeben den rohen Treffer.
- **Verkehr:** Jedes Auto hat `lane`; ein sanfter Zug hält es dort, nach Mauerkontakt springt es zurück. Gegenverkehr in der eigenen Spur wird weder getrennt noch zum Bremsen herangezogen; Autos in derselben Spur und Querverkehr an Kreuzungen lösen weiter das Vorausschau-Bremsen aus.
- **Spieler-Effekte:** Nitro-Flammen hängen in `playerCar.userData.fx`, einer Gruppe mit `userData.persistent = true`. `replaceCarModel` (Reset, Autowechsel) lässt sie hängen und gibt sie nicht frei; Geometrie und Material sind geteilt (`markShared`).

Hinweis zur Reihenfolge: Die Fabriken werden mitten in `createGameRuntime` aufgerufen. Was ihnen als Wert übergeben wird, muss dort schon existieren, deshalb sind die Helfer Funktionsdeklarationen (hoisted) und keine `const`-Pfeilfunktionen.

## Fixer Takt und Reihenfolge pro Frame

1. `input.update(dt)`: Tastatur-Rampe, Gamepad lesen.
2. `runtime.update(dt, input)`: Physik in festen Schritten (1/60 s), danach Partikel, Fahrzeug-Visuals, Kamera, Audio, HUD.
3. `post.render(...)`: Composer rendert die Szene. Danach schließt `profiler.frame()` den Frame ab.

## Spielstand und Einstellungen

- Profil: `neon-pursuit-profile-v2` (Key bleibt), Format-`version` 4 (`look` statt `paint`). `migrateProfile` hebt ältere Stände an, `loadProfile` begrenzt Werte und wirft unbekannte Autos weg.
- Einstellungen: `street-heat-settings`. Die Grafikstufe schreibt die Render-Pipeline zusätzlich unter `street-heat-quality`.
- Speichern ist gedrosselt (höchstens alle 2 s) und passiert zusätzlich bei Game Over, Tab-Wechsel (`visibilitychange`) und `pagehide`.

## Tests

`scripts/logic-smoke.mjs` gliedert sich in `node:test`-Blöcke (`describe`/`it`) und wird direkt ausgeführt: `npm test` = `node --expose-gc --max-semi-space-size=64 --min-semi-space-size=64 scripts/logic-smoke.mjs`. Geprüft werden Config-Konsistenz, Speicherformat und Migration, Fahrparcours pro Auto, Fahrzeugdaten (Archetypen, Flotten, Hitboxen, Kosmetik, Motorstimmen, Perks), Polizei-Navigation, Missionsdaten, Ruf und Tags, Settings, Onboarding, Musik- und Sirenenlogik, Bindings, Gamepad, Combo und Heat-Abklingen, Economy, Profiler und Seed.

Test-Bibliotheken in `scripts/lib/` (ohne Abhängigkeiten):
- `domStub.mjs`: `document`, `window = globalThis`, `localStorage`, `navigator`, Canvas mit No-op-2D-Kontext. Listener werden mitgeschrieben, `fireEvent()` löst sie aus.
- `audioMock.mjs`: Mock-`AudioContext`, zählt `setTargetAtTime`, kennt `state`, `suspend()`, `resume()`.
- `headlessAllocRun.mjs`: Allokations-Baseline in einem frischen Kindprozess (sauberer Heap, 64 MB junge Generation); der Test verlangt 0 GCs im Messfenster.
- `headlessRuntime.mjs`: `createHeadlessRuntime({ seed })` baut die echte Runtime (`createGameRuntime`, Welt, Autos, KI) mit Stub-Renderer, No-op-Post, zählendem Audio-Proxy und Stub-HUD. `step(n, input)` ruft n-mal `runtime.update(1/60, input)`, `stateHash()` liefert einen Fingerabdruck des Sim-Zustands. `performance.now` läuft dabei auf einer Fake-Uhr.

Determinismus: Three.js zieht Objekt-UUIDs aus `Math.random`. In einem langlebigen Prozess verschieben warme Geometrie-Caches deshalb den Zufallsstrom; der Seed-Vergleich läuft darum in frischen Kindprozessen (`headlessHashRun.mjs`), so wie ein frisch geladener Browser-Tab.

## Messung

- `src/core/profiler.js`: `begin/end(name)`, Ringpuffer über 120 Frames, Mittelwert und p95 für physics, ai, particles, hud, minimap, audio, submit. Ein Wrapper um `renderer.shadowMap.render` zählt die Schatten-Calls getrennt.
- F3-Panel: Calls Haupt/Schatten, Dreiecke, Programme, Geometrien, Texturen, ms pro System, Entity-Zahlen, Tier, Seed. `window.__street.perf.snapshot()` liefert dasselbe als JSON.
- `src/core/rng.js`: mulberry32 und `installSeededRandom(seed)`; aktiv mit `?seed=<n>`, `?bench` (Standard 1337) und im Headless-Runtime.
- `src/core/bench.js`: `?bench=<menu|core|docks>&mode=poses|flight`, Ergebnis in `window.__street.bench`. Ablauf und Tabellen: `docs/perf-baseline.md`.
- URL-Overrides ohne Speichern (`src/core/urlOverrides.js`): `?tier=low|medium|high|mobile`, `?dynres=0`, `?audiotest` (Master 0 statt stumm, Kontext läuft weiter, auch im verborgenen Tab), `?simdt=<hz>|mix` (nur DEV: jeder Frame rückt fest 1/hz s vor bzw. abwechselnd 1/144 und 1/60, statt der Uhr; für das F3-Histogramm einer anderen Bildrate, das Spiel läuft dabei entsprechend schneller oder langsamer).
- Dev-Hook `window.__street` (nur `npm run dev`): `state`, `runtime`, `post`, `renderer`, `ui`, `audio`, das echte `input`, `perf`, `overrides`, `bench` und `fakeInput` (`create`, `weave` aus `src/core/fakeInput.js`). Pane-Skripte treiben die Schleife mit `__street.runtime.update(1 / 60, __street.fakeInput.create({ throttle: true }))`.
- `runPoseBench` setzt am Ende den Profiler zurück, damit die headless gelaufenen Schritte F3 und `perf.snapshot()` nicht verfälschen.

Grafik, Ton und Spielgefühl sind nur im Browser prüfbar.
