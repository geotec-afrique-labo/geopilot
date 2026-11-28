/*
 * GéoPressio — dépouillement de l'essai pressiométrique Ménard (NF EN ISO 22476-4)
 *   - corrections de pression (membrane, charge hydrostatique) et de volume (dilatation du circuit),
 *   - phase pseudo-élastique, module pressiométrique EM,
 *   - pression de fluage pf et pression limite pl (méthode de l'inverse du volume),
 *   - pression des terres au repos p0 et pression limite nette p*l = pl − p0.
 *
 * Unités internes : pressions en MPa, volumes en cm³, profondeurs en m.
 * Fonctions pures : window.GeoPressio dans GéoPilot, require() dans Node.
 */
(function (root) {
    'use strict';

    const isNum = v => typeof v === 'number' && Number.isFinite(v);
    const num = v => {
        if (v === null || v === undefined || v === '') return null;
        const n = typeof v === 'number' ? v : Number(String(v).replace(',', '.').trim());
        return Number.isFinite(n) ? n : null;
    };
    const round = (v, d = 2) => (isNum(v) ? Math.round(v * 10 ** d) / 10 ** d : null);
    const fr = (v, d = 2) => (isNum(v) ? String(round(v, d)).replace('.', ',') : '—');

    // Constantes de l'essai
    const NU = 0.33;                 // coefficient de Poisson conventionnel
    const KM = 2 * (1 + NU);         // EM = 2(1 + ν)(Vs + Vm) Δp/ΔV = 2,66 (Vs + Vm) Δp/ΔV
    const GAMMA_W = 0.00981;         // poids volumique de l'eau (MPa/m)
    const VS_DEFAUT = 535;           // volume de la cellule centrale au repos, sonde Ø 60 mm (cm³)
    const UNITES = { MPa: 1, bar: 0.1, kPa: 0.001 };

    // Interpolation linéaire dans une table [{ v, p }] triée (extrapolation par la dernière pente)
    function interpole(table, v) {
        if (!table.length) return 0;
        if (table.length === 1) return table[0].p;
        let i = 1;
        while (i < table.length - 1 && v > table[i].v) i++;
        const a = table[i - 1], b = table[i];
        if (b.v === a.v) return a.p;
        return a.p + ((v - a.v) * (b.p - a.p)) / (b.v - a.v);
    }

    /**
     * Corrige les lectures brutes.
     * lignes : [{ p, v30, v60 }] lues au contrôleur (p dans l'unité choisie, volumes en cm³)
     * opt : { unite, z (m), hc (m, hauteur du manomètre au-dessus du sol), a (cm³/MPa), membrane: [{ v, p }] }
     * p = pr + ph − pe(V)  ;  V = Vr − a·pr  ;  ph = γw·(z + hc)
     */
    function corriger(lignes, opt = {}) {
        const k = UNITES[opt.unite] || 1;
        const a = num(opt.a) || 0;
        const z = num(opt.z) || 0, hc = num(opt.hc) || 0;
        const ph = GAMMA_W * (z + hc);
        const membrane = (opt.membrane || [])
            .map(m => ({ v: num(m.v), p: num(m.p) === null ? null : num(m.p) * k }))
            .filter(m => m.v !== null && m.p !== null)
            .sort((x, y) => x.v - y.v);
        const pts = [];
        (lignes || []).forEach(l => {
            const pr = num(l.p), v60r = num(l.v60);
            if (pr === null || v60r === null) return;
            const v30r = num(l.v30);
            const prM = pr * k;
            const v60 = v60r - a * prM;
            const v30 = v30r === null ? null : v30r - a * prM;
            const pe = membrane.length ? interpole(membrane, v60) : 0;
            pts.push({ pr: prM, p: prM + ph - pe, v60, v30, fluage: v30 === null ? null : v60 - v30, pe });
        });
        pts.sort((x, y) => x.p - y.p);
        return { pts, ph, membraneCorrigee: membrane.length > 0 };
    }

    /**
     * Recherche automatique de la phase pseudo-élastique : la plus longue suite de paliers
     * consécutifs dont la pente ΔV/Δp reste proche de la plus faible pente de la courbe.
     * Retourne les indices [i1, i2] (au moins 3 points) ou null.
     */
    function phaseAuto(pts) {
        if (pts.length < 4) return null;
        const pente = i => (pts[i + 1].v60 - pts[i].v60) / (pts[i + 1].p - pts[i].p);
        const pentes = [];
        for (let i = 0; i < pts.length - 1; i++) pentes.push(pts[i + 1].p > pts[i].p ? pente(i) : Infinity);
        // On ignore le premier intervalle (mise en contact de la sonde avec le terrain)
        let jmin = 1;
        for (let j = 1; j < pentes.length; j++) if (pentes[j] < pentes[jmin]) jmin = j;
        const lim = pentes[jmin] * 1.5;
        let a = jmin, b = jmin;
        while (a - 1 >= 1 && pentes[a - 1] <= lim) a--;
        while (b + 1 < pentes.length && pentes[b + 1] <= lim) b++;
        // intervalle de pentes [a, b] → points [a, b + 1]
        if (b + 1 - a < 2) return null;
        return [a, b + 1];
    }

    // Régression linéaire y = c0 + c1·x
    function regression(xs, ys) {
        const n = xs.length;
        const mx = xs.reduce((s, v) => s + v, 0) / n, my = ys.reduce((s, v) => s + v, 0) / n;
        let sxy = 0, sxx = 0, syy = 0;
        for (let i = 0; i < n; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; syy += (ys[i] - my) ** 2; }
        const c1 = sxy / sxx;
        return { c0: my - c1 * mx, c1, r2: syy === 0 ? 1 : (sxy * sxy) / (sxx * syy) };
    }

    /**
     * Dépouillement d'un essai.
     * essai : { z, lignes (ou rows), i1, i2 (indices de la phase pseudo-élastique, facultatifs), pf, pl (forçages facultatifs, MPa) }
     * opt : { unite, hc, a, membrane, vs, gamma (kN/m³), zw (m), k0 }
     */
    function depouiller(essai, opt = {}) {
        const res = { alertes: [], manque: [] };
        const z = num(essai.z);
        if (z === null) { res.manque.push('profondeur de l\'essai'); return res; }
        const C = corriger(essai.lignes || essai.rows, { ...opt, z }); // « rows » : saisie de l'écran GéoPilot
        const pts = C.pts;
        res.pts = pts; res.ph = C.ph; res.z = z;
        if (!C.membraneCorrigee) res.alertes.push('Pas d\'étalonnage de membrane : pressions non corrigées de la résistance propre de la sonde.');
        if (pts.length < 5) { res.manque.push('au moins 5 paliers de pression'); return res; }
        const vs = num(opt.vs) || VS_DEFAUT;
        res.vs = vs;

        // Phase pseudo-élastique
        let i1 = num(essai.i1), i2 = num(essai.i2), auto = false;
        if (i1 === null || i2 === null || i1 < 0 || i2 >= pts.length || i2 - i1 < 1) {
            const ph = phaseAuto(pts);
            if (!ph) { res.manque.push('phase pseudo-élastique (à désigner)'); return res; }
            [i1, i2] = ph; auto = true;
        }
        res.i1 = i1; res.i2 = i2; res.phaseAuto = auto;
        const P1 = pts[i1], P2 = pts[i2];
        const dp = P2.p - P1.p, dv = P2.v60 - P1.v60;
        if (!(dp > 0) || !(dv > 0)) { res.alertes.push('Phase pseudo-élastique incohérente (pression ou volume non croissant).'); return res; }
        res.p1 = P1.p; res.p2 = P2.p; res.v1 = P1.v60; res.v2 = P2.v60;
        res.vm = (P1.v60 + P2.v60) / 2;
        res.em = KM * (vs + res.vm) * dp / dv;
        if (auto) res.alertes.push(`Phase pseudo-élastique choisie automatiquement (paliers ${i1 + 1} à ${i2 + 1}) : à valider sur la courbe.`);
        const linReg = regression(pts.slice(i1, i2 + 1).map(x => x.p), pts.slice(i1, i2 + 1).map(x => x.v60));
        if (i2 - i1 >= 2 && linReg.r2 < 0.98) res.alertes.push(`Phase pseudo-élastique peu linéaire (R² = ${fr(linReg.r2, 3)}).`);

        // Pression de fluage : fin de la phase pseudo-élastique, sauf valeur imposée
        const pfF = num(essai.pf);
        res.pf = pfF !== null ? pfF : P2.p;
        res.pfMethode = pfF !== null ? 'saisie' : 'fin de la phase pseudo-élastique';

        // Pression limite : volume injecté VL = Vs + 2·V1 (doublement du volume initial de la cavité)
        res.vl = vs + 2 * P1.v60;
        const plF = num(essai.pl);
        if (plF !== null) { res.pl = plF; res.plMethode = 'saisie'; }
        else {
            const apres = pts.filter(x => x.p > res.pf + 1e-12);
            const dernier = pts[pts.length - 1];
            if (dernier.v60 >= res.vl) {
                // VL atteint pendant l'essai : interpolation directe
                const j = pts.findIndex(x => x.v60 >= res.vl);
                const a = pts[j - 1], b = pts[j];
                res.pl = a.p + (res.vl - a.v60) * (b.p - a.p) / (b.v60 - a.v60);
                res.plMethode = 'atteinte pendant l\'essai (interpolation)';
            } else if (apres.length >= 2) {
                // Méthode de l'inverse du volume : p linéaire en 1/V sur les paliers au-delà de pf
                const pris = apres.slice(-Math.min(apres.length, 4));
                const r = regression(pris.map(x => 1 / x.v60), pris.map(x => x.p));
                res.pl = r.c0 + r.c1 / res.vl;
                res.plMethode = `inverse du volume sur ${pris.length} paliers (R² = ${fr(r.r2, 3)})`;
                res.plR2 = r.r2;
                if (r.r2 < 0.95) res.alertes.push(`Extrapolation de pl peu fiable (R² = ${fr(r.r2, 3)}).`);
                if (dernier.v60 < 0.5 * res.vl) res.alertes.push(`Dernier volume (${fr(dernier.v60, 0)} cm³) éloigné de VL = ${fr(res.vl, 0)} cm³ : pl fortement extrapolée.`);
                if (res.pl < dernier.p) { res.pl = dernier.p; res.alertes.push('Extrapolation inférieure à la dernière pression : pl prise égale à la dernière pression appliquée.'); }
            } else {
                res.pl = dernier.p;
                res.plMinorant = true;
                res.plMethode = 'dernière pression appliquée (minorant)';
                res.alertes.push('Moins de 2 paliers au-delà de pf : pl inconnue, valeur donnée comme minorant (pl ≥ dernière pression).');
            }
        }

        // Pression des terres au repos et pression limite nette
        const gamma = num(opt.gamma) ?? 20, k0 = num(opt.k0) ?? 0.5, zw = num(opt.zw);
        const sv = gamma * z / 1000;
        const u = isNum(zw) && z > zw ? GAMMA_W * (z - zw) : 0;
        res.p0 = k0 * (sv - u) + u;
        res.plNet = res.pl - res.p0;
        res.pfNet = res.pf - res.p0;
        res.ratio = res.plNet > 0 ? res.em / res.plNet : null;
        res.plSurPf = res.pf > 0 ? res.pl / res.pf : null;
        if (res.plSurPf !== null && (res.plSurPf < 1.2 || res.plSurPf > 3.5)) res.alertes.push(`Rapport pl/pf = ${fr(res.plSurPf, 2)} inhabituel (attendu entre 1,3 et 3 environ).`);
        if (res.p1 < res.p0 * 0.5) res.alertes.push('Début de la phase pseudo-élastique très inférieur à p0 : vérifier la mise en contact de la sonde.');
        res.nature = natureIndicative(res.ratio);
        return res;
    }

    // Lecture indicative du rapport EM/p*l (Ménard)
    function natureIndicative(r) {
        if (!isNum(r)) return null;
        if (r < 5) return 'sol remanié ou perturbé par le forage';
        if (r < 8) return 'sol sous-consolidé ou lâche';
        if (r < 12) return 'sol normalement consolidé';
        if (r <= 20) return 'sol surconsolidé';
        return 'sol très surconsolidé ou essai perturbé';
    }

    // Profil d'un sondage : un dépouillement par essai, trié par profondeur
    function profil(essais, opt) {
        return (essais || []).map(e => ({ essai: e, r: depouiller(e, opt) }))
            .filter(x => isNum(x.r.z))
            .sort((a, b) => a.r.z - b.r.z);
    }

    const api = { NU, KM, GAMMA_W, VS_DEFAUT, UNITES, num, round, interpole, corriger, phaseAuto, regression, depouiller, natureIndicative, profil };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.GeoPressio = api;
})(typeof window !== 'undefined' ? window : this);
