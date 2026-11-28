/*
 * Dossier de validation — cas de vérification de GéoLab et GéoFond.
 *
 * Chaque cas donne :
 *   - les données d'entrée,
 *   - le calcul détaillé fait à la main, indépendamment du code (lignes « calcul »),
 *   - les valeurs attendues avec leur tolérance,
 *   - la fonction qui interroge le moteur.
 * Les valeurs attendues ne sont JAMAIS recopiées depuis le logiciel : elles viennent du calcul manuel
 * ou du tableau de la norme. Un écart signale donc une erreur, soit du code, soit du calcul manuel.
 *
 * Les cas publiés (ouvrages, guides) se saisissent dans cas-publies.js.
 */

// Raccourcis : valeur attendue numérique (tolérance absolue) ou texte exact
const n = (v, tol, unite = '', label = '') => ({ v, tol, unite, label });
const t = (v, label = '') => ({ v, label });

const cas = [];

// =====================================================================
// GÉOLAB — ESSAIS D'IDENTIFICATION
// =====================================================================
cas.push({
    id: 'L-01', module: 'GéoLab', partie: 'Essais', titre: 'Teneur en eau par pesées',
    norme: 'NF P 94-050',
    entrees: { 'Humide + tare': '245,6 g', 'Sec + tare': '210,3 g', 'Tare': '45,1 g' },
    calcul: [
        'Masse d\'eau = 245,6 − 210,3 = 35,3 g',
        'Masse sèche = 210,3 − 45,1 = 165,2 g',
        'w = 35,3 / 165,2 × 100 = 21,368 %'
    ],
    attendu: { w: n(21.368, 0.002, '%', 'w') },
    run: ({ L }) => ({ w: L.teneurEau({ humideTare: 245.6, secheTare: 210.3, tare: 45.1 }) })
});

cas.push({
    id: 'L-02', module: 'GéoLab', partie: 'Essais', titre: 'Courbe granulométrique : passants, D10, D30, D60, Cu, Cc',
    norme: 'NF P 94-056',
    entrees: { 'Masse sèche totale': '2 000 g', 'Refus cumulés': '20 mm : 0 · 10 : 300 · 5 : 700 · 2 : 1 100 · 0,4 : 1 500 · 0,08 : 1 800 g' },
    calcul: [
        'Passants = 100 × (1 − refus / 2 000) : 100 ; 85 ; 65 ; 45 ; 25 ; 10 %',
        'Dmax = 20 mm (premier tamis à 100 %) ; passant 2 mm = 45 % ; passant 80 µm = 10 %',
        'D10 = 0,08 mm (passant exactement 10 %)',
        'D60 entre 2 mm (45 %) et 5 mm (65 %) : t = 15/20 = 0,75 ; log D60 = 0,30103 + 0,75 × 0,39794 = 0,59949 → D60 = 3,976 mm',
        'D30 entre 0,4 mm (25 %) et 2 mm (45 %) : t = 0,25 ; log D30 = −0,39794 + 0,25 × 0,69897 = −0,22320 → D30 = 0,5981 mm',
        'Cu = 3,976 / 0,08 = 49,70 ; Cc = 0,5981² / (0,08 × 3,976) = 1,1247'
    ],
    attendu: {
        dmax: n(20, 0, 'mm', 'Dmax'), p2: n(45, 0.001, '%', 'Passant 2 mm'), p80: n(10, 0.001, '%', 'Passant 80 µm'),
        d10: n(0.08, 0.0001, 'mm', 'D10'), d30: n(0.5981, 0.0005, 'mm', 'D30'), d60: n(3.976, 0.002, 'mm', 'D60'),
        cu: n(49.70, 0.03, '', 'Cu'), cc: n(1.1247, 0.001, '', 'Cc')
    },
    run: ({ L }) => {
        const g = L.analyseGranulo(L.courbe([[20, 0], [10, 300], [5, 700], [2, 1100], [0.4, 1500], [0.08, 1800]].map(([d, valeur]) => ({ d, valeur })), 'refus', 2000));
        return { dmax: g.dmax, p2: g.p2mm, p80: g.p80um, d10: g.d10, d30: g.d30, d60: g.d60, cu: g.cu, cc: g.cc };
    }
});

cas.push({
    id: 'L-03', module: 'GéoLab', partie: 'Essais', titre: 'Limites d\'Atterberg : droite de Casagrande sur 3 points',
    norme: 'NF P 94-051',
    entrees: { 'Points (coups ; w)': '16 ; 52,0 % · 22 ; 49,5 % · 30 ; 47,0 %', 'WP (3 rouleaux)': '24,0 · 25,0 · 24,5 %', 'wn': '30 %' },
    calcul: [
        'x = log10 N : 1,20412 ; 1,34242 ; 1,47712 → moyenne 1,34122 ; moyenne de w = 49,5 %',
        'Sxy = 2,5 × (−0,13710) + 0 − 2,5 × 0,13590 = −0,68250 ; Sxx = 0,037267',
        'Pente = −0,68250 / 0,037267 = −18,314',
        'WL = 49,5 − 18,314 × (log10 25 − 1,34122) = 49,5 − 18,314 × 0,05672 = 48,461 %',
        'WP = (24,0 + 25,0 + 24,5) / 3 = 24,5 % ; Ip = 23,961',
        'Ic = (48,461 − 30) / 23,961 = 0,7705'
    ],
    attendu: { wl: n(48.461, 0.005, '%', 'WL'), wp: n(24.5, 0.001, '%', 'WP'), ip: n(23.961, 0.005, '', 'Ip'), ic: n(0.7705, 0.0005, '', 'Ic') },
    run: ({ L }) => {
        const a = L.atterberg({ pointsWL: [{ coups: 16, w: 52 }, { coups: 22, w: 49.5 }, { coups: 30, w: 47 }], wpEssais: [24, 25, 24.5], wn: 30 });
        return { wl: a.wl, wp: a.wp, ip: a.ip, ic: a.ic };
    }
});

