# Architektur

Stand nach Phase 8 (Neon Nights v3). Alles ist Vanilla-JavaScript (ES Modules), Three.js und DOM-HUD.

## Überblick

```
main.js            verdrahtet Renderer, Welt, Runtime, Input, Settings, Audio und Menüs
 ├─ render.js      Tiers high|low|mobile anwenden (Schattencaster: `userData.smallCaster`, NPC `userData.npcCaster`), Composer (Bloom, GradeOutputPass: Grade, Streaks, Tone Mapping, sRGB, 3D-LUT, Korn, Lens-Dirt, Nitro-Unschärfe nur High, FXAA; MSAA aus der Basis-Pixel-Ratio, dynres baut die Kette nie neu) oder Direktausgabe (Mobile), dyn. Auflösung mit Frame-Budget (`setFrameBudget`: der 30-FPS-Cap hebt die Schwellen von dynres und Probe an), Himmel, Schatten-Snap im Lichtraum, Pause-Gate, `countDrawables` (Draw-Schätzung headless)
 │   ├─ render/quality.js    rein: Tier-Tabelle, Tier-Erkennung und 3-s-Probe, Post-Ketten-Plan, dyn. Auflösung, `frameTimeThresholds` (Schwellen relativ zum Frame-Cap), `markSmallCaster` (Laufzeit-Props lesen den Tier beim Spawn), Pause-Gate, 30-FPS-Cap
 │   ├─ render/look.js       rein: Neon-Noir-Grade als geschlossene Formel, daraus 32^3-LUT und GLSL, Lens-Dirt
 │   ├─ render/gradePass.js  der einzige Pass nach Render und Bloom
 │   ├─ render/mobileLook.js Direktausgabe: Look und Vignette in CustomToneMapping, ein geteiltes Viewport-Uniform
 │   ├─ render/environment.js Neon-Box für die PMREM-Env-Map (nur spiegelnde Materialien)
 │   ├─ render/materials.js  rein: Env-Map nur für spiegelnde Materialien (markReflective), setFadeOpacity (visible=false bei 0)
 │   ├─ render/reflection.js  planare Spiegelung der Leuchtteile auf nasser Straße (nur High, halbe Auflösung, 2 Draws), Asphalt-Shader-Zusatz
 │   └─ render/splats.js     instanzierte Boden-Decals in 2 Draws (additiv, multiplikativ) mit Typ-Registry: Polizei-Glow rot/blau (alle Tiers), Blob-Schatten und Scheinwerfer-Pool (Mobile); Phase 8: feste Budgets je Gruppe (Polizei, Ziel, Sichtkegel reserviert), Kegel, Spiegel-Streifen, Schaufenster, Regenringe, Marker, Chevrons, Fächer
 ├─ world/         die Stadt (es gibt kein world.js mehr)
 │   ├─ world/build.js      `createWorld`: cityGen-Daten → Meshes, Props und Kollisionslisten; Gitter, Tag/Nacht-Visuals, Prop-Reset; schirmt den Zufallsstrom des Spiels ab
 │   ├─ world/buildContext.js  Zustand des laufenden Baus (Zufall, Mesh- und Prop-Builder, Fenster/Neon), von den Bau-Modulen geteilt
 │   ├─ world/surfaces.js, water.js, buildings.js, structures.js, propKinds.js, materials.js  Straßen/Blöcke, Wasser, Gebäude/Garagen, Einzelobjekte (Container, Kran, Wahrzeichen, POI-Marker), Prop-Typen, Materialien und Texturen
 │   ├─ world/spatial.js    räumliche Abfragen: `insideBuilding`, `pushOutBuildings`, `obstacleAt`, `snapStreet`, `snapToRoad`, `coverAt`, `seesIntoCover`
 │   ├─ world/cityGen.js    rein, mit Seed: Stadt 640 × 640 m (Boulevards 16 m, Avenues 10 m, Gassen 5 m, eine Diagonale), Graph, Blöcke, Gebäude, Props, Container, Garagen (`cover`), Straßennamen, Oberflächen-Raster; fünf Bezirke (`districtIdAt`)
 │   ├─ world/lanes.js      rein: gerichtete Spuren je Graph-Kante (Rechtsverkehr, Versatz je Straßenklasse), Kreuzungsbögen, Abbiegewahl, Konfliktprüfung, Spawn-Raster
 │   ├─ world/anchors.js    rein: Anker-API aus der Stadt (`world.anchors`): POIs, Missionspunkte je Bezirk, Tag-Spots (`${district}-${n}`), Boss-Sites, Event-Spots, Spawn-Knoten
 │   ├─ world/occlusion.js  rein: welche Gebäude die Sicht Kamera → Auto verdecken (Slab-Test, höchstens 8 Fade-Slots, gemeinsame Uniforms)
 │   ├─ world/occlusionShader.js  Dither-Discard dieser Boxen in den Gebäude-Materialien
 │   └─ world/collision.js  Räumliches Gitter, Push-out aus Gebäuden, Props am Auto, Körpertrennung, nudgePlayer
 ├─ core/          Grundbausteine ohne Spielregeln
 │   ├─ eventBus.js          `on`/`emit`, synchron
 │   ├─ screens.js           der eine Screen-Zustand, Übergänge, `inert` und Fokus
 │   ├─ modes.js             Modus-Host (`enter/update/exit/hud/isActive`)
 │   ├─ notify.js            Toasts mit Priorität und Dedupe-Key, Adapter auf die Statuszeile
 │   ├─ rng.js               mulberry32, Seed, `random()` als Quelle der Simulation
 │   └─ loop.js, profiler.js, bench.js, scenario.js, sceneSetup.js, urlOverrides.js, fakeInput.js
 ├─ systems.js     nur Verdrahtung (< 300 Zeilen): createGameRuntime(...) baut ctx, Module und Systeme, liefert das Runtime-Handle
 │   ├─ systems/camera.js   Verfolgerkamera (62°, Gier aus Fahrtrichtung, geglätteter Blickpunkt), Heat-Zoom, FOV, Shake; Einstellung chase|north
 │   ├─ systems/traffic.js  Verkehr auf den Spuren des Stadtgraphen (world/lanes.js): Vorfahrt, Vorausschau, Trennung, Recycling, Beinahe-Treffer, Stau vor Sperren, Ausweichen vor Sirenen
 │   ├─ systems/police.js   Polizei: Rollen, Straßenverfolgung, Sichtlinie, Abgang, Kollisionen
 │   ├─ systems/player.js   Spielerauto: Steuerung zu Physik, Kollisionen, Nitro-Verbrauch, Drift-Score, Schaden, Game Over, Provoke, Autowechsel
 │   ├─ systems/missions.js Aufträge (Jobs): Phasen, Modifier, Bonusziele, Abgabe, Weiterziehen, Bosse, Fail und Retry
 │   ├─ systems/weather.js  Dauer-Nacht-Atmosphäre, Wetterfarben und -licht, Blitze, Dampf
 │   ├─ systems/night.js    rein: Nachtuhr, time.cycle 0 (22:00) bis 2 (Morgengrauen), Dämmerungsfaktor
 │   └─ systems/race.js     illegales Straßenrennen
 ├─ game/          Spielregeln, je eine Fabrik `createX(ctx)` (Phase 6a)
 │   ├─ simStep.js, frameLoop.js, presentation.js   fester Schritt, Frame mit Hotkeys, Interpolation + Audio + HUD + Render
 │   ├─ runReset.js          reine `resetRunState(state, spawn)` und der Run-Neustart
 │   ├─ run.js, runLoop.js   eine Nacht: reine Regeln (Bust, Banken, drei Enden) und ihre Verdrahtung
 │   ├─ economy.js, wanted.js, cover.js, queries.js  Score/Cash/Ruf/Contracts, Heat und EMP, Deckung, reine Stadtfragen
 │   ├─ pickups.js, events.js, spawnDirector.js      Pickups, Welt-Events, wo etwas erscheint
 │   ├─ roadblocks.js, hazards.js, destruction.js, helicopter.js, style.js, pois.js, environment.js
 │   ├─ garage.js, profile.js, screenControl.js      Shop, gedrosseltes Speichern, Menü/Pause/Tab
 │   ├─ vehicleVisuals.js, meshes.js, feedback.js, perfStats.js
 │   └─ tags.js              Graffiti-Tags
 ├─ vehicles.js    Fahrzeug-Builder: Spielerauto (eigener Lack, Details und Lichter vertexfarbig pro Look, 4 drehende Räder mit je 1 Draw, ≤ 9 Draws) und NPCs (geteilte Materialien, ≤ 9 Draws, Polizei ≤ 11, LOD 2 Draws über setCarLod/npcLodDist, voll gebaut höchstens `maxFullNpc` Autos je Stufe: die nächsten) (gallery.js: Dev-Galerie mit ?gallery)
 ├─ effects.js     Partikel als SoA-Pools mit Swap-Remove (Trümmer, Funken, Rauch als 2 InstancedMeshes, Regen), Kapazität je Tier; Bremsspuren in festen Slots mit addUpdateRange
 ├─ ui.js          HUD, Menüs, Modals, Minimap (rein lesend auf dem State); Text, Tacho und Minimap im 30-Hz-Takt, Garage und Menü-Contract nur auf ihrem Screen
 │   └─ ui/dom.js           Schreiben nur bei echter Änderung (setText, setHTML, setNumber, setScaleX, setOpacity, setClass ...), zählt DOM-Mutationen und innerHTML-Writes pro Frame
 ├─ input.js       Tastatur, Touch-Stick, Gamepad -> logische Tasten und analoge Achsen
 ├─ audio.js       Web-Audio-Mix, Motor, Effekte, Musik-Sequencer; der Context läuft nur sichtbar und nicht stumm (setSuspended, setMuted → suspend)
 │   └─ audio/params.js     setParam: setTargetAtTime nur bei einer Änderung über max(1e-4, 0,5 %), jumpParam für Sprünge
 └─ settings.js    Einstellungen (eigener Storage-Key, `settingsVersion`)
```

