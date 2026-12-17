/**
 * GéoPilot — application web Google Apps Script, liée au Google Sheet « GéoPilot »
 * ------------------------------------------------------------------------------
 * Fichiers du projet Apps Script (générés par « npm run build ») :
 *   - Code.gs         ce fichier : serveur, connexion par code et base de données partagée
 *   - Droits.gs       les droits par rôle (même fichier que droits.js de la page)
 *   - Recap.gs        le contenu du récapitulatif hebdomadaire envoyé par e-mail
 *   - Installation.gs les paramètres (feuille « Paramètres ») et l'assistant d'installation (Assistant.html)
 *   - Index.html contient aussi xlsx.js (exports Excel)
 *   - Login.html      la page de connexion (seule page servie sans code)
 *   - Index.html      l'application complète, envoyée seulement après une connexion réussie
 *   - appsscript.json le manifeste
 *
 * Accès protégé par code : la feuille « Utilisateurs » du Sheet liste les personnes autorisées
 * (Identifiant, Nom et prénom, Code d'accès, Rôle, Actif, E-mail, Récapitulatif). Sans identifiant et code valides,
 * ni l'application ni les données ne sont envoyées. Après 5 codes faux, l'identifiant est bloqué 15 min.
 * Chaque connexion est notée dans la feuille « Journal ».
 *
 * Droits par rôle (Technicien, Laborantin, Ingénieur, Direction, Administrateur) : chaque enregistrement est
 * comparé à la base en place, et refusé s'il modifie une partie que le rôle ne peut pas modifier (voir droits.js).
 * Un rôle vide ou inconnu vaut Technicien, le plus restreint.
 *
 * Application de terrain (page installable hors ligne, construite par « npm run build:terrain ») : elle appelle doPost,
 * qui n'expose que les fonctions de la liste API_TERRAIN, avec les mêmes contrôles de session et de droits.
 *
 * La base est un fichier JSON « GeoPilot-donnees.json » rangé dans le même dossier Drive que le Sheet.
 * Une copie de la base est faite chaque jour dans le sous-dossier « GeoPilot-sauvegardes »
 * (les 60 dernières sont conservées).
 *
 * Plusieurs personnes peuvent travailler en même temps : chaque enregistrement indique la version
 * de base sur laquelle il s'appuie ; si un collègue a enregistré entre-temps, le serveur refuse
 * et renvoie la base à jour, que l'application fusionne projet par projet avant de réessayer.
 */

const DB_NAME = 'GeoPilot-donnees.json';
const BACKUP_FOLDER = 'GeoPilot-sauvegardes';
const BACKUPS_KEPT = 60;
const MAX_CHARS = 10 * 1024 * 1024;
// Fuseau horaire du projet Apps Script (Paramètres du projet), celui de la structure qui l'installe
function tz_() { try { return Session.getScriptTimeZone() || 'Europe/Paris'; } catch (e) { return 'Europe/Paris'; } }

const FEUILLE_UTILISATEURS = 'Utilisateurs';
const FEUILLE_JOURNAL = 'Journal';
const ENTETES_UTILISATEURS = ['Identifiant', 'Nom et prénom', "Code d'accès", 'Rôle (Technicien / Laborantin / Ingénieur / Direction / Administrateur)', 'Actif (Oui / Non)', 'E-mail', 'Récapitulatif hebdomadaire (Oui / Non)'];
const ENTETES_JOURNAL = ['Date', 'Identifiant', 'Événement'];
const SESSION_S = 6 * 3600;   // durée d'une session sans activité (maximum du cache Apps Script)
const ESSAIS_MAX = 5;         // codes faux avant blocage
const BLOCAGE_S = 15 * 60;    // durée du blocage
const ERR_SESSION = 'SESSION_EXPIREE';

