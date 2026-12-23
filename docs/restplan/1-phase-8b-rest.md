# Restplan Phase 8b: Personen, Straßenobjekte, Gebäude, Abschluss

Arbeitspakete für 8b-3 bis 8b-6. Maße, Technik, Budgets und Tests stehen im [8b-Plan](../2026-12-22-phase-8b-blender.md); „Abschnitt“ meint immer dieses Dokument. Der Plan entstand vor 8b-1, deshalb Zeilenangaben und Annahmen am heutigen Code prüfen.

## Was schon da ist

| Baustein | Ort |
|---|---|
| Werkzeug, Maßliste, Manifest mit Prüfsummen | `tools/blender/build.mjs`, `spec.mjs`, `manifest.json` |
| Netz-Helfer, Schattierung, GLB-Schreiber, Prüfungen, Kontrollbilder | `tools/blender/lib/` |
| Baukasten für Fahrzeuge, 29 Formen, Anbauteile | `tools/blender/cars/`, `parts.py`, `attach.py` |
| Laden und Lesen, 6-s-Grenze, Rückfall | `src/render/models.js` (`MODEL_FILES`, `MODELS_ENABLED`) |
| Fertige Dateien | `src/assets/models/cars.glb` (gzip 590 KB), `traffic.glb` (gzip 485 KB) |
| `ao` in `mergePieces()` | `src/world/cityMesh.js` |
| Bench-Szene `oldtown` | `src/core/bench.js` |

**Restplatz im Download:** Von 1400 KB (gzip) sind 1076 KB belegt. Personen, Straßenobjekte und Gebäude müssen zusammen in rund 320 KB passen, je Datei höchstens 650 KB. `cars.glb` ist dabei fast voll. Reicht das nicht, zuerst Autos sparen (Fernstufen, Anbauteile je Karosserie) oder den User fragen.

## 8b-3: Personen auf den Gehwegen

Grundlage: Abschnitt 7, Zeilen „Personen“ in Abschnitt 5, Tests in Abschnitt 11. Vorlage: `werkzeuge/prototyp-personen-altstadt.py` mit Laufzyklus, Mantel, Tasche und Schirm. Start:

```powershell
& "C:\Program Files\Blender Foundation\Blender 4.5\blender.exe" --background --factory-startup --python docs/restplan/werkzeuge/prototyp-personen-altstadt.py -- tools/blender/out
```

**Schwächen des Prototyps:** Kniescheiben und Füße knicken unnatürlich, Hände fehlen, die Kniegelenke zeigen einen harten Farbwechsel, die Gesichter sind leer. Aus 24 m Höhe zählt vor allem die Silhouette: Kopf, Schultern, Schirm, Mantel, Schrittbewegung.

1. **Daten und Wege** (`src/world/`, rein, ohne three.js)
   - Funktion für die 8 besonderen Gebäude und ihre Türpunkte. `spec.mjs`, Personen und später `buildings.js` lesen dieselbe Funktion. Immer die Stadt mit Treffpunkten nehmen: `getCity(CITY_SEED, POIS)`, 470 Gebäude.
   - Gehlinien: Runden auf den Gehwegen (1,45 m vom Bordstein), Parkwege in Hillside, feste Runden auf den beiden Plätzen im Neon Core. Mast mit sichtbarem Radius meiden, nicht mit dem Kollisionskreis.
   - Tests: Mindestlänge je Bezirk, kein Weg durch Gebäude, mindestens 0,45 m plus Personenradius Abstand zur Fassade.
2. **Figur und Bewegungen** (`tools/blender/people.py`, `rig.py`)
   - 12 starre Knochen, Kleidungsteile als Bitfeld, alle Bewegungen aus der Tabelle in Abschnitt 7, Export der Knochenlagen. Ziel 700, Grenze 900 Dreiecke mit allen Teilen.
   - Eigene Datei `people.glb`, in `MODEL_FILES`, Manifest, Leser und Rückfall eintragen. Fehlt sie, gibt es keine Personen.
   - Kontrollbilder: jede Bewegung als Bildfolge, jede Bezirkskleidung, nah und aus der Spielkamera.
3. **Zeichnen** (`src/render/crowd.js`)
   - Ein `InstancedMesh`, `onBeforeCompile` auf Standard (Hoch, Niedrig) und Lambert (Mobil), eigenes Tiefenmaterial mit demselben Knochen- und Kleidungscode, `frustumCulled = false`, Shader-Vorbereitung.
   - Schatten auf Hoch, sonst dunkle Splats. `SPLAT_CAPACITY.multiply` in `src/render/splats.js` von 48 auf 160, Autos zuerst.
   - Aufbau vollständig in `withPrivateRandom`.
