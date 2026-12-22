# Street Heat

Street Heat ist ein Neon-Noir-Fluchtspiel im Browser, gebaut mit Three.js und Vite. Du driftest durch eine Stadt mit fünf Bezirken, entkommst einer Polizei, die Sichtlinien und Straßen ernst nimmt, sammelst Combos, schaltest Autos frei und baust deinen Ruf in jedem Bezirk auf.

## Features

- **Fahren:** Velocity-basierte Physik mit Drift, Trail-Braking, Nitro, Untergründen (Straße, Pflaster, Schotter, Dock, Gras) und zehn Autos mit eigenem Charakter (vier Klassiker, Hornet, vier Bezirks-Signaturautos freischaltbar über Ruf, das Endgame-Auto Wraith) samt kleinen Perks (Wraith: Polizei sieht dich schlechter, Scarab: Offroad-Grip, Forge: längerer Nitro). Beschädigte Autos qualmen und funken.
- **Stadt:** Eine generierte Stadt von 640 × 640 m (`src/world/cityGen.js`) mit fünf Bezirken (Neon Core, Docks, Foundry, Old Town, Hillside Park), eigener Tonart, Lichtfarbe und Details. Drei Straßenklassen (Boulevards 16 m, Avenues 10 m, Gassen 5 m), eine Diagonale, deutsche Straßennamen und überdachte Garageneinfahrten als Deckung vor Polizei und Helikopter. Missionspunkte, Tags, Boss-Orte und Event-Spots kommen aus einer Anker-API (`src/world/anchors.js`) mit generatorstabilen IDs. Dauer-Nacht (eine Nacht von 22:00 bis zum Morgengrauen), Regen, Nebel und Gewitter mit Blitzen. Fester Seed, die Stadt sieht immer gleich aus.
- **Polizei:** Verfolgung über den Straßengraphen der Stadt (A\* mit Binär-Heap, allokationsfrei), Sichtlinie (Gebäude und Container blockieren sie) und Suchverhalten, Rollen (Tail, Flank, Ram, PIT, Zange, Blocker), Roadblocks, Spike-Strips mit Vorwarnung, EMP, Helikopter bei Heat 5.
- **Jobs:** Kurier, Getaway, Heist, Konvoi-Überfall und Auto auf Bestellung (deklarativ in `src/data/jobs.js`), Boss-Aufträge, Modifier und ein echter Fail-State: der erste neue Versuch ist gratis (E).
- **Stil:** Drift, knappes Vorbeifahren, Windschatten und Ketten füllen das Nitro. Von selbst lädt es sich nicht auf; Tankstelle und Garage helfen nach.
- **Events und Sammelobjekte:** Welt-Events, illegale Straßenrennen gegen KI-Rivalen (Start mit E gegen Startgeld), 50 Graffiti-Tags (10 pro Bezirk).
- **Progression:** Garage mit Autos, Upgrades pro Auto (Car Mastery, sichtbares Tuning) und Looks pro Auto (19 Lackierungen mit Finish und Livery, Felgen, Unterboden-Neon, Nitro-Flamme, Scheinwerferfarbe) mit drehbarer 3D-Vorschau in der Vollbild-Garage (Balkenvergleich zum aktuellen Auto, fehlender Betrag direkt in der Karte). Bezirksruf mit fünf Stufen und Freischaltungen, Contracts, Achievements, Run-Zusammenfassung mit Score-Aufschlüsselung.
- **Grafik:** Neon-Noir-Nachtlook (Farb-LUT), nasse Straßen mit Spiegelungen (planar auf Hoch, sonst Lichtstreifen), flackernde Fenster, Hologramme, Lichtspuren und Lichtleisten an den Autos, eine Lichtsäule und Boden-Pfeile zum Ziel und Sichtfächer der Polizei. Die Stufen Hoch, Niedrig und Mobil sparen echte Kosten; „Weniger Bewegung“ dämpft Flackern, Korn, Unschärfe und Spuren.
- **Audio:** Rein synthetisch: Motor mit Gängen und eigener Stimme pro Auto (V8, Turbo, Diesel, Elektro, Zweitakter), Sirenen (Wail, Hi-Lo, Yelp), Rotor, Effekte und eine prozedurale Synthwave-Musik, deren Ebenen mit dem Heat wachsen. Getrennte Regler für Gesamt, Musik und Effekte.
- **Eingabe:** Tastatur (frei belegbar), Gamepad (analog, Rumble, Menünavigation), Touch (virtueller Stick).

## Steuerung

| Aktion | Tastatur | Controller | Touch |
| --- | --- | --- | --- |
| Gas / Bremse, Rückwärts | W S oder ↑ ↓ | RT / LT (analog) | Stick vor / zurück |
| Lenken | A D oder ← → | Linker Stick | Stick seitlich |
| Handbremse und Drift | Leertaste | B oder LB | DR |
| Nitro | Shift | A oder RB | N2O |
| Provoke (Heat +1, mehr Punkte) | Q | Y | PRO |
| Interagieren (Garage, Abgabe, Rennen, neuer Versuch) | E | X | E |
| Weiterziehen (Hot Drop) | F | R3 | Knopf |
| Garage (nur im Menü; im Run mit E am Garagen-Ring) | G | L3 | – |
| Kamera nah / normal / weit | C | D-Pad ↓ | – |
| Auftragsliste öffnen | Tab halten | Select halten | JOBS |
| Auftrag wählen | 1 / 2 / 3 | D-Pad ← / ↑ / → | Angebot antippen |
| Pause | P oder Esc | Start | – |
| Garage: Tab wechseln (Autos, Look, Upgrades, Erfolge) | Q / E, ← → auf der Tabzeile | LB / RB | Tab antippen |
| Garage: Vorschau drehen | ← → auf der Vorschau | Rechter Stick | Ziehen |
| Garage schließen (zurück zu Menü, Run oder Ergebnis) | Esc oder G | B | X |
| Auto wechseln (nur in der Garage) | 1 bis 9, 0 | – | – |
| Neustart (im Run 0,8 s halten) | R | – | – |
| Debug-Panel / Grafikstufe | F3 / F4 | – | – |

