// Lot 4 : droits par rôle (page et serveur) et récapitulatif hebdomadaire
const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../droits.js');
const { construire } = require('../apps-script/src/recap.js');
const { creerServeur } = require('./helpers/gas-mock.js');

const copie = x => JSON.parse(JSON.stringify(x));
const BASE = {
    currency: 'FCFA',
    resources: [{ id: 'r1', name: 'Presse', type: 'Matériel', etalonnage: '2027-01-05' }],
    projects: [{
        id: 'p1', code: 'GEO-1', title: 'Pont', status: 'Essais labo', deadline: '2027-01-08', progress: 40, budget: 1000, expenses: 200, updatedAt: 1,
        sondages: [{ id: 's1', name: 'SP-01', type: 'SP', state: 'Refus / Bloqué', profReelle: 6, profPrevue: 15 }],
        labo: [{ id: 'l1', sample: 'SC-01', status: 'En cours' }],
        milestones: [{ id: 'm1', title: 'Fin des sondages', date: '2026-12-20', done: false }, { id: 'm2', title: 'Résultats labo', date: '2027-01-02', done: false }],
        invoices: [{ id: 'i1', num: 'FAC-1', amount: 500000, status: 'Émise', due: '2026-12-01' }],
        documents: [], journal: [], photos: [], piezo: [], historique: []
    }]
};

test('rôles : noms de la feuille reconnus, vide ou inconnu = Technicien', () => {
    assert.equal(D.role('ingenieur'), 'Ingénieur');
    assert.equal(D.role(' DIRECTION '), 'Direction');
    assert.equal(D.role('Admin'), 'Administrateur');
    assert.equal(D.role(''), 'Technicien');
    assert.equal(D.role('Stagiaire'), 'Technicien');
    assert.ok(D.peut('Laborantin', 'labo') && !D.peut('Laborantin', 'terrain'));
    assert.ok(!D.peut('Ingénieur', 'finances') && D.peut('Direction', 'finances'));
});

test('droits : chaque rôle ne modifie que son domaine', () => {
    const terrain = copie(BASE); terrain.projects[0].sondages[0].profReelle = 9; terrain.projects[0].progress = 45; terrain.projects[0].updatedAt = 9;
    assert.deepEqual(D.controle('Technicien', BASE, terrain), []);
    assert.equal(D.controle('Laborantin', BASE, terrain)[0].domaine, 'terrain');

    const facture = copie(BASE); facture.projects[0].invoices[0].status = 'Payée';
    assert.equal(D.controle('Ingénieur', BASE, facture)[0].domaine, 'finances');
    assert.deepEqual(D.controle('Direction', BASE, facture), []);

    const fiche = copie(BASE); fiche.projects[0].deadline = '2027-02-01';
    assert.equal(D.controle('Technicien', BASE, fiche)[0].domaine, 'etudes');
    assert.deepEqual(D.controle('Ingénieur', BASE, fiche), []);

    const nouvelle = copie(BASE); nouvelle.projects.push({ id: 'p2', code: 'GEO-2', budget: 0, invoices: [] });
    assert.equal(D.controle('Technicien', BASE, nouvelle)[0].objet, "création de l'affaire GEO-2");
    assert.equal(D.controle('Laborantin', BASE, { ...copie(BASE), projects: [] })[0].objet, "suppression de l'affaire GEO-1");

    const ressource = copie(BASE); ressource.resources[0].etalonnage = '2027-06-01';
    assert.equal(D.controle('Laborantin', BASE, ressource)[0].domaine, 'ressources');

    // L'historique est ouvert à tous
    const histo = copie(BASE); histo.projects[0].historique.push({ id: 'h1', libelle: 'x' });
    assert.deepEqual(D.controle('Laborantin', BASE, histo), []);
    assert.match(D.message('Laborantin', D.controle('Laborantin', BASE, terrain)), /Laborantin.*terrain/);
});