Das Datenmodell lebt in `state.js` (`createInitialState`, `applyProfile`, `profileFromState`), der Spielstand in `save.js`. Upgrades und Looks gelten pro Auto (Car Mastery): `state.carUpgrades` und `state.carLooks` halten sie je Auto-Id, `state.upgrades` und `state.look` sind Accessoren auf den Eintrag des gewählten Autos, daher lesen `deriveSpec`, Tuning-Teile, Garage und Economy automatisch das aktive Auto. Alle Werte zum Balancing stehen in `config.js`.

## Verdeckung (CAM-3)

`game/presentation.js` ruft einmal pro gezeigtem Frame (und je Bench-Schritt) `occlusion.update(dt, camera.position, renderPose, ...)` auf; `reset()` läuft bei Run-Reset und Teleport, in Menü und Garage ist die Verdeckung aus.

- **Erkennung** (`world/occlusion.js`): fünf Sichtlinien (Mitte, Bug, Heck, Flanken des Autos) zur Kamera gegen die Gebäude-AABBs aus dem räumlichen Gitter, dazu Garagendächer und der Schlot der Foundry. Erst oberhalb von 1,5 m zählt ein Treffer.
- **Slots:** höchstens 8, nach Abstand zum Auto sortiert; `amount` folgt mit 6/s. Ein Slot wird erst frei, wenn sein Gebäude wieder voll sichtbar ist. Mit reduzierter Bewegung wird sofort umgeschaltet.
- **Shader-Vertrag:** `uFadeBoxes[8]` (vec4 minX, minZ, maxX, maxZ), `uFadeHeight[8]`, `uFadeAmount[8]`, `uFadeCount`, ein Objekt für alle Materialien. `applyOcclusionFade(material)` hängt den Discard an `onBeforeCompile` und erweitert `customProgramCacheKey`; `toLambert` und `toReducedStandard` übernehmen ihn. Betroffen sind die Buckets flat, solid, facade, roof, windows, neon, landmarkGlass sowie Antennen und Warnleuchten, nicht Asphalt, Wasser, übrige Props und Autos.
- **Darstellung:** festes 4×4-Bayer-Muster im Opaque-Pass (13 von 16 Pixeln bei voller Stärke), unterhalb 1,5 m bleibt alles stehen. Die im Plan genannte Schwelle mit `sin(time)` wurde nicht übernommen, weil sie sichtbar pulsiert. Das Schatten-Material bleibt unverändert, ausgeblendete Gebäude werfen weiter Schatten.

Wer ein neues Gebäude-Material anlegt, muss `applyOcclusionFade` darauf anwenden (ein Test prüft die Stadt-Buckets).

## Lichtstreifen, Lichtspuren und Shader-Prewarm (Phase 8)

- **Blender-Modelle** (Phase 8b): `render/models.js` holt `assets/models/*.glb` (`loadBytes`, 6 s) und liest sie in unveränderliche Vorlagen (`parseModels`, privater Zufallsstrom); fällt eine Datei aus, bauen die Quader. `main.js` baut das Spiel in `boot()` erst danach (Ladebalken `ui/loading.js`); `?models=0` und `MODELS_ENABLED` schalten ab, `__street.models` und das Bench-Ergebnis nennen den Stand je Datei.
- **Autos aus Modellen** (seit 8b-2 alle): jede Form (Schlüssel `Karosserie:Länge:Breite:Höhe`) kommt samt Rädern, Lichtern und Blaulicht aus den Vorlagen (Spielerautos in `cars.glb`, der Rest in `traffic.glb`), mit denselben Meshes, Materialien und Draws wie die Quader, die als Rückfall bleiben. Rennfahrer auf Spielerformen tragen das Spielermodell mit NPC-Rädern. Teile, die eine Karosserie selbst mitbringt, stehen in ihren `builtIn`-Extras; dafür entsteht kein Quader. Die Quelle steht in jedem Cache-Schlüssel; `createCar(…, { models: false })` erzwingt Quader. Zufallsregel: erst entsteht die Quadergeometrie wie bisher im Spielstrom, danach die Modellgeometrie auf eigenem Strom. Die gebackene Schattierung wirkt mit `AO_STRENGTH`. Die Fernmodelle des Verkehrs (je Lackfarbe) gibt `releaseFarModels()` beim Neustart frei.
- **Offen aus „Ein Geometrieformat“:** Regel 6 des 8b-Plans (instanzierte Straßenobjekte, Sperren, Nagelband, Aufsammler, Hubschrauber mit `vertexColors` und weißem `color`) ist noch nicht umgesetzt; sie kommt mit den Objektmodellen in 8b-4.
- **Anker:** `partContext()` (`vehicleParts.js`) liefert für Modell und Quader dieselben zwölf Punkte; Anbauteile, Upgrade-Teile, Scheinwerfer, Straßenlichtkegel, Lichtspuren, Nitroflamme und Schadensrauch (`hood`) lesen sie (`car.userData.parts.anchors`). Anbauteile und Upgrade-Teile sind Blender-Teile, je Karosserie angepasst (`part/…` und `upgrade/…`, Werkzeug `tools/blender/attach.py`), höchstens 5 cm vom Blech (`scripts/lib/attachmentGap.mjs`).
- **Werkzeug:** `tools/blender/` (`npm run art`, `npm run art:check`; Blender 4.5.10, nur lokal) schreibt `src/assets/models/*.glb` und `manifest.json`; `spec.mjs` leitet die Maße aus den Spieldaten ab, `overrides/<name>.blend` ersetzt ein Skriptmodell. Die Galerie `?gallery` zeigt jede Form, jeden Polizei-Look und jedes Sonderfahrzeug neben dem Quaderauto, nah und aus der Spielkamera, fünf je Seite (V wechselt, `,` `.` blättern, L Fernmodelle, U Upgrade-Teile; im Pane `__street.gallery.show({page, angle, steer, lod, tuned, onlyNew})`).
- **Lichtstreifen** (`vehicles.js`, `staticGeometry`): eine Leiste hinten liegt in der Rücklicht-Geometrie, eine vorn in der Scheinwerfer-Geometrie (damit auch im Licht-Mesh der LOD). Das Spielerauto hat zusätzlich zwei Linien an den Flanken in seiner Neonfarbe (`lights`-Mesh). Keine neuen Draws, keine neuen Silhouetten.
- **`render/lightTrails.js`:** ein Mesh mit festem Pool (5 Plätze × 2 Bänder × 16 Punkte), 1 Draw für alle Spuren. Platz 0 ist der Spieler, die übrigen die nächsten Cops bis 60 m (Tier-Feld `trailCops`: High und Low 4, Mobile 0). Stärke aus dem Tempo (ab 7 m/s, voll ab 27 m/s), heller bei Nitro (1,8) und Bremsen (1,4); bei „weniger Bewegung“ kürzer (7 Punkte) und halb so hell. Geleert bei Sprüngen über 20 m, bei jedem Setzen des Spielers (`snapPlayerPose`: Reset, Teleport, Bench-Pose), bei Autowechsel, neuem Cop-Objekt und in Menü, Garage und Ergebnis. Ohne sichtbare Spur ist das Mesh unsichtbar.
- **Prewarm** (`game/roadblocks.js`): `runtime.prewarm()` kompiliert neben den Polizei- und Sperren-Autos die ganze Szene (auch noch unsichtbare Objekte: Lichtspuren, Zielsäule, Hologramme) und auf High beide Programme der Spiegelung (`reflection.prewarm()`; das Stadt-Mesh wird erst bei Nässe gemergt, weil es die Nacht-Helligkeit dieses Moments einbackt).
- **Mobile-Draws:** Die drei Dachaufbau-Batches sind auf Mobile ausgeblendet (Tier-Feld `roofObjects`, `userData.roofObject`), damit der Zuschlag im Rahmen bleibt.

