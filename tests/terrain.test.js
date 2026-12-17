// Lot 5 : exports Excel, pièces jointes PDF sur le Drive, application de terrain (point d'accès et construction)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const X = require('../xlsx.js');
const { creerServeur } = require('./helpers/gas-mock.js');
const { construire } = require('../build/terrain.js');

// Lecture d'une archive ZIP non compressée (contrôle des CRC au passage)
function dezipper(b) {
    const out = {};
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
    let o = 0;
    while (v.getUint32(o, true) === 0x04034b50) {
        assert.equal(v.getUint16(o + 8, true), 0, 'méthode stockée');
        const crc = v.getUint32(o + 14, true), taille = v.getUint32(o + 18, true), ln = v.getUint16(o + 26, true), lx = v.getUint16(o + 28, true);
        const nom = Buffer.from(b.subarray(o + 30, o + 30 + ln)).toString('utf8');
        const data = b.subarray(o + 30 + ln + lx, o + 30 + ln + lx + taille);
        assert.equal(X.crc32(data), crc, 'CRC de ' + nom);
        out[nom] = Buffer.from(data).toString('utf8');
        o += 30 + ln + lx + taille;
    }
    assert.equal(v.getUint32(o, true), 0x02014b50, 'répertoire central');
    return out;
}

test('Excel : classeur valide, dates, nombres, texte échappé, noms de feuilles', () => {
    assert.equal(X.crc32(Buffer.from('123456789')), 0xCBF43926);
    assert.equal(X.colonne(0), 'A'); assert.equal(X.colonne(25), 'Z'); assert.equal(X.colonne(26), 'AA');
    assert.equal(X.serie(2026, 12, 1), 46357);
    const z = dezipper(X.classeur([
        { nom: 'Registre labo', colonnes: [{ titre: 'Échantillon', largeur: 14 }, { titre: 'Date' }, { titre: 'w (%)' }], lignes: [['SC-01 <argile> & "limon"', '2026-12-01', 21.5], ['SC-02', '', null]] },
        { nom: 'Journal: semaine 1/2' }, { nom: 'Registre labo' }
    ]));
    assert.ok(z['[Content_Types].xml'] && z['xl/workbook.xml'] && z['xl/styles.xml'] && z['xl/worksheets/sheet3.xml']);
    assert.match(z['xl/workbook.xml'], /name="Registre labo".*name="Journal- semaine 1-2".*name="Registre labo \(2\)"/);
    const f1 = z['xl/worksheets/sheet1.xml'];
    assert.match(f1, /<c r="A2" t="inlineStr"><is><t xml:space="preserve">SC-01 &lt;argile&gt; &amp; &quot;limon&quot;<\/t>/);
    assert.match(f1, /<c r="B2" s="2"><v>46357<\/v><\/c>/);
    assert.match(f1, /<c r="C2"><v>21.5<\/v><\/c>/);
    assert.match(f1, /<c r="A1" t="inlineStr" s="1">/);
    assert.match(f1, /state="frozen"/);
    assert.match(f1, /<autoFilter ref="A1:C3"\/>/);
    assert.throws(() => X.classeur([]), /Classeur vide/);
});

const PDF = 'data:application/pdf;base64,' + Buffer.from('%PDF-1.4\n%âãÏÓ\n1 0 obj<<>>endobj\n%%EOF').toString('base64');
const UTILISATEURS = [
    ['ADMIN', 'Admin Test', '1234', 'Administrateur', 'Oui'],
    ['ING', 'Ingé Études', '2222', 'Ingénieur', 'Oui'],
    ['LABO', 'Awa Labo', '5555', 'Laborantin', 'Oui']
];

