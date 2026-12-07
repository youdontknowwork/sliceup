import { MATERIALS, PLATES, NOZZLE_LAYER_LIMITS, A1_MACHINE_LIMITS, LIMITS } from './constants.js';
import { configBlockEntries, printerCode, nozzleKey, buildVolume } from './profile.js';

const PLATE_KEYS = ['cool', 'eng', 'hot', 'textured', 'supertack'];

function defaultPrintProfile(code, nk) {
  if (nk === '0.4') return `0.20mm Standard @BBL ${code}`;
  if (nk === '0.6') return `0.30mm Standard @BBL ${code} 0.6 nozzle`;
  if (nk === '0.8') return `0.40mm Standard @BBL ${code} 0.8 nozzle`;
  return `0.20mm Standard @BBL ${code} ${nk} nozzle`;
}

export function a1BaseEntries({ profile, nozzle, material, retract }) {
  const m = MATERIALS[material];
  const nk = nozzleKey(nozzle);
  const code = printerCode(profile);
  const bv = buildVolume(profile);
  const plate = profile.platte || bv;
  const lim = NOZZLE_LAYER_LIMITS[nk] || { min: 0.05, max: 2.4 };
  const printerName = profile.name || 'Bambu Lab A1';
  const pt = m.plateTemps;
  const r = retract || { len: 0.8, speedF: 1800, deSpeedF: 1800, hop: 0.4 };
  const extra = [
    ...A1_MACHINE_LIMITS.map(([k, v]) => [k, v]),
    ...Object.entries(m.cooling),
    ['auxiliary_fan', '0'],
    ['deretraction_speed', String(+(r.deSpeedF / 60).toFixed(3))],
    ['nozzle_height', '4.76'],
    ['retract_length_toolchange', '2'],
    ['retract_lift_above', '0'],
    ['retract_lift_below', String(bv.z - 1)],
    ['retract_restart_extra', '0'],
    ['retract_when_changing_layer', '0'],
    ['retraction_minimum_travel', String(LIMITS.retractMinTravel)],
    ['retraction_speed', String(+(r.speedF / 60).toFixed(3))]
  ];
  return [...a1CoreEntries({ profile, nozzle, material, retract, m, nk, code, bv, plate, lim, printerName, pt }), ...extra]
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
}