## Gebäude und Atmosphäre (Phase 8)

- **Fenster:** bleiben Quads im Stadt-Mesh (kein Fassadenmuster im Shader: die Spiegelung nutzt dieselben Quads, und die Quads kosten nur zwei Dreiecke). `applyWindowFlicker` (`world/materials.js`) rechnet den Seed je Fenster aus dessen Mittelpunkt: etwa 3 % flackern wie ein Fernseher, 5 % gehen alle paar Sekunden aus und an. Uhr und Schalter liegen in `windowUniforms`; bei „weniger Bewegung“ steht alles.
- **`world/streetDetails.js`** (rein): Dachaufbauten, Kantenleisten, Hologramm-Plätze und Gullydeckel, je aus einem eigenen Zufallsstrom. Ohne Kollision.
- **Kantenleisten** liegen im Neon-Bucket und nur in Chunks, die schon ein Neon-Mesh haben (keine neuen Draws).
- **Dachaufbauten:** `roofVent`, `roofTank`, `roofAc` über den Prop-Builder, ungeteilt (3 Draws, nicht auf Mobile), mit Verdeckungs-Fade. Die Geometrie ist Platzhalter für Phase 8b.
- **Hologramme** (`world/holograms.js`): höchstens 12, ein InstancedMesh, additiver Scanline-Shader, an Südfassaden in Neon Core ab 4,6 m Höhe.
- **Dampf** an Gullydeckeln kommt aus dem Rauch-Pool (Tier-Feld `streetSteam`: High und Low).

## Reine Logikmodule

Diese Module kennen weder DOM noch Three.js und laufen in `npm test` headless:

| Modul | Inhalt |
| --- | --- |
| `physics/vehicle.js` | `stepVehicle` (Einachs-Modell: Lenkung, dann die unveränderte Geschwindigkeit auf die neuen Achsen projizieren, Motor/Bremsen, gesättigte Reifenkraft, `slipAngle`), Drift-Zustand und Drift-Session, Gierrate aus Stößen, Wandreaktion, Untergründe, Hitbox aus der Form (`vehicleRadius`, `playerRadius`) |
| `world/collision.js` | Räumliches Gitter (`buildGrid`, `buildingsNear`, `obstaclesNear`). `pushOutBoxes(world, pos, r, out)` schreibt `{hit, nx, nz, depth, inside}` und zählt nur echtes Eindringen (`d² < r² − 1e-6`). `pushOutCar` prüft das Auto als zwei Kreise (±0,25·Länge, Radius 0,55·Breite, `setCarCircles`), `propContact` findet den ersten Prop an diesen Kreisen. `resolveBodies(a, b, massA, massB, minDist, out)` rechnet die Trennung nach Masse aus (Anteile `ax/az`, `bx/bz`), `nudgePlayer(world, p, dx, dz)` verschiebt den Spieler und schiebt ihn sofort ohne Schaden aus Fassaden |
| `world/spatial.js` | Abfragen auf der gebauten Welt, ohne Three.js: `insideBuilding` und `pushOutBuildings` (Gebäude-AABBs und Container-OBBs), `obstacleAt`, `snapStreet` (Liniengitter) und `snapToRoad` (jede Straße, auch Gassen und Diagonale), `coverAt` und `seesIntoCover` (Garagen-Deckung) |
| `world/cityGen.js` | `generateCity({seed, pois})` / `getCity` (gecacht): `roads` (Klasse, Breite, Name), `nodes`/`edges` (Kreuzungen, Einmündungen, Diagonale), `blocks` (Bezirk, Art, Teilblöcke), `buildings`, `props`, `containers`, `garages` (`cover: true`), `water`, `lakes`, `landmarks`, `surface` (0,5-m-Raster für `world/heights.js`). Bezirke: `core`, `docks`, `foundry`, `oldtown`, `hillside`; alte Ids (downtown, industrial, park, harbor) über `canonicalDistrictId` in `config.js` |
| `world/anchors.js` | `getAnchors(city)` (gecacht je Stadt) → `world.anchors = {pois, missionPoints[district], tagSpots, bossSites, eventSpots, spawnNodes, playerSpawn}`, jede Id generatorstabil. Straßenanker liegen mittig auf Kanten der Linienstraßen und der Diagonale (innerhalb ihres Bezirks, mit `axis` und Graph-Kante `edge`); POIs tragen ihren Straßenzugang (`roadAccess`). `raceRoute` reiht Event-Spots zu Renn-Checkpoints. Nutzer: Jobs (Ziele, Boss-Sperren und -Transporter), Rennen, Events, Tags, POIs, Spielerstart |
| `ai/police.js` | Straßengraph (`buildRoadGraph(city)` aus dem Stadtgraphen, oder ein Linien-Gitter) mit eigenem Suchzustand: CSR-Adjazenz, Binär-Heap als Open List, `Float32Array`-g/f-Scores und `Int32Array`-Eltern mit Generationszähler statt Reset, Gitter-Buckets (40 m) für `nearestNode`. `searchPath` (Knotenindizes in `graph.search.path`), `nearestNode` und `nextWaypoint` (schreibt in `graph.waypoint` oder `out`) allozieren nichts; `findPath` liefert die Route als Knotenliste. Sichtlinie (`hasLineOfSight`, in Zeitscheiben von `systems/police.js` aufgerufen) prüft Gebäude und Container-OBBs, `seesTarget` zusätzlich Deckungszonen (Garagen). `graph.covers` listet die Garagen mit ihrem nächsten Graphknoten (Daten für Phase 5) |
| `data/jobs.js` | rein: Job-Typen (Kurier, Getaway, Heist, Konvoi-Überfall, Auto auf Bestellung), Boss-Aufträge, Modifier, `jobSlot(chainIndex, bossCounter, startDistrict)`, `startDistrictFor` (niedrigster Ruf oder Wahl per `runtime.setStartDistrict`), eigene Job-Namen für Old Town (`DISTRICT_JOB_TEXT`), Cash-Basis `jobPay` (getrennt vom Score), `resolveJob` (Ortsangaben "district", "far", "hideout"), Timer und Belohnung |
| `game/jobPath.js`, `game/takedown.js` | rein: Weglänge über den Straßengraphen für den Job-Timer und die nächsten Wegpunkte für die Boden-Chevrons (`updateRoute`, Puffer wiederverwendet); Rammtreffer auf ein Zielfahrzeug (Konvoi, Konvoi-Event) |
| `game/targetGuide.js`, `game/sightCones.js` | Phase 8, nur im Run: Ziel (Rennen-Checkpoint, sonst Auftragsort, sonst Welt-Ereignis) als Lichtsäule (`render/targetColumn.js`, 1 Draw, blendet in Spielernähe aus), Marker und höchstens 3 Chevrons; Sichtfächer für höchstens 6 Cops mit Sichtlinie (`agent.los`) bis 40 m, nie für unenttarnte Zivilstreifen |
| `scoring.js` | Combo-Multiplikator und -Timer, Heat-Abklingen, Zonenbesuche für Near-Miss und Close Call (zahlen erst beim Verlassen, ohne Kontakt), Stil-System (`STYLE`, `stepDriftTrail`, `inWake`, `linkStyle`) |
| `ai/helicopter.js` | Hubschrauber (HELI-1): track/lost/reacquire, höchstens 15 m/s, Lichtkreis = Erkennungsfläche |
| `core/scenario.js` | `?scenario=boxin`: Spieler in einer Garagenbucht (der Straßengraph hat keine Sackgassen), 3 Cops, Schritte vor dem ersten Bild, ohne Speichern |
| `economy.js` | Kapazitäten (Karosserie +12 HP je Rüstungsstufe, Nitro +18), Rüstung (`armorDamageFactor`: −8 % Schaden je Stufe, max. ≈ 2,2× effektive HP), Modell einer Nacht (`nightIncome`, `estimateRunCash`, `averageEventCash`; Ausgabe: `node scripts/economyTable.mjs`), Preistabelle |
| `progression.js` | Ruf-Stufen, Graffiti-Tag-Verteilung, Auto-Freischaltung über Ruf (`carRequirement`) |
| `save.js` | Save v5: `PROFILE_KEY` `streetheat.v5.profile`, `createDefaultProfile`, `sanitizeProfile` (füllt jedes Feld, verwirft falsche Typen, NaN/Infinity, negative Werte, unbekannte Autos, Achievements, Contracts und alte Tag-Ids), `loadProfile` (kein Import von v4, alte Keys werden entfernt), `saveProfile`, `clearProfile`; eigene Keys und kleine Helfer für Ghosts (`ghostKey`, `saveGhost`, `loadGhost`) und die Tages-Bestenliste (`loadDaily`, `recordDaily`) |
| `engineTones.js` | Motorstimmen (Wellenformen, Obertöne, Filterresonanz) pro Auto, von `audio.js` beim Autowechsel gesetzt |
| `data/looks.js`, `garagePreview.js` | Kosmetik-Daten (`PAINT_JOBS`, `FINISHES`, `LIVERIES`, Felgen, Neon, Flamme, Licht), `resolveLook` mit Freischaltungs-Fallback; Garage-Vorschau als eigene Ebene (siehe „Garage“) |
| `bindings.js`, `gamepad.js` | Tasten-Mapping, Gamepad-Lesen, Rumble-Stärke |
| `music.js`, `siren.js` | Notendaten, Ebenen je Heat, Sirenen-Muster (Synthese in `audio.js`/`siren.js`) |
| `onboarding.js`, `settings.js` | Tutorial-Schritte, Einstellungen mit Validierung |
| `data/vehicles.js`, `vehicleParts.js` | Karosserie-Archetypen (Kontur, Kabine, Radlayout, auch Zweirad), Zivilflotte pro Bezirk (`CIVILIAN_TYPES`, `DISTRICT_FLEETS`, `PALETTES`, `pickCivilian`), Polizei-Looks (`POLICE_LOOKS`, `policeModelFor`, Zivilstreife mit verdeckten Lichtern), Rennrivalen (`pickRivalModels`), Teile-Bibliothek (Spoiler, Racks, Lichtbalken, Beds, Dachextras ...), Lichtstile, Felgenstile |
| `util/math.js` | `clamp`, `wrapAngle`, `turnToward`, Achsen-Helfer |
| `render/splats.js` | `registerSplatType(id, { layer, shape, color, intensity, group })`, `SPLAT_BUDGETS`, `pushTable`, `pushAhead`, `pushFan`, `pushDecals`, `pushStreaks`, `pushRainRings`, `createSplats(scene)` → `begin()`, `push(type, x, z, yaw, width, length, intensity)`, `end()`, `setDensity(d)` (Mobile 0,5). Allokationsfrei, schreibt direkt in die Instanz-Matrizen |
| `vehicles.js` (NPC-Teile) | NPCs: Lack (Schatten), Glas, Details (Trim/Stoßstangen/Akzente vertexfarbig gemergt), Scheinwerfer (`setNpcHeadlightLevel`, eine Materialinstanz pro Farbe), Rücklicht (`tail:off`/`tail:on` geteilt), Neon, Räder (ein gecachtes Mesh, 2 Gruppen), Lichtkegel; Polizei + Rot/Blau-Blitzer in 2 Phasengruppen (`updateSirenMaterials` einmal pro Frame). LOD: ein vertexfarbiger Körper + ein Licht-Mesh, gecacht pro Archetyp und Look. Statische NPC-Teile mit `matrixAutoUpdate = false` |
| `effects.js` (`createParticlePool`) | SoA-Pool: ein Float32Array pro Feld, `spawn()` (voll: Ringindex überschreibt), `kill(i)` (Swap-Remove), `setLimit()` je Tier; Kapazität einmal auf das größte Tier (`PARTICLE_CAPACITY_MAX`) |
| `core/loop.js` | Fester Takt: `createFixedLoop({ step, savePrev })` führt pro Frame ganze 1/60-s-Schritte aus und ruft vor jedem `savePrev()` (prev = cur für Spieler, Verkehr, Polizei, Rivalen, Event-Mover, Boss-Transporter); `alpha()` = Rest/Schritt. `interpolatePose` (Winkel über den kürzesten Weg, kein Lerp über 20 m), `savePose` (auch nach jedem Spawn, Teleport und Recycle), `createFrameTrace` (F3: Schritte/Frame, Mesh-Bewegung). Die Schritte schreiben keine Auto-Meshes, das macht nur `syncVisuals`; `state.renderPose` ist die gezeichnete Spielerpose für Kamera, Audio-Listener und Schatten |
| `systems/camera.js` (Helfer) | `cameraYawTarget` (70 % Fahrtrichtung + 30 % Ausrichtung ab 4 m/s, im Rückwärtsgang die Ausrichtung), `stepCameraYaw` (Folgen 2,5/s, max. 2,5 rad/s; nach `cameraShake > 0,4` für 0,5 s nur 1,2), `cameraSpeedRatio` (Bezug `player.maxSpeed` mit Motor-Upgrades) |
| `ui/dom.js` | `setText`, `setHTML`, `setNumber(el, n, format)` (formatiert nur bei neuer Zahl), `setScaleX` (Balken als `transform: scaleX`, 0,5-%-Schritte, vorgebaute Strings), `setOpacity`, `setClass`, `setClassName`, `setHidden`, `setAttr`. Jede Funktion merkt sich den letzten Wert am Element und schreibt nur bei einer Änderung; echte Writes zählt `domCounter` (Ring über 120 Frames: Mittel und Max pro Frame, innerHTML getrennt), zu sehen in F3 und `__street.perf.snapshot().dom` |
| `audio/params.js` | `setParam(param, value, time, tc)` merkt sich das letzte Ziel am AudioParam und überspringt Ziele innerhalb von max(1e-4, 0,5 % des letzten); `jumpParam` springt (Doppler bei Cop-Wechsel) und hält das Gedächtnis aktuell |
| `util/minimap.js` | Minimap-Geometrie und Marker-Regeln, von HUD und Tests geteilt: `worldToMinimap` (Nord oben oder mit `headingUp` die Kamera-Gierung oben, schreibt in ein Scratch-Objekt), `minimapRotation`/`minimapHeadingUp` (Einstellung `minimap`: `auto` folgt der Kamera, `north`), `minimapEdgeArrow` (Randpfeil zum Ziel), `minimapCopStyle` (Verfolgung, Suche, Abzug, Streife; unerkannte Zivilstreifen wie Verkehr, POL-9) und `minimapArrowAngle` |
| `ui/minimap.js` | Zeichnet im 30-Hz-Takt ohne Allokationen: gecachte Stadt (Straßen als Bänder, Gebäude) als ein gedrehtes `drawImage`, darüber Marker, Suchring um `wanted.lastSeen` (Radius `police.searchRadius()`), Heli-Glyphe, Ziel. Backing-Store nach DPR, Größe per `ResizeObserver` |
| `world/lanes.js` | `buildLaneGraph(city)`: je Graph-Kante zwei gerichtete Spuren, rechts versetzt (`LANE_OFFSETS`: Boulevard 3,5 m, Avenue inklusive Diagonale 2,3 m, Gasse 1,2 m), vor den Knoten gekürzt. Graph-Kanten unter 12 m (die Diagonale dicht an einer Kreuzung) werden nur im Spurgraphen zu einer Kreuzung zusammengezogen (der Stadtgraph für die Polizei bleibt unverändert); `turnControl` (quadratischer Bogen über die Kreuzung), `chooseNextEdge` (geradeaus bevorzugt, Gassen seltener, Wenden nur in Sackgassen), `movementsConflict` (kreuzen sich zwei Bögen), Stützpunkte alle 6 m für Spawn und Recycling |
| `util/frustum.js` | `frustumPlanes(projection, view, out)` und `sphereInFrustum` auf reinen 16er-Arrays; Browser und Headless entscheiden damit gleich, was im Bild ist; `createViewFrustum(camera)` teilt die Ebenen pro Schritt zwischen Verkehr-Recycling und Polizei |
| `ai/policeRoles.js` | Reine Polizei-Entscheidungen (Phase 5): Rollen aus `along`/`lateral` mit Hysterese, Rollenziele (Vorhalt nur für pincer, block-ahead, flank), `clampToRoad`, PIT-Heckviertel, Kurvenbremse, Ankunftsregler, Suchvorhersage mit Fächer, `pickSirenTargets` (Glow und Sirene) |
| `systems/policeDrive.js` | Fahren der Cops je Zustand (chase, search, patrol, leave): Wegpunkte ohne dicke Sichtlinie, Kurvenbremse, Untergrund, Aufholen auf freier Geraden, Push-out aus Gebäuden und Props, Rückwärtsgang beim Festhängen |
| `systems/policePool.js`, `systems/policeSpawn.js` | Autopool je Look und Farbe (Reset aller Felder und Sichtzustände, Shader-Prewarm über `runtime.prewarm()`); Spawn-Orte (Spawn-Knoten und Kantenmitten, 34–70 m, außerhalb des Frustums, eher hinter/neben dem Spieler) und Abzugsziele (`leaveNode`) |

