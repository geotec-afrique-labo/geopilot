#!/usr/bin/env node
/*
 * Construit l'application de terrain de GéoPilot (page installable, utilisable sans réseau) dans terrain-dist/ :
 *   - index.html            : l'application, reliée au serveur Apps Script (window.GEOPILOT_SERVEUR)
 *   - lib/, moteurs, sync.js, cloud.js : les mêmes fichiers que la version de bureau
 *   - sw.js                 : le service worker, qui garde tous les fichiers sur l'appareil
 *   - manifest.webmanifest et icônes : pour « Installer l'application » / « Ajouter à l'écran d'accueil »
 *
 * La page se publie sur n'importe quel site statique en HTTPS (GitHub Pages par exemple). Elle parle au serveur
 * Apps Script par doPost : même identifiant, même code, mêmes droits, même base que la version Apps Script.
 *
 * Usage : node build/terrain.js [--serveur https://script.google.com/macros/s/…/exec] [--sortie dossier]
 * Sans --serveur, l'adresse est lue dans build/terrain.config.json. Adresse vide : une seule application de terrain
 * sert toutes les installations ; chacune est reliée par le lien « …/terrain/?serveur=<adresse /exec> » que donne
 * l'assistant d'installation du Google Sheet. L'adresse est gardée sur l'appareil.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const { crc32 } = require('../xlsx.js');

const ROOT = path.join(__dirname, '..');
const SRC = path.join(ROOT, 'apps-script', 'src');
const APP = 'g_opilot_application_de_gestion_g_otechnique.html';
const MOTEURS = ['geolab.js', 'geofond.js', 'geopressio.js', 'geopieu.js', 'droits.js', 'xlsx.js'];
const LIBS = ['tailwind.js', 'chart.umd.min.js', 'lucide.min.js'];

const lire = f => fs.readFileSync(f, 'utf8');
const ADRESSE_FIXE = /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$|^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//;

// Adresse du serveur : fixée à la construction, ou reçue par le lien d'installation (?serveur=) et gardée sur l'appareil.
// Changer de serveur efface les données de l'installation précédente gardées sur l'appareil.
function relier(fixe) {
    return `<script>
(function () {
    var fixe = ${JSON.stringify(fixe)};
    var valide = /^https:\\/\\/script\\.google\\.com\\/macros\\/s\\/[\\w-]+\\/exec$/;
    var cle = 'geopilot_serveur', serveur = fixe;
    try {
        var q = new URLSearchParams(location.search).get('serveur');
        if (!fixe && q && valide.test(q)) {
            if (localStorage.getItem(cle) && localStorage.getItem(cle) !== q)
                ['geopilot_database_v2', 'geopilot_cloud_meta', 'geopilot_identite', 'geopilot_saisies_refusees'].forEach(function (k) { localStorage.removeItem(k); });
            localStorage.setItem(cle, q);
        }
        if (q) history.replaceState(null, '', location.pathname);
        if (!fixe) serveur = localStorage.getItem(cle) || '';
    } catch (e) { /* stockage indisponible */ }
    window.GEOPILOT_SERVEUR = serveur;
    window.GEOPILOT_TERRAIN = true;
})();
</script>`;
}
// Message quand l'application n'est reliée à aucun serveur (ouverte sans le lien d'installation)
const NON_RELIEE = `<script>
window.addEventListener('DOMContentLoaded', function () {
    if (window.GEOPILOT_SERVEUR) return;
    var d = document.createElement('div');
    d.style.cssText = 'position:fixed;inset:0;z-index:100;background:rgba(15,23,42,.6);display:grid;place-items:center;padding:16px;font:15px/1.5 system-ui,sans-serif';
    d.innerHTML = '<div style="max-width:360px;background:#fff;color:#1e293b;border-radius:14px;padding:22px"><div style="font-weight:700;font-size:18px;color:#1e4b7a">GéoPilot — terrain</div>'
        + '<p style="color:#475569;font-size:14px">Cette application n\\'est reliée à aucun GéoPilot. Ouvrez le <b>lien de l\\'application de terrain</b> envoyé par le responsable de GéoPilot de votre structure (il le trouve dans l\\'assistant d\\'installation du Google Sheet).</p></div>';
    document.body.appendChild(d);
});
</script>`;
const arg = nom => { const i = process.argv.indexOf(nom); return i > 0 ? process.argv[i + 1] : null; };

// ---------- icône (PNG écrit à la main : ciel, foreuse, couches de sol) ----------
function png(taille) {
    const L = taille, raw = Buffer.alloc((L * 3 + 1) * L);
    const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
    const CIEL = hex('#1e4b7a'), BLANC = hex('#ffffff'), C1 = hex('#e0bf86'), C2 = hex('#b6874f'), C3 = hex('#7d5a36'), EAU = hex('#5aa9e6');
    for (let y = 0; y < L; y++) {
        raw[y * (L * 3 + 1)] = 0;
        for (let x = 0; x < L; x++) {
            const u = x / L, v = y / L;
            let c = v < 0.52 ? CIEL : v < 0.64 ? C1 : v < 0.76 ? C2 : v < 0.79 ? EAU : C3;
            // tour de forage (zone sûre des icônes « maskable » : cercle de 80 %)
            const mat = Math.abs(u - 0.5) < 0.035 && v > 0.22 && v < 0.86;
            const traverse = v > 0.2 && v < 0.25 && u > 0.36 && u < 0.64;
            const jambeG = v > 0.22 && v < 0.52 && Math.abs((u - 0.5) + (v - 0.22) * 0.38 + 0.0) < 0.022 && u < 0.5;
            const jambeD = v > 0.22 && v < 0.52 && Math.abs((u - 0.5) - (v - 0.22) * 0.38) < 0.022 && u > 0.5;
            if (mat || traverse || jambeG || jambeD) c = BLANC;
            const o = y * (L * 3 + 1) + 1 + x * 3;
            raw[o] = c[0]; raw[o + 1] = c[1]; raw[o + 2] = c[2];
        }
    }
    const bloc = (type, data) => {
        const t = Buffer.from(type, 'ascii'), len = Buffer.alloc(4), crc = Buffer.alloc(4);
        len.writeUInt32BE(data.length);
        crc.writeUInt32BE(crc32(Buffer.concat([t, data])));
        return Buffer.concat([len, t, data, crc]);
    };
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(L, 0); ihdr.writeUInt32BE(L, 4); ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
    return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), bloc('IHDR', ihdr), bloc('IDAT', zlib.deflateSync(raw, { level: 9 })), bloc('IEND', Buffer.alloc(0))]);
}

function serviceWorker(version, fichiers) {
    return `/* GéoPilot terrain — service worker : tous les fichiers de l'application restent sur l'appareil */
