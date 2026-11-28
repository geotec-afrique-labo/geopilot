// La version Apps Script se construit et ne dépend d'aucun fichier local
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { construire } = require('../build/apps-script.js');

test('construction de apps-script/dist', () => {
    const r = construire();
    for (const f of ['Index.html', 'Login.html', 'Code.gs', 'appsscript.json']) assert.ok(fs.existsSync(path.join(r.dist, f)), f);
    const login = fs.readFileSync(path.join(r.dist, 'Login.html'), 'utf8');
    assert.ok(login.length < 20000 && !/GeoPieu|GeoLab/.test(login), 'la page de connexion ne contient pas l\'application');
    assert.ok(!/src="lib\//.test(r.html));
    assert.ok(!/<script src="geo\w+\.js">/.test(r.html));
    for (const g of ['window.GeoLab', 'root.GeoFond', 'root.GeoPressio', 'root.GeoPieu', 'root.GeoSync', "google.script.run"]) assert.ok(r.html.includes(g), g);
    for (const cdn of ['https://cdn.tailwindcss.com/3.4.17', 'https://cdn.jsdelivr.net/npm/chart.js@4.6.1', 'https://unpkg.com/lucide@1.72.0/']) assert.ok(r.html.includes(cdn), cdn);
    assert.ok(r.taille < 5 * 1024 * 1024);
    const manifeste = JSON.parse(fs.readFileSync(path.join(r.dist, 'appsscript.json'), 'utf8'));
    assert.equal(manifeste.webapp.executeAs, 'USER_DEPLOYING');
    assert.equal(manifeste.webapp.access, 'ANYONE_ANONYMOUS'); // protégé par le code d'accès
});
