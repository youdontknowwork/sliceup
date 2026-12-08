import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { deflateRawSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { generate, getModel, modelNames, VERSION } from './src/index.js';
import { importPrinterFile } from './src/import-gcode.js';
import { fmtDuration } from './src/format.js';
import { buildX2D3mf, canBuildX2D3mf, x2d3mfUntested, X2D_3MF_TEMPLATE_FILES, buildA1mini3mf, canBuildA1mini3mf, a1mini3mfUntested, A1MINI_3MF_TEMPLATE_FILES, threeMfKind, buildShell3mf, canBuildShell3mf, SHELL_3MF_KINDS } from './src/threemf.js';
import { encodePNG, renderPathView } from './src/png.js';

const HERE = dirname(fileURLToPath(import.meta.url));

const HELP = `sliceup ${VERSION}: Bahngenerator fuer non planaren Druck (Bambu Lab Drucker, RatRig V-Core 4 500 und eigene Drucker per Import)

Aufruf:
  node cli.js <modell> [Optionen]

Modelle: ${modelNames().join(', ')} (Kurzname: pin)

Eigener Drucker: node cli.js drucker-import --gcode teil.gcode [--name "Name"] [--out profil.json]
  liest einen fertig geslicten G-Code (OrcaSlicer, PrusaSlicer, SuperSlicer, Cura) und
  schreibt ein Druckerprofil; dann --printer profil.json

Optionen:
  --printer <A1|A1MINI|BAMBU_A2L|BAMBU_X2D|BAMBU_X2DR|P1S|BAMBU_P2S|BAMBU_X1C|H2S|BAMBU_H2D|BAMBU_H2C|RATRIG_VC4_500>
                            Drucker (auch "a1mini", "A1M", "a1-mini"), Standard A1;
                            X2D linke Duese: BAMBU_X2D (x2d), rechte: BAMBU_X2DR (x2dr);
                            RatRig V-Core 4 500 mit 2.4 Duese (Klipper): ratrig
  --nozzle <0.4|0.6|0.8>    Duese, Standard 0.4
  --material <PLA|PETG|TPU> Material, Standard PLA (TPU: Vorlagen von PLA abgeleitet,
                            in Studio die externe Spule zuordnen)
  --plate <Name>            Platte: textured (Standard), smooth, cool, eng, supertack
  --preset <original|v2|xl|martini>  Pin Support Voreinstellung: original (FullControl), v2 (weniger Fuss,
                            dickerer Uebergang, Abstreifen am Ende) oder xl
                            (XL Druck: Pin 3 mm, 50 mm hoch, Trichter r 30 mm)
  --pin-diameter <mm>       Pin Durchmesser, Standard 1.2
  --pin-flow <mm3/s>        Volumenstrom im Pin, Standard 0.1885 (wie Original)
  --pin-height <mm>         Pin Hoehe, Standard 20
  --nozzle-temp <Grad>      Duesentemperatur (Standard PLA 210, PETG 255)
  --bed-temp <Grad>         Betttemperatur (Standard PLA 50, PETG 70)
  --param name=wert         beliebiger Modellparameter, mehrfach erlaubt
  --out <datei.gcode>       Ausgabe, Standard out/<modell>_<drucker>_<duese>_<material>.gcode
  --profiles <ordner>       Ordner mit den Druckerprofilen (Standard: SLICEUP_PROFILES,
                            ./druckerprofile)
  --no-testmode             Grenzen des Testmodus (150 Schichten, 100000 Segmente) abschalten
  --strip-ams               AMS Bloecke aus Start und Endcode entfernen (Standard: drin lassen)
  --no-detection            Bambu Ueberwachungen aus (Spaghetti M981, Masse M1007,
                            Filamentende M412, Verhedderung M620.3)
  --format <auto|gcode|3mf> Ausgabe: auto (Standard) schreibt fuer X2D, A2L und A1 mini eine .gcode.3mf
                            (in Studio unter Vorbereiten hineinziehen), sonst .gcode
  --aux-fan <Prozent>       X2D Hilfsluefter (Seite, Kammer); Standard: wie das Modell
                            (Strangmodelle 0) oder Bambu Automatik
  --right-nozzle <mm>       X2D: Duese auf der rechten Seite fuer die .gcode.3mf
                            (Standard gleich wie --nozzle)
  --json                    Statistik als JSON ausgeben
  --help                    diese Hilfe
`;

const PRINTER_ALIASES = {
  ratrig: 'RATRIG_VC4_500', 'vc4': 'RATRIG_VC4_500',
  a1: 'A1', a1mini: 'A1MINI', 'a1-mini': 'A1MINI', 'a1_mini': 'A1MINI', a1m: 'A1MINI', 'a1 mini': 'A1MINI',
  a2l: 'BAMBU_A2L', 'bambu-a2l': 'BAMBU_A2L',
  x2d: 'BAMBU_X2D', 'x2d-links': 'BAMBU_X2D', x2dl: 'BAMBU_X2D', x2dr: 'BAMBU_X2DR', 'x2d-rechts': 'BAMBU_X2DR'
};

export function parseArgs(argv) {
  const out = { model: null, params: {}, flags: {} };
  const takesValue = new Set(['printer', 'nozzle', 'material', 'plate', 'preset', 'pin-diameter', 'pin-flow', 'pin-height',
    'nozzle-temp', 'bed-temp', 'param', 'out', 'profiles', 'format', 'aux-fan', 'right-nozzle', 'gcode', 'name']);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      let name = a.slice(2), value = null;
      const eq = name.indexOf('=');
      if (eq >= 0) { value = name.slice(eq + 1); name = name.slice(0, eq); }
      if (takesValue.has(name)) {
        if (value == null) {
          value = argv[++i];
          if (value == null) throw new Error(`Option --${name} braucht einen Wert`);
        }
        if (name === 'param') {
          const k = value.indexOf('=');
          if (k < 1) throw new Error(`--param erwartet name=wert, bekommen: ${value}`);
          out.params[value.slice(0, k)] = parseValue(value.slice(k + 1));
        } else out.flags[name] = value;
      } else if (['no-testmode', 'strip-ams', 'no-detection', 'json', 'help'].includes(name)) {
        out.flags[name] = true;
      } else {
        throw new Error(`Unbekannte Option: --${name}`);
      }
    } else if (!out.model) {
      out.model = a;
    } else {
      throw new Error(`Unerwartetes Argument: ${a}`);
    }
  }
  return out;
}

