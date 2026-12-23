# Handoff: Street Heat weiterbauen

Stand 23.12.2026, Commit `1cf8e26` (8b-2) und dieser Ordner. Alles liegt auf `develop` und ist gepusht.

## Prompt für die neue Session

Diesen Block kopieren und als erste Nachricht einfügen:

```text
Lies docs/restplan/HANDOFF.md vollständig, danach docs/restplan/1-phase-8b-rest.md und
docs/2026-12-22-phase-8b-blender.md. Setze Street Heat mit Phase 8b-3 (Personen auf den
Gehwegen) fort, dann 8b-4, 8b-5 und 8b-6, ohne zwischen den Teilphasen anzuhalten. Nach
jeder Teilphase: Tests, Build, Modellprüfung, eigener Blick auf die Bilder und ins Spiel,
ein Commit auf develop, Push, Deploy prüfen, mir Bilder zeigen. Nach 8b-6 berichten und
Pause machen. Phase 9 bis 12 (docs/restplan/2-phasen-9-bis-12.md) erst nach meinem Go.
Prüfe zuerst den Punkt „Vor dem Start“ in HANDOFF.md.
```

Soll nur eine Teilphase laufen, im Block „dann 8b-4, 8b-5 und 8b-6“ streichen.

## Vor dem Start

1. **Festplatte prüfen.** Am 23.12.2026 meldete Windows beschädigte Dateistrukturen auf D: und E: (eine Festplatte, Seagate ST1000LM049). `src/music.js` war dabei zu Datenmüll geworden, ohne dass `git status` es zeigte; die Datei ist wiederhergestellt. Am selben Tag lief eine Datenrettung (Commit `23350ec`), die letzten Fehler stammen von 09:48 Uhr. Ob die Platte repariert ist, war am Nachmittag nicht belegt: Zuerst im Ereignisprotokoll nach neuen Ntfs-Einträgen (Ids 55, 98) sehen und den User fragen. Im Zweifel das Repo auf ein gesundes Laufwerk klonen und dort arbeiten. `chkdsk /f` nur nach einer Sicherung und nur, wenn der User es will.
2. **Repo prüfen:** `git status`, `git fsck`, dann `npm ci`, `npm test` und `npm run build`.
3. **Blender 4.5.10 LTS** muss installiert sein (`C:\Program Files\Blender Foundation\Blender 4.5\blender.exe`). `npm run art:check` baut alle Modelle neu und vergleicht sie Byte für Byte, Dauer rund 70 s.
4. **Vorschau:** Die Startkonfiguration `street-heat` steht in `.claude/launch.json` und liegt im Repo.

## Stand

| Phase | Stand |
|---|---|
| 0 bis 8 | fertig, online |
| 8b-1 Fundament und drei Pilotautos | fertig, online (`1238081`) |
| 8b-2 alle Fahrzeuge | fertig, online (`1cf8e26`) |
| 8b-3 Personen | **als Nächstes**, Go liegt vor |
| 8b-4 Straßenobjekte, 8b-5 Gebäude, 8b-6 Messen und Anleitung | offen, Go liegt vor |
| 9 Audio, 10 und 11 Modi, 12 Abschluss | offen, **kein Go** |

`npm test` am 23.12.2026: 508 Tests, 505 bestanden, 0 fehlgeschlagen, 3 als offen markiert (Draw Calls auf Mobil, zwei Allokationsziele).

## Dateien in diesem Ordner

| Datei | Inhalt |
|---|---|
| [1-phase-8b-rest.md](1-phase-8b-rest.md) | 8b-3 bis 8b-6 als Arbeitspakete, dazu offene Schwächen aus 8b-1 und 8b-2 |
| [2-phasen-9-bis-12.md](2-phasen-9-bis-12.md) | Audio, Spielmodi, Abschluss |
| [werkzeuge/phase-workflow.js](werkzeuge/phase-workflow.js) | Ablaufskript: Teile nacheinander bauen, drei Prüfer, Korrektur |
| [werkzeuge/testnamen.mjs](werkzeuge/testnamen.mjs) | vergleicht Testnamen mit einem Commit |
| [werkzeuge/prototyp-personen-altstadt.py](werkzeuge/prototyp-personen-altstadt.py) | Blender-Prototyp: gehende Personen und ein Altstadt-Haus mit Dachlandschaft |

Die Fachpläne bleiben gültig und werden hier nicht wiederholt:

- [Phase 8b](../2026-12-22-phase-8b-blender.md): Entscheidungen, Technik, Budgets, Tests, Abnahme
- [Gesamtplan v3](../2026-12-04-neon-nights-v3.md) und [Audit](../audit-2026-12-04.md) mit allen Befund-IDs
- [architecture.md](../architecture.md), [perf-baseline.md](../perf-baseline.md)

Steht im Gesamtplan „kein Push“, gilt das nicht mehr (siehe unten).

## Feste Regeln