**Old Town (Phase 6c):** Old Town ist Teil der Job-Rotation (`JOB_DISTRICT_ORDER`) und hat eigene Job-Namen und -Texte; einen eigenen Boss gibt es nicht.

## Module und ctx.systems (Phase 6a)

`systems.js` baut ein `ctx` mit den gemeinsam genutzten Objekten (Szene, State, Audio, Effekte, Splats, Spielerauto, Takt, Screens, Modi, `notify`), den Entity-Arrays (`ctx.entities`) und `ctx.systems`. Jedes Modul in `src/game/` ist eine Fabrik `createX(ctx)` mit kleinem Rückgabe-Interface.

```js
systems.pickups = createPickups(ctx);
// im Modul, erst beim Aufruf nachgeschlagen:
systems.economy.addScore(info.score, false, "pickups");
```

- **Lazy-Lookup:** Ein Modul liest `ctx.systems.x` nur beim Aufruf, nie beim Erzeugen. Die Reihenfolge der Module untereinander ist dadurch egal. Gemeinsame Objekte (`playerCar`, `loop`, `hudView` ...) müssen vor ihren Nutzern in `ctx` liegen.
- Module importieren einander nicht (außer reinen Helfern wie `queries.js` und `RIDE_HEIGHT`), es gibt also keine Importzyklen.
- Die Systeme in `src/systems/` behalten ihre Funktions-Injektion (`createPoliceSystem({ ..., addScore })`); `systems.js` reicht ihnen die Funktionen der Module hinein.
- `traffic`, `police`, `pickups`, `roadblocks`, `hazards`, `eventPickups` sind Arrays der Runtime, die Kamera, Minimap und Audio mitlesen.
- Der Golden-Run (`scripts/lib/goldenRun.mjs <seed>`) prüft, dass ein Umbau nichts am Verhalten ändert.

Regeln an den Nahtstellen (Phase 0):
- **E-Taste an POIs:** `missionSystem.interact(input)` läuft im Physikschritt vor `updatePoiEffects` (`game/pois.js`). Eine abgabebereite Mission am POI bekommt E zuerst; `poiClaimedByMission(poi)` hält Garage und Safehouse dann still. Safehouse: kein Effekt während einer Verfolgung. Wer ungesehen dort steht (unter 2 m/s), baut Heat doppelt so schnell ab (`pois.isHiding`); E besticht für $150 je Heat-Stufe (Sperre 30 s).
- **Hotkeys:** G wirkt nur in Menü und Garage (`garageKeysAllowed()`; im Run öffnet E die Garage an ihrem Ring), die Zifferntasten nur in der Garage; R startet im Run erst nach 0,8 s Halten neu (`input.restartHold`); sonst meldet die Statuszeile den Grund. P und Esc schalten nur zwischen `playing` und `paused` um (siehe Screens), Menü, Garage und Ergebnis bleiben unberührt.
- **Verborgener Tab:** `visibilitychange` ruft `setHidden()`: Profil speichern, laufenden Run pausieren (bleibt nach dem Zurückkehren pausiert), `audio.setSuspended(hidden)`. Mit `keepRunningHidden` (main.js setzt es bei `?audiotest` und `?bench`) wird nur gespeichert, damit Pane-Skripte im verborgenen Pane weiterlaufen.
- **Kollision (Phase 1):** Wände und Props schaden nur mit der Geschwindigkeit *in* die Fläche (> 4 m/s) und höchstens alle 0,35 s (`player.wallHitCooldown`); Schaden `= v_n·1,1/(Masse·0,75+0,25)`. Beim Streifen dreht die Nase mit 10/s zur Wandtangente, das Substepping läuft weiter, Wandreibung ist proportional zur Normalgeschwindigkeit. Nicht zerstörbare Props verhalten sich wie Wände; nur ein Prop, der bricht, bremst (anteilig zum frontalen Anteil). Spieler↔Verkehr und Spieler↔Polizei trennen sich in jedem Schritt über `resolveBodies`, der Cooldown begrenzt nur Impuls, Schaden und Effekte. Jede Positionskorrektur von außen (Verkehr, Polizei, Gefahren) läuft über `nudgePlayer`.
- **Schaden:** `player.damage(amount, source)` ist die einzige Stelle für Rüstung (`armorDamageFactor`), `mission.collisionCount` (crash/hazard) und `cleanEscape.crashes` (crash). Aufrufer übergeben den rohen Treffer.
- **Verkehr (Phase 4c):** Ein Auto fährt entweder auf einer Spur (`edge`, `s`) oder auf dem Bogen zur nächsten (`piece` 1, `next`). Der Pfadpunkt ist `tx/tz`; was Trennung, Polizei oder Spieler an `x/z` verschieben, zählt längs als Fortschritt und wird seitlich mit 1,5/s (höchstens 3 m/s) zur Spur zurückgefedert. Vorausschau bremst vor Verkehr, Polizei und Spieler im 2,1-m-Korridor. Kreuzungen: ein Auto hält die Vorfahrt (`holdNode`), solange sein Bogen einen anderen kreuzen würde, warten alle übrigen an der Haltelinie; wer länger wartet, kommt zuerst, und eine volle Ausfahrt wird nicht befahren. Gegenseitiges Warten löst sich nach 2,5 s (`forceTime`: langsam weiterkriechen; Querverkehr, Gegenverkehr und fremde Vorfahrt zählen dann nicht, Autos derselben Richtung, eine volle Ausfahrt, Polizei und Spieler weiterhin). Die Wandstrafe gilt einmal pro Kontakt.
- **Recycling:** Wer in 4 s keine 2,4 m weiterkommt oder mehr als 75 m weg ist, und nicht im Bild ist, bekommt einen freien Spurpunkt 45–70 m vor oder neben dem Spieler außerhalb des Frustums (`prev = cur`, Mesh wird weiterverwendet, höchstens eines pro Schritt). Abweichung vom Plan: Ein stehendes Auto im Bild verschwindet nicht schon nach 4 s, sondern erst, wenn es aus dem Bild ist, spätestens nach 12 s (echter Stau). Die Abnahme „höchstens 2 Autos länger als 4 s“ gilt darum für Autos außerhalb des Bildes und während der Fahrt; hinter dem geparkten Spieler stehen im Bild bis zu 6 Autos. Ist vor oder neben dem Spieler nichts frei, wird nach 0,5 s erneut gesucht; hinter ihn wird nie versetzt. Roadblocks, Gefahren, Konvois, Rivalen und Boss sperren Punkte (`isSpotBlocked`); diese Fahrzeuge selbst fasst der Verkehr nicht an. Die Anzahl hängt nicht vom Grafik-Tier ab.
- **Spieler-Effekte:** Nitro-Flammen hängen in `playerCar.userData.fx`, einer Gruppe mit `userData.persistent = true`. `replaceCarModel` (Reset, Autowechsel) lässt sie hängen und gibt sie nicht frei; Geometrie und Material sind geteilt (`markShared`).

