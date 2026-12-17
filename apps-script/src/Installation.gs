/**
 * GéoPilot — paramètres et assistant d'installation (sans toucher au code).
 * ------------------------------------------------------------------------
 * Le responsable de l'application installe GéoPilot en faisant une copie du Google Sheet modèle (lien
 * « …/copy »), puis suit l'assistant (menu GéoPilot › Assistant d'installation). Tout se règle ensuite :
 *   - dans la feuille « Paramètres » : nom de la structure, dossier Drive des PDF, copie des PDF par e-mail,
 *     expéditeur, jour et heure du récapitulatif ;
 *   - dans la feuille « Utilisateurs » : les personnes, leur code, leur rôle, leur e-mail.
 * L'application s'exécute avec le compte Google de la personne qui l'a déployée : la base, les photos et les PDF
 * sont rangés dans son Drive, et les e-mails partent de son adresse.
 */

const FEUILLE_PARAMETRES = 'Paramètres';
const ENTETES_PARAMETRES = ['Paramètre', 'Valeur', 'Explication'];
// Adresse publique de l'application de terrain (remplacée par « npm run build » à partir de build/terrain.config.json)
const PAGE_TERRAIN = '__PAGE_TERRAIN__';

const PARAMETRES = [
  { cle: 'structure', libelle: 'Nom de la structure', defaut: '', aide: "Affiché dans l'application, en tête des rapports et dans les e-mails." },
  { cle: 'dossierPdf', libelle: 'Dossier Drive des PDF', defaut: '', aide: "Lien du dossier Google Drive où ranger les PDF déposés dans les affaires (un dossier de votre Drive ou d'un Drive partagé où vous pouvez écrire). Vide : sous-dossier « GeoPilot-documents » à côté de ce Sheet." },
  { cle: 'copiePdf', libelle: 'Copie des PDF par e-mail', defaut: '', aide: "Adresse(s) e-mail qui reçoivent chaque nouveau PDF en pièce jointe, séparées par des virgules. Vide : aucun envoi." },
  { cle: 'expediteur', libelle: "Nom de l'expéditeur des e-mails", defaut: 'GéoPilot', aide: "Nom affiché comme expéditeur. Les e-mails partent de l'adresse du compte qui a déployé l'application." },
  { cle: 'jourRecap', libelle: 'Jour du récapitulatif', defaut: 'Lundi', aide: 'Jour d’envoi du récapitulatif hebdomadaire (Lundi à Dimanche). Relancez « Programmer le récapitulatif » après un changement.' },
  { cle: 'heureRecap', libelle: 'Heure du récapitulatif', defaut: 7, aide: "Heure d'envoi, de 0 à 23 (heure du fuseau du projet)." }
];
const JOURS_ = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const JOURS_GAS_ = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];

function feuilleParametres_() {
  const sh = feuille_(FEUILLE_PARAMETRES, ENTETES_PARAMETRES);
  // Ajoute les paramètres manquants (nouvelle version) sans toucher aux valeurs saisies
  const v = sh.getDataRange().getValues();
  const presents = v.slice(1).map(function (l) { return cle_(l[0]); });
  PARAMETRES.forEach(function (p) {
    if (presents.indexOf(cle_(p.libelle)) < 0) sh.appendRow([p.libelle, p.defaut, p.aide]);
  });
  return sh;
}

/** Valeurs des paramètres, par clé (valeur par défaut si la ligne est absente ou vide). */
function parametres_() {
  const out = {};
  PARAMETRES.forEach(function (p) { out[p.cle] = p.defaut; });
  const sh = classeur_().getSheetByName(FEUILLE_PARAMETRES);
  if (!sh) return out;
  sh.getDataRange().getValues().slice(1).forEach(function (l) {
    const p = PARAMETRES.filter(function (x) { return cle_(x.libelle) === cle_(l[0]); })[0];
    if (p && norm_(l[1]) !== '') out[p.cle] = typeof p.defaut === 'number' ? Number(l[1]) : norm_(l[1]);
  });
  return out;
}

/** Paramètres utiles à la page (envoyés à la connexion). */
function parametresPublics_() {
  const p = parametres_();
  return { structure: p.structure };
}

/** Adresses e-mail valides d'une liste « a@x.fr, b@y.fr ». */
function emails_(texte) {
  return String(texte || '').split(/[,;\s]+/).filter(function (e) { return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e); });
}

/** Identifiant d'un dossier Drive à partir de son lien ou de son identifiant. */
function idDossier_(texte) {
  const t = norm_(texte);
  const m = /\/folders\/([\w-]+)/.exec(t) || /[?&]id=([\w-]+)/.exec(t) || /^([\w-]{10,})$/.exec(t);
  return m ? m[1] : '';
}

function jourRecap_(p) {
  const i = JOURS_.indexOf(cle_(p.jourRecap).normalize('NFD').replace(/[̀-ͯ]/g, ''));
  return i < 0 ? 1 : i;
}
function heureRecap_(p) {
  const h = Math.round(Number(p.heureRecap));
  return isFinite(h) && h >= 0 && h <= 23 ? h : 7;
}

