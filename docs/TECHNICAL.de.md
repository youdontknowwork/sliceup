# sliceup

Stand: Entwicklungsnotiz aus der Zeit von Version 0.4. Umfang, Teststatus der Drucker und Versionsnummern koennen veraltet sein, aktuell gilt das README. Den G-Code Import fuer eigene Drucker gibt es nur in der CLI (`node cli.js drucker-import`), nicht auf der Seite. Die Zeitschaetzung rechnet Weg durch Vorschub plus feste Vorbereitungszeit, ohne Beschleunigung: fuer schnelle Drucke ist sie zu optimistisch.

Hinweis: Pfade unter `testobjekte/` und `druckerprofile/referenz/` gehoeren zur Entwicklungsumgebung und sind nicht Teil dieses Repos. Tests, die sie brauchen, werden uebersprungen.

sliceup ist ein Bahngenerator fuer non planaren 3D Druck auf dem Bambu Lab A1, A1 mini und X2D (linke Duese `BAMBU_X2D`, rechte Bowden Duese `BAMBU_X2DR`, je ein Filament). Statt ein STL in Schichten zu schneiden, beschreibt ein Modell die Bahn direkt, Segment fuer Segment: Querschnitt, Fluss, Tempo, Luefter, Temperatur und Rolle gelten pro Segment. Das Ergebnis ist immer eine fertige `.gcode` Datei mit dem vollen Bambu Startcode (Kalibrierung, `M1002 judge_flag`, AMS Bloecke `M620`/`M621`), der Bahn und dem vollen Endcode. Die Datei laesst sich in Bambu Studio ziehen, dort in der Vorschau pruefen und ueber das Netzwerk an den Drucker schicken.

Reines JavaScript (ES Module), keine Abhaengigkeiten, laeuft in Node 22 und im Browser.

## Schnellstart

```sh
node cli.js pin --printer A1 --nozzle 0.4 --material PLA --pin-diameter 1.2 --out datei.gcode
node cli.js pin --printer A1MINI                 # schreibt out/pin_support_a1mini_0.4_pla.gcode.3mf
node cli.js pin --printer A1MINI --format gcode  # A1 mini als reiner .gcode
node cli.js pin --printer A1 --plate smooth --param funnelRadius=12
node cli.js pin --printer A1MINI --preset xl     # XL Druck: Pin 3 mm, 50 mm hoch, Trichter r 30
node cli.js pin --printer A1 --plate supertack --no-detection
node cli.js pin --printer BAMBU_X2D --nozzle 0.4 --material PLA --out out/pin_support_x2d_links_0.4_pla.gcode
                                                 # X2D: schreibt .gcode.3mf (Studio: Vorbereiten)
node cli.js hex --printer x2d                    # Hex Adapter (FullControl ff1d4e)
node cli.js pin --printer x2d --format gcode     # X2D trotzdem als reiner .gcode
node cli.js pin --printer x2dr                   # X2D rechte Duese (Bowden)
node cli.js kalib-strang --printer x2d           # Kalibrierung Strang x Tempo (danach kalib-fuss, kalib-temp)
node cli.js lace --printer x2d --material PETG --param topDiameter=90
node cli.js mesh --printer x2d --material TPU --nozzle 0.8 --right-nozzle 0.4
node cli.js mesh --printer x2d --aux-fan 70      # X2D Seitenluefter wie Bambu statt aus
node cli.js --help
```

Die Druckerprofile (`A1.json`, `A1MINI.json`, `BAMBU_X2D.json`, `BAMBU_X2DR.json`) sucht die CLI in dieser Reihenfolge: `--profiles <ordner>`, Umgebungsvariable `SLICEUP_PROFILES`, `./druckerprofile`.

Exit Codes: `0` Datei geschrieben, `1` Sicherheitspruefung fehlgeschlagen (keine Datei), `2` falscher Aufruf.

Tests: `node --test test/*.test.js` (oder `npm test`).

## Aufbau

