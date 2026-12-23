# Phase 8b: Die Stadt aus Blender

Autos, Personen, Gebäude und Straßenobjekte als echte Modelle. Stand 22.12.2026, dritte Fassung.

Ergänzt `docs/2026-12-04-neon-nights-v3.md` und liegt zwischen Phase 8 (Neon-Noir-Look) und Phase 9 (Audio). Code-Angaben beziehen sich auf Commit `5fa103e`.

**Status (23.12.2026):** 8b-1 und 8b-2 sind fertig und online, 8b-3 bis 8b-6 offen. Arbeitspakete für die nächste Session: [restplan/1-phase-8b-rest.md](restplan/1-phase-8b-rest.md). Freigegeben am 22.12.2026. Zwei Prüfrunden mit je drei Prüfern haben den Plan gegen den Code gehalten; die 73 Funde sind hier eingearbeitet.

## 1. Ziel

Das Spiel soll aussehen wie eine bewohnte Stadt bei Nacht und nicht wie eine Anordnung von Quadern:

- **Autos** mit erkennbaren Karosserien, Fensterrahmen, Felgen und Lichtern.
- **Personen** auf den Gehwegen, bei Regen mit Schirmen, bei Verfolgungen auf der Flucht.
- **Gebäude** mit Dachlandschaft, Läden, Markisen und Feuertreppen, je Bezirk ein eigener Stil.
- **Straßenobjekte und Wahrzeichen** im selben Stil.

**Vier feste Grenzen:**

1. **Draw Calls:** nicht mehr als am Ende von Phase 8, plus genau 1 für alle Personen (auf Hoch 1 weiterer im Schattenpass).
2. **Der Spielverlauf bleibt gleich.** Maße, Hitboxen, Kollision, Zufallsfolge und die `stateHash`-Werte ändern sich nicht. Personen sind reine Kulisse.
3. **Das Spiel startet auch ohne die Modelldateien**, dann mit den heutigen Formen und ohne Personen.
4. **Lesbarkeit geht vor.** Straße, eigenes Auto, Polizei und Ziel bleiben mindestens so gut zu erkennen wie vorher.

## 2. Ausgangslage

### Gemessen

| Punkt | Wert |
|---|---|
| Blender | 4.5.10 LTS, läuft ohne Fenster |
| Dreiecke je Auto heute | 382 bis 1422, je nach Felge |
| Fernmodell der NPCs (LOD) | fast gleich viele Dreiecke wie das Nahmodell |
| Dreiecke im Bild, Phase 7 (`core`) | 52 730 / 43 184 / 40 190 (Hoch / Niedrig / Mobil) |
| Budget laut Hauptplan | 700 000 / 300 000 / 150 000 |
| Draw Calls im Bild, Phase 7 (`core`) | 212 / 175 / 144, Budget 250 / 160 / 110 |
| Stadt | 470 Gebäude, davon 374 in Old Town und nur 2 in Hillside; rund 380 Bäume, 200 Laternen, 140 Containerstapel |
| Hosting | GitHub Pages liefert `.glb` mit gzip aus |

Bei den Dreiecken ist viel Luft, bei den Draw Calls keine. Genau dort hilft Blender: mehr Form und gebackene Schattierung kosten Dreiecke, aber keinen Draw Call.

### Probeläufe

Drei Versuche lagen außerhalb des Projekts, gerendert in Blender, nicht im Spiel.

| Versuch | Ergebnis |
|---|---|
| Limousine | 2026 Dreiecke mit Rädern, 52 KB (gepackt 22 KB), Bau rund 0,65 s, zwei Läufe bytegleich |
| Personen | im Schnitt 383 Dreiecke je Figur, mit Gangbewegung, Mantel, Tasche, Schirm |
| Reihenhaus in Old Town | 872 Dreiecke statt 168, gleiche Grundfläche und Höhe |

**Was die Versuche gelehrt haben:**

- **Personen sind im Spiel etwa 25 Pixel groß.** Schirm, Mantel, Gangart und Farbe sind zu sehen, Gesichter und Hände nicht.
- **Von Gebäuden sieht man vor allem das Dach.** Dachrand, Aufbauten und Markisen bringen am meisten, feine Fassadendetails fast nichts.
- **Bei Autos** zählen Umriss von oben, Dach und Scheiben, weiche Kanten mit Glanzlicht und dunkle Fugen.
- Der glTF-Export von Blender lieferte für dasselbe Objekt zwei verschiedene Dateien. Darum schreibt ein eigenes Skript die Datei.
- Im ersten Anlauf schnitten die Radkästen durch die Motorhaube. Die Datei war gültig, das Auto kaputt. Deshalb gibt es eine Lochprüfung, und jedes Modell wird als Bild angesehen.

**Achtung beim Zählen:** Gemessen wird immer `getCity(CITY_SEED, POIS)`. Ohne Treffpunkte entsteht eine andere Stadt, die im Spiel nie vorkommt.

## 3. Entscheidungen