Hinweis zur Reihenfolge: Die Systeme aus `src/systems/` bekommen Funktionen als Werte. Ihre Fabriken stehen in `systems.js` deshalb nach den Modulen. Was ein System aus `src/systems/` von einem anderen braucht (`damagePlayer`, `triggerNearMiss`, `completeMission`), ist eine spät bindende Funktion, die `ctx.systems` erst beim Aufruf liest; untereinander ist ihre Reihenfolge damit egal.

## Screens

`state.screen` ist `menu`, `playing`, `paused`, `garage` oder `results`; ein eigenes `paused`-Flag gibt es nicht. Die Regeln stehen rein in `core/screens.js`: `isSimulating(state)` (laufender Run auf `playing`), `inRun(screen)` (fährt oder pausiert), `garageKeysAllowed(state)`. Gewechselt wird nur über `createScreens({state, bus})` (`set`, `togglePause`, `pause`, `resume`, `openGarage`, `closeGarage`). Jeder Wechsel geht als `screen`-Ereignis `{from, to}` über den Bus; `systems.js` abonniert es und ruft `syncScreenDom` (genau ein Overlay sichtbar, alle anderen `inert`) und den Fokus-Nachlauf auf: beim Wechsel nach `playing` oder aus einem verborgenen Overlay verliert das aktive Element den Fokus, jeder andere Screen beginnt auf seinem Primärknopf (`PRIMARY_BUTTONS`), das Menü bekommt ihn auf den zuletzt genutzten Knopf zurück. Game Over ist der Screen `results`. `renderHud` ruft `syncScreenDom` zusätzlich pro Frame auf (schreibt nur Änderungen).

## Modi

`core/modes.js` führt höchstens einen Modus: `register(id, {enter, update, exit, hud, isActive})`, `start(id, payload)`, `stop()`, `update(dt)`. Der Schritt ruft nur `modes.update`; ein Modus, der selbst fertig ist (`isActive()` false), fällt heraus, ein Run-Reset bricht ihn mit `stop()` ab. Bisher gibt es `race` (Logik in `systems/race.js`): Am Marker eines Renn-Events startet `events.offerRace` es erst auf E im Stand gegen Startgeld von der Bank (nach Job und POIs, die E zuerst bekommen). Solange es läuft, steht der Job-Timer und kein neues Welt-Event erscheint; nur Platz 1 und 2 zahlen, nur ein Sieg zählt als Event. Bezirks-Tag-Contracts (`metric: "districtTags"`, `stats.tagsByDistrict`) verfallen beim Run-Start, wenn zu wenige Tags übrig sind. `modes.hud()` liest noch niemand (Renn-Chip in Phase 7).

## Meldungen (notify)

`ctx.notify(text, {priority, duration, key})` mit `critical|info|flavor`. `core/notify.js` hält höchstens 3 wartende Toasts; gleicher `key` ersetzt, ist die Liste voll, weicht der älteste der niedrigsten Priorität, und ein unwichtigerer Neuzugang wird verworfen. Alle altern, gezeigt wird der wichtigste (bei Gleichstand der neueste). Das HUD zeigt alle wartenden als Stapel unter der Heat-Anzeige (`ui/toasts.js`, zugleich die `aria-live`-Region). Von außen: `runtime.notify`.

## Zufall

Spiellogik ruft `random()` aus `core/rng.js`, nie `Math.random` (ein Test prüft das; Ausnahme ist der reine Klang in `audio.js`). `random()` liest `Math.random` beim Aufruf, also gelten Seed (`installSeededRandom`) und private Ströme (`withPrivateRandom`, `withRandomSource`) weiter. Auch rein optische Würfe der Simulation (Trümmerformen, Driftrauch, Nitro-Flackern, Blitze) ziehen aus diesem Strom: ein eigener Strom würde die Reihenfolge und damit die gemessenen Szenarien verschieben. Partikel haben schon länger ihren eigenen Strom (`effects.random`).

## Run-Reset

`resetRunState(state, spawn)` (`game/runReset.js`) setzt alle reinen State-Felder eines neuen Runs, ohne Meshes, Entities oder Zufall. Die Wirkung entspricht dem alten `reset()`; was der Plan darüber hinaus zurücksetzen will (u. a. `combo.best`), ergänzt Phase 6b. Den Rest (Contract-Wurf, Systeme, Entities, erste Spawns) macht `createRunReset(ctx).reset`.

## Eine Nacht (Phase 6b)

`state.run = {loot, banked, bust, result, secured, lost, bonus}` (`game/run.js`, rein). `loot` ist ungesichert, `state.cash` ist die Bank des Profils.

- **Einnahmen:** `economy.addCash(amount, {secured})` zahlt in `run.loot` (Pickups, Kopfgeld, Missionen samt Bonus und Kette, Events, Rennen, Tags, Clean Escape). Nur Contract- und Achievement-Prämien sind `secured` (sie gelten sofort als ausgezahlt). Ausgaben (`spendCash`) nutzen immer die Bank. Prämien mit `secured` werden ohne Bezirks-, Ruf- und Provoke-Bonus gezahlt; Provoke verstärkt nur `source: "pickup"`.
- **Heat durch Verhalten** (`game/wanted.js`): eine Zeugen-Regel (`witnessed`: Streife mit Sicht innerhalb `CONFIG.police.witnessRange`). Bei Heat 0 heben Rasen (über 85 % Höchsttempo, 1,5 s), Nitro und zerstörte Props auf 1; Rammen gibt +1 (Sperre 10 s), ein gesehener Unfall oder drei Unfälle in 10 s ebenso. Missionen heben Heat als Auslöser (`heatOn`: `onStart` oder `onCargo`). Alle Zeiten sind Simulationszeit in `state.wanted`.
- **Clean Escape:** startet einmal bei Heat 4 (bis Heat wieder 0 war) und zählt nur natürlichen Abbau: `updateWanted(level, source)` beendet ihn bei jeder anderen Senkung.
- **Garage:** Reparatur $1,5 je HP (+$0,5 je Heat-Stufe), Nitro gratis; ohne Geld gratis bis 25 %. Passive HP-Regeneration 0,4 HP/s (0,3 mit Heat), unter 25 % keine. Ein Treffer auf 0 HP beendet den Run (keine „Letzte Chance“).
- **EMP und Scanner:** EMP betäubt Cops 4 s an Ort und Stelle, Heat bleibt, der Abbau läuft 8 s halb so schnell. Scanner zeigt 8 s alle Cops samt Sichtkreis auf der Minimap. Beide erscheinen erst ab Heat 2, höchstens 1 EMP und 2 Scanner.
- **Balancing:** `node scripts/fairness.mjs . <seed> [--clean]` misst Überlebenszeit und Entkommen je Heat-Stufe.
- **Banken:** E im Safehouse-Ring außerhalb von CHASE (`game/pois.js`, vor der Bestechung).
- **Enden** (`game/runLoop.js`, `systems.run.end`): `busted` (2 Cops in Kontaktradius + 1,5 m und v < 4 m/s für 2,5 s; die Leiste leert sich doppelt so schnell), `wrecked` (25 % bleiben), `dawn` (`time.cycle = 2`, `NIGHT_SECONDS` = 720; +10 %). Alle führen nach `results`. Ein Neustart verwirft die Beute.
- **Polizei:** Läuft der Bust-Timer, rammen die Cops den stehenden Spieler nicht weiter, sondern halten ihn fest (`systems/policeDrive.js`).
- **Messläufe:** `runtime.setBustEnabled(false)` (Bench, `?scenario`, Allokationslauf, 120-s-Abnahme); die Regel selbst bleibt unverändert. Die Bot-Abnahme ist `scripts/lib/runLoopRun.mjs`.

