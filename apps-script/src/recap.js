/*
 * GéoRecap — récapitulatif hebdomadaire de GéoPilot, envoyé chaque lundi par Apps Script (Recap.gs).
 * Fonction pure : à partir de la base et de la date du jour, construit le sujet, le texte et le HTML du message.
 *   - remises de rapport dépassées et à venir dans les 14 jours ;
 *   - jalons en retard et jalons des 7 prochains jours ;
 *   - sondages en refus et essais de laboratoire en attente ;
 *   - matériel dont l'étalonnage est expiré ou expire dans les 30 jours ;
 *   - factures échues non réglées (seulement pour les rôles qui voient les finances).
 */
(function (root) {
    'use strict';

    const JOUR = 86400000;
    const t = iso => Date.parse(iso + 'T00:00:00Z');
    const ecart = (a, b) => Math.round((t(a) - t(b)) / JOUR);
    const plus = (iso, n) => new Date(t(iso) + n * JOUR).toISOString().slice(0, 10);
    const fr = iso => iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4) : '';
    const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const montant = n => Math.round(Number(n) || 0).toLocaleString('fr-FR').replace(/ | /g, ' ') + ' FCFA';
    const ouverte = p => !['Rapport validé', 'Clôturé'].includes(p.status);
    const nom = p => `${p.code || ''} · ${p.title || ''}`.trim();

    function construire(data, aujourdhui, opts) {
        opts = opts || {};
        const today = aujourdhui;
        const projets = (data && Array.isArray(data.projects) ? data.projects : []).filter(p => p && p.status !== 'Clôturé');
        const sections = [];
        const ajouter = (titre, lignes, ton) => { if (lignes.length) sections.push({ titre, lignes, ton }); };

        ajouter('Remises de rapport dépassées', projets.filter(p => ouverte(p) && p.deadline && p.deadline < today)
            .sort((a, b) => a.deadline.localeCompare(b.deadline))
            .map(p => `${nom(p)} : échéance du ${fr(p.deadline)}, ${ecart(today, p.deadline)} j de retard (avancement ${p.progress || 0} %)`), 'rouge');
        ajouter('Remises de rapport dans les 14 jours', projets.filter(p => ouverte(p) && p.deadline && p.deadline >= today && p.deadline <= plus(today, 14))
            .sort((a, b) => a.deadline.localeCompare(b.deadline))
            .map(p => `${nom(p)} : le ${fr(p.deadline)} (dans ${ecart(p.deadline, today)} j, avancement ${p.progress || 0} %)`), 'orange');

        const jalons = [];
        projets.forEach(p => (p.milestones || []).forEach(m => { if (!m.done && m.date) jalons.push({ p, m }); }));
        ajouter('Jalons en retard', jalons.filter(x => x.m.date < today).sort((a, b) => a.m.date.localeCompare(b.m.date))
            .map(x => `${x.p.code} · ${x.m.title} : prévu le ${fr(x.m.date)}`), 'rouge');
        ajouter('Jalons de la semaine', jalons.filter(x => x.m.date >= today && x.m.date <= plus(today, 7)).sort((a, b) => a.m.date.localeCompare(b.m.date))
            .map(x => `${x.p.code} · ${x.m.title} : le ${fr(x.m.date)}`), 'bleu');

        const refus = [];
        projets.filter(ouverte).forEach(p => (p.sondages || []).forEach(s => { if (s.state === 'Refus / Bloqué') refus.push(`${p.code} · ${s.name} (${s.type}) arrêté à ${s.profReelle} m sur ${s.profPrevue} m prévus`); }));
        ajouter('Sondages en refus', refus, 'orange');

        const essais = [];
        projets.filter(ouverte).forEach(p => {
            const n = (p.labo || []).filter(l => l.status !== 'Conforme').length;
            if (n) essais.push(`${p.code} : ${n} essai(s) en attente de résultats`);
        });
        ajouter('Laboratoire', essais, 'bleu');

        const materiel = (data && Array.isArray(data.resources) ? data.resources : []).filter(r => r && r.etalonnage && r.etalonnage <= plus(today, 30))
            .sort((a, b) => a.etalonnage.localeCompare(b.etalonnage))
            .map(r => r.etalonnage < today ? `${r.name} : étalonnage expiré depuis le ${fr(r.etalonnage)}` : `${r.name} : étalonnage valable jusqu'au ${fr(r.etalonnage)}`);
        ajouter('Matériel à étalonner', materiel, 'orange');

        if (opts.finances) {
            const factures = [];
            projets.forEach(p => (p.invoices || []).forEach(i => { if (i.status !== 'Payée' && i.due && i.due < today) factures.push({ p, i }); }));
            const total = factures.reduce((a, x) => a + (Number(x.i.amount) || 0), 0);
            ajouter(`Factures échues non réglées${factures.length ? ' (' + montant(total) + ')' : ''}`, factures.sort((a, b) => a.i.due.localeCompare(b.i.due))
                .map(x => `${x.p.code} · ${x.i.num} : ${montant(x.i.amount)}, échue le ${fr(x.i.due)} (${ecart(today, x.i.due)} j)`), 'rouge');
        }

        const nb = sections.reduce((a, s) => a + s.lignes.length, 0);
        const sujet = `${opts.structure ? opts.structure + ' · ' : ''}GéoPilot — semaine du ${fr(today)} : ${nb ? nb + ' point(s) à suivre' : 'rien à signaler'}`;
        const couleurs = { rouge: '#be123c', orange: '#c2410c', bleu: '#1e4b7a' };
        const texte = [`Récapitulatif GéoPilot du ${fr(today)}`, ''].concat(
            sections.length ? sections.flatMap(s => [s.titre.toUpperCase(), ...s.lignes.map(l => '  - ' + l), '']) : ['Aucune échéance, aucun retard ni point en attente cette semaine.']
        ).concat(opts.lien ? ['', 'Ouvrir GéoPilot : ' + opts.lien] : []).join('\n');
        const html = `<div style="font:14px/1.5 Arial,Helvetica,sans-serif;color:#1e293b;max-width:640px">
<h2 style="color:#1e4b7a;margin:0 0 4px">Récapitulatif GéoPilot${opts.structure ? ' — ' + esc(opts.structure) : ''}</h2>
<p style="margin:0 0 16px;color:#64748b">Semaine du ${esc(fr(today))}${opts.destinataire ? ' · ' + esc(opts.destinataire) : ''}</p>
${sections.length ? sections.map(s => `<h3 style="font-size:14px;margin:16px 0 6px;color:${couleurs[s.ton]}">${esc(s.titre)} (${s.lignes.length})</h3>
<ul style="margin:0;padding-left:18px">${s.lignes.map(l => `<li>${esc(l)}</li>`).join('')}</ul>`).join('\n') : '<p>Aucune échéance, aucun retard ni point en attente cette semaine.</p>'}
${opts.lien ? `<p style="margin-top:20px"><a href="${esc(opts.lien)}" style="background:#1e4b7a;color:#fff;padding:8px 14px;border-radius:6px;text-decoration:none">Ouvrir GéoPilot</a></p>` : ''}
<p style="margin-top:20px;font-size:11px;color:#94a3b8">Message automatique envoyé chaque lundi. Pour ne plus le recevoir, demandez à l'administrateur de mettre « Non » dans la colonne « Récapitulatif hebdomadaire » de la feuille Utilisateurs.</p>
</div>`;
        return { sujet, texte, html, nb, sections };
    }

    const api = { construire };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.GeoRecap = api;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