| Thema | Entscheidung | Grund |
|---|---|---|
| Quelle | Python-Skripte im Repo | Änderungen lesbar, alles neu baubar |
| Von Hand gebaute Modelle | `tools/blender/overrides/<name>.blend` ersetzt das Skriptmodell | du kannst einzelne Modelle selbst gestalten |
| Maße | aus `src/data/vehicles.js`, `src/config.js` und dem Stadtgenerator | Hitbox und Aussehen bleiben zusammen |
| Format | GLB mit `KHR_mesh_quantization`, eigenes Schreibskript | jedes 3D-Programm öffnet es, Ergebnis wiederholbar |
| Leser | eigener kleiner Leser | der `GLTFLoader` kostet 17 KB gepackt; der eigene läuft auch in den Node-Tests |
| Kompression | nur gzip vom Server | ein Decoder kostet mehr, als er spart |
| Farben | bleiben im Spiel | Lack, Felgen, Kleidung und Neon sind wählbar oder zufällig |
| Schattierung (AO) | in die Eckpunkte gebacken, per Strahlentest mit festen Richtungen | keine Textur, auf jedem Rechner gleich |
| Texturen | keine neuen | Kamera 24 m hoch; Bandbreite ist auf iGPU und Handy knapp |
| Rückfall | heutige Bauteile bleiben | Spiel startet immer |
| CI | ohne Blender | fertige Dateien liegen im Repo, die CI prüft nur, ob sie zu den Skripten passen |
| Personen | nicht verletzbar, sie weichen immer aus | kein Einfluss auf Punkte, Heat oder Polizei, und keine überfahrenen Menschen |

## 4. Technik

### Aufbau

```
tools/blender/
  build.mjs  spec.mjs  manifest.json
  lib/    mesh.py  bake.py  glb.py  check.py  sheet.py  rig.py
  cars/   je Karosserie ein Rezept
  parts.py  props.py  people.py  buildings.py  landmarks.py
  overrides/
src/assets/models/  cars.glb  traffic.glb  city.glb
src/render/models.js   Laden, Lesen, Zugriff
src/render/crowd.js    Darstellung der Personen
src/game/crowd.js      Verhalten der Personen
```

`cars.glb` enthält die 10 Spielerautos, `traffic.glb` Verkehr, Polizei, Räder und Anbauteile, `city.glb` Gebäudeteile, Straßenobjekte und Personen.

**Befehle:** `npm run art` baut alles, `-- --only <name>` ein Modell, `-- --sheet` zusätzlich Kontrollbilder nach `tools/blender/out/` (nicht im Repo). `npm run art:check` baut in einen Temp-Ordner und vergleicht Byte für Byte. Blender wird über die Variable `BLENDER` oder den Standardpfad gefunden. Bei anderer Version bricht der Bau mit klarer Meldung ab.

**Prüfsummen:** `.gitattributes` legt für `tools/blender/**` Zeilenenden `lf` fest, `*.glb` und `*.blend` sind binär. Gehasht wird über Text mit vereinheitlichten Zeilenenden, sonst wäre der Test unter Windows grün und in der CI rot. Handgemachte `.blend`-Dateien gehen als Binär-Prüfsumme ein. Das Manifest nennt auch SHA-256 und Größe jeder fertigen `.glb`; so fällt in der CI auf, wenn eine alte Datei mitkommt. `--only` baut immer die ganze betroffene Datei neu.

### Vertrag zwischen Blender und Spiel

- **Achsen:** x quer, y oben, z nach vorn, Einheit Meter.
- **Teile eines Autos:** `paint`, `glass`, `trim`, `dark`, `accent`, `head`, `tail`, `glow`, dazu die Leuchtstreifen aus Phase 8. Räder `tire` und `rim`, Blaulicht `base`, `red`, `blue`.
- **Stufen:** `full` und `lod` für Karosserien, **auch für Räder, Lichter und große Anbauteile**. Heutige Felgen haben allein bis zu 1150 Dreiecke für vier Räder.
- **Eckpunkte in der Datei:** Position 16 Bit, Normale 8 Bit, Schattierung 8 Bit. Beim Laden werden Position und Normale zu `Float32`, weil Verschieben und Drehen in three.js auf gepackten Werten falsch rechnet.
- **Anker je Karosserie:** `roof`, `hood`, `tail`, `frontBumper`, `rearBumper`, `sideL`, `sideR`, `lightbar`, `exhaustL`, `exhaustR`, `trailL`, `trailR`. `partContext()` liefert dieselben Anker auch für die heutigen Quaderautos.
- **Straßenobjekte** behalten Ursprung, Einheitslänge und Farbaufteilung des heutigen Teils. Zaunlatte und Antenne sind 1 m lang und werden skaliert. Ein Teil hat ein Material.

### Ein Geometrieformat für alles

Heute gemischte Formate wären mit Modellen gefährlich: `mergeGeometries()` gibt bei ungleichen Attributen `null` zurück, und das Bauteil verschwindet ohne Fehler. Darum gilt vor dem ersten Modell:

