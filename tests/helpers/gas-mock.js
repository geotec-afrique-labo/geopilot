// Simulation des services Google Apps Script utilisés par apps-script/src/Code.gs,
// pour tester le serveur sans Google (tests Node et aperçu local de la version Apps Script).
const fs = require('fs');
const path = require('path');
const vm = require('vm');

/**
 * utilisateurs : lignes de la feuille « Utilisateurs » (sans l'en-tête),
 * [Identifiant, Nom, Code, Rôle, Actif].
 */
function creerServeur({ utilisateurs = [['ADMIN', 'Admin Test', '1234', 'Administrateur', 'Oui']], html = {} } = {}) {
    let n = 0;
    const fichiers = new Map(); // id -> { nom, contenu, corbeille, dossier }
    const dossiers = new Map(); // id -> { nom, parent }
    const proprietes = {};
    const cache = new Map();
    const feuilles = new Map(); // nom -> lignes
    feuilles.set('Utilisateurs', [['Identifiant', 'Nom et prénom', "Code d'accès", 'Rôle', 'Actif'], ...utilisateurs.map(l => l.slice())]);

    const fichier = id => {
        const f = fichiers.get(id);
        return {
            getId: () => id, getName: () => f.nom, getUrl: () => 'https://drive.example/' + id,
            isTrashed: () => f.corbeille, setTrashed: v => { f.corbeille = !!v; },
            getBlob: () => ({ getDataAsString: () => f.contenu, getBytes: () => (f.octets ? Array.from(f.octets) : Array.from(Buffer.from(f.contenu))) }),
            getMimeType: () => f.type || 'text/plain',
            setContent: c => { f.contenu = String(c); },
            getParents: () => iterateur(f.dossier ? [dossierObj(f.dossier)] : [])
        };
    };
    const creerFichier = (nom, contenu, dossier) => {
        const id = 'f' + (++n);
        // createFile(blob) : fichier binaire (PDF) ; createFile(nom, texte) : fichier texte
        if (nom && typeof nom === 'object') fichiers.set(id, { nom: nom.getName(), contenu: '', octets: Buffer.from(nom.getBytes()), type: nom.getContentType(), corbeille: false, dossier });
        else fichiers.set(id, { nom, contenu: String(contenu), corbeille: false, dossier });
        return fichier(id);
    };
    const iterateur = list => { let i = 0; return { hasNext: () => i < list.length, next: () => list[i++] }; };
    function dossierObj(id) {
        return {
            getId: () => id, getName: () => dossiers.get(id).nom,
            createFile: (nom, contenu) => creerFichier(nom, contenu, id),
            createFolder: nom => { const d = 'd' + (++n); dossiers.set(d, { nom, parent: id }); return dossierObj(d); },
            getFolders: () => iterateur([...dossiers].filter(([, x]) => x.parent === id).map(([d]) => dossierObj(d))),
            getFoldersByName: nom => iterateur([...dossiers].filter(([, x]) => x.parent === id && x.nom === nom).map(([d]) => dossierObj(d))),
            getFiles: () => iterateur([...fichiers].filter(([, f]) => f.dossier === id && !f.corbeille).map(([fid]) => fichier(fid))),
            getFilesByName: nom => iterateur([...fichiers].filter(([, f]) => f.dossier === id && f.nom === nom).map(([fid]) => fichier(fid)))
        };
    }

    // Dossier de l'application et Google Sheet lié
    const APP = 'd0';
    dossiers.set(APP, { nom: 'GéoPilot', parent: null });
    const SHEET = 'sheet1';
    fichiers.set(SHEET, { nom: 'GéoPilot', contenu: '', corbeille: false, dossier: APP });
    const feuilleObj = nom => ({
        getDataRange: () => ({ getValues: () => feuilles.get(nom).map(l => l.slice()) }),
        appendRow: l => { feuilles.get(nom).push(l); },
        getRange: () => ({ setValues: v => { feuilles.get(nom).splice(0, 1, ...v); return { setFontWeight: () => {} }; } }),
        setFrozenRows: () => {}
    });
    const classeur = {
        getId: () => SHEET,
        getSheetByName: nom => (feuilles.has(nom) ? feuilleObj(nom) : null),
        insertSheet: nom => { feuilles.set(nom, [[]]); return feuilleObj(nom); }
    };

    const ctx = {
        Logger: { log: () => {} },
        MimeType: { PLAIN_TEXT: 'text/plain' },
        HtmlService: {
            createHtmlOutputFromFile: nom => { const o = { setTitle: () => o, addMetaTag: () => o, getContent: () => html[nom] || `<html><head></head><body>${nom}</body></html>`, nom }; return o; }
        },
        PropertiesService: { getScriptProperties: () => ({
            getProperty: k => (k in proprietes ? proprietes[k] : null),
            setProperty: (k, v) => { proprietes[k] = String(v); },
            setProperties: o => { Object.entries(o).forEach(([k, v]) => { proprietes[k] = String(v); }); }
        }) },
        CacheService: { getScriptCache: () => ({
            get: k => (cache.has(k) ? cache.get(k) : null),
            put: (k, v) => { cache.set(k, String(v)); },
            remove: k => { cache.delete(k); }
        }) },
        LockService: { getScriptLock: () => ({ waitLock: () => {}, releaseLock: () => {} }) },
        Utilities: {
            formatDate: (d) => ctx.__today || d.toISOString().slice(0, 10), getUuid: () => 'jeton-' + (++n), sleep: () => {},
            base64Decode: s => Array.from(Buffer.from(s, 'base64')).map(b => (b > 127 ? b - 256 : b)), // octets signés, comme Apps Script
            base64Encode: o => Buffer.from(o.map(b => b & 255)).toString('base64'),
            newBlob: (octets, type, nom) => ({ getBytes: () => octets.slice(), getContentType: () => type, getName: () => nom })
        },
        ContentService: { MimeType: { JSON: 'application/json' }, createTextOutput: t => { const o = { getContent: () => t, setMimeType: () => o }; return o; } },
        SpreadsheetApp: { getActiveSpreadsheet: () => classeur, openById: () => classeur },
        DriveApp: {
            getFileById: id => { if (!fichiers.has(id)) throw new Error('introuvable'); return fichier(id); },
            getRootFolder: () => dossierObj(APP),
            getFolderById: id => { if (!dossiers.has(id)) throw new Error('introuvable'); return dossierObj(id); }
        }
    };
    // Envois d'e-mails et déclencheurs, mémorisés pour les tests
    const mails = [], declencheurs = [];
    ctx.MailApp = { sendEmail: o => { mails.push(o); } };
    ctx.ScriptApp = {
        WeekDay: { MONDAY: 'MONDAY' },
        getService: () => ({ getUrl: () => 'https://script.example/exec' }),
        getProjectTriggers: () => declencheurs.slice(),
        deleteTrigger: t => { declencheurs.splice(declencheurs.indexOf(t), 1); },
        newTrigger: fn => { const o = { fn }; const b = { timeBased: () => b, onWeekDay: j => { o.jour = j; return b; }, atHour: h => { o.heure = h; return b; }, create: () => { const t = { ...o, getHandlerFunction: () => o.fn }; declencheurs.push(t); return t; } }; return b; }
    };
    vm.createContext(ctx);
    // Fichiers du projet Apps Script, dans l'ordre de chargement
    const racine = path.join(__dirname, '..', '..');
    [['droits.js', 'Droits.gs'], [path.join('apps-script', 'src', 'recap.js'), 'Recap.gs'], [path.join('apps-script', 'src', 'Code.gs'), 'Code.gs']]
        .forEach(([f, nom]) => vm.runInContext(fs.readFileSync(path.join(racine, f), 'utf8'), ctx, { filename: nom }));
    const sauvegardes = () => [...fichiers.values()].filter(f => f.dossier && f.dossier !== APP && !f.corbeille).map(f => f.nom).sort();
    const connecter = (id = 'ADMIN', code = '1234') => ctx.connexion(id, code, false).token;
    // Appel du point d'accès de l'application de terrain, comme le ferait fetch
    const post = (fn, ...args) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify({ fn, args }) } }).getContent());
    return { ctx, post, mails, declencheurs, fichiers, proprietes, cache, feuilles, sauvegardes, connecter, APP, deposer: (nom, contenu) => creerFichier(nom, contenu, APP) };
}

module.exports = { creerServeur };