cas.push({
    id: 'L-04', module: 'GéoLab', partie: 'Essais', titre: 'Valeur au bleu de méthylène',
    norme: 'NF P 94-068',
    entrees: { 'Volume de bleu V': '45 cm³ (solution à 10 g/L)', 'm0': '30 g', 'C (0/5 dans 0/50)': '0,6' },
    calcul: ['B = 45 × 0,01 = 0,45 g', 'VBS = 0,45 / 30 × 0,6 × 100 = 0,90 g/100 g'],
    attendu: { vbs: n(0.9, 0.0001, 'g/100 g', 'VBS') },
    run: ({ L }) => ({ vbs: L.vbs({ volume: 45, masseSeche: 30, fraction05: 0.6 }) })
});

cas.push({
    id: 'L-05', module: 'GéoLab', partie: 'Essais', titre: 'Chaîne complète : Atterberg L-03 → classe et état hydrique',
    norme: 'NF P 11-300',
    entrees: { 'Dmax': '2 mm', 'Passant 80 µm': '90 %', 'Ip / Ic': 'issus de L-03 (23,96 / 0,770)' },
    calcul: ['Passant 80 µm = 90 % > 35 % → sol fin A', '12 < Ip = 23,96 ≤ 25 → A2', 'Ic = 0,770 ≤ 0,9 → état très humide (th)', 'Classe attendue : A2th'],
    attendu: { code: t('A2th', 'Classe') },
    run: ({ L }) => {
        const a = L.atterberg({ pointsWL: [{ coups: 16, w: 52 }, { coups: 22, w: 49.5 }, { coups: 30, w: 47 }], wpEssais: [24, 25, 24.5], wn: 30 });
        return { code: L.classerGTR({ dmax: 2, p80: 90, ip: a.ip, ic: a.ic }).code };
    }
});

// =====================================================================
// GÉOLAB — TABLEAU DE CLASSIFICATION GTR : valeurs de part et d'autre de chaque seuil
// =====================================================================
const seuils = [
    // [titre du seuil, entrées, classe attendue]
    ['Passant 80 µm = 35 % : limite sols B / sols A', { dmax: 10, p80: 35, vbs: 1 }, 'B5'],
    ['Passant 80 µm = 35,1 %', { dmax: 10, p80: 35.1, vbs: 1 }, 'A1'],
    ['Ip = 12 : limite A1 / A2', { dmax: 2, p80: 80, ip: 12 }, 'A1'],
    ['Ip = 12,1', { dmax: 2, p80: 80, ip: 12.1 }, 'A2'],
    ['Ip = 25 : limite A2 / A3', { dmax: 2, p80: 80, ip: 25 }, 'A2'],
    ['Ip = 25,1', { dmax: 2, p80: 80, ip: 25.1 }, 'A3'],
    ['Ip = 40 : limite A3 / A4', { dmax: 2, p80: 80, ip: 40 }, 'A3'],
    ['Ip = 40,1', { dmax: 2, p80: 80, ip: 40.1 }, 'A4'],
    ['VBS = 2,5 (sans Ip) : limite A1 / A2', { dmax: 2, p80: 80, vbs: 2.5 }, 'A1'],
    ['VBS = 2,6', { dmax: 2, p80: 80, vbs: 2.6 }, 'A2'],
    ['VBS = 6 : limite A2 / A3', { dmax: 2, p80: 80, vbs: 6 }, 'A2'],
    ['VBS = 6,1', { dmax: 2, p80: 80, vbs: 6.1 }, 'A3'],
    ['VBS = 8 : limite A3 / A4', { dmax: 2, p80: 80, vbs: 8 }, 'A3'],
    ['VBS = 8,1', { dmax: 2, p80: 80, vbs: 8.1 }, 'A4'],
    ['Passant 80 µm = 12 % : limite B1–B4 / B5–B6', { dmax: 10, p80: 12, p2: 80, vbs: 0.5 }, 'B2'],
    ['Passant 80 µm = 12,1 %', { dmax: 10, p80: 12.1, p2: 80, vbs: 0.5 }, 'B5'],
    ['VBS = 1,5 : limite B5 / B6', { dmax: 10, p80: 20, vbs: 1.5 }, 'B5'],
    ['VBS = 1,6', { dmax: 10, p80: 20, vbs: 1.6 }, 'B6'],
    ['Ip = 12 (VBS ≤ 1,5) : limite B5 / B6', { dmax: 10, p80: 20, vbs: 1, ip: 12 }, 'B5'],
    ['Ip = 12,1', { dmax: 10, p80: 20, vbs: 1, ip: 12.1 }, 'B6'],
    ['VBS = 0,1, sable : limite D1 / B1', { dmax: 5, p80: 5, p2: 80, vbs: 0.1 }, 'D1'],
    ['VBS = 0,11, sable', { dmax: 5, p80: 5, p2: 80, vbs: 0.11 }, 'B1'],
    ['VBS = 0,2, sable : limite B1 / B2', { dmax: 5, p80: 5, p2: 80, vbs: 0.2 }, 'B1'],
    ['VBS = 0,21, sable', { dmax: 5, p80: 5, p2: 80, vbs: 0.21 }, 'B2'],
    ['Passant 2 mm = 70 % : limite grave / sable', { dmax: 20, p80: 5, p2: 70, vbs: 0.15 }, 'B3'],
    ['Passant 2 mm = 70,1 %', { dmax: 20, p80: 5, p2: 70.1, vbs: 0.15 }, 'B1'],
    ['VBS = 0,1, grave : limite D2 / B3', { dmax: 20, p80: 5, p2: 40, vbs: 0.1 }, 'D2'],
    ['VBS = 0,21, grave : B4', { dmax: 20, p80: 5, p2: 40, vbs: 0.21 }, 'B4'],
    ['Dmax = 50 mm : limite sols A-B-D / sols C', { dmax: 50, p80: 5, p2: 40, vbs: 0.05 }, 'D2'],
    ['Dmax = 50,1 mm, propre : D3', { dmax: 50.1, p80: 5, vbs: 0.05 }, 'D3'],
    ['Dmax > 50, fraction 0/50 = 81 % : C1', { dmax: 100, p80: 20, p50: 81, vbs: 2 }, 'C1B6'],
    ['Dmax > 50, fraction 0/50 = 59 % : C2', { dmax: 100, p80: 20, p50: 59, vbs: 2 }, 'C2B6']
];
seuils.forEach(([titre, e, attendu], i) => {
    cas.push({
        id: `L-S${String(i + 1).padStart(2, '0')}`, module: 'GéoLab', partie: 'Seuils GTR', titre,
        norme: 'NF P 11-300, tableau de classification',
        entrees: Object.fromEntries(Object.entries(e).map(([k, v]) => [k, String(v).replace('.', ',')])),
        calcul: [`Classe lue dans le tableau de la norme : ${attendu}`],
        attendu: { classe: t(attendu, 'Classe') },
        run: ({ L }) => ({ classe: L.classerGTR(e).classe })
    });
});

