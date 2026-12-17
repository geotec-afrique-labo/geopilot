#!/usr/bin/env node
/*
 * Construit la version Google Apps Script de GéoPilot dans apps-script/dist :
 *   - Index.html      : l'application, avec les moteurs de calcul et la synchronisation intégrés
 *                       (Apps Script ne sert qu'un seul fichier HTML, sans dossier lib)
 *   - Login.html      : la page de connexion par identifiant et code d'accès
 *   - Code.gs         : le serveur (connexion, base partagée sur Drive)
 *   - Droits.gs       : les droits par rôle (copie de droits.js, contrôlés aussi par le serveur)
 *   - Recap.gs        : le récapitulatif hebdomadaire par e-mail (apps-script/src/recap.js)
 *   - Installation.gs et Assistant.html : paramètres et assistant d'installation (menu GéoPilot du Sheet)
 *   - appsscript.json : le manifeste
 * Usage : node build/apps-script.js   (ou npm run build)
 */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SRC = path.join(ROOT, 'apps-script', 'src');
const DIST = path.join(ROOT, 'apps-script', 'dist');
const APP = 'g_opilot_application_de_gestion_g_otechnique.html';
const MOTEURS = ['geolab.js', 'geofond.js', 'geopressio.js', 'geopieu.js', 'droits.js', 'xlsx.js'];

const lire = f => fs.readFileSync(f, 'utf8');
const inline = (nom, code) => {
    if (/<\/script|<!--/i.test(code)) throw new Error(`${nom} contient « </script » ou « <!-- » : intégration impossible`);
    return `<script>/* ${nom} */\n${code}\n</script>`;
};

function construire() {
    const pkg = JSON.parse(lire(path.join(ROOT, 'package.json')));
    let html = lire(path.join(ROOT, APP));

    // 1. Bibliothèques : la copie locale (lib/) est remplacée par la version figée en ligne déjà prévue en secours
    const libRe = /<script src="lib\/[^"]+"><\/script>\s*<script>window\.\w+ \|\| document\.write\('<script src="(https:\/\/[^"]+)"><\\\/script>'\)<\/script>/g;
    let nLib = 0;
    html = html.replace(libRe, (_, url) => { nLib++; return `<script src="${url}"></script>`; });
    if (nLib !== 3) throw new Error(`3 bibliothèques attendues (Tailwind, Chart.js, Lucide), ${nLib} trouvée(s)`);

    // 2. Moteurs de calcul intégrés dans la page
    MOTEURS.forEach(m => {
        const tag = `<script src="${m}"></script>`;
        if (!html.includes(tag)) throw new Error(`Balise ${tag} introuvable`);
        html = html.replace(tag, () => inline(m, lire(path.join(ROOT, m))));
    });

    // 3. Synchronisation avec la base partagée, juste avant </body>
    const fin = html.lastIndexOf('</body>');
    if (fin < 0) throw new Error('</body> introuvable');
    const build = { version: pkg.version, date: new Date().toISOString().slice(0, 10) };
    const ajout = [
        `<script>window.GEOPILOT_BUILD = ${JSON.stringify(build)};</script>`,
        inline('sync.js', lire(path.join(SRC, 'sync.js'))),
        inline('cloud.js', lire(path.join(SRC, 'cloud.js')))
    ].join('\n');
    html = html.slice(0, fin) + ajout + '\n' + html.slice(fin);

    // 4. Contrôles : plus aucune ressource locale
    const locales = [...html.matchAll(/<(?:script|link|img)\b[^>]*\b(?:src|href)="(?!https:|data:|#|\$\{)([^"]+)"/g)].map(x => x[1]);
    if (locales.length) throw new Error('Ressources locales restantes : ' + locales.join(', '));

    fs.mkdirSync(DIST, { recursive: true });
    fs.writeFileSync(path.join(DIST, 'Index.html'), html, 'utf8');
    fs.copyFileSync(path.join(SRC, 'Code.gs'), path.join(DIST, 'Code.gs'));
    // Assistant d'installation : adresse publique de l'application de terrain (build/terrain.config.json, « page »)
    const cfg = path.join(__dirname, 'terrain.config.json');
    const page = fs.existsSync(cfg) ? String(JSON.parse(lire(cfg)).page || '') : '';
    if (page && !/^https:\/\/[^\s"'<>]+\/$/.test(page)) throw new Error('terrain.config.json : « page » doit être une adresse https se terminant par /');
    fs.writeFileSync(path.join(DIST, 'Installation.gs'), lire(path.join(SRC, 'Installation.gs')).replace('__PAGE_TERRAIN__', page), 'utf8');
    fs.copyFileSync(path.join(SRC, 'Assistant.html'), path.join(DIST, 'Assistant.html'));
    fs.copyFileSync(path.join(ROOT, 'droits.js'), path.join(DIST, 'Droits.gs'));
    fs.copyFileSync(path.join(SRC, 'recap.js'), path.join(DIST, 'Recap.gs'));
    fs.copyFileSync(path.join(SRC, 'Login.html'), path.join(DIST, 'Login.html'));
    fs.copyFileSync(path.join(SRC, 'appsscript.json'), path.join(DIST, 'appsscript.json'));
    return { html, taille: Buffer.byteLength(html), dist: DIST, version: pkg.version };
}

if (require.main === module) {
    const r = construire();
    console.log(`GéoPilot ${r.version} pour Apps Script : ${r.dist} (Index.html ${Math.round(r.taille / 1024)} Ko)`);
}
module.exports = { construire };
