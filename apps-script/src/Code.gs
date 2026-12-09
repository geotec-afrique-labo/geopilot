/**
 * GéoPilot — application web Google Apps Script, liée au Google Sheet « GéoPilot »
 * ------------------------------------------------------------------------------
 * Fichiers du projet Apps Script (générés par « npm run build ») :
 *   - Code.gs         ce fichier : serveur, connexion par code et base de données partagée
 *   - Login.html      la page de connexion (seule page servie sans code)
 *   - Index.html      l'application complète, envoyée seulement après une connexion réussie
 *   - appsscript.json le manifeste
 *
 * Accès protégé par code : la feuille « Utilisateurs » du Sheet liste les personnes autorisées
 * (Identifiant, Nom et prénom, Code d'accès, Rôle, Actif). Sans identifiant et code valides,
 * ni l'application ni les données ne sont envoyées. Après 5 codes faux, l'identifiant est bloqué 15 min.
 * Chaque connexion est notée dans la feuille « Journal ».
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
const TZ = 'Europe/Paris';

const FEUILLE_UTILISATEURS = 'Utilisateurs';
const FEUILLE_JOURNAL = 'Journal';
const ENTETES_UTILISATEURS = ['Identifiant', 'Nom et prénom', "Code d'accès", 'Rôle (Technicien / Administrateur)', 'Actif (Oui / Non)'];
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

/* ---------- Google Sheet et dossier de l'application ---------- */
function props_() { return PropertiesService.getScriptProperties(); }

function classeur_() {
  let ss = null;
  try { ss = SpreadsheetApp.getActiveSpreadsheet(); } catch (e) { /* appel depuis l'application web */ }
  if (ss) {
    if (props_().getProperty('SHEET_ID') !== ss.getId()) props_().setProperty('SHEET_ID', ss.getId());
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
      return { id: norm_(l[0]), nom: norm_(l[1]) || norm_(l[0]), code: norm_(l[2]), role: norm_(l[3]) || 'Technicien', actif: cle_(l[4]) !== 'non' };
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
  const r = { token: token, id: u.id, nom: u.nom, role: u.role };
  if (avecApp) r.html = HtmlService.createHtmlOutputFromFile('Index').getContent();
  return r;
}

/** Rouvre l'application avec une session encore valide (rechargement de la page). */
function reprendre(token) {
  const s = session_(token);
  return { token: token, id: s.id, nom: s.nom, role: s.role, html: HtmlService.createHtmlOutputFromFile('Index').getContent() };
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
  session_(token);
  const text = String(json || '');
  if (text.length > MAX_CHARS) throw new Error('Base trop volumineuse (' + Math.round(text.length / 1048576) + ' Mo)');
  const data = JSON.parse(text);
  if (!data || !Array.isArray(data.projects) || !Array.isArray(data.resources)) throw new Error('Format de base invalide');

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const rev = rev_();
    if (Number(baseRev) !== rev) return { conflict: true, rev: rev, json: read_(dbFile_(false)) };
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
function savePhoto(token, id, dataUrl) {
  session_(token);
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
  session_(token);
  const f = photoFile_(id);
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
  const today = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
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
    .addItem("Ouvrir l'application", 'ouvrirApplication')
    .addItem('Installer / vérifier', 'installer')
    .addToUi();
}

/** Crée les feuilles si besoin, mémorise le Sheet et la base, demande les autorisations. */
function installer() {
  const ss = classeur_();
  feuille_(FEUILLE_UTILISATEURS, ENTETES_UTILISATEURS);
  feuille_(FEUILLE_JOURNAL, ENTETES_JOURNAL);
  const f = dbFile_(true);
  const msg = 'Base : ' + f.getName() + ' (version ' + rev_() + '), dossier « ' + dossier_().getName() + ' ».\n' +
    "Les personnes autorisées et leur code d'accès se règlent dans la feuille « " + FEUILLE_UTILISATEURS + ' ».';
  Logger.log(msg);
  try { SpreadsheetApp.getUi().alert('GéoPilot est prêt', msg, SpreadsheetApp.getUi().ButtonSet.OK); } catch (e) { /* lancé depuis l'éditeur */ }
  return ss.getId();
}

function ouvrirApplication() {
  const url = ScriptApp.getService().getUrl();
  const html = url
    ? '<p style="font:14px system-ui">Adresse de l\'application :</p><p><a href="' + url + '" target="_blank" style="font:600 14px system-ui">Ouvrir GéoPilot</a></p>'
    : '<p style="font:14px system-ui">L\'application n\'est pas encore déployée (Extensions › Apps Script › Déployer).</p>';
  SpreadsheetApp.getUi().showModelessDialog(HtmlService.createHtmlOutput(html).setWidth(320).setHeight(110), 'GéoPilot');
}
