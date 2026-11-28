// Tests du moteur GéoPressio : node --test tests/geopressio.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../geopressio.js');

const close = (a, b, tol = 1e-4) => assert.ok(Math.abs(a - b) <= tol, `${a} ≠ ${b} (±${tol})`);
// Essai à 3 m : phase linéaire de 0,10 à 0,35 MPa (240 cm³/MPa), puis deux paliers de grandes déformations
const lignes = [[0.025, 95], [0.05, 140], [0.10, 160], [0.15, 172], [0.20, 184], [0.25, 196], [0.30, 208], [0.35, 220], [0.5, 300], [0.6, 400]]
    .map(([p, v60]) => ({ p, v60, v30: v60 - 1 }));

test('corrections de pression et de volume', () => {
    const c = P.corriger([{ p: 0.5, v30: 298, v60: 300 }], { z: 3, hc: 1, a: 10, membrane: [{ v: 0, p: 0 }, { v: 700, p: 0.07 }] });
    const x = c.pts[0];
    close(x.v60, 295); close(x.v30, 293); close(x.fluage, 2);
    close(c.ph, 0.00981 * 4, 1e-9);
    close(x.p, 0.5 + 0.03924 - 0.0295, 1e-9);
});

test('saisie en bar', () => {
    const c = P.corriger([{ p: 5, v60: 300 }], { unite: 'bar', membrane: [{ v: 0, p: 0 }, { v: 600, p: 0.6 }] });
    close(c.pts[0].p, 0.5 - 0.03, 1e-9); // 0,6 bar à 600 cm³ → 0,03 MPa à 300 cm³
});

test('phase pseudo-élastique automatique', () => {
    const c = P.corriger(lignes, { z: 3 });
    assert.deepEqual(P.phaseAuto(c.pts), [2, 7]);
});

test('EM, pf, pl par l\'inverse du volume, p0 et p*l', () => {
    const r = P.depouiller({ z: 3, lignes, i1: 2, i2: 7 }, { hc: -3 }); // hc = −z : charge hydrostatique nulle
    close(r.em, 2.66 * (535 + 190) * 0.25 / 60, 1e-9); // 8,035417 MPa
    close(r.pf, 0.35, 1e-9);
    close(r.vl, 855);
    // p = a + b/V par (0,5 ; 300) et (0,6 ; 400) : b = −120, a = 0,9 → pl = 0,9 − 120/855
    close(r.pl, 0.9 - 120 / 855, 1e-9);
    close(r.p0, 0.03, 1e-9);
    close(r.plNet, 0.9 - 120 / 855 - 0.03, 1e-9);
    assert.equal(r.phaseAuto, false);
});

test('pl atteinte pendant l\'essai : interpolation', () => {
    const l2 = lignes.concat([{ p: 0.7, v60: 600 }, { p: 0.75, v60: 900 }]);
    const r = P.depouiller({ z: 3, lignes: l2, i1: 2, i2: 7 }, { hc: -3 });
    close(r.pl, 0.7 + 255 * 0.05 / 300, 1e-9);
});

test('essai arrêté trop tôt : pl minorant', () => {
    const r = P.depouiller({ z: 3, lignes: lignes.slice(0, 9), i1: 2, i2: 7 }, { hc: -3 });
    assert.equal(r.plMinorant, true);
    close(r.pl, 0.5, 1e-9);
});

test('p0 sous la nappe', () => {
    const r = P.depouiller({ z: 6, lignes, i1: 2, i2: 7 }, { gamma: 20, zw: 2, k0: 0.5 });
    close(r.p0, 0.5 * (0.12 - 0.03924) + 0.03924, 1e-9);
});

test('données manquantes', () => {
    assert.ok(P.depouiller({ lignes }, {}).manque.includes('profondeur de l\'essai'));
    assert.ok(P.depouiller({ z: 2, lignes: lignes.slice(0, 3) }, {}).manque.length);
});

test('profil trié par profondeur', () => {
    const pr = P.profil([{ z: 6, lignes }, { z: 3, lignes }], {});
    assert.deepEqual(pr.map(x => x.r.z), [3, 6]);
});
