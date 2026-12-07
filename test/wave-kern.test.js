import test from 'node:test';
import assert from 'node:assert/strict';
import {
  weich,
  felderProUmlauf,
  anlauf,
  reihenFaktor,
  eingriffAnlauf,
  eingriffNeigung,
  fussTiefe,
  ueberhangFaktor,
  wellenHoehe,
  scheitelOrt,
  scheitelBremse,
  richtungsFaktor,
  strangFluss
} from '../src/models/wave-kern.js';

const KERN_FEHLER = /^Wave Kern:/;
const UNGUELTIG = [NaN, Infinity, -Infinity, undefined, null, '1', true, {}];

function nahe(ist, soll, toleranz = 1e-12) {
  assert.ok(
    Math.abs(ist - soll) <= toleranz,
    `erwartet ${soll}, erhalten ${ist}, Toleranz ${toleranz}`
  );
}

function wirft(aufruf) {
  assert.throws(aufruf, (e) => e instanceof Error && KERN_FEHLER.test(e.message));
}

function wirftProStelle(funktion, gueltig) {
  for (let i = 0; i < gueltig.length; i++) {
    for (const schlecht of UNGUELTIG) {
      const werte = gueltig.slice();
      werte[i] = schlecht;
      wirft(() => funktion(...werte));
    }
  }
}

function wirftProFeld(funktion, gueltig, vorweg = []) {
  for (const feld of Object.keys(gueltig)) {
    for (const schlecht of UNGUELTIG) {
      if (schlecht === undefined) continue;
      wirft(() => funktion(...vorweg, { ...gueltig, [feld]: schlecht }));
    }
  }
}

test('weich liefert den Prüfwert', () => {
  assert.equal(weich(0.25), 0.15625);
});

test('weich begrenzt auf 0 bis 1', () => {
  assert.equal(weich(0), 0);
  assert.equal(weich(1), 1);
  assert.equal(weich(-3), 0);
  assert.equal(weich(7), 1);
  assert.equal(weich(0.5), 0.5);
});

test('weich steigt monoton', () => {
  let vorher = weich(0);
  for (let i = 1; i <= 100; i++) {
    const jetzt = weich(i / 100);
    assert.ok(jetzt >= vorher);
    vorher = jetzt;
  }
});

test('weich ist punktsymmetrisch um die Mitte', () => {
  for (let i = 0; i <= 50; i++) {
    const t = i / 100;
    nahe(weich(t) + weich(1 - t), 1);
  }
});

test('weich wirft bei ungültiger Eingabe', () => {
  wirftProStelle(weich, [0.5]);
});

test('felderProUmlauf liefert den Prüfwert', () => {
  assert.equal(felderProUmlauf(12), 12.5);
  assert.equal(felderProUmlauf(1), 1.5);
});

test('felderProUmlauf wirft ohne ganze Zahl ab 1', () => {
  for (const schlecht of [0, -1, 1.5, 12.5, ...UNGUELTIG]) {
    wirft(() => felderProUmlauf(schlecht));
  }
});

test('anlauf liefert die Prüfwerte', () => {
  assert.equal(anlauf(0.75, 1.5), 0.25);
  assert.equal(anlauf(3, 1.5), 1);
  assert.equal(anlauf(1, 0), 1);
});

test('anlauf ist ohne Zone immer 1 und unter dem Start 0', () => {
  assert.equal(anlauf(0, 0), 1);
  assert.equal(anlauf(-5, -1), 1);
  assert.equal(anlauf(-1, 1.5), 0);
  assert.equal(anlauf(0, 1.5), 0);
  assert.equal(anlauf(1.5, 1.5), 1);
});

test('anlauf wirft bei ungültiger Eingabe', () => {
  wirftProStelle(anlauf, [0.75, 1.5]);
});

test('reihenFaktor liefert den Prüfwert', () => {
  assert.equal(reihenFaktor(0.6, 0.25), 0.7);
});

test('reihenFaktor läuft von startMin bis 1', () => {
  assert.equal(reihenFaktor(0.6, 0), 0.6);
  assert.equal(reihenFaktor(0.6, 1), 1);
});

test('reihenFaktor wirft bei ungültiger Eingabe', () => {
  wirftProStelle(reihenFaktor, [0.6, 0.25]);
});