1. Alle **Fahrzeug**-Geometrien, auch die heutigen Quader, haben Index, `position`, `normal` und `color`. Stadt, Straßenobjekte und Effekte bekommen kein weißes `color`, denn dort würde es die Farbe ersetzen. `uv` entsteht erst nach dem Zusammenführen durch `projectUVs()`.
2. `color` trägt bei Autos die Schattierung, im Rückfall Weiß. Ohne `color` wäre ein Material mit `vertexColors` schwarz.
3. Leuchtende Teile (`head`, `tail`, `glow`, Blaulicht, Lampenbirne, Schild) bekommen keine Schattierung, sonst fallen sie unter die Bloom-Schwelle. Glas ebenso.
4. Vorlagen aus `models.js` sind unveränderlich. Wer sie braucht, klont sie; `mergeAll()` und `applyTuning()` geben nur Klone frei.
5. In der Stadt ersetzt `color` heute die Teilfarbe. Die Schattierung heißt dort `ao` und wird in `mergePieces()` mit der Teilfarbe multipliziert. Fenster und Neon bleiben, wie sie sind.
6. Instanzierte Straßenobjekte, Sperren, Nagelband, Aufsammler und Hubschrauber laufen nicht durch `mergePieces()`. Ihre Materialien bekommen `vertexColors`, die Geometrie `color` mit der Schattierung, im Rückfall Weiß. Material, das auch die Stadt benutzt, wird dafür geklont.

### Einbaustellen

| Stelle | Änderung |
|---|---|
| `main.js` | Aufbau wandert in `async function boot()`; Ladebalken zuerst, dann Modelle, dann `createWorld()` und alles Weitere. Kein Top-Level-`await`, das Build-Ziel erlaubt es nicht |
| `models.js` | `loadBytes()` holt Dateien, `parseModels(bytes)` liest synchron. Adressen als wörtliches `new URL("../assets/models/cars.glb", import.meta.url)` |
| `scripts/lib/headlessRuntime.mjs` | Option `models`, liest die Dateien von der Platte |
| `vehicles.js` `staticGeometry()`, `wheelSources()`, `beaconGeometry()`, `lodBodyGeometry()` | Teile aus Modellen, sonst wie heute; Quelle steht in jedem Cache-Schlüssel, damit alt und neu nebeneinander möglich sind (`createCar(..., { models: false })`) |
| `vehicles.js` `packGeometries()` | immer mit Index, Gruppen zählen in Indizes |
| Lack: `buildPlayerFull()`, `applyPaint()`, `npcPaintMaterial()` | `vertexColors` an allen drei Stellen, auch beim Wechsel auf Candy oder Perlmutt |
| `vehicles.js` `applyTuning()` | Seitenschweller, Flügel, Haubenhutze, Stoßfänger und Unterbodenlicht sitzen an Ankern |
| Glas: `sceneSetup.js` und `LOD_GLASS` | gemeinsam abdunkeln, Rahmen in Wagenfarbe |
| `cityMesh.js` `mergePieces()` | `ao` einrechnen; Normale mit 8 Bit; Farbe mit 16 Bit, aber Neon bleibt `Float32`, weil seine Werte über 1 liegen; kein `uv` in `flat` und `solid`; entbehrliche Teile ans Ende des Index |
| `occlusion.js` | eigener Rand je Gebäude nur fürs Bild: seitlicher Überstand und wahre Höhe samt Dachteilen, für Sichtprüfung und Ausblenden. `world.buildings` bleibt, daran hängt die Kollision |
| `frameLoop.js`, `vehicleVisuals.js`, `runReset.js` | Personen nach `syncVisuals()` aktualisieren, Bodenschatten vor `splats.end()`, neue Menge bei Neustart und Kamerasprung, auch im Bench-Weg `simulate()` |
| `buildings.js`, `propKinds.js`, `structures.js` | Geometrie aus Modellen |
| `roadblocks.js`, `hazards.js`, `pickups.js`, `helicopter.js`, `events.js`, `destruction.js` | Geometrie tauschen, gleiche Zahl an Meshes |

### Laden

Die drei Dateien werden gleichzeitig angefordert. Ab dem Start von `boot()` laufen 6 s. Danach gelten die fertigen Dateien, die übrigen Anfragen werden abgebrochen, ihr Inhalt kommt aus den heutigen Bauteilen. Späte Antworten werden verworfen. Eine Datei mit Fehlerstatus oder kaputtem Inhalt gilt als ausgefallen. Scheitert der Aufbau selbst, steht statt des Balkens eine Fehlermeldung. Ein Balken deckt Modelle und Shader-Vorbereitung ab. `?models=0` schaltet die Modelle zum Vergleichen ab, eine Konstante in `models.js` für alle.

`loadBytes({ fetch, timeoutMs })` ist austauschbar, damit Ausfall und Zeitgrenze testbar sind. Für Browser-Checks ist `window.__street.ready` sofort da und meldet den fertigen Start; `window.__street.models` und das Bench-Ergebnis nennen je Datei „geladen“ oder „Rückfall“. Eine Messung mit unerwartetem Rückfall zählt nicht.

### Zufallsfolge

three.js zieht für jede neue Geometrie Zufallszahlen aus demselben Strom wie das Spiel. Daraus folgen drei Regeln:

1. Nur das synchrone Lesen läuft in `withPrivateRandom`, das Holen der Dateien braucht keinen Zufall.
2. Wo heute Geometrie im Spielstrom entsteht (Hubschrauber, Aufsammler, Nagelband, Ereignisse, `applyLook()`), läuft der heutige Bau unverändert weiter. Die Modellgeometrie entsteht danach vollständig in `withPrivateRandom` und ersetzt das Ergebnis. Das Format aus dem vorigen Abschnitt wird an Ort und Stelle gesetzt, ohne neue Objekte.
3. Der Golden-Run in `npm test` läuft einmal mit und einmal ohne Modelle gegen **dieselben** `GOLDEN_HASHES` aus dem Phase-8-Commit. Sie werden in 8b nicht neu aufgenommen.