function a1CoreEntries({ material, retract, m, nk, code, bv, plate, lim, printerName, pt }) {
  return [
    ['bed_exclude_area', ''],
    ['bed_temperature_formula', 'by_first_filament'],
    ['bottom_shell_layers', '0'],
    ['bottom_shell_thickness', '0'],
    ['bottom_surface_pattern', 'monotonic'],
    ['brim_type', 'no_brim'],
    ['brim_width', '0'],
    ['cool_plate_temp', String(pt.cool)],
    ['cool_plate_temp_initial_layer', String(pt.cool)],
    ['curr_bed_type', 'Textured PEI Plate'],
    ['default_acceleration', '6000'],
    ['default_filament_colour', '""'],
    ['default_filament_profile', `"Bambu PLA Basic @BBL ${code}"`],
    ['default_print_profile', defaultPrintProfile(code, nk)],
    ['enable_pressure_advance', '0'],
    ['enable_support', '0'],
    ['eng_plate_temp', String(pt.eng)],
    ['eng_plate_temp_initial_layer', String(pt.eng)],
    ['extruder_clearance_dist_to_rod', '56.5'],
    ['extruder_clearance_height_to_lid', String(bv.z)],
    ['extruder_clearance_height_to_rod', '25'],
    ['extruder_clearance_max_radius', '73'],
    ['extruder_colour', '#018001'],
    ['extruder_max_nozzle_count', '1'],
    ['extruder_offset', '0x0'],
    ['extruder_printable_area', ''],
    ['extruder_type', 'Direct Drive'],
    ['extruder_variant_list', '"Direct Drive Standard"'],
    ['filament_colour', '#FFFFFF'],
    ['filament_colour_type', '2'],
    ['filament_density', String(m.density)],
    ['filament_diameter', '1.75'],
    ['filament_extruder_compatibility', '0'],
    ['filament_extruder_variant', '"Direct Drive Standard"'],
    ['filament_flow_ratio', '1'],
    ['filament_ids', m.filamentIds],
    ['filament_is_support', '0'],
    ['filament_map', '1'],
    ['filament_map_mode', 'Auto For Flush'],
    ['filament_max_volumetric_speed', String(m.refMaxVolumetricSpeed)],
    ['filament_settings_id', `"Generic ${material} @BBL ${code}"`],
    ['filament_type', material],
    ['filament_vendor', 'Generic'],
    ['first_layer_print_sequence', '0'],
    ['gcode_flavor', 'marlin'],
    ['hot_plate_temp', String(pt.hot)],
    ['hot_plate_temp_initial_layer', String(pt.hot)],
    ['initial_layer_line_width', '0.42'],
    ['initial_layer_print_height', '0.2'],
    ['initial_layer_speed', '50'],
    ['inner_wall_line_width', '0.42'],
    ['inner_wall_speed', '300'],
    ['layer_height', '0.2'],
    ['line_width', '0.42'],
    ['master_extruder_id', '1'],
    ['max_layer_height', String(lim.max)],
    ['min_layer_height', String(lim.min)],
    ['nozzle_diameter', nk],
    ['nozzle_temperature', String(m.nozzleTemp)],
    ['nozzle_temperature_initial_layer', String(m.nozzleTemp)],
    ['nozzle_temperature_range_high', String(m.tempRange[1])],
    ['nozzle_temperature_range_low', String(m.tempRange[0])],
    ['nozzle_type', nk === '0.4' ? 'stainless_steel' : 'hardened_steel'],
    ['nozzle_volume_type', 'Standard'],
    ['outer_wall_line_width', '0.42'],
    ['outer_wall_speed', '200'],
    ['physical_extruder_map', '0'],
    ['print_compatible_printers', `"${printerName} ${nk} nozzle"`],
    ['print_extruder_id', '1'],
    ['print_extruder_variant', '"Direct Drive Standard"'],
    ['print_sequence', 'by layer'],
    ['print_settings_id', defaultPrintProfile(code, nk)],
    ['printable_area', `0x0,${plate.x}x0,${plate.x}x${plate.y},0x${plate.y}`],
    ['printable_height', String(bv.z)],
    ['printer_extruder_id', '1'],
    ['printer_extruder_variant', '"Direct Drive Standard"'],
    ['printer_model', printerName],
    ['printer_settings_id', `${printerName} ${nk} nozzle`],
    ['printer_structure', 'i3'],
    ['printer_technology', 'FFF'],
    ['printer_variant', nk],
    ['required_nozzle_HRC', '3'],
    ['retraction_length', String(retract ? retract.len : 0.8)],
    ['single_extruder_multi_material', '1'],
    ['skirt_loops', '0'],
    ['sparse_infill_density', '0%'],
    ['spiral_mode', '1'],
    ['spiral_mode_smooth', '1'],
    ['supertack_plate_temp', String(pt.supertack)],
    ['supertack_plate_temp_initial_layer', String(pt.supertack)],
    ['textured_plate_temp', String(pt.textured)],
    ['textured_plate_temp_initial_layer', String(pt.textured)],
    ['top_shell_layers', '0'],
    ['top_shell_thickness', '0'],
    ['travel_speed', '700'],
    ['use_relative_e_distances', '1'],
    ['wall_filament', '0'],
    ['wall_loops', '1'],
    ['z_hop', String(retract ? retract.hop : 0.4)]
  ];
}

const fmt = v => String(+Number(v).toFixed(4));
const widenMax = v => alt => fmt(Math.max(parseFloat(alt) || 0, v));
const widenMin = v => alt => fmt(Math.min(Number.isFinite(parseFloat(alt)) ? parseFloat(alt) : Infinity, v));