// États hydriques d'un sol A1 de part et d'autre des seuils w/wOPN
[[1.25, 'th'], [1.24, 'h'], [1.10, 'h'], [1.09, 'm'], [0.90, 'm'], [0.89, 's'], [0.50, 's'], [0.49, 'ts']].forEach(([r, etat], i) => {
    cas.push({
        id: `L-H${i + 1}`, module: 'GéoLab', partie: 'Seuils GTR', titre: `État hydrique A1 pour w/wOPN = ${String(r).replace('.', ',')}`,
        norme: 'NF P 11-300, états hydriques des sols A1',
        entrees: { 'Classe': 'A1 (Ip = 8)', 'w/wOPN': String(r).replace('.', ',') },
        calcul: ['Seuils A1 : th ≥ 1,25 ; h de 1,10 à 1,25 ; m de 0,9 à 1,10 ; s de 0,5 à 0,9 ; ts < 0,5', `État attendu : ${etat}`],
        attendu: { etat: t(etat, 'État') },
        run: ({ L }) => ({ etat: L.classerGTR({ dmax: 2, p80: 80, ip: 8, wn: r * 20, wopn: 20 }).etat })
    });
});

// =====================================================================
// GÉOFOND — FACTEUR DE PORTANCE
// =====================================================================
cas.push({
    id: 'F-01', module: 'GéoFond', partie: 'Portance', titre: 'Facteur de portance kp pour chaque catégorie de sol',
    norme: 'NF P 94-261, annexe E (méthode pressiométrique)',
    entrees: { 'Formule': 'kp = 0,8 + (a + b·De/B)(1 − e^(−c·De/B))' },
    calcul: [
        'Argiles, filante, De/B = 1 : 0,8 + 0,22 × (1 − e^−1,3) = 0,8 + 0,22 × 0,727468 = 0,960043',
        'Argiles, carrée, De/B = 1 : 0,8 + 0,32 × (1 − e^−1,5) = 0,8 + 0,32 × 0,776870 = 1,048598',
        'Argiles, B/L = 0,5 : (0,960043 + 1,048598) / 2 = 1,004321',
        'Sables, carrée, De/B = 1 : 0,8 + 0,40 × (1 − e^−5) = 1,197305',
        'Craies, filante, De/B = 0,5 : 0,8 + 0,39 × (1 − e^−1,4) = 1,093827',
        'Marnes, carrée, De/B = 2 : 0,8 + 0,80 × (1 − e^−6) = 1,598017',
        'Marnes, carrée, De/B = 3 : plafonné à De/B = 2 → 1,598017'
    ],
    attendu: {
        argFil: n(0.960043, 1e-5, '', 'Argiles filante'), argCar: n(1.048598, 1e-5, '', 'Argiles carrée'), argMil: n(1.004321, 1e-5, '', 'Argiles B/L = 0,5'),
        sabCar: n(1.197305, 1e-5, '', 'Sables carrée'), craFil: n(1.093827, 1e-5, '', 'Craies filante'), marCar: n(1.598017, 1e-5, '', 'Marnes carrée'),
        marCap: n(1.598017, 1e-5, '', 'Marnes De/B = 3')
    },
    run: ({ F }) => ({
        argFil: F.facteurPortance('argile', 1, 0), argCar: F.facteurPortance('argile', 1, 1), argMil: F.facteurPortance('argile', 1, 0.5),
        sabCar: F.facteurPortance('sable', 1, 1), craFil: F.facteurPortance('craie', 0.5, 0), marCar: F.facteurPortance('marne', 2, 1),
        marCap: F.facteurPortance('marne', 3, 1)
    })
});

