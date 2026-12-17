// Distribution : installation par copie du Sheet modèle, assistant, paramètres sans toucher au code
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { creerServeur } = require('./helpers/gas-mock.js');

const PDF = 'data:application/pdf;base64,' + Buffer.from('%PDF-1.4\n%%EOF').toString('base64');

test('copie du modèle à la racine du Drive : dossier GéoPilot créé, aucun lien avec l\'installation d\'origine', () => {
    const s = creerServeur({ utilisateurs: [] });
    s.fichiers.get(s.SHEET).dossier = s.RACINE;            // « Copie de GéoPilot » arrive dans Mon Drive
    Object.assign(s.proprietes, { SHEET_ID: 'sheet-du-modele', DB_FILE_ID: 'f-autre', PHOTO_FOLDER_ID: 'd-autre', DB_REV: '42' });
    const e = s.ctx.assistantInstaller();
    assert.equal(s.proprietes.SHEET_ID, s.SHEET);
    assert.notEqual(s.proprietes.DB_FILE_ID, 'f-autre');
    assert.equal(s.proprietes.PHOTO_FOLDER_ID, undefined);
    assert.equal(s.ctx.getRev ? Number(s.proprietes.DB_REV || 0) : 0, 0);
    const dossier = s.fichiers.get(s.SHEET).dossier;
    assert.notEqual(dossier, s.RACINE);
    assert.equal(s.dossiers.get(dossier).nom, 'GéoPilot');
    assert.equal(s.fichiers.get(s.proprietes.DB_FILE_ID).dossier, dossier, 'base rangée à côté du Sheet');
    assert.equal(e.installe, true);
    // Menu déroulant des rôles : les cinq rôles, même si une version précédente n'en proposait que deux
    assert.deepEqual([...s.listes.get('Utilisateurs!4').valeurs], ['Technicien', 'Laborantin', 'Ingénieur', 'Direction', 'Administrateur']);
    assert.equal(s.listes.get('Utilisateurs!4').ligne, 2, 'en-tête non touché');
    assert.deepEqual([...s.listes.get('Utilisateurs!5').valeurs], ['Oui', 'Non']);
    assert.equal(e.compte, 'responsable@example.com');
    assert.deepEqual(e.administrateurs, []);
    assert.deepEqual(s.feuilles.get('Paramètres').map(l => l[0]), ['Paramètre', 'Nom de la structure', 'Dossier Drive des PDF', 'Copie des PDF par e-mail', "Nom de l'expéditeur des e-mails", 'Jour du récapitulatif', 'Heure du récapitulatif']);
});

test("assistant : compte administrateur, paramètres, dossier et copie des PDF, récapitulatif au jour choisi", () => {
    const s = creerServeur({ utilisateurs: [] });
    s.ctx.assistantInstaller();
    assert.throws(() => s.ctx.assistantAdministrateur('A', 'x', '1234'), /Identifiant/);
    assert.throws(() => s.ctx.assistantAdministrateur('A.DIALLO', 'Awa Diallo', '12'), /4 caractères/);
    let e = s.ctx.assistantAdministrateur('A.DIALLO', 'Awa Diallo', '9876', 'awa@example.com');
    assert.deepEqual(e.administrateurs, ['A.DIALLO']);
    e = s.ctx.assistantAdministrateur('a.diallo', 'Awa Diallo', '5432', 'awa@example.com'); // même personne : code changé
    assert.equal(s.feuilles.get('Utilisateurs').length, 2);
    const t = s.connecter('A.DIALLO', '5432');
    assert.ok(t);

    // Paramètres : dossier invalide ou inaccessible refusé, puis dossier choisi + copie par e-mail
    assert.throws(() => s.ctx.assistantParametres({ dossierPdf: 'pas un lien' }), /non reconnu/);
    assert.throws(() => s.ctx.assistantParametres({ dossierPdf: 'https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOp' }), /pas accessible avec le compte responsable@example.com/);
    assert.throws(() => s.ctx.assistantParametres({ copiePdf: 'pas-une-adresse' }), /non valide/);
    const choisi = s.ctx.DriveApp.getRootFolder().createFolder('Archives clients - PDF').getId();
    e = s.ctx.assistantParametres({ structure: 'Labo Géotechnique du Sahel', dossierPdf: `https://drive.google.com/drive/folders/${choisi}?usp=sharing`, copiePdf: 'archives@example.com, direction@example.com', jourRecap: 'Mercredi', heureRecap: '18' });
    assert.equal(e.structure, 'Labo Géotechnique du Sahel');
    assert.equal(e.dossierPdf, 'Archives clients - PDF');
    assert.equal(e.parametres.find(x => x.cle === 'copiePdf').valeur, 'archives@example.com, direction@example.com');

    // La connexion transmet le nom de la structure à l'application
    assert.equal(s.ctx.connexion('A.DIALLO', '5432', false).parametres.structure, 'Labo Géotechnique du Sahel');

    // PDF : rangé dans le dossier choisi, copie envoyée une seule fois
    s.ctx.saveFichier(t, 'pdf_x1', PDF, 'GEO-7 Rapport.pdf');
    const pdf = [...s.fichiers.values()].find(f => f.type === 'application/pdf' && !f.corbeille);
    assert.equal(pdf.dossier, choisi);
    assert.equal(s.mails.length, 1);
    assert.equal(s.mails[0].to, 'archives@example.com,direction@example.com');
    assert.match(s.mails[0].subject, /^Labo Géotechnique du Sahel — GéoPilot : nouveau document « GEO-7 Rapport »/);
    assert.equal(s.mails[0].attachments[0].getContentType(), 'application/pdf');
    s.ctx.saveFichier(t, 'pdf_x1', PDF, 'GEO-7 Rapport.pdf'); // renvoi du même fichier (reprise hors ligne)
    assert.equal(s.mails.length, 1);

    // Récapitulatif au jour et à l'heure choisis
    e = s.ctx.assistantRecap(true);
    assert.equal(e.recap, true);
    assert.deepEqual([s.declencheurs[0].jour, s.declencheurs[0].heure], ['WEDNESDAY', 18]);
    assert.equal(s.ctx.assistantRecap(false).recap, false);
});