function parseValue(v) {
  if (v === 'true') return true;
  if (v === 'false') return false;
  if (/^\s*[\[{]/.test(v)) { try { return JSON.parse(v); } catch { throw new Error(`--param: kein gueltiges JSON: ${v.slice(0, 60)}`); } }
  const n = Number(v);
  return v.trim() !== '' && Number.isFinite(n) ? n : v;
}

function num(flags, name) {
  if (flags[name] == null) return undefined;
  const n = Number(flags[name]);
  if (!Number.isFinite(n)) throw new Error(`--${name}: ${flags[name]} ist keine Zahl`);
  return n;
}

export function printerKey(name) {
  const k = String(name || 'A1').trim();
  return PRINTER_ALIASES[k.toLowerCase()] || k.toUpperCase();
}

export function findProfilesDir(explicit) {
  const candidates = [explicit, process.env.SLICEUP_PROFILES, join(HERE, 'druckerprofile')]
    .filter(Boolean);
  for (const c of candidates) if (existsSync(join(c, 'A1.json'))) return c;
  return explicit || candidates[candidates.length - 1];
}

export function loadProfile(dir, key) {
  const file = join(dir, `${key}.json`);
  if (!existsSync(file)) throw new Error(`Druckerprofil nicht gefunden: ${file}`);
  return JSON.parse(readFileSync(file, 'utf8'));
}

const safeName = s => String(s || '').replace(/[^A-Za-z0-9_-]+/g, '_').replace(/^[_-]+|[_-]+$/g, '').slice(0, 60) || 'drucker';

export function defaultOutName(model, printer, nozzle, material) {
  return `${safeName(model.replace(/-/g, '_'))}_${safeName(printer).toLowerCase()}_${Number(nozzle).toFixed(1)}_${safeName(material).toLowerCase()}.gcode`;
}

async function runImport(f, log, err) {
  if (!f.gcode) { err('Fehler: --gcode <datei> fehlt'); return 2; }
  let r;
  try {
    r = await importPrinterFile(readFileSync(resolve(f.gcode)), { name: f.name || null });
  } catch (e) { err(`Fehler: ${e.message}`); return 2; }
  const out = resolve(f.out || join(HERE, 'out', `${safeName(r.profile.schluessel)}.json`));
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify(r.profile, null, 1) + '\n');
  const x = r.found;
  log(`Druckerprofil aus ${x.generator}: ${x.name}`);
  log(`  Firmware ${x.flavor}, Duese ${x.nozzle} mm, Bauraum ${x.bed}, Z Offset ${x.zOffset}, Rueckzug ${x.retract}`);
  log(`  Temperaturen aus der Datei: Duese ${x.nozzleTemp ?? '?'}, Bett ${x.bedTemp ?? '?'} (${x.material || 'Material ?'}), Volumenstrom max ${x.maxFlow ?? 'Standard'}`);
  log(`  Startcode ${x.startLines} Zeilen, Endcode ${x.endLines} Zeilen${x.layerGcode ? `, pro Schicht: ${x.layerGcode}` : ''}`);
  for (const n of r.notes) log(`  Hinweis: ${n}`);
  for (const w of r.warnings) log(`  Warnung: ${w}`);
  log(`  Datei: ${out} (verwenden mit --printer ${out})`);
  return 0;
}

export function run(argv, log = console.log, err = console.error) {
  let args;
  try {
    args = parseArgs(argv);
  } catch (e) {
    err(`Fehler: ${e.message}\n`);
    err(HELP);
    return 2;
  }
  if (args.flags.help || !args.model) {
    log(HELP);
    return args.flags.help ? 0 : 2;
  }
  const f = args.flags;
  if (args.model === 'drucker-import') return runImport(f, log, err);
  let result, outFile;
  try {
    const model = getModel(args.model);
    const fromFile = /\.json$/i.test(String(f.printer || ''));
    const profile = fromFile ? JSON.parse(readFileSync(resolve(f.printer), 'utf8')) : loadProfile(findProfilesDir(f.profiles), printerKey(f.printer));
    const printer = fromFile ? profile.schluessel : printerKey(f.printer);
    const material = String(f.material || 'PLA').toUpperCase();
    const nozzle = num(f, 'nozzle') ?? (Array.isArray(profile.duesen) && profile.duesen.length === 1 ? Number(profile.duesen[0]) : 0.4);
    const params = { ...args.params };
    if (f.preset != null) params.preset = f.preset;
    if (f['pin-diameter'] != null) params.pinDiameter = num(f, 'pin-diameter');
    if (f['pin-flow'] != null) params.pinFlowRate = num(f, 'pin-flow');
    if (f['pin-height'] != null) params.pinHeight = num(f, 'pin-height');
    if (f['nozzle-temp'] != null) params.nozzleTemp = num(f, 'nozzle-temp');
    if (f['bed-temp'] != null) params.bedTemp = num(f, 'bed-temp');
    result = generate({
      printerProfile: profile, nozzle, material, plate: f.plate, model, params,
      options: { testMode: !f['no-testmode'], stripAms: !!f['strip-ams'], detection: !f['no-detection'], auxFan: num(f, 'aux-fan') }
    });
    outFile = resolve(f.out || join(HERE, 'out', defaultOutName(model.name, printer, nozzle, material)));
  } catch (e) {
    err(`Fehler: ${e.message}`);
    return 2;
  }

  const s = result.stats;
  if (f.json) {
    log(JSON.stringify({ ok: result.ok, file: result.ok ? outFile : null, stats: s, errors: result.errors, warnings: result.warnings, infos: result.infos }, null, 2));
  } else {
    log(`sliceup ${VERSION}: ${s.model} fuer ${s.printerName} (${s.printer}), Duese ${s.nozzle}, ${s.material}, ${s.plate}`);
    log(`  Temperaturen: Duese ${s.nozzleTemp} Grad, Bett ${s.bedTemp} Grad`);
    log(`  Schichten: ${s.layers}, Segmente: ${s.segments} (${s.extrusionSegments} Extrusion, ${s.travelSegments} Fahrt)`);
    log(`  Filament: ${s.filamentLength.toFixed(2)} mm, ${s.filamentVolume.toFixed(2)} mm3, ${s.filamentWeight.toFixed(2)} g`);
    log(`  Hoehe: ${s.top != null ? s.top.toFixed(3) : '?'} mm, Volumenstrom max ${s.maxFlowRate.toFixed(2)} von ${s.maxFlowLimit} mm3/s`);
    log(`  Zeit: Bahn ${fmtDuration(s.pathSec)}, mit Vorbereitung ${fmtDuration(s.totalSec)} (${s.estMinutes.toFixed(1)} min)`);
    for (const w of result.warnings) log(`  Warnung: ${w.message}`);
    for (const i of result.infos) log(`  Hinweis: ${i.message}`);
    for (const e of result.errors) err(`  FEHLER: ${e.message}`);
  }
  if (!result.ok) {
    err('Keine Datei geschrieben: Sicherheitspruefung fehlgeschlagen.');
    return 1;
  }
  const format = String(f.format || 'auto').toLowerCase();
  if (!['auto', 'gcode', '3mf'].includes(format)) { err(`Fehler: --format ${f.format} unbekannt (auto, gcode, 3mf)`); return 2; }
  const kind = threeMfKind(s);
  const shell = SHELL_3MF_KINDS.includes(kind);
  const want3mf = format === '3mf' || (format === 'auto' && kind != null && kind !== 'a1' && !shell);
  mkdirSync(dirname(outFile), { recursive: true });
  if (want3mf) {
    const why = shell ? canBuildShell3mf(s) : ['a1mini', 'a1', 'a2l'].includes(kind) ? canBuildA1mini3mf(s) : canBuildX2D3mf(s);
    if (why) { err(`Fehler: .gcode.3mf nicht moeglich: ${why}`); return 2; }
    const file = outFile.endsWith('.gcode') ? outFile + '.3mf' : outFile;
    const otherNozzle = num(f, 'right-nozzle') ?? null;
    writeFileSync(file, make3mf(result, { otherNozzle }));
    if (!f.json) {
      for (const u of shell ? ['Huelle aus dem eigenen Export, am Drucker noch nicht erprobt'] : ['a1mini', 'a1', 'a2l'].includes(kind) ? a1mini3mfUntested(s) : x2d3mfUntested(s, otherNozzle)) log(`  Hinweis: ${u}`);
      log(`  Datei: ${file} (.gcode.3mf mit ${s.lines} Zeilen G-Code, in Studio unter Vorbereiten hineinziehen)`);
    }
    return 0;
  }
  writeFileSync(outFile, result.gcode);
  if (!f.json) log(`  Datei: ${outFile} (${s.lines} Zeilen)`);
  return 0;
}

export function make3mf(result, { otherNozzle = null, color } = {}) {
  const kind = threeMfKind(result.stats), a1m = ['a1mini', 'a1', 'a2l'].includes(kind);
  const deflate = d => deflateRawSync(d, { level: 9 });
  const shell = SHELL_3MF_KINDS.includes(kind);
  const dir = join(HERE, 'vorlagen', `${kind}_3mf`);
  const template = {};
  if (shell) for (const [n, v] of Object.entries(JSON.parse(readFileSync(join(HERE, 'web', `${kind}_3mf.json`), 'utf8')))) template[n] = v && v.b64 ? Buffer.from(v.b64, 'base64') : v;
  else for (const n of a1m ? A1MINI_3MF_TEMPLATE_FILES : X2D_3MF_TEMPLATE_FILES) template[n] = readFileSync(join(dir, n));
  const view = size => encodePNG(size, size, renderPathView(result.segments, { size }), { deflate });
  const plate = view(512);
  const images = { plate, small: view(128), top: plate };
  if (shell) return buildShell3mf({ gcode: result.gcode, stats: result.stats, template, images, deflate });
  if (a1m) return buildA1mini3mf({ gcode: result.gcode, stats: result.stats, template, images, deflate });
  return buildX2D3mf({ gcode: result.gcode, stats: result.stats, template, images, deflate, otherNozzle, ...(color ? { color } : {}) });
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) { const rc = run(process.argv.slice(2)); if (rc && typeof rc.then === "function") rc.then(c => { process.exitCode = c; }); else process.exitCode = rc; }
