function fehler(name) {
  throw new Error(`Wave Kern: ${name} muss eine endliche Zahl sein`);
}

function zahl(wert, name) {
  if (typeof wert !== 'number' || wert - wert !== 0) fehler(name);
}

function glatt(t) {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return t * t * (3 - 2 * t);
}

function welle(u, rund, flach) {
  const spitz = 1 - Math.abs(2 * u - 1);
  const bogen = 0.5 - 0.5 * Math.cos(2 * Math.PI * u);
  const h = spitz + (bogen - spitz) * rund;
  return Math.min(1, h / (1 - flach));
}

export function weich(t) {
  zahl(t, 't');
  return glatt(t);
}

export function felderProUmlauf(ganze) {
  if (!Number.isInteger(ganze) || ganze < 1) {
    throw new Error('Wave Kern: ganze muss eine ganze Zahl ab 1 sein');
  }
  return ganze + 0.5;
}

export function anlauf(hoehe, zone) {
  zahl(hoehe, 'hoehe');
  zahl(zone, 'zone');
  if (!(zone > 0)) return 1;
  let x = hoehe / zone;
  if (x < 0) x = 0;
  else if (x > 1) x = 1;
  return x * x;
}

export function reihenFaktor(startMin, g) {
  zahl(startMin, 'startMin');
  zahl(g, 'g');
  return startMin + (1 - startMin) * g;
}

export function eingriffAnlauf(hoehe, ab, laenge) {
  zahl(hoehe, 'hoehe');
  zahl(ab, 'ab');
  zahl(laenge, 'laenge');
  if (!(laenge > 0)) return hoehe >= ab ? 1 : 0;
  return glatt((hoehe - ab) / laenge);
}

export function eingriffNeigung({ flach = 1, bremse, steilheit, weitung } = {}) {
  zahl(flach, 'flach');
  zahl(bremse, 'bremse');
  zahl(steilheit, 'steilheit');
  zahl(weitung, 'weitung');
  const f = flach + (1 - flach) * glatt((weitung - 1) / 0.4);
  return f + (Math.min(1, bremse) - f) * glatt(steilheit);
}

export function fussTiefe({ anteil, reihe, anlauf, neigung, mindest = 0 } = {}) {
  zahl(anteil, 'anteil');
  zahl(reihe, 'reihe');
  zahl(anlauf, 'anlauf');
  zahl(neigung, 'neigung');
  zahl(mindest, 'mindest');
  return Math.max(mindest * anlauf, anteil * reihe * anlauf * neigung);
}

export function ueberhangFaktor(bremse, steilheit) {
  zahl(bremse, 'bremse');
  zahl(steilheit, 'steilheit');
  return 1 - (1 - Math.min(1, bremse)) * glatt(steilheit);
}

export function wellenHoehe(u, { rund = 1, flach = 0 } = {}) {
  zahl(u, 'u');
  zahl(rund, 'rund');
  zahl(flach, 'flach');
  return welle(u, rund, flach);
}

export function scheitelOrt(schub) {
  zahl(schub, 'schub');
  return 0.5 - 0.25 * schub;
}

export function scheitelBremse(
  u,
  { scheitel, rund = 1, scharf = 1, ort = 0.5, flach = 0, einblenden = 1 } = {}
) {
  zahl(u, 'u');
  zahl(scheitel, 'scheitel');
  zahl(rund, 'rund');
  zahl(scharf, 'scharf');
  zahl(ort, 'ort');
  zahl(flach, 'flach');
  zahl(einblenden, 'einblenden');
  const t = u <= ort ? 0.5 * u / ort : 0.5 + 0.5 * (u - ort) / (1 - ort);
  return 1 - (1 - scheitel) * Math.pow(welle(t, rund, flach), scharf) * einblenden;
}

export function richtungsFaktor(dz, auf, ab) {
  zahl(dz, 'dz');
  zahl(auf, 'auf');
  zahl(ab, 'ab');
  if (dz > 0.000001) return auf;
  if (dz < -0.000001) return ab;
  return 1;
}

export function strangFluss({ fluss = 1, reihe, steilheit, strang, anlauf = 1 } = {}) {
  zahl(fluss, 'fluss');
  zahl(reihe, 'reihe');
  zahl(steilheit, 'steilheit');
  zahl(strang, 'strang');
  zahl(anlauf, 'anlauf');
  return fluss * Math.max(
    Math.min(1, reihe * Math.sqrt(1 + steilheit * steilheit) / strang),
    1 - anlauf
  );
}