test('serveur : enregistrement refusé hors des droits du rôle, et journalisé', () => {
    const s = creerServeur({ utilisateurs: [
        ['ADMIN', 'Admin Test', '1234', 'Administrateur', 'Oui'],
        ['LABO', 'Awa Labo', '5555', 'Laborantin', 'Oui']
    ] });
    const admin = s.connecter();
    let rev = s.ctx.saveDb(admin, JSON.stringify(BASE), 0).rev;
    const labo = s.connecter('LABO', '5555');

    const essai = copie(BASE); essai.projects[0].labo[0].status = 'Conforme';
    rev = s.ctx.saveDb(labo, JSON.stringify(essai), rev).rev;
    assert.equal(rev, 2);

    const fraude = copie(essai); fraude.projects[0].invoices[0].status = 'Payée';
    assert.throws(() => s.ctx.saveDb(labo, JSON.stringify(fraude), rev), /DROITS: Votre rôle \(Laborantin\).*finances/);
    assert.equal(JSON.parse(s.ctx.loadDb(admin).json).projects[0].invoices[0].status, 'Émise');
    assert.ok(s.feuilles.get('Journal').some(l => l[1] === 'LABO' && /Refus d'enregistrement/.test(l[2])));
    assert.equal(s.ctx.savePhoto(labo, 'ph1', 'data:image/png;base64,AA'), true); // photos d'échantillons permises au labo
});

test('récapitulatif : échéances, jalons, refus, labo, étalonnage, factures selon le rôle', () => {
    const r = construire(BASE, '2026-12-28', { finances: true, lien: 'https://x', destinataire: 'Awa' });
    const titres = r.sections.map(s => s.titre);
    assert.deepEqual(titres, ['Remises de rapport dans les 14 jours', 'Jalons en retard', 'Jalons de la semaine', 'Sondages en refus', 'Laboratoire', 'Matériel à étalonner', 'Factures échues non réglées (500 000 FCFA)']);
    assert.match(r.sujet, /semaine du 28\/12\/2026 : 7 point/);
    assert.match(r.texte, /GEO-1 · Fin des sondages : prévu le 20\/12\/2026/);
    assert.ok(r.html.includes('https://x') && !r.html.includes('<script'));
    const sansFin = construire(BASE, '2026-12-28', { finances: false });
    assert.ok(!sansFin.sections.some(s => /Factures/.test(s.titre)));
    const vide = construire({ projects: [], resources: [] }, '2026-12-28');
    assert.equal(vide.nb, 0);
    assert.match(vide.sujet, /rien à signaler/);
});

test('serveur : envoi du récapitulatif aux seuls inscrits, et déclencheur du lundi', () => {
    const s = creerServeur({ utilisateurs: [
        ['ADMIN', 'Admin Test', '1234', 'Administrateur', 'Oui', 'admin@example.com', 'Oui'],
        ['TECH', 'Tech Terrain', '1111', 'Technicien', 'Oui', 'tech@example.com', 'Oui'],
        ['OFF', 'Sans récap', '2222', 'Direction', 'Oui', 'off@example.com', 'Non'],
        ['INACTIF', 'Parti', '3333', 'Direction', 'Non', 'parti@example.com', 'Oui']
    ] });
    s.ctx.saveDb(s.connecter(), JSON.stringify(BASE), 0);
    s.ctx.__today = '2026-12-28';
    assert.equal(s.ctx.recapHebdomadaire(), 2);
    assert.deepEqual(s.mails.map(m => m.to), ['admin@example.com', 'tech@example.com']);
    assert.match(s.mails[0].htmlBody, /Factures échues/);
    assert.doesNotMatch(s.mails[1].htmlBody, /Factures échues/);
    s.ctx.programmerRecap(); s.ctx.programmerRecap();
    assert.equal(s.declencheurs.length, 1);
    assert.deepEqual([s.declencheurs[0].fn, s.declencheurs[0].jour, s.declencheurs[0].heure], ['recapHebdomadaire', 'MONDAY', 7]);
    s.ctx.arreterRecap();
    assert.equal(s.declencheurs.length, 0);
});

test("droits : base d'une version précédente complétée par l'application, sans refus ; vraies valeurs toujours contrôlées", () => {
    // Base enregistrée avant l'ajout de champs (crs, piezo, contrôle des essais, réglages…)
    const ancienne = { currency: 'FCFA', resources: [{ id: 'r1', name: 'Presse', type: 'Matériel' }], projects: [{
        id: 'p1', code: 'GEO-1', title: 'Pont', status: 'Essais labo', budget: 1000, updatedAt: 1,
        sondages: [{ id: 's1', name: 'SP-01', type: 'SP', state: 'Planifié', profPrevue: 15, profReelle: 0 }],
        labo: [{ id: 'l1', sample: 'SC-01', status: 'En cours' }], invoices: [{ id: 'i1', num: 'FAC-1', amount: 5, status: 'Émise' }]
    }] };
    // Même base telle que l'application la complète, plus une saisie de terrain
    const completee = copie(ancienne);
    const p = completee.projects[0];
    Object.assign(p, { crs: '', piezo: [], historique: [{ id: 'h1', libelle: 'Sondage SP-01' }], progressAuto: true, mission: 'G1',
        programme: { desc: '', horaires: '', demarrage: '', redaction: 0, reference: null, lignes: [] }, updatedAt: 5 });
    Object.assign(p.sondages[0], { xp: null, yp: null, passes: [], spt: [], calc: null, profReelle: 9.5 });
    Object.assign(p.labo[0], { etat: 'Saisi', materiel: '', verifPar: '', debut: '', duree: 0 });
    Object.assign(p.invoices[0], { label: '', due: '' });
    completee.resources[0].etalonnage = '';
    completee.settings = { logoId: '' };
    assert.deepEqual(D.controle('Technicien', ancienne, completee), []);
    // un champ absent qui reçoit une vraie valeur reste une modification
    const crs = copie(completee); crs.projects[0].crs = 'UTM 28N';
    assert.equal(D.controle('Technicien', ancienne, crs)[0].domaine, 'etudes');
    const valide = copie(completee); valide.projects[0].labo[0].etat = 'Validé';
    assert.equal(D.controle('Technicien', ancienne, valide)[0].domaine, 'labo');
    // retirer une liste ou un élément reste une modification
    const sansFactures = copie(completee); delete sansFactures.projects[0].invoices;
    assert.equal(D.controle('Technicien', ancienne, sansFactures)[0].domaine, 'finances');
    const sansEssai = copie(completee); sansEssai.projects[0].labo = [];
    assert.equal(D.controle('Technicien', ancienne, sansEssai)[0].domaine, 'labo');
});
