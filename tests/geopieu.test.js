// Tests du moteur GéoPieu : node --test tests/geopieu.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const Pi = require('../geopieu.js');

const close = (a, b, tol = 0.01) => assert.ok(Math.abs(a - b) <= tol, `${a} ≠ ${b} (±${tol})`);
const prof = (vals, z0 = 1) => vals.map((pl, i) => ({ z: z0 + i, pl }));

// Cas 1 : foré simple Ø 0,6 m, D = 10 m dans une argile homogène p*l = 1 MPa
const cas1 = {
    categorie: 'FS', forme: 'circulaire', B: 0.6, zt: 0, D: 10,
    lignes: prof(Array(15).fill(1)), couches: [{ de: 0, a: 15, sol: 'argile' }],
    charges: { elu_fond: { V: 800 }, elu_acc: { V: -400 }, els_car: { V: 600 }, els_qp: { V: 500 } }
};

test('fsol et section', () => {
    close(Pi.fsol('argile', 1), 0.043 * (1 - Math.exp(-3.5)), 1e-12);
    const s = Pi.section('circulaire', 0.6);
    close(s.Ab, 0.2827433, 1e-6); close(s.P, 1.8849556, 1e-6);
    assert.deepEqual(Pi.section('carree', 0.4), { Ab: 0.16000000000000003, P: 1.6 });
});

test('cas 1 : pointe en argile homogène', () => {
    const r = Pi.calculer(cas1);
    assert.deepEqual(r.manque, []);
    close(r.pointe.a, 0.5, 1e-12); close(r.pointe.z1, 9.5, 1e-12); close(r.pointe.z2, 11.5, 1e-12);
    close(r.pointe.ple, 1, 1e-9); close(r.pointe.Def, 6, 1e-9); close(r.pointe.kp, 1.15, 1e-9);
    close(r.Rb, 325.15, 0.01);
});

test('cas 1 : frottement, valeurs caractéristiques et combinaisons', () => {
    const r = Pi.calculer(cas1);
    close(r.Rs, 864.66, 0.01);
    close(r.Rck, 940.57, 0.01); close(r.Rtk, 561.47, 0.01); close(r.Rccrk, 606.99, 0.01);
    const c = Object.fromEntries(r.combinaisons.map(x => [x.key, x]));
    close(c.elu_fond.Rd, 855.06, 0.01); assert.equal(c.elu_fond.ok, true);
    assert.equal(c.elu_acc.mode, 'traction'); close(c.elu_acc.Rd, 534.73, 0.01);
    close(c.els_car.Rd, 674.43, 0.01); close(c.els_qp.Rd, 551.81, 0.01);
});

test('cas 2 : écrêtement et kp interpolé', () => {
    const r = Pi.calculer({
        categorie: 'FTC', forme: 'circulaire', B: 0.5, zt: 0, D: 6,
        lignes: prof([0.5, 0.5, 0.6, 0.8, 1.5, 2.0, 4.0, 1.2]),
        couches: [{ de: 0, a: 4, sol: 'argile' }, { de: 4, a: 12, sol: 'sable' }], charges: { elu_fond: { V: 1000 } }
    });
    close(r.pointe.moyenne, 2.79375, 1e-6);
    close(r.pointe.ple, 2.764711, 0.0005);
    close(r.pointe.Def, 4.65 / 2.764711, 0.001);
    close(r.pointe.kp, 1.67276, 0.001);
    close(r.Rb, 908.05, 0.2);
    assert.equal(r.pointe.kpmax, 2.0);
});

test('cas 3 : qs plafonné, couche sans frottement et traction', () => {
    const r = Pi.calculer({
        categorie: 'FS', forme: 'circulaire', B: 0.8, zt: 0, D: 8,
        lignes: prof(Array(12).fill(5)),
        couches: [{ de: 0, a: 2, sol: 'argile', sansFrottement: true }, { de: 2, a: 20, sol: 'craie' }],
        charges: { elu_fond: { V: -1500 } }
    });
    const [remblai, craie] = r.frottement;
    assert.equal(remblai.Rs, 0);
    assert.equal(craie.plafonne, true); close(craie.qsMoy, 200, 1e-9);
    close(r.Rs, Math.PI * 0.8 * 6 * 200, 1e-6);
    close(r.pointe.kp, 1.45, 1e-9); close(r.Rb, 3644.25, 0.01);
    close(r.Rtk, 1958.39, 0.01); close(r.combinaisons[0].Rd, 1702.95, 0.01);
    assert.equal(r.combinaisons[0].ok, true);
});

test('forçages couche par couche et données manquantes', () => {
    const r = Pi.calculer({ ...cas1, couches: [{ de: 0, a: 15, sol: 'argile', alpha: 1.0, qsmax: 40 }] });
    assert.equal(r.frottement[0].alphaSaisi, true);
    close(r.Rs, Math.PI * 0.6 * 10 * 40, 1e-6);
    const vm = Pi.calculer({ ...cas1, categorie: 'VM', couches: [{ de: 0, a: 15, sol: 'marne' }] });
    assert.ok(vm.manque.some(m => m.includes('α et qs,max')));
    assert.ok(Pi.calculer({ categorie: 'FS' }).manque.length >= 3);
});