## Stil-System und Popups (Phase 6c)

Nitro regeneriert nicht von selbst. Quellen: Fahrstil (`game/style.js`, Regeln rein in `scoring.js`), Tankstelle (16/s, gratis), Garagen-Service (+20, nicht während einer Verfolgung), Nitro-Pickups, Jobs und der Nitro-Upgrade-Kauf.

- **Drift:** je 10 m echtem Drift 7 Nitro, aber nur auf neuem Boden: das Segmentende muss 20 m von den Enden der letzten 12 Segmente entfernt sein (die zwei jüngsten ausgenommen). Donuts zahlen nach den ersten Segmenten nichts mehr.
- **Near-Miss und Close Call:** 6 bis 14 je sauberem Vorbeifahren (`stepZoneVisit`).
- **Windschatten:** 2,5 bis 13 m hinter Verkehr, Cop oder Rivale, gleiche Richtung, beide über 7 m/s, der Vordermann höchstens 2 m/s langsamer: nach 0,35 s 9 Nitro/s, Popup `WINDSCHATTEN`.
- **Kette:** jeder Stil-Move (Vorbeifahrt, Drift-Sitzung, Windschatten-Stint) innerhalb von 5 s zählt als Glied, +2 je Glied (höchstens +8).
- Jede Nitro-Upgrade-Stufe hebt die Gewinne um 10 %.

`state.popups` hat zwei Plätze (`[0]` neuestes, `[1]` das davor), Typen `nearMiss`, `drift`, `slipstream`, `bounty`, `fail`, `normal`; das HUD zeigt sie in `#popup` und `#popupPrev` (Neugestaltung in Phase 7). Höchstens ein Welt-Event läuft neben dem Job. Scanner-Zonen gibt es nicht mehr; das Scanner-Pickup (`intel`) bleibt.

## Fixer Takt und Reihenfolge pro Frame

1. `input.update(dt)`: Tastatur-Rampe, Gamepad lesen.
2. `runtime.update(dt, input)`: Physik in festen Schritten (1/60 s), danach Partikel, Fahrzeug-Visuals, Kamera, Audio, HUD. Das HUD schreibt Text, Balken, Tacho und Minimap im 30-Hz-Takt (`HUD_HZ`), Popup-Ausblendung und Screen-Wechsel in jedem Frame; ein Screen-Wechsel rendert sofort.
3. `post.render(...)`: Composer rendert die Szene. Danach schließen `profiler.frame()` und `domCounter.frame()` den Frame ab.

## Spielstand und Einstellungen

- Profil (Save v5, Phase 4b): `streetheat.v5.profile`, `version` 5. Schema für alle späteren Phasen: `cash` (≥ 0), `bestScore`, `unlockedCars` (leer → Startauto), `selectedCarId`, `upgrades: {[carId]: {engine, armor, nitro, grip}}`, `looks: {[carId]: look}`, `unlocks`, `rep: {[district]: n}` für die fünf Bezirke, `districtUnlocks: {jobs, hideouts}`, `medals: {[modeId]: {[key]: rank}}` (Rang 1–3), `tags: [stableId]` (`${district}-${n}` aus `world/anchors.js`), `contract`, `achievements`, `lifetime`, `settingsVersion`. Der v4-Stand (`neon-pursuit-profile-v2`, `neon-pursuit-best`) wird nicht importiert und beim ersten Laden ohne v5-Profil entfernt.
- Ghosts: `streetheat.v5.ghost.<track>` (x, z, Rotation als Tripel), Tages-Bestenliste: `streetheat.v5.daily` (`{date, entries}`, höchstens 10). Beide liegen außerhalb des Profils; „Profil löschen“ lässt sie stehen.
- Einstellungen: `street-heat-settings` mit `settingsVersion` (`SETTINGS_VERSION` 2; ohne Feld = 1). Ein älteres Format wird beim Laden normalisiert und einmal zurückgeschrieben. Die Grafikstufe schreibt die Render-Pipeline zusätzlich unter `street-heat-quality`.
- Speichern ist gedrosselt (höchstens alle 2 s) und passiert zusätzlich bei Game Over, Tab-Wechsel (`visibilitychange`) und `pagehide`.

## Golden-Run

`node scripts/lib/goldenRun.mjs <seed> [repoRoot] [--dump=<schritt>]` spielt headless 5430 Schritte nach festem Drehbuch (Fahren, Tags, Garage, Missionen, Fail und Retry, Sperren, Spikes, Hubschrauber, EMP, Safehouse, Windschatten und Drift-Nitro, Zerstörung, Events, Rennstart und Rennen, Pause, Game Over, Neustart) und gibt alle 300 Schritte einen Hash des Zustands aus, dazu einen End-Hash und die erreichten Pfade. Mit `repoRoot` läuft dasselbe Skript gegen eine andere Kopie des Codes; `--dump` zeigt den Zustand eines Schritts, um eine Abweichung zu finden. `npm test` vergleicht die Seeds 1337, 42 und 7 mit `GOLDEN_HASHES` in `logic-smoke.mjs`. Ändert eine Phase das Verhalten absichtlich, werden die Werte neu aufgenommen; Meldungstexte gehören nicht zum Hash.

## Tests

`scripts/logic-smoke.mjs` gliedert sich in `node:test`-Blöcke (`describe`/`it`). `npm test` (`scripts/test.mjs`) startet die Datei in mehreren Prozessen gleichzeitig; jeder übernimmt über `TEST_SHARD` einen Teil der obersten Suiten. Suiten mit Zeitschwellen laufen danach allein, und am Ende wird geprüft, dass jede Suite genau einmal lief. Alles in einem Prozess: `npm run test:serial`. Geprüft werden Config-Konsistenz, Speicherformat (Save-v5-Roundtrip, korrupte Stände, Upgrades pro Auto, getrennte Ghost- und Daily-Keys, `settingsVersion`), Fahrparcours pro Auto, Fahrzeugdaten (Archetypen, Flotten, Hitboxen, Kosmetik, Motorstimmen, Perks), Polizei-Navigation, Missionsdaten, Ruf und Tags, Settings, Onboarding, Musik- und Sirenenlogik, Bindings, Gamepad, Combo und Heat-Abklingen, Economy, Profiler und Seed.

Test-Bibliotheken in `scripts/lib/` (ohne Abhängigkeiten):
- `domStub.mjs`: `document`, `window = globalThis`, `localStorage`, `navigator`, Canvas mit No-op-2D-Kontext. Listener werden mitgeschrieben, `fireEvent()` löst sie aus. `domWrites` zählt unabhängig vom Spiel jeden Write auf Stub-Elementen (textContent, innerHTML, className, hidden, style, setAttribute; classList nur echte Änderungen); damit prüft der Test das HUD-Budget (≤ 12 Writes pro Frame, 0 innerHTML im Spiel).
- `audioMock.mjs`: Mock-`AudioContext`, zählt `setTargetAtTime`, kennt `state`, `suspend()`, `resume()`; `createAudioParam` für Einzeltests.
- `headlessAllocRun.mjs`: Allokations-Messung in einem frischen Kindprozess (sauberer Heap, 128 MB junge Generation, synchrones JIT, damit der Wert nicht von Maschine und Last abhängt); der Test verlangt 0 GCs im Messfenster. Szenarien: `drive`, `steady` (Heat 5, Spawns eingefroren) und `spawns` (Heat 5 mit allem, in jedem Fenster kurz Heat 2, damit Cops abziehen und neue kommen). Die Abnahme „Heat 5 über 120 s“ (Cop-Überlappung, kein Spawn im Bild, Spike-Strips, endliche Werte, Einheitenlimit) steht als eigene Suite in `logic-smoke.mjs`.
- `headlessRuntime.mjs`: `createHeadlessRuntime({ seed })` baut die echte Runtime (`createGameRuntime`, Welt, Autos, KI) mit Stub-Renderer, No-op-Post, zählendem Audio-Proxy und Stub-HUD. `step(n, input)` ruft n-mal `runtime.update(1/60, input)`, `stateHash()` liefert einen Fingerabdruck des Sim-Zustands. `performance.now` läuft dabei auf einer Fake-Uhr.