## 5. Budgets

### Dreiecke

| Modell | heute | Ziel | Grenze |
|---|---|---|---|
| Spielerauto mit Rädern, auch als Renngegner | 534–1422 | 4000 | 5500 |
| NPC nah mit Rädern | 382–1394 | 2200 | 3000 |
| NPC fern mit Rädern | 380–1392 | 450 | 650 |
| Person mit allen Kleidungsteilen | – | 700 | 900 |
| Gebäudeteile je Haus in Old Town | – | 300 | 700 |
| Gebäudeteile je Haus sonst | – | 500 | 1200 |
| Gebäudeteile je 80-m-Block | – | – | 10 000, auf Mobil gezeichnet 3500 (dichtester Block: 31 Häuser) |
| Straßenobjekt | 12–200 | wie heute | 300 |
| Wahrzeichen | 40–150 | 1500 | 2500 |

Die Werte für Autos sind nach 8b-1 angehoben: Mit den ersten Grenzen (2800, 1500, 400) blieben Räder und Lampen eckig, und das Gesamtbudget war nur zu einem Viertel genutzt.

### Gesamt

| Punkt | Grenze Hoch / Niedrig / Mobil |
|---|---|
| Draw Calls | Phase 8 plus 1 |
| Schatten-Draws | Phase 8 plus 1 / plus 0 / 0 |
| Dreiecke im Bild | 300 000 / 180 000 / 110 000 |
| Dreiecke im Schattenpass | 150 000 / 40 000 / 0 |
| Personen gleichzeitig | 90 / 60 / 30, verteilt auf das ganze Sichtfeld und den Rand darum |
| Rechenzeit der Personen | 0,4 ms je Frame headless bei 90 Personen, keine Allokation |
| Modelldateien gepackt | zusammen 1400 KB, einzeln 650 KB (nach 8b-1 angehoben); der Bau bricht darüber ab |
| Lesen und Umwandeln | 150 ms headless |
| Geometriespeicher der Stadt | 24 MB (heute 11,9 MB) |
| Geometriespeicher Autos und Objekte | doppelt so viel wie heute |
| Erstes Bild bei Fast 4G | höchstens 1,5 s später als mit `?models=0` |

Das Spiel lädt heute rund 310 KB. Mit Modellen wird der erste Start spürbar größer, danach greift der Browser-Cache.

## 6. Autos

**Linie:** stilisierte Wagen der 80er und 90er, klare Kanten, keine echten Marken, keine Nachbauten.

**Regeln:** Die Klasse ist aus der Spielkamera auf einen Blick erkennbar. Front und Heck unterscheiden sich von oben. Polizei erkennt man an Blaulicht, Dach und Farbteilung; die Zivilstreife verrät sich nicht. Kanten sind 1 bis 2 cm gerundet, damit sie nachts Licht fangen.

**29 Formen** (jede Kombination aus Karosserie, Länge, Breite und Höhe):

| Gruppe | Formen |
|---|---|
| Spieler (10) | Comet Coupé, Bulldog Muscle-Car, Needle Sportwagen, Mule Van, Hornet Kleinwagen, Scarab SUV, Barge Cruiser, Forge Pickup, Tide Buggy, Wraith Keil |
| Verkehr (13) | Kleinwagen, Limousine/Taxi/Patrol Cruiser, Kombi, Stretchlimo, Pickup, Transporter/Nachrichtenwagen, Shuttle, Stadtbus, Kastenwagen, Muldenkipper, Abschleppwagen, Eiswagen, Roller |
| Polizei (5) | Interceptor, Pursuit SUV, SWAT-Truck, Motorrad, Zivilstreife |
| Aufträge (1) | Gepanzerter Transporter des Bosses |

**Am Spielerauto zusätzlich:** Haubenfuge, Türfugen, Griffe, Scheibenwischer, Kühlergrill, Kennzeichenfeld, Auspuff, Bremsscheiben hinter offenen Felgen, einfacher Innenraum hinter dem Glas.

**Anbauteile:** alle 27 aus `vehicleParts.js`, 4 Lichtformen, 4 Felgen, 2 Reifen, 3 Blaulichter und die Upgrade-Teile aus `applyTuning()`.

## 7. Personen

### Darstellung

Alle Personen sind **ein** instanziertes Mesh. Es enthält Körper und alle Kleidungsteile; ein Bitfeld je Person bestimmt, was sichtbar ist. Der Rest fällt im Shader auf einen Punkt zusammen. Die Bewegung kommt aus einer kleinen Textur mit den Lagen von 12 Knochen je Bild. Sie wird in Blender animiert und beim Export abgetastet. Jeder Eckpunkt hängt an genau einem Knochen.

| Bewegung | Bilder |
|---|---|
| Gehen | 12 |
| Gehen mit Schirm | 12 |
| Rennen | 10 |
| Stehen, Telefonieren, Rauchen | je 8 |
| Zur Seite springen | 8 |
| Ducken | 6 |
| Tanzen vor dem Club | 12 |

