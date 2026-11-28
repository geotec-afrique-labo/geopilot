/**
 * GéoPilot — application web Google Apps Script
 * ---------------------------------------------
 * Fichiers du projet Apps Script (générés par « npm run build ») :
 *   - Code.gs         ce fichier : serveur et base de données partagée
 *   - Index.html      l'application complète (moteurs de calcul compris)
 *   - appsscript.json le manifeste
 *
 * La base est un fichier JSON « GeoPilot-donnees.json » créé sur le Drive du compte qui déploie.
 * Son identifiant et le numéro de version de la base sont gardés dans les propriétés du script.
 * Une copie de la base est faite chaque jour dans le dossier Drive « GeoPilot-sauvegardes »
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

/* ---------- page web ---------- */
function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('GéoPilot – Gestion des projets géotechniques')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/* ---------- base partagée ---------- */
function props_() { return PropertiesService.getScriptProperties(); }
function rev_() { return Number(props_().getProperty('DB_REV') || 0); }

function dbFile_(create) {
  const id = props_().getProperty('DB_FILE_ID');
  if (id) {
    try {
      const f = DriveApp.getFileById(id);
      if (!f.isTrashed()) return f;
    } catch (e) { /* fichier supprimé : on en recrée un */ }
  }
  if (!create) return null;
  const f = DriveApp.createFile(DB_NAME, '{}', MimeType.PLAIN_TEXT);
  props_().setProperty('DB_FILE_ID', f.getId()); // le numéro de version continue
  return f;
}

function read_(f) {
  const text = f ? f.getBlob().getDataAsString('UTF-8') : '';
  return text && text !== '{}' ? text : null;
}

/** Base complète : { rev, json } (json null si la base n'a jamais été enregistrée). */
function loadDb() {
  return { rev: rev_(), json: read_(dbFile_(false)) };
}

/** Numéro de version de la base, pour savoir si un collègue a enregistré. */
function getRev() {
  return rev_();
}

/**
 * Enregistre la base si personne ne l'a modifiée depuis la version baseRev.
 * Sinon renvoie { conflict: true, rev, json } avec la base à jour.
 */
function saveDb(json, baseRev) {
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

/* ---------- sauvegardes quotidiennes ---------- */
function backupFolder_() {
  const it = DriveApp.getFoldersByName(BACKUP_FOLDER);
  return it.hasNext() ? it.next() : DriveApp.createFolder(BACKUP_FOLDER);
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

/* ---------- installation ---------- */
/** À lancer une fois depuis l'éditeur : demande les autorisations et crée la base sur le Drive. */
function initialiser() {
  const f = dbFile_(true);
  Logger.log('Base GéoPilot : ' + f.getName() + ' (' + f.getUrl() + '), version ' + rev_());
}