test('eingriffAnlauf blendet weich über die Länge ein', () => {
  assert.equal(eingriffAnlauf(2, 2, 4), 0);
  assert.equal(eingriffAnlauf(3, 2, 4), 0.15625);
  assert.equal(eingriffAnlauf(4, 2, 4), 0.5);
  assert.equal(eingriffAnlauf(6, 2, 4), 1);
  assert.equal(eingriffAnlauf(0, 2, 4), 0);
  assert.equal(eingriffAnlauf(60, 2, 4), 1);
});

test('eingriffAnlauf schaltet ohne Länge hart um', () => {
  assert.equal(eingriffAnlauf(2, 2, 0), 1);
  assert.equal(eingriffAnlauf(2.5, 2, 0), 1);
  assert.equal(eingriffAnlauf(1.999, 2, 0), 0);
  assert.equal(eingriffAnlauf(2, 2, -1), 1);
  assert.equal(eingriffAnlauf(1, 2, -1), 0);
});

test('eingriffAnlauf wirft bei ungültiger Eingabe', () => {
  wirftProStelle(eingriffAnlauf, [3, 2, 4]);
});

test('eingriffNeigung liefert die Prüfwerte', () => {
  assert.equal(eingriffNeigung({ flach: 1, bremse: 0.4, steilheit: 1, weitung: 1 }), 0.4);
  assert.equal(eingriffNeigung({ flach: 1, bremse: 0.4, steilheit: 0, weitung: 1 }), 1);
});

test('eingriffNeigung nimmt flach 1 als Standard', () => {
  assert.equal(
    eingriffNeigung({ bremse: 0.4, steilheit: 1, weitung: 1 }),
    eingriffNeigung({ flach: 1, bremse: 0.4, steilheit: 1, weitung: 1 })
  );
  assert.equal(eingriffNeigung({ bremse: 0.4, steilheit: 0, weitung: 1 }), 1);
});

test('eingriffNeigung hebt den flachen Anteil mit der Weitung an', () => {
  assert.equal(eingriffNeigung({ flach: 0.5, bremse: 0.4, steilheit: 0, weitung: 1 }), 0.5);
  assert.equal(eingriffNeigung({ flach: 0.5, bremse: 0.4, steilheit: 0, weitung: 1.4 }), 1);
  assert.equal(eingriffNeigung({ flach: 0.5, bremse: 0.4, steilheit: 0, weitung: 2 }), 1);
  nahe(eingriffNeigung({ flach: 0.5, bremse: 0.4, steilheit: 0, weitung: 1.2 }), 0.75);
});

test('eingriffNeigung begrenzt die Bremse auf 1', () => {
  assert.equal(eingriffNeigung({ flach: 1, bremse: 1.5, steilheit: 1, weitung: 1 }), 1);
});

test('eingriffNeigung wirft bei ungültiger Eingabe', () => {
  wirftProFeld(eingriffNeigung, { flach: 1, bremse: 0.4, steilheit: 1, weitung: 1 });
  wirft(() => eingriffNeigung({ flach: 1, steilheit: 1, weitung: 1 }));
  wirft(() => eingriffNeigung({ flach: 1, bremse: 0.4, weitung: 1 }));
  wirft(() => eingriffNeigung({ flach: 1, bremse: 0.4, steilheit: 1 }));
  wirft(() => eingriffNeigung());
});

test('fussTiefe liefert die Prüfwerte', () => {
  assert.equal(fussTiefe({ anteil: 0.25, reihe: 1, anlauf: 1, neigung: 1, mindest: 0 }), 0.25);
  assert.equal(fussTiefe({ anteil: 0.25, reihe: 1, anlauf: 1, neigung: 1, mindest: 0.3 }), 0.3);
  assert.equal(fussTiefe({ anteil: 0.25, reihe: 1, anlauf: 0.5, neigung: 1, mindest: 0.3 }), 0.15);
});

test('fussTiefe nimmt mindest 0 als Standard', () => {
  assert.equal(fussTiefe({ anteil: 0.25, reihe: 1, anlauf: 1, neigung: 1 }), 0.25);
  assert.equal(fussTiefe({ anteil: 0.25, reihe: 2, anlauf: 0.5, neigung: 0.5 }), 0.125);
});

