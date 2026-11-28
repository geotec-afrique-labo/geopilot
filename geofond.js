/*
 * GéoFond — moteur de calcul des fondations superficielles
 * selon la norme NF P 94-261 (application nationale de l'Eurocode 7), méthode pressiométrique :
 *   - portance (q_net = kp · p*le · iδ) et vérifications ELU / ELS,
 *   - excentrement (modèle de Meyerhof) et surface comprimée,
 *   - tassement par la méthode de Ménard (sc + sd).
 *
 * Unités : longueurs en m, efforts en kN, contraintes en kPa, modules et pressions
 * pressiométriques en MPa (comme sur les feuilles d'essai), tassements en mm.
 *
 * Fonctions pures, utilisables dans GéoPilot (window.GeoFond) et dans Node pour les tests.
 * Les coefficients de la norme sont regroupés dans les constantes en tête de fichier.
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

    // ---------------------------------------------------------------
    // COEFFICIENTS NF P 94-261
    // ---------------------------------------------------------------
    // Facteur de portance pressiométrique (annexe E) :
    // kp(De/B) = kp0 + (a + b·De/B)·(1 − exp(−c·De/B)), filante (B/L = 0) et carrée (B/L = 1),
    // interpolation linéaire en B/L entre les deux.
    const KP0 = 0.8;
    const KP = {
        argile: { nom: 'Argiles et limons', filante: { a: 0.2, b: 0.02, c: 1.3 }, carree: { a: 0.3, b: 0.02, c: 1.5 }, fin: true },
        sable: { nom: 'Sables et graves', filante: { a: 0.3, b: 0.05, c: 2 }, carree: { a: 0.22, b: 0.18, c: 5 }, fin: false },
        craie: { nom: 'Craies', filante: { a: 0.28, b: 0.22, c: 2.8 }, carree: { a: 0.35, b: 0.31, c: 3 }, fin: false },
        marne: { nom: 'Marnes, marno-calcaires, roches altérées', filante: { a: 0.2, b: 0.2, c: 3 }, carree: { a: 0.2, b: 0.3, c: 3 }, fin: true }
    };
    const DEB_MAX = 2; // domaine de validité des courbes de kp

    // Facteurs partiels sur la résistance
    const GAMMA_RDV = 1.2; // facteur de modèle, méthode pressiométrique
    const COMBINAISONS = {
        elu_fond: { nom: 'ELU fondamental', gRv: 1.4, compMin: 1 / 15, meyerhof: true },
        elu_acc: { nom: 'ELU accidentel', gRv: 1.2, compMin: 1 / 15, meyerhof: true },
        els_car: { nom: 'ELS caractéristique', gRv: 2.3, compMin: 0.75, meyerhof: false },
        els_qp: { nom: 'ELS quasi-permanent', gRv: 2.3, compMin: 1, meyerhof: false }
    };

    // Coefficients de forme de Ménard selon L/B (cercle : 1 et 1)
    const LAMBDA = [
        { lb: 1, c: 1.10, d: 1.12 }, { lb: 2, c: 1.20, d: 1.53 }, { lb: 3, c: 1.30, d: 1.78 },
        { lb: 5, c: 1.40, d: 2.14 }, { lb: 20, c: 1.50, d: 2.65 }
    ];
    const B0 = 0.6; // largeur de référence (m)

    // Coefficient rhéologique α de Ménard selon la nature du sol et le rapport EM/p*l
    const ALPHA = {
        tourbe: { nom: 'Tourbe', classes: [{ min: 0, a: 1, etat: '' }] },
        argile: { nom: 'Argile', classes: [{ min: 16, a: 1, etat: 'surconsolidée' }, { min: 9, a: 2 / 3, etat: 'normalement consolidée' }, { min: 0, a: 1 / 2, etat: 'sous-consolidée ou remaniée' }] },
        limon: { nom: 'Limon', classes: [{ min: 14, a: 2 / 3, etat: 'surconsolidé' }, { min: 0, a: 1 / 2, etat: 'normalement consolidé' }] },
        sable: { nom: 'Sable', classes: [{ min: 12, a: 1 / 2, etat: 'serré' }, { min: 0, a: 1 / 3, etat: 'normalement serré ou lâche' }] },
        grave: { nom: 'Sable et gravier', classes: [{ min: 10, a: 1 / 3, etat: 'serré' }, { min: 0, a: 1 / 4, etat: 'normalement serré ou lâche' }] }
    };

    // ---------------------------------------------------------------
    // PROFIL PRESSIOMÉTRIQUE
    // ---------------------------------------------------------------
    // lignes : [{ z, em, pl }] (z en m sous le terrain naturel, EM et p*l en MPa)
    function profil(lignes) {
        return (lignes || [])
            .map(l => ({ z: num(l.z), em: num(l.em), pl: num(l.pl) }))
            .filter(l => l.z !== null && l.z >= 0 && (l.em !== null || l.pl !== null))
            .sort((a, b) => a.z - b.z);
    }

    // Valeur interpolée linéairement à la profondeur z.
    // Au-dessus du premier essai : valeur du premier essai ; sous le dernier : null (pas d'extrapolation).
    function valeurA(pts, key, z) {
        const p = pts.filter(x => isNum(x[key]));
        if (!p.length) return null;
        if (z <= p[0].z) return p[0][key];
        if (z > p[p.length - 1].z + 1e-9) return null;
        for (let i = 1; i < p.length; i++) {
            if (z <= p[i].z) {
                const t = (z - p[i - 1].z) / (p[i].z - p[i - 1].z);
                return p[i - 1][key] + t * (p[i][key] - p[i - 1][key]);
            }
        }
        return p[p.length - 1][key];
    }

    // Pression limite nette équivalente : moyenne géométrique des p*l mesurés entre D et D + 1,5 B
    function pressionEquivalente(pts, D, B) {
        const haut = D, bas = D + 1.5 * B;
        const dans = pts.filter(x => isNum(x.pl) && x.pl > 0 && x.z >= haut - 1e-9 && x.z <= bas + 1e-9);
        if (dans.length) {
            const ple = Math.exp(dans.reduce((s, x) => s + Math.log(x.pl), 0) / dans.length);
            return { ple, n: dans.length, zone: [haut, bas], methode: `moyenne géométrique de ${dans.length} essai(s)` };
        }
        // Aucun essai dans la zone : valeurs interpolées en haut et en bas de la zone
        const a = valeurA(pts, 'pl', haut), b = valeurA(pts, 'pl', bas);
        if (isNum(a) && isNum(b) && a > 0 && b > 0) return { ple: Math.sqrt(a * b), n: 0, zone: [haut, bas], methode: 'interpolée (aucun essai dans la zone)' };
        return { ple: null, n: 0, zone: [haut, bas] };
    }

    // Encastrement équivalent : De = (1/p*le) ∫ p*l(z) dz entre d et D
    function encastrementEquivalent(pts, D, d, ple) {
        if (!isNum(ple) || ple <= 0 || !(D > d)) return 0;
        const n = Math.max(20, Math.ceil((D - d) / 0.02));
        const h = (D - d) / n;
        let s = 0;
        for (let i = 0; i <= n; i++) {
            const v = valeurA(pts, 'pl', d + i * h) || 0;
            s += (i === 0 || i === n ? 0.5 : 1) * v;
        }
        return (s * h) / ple;
    }

    // ---------------------------------------------------------------
    // PORTANCE
    // ---------------------------------------------------------------
    function facteurPortance(categorie, DeB, BL) {
        const cat = KP[categorie];
        if (!cat) return null;
        const x = Math.min(Math.max(DeB, 0), DEB_MAX);
        const f = k => KP0 + (k.a + k.b * x) * (1 - Math.exp(-k.c * x));
        const r = Math.min(Math.max(BL, 0), 1);
        return f(cat.filante) * (1 - r) + f(cat.carree) * r;
    }

    // Coefficient de réduction pour inclinaison de la charge (sols fins et roches)
    function inclinaison(categorie, deltaDeg) {
        const d = num(deltaDeg) || 0;
        if (d === 0) return { i: 1 };
        if (!KP[categorie] || !KP[categorie].fin) {
            return { i: null, erreur: "Charge inclinée sur sol grenu ou craie : coefficient iδ non encore programmé dans GéoFond. Vérifier à la main selon l'annexe de la norme." };
        }
        const r = (d * Math.PI) / 180;
        return { i: Math.max(0, (1 - (2 * r) / Math.PI) ** 2) };
    }

    // Géométrie efficace (Meyerhof) et part de surface comprimée (répartition linéaire)
    function geometrie(forme, B, L, eB, eL) {
        eB = Math.abs(eB || 0); eL = Math.abs(eL || 0);
        if (forme === 'circulaire') {
            const A = (Math.PI * B * B) / 4;
            return { A, Aeff: A, Beff: B, Leff: B, BL: 1, comp: 1, compMeyerhof: 1, erreur: (eB || eL) ? "Semelle circulaire excentrée : non traité, saisir une charge centrée." : null };
        }
        const filante = forme === 'filante';
        const Lr = filante ? 1 : L;
        const Beff = B - 2 * eB, Leff = filante ? 1 : Lr - 2 * eL;
        const part = (e, b) => Math.max(0, Math.min(1, 3 * (0.5 - e / b)));
        const comp = part(eB, B) * (filante ? 1 : part(eL, Lr));
        const A = B * Lr;
        if (Beff <= 0 || Leff <= 0) return { A, Aeff: 0, Beff, Leff, BL: 0, comp: 0, compMeyerhof: 0, erreur: 'Excentrement supérieur à la demi-largeur : la semelle est instable.' };
        const petit = Math.min(Beff, Leff), grand = Math.max(Beff, Leff);
        return { A, Aeff: Beff * Leff, Beff: petit, Leff: grand, BL: filante ? 0 : petit / grand, comp, compMeyerhof: (Beff * Leff) / A };
    }

    // ---------------------------------------------------------------
    // TASSEMENT (méthode de Ménard)
    // ---------------------------------------------------------------
    function coefficientsForme(forme, L, B) {
        if (forme === 'circulaire') return { c: 1, d: 1 };
        const lb = forme === 'filante' ? 20 : Math.max(1, L / B);
        if (lb >= 20) return { c: 1.5, d: 2.65 };
        for (let i = 1; i < LAMBDA.length; i++) {
            const a = LAMBDA[i - 1], b = LAMBDA[i];
            if (lb <= b.lb) {
                const t = (lb - a.lb) / (b.lb - a.lb);
                return { c: a.c + t * (b.c - a.c), d: a.d + t * (b.d - a.d) };
            }
        }
        return { c: LAMBDA[0].c, d: LAMBDA[0].d };
    }

    function alphaConseille(nature, ratio) {
        const t = ALPHA[nature];
        if (!t || !isNum(ratio)) return null;
        const cl = t.classes.find(c => ratio >= c.min) || t.classes[t.classes.length - 1];
        return { alpha: cl.a, etat: cl.etat };
    }

    const harmonique = vals => (vals.every(v => isNum(v) && v > 0) ? vals.length / vals.reduce((s, v) => s + 1 / v, 0) : null);

    /**
     * Modules des 16 tranches d'épaisseur B/2 sous la base, puis Ec et Ed.
     */
    function modulesMenard(pts, D, B) {
        const tranches = [];
        for (let k = 1; k <= 16; k++) {
            const zm = D + (k - 0.5) * (B / 2);
            tranches.push({ k, z: zm, em: valeurA(pts, 'em', zm) });
        }
        const E = k => tranches[k - 1].em;
        const E1 = E(1), E2 = E(2);
        const E35 = harmonique([E(3), E(4), E(5)]);
        const E68 = harmonique([E(6), E(7), E(8)]);
        const E916 = harmonique([9, 10, 11, 12, 13, 14, 15, 16].map(E));
        if (!isNum(E1) || !isNum(E2) || !isNum(E35)) {
            return { tranches, erreur: `Profil trop court : il faut des modules jusqu'à ${fr(D + 2.5 * B, 2)} m au moins (5 tranches de B/2 sous la base).` };
        }
        let Ed, formule;
        if (isNum(E68) && isNum(E916)) {
            Ed = 4 / (1 / E1 + 1 / (0.85 * E2) + 1 / E35 + 1 / (2.5 * E68) + 1 / (2.5 * E916));
            formule = '4/Ed = 1/E1 + 1/(0,85·E2) + 1/E3,5 + 1/(2,5·E6,8) + 1/(2,5·E9,16)';
        } else if (isNum(E68)) {
            Ed = 3.6 / (1 / E1 + 1 / (0.85 * E2) + 1 / E35 + 1 / (2.5 * E68));
            formule = '3,6/Ed = 1/E1 + 1/(0,85·E2) + 1/E3,5 + 1/(2,5·E6,8) (E9,16 inconnu)';
        } else {
            Ed = 3.2 / (1 / E1 + 1 / (0.85 * E2) + 1 / E35);
            formule = '3,2/Ed = 1/E1 + 1/(0,85·E2) + 1/E3,5 (E6,8 et E9,16 inconnus)';
        }
        return { tranches, E1, E2, E35, E68, E916, Ec: E1, Ed, formule };
    }

    function tassement({ pts, forme, B, L, D, q, sv0, alpha }) {
        const m = modulesMenard(pts, D, B);
        if (m.erreur) return { erreur: m.erreur, modules: m };
        if (!isNum(alpha) || alpha <= 0) return { erreur: 'Choisir le coefficient rhéologique α.', modules: m };
        const lam = coefficientsForme(forme, L, B);
        const dq = q - sv0; // kPa
        if (dq <= 0) return { sc: 0, sd: 0, s: 0, lam, modules: m, dq, note: 'Contrainte appliquée inférieure à la contrainte initiale : tassement négligeable.' };
        const EcK = m.Ec * 1000, EdK = m.Ed * 1000; // MPa → kPa
        const sc = (alpha / (9 * EcK)) * dq * lam.c * B;
        const sd = B >= B0
            ? (2 / (9 * EdK)) * dq * B0 * Math.pow((lam.d * B) / B0, alpha)
            : (2 / (9 * EdK)) * dq * lam.d * B;
        return { sc: sc * 1000, sd: sd * 1000, s: (sc + sd) * 1000, lam, modules: m, dq };
    }

    // ---------------------------------------------------------------
    // CALCUL COMPLET
    // ---------------------------------------------------------------
    /**
     * e = {
     *   forme: 'filante' | 'rectangulaire' | 'circulaire', B, L, D, d (cote du terrain retenue pour De, défaut 0),
     *   categorie: clé de KP, gamma (kN/m³), zw (profondeur de nappe, m),
     *   lignes: profil pressiométrique,
     *   charges: { elu_fond: { V, eB, eL, delta }, ... }  (V en kN, ou kN/ml pour une filante),
     *   nature, alpha (tassement), sAdm (mm)
     * }
     */
    function calculer(e) {
        const forme = ['filante', 'rectangulaire', 'circulaire'].includes(e.forme) ? e.forme : 'rectangulaire';
        const B = num(e.B), D = num(e.D), d = num(e.d) || 0;
        const L = forme === 'rectangulaire' ? num(e.L) : forme === 'circulaire' ? B : 1;
        const gamma = num(e.gamma) ?? 20, zw = num(e.zw);
        const res = { forme, alertes: [], manque: [], etapes: [], combinaisons: [] };
        if (!isNum(B) || B <= 0) res.manque.push('largeur B');
        if (forme === 'rectangulaire' && (!isNum(L) || L <= 0)) res.manque.push('longueur L');
        if (!isNum(D) || D < 0) res.manque.push('profondeur D');
        if (!KP[e.categorie]) res.manque.push('catégorie de sol');
        const pts = profil(e.lignes);
        if (!pts.some(p => isNum(p.pl))) res.manque.push('profil pressiométrique (p*l)');
        if (res.manque.length) return res;
        if (forme === 'rectangulaire' && L < B) res.alertes.push('L est inférieure à B : les deux dimensions ont été interverties pour le calcul.');
        const Bc = forme === 'rectangulaire' ? Math.min(B, L) : B;
        const Lc = forme === 'rectangulaire' ? Math.max(B, L) : L;

        // Contraintes initiales à la base
        const q0 = gamma * D; // totale (kPa)
        const u = isNum(zw) && zw < D ? 10 * (D - zw) : 0;
        const sv0 = q0 - u; // effective
        res.q0 = q0; res.sv0 = sv0;

        // p*le et De
        const P = pressionEquivalente(pts, D, Bc);
        if (!isNum(P.ple)) { res.manque.push(`p*l entre ${fr(D, 2)} et ${fr(D + 1.5 * Bc, 2)} m`); return res; }
        res.ple = P.ple;
        res.etapes.push(`p*le = ${fr(P.ple, 3)} MPa (${P.methode}, entre D = ${fr(D, 2)} m et D + 1,5B = ${fr(D + 1.5 * Bc, 2)} m)`);
        if (P.n === 0) res.alertes.push("Aucun essai pressiométrique entre D et D + 1,5 B : p*le est interpolée, à confirmer.");
        if (pts[0].z > d + 0.5 && D > d) res.alertes.push(`Premier essai à ${fr(pts[0].z, 2)} m : p*l supposée constante au-dessus pour le calcul de De.`);
        const De = encastrementEquivalent(pts, D, d, P.ple);
        res.De = De; res.DeB = De / Bc;
        res.etapes.push(`De = ${fr(De, 2)} m ; De/B = ${fr(res.DeB, 3)}`);
        if (res.DeB > DEB_MAX) res.alertes.push(`De/B = ${fr(res.DeB, 2)} > 2 : kp plafonné à sa valeur pour De/B = 2.`);

        // Combinaisons
        const charges = e.charges || {};
        Object.keys(COMBINAISONS).forEach(key => {
            const c = charges[key] || {};
            const V = num(c.V);
            if (!isNum(V)) return;
            const def = COMBINAISONS[key];
            const out = { key, nom: def.nom, V, gRv: def.gRv };
            const g = geometrie(forme, Bc, Lc, num(c.eB), num(c.eL));
            Object.assign(out, { A: g.A, Aeff: g.Aeff, Beff: g.Beff, Leff: g.Leff, comp: g.comp, compMeyerhof: g.compMeyerhof });
            if (g.erreur) { out.erreur = g.erreur; res.combinaisons.push(out); return; }
            const inc = inclinaison(e.categorie, c.delta);
            if (inc.erreur) { out.erreur = inc.erreur; res.combinaisons.push(out); return; }
            out.kp = facteurPortance(e.categorie, res.DeB, g.BL);
            out.idelta = inc.i;
            out.qnet = out.kp * P.ple * 1000 * inc.i; // kPa
            out.Rvd = (g.Aeff * out.qnet) / (GAMMA_RDV * def.gRv);
            out.R0 = g.Aeff * q0;
            out.sollicitation = V - out.R0;
            out.taux = out.Rvd > 0 ? out.sollicitation / out.Rvd : Infinity;
            out.portanceOk = out.sollicitation <= out.Rvd;
            out.qref = V / g.Aeff;
            // Surface comprimée : Meyerhof à l'ELU, répartition linéaire à l'ELS
            out.compRetenue = def.meyerhof ? g.compMeyerhof : g.comp;
            out.compMin = def.compMin;
            out.decollementOk = out.compRetenue >= def.compMin - 1e-9;
            out.ok = out.portanceOk && out.decollementOk;
            res.combinaisons.push(out);
        });
        if (!res.combinaisons.length) res.manque.push('au moins une combinaison de charges');

        // Tassement sous ELS quasi-permanent
        const qp = num((charges.els_qp || {}).V);
        if (isNum(qp)) {
            const A = forme === 'circulaire' ? (Math.PI * Bc * Bc) / 4 : Bc * Lc;
            const q = qp / A;
            let alpha = num(e.alpha);
            const ratioZone = pts.filter(p => isNum(p.em) && isNum(p.pl) && p.pl > 0 && p.z >= D - 1e-9 && p.z <= D + 2 * Bc + 1e-9);
            const ratio = ratioZone.length ? ratioZone.reduce((s, p) => s + p.em / p.pl, 0) / ratioZone.length : null;
            const conseil = alphaConseille(e.nature, ratio);
            res.ratioEPl = ratio;
            res.alphaConseil = conseil;
            if (!isNum(alpha) && conseil) alpha = conseil.alpha;
            const t = tassement({ pts, forme, B: Bc, L: Lc, D, q, sv0, alpha });
            t.q = q; t.alpha = alpha;
            res.tassement = t;
            if (!t.erreur) {
                const sAdm = num(e.sAdm);
                if (isNum(sAdm)) { t.sAdm = sAdm; t.ok = t.s <= sAdm; }
            }
        }
        return res;
    }

    const api = {
        KP, KP0, DEB_MAX, GAMMA_RDV, COMBINAISONS, LAMBDA, ALPHA, B0,
        num, round, profil, valeurA, pressionEquivalente, encastrementEquivalent,
        facteurPortance, inclinaison, geometrie, coefficientsForme, alphaConseille, modulesMenard, tassement, calculer
    };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.GeoFond = api;
})(typeof window !== 'undefined' ? window : this);
