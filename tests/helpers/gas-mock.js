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
            getParents: () => iterateur(f.dossier ? [dossierObj(f.dossier)] : []),
            moveTo: d => { f.dossier = d.getId(); return fichier(id); }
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
    const RACINE = 'r0', APP = 'd0';
    dossiers.set(RACINE, { nom: 'Mon Drive', parent: null });
    dossiers.set(APP, { nom: 'GéoPilot', parent: RACINE });
    const SHEET = 'sheet1';
    fichiers.set(SHEET, { nom: 'GéoPilot', contenu: '', corbeille: false, dossier: APP });
    const feuilleObj = nom => ({
        getDataRange: () => ({ getValues: () => feuilles.get(nom).map(l => l.slice()) }),
        appendRow: l => { feuilles.get(nom).push(l); },
        // getRange(ligne, colonne[, lignes, colonnes]) : écriture cellule par cellule
        getRange: (r, c) => {
            const ecrire = (v) => { const t = feuilles.get(nom); v.forEach((ligne, i) => { while (t.length < r + i) t.push([]); const l = t[r - 1 + i]; ligne.forEach((x, j) => { while (l.length < c - 1 + j) l.push(''); l[c - 1 + j] = x; }); }); };
            return { setValues: v => { ecrire(v); return { setFontWeight: () => {} }; }, setValue: x => { ecrire([[x]]); },
                setDataValidation: regle => { listes.set(nom + '!' + c, { ligne: r, ...regle }); } };
        },
        setFrozenRows: () => {},
        getMaxRows: () => 1000
    });
    // Menus déroulants posés par setDataValidation (clé : « feuille!colonne »)
    const listes = new Map();
    const nouvelleListe = () => { const r = {}; const b = { requireValueInList: (v, menu) => { r.valeurs = v; r.menu = menu; return b; }, setAllowInvalid: x => { r.autreValeur = x; return b; }, setHelpText: t => { r.aide = t; return b; }, build: () => r }; return b; };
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
            setProperties: o => { Object.entries(o).forEach(([k, v]) => { proprietes[k] = String(v); }); },
            deleteProperty: k => { delete proprietes[k]; }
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
        SpreadsheetApp: { getActiveSpreadsheet: () => classeur, openById: () => classeur, newDataValidation: nouvelleListe },
        DriveApp: {
            getFileById: id => { if (!fichiers.has(id)) throw new Error('introuvable'); return fichier(id); },
            getRootFolder: () => dossierObj(RACINE),
            getFolderById: id => { if (!dossiers.has(id)) throw new Error('introuvable'); return dossierObj(id); }
        }
    };
    // Envois d'e-mails et déclencheurs, mémorisés pour les tests
    const mails = [], declencheurs = [];
    ctx.MailApp = { sendEmail: o => { mails.push(o); } };
    ctx.ScriptApp = {
        WeekDay: { SUNDAY: 'SUNDAY', MONDAY: 'MONDAY', TUESDAY: 'TUESDAY', WEDNESDAY: 'WEDNESDAY', THURSDAY: 'THURSDAY', FRIDAY: 'FRIDAY', SATURDAY: 'SATURDAY' },
        getScriptId: () => 'script-essai',
        getService: () => ({ getUrl: () => 'https://script.example/exec' }),
        getProjectTriggers: () => declencheurs.slice(),
        deleteTrigger: t => { declencheurs.splice(declencheurs.indexOf(t), 1); },
        newTrigger: fn => { const o = { fn }; const b = { timeBased: () => b, onWeekDay: j => { o.jour = j; return b; }, atHour: h => { o.heure = h; return b; }, create: () => { const uid = 'trig' + (declencheurs.length + 1) + '_' + Date.now(); const t = { ...o, uid, getHandlerFunction: () => o.fn, getUniqueId: () => uid }; declencheurs.push(t); return t; } }; return b; }
    };
    // Utilisateur actif : le responsable dans le Google Sheet ; '' = visiteur de l'application web (voir visiteur())
    let actif = 'responsable@example.com';
    ctx.Session = { getScriptTimeZone: () => 'Africa/Dakar', getEffectiveUser: () => ({ getEmail: () => 'responsable@example.com' }), getActiveUser: () => ({ getEmail: () => actif }) };
    vm.createContext(ctx);
    // Fichiers du projet Apps Script, dans l'ordre de chargement
    const racine = path.join(__dirname, '..', '..');
    [['droits.js', 'Droits.gs'], [path.join('apps-script', 'src', 'recap.js'), 'Recap.gs'], [path.join('apps-script', 'src', 'Code.gs'), 'Code.gs'], [path.join('apps-script', 'src', 'Installation.gs'), 'Installation.gs']]
        .forEach(([f, nom]) => vm.runInContext(fs.readFileSync(path.join(racine, f), 'utf8'), ctx, { filename: nom }));
    const sauvegardes = () => [...fichiers.values()].filter(f => f.dossier && f.dossier !== APP && !f.corbeille).map(f => f.nom).sort();
    const connecter = (id = 'ADMIN', code = '1234') => ctx.connexion(id, code, false).token;
    // Appel du point d'accès de l'application de terrain, comme le ferait fetch
    const post = (fn, ...args) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify({ fn, args }) } }).getContent());
    return { ctx, post, mails, listes, visiteur: (email) => { actif = email || ''; }, RACINE, SHEET, dossiers, declencheurs, fichiers, proprietes, cache, feuilles, sauvegardes, connecter, APP, deposer: (nom, contenu) => creerFichier(nom, contenu, APP) };
}

module.exports = { creerServeur };