const CACHE = 'geopilot-terrain-${version}';
const FICHIERS = ${JSON.stringify(fichiers)};
self.addEventListener('install', e => {
    e.waitUntil(caches.open(CACHE).then(c => c.addAll(FICHIERS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
    e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('geopilot-terrain-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// Fichiers de l'application : depuis l'appareil d'abord. Les échanges avec le serveur (POST) ne passent pas par ici.
self.addEventListener('fetch', e => {
    const r = e.request;
    if (r.method !== 'GET' || new URL(r.url).origin !== self.location.origin) return;
    e.respondWith(caches.match(r, { ignoreSearch: true }).then(hit => hit || fetch(r).catch(() =>
        r.mode === 'navigate' ? caches.match('./index.html') : Response.error())));
});
`;
}

const ENREGISTREMENT = `<script>
/* Application de terrain : installation, travail hors réseau, mises à jour */
(function () {
    if (!('serviceWorker' in navigator)) return;
    window.addEventListener('load', function () {
        navigator.serviceWorker.register('sw.js').then(function (reg) {
            reg.addEventListener('updatefound', function () {
                var w = reg.installing;
                if (w) w.addEventListener('statechange', function () {
                    if (w.state === 'installed' && navigator.serviceWorker.controller && window.showToast)
                        showToast('Nouvelle version de GéoPilot installée', 'success', { label: 'Recharger', fn: function () { location.reload(); } });
                });
            });
        }).catch(function (e) { console.warn('GéoPilot : mode hors ligne indisponible', e); });
        // Données gardées même quand l'appareil manque de place
        if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
    });
    var proposition = null;
    window.addEventListener('beforeinstallprompt', function (e) {
        e.preventDefault(); proposition = e;
        setTimeout(function () {
            if (window.showToast && proposition) showToast("Installer GéoPilot sur cet appareil pour l'utiliser sans réseau", 'success', { label: 'Installer', fn: function () { proposition.prompt(); proposition = null; } });
        }, 3000);
    });
})();
</script>`;

function construire(opts = {}) {
    const pkg = JSON.parse(lire(path.join(ROOT, 'package.json')));
    let serveur = opts.serveur !== undefined ? opts.serveur : arg('--serveur');
    if (serveur === null || serveur === undefined) {
        const cf = path.join(__dirname, 'terrain.config.json');
        serveur = fs.existsSync(cf) ? String(JSON.parse(lire(cf)).serveur || '') : '';
    }
    // Adresse vide : application reliée par lien (?serveur=) ; sinon adresse fixe, vérifiée
    if (serveur && !ADRESSE_FIXE.test(serveur))
        throw new Error('Adresse du serveur Apps Script invalide (https://script.google.com/macros/s/…/exec)');
    const sortie = path.resolve(ROOT, opts.sortie || arg('--sortie') || 'terrain-dist');

    let html = lire(path.join(ROOT, APP));
    // En-tête : manifeste, couleur, icônes
    const head = html.indexOf('</head>');
    if (head < 0) throw new Error('</head> introuvable');
    html = html.slice(0, head) + `    <link rel="manifest" href="manifest.webmanifest">
    <meta name="theme-color" content="#1e4b7a">
    <link rel="icon" type="image/png" href="icone-192.png">
    <link rel="apple-touch-icon" href="icone-180.png">
    <meta name="apple-mobile-web-app-capable" content="yes">
    <meta name="mobile-web-app-capable" content="yes">
    <meta name="apple-mobile-web-app-title" content="GéoPilot">
` + html.slice(head);
    // Adresse du serveur, synchronisation et service worker, juste avant </body>
    const fin = html.lastIndexOf('</body>');
    if (fin < 0) throw new Error('</body> introuvable');
    const build = { version: pkg.version, date: new Date().toISOString().slice(0, 10), terrain: true };
    html = html.slice(0, fin) + [
        relier(serveur),
        `<script>window.GEOPILOT_BUILD = ${JSON.stringify(build)};</script>`,
        NON_RELIEE,
        '<script src="sync.js"></script>',
        '<script src="cloud.js"></script>',
        ENREGISTREMENT
    ].join('\n') + '\n' + html.slice(fin);
    // Toutes les ressources locales doivent exister
    const attendus = new Set(['lib/' + LIBS[0], 'lib/' + LIBS[1], 'lib/' + LIBS[2], ...MOTEURS, 'sync.js', 'cloud.js', 'manifest.webmanifest', 'icone-192.png', 'icone-180.png']);
    const locales = [...html.matchAll(/<(?:script|link|img)\b[^>]*\b(?:src|href)="(?!https:|data:|#|\$\{)([^"]+)"/g)].map(x => x[1]);
    const inconnues = locales.filter(x => !attendus.has(x));
    if (inconnues.length) throw new Error('Ressources locales non prévues : ' + inconnues.join(', '));

    fs.rmSync(sortie, { recursive: true, force: true });
    fs.mkdirSync(path.join(sortie, 'lib'), { recursive: true });
    const ecrire = (nom, contenu) => fs.writeFileSync(path.join(sortie, nom), contenu);
    ecrire('index.html', html);
    LIBS.forEach(l => fs.copyFileSync(path.join(ROOT, 'lib', l), path.join(sortie, 'lib', l)));
    MOTEURS.forEach(m => fs.copyFileSync(path.join(ROOT, m), path.join(sortie, m)));
    fs.copyFileSync(path.join(SRC, 'sync.js'), path.join(sortie, 'sync.js'));
    fs.copyFileSync(path.join(SRC, 'cloud.js'), path.join(sortie, 'cloud.js'));
    ecrire('icone-192.png', png(192));
    ecrire('icone-512.png', png(512));
    ecrire('icone-180.png', png(180));
    ecrire('manifest.webmanifest', JSON.stringify({
        name: 'GéoPilot — terrain', short_name: 'GéoPilot', lang: 'fr',
        description: 'Gestion des affaires géotechniques, utilisable sans réseau sur le chantier',
        start_url: './', scope: './', display: 'standalone', orientation: 'any',
        background_color: '#f1f5f9', theme_color: '#1e4b7a',
        icons: [
            { src: 'icone-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
            { src: 'icone-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
            { src: 'icone-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ]
    }, null, 2));
    // Version du cache : empreinte de tous les fichiers (toute modification installe la nouvelle version)
    const fichiers = ['./', 'index.html', 'manifest.webmanifest', 'icone-192.png', 'icone-512.png', 'icone-180.png', 'sync.js', 'cloud.js', ...MOTEURS, ...LIBS.map(l => 'lib/' + l)];
    const h = crypto.createHash('sha256');
    fichiers.filter(f => f !== './').forEach(f => h.update(fs.readFileSync(path.join(sortie, f))));
    const version = h.digest('hex').slice(0, 12);
    ecrire('sw.js', serviceWorker(version, fichiers));
    return { sortie, serveur, version, fichiers, taille: Buffer.byteLength(html) };
}

if (require.main === module) {
    const r = construire();
    console.log(`GéoPilot terrain (cache ${r.version}) : ${r.sortie}\n  serveur : ${r.serveur || 'reçu par le lien d\'installation (?serveur=…)'}`);
}
module.exports = { construire, png };
