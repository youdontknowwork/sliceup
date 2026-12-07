import { DEFAULT_PREP_TIME_SEC } from './constants.js';

export const moveTime = (length, feed) => (feed > 0 ? length / (feed / 60) : 0);

export function sumOpsTime(ops) {
  let t = 0;
  for (const op of ops) if (op.time) t += op.time;
  return t;
}

export function summarizeTime(ops, prepSec = DEFAULT_PREP_TIME_SEC) {
  const pathSec = sumOpsTime(ops);
  return { pathSec, prepSec, totalSec: pathSec + prepSec };
}

export const minutesLeft = sec => Math.max(0, Math.floor((sec + 0.5) / 60));

export function progress(elapsedSec, totalSec) {
  const p = totalSec > 0 ? Math.floor(100 * elapsedSec / totalSec + 1e-9) : 0;
  return { P: Math.min(99, Math.max(0, p)), R: minutesLeft(Math.max(0, totalSec - elapsedSec)) };
}
