import { spiralVaseModel } from './spiral-vase.js';
import { pinSupportModel } from './pin-support.js';
import { hexAdapterModel } from './hex-adapter.js';
import { starBridgesModel } from './star-bridges.js';
import { stemCalibModel, stemTiltCalibModel } from './stem-calib.js';
import { pearlStemsModel, pearlStems2Model } from './pearl-stems.js';
import { meshRingModel } from './mesh-ring.js';
import { rampCalibModel } from './ramp-calib.js';
import { lampPlateModel } from './lamp-plate.js';
import { wireprintModel } from './wireprint.js';
import { meshVaseModel, laceVaseModel, calibStrandModel, calibJoinModel, calibTempModel, calibUpModel, calibLandModel, overhangModel } from './strand-wall.js';

export const MODELS = Object.freeze({
  'spiral-vase': spiralVaseModel,
  'pin-support': pinSupportModel,
  'hex-adapter': hexAdapterModel,
  'star-bridges': starBridgesModel,
  'mesh-ring': meshRingModel,
  'mesh-vase': meshVaseModel,
  'lace-vase': laceVaseModel,
  'kalib-strang': calibStrandModel,
  'kalib-fuss': calibJoinModel,
  'kalib-auf': calibUpModel,
  'kalib-naht': calibLandModel,
  'ueberhang': overhangModel,
  'kalib-temp': calibTempModel,
  'kalib-stiel': stemCalibModel,
  'kalib-stiel-schraeg': stemTiltCalibModel,
  'kalib-perlen': pearlStemsModel,
  'kalib-perlen-2': pearlStems2Model,
  'kalib-rampe': rampCalibModel,
  'lamp-plate': lampPlateModel,
  wireprint: wireprintModel
});

const ALIASES = Object.freeze({
  vase: 'spiral-vase',
  spiralvase: 'spiral-vase',
  form: 'spiral-vase',
  pin: 'pin-support',
  'pin-support-challenge': 'pin-support',
  pinsupport: 'pin-support',
  hex: 'hex-adapter',
  hexadapter: 'hex-adapter',
  stern: 'star-bridges',
  star: 'star-bridges',
  mesh: 'mesh-vase',
  lace: 'lace-vase',
  meshring: 'mesh-ring',
  kalibrierung: 'kalib-strang',
  perlen: 'kalib-perlen',
  fussplatte: 'lamp-plate',
  drahtgitter: 'wireprint'
});

export function getModel(name) {
  const key = ALIASES[String(name).toLowerCase()] || String(name).toLowerCase();
  const m = MODELS[key];
  if (!m) throw new Error(`Unbekanntes Modell: ${name}. Vorhanden: ${Object.keys(MODELS).join(', ')}`);
  return m;
}

export const modelNames = () => Object.keys(MODELS);
