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

test('fusion : logo des rapports changé ici ou par un collègue', () => {
    // changé ici → gardé
    let m = merge(base, { ...copie(base), settings: { logoId: 'logo_ici' } }, copie(base));
    assert.equal(m.data.settings.logoId, 'logo_ici');
    // changé par le collègue, poste resté à « aucun logo » (base ancienne sans réglages) → celui du collègue
    m = merge(base, { ...copie(base), settings: { logoId: '' } }, { ...copie(base), settings: { logoId: 'logo_collegue' } });
    assert.equal(m.data.settings.logoId, 'logo_collegue');
    // inchangé des deux côtés
    const b2 = { ...copie(base), settings: { logoId: 'L1' } };
    m = merge(b2, copie(b2), copie(b2));
    assert.equal(m.identiqueServeur, true);
});

test('serveur : base vide, enregistrement, version et conflit', () => {
    const s = creerServeur();
    const t = s.connecter();
    assert.deepEqual(JSON.parse(JSON.stringify(s.ctx.loadDb(t))), { rev: 0, json: null });
    const r1 = s.ctx.saveDb(t, JSON.stringify(base), 0);
    assert.equal(r1.conflict, false); assert.equal(r1.rev, 1);
    assert.equal(s.ctx.getRev(t), 1);
    assert.equal(JSON.parse(s.ctx.loadDb(t).json).projects.length, 3);
    const r2 = s.ctx.saveDb(t, JSON.stringify({ ...base, projects: [] }), 0); // version de base périmée
    assert.equal(r2.conflict, true); assert.equal(r2.rev, 1);
    assert.equal(JSON.parse(r2.json).projects.length, 3, 'la base n\'a pas été écrasée');
    assert.throws(() => s.ctx.saveDb(t, '{"x":1}', 1), /Format de base invalide/);
    assert.throws(() => s.ctx.saveDb(t, 'pas du json', 1));
    // la base est rangée dans le dossier du Sheet
    assert.equal(s.fichiers.get(s.proprietes.DB_FILE_ID).dossier, s.APP);
});

test('serveur : une sauvegarde par jour, 60 conservées', () => {
    const s = creerServeur();
    const t = s.connecter();
    let rev = 0;
    s.ctx.__today = '2026-01-01';
    rev = s.ctx.saveDb(t, JSON.stringify(base), rev).rev; // base vide : pas de copie
    rev = s.ctx.saveDb(t, JSON.stringify(base), rev).rev; // même jour : une seule copie
    rev = s.ctx.saveDb(t, JSON.stringify(base), rev).rev;
    assert.deepEqual(s.sauvegardes(), ['GeoPilot-2026-01-01.json']);
    for (let j = 2; j <= 70; j++) { s.ctx.__today = `2026-03-${String(j).padStart(2, '0')}`; rev = s.ctx.saveDb(t, JSON.stringify(base), rev).rev; }
    const list = s.sauvegardes();
    assert.equal(list.length, 60);
    assert.equal(list[list.length - 1], 'GeoPilot-2026-03-70.json');
});

test('serveur : fichier de base supprimé du Drive → recréé', () => {
    const s = creerServeur();
    const t = s.connecter();
    s.ctx.saveDb(t, JSON.stringify(base), 0);
    const id = s.proprietes.DB_FILE_ID;
    s.fichiers.get(id).corbeille = true;
    assert.equal(s.ctx.loadDb(t).json, null);
    const r = s.ctx.saveDb(t, JSON.stringify(base), s.ctx.loadDb(t).rev);
    assert.equal(r.conflict, false); assert.equal(r.rev, 2);
    assert.notEqual(s.proprietes.DB_FILE_ID, id);
});

test('serveur : reprise d\'un fichier de base déposé dans le dossier', () => {
    const s = creerServeur();
    s.deposer('GeoPilot-donnees.json', JSON.stringify(base));
    const t = s.connecter();
    assert.equal(JSON.parse(s.ctx.loadDb(t).json).projects.length, 3);
});

test('connexion : code exigé, rien sans session valide', () => {
    const s = creerServeur({ utilisateurs: [
        ['ADMIN', 'Admin Test', '1234', 'Administrateur', 'Oui'],
        ['TECH', 'Tech Test', '777', 'Technicien', 'Non'],
        ['VIDE', 'Sans code', '', 'Technicien', 'Oui']
    ], html: { Index: '<html><head></head><body>APP</body></html>' } });
    assert.throws(() => s.ctx.loadDb(null), /SESSION_EXPIREE/);
    assert.throws(() => s.ctx.getRev('faux'), /SESSION_EXPIREE/);
    assert.throws(() => s.ctx.saveDb('faux', JSON.stringify(base), 0), /SESSION_EXPIREE/);
    assert.throws(() => s.ctx.connexion('ADMIN', '0000'), /incorrect/);
    assert.throws(() => s.ctx.connexion('TECH', '777'), /incorrect/, 'compte inactif');
    assert.throws(() => s.ctx.connexion('VIDE', ''), /incorrect/, 'code vide refusé');
    assert.throws(() => s.ctx.connexion('', ''), /incorrect/);
    const r = s.ctx.connexion(' admin ', '1234', true); // identifiant sans tenir compte de la casse
    assert.equal(r.nom, 'Admin Test'); assert.equal(r.id, 'ADMIN');
    assert.match(r.html, /APP/);
    assert.equal(s.ctx.getRev(r.token), 0);
    assert.match(s.ctx.reprendre(r.token).html, /APP/);
    assert.throws(() => s.ctx.reprendre('faux'), /SESSION_EXPIREE/);
    // journal
    const j = s.feuilles.get('Journal').map(l => l[2]);
    assert.ok(j.includes('Connexion') && j.includes('Refus : compte inactif'));
    // déconnexion
    s.ctx.deconnexion(r.token);
    assert.throws(() => s.ctx.getRev(r.token), /SESSION_EXPIREE/);
});

