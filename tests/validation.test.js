// Le dossier de validation fait partie des tests : tout écart fait échouer la suite.
const test = require('node:test');
const assert = require('node:assert/strict');
const { evaluate } = require('../validation/run.js');

test('dossier de validation : tous les cas conformes', () => {
    const ev = evaluate();
    const detail = ev.ecarts.map(r => `${r.id} ${r.erreur || r.lignes.filter(l => !l.ok).map(l => `${l.label} attendu ${l.attendu} obtenu ${l.obtenu}`).join(' ; ')}`);
    assert.equal(ev.ecarts.length, 0, detail.join('\n'));
    assert.ok(ev.total >= 50);
});
