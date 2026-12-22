# Architektur

Stand nach Phase 8 des Verbesserungsplans. Alles ist Vanilla-JavaScript (ES Modules), Three.js und DOM-HUD.

## Überblick

```
main.js            verdrahtet Renderer, Welt, Runtime, Input, Settings, Audio und Menüs
 ├─ render.js      Tiers high|low|mobile anwenden (Schattencaster: `userData.smallCaster`, NPC `userData.npcCaster`), Composer (Bloom, GradeOutputPass: Grade, Streaks, Tone Mapping, sRGB, FXAA; MSAA aus der Basis-Pixel-Ratio, dynres baut die Kette nie neu) oder Direktausgabe (Mobile), dyn. Auflösung mit Frame-Budget (`setFrameBudget`: der 30-FPS-Cap hebt die Schwellen von dynres und Probe an), Himmel, Schatten-Snap im Lichtraum, Pause-Gate, `countDrawables` (Draw-Schätzung headless)
 │   ├─ render/quality.js    rein: Tier-Tabelle, Tier-Erkennung und 3-s-Probe, Post-Ketten-Plan, dyn. Auflösung, `frameTimeThresholds` (Schwellen relativ zum Frame-Cap), `markSmallCaster` (Laufzeit-Props lesen den Tier beim Spawn), Pause-Gate, 30-FPS-Cap
 │   ├─ render/materials.js  rein: Env-Map nur für spiegelnde Materialien (markReflective), setFadeOpacity (visible=false bei 0)
 │   └─ render/splats.js     instanzierte Boden-Decals in 2 Draws (additiv, multiplikativ) mit Typ-Registry: Polizei-Glow rot/blau (alle Tiers), Blob-Schatten und Scheinwerfer-Pool (Mobile)
 ├─ world/         die Stadt (es gibt kein world.js mehr)
 │   ├─ world/build.js      `createWorld`: cityGen-Daten → Meshes, Props und Kollisionslisten; Gitter, Tag/Nacht-Visuals, Prop-Reset; schirmt den Zufallsstrom des Spiels ab
 │   ├─ world/buildContext.js  Zustand des laufenden Baus (Zufall, Mesh- und Prop-Builder, Fenster/Neon), von den Bau-Modulen geteilt
 │   ├─ world/surfaces.js, water.js, buildings.js, structures.js, propKinds.js, materials.js  Straßen/Blöcke, Wasser, Gebäude/Garagen, Einzelobjekte (Container, Kran, Wahrzeichen, Scanner), Prop-Typen, Materialien und Texturen
 │   ├─ world/spatial.js    räumliche Abfragen: `insideBuilding`, `pushOutBuildings`, `obstacleAt`, `snapStreet`, `snapToRoad`, `coverAt`, `seesIntoCover`
 │   ├─ world/cityGen.js    rein, mit Seed: Stadt 640 × 640 m (Boulevards 16 m, Avenues 10 m, Gassen 5 m, eine Diagonale), Graph, Blöcke, Gebäude, Props, Container, Garagen (`cover`), Straßennamen, Oberflächen-Raster; fünf Bezirke (`districtIdAt`)
 │   ├─ world/lanes.js      rein: gerichtete Spuren je Graph-Kante (Rechtsverkehr, Versatz je Straßenklasse), Kreuzungsbögen, Abbiegewahl, Konfliktprüfung, Spawn-Raster
 │   ├─ world/anchors.js    rein: Anker-API aus der Stadt (`world.anchors`): POIs, Missionspunkte je Bezirk, Tag-Spots (`${district}-${n}`), Boss-Sites, Event-Spots, Scanner, Spawn-Knoten; `legacyPoint` für alte Koordinaten
 │   ├─ world/occlusion.js  rein: welche Gebäude die Sicht Kamera → Auto verdecken (Slab-Test, höchstens 8 Fade-Slots, gemeinsame Uniforms)
 │   ├─ world/occlusionShader.js  Dither-Discard dieser Boxen in den Gebäude-Materialien
 │   └─ world/collision.js  Räumliches Gitter, Push-out aus Gebäuden, Props am Auto, Körpertrennung, nudgePlayer
 ├─ systems.js     Spiellogik in einer Closure: createGameRuntime(...); fester 60-Hz-Takt über core/loop.js, danach syncVisuals(alpha)
 │   ├─ systems/camera.js   Verfolgerkamera (62°, Gier aus Fahrtrichtung, geglätteter Blickpunkt), Heat-Zoom, FOV, Shake; Einstellung chase|north
 │   ├─ systems/traffic.js  Verkehr auf den Spuren des Stadtgraphen (world/lanes.js): Vorfahrt, Vorausschau, Trennung, Recycling, Beinahe-Treffer, Stau vor Sperren, Ausweichen vor Sirenen
 │   ├─ systems/police.js   Polizei: Rollen, Straßenverfolgung, Sichtlinie, Abgang, Kollisionen
 │   ├─ systems/player.js   Spielerauto: Steuerung zu Physik, Kollisionen, Nitro, Drift-Score, Schaden, Game Over, Provoke, Autowechsel
 │   ├─ systems/missions.js Missionen: Auswahl aus Daten, Modifier, Bonusziele, Abgabe, Bosse, Fail und Retry
 │   ├─ systems/weather.js  Dauer-Nacht-Atmosphäre, Wetterfarben und -licht, Blitze, Dampf
 │   ├─ systems/night.js    rein: Nachtuhr, time.cycle 0 (22:00) bis 2 (Morgengrauen), Dämmerungsfaktor
 │   ├─ systems/tags.js     Graffiti-Tags
 │   └─ systems/race.js     illegales Straßenrennen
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

`systems.js` ruft einmal pro gezeigtem Frame (und je Bench-Schritt) `occlusion.update(dt, camera.position, renderPose, ...)` auf; `reset()` läuft bei Run-Reset und Teleport, in Menü und Garage ist die Verdeckung aus.

- **Erkennung** (`world/occlusion.js`): fünf Sichtlinien (Mitte, Bug, Heck, Flanken des Autos) zur Kamera gegen die Gebäude-AABBs aus dem räumlichen Gitter, dazu Garagendächer und der Schlot der Foundry. Erst oberhalb von 1,5 m zählt ein Treffer.
- **Slots:** höchstens 8, nach Abstand zum Auto sortiert; `amount` folgt mit 6/s. Ein Slot wird erst frei, wenn sein Gebäude wieder voll sichtbar ist. Mit reduzierter Bewegung wird sofort umgeschaltet.
- **Shader-Vertrag:** `uFadeBoxes[8]` (vec4 minX, minZ, maxX, maxZ), `uFadeHeight[8]`, `uFadeAmount[8]`, `uFadeCount`, ein Objekt für alle Materialien. `applyOcclusionFade(material)` hängt den Discard an `onBeforeCompile` und erweitert `customProgramCacheKey`; `toLambert` und `toReducedStandard` übernehmen ihn. Betroffen sind die Buckets flat, solid, facade, roof, windows, neon, landmarkGlass sowie Antennen und Warnleuchten, nicht Asphalt, Wasser, übrige Props und Autos.
- **Darstellung:** festes 4×4-Bayer-Muster im Opaque-Pass (13 von 16 Pixeln bei voller Stärke), unterhalb 1,5 m bleibt alles stehen. Die im Plan genannte Schwelle mit `sin(time)` wurde nicht übernommen, weil sie sichtbar pulsiert. Das Schatten-Material bleibt unverändert, ausgeblendete Gebäude werfen weiter Schatten.

Wer ein neues Gebäude-Material anlegt, muss `applyOcclusionFade` darauf anwenden (ein Test prüft die Stadt-Buckets).

## Reine Logikmodule

Diese Module kennen weder DOM noch Three.js und laufen in `npm test` headless:

| Modul | Inhalt |
| --- | --- |
| `physics/vehicle.js` | `stepVehicle` (Einachs-Modell: Lenkung, dann die unveränderte Geschwindigkeit auf die neuen Achsen projizieren, Motor/Bremsen, gesättigte Reifenkraft, `slipAngle`), Drift-Zustand und Drift-Session, Gierrate aus Stößen, Wandreaktion, Untergründe, Hitbox aus der Form (`vehicleRadius`, `playerRadius`) |
| `world/collision.js` | Räumliches Gitter (`buildGrid`, `buildingsNear`, `obstaclesNear`). `pushOutBoxes(world, pos, r, out)` schreibt `{hit, nx, nz, depth, inside}` und zählt nur echtes Eindringen (`d² < r² − 1e-6`). `pushOutCar` prüft das Auto als zwei Kreise (±0,25·Länge, Radius 0,55·Breite, `setCarCircles`), `propContact` findet den ersten Prop an diesen Kreisen. `resolveBodies(a, b, massA, massB, minDist, out)` rechnet die Trennung nach Masse aus (Anteile `ax/az`, `bx/bz`), `nudgePlayer(world, p, dx, dz)` verschiebt den Spieler und schiebt ihn sofort ohne Schaden aus Fassaden |
| `world/spatial.js` | Abfragen auf der gebauten Welt, ohne Three.js: `insideBuilding` und `pushOutBuildings` (Gebäude-AABBs und Container-OBBs), `obstacleAt`, `snapStreet` (Liniengitter) und `snapToRoad` (jede Straße, auch Gassen und Diagonale), `coverAt` und `seesIntoCover` (Garagen-Deckung) |
| `world/cityGen.js` | `generateCity({seed, pois})` / `getCity` (gecacht): `roads` (Klasse, Breite, Name), `nodes`/`edges` (Kreuzungen, Einmündungen, Diagonale), `blocks` (Bezirk, Art, Teilblöcke), `buildings`, `props`, `containers`, `garages` (`cover: true`), `water`, `lakes`, `landmarks`, `scanners`, `surface` (0,5-m-Raster für `world/heights.js`). Bezirke: `core`, `docks`, `foundry`, `oldtown`, `hillside`; alte Ids (downtown, industrial, park, harbor) über `canonicalDistrictId` in `config.js` |
| `world/anchors.js` | `getAnchors(city)` (gecacht je Stadt) → `world.anchors = {pois, missionPoints[district], tagSpots, bossSites, eventSpots, scannerZones, spawnNodes, playerSpawn}`, jede Id generatorstabil. Straßenanker liegen mittig auf Kanten der Linienstraßen und der Diagonale (innerhalb ihres Bezirks, mit `axis` und Graph-Kante `edge`); POIs tragen ihren Straßenzugang (`roadAccess`). Bis Phase 6c bildet `legacyPoint(anchors, x, z, kind)` Punkte der alten 128-m-Karte auf den nächsten Anker gleicher Art im Nachfolgebezirk ab (downtown → core, industrial → foundry, park → hillside, harbor → docks); `legacyPoints` hält Listen unterscheidbar. `raceRoute` reiht Event-Spots zu Renn-Checkpoints. Nutzer: Missionen (Datenorte, `DISTRICT_MISSION_POINTS`, Boss-Sperren und -Transporter, Missions-Pickups, Zeit-Untergrenze nach Wegstrecke), Rennen, Events, Tags, Scanner, POIs, Spielerstart |
| `ai/police.js` | Straßengraph (`buildRoadGraph(city)` aus dem Stadtgraphen, oder ein Linien-Gitter) mit eigenem Suchzustand: CSR-Adjazenz, Binär-Heap als Open List, `Float32Array`-g/f-Scores und `Int32Array`-Eltern mit Generationszähler statt Reset, Gitter-Buckets (40 m) für `nearestNode`. `searchPath` (Knotenindizes in `graph.search.path`), `nearestNode` und `nextWaypoint` (schreibt in `graph.waypoint` oder `out`) allozieren nichts; `findPath` liefert die Route als Knotenliste. Sichtlinie (`hasLineOfSight`, in Zeitscheiben von `systems/police.js` aufgerufen) prüft Gebäude und Container-OBBs, `seesTarget` zusätzlich Deckungszonen (Garagen). `graph.covers` listet die Garagen mit ihrem nächsten Graphknoten (Daten für Phase 5) |
| `data/missions.js` | deklarative Missionen, Boss-Aufträge, Modifier, `resolveMission` |
| `scoring.js` | Combo-Multiplikator und -Timer, Heat-Abklingen, Zonenbesuche für Near-Miss und Close Call (zahlen erst beim Verlassen, ohne Kontakt) |
| `ai/helicopter.js` | Hubschrauber (HELI-1): track/lost/reacquire, höchstens 15 m/s, Lichtkreis = Erkennungsfläche |
| `core/scenario.js` | `?scenario=boxin`: Spieler in einer Garagenbucht (der Straßengraph hat keine Sackgassen), 3 Cops, Schritte vor dem ersten Bild, ohne Speichern |
| `economy.js` | Kapazitäten (Karosserie +12 HP je Rüstungsstufe, Nitro +18), Rüstung (`armorDamageFactor`: −8 % Schaden je Stufe, max. ≈ 2,2× effektive HP), Cash pro Run, Preistabelle |
| `progression.js` | Ruf-Stufen, Graffiti-Tag-Verteilung, Auto-Freischaltung über Ruf (`carRequirement`) |
| `save.js` | Save v5: `PROFILE_KEY` `streetheat.v5.profile`, `createDefaultProfile`, `sanitizeProfile` (füllt jedes Feld, verwirft falsche Typen, NaN/Infinity, negative Werte, unbekannte Autos, Achievements, Contracts und alte Tag-Ids), `loadProfile` (kein Import von v4, alte Keys werden entfernt), `saveProfile`, `clearProfile`; eigene Keys und kleine Helfer für Ghosts (`ghostKey`, `saveGhost`, `loadGhost`) und die Tages-Bestenliste (`loadDaily`, `recordDaily`) |
| `engineTones.js` | Motorstimmen (Wellenformen, Obertöne, Filterresonanz) pro Auto, von `audio.js` beim Autowechsel gesetzt |
| `data/looks.js`, `garagePreview.js` | Kosmetik-Daten (`PAINT_JOBS`, `FINISHES`, `LIVERIES`, Felgen, Neon, Flamme, Licht), `resolveLook` mit Freischaltungs-Fallback; Garage-Drehteller, der mit dem Spiel-Renderer in ein Render-Target zeichnet und in ein 2D-Canvas kopiert |
| `bindings.js`, `gamepad.js` | Tasten-Mapping, Gamepad-Lesen, Rumble-Stärke |
| `music.js`, `siren.js` | Notendaten, Ebenen je Heat, Sirenen-Muster (Synthese in `audio.js`/`siren.js`) |
| `onboarding.js`, `settings.js` | Tutorial-Schritte, Einstellungen mit Validierung |
| `data/vehicles.js`, `vehicleParts.js` | Karosserie-Archetypen (Kontur, Kabine, Radlayout, auch Zweirad), Zivilflotte pro Bezirk (`CIVILIAN_TYPES`, `DISTRICT_FLEETS`, `PALETTES`, `pickCivilian`), Polizei-Looks (`POLICE_LOOKS`, `policeModelFor`, Zivilstreife mit verdeckten Lichtern), Rennrivalen (`pickRivalModels`), Teile-Bibliothek (Spoiler, Racks, Lichtbalken, Beds, Dachextras ...), Lichtstile, Felgenstile |
| `util/math.js` | `clamp`, `wrapAngle`, `turnToward`, Achsen-Helfer |
| `render/splats.js` | `registerSplatType(id, { layer, shape, color, intensity })`, `createSplats(scene)` → `begin()`, `push(type, x, z, yaw, width, length, intensity)`, `end()`, `setDensity(d)` (Mobile 0,5). Allokationsfrei, schreibt direkt in die Instanz-Matrizen |
| `vehicles.js` (NPC-Teile) | NPCs: Lack (Schatten), Glas, Details (Trim/Stoßstangen/Akzente vertexfarbig gemergt), Scheinwerfer (`setNpcHeadlightLevel`, eine Materialinstanz pro Farbe), Rücklicht (`tail:off`/`tail:on` geteilt), Neon, Räder (ein gecachtes Mesh, 2 Gruppen), Lichtkegel; Polizei + Rot/Blau-Blitzer in 2 Phasengruppen (`updateSirenMaterials` einmal pro Frame). LOD: ein vertexfarbiger Körper + ein Licht-Mesh, gecacht pro Archetyp und Look. Statische NPC-Teile mit `matrixAutoUpdate = false` |
| `effects.js` (`createParticlePool`) | SoA-Pool: ein Float32Array pro Feld, `spawn()` (voll: Ringindex überschreibt), `kill(i)` (Swap-Remove), `setLimit()` je Tier; Kapazität einmal auf das größte Tier (`PARTICLE_CAPACITY_MAX`) |
| `core/loop.js` | Fester Takt: `createFixedLoop({ step, savePrev })` führt pro Frame ganze 1/60-s-Schritte aus und ruft vor jedem `savePrev()` (prev = cur für Spieler, Verkehr, Polizei, Rivalen, Event-Mover, Boss-Transporter); `alpha()` = Rest/Schritt. `interpolatePose` (Winkel über den kürzesten Weg, kein Lerp über 20 m), `savePose` (auch nach jedem Spawn, Teleport und Recycle), `createFrameTrace` (F3: Schritte/Frame, Mesh-Bewegung). Die Schritte schreiben keine Auto-Meshes, das macht nur `syncVisuals`; `state.renderPose` ist die gezeichnete Spielerpose für Kamera, Audio-Listener und Schatten |
| `systems/camera.js` (Helfer) | `cameraYawTarget` (70 % Fahrtrichtung + 30 % Ausrichtung ab 4 m/s, im Rückwärtsgang die Ausrichtung), `stepCameraYaw` (Folgen 2,5/s, max. 2,5 rad/s; nach `cameraShake > 0,4` für 0,5 s nur 1,2), `cameraSpeedRatio` (Bezug `player.maxSpeed` mit Motor-Upgrades) |
| `ui/dom.js` | `setText`, `setHTML`, `setNumber(el, n, format)` (formatiert nur bei neuer Zahl), `setScaleX` (Balken als `transform: scaleX`, 0,5-%-Schritte, vorgebaute Strings), `setOpacity`, `setClass`, `setClassName`, `setHidden`, `setAttr`. Jede Funktion merkt sich den letzten Wert am Element und schreibt nur bei einer Änderung; echte Writes zählt `domCounter` (Ring über 120 Frames: Mittel und Max pro Frame, innerHTML getrennt), zu sehen in F3 und `__street.perf.snapshot().dom` |
| `audio/params.js` | `setParam(param, value, time, tc)` merkt sich das letzte Ziel am AudioParam und überspringt Ziele innerhalb von max(1e-4, 0,5 % des letzten); `jumpParam` springt (Doppler bei Cop-Wechsel) und hält das Gedächtnis aktuell |
| `util/minimap.js` | Minimap-Geometrie, von HUD und Tests geteilt: `worldToMinimap` (Nord-oben, schreibt in ein Scratch-Objekt, keine Allokation pro Frame) und `minimapArrowAngle` (`PI - r`, Pfeil zeigt in Fahrtrichtung) |
| `systems/missions.js` (`missionSlot`) | Missionsplan, rein: `missionSlot(chainIndex, bossCounter)` liefert die nächste Kettenmission (Bezirk, Stufe) oder einen Boss. `chainIndex` zählt verlassene reguläre Missionen, `bossCounter` verlassene Bosse; ein Boss ist eine zusätzliche Stufe (Anzeige 1/1) und verbraucht nie einen Kettenschritt |
| `world/lanes.js` | `buildLaneGraph(city)`: je Graph-Kante zwei gerichtete Spuren, rechts versetzt (`LANE_OFFSETS`: Boulevard 3,5 m, Avenue inklusive Diagonale 2,3 m, Gasse 1,2 m), vor den Knoten gekürzt. Graph-Kanten unter 12 m (die Diagonale dicht an einer Kreuzung) werden nur im Spurgraphen zu einer Kreuzung zusammengezogen (der Stadtgraph für die Polizei bleibt unverändert); `turnControl` (quadratischer Bogen über die Kreuzung), `chooseNextEdge` (geradeaus bevorzugt, Gassen seltener, Wenden nur in Sackgassen), `movementsConflict` (kreuzen sich zwei Bögen), Stützpunkte alle 6 m für Spawn und Recycling |
| `util/frustum.js` | `frustumPlanes(projection, view, out)` und `sphereInFrustum` auf reinen 16er-Arrays; Browser und Headless entscheiden damit gleich, was im Bild ist; `createViewFrustum(camera)` teilt die Ebenen pro Schritt zwischen Verkehr-Recycling und Polizei |
| `ai/policeRoles.js` | Reine Polizei-Entscheidungen (Phase 5): Rollen aus `along`/`lateral` mit Hysterese, Rollenziele (Vorhalt nur für pincer, block-ahead, flank), `clampToRoad`, PIT-Heckviertel, Kurvenbremse, Ankunftsregler, Suchvorhersage mit Fächer, `pickSirenTargets` (Glow und Sirene) |
| `systems/policeDrive.js` | Fahren der Cops je Zustand (chase, search, patrol, leave): Wegpunkte ohne dicke Sichtlinie, Kurvenbremse, Untergrund, Aufholen auf freier Geraden, Push-out aus Gebäuden und Props, Rückwärtsgang beim Festhängen |
| `systems/policePool.js`, `systems/policeSpawn.js` | Autopool je Look und Farbe (Reset aller Felder und Sichtzustände, Shader-Prewarm über `runtime.prewarm()`); Spawn-Orte (Spawn-Knoten und Kantenmitten, 34–70 m, außerhalb des Frustums, eher hinter/neben dem Spieler) und Abzugsziele (`leaveNode`) |

**Abweichung Phase 4b (Old Town):** `MISSION_DISTRICT_ORDER` kennt nur die vier alten Bezirke. Old Town hat Missionsanker, aber weder Kette noch Boss; seine Aufträge kommen mit den Jobs in Phase 6c. Bis dahin gibt es dort Events, Pickups, Tags und Kontrakte.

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
- **Verkehr (Phase 4c):** Ein Auto fährt entweder auf einer Spur (`edge`, `s`) oder auf dem Bogen zur nächsten (`piece` 1, `next`). Der Pfadpunkt ist `tx/tz`; was Trennung, Polizei oder Spieler an `x/z` verschieben, zählt längs als Fortschritt und wird seitlich mit 1,5/s (höchstens 3 m/s) zur Spur zurückgefedert. Vorausschau bremst vor Verkehr, Polizei und Spieler im 2,1-m-Korridor. Kreuzungen: ein Auto hält die Vorfahrt (`holdNode`), solange sein Bogen einen anderen kreuzen würde, warten alle übrigen an der Haltelinie; wer länger wartet, kommt zuerst, und eine volle Ausfahrt wird nicht befahren. Gegenseitiges Warten löst sich nach 2,5 s (`forceTime`: langsam weiterkriechen; Querverkehr, Gegenverkehr und fremde Vorfahrt zählen dann nicht, Autos derselben Richtung, eine volle Ausfahrt, Polizei und Spieler weiterhin). Die Wandstrafe gilt einmal pro Kontakt.
- **Recycling:** Wer in 4 s keine 2,4 m weiterkommt oder mehr als 75 m weg ist, und nicht im Bild ist, bekommt einen freien Spurpunkt 45–70 m vor oder neben dem Spieler außerhalb des Frustums (`prev = cur`, Mesh wird weiterverwendet, höchstens eines pro Schritt). Abweichung vom Plan: Ein stehendes Auto im Bild verschwindet nicht schon nach 4 s, sondern erst, wenn es aus dem Bild ist, spätestens nach 12 s (echter Stau). Die Abnahme „höchstens 2 Autos länger als 4 s“ gilt darum für Autos außerhalb des Bildes und während der Fahrt; hinter dem geparkten Spieler stehen im Bild bis zu 6 Autos. Ist vor oder neben dem Spieler nichts frei, wird nach 0,5 s erneut gesucht; hinter ihn wird nie versetzt. Roadblocks, Gefahren, Konvois, Rivalen und Boss sperren Punkte (`isSpotBlocked`); diese Fahrzeuge selbst fasst der Verkehr nicht an. Die Anzahl hängt nicht vom Grafik-Tier ab.
- **Spieler-Effekte:** Nitro-Flammen hängen in `playerCar.userData.fx`, einer Gruppe mit `userData.persistent = true`. `replaceCarModel` (Reset, Autowechsel) lässt sie hängen und gibt sie nicht frei; Geometrie und Material sind geteilt (`markShared`).

Hinweis zur Reihenfolge: Die Fabriken werden mitten in `createGameRuntime` aufgerufen. Was ihnen als Wert übergeben wird, muss dort schon existieren, deshalb sind die Helfer Funktionsdeklarationen (hoisted) und keine `const`-Pfeilfunktionen.

## Fixer Takt und Reihenfolge pro Frame

1. `input.update(dt)`: Tastatur-Rampe, Gamepad lesen.
2. `runtime.update(dt, input)`: Physik in festen Schritten (1/60 s), danach Partikel, Fahrzeug-Visuals, Kamera, Audio, HUD. Das HUD schreibt Text, Balken, Tacho und Minimap im 30-Hz-Takt (`HUD_HZ`), Popup-Ausblendung und Screen-Wechsel in jedem Frame; ein Screen-Wechsel rendert sofort.
3. `post.render(...)`: Composer rendert die Szene. Danach schließen `profiler.frame()` und `domCounter.frame()` den Frame ab.

## Spielstand und Einstellungen

- Profil (Save v5, Phase 4b): `streetheat.v5.profile`, `version` 5. Schema für alle späteren Phasen: `cash` (≥ 0), `bestScore`, `unlockedCars` (leer → Startauto), `selectedCarId`, `upgrades: {[carId]: {engine, armor, nitro, grip}}`, `looks: {[carId]: look}`, `unlocks`, `rep: {[district]: n}` für die fünf Bezirke, `districtUnlocks: {jobs, hideouts}`, `medals: {[modeId]: {[key]: rank}}` (Rang 1–3), `tags: [stableId]` (`${district}-${n}` aus `world/anchors.js`), `contract`, `achievements`, `lifetime`, `settingsVersion`. Der v4-Stand (`neon-pursuit-profile-v2`, `neon-pursuit-best`) wird nicht importiert und beim ersten Laden ohne v5-Profil entfernt.
- Ghosts: `streetheat.v5.ghost.<track>` (x, z, Rotation als Tripel), Tages-Bestenliste: `streetheat.v5.daily` (`{date, entries}`, höchstens 10). Beide liegen außerhalb des Profils; „Profil löschen“ lässt sie stehen.
- Einstellungen: `street-heat-settings` mit `settingsVersion` (`SETTINGS_VERSION` 2; ohne Feld = 1). Ein älteres Format wird beim Laden normalisiert und einmal zurückgeschrieben. Die Grafikstufe schreibt die Render-Pipeline zusätzlich unter `street-heat-quality`.
- Speichern ist gedrosselt (höchstens alle 2 s) und passiert zusätzlich bei Game Over, Tab-Wechsel (`visibilitychange`) und `pagehide`.

## Tests

`scripts/logic-smoke.mjs` gliedert sich in `node:test`-Blöcke (`describe`/`it`). `npm test` (`scripts/test.mjs`) startet die Datei in mehreren Prozessen gleichzeitig; jeder übernimmt über `TEST_SHARD` einen Teil der obersten Suiten. Suiten mit Zeitschwellen laufen danach allein, und am Ende wird geprüft, dass jede Suite genau einmal lief. Alles in einem Prozess: `npm run test:serial`. Geprüft werden Config-Konsistenz, Speicherformat (Save-v5-Roundtrip, korrupte Stände, Upgrades pro Auto, getrennte Ghost- und Daily-Keys, `settingsVersion`), Fahrparcours pro Auto, Fahrzeugdaten (Archetypen, Flotten, Hitboxen, Kosmetik, Motorstimmen, Perks), Polizei-Navigation, Missionsdaten, Ruf und Tags, Settings, Onboarding, Musik- und Sirenenlogik, Bindings, Gamepad, Combo und Heat-Abklingen, Economy, Profiler und Seed.

Test-Bibliotheken in `scripts/lib/` (ohne Abhängigkeiten):
- `domStub.mjs`: `document`, `window = globalThis`, `localStorage`, `navigator`, Canvas mit No-op-2D-Kontext. Listener werden mitgeschrieben, `fireEvent()` löst sie aus. `domWrites` zählt unabhängig vom Spiel jeden Write auf Stub-Elementen (textContent, innerHTML, className, hidden, style, setAttribute; classList nur echte Änderungen); damit prüft der Test das HUD-Budget (≤ 12 Writes pro Frame, 0 innerHTML im Spiel).
- `audioMock.mjs`: Mock-`AudioContext`, zählt `setTargetAtTime`, kennt `state`, `suspend()`, `resume()`; `createAudioParam` für Einzeltests.
- `headlessAllocRun.mjs`: Allokations-Messung in einem frischen Kindprozess (sauberer Heap, 64 MB junge Generation); der Test verlangt 0 GCs im Messfenster. Szenarien: `drive`, `steady` (Heat 5, Spawns eingefroren) und `spawns` (Heat 5 mit allem, in jedem Fenster kurz Heat 2, damit Cops abziehen und neue kommen). Die Abnahme „Heat 5 über 120 s“ (Cop-Überlappung, kein Spawn im Bild, Spike-Strips, endliche Werte, Einheitenlimit) steht als eigene Suite in `logic-smoke.mjs`.
- `headlessRuntime.mjs`: `createHeadlessRuntime({ seed })` baut die echte Runtime (`createGameRuntime`, Welt, Autos, KI) mit Stub-Renderer, No-op-Post, zählendem Audio-Proxy und Stub-HUD. `step(n, input)` ruft n-mal `runtime.update(1/60, input)`, `stateHash()` liefert einen Fingerabdruck des Sim-Zustands. `performance.now` läuft dabei auf einer Fake-Uhr.

Determinismus: Three.js zieht Objekt-UUIDs aus `Math.random`. In einem langlebigen Prozess verschieben warme Geometrie-Caches deshalb den Zufallsstrom; der Seed-Vergleich läuft darum in frischen Kindprozessen (`headlessHashRun.mjs`), so wie ein frisch geladener Browser-Tab.

## Messung

- `src/core/profiler.js`: `begin/end(name)`, Ringpuffer über 120 Frames, Mittelwert und p95 für physics, ai, particles, hud, minimap, audio, submit. Ein Wrapper um `renderer.shadowMap.render` zählt die Schatten-Calls getrennt.
- F3-Panel: Calls Haupt/Schatten, Dreiecke, Programme, Geometrien, Texturen, ms pro System, DOM-Writes pro Frame (Mittel/Max, innerHTML getrennt), Entity-Zahlen, Tier, Seed. `window.__street.perf.snapshot()` liefert dasselbe als JSON (`dom`: `mutationsPerFrame`, `htmlPerFrame`, Summen).
- `src/core/rng.js`: mulberry32 und `installSeededRandom(seed)`; aktiv mit `?seed=<n>`, `?bench` (Standard 1337) und im Headless-Runtime.
- `src/core/bench.js`: `?bench=<menu|core|docks>&mode=poses|flight`, Ergebnis in `window.__street.bench`. Ablauf und Tabellen: `docs/perf-baseline.md`.
- URL-Overrides ohne Speichern (`src/core/urlOverrides.js`): `?tier=low|medium|high|mobile`, `?dynres=0`, `?audiotest` (Master 0 statt stumm, Kontext läuft weiter, auch im verborgenen Tab), `?simdt=<hz>|mix` (nur DEV: jeder Frame rückt fest 1/hz s vor bzw. abwechselnd 1/144 und 1/60, statt der Uhr; für das F3-Histogramm einer anderen Bildrate, das Spiel läuft dabei entsprechend schneller oder langsamer).
- Dev-Hook `window.__street` (nur `npm run dev`): `state`, `runtime`, `post`, `renderer`, `ui`, `audio`, das echte `input`, `perf`, `overrides`, `bench` und `fakeInput` (`create`, `weave` aus `src/core/fakeInput.js`). Pane-Skripte treiben die Schleife mit `__street.runtime.update(1 / 60, __street.fakeInput.create({ throttle: true }))`.
- `runPoseBench` setzt am Ende den Profiler zurück, damit die headless gelaufenen Schritte F3 und `perf.snapshot()` nicht verfälschen.

Grafik, Ton und Spielgefühl sind nur im Browser prüfbar.

## Allokationen in Schritt und Frame

Was pro Schritt läuft, soll keine Objekte, Arrays oder Closures anlegen. Gemessen bleiben vor allem von V8 geboxte Doubles (siehe `docs/perf-baseline.md`, Phase 5). Deshalb prüfen die Kontakt-Schleifen (Cop↔Cop, Cop↔Verkehr, Spieler↔Cop, Spieler↔Verkehr) den Abstand erst selbst und rufen `resolveBodies` nur bei einer Überlappung auf.