| Datei | Aufgabe |
| --- | --- |
| `src/constants.js` | Filamentquerschnitt, Grenzen, Materialien (Generic PLA, Generic PETG, Generic TPU 95A), Platten |
| `src/format.js` | Zahlenformat: XYZ 3 Stellen, E 5 Stellen, F ganzzahlig, unter F10 mit 2 Stellen (`F1.60`) |
| `src/geometry.js` | Segmentmodell, `PathBuilder`, Spiralen mit Formel |
| `src/extrusion.js` | Querschnitt, E, Volumenstrom, Pin Formel, `resolvePath` (Runden, Tempo, Drosselung) |
| `src/planner.js` | Rueckzug, Z Hub, Ueberfahrschutz, Schichtwechsel, Vorschau Tags, Luefter, Temperatur, Zeiten |
| `src/collision.js` | Hoehenmodell der gedruckten Bahn (1 mm Raster) fuer den Ueberfahrschutz |
| `src/time.js` | Zeitschaetzung (ohne Beschleunigung) und `M73` Fortschritt im Format von Bambu Studio |
| `src/profile.js` | Vorlagen aus dem Profil, Platzhalter, Bambu Regeln (Platte, Duese, AMS, M73, Temperaturen, Endcode, Nivellierung, Maschinengrenzen, Marken) |
| `src/configblock.js` | `CONFIG_BLOCK` fuer Bambu Studio |
| `src/safety.js` | Sicherheitspruefung der Bahn und der fertigen Datei |
| `src/writer-bambu.js` | Kopf, Config Block, Start, Bahn, Ende zu einer Datei |
| `src/x2d.js` | Bambu X2D: Temperaturen im Startcode, Z Trim, Studio Endcode, Schichtwechsel mit Hilfsluefter und Kammer Autokuehlung |
| `src/models/pin-support.js` | Erstes Modell: Pin Support Challenge |
| `src/models/strand-wall.js` | Strangwand (Mesh und Lace) mit Luefter nur an freien Stuecken, Kalibrierzonen und Baender: Modelle `mesh-vase`, `lace-vase`, `kalib-strang`, `kalib-fuss`, `kalib-temp` |
| `src/index.js` | `generate()` |
| `cli.js` | Kommandozeile (nur hier und in den Tests gibt es Node APIs) |

## API

```js
import { generate } from './src/index.js';

const { ok, gcode, stats, warnings, infos, errors } = generate({
  printerProfile,          // JSON Objekt aus druckerprofile/A1.json oder A1MINI.json
  nozzle: 0.4,             // 0.4, 0.6, 0.8
  material: 'PLA',         // PLA oder PETG
  plate: 'textured',       // Standard Textured PEI Plate
  model: 'pin-support',    // Modellname, Modellobjekt oder { segments: [...] }
  params: { pinDiameter: 1.2 },
  options: { testMode: true }
});
```

Falsche Eingaben (Duese nicht im Profil, unbekanntes Material oder Modell, unbekannter Parameter) werfen eine Exception. Verstoesse gegen die Sicherheitsregeln liefern `ok: false`, `gcode: null` und die Gruende in `errors`. `stats` enthaelt unter anderem Schichten, Segmente, Filament in mm, mm3 und g, Hoehe, Zeiten und den hoechsten Volumenstrom.

Optionen: `testMode` (true), `maxFlow` (12 mm3/s), `travelSpeed` (200 mm/s), `previewNudge` (0.001 mm), `prepSec` (360 s), `stripAms` (false), `detection` (true, siehe Ueberwachungen), `zFeed` (1200 mm/min fuer Z Hub und Senken), `fanCmd` (`M106`), `generator` (Kennung im Kopf).

Eine rohe Bahn `{ segments, temps, layerHeightRef, name, title, layerTimeTested }` geht direkt als `model`. `layerTimeTested` (Text) kennzeichnet kurze Schichten als erprobt, dann meldet die Pruefung der Schichtzeit einen Hinweis statt einer Warnung.

## Segmentmodell

Eine Bahn ist eine Liste von Segmenten. Jedes Segment endet in `(x, y, z)` und beginnt dort, wo das vorige endete.

| Feld | Bedeutung |
| --- | --- |
| `type` | `extrude`, `travel` oder `stationary` (stehende Extrusion, Klecks) |
| `x, y, z` | Zielpunkt in Bettkoordinaten (mm, absolut) |
| `section` | Querschnitt: `stadium(w, h)`, `rect(w, h)`, `circle(d)` oder `volume(mm3)` |
| `flow` | Flussfaktor, 1 = gerechnete Menge |
| `speed` / `flowRate` | Tempo in mm/s oder Ziel Volumenstrom in mm3/s; sind beide gesetzt, gilt das Langsamere |
| `duration` | nur `stationary`: Dauer in s. `stationary` braucht `flowRate` oder `duration`; `speed` (mm/s) ergibt ohne Bewegung keinen Sinn und wird abgelehnt (Builder wirft, rohes Segment: Fehler) |
| `fan`, `temp`, `accel` | Luefter 0 bis 100, Duesentemperatur, Beschleunigung `M204 S` (null = unveraendert) |
| `extruder` | Extruder Nummer, Standard 0. Andere Werte werden noch nicht ausgegeben (Warnung, kein Werkzeugwechsel) |
| `role` | Bambu Rolle fuer die Vorschau, genau ein Name aus `BAMBU_ROLES` (`Outer wall`, `Support`, `Bottom surface`, ...). Falsche Gross und Kleinschreibung wird korrigiert (Hinweis), unbekannte Namen ergeben eine Warnung, Bambu Studio zeigt sie ohne Farbe |
| `layer` | logische Schicht ab 1, aufsteigend (`; CHANGE_LAYER`, `M73 L`) |
| `dwell` | Pause nach dem Segment in s (`M400 P<ms>`, ueber 2 s mit Rueckzug) |
| `retract` | nur `travel`: null = Profilregel, false = nie, oder `{ len, speed, deSpeed, hop }` (mm, mm/s, mm/s, mm; `speed` Standard 30, `deSpeed` = `speed`, `hop` 0). Unbekannte Felder, Text, negative Werte oder Tempo 0 sind ein Fehler mit Segmentnummer. An anderen Segmenten wird `retract` mit Warnung ignoriert |
| `comment`, `meta` | Kommentar in der Datei, freie Daten |