- **Technik:** Vanilla JS, Three.js r170, Browser-APIs. Kein TypeScript, keine neuen npm-Pakete, statisches Hosting.
- **Sprache:** Texte im Spiel deutsch, Code-Kommentare englisch, Antworten an den User deutsch.
- **Git:** ein Commit je Teilphase auf `develop`, danach Push. Jeder Push geht über GitHub Pages sofort online; der User weiß das und will es so. `.claude/launch.json` und `.claude/settings.json` liegen seit der Datenrettung im Repo; persönliche Dateien wie `.claude/settings.local.json` nicht committen.
- **Subagents:** Sonnet 5.6, Effort medium (Vorgabe des Users).
- **Spielstand v5 und Einstellungen sind bei echten Spielern im Einsatz.** Keys und Daten nicht ändern, nur Felder mit Vorgabewert ergänzen. `SETTINGS_VERSION` bleibt 2.
- **`GOLDEN_HASHES` bleiben in 8b unverändert**, mit und ohne Modelle. three.js zieht für jede neue Geometrie Zufallszahlen aus dem Strom des Spiels, deshalb Abschnitt 4 „Zufallsfolge“ im 8b-Plan genau befolgen.
- **Draw Calls sind knapp, Dreiecke nicht.** Bestehende Grenzen in Tests nicht anheben.
- **Ehrlich berichten.** Bildrate, Fahrgefühl, Klang und echtes Touch kann nur der User auf seiner Hardware beurteilen.
- **Der Plan darf nicht von Subagents geändert werden.** Abweichungen melden sie, entschieden wird im Hauptgespräch.

## Ablauf je Teilphase

1. Auftrag aus [1-phase-8b-rest.md](1-phase-8b-rest.md) nehmen und in 4 bis 6 Teile schneiden.
2. `phase-workflow.js` mit dem Workflow-Werkzeug starten (`scriptPath`), sonst die Teile einzeln nacheinander an Subagents geben. Aufruf und Felder stehen im Kopf des Skripts. Ein Lauf dauerte bei 8b-2 rund vier Stunden. Währenddessen keine Projektdateien ändern und weder Blender noch Tests parallel starten.
3. **Danach selbst prüfen**, den Berichten nicht blind glauben:
   - `npm test` und `npm run build`
   - `node docs/restplan/werkzeuge/testnamen.mjs HEAD`: Es darf kein Test verschwinden.
   - `npm run art:check`
   - jedes Kontrollbild in `tools/blender/out/` ansehen (neu erzeugen mit `npm run art -- --sheet`)
   - Spiel in der Vorschau: Hoch und Mobil (844×390), klar und Regen, Verfolgung, Garage, `?models=0`, Konsole
4. Schwächen beheben, committen, pushen, Deploy abwarten (`gh run list --branch develop`), Bundle-Namen der Live-Seite mit `dist/assets/index-*.js` vergleichen.
5. Zwei bis fünf Bilder schicken, dann ohne Halt weiter.

## Vorschau bedienen

- Adresse `http://127.0.0.1:5173/street-heat/`. `localhost` kann ein anderes Projekt sein.
- Direkt nach dem Laden:

```js
while (!window.__street?.ready) await new Promise((r) => setTimeout(r, 100));
const s = window.__street;
await s.ready;
s.audio.setMuted(true);
s.runtime.disableSaving();
```

- Fahren ohne Bildschleife: `const f = s.fakeInput.create({ throttle: true }); for (let i = 0; i < 300; i++) s.runtime.update(1 / 60, f);`
- Run starten: Knopf „Run starten“ anklicken. Regen: `s.runtime.setWeather("rain", 1e4); s.state.weather.wetness = 1`.
- Verfolgung: `?scenario=boxin&seed=1337`. Die Szene startet von selbst; „Run starten“ dort **nicht** klicken, das setzt sie zurück. Mit `throttle: false` fahren.
- Weitere Schalter: `?tier=high|low|mobile`, `?dynres=0`, `?models=0`, `?gallery`, `?bench=menu|core|docks|oldtown&mode=poses`.
- `s.models` nennt je Datei „geladen“ oder „Rückfall“. Eine Messung mit unerwartetem Rückfall zählt nicht.
- Geänderte Einstellungen und Fenstergröße danach zurücksetzen, sonst verfälschen sie spätere Messungen.

## Lehren aus den bisherigen Phasen

- Ein Agent löschte einmal 43 Tests, und der Lauf blieb grün. Deshalb immer die Testnamen vergleichen.
- Alle Prüfer meldeten „ok“, obwohl die nasse Straße wie Konfetti aussah. Bilder immer selbst ansehen.
- Ein scheinbarer Leistungsverlust kam nur von einer gespeicherten Kameraeinstellung im Testbrowser.
- Die achte Pose der Bench-Szene `oldtown` schwankt von Lauf zu Lauf um mehrere Draw Calls. Die Ursache ist nicht untersucht.
- Blenders eigener glTF-Export ist nicht wiederholbar. Der eigene Schreiber in `tools/blender/lib/glb.py` ist es.
- `npm test` nicht gleichzeitig mit Blender starten. Ein Testlauf brach einmal wegen Speichermangel ab, als parallel gebaut wurde.
- `WebGLRenderer.compileAsync` hing, wenn ein Material während der Vorbereitung verschwand. `src/core/safeCompile.js` ersetzt sie deshalb und muss bleiben.