test('PDF : rangé dans le Drive en vrai PDF, relu, remplacé, mis à la corbeille ; droits contrôlés', () => {
    const s = creerServeur({ utilisateurs: UTILISATEURS });
    const ing = s.connecter('ING', '2222');
    assert.equal(s.ctx.saveFichier(ing, 'pdf_a1', PDF, 'GEO-1 Rapport G2/AVP.pdf'), true);
    const drive = [...s.fichiers.values()].filter(f => !f.corbeille && f.type === 'application/pdf');
    assert.deepEqual(drive.map(f => f.nom), ['pdf_a1 - GEO-1 Rapport G2_AVP.pdf']);
    assert.equal(drive[0].octets.toString('latin1').slice(0, 8), '%PDF-1.4');
    assert.equal(s.ctx.getFichier(ing, 'pdf_a1'), PDF);
    assert.equal(s.ctx.getFichier(s.connecter('LABO', '5555'), 'pdf_a1'), PDF, 'lecture ouverte à tous');
    assert.equal(s.ctx.getFichier(ing, 'pdf_absent'), null);
    // nouveau dépôt sous le même identifiant : l'ancien part à la corbeille
    s.ctx.saveFichier(ing, 'pdf_a1', PDF, 'v2.pdf');
    assert.equal([...s.fichiers.values()].filter(f => f.type === 'application/pdf' && !f.corbeille).length, 1);
    assert.throws(() => s.ctx.saveFichier(s.connecter('LABO', '5555'), 'pdf_b', PDF, 'x.pdf'), /DROITS: .*Laborantin/);
    assert.throws(() => s.ctx.saveFichier(ing, 'pdf_c', 'data:image/png;base64,AA', 'x.pdf'), /PDF invalide/);
    assert.throws(() => s.ctx.saveFichier(ing, '../x', PDF, 'x.pdf'), /Identifiant de fichier invalide/);
    assert.throws(() => s.ctx.saveFichier(ing, 'pdf_d', 'data:application/pdf;base64,' + 'A'.repeat(15 * 1024 * 1024), 'x.pdf'), /trop volumineux/);
    assert.equal(s.ctx.deleteFichier(ing, 'pdf_a1'), true);
    assert.equal(s.ctx.getFichier(ing, 'pdf_a1'), null);
});

test('application de terrain : point d\'accès POST limité aux fonctions prévues', () => {
    const s = creerServeur({ utilisateurs: UTILISATEURS });
    const c = s.post('connexion', 'admin', '1234', true);
    assert.equal(c.ok, true);
    assert.equal(c.r.role, 'Administrateur');
    assert.equal(c.r.html, undefined, "la connexion ne renvoie jamais l'application");
    const t = c.r.token;
    const base = { currency: 'FCFA', projects: [], resources: [] };
    assert.deepEqual(s.post('saveDb', t, JSON.stringify(base), 0), { ok: true, r: { conflict: false, rev: 1 } });
    assert.equal(s.post('getRev', t).r, 1);
    assert.equal(JSON.parse(s.post('loadDb', t).r.json).currency, 'FCFA');
    assert.deepEqual(s.post('loadDb', 'jeton-faux'), { ok: false, err: 'SESSION_EXPIREE' });
    assert.match(s.post('connexion', 'admin', 'faux').err, /incorrect/);
    ['installer', 'recapHebdomadaire', 'programmerRecap', 'session_', 'utilisateur_', 'constructor', 'toString', '__proto__'].forEach(fn =>
        assert.deepEqual(s.post(fn, t), { ok: false, err: 'Fonction inconnue' }, fn));
    assert.equal(JSON.parse(s.ctx.doPost({ postData: { contents: 'pas du json' } }).getContent()).ok, false);
    assert.equal(JSON.parse(s.ctx.doPost(undefined).getContent()).err, 'Fonction inconnue');
    assert.equal(s.post('saveFichier', t, 'pdf_z', PDF, 'z.pdf').r, true);
    assert.equal(s.post('getFichier', t, 'pdf_z').r, PDF);
    assert.equal(s.post('deconnexion', t).r, true);
    assert.equal(s.post('getRev', t).err, 'SESSION_EXPIREE');
});