Fehlende Felder roher Segmente bekommen dieselben Standardwerte wie im `PathBuilder` (`SEGMENT_DEFAULTS`): Schicht 1, Rolle `Outer wall`, Fluss 1, Extruder 0.

Querschnittsmodelle stehen an einer Stelle, `SECTION_MODELS` in `src/geometry.js`: je Modell Pflichtfelder, Flaeche, Vorschaugroesse und ob `h` eine Schichthoehe ist. Ein neues Modell braucht nur einen Eintrag dort. Pflichtfelder muessen endliche Zahlen ueber 0 sein, sonst Fehler `section`.

Damit lassen sich alle FullControl Bausteine B1 bis B9 abbilden: Spiralen mit Formel und Z als Funktion (`spiral()`), Kleckse (`stationary`), Liniennetze und Bahnen ohne Leerfahrt, extrudierende Z Fahrten, Kalibriermatrizen (Temperatur, Tempo, Rueckzug pro Segment) und Querschnitt pro Segment.

```js
import { PathBuilder, rect, circle, spiral } from './src/geometry.js';
const b = new PathBuilder();
b.set({ layer: 1, role: 'Bottom surface', section: rect(0.4, 0.2), speed: 8 });
b.travelTo(120, 128, 0.2);
b.extrudeTo(136, 128, 0.2);
b.extrudeTo(136, 128, 10.2, { layer: 2, section: circle(1.2), flowRate: 0.19 });
// spiral() liefert Punkte mit Zusatzwerten (t, k, turnIndex, r), extrudePoints uebergeht sie.
// Die Z Funktion bekommt den Radius: z(t, { r, angle, turn, ... })
b.extrudePoints(spiral({ cx: 136, cy: 128, turns: 3, pointsPerTurn: 64, radius: t => 5 * t,
  z: (t, { r }) => 10.2 + r }), { layer: 3, section: circle(0.4), speed: 5 });
generate({ printerProfile, nozzle: 0.4, material: 'PLA', model: { segments: b.segments() } });
```

## Formeln

* Filament 1.75 mm: `A_fil = pi * 0.875^2 = 2.40528 mm2`
* `E = V * flow / A_fil` (relative Extrusion, `M83`)
* Stadion (Bambu, Slic3r): `A = h * (w - h * (1 - pi / 4))`
* Rechteck (FullControl): `A = w * h`
* Kreis (Pins, freie Straenge): `A = pi * d^2 / 4`
* Volumen: fester Wert pro Segment
* Volumenstrom `Q = V / t`, Tempo `v = L / t`
* Pin: `d = sqrt(4 Q / (pi v))`, also `v = 4 Q / (pi d^2)`

Koordinaten werden auf 0.001 mm gerundet, bevor Laengen, E und Zeiten berechnet werden. Statistik, Kopf und Vorschau beschreiben damit genau die Datei. F wird gerundet ausgegeben (ab F10 ganzzahlig); Zeit, Tempo und Volumenstrom rechnen mit dem geschriebenen Wert. Verschiebt das Runden das gewuenschte Tempo um mehr als 2 % (z.B. Pin 0.8 mm: F22.5 wird F23), gibt es die Warnung `feed-rounding`. Gedrosselte Segmente und stehende Extrusionen werden nach dem Runden nie ueber die Volumenstromgrenze gehoben (abgerundetes F).

## Pin Support Challenge

Nachbau des FullControl Modells 67cf20 (Kegel Variante), Punkt fuer Punkt gegen `testobjekte/pin_support_challenge_fullcontrol.gcode` geprueft (siehe `test/pin-support.test.js`):

1. Grundscheibe bei Z0.2: Spirale nach innen, Start bei -90 Grad auf r 4.8, Abstand 0.36 mm (0.9 x Duese), 213 Segmente mit je 20.845 Grad plus ein Segment in die Mitte, Rechteck 0.4 x 0.2, F500. Volumen 15.94 mm3.
2. Fuss: 0.5 mm3 stehend.
3. Pin: eine Bewegung von Z0.2 auf Z20.2, Kreis 1.2 mm, F10. Volumen 22.62 mm3, 120 s.
4. Trichter: umgekehrter 45 Grad Kegel bis r 10, eine Spirale mit 39 Umlaeufen zu je 64 Punkten (2495 Punkte), Kreis 0.4 mm, Tempo pro Umlauf von F46 auf F494. Volumen 153.81 mm3.

Abweichungen vom Original, bewusst:

* Kein Primer, der Bambu Startcode legt seine eigene Linie.
* Lage in der Bettmitte (A1 128/128, A1 mini 90/90).
* Erste Schicht ohne Luefter (Haftung), ab dem Pin 100 %.
* Fuss mit 8 statt 10 mm3/s (Grenze fuer Generic PLA, automatisch gedrosselt).
* F wird gerundet statt abgeschnitten.
* Temperaturen PLA: 210 Grad Duese, 50 Grad Bett wie in beiden erfolgreichen Drucken. PETG: 255 / 70.
* Senkrechte Extrusion um 0.001 mm in X versetzt (siehe unten).

Parameter (Auszug, alle in `PIN_SUPPORT_DEFAULTS`): `preset` (`original`), `pinDiameter` (1.2), `pinFlowRate` (0.1885 mm3/s), `pinRiseSpeed`, `pinHeight` (20), `discDiameter` (9.6), `funnelRadius` (10), `funnelAngle` (45), `funnelTurns`, `funnelPointsPerTurn` (64), `funnelSpeedMin`/`funnelSpeedMax`, `funnelRamp` (`per-turn`, `per-turn-ends`, `continuous`), `nozzleTemp`, `bedTemp`, `centerX`/`centerY`.

Voreinstellung `xl` (`--preset xl` bzw. `params: { preset: 'xl' }`): zweiter erfolgreicher Testdruck, nachgemessen an `testobjekte/pin_support_challenge_xl_a1mini_pin3mm.gcode`. Fusspad d 50 mm (20 Grad pro Segment, Abstand 0.37 mm), Fuss 3.125 mm3, Pin 3 mm und 50 mm hoch (`F1.60`, `E146.93878`), Trichter r 30 mm mit 7500 Punkten (117.1875 Umlaeufe) und Tempo pro Umlauf F40 bis F1418. Der Trichter stimmt Punkt fuer Punkt mit der Datei ueberein (Lage auf 0.001 mm, F genau, E auf 0.0002). Einzelne Parameter lassen sich weiter ueberschreiben, sie gelten nach der Voreinstellung.

Die inneren Trichterumlaeufe dauern nur 1 bis 6 s und liegen damit unter der Mindestschichtzeit. Das ist Teil des zweimal erfolgreich gedruckten Rezepts (100 % Luefter, duenner Strang, Kegel nach aussen), das Modell kennzeichnet es mit `layerTimeTested`, daher nur ein Hinweis.

## Die Bambu Datei

```
; HEADER_BLOCK_START ... ; HEADER_BLOCK_END       Kopf wie Bambu Studio
; CONFIG_BLOCK_START ... ; CONFIG_BLOCK_END       Einstellungen fuer Bambu Studio
; EXECUTABLE_BLOCK_START
M73 P0 R<Minuten>
<Startcode aus dem Profil>
; sliceup toolpath start
; CHANGE_LAYER / ; Z_HEIGHT: / ; LAYER_HEIGHT: / M73 L<n> / M991 S0 P<n-1>
; LAYER_HEIGHT: / ; FEATURE: / ; LINE_WIDTH:    Vorschau Tags
G1 ...                                          Bahn, G90 und M83
; sliceup toolpath end
<Endcode aus dem Profil>
M73 P100 R0
; EXECUTABLE_BLOCK_END
```

Entscheidungen:

* **Kopf**: Kennung `BambuStudio <Version>` (A1 mini aus dem Profil, A1 `02.06.00.51`), damit Bambu Studio den Config Block liest und die Tags `LAYER_HEIGHT` und `LINE_WIDTH` fuer die Vorschau nimmt. Die Zeile `total filament volume [cm^3]` traegt wie in echten Bambu Exporten den Wert in mm3. Darunter eine Zeile `generated by sliceup`. Filamentmenge und Modellzeit im Kopf zaehlen nur die Bahn, nicht die Spuel und Kalibrierlinien des Startcodes; Bambu Studio rechnet beim Import ohnehin neu.
* **Config Block**: aus dem Profil, also aus dem eigenen Bambu Studio Export je Drucker, Duese und Material (siehe `druckerprofile/referenz/bambu_exporte/`). Darueber die eigenen Werte (Schichthoehe, Linienbreite, Temperaturen, Tempo, Platte, Rueckzug). Grenzen werden nur geweitet, nie verengt: `max_layer_height` deckt jede geschriebene `LAYER_HEIGHT` ab (Pin 1.2 mm), `filament_max_volumetric_speed` ist die verwendete Grenze (8 mm3/s statt der Referenz 12). `spiral_mode = 1`: Bambu Studio teilt die Vorschau dann nach `; CHANGE_LAYER` ein statt nach Z, eine Schicht ist bei sliceup eine logische Einheit (ein Umlauf).
* **Filament**: `GFL99` / `Generic PLA @BBL A1` bzw. `@BBL A1M`, `GFG99` / `Generic PETG ...`.
* **Platte**: Standard Textured PEI. Die A1 Vorlagen stammen aus Slices mit High Temp Plate und haben keinen Z Trim; sliceup setzt `G29.1 Z-0.02 ; for Textured PEI Plate` wie die offizielle Bambu Vorlage ein und korrigiert `;curr_bed_type=`. Plattennamen sind genau die Werte, die Bambu Studio fuer `curr_bed_type` kennt: `Cool Plate`, `Engineering Plate`, `High Temp Plate`, `Textured PEI Plate`, `Supertack Plate` (Kurzname `supertack`). Ein anderer Name wuerde beim Import still zur Cool Plate.
* **Temperaturen im Startcode** (A1 Familie): Die Vorlagen sind Kopien echter Drucke mit 220 Grad (PLA) bzw. 255 Grad (PETG). Wo die offizielle Vorlage die Temperatur aus dem Filament nimmt, stellt sliceup auf die Duesentemperatur um: `M109 S220` beim AMS Laden und den Kalibrierungen, die Wischtemperatur vor `G28 Z P0 T300` (Duese minus 50) und beim A1 mini das Abkuehlen im AMS Block (minus 20 und minus 40). Feste Spueltemperaturen (`M109 S250 ;common flush temp`, `M109 S... H300`) bleiben. Endet der Startcode mit einer anderen Temperatur als die Bahn, wartet der Bahnstart mit `M109`.
* **Platzhalter nur in passenden Befehlen**: Temperaturen nur in `M104`/`M109` bzw. `M140`/`M190`, Hoehen nur in `G0`/`G1`, sonst Exception. Die A1 mini PETG Vorlagen hatten `M106 S[NOZZLE_TEMP]` (Luefter, ergab S255 bis S270); sliceup schreibt dort `M106 S255` wie die offizielle Vorlage.
* **Bettnivellierung**: `G29 A1 X.. Y.. I.. J..` ueber die erste Schicht (plus halbe Linienbreite) wie offiziell, statt der Flaeche des Referenzdrucks. Zahlen nie in Exponentialschreibweise (die Grundvorlagen hatten `X-1e-05`).
* **Maschinengrenzen**: `M201`/`M203`/`M204`/`M205` stehen am Anfang jeder Datei wie bei Bambu Studio. Fehlen sie in einer Vorlage (A1 0.4, A1 0.6/0.8 PETG), werden sie aus einer anderen Vorlage desselben Druckers uebernommen (A1 `M201 X12000 Y12000 Z1500 E5000`, `M205 ... Z3.00`).
* **Studio Marken**: `; FEATURE: Custom` vor der ersten Bewegung (Bambu Studio zaehlt den Startcode dann als Vorbereitung), `; MACHINE_START_GCODE_END` und `; MACHINE_END_GCODE_START` genau einmal.
* **Endcode** (A1 Familie): Der erste Hub vor der Fahrt ueber das Bett geht auf `Z_PARK_LOW` (offiziell nur 0.5 mm ueber der Oberkante; bei sliceup liegt dort oft eine freie Ueberhangkante, die sich beim Abkuehlen hochbiegen kann). Die zweite Parkzeile ist wie offiziell 2 mm tiefer, die sichere Position liegt auf der Mitte der ersten Schicht. Die Dateipruefung verlangt, dass keine XY Fahrt des Endcodes tiefer als 2 mm ueber der Oberkante ueber das Teil (plus 2 mm Rand) faehrt.
* **Ueberwachungen**: Standard bleiben Spaghetti (`M981`), Massenschaetzung (`M1007`), Filamentende (`M412`), Verhedderung (`M620.3 W`) und Verstopfung (`G392`) wie in den Vorlagen. `detection: false` bzw. `--no-detection` schaltet sie aus. Die erfolgreichen Pin Testdrucke liefen ohne sie; ein Pin mit 0.19 mm3/s und reiner Z Bewegung ist fuer die Erkennung untypisch (Fehlalarm pausiert mitten im Pin). Ob die Erkennung beim Pin anschlaegt, muss am Drucker getestet werden.
* **Duese**: `H` in `M983`, `M984` (A1 Familie), `M620.10`, `M1015.4` auf die gewaehlte Duese, nie global. Kalibrierstreifen fuer 0.6 und 0.8 skaliert.
* **AMS**: Bloecke bleiben drin (`--strip-ams` entfernt sie).
* **M73**: Die Vorlagen enthalten die Fortschrittszeilen ihrer Referenzdrucke (`M73 P0 R129`, `M73 P48 R5`, `M73 P95 R0`). Sie gehoeren zu einem anderen Druck und werden entfernt, nicht umgeschrieben, weil ihre Lage im Startcode nichts ueber den neuen Druck sagt. sliceup schreibt oben `M73 P0 R<gesamt>`, nach dem Startcode den Stand nach der Vorbereitungszeit (6 min, gemessen an der A1 mini Referenz) und danach eine neue Zeile, sobald sich Prozent oder Restminuten aendern, wie Bambu Studio. `M73 L` und `M73.2` bleiben.
* **Rahmenmarken**: `; EXECUTABLE_BLOCK_START/END` aus den Vorlagen entfernt und genau einmal gesetzt.
* **Vorschau**: Bambu Studio zeigt eine Extrusion ohne XY Anteil als Fahrt. Senkrechte Extrusionen (der Pin) bekommen deshalb 0.001 mm Versatz in X, weit unter der Schrittaufloesung.
* **Platzhalter**: `Z_LIFT` = hoechste gedruckte Z + 0.5, `Z_PARK` = + 100, `Z_PARK_LOW` = 2 mm darunter, alles begrenzt auf die Bauraumhoehe, `Z_PARK_LOW` nie unter `Z_LIFT`.
* **Rueckzug**: vor jeder Fahrt ueber 1 mm mit den Werten aus dem Profil (A1 0.8 mm, A1 mini 0.8 / 1.4 / 3 mm), mit Z Hub. Zurueckgeschoben wird immer mit den Werten des offenen Rueckzugs.
* **Ueberfahrschutz**: Der Planer fuehrt ein Hoehenmodell der schon gedruckten Bahn (1 mm Raster). Eine Fahrt hebt so hoch, dass die Duesenspitze in einem Korridor von 2 mm um die Fahrlinie mindestens 1 mm ueber gedrucktem Material bleibt und im Kopfbereich (Radius 10 mm, Schaetzung fuer Heizblock und Silikonsocke) nichts mehr als 3 mm ueber die Spitze ragt. Hinweis `travel-lift` mit Anzahl und hoechstem Hub. Senkt der Kopf neben hoeherem Material ab (Heizblock koennte es treffen), gibt es die Warnung `head-collision`. Die erste Fahrt nach dem Startcode laeuft auf mindestens Z2, weil die Lage dort unbekannt ist.