Zwischen zwei Bildern wird überblendet.

**Technik in three.js r170:** Die eingebauten Materialien werden über `onBeforeCompile` ergänzt, damit Nebel, Schatten und Tone Mapping stimmen; `Standard` auf Hoch und Niedrig, `Lambert` auf Mobil. Der Schattenpass braucht ein eigenes Tiefenmaterial mit demselben Knochen- und Kleidungscode, sonst wirft jede Person den Schatten der Grundhaltung mit allen Kleidungsteilen. `frustumCulled` ist aus. Der Shader wird mit vorbereitet.

**Bodenschatten:** auf Hoch echte Schatten, auf Niedrig und Mobil dunkle Splats, sonst scheinen die Leute zu schweben. Die Kapazität der dunklen Splats steigt auf 160, das kostet keinen Draw Call. Autos kommen zuerst.

**Aussehen:** 3 Staturen, 6 Hauttöne, 5 Frisuren, Mütze, Kapuze. Jacke, langer Mantel, Kleid, Hemd. Rucksack, Tasche, Schirm. Jeder Bezirk hat eigene Farben und Vorlieben:

| Bezirk | Leute |
|---|---|
| Neon Core | Nachtschwärmer, Mäntel, viele Schirme, Gruppen vor Clubs |
| Old Town | Anwohner, Einkaufstaschen, Gruppen vor Läden |
| Foundry | Arbeiter mit Helm und Warnweste |
| Docks | Hafenarbeiter, wenige |
| Hillside | Spaziergänger, Jogger |

Polizisten zu Fuß stehen an den Enden von Straßensperren, zwei je Sperre, in eigenen Plätzen des Meshes. Sie erscheinen mit dem Aufbau der Sperre, ducken sich bei Gefahr und verschwinden, sobald ein Auto sie erreicht. Für sie gelten die Regeln zu Gehweg und Auftauchen nicht. Sie sind Kulisse und ändern an der Sperre nichts.

### Verhalten

- **Wege:** Runden auf den Gehwegen, dazu die Parkwege in Hillside und feste Runden auf den beiden Plätzen im Neon Core, denn dort gibt es keine Gehwege. Die Wege werden einmal beim Start berechnet, jeder Bezirk hat eine Mindestlänge.
- **Platz auf dem Gehweg:** Er ist 2,2 m breit, davon bleiben neben Häusern 1,75 m. Die Gehlinie liegt 1,45 m vom Bordstein, zwischen Laternenmast und Hauswand. Gemieden wird der sichtbare Mast, nicht sein viel größerer Kollisionskreis. Personenradius 0,28 m, Schirme dürfen über Mast und Wand ragen, niemand geht nebeneinander.
- **Auftauchen:** in einem Ring außerhalb des Bildes, bevorzugt in Fahrtrichtung, bis etwa 100 m. Bei 22 m/s reicht das Bild vorn 47 m und in den Ecken über 80 m weit; ein fester Radius von 45 m ließe die Straße voraus leer. Versetzt wird nur, wer außerhalb des Bildes **und** des Rings ist.
- **Erste Füllung:** Nach Neustart, Kamerasprung und in Bench-Posen wird die ganze Umgebung sofort gefüllt, auch im Bild. Im Menü und in der Garage ist der Blickpunkt der Kamera die Mitte. In der Pause steht die Uhr.
- **Regen:** Schirme gehen nach und nach auf, die Zahl der Leute sinkt um ein Drittel, der Rest geht schneller.
- **Verfolgung:** In der Nähe eines schnellen Autos schauen Leute auf, treten zurück oder rennen weg.
- **Auto auf dem Gehweg:** Die Person springt quer zur Fahrtrichtung zur Seite. Die Vorhersage richtet sich nach dem Tempo, damit sie früh genug losläuft; auf der Flucht darf sie auch Fahrbahn und Einfahrten betreten. Danach gilt eine harte Regel gegen das gezeichnete Rechteck jedes Autos samt 0,4 m Rand, gerechnet mit den Positionen nach `syncVisuals()`. Fehlt der Platz, verschwindet die Person im selben Bild. Ein Auto ist mit Rand breiter als der Gehweg, dieser Fall kommt also vor. Die Regel gilt für Spieler, Verkehr, Polizei, Rennfahrer, Konvoi, Boss, Sperren und Barrieren.
- **Heat 4 und 5:** Die Straßen leeren sich, Türen und Ecken schlucken die Leute. Das zeigt den Ernst der Lage ohne ein weiteres HUD-Element.
- **Weniger Bewegung:** Bei aktivierter Einstellung entfallen Tanz und Schirm-Animation.
- **Nacht und Lesbarkeit:** Personen sind dunkler als Autos und leuchten nicht. Schirme dürfen farbig sein, aber nicht in Polizeirot oder Polizeiblau.

**Trennung vom Spiel:** `crowd.update(dt, bodies, camera, weather, heat)` bekommt alles als Argument, liest nicht selbst aus `state` und schreibt nie hinein. So kann später auch das Replay aus Phase 11 die Personen steuern. `reset(seed)` startet neu. Eigener Zufallsstrom, eigene Uhr, eigenes Sichtfeld-Objekt, feste Felder ohne Allokation. Personen stehen nicht auf der Minimap.

