export const VERSION = '0.5 public beta';

export function deepFreeze(obj) {
  if (obj && typeof obj === 'object' && !Object.isFrozen(obj)) {
    Object.freeze(obj);
    for (const v of Object.values(obj)) deepFreeze(v);
  }
  return obj;
}

export const FILAMENT_DIAMETER = 1.75;
export const FILAMENT_AREA = Math.PI * (FILAMENT_DIAMETER / 2) ** 2;

export const LIMITS = deepFreeze({
  testModeMaxLayers: 150,
  testModeMaxSegments: 100000,
  warnPrintMinutes: 30,
  sliceupMaxFlow: 12,
  minExtrudeSpeed: 0.1,
  minFeed: 0.01,
  feedRoundingWarn: 0.02,
  stationaryWarnVolume: 5,
  maxNozzleTemp: 300,
  retractMinTravel: 1,
  zEndClearance: 0.5,
  zParkClearance: 100,
  zParkLowDelta: 2,
  zEndMinClearance: 2,
  endBboxMargin: 2,
  travelCorridorRadius: 2,
  travelClearance: 1,
  headRadius: 10,
  headClearance: 3,
  firstTravelMinZ: 2,
  heightGridCell: 1,
  minLayerTime: 6,
  minLayerTimeH2: 2,
  minExtrudeTemp: 150,
  tempOverMaterial: 20,
  maxAccel: 50000,
  maxSpeed: 1000,
  minTravelSpeed: 1,
  zFeedRange: [60, 30000],
  maxRetractLen: 15,
  maxRetractSpeed: 150,
  maxHop: 5,
  maxDwell: 600,
  stationaryMaxVolume: 50
});

export const DEFAULT_PREP_TIME_SEC = 6 * 60;

export const MATERIALS = deepFreeze({
  PLA: {
    type: 'PLA',
    filamentIds: 'GFL99',
    density: 1.24,
    maxFlow: 8,
    refMaxVolumetricSpeed: 12,
    nozzleTemp: 220,
    tempRange: [190, 240],
    plateTemps: { cool: 35, eng: 0, hot: 60, textured: 65, supertack: 45 },
    cooling: {
      additional_cooling_fan_speed: '70', close_fan_the_first_x_layers: '1', fan_cooling_layer_time: '80',
      fan_max_speed: '80', fan_min_speed: '60', full_fan_speed_layer: '0', overhang_fan_speed: '100',
      overhang_fan_threshold: '50%', reduce_fan_stop_start_freq: '1', slow_down_layer_time: '8', slow_down_min_speed: '20'
    }
  },
  PETG: {
    type: 'PETG',
    filamentIds: 'GFG99',
    density: 1.27,
    maxFlow: 8,
    refMaxVolumetricSpeed: 8,
    nozzleTemp: 255,
    tempRange: [220, 270],
    plateTemps: { cool: 0, eng: 70, hot: 70, textured: 70, supertack: 70 },
    cooling: {
      additional_cooling_fan_speed: '0', close_fan_the_first_x_layers: '3', fan_cooling_layer_time: '30',
      fan_max_speed: '90', fan_min_speed: '40', full_fan_speed_layer: '0', overhang_fan_speed: '90',
      overhang_fan_threshold: '10%', reduce_fan_stop_start_freq: '1', slow_down_layer_time: '12', slow_down_min_speed: '20'
    }
  },
  ABS: {
    type: 'ABS',
    filamentIds: 'GFB99',
    density: 1.04,
    maxFlow: 8,
    refMaxVolumetricSpeed: 15,
    nozzleTemp: 270,
    tempRange: [240, 280],
    plateTemps: { cool: 0, eng: 90, hot: 90, textured: 90, supertack: 0 },
    chamberTemp: 60,
    cooling: {
      additional_cooling_fan_speed: '0', close_fan_the_first_x_layers: '3', fan_cooling_layer_time: '30',
      fan_max_speed: '80', fan_min_speed: '10', full_fan_speed_layer: '0', overhang_fan_speed: '80',
      overhang_fan_threshold: '25%', reduce_fan_stop_start_freq: '1', slow_down_layer_time: '3', slow_down_min_speed: '20'
    }
  },
  ASA: {
    type: 'ASA',
    filamentIds: 'GFB98',
    density: 1.05,
    maxFlow: 8,
    refMaxVolumetricSpeed: 18,
    nozzleTemp: 270,
    tempRange: [240, 280],
    plateTemps: { cool: 0, eng: 100, hot: 100, textured: 100, supertack: 0 },
    chamberTemp: 60,
    cooling: {
      additional_cooling_fan_speed: '0', close_fan_the_first_x_layers: '3', fan_cooling_layer_time: '35',
      fan_max_speed: '35', fan_min_speed: '25', full_fan_speed_layer: '0', overhang_fan_speed: '80',
      overhang_fan_threshold: '25%', reduce_fan_stop_start_freq: '1', slow_down_layer_time: '12', slow_down_min_speed: '20'
    }
  },
  TPU: {
    type: 'TPU',
    base: 'PLA',
    filamentIds: 'GFU99',
    density: 1.22,
    maxFlow: 3.2,
    refMaxVolumetricSpeed: 3.2,
    nozzleTemp: 240,
    tempRange: [200, 250],
    flushTemp: 240,
    retract: { len: 0.4, speed: 20 },
    plateTemps: { cool: 35, eng: 35, hot: 35, textured: 35, supertack: 35 },
    cooling: {
      additional_cooling_fan_speed: '70', close_fan_the_first_x_layers: '1', fan_cooling_layer_time: '100',
      fan_max_speed: '100', fan_min_speed: '100', full_fan_speed_layer: '0', overhang_fan_speed: '100',
      overhang_fan_threshold: '95%', reduce_fan_stop_start_freq: '1', slow_down_layer_time: '8', slow_down_min_speed: '10'
    }
  }
});

