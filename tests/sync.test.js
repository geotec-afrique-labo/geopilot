// Tests de la version Apps Script : serveur (Code.gs simulé) et fusion GeoSync
const test = require('node:test');
const assert = require('node:assert/strict');
const { merge } = require('../apps-script/src/sync.js');
const { creerServeur } = require('./helpers/gas-mock.js');

const P = (id, titre, t = 0) => ({ id, code: id.toUpperCase(), title: titre, updatedAt: t });
const base = { currency: 'FCFA', projects: [P('a', 'A', 1), P('b', 'B', 1), P('c', 'C', 1)], resources: [{ id: 'r1', name: 'Ali' }] };
const copie = x => JSON.parse(JSON.stringify(x));

test('fusion : modifications de chaque côté sur des projets différents', () => {
    const local = copie(base), server = copie(base);
    local.projects[0].title = 'A local'; local.projects.push(P('d', 'Nouveau ici', 5));
    server.projects[1].title = 'B serveur'; server.projects = server.projects.filter(p => p.id !== 'c'); // c supprimé par le collègue
    const m = merge(base, local, server);
    assert.deepEqual(m.data.projects.map(p => [p.id, p.title]), [['a', 'A local'], ['b', 'B serveur'], ['d', 'Nouveau ici']]);
    assert.equal(m.conflits.length, 0);
    assert.equal(m.identiqueServeur, false);
});

test('fusion : suppression locale, et même projet modifié des deux côtés', () => {
    const local = copie(base), server = copie(base);
    local.projects = local.projects.filter(p => p.id !== 'b');
    local.projects[0].title = 'A local'; local.projects[0].updatedAt = 10;
    server.projects[0].title = 'A serveur'; server.projects[0].updatedAt = 20;
    const m = merge(base, local, server);
    assert.deepEqual(m.data.projects.map(p => [p.id, p.title]), [['a', 'A serveur'], ['c', 'C']]);
    assert.deepEqual(m.conflits.map(c => [c.id, c.retenu]), [['a', 'serveur']]);
});

test('fusion : rien de modifié ici → base du serveur telle quelle', () => {
    const server = copie(base); server.resources.push({ id: 'r2', name: 'Awa' });
    const m = merge(base, copie(base), server);
    assert.equal(m.identiqueServeur, true);
    assert.equal(m.data.resources.length, 2);
});

test('serveur : base vide, enregistrement, version et conflit', () => {
    const { ctx } = creerServeur();
    assert.deepEqual(JSON.parse(JSON.stringify(ctx.loadDb())), { rev: 0, json: null });
    const r1 = ctx.saveDb(JSON.stringify(base), 0);
    assert.equal(r1.conflict, false); assert.equal(r1.rev, 1);
    assert.equal(ctx.getRev(), 1);
    assert.equal(JSON.parse(ctx.loadDb().json).projects.length, 3);
    const r2 = ctx.saveDb(JSON.stringify({ ...base, projects: [] }), 0); // version de base périmée
    assert.equal(r2.conflict, true); assert.equal(r2.rev, 1);
    assert.equal(JSON.parse(r2.json).projects.length, 3, 'la base n\'a pas été écrasée');
    assert.throws(() => ctx.saveDb('{"x":1}', 1), /Format de base invalide/);
    assert.throws(() => ctx.saveDb('pas du json', 1));
});

test('serveur : une sauvegarde par jour, 60 conservées', () => {
    const s = creerServeur();
    let rev = 0;
    s.ctx.__today = '2026-01-01';
    rev = s.ctx.saveDb(JSON.stringify(base), rev).rev; // base vide : pas de copie
    rev = s.ctx.saveDb(JSON.stringify(base), rev).rev; // même jour : une seule copie
    rev = s.ctx.saveDb(JSON.stringify(base), rev).rev;
    assert.deepEqual(s.sauvegardes(), ['GeoPilot-2026-01-01.json']);
    for (let j = 2; j <= 70; j++) { s.ctx.__today = `2026-03-${String(j).padStart(2, '0')}`; rev = s.ctx.saveDb(JSON.stringify(base), rev).rev; }
    const list = s.sauvegardes();
    assert.equal(list.length, 60);
    assert.equal(list[list.length - 1], 'GeoPilot-2026-03-70.json');
});

test('serveur : fichier de base supprimé du Drive → recréé', () => {
    const s = creerServeur();
    s.ctx.saveDb(JSON.stringify(base), 0);
    const id = s.proprietes.DB_FILE_ID;
    s.fichiers.get(id).corbeille = true;
    assert.equal(s.ctx.loadDb().json, null);
    const r = s.ctx.saveDb(JSON.stringify(base), s.ctx.loadDb().rev);
    assert.equal(r.conflict, false); assert.equal(r.rev, 2);
    assert.notEqual(s.proprietes.DB_FILE_ID, id);
});
