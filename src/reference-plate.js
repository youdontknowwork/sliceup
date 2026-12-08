import { stlBytes } from './stl.js';

const FONT = {
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  I: ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
  C: ['01111', '10000', '10000', '10000', '10000', '10000', '01111'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01111', '10000', '10000', '10111', '10001', '10001', '01111'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000']
};

export const REFERENCE_PLATE = Object.freeze({ width: 100, depth: 36, base: 1.6, relief: 0.8, file: 'sliceup_printer_config.stl' });

function box(tris, x0, y0, z0, x1, y1, z1) {
  const p = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
  const quads = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
  for (const [a, b, c, d] of quads) tris.push(p[a], p[b], p[c], p[a], p[c], p[d]);
}

function textRuns(text, px, left, top) {
  const runs = [];
  [...text].forEach((ch, k) => {
    const g = FONT[ch];
    if (!g) throw new Error(`Zeichen ${ch} fehlt in der Schrift`);
    g.forEach((row, r) => {
      let c = 0;
      while (c < row.length) {
        if (row[c] !== '1') { c++; continue; }
        let e = c;
        while (e < row.length && row[e] === '1') e++;
        const x0 = left + (k * 6 + c) * px, y1 = top - r * px;
        runs.push([x0, y1 - px, x0 + (e - c) * px, y1]);
        c = e;
      }
    });
  });
  return runs;
}

export function referencePlateTris() {
  const { width: W, depth: D, base: B, relief: H } = REFERENCE_PLATE;
  const tris = [];
  box(tris, 0, 0, 0, W, D, B);
  const lines = [['SLICEUP', 2], ['PRINTER CONFIG', 1]];
  let top = D - 5;
  for (const [text, px] of lines) {
    const w = (text.length * 6 - 1) * px;
    for (const [x0, y0, x1, y1] of textRuns(text, px, (W - w) / 2, top)) box(tris, x0, y0, B - 0.4, x1, y1, B + H);
    top -= 7 * px + 4;
  }
  return tris;
}

export function referencePlateSTL() {
  return stlBytes(referencePlateTris()).bytes;
}
