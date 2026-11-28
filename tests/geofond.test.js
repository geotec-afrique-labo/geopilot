// Tests du moteur GéoFond : node --test tests/geofond.test.js
// Valeurs de référence recalculées à la main (détail dans les commentaires).
const test = require('node:test');
const assert = require('node:assert/strict');
const F = require('../geofond.js');

const close = (a, b, tol = 0.01) => assert.ok(Math.abs(a - b) <= tol, `${a} ≠ ${b} (±${tol})`);
// Profil homogène : p*l = 1 MPa, EM = 10 MPa, essais tous les mètres de 1 à 20 m
const homogene = Array.from({ length: 20 }, (_, i) => ({ z: i + 1, em: 10, pl: 1 }));

test('kp : bornes et interpolation B/L', () => {
    close(F.facteurPortance('argile', 0, 0), 0.8, 1e-9);
    // carrée, argile, De/B = 0,5 : 0,8 + (0,3 + 0,01)(1 − e^−0,75)
    close(F.facteurPortance('argile', 0.5, 1), 0.8 + 0.31 * (1 - Math.exp(-0.75)), 1e-9);
    const fil = F.facteurPortance('sable', 1, 0), car = F.facteurPortance('sable', 1, 1);
    close(F.facteurPortance('sable', 1, 0.5), (fil + car) / 2, 1e-9);
    // plafonné à De/B = 2
    close(F.facteurPortance('craie', 5, 1), F.facteurPortance('craie', 2, 1), 1e-12);
});

test('p*le : moyenne géométrique dans la zone D à D + 1,5B', () => {
    const pts = F.profil([{ z: 1, pl: 0.5 }, { z: 2, pl: 2 }, { z: 3, pl: 8 }, { z: 6, pl: 20 }]);
    const r = F.pressionEquivalente(pts, 1, 2); // zone 1 à 4 m : 0,5 · 2 · 8
    close(r.ple, Math.cbrt(0.5 * 2 * 8), 1e-9);
    assert.equal(r.n, 3);
});

test('De : intégrale du profil', () => {
    const pts = F.profil([{ z: 0, pl: 0.5 }, { z: 2, pl: 1.5 }]);
    // ∫0..2 de 0,5 + 0,5 z = 2 ; De = 2 / p*le
    close(F.encastrementEquivalent(pts, 2, 0, 1), 2, 1e-3);
});

test('excentrement : Meyerhof et surface comprimée', () => {
    const g = F.geometrie('rectangulaire', 2, 3, 0.2, 0);
    close(g.Aeff, 1.6 * 3); close(g.compMeyerhof, 0.8);
    close(g.comp, 1); // e = B/10 < B/6 : semelle entièrement comprimée
    close(F.geometrie('filante', 2, 1, 0.5, 0).comp, 0.75); // e = B/4
});

test('inclinaison : sols fins calculés, sols grenus bloqués', () => {
    close(F.inclinaison('argile', 10).i, (1 - 20 / 180) ** 2, 1e-9);
    assert.ok(F.inclinaison('sable', 10).erreur);
    assert.equal(F.inclinaison('sable', 0).i, 1);
});

test('coefficients de forme de Ménard', () => {
    assert.deepEqual(F.coefficientsForme('circulaire', 2, 2), { c: 1, d: 1 });
    const r = F.coefficientsForme('rectangulaire', 4, 2); // L/B = 2
    close(r.c, 1.2); close(r.d, 1.53);
    close(F.coefficientsForme('rectangulaire', 5, 2).d, (1.53 + 1.78) / 2);
});

test('module Ed : formules complète et réduites', () => {
    const m = F.modulesMenard(F.profil(homogene), 1, 2);
    close(m.Ed, 4 / (0.1 + 1 / 8.5 + 0.1 + 0.04 + 0.04), 1e-9);
    // Essais jusqu'à 9 m : tranches 1 à 8 (milieu à 8,5 m) connues, E9,16 inconnu
    assert.match(F.modulesMenard(F.profil(homogene.slice(0, 9)), 1, 2).formule, /^3,6/);
    // Jusqu'à 8 m : la tranche 8 (milieu à 8,5 m) manque, E6,8 inconnu
    assert.match(F.modulesMenard(F.profil(homogene.slice(0, 8)), 1, 2).formule, /^3,2/);
    assert.ok(F.modulesMenard(F.profil(homogene.slice(0, 3)), 1, 2).erreur);
});

test('cas complet : semelle carrée 2 × 2 m sur argile homogène', () => {
    const r = F.calculer({
        forme: 'rectangulaire', B: 2, L: 2, D: 1, categorie: 'argile', gamma: 20,
        lignes: homogene, alpha: 0.5,
        charges: { elu_fond: { V: 2000 }, els_qp: { V: 1000 } }
    });
    assert.deepEqual(r.manque, []);
    close(r.ple, 1); close(r.De, 1, 1e-3); close(r.DeB, 0.5, 1e-3);
    const elu = r.combinaisons.find(c => c.key === 'elu_fond');
    const kp = 0.8 + 0.31 * (1 - Math.exp(-0.75));
    close(elu.qnet, kp * 1000, 0.5);
    close(elu.Rvd, (4 * kp * 1000) / (1.2 * 1.4), 1); // ≈ 2294 kN
    close(elu.R0, 80);
    assert.equal(elu.ok, true); // 2000 − 80 = 1920 ≤ 2294
    // Tassement : q = 250 kPa, σ'v0 = 20 kPa
    // sc = 0,5/(9·10 000)·230·1,1·2 = 2,81 mm ; sd = 2/(9·Ed)·230·0,6·(1,12·2/0,6)^0,5 = 5,89 mm
    close(r.tassement.sc, 2.811, 0.01);
    close(r.tassement.sd, 5.890, 0.01);
    close(r.tassement.s, 8.70, 0.02);
});

test('cas complet : portance insuffisante et nappe', () => {
    const r = F.calculer({
        forme: 'filante', B: 0.6, D: 0.8, categorie: 'argile', gamma: 19, zw: 0.3,
        lignes: [{ z: 1, em: 3, pl: 0.3 }, { z: 2, em: 4, pl: 0.35 }, { z: 3, em: 5, pl: 0.4 }, { z: 4, em: 5, pl: 0.4 }],
        charges: { elu_fond: { V: 400 } }
    });
    close(r.sv0, 19 * 0.8 - 10 * 0.5);
    assert.equal(r.combinaisons[0].ok, false);
});

test('données manquantes', () => {
    const r = F.calculer({ forme: 'rectangulaire', B: 2, D: 1, categorie: 'argile', lignes: [] });
    assert.ok(r.manque.includes('longueur L'));
    assert.ok(r.manque.includes('profil pressiométrique (p*l)'));
});

test('α conseillé selon EM/p*l', () => {
    assert.equal(F.alphaConseille('argile', 20).alpha, 1);
    close(F.alphaConseille('argile', 10).alpha, 2 / 3);
    assert.equal(F.alphaConseille('sable', 8).alpha, 1 / 3);
});