test('fussTiefe wirft bei ungültiger Eingabe', () => {
  wirftProFeld(fussTiefe, { anteil: 0.25, reihe: 1, anlauf: 1, neigung: 1, mindest: 0 });
  wirft(() => fussTiefe({ reihe: 1, anlauf: 1, neigung: 1 }));
  wirft(() => fussTiefe({ anteil: 0.25, anlauf: 1, neigung: 1 }));
  wirft(() => fussTiefe({ anteil: 0.25, reihe: 1, neigung: 1 }));
  wirft(() => fussTiefe({ anteil: 0.25, reihe: 1, anlauf: 1 }));
  wirft(() => fussTiefe());
});

test('ueberhangFaktor liefert die Prüfwerte', () => {
  assert.equal(ueberhangFaktor(0.4, 0), 1);
  assert.equal(ueberhangFaktor(0.4, 1), 0.4);
  assert.equal(ueberhangFaktor(0.4, 0.5), 0.7);
  assert.equal(ueberhangFaktor(1.5, 1), 1);
});

test('ueberhangFaktor bleibt zwischen Bremse und 1', () => {
  for (let i = -20; i <= 220; i++) {
    const faktor = ueberhangFaktor(0.4, i / 100);
    assert.ok(faktor >= 0.4 && faktor <= 1);
  }
});

test('ueberhangFaktor wirft bei ungültiger Eingabe', () => {
  wirftProStelle(ueberhangFaktor, [0.4, 0.5]);
});

test('wellenHoehe liefert die Prüfwerte', () => {
  assert.equal(wellenHoehe(0, {}), 0);
  assert.equal(wellenHoehe(0.5, {}), 1);
  nahe(wellenHoehe(0.25, {}), 0.5);
  assert.equal(wellenHoehe(0.25, { rund: 0 }), 0.5);
  assert.equal(wellenHoehe(0.125, { rund: 0 }), 0.25);
  nahe(wellenHoehe(0.125, { rund: 1 }), 0.146447, 1e-6);
  assert.equal(wellenHoehe(0.4, { flach: 0.5 }), 1);
});

test('wellenHoehe nimmt rund 1 und flach 0 als Standard', () => {
  assert.equal(wellenHoehe(0.125, {}), wellenHoehe(0.125, { rund: 1, flach: 0 }));
  assert.equal(wellenHoehe(0.125), wellenHoehe(0.125, { rund: 1, flach: 0 }));
  assert.equal(wellenHoehe(0.5), 1);
});

test('wellenHoehe ist symmetrisch um u = 0.5', () => {
  for (const optionen of [{}, { rund: 0 }, { rund: 0.5 }, { flach: 0.5 }, { rund: 0.3, flach: 0.9 }]) {
    for (let i = 0; i <= 50; i++) {
      const u = i / 100;
      nahe(wellenHoehe(u, optionen), wellenHoehe(1 - u, optionen));
    }
  }
});

test('wellenHoehe ist an beiden Füssen 0 und in der Mitte 1', () => {
  for (const optionen of [{}, { rund: 0 }, { rund: 0.5 }, { flach: 0.5 }, { rund: 0.3, flach: 0.9 }]) {
    assert.equal(wellenHoehe(0, optionen), 0);
    assert.equal(wellenHoehe(1, optionen), 0);
    assert.equal(wellenHoehe(0.5, optionen), 1);
  }
});

test('wellenHoehe bleibt im Feld zwischen 0 und 1 und steigt bis zur Mitte', () => {
  for (const optionen of [{}, { rund: 0 }, { rund: 0.5 }, { flach: 0.5 }]) {
    let vorher = 0;
    for (let i = 0; i <= 50; i++) {
      const h = wellenHoehe(i / 100, optionen);
      assert.ok(h >= 0 && h <= 1);
      assert.ok(h >= vorher);
      vorher = h;
    }
  }
});

test('wellenHoehe schneidet mit flach ein Plateau', () => {
  for (let i = 25; i <= 75; i++) {
    assert.equal(wellenHoehe(i / 100, { rund: 0, flach: 0.5 }), 1);
  }
  assert.equal(wellenHoehe(0.125, { rund: 0, flach: 0.5 }), 0.5);
});

