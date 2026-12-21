> Stand: 27.11.2026, Plan erstellt, Umsetzung noch nicht gestartet.

# Street Heat 2.0 „Neon Nights“: Umbau-Plan

## Kontext

Street Heat hat viele Systeme, aber keinen Kern. Die Analyse (Code, drei Tiefen-Reviews, eigener Browser-Check) zeigt die Ursachen:

- **Das Auto rutscht nie.** `src/systems/player.js:82-115` dreht die Geschwindigkeit komplett mit dem Auto mit. Der Schräglaufwinkel ist immer 0°, „Drift“ ist nur eine engere Kurve mit Rauch. Grip-Werte wirken verkehrt herum (`config.js:115-119`). Space+W ist ein Exploit.
- **Die Welt bremst Bewegung aus.** Die Karte misst nur 128 × 128 m (in ~7 s durchquert), die Korridore sind 7 m breit. Hitboxen sind 0,8 m größer als die Gebäude (`world.js:519,586`). Wandschaden richtet sich nach der Gesamtgeschwindigkeit, jedes Prop kostet 50 % Tempo. Die Kamera dreht bei jedem Stoß mit, und Türme bis 24 m verdecken die Straße.
- **Ein Run hat kein Ziel.** Missionen laufen endlos, Scheitern bleibt folgenlos, die Garage heilt unbegrenzt, das Safehouse senkt die Heat gratis. Heat kommt von Vorgaben statt vom Verhalten des Spielers.
- **Systeme ohne Priorität.** Etwa 77 `setStatus`-Meldungen teilen sich eine Zeile. Das HUD zeigt über 25 Datenpunkte in drei Glas-Panels und deckt rund 40 % des Bildes ab. Rennen, Mission und Event laufen gleichzeitig.
- **Unschön aus technischen Gründen.** Kein Antialiasing (der Composer hat kein MSAA). Wasser, Parkwege und Laternenkegel liegen *unter* der Blockoberfläche. Die Nacht hat kaum wirksame Lichter (seit r155 gelten physikalische Einheiten), die Env-Map ist ein Studio statt der Stadt. Dächer sind grau, obwohl die Kamera fast nur Dächer sieht. Es gibt keine eigene Schrift und keine Animationen. Die Musik wiederholt sich alle ~9 s.

**Ziel:** Ein Spiel mit klarem Kern, das sich gut anfühlt, umwerfend aussieht und viele Spielarten bietet. Rahmen laut deinen Antworten:
- Neuer Kern, die guten Teile bleiben.
- Neon-Noir als Dauer-Nacht.
- Three.js und Browser-APIs, weiter rein statisch auf GitHub Pages.
- Phasen mit Stopp: nach jeder Phase `npm test`, `npm run build`, Browser-Check, Commit auf `develop` (kein Push, denn ein Push auf `develop` deployt), dann Freigabe durch dich.
- Der Spielstand wird zurückgesetzt (neuer Key, Format v5).

## Spielidee (der neue Kern)

**Eine Nacht = ein Run (6–10 min) mit Einsatz.** Über ein Handy-Menü nimmst du Jobs an. Beute und Cash sind **unsicher, bis du sie in einem Versteck sicherst** („sichern oder weiterpushen?“). Ein Run kann auf drei Arten enden:
- **Busted:** Die Polizei kesselt dich ein und du bist zu langsam. Dann füllt sich die Bust-Leiste und alles Unsichere ist weg.
- **Wrecked:** Das Auto ist zerstört.
- **Morgengrauen:** Ende mit Bonus.

So hat jede Entscheidung Gewicht.

**Flow-Schleife nach dem Burnout-Prinzip:** Fahrstil füllt Nitro, Nitro ermöglicht mehr Stil. Stil sind Drift, Beinahe-Treffer bei Verkehr und Polizei, Windschatten, Sprünge über Rampen und Kettenreaktionen mit zerstörbaren Props. Nitro regeneriert nicht mehr von allein.

