// Simulation des services Google Apps Script utilisés par apps-script/src/Code.gs,
// pour tester le serveur sans Google (tests Node et aperçu local de la version Apps Script).
const fs = require('fs');
const path = require('path');
const vm = require('vm');

function creerServeur() {
    let n = 0;
    const fichiers = new Map(); // id -> { nom, contenu, corbeille, dossier }
    const dossiers = new Map(); // id -> nom
    const proprietes = {};

    const fichier = id => {
        const f = fichiers.get(id);
        return {
            getId: () => id, getName: () => f.nom, getUrl: () => 'https://drive.example/' + id,
            isTrashed: () => f.corbeille, setTrashed: v => { f.corbeille = !!v; },
            getBlob: () => ({ getDataAsString: () => f.contenu }),
            setContent: c => { f.contenu = String(c); }
        };
    };
    const creerFichier = (nom, contenu, dossier = null) => { const id = 'f' + (++n); fichiers.set(id, { nom, contenu: String(contenu), corbeille: false, dossier }); return fichier(id); };
    const iterateur = list => { let i = 0; return { hasNext: () => i < list.length, next: () => list[i++] }; };

    const ctx = {
        Logger: { log: () => {} },
        MimeType: { PLAIN_TEXT: 'text/plain' },
        HtmlService: { createHtmlOutputFromFile: () => { const o = { setTitle: () => o, addMetaTag: () => o }; return o; } },
        PropertiesService: { getScriptProperties: () => ({
            getProperty: k => (k in proprietes ? proprietes[k] : null),
            setProperty: (k, v) => { proprietes[k] = String(v); },
            setProperties: o => { Object.entries(o).forEach(([k, v]) => { proprietes[k] = String(v); }); }
        }) },
        LockService: { getScriptLock: () => ({ waitLock: () => {}, releaseLock: () => {} }) },
        Utilities: { formatDate: (d) => ctx.__today || d.toISOString().slice(0, 10) },
        DriveApp: {
            getFileById: id => { if (!fichiers.has(id)) throw new Error('introuvable'); return fichier(id); },
            createFile: (nom, contenu) => creerFichier(nom, contenu),
            getFoldersByName: nom => iterateur([...dossiers].filter(([, x]) => x === nom).map(([id]) => dossierObj(id))),
            createFolder: nom => { const id = 'd' + (++n); dossiers.set(id, nom); return dossierObj(id); }
        }
    };
    function dossierObj(id) {
        return {
            createFile: (nom, contenu) => creerFichier(nom, contenu, id),
            getFiles: () => iterateur([...fichiers].filter(([, f]) => f.dossier === id && !f.corbeille).map(([fid]) => fichier(fid)))
        };
    }
    vm.createContext(ctx);
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', '..', 'apps-script', 'src', 'Code.gs'), 'utf8'), ctx, { filename: 'Code.gs' });
    return { ctx, fichiers, proprietes, sauvegardes: () => [...fichiers.values()].filter(f => f.dossier && !f.corbeille).map(f => f.nom).sort() };
}

module.exports = { creerServeur };
