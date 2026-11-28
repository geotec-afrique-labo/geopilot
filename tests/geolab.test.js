// Tests du moteur GéoLab : node --test tests/
const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('../geolab.js');

const close = (a, b, tol = 0.01) => assert.ok(Math.abs(a - b) <= tol, `${a} ≠ ${b} (±${tol})`);

test('teneur en eau', () => {
    close(G.teneurEau({ humideTare: 150, secheTare: 130, tare: 30 }), 20);
    assert.equal(G.teneurEau({ humideTare: 100, secheTare: 120, tare: 0 }), null);
});

test('granulométrie par refus cumulés', () => {
    const pts = G.courbe([
        { d: 5, valeur: 0 }, { d: 2, valeur: 200 }, { d: 0.4, valeur: 600 }, { d: 0.08, valeur: 900 }
    ], 'refus', 1000);
    const g = G.analyseGranulo(pts);
    close(g.p80um, 10); close(g.p2mm, 80); assert.equal(g.dmax, 5);
    close(g.d10, 0.08, 1e-6);
    assert.deepEqual(g.alertes, []);
});

test('courbe non monotone signalée', () => {
    const g = G.analyseGranulo(G.courbe([{ d: 2, valeur: 60 }, { d: 0.08, valeur: 70 }], 'tamisat'));
    assert.equal(g.alertes.length, 1);
});

test('limite de liquidité : droite et un point', () => {
    const L = G.limiteLiquidite([{ coups: 15, w: 52 }, { coups: 25, w: 48 }, { coups: 35, w: 45.5 }]);
    close(L.wl, 48.2, 0.3);
    const U = G.limiteLiquidite([{ coups: 25, w: 40 }]);
    close(U.wl, 40);
});

test('atterberg : Ip, Ic, diagramme de plasticité', () => {
    const a = G.atterberg({ wlDirect: 45, wpDirect: 22, wn: 25 });
    close(a.ip, 23); close(a.ic, 20 / 23);
    assert.match(a.domaine, /^Ap/);
});

test('VBS', () => {
    close(G.vbs({ volume: 30, masseSeche: 60, fraction05: 0.8 }), 0.4);
    close(G.vbs({ volume: 30, masseSeche: 60, fraction05: 80 }), 0.4);
});

test('GTR : argile A2 humide', () => {
    const r = G.classerGTR({ dmax: 2, p80: 85, ip: 18, vbs: 3.5, wn: 22, wopn: 18 });
    assert.equal(r.code, 'A2h');
});

test('GTR : Ip prioritaire sur VBS, désaccord signalé', () => {
    const r = G.classerGTR({ dmax: 2, p80: 85, ip: 30, vbs: 3 });
    assert.equal(r.classe, 'A3');
    assert.ok(r.alertes.some(a => /préférentiel/.test(a)));
});

test('GTR : A1 sur VBS seule', () => {
    assert.equal(G.classerGTR({ dmax: 1, p80: 60, vbs: 1.8 }).classe, 'A1');
});

test('GTR : A4 sans état hydrique', () => {
    const r = G.classerGTR({ dmax: 1, p80: 95, ip: 45, wn: 40, wopn: 30 });
    assert.equal(r.code, 'A4');
    assert.ok(r.alertes.some(a => /étude spécifique/.test(a)));
});

test('GTR : sable propre D1 et grave propre D2', () => {
    assert.equal(G.classerGTR({ dmax: 5, p80: 3, p2: 90, vbs: 0.05 }).code, 'D1');
    assert.equal(G.classerGTR({ dmax: 40, p80: 3, p2: 30, vbs: 0.05 }).code, 'D2');
});

test('GTR : sables B1/B2, graves B3/B4 et sous-classes mécaniques', () => {
    assert.equal(G.classerGTR({ dmax: 5, p80: 8, p2: 90, vbs: 0.15 }).classe, 'B1');
    assert.equal(G.classerGTR({ dmax: 5, p80: 8, p2: 90, vbs: 0.5 }).classe, 'B2');
    assert.equal(G.classerGTR({ dmax: 31.5, p80: 8, p2: 40, vbs: 0.15, la: 30, mde: 25 }).code, 'B31');
    assert.equal(G.classerGTR({ dmax: 31.5, p80: 8, p2: 40, vbs: 0.15, la: 50 }).code, 'B32');
    assert.equal(G.classerGTR({ dmax: 5, p80: 8, p2: 90, vbs: 0.15, fs: 70 }).code, 'B12');
});

test('GTR : B5 moyennement humide, B6 sur Ip', () => {
    assert.equal(G.classerGTR({ dmax: 20, p80: 20, vbs: 1.0, wn: 10, wopn: 10 }).code, 'B5m');
    assert.equal(G.classerGTR({ dmax: 20, p80: 20, vbs: 1.0, ip: 15 }).classe, 'B6');
});

test('GTR : sols à éléments grossiers C1B6 et D3', () => {
    const c = G.classerGTR({ dmax: 120, p80: 15, p50: 85, p2: 40, vbs: 2 });
    assert.equal(c.classe, 'C1B6');
    assert.equal(G.classerGTR({ dmax: 120, p80: 15, p50: 50, p2: 20, vbs: 2 }).classe, 'C2B6');
    assert.equal(G.classerGTR({ dmax: 100, p80: 4, vbs: 0.05 }).code, 'D3');
});

test('GTR : données manquantes listées', () => {
    assert.deepEqual(G.classerGTR({ p80: 50 }).manque, ['Dmax']);
    assert.deepEqual(G.classerGTR({ dmax: 10, p80: 8, vbs: 0.5 }).manque, ['passant à 2 mm']);
});

test('état hydrique : critère le plus humide retenu', () => {
    // A2 : IPI 12 → m ; w/wOPN 1,2 → h : on retient h
    const r = G.classerGTR({ dmax: 2, p80: 85, ip: 18, ipi: 12, wn: 24, wopn: 20 });
    assert.equal(r.etat, 'h');
    // A2 très sec par Ic
    assert.equal(G.classerGTR({ dmax: 2, p80: 85, ip: 18, ic: 1.5 }).etat, 'ts');
});