## Bambu Lab X2D

Der X2D nimmt keinen reinen G-Code an (Fehler 0500-4046). Fuer die linke Duese
mit 0.4 Duese schreibt die CLI darum automatisch eine .gcode.3mf: src/threemf.js
baut sie aus einem eigenen X2D Export (vorlagen/x2d_3mf), mit eigenem ZIP (src/zip.js),
MD5 (src/md5.js) und Vorschaubild (src/png.js), ohne Python und ohne Pakete.
tools/build3mf.py ist der alte Weg und nur noch Referenz.

Grundlage: ein echter Bambu Studio 02.08.02.61 Export auf derselben Maschine (`druckerprofile/referenz/x2d_zwei_filamente/tass3_plate_1.gcode`, AMS 2 Pro) und die Studio Vorlagen mit Makros (`vorlage_*.txt`). Werte, die Studio aus Makros rechnet, rechnet sliceup mit den eigenen Werten nach. Ein Filament, Slot 0, AMS Bloecke wie im Export (`M620 S0A H-1 B`, `M620.22`, `T0 H-1`, `M621`, `M620.6`, Entladen `T65279`/`T65535` am Ende).

* **Duese**: `filament_map = 1` ist links (Direct Drive, Heizung `T1`), `2` rechts (Bowden, Heizung `T0`), wie `M104 S.. T{filament_map % 2}` der Vorlage und `M104 S245 T1` im Export. Listen pro Extruder im Config Block (`retraction_length = 0.8,2`, `travel_speed`, ...) bleiben Listen, nur der Wert der benutzten Duese wird ersetzt.
* **Bereich**: links 0 bis 256, Mitte 128/128. Rechts aus `druckbarer_bereich_extruder`: X 20.5 bis 256, Mitte 138.25/128; die Pruefung kennt dafuer `minX`.
* **Startcode** (Profil, wortgleich bis auf): `M104 S<t-40> A`, `M104 S<t-80> A`, `G150 T<t>`, `G383 O1 T<t>`, `G383.3 T<t>` auf die Duesentemperatur (die Vorlage rechnet sie aus der Filamenttemperatur, das Profil traegt die Zahlen des Referenzdrucks 220 bzw. 255); `M620.17 ... L-1` wird `L0` (Formel der Vorlage bei einem Filament); `G29 A1`/`G29 A2` ueber die erste Schicht; `G29.1` Z Trim wie die Vorlage (Textured PEI Z0.002, ueber 70 Grad Z-0.003, andere Platten Z0.022 bzw. Z0.017); `H` in `M620.10` und `M1015.4` = Duese. `[NOZZLE_TEMP]` ist ausser in `M104`/`M109` nur als `P` in `M620.10` und als `S` in `M620.17` erlaubt. Davor die Maschinengrenzen des Exports (`M201 X20000 ...`, `M106 P2 S0`), danach wie im Export `; MACHINE_START_GCODE_END`, `M400`, filament start gcode, `M981 S1 P20000`. Rechte Duese: die nicht benutzte linke Heizung wird danach ausgeschaltet (`M104 S0 T1`); bei der linken Duese macht das das Profil schon vor der Spuellinie (`M104 S0 T0`, am Drucker erprobt).
* **Schichtwechsel**: X2D `layer_change_gcode` (2026/07/01) statt der A1 Kopfzeile: Generic PLA Schicht 1 `M106 P2 S102` und `M106 P10 S102`, Schicht 2 `M142 P1 R30 S40 U0.7 V1.0 O45`; Generic PETG Schichten 1 bis 3, dann `M142 P1 R40 S45 U0 V0.5 O50` (Generic zaehlt in Studio als Fremdfilament, wie im Export). Bauteilluefter `M106 S..` ohne `P` wie im Export.
* **Endcode**: der Studio Endcode (im Export wortgleich) statt der gekuerzten Profilfassung, mit Studios Zeilen davor (`M1003 S0`, Luefter aus, `M981 S0`) und einem Rueckzug mit den Profilwerten. Einzige Abweichung: der erste Hub vor `G150.3` (Fahrt zum Abfall) geht auf hoechste Z + 2 mm statt + 0.4 mm. Parkhoehe wie die Vorlage (`Z + 80 - Z/2`, oben begrenzt).
* `--no-detection` schaltet beim X2D zusaetzlich die Extruder Luftdruckerkennung aus (`M1015.4 S0 K0`).