**Heat entsteht durch Verhalten.** Rammen, Rasen vor Streifen, Provozieren, Jobs. **Flucht ist lesbar:** Ist die Sichtlinie gebrochen, öffnet sich ein Suchradius auf der Minimap. Sichtkegel der Cops, Verstecke (Tiefgaragen, Gassen, unter Brücken) und Heli-Spotlight sind deutlich zu sehen.

---

## Phasen

### Phase 1: Fahrgefühl und Kamera (zuerst, weil hier der meiste Spaß entsteht)
- `src/physics/vehicle.js` bekommt ein neues Modell:
  - Geschwindigkeitsvektor getrennt von der Ausrichtung, vereinfachtes Einspurmodell.
  - Seitenkraft aus Schräglauf mit Sättigung, Grip an Vorder- und Hinterachse.
  - Handbremse senkt den Hintergrip, Gegenlenken hält den Drift, Lastwechsel beim Bremsen.
  - Drift ergibt sich aus dem Schräglaufwinkel und ist kein eigener Zustand mehr.
  - Grip-Semantik und Upgrades werden korrigiert.
- Kollisionen werden neu gebaut:
  - Hitbox entspricht der sichtbaren Geometrie, Gleiten an Wänden.
  - Schaden und Tempoverlust nur aus der Normalkomponente, Treffer-Cooldown.
  - Die vier doppelten Kollisionsauflösungen werden zu einer `resolveBodies`-Funktion zusammengelegt.
  - Leichte Props werden umgefahren statt zu bremsen.
- Neue Kamera in `src/systems/camera.js`:
  - Standard ist feste Nordausrichtung mit 55–65° Neigung, Look-Ahead entlang der Geschwindigkeit, weicher Zoom nach Tempo und Heat.
  - Gebäude zwischen Kamera und Auto werden per Dither-Fade ausgeblendet.
  - Der bisherige Verfolgermodus bleibt als Option.
- Tests in `scripts/logic-smoke.mjs`:
  - Schräglauf im Drift > 10°.
  - Gegenlenken stabilisiert.
  - Wandgleiten verliert < 15 % Tempo bei flachem Winkel.
  - Kein Space+W-Exploit.

### Phase 2: Neue Stadt
- Neuer Generator `src/world/cityGen.js` (rein, mit Seed, testbar):
  - Fläche ~640 × 640 m.
  - Straßen in drei Klassen: Boulevards 16 m, Avenues 10 m, Gassen 5 m.
  - Diagonale Hauptachse, Hochstraßen-Ring mit Auf- und Abfahrten, Rampen und Sprünge, Tunnel bzw. Tiefgarage als Versteck.
  - Straßennamen pro Seed, später für den Polizeifunk.
- Fünf Bezirke mit eigener Silhouette und Farbe:
  - **Neon Core:** Türme, Hologramme, Pink/Cyan.
  - **Docks:** Wasser, Kräne, Container-Labyrinth, Orange/Teal.
  - **Foundry:** Drift-Yard, Hallen, Dampf, Amber.
  - **Old Town:** enge Gassen, Laternen, Rot/Gold.
  - **Hillside Park:** Serpentinen, Grün/Violett.
- Darstellung:
  - Geometrie wird pro Chunk gemergt, ein Material mit Instanz-Attributen und Frustum-Culling pro Chunk.
  - Ziel: unter 300 Draw Calls.
  - Alle Bodenschichten bekommen korrekte Höhen (behebt die verdeckten Details).
- `src/ai/police.js` (A\*, Sichtlinie) wird auf den neuen Straßengraphen umgestellt. Verkehr fährt Spuren auf dem Graphen statt auf Achsen.
- `world.js` (1568 Zeilen) wird ersetzt durch `src/world/` mit `cityGen`, `cityMesh`, `props`, `collision` und `grid`. Das Sink/Flush-Instancing-Muster und das Kollisionsgitter werden übernommen.

### Phase 3: Neon-Noir-Look
- **Pipeline** (`render.js`):
  - MSAA-Composer-Target oder SMAA.
  - Neu abgestimmter Bloom, LUT-Grading, Filmkorn, Lens-Dirt auf Bloom.
  - Leichte radiale Bewegungsunschärfe bei Nitro.
