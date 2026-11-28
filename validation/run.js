/*
 * Génère le dossier de validation de GéoLab et GéoFond.
 *
 *   node validation/run.js
 *
 * Exécute tous les cas (cas.js et cas-publies.js), compare aux valeurs attendues
 * et écrit validation/dossier-validation.html (imprimable en PDF).
 * Code de sortie 1 si un cas présente un écart : le dossier n'est alors pas diffusable.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
const L = require(path.join(ROOT, 'geolab.js'));
const F = require(path.join(ROOT, 'geofond.js'));
const P = require(path.join(ROOT, 'geopressio.js'));
const Pi = require(path.join(ROOT, 'geopieu.js'));
const casManuels = require('./cas.js');
const casPublies = require('./cas-publies.js');
const pointsNorme = require('./points-norme.js');

const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (v, d = 6) => {
    if (typeof v !== 'number' || !Number.isFinite(v)) return v === null || v === undefined ? '—' : String(v);
    const r = Math.round(v * 10 ** d) / 10 ** d;
    return (r === 0 ? 0 : r).toLocaleString('fr-FR', { maximumFractionDigits: d }); // évite l'affichage « -0 »
};

// Compare une valeur obtenue à l'attendu (tolérance absolue tol ou relative tolRel ; texte : égalité stricte)
function comparer(att, obtenu) {
    if (typeof att.v === 'string') return { ok: obtenu === att.v, ecart: null };
    if (typeof obtenu !== 'number' || !Number.isFinite(obtenu)) return { ok: false, ecart: null };
    const ecart = obtenu - att.v;
    const tol = att.tolRel !== undefined ? Math.abs(att.v) * att.tolRel : (att.tol || 0);
    return { ok: Math.abs(ecart) <= tol + 1e-12, ecart, ecartRel: att.v !== 0 ? ecart / att.v : null, tol };
}

function evaluer(liste, source) {
    return liste.map(c => {
        let obtenu = {}, erreur = null;
        try { obtenu = c.run({ L, F, P, Pi }) || {}; } catch (e) { erreur = e.message; }
        const lignes = Object.entries(c.attendu).map(([k, att]) => {
            const o = obtenu[k];
            return { cle: k, label: att.label || k, unite: att.unite || '', attendu: att.v, obtenu: o, ...comparer(att, o) };
        });
        const ok = !erreur && lignes.every(l => l.ok);
        return { ...c, source, lignes, erreur, ok };
    });
}

function empreinte(fichier) {
    return crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, fichier))).digest('hex').slice(0, 12);
}

function evaluate() {
    const resultats = [...evaluer(casManuels, 'Calcul manuel indépendant'), ...evaluer(casPublies, 'Cas publié')];
    return {
        resultats,
        total: resultats.length,
        conformes: resultats.filter(r => r.ok).length,
        ecarts: resultats.filter(r => !r.ok),
        empreintes: { 'geolab.js': empreinte('geolab.js'), 'geofond.js': empreinte('geofond.js'), 'geopressio.js': empreinte('geopressio.js'), 'geopieu.js': empreinte('geopieu.js') }
    };
}

// ---------------------------------------------------------------------
// RAPPORT HTML
// ---------------------------------------------------------------------
function badge(ok) {
    return ok ? '<span class="b ok">Conforme</span>' : '<span class="b ko">Écart</span>';
}

function tableauValeurs(r) {
    return `<table class="vals"><thead><tr><th>Grandeur</th><th class="n">Attendu</th><th class="n">Obtenu</th><th class="n">Écart</th><th class="n">Tolérance</th><th></th></tr></thead><tbody>
        ${r.lignes.map(l => `<tr class="${l.ok ? '' : 'bad'}"><td>${esc(l.label)}${l.unite ? ` <span class="u">(${esc(l.unite)})</span>` : ''}</td>
            <td class="n">${esc(fmt(l.attendu))}</td><td class="n">${esc(fmt(l.obtenu))}</td>
            <td class="n">${l.ecart === null || l.ecart === undefined ? '—' : esc(fmt(l.ecart, 6))}</td>
            <td class="n">${l.tol === undefined ? 'exact' : '± ' + esc(fmt(l.tol, 6))}</td><td>${l.ok ? '✓' : '✗'}</td></tr>`).join('')}
    </tbody></table>`;
}

function blocCas(r) {
    return `<article class="cas ${r.ok ? '' : 'cas-ko'}">
        <header><span class="id">${esc(r.id)}</span><h4>${esc(r.titre)}</h4>${badge(r.ok)}</header>
        <p class="meta">${esc(r.norme || r.reference || '')} · ${esc(r.source)}</p>
        <dl class="entrees">${Object.entries(r.entrees || {}).map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
        ${r.calcul && r.calcul.length ? `<p class="lbl">Calcul manuel</p><ol class="calc">${r.calcul.map(s => `<li>${esc(s)}</li>`).join('')}</ol>` : ''}
        ${r.erreur ? `<p class="err">Erreur à l'exécution : ${esc(r.erreur)}</p>` : tableauValeurs(r)}
    </article>`;
}

function tableauSeuils(liste) {
    return `<table class="vals"><thead><tr><th>N°</th><th>Situation testée</th><th>Entrées</th><th class="n">Attendu</th><th class="n">Obtenu</th><th></th></tr></thead><tbody>
        ${liste.map(r => { const l = r.lignes[0]; return `<tr class="${r.ok ? '' : 'bad'}"><td class="id">${esc(r.id)}</td><td>${esc(r.titre)}</td>
            <td class="small">${esc(Object.entries(r.entrees).map(([k, v]) => `${k} ${v}`).join(' · '))}</td>
            <td class="n">${esc(l.attendu)}</td><td class="n">${esc(fmt(l.obtenu))}</td><td>${r.ok ? '✓' : '✗'}</td></tr>`; }).join('')}
    </tbody></table>`;
}

function rapport(ev) {
    const now = new Date();
    const date = now.toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' });
    const parties = [];
    ev.resultats.forEach(r => {
        const cle = `${r.module} — ${r.source === 'Cas publié' ? 'Cas publiés' : r.partie}`;
        let p = parties.find(x => x.cle === cle);
        if (!p) { p = { cle, module: r.module, partie: r.partie, publie: r.source === 'Cas publié', cas: [] }; parties.push(p); }
        p.cas.push(r);
    });
    const verifies = pointsNorme.filter(p => p.verifie).length;
    const global = ev.ecarts.length === 0;

    const synthese = parties.map(p => `<tr><td>${esc(p.cle)}</td><td class="n">${p.cas.length}</td><td class="n">${p.cas.filter(c => c.ok).length}</td><td class="n">${p.cas.filter(c => !c.ok).length}</td></tr>`).join('');

    const corps = parties.map(p => `
        <section>
            <h3>${esc(p.cle)}</h3>
            ${p.partie === 'Seuils GTR' && !p.publie ? `<p>Chaque ligne place le sol juste sur un seuil du tableau de classification, puis juste au-delà. La classe attendue est lue dans le tableau de la norme.</p>${tableauSeuils(p.cas)}` : p.cas.map(blocCas).join('')}
        </section>`).join('');

    return `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Dossier de validation GéoPilot</title>
<style>
    :root { --ink:#1e293b; --muted:#64748b; --line:#e2e8f0; --brand:#1e4b7a; --ok:#047857; --okbg:#d1fae5; --ko:#be123c; --kobg:#ffe4e6; --warn:#92400e; --warnbg:#fef3c7; }
    * { box-sizing: border-box; }
    body { margin:0; background:#f1f5f9; color:var(--ink); font:13px/1.5 'Segoe UI', system-ui, -apple-system, Roboto, Arial, sans-serif; }
    main { max-width: 900px; margin: 24px auto; background:#fff; padding: 40px 48px; border:1px solid var(--line); border-radius: 12px; }
    h1 { font-size: 24px; margin: 0 0 4px; color: var(--brand); }
    h2 { font-size: 15px; text-transform: uppercase; letter-spacing: .05em; color: var(--brand); border-bottom: 2px solid var(--brand); padding-bottom: 4px; margin: 32px 0 12px; }
    h3 { font-size: 14px; margin: 24px 0 8px; }
    h4 { font-size: 13px; margin: 0; flex: 1; }
    p { margin: 6px 0; }
    .sub { color: var(--muted); }
    .cover { display:flex; justify-content:space-between; gap:24px; border-bottom:1px solid var(--line); padding-bottom:16px; }
    .verdict { padding: 12px 16px; border-radius: 10px; font-weight: 600; margin: 16px 0; }
    .verdict.ok { background: var(--okbg); color: var(--ok); }
    .verdict.ko { background: var(--kobg); color: var(--ko); }
    .verdict.warn { background: var(--warnbg); color: var(--warn); }
    table { width: 100%; border-collapse: collapse; margin: 6px 0; }
    th { text-align: left; background: #f8fafc; color: #475569; font-size: 11px; text-transform: uppercase; letter-spacing: .03em; }
    th, td { padding: 5px 8px; border-bottom: 1px solid var(--line); vertical-align: top; }
    .n { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
    .u, .small { color: var(--muted); font-size: 11px; }
    tr.bad td { background: var(--kobg); }
    .cas { border:1px solid var(--line); border-radius: 10px; padding: 14px 16px; margin: 12px 0; break-inside: avoid; }
    .cas-ko { border-color: var(--ko); }
    .cas header { display:flex; align-items:center; gap:10px; }
    .id { font-family: Consolas, monospace; font-weight: 700; color: var(--brand); white-space: nowrap; }
    .meta { color: var(--muted); font-size: 11px; margin-top: 2px; }
    .b { font-size: 11px; font-weight: 700; padding: 2px 8px; border-radius: 999px; }
    .b.ok { background: var(--okbg); color: var(--ok); } .b.ko { background: var(--kobg); color: var(--ko); }
    .entrees { display:grid; grid-template-columns: max-content 1fr; gap: 2px 12px; margin: 8px 0; }
    .entrees dt { color: var(--muted); } .entrees dd { margin: 0; }
    .lbl { font-weight: 600; margin-top: 8px; }
    .calc { margin: 4px 0 8px; padding-left: 20px; font-family: Consolas, 'Courier New', monospace; font-size: 11.5px; }
    .err { color: var(--ko); font-weight: 600; }
    .todo td:first-child { white-space: nowrap; }
    .foot { margin-top: 32px; color: var(--muted); font-size: 11px; border-top: 1px solid var(--line); padding-top: 8px; }
    code { font-family: Consolas, monospace; background:#f1f5f9; padding: 1px 4px; border-radius: 4px; }
    @media (max-width: 640px) { main { margin: 0; padding: 20px 16px; border-radius: 0; } .cover { flex-direction: column; } .calc { font-size: 11px; overflow-wrap: anywhere; } table { font-size: 12px; } table.vals, table.todo { display: block; overflow-x: auto; } }
    @media print { @page { size: A4; margin: 14mm; } body { background:#fff; } main { margin:0; padding:0; border:0; max-width:none; } h2 { break-after: avoid; } }
</style></head>
<body><main>
    <div class="cover">
        <div>
            <p class="sub">GéoPilot — suite de calcul géotechnique</p>
            <h1>Dossier de validation</h1>
            <p>Modules <strong>GéoLab</strong> (identification et classification GTR, NF P 11-300), <strong>GéoPressio</strong> (essai pressiométrique Ménard, NF EN ISO 22476-4), <strong>GéoFond</strong> (fondations superficielles, NF P 94-261) et <strong>GéoPieu</strong> (fondations profondes, NF P 94-262)</p>
        </div>
        <div class="sub" style="text-align:right;white-space:nowrap">Édité le ${esc(date)}<br>${Object.entries(ev.empreintes).map(([f, h]) => `${esc(f)} <code>${h}</code>`).join('<br>')}</div>
    </div>

    <div class="verdict ${global ? 'ok' : 'ko'}">${global
        ? `${ev.conformes} cas sur ${ev.total} conformes : le code reproduit tous les calculs de référence dans les tolérances fixées.`
        : `${ev.ecarts.length} cas en écart sur ${ev.total} : ${ev.ecarts.map(e => e.id).join(', ')}. Dossier non diffusable en l'état.`}</div>
    ${verifies < pointsNorme.length ? `<div class="verdict warn">${pointsNorme.length - verifies} valeur(s) de norme sur ${pointsNorme.length} restent à confronter au texte officiel (section 5). Tant qu'elles ne le sont pas, ce dossier prouve que le code applique correctement les formules et seuils programmés, pas que ces valeurs sont exactes.</div>` : ''}

    <h2>1. Objet et méthode</h2>
    <p>Ce dossier vérifie que les moteurs de calcul produisent les résultats attendus sur des cas dont la solution est établie indépendamment du logiciel.</p>
    <ul>
        <li><strong>Calculs manuels indépendants</strong> : chaque cas est résolu à la main, étape par étape (détail reproduit ci-dessous). Les valeurs attendues ne sont jamais recopiées depuis le logiciel.</li>
        <li><strong>Seuils de classification</strong> : pour chaque frontière du tableau GTR, un sol est placé exactement sur le seuil puis juste au-delà, afin de vérifier le sens des inégalités.</li>
        <li><strong>Cas publiés</strong> : confrontation à des exemples tirés d'ouvrages ou de rapports, avec leur référence (section 4).</li>
    </ul>
    <p>Les tolérances sont absolues et correspondent à l'arrondi du calcul manuel. Le dossier est régénéré par la commande <code>node validation/run.js</code> ; les empreintes ci-dessus identifient la version exacte des moteurs validés.</p>

    <h2>2. Synthèse</h2>
    <table><thead><tr><th>Partie</th><th class="n">Cas</th><th class="n">Conformes</th><th class="n">Écarts</th></tr></thead><tbody>${synthese}
        <tr><td><strong>Total</strong></td><td class="n"><strong>${ev.total}</strong></td><td class="n"><strong>${ev.conformes}</strong></td><td class="n"><strong>${ev.ecarts.length}</strong></td></tr></tbody></table>

    <h2>3. Cas de vérification</h2>
    ${corps}

    <h2>4. Cas publiés</h2>
    ${casPublies.length ? `<p>${casPublies.length} cas publié(s) intégré(s) ci-dessus.</p>` : `<p>Aucun cas publié n'a encore été saisi. Ils s'ajoutent dans <code>validation/cas-publies.js</code> avec leur référence exacte (ouvrage, édition, page) ; le dossier calcule alors l'écart entre le logiciel et la valeur publiée.</p>
    <p>Sources à privilégier : exemples d'application de la norme NF P 94-261, ouvrages de référence sur le calcul des fondations, guide technique GTR (classification des matériaux), et notes de calcul ou rapports d'essais réels du bureau d'études, anonymisés.</p>`}

    <h2>5. Valeurs de norme à confirmer</h2>
    <p>${verifies} sur ${pointsNorme.length} confirmées. Chaque ligne se coche dans <code>validation/points-norme.js</code> en indiquant la source.</p>
    <table class="todo"><thead><tr><th>Module</th><th>Valeur programmée</th><th>Emplacement</th><th>État</th></tr></thead><tbody>
        ${pointsNorme.map(p => `<tr><td>${esc(p.module)}</td><td>${esc(p.sujet)}</td><td class="small">${esc(p.ou)}</td><td>${p.verifie ? `✓ ${esc(p.source)}` : '<span class="b ko" style="background:var(--warnbg);color:var(--warn)">À confirmer</span>'}</td></tr>`).join('')}
    </tbody></table>

    <h2>6. Limites du domaine validé</h2>
    <ul>
        <li>GéoLab : classes R (roches) et F (sols organiques, matériaux industriels) non traitées ; état hydrique des sols A4 renvoyé à une étude spécifique.</li>
        <li>GéoPressio : sonde à cellule centrale de volume Vs constant ; pas de dépouillement des cycles de déchargement-rechargement ; choix automatique de la phase pseudo-élastique à valider sur la courbe.</li>
        <li>GéoFond : méthode pressiométrique seule (pas de méthode pénétrométrique ni c-φ) ; inclinaison sur sols grenus et craies, proximité de talus et semelle circulaire excentrée non programmées.</li>
        <li>GéoPieu : pieu isolé sous charge axiale, méthode pressiométrique seule ; six catégories de pieux sur les vingt de la norme ; frottement négatif, effets de groupe, charges transversales et tassement non traités.</li>
    </ul>

    <p class="foot">Dossier généré automatiquement le ${esc(now.toLocaleString('fr-FR'))} avec Node ${esc(process.version)}. Les résultats des logiciels sont une aide au dimensionnement et doivent être validés par un ingénieur.</p>
</main></body></html>`;
}

if (require.main === module) {
    const ev = evaluate();
    const out = path.join(__dirname, 'dossier-validation.html');
    fs.writeFileSync(out, rapport(ev), 'utf8');
    console.log(`${ev.conformes}/${ev.total} cas conformes — dossier écrit dans ${out}`);
    ev.ecarts.forEach(r => {
        console.log(`\n✗ ${r.id} ${r.titre}${r.erreur ? ' — ' + r.erreur : ''}`);
        r.lignes.filter(l => !l.ok).forEach(l => console.log(`    ${l.label} : attendu ${l.attendu}, obtenu ${l.obtenu}`));
    });
    process.exitCode = ev.ecarts.length ? 1 : 0;
}

module.exports = { evaluate, rapport };