cas.push({
    id: 'F-02', module: 'GéoFond', partie: 'Portance', titre: 'Inclinaison de la charge et surface comprimée',
    norme: 'NF P 94-261',
    entrees: { 'Inclinaison': 'δ = 15° sur argile', 'Semelle': '2 × 3 m, eB = 0,4 m puis B/6' },
    calcul: [
        'iδ = (1 − 2δ/π)² = (1 − 30/180)² = 0,833333² = 0,694444',
        'Meyerhof : B\' = 2 − 0,8 = 1,2 m ; A\' = 1,2 × 3 = 3,6 m² ; A\'/A = 0,6',
        'Répartition linéaire, e = B/5 : part comprimée = 3 × (0,5 − 0,2) = 0,90',
        'e = B/6 : semelle entièrement comprimée (1,00)'
    ],
    attendu: {
        idelta: n(0.694444, 1e-6, '', 'iδ'), aeff: n(3.6, 1e-9, 'm²', "A'"), meyer: n(0.6, 1e-9, '', "A'/A"),
        comp: n(0.9, 1e-9, '', 'Comprimé e = B/5'), comp6: n(1, 1e-9, '', 'Comprimé e = B/6')
    },
    run: ({ F }) => {
        const g = F.geometrie('rectangulaire', 2, 3, 0.4, 0);
        return { idelta: F.inclinaison('argile', 15).i, aeff: g.Aeff, meyer: g.compMeyerhof, comp: g.comp, comp6: F.geometrie('rectangulaire', 2, 3, 2 / 6, 0).comp };
    }
});

// Profil du cas F-03 : essais irréguliers sous une semelle filante
const profilF03 = [{ z: 0.5, em: 4, pl: 0.4 }, { z: 1, em: 5, pl: 0.5 }, { z: 2, em: 8, pl: 0.8 }, { z: 2.5, em: 10, pl: 1 }]
    .concat([3, 4, 5, 6, 7, 8, 9, 10].map(z => ({ z, em: 10, pl: 1 })));

cas.push({
    id: 'F-03', module: 'GéoFond', partie: 'Cas complets', titre: 'Semelle filante B = 1 m sur argile : portance et tassement',
    norme: 'NF P 94-261, méthode pressiométrique et méthode de Ménard',
    entrees: {
        'Semelle': 'filante, B = 1,0 m, D = 1,0 m, γ = 18 kN/m³, pas de nappe',
        'Profil': 'z = 0,5 m : EM 4 / p*l 0,4 · 1,0 : 5 / 0,5 · 2,0 : 8 / 0,8 · 2,5 à 10 m : 10 / 1,0 MPa',
        'Charges': 'ELU centrée 500 kN/ml · ELU excentrée 300 kN/ml (eB = 0,1 m) · ELS qp 150 kN/ml · α = 0,5'
    },
    calcul: [
        'p*le : essais entre 1,0 et 2,5 m → (0,5 × 0,8 × 1,0)^(1/3) = 0,736806 MPa',
        '∫ p*l de 0 à 1 m = 0,4 × 0,5 (constant au-dessus du 1er essai) + (0,4 + 0,5)/2 × 0,5 = 0,425 MN/m',
        'De = 0,425 / 0,736806 = 0,576814 m ; De/B = 0,576814',
        'kp = 0,8 + (0,2 + 0,02 × 0,576814)(1 − e^(−1,3 × 0,576814)) = 0,8 + 0,211536 × 0,527566 = 0,911599',
        'q_net = 0,911599 × 736,806 = 671,67 kPa ; q₀ = 18 kPa',
        'ELU centrée : Rv;d = 1 × 671,67 / (1,2 × 1,4) = 399,81 kN/ml ; Vd − R₀ = 482 → taux 1,2056, NON vérifié',
        'ELU eB = 0,1 : B\' = 0,8 m ; Rv;d = 0,8 × 671,67 / 1,68 = 319,84 ; Vd − R₀ = 300 − 14,4 = 285,6 → taux 0,8929, vérifié',
        'Tassement : q = 150 kPa ; q − σ\'v0 = 132 kPa ; tranches de 0,5 m, milieux à 1,25 ; 1,75 ; 2,25 ; 2,75 ; 3,25 m…',
        'E1 = 5,75 ; E2 = 7,25 ; E3 = 9 ; E4 = E5 = 10 → E3,5 = 3 / (1/9 + 0,2) = 9,6429 ; E6,8 = E9,16 = 10 MPa',
        '4/Ed = 1/5,75 + 1/(0,85 × 7,25) + 1/9,6429 + 1/25 + 1/25 = 0,519889 → Ed = 7,6939 MPa',
        'Filante : λc = 1,5 ; λd = 2,65',
        'sc = 0,5 / (9 × 5 750) × 132 × 1,5 × 1,0 = 1,913 mm',
        'sd = 2 / (9 × 7 693,9) × 132 × 0,6 × (2,65 × 1,0 / 0,6)^0,5 = 0,0022875 × 2,10159 m = 4,807 mm ; s = 6,720 mm'
    ],
    attendu: {
        ple: n(0.736806, 1e-5, 'MPa', 'p*le'), De: n(0.576814, 0.0005, 'm', 'De'), kp: n(0.911599, 0.0002, '', 'kp'),
        qnet: n(671.67, 0.2, 'kPa', 'q_net'), rvd: n(399.81, 0.15, 'kN/ml', 'Rv;d ELU'), taux: n(1.2056, 0.001, '', 'Taux ELU centrée'),
        okCentre: t('NON', 'Verdict ELU centrée'), rvdEx: n(319.84, 0.15, 'kN/ml', 'Rv;d ELU excentrée'), okEx: t('OK', 'Verdict ELU excentrée'),
        ed: n(7.6939, 0.001, 'MPa', 'Ed'), sc: n(1.913, 0.005, 'mm', 'sc'), sd: n(4.807, 0.005, 'mm', 'sd'), s: n(6.720, 0.01, 'mm', 's')
    },
    run: ({ F }) => {
        const base = { forme: 'filante', B: 1, D: 1, categorie: 'argile', gamma: 18, lignes: profilF03, alpha: 0.5 };
        const a = F.calculer({ ...base, charges: { elu_fond: { V: 500 }, els_qp: { V: 150 } } });
        const b = F.calculer({ ...base, charges: { elu_fond: { V: 300, eB: 0.1 } } });
        const ca = a.combinaisons.find(c => c.key === 'elu_fond'), cb = b.combinaisons[0];
        return {
            ple: a.ple, De: a.De, kp: ca.kp, qnet: ca.qnet, rvd: ca.Rvd, taux: ca.taux, okCentre: ca.ok ? 'OK' : 'NON',
            rvdEx: cb.Rvd, okEx: cb.ok ? 'OK' : 'NON',
            ed: a.tassement.modules.Ed, sc: a.tassement.sc, sd: a.tassement.sd, s: a.tassement.s
        };
    }
});