test('connexion : blocage après 5 codes faux, compte désactivé en cours de session', () => {
    const s = creerServeur();
    for (let i = 0; i < 5; i++) assert.throws(() => s.ctx.connexion('ADMIN', 'x'), /incorrect/);
    assert.throws(() => s.ctx.connexion('ADMIN', '1234'), /15 minutes/, 'bloqué même avec le bon code');
    s.cache.clear();
    const t = s.connecter();
    s.feuilles.get('Utilisateurs')[1][4] = 'Non';
    assert.throws(() => s.ctx.getRev(t), /SESSION_EXPIREE/);
});

test('page servie sans code : la connexion seulement', () => {
    const s = creerServeur();
    assert.equal(s.ctx.doGet().nom, 'Login');
});


test("serveur : photos d'échantillons rangées à part dans le Drive", () => {
    const s = creerServeur();
    const t = s.connecter();
    const img = 'data:image/jpeg;base64,' + 'A'.repeat(100);
    assert.equal(s.ctx.getPhoto(t, 'ph_1'), null);
    s.ctx.savePhoto(t, 'ph_1', img);
    s.ctx.savePhoto(t, 'ph_1', img + 'B'); // remplacement, pas de doublon
    assert.equal(s.ctx.getPhoto(t, 'ph_1'), img + 'B');
    assert.equal([...s.fichiers.values()].filter(f => f.nom === 'ph_1.txt' && !f.corbeille).length, 1);
    assert.throws(() => s.ctx.savePhoto(t, '../x', img), /invalide/);
    assert.throws(() => s.ctx.savePhoto(t, 'ph_2', '<script>'), /invalide/);
    assert.throws(() => s.ctx.getPhoto('faux', 'ph_1'), /SESSION_EXPIREE/);
    s.ctx.deletePhoto(t, 'ph_1');
    assert.equal(s.ctx.getPhoto(t, 'ph_1'), null);
});

// ---------- Fusion fine (lot 4) : à l'intérieur d'un projet ----------
const PF = () => ({
    currency: 'FCFA', resources: [],
    projects: [{
        id: 'p1', code: 'GEO-1', title: 'Pont', budget: 100, deadline: '2027-01-10', updatedAt: 1,
        sondages: [{ id: 's1', name: 'SP-01', profReelle: 0, state: 'Planifié' }, { id: 's2', name: 'SP-02', profReelle: 0, state: 'Planifié' }],
        invoices: [], labo: [{ id: 'l1', sample: 'SC-01', status: 'Demandé' }],
        programme: { desc: '', lignes: [{ id: 'pl1', type: 'SP', nombre: 2 }] }
    }]
});

test('fusion fine : sondage ici, facture chez le collègue, sans conflit', () => {
    const base = PF(), local = PF(), server = PF();
    local.projects[0].sondages[0].profReelle = 12; local.projects[0].updatedAt = 5;
    server.projects[0].invoices.push({ id: 'i1', num: 'FAC-1', amount: 50 }); server.projects[0].updatedAt = 9;
    const m = merge(base, local, server);
    const p = m.data.projects[0];
    assert.equal(p.sondages[0].profReelle, 12);
    assert.equal(p.invoices.length, 1);
    assert.equal(p.updatedAt, 9);
    assert.equal(m.conflits.length, 0);
});

test('fusion fine : deux champs différents du même sondage', () => {
    const base = PF(), local = PF(), server = PF();
    local.projects[0].sondages[0].profReelle = 12;
    server.projects[0].sondages[0].state = 'Terminé';
    const s = merge(base, local, server).data.projects[0].sondages[0];
    assert.deepEqual([s.profReelle, s.state], [12, 'Terminé']);
});

test('fusion fine : même valeur modifiée des deux côtés, la plus récente gagne et le détail est signalé', () => {
    const base = PF(), local = PF(), server = PF();
    local.projects[0].deadline = '2027-02-01'; local.projects[0].updatedAt = 20;
    server.projects[0].deadline = '2027-03-01'; server.projects[0].updatedAt = 10;
    server.projects[0].budget = 200;
    const m = merge(base, local, server);
    assert.equal(m.data.projects[0].deadline, '2027-02-01');
    assert.equal(m.data.projects[0].budget, 200);
    assert.deepEqual(m.conflits.map(c => [c.id, c.retenu, c.details]), [['p1', 'local', ['deadline']]]);
});

test('fusion fine : ajouts des deux côtés, suppression d\'un côté et modification de l\'autre', () => {
    const base = PF(), local = PF(), server = PF();
    local.projects[0].labo.push({ id: 'l2', sample: 'SC-02', status: 'Demandé' });
    server.projects[0].labo.push({ id: 'l3', sample: 'SC-03', status: 'Demandé' });
    local.projects[0].sondages = local.projects[0].sondages.filter(s => s.id !== 's2');  // supprimé ici
    server.projects[0].sondages = server.projects[0].sondages.filter(s => s.id !== 's1'); // supprimé chez le collègue…
    local.projects[0].sondages[0].profReelle = 8;                                        // …mais modifié ici : gardé
    server.projects[0].programme.lignes[0].nombre = 3;
    const p = merge(base, local, server).data.projects[0];
    assert.deepEqual(p.labo.map(l => l.id), ['l1', 'l3', 'l2']);
    assert.deepEqual(p.sondages.map(s => [s.id, s.profReelle]), [['s1', 8]]);
    assert.equal(p.programme.lignes[0].nombre, 3);
});