export const baseMaterial = mat => (MATERIALS[mat] && MATERIALS[mat].base) || mat;

export const A1_MACHINE_LIMITS = deepFreeze([
  ['machine_max_acceleration_e', '5000,5000'],
  ['machine_max_acceleration_extruding', '12000,12000'],
  ['machine_max_acceleration_retracting', '5000,5000'],
  ['machine_max_acceleration_travel', '9000,9000'],
  ['machine_max_acceleration_x', '12000,12000'],
  ['machine_max_acceleration_y', '12000,12000'],
  ['machine_max_acceleration_z', '1500,1500'],
  ['machine_max_jerk_e', '3,3'],
  ['machine_max_jerk_x', '9,9'],
  ['machine_max_jerk_y', '9,9'],
  ['machine_max_jerk_z', '3,3'],
  ['machine_max_speed_e', '30,30'],
  ['machine_max_speed_x', '500,200'],
  ['machine_max_speed_y', '500,200'],
  ['machine_max_speed_z', '30,30']
]);

export const STUDIO_BED_TYPES = Object.freeze(['Cool Plate', 'Engineering Plate', 'High Temp Plate', 'Textured PEI Plate', 'Supertack Plate']);

export const PLATES = Object.freeze({
  'Textured PEI Plate': 'textured',
  'High Temp Plate': 'hot',
  'Cool Plate': 'cool',
  'Engineering Plate': 'eng',
  'Supertack Plate': 'supertack'
});

export const PLATE_ALIASES = Object.freeze({
  textured: 'Textured PEI Plate',
  'textured pei': 'Textured PEI Plate',
  pei: 'Textured PEI Plate',
  smooth: 'High Temp Plate',
  hot: 'High Temp Plate',
  hightemp: 'High Temp Plate',
  'high temp': 'High Temp Plate',
  cool: 'Cool Plate',
  eng: 'Engineering Plate',
  engineering: 'Engineering Plate',
  supertack: 'Supertack Plate',
  'cool plate supertack': 'Supertack Plate',
  'cool plate (supertack)': 'Supertack Plate'
});

export const DEFAULT_PLATE = 'Textured PEI Plate';

export const BAMBU_ROLES = Object.freeze([
  'Inner wall', 'Outer wall', 'Overhang wall', 'Sparse infill', 'Floating vertical shell',
  'Internal solid infill', 'Top surface', 'Bottom surface', 'Ironing', 'Support ironing',
  'Bridge', 'Gap infill', 'Skirt', 'Brim', 'Support', 'Support interface',
  'Support transition', 'Prime tower', 'Custom', 'Multiple', 'Flush'
]);

export const NOZZLE_LAYER_LIMITS = deepFreeze({
  '0.4': { min: 0.08, max: 0.28 },
  '0.6': { min: 0.12, max: 0.42 },
  '0.8': { min: 0.16, max: 0.56 }
});