test('wellenHoehe wirft bei ungültiger Eingabe', () => {
  wirftProStelle((u) => wellenHoehe(u, {}), [0.25]);
  wirftProFeld(wellenHoehe, { rund: 1, flach: 0 }, [0.25]);
});

test('scheitelOrt liefert die Prüfwerte', () => {
  assert.equal(scheitelOrt(0), 0.5);
  assert.equal(scheitelOrt(1), 0.25);
  assert.equal(scheitelOrt(0.5), 0.375);
});

test('scheitelOrt wirft bei ungültiger Eingabe', () => {
  wirftProStelle(scheitelOrt, [0.5]);
});

test('scheitelBremse liefert die Prüfwerte', () => {
  nahe(scheitelBremse(0.5, { scheitel: 0.3 }), 0.3);
  assert.equal(scheitelBremse(0, { scheitel: 0.3 }), 1);
  nahe(scheitelBremse(0.25, { scheitel: 0.3 }), 0.65);
  nahe(scheitelBremse(0.25, { scheitel: 0.3, ort: 0.25 }), 0.3);
  nahe(scheitelBremse(0.5, { scheitel: 0.3, einblenden: 0.5 }), 0.65);
});

test('scheitelBremse ist an beiden Füssen 1', () => {
  const faelle = [
    { scheitel: 0.3 },
    { scheitel: 0.3, ort: 0.25 },
    { scheitel: 0.3, ort: 0.375, rund: 0 },
    { scheitel: 0.3, rund: 0.5, flach: 0.5 },
    { scheitel: 0.1, scharf: 2.5, einblenden: 0.5 },
    { scheitel: 0, scharf: 0.5, flach: 0.9 }
  ];
  for (const optionen of faelle) {
    assert.equal(scheitelBremse(0, optionen), 1);
    assert.equal(scheitelBremse(1, optionen), 1);
  }
});

test('scheitelBremse ist am Ort am langsamsten', () => {
  for (const ort of [0.25, 0.375, 0.5]) {
    const tief = scheitelBremse(ort, { scheitel: 0.3, ort });
    nahe(tief, 0.3);
    for (let i = 0; i <= 100; i++) {
      const faktor = scheitelBremse(i / 100, { scheitel: 0.3, ort });
      assert.ok(faktor >= tief - 1e-12 && faktor <= 1);
    }
  }
});

test('scheitelBremse nimmt die Standardwerte', () => {
  assert.equal(
    scheitelBremse(0.3, { scheitel: 0.3 }),
    scheitelBremse(0.3, { scheitel: 0.3, rund: 1, scharf: 1, ort: 0.5, flach: 0, einblenden: 1 })
  );
});

test('scheitelBremse entspricht mit Standardort der Wellenhöhe', () => {
  for (let i = 0; i <= 100; i++) {
    const u = i / 100;
    nahe(scheitelBremse(u, { scheitel: 0.3 }), 1 - (1 - 0.3) * wellenHoehe(u, {}));
  }
});

test('scheitelBremse wird mit scharf schmaler und blendet mit einblenden ein', () => {
  nahe(scheitelBremse(0.25, { scheitel: 0.3, scharf: 2 }), 1 - 0.7 * 0.25);
  assert.equal(scheitelBremse(0.5, { scheitel: 0.3, einblenden: 0 }), 1);
  assert.equal(scheitelBremse(0.3, { scheitel: 1 }), 1);
});

test('scheitelBremse wirft bei ungültiger Eingabe', () => {
  wirftProStelle((u) => scheitelBremse(u, { scheitel: 0.3 }), [0.25]);
  wirftProFeld(
    scheitelBremse,
    { scheitel: 0.3, rund: 1, scharf: 1, ort: 0.5, flach: 0, einblenden: 1 },
    [0.25]
  );
  wirft(() => scheitelBremse(0.25, {}));
  wirft(() => scheitelBremse(0.25));
});

test('richtungsFaktor liefert die Prüfwerte', () => {
  assert.equal(richtungsFaktor(0.1, 0.5, 2), 0.5);
  assert.equal(richtungsFaktor(-0.1, 0.5, 2), 2);
  assert.equal(richtungsFaktor(0, 0.5, 2), 1);
});