4. **Verhalten** (`src/game/crowd.js`)
   - `crowd.update(dt, bodies, camera, weather, heat)` bekommt alles als Argument und schreibt nie in `state`. Damit kann das Replay aus Phase 11 sie später steuern.
   - Auftauchen im Ring außerhalb des Bildes bis etwa 100 m, bevorzugt in Fahrtrichtung. Erste Füllung sofort, auch im Bild.
   - Gehen, Stehen, Regen mit Schirmen, Flucht, Sprung zur Seite, leere Straßen bei Heat 4 und 5.
   - Harte Regel: Nie überlappt eine Person das gezeichnete Rechteck eines Fahrzeugs plus 0,4 m. Fehlt der Platz, verschwindet sie im selben Bild.
5. **Polizisten an Sperren:** zwei je Sperre an den Enden, in eigenen Plätzen des Meshes, ohne Wirkung auf die Sperre.
6. **Anbindung:** Bildschleife nach `syncVisuals()`, Bodenschatten vor `splats.end()`, Bench-Weg `simulate()`, Neustart, Kamerasprung, Menü, Garage, Pause, Stufenwechsel, „Weniger Bewegung“. Eine Konstante schaltet alle Personen ab.

**Fertig, wenn:** genau 1 Draw Call mehr (auf Hoch dazu 1 im Schattenpass), höchstens 0,4 ms bei 90 Personen, keine Allokation, 60-s-Fahrt über Gehwege ohne eine Überlappung, bei Höchsttempo sind voraus immer Leute zu sehen und niemand taucht im Bild auf, `GOLDEN_HASHES` unverändert.

Commit: `feat(08b-3): Personen auf den Gehwegen`

## 8b-4: Straßenobjekte und Hubschrauber

Grundlage: Abschnitt 9 und Regel 6 unter „Ein Geometrieformat für alles“ in Abschnitt 4.

1. **Format:** Materialien von `propKinds.js`, Sperren, Nagelband, Aufsammlern, Hubschrauber und Ereignissen bekommen `vertexColors`, die Geometrien `color` mit der Schattierung, im Rückfall Weiß. Lampenbirne, Schildfläche und Blaulicht ausnehmen. Material, das auch die Stadt benutzt, klonen. Test: Jedes Mesh mit `vertexColors` hat `color`, mit und ohne Modelle.
2. **Modelle:** alle Teile der Liste in Abschnitt 9. Ursprung, Einheitslänge, Farbaufteilung und Zahl der Meshes bleiben, die Ausdehnung in jeder Richtung innerhalb von 10 %. Höchstens 2 Baumkronen.
3. **Zerstören und Wiederherstellen** für jedes brechende Objekt, dazu Trümmer aus `destruction.js`.
4. **Hubschrauber** mit Rotor, Suchscheinwerfer und Lichtern. Er entsteht im Spielstrom: heutigen Bau unverändert laufen lassen, danach ersetzen.
5. **Prüfung im Spiel:** alle Bezirke, Sperre und Nagelband auf Abstand erkennbar, Heat 5 mit Hubschrauber.

**Fertig, wenn:** Draw Calls gleich, Zufallsfolge gleich, Neustart stellt alles her, Lesbarkeit von Sperre, Nagelband und Aufsammlern mindestens wie vorher.

Commit: `feat(08b-4): Straßenobjekte und Hubschrauber aus Blender`

## 8b-5: Dächer, Läden und Wahrzeichen

Grundlage: Abschnitt 8 mit allen 7 Regeln. Die zweite Hälfte des Prototyps zeigt ein Altstadt-Haus mit Wassertank, Klimageräten, Treppenhaus, Wäscheleine, Markisen und Feuertreppe.

1. **Zahlenformate:** `mergePieces()` mit Normalen in 8 Bit, Farbe in 16 Bit, **Neon weiter als `Float32`** (Werte über 1), kein `uv` in `flat` und `solid`, entbehrliche Teile ans Ende des Index für `setDrawRange` auf Mobil. `occlusion.js` bekommt einen eigenen Rand fürs Bild; `world.buildings` bleibt unverändert.
2. **Ein Bezirk zuerst (Old Town),** dann Speicher messen: Grenze 24 MB, heute 12 MB. Dichtester Block: 31 Häuser, höchstens 10 000 Dreiecke, davon 3500 auf Mobil.
3. **Dachlandschaft für alle 470 Gebäude.** Massive Teile enden bei `max(h + 1, 20 m)` und nie mehr als 6 m über dem Dach, denn die Kamera steht auf 24 m. Die Dachmitte bleibt frei, wo eine Antenne steht.
4. **Fassaden und Erdgeschosse** nach der Bezirkstabelle, mindestens 3 Varianten je Teil. Fenster und Neonschilder erst nach allen Zufallszügen filtern.
5. **8 besondere Gebäude und 5 Wahrzeichen** aus der Auswahlfunktion von 8b-3.
6. **Platzierung prüfen:** Fahrbahn, Gehlinie unter 2,2 m, Einfahrten, Nachbarhäuser, Fenster, Ausblenden vor dem Auto in engen Gassen.