/* ---------- copie du modèle : jamais de lien avec les fichiers d'une autre installation ---------- */
const PROPRIETES_DONNEES_ = ['DB_FILE_ID', 'DB_REV', 'PHOTO_FOLDER_ID', 'FICHIER_FOLDER_ID', 'FICHIER_FOLDER_SRC', 'BACKUP_FOLDER_ID', 'DOSSIER_ID'];
function oublierAutreInstallation_(ss) {
  const ancien = props_().getProperty('SHEET_ID');
  if (ancien && ancien !== ss.getId()) PROPRIETES_DONNEES_.forEach(function (k) { props_().deleteProperty(k); });
}

/* ---------- qui peut régler l'installation ---------- */
/**
 * Réservé aux personnes qui ouvrent le Google Sheet (assistant, menu GéoPilot) : le script y tourne avec leur compte,
 * l'utilisateur actif est donc aussi l'utilisateur effectif. Depuis l'application web (exécutée avec le compte
 * qui l'a déployée), un visiteur n'est pas l'utilisateur effectif : ces fonctions lui sont refusées, même appelées
 * directement par google.script.run.
 */
function exigerResponsable_() {
  let actif = '', effectif = '';
  try { actif = String(Session.getActiveUser().getEmail() || '').toLowerCase(); } catch (e) { /* inconnu */ }
  try { effectif = String(Session.getEffectiveUser().getEmail() || '').toLowerCase(); } catch (e) { /* inconnu */ }
  if (!actif || actif !== effectif) throw new Error('Réservé au responsable de GéoPilot : ouvrez le Google Sheet, menu GéoPilot.');
  return actif;
}

/** Rôles qui règlent les paramètres depuis l'application : Administrateur et Direction. */
const ROLES_PARAMETRES = ['Administrateur', 'Direction'];
function exigerRoleParametres_(u) {
  if (ROLES_PARAMETRES.indexOf(GeoDroits.role(u.role)) < 0) throw new Error('DROITS : les paramètres de l\'installation sont réservés aux rôles Administrateur et Direction.');
}

function recapProgramme_() {
  try { return ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'recapHebdomadaire'; }); } catch (e) { return false; }
}

/* ---------- état de l'installation, lu par l'assistant ---------- */
function etatInstallation() {
  exigerResponsable_();
  return etatInstallation_();
}
function etatInstallation_() {
  const ss = classeur_();
  const p = parametres_();
  const utilisateurs = classeur_().getSheetByName(FEUILLE_UTILISATEURS);
  const lignes = utilisateurs ? utilisateurs.getDataRange().getValues().slice(1) : [];
  const admins = lignes.filter(function (l) { return norm_(l[0]) && norm_(l[2]) && GeoDroits.role(l[3]) === 'Administrateur' && cle_(l[4]) !== 'non'; });
  let url = '';
  try { url = ScriptApp.getService().getUrl() || ''; } catch (e) { /* pas encore déployée */ }
  const installe = !!props_().getProperty('DB_FILE_ID') && !!ss.getSheetByName(FEUILLE_PARAMETRES);
  let dossierPdf = '', erreurDossier = '';
  // Avant l'étape 1, aucun dossier n'est créé (le Sheet peut encore être à la racine du Drive)
  if (installe) { try { dossierPdf = fichierFolder_().getName(); } catch (e) { erreurDossier = String(e.message || e); } }
  const recap = recapProgramme_();
  let editeur = '';
  try { editeur = 'https://script.google.com/home/projects/' + ScriptApp.getScriptId() + '/edit'; } catch (e) { /* rien */ }
  let compte = '';
  try { compte = Session.getEffectiveUser().getEmail(); } catch (e) { /* rien */ }
  return {
    installe: installe,
    compte: compte,
    structure: p.structure,
    parametres: PARAMETRES.map(function (x) { return { cle: x.cle, libelle: x.libelle, valeur: p[x.cle], aide: x.aide }; }),
    administrateurs: admins.map(function (l) { return norm_(l[0]); }),
    utilisateurs: lignes.filter(function (l) { return norm_(l[0]); }).length,
    url: url,
    terrain: url && PAGE_TERRAIN.indexOf('http') === 0 ? PAGE_TERRAIN + '?serveur=' + encodeURIComponent(url) : '',
    editeur: editeur,
    dossierPdf: dossierPdf, erreurDossier: erreurDossier,
    recap: recap, jourRecap: JOURS_[jourRecap_(p)], heureRecap: heureRecap_(p)
  };
}

/* ---------- actions de l'assistant (réservées aux personnes qui peuvent modifier le Sheet) ---------- */
function assistantInstaller() {
  exigerResponsable_();
  installer(true);
  return etatInstallation_();
}

/** Enregistre les paramètres saisis dans l'assistant (clé → valeur). Vérifie le dossier Drive. */
function assistantParametres(valeurs) {
  exigerResponsable_();
  enregistrerParametres_(valeurs);
  return etatInstallation_();
}