test('construction Apps Script : assistant et adresse de l\'application de terrain inclus', () => {
    const { construire } = require('../build/apps-script.js');
    const r = construire();
    const inst = fs.readFileSync(path.join(r.dist, 'Installation.gs'), 'utf8');
    const cfg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'build', 'terrain.config.json'), 'utf8'));
    assert.ok(!inst.includes('__PAGE_TERRAIN__'));
    assert.ok(inst.includes(`const PAGE_TERRAIN = '${cfg.page}';`));
    assert.ok(fs.existsSync(path.join(r.dist, 'Assistant.html')));
});

test("sécurité : un visiteur de l'application web ne peut pas utiliser l'assistant ni le menu du Sheet", () => {
    const s = creerServeur();
    s.visiteur('');                         // visiteur anonyme de la page de connexion
    const refus = /Réservé au responsable/;
    assert.throws(() => s.ctx.assistantAdministrateur('PIRATE', 'x', '123456'), refus);
    assert.throws(() => s.ctx.assistantParametres({ copiePdf: 'pirate@example.com' }), refus);
    assert.throws(() => s.ctx.assistantRecap(false), refus);
    assert.throws(() => s.ctx.assistantInstaller(), refus);
    assert.throws(() => s.ctx.etatInstallation(), refus);
    assert.throws(() => s.ctx.installer(), refus);
    assert.throws(() => s.ctx.recapHebdomadaire(), refus);
    assert.throws(() => s.ctx.recapHebdomadaire({ triggerUid: 'invente' }), refus);
    assert.throws(() => s.ctx.envoyerRecapMaintenant(), refus);
    assert.throws(() => s.ctx.programmerRecap(), refus);
    assert.throws(() => s.ctx.arreterRecap(), refus);
    s.visiteur('autre.personne@example.com'); // compte Google d'un visiteur connecté
    assert.throws(() => s.ctx.assistantAdministrateur('PIRATE', 'x', '123456'), refus);
    assert.ok(!s.feuilles.get('Utilisateurs').some(l => l[0] === 'PIRATE'));
    assert.equal(s.mails.length, 0);

    // Le déclencheur hebdomadaire, lui, fonctionne sans utilisateur actif
    s.visiteur('responsable@example.com');
    s.ctx.programmerRecap();
    s.visiteur('');
    assert.doesNotThrow(() => s.ctx.recapHebdomadaire({ triggerUid: s.declencheurs[0].getUniqueId() }));
});

test("paramètres depuis l'application : Administrateur et Direction seulement, mêmes contrôles, récapitulatif reprogrammé", () => {
    const s = creerServeur();
    s.ctx.assistantInstaller();
    s.ctx.assistantAdministrateur('DIR', 'Directrice', 'dir-2026');
    s.feuilles.get('Utilisateurs').push(['TECH', 'Technicien', 'tech-2026', 'Technicien', 'Oui', '', 'Non'], ['DIRE', 'Direction', 'dire-2026', 'Direction', 'Oui', '', 'Non']);
    s.ctx.assistantRecap(true);
    s.visiteur('');                         // la suite se passe dans l'application web

    const tech = s.connecter('TECH', 'tech-2026');
    assert.throws(() => s.ctx.parametresInstallation(tech), /réservés aux rôles Administrateur et Direction/);
    assert.throws(() => s.ctx.enregistrerParametresInstallation(tech, { structure: 'X' }), /réservés/);
    assert.throws(() => s.ctx.parametresInstallation('jeton-faux'), /SESSION_EXPIREE/);
    assert.match(s.post('enregistrerParametresInstallation', tech, { structure: 'X' }).err, /réservés/);

    const dir = s.connecter('DIRE', 'dire-2026');
    let e = s.ctx.parametresInstallation(dir);
    assert.deepEqual([...e.parametres.map(p => p.cle)], ['structure', 'dossierPdf', 'copiePdf', 'expediteur', 'jourRecap', 'heureRecap']);
    assert.equal(e.dossierPdf, 'GeoPilot-documents');
    assert.equal(e.recap, true);
    assert.equal(e.administrateurs, undefined, 'pas de liste des comptes dans l\'application');
    assert.throws(() => s.ctx.enregistrerParametresInstallation(dir, { copiePdf: 'pas-une-adresse' }), /non valide/);
    assert.throws(() => s.ctx.enregistrerParametresInstallation(dir, { heureRecap: '25' }), /de 0 à 23/);
    e = s.ctx.enregistrerParametresInstallation(dir, { structure: 'Labo du Sahel', jourRecap: 'Vendredi', heureRecap: '16', inconnu: 'ignoré' });
    assert.equal(e.publics.structure, 'Labo du Sahel');
    assert.equal(s.declencheurs.length, 1);
    assert.deepEqual([s.declencheurs[0].jour, s.declencheurs[0].heure], ['FRIDAY', 16]);
    assert.ok(!s.feuilles.get('Paramètres').some(l => l[0] === 'inconnu'));
    assert.ok(s.feuilles.get('Journal').some(l => l[1] === 'DIRE' && /Paramètres de l'installation modifiés/.test(l[2])));
    // Application de terrain : même point d'accès, mêmes contrôles
    assert.equal(s.post('parametresInstallation', dir).r.publics.structure, 'Labo du Sahel');
});
