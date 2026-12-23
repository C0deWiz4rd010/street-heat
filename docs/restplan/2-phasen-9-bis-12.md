# Restplan Phase 9 bis 12: Audio, Modi, Abschluss

**Kein Go.** Jede Phase braucht eine eigene Freigabe des Users. Der Text stammt aus dem [Gesamtplan v3](../2026-12-04-neon-nights-v3.md), ergänzt um den heutigen Stand. Die Kürzel in Klammern (zum Beispiel AUD-2) sind Befunde im [Audit](../audit-2026-12-04.md) mit Beleg und Vorschlag. Zeilenangaben dort sind veraltet.

Reihenfolge: 9, 10, 11, 12. Phase 9 verändert weder Stadt noch Bild. Phase 11 setzt die Personen aus 8b-3 voraus, wenn das Replay sie zeigen soll.

## Phase 9: Audio

**Ausgangslage:** `src/audio.js` (720 Zeilen, `createAudioDirector`), `src/engineTones.js`, `src/siren.js`, `src/music.js`, `src/audio/params.js` (`setParam` schreibt nur bei echter Änderung). `src/engineSim.js` gibt es noch nicht. Test-Kontext: `scripts/lib/audioMock.mjs`. Commit: `feat(09): …`

**Vorschlag für die Teile:** 1. Motor und Reifen, 2. Sirenen und Mix, 3. Musik, 4. Ereignisse und Stinger, 5. Polizeifunk und Atmo.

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

## Phase 10: Modi I (über das Modus-Interface)

**Ausgangslage:** Die Schnittstelle steht in `src/core/modes.js` (`createModeHost`). `medals` und `districtUnlocks` sind im Spielstand v5 schon angelegt. Ghost und Bestenliste bekommen eigene Keys. Die Phase ist groß; je Modus ein Teil, Commit `feat(10): …`.

1. **Drift Gauntlet** in der Foundry: Zonen, Linienbewertung, Medaillen in `profile.medals`.
2. **Time Trial mit Ghost:** `Float32Array` mit x, z und rot bei 20 Hz unter einem eigenen Key, Ghost als 1 Mesh.
3. **Daily Run:** Datum als Seed, lokale Bestenliste unter eigenem Key.
4. **Bomb Run:** Tempo-Untergrenze, Nitro-Pickups.
5. **Paint the City:** Render-Target am Boden mit 1024² auf High und 512² sonst, Aktualisierung mit 20 Hz, KI-Crews.

- **Tests:** Ghost deterministisch, Daily-Seed stabil, Bomb-Schwelle, Prozentzählung beim Einfärben. Die Save-v5-Felder bleiben kompatibel, es gibt keine neue Formatversion.
- **Abnahme:** Jeder Modus ist headless startbar und beendbar, Bench im Budget.

## Phase 11: Modi II und Showcase

**Ausgangslage:** Das Replay kann die Personen aus 8b-3 steuern, weil `crowd.update()` alle Positionen als Argument bekommt. Der Fotomodus zeigt die Modelle näher als bisher; erst dafür lohnen sich Texturen aus Blender. Commit `feat(11): …`.

6. **Cop Mode:** KI-Raser, gleiche Rollen-Logik umgekehrt.
7. **Replay und Kill-Cam:** 20-s-SoA-Ringpuffer, automatisch bei Bust oder Wrecked.
8. **Clip-Export:** `captureStream` plus `MediaRecorder` mit Feature-Erkennung, Web Share.
9. **Fotomodus:** freie Kamera, Filter, PNG. Tiefenunschärfe nur auf High.
10. **Mobile-APIs:** Gyro mit Erlaubnis, Vibration, Fullscreen, Wake Lock.

- **Tests:** Speicher des Replay-Puffers konstant über 10 min, Endbedingungen im Cop Mode.
- **Abnahme:** Replay läuft im Pane, `MediaRecorder` wird sauber übersprungen, wenn er fehlt.

## Phase 12: Meta, Balancing, Abschluss

**Offene Frage an den User:** Kurier, Getaway, Konvoi-Überfall und Auto auf Bestellung zahlen denselben Grundlohn, obwohl sie unterschiedlich schwer sind (`src/data/jobs.js`). Werkzeug für die Rechnung: `scripts/economyTable.mjs`. Commit `feat(12): …`.

**Aus früheren Phasen offen:** drei als offen markierte Tests (Draw Calls auf Mobil in `core` über dem Planwert 110, zwei Allokationsziele).

- **Progression:**
  - Ruf pro Bezirk schaltet Jobs, Verstecke und Autos frei. Car Mastery über `upgrades[carId]`, Medaillen schalten Looks frei.
  - Fuhrpark-Ziel gleich `CAR_MODELS.length`, Belohnung etwa 3000. (BUG-ACH-GARAGE, DATA-ACH)
- **Economy-Simulation** gegen die Preise.
- **Doku:** README, `architecture.md`, `perf-baseline.md` mit Endwerten.
- **Tests:** Achievement-Ziele passen zu den Daten, Runs pro Auto im Zielbereich, v5-Roundtrip mit Mastery und Medaillen.
- **Abnahme:** Abschlussbericht laut Prüfung.

## Prüfung nach Phase 12

- **Bot-Läufe:** Ein headless Bot spielt 3 Nächte mit Seed 1337 und endet je einmal mit Bust, Wrecked und Morgengrauen. Geprüft werden Cash-Bilanz, Save-v5-Roundtrip, keine Fehler und die Allokationsrate.
- **Bench-Matrix:** 3 Szenen × 3 Tiers, Baseline (Phase 0 bzw. 3 bzw. 4b) gegen Endwerte bei Calls und Dreiecken. Die ms-Proxies sind informativ.
- **Viewports und Eingabewege:** 4 Viewport-Größen ohne Überlappungen. Pause, Retry, Garage, Abgabe und Jobwahl über Tastatur, Pad-Stub und Touch-Events.
- **Ehrlicher Bericht:**
  - Klar getrennt: Was gemessen ist (Calls, Dreiecke, DOM-Zähler, Automationszähler, Allokationsrate, Tests) und was nur auf deiner Hardware prüfbar ist (echte FPS auf iGPU und Handy, Fahrgefühl, Klang).
  - Eine Anleitung für `?bench=core&mode=flight&tier=…` auf deinem Gerät mit Zielwerten.
  - Die Folgeideen aus „Nicht enthalten“.

## Folgeideen, nicht eingeplant

- **Splitscreen Cops & Robbers:** nur Desktop-High, zwei Kameras per `setScissor`.
- **Eigene OFL-Schriften:** nur mit deiner Freigabe für Datei, Quelle und Lizenz. Bis dahin der System-Font-Stack.
- **Hochstraßenring, Rampen, Sprünge, Tunnel als zweite Ebene:** Das bräuchte y-Physik und Kollision, Graph und Sichtlinie mit Ebenen.
- **Hauptmenü als eigene 3D-Dachszene mit Set-Dressing:** Umgesetzt ist nur die Dachkamera-Pose.
- **Aus Phase 8b:** Mechaniker in der Garage, gerendertes Titelbild, Vorschaubild für geteilte Links.