## 8. Gebäude

Quader, Fassadentextur und Fenster bleiben als Grundkörper, denn daran hängen Kollision, Sichtlinien und das Ausblenden vor dem Auto. Blender liefert alles, was darauf und davor sitzt.

### Dachlandschaft (höchste Priorität)

Dachrand mit Abdeckung statt überstehender Platte, Treppenhaus mit beleuchteter Tür, Klimageräte mit Lüfter, Lüftungsrohre, Oberlicht mit Schein, Wassertank, Schornstein, Wäscheleine, Satellitenschüssel, Dachgarten, Werbetafel-Gerüst, Hubschrauberlandeplatz auf Türmen.

Der Grundkörper ist oben geschlossen, eine echte Vertiefung ist also nicht möglich. Die dunkle Dachfläche liegt 2 cm über ihm, der Rand steht darauf. Antennen und Warnlichter rücken auf die neue Höhe und behalten ihren Platz in der Mitte.

### Fassade und Erdgeschoss

| Bezirk | Dach | Fassade |
|---|---|---|
| Neon Core | Technikaufbau, Landeplatz, Antennen, Gerüst für Reklame | Eingangsportal, Vordach mit Lichtern, senkrechte Lisenen, abgestufte Turmspitze |
| Old Town | Wassertank, Schornstein, Wäscheleine, Gärten | Ladenfront mit Schaufenster, gestreifte Markisen, Feuertreppe, Gesims, Klimagerät am Fenster |
| Foundry | Sägezahndach, Lüfter, Rohrbündel, Kranbahn | Rolltor, Laderampe, Steigleiter, Außenrohre |
| Docks | Wellblech, Entlüfter, Funkmast | Rolltor, Büro im Container, Rammschutz |
| Hillside (nur 2 Villen) | Satteldach mit Gauben, Kamin | Veranda, Erker |

Hillside lebt von Park, Pavillon, Bäumen und Spaziergängern, nicht von Häusern. Neue Häuser würden die Simulation ändern. Die anderen Stile haben mindestens 3 Varianten je Teil. Welche Teile ein Haus bekommt, bestimmen Bezirk, Größe, Lage zur Straße und ein eigener Zufallsstrom.

### Besondere Gebäude

8 Häuser bekommen ein eigenes Modell auf ihrer vorhandenen Grundfläche: Kino mit Lichterfront, Club, Hotel, Diner, Kirche, Polizeiwache, Kraftwerkshalle, Fischmarkt. Eine reine Funktion in `src/world/` wählt sie nach Bezirk, Maß und Lage aus und nennt auch die Türpunkte. Werkzeug, Gebäude und Personen benutzen dieselbe Funktion. Passt das Maß nicht mehr, gilt der normale Stil.

**Wahrzeichen:** Turm, Schlot, Schiff, Hafenkran, Pavillon.

### Regeln

1. Teile werden in den Materialblock `flat` eingerechnet. Er ist in jedem 80-m-Block vorhanden, hat keine Textur, blendet mit aus und wirft keinen Schatten. In `solid` entstünden bis zu 38 neue Meshes.
2. Der Block wird vom Gebäude bestimmt und nicht vom Ort des Teils.
3. Schaufenster gehen in den vorhandenen Fensterblock.
4. Tiefe vor der Fassade höchstens 0,45 m bis 2,6 m Höhe, darüber 1,1 m und nie über der Fahrbahn. Unter 2,2 m schneidet kein Teil die Gehlinie der Personen. Das Ausblenden vor dem Auto erfasst den ganzen Überstand über den eigenen Rand in `occlusion.js`.
5. Massive Dachteile enden höchstens 1 m über dem Dach oder bei 20 m, je nachdem, was höher ist, und nie mehr als 6 m über dem Dach. Die Kamera steht auf 24 m; nur dünne Antennen dürfen höher.
6. Nur Teile, die auf jeder Stufe gezeichnet werden, dürfen Fenster und Neonschilder ersetzen. Gefiltert wird die fertige Liste nach allen Zufallszügen, sonst verschieben sich alle folgenden Fenster.
7. Auf Mobil werden entbehrliche Teile nicht gezeichnet. Sie stehen am Ende des Index, `setDrawRange` schneidet sie ab. So funktioniert auch der Stufenwechsel im Spiel.

## 9. Straßenobjekte

**Aus Blender:** Laterne, Kiosk, Schild, Müllcontainer mit Deckel, Kiste (die Hafenkiste nutzt dasselbe Modell), Zaun, Baustellenleuchte, Poller, Bank, Tank, 2 Baumkronen (rund und spitz) und Stamm, Container, Straßensperre, Nagelband, Aufsammler, Hubschrauber, Trümmer aus `destruction.js`, Ereignis-Barrieren und Versteck-Kiste.

**Bleibt wie es ist:** Ziel- und Rennmarkierungen, Bodenplatten der Treffpunkte, Rohre, Kaikanten, Straßen, Wasser.

Mehr als 2 Kronen oder eine eigene Hafenkiste wären neue Instanz-Gruppen und damit neue Draw Calls. Abwechslung kommt aus Farbe, Drehung und Größe. Jedes Teil bleibt in jeder Richtung innerhalb von 10 % der heutigen Ausdehnung.

## 10. Teilphasen