test('application de terrain : construction (page, service worker, manifeste, icônes)', () => {
    const sortie = fs.mkdtempSync(path.join(os.tmpdir(), 'geopilot-terrain-'));
    try {
        const serveur = 'https://script.google.com/macros/s/AKfy_test-1/exec';
        const r = construire({ serveur, sortie });
        const html = fs.readFileSync(path.join(sortie, 'index.html'), 'utf8');
        assert.ok(html.includes(`var fixe = "${serveur}";`));
        assert.ok(html.includes('<link rel="manifest" href="manifest.webmanifest">'));
        assert.ok(html.includes("navigator.serviceWorker.register('sw.js')"));
        assert.ok(html.indexOf('src="sync.js"') < html.indexOf('src="cloud.js"'));
        const sw = fs.readFileSync(path.join(sortie, 'sw.js'), 'utf8');
        assert.ok(sw.includes(`geopilot-terrain-${r.version}`));
        r.fichiers.filter(f => f !== './').forEach(f => assert.ok(fs.existsSync(path.join(sortie, f)), f));
        ['xlsx.js', 'droits.js', 'lib/tailwind.js', 'cloud.js'].forEach(f => assert.ok(r.fichiers.includes(f), f));
        const man = JSON.parse(fs.readFileSync(path.join(sortie, 'manifest.webmanifest'), 'utf8'));
        assert.equal(man.display, 'standalone');
        assert.ok(man.icons.some(i => i.purpose === 'maskable' && i.sizes === '512x512'));
        const png = fs.readFileSync(path.join(sortie, 'icone-192.png'));
        assert.equal(png.slice(1, 4).toString(), 'PNG');
        assert.equal(png.readUInt32BE(16), 192);
        // même contenu → même version de cache ; adresse invalide refusée
        assert.equal(construire({ serveur, sortie }).version, r.version);
        assert.throws(() => construire({ serveur: 'https://exemple.com/exec', sortie }), /Adresse du serveur/);
    } finally { fs.rmSync(sortie, { recursive: true, force: true }); }
});

test("application de terrain sans adresse fixe : reliée par le lien de l'assistant", () => {
    const sortie = fs.mkdtempSync(path.join(os.tmpdir(), 'geopilot-terrain-'));
    try {
        const r = construire({ serveur: '', sortie });
        assert.equal(r.serveur, '');
        const html = fs.readFileSync(path.join(sortie, 'index.html'), 'utf8');
        const relier = html.match(/<script>\n\(function \(\) \{\n    var fixe = ""[\s\S]*?<\/script>/)[0].slice(8, -9);
        // Exécution du script de liaison dans un faux navigateur
        const essai = (url, stocke) => {
            const ls = new Map(Object.entries(stocke || {}));
            const win = {};
            const u = new URL(url);
            new Function('window', 'localStorage', 'location', 'history', 'URLSearchParams', relier)(win,
                { getItem: k => (ls.has(k) ? ls.get(k) : null), setItem: (k, v) => ls.set(k, v), removeItem: k => ls.delete(k) },
                { search: u.search, pathname: u.pathname }, { replaceState: () => {} }, URLSearchParams);
            return { serveur: win.GEOPILOT_SERVEUR, ls: Object.fromEntries(ls) };
        };
        const A = 'https://script.google.com/macros/s/AKfyA_1/exec', B = 'https://script.google.com/macros/s/AKfyB_2/exec';
        assert.equal(essai('https://x.github.io/terrain/').serveur, '');
        const a = essai('https://x.github.io/terrain/?serveur=' + encodeURIComponent(A));
        assert.equal(a.serveur, A);
        assert.equal(essai('https://x.github.io/terrain/', a.ls).serveur, A, 'adresse gardée sur l\'appareil');
        assert.equal(essai('https://x.github.io/terrain/?serveur=https%3A%2F%2Fpirate.example%2Fexec', a.ls).serveur, A, 'adresse étrangère refusée');
        const b = essai('https://x.github.io/terrain/?serveur=' + encodeURIComponent(B), { ...a.ls, geopilot_database_v2: '{}', geopilot_identite: '{}' });
        assert.equal(b.serveur, B);
        assert.equal(b.ls.geopilot_database_v2, undefined, 'données de l\'autre installation effacées');
        assert.equal(b.ls.geopilot_identite, undefined);
        assert.ok(html.includes("n\\'est reliée à aucun GéoPilot"));
    } finally { fs.rmSync(sortie, { recursive: true, force: true }); }
});