export function buildOverrides({ profile, material, plate, info, retract, travelSpeed }) {
  const m = MATERIALS[material];
  const code = printerCode(profile);
  const activeKey = PLATES[plate];
  const plateTemp = key => alt => (key === activeKey || String(alt).trim() !== '0') ? String(info.bedTemp) : alt;
  const ov = {
    layer_height: fmt(info.layerHeight),
    initial_layer_print_height: fmt(info.firstLayerHeight),
    line_width: fmt(info.lineWidth),
    initial_layer_line_width: fmt(info.firstLineWidth),
    inner_wall_line_width: fmt(info.lineWidth),
    outer_wall_line_width: fmt(info.lineWidth),
    outer_wall_speed: fmt(info.speed),
    inner_wall_speed: fmt(info.speed),
    initial_layer_speed: fmt(info.firstLayerSpeed),
    nozzle_temperature: String(info.nozzleTemp),
    nozzle_temperature_initial_layer: String(info.firstNozzleTemp),
    nozzle_temperature_range_high: widenMax(info.maxNozzleTemp),
    nozzle_temperature_range_low: widenMin(info.minNozzleTemp),
    max_layer_height: widenMax(info.maxHeight),
    min_layer_height: widenMin(info.minHeight),
    filament_max_volumetric_speed: () => fmt(Math.max(info.flowLimit ?? m.refMaxVolumetricSpeed, info.maxFlowRate)),
    curr_bed_type: plate,
    filament_ids: m.filamentIds,
    filament_settings_id: alt => /^"?Generic (PLA|PETG)( @BBL |"?$)/.test(alt)
      ? alt.replace(/Generic (PLA|PETG)/, `Generic ${material}`)
      : `"Generic ${material} @BBL ${code}"`,
    filament_type: material,
    filament_vendor: 'Generic',
    filament_density: String(m.density),
    filament_flow_ratio: '1',
    print_settings_id: alt => alt.replace(/^("?)\d+\.\d+mm/, `$1${info.layerHeight.toFixed(2)}mm`),
    spiral_mode: '1',
    wall_loops: '1',
    sparse_infill_density: '0%',
    top_shell_layers: '0',
    top_shell_thickness: '0',
    bottom_shell_layers: '0',
    bottom_shell_thickness: '0',
    enable_support: '0',
    brim_type: 'no_brim',
    brim_width: '0',
    skirt_loops: '0',
    travel_speed: fmt(travelSpeed)
  };
  if (retract) {
    ov.retraction_length = fmt(retract.len);
    ov.z_hop = fmt(retract.hop);
    ov.retraction_speed = fmt(retract.speedF / 60);
    ov.deretraction_speed = fmt(retract.deSpeedF / 60);
  }
  for (const k of PLATE_KEYS) {
    ov[`${k}_plate_temp`] = plateTemp(k);
    ov[`${k}_plate_temp_initial_layer`] = plateTemp(k);
  }
  return ov;
}

export function applyOverrides(entries, ov, { extruders = 1, extruderIndex = 0 } = {}) {
  return entries.map(([k, v]) => {
    if (!Object.prototype.hasOwnProperty.call(ov, k)) return [k, v];
    const o = ov[k];
    const val = alt => (typeof o === 'function' ? o(String(alt)) : String(o));
    const parts = String(v).split(',');
    if (extruders > 1 && parts.length === extruders && !String(v).includes('"')) {
      parts[extruderIndex] = val(parts[extruderIndex]);
      return [k, parts.join(',')];
    }
    return [k, val(v)];
  });
}

export function extruderCount(entries) {
  const hit = entries.find(([k]) => k === 'nozzle_diameter');
  return hit ? String(hit[1]).split(',').length : 1;
}

export function buildConfigEntries({ profile, nozzle, material, plate, info, retract, travelSpeed }) {
  const ref = configBlockEntries(profile, nozzle, material);
  const base = ref || a1BaseEntries({ profile, nozzle, material, retract });
  const ov = buildOverrides({ profile, material, plate, info, retract, travelSpeed });
  const extruderIndex = profile.extruder === 'rechts' ? 1 : 0;
  return { entries: applyOverrides(base, ov, { extruders: extruderCount(base), extruderIndex }), source: ref ? 'profil' : 'a1-vorlage' };
}

export function renderConfigBlock(entries) {
  const lines = ['; CONFIG_BLOCK_START'];
  for (const [k, v] of entries) lines.push(`; ${k} = ${v}`);
  lines.push('; CONFIG_BLOCK_END');
  return lines.join('\n');
}