- **Nasse Straßen:**
  - Planare Low-Res-Spiegelung nur der Emissive- und Licht-Ebene (Layer).
  - Wird im Straßen-Shader über Normal-Map und Pfützenmaske verzerrt.
  - Ergebnis: Neon und Blaulicht spiegeln sich auf dem Asphalt.
- **Licht-Splats statt echter Lichter:**
  - Instanzierte additive Boden-Decals für Laternen, Scheinwerferkegel, Blaulicht-Flackern (rot/blau auf nassem Boden), Schaufenster und Hologramme.
  - Wenige echte Lichter.
  - Env-Map aus der eigenen Neon-Szene (`PMREMGenerator.fromScene` einer kleinen Neon-Box).
- **Gebäude-Shader:**
  - Prozedurale Fenster über die Weltposition, zufällig beleuchtet, mit Flackern.
  - **Dächer mit Inhalt:** Klimaanlagen, Wassertürme, Helipads, Neon-Dachschilder, leuchtende Kantenleisten.
  - Hologramm-Billboards als Shader (Scanlines, Glitch).
  - Dampf aus Gullys, Regen mit Spritzern und Ringen in Pfützen.
- **Fahrzeuge** (`vehicles.js`):
  - Neue Draufsicht-Silhouetten (Kontur von oben extrudiert, angeschrägt) statt Seitenprofil.
  - Leuchtstreifen und **Lichtspuren** (Ribbon von den Rücklichtern bei hohem Tempo).
  - Das Look- und Lacksystem (`data/looks.js`) bleibt.
- Effekte:
  - Rauch als ein instanziertes Billboard-Mesh statt 64 Sprites, ohne Garbage pro Frame.
  - Skidmarks für alle Autos.

### Phase 4: Der Run-Loop „Eine Nacht“
- Neue Run-Struktur `src/game/run.js` (rein): Phasen der Nacht, unsicheres und gesichertes Geld, Verstecke, Ende durch Busted, Wrecked oder Morgengrauen.
- Bust-Mechanik: Leiste füllt sich, wenn ≥2 Cops nah sind und das Tempo unter 4 m/s liegt.
- Stil-System in `scoring.js`:
  - Drift, Beinahe-Treffer, Windschatten, Sprung, Kette.
  - Multiplikator, Nitro-Gewinn aus Stil.
  - Ein Popup-Stapel statt eines einzigen Platzes.
- Heat und Flucht:
  - Heat entsteht durch Verhalten.
  - Suchradius und Sichtkegel sind sichtbar.
  - Verstecke kühlen nur ab, wenn man nicht gesehen wird.
  - Polizei kann einkesseln.
  - Rollen bleiben, dazu Cop-Kollisionen untereinander.
- Jobs über das Handy (deklarativ in `data/jobs.js`, übernimmt das Muster von `resolveMission`):
  - Kurier, Getaway, Heist, Konvoi-Überfall, Autodiebstahl auf Bestellung.
  - Immer nur ein aktives Ziel, klar im 3D-Raum markiert (Leuchtsäule, Boden-Chevrons).
- **Wird gestrichen oder zusammengelegt:**
  - Garage-Heilung, Gratis-Safehouse-Heat, Hot-Drop per Vorbeifahren, Rennstart per Vorbeifahren.
  - Scanner-Zonen, „Letzte Chance“, parallele Events.
  - Die Statuszeile wird ersetzt durch einen Ereignis-Bus mit Prioritäten.
- **Architektur:**
  - `systems.js` (God-Closure) wird ersetzt durch:
    - `src/core/` mit Event-Bus, Seed-RNG, Spielzustandsmaschine und Modus-Interface (`enter`, `update`, `exit`, `hud`).
    - `src/game/` mit Entities und Systemen.
  - Simulation läuft deterministisch (Seed-RNG statt `Math.random`). Das ist die Grundlage für Replays und Ghosts.