## A1 mini .gcode.3mf

Reiner G-Code oeffnet Bambu Studio nur in der Vorschau, und am A1 mini startete er aus Studio nicht direkt (nur Senden, dann Start am Drucker). Darum schreibt die CLI fuer den A1 mini standardmaessig eine .gcode.3mf nach einem eigenen A1 mini Export aus Studio 02.08.02.61 (`vorlagen/a1mini_3mf`, Pill Keychain, 0.4, PLA, Objekte und Modellbeschreibung entfernt). Drucker, Druck und Filament Namen kommen aus dem CONFIG_BLOCK der eigenen Datei. Am Drucker noch nicht erprobt; `--format gcode` schreibt wie bisher reinen G-Code.

## Klipper und RatRig

`node cli.js pin --printer ratrig --preset martini` schreibt reinen G-Code fuer den RatRig V-Core 4 HYBRID 500 mit 2.4 Duese (Profil `druckerprofile/RATRIG_VC4_500.json`, Writer `src/writer-klipper.js`). Startcode ist der RatOS Makroaufruf `START_PRINT` mit Temperaturen und Druckbereich wie im Orca Export, danach die Spurlinie aus dem Orca Profil. Pro Schicht `_ON_LAYER_CHANGE` und `SET_PRINT_STATS_INFO`, Pausen als `G4 P`, am Ende `END_PRINT`. Der `z_offset` des Profils (0.4) wird wie in Orca auf jede Z Angabe der Bahn addiert. Grenzen: `max_flow` 40 mm3/s statt der Bambu Werte, und jede Bewegung bleibt unter Klippers `max_extrude_cross_section` (Standard 4 x Duese^2), sonst bricht Klipper den Druck ab. Preset `martini`: Pin Support in Martiniglasgroesse (Fuss 80 mm, Stiel 90 mm, Schale 115 mm). Am Drucker ungetestet.

## Strangwand und Kalibrierung

`src/models/strand-wall.js` baut eine offene Wand aus Straengen in der Luft als Wendel um eine Vasenform (Durchmesser unten, oben, Bauch). Muster `mesh` (eckiges ⊓ pro Sektor, Strang sackt zu Boegen) und `lace` (Welle, langsam, am Scheitel langsamer), Die Regeln der Welle (N + 0.5 Felder pro Umlauf, Anlauf, Eingriff des Fusses, Ueberhangbremse, Wellenform, Scheitelbremse, Flussgrenze) stehen als eigene Beschreibung in `konzept/wave-kern.md` und sind nur danach in `src/models/wave-kern.js` geschrieben, `strand-wall.js` ruft sie auf. Die Technik, Straenge als Welle frei in die Luft zu legen, ist von OGcode angeregt, Code von dort ist keiner enthalten. Anders als OGcode: dicke Straenge und langsames Tempo als Standard, Bauteilluefter nur an freien Stuecken (`fanSpan`) und wenig Luft am Fuss (`fanJoin`), X2D Seitenluefter aus (`auxFan 0`), fester Grundring aus 3 Lagen.

Kalibrierung: `zoneParam`/`zoneValues` aendern einen Wert rundum (Zonen, am Grundring mit 1 bis 4 Strichen markiert), `bandParam`/`bandValues` nach oben (Baender). Die Legende steht in `stats.summary.legend`. Anleitung: `konzept/kalibrierung.md`.

Materialien: TPU hat keine eigene Bambu Vorlage, Start und Endcode kommen von PLA und werden umgestellt (Filamenttyp, Temperaturen, Volumenstrom 3.2 mm3/s, TPU Verstopfungserkennung `M1015.3 S1`, kein Rueckzug vor dem Abstreifen wie die TPU Zweige der Studio Vorlage). TPU nicht ueber das AMS fuehren, externe Spule. Werte und Quellen: `konzept/materialien.md`. TPU und die X2D .gcode.3mf mit 0.6 oder 0.8 Duese sind am Drucker noch nicht getestet.

## Sicherheit

Fehler (keine Datei):