/* ---------- page web ---------- */
function doGet() {
  return HtmlService.createHtmlOutputFromFile('Login')
    .setTitle('GéoPilot – Gestion des projets géotechniques')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/*
 * Point d'accès de l'application de terrain (page installable hors ligne, servie depuis un autre site).
 * Requête POST, corps JSON { fn, args } ; réponse JSON { ok: true, r } ou { ok: false, err }.
 * Seules les fonctions ci-dessous sont appelables, avec les mêmes contrôles (session, droits) que la page Apps Script ;
 * la connexion ne renvoie jamais l'application elle-même.
 */
const API_TERRAIN = {
  connexion: function (a) { return connexion(a[0], a[1], false); },
  deconnexion: function (a) { return deconnexion(a[0]); },
  getRev: function (a) { return getRev(a[0]); },
  loadDb: function (a) { return loadDb(a[0]); },
  saveDb: function (a) { return saveDb(a[0], a[1], a[2]); },
  savePhoto: function (a) { return savePhoto(a[0], a[1], a[2]); },
  getPhoto: function (a) { return getPhoto(a[0], a[1]); },
  deletePhoto: function (a) { return deletePhoto(a[0], a[1]); },
  saveFichier: function (a) { return saveFichier(a[0], a[1], a[2], a[3]); },
  getFichier: function (a) { return getFichier(a[0], a[1]); },
  deleteFichier: function (a) { return deleteFichier(a[0], a[1]); },
  parametresInstallation: function (a) { return parametresInstallation(a[0]); },
  enregistrerParametresInstallation: function (a) { return enregistrerParametresInstallation(a[0], a[1]); }
};

function doPost(e) {
  let out;
  try {
    const q = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const fn = Object.prototype.hasOwnProperty.call(API_TERRAIN, q.fn) ? API_TERRAIN[q.fn] : null;
    if (!fn) throw new Error('Fonction inconnue');
    out = { ok: true, r: fn(Array.isArray(q.args) ? q.args : []) };
  } catch (err) {
    out = { ok: false, err: String((err && err.message) || err) };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

/* ---------- Google Sheet et dossier de l'application ---------- */
function props_() { return PropertiesService.getScriptProperties(); }

function classeur_() {
  let ss = null;
  try { ss = SpreadsheetApp.getActiveSpreadsheet(); } catch (e) { /* appel depuis l'application web */ }
  if (ss) {
    if (props_().getProperty('SHEET_ID') !== ss.getId()) {
      oublierAutreInstallation_(ss); // copie du modèle : aucun lien avec les fichiers de l'installation d'origine
      props_().setProperty('SHEET_ID', ss.getId());
    }
    return ss;
  }
  const id = props_().getProperty('SHEET_ID');
  if (!id) throw new Error('Google Sheet GéoPilot introuvable : ouvrez le Sheet puis le menu GéoPilot › Installer.');
  return SpreadsheetApp.openById(id);
}

/** Dossier Drive qui contient le Sheet : la base et les sauvegardes y sont rangées. */
function dossier_() {
  const parents = DriveApp.getFileById(classeur_().getId()).getParents();
  return parents.hasNext() ? parents.next() : DriveApp.getRootFolder();
}

function feuille_(nom, entetes) {
  const ss = classeur_();
  let sh = ss.getSheetByName(nom);
  if (!sh) {
    sh = ss.insertSheet(nom);
    sh.getRange(1, 1, 1, entetes.length).setValues([entetes]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

/* ---------- connexion par code ---------- */
const norm_ = s => String(s == null ? '' : s).trim();
const cle_ = s => norm_(s).toLowerCase();
function cache_() { return CacheService.getScriptCache(); }

function journal_(identifiant, evenement) {
  try { feuille_(FEUILLE_JOURNAL, ENTETES_JOURNAL).appendRow([new Date(), identifiant, evenement]); } catch (e) { /* journal facultatif */ }
}

function utilisateur_(identifiant) {
  const lignes = feuille_(FEUILLE_UTILISATEURS, ENTETES_UTILISATEURS).getDataRange().getValues().slice(1);
  const k = cle_(identifiant);
  for (let i = 0; i < lignes.length; i++) {
    const l = lignes[i];
    if (k && cle_(l[0]) === k) {
      return {
        id: norm_(l[0]), nom: norm_(l[1]) || norm_(l[0]), code: norm_(l[2]), role: GeoDroits.role(l[3]), actif: cle_(l[4]) !== 'non',
        email: norm_(l[5]), recap: cle_(l[6]) === 'oui'
      };
    }
  }
  return null;
}

/**
 * Vérifie l'identifiant et le code. En cas de succès, ouvre une session et renvoie
 * { token, nom, role, html } — html (l'application) seulement si avecApp est vrai.
 */
function connexion(identifiant, code, avecApp) {
  const id = norm_(identifiant);
  const essaisCle = 'E_' + cle_(id);
  const essais = Number(cache_().get(essaisCle) || 0);
  if (essais >= ESSAIS_MAX) throw new Error('Trop de codes erronés : réessayez dans 15 minutes.');

  const u = id ? utilisateur_(id) : null;
  if (!u || !u.actif || !u.code || u.code !== norm_(code)) {
    cache_().put(essaisCle, String(essais + 1), BLOCAGE_S);
    journal_(id, u && !u.actif ? 'Refus : compte inactif' : 'Refus : identifiant ou code erroné');
    Utilities.sleep(800); // ralentit les essais en série
    throw new Error('Identifiant ou code d\'accès incorrect.');
  }
  cache_().remove(essaisCle);
  const token = Utilities.getUuid();
  cache_().put('S_' + token, JSON.stringify({ id: u.id, nom: u.nom, role: u.role }), SESSION_S);
  journal_(u.id, 'Connexion');
  const r = { token: token, id: u.id, nom: u.nom, role: u.role, parametres: parametresPublics_() };
  if (avecApp) r.html = HtmlService.createHtmlOutputFromFile('Index').getContent();
  return r;
}

/** Rouvre l'application avec une session encore valide (rechargement de la page). */
function reprendre(token) {
  const s = session_(token);
  return { token: token, id: s.id, nom: s.nom, role: s.role, parametres: parametresPublics_(), html: HtmlService.createHtmlOutputFromFile('Index').getContent() };
}

function deconnexion(token) {
  const s = cache_().get('S_' + norm_(token));
  if (s) { cache_().remove('S_' + norm_(token)); journal_(JSON.parse(s).id, 'Déconnexion'); }
  return true;
}

/** Session valide, prolongée à chaque appel ; sinon erreur SESSION_EXPIREE. */
function session_(token) {
  const k = 'S_' + norm_(token);
  const s = token ? cache_().get(k) : null;
  if (!s) throw new Error(ERR_SESSION);
  const u = JSON.parse(s);
  // Un compte désactivé ou dont le code a changé perd sa session au prochain appel
  const actuel = utilisateur_(u.id);
  if (!actuel || !actuel.actif || !actuel.code) { cache_().remove(k); throw new Error(ERR_SESSION); }
  cache_().put(k, s, SESSION_S);
  return u;
}

/* ---------- base partagée (toutes les fonctions exigent une session) ---------- */
function rev_() { return Number(props_().getProperty('DB_REV') || 0); }

function dbFile_(create) {
  const id = props_().getProperty('DB_FILE_ID');
  if (id) {
    try {
      const f = DriveApp.getFileById(id);
      if (!f.isTrashed()) return f;
    } catch (e) { /* fichier supprimé : on en recrée un */ }
  }
  // Fichier de base déjà déposé dans le dossier (reprise d'une ancienne version)
  const it = dossier_().getFilesByName(DB_NAME);
  while (it.hasNext()) {
    const f = it.next();
    if (!f.isTrashed()) { props_().setProperty('DB_FILE_ID', f.getId()); return f; }
  }
  if (!create) return null;
  const f = dossier_().createFile(DB_NAME, '{}', MimeType.PLAIN_TEXT);
  props_().setProperty('DB_FILE_ID', f.getId()); // le numéro de version continue
  return f;
}

function read_(f) {
  const text = f ? f.getBlob().getDataAsString('UTF-8') : '';
  return text && text !== '{}' ? text : null;
}

/** Base complète : { rev, json } (json null si la base n'a jamais été enregistrée). */
function loadDb(token) {
  session_(token);
  return { rev: rev_(), json: read_(dbFile_(false)) };
}

/** Numéro de version de la base, pour savoir si un collègue a enregistré. */
function getRev(token) {
  session_(token);
  return rev_();
}

/**
 * Enregistre la base si personne ne l'a modifiée depuis la version baseRev.
 * Sinon renvoie { conflict: true, rev, json } avec la base à jour.
 */
function saveDb(token, json, baseRev) {
  const u = session_(token);
  const text = String(json || '');
  if (text.length > MAX_CHARS) throw new Error('Base trop volumineuse (' + Math.round(text.length / 1048576) + ' Mo)');
  const data = JSON.parse(text);
  if (!data || !Array.isArray(data.projects) || !Array.isArray(data.resources)) throw new Error('Format de base invalide');

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const rev = rev_();
    if (Number(baseRev) !== rev) return { conflict: true, rev: rev, json: read_(dbFile_(false)) };
    // Droits : la base envoyée ne doit modifier que ce que le rôle permet
    const avant = read_(dbFile_(false));
    const refus = GeoDroits.controle(u.role, avant ? JSON.parse(avant) : {}, data);
    if (refus.length) {
      journal_(u.id, "Refus d'enregistrement : " + refus.map(function (r) { return r.objet; }).slice(0, 5).join(', '));
      throw new Error('DROITS: ' + GeoDroits.message(u.role, refus));
    }
    const f = dbFile_(true);
    backup_(f);
    f.setContent(text);
    props_().setProperty('DB_REV', String(rev + 1));
    return { conflict: false, rev: rev + 1 };
  } finally {
    lock.releaseLock();
  }
}

/* ---------- photos d'échantillons (une par fichier, hors de la base) ---------- */
const PHOTO_FOLDER = 'GeoPilot-photos';
const PHOTO_MAX = 4 * 1024 * 1024;
const PHOTO_ID = /^[A-Za-z0-9_-]{1,80}$/;

function photoFolder_() {
  const id = props_().getProperty('PHOTO_FOLDER_ID');
  if (id) {
    try {
      const d = DriveApp.getFolderById(id);
      if (!d.isTrashed || !d.isTrashed()) return d;
    } catch (e) { /* dossier supprimé : on le recrée */ }
  }
  const parent = dossier_();
  const it = parent.getFoldersByName(PHOTO_FOLDER);
  const d = it.hasNext() ? it.next() : parent.createFolder(PHOTO_FOLDER);
  props_().setProperty('PHOTO_FOLDER_ID', d.getId());
  return d;
}

function photoFile_(id) {
  if (!PHOTO_ID.test(String(id))) throw new Error('Identifiant de photo invalide');
  const it = photoFolder_().getFilesByName(id + '.txt');
  while (it.hasNext()) { const f = it.next(); if (!f.isTrashed()) return f; }
  return null;
}

/** Enregistre une photo (image JPEG/PNG en data URL). */
function droitPhotos_(u) {
  if (!GeoDroits.peut(u.role, 'terrain') && !GeoDroits.peut(u.role, 'labo')) throw new Error('DROITS: ' + GeoDroits.message(u.role, [{ domaine: 'terrain' }]));
}

function savePhoto(token, id, dataUrl) {
  droitPhotos_(session_(token));
  const text = String(dataUrl || '');
  if (!/^data:image\/(jpeg|png|webp);base64,/.test(text)) throw new Error('Image invalide');
  if (text.length > PHOTO_MAX) throw new Error('Photo trop volumineuse');
  const f = photoFile_(id);
  if (f) f.setContent(text); else photoFolder_().createFile(id + '.txt', text, MimeType.PLAIN_TEXT);
  return true;
}

/** Image d'une photo, ou null si elle n'est pas sur le serveur. */
function getPhoto(token, id) {
  session_(token);
  const f = photoFile_(id);
  return f ? f.getBlob().getDataAsString('UTF-8') : null;
}

/** Met la photo à la corbeille du Drive (récupérable 30 jours). */
function deletePhoto(token, id) {
  droitPhotos_(session_(token));
  const f = photoFile_(id);
  if (f) f.setTrashed(true);
  return true;
}

/* ---------- pièces jointes PDF des affaires (une par fichier, rangées dans le Drive) ---------- */
const FICHIER_FOLDER = 'GeoPilot-documents';
const FICHIER_MAX = 14 * 1024 * 1024; // data URL d'un PDF de 10 Mo

function fichierFolder_() {
  // Dossier choisi dans la feuille « Paramètres » (Drive de l'installateur ou Drive partagé)
  const choisi = idDossier_(parametres_().dossierPdf);
  if (choisi) {
    try { return DriveApp.getFolderById(choisi); }
    catch (e) { throw new Error('Dossier Drive des PDF inaccessible : vérifiez le paramètre « Dossier Drive des PDF » (feuille Paramètres).'); }
  }
  const id = props_().getProperty('FICHIER_FOLDER_ID');
  if (id) {
    try {
      const d = DriveApp.getFolderById(id);
      if (!d.isTrashed || !d.isTrashed()) return d;
    } catch (e) { /* dossier supprimé : on le recrée */ }
  }
  const parent = dossier_();
  const it = parent.getFoldersByName(FICHIER_FOLDER);
  const d = it.hasNext() ? it.next() : parent.createFolder(FICHIER_FOLDER);
  props_().setProperty('FICHIER_FOLDER_ID', d.getId());
  return d;
}

// Le fichier du Drive s'appelle « identifiant - nom d'origine.pdf » : lisible dans le Drive, retrouvé par son identifiant
function fichier_(id) {
  if (!PHOTO_ID.test(String(id))) throw new Error('Identifiant de fichier invalide');
  const it = fichierFolder_().getFiles();
  while (it.hasNext()) {
    const f = it.next();
    const n = f.getName();
    if (!f.isTrashed() && (n === id + '.pdf' || n.indexOf(id + ' - ') === 0)) return f;
  }
  return null;
}

/** Enregistre un PDF (data URL) dans le Drive. Réservé aux rôles qui gèrent les documents. */
function saveFichier(token, id, dataUrl, nom) {
  const u = session_(token);
  if (!GeoDroits.peut(u.role, 'etudes')) throw new Error('DROITS: ' + GeoDroits.message(u.role, [{ domaine: 'etudes' }]));
  const text = String(dataUrl || '');
  const m = /^data:application\/pdf;base64,(.+)$/.exec(text);
  if (!m) throw new Error('PDF invalide');
  if (text.length > FICHIER_MAX) throw new Error('PDF trop volumineux (10 Mo au plus)');
  if (!PHOTO_ID.test(String(id))) throw new Error('Identifiant de fichier invalide');
  const propre = String(nom || 'document.pdf').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_').slice(0, 120).replace(/\.pdf$/i, '');
  const ancien = fichier_(id);
  if (ancien) ancien.setTrashed(true);
  const blob = Utilities.newBlob(Utilities.base64Decode(m[1]), 'application/pdf', id + ' - ' + propre + '.pdf');
  fichierFolder_().createFile(blob);
  // Copie par e-mail (feuille « Paramètres ») : seulement au premier dépôt de ce fichier
  const p = parametres_();
  const dest = emails_(p.copiePdf);
  if (dest.length && !ancien) {
    try {
      MailApp.sendEmail({
        to: dest.join(','), name: p.expediteur || 'GéoPilot',
        subject: (p.structure ? p.structure + ' — ' : '') + 'GéoPilot : nouveau document « ' + propre + ' »',
        body: 'Document déposé dans GéoPilot par ' + u.nom + ' le ' + Utilities.formatDate(new Date(), tz_(), 'dd/MM/yyyy HH:mm') + '.\nLe fichier est en pièce jointe et rangé dans le dossier Drive « ' + fichierFolder_().getName() + ' ».',
        attachments: [blob]
      });
    } catch (e) { journal_(u.id, 'Copie du PDF par e-mail impossible : ' + ((e && e.message) || e)); }
  }
  return true;
}

/** Contenu d'un PDF (data URL), ou null s'il n'est pas sur le serveur. */
function getFichier(token, id) {
  session_(token);
  const f = fichier_(id);
  return f ? 'data:application/pdf;base64,' + Utilities.base64Encode(f.getBlob().getBytes()) : null;
}

/** Met le PDF à la corbeille du Drive (récupérable 30 jours). */
function deleteFichier(token, id) {
  const u = session_(token);
  if (!GeoDroits.peut(u.role, 'etudes')) throw new Error('DROITS: ' + GeoDroits.message(u.role, [{ domaine: 'etudes' }]));
  const f = fichier_(id);
  if (f) f.setTrashed(true);
  return true;
}

/* ---------- sauvegardes quotidiennes ---------- */
function backupFolder_() {
  const parent = dossier_();
  const it = parent.getFoldersByName(BACKUP_FOLDER);
  return it.hasNext() ? it.next() : parent.createFolder(BACKUP_FOLDER);
}

function backup_(f) {
  const today = Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd');
  if (props_().getProperty('LAST_BACKUP') === today) return;
  const content = read_(f);
  if (!content) return; // rien à sauvegarder encore
  const folder = backupFolder_();
  folder.createFile('GeoPilot-' + today + '.json', content, MimeType.PLAIN_TEXT);
  const files = [];
  const it = folder.getFiles();
  while (it.hasNext()) files.push(it.next());
  files.sort(function (a, b) { return a.getName() < b.getName() ? 1 : -1; });
  files.slice(BACKUPS_KEPT).forEach(function (x) { x.setTrashed(true); });
  props_().setProperty('LAST_BACKUP', today);
}

/* ---------- menu du Google Sheet ---------- */
function onOpen() {
  SpreadsheetApp.getUi().createMenu('GéoPilot')
    .addItem("Assistant d'installation et paramètres", 'ouvrirAssistant')
    .addItem("Ouvrir l'application", 'ouvrirApplication')
    .addItem('Installer / vérifier', 'installer')
    .addSeparator()
    .addItem('Envoyer le récapitulatif maintenant', 'envoyerRecapMaintenant')
    .addItem('Programmer le récapitulatif hebdomadaire', 'programmerRecap')
    .addItem('Arrêter le récapitulatif hebdomadaire', 'arreterRecap')
    .addToUi();
}

/** Crée les feuilles si besoin, mémorise le Sheet et la base, demande les autorisations. */
function installer(silencieux) {
  exigerResponsable_();
  const ss = classeur_();
  // Sheet copié à la racine du Drive : un dossier « GéoPilot » rassemble le Sheet, la base, les photos et les PDF
  const fichierSheet = DriveApp.getFileById(ss.getId());
  const parents = fichierSheet.getParents();
  const racine = DriveApp.getRootFolder();
  if (!parents.hasNext() || parents.next().getId() === racine.getId()) fichierSheet.moveTo(racine.createFolder('GéoPilot'));
  feuilleParametres_();
  // En-têtes à jour (rôles, e-mail, récapitulatif) sans toucher aux lignes des utilisateurs
  const u = feuille_(FEUILLE_UTILISATEURS, ENTETES_UTILISATEURS);
  u.getRange(1, 1, 1, ENTETES_UTILISATEURS.length).setValues([ENTETES_UTILISATEURS]).setFontWeight('bold');
  listesUtilisateurs_(u);
  feuille_(FEUILLE_JOURNAL, ENTETES_JOURNAL);
  const f = dbFile_(true);
  const msg = 'Base : ' + f.getName() + ' (version ' + rev_() + '), dossier « ' + dossier_().getName() + ' ».\n' +
    "Les personnes autorisées et leur code d'accès se règlent dans la feuille « " + FEUILLE_UTILISATEURS + ' ».';
  Logger.log(msg);
  if (silencieux !== true) { try { SpreadsheetApp.getUi().alert('GéoPilot est prêt', msg, SpreadsheetApp.getUi().ButtonSet.OK); } catch (e) { /* lancé depuis l'éditeur */ } }
  return ss.getId();
}

// Menus déroulants de la feuille « Utilisateurs » : les cinq rôles, Oui / Non (remplacent les listes d'une version précédente)
function listesUtilisateurs_(u) {
  const liste = valeurs => SpreadsheetApp.newDataValidation().requireValueInList(valeurs, true).setAllowInvalid(false)
    .setHelpText('Choisissez : ' + valeurs.join(', ')).build();
  const n = Math.max(u.getMaxRows() - 1, 1);
  u.getRange(2, 4, n, 1).setDataValidation(liste(Object.keys(GeoDroits.ROLES)));
  u.getRange(2, 5, n, 1).setDataValidation(liste(['Oui', 'Non']));
  u.getRange(2, 7, n, 1).setDataValidation(liste(['Oui', 'Non']));
}

function ouvrirApplication() {
  const url = ScriptApp.getService().getUrl();
  const html = url
    ? '<p style="font:14px system-ui">Adresse de l\'application :</p><p><a href="' + url + '" target="_blank" style="font:600 14px system-ui">Ouvrir GéoPilot</a></p>'
    : '<p style="font:14px system-ui">L\'application n\'est pas encore déployée (Extensions › Apps Script › Déployer).</p>';
  SpreadsheetApp.getUi().showModelessDialog(HtmlService.createHtmlOutput(html).setWidth(320).setHeight(110), 'GéoPilot');
}

/* ---------- récapitulatif hebdomadaire par e-mail ---------- */
/**
 * Envoie le récapitulatif aux utilisateurs actifs qui ont une adresse e-mail et « Oui » dans la colonne
 * « Récapitulatif hebdomadaire ». Les factures n'apparaissent qu'aux rôles qui voient les finances.
 * Lancé chaque lundi par le déclencheur créé avec « Programmer le récapitulatif du lundi ». Renvoie le nombre d'envois.
 */
/** Lancé par le déclencheur hebdomadaire ; tout autre appel est réservé au responsable (Google Sheet). */
function recapHebdomadaire(e) {
  const declencheur = e && e.triggerUid && ScriptApp.getProjectTriggers().some(function (t) { return String(t.getUniqueId()) === String(e.triggerUid); });
  if (!declencheur) exigerResponsable_();
  return recapHebdomadaire_();
}

function recapHebdomadaire_() {
  const texte = read_(dbFile_(false));
  if (!texte) return 0;
  const data = JSON.parse(texte);
  const today = Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd');
  const p = parametres_();
  let lien = '';
  try { lien = ScriptApp.getService().getUrl() || ''; } catch (e) { /* pas encore déployée */ }
  const lignes = feuille_(FEUILLE_UTILISATEURS, ENTETES_UTILISATEURS).getDataRange().getValues().slice(1);
  let n = 0;
  lignes.forEach(function (l) {
    const u = utilisateur_(l[0]);
    if (!u || !u.actif || !u.recap || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(u.email)) return;
    const r = GeoRecap.construire(data, today, { finances: GeoDroits.peut(u.role, 'finances'), lien: lien, destinataire: u.nom, structure: p.structure });
    MailApp.sendEmail({ to: u.email, subject: r.sujet, body: r.texte, htmlBody: r.html, name: p.expediteur || 'GéoPilot' });
    n++;
  });
  journal_('(automatique)', 'Récapitulatif hebdomadaire envoyé à ' + n + ' personne(s)');
  return n;
}

function envoyerRecapMaintenant() {
  exigerResponsable_();
  const n = recapHebdomadaire_();
  const msg = n ? 'Récapitulatif envoyé à ' + n + ' personne(s).'
    : 'Aucun envoi : renseignez la colonne « E-mail » et mettez « Oui » dans « Récapitulatif hebdomadaire » (feuille « ' + FEUILLE_UTILISATEURS + ' »).';
  try { SpreadsheetApp.getUi().alert('GéoPilot', msg, SpreadsheetApp.getUi().ButtonSet.OK); } catch (e) { Logger.log(msg); }
  return n;
}

function arreterRecap_() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'recapHebdomadaire') ScriptApp.deleteTrigger(t); });
}

/** Déclencheur au jour et à l'heure de la feuille « Paramètres » (lundi 7 h par défaut). */
function programmerRecap_() {
  arreterRecap_();
  const p = parametres_();
  ScriptApp.newTrigger('recapHebdomadaire').timeBased().onWeekDay(ScriptApp.WeekDay[JOURS_GAS_[jourRecap_(p)]]).atHour(heureRecap_(p)).create();
  return p;
}

function programmerRecap() {
  exigerResponsable_();
  const p = programmerRecap_();
  try { SpreadsheetApp.getUi().alert('GéoPilot', 'Le récapitulatif partira chaque ' + JOURS_[jourRecap_(p)] + ' entre ' + heureRecap_(p) + ' h et ' + (heureRecap_(p) + 1) + ' h.', SpreadsheetApp.getUi().ButtonSet.OK); } catch (e) { /* éditeur */ }
}

function arreterRecap() {
  exigerResponsable_();
  arreterRecap_();
  try { SpreadsheetApp.getUi().alert('GéoPilot', 'Le récapitulatif hebdomadaire est arrêté.', SpreadsheetApp.getUi().ButtonSet.OK); } catch (e) { /* éditeur */ }
}