### Phase 5: HUD und Menüs neu
- **Designsystem:**
  - Lokal gebündelte Schrift über `@fontsource` (z. B. „Chakra Petch“ für Zahlen, „Inter“ für Text).
  - Neon-Tokens, eckige Panels mit Leuchtkanten, Motion-Tokens.
- **Minimales HUD:**
  - Tacho mit Nitro unten rechts.
  - Heat und Bust-Leiste oben in der Mitte.
  - Stil-Multiplikator kurzlebig in der Mitte.
  - Minimap unten links mit **Randpfeilen** für Ziele.
  - Toast-Stapel.
  - Ziele nur noch im 3D-Raum statt als Fließtext.
- **Menüs:**
  - **Hauptmenü** als 3D-Szene: dein Auto auf einem Dach, Kamerafahrt über die Stadt.
  - **Garage** als Vollbild mit großer 3D-Vorschau, Werte-Vergleich und Upgrade-Vorschau.
  - **Ergebnisbildschirm** mit Zähl-Animationen, Fortschrittsbalken („noch $X bis …“) und Ruf-Zuwachs.
  - Übergänge zwischen allen Screens.
- **Onboarding** als spielbarer erster Job (Tasten dynamisch aus den Bindings, Pad und Touch).
- `ui.js` und `styles.css` werden in `src/ui/` (Komponenten pro Screen) und ein neues Stylesheet ohne Altlasten aufgeteilt.
- Bleibt erhalten: `menuNav.js`, Modal-Verwaltung mit Fokus-Falle und ARIA.

### Phase 6: Audio
- **Motor:** Zündimpulse plus Rauschen für Ansaugen und Auspuff, Unterschied zwischen Last und Schub, Turbo-Abblasen, Fehlzündungen beim Gaswegnehmen.
- **Reifen:** gefiltertes Rauschen statt Sinus, Untergrund-Rollgeräusche.
- **Atmosphäre:** Regen, Stadtrauschen, entfernte Sirenen.
- **Mix:** Hall per Convolver (Impulsantwort generiert), Ducking bei Events, mehrere Sirenenstimmen mit Raumklang (`PannerNode`).
- **Musik** (`music.js`):
  - Arrangement mit Abschnitten (Intro, Strophe, Drop, Break), Fills, Varianten pro Bezirk.
  - Ebenen wachsen mit der Heat, Stinger bei Bust und Flucht.
- **Polizeifunk mit der Web Speech API (`speechSynthesis`):**
  - Dispatcher-Ansagen mit echten Straßennamen aus dem Seed, etwa „Alle Einheiten, Verdächtiger flüchtet nordwärts über den Neon Boulevard“.
  - Gefiltert durch einen Funk-Bandpass.
  - Abschaltbar.
- Bleibt erhalten: Bus-Struktur, Limiter, `siren.js`, `engineTones.js` (erweitert).

### Phase 7: Modi und Minigames I (alle über das neue Modus-Interface)
1. **Drift Gauntlet:** Drift-Zonen im Foundry-Yard mit Linien-Bewertung und Medaillen.
2. **Time Trial mit Ghost:** Sprints über Checkpoints. Deine Bestzeit fährt als halbtransparenter Ghost mit (Aufzeichnung der Transformationen, `localStorage`).
3. **Daily Run:** Datum als Seed, alle bekommen dieselbe Nacht. Lokale Bestenliste.
4. **Bomb Run:** Die Ladung explodiert, wenn du unter X km/h fällst. Nitro-Pickups, Stadtverkehr.
5. **Paint the City:** Dein Drift-Trail färbt die Straßen in deiner Neonfarbe (Render-Target-Textur auf dem Boden). Wer den Bezirk zu X % einfärbt, gewinnt. KI-Crews färben dagegen. Visuell der stärkste Modus.