**Eine Nacht:** Was du unterwegs verdienst, ist Beute und noch nicht sicher. Im Safehouse (E, nicht während einer Verfolgung) kommt sie auf die Bank. Halten dich mindestens zwei Streifen 2,5 s lang fest (unter 4 m/s), bist du verhaftet und die Beute ist weg. Bei Totalschaden bleibt ein Viertel, beim Morgengrauen (nach etwa 12 Minuten Fahrt) wird alles mit 10 % Zuschlag gesichert. Ein Neustart verwirft die Beute. Contract- und Achievement-Prämien gehen direkt auf die Bank, bezahlt wird immer vom Bankguthaben.

**Fahndung:** Streifen reagieren auf das, was sie sehen: Rasen, Nitro, umgefahrene Props, Unfälle und Rammen. Wer außer Sicht bleibt, schüttelt sie ab; im Safehouse stillzustehen geht doppelt so schnell, der Kontakt dort kostet $150 je Heat-Stufe. Ein EMP betäubt die Streifen 4 s, senkt aber die Heat nicht; der Scanner zeigt 8 s lang alle Cops auf der Karte. Die Garage repariert nur gegen Geld (ohne Geld notdürftig bis 25 %). Ein Totalschaden beendet den Run sofort.

Im Controller-Menü bewegt das Steuerkreuz den Fokus, A bestätigt, B geht zurück. Alle Aktionen der linken Spalte außer Pfeilen, P, Esc, R und F-Tasten lassen sich in **Einstellungen → Tastenbelegung** ändern.

## Einstellungen

Lautstärke (Gesamt, Musik, Effekte), Grafikqualität (Automatisch, Hoch, Niedrig, Mobil; `?tier=high|low|mobile` überschreibt sie nur für die Sitzung), Bildrate begrenzen (30 FPS, auf Touch-Geräten standardmäßig an), Kamera, Minimap-Ausrichtung (automatisch wie die Kamera oder Norden oben), HUD-Größe (90/100/115 %; im Handy-Querformat höchstens 100 %), Kamerawackeln, reduzierte Bewegung (folgt `prefers-reduced-motion`), Ton aus, Tastenbelegung, Vollbild (nicht auf dem iPhone), Tutorial zurücksetzen und „Profil löschen“ (nur aus dem Hauptmenü). Der Ton-Knopf sitzt im Hauptmenü und in der Pause; solange der Browser noch keinen Ton freigibt, steht dort „Ton aktivieren“. Sie liegen unter dem eigenen Storage-Key `street-heat-settings`.

## Entwicklung

```bash
npm install
npm run dev      # Vite-Server auf 127.0.0.1, Basis-Pfad /street-heat/
npm test         # headless Logik-Tests (kein Browser nötig)
npm run build    # Produktionsbuild nach dist/
npm run preview  # Build lokal ansehen
```

Mit `?gallery` an der Dev-URL zeigt eine Galerie alle Fahrzeugmodelle (Tag/Nacht, Draufsicht) zum Durchschauen. Im Dev-Modus gibt es `window.__street` mit `state`, `post`, `runtime`, `renderer`, `ui` und `audio` für Prüfungen in der Konsole (`runtime.debug` enthält `startRace` und `tags`). F3 zeigt FPS, Draw Calls, Dreiecke, Geometrie- und Texturzähler.

### Aufbau

Die Architektur steht in [`docs/architecture.md`](docs/architecture.md). Kurz: `main.js` verdrahtet alles, `systems.js` verdrahtet die Spielmodule aus `src/game/` und die Systeme aus `src/systems/`, reine Logik liegt in kleinen Modulen (`physics/`, `ai/`, `scoring.js`, `economy.js`, `progression.js`, `music.js`, `siren.js` …) und wird von `scripts/logic-smoke.mjs` ohne Browser getestet. Alle Zahlen zum Balancing stehen in `src/config.js`.

### Spielstand

Der Spielstand (Save v5) liegt im `localStorage` unter `streetheat.v5.profile`. Er enthält Cash, Bestscore, freigeschaltete und gewähltes Auto, Upgrades und Looks **pro Auto**, Freischaltungen, Ruf pro Bezirk (`rep`), Bezirks-Freischaltungen (`districtUnlocks: {jobs, hideouts}`), Medaillen pro Modus, gesammelte Tags (stabile IDs wie `docks-3`), den laufenden Contract, Achievements, Lebenszeit-Zähler und `settingsVersion`. Beim Laden wird jedes Feld geprüft: Unbekanntes, falsche Typen, NaN, Infinity und negative Werte fallen auf den Standard zurück, eine leere Autoliste auf das Startauto.

Stände aus der Zeit vor der neuen Stadt (`neon-pursuit-profile-v2`, `neon-pursuit-best`) werden **nicht** übernommen, sondern beim ersten Start entfernt: Es beginnt ein frisches Profil. Ghosts liegen unter `streetheat.v5.ghost.<strecke>`, die Tages-Bestenliste unter `streetheat.v5.daily`, beide getrennt vom Profil („Profil löschen“ lässt sie stehen). Die Einstellungen bleiben unter `street-heat-settings` und tragen eine eigene `settingsVersion`.

## Tech

- Three.js (Rendering, EffectComposer mit Bloom), Vite
- Plain ES Modules, DOM-HUD, Web Audio, Gamepad API
