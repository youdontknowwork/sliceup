import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inflateRawSync, deflateRawSync } from 'node:zlib';
import { crc32, writeZip } from '../src/zip.js';
import { md5Hex } from '../src/md5.js';
import { encodePNG } from '../src/png.js';
import { canBuildX2D3mf, filamentColor, plateBedType } from '../src/threemf.js';
import { run } from '../cli.js';
import { mkdtempSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const enc = new TextEncoder();

function readZip(buf) {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const eocd = buf.length - 22;
  assert.equal(dv.getUint32(eocd, true), 0x06054b50);
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const out = {};
  for (let i = 0; i < count; i++) {
    const method = dv.getUint16(p + 10, true), crc = dv.getUint32(p + 16, true);
    const csize = dv.getUint32(p + 20, true), nlen = dv.getUint16(p + 28, true);
    const off = dv.getUint32(p + 42, true);
    const name = new TextDecoder().decode(buf.subarray(p + 46, p + 46 + nlen));
    const lnlen = dv.getUint16(off + 26, true);
    const body = buf.subarray(off + 30 + lnlen, off + 30 + lnlen + csize);
    const data = method === 8 ? new Uint8Array(inflateRawSync(body)) : body;
    assert.equal(crc32(data), crc, `CRC ${name}`);
    out[name] = data;
    p += 46 + nlen;
  }
  return out;
}

test('CRC32 und MD5 Pruefwerte', () => {
  assert.equal(crc32(enc.encode('123456789')), 0xCBF43926);
  assert.equal(md5Hex(enc.encode('')), 'D41D8CD98F00B204E9800998ECF8427E');
  assert.equal(md5Hex(enc.encode('The quick brown fox jumps over the lazy dog')), '9E107D9D372BB6826BD81D3542A419D6');
  assert.equal(md5Hex(new Uint8Array(1000).fill(97)), 'CABE45DCC9AE5B66BA86600CCA6B8BA8');
});

test('ZIP mit und ohne Kompression lesbar', () => {
  const entries = [{ name: 'a.txt', data: 'hallo '.repeat(100) }, { name: 'b/c.bin', data: new Uint8Array([1, 2, 3]), store: true }];
  for (const deflate of [null, d => deflateRawSync(d)]) {
    const z = readZip(writeZip(entries, { deflate }));
    assert.equal(new TextDecoder().decode(z['a.txt']), 'hallo '.repeat(100));
    assert.deepEqual([...z['b/c.bin']], [1, 2, 3]);
  }
});

test('PNG Kopf und Groesse', () => {
  const png = encodePNG(3, 2, new Uint8Array(3 * 2 * 4).fill(200));
  assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  const dv = new DataView(png.buffer);
  assert.equal(dv.getUint32(16), 3);
  assert.equal(dv.getUint32(20), 2);
});

test('X2D: CLI schreibt .gcode.3mf mit passendem G-Code, MD5 und Filament', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sliceup-3mf-'));
  const out = join(dir, 'pin.gcode');
  const code = run(['pin', '--printer', 'x2d', '--preset', 'v2', '--out', out], () => {}, () => {});
  assert.equal(code, 0);
  assert.ok(!existsSync(out));
  const z = readZip(new Uint8Array(readFileSync(out + '.3mf')));
  const g = z['Metadata/plate_1.gcode'];
  assert.ok(new TextDecoder().decode(g).includes('; MACHINE_START_GCODE_END'));
  assert.equal(new TextDecoder().decode(z['Metadata/plate_1.gcode.md5']), md5Hex(g));
  const si = new TextDecoder().decode(z['Metadata/slice_info.config']);
  assert.match(si, /<filament id="1" tray_info_idx="GFL99" type="PLA"/);
  assert.doesNotMatch(si, /filament id="3"/);
  assert.match(si, /layer_ranges="0 40"/);
  const ps = JSON.parse(new TextDecoder().decode(z['Metadata/project_settings.config']));
  assert.equal(ps.filament_type[0], 'PLA');
  assert.equal(Object.keys(z).length, 17);
  assert.deepEqual([...z['Metadata/top_1.png'].subarray(1, 4)], [80, 78, 71]);
});