cas.push({
    id: 'F-04', module: 'GéoFond', partie: 'Cas complets', titre: 'Semelle circulaire Ø 1,5 m sur sable homogène',
    norme: 'NF P 94-261, méthode pressiométrique et méthode de Ménard',
    entrees: {
        'Semelle': 'circulaire, B = 1,5 m, D = 0,5 m, γ = 20 kN/m³',
        'Profil': 'EM = 15 MPa et p*l = 1,2 MPa tous les 0,5 m de 0,5 à 15 m',
        'Charges': 'ELS qp 600 kN ; α = 1/3'
    },
    calcul: [
        'p*le = 1,2 MPa ; De = 1,2 × 0,5 / 1,2 = 0,5 m ; De/B = 0,3333',
        'kp (sables, B/L = 1) = 0,8 + (0,22 + 0,18/3)(1 − e^(−5/3)) = 0,8 + 0,28 × 0,811124 = 1,027115',
        'q_net = 1,027115 × 1 200 = 1 232,54 kPa ; A = π × 1,5² / 4 = 1,767146 m²',
        'Rv;d ELS = 1,767146 × 1 232,54 / (1,2 × 2,3) = 789,17 kN',
        'Tassement : q = 600 / 1,767146 = 339,53 kPa ; σ\'v0 = 10 kPa ; q − σ\'v0 = 329,53 kPa',
        'Ed = 4 / (1/15 + 1/12,75 + 1/15 + 1/37,5 + 1/37,5) = 15,0888 MPa ; cercle : λc = λd = 1',
        'sc = (1/3) / (9 × 15 000) × 329,53 × 1,5 = 1,2205 mm',
        'sd = 2 / (9 × 15 088,8) × 329,53 × 0,6 × (1,5/0,6)^(1/3) = 0,0029119 × 1,357209 m = 3,952 mm ; s = 5,172 mm'
    ],
    attendu: {
        kp: n(1.027115, 1e-5, '', 'kp'), qnet: n(1232.54, 0.05, 'kPa', 'q_net'), rvd: n(789.17, 0.1, 'kN', 'Rv;d ELS qp'),
        ed: n(15.0888, 0.001, 'MPa', 'Ed'), sc: n(1.2205, 0.002, 'mm', 'sc'), sd: n(3.952, 0.003, 'mm', 'sd'), s: n(5.172, 0.005, 'mm', 's')
    },
    run: ({ F }) => {
        const lignes = Array.from({ length: 30 }, (_, i) => ({ z: 0.5 * (i + 1), em: 15, pl: 1.2 }));
        const r = F.calculer({ forme: 'circulaire', B: 1.5, D: 0.5, categorie: 'sable', gamma: 20, lignes, alpha: 1 / 3, charges: { els_qp: { V: 600 } } });
        const c = r.combinaisons[0];
        return { kp: c.kp, qnet: c.qnet, rvd: c.Rvd, ed: r.tassement.modules.Ed, sc: r.tassement.sc, sd: r.tassement.sd, s: r.tassement.s };
    }
});