Determinismus: Three.js zieht Objekt-UUIDs aus `Math.random`. In einem langlebigen Prozess verschieben warme Geometrie-Caches deshalb den Zufallsstrom; der Seed-Vergleich läuft darum in frischen Kindprozessen (`headlessHashRun.mjs`), so wie ein frisch geladener Browser-Tab.

## Messung

- `src/core/profiler.js`: `begin/end(name)`, Ringpuffer über 120 Frames, Mittelwert und p95 für physics, ai, particles, hud, minimap, audio, submit. Ein Wrapper um `renderer.shadowMap.render` zählt die Schatten-Calls getrennt.
- F3-Panel: Calls Haupt/Schatten, Dreiecke, Programme, Geometrien, Texturen, ms pro System, DOM-Writes pro Frame (Mittel/Max, innerHTML getrennt), Entity-Zahlen, Tier, Seed. `window.__street.perf.snapshot()` liefert dasselbe als JSON (`dom`: `mutationsPerFrame`, `htmlPerFrame`, Summen).
- `src/core/rng.js`: mulberry32 und `installSeededRandom(seed)`; aktiv mit `?seed=<n>`, `?bench` (Standard 1337) und im Headless-Runtime.
- `src/core/bench.js`: `?bench=<menu|core|docks|oldtown>&mode=poses|flight`, Ergebnis in `window.__street.bench`. Ablauf und Tabellen: `docs/perf-baseline.md`.
- URL-Overrides ohne Speichern (`src/core/urlOverrides.js`): `?tier=low|medium|high|mobile`, `?dynres=0`, `?audiotest` (Master 0 statt stumm, Kontext läuft weiter, auch im verborgenen Tab), `?simdt=<hz>|mix` (nur DEV: jeder Frame rückt fest 1/hz s vor bzw. abwechselnd 1/144 und 1/60, statt der Uhr; für das F3-Histogramm einer anderen Bildrate, das Spiel läuft dabei entsprechend schneller oder langsamer).
- Dev-Hook `window.__street` (nur `npm run dev`): `state`, `runtime`, `post`, `renderer`, `ui`, `audio`, das echte `input`, `perf`, `overrides`, `bench` und `fakeInput` (`create`, `weave` aus `src/core/fakeInput.js`). Pane-Skripte treiben die Schleife mit `__street.runtime.update(1 / 60, __street.fakeInput.create({ throttle: true }))`.
- `runPoseBench` setzt am Ende den Profiler zurück, damit die headless gelaufenen Schritte F3 und `perf.snapshot()` nicht verfälschen.

Grafik, Ton und Spielgefühl sind nur im Browser prüfbar.

## Allokationen in Schritt und Frame

Was pro Schritt läuft, soll keine Objekte, Arrays oder Closures anlegen. Gemessen bleiben vor allem von V8 geboxte Doubles (siehe `docs/perf-baseline.md`, Phase 5). Deshalb prüfen die Kontakt-Schleifen (Cop↔Cop, Cop↔Verkehr, Spieler↔Cop, Spieler↔Verkehr) den Abstand erst selbst und rufen `resolveBodies` nur bei einer Überlappung auf.

## UI (Phase 7)

`src/ui.js` ist nur die Fassade; die Komponenten liegen in `src/ui/` (ein Modul pro Screen oder Bereich, jedes mit eigenem Markup). `ui/render.js` steuert den 30-Hz-Takt, `ui/mount.js` baut das Markup und sammelt alle Elemente mit `id` als Handles. Jeder beim Fahren lesbare Wert trägt `data-point` (höchstens 15, per Test), jeder HUD-Block `data-hud-block`. Tastennamen in Texten kommen aus `inputGlyphs.js` (`promptKey(action)`, nach zuletzt benutztem Gerät). Im Dev-Build prüft `__street.layout()` (`core/layoutCheck.js`) Überlappungen, Randüberstand, Schrift unter 11 px, abgeschnittenen Text und Touch-Ziele unter 44 px.

**Touch und kleine Bildschirme:** `ui/shell.js` setzt `body.touch` (Touch-Gerät sofort, sonst beim ersten Finger), verschiebt Ton-Knopf und Ton-Hinweis in Menü bzw. Pause und kapselt Vollbild. `styles.css` hat dafür genau drei Stellen: die `body.touch`-Regeln, einen Block `max-width: 640px` (Hochformat) und einen Block `max-height: 500px` (Querformat: Stick 104 px, Knöpfe 48 px, HUD-Größe höchstens 100 %). Abstände zum Rand rechnen die Safe-Area ein (`--edge-*`, `viewport-fit=cover`). Die Menükamera ist eine feste Dachpose über Neon Core (`MENU_VIEW`, `systems/camera.js`), die Garage behält den Orbit.

**Garage (Vollbild):** `ui/garage.js` baut Kopf, Vorschaubox und die Tabs Autos, Look, Upgrades, Erfolge; `createGarageControls` verdrahtet Klicks, Tabwechsel (LB/RB, Q/E, Pfeile auf der Tabzeile) und wird von `main.js` und den Tests gleich benutzt. Jeder Eintrag hat einen `data-focus-key`: Schreibt `renderGarageHud` eine Liste neu, bekommt derselbe Eintrag den Fokus zurück. Gesperrte oder ausgebaute Einträge sind `aria-disabled` statt `disabled` und bleiben erreichbar; die letzte Ablehnung (`systems.garage.refusal`, mit fehlendem Betrag oder Ruf) steht in ihrer Karte. Geisterbalken vergleichen mit dem aktuellen Auto bzw. der nächsten Upgrade-Stufe (`upgradeStat`, gerechnet mit `deriveSpec` und `economy.js`).

**Vorschau ohne Readback:** `garagePreview.js` zeichnet das Auto in ein Render-Target, nur wenn sich Modell, Look, Winkel oder Größe ändern (Leerlauf 20 fps, bei reduzierter Bewegung still). `post.setOverlay` kopiert diese Ebene nach jedem Weltbild mit Scissor an die Stelle von `#garagePreview` in das Spiel-Canvas. Die gekauften Upgrade-Teile trägt das Vorschauauto wie im Spiel (`applyTuning`); der Bildausschnitt wird ohne sie bestimmt. Das Vorschauauto hat eigene Klone aller geteilten Materialien (kein Programmwechsel der Welt durch die Vorschau-Lichter); `prewarm` kompiliert sie beim Laden mit `compileAsync`, `release` gibt beim Schließen das Target frei, `dispose` alles. Die Welt dahinter läuft mit 30 fps und ohne Bloom-Pass (`post.setBackdrop`; die Post-Kette bleibt, DynRes und Auto-Probe werten diese Bilder nicht).

### Jobwahl, Job-Panel, Ergebnis (Phase 7)

- **Telefon-Menü:** `game/phone.js` (Zustand `state.phone`), `ui/phone.js`. Offen, solange Tab bzw. Pad-Select gehalten wird; der Touch-Button schaltet um. `missions.offers()` liefert je Stufe drei Angebote (der geplante Job bzw. der fällige Boss plus zwei) aus einem eigenen Seed-Strom.
- **Tausch:** `missions.select` übernimmt den Versuch der Stufe (verbrauchte Zeit, Orte, Modifikator, Dellen). Mit Fracht, laufender Aktion oder nach einem Fehlschlag wird mit Begründung abgelehnt.
- **Job-Panel:** `ui/jobPanel.js` mit Zwei-Schritt-Anzeige, Fehlschlag-Zustand und `#raceChip`; beim Rennen ist das Panel gedimmt und die Uhr als pausiert markiert.
- **Ergebnis:** `ui/results.js` zählt Beute, Bank, Score und Ruf hoch (`ui/countUp.js`), überspringbar, bei reduzierter Bewegung sofort. Aus der Garage geht es dorthin zurück.