* Punkt ausserhalb des Bauraums (A1 256 x 256 x 256, A1 mini 180 x 180 x 180). Geprueft wird jede geplante Position, auch Z Hub, Ueberfahrschutz und Fahrten abwaerts aus der Hoehe.
* Extrusion unter halber Schichthoehe
* Volumenstrom ueber `min(12, Material, Profil)`; fuer Generic PLA und PETG sind das 8 mm3/s. Segmente darueber werden vorher automatisch gedrosselt.
* NaN, F0, Exponentialschreibweise, uebrige Platzhalter, Platzhalter im falschen Befehl, Rahmenmarken nicht genau einmal, Endcode faehrt unter die Bahn oder tiefer als 2 mm ueber der Oberkante ueber das Teil
* Ungueltige Segmente: unbekannter Typ, Querschnitt fehlt oder ungueltig, `retract` ungueltig, stehende Extrusion ohne `flowRate`/`duration` oder mit `speed`
* Testmodus (Standard): mehr als 150 Schichten oder 100 000 Segmente; die Meldung nennt, ab welcher Schicht und Z abgeschnitten wuerde. Abschalten mit `--no-testmode`.

Warnungen: Druckzeit ueber 30 min, Tempo unter 0.1 mm/s, Linien breiter als Spitze plus Hoehe, Kleckse ueber 5 mm3, Temperatur ausserhalb des Materialbereichs, Hoehe ueber der Bambu Modellgrenze, unbekannte Rolle, Extruder ungleich 0, F Rundung ueber 2 %, Kopf senkt neben hohem Material ab, Schicht kuerzer als die Mindestzeit `max(6 s, 2 h^2 s)` (Hinweis statt Warnung, wenn das Modell sie mit `layerTimeTested` als erprobt kennzeichnet; automatisches Verlangsamen gibt es noch nicht).

Lange Bahnen: Statistik und Writer kommen ohne `Math.max(...liste)` und `push(...liste)` aus, die ab etwa 125000 Elementen abbrechen. Getestet mit 135000 Segmenten ohne Testmodus.

## Offen

* Am echten A1 und A1 mini testen: Import und Vorschau in Bambu Studio, Senden, Druck, AMS Zuordnung, und ob die Ueberwachungen (Standard an) beim Pin Fehlalarm geben. Falls ja: `--no-detection`.
* Kopfmodell: Radius 10 mm und 3 mm Freiraum sind Schaetzungen fuer Heizblock und Socke, nicht vermessen.
* Kurze Schichten werden gemeldet, aber nicht automatisch verlangsamt.
* Kalibrierstreifen (im Konzept "Teststreifen skalieren"): fuer 0.6 und 0.8 Duesen wird E mit Duese / 0.4 skaliert und F durch denselben Faktor geteilt, der Volumenstrom jedes Stuecks bleibt wie in der Vorlage. Die offiziellen A1 Vorlagen lassen E bei allen Duesen auf .3742 (auch die 0.8 Referenz, die Skalierung wirkt also nicht doppelt), X1C und P1S skalieren. Bewusste Abweichung, seit Oktober 2026 auf A1 und A1 mini 0.8 gedruckt.
* `M106 P3 S200` in `; filament start gcode` stammt aus dem Referenzdruck (offiziell abhaengig von der Betttemperatur). A1 und A1 mini haben keinen Kammerluefter P3, die Zeile bleibt.
* Die A1 0.6 und 0.8 PLA Grundvorlagen sind aelter als die 0.4 Vorlage (andere Reihenfolge, kein Z Trim, keine Grenzen). sliceup ergaenzt das Noetige, eine aktuelle Vorlage waere besser.
* Zeitraffer (`M971`, `M622`) ist nicht eingebaut, nur `M991` pro Schicht.
* X2D am echten Drucker testen: Import und AMS Zuordnung in Bambu Studio 2.8 (Datei mit `filament_map = 1` bzw. `2`), ob die Firmware bei `T0 H-1` die linke bzw. rechte Duese nimmt, ob die Luftdruckerkennung `M1015.4` beim Pin (0.19 mm3/s) anschlaegt. `M983.3 F5` und `G130 ... F2.49449` bleiben auf den Werten des Generic Filaments (12 mm3/s), obwohl der Config Block die angewandte Grenze 8 mm3/s nennt.

## Eigener Drucker aus G-Code

Irgendein Teil mit dem eigenen Slicer (OrcaSlicer, PrusaSlicer, SuperSlicer, Cura) slicen und die .gcode Datei einlesen:

    node cli.js drucker-import --gcode teil.gcode --out druckerprofile/MEIN_DRUCKER.json
    node cli.js mesh-vase --printer druckerprofile/MEIN_DRUCKER.json

Auf der Slicer Seite: Drucker, "Eigener Drucker: G-Code hochladen". Das Profil bleibt im Browser gespeichert und laesst sich als JSON speichern.
Gelesen werden Firmware (Klipper, Marlin, RepRap), Duese, Bauraum, Z Offset, Rueckzug, Volumenstrom, Start und Endcode (Temperaturen, Schichtzahl, Druckbereich und Parkhoehe werden Platzhalter) und der Schichtwechsel Code. Bambu Drucker sind fest eingebaut. Code: src/import-gcode.js, Tests test/import.test.js.