Jede Teilphase endet mit grünen Tests, Build, Browser-Check, eigenem Commit auf `develop` und Push.

### 8b-1: Fundament und Pilotmodelle

1. **Abgleich mit Phase 8:** Zeilenangaben, neue Fahrzeuglichter, Dachplatzhalter, Spiegelungs-Ebene und Bench-Werte übernehmen. Neue Meshes behalten die Ebene für leuchtende Teile.
2. **Bench-Szene `oldtown`** mit 8 Posen ergänzen. Dort stehen vier Fünftel aller Häuser, bisher misst das niemand. Vor jedem Umbau den Phase-8-Stand festhalten: Calls, Dreiecke, Schatten-Dreiecke, Geometriebytes für Autos, Objekte und Stadt, Zeit bis zum ersten Bild.
3. **Ein Geometrieformat** (Abschnitt 4), noch ohne ein einziges Modell, dazu `ao` in `mergePieces()`. Golden-Run unverändert, Farbpuffer aller Stadtblöcke unverändert.
4. Vier Fahrzeuge aus Aufträgen und Ereignissen, die heute direkt im Spielcode stehen, nach `src/data/vehicles.js` verschieben, mit gleichen Werten.
5. Werkzeug: `spec.mjs`, `lib/`, `build.mjs`, Manifest, Prüfungen, Kontrollbilder.
6. `models.js`, `boot()`, Ladebalken, Zeitgrenze, Rückfall, Option in `headlessRuntime`.
7. **Anker:** `partContext()` liefert sie für Modell und Quader; `vehicleParts.js`, `applyTuning()` und Scheinwerfer lesen nur noch Anker.
8. **Pilotmodelle:** Comet, Limousine, Interceptor, jeweils mit Fernmodell, dazu Räder und Blaulicht. Kein Anbauteil hat mehr als 5 cm Abstand zum Blech.
9. Galerie `?gallery` mit alt und neu nebeneinander.

Commit: `feat(08b-1): Modelle aus Blender, Fundament und drei Pilotautos`

### 8b-2: Alle Fahrzeuge

1. Restliche Spielerautos, größte Sorgfalt, weil die Garage sie nah zeigt.
2. Restliche Verkehrs-, Polizei- und Auftragsfahrzeuge.
3. Anbauteile, Lichter, Felgen, Reifen und Upgrade-Teile, auch als Fernstufe.
4. Sitzprobe: jedes Teil auf jeder erlaubten Karosserie, jede Upgrade-Stufe, jeder Lack.
5. Nitroflamme, Lichtspuren, Scheinwerfer und Rauch sitzen an Ankern.
6. Fernmodelle des Verkehrs beim Neustart freigeben oder Farbtöne runden; heute wächst ihre Zahl mit jedem Lauf.

Commit: `feat(08b-2): alle Fahrzeuge aus Blender`

### 8b-3: Personen

1. Auswahl der besonderen Gebäude und Türpunkte als reine Daten in `src/world/`, dazu die Wege.
2. Figur, Kleidungsteile, Knochen und Bewegungen in `people.py` und `rig.py`, Export der Knochenlagen.
3. `src/render/crowd.js`: Mesh, Shader, Tiefenmaterial, Farben, Bodenschatten.
4. `src/game/crowd.js`: Wege, Auftauchen, Gehen, Stehen, Regen, Flucht, Ausweichen, Heat.
5. Polizisten an Straßensperren.
6. Anbindung an Stufen, Neustart, Menü, Garage, Pause und weniger Bewegung.

Commit: `feat(08b-3): Personen auf den Gehwegen`

### 8b-4: Straßenobjekte

Teile aus Abschnitt 9 tauschen, Zerstören und Wiederherstellen prüfen, Trümmer und Hubschrauber.

Commit: `feat(08b-4): Straßenobjekte und Hubschrauber aus Blender`

### 8b-5: Gebäude

1. `mergePieces()` mit kleineren Zahlenformaten und sortiertem Index, `occlusion.js` mit eigenem Rand fürs Bild. Speicher nach dem ersten Bezirk messen.
2. Dachlandschaft für alle Bezirke, sie ersetzt die Platzhalter aus Phase 8.
3. Erdgeschosse und Fassadenteile je Bezirk.
4. 8 besondere Gebäude und 5 Wahrzeichen.
5. Platzierung prüfen: Fahrbahn, Gehweg, Einfahrten, Nachbarhäuser, Fenster, Ausblenden.

Commit: `feat(08b-5): Dachlandschaft, Läden und Wahrzeichen aus Blender`

### 8b-6: Messen und Anleitung

1. Bench Menü, Core, Docks und Old Town auf drei Stufen, mit und ohne Modelle, gegen Phase 8.
2. Ladezeit bei gedrosselter Leitung, Geometriespeicher, Schatten-Dreiecke, Lesezeit.
3. Zahl der Geometrien nach 10 Neustarts und 20 Autowechseln stabil.
4. `architecture.md`, `perf-baseline.md`, README, `docs/blender.md` mit Anleitung: Modell ändern, neues anlegen, eigenes `.blend` einbinden.

Commit: `docs(08b-6): Messwerte und Anleitung für die Blender-Modelle`

## 11. Tests