/** Écrit les paramètres (clé → valeur) dans la feuille, après contrôle ; reprogramme le récapitulatif s'il est actif. */
function enregistrerParametres_(valeurs) {
  const sh = feuilleParametres_();
  const v = sh.getDataRange().getValues();
  PARAMETRES.forEach(function (p) {
    if (!valeurs || !Object.prototype.hasOwnProperty.call(valeurs, p.cle)) return;
    let val = norm_(valeurs[p.cle]);
    if (p.cle === 'dossierPdf' && val) {
      const id = idDossier_(val);
      if (!id) throw new Error("Lien de dossier Drive non reconnu : copiez l'adresse du dossier ouvert dans Google Drive.");
      try { DriveApp.getFolderById(id).getName(); } catch (e) { throw new Error("Ce dossier Drive n'est pas accessible avec le compte " + compteCourant_() + '.'); }
    }
    if (p.cle === 'copiePdf' && val && !emails_(val).length) throw new Error('Adresse e-mail non valide : ' + val);
    if (p.cle === 'heureRecap' && val !== '' && !(Number(val) >= 0 && Number(val) <= 23)) throw new Error("L'heure du récapitulatif va de 0 à 23.");
    for (let i = 1; i < v.length; i++) {
      if (cle_(v[i][0]) === cle_(p.libelle)) { sh.getRange(i + 1, 2).setValue(val); return; }
    }
    sh.appendRow([p.libelle, val, p.aide]);
  });
  props_().deleteProperty('FICHIER_FOLDER_ID'); // le dossier des PDF est relu
  if (valeurs && ('jourRecap' in valeurs || 'heureRecap' in valeurs) && recapProgramme_()) programmerRecap_();
}

/* ---------- paramètres depuis l'application (rôles Administrateur et Direction) ---------- */
function etatParametres_() {
  const p = parametres_();
  let dossierPdf = '', erreurDossier = '';
  try { dossierPdf = fichierFolder_().getName(); } catch (e) { erreurDossier = String(e.message || e); }
  return {
    parametres: PARAMETRES.map(function (x) { return { cle: x.cle, libelle: x.libelle, valeur: p[x.cle], aide: x.aide }; }),
    jours: JOURS_.map(function (j) { return j.charAt(0).toUpperCase() + j.slice(1); }),
    compte: compteCourant_(),
    dossierPdf: dossierPdf, erreurDossier: erreurDossier,
    recap: recapProgramme_(), jourRecap: JOURS_[jourRecap_(p)], heureRecap: heureRecap_(p),
    publics: parametresPublics_()
  };
}

function parametresInstallation(token) {
  exigerRoleParametres_(session_(token));
  return etatParametres_();
}

function enregistrerParametresInstallation(token, valeurs) {
  const u = session_(token);
  exigerRoleParametres_(u);
  const permis = {};
  PARAMETRES.forEach(function (p) { if (valeurs && Object.prototype.hasOwnProperty.call(valeurs, p.cle)) permis[p.cle] = valeurs[p.cle]; });
  enregistrerParametres_(permis);
  journal_(u.id, 'Paramètres de l\'installation modifiés (' + Object.keys(permis).join(', ') + ')');
  return etatParametres_();
}

/** Crée (ou met à jour) un compte administrateur dans la feuille « Utilisateurs ». */
function assistantAdministrateur(identifiant, nom, code, email) {
  exigerResponsable_();
  const id = norm_(identifiant), c = norm_(code);
  if (!/^[\w.@-]{2,40}$/.test(id)) throw new Error("Identifiant : 2 à 40 caractères, lettres, chiffres, point, tiret.");
  if (c.length < 4) throw new Error("Code d'accès : 4 caractères au moins.");
  if (email && !emails_(email).length) throw new Error('Adresse e-mail non valide.');
  const sh = feuille_(FEUILLE_UTILISATEURS, ENTETES_UTILISATEURS);
  const v = sh.getDataRange().getValues();
  const ligne = [id, norm_(nom) || id, c, 'Administrateur', 'Oui', norm_(email), email ? 'Oui' : 'Non'];
  for (let i = 1; i < v.length; i++) {
    if (cle_(v[i][0]) === cle_(id)) { sh.getRange(i + 1, 1, 1, ligne.length).setValues([ligne]); journal_(id, 'Compte administrateur mis à jour (assistant)'); return etatInstallation_(); }
  }
  sh.appendRow(ligne);
  journal_(id, 'Compte administrateur créé (assistant)');
  return etatInstallation_();
}

function assistantRecap(actif) {
  exigerResponsable_();
  if (actif) programmerRecap_(); else arreterRecap_();
  return etatInstallation_();
}

function compteCourant_() {
  try { return Session.getEffectiveUser().getEmail() || 'actuel'; } catch (e) { return 'actuel'; }
}

function ouvrirAssistant() {
  SpreadsheetApp.getUi().showSidebar(HtmlService.createHtmlOutputFromFile('Assistant').setTitle("GéoPilot — installation"));
}