test('richtungsFaktor hat eine tote Zone um 0', () => {
  assert.equal(richtungsFaktor(0.000001, 0.5, 2), 1);
  assert.equal(richtungsFaktor(-0.000001, 0.5, 2), 1);
  assert.equal(richtungsFaktor(0.0000011, 0.5, 2), 0.5);
  assert.equal(richtungsFaktor(-0.0000011, 0.5, 2), 2);
});

test('richtungsFaktor wirft bei ungültiger Eingabe', () => {
  wirftProStelle(richtungsFaktor, [0.1, 0.5, 2]);
});

test('strangFluss liefert die Prüfwerte', () => {
  assert.equal(strangFluss({ reihe: 0.45, steilheit: 0, strang: 0.9 }), 0.5);
  nahe(strangFluss({ reihe: 0.45, steilheit: 1, strang: 0.9 }), 0.707107, 1e-6);
  assert.equal(strangFluss({ reihe: 0.45, steilheit: 0, strang: 0.9, anlauf: 0.2 }), 0.8);
  assert.equal(strangFluss({ reihe: 2, steilheit: 0, strang: 0.9 }), 1);
});

test('strangFluss nimmt fluss 1 und anlauf 1 als Standard', () => {
  assert.equal(
    strangFluss({ reihe: 0.45, steilheit: 0, strang: 0.9 }),
    strangFluss({ fluss: 1, reihe: 0.45, steilheit: 0, strang: 0.9, anlauf: 1 })
  );
});

test('strangFluss skaliert mit fluss und übersteigt ihn nie', () => {
  assert.equal(strangFluss({ fluss: 0.5, reihe: 0.45, steilheit: 0, strang: 0.9 }), 0.25);
  assert.equal(strangFluss({ fluss: 0.5, reihe: 2, steilheit: 0, strang: 0.9 }), 0.5);
  for (let i = 0; i <= 40; i++) {
    for (let j = 0; j <= 10; j++) {
      const wert = strangFluss({ fluss: 0.9, reihe: i / 20, steilheit: j / 5, strang: 0.9, anlauf: j / 10 });
      assert.ok(wert >= 0 && wert <= 0.9);
    }
  }
});

test('strangFluss bleibt am Beginn des Anlaufs voll', () => {
  assert.equal(strangFluss({ reihe: 0.1, steilheit: 0, strang: 0.9, anlauf: 0 }), 1);
});

test('strangFluss wirft bei ungültiger Eingabe', () => {
  wirftProFeld(strangFluss, { fluss: 1, reihe: 0.45, steilheit: 0, strang: 0.9, anlauf: 1 });
  wirft(() => strangFluss({ steilheit: 0, strang: 0.9 }));
  wirft(() => strangFluss({ reihe: 0.45, strang: 0.9 }));
  wirft(() => strangFluss({ reihe: 0.45, steilheit: 0 }));
  wirft(() => strangFluss());
});

test('Optionen werden nicht verändert', () => {
  const welle = Object.freeze({ rund: 0.5, flach: 0.2 });
  const bremse = Object.freeze({ scheitel: 0.3, ort: 0.375 });
  const tiefe = Object.freeze({ anteil: 0.25, reihe: 1, anlauf: 1, neigung: 1 });
  const fluss = Object.freeze({ reihe: 0.45, steilheit: 0.5, strang: 0.9 });
  assert.equal(wellenHoehe(0.3, welle), wellenHoehe(0.3, welle));
  assert.equal(scheitelBremse(0.3, bremse), scheitelBremse(0.3, bremse));
  assert.equal(fussTiefe(tiefe), fussTiefe(tiefe));
  assert.equal(strangFluss(fluss), strangFluss(fluss));
});

test('Fehlertexte beginnen mit Wave Kern und nennen die Eingabe', () => {
  assert.throws(() => weich(NaN), { message: 'Wave Kern: t muss eine endliche Zahl sein' });
  assert.throws(() => anlauf(1, Infinity), { message: 'Wave Kern: zone muss eine endliche Zahl sein' });
  assert.throws(() => felderProUmlauf(0), { message: 'Wave Kern: ganze muss eine ganze Zahl ab 1 sein' });
  assert.throws(() => scheitelBremse(0.5, {}), { message: 'Wave Kern: scheitel muss eine endliche Zahl sein' });
});