**In `npm test`, ohne Blender.** Alle neuen Suiten stehen in `scripts/logic-smoke.mjs`, weil nur diese Datei läuft. Zeitmessungen gehören in `TIMING_SUITES`; dort gilt das Dreifache der Planwerte als Grenze, damit ein langsamer CI-Rechner den Deploy nicht blockiert.

- **Leser:** gültige, abgeschnittene und veraltete Datei, fehlender Teil, Ausfall jeder einzelnen Datei, Zeitgrenze.
- **Format:** Jede Form mit jedem Anbauteil und Licht ergibt für jede belegte Gruppe eine Geometrie. Jedes Mesh mit `vertexColors` hat `color`. Beides mit und ohne Modelle.
- **Abdeckung:** Jede Form aus `spec.mjs` hat `full` und `lod`, nach 8b-2 ohne Ausnahme.
- **Maße:** Unterbau, Dachhöhe und Radpositionen auf 5 cm genau.
- **Grenzen:** Dreiecke je Modell, je Haus und je Block, Dateigrößen, Geometriespeicher.
- **Draws:** `countCarDraws` wie heute; Zahl der Stadt-Meshes mit und ohne Modelle gleich; Personen genau 1. Keine Testgrenze steigt um mehr als 1.
- **Simulation:** Golden-Run mit und ohne Modelle, mit und ohne Personen, immer gegen dieselben Werte.
- **Personen:** Keine Person überlappt je ein Auto, geprüft mit einer 60-s-Fahrt über Gehwege. Niemand läuft durch Gebäude oder taucht im Bild auf, auch bei Höchsttempo und breitem Handybild; auf die Fahrbahn nur auf der Flucht. Voraus sind immer Leute zu sehen. Splats der Autos werden nie verdrängt. Keine Allokation. Neustart räumt auf.
- **Gebäude:** Kein Teil ragt in Fahrbahn, Einfahrt oder Nachbarhaus. Ein Container behält mit Schattierung seine Farbe, das hellste Neon seinen Wert. Kein massives Dachteil reicht in den Bereich der Kamera.
- **Manifest** passt zu Skripten und Maßliste.

**Mit Blender, lokal vor jedem Commit (`npm run art:check`):** bytegleiche Dateien, keine Löcher von oben, keine umgedrehten Flächen, Kontrollbilder für jedes geänderte Modell. Die Bilder werden angesehen; eine Zahl ersetzt das nicht.

**Im Browser:** drei Stufen, klare Nacht und Regen, Verfolgung mit Heat 5, alle fünf Bezirke, Garage mit allen Autos, Stufenwechsel im Spiel, `?models=0`, Konsole ohne Fehler.

## 12. Abnahme

- [ ] Alle 29 Formen, alle Anbau- und Upgrade-Teile, alle Objekte aus Abschnitt 9 kommen aus Blender.
- [ ] Personen in allen Bezirken, bei Regen mit Schirmen, kein Kontakt mit Autos.
- [ ] Jedes der 470 Gebäude hat eine Dachlandschaft; Neon Core, Old Town, Foundry und Docks sind aus der Spielkamera am Baustil zu erkennen.
- [ ] Alle Grenzen aus Abschnitt 5 gemessen und eingehalten, Abweichungen benannt.
- [ ] `stateHash` unverändert.
- [ ] Spiel läuft mit gelöschten Modelldateien.
- [ ] Bildpaare mit festem Seed: Polizei, Verkehr und eigenes Auto in drei Bezirken auf Hoch und Mobil mindestens so gut zu erkennen wie vorher.
- [ ] `npm run art:check` grün, Anleitung einmal durchgespielt.

**Nur auf deiner Hardware prüfbar:** echte Bildrate auf iGPU und Handy und der Eindruck in Bewegung.

## 13. Risiken

| Risiko | Gegenmaßnahme |
|---|---|
| Skriptmodelle wirken steif | Bilder nach jeder Teilphase, einzelne Modelle von Hand über `overrides/` |
| Personen lenken vom Fahren ab | dunkler als Autos, kein Leuchten, Zahl als eine Konstante |
| Personen am Straßenrand sehen aus wie Ziele | sie weichen früh aus, bringen nie Punkte oder Strafe |
| Gebäudeteile verdecken das Auto | Ausblenden erfasst den Überstand, Fahrt durch enge Gassen als Test |
| Erster Start zu lang | Grenze 1400 KB, Zeitgrenze mit Rückfall |
| Schattierung macht die Nacht zu dunkel | Stärke als eine Zahl, Bildpaare gegen Phase 8 |
| Mehr Dreiecke bremsen iGPU oder Handy | feste Grenzen je Stufe, Mobil zeichnet weniger |
| Neue Blender-Version | Version im Manifest, Wechsel als eigener Commit |

**Zurück:** Jede Teilphase ist ein Commit, eine Konstante schaltet alle Modelle ab, eine zweite die Personen.

## 14. Nicht enthalten

- Texturen und Normal-Maps aus Blender. Lohnt erst mit einer näheren Kamera, etwa im Fotomodus (Phase 11).
- Verformbares Blech, Fahrer im Auto, begehbare Gebäude.
- Mechaniker in der Garage, gerendertes Titelbild und Vorschaubild für geteilte Links. Schnell gemacht, sobald die Modelle stehen.
