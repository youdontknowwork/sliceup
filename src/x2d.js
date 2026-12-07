import { LIMITS, MATERIALS } from './constants.js';

export const isX2D = profile => profile && (profile.schluessel === 'BAMBU_X2D' || profile.schluessel === 'BAMBU_X2DR');

export function x2dExtruderIndex(profile) {
  if (profile.extruder === 'rechts' || profile.schluessel === 'BAMBU_X2DR') return 1;
  return 0;
}

export function x2dHeaters(profile) {
  const right = x2dExtruderIndex(profile) === 1;
  return { active: right ? 0 : 1, other: right ? 1 : 0 };
}

export const X2D_MACHINE_LIMITS = Object.freeze([
  'M201 X20000 Y20000 Z500 E30000',
  'M203 X1000 Y1000 Z20 E30',
  'M204 P20000 R30000 T20000',
  'M205 X9.00 Y9.00 Z3.00 E2.50',
  'M106 S0',
  'M106 P2 S0'
]);

const nf = v => String(+Number(v).toFixed(4));

export function retargetX2DTemps(tpl, refTemp, nozzleTemp) {
  let changed = 0;
  const nt = Math.round(nozzleTemp);
  const sub = (re, expect, value) => {
    tpl = tpl.replace(re, (m, head, num, tail = '') => {
      if (Number(num) !== expect) return m;
      changed++;
      return `${head}${value}${tail}`;
    });
  };
  sub(/^(\s*M104 S)(\d+)( A ; rise temp in advance)/gm, refTemp - 40, nt - 40);
  sub(/^(\s*M104 S)(\d+)( A[ \t]*)$/gm, refTemp - 80, nt - 80);
  sub(/^(\s*G150 T)(\d+)()/gm, refTemp, nt);
  sub(/^(\s*G383 O1 T)(\d+)()/gm, refTemp, nt);
  sub(/^(\s*G383\.3 T)(\d+)()/gm, refTemp, nt);
  let lFixed = 0;
  tpl = tpl.replace(/^(\s*M620\.17 T[01] S\S+ L)-1\b/gm, (m, head) => { lFixed++; return `${head}0`; });
  return { text: tpl, changed, lFixed };
}

export function x2dPlateTrim(tpl, plate, bedTemp) {
  const textured = plate === 'Textured PEI Plate';
  const hot = Number(bedTemp) > 70;
  const line = textured ? `G29.1 Z${hot ? '-0.003' : '0.002'} ; for Textured PEI Plate` : `G29.1 Z${hot ? '0.017' : '0.022'}`;
  let n = 0;
  const text = tpl.replace(/^(\s*)G29\.1 Z-?[\d.]+ ; for Textured PEI Plate[ \t]*$/m, (m, ind) => { n++; return ind + line; });
  return { text, changed: n, line };
}

export function x2dStartTail(profile) {
  const { other } = x2dHeaters(profile);
  const lines = ['; MACHINE_START_GCODE_END', 'M400'];
  if (other === 1) lines.push('M104 S0 T1 ; sliceup: linke Duese aus, gedruckt wird nur rechts');
  lines.push('; filament start gcode', ';VT0 H-1', 'G90', 'G21', 'M83 ; use relative distances for extrusion',
    'M981 S1 P20000 ;open spaghetti detector');
  return lines.join('\n');
}