cas.push({
    id: 'F-05', module: 'GéoFond', partie: 'Cas complets', titre: 'Coefficients de forme de Ménard et formules réduites de Ed',
    norme: 'Méthode de Ménard (NF P 94-261, annexe sur les tassements)',
    entrees: { 'L/B': '1 ; 2 ; 4 ; 20', 'Profil': 'EM = 10 MPa, essais de 1 à 9 m puis de 1 à 8 m, semelle B = 2 m à D = 1 m' },
    calcul: [
        'Tableau : L/B = 1 → λc 1,10 / λd 1,12 ; 2 → 1,20 / 1,53 ; 3 → 1,30 / 1,78 ; 5 → 1,40 / 2,14 ; 20 → 1,50 / 2,65',
        'L/B = 4 : interpolation entre 3 et 5 → λd = (1,78 + 2,14) / 2 = 1,96',
        'Essais jusqu\'à 9 m : tranches 1 à 8 connues (milieu de la 8e à 8,5 m) → 3,6/Ed = 1/10 + 1/8,5 + 1/10 + 1/25 = 0,357647 → Ed = 10,0658 MPa',
        'Essais jusqu\'à 8 m : la 8e tranche manque → 3,2/Ed = 1/10 + 1/8,5 + 1/10 = 0,317647 → Ed = 10,0741 MPa'
    ],
    attendu: {
        l1: n(1.12, 1e-9, '', 'λd L/B = 1'), l2: n(1.53, 1e-9, '', 'λd L/B = 2'), l4: n(1.96, 1e-9, '', 'λd L/B = 4'), l20: n(2.65, 1e-9, '', 'λd L/B = 20'),
        ed36: n(10.0658, 0.0005, 'MPa', 'Ed (formule 3,6)'), ed32: n(10.0741, 0.0005, 'MPa', 'Ed (formule 3,2)')
    },
    run: ({ F }) => {
        const prof = k => F.profil(Array.from({ length: k }, (_, i) => ({ z: i + 1, em: 10, pl: 1 })));
        return {
            l1: F.coefficientsForme('rectangulaire', 2, 2).d, l2: F.coefficientsForme('rectangulaire', 4, 2).d,
            l4: F.coefficientsForme('rectangulaire', 8, 2).d, l20: F.coefficientsForme('filante', 1, 1).d,
            ed36: F.modulesMenard(prof(9), 1, 2).Ed, ed32: F.modulesMenard(prof(8), 1, 2).Ed
        };
    }
});

// =====================================================================
// GÉOPRESSIO — DÉPOUILLEMENT DE L'ESSAI PRESSIOMÉTRIQUE
// =====================================================================
cas.push({
    id: 'P-01', module: 'GéoPressio', partie: 'Dépouillement', titre: 'Corrections de pression (membrane, hydrostatique) et de volume',
    norme: 'NF EN ISO 22476-4',
    entrees: { 'Lecture': 'pr = 0,5 MPa ; V60 = 300 cm³ ; V30 = 298 cm³', 'Essai': 'z = 3 m ; manomètre 1 m au-dessus du sol', 'Étalonnages': 'a = 10 cm³/MPa ; membrane 0 MPa à 0 cm³, 0,07 MPa à 700 cm³' },
    calcul: [
        'V60 = 300 − 10 × 0,5 = 295 cm³ ; V30 = 298 − 5 = 293 cm³ ; fluage ΔV60/30 = 2 cm³',
        'pe(295) = 0,07 × 295 / 700 = 0,0295 MPa',
        'ph = 0,00981 × (3 + 1) = 0,03924 MPa',
        'p = 0,5 + 0,03924 − 0,0295 = 0,50974 MPa'
    ],
    attendu: { v60: n(295, 1e-9, 'cm³', 'V60 corrigé'), fluage: n(2, 1e-9, 'cm³', 'Fluage'), p: n(0.50974, 1e-6, 'MPa', 'p corrigée') },
    run: ({ P }) => { const x = P.corriger([{ p: 0.5, v30: 298, v60: 300 }], { z: 3, hc: 1, a: 10, membrane: [{ v: 0, p: 0 }, { v: 700, p: 0.07 }] }).pts[0]; return { v60: x.v60, fluage: x.fluage, p: x.p }; }
});

const essaiP02 = [[0.025, 95], [0.05, 140], [0.10, 160], [0.15, 172], [0.20, 184], [0.25, 196], [0.30, 208], [0.35, 220], [0.5, 300], [0.6, 400]].map(([p, v60]) => ({ p, v60 }));
cas.push({
    id: 'P-02', module: 'GéoPressio', partie: 'Dépouillement', titre: 'Module EM, pression de fluage, pression limite par l\'inverse du volume',
    norme: 'NF EN ISO 22476-4',
    entrees: {
        'Essai': 'z = 3 m ; Vs = 535 cm³ ; lectures déjà corrigées ; γ = 20 kN/m³, K0 = 0,5, pas de nappe',
        'Paliers (MPa ; cm³)': '0,025 ; 95 · 0,05 ; 140 · 0,10 ; 160 · 0,15 ; 172 · 0,20 ; 184 · 0,25 ; 196 · 0,30 ; 208 · 0,35 ; 220 · 0,5 ; 300 · 0,6 ; 400'
    },
    calcul: [
        'Pentes ΔV/Δp : 1 800 ; 400 ; puis 240 cm³/MPa de 0,10 à 0,35 MPa ; 533 ; 1 000 → phase pseudo-élastique = paliers 3 à 8',
        'Vm = (160 + 220) / 2 = 190 cm³ ; EM = 2,66 × (535 + 190) × 0,25 / 60 = 8,0354 MPa',
        'pf = fin de la phase pseudo-élastique = 0,35 MPa',
        'VL = Vs + 2·V1 = 535 + 2 × 160 = 855 cm³',
        'Droite p = a + b/V par (0,5 ; 300) et (0,6 ; 400) : b = 0,1 / (1/400 − 1/300) = −120 ; a = 0,6 + 120/400 = 0,9',
        'pl = 0,9 − 120 / 855 = 0,75965 MPa',
        'p0 = K0 × γ × z = 0,5 × 0,06 = 0,03 MPa ; p*l = 0,72965 MPa ; EM/p*l = 11,01'
    ],
    attendu: {
        i1: n(2, 0, '', 'Premier palier pseudo-élastique (indice)'), i2: n(7, 0, '', 'Dernier palier pseudo-élastique (indice)'),
        em: n(8.0354, 0.0001, 'MPa', 'EM'), pf: n(0.35, 1e-9, 'MPa', 'pf'), pl: n(0.75965, 0.00001, 'MPa', 'pl'),
        p0: n(0.03, 1e-9, 'MPa', 'p0'), plNet: n(0.72965, 0.00001, 'MPa', 'p*l'), ratio: n(11.01, 0.01, '', 'EM/p*l')
    },
    run: ({ P }) => {
        const r = P.depouiller({ z: 3, lignes: essaiP02 }, { hc: -3, gamma: 20, k0: 0.5 }); // hc = −z : ph nulle (lectures déjà corrigées)
        return { i1: r.i1, i2: r.i2, em: r.em, pf: r.pf, pl: r.pl, p0: r.p0, plNet: r.plNet, ratio: r.ratio };
    }
});

