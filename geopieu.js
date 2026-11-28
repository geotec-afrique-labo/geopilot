/*
 * GéoPieu — portance des pieux isolés sous charge axiale
 * selon la norme NF P 94-262 (application nationale de l'Eurocode 7), méthode pressiométrique :
 *   - résistance de pointe Rb = Ab · kp · p*le,
 *   - frottement axial Rs = P · Σ qs·h avec qs = min(α · fsol(p*l), qs,max),
 *   - vérifications en compression (ELU fondamental et accidentel, ELS caractéristique et
 *     quasi-permanent par la charge de fluage) et en traction.
 *
 * Unités : m, kN, kPa ; pressions pressiométriques en MPa.
 * Toutes les valeurs de norme sont regroupées dans les tables ci-dessous. Elles restent à
 * confronter au texte officiel (voir validation/points-norme.js) et peuvent être forcées
 * couche par couche dans l'écran.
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
    // TABLES DE LA NORME (à confirmer)
    // ---------------------------------------------------------------
    const SOLS = {
        argile: 'Argiles, limons',
        intermediaire: 'Sols intermédiaires',
        sable: 'Sables, graves',
        craie: 'Craies',
        marne: 'Marnes, calcaires marneux',
        roche: 'Roches altérées ou fragmentées'
    };
    const ORDRE_SOLS = Object.keys(SOLS);

    // Courbes de frottement fsol = (a·p*l + b)(1 − e^(−c·p*l)), fsol en MPa
    const FSOL = {
        argile: { a: 0.003, b: 0.04, c: 3.5 },
        intermediaire: { a: 0.01, b: 0.06, c: 1.2 },
        sable: { a: 0.007, b: 0.06, c: 1.3 },
        craie: { a: 0.008, b: 0.08, c: 3 },
        marne: { a: 0.01, b: 0.08, c: 3 },
        roche: { a: 0.01, b: 0.08, c: 3 }
    };

    // kp,max par classe de pieu et par sol (ordre de ORDRE_SOLS)
    const KPMAX = {
        1: [1.15, 1.1, 1.0, 1.45, 1.45, 1.45],
        2: [1.3, 1.65, 2.0, 1.6, 2.0, 2.0],
        3: [1.55, 1.95, 2.35, 2.1, 2.1, 2.1],
        4: [1.35, 1.65, 2.0, 1.6, 2.0, 2.0]
    };

    // Catégories de pieux : classe, mise en œuvre avec refoulement du sol, α et qs,max (kPa) par sol
    // null : association non prévue par la norme (valeur à saisir)
    const CATEGORIES = {
        FS: { n: 1, nom: 'Foré simple', classe: 1, refoulement: false, alpha: [1.1, 1.0, 1.0, 1.8, 1.5, 1.6], qsmax: [90, 90, 90, 200, 170, 200] },
        FB: { n: 2, nom: 'Foré boue', classe: 1, refoulement: false, alpha: [1.25, 1.4, 1.4, 1.8, 1.5, 1.6], qsmax: [90, 90, 90, 200, 170, 200] },
        FTR: { n: 4, nom: 'Foré tubé, tubage récupéré', classe: 1, refoulement: false, alpha: [1.25, 1.4, 1.7, 1.4, 1.5, 1.5], qsmax: [90, 90, 170, 170, 170, 200] },
        FTC: { n: 6, nom: 'Foré à la tarière creuse', classe: 2, refoulement: false, alpha: [1.5, 1.8, 2.1, 1.6, 1.6, 1.6], qsmax: [90, 170, 200, 200, 200, 200] },
        VM: { n: 7, nom: 'Vissé moulé', classe: 3, refoulement: true, alpha: [1.9, 2.1, 1.7, 1.7, null, null], qsmax: [130, 200, 170, 170, null, null] },
        BPF: { n: 10, nom: 'Battu préfabriqué béton', classe: 4, refoulement: true, alpha: [1.1, 1.4, 1.0, 0.9, null, null], qsmax: [130, 130, 130, 90, null, null] }
    };

    // Facteurs partiels (méthode pressiométrique)
    const GAMMA_RD1 = { compression: 1.15, traction: 1.4 };
    const GAMMA_RD2 = 1.1;
    const COMBINAISONS = {
        elu_fond: { nom: 'ELU fondamental', compression: 1.1, traction: 1.15 },
        elu_acc: { nom: 'ELU accidentel', compression: 1.0, traction: 1.05 },
        els_car: { nom: 'ELS caractéristique', compression: 0.9, traction: 1.1, fluage: true },
        els_qp: { nom: 'ELS quasi-permanent', compression: 1.1, traction: 1.5, fluage: true }
    };
    // Charge de fluage : Rc;cr;k = kb·Rb;k + ks·Rs;k ; traction Rt;cr;k = 0,7·Rs;k
    const FLUAGE = { sansRefoulement: { kb: 0.5, ks: 0.7 }, avecRefoulement: { kb: 0.7, ks: 0.7 }, traction: 0.7 };
    const HD_SUR_B = 10;       // hauteur de calcul de Def au-dessus de la pointe : 10 B
    const DEF_B_LIM = 5;       // kp atteint kp,max pour Def/B ≥ 5
    const ECRETEMENT = 1.3;    // p*l écrêté à 1,3 fois la moyenne dans la zone de pointe
    const PAS = 0.01;          // pas d'intégration (m)

    // ---------------------------------------------------------------
    // PROFIL p*l
    // ---------------------------------------------------------------
    function profil(lignes) {
        return (lignes || []).map(l => ({ z: num(l.z), pl: num(l.pl) }))
            .filter(l => l.z !== null && l.pl !== null && l.pl >= 0)
            .sort((a, b) => a.z - b.z);
    }
    // Interpolation linéaire, valeur constante au-dessus du premier et sous le dernier essai
    function plA(pts, z) {
        if (!pts.length) return null;
        if (z <= pts[0].z) return pts[0].pl;
        const last = pts[pts.length - 1];
        if (z >= last.z) return last.pl;
        for (let i = 1; i < pts.length; i++) {
            if (z <= pts[i].z) {
                const t = (z - pts[i - 1].z) / (pts[i].z - pts[i - 1].z);
                return pts[i - 1].pl + t * (pts[i].pl - pts[i - 1].pl);
            }
        }
        return last.pl;
    }
    // Intégrale de f(z) entre z1 et z2 par la méthode des trapèzes
    function integre(f, z1, z2) {
        if (!(z2 > z1)) return 0;
        const n = Math.max(1, Math.ceil((z2 - z1) / PAS));
        const h = (z2 - z1) / n;
        let s = 0.5 * (f(z1) + f(z2));
        for (let i = 1; i < n; i++) s += f(z1 + i * h);
        return s * h;
    }

    // ---------------------------------------------------------------
    // GÉOMÉTRIE ET COUCHES
    // ---------------------------------------------------------------
    function section(forme, B, AbSaisie, PSaisi) {
        if (forme === 'circulaire') return { Ab: Math.PI * B * B / 4, P: Math.PI * B };
        if (forme === 'carree') return { Ab: B * B, P: 4 * B };
        return { Ab: num(AbSaisie), P: num(PSaisi) }; // section quelconque (profilé, palplanche…)
    }

    function couches(lignes) {
        return (lignes || []).map(c => ({
            de: num(c.de), a: num(c.a), sol: SOLS[c.sol] ? c.sol : null,
            alpha: num(c.alpha), qsmax: num(c.qsmax), sansFrottement: !!c.sansFrottement, nom: c.nom || ''
        })).filter(c => c.de !== null && c.a !== null && c.a > c.de && c.sol).sort((x, y) => x.de - y.de);
    }
    const coucheA = (cs, z) => cs.find(c => z >= c.de - 1e-9 && z < c.a - 1e-9) || (cs.length && Math.abs(z - cs[cs.length - 1].a) < 1e-9 ? cs[cs.length - 1] : null);

    function fsol(sol, pl) {
        const k = FSOL[sol];
        return (k.a * pl + k.b) * (1 - Math.exp(-k.c * pl)); // MPa
    }

    // Paramètres de frottement d'une couche : saisis ou issus des tables
    function parametresCouche(c, cat) {
        const i = ORDRE_SOLS.indexOf(c.sol);
        const alpha = isNum(c.alpha) ? c.alpha : cat.alpha[i];
        const qsmax = isNum(c.qsmax) ? c.qsmax : cat.qsmax[i];
        return { alpha, qsmax, alphaSaisi: isNum(c.alpha), qsmaxSaisi: isNum(c.qsmax) };
    }

    // ---------------------------------------------------------------
    // CALCUL COMPLET
    // ---------------------------------------------------------------
    /**
     * e = {
     *   categorie: clé de CATEGORIES, forme: 'circulaire' | 'carree' | 'autre', B (m), Ab (m²), P (m) pour 'autre',
     *   zt (m, arase supérieure du frottement), D (m, profondeur de la pointe),
     *   lignes: [{ z, pl }], couches: [{ de, a, sol, alpha?, qsmax?, sansFrottement? }],
     *   kpmax (forçage facultatif), ecretement (booléen, défaut vrai),
     *   charges: { elu_fond: { V }, ... }  (V > 0 compression, V < 0 traction, en kN)
     * }
     */
    function calculer(e) {
        const res = { alertes: [], manque: [], etapes: [], combinaisons: [] };
        const cat = CATEGORIES[e.categorie];
        const B = num(e.B), D = num(e.D), zt = num(e.zt) || 0;
        if (!cat) res.manque.push('catégorie de pieu');
        if (!isNum(B) || B <= 0) res.manque.push('largeur ou diamètre B');
        if (!isNum(D) || D <= zt) res.manque.push('profondeur de la pointe D');
        const sec = section(e.forme, B, e.Ab, e.P);
        if (e.forme === 'autre' && (!isNum(sec.Ab) || !isNum(sec.P))) res.manque.push('aire de pointe et périmètre');
        const pts = profil(e.lignes);
        if (pts.length < 2) res.manque.push('profil p*l (2 essais au moins)');
        const cs = couches(e.couches);
        if (!cs.length) res.manque.push('coupe de sol');
        if (res.manque.length) return res;
        Object.assign(res, { classe: cat.classe, Ab: sec.Ab, P: sec.P });

        // Coupe : la pointe et le fût doivent être couverts
        if (cs[0].de > zt + 1e-9 || cs[cs.length - 1].a < D - 1e-9) { res.manque.push(`couches de sol couvrant ${fr(zt, 2)} à ${fr(D, 2)} m`); return res; }
        const cPointe = coucheA(cs, D - 1e-6);
        const iP = ORDRE_SOLS.indexOf(cPointe.sol);

        // ---- Pointe ----
        const a = Math.max(B / 2, 0.5);
        const h = D - cPointe.de;                // ancrage dans la couche porteuse
        const b = Math.min(a, h);
        const z1 = D - b, z2 = D + 3 * a;
        const lastZ = pts[pts.length - 1].z;
        if (lastZ < z2 - 1e-9) res.alertes.push(`Dernier essai à ${fr(lastZ, 2)} m, au-dessus de D + 3a = ${fr(z2, 2)} m : p*l prolongée à valeur constante pour la pointe.`);
        const moy = integre(z => plA(pts, z), z1, z2) / (z2 - z1);
        const ecrete = e.ecretement !== false;
        const plCor = z => ecrete ? Math.min(plA(pts, z), ECRETEMENT * moy) : plA(pts, z);
        const ple = integre(plCor, z1, z2) / (z2 - z1);
        res.pointe = { a, b, h, z1, z2, moyenne: moy, ple };
        res.etapes.push(`Zone de pointe : a = ${fr(a, 2)} m, b = ${fr(b, 2)} m → de ${fr(z1, 2)} à ${fr(z2, 2)} m`);
        res.etapes.push(`p*le = ${fr(ple, 3)} MPa${ecrete && ple < moy - 1e-6 ? ` (écrêtement à 1,3 × ${fr(moy, 3)} MPa)` : ''}`);

        const hD = HD_SUR_B * B;
        const Def = integre(z => plA(pts, z), Math.max(0, D - hD), D) / ple;
        const kpmaxTable = KPMAX[cat.classe][iP];
        const kpmax = isNum(num(e.kpmax)) ? num(e.kpmax) : kpmaxTable;
        if (!isNum(kpmax)) { res.manque.push('kp,max pour ce sol de pointe'); return res; }
        const kp = Def / B >= DEF_B_LIM ? kpmax : 1 + (kpmax - 1) * (Def / B) / DEF_B_LIM;
        const qb = kp * ple * 1000; // kPa
        const Rb = sec.Ab * qb;
        Object.assign(res.pointe, { Def, DefB: Def / B, kpmax, kpmaxSaisi: isNum(num(e.kpmax)), kp, qb, Rb, sol: cPointe.sol });
        res.etapes.push(`Def = ${fr(Def, 2)} m (intégrale de p*l sur ${fr(Math.min(hD, D), 2)} m au-dessus de la pointe) ; Def/B = ${fr(Def / B, 2)}`);
        res.etapes.push(`kp = ${fr(kp, 3)} (kp,max = ${fr(kpmax, 2)}, classe ${cat.classe}, ${SOLS[cPointe.sol].toLowerCase()}) ; qb = ${fr(qb, 0)} kPa ; Rb = ${fr(Rb, 0)} kN`);
        if (h < 1.5 * B && cPointe.de > zt) res.alertes.push(`Ancrage dans la couche porteuse limité (${fr(h, 2)} m) : vérifier la couche sous-jacente.`);

        // ---- Frottement ----
        let Rs = 0;
        res.frottement = cs.filter(c => c.a > zt && c.de < D).map(c => {
            const de = Math.max(c.de, zt), aa = Math.min(c.a, D);
            const p = parametresCouche(c, cat);
            let R = 0, qsMoy = null, plafonne = false;
            if (c.sansFrottement) {
                // frottement négligé (remblai récent, sol compressible…)
            } else if (!isNum(p.alpha) || !isNum(p.qsmax)) {
                res.manque.push(`α et qs,max pour la couche ${fr(de, 1)}–${fr(aa, 1)} m (${SOLS[c.sol].toLowerCase()})`);
            } else {
                const qs = z => {
                    const v = p.alpha * fsol(c.sol, plA(pts, z)) * 1000;
                    if (v > p.qsmax) { plafonne = true; return p.qsmax; }
                    return v;
                };
                const integ = integre(qs, de, aa);
                qsMoy = integ / (aa - de);
                R = sec.P * integ;
            }
            Rs += R;
            return { de, a: aa, sol: c.sol, nom: c.nom, ...p, sansFrottement: c.sansFrottement, qsMoy, plafonne, Rs: R };
        });
        if (res.manque.length) return res;
        res.Rb = Rb; res.Rs = Rs;
        res.etapes.push(`Rs = P · Σ qs·h = ${fr(sec.P, 3)} m × … = ${fr(Rs, 0)} kN`);

        // ---- Valeurs caractéristiques ----
        const kc = GAMMA_RD1.compression * GAMMA_RD2, kt = GAMMA_RD1.traction * GAMMA_RD2;
        const Rbk = Rb / kc, Rsk = Rs / kc, Rck = (Rb + Rs) / kc, Rtk = Rs / kt;
        const fl = cat.refoulement ? FLUAGE.avecRefoulement : FLUAGE.sansRefoulement;
        const Rccrk = fl.kb * Rbk + fl.ks * Rsk;
        const Rtcrk = FLUAGE.traction * Rtk;
        Object.assign(res, { Rbk, Rsk, Rck, Rtk, Rccrk, Rtcrk, kc, kt });
        res.etapes.push(`Rc;k = (Rb + Rs) / (γR;d1 · γR;d2) = ${fr(Rb + Rs, 0)} / ${fr(kc, 3)} = ${fr(Rck, 0)} kN`);
        res.etapes.push(`Rc;cr;k = ${fr(fl.kb, 1)}·Rb;k + ${fr(fl.ks, 1)}·Rs;k = ${fr(Rccrk, 0)} kN (pieu ${cat.refoulement ? 'avec' : 'sans'} refoulement du sol)`);

        // ---- Combinaisons ----
        const charges = e.charges || {};
        Object.keys(COMBINAISONS).forEach(key => {
            const V = num((charges[key] || {}).V);
            if (!isNum(V) || V === 0) return;
            const def = COMBINAISONS[key];
            const out = { key, nom: def.nom, V };
            if (V > 0) {
                out.mode = 'compression';
                out.Rd = (def.fluage ? Rccrk : Rck) / def.compression;
                out.formule = def.fluage ? `Rc;cr;k / ${fr(def.compression, 2)}` : `Rc;k / ${fr(def.compression, 2)}`;
            } else {
                out.mode = 'traction';
                out.Rd = (def.fluage ? Rtcrk : Rtk) / def.traction;
                out.formule = def.fluage ? `Rt;cr;k / ${fr(def.traction, 2)}` : `Rt;k / ${fr(def.traction, 2)}`;
            }
            out.taux = Math.abs(V) / out.Rd;
            out.ok = Math.abs(V) <= out.Rd;
            res.combinaisons.push(out);
        });
        if (!res.combinaisons.length) res.manque.push('au moins une combinaison de charges');
        return res;
    }

    const api = {
        SOLS, ORDRE_SOLS, FSOL, KPMAX, CATEGORIES, GAMMA_RD1, GAMMA_RD2, COMBINAISONS, FLUAGE, HD_SUR_B, DEF_B_LIM, ECRETEMENT,
        num, round, profil, plA, integre, section, couches, fsol, parametresCouche, calculer
    };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.GeoPieu = api;
})(typeof window !== 'undefined' ? window : this);