export function x2dEndCode({ top, zMax = 256, retract = null }) {
  const cap = v => Math.min(Math.ceil(v * 1000 - 1e-6) / 1000, zMax);
  const lift1 = cap(top + LIMITS.zEndMinClearance);
  const lift2 = cap(top + 10);
  let park1, park2;
  if (80 - top / 2 > 0) {
    if (top + 80 - top / 2 < zMax) { park1 = top + 80 - top / 2; park2 = top + 78 - top / 2; }
    else { park1 = zMax; park2 = zMax; }
  } else if (top + 4 < zMax) { park1 = top + 4; park2 = top + 2; }
  else { park1 = zMax; park2 = zMax; }
  return [
    ...(retract ? [`G1 E-${nf(retract.len)} F${retract.speedF} ; sliceup: retract vor dem Endcode`] : []),
    '; close powerlost recovery',
    'M1003 S0',
    'M106 S0',
    'M106 P2 S0',
    'M981 S0 P20000 ; close spaghetti detector',
    '; FEATURE: Custom',
    '; MACHINE_END_GCODE_START',
    '; filament end gcode ',
    '',
    ';======== X2D end gcode ==========',
    ';===== 2026/05/18 =====',
    '',
    'M400 ; wait for buffer to clear',
    'G92 E0 ; zero the extruder',
    'M211 Z1',
    '',
    'G90',
    `G1 Z${nf(lift1)} F900 ; lower z a little`,
    'M1002 judge_flag timelapse_record_flag',
    'M622 J1',
    '    G150.3',
    '    M400 ; wait all motion done',
    '    M991 S0 P-1 ;end smooth timelapse at safe pos',
    '    M400 S5 ;wait for last picture to be taken',
    'M623  ;end of "timelapse_record_flag"',
    '',
    'G90',
    `G1 Z${nf(lift2)} F900 ; lower z a little`,
    '',
    'M140 S0 ; turn off bed',
    'M141 S0 ; turn off chamber heating',
    'M106 S0 ; turn off fan',
    'M106 P2 S0 ; turn off remote part cooling fan',
    'M106 P3 S0 ; turn off chamber cooling fan',
    'M106 P10 S0 ; turn off remote part1 cooling fan',
    '',
    '; pull back filament to AMS',
    'M620 S65279 B',
    '; M620.11 P1 L0 I65279 E-3',
    'T65279',
    'G150.1 F8000',
    'M621 S65279 B',
    '',
    'M620 S65535 B',
    '; M620.11 P1 L0 I65535 E-4',
    'T65535',
    'G150.1 F8000',
    'M621 S65535 B',
    '',
    'G150.3',
    '',
    'M104 S0 T0; turn off hotend',
    'M104 S0 T1; turn off hotend',
    '',
    'M400 ; wait all motion done',
    'M17 S',
    'M17 Z0.4 ; lower z motor current to reduce impact if there is something in the bottom',
    `G1 Z${nf(park1)} F600`,
    `G1 Z${nf(park2)}`,
    'M400 P100',
    'M17 R ; restore z current',
    '',
    'M220 S100  ; Reset feedrate magnitude',
    'M201.2 K1.0 ; Reset acc magnitude',
    'M73.2 R1.0 ;Reset left time magnitude',
    'M1002 set_gcode_claim_speed_level : 0',
    '',
    'M1015.3 S0 ;disable clog detect',
    'M1015.4 S0 K0 ;disable air printing detect',
    '',
    ';=====printer finish air purification=========',
    'M622.1 S0',
    'M1002 judge_flag print_finish_air_filt_flag',
    '',
    'M622 J1',
    'M1002 gcode_claim_action : 66',
    'M145 P1',
    'M106 P10 S255',
    'M400 S180',
    'M106 P10 S0',
    'M623',
    '',
    'M622 J2',
    'M1002 gcode_claim_action : 66',
    'M145 P0',
    'M106 P3 S255',
    'M400 S180',
    'M106 P3 S0',
    'M623',
    ';=====printer finish air purification=========',
    '',
    ';=====printer finish  sound=========',
    'M17',
    'M400 S1',
    'M1006 S1',
    'M1006 A53 B10 L50 C53 D10 M50 E53 F10 N50 ',
    'M1006 A57 B10 L50 C57 D10 M50 E57 F10 N50 ',
    'M1006 A0 B15 L0 C0 D15 M0 E0 F15 N0 ',
    'M1006 A53 B10 L50 C53 D10 M50 E53 F10 N50 ',
    'M1006 A57 B10 L50 C57 D10 M50 E57 F10 N50 ',
    'M1006 A0 B15 L0 C0 D15 M0 E0 F15 N0 ',
    'M1006 A48 B10 L50 C48 D10 M50 E48 F10 N50 ',
    'M1006 A0 B15 L0 C0 D15 M0 E0 F15 N0 ',
    'M1006 A60 B10 L50 C60 D10 M50 E60 F10 N50 ',
    'M1006 W',
    ';=====printer finish  sound=========',
    'M400',
    'M18'
  ].join('\n');
}