cas.push({
    id: 'P-03', module: 'GéoPressio', partie: 'Dépouillement', titre: 'Pression limite atteinte pendant l\'essai et p0 sous la nappe',
    norme: 'NF EN ISO 22476-4',
    entrees: { 'Essai': 'paliers de P-02 prolongés par 0,7 MPa ; 600 cm³ et 0,75 MPa ; 900 cm³', 'p0': 'z = 6 m, nappe à 2 m, γ = 20 kN/m³, K0 = 0,5' },
    calcul: [
        'VL = 855 cm³ atteint entre 600 et 900 cm³ : pl = 0,7 + (855 − 600) × 0,05 / 300 = 0,7425 MPa',
        'σv = 20 × 6 / 1 000 = 0,12 MPa ; u = 0,00981 × 4 = 0,03924 MPa',
        'p0 = 0,5 × (0,12 − 0,03924) + 0,03924 = 0,07962 MPa'
    ],
    attendu: { pl: n(0.7425, 1e-9, 'MPa', 'pl'), p0: n(0.07962, 1e-6, 'MPa', 'p0 sous nappe') },
    run: ({ P }) => ({
        pl: P.depouiller({ z: 3, lignes: essaiP02.concat([{ p: 0.7, v60: 600 }, { p: 0.75, v60: 900 }]), i1: 2, i2: 7 }, { hc: -3 }).pl,
        p0: P.depouiller({ z: 6, lignes: essaiP02, i1: 2, i2: 7 }, { gamma: 20, zw: 2, k0: 0.5 }).p0
    })
});

// =====================================================================
// GÉOPIEU — FONDATIONS PROFONDES (NF P 94-262, méthode pressiométrique)
// =====================================================================
const plCst = (v, nb) => Array.from({ length: nb }, (_, i) => ({ z: i + 1, pl: v }));

cas.push({
    id: 'D-01', module: 'GéoPieu', partie: 'Portance axiale', titre: 'Pieu foré simple dans une argile homogène',
    norme: 'NF P 94-262',
    entrees: {
        'Pieu': 'foré simple (classe 1), circulaire B = 0,6 m, frottement de 0 à D = 10 m',
        'Sol': 'argile de 0 à 15 m, p*l = 1,0 MPa constante',
        'Charges': 'ELU fondamental 800 kN ; ELU accidentel −400 kN (traction) ; ELS car. 600 kN ; ELS qp 500 kN'
    },
    calcul: [
        'fsol = (0,003 × 1 + 0,04)(1 − e^−3,5) = 0,0417015 MPa ; qs = 1,1 × 41,70 = 45,87 kPa < 90',
        'P = π × 0,6 = 1,884956 m ; Rs = 1,884956 × 10 × 45,8717 = 864,66 kN',
        'a = max(0,3 ; 0,5) = 0,5 m ; zone 9,5 à 11,5 m ; p*le = 1,0 MPa',
        'hD = 10 B = 6 m ; Def = (1 MPa × 6 m) / 1 MPa = 6 m ; Def/B = 10 ≥ 5 → kp = kp,max (classe 1, argile) = 1,15',
        'Ab = 0,2827433 m² ; Rb = 0,2827433 × 1150 = 325,15 kN',
        'Rc;k = (325,15 + 864,66) / (1,15 × 1,1) = 1189,81 / 1,265 = 940,57 kN ; ELU : 940,57 / 1,1 = 855,06 kN',
        'Rb;k = 257,04 ; Rs;k = 683,52 ; Rc;cr;k = 0,5 × 257,04 + 0,7 × 683,52 = 606,99 kN ; ELS car. : / 0,9 = 674,43 ; ELS qp : / 1,1 = 551,81',
        'Rt;k = 864,66 / (1,4 × 1,1) = 561,47 kN ; ELU accidentel : / 1,05 = 534,73 kN'
    ],
    attendu: {
        Rs: n(864.66, 0.01, 'kN', 'Rs'), kp: n(1.15, 1e-9, '', 'kp'), Rb: n(325.15, 0.01, 'kN', 'Rb'),
        Rck: n(940.57, 0.01, 'kN', 'Rc;k'), eluf: n(855.06, 0.01, 'kN', 'Rc;d ELU fondamental'),
        Rccrk: n(606.99, 0.01, 'kN', 'Rc;cr;k'), elsc: n(674.43, 0.01, 'kN', 'Rc;d ELS caractéristique'),
        elsq: n(551.81, 0.01, 'kN', 'Rc;d ELS quasi-permanent'), elua: n(534.73, 0.01, 'kN', 'Rt;d ELU accidentel')
    },
    run: ({ Pi }) => {
        const r = Pi.calculer({
            categorie: 'FS', forme: 'circulaire', B: 0.6, zt: 0, D: 10, lignes: plCst(1, 15), couches: [{ de: 0, a: 15, sol: 'argile' }],
            charges: { elu_fond: { V: 800 }, elu_acc: { V: -400 }, els_car: { V: 600 }, els_qp: { V: 500 } }
        });
        const c = Object.fromEntries(r.combinaisons.map(x => [x.key, x.Rd]));
        return { Rs: r.Rs, kp: r.pointe.kp, Rb: r.Rb, Rck: r.Rck, eluf: c.elu_fond, Rccrk: r.Rccrk, elsc: c.els_car, elsq: c.els_qp, elua: c.elu_acc };
    }
});