test('A2L: CLI schreibt .gcode.3mf mit A2L Huelle, Duese 0.8 und Hub vor dem Endcode', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sliceup-a2l-'));
  const out = join(dir, 'lace.gcode');
  const code = run(['lace-vase', '--printer', 'a2l', '--nozzle', '0.8', '--param', 'height=12', '--out', out], () => {}, () => {});
  assert.equal(code, 0);
  const z = readZip(new Uint8Array(readFileSync(out + '.3mf')));
  const g = new TextDecoder().decode(z['Metadata/plate_1.gcode']);
  assert.match(g, /^M201 X12000 Y8000/m);
  assert.match(g, /^M620\.10 A0 F[\d.]+ H0\.8 T240 P\d+ S1$/m);
  assert.match(g, /^ *G150 T\d+$/m);
  const body = g.slice(g.indexOf('; sliceup toolpath start'), g.indexOf('; MACHINE_END_GCODE_START'));
  const layers = body.split('; CHANGE_LAYER').length - 1;
  assert.ok(layers > 1);
  assert.equal(body.match(/^M201 N1 Y8000$/gm).length, layers);
  assert.equal(body.match(/^M1007 L1$/gm).length, layers);
  const l1 = body.indexOf('M73 L1\n'), l2 = body.indexOf('M73 L2\n');
  assert.ok(body.indexOf('M204 S500') > l1 && body.indexOf('M204 S500') < l2);
  assert.ok(/M204 S\d+/.test(body.slice(l2, l2 + 400)) && !/M204 S500/.test(body.slice(l2)));
  const end = g.slice(g.indexOf('; MACHINE_END_GCODE_START'));
  assert.ok(end.indexOf('lift clear of the print') < end.indexOf('G150.2'));
  const si = new TextDecoder().decode(z['Metadata/slice_info.config']);
  assert.match(si, /printer_model_id" value="N9"/);
  assert.match(si, /nozzle_diameters" value="0.8"/);
  const ps = JSON.parse(new TextDecoder().decode(z['Metadata/project_settings.config']));
  assert.equal(ps.printer_settings_id, 'Bambu Lab A2L 0.8 nozzle');
});

for (const printer of ['x2d', 'a1mini', 'p1s']) {
  test(`${printer}: Platte, Duese, Rahmen und Version der .gcode.3mf folgen den Einstellungen`, () => {
    const dir = mkdtempSync(join(tmpdir(), 'sliceup-meta-'));
    const out = join(dir, 'm.gcode.3mf');
    const code = run(['lace-vase', '--printer', printer, '--nozzle', '0.8', '--material', 'PETG', '--plate', 'cool', '--param', 'height=12', '--format', '3mf', '--out', out], () => {}, () => {});
    assert.equal(code, 0);
    const z = readZip(new Uint8Array(readFileSync(out)));
    const dec = new TextDecoder();
    const pj = JSON.parse(dec.decode(z['Metadata/plate_1.json']));
    assert.equal(pj.bed_type, 'cool_plate');
    assert.equal(pj.nozzle_diameter, 0.8);
    assert.equal(pj.bbox_objects.length, 1);
    assert.deepEqual(pj.bbox_all, pj.bbox_objects[0].bbox);
    assert.ok(pj.bbox_all[0] > 30 && pj.bbox_all[2] - pj.bbox_all[0] < 150);
    const ps = JSON.parse(dec.decode(z['Metadata/project_settings.config']));
    assert.equal(ps.curr_bed_type, 'Cool Plate');
    const ver = dec.decode(z['Metadata/plate_1.gcode']).match(/^; BambuStudio (\S+)/m)[1];
    assert.match(dec.decode(z['Metadata/slice_info.config']), new RegExp(`Client-Version" value="${ver.replace(/\./g, '\\.')}"`));
    assert.match(dec.decode(z['3D/3dmodel.model']), new RegExp(`BambuStudio-${ver.replace(/\./g, '\\.')}<`));
  });
}

test('Filamentfarbe und Plattenname fuer die .gcode.3mf', () => {
  assert.equal(filamentColor('#4f8cf0'), '#4F8CF0');
  assert.equal(filamentColor('rot'), '#FFFFFF');
  assert.equal(plateBedType('Cool Plate'), 'cool_plate');
  assert.equal(plateBedType('High Temp Plate'), 'hot_plate');
  assert.equal(plateBedType('Engineering Plate'), 'eng_plate');
  assert.equal(plateBedType('Supertack Plate'), 'supertack_plate');
  assert.equal(plateBedType('Textured PEI Plate'), 'textured_plate');
});

test('3MF nur fuer erprobte Kombination', () => {
  assert.equal(canBuildX2D3mf({ printer: 'BAMBU_X2D', nozzle: 0.4, material: 'PLA' }), null);
  assert.match(canBuildX2D3mf({ printer: 'BAMBU_X2DR', nozzle: 0.4, material: 'PLA' }), /linke Duese/);
  assert.equal(canBuildX2D3mf({ printer: 'BAMBU_X2D', nozzle: 0.6, material: 'PLA' }), null);
  assert.equal(canBuildX2D3mf({ printer: 'BAMBU_X2D', nozzle: 0.8, material: 'TPU' }), null);
  assert.match(canBuildX2D3mf({ printer: 'BAMBU_X2D', nozzle: 0.2, material: 'PLA' }), /Duese 0.2/);
});
