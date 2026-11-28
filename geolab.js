/*
 * GéoLab — moteur de calcul des essais d'identification et de classification GTR
 * (Guide des Terrassements Routiers, norme NF P 11-300, classes A, B, C, D).
 *
 * Fonctions pures, sans dépendance à la page : utilisables dans GéoPilot
 * (window.GeoLab) comme dans Node (require('./geolab.js')) pour les tests.
 *
 * Les seuils sont ceux du tableau de classification NF P 11-300 (1992).
 * Toute évolution de la norme se reporte dans les constantes SEUILS et ETATS.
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
    // Nombre arrondi écrit à la française (virgule décimale) pour les textes de justification
    const fr = (v, d = 2) => (isNum(v) ? String(round(v, d)).replace('.', ',') : '—');

    // ---------------------------------------------------------------
    // TENEUR EN EAU (NF P 94-050)
    // ---------------------------------------------------------------
    // w = masse d'eau / masse sèche × 100
    function teneurEau({ humideTare, secheTare, tare }) {
        const mh = num(humideTare), ms = num(secheTare), t = num(tare) || 0;
        if (mh === null || ms === null) return null;
        const seche = ms - t;
        if (seche <= 0 || mh < ms) return null;
        return ((mh - ms) / seche) * 100;
    }

    // ---------------------------------------------------------------
    // GRANULOMÉTRIE (NF P 94-056 / NF EN ISO 17892-4)
    // ---------------------------------------------------------------
    // Série de tamis proposée par défaut (mm)
    const TAMIS_DEFAUT = [100, 80, 63, 50, 31.5, 20, 10, 5, 2, 1, 0.4, 0.2, 0.08];

    /**
     * Construit la courbe granulométrique.
     * mode 'refus'   : lignes { d, valeur = refus cumulé (g) } + masseSeche totale (g)
     * mode 'tamisat' : lignes { d, valeur = passant (%) }
     * Retourne les points triés par ouverture croissante : [{ d, passant }]
     */
    function courbe(lignes, mode, masseSeche) {
        const M = num(masseSeche);
        const pts = [];
        (lignes || []).forEach(l => {
            const d = num(l.d), v = num(l.valeur);
            if (d === null || d <= 0 || v === null) return;
            let passant;
            if (mode === 'refus') {
                if (!M || M <= 0) return;
                passant = 100 * (1 - v / M);
            } else {
                passant = v;
            }
            pts.push({ d, passant: Math.min(100, Math.max(0, passant)) });
        });
        pts.sort((a, b) => a.d - b.d);
        return pts;
    }

    // Anomalies de courbe : un passant doit croître avec l'ouverture du tamis
    function controleCourbe(pts) {
        const alertes = [];
        for (let i = 1; i < pts.length; i++) {
            if (pts[i].passant + 0.05 < pts[i - 1].passant) {
                alertes.push(`Courbe non monotone : passant à ${pts[i].d} mm (${fr(pts[i].passant, 1)} %) inférieur à celui de ${pts[i - 1].d} mm (${fr(pts[i - 1].passant, 1)} %). Vérifier les pesées.`);
            }
        }
        return alertes;
    }

    // Passant à l'ouverture d (interpolation linéaire en log(d))
    function passantA(pts, d) {
        if (!pts.length || !(d > 0)) return null;
        const exact = pts.find(p => Math.abs(p.d - d) < 1e-9);
        if (exact) return exact.passant;
        if (d < pts[0].d || d > pts[pts.length - 1].d) return null; // pas d'extrapolation
        for (let i = 1; i < pts.length; i++) {
            const a = pts[i - 1], b = pts[i];
            if (d >= a.d && d <= b.d) {
                const t = (Math.log10(d) - Math.log10(a.d)) / (Math.log10(b.d) - Math.log10(a.d));
                return a.passant + t * (b.passant - a.passant);
            }
        }
        return null;
    }

    // Diamètre Dx correspondant à x % de passant (interpolation en log(d))
    function diametre(pts, x) {
        for (let i = 1; i < pts.length; i++) {
            const a = pts[i - 1], b = pts[i];
            const lo = Math.min(a.passant, b.passant), hi = Math.max(a.passant, b.passant);
            if (x >= lo && x <= hi && hi > lo) {
                const t = (x - a.passant) / (b.passant - a.passant);
                return 10 ** (Math.log10(a.d) + t * (Math.log10(b.d) - Math.log10(a.d)));
            }
        }
        return null;
    }

    function analyseGranulo(pts) {
        const out = { points: pts, alertes: controleCourbe(pts) };
        if (pts.length < 2) return out;
        out.p80um = passantA(pts, 0.08);
        out.p2mm = passantA(pts, 2);
        out.p5mm = passantA(pts, 5);
        out.p50mm = passantA(pts, 50);
        // Dmax : plus petite ouverture laissant passer la totalité du matériau
        const entier = pts.find(p => p.passant >= 99.95);
        out.dmax = entier ? entier.d : null;
        out.dmaxDepasse = !entier; // le plus gros tamis retient encore du matériau
        out.d10 = diametre(pts, 10);
        out.d30 = diametre(pts, 30);
        out.d60 = diametre(pts, 60);
        if (out.d10 && out.d60) out.cu = out.d60 / out.d10;
        if (out.d10 && out.d30 && out.d60) out.cc = (out.d30 * out.d30) / (out.d10 * out.d60);
        return out;
    }

    // ---------------------------------------------------------------
    // LIMITES D'ATTERBERG (NF P 94-051 / NF EN ISO 17892-12)
    // ---------------------------------------------------------------
    /**
     * points : [{ coups, w }] — essais à la coupelle de Casagrande
     * Plusieurs points : régression w = a + b·log10(N), WL = w(N = 25).
     * Un seul point : formule à un point WL = w·(N/25)^0,121.
     */
    function limiteLiquidite(points) {
        const pts = (points || [])
            .map(p => ({ n: num(p.coups), w: num(p.w) }))
            .filter(p => p.n > 0 && p.w !== null);
        if (!pts.length) return null;
        if (pts.length === 1) {
            return { wl: pts[0].w * Math.pow(pts[0].n / 25, 0.121), methode: 'un point', r2: null, pts };
        }
        const xs = pts.map(p => Math.log10(p.n)), ys = pts.map(p => p.w);
        const n = pts.length;
        const mx = xs.reduce((s, v) => s + v, 0) / n, my = ys.reduce((s, v) => s + v, 0) / n;
        let sxy = 0, sxx = 0, syy = 0;
        for (let i = 0; i < n; i++) {
            sxy += (xs[i] - mx) * (ys[i] - my);
            sxx += (xs[i] - mx) ** 2;
            syy += (ys[i] - my) ** 2;
        }
        if (sxx === 0) return { wl: my, methode: 'moyenne (coups identiques)', r2: null, pts };
        const b = sxy / sxx, a = my - b * mx;
        const r2 = syy === 0 ? 1 : (sxy * sxy) / (sxx * syy);
        return { wl: a + b * Math.log10(25), methode: `droite sur ${n} points`, pente: b, r2, pts };
    }

    function atterberg({ pointsWL, wlDirect, wpEssais, wpDirect, wn }) {
        const res = { alertes: [] };
        const wlD = num(wlDirect);
        if (wlD !== null) { res.wl = wlD; res.methodeWL = 'saisie directe'; }
        else {
            const L = limiteLiquidite(pointsWL);
            if (L) {
                res.wl = L.wl; res.methodeWL = L.methode; res.r2 = L.r2;
                if (L.pente !== undefined && L.pente > 0) res.alertes.push("Droite de Casagrande croissante : la teneur en eau doit diminuer quand le nombre de coups augmente.");
                if (L.r2 !== null && L.r2 < 0.9) res.alertes.push(`Points de Casagrande dispersés (R² = ${fr(L.r2, 3)}).`);
                const hors = L.pts.filter(p => p.n < 15 || p.n > 35);
                if (hors.length) res.alertes.push('Des points sont hors de la plage usuelle de 15 à 35 coups.');
            }
        }
        const wpD = num(wpDirect);
        if (wpD !== null) res.wp = wpD;
        else {
            const ws = (wpEssais || []).map(num).filter(v => v !== null);
            if (ws.length) {
                res.wp = ws.reduce((s, v) => s + v, 0) / ws.length;
                if (ws.length > 1 && Math.max(...ws) - Math.min(...ws) > 2) res.alertes.push('Écart supérieur à 2 points entre les essais de limite de plasticité.');
            }
        }
        if (isNum(res.wl) && isNum(res.wp)) {
            res.ip = res.wl - res.wp;
            if (res.ip < 0) res.alertes.push('Ip négatif : WP supérieur à WL, vérifier les essais.');
            const w = num(wn);
            if (w !== null && res.ip > 0) {
                res.ic = (res.wl - w) / res.ip;
                res.il = (w - res.wp) / res.ip;
            }
            // Ligne A du diagramme de plasticité de Casagrande
            res.ligneA = 0.73 * (res.wl - 20);
            res.domaine = plasticite(res.wl, res.ip);
        }
        return res;
    }

    // Position dans le diagramme de plasticité (classification LCPC des sols fins)
    function plasticite(wl, ip) {
        if (!isNum(wl) || !isNum(ip)) return null;
        const audessus = ip >= 0.73 * (wl - 20);
        const haut = wl >= 50;
        if (audessus) return haut ? 'At — argile très plastique' : 'Ap — argile peu plastique';
        return haut ? 'Lt — limon très plastique' : 'Lp — limon peu plastique';
    }

    // ---------------------------------------------------------------
    // VALEUR AU BLEU DE MÉTHYLÈNE (NF P 94-068)
    // ---------------------------------------------------------------
    /**
     * VBS = (B / m0) × C × 100, avec B = V × 0,01 g (solution à 10 g/L)
     * m0 : masse sèche de la prise d'essai 0/5 mm (g)
     * C  : proportion de la fraction 0/5 mm dans la fraction 0/50 mm du sol
     */
    function vbs({ volume, masseSeche, fraction05 }) {
        const V = num(volume), m0 = num(masseSeche);
        let C = num(fraction05);
        if (V === null || !m0 || m0 <= 0) return null;
        if (C === null) C = 1;
        if (C > 1) C = C / 100; // saisie en %
        return ((V * 0.01) / m0) * C * 100;
    }

    // ---------------------------------------------------------------
    // CLASSIFICATION GTR (NF P 11-300)
    // ---------------------------------------------------------------
    const SEUILS = {
        dmax: 50,       // mm : sols fins/sableux (≤ 50) ou sols à éléments grossiers (> 50)
        fines: 35,      // % passant à 80 µm : sols fins A au-delà
        finesB: 12,     // % passant à 80 µm : limite B1–B4 / B5–B6
        sable: 70,      // % passant à 2 mm : sables au-delà, graves en deçà
        vbsD: 0.1,      // sols insensibles à l'eau (D)
        vbsB: 0.2,      // B1/B3 au plus, B2/B4 au-delà
        vbsB5: 1.5,
        ipB5: 12,
        c1: 80, c2: 60  // % de la fraction 0/50 mm : C1 au-delà de 80, C2 en deçà de 60
    };

    // Sous-classe des sols fins A selon Ip (paramètre préférentiel) ou VBS
    function classeA(ip, vbsv) {
        const parIp = isNum(ip) ? (ip <= 12 ? 'A1' : ip <= 25 ? 'A2' : ip <= 40 ? 'A3' : 'A4') : null;
        const parVbs = isNum(vbsv) ? (vbsv <= 2.5 ? 'A1' : vbsv <= 6 ? 'A2' : vbsv <= 8 ? 'A3' : 'A4') : null;
        return { parIp, parVbs };
    }

    /**
     * Classe de nature d'un sol de Dmax ≤ 50 mm (ou de la fraction 0/50 d'un sol C).
     * Retourne { classe, regle, alertes, manque }
     */
    function classeNature0_50({ p80, p2, vbs: vb, ip }) {
        const alertes = [], manque = [];
        if (!isNum(p80)) return { classe: null, manque: ['passant à 80 µm'], alertes };

        if (p80 > SEUILS.fines) {
            const { parIp, parVbs } = classeA(ip, vb);
            if (!parIp && !parVbs) return { classe: null, manque: ['Ip ou VBS'], alertes };
            const classe = parIp || parVbs;
            if (parIp && parVbs && parIp !== parVbs) {
                alertes.push(`Ip conduit à ${parIp}, la VBS à ${parVbs} : classement retenu sur Ip, paramètre préférentiel pour les sols fins.`);
            }
            const regle = parIp
                ? `Passant 80 µm = ${fr(p80, 1)} % > 35 % → sol fin A ; Ip = ${fr(ip, 1)} → ${parIp}`
                : `Passant 80 µm = ${fr(p80, 1)} % > 35 % → sol fin A ; VBS = ${fr(vb, 2)} → ${parVbs} (Ip non mesuré)`;
            return { classe, regle, alertes, manque };
        }

        if (p80 > SEUILS.finesB) {
            // Sables et graves riches en fines : B5 ou B6
            let classe = null, critere = '';
            if (isNum(ip) && ip > SEUILS.ipB5) { classe = 'B6'; critere = `Ip = ${fr(ip, 1)} > 12`; }
            else if (isNum(vb) && vb > SEUILS.vbsB5) { classe = 'B6'; critere = `VBS = ${fr(vb, 2)} > 1,5`; }
            else if (isNum(vb) || isNum(ip)) {
                classe = 'B5';
                critere = [isNum(vb) ? `VBS = ${fr(vb, 2)} ≤ 1,5` : null, isNum(ip) ? `Ip = ${fr(ip, 1)} ≤ 12` : null].filter(Boolean).join(' et ');
            } else return { classe: null, manque: ['VBS ou Ip'], alertes };
            return { classe, regle: `12 % < passant 80 µm = ${fr(p80, 1)} % ≤ 35 % ; ${critere} → ${classe}`, alertes, manque };
        }

        // Passant 80 µm ≤ 12 % : B1 à B4 ou D1/D2
        if (!isNum(p2)) return { classe: null, manque: ['passant à 2 mm'], alertes };
        if (!isNum(vb)) return { classe: null, manque: ['VBS'], alertes };
        const sableux = p2 > SEUILS.sable;
        const nat = sableux ? 'sable' : 'grave';
        let classe;
        if (vb <= SEUILS.vbsD) classe = sableux ? 'D1' : 'D2';
        else if (vb <= SEUILS.vbsB) classe = sableux ? 'B1' : 'B3';
        else classe = sableux ? 'B2' : 'B4';
        const regle = `Passant 80 µm = ${fr(p80, 1)} % ≤ 12 % ; passant 2 mm = ${fr(p2, 1)} % ${sableux ? '>' : '≤'} 70 % (${nat}) ; VBS = ${fr(vb, 2)} → ${classe}`;
        return { classe, regle, alertes, manque };
    }

    // Sous-classes selon le comportement mécanique (facultatif)
    function sousClasseMeca(classe, { fs, la, mde }) {
        const parFS = ['B1', 'B2', 'D1'];
        const parLA = ['B3', 'B4', 'D2', 'D3'];
        if (parFS.includes(classe) && isNum(fs)) {
            return { classe: classe + (fs <= 60 ? '1' : '2'), regle: `FS = ${fr(fs, 0)} ${fs <= 60 ? '≤' : '>'} 60` };
        }
        if (parLA.includes(classe) && (isNum(la) || isNum(mde))) {
            const dur = (!isNum(la) || la <= 45) && (!isNum(mde) || mde <= 45);
            const txt = [isNum(la) ? `LA = ${fr(la, 0)}` : null, isNum(mde) ? `MDE = ${fr(mde, 0)}` : null].filter(Boolean).join(', ');
            return { classe: classe + (dur ? '1' : '2'), regle: `${txt} ${dur ? '≤ 45' : '> 45'}` };
        }
        return null;
    }

    // ---------------------------------------------------------------
    // ÉTAT HYDRIQUE (th, h, m, s, ts)
    // ---------------------------------------------------------------
    // Pour chaque classe, bornes de l'état sur IPI (max), Ic (max) et w/wOPN (min).
    // Ordre : th → h → m → s ; ts au-delà.
    const ETATS = {
        A1: { th: { ipi: 3, r: 1.25 }, h: { ipi: 8, r: 1.10 }, m: { ipi: 25, r: 0.90 }, s: { r: 0.50 } },
        A2: { th: { ipi: 2, ic: 0.9, r: 1.30 }, h: { ipi: 5, ic: 1.05, r: 1.10 }, m: { ipi: 15, ic: 1.2, r: 0.90 }, s: { ic: 1.4, r: 0.70 } },
        A3: { th: { ipi: 1, ic: 0.8, r: 1.40 }, h: { ipi: 3, ic: 1.0, r: 1.20 }, m: { ipi: 10, ic: 1.15, r: 0.90 }, s: { ic: 1.3, r: 0.70 } },
        B2: { th: { ipi: 4, r: 1.25 }, h: { ipi: 8, r: 1.10 }, m: { r: 0.90 }, s: { r: 0.50 } },
        B4: { th: { ipi: 7, r: 1.25 }, h: { ipi: 15, r: 1.10 }, m: { r: 0.90 }, s: { r: 0.60 } },
        B5: { th: { ipi: 5, r: 1.25 }, h: { ipi: 12, r: 1.10 }, m: { r: 0.90 }, s: { r: 0.60 } },
        B6: { th: { ipi: 4, ic: 0.8, r: 1.30 }, h: { ipi: 10, ic: 1.0, r: 1.10 }, m: { ic: 1.2, r: 0.90 }, s: { ic: 1.4, r: 0.70 } }
    };
    const NOMS_ETATS = { th: 'très humide', h: 'humide', m: 'moyennement humide', s: 'sec', ts: 'très sec' };

    // Détermine l'état selon un seul critère (IPI, Ic ou w/wOPN)
    function etatSelon(table, critere, v) {
        const ordre = ['th', 'h', 'm', 's'];
        if (critere === 'r') {
            // w/wOPN : plus c'est élevé, plus c'est humide
            for (const e of ordre) if (table[e].r !== undefined && v >= table[e].r) return e;
            return 'ts';
        }
        // IPI et Ic : plus c'est faible, plus c'est humide
        const definis = ordre.filter(e => table[e][critere] !== undefined);
        for (const e of definis) if (v <= table[e][critere]) return e;
        // Au-delà de la dernière borne : état suivant (seul l'Ic fixe la limite s/ts)
        const dernier = definis[definis.length - 1];
        if (critere === 'ipi') return null; // l'IPI ne distingue pas les états secs
        return ordre[ordre.indexOf(dernier) + 1] || 'ts';
    }

    function etatHydrique(classeBase, { ipi, ic, wn, wopn }) {
        const table = ETATS[classeBase];
        if (!table) {
            if (classeBase === 'A4') return { etat: null, note: 'Sol A4 : l\'état hydrique doit faire l\'objet d\'une étude spécifique.' };
            return { etat: null, note: 'Sol peu ou pas sensible à l\'eau : pas de subdivision par état hydrique.' };
        }
        const verdicts = [];
        let noteIpi = null;
        if (isNum(ipi)) {
            const e = etatSelon(table, 'ipi', ipi);
            if (e) verdicts.push({ par: `IPI = ${fr(ipi, 1)}`, etat: e });
            else noteIpi = `IPI = ${fr(ipi, 1)} : sol au plus moyennement humide, l'IPI ne départage pas les états secs.`;
        }
        if (isNum(ic) && Object.values(table).some(b => b.ic !== undefined)) verdicts.push({ par: `Ic = ${fr(ic, 2)}`, etat: etatSelon(table, 'ic', ic) });
        if (isNum(wn) && isNum(wopn) && wopn > 0) verdicts.push({ par: `w/wOPN = ${fr(wn / wopn, 2)}`, etat: etatSelon(table, 'r', wn / wopn) });
        if (!verdicts.length) return { etat: null, note: noteIpi || 'Renseigner IPI, Ic (via wn et Atterberg) ou wn et wOPN pour l\'état hydrique.' };
        // En cas de désaccord, on retient l'état le plus humide (le plus défavorable)
        const ordre = ['th', 'h', 'm', 's', 'ts'];
        const retenu = verdicts.reduce((acc, v) => (ordre.indexOf(v.etat) < ordre.indexOf(acc.etat) ? v : acc));
        const desaccord = new Set(verdicts.map(v => v.etat)).size > 1;
        return {
            etat: retenu.etat,
            verdicts,
            note: desaccord ? `Critères divergents : état le plus humide retenu (${retenu.par}).` : null
        };
    }

    // ---------------------------------------------------------------
    // CLASSIFICATION COMPLÈTE
    // ---------------------------------------------------------------
    const LIBELLES = {
        A1: 'Limons peu plastiques, loess, silts alluvionnaires, sables fins peu pollués, arènes peu plastiques',
        A2: 'Sables fins argileux, limons, argiles et marnes peu plastiques, arènes',
        A3: 'Argiles et argiles marneuses, limons très plastiques',
        A4: 'Argiles et argiles marneuses très plastiques',
        B1: 'Sables silteux', B2: 'Sables argileux (peu argileux)',
        B3: 'Graves silteuses', B4: 'Graves argileuses (peu argileuses)',
        B5: 'Sables et graves très silteux', B6: 'Sables et graves argileux à très argileux',
        C1: 'Matériaux à matrice prédominante (fraction 0/50 > 60 à 80 %)',
        C2: 'Matériaux à éléments grossiers prédominants (fraction 0/50 ≤ 60 à 80 %)',
        D1: 'Sables alluvionnaires propres', D2: 'Graves alluvionnaires propres',
        D3: 'Graves alluvionnaires grossières propres, galets'
    };

    /**
     * e : { dmax, p80, p2, p50, vbs, ip, ic, wn, wopn, ipi, fs, la, mde }
     * Retourne { code, classe, etat, libelle, etapes[], alertes[], manque[] }
     */
    function classerGTR(e) {
        const v = {};
        ['dmax', 'p80', 'p2', 'p50', 'vbs', 'ip', 'ic', 'wn', 'wopn', 'ipi', 'fs', 'la', 'mde'].forEach(k => { v[k] = num(e[k]); });
        const etapes = [], alertes = [], manque = [];
        if (v.dmax === null) return { code: null, etapes, alertes, manque: ['Dmax'] };

        let classe = null, base = null;
        if (v.dmax <= SEUILS.dmax) {
            etapes.push(`Dmax = ${fr(v.dmax, 1)} mm ≤ 50 mm → sol fin, sableux ou graveleux (A, B ou D)`);
            const r = classeNature0_50(v);
            alertes.push(...r.alertes); manque.push(...r.manque);
            if (r.classe) { classe = base = r.classe; etapes.push(r.regle); }
        } else {
            etapes.push(`Dmax = ${fr(v.dmax, 1)} mm > 50 mm → sol comportant des éléments grossiers (C ou D3)`);
            if (v.p80 === null) manque.push('passant à 80 µm');
            else if (v.p80 <= SEUILS.finesB && isNum(v.vbs) && v.vbs <= SEUILS.vbsD) {
                classe = base = 'D3';
                etapes.push(`Passant 80 µm = ${fr(v.p80, 1)} % ≤ 12 % et VBS = ${fr(v.vbs, 2)} ≤ 0,1 → D3`);
            } else if (v.p80 <= SEUILS.finesB && !isNum(v.vbs)) {
                manque.push('VBS');
            } else if (v.p50 === null) {
                manque.push('passant à 50 mm');
            } else {
                const famille = v.p50 > SEUILS.c1 ? 'C1' : v.p50 < SEUILS.c2 ? 'C2' : 'C1';
                if (v.p50 >= SEUILS.c2 && v.p50 <= SEUILS.c1) {
                    alertes.push(`Fraction 0/50 = ${fr(v.p50, 1)} % dans la zone 60–80 % : C1 retenu, à confirmer selon la forme des éléments (anguleux → C2 plus probable).`);
                }
                etapes.push(`Fraction 0/50 mm = ${fr(v.p50, 1)} % → ${famille}`);
                // Classement de la fraction 0/50 : passants ramenés à cette fraction
                const k = v.p50 > 0 ? 100 / v.p50 : null;
                const frac = {
                    p80: k ? Math.min(100, v.p80 * k) : null,
                    p2: isNum(v.p2) && k ? Math.min(100, v.p2 * k) : null,
                    vbs: v.vbs, ip: v.ip
                };
                const r = classeNature0_50(frac);
                alertes.push(...r.alertes); manque.push(...r.manque);
                if (r.classe) {
                    base = r.classe;
                    classe = famille + r.classe;
                    etapes.push(`Fraction 0/50 (passants ramenés à cette fraction) : ${r.regle} → ${classe}`);
                }
            }
        }

        if (!classe) return { code: null, etapes, alertes, manque: [...new Set(manque)] };

        // Sous-classe mécanique (B11, D21…), uniquement pour les sols B et D hors C
        let code = classe;
        if (!classe.startsWith('C')) {
            const meca = sousClasseMeca(classe, v);
            if (meca) { code = meca.classe; etapes.push(`${meca.regle} → ${meca.classe}`); }
        }

        // État hydrique, établi sur la classe de la fraction 0/50 pour les sols C
        const eh = etatHydrique(base, v);
        if (eh.etat) {
            code += eh.etat;
            etapes.push(`État hydrique : ${eh.verdicts.map(x => `${x.par} → ${x.etat}`).join(' ; ')} → ${eh.etat} (${NOMS_ETATS[eh.etat]})`);
        }
        if (eh.note) alertes.push(eh.note);

        return {
            code,
            classe,
            base,
            etat: eh.etat || null,
            etatLibelle: eh.etat ? NOMS_ETATS[eh.etat] : null,
            libelle: LIBELLES[classe.slice(0, 2)] + (classe.startsWith('C') ? ` — fraction 0/50 de type ${LIBELLES[base].toLowerCase()}` : ''),
            etapes,
            alertes,
            manque: [...new Set(manque)]
        };
    }

    // Classification LCPC indicative à partir de la granulométrie (Cu, Cc)
    function gradation(g) {
        if (!g || !isNum(g.cu) || !isNum(g.cc)) return null;
        if (!isNum(g.p80) || g.p80 > 5) return null; // n'a de sens que pour un sol grenu propre
        const grave = isNum(g.p2) ? g.p2 < 50 : false;
        const bien = (grave ? g.cu > 4 : g.cu > 6) && g.cc > 1 && g.cc < 3;
        if (grave) return bien ? 'Grave bien graduée (Gb)' : 'Grave mal graduée (Gm)';
        return bien ? 'Sable bien gradué (Sb)' : 'Sable mal gradué (Sm)';
    }

    const api = {
        TAMIS_DEFAUT, SEUILS, ETATS, NOMS_ETATS, LIBELLES,
        num, round, teneurEau, courbe, passantA, diametre, analyseGranulo,
        limiteLiquidite, atterberg, plasticite, vbs, classerGTR, etatHydrique, gradation
    };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.GeoLab = api;
})(typeof window !== 'undefined' ? window : this);