cas.push({
    id: 'D-02', module: 'GéoPieu', partie: 'Portance axiale', titre: 'Écrêtement de p*l et kp interpolé (tarière creuse dans un sable)',
    norme: 'NF P 94-262',
    entrees: {
        'Pieu': 'foré tarière creuse (classe 2), circulaire B = 0,5 m, D = 6 m',
        'Sol': 'argile 0–4 m puis sable 4–12 m',
        'p*l (MPa) à z = 1 … 8 m': '0,5 · 0,5 · 0,6 · 0,8 · 1,5 · 2,0 · 4,0 · 1,2'
    },
    calcul: [
        'a = 0,5 m ; ancrage h = 2 m → b = 0,5 m ; zone de pointe 5,5 à 7,5 m',
        'Moyenne brute : [0,9375 + 3 + 1,65] / 2 = 2,79375 MPa ; écrêtement à 1,3 × 2,79375 = 3,631875 MPa',
        'Pic tronqué entre z = 6,81594 et 7,13147 m (hauteur 0,368125) : aire retirée 0,058079 → p*le = 5,529421 / 2 = 2,764711 MPa',
        'Def : intégrale de 1 à 6 m (hD = 10 B = 5 m) = 0,5 + 0,55 + 0,7 + 1,15 + 1,75 = 4,65 → Def = 1,68191 m ; Def/B = 3,3638',
        'kp,max (classe 2, sable) = 2,0 → kp = 1 + 1,0 × 3,3638 / 5 = 1,67276',
        'qb = 1,67276 × 2,764711 = 4,62470 MPa ; Ab = 0,1963495 m² → Rb = 908,05 kN'
    ],
    attendu: {
        moy: n(2.79375, 1e-6, 'MPa', 'p*l moyenne brute'), ple: n(2.764711, 0.0005, 'MPa', 'p*le écrêtée'),
        Def: n(1.68191, 0.001, 'm', 'Def'), kp: n(1.67276, 0.001, '', 'kp'), Rb: n(908.05, 0.2, 'kN', 'Rb')
    },
    run: ({ Pi }) => {
        const r = Pi.calculer({
            categorie: 'FTC', forme: 'circulaire', B: 0.5, zt: 0, D: 6,
            lignes: [0.5, 0.5, 0.6, 0.8, 1.5, 2.0, 4.0, 1.2].map((pl, i) => ({ z: i + 1, pl })),
            couches: [{ de: 0, a: 4, sol: 'argile' }, { de: 4, a: 12, sol: 'sable' }], charges: { elu_fond: { V: 1000 } }
        });
        return { moy: r.pointe.moyenne, ple: r.pointe.ple, Def: r.pointe.Def, kp: r.pointe.kp, Rb: r.Rb };
    }
});

cas.push({
    id: 'D-03', module: 'GéoPieu', partie: 'Portance axiale', titre: 'Frottement plafonné, couche neutralisée et pieu en traction',
    norme: 'NF P 94-262',
    entrees: {
        'Pieu': 'foré simple (classe 1), circulaire B = 0,8 m, D = 8 m',
        'Sol': 'remblai 0–2 m (frottement négligé, saisi « argile ») puis craie 2–20 m, p*l = 5 MPa constante',
        'Charge': 'ELU fondamental −1 500 kN (traction)'
    },
    calcul: [
        'fsol craie (5 MPa) = (0,04 + 0,08)(1 − e^−15) = 0,12 MPa ; α·fsol = 1,8 × 120 = 216 kPa > qs,max = 200 → qs = 200 kPa',
        'Rs = π × 0,8 × 6 × 200 = 3 015,93 kN (remblai : 0)',
        'Def/B = (8 × 5 / 5) / 0,8 = 10 → kp = kp,max (classe 1, craie) = 1,45 ; Rb = 0,5026548 × 1,45 × 5 000 = 3 644,25 kN',
        'Rt;k = 3 015,93 / 1,54 = 1 958,39 kN ; Rt;d = 1 958,39 / 1,15 = 1 702,95 kN ≥ 1 500 → vérifié'
    ],
    attendu: {
        Rs: n(3015.93, 0.01, 'kN', 'Rs'), Rb: n(3644.25, 0.01, 'kN', 'Rb'), Rtk: n(1958.39, 0.01, 'kN', 'Rt;k'),
        Rtd: n(1702.95, 0.01, 'kN', 'Rt;d ELU fondamental'), ok: t('oui', 'Vérification')
    },
    run: ({ Pi }) => {
        const r = Pi.calculer({
            categorie: 'FS', forme: 'circulaire', B: 0.8, zt: 0, D: 8, lignes: plCst(5, 12),
            couches: [{ de: 0, a: 2, sol: 'argile', sansFrottement: true }, { de: 2, a: 20, sol: 'craie' }], charges: { elu_fond: { V: -1500 } }
        });
        return { Rs: r.Rs, Rb: r.Rb, Rtk: r.Rtk, Rtd: r.combinaisons[0].Rd, ok: r.combinaisons[0].ok ? 'oui' : 'non' };
    }
});

module.exports = cas;