Eigene Datei `city.glb`, einzutragen wie `people.glb`.

**Fertig, wenn:** Neon Core, Old Town, Foundry und Docks aus der Spielkamera am Stil zu erkennen sind, die Zahl der Stadt-Meshes gleich bleibt, kein Teil in Fahrbahn oder Kamera ragt und das Auto nie verdeckt wird.

Commit: `feat(08b-5): Dachlandschaft, Läden und Wahrzeichen aus Blender`

## 8b-6: Messen und Anleitung

1. Bench Menü, Core, Docks und Old Town auf drei Stufen, mit und ohne Modelle, gegen Phase 8. Vergleichswerte: `perf-baseline.md`, Tabelle „8b-1, ein Geometrieformat“, mit leerem Browser-Speicher gemessen.
2. **Aus 8b-2 nachzuholen:** Nach den letzten Modellkorrekturen wurde nicht neu gemessen. Die Ladezeit bei Fast 4G fehlt ganz (Grenze: 1,5 s mehr als mit `?models=0`).
3. Zahl der Geometrien nach 10 Neustarts und 20 Autowechseln, Lesezeit, Geometriespeicher, Schatten-Dreiecke.
4. Bildpaare mit festem Seed: Polizei, Verkehr und eigenes Auto in drei Bezirken auf Hoch und Mobil mindestens so gut zu erkennen wie mit `?models=0`.
5. `architecture.md`, `perf-baseline.md`, README und neu `docs/blender.md`: Modell ändern, neues anlegen, eigenes `.blend` über `tools/blender/overrides/` einbinden. Die Anleitung einmal selbst durchspielen.
6. Abnahmeliste in Abschnitt 12 abhaken, Abweichungen benennen.

Commit: `docs(08b-6): Messwerte und Anleitung für die Blender-Modelle`. Danach Bericht und **Pause**.

## Offene Schwächen aus 8b-1 und 8b-2

Nichts davon verhindert das Spielen. Passend zu 8b-4 oder vor 8b-6 erledigen:

| Punkt | Ort | Vorschlag |
|---|---|---|
| Comet, Bulldog, Barge, Mule, Scarab und Forge haben dieselben großen, flachen Scheinwerfer | `tools/blender/cars/kit.py`, `common.py` | eigene Lampenform je Auto, kleiner und tiefer eingesetzt |
| Dunkle Polizei hebt sich nachts kaum vom Asphalt ab, vor allem auf Mobil | Lack in `src/data/vehicles.js` | helleres Dach oder Weiß an den Flanken, Helligkeit gegen `?models=0` messen |
| Transporter, Nachrichtenwagen und Eiswagen teilen einen Kastenaufbau | `tools/blender/cars/van.py` | Aufbau und Front je Typ ändern |
| Viele dunkle Dächer: Limousine, Taxi und Schrägheck unterscheiden sich nur durch Länge und Schild | `tools/blender/cars/` | Dach in Wagenfarbe |
| Motorradfahrer aus harten Blöcken | `tools/blender/cars/bike.py` | mit der Figur aus 8b-3 ersetzen, Draw Calls gleich halten |
| Ladung des Muldenkippers wirkt wie ein glatter Haufen | `tools/blender/cars/dump_truck.py` | kantigere Brocken |
| Wraith von vorn sehr dunkel | `tools/blender/cars/wraith.py` | breitere Lichtkante |
| Modellräder sitzen 8 cm weiter innen als in der Physik (Plan: 5 cm) | `MODEL_WHEEL_INSET` in `src/data/vehicles.js` | bewusst so, sonst stehen die Räder neben dem Blech |
| Tempolinien am Bildrand sehr dominant (seit Phase 7) | Effekte | mit dem User klären |

Fast alle Autos liegen knapp unter ihrer Dreiecksgrenze (Spielerauto 5500, NPC 3000 nah und 650 fern). Neue Details gehen nur, wenn anderswo etwas wegfällt.