export function x2dFanConfig(entries, material, auxOverride = null, start = null, chamber = null) {
  const get = (k, d) => {
    const hit = (entries || []).find(([key]) => key === k);
    const v = hit ? parseFloat(String(hit[1]).split(',')[0]) : NaN;
    return Number.isFinite(v) ? v : d;
  };
  const aux = auxOverride != null ? Math.min(100, Math.max(0, auxOverride)) : null;
  return {
    closeFirst: start?.layers ?? get('close_additional_fan_first_x_layers', material === 'PETG' ? 3 : 1),
    firstFan: start?.fan ?? aux ?? get('first_x_layer_fan_speed', 40),
    fullLayer: start?.full ?? get('additional_fan_full_speed_layer', 0),
    auxFan: aux ?? get('additional_cooling_fan_speed', material === 'PETG' ? 0 : 70),
    lowVitrification: material !== 'PETG',
    heated: (MATERIALS[material]?.chamberTemp ?? 0) >= 40,
    allBbl: false,
    chamber: Array.isArray(chamber) && chamber.length === 2 ? chamber.map(Number) : null
  };
}

export function x2dLayerChangeLines(n, fc) {
  const out = [';======== X2D layer_change gcode ==========', ';===== 2026/07/01 ====='];
  const pwm = v => nf(v * 255 / 100);
  const maxAux = fc.auxFan;
  if (fc.heated) {
    if (n === 1) out.push('    ;not reset filter fan in first layer');
    if (n === Math.max(fc.closeFirst + 1, fc.fullLayer)) out.push('        ;not reset filter fan in Xth layer');
    if (n <= Math.max(fc.closeFirst + 1, fc.fullLayer)) out.push(';not reset fan');
    return out;
  }
  if (n <= fc.closeFirst) {
    out.push(`    M106 P2 S${pwm(fc.firstFan)}`, `\tM106 P10 S${pwm(fc.firstFan)}`, ';not reset fan');
  } else if (n < fc.fullLayer && fc.fullLayer > fc.closeFirst) {
    const v = fc.firstFan + (fc.auxFan - fc.firstFan) * (n - fc.closeFirst) / Math.max(fc.fullLayer - fc.closeFirst, 1);
    out.push(`    M106 P2 S${pwm(v)}`, `\tM106 P10 S${pwm(v)}`, ';not reset fan');
  } else if (n === Math.max(fc.closeFirst + 1, fc.fullLayer)) {
    out.push('    ;updata chamber autocooling in Xth layer');
    const u = nf(maxAux / 100);
    if (fc.chamber) {
      out.push(`            M142 P6 R${nf(fc.chamber[0])} S${nf(fc.chamber[1])} U${u} V1.0; sliceup exhaust autocooling`);
      out.push(`            M142 P1 R${nf(fc.chamber[0])} S${nf(fc.chamber[1])} U${u} V1.0 O45; sliceup chamber autocooling`);
      out.push(`    M106 P2 S${pwm(maxAux)}`, `\tM106 P10 S${pwm(maxAux)}`, '    M106 P3 S255');
    } else if (fc.lowVitrification) out.push(`            M142 P1 R30 S40 U${u} V1.0 O45; set PLA/TPU ND0.4 chamber autocooling`);
    else if (!fc.allBbl) out.push(`            M142 P1 R40 S45 U${u} V0.5 O50; set third-party PETG chamber `);
    else out.push(`                M142 P1 R50 S55 U${u} V0.5 O55; set PETG ND0.4 chamber autocooling`);
    out.push(';not reset fan');
  } else if (fc.chamber) {
    out.push(`    M106 P2 S${pwm(maxAux)}`, `\tM106 P10 S${pwm(maxAux)}`, '    M106 P3 S255');
  }
  return out;
}