### Phase 8: Modi II und Showcase-Features
6. **Cop Mode (Rollentausch):** Du fährst den Interceptor und stoppst flüchtende KI-Raser per PIT, Spike-Strip und Funk-Unterstützung. Nutzt Polizei-KI und Pfadsuche umgekehrt.
7. **Replay und Kill-Cam:** Ringpuffer der letzten 20 s für alle Entities. Bei Busted oder Wrecked folgt eine automatische Kino-Wiederholung mit wechselnden Kameras und Zeitlupe.
8. **Clip-Export:** `canvas.captureStream()` und `MediaRecorder` speichern das Replay als WebM. Auf Mobilgeräten Teilen über die Web Share API.
9. **Fotomodus:** Pause, freie Kamera, Filter, Tiefenunschärfe, Export als PNG über `toBlob`.
10. **Gyro-Lenkung** auf Mobilgeräten (DeviceOrientation, mit Erlaubnis-Abfrage), Vibration API, Fullscreen API, Wake Lock während des Runs.

### Phase 9: Meta, Balancing, Abschluss
- **Progression:**
  - Ruf pro Bezirk schaltet Jobs, Verstecke und Bezirks-Autos frei.
  - **Car Mastery:** Upgrades pro Auto statt global.
  - Medaillen aus den Modi schalten Looks frei.
  - Neue Contracts und Achievements (behebt die toten Unlocks und das falsche „Fuhrpark“-Ziel).
- **Balancing:** Economy-Simulation als Test (`economy.js` bleibt das Werkzeug), Preise gegen Runs abgleichen.
- **CI:** `npm test` im Deploy-Workflow vor dem Build. Unbenutztes `@vitejs/plugin-basic-ssl` entfernen.
- **Doku:** README, `docs/architecture.md`, Roadmap.

### Phase 10 (optional, danach entscheiden): Lokales Splitscreen „Cops & Robbers“
- Zwei Gamepads, `renderer.setScissor` für zwei Kameras. Spieler 1 flieht, Spieler 2 ist die Polizei.

---

## Was übernommen wird (gute Teile)
- **Eingabe:** `input.js`, `bindings.js`, `gamepad.js`, `menuNav.js`, `settings.js` (Neubelegung, Pad-Navigation, Lenk-Rampe).
- **Polizei-KI:** `ai/police.js` (A\*, Sichtlinie), wird an den neuen Graphen angepasst.
- **Speichern:** `save.js` (Validierung und Migration als Muster, neuer Key mit v5).
- **Fahrzeuge:** `vehicles.js` und `vehicleParts.js` (Archetypen, Teile-Merge, Geometrie-Cache), `data/looks.js` (Finishes, Liveries), `garagePreview.js`.
- **Render:** Grundgerüst von `render.js` (Grade-Shader, Wetter-Interpolation) und `effects.js` (Funken als Points, Skid-Ringpuffer, `markShared`/`disposeObject`).
- **Audio:** `siren.js`, Bus und Limiter in `audio.js`, `engineTones.js`.
- **Logik und Tests:** `scoring.js`, `economy.js`, `progression.js` als reine Module. `scripts/logic-smoke.mjs` wird erweitert, nicht ersetzt.

## Prüfung pro Phase
- `npm test` mit neuen Logiktests pro Phase, etwa:
  - Phase 1: Schräglauf und Wandgleiten.
  - Phase 2: Generator-Determinismus, Erreichbarkeit aller Straßen, keine Props in Gebäuden.
  - Phase 4: Run-Ende-Bedingungen, Bust-Leiste.
  - Phase 7: Ghost-Aufzeichnung und Daily-Seed.
- `npm run build` ohne Fehler.
- Browser-Pane (`preview_start street-heat`, Ton stumm über `window.__street.audio.setMuted(true)`):
  - Screenshots von Fahrt, Nacht-Look, HUD und Menüs.
  - Steuerung per `runtime.update(1/60, fakeInput)`-Schleife.
  - Konsole ohne Fehler.
  - F3-Panel: Draw Calls unter dem Budget.
- **Ehrlicher Bericht:** Das Pane rendert in Software, deshalb gehen FPS-Messung und echtes Fahrgefühl nur auf deinem Rechner. Das benenne ich jedes Mal.
- Commit pro Phase auf `develop`, kein Push ohne deine Zustimmung (ein Push deployt).
