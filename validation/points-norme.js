/*
 * Valeurs de norme programmées dans les moteurs et restant à confronter au texte officiel.
 * Une fois une ligne vérifiée, passer « verifie » à true en indiquant la source (article, tableau, édition).
 */
module.exports = [
    // GéoLab — NF P 11-300
    { module: 'GéoLab', sujet: 'Seuils de classe A1 à A4 (Ip 12/25/40, VBS 2,5/6/8) et priorité de Ip sur VBS', ou: 'geolab.js — classeA()', verifie: false, source: '' },
    { module: 'GéoLab', sujet: 'Seuils B1 à B6 et D1 à D3 (80 µm 12/35 %, 2 mm 70 %, VBS 0,1/0,2/1,5, Ip 12)', ou: 'geolab.js — SEUILS', verifie: false, source: '' },
    { module: 'GéoLab', sujet: 'Limite C1 / C2 (fraction 0/50 entre 60 et 80 %) et traitement de la zone intermédiaire', ou: 'geolab.js — SEUILS.c1, c2', verifie: false, source: '' },
    { module: 'GéoLab', sujet: 'Bornes d\'état hydrique A1, A2, A3 (IPI, Ic, w/wOPN)', ou: 'geolab.js — ETATS', verifie: false, source: '' },
    { module: 'GéoLab', sujet: 'Bornes d\'état hydrique B2, B4, B5, B6', ou: 'geolab.js — ETATS', verifie: false, source: '' },
    { module: 'GéoLab', sujet: 'Sous-classes mécaniques (FS ≤ 60 ; LA et MDE ≤ 45) et classes concernées', ou: 'geolab.js — sousClasseMeca()', verifie: false, source: '' },
    { module: 'GéoLab', sujet: 'Définition retenue pour Dmax (plus petit tamis à 100 % de passant)', ou: 'geolab.js — analyseGranulo()', verifie: false, source: '' },
    { module: 'GéoLab', sujet: 'Édition de la norme et du guide GTR applicable (1992 ou révision ultérieure)', ou: 'ensemble du module', verifie: false, source: '' },
    // GéoPressio — NF EN ISO 22476-4
    { module: 'GéoPressio', sujet: 'Formule EM = 2(1 + ν)(Vs + Vm)·Δp/ΔV avec ν = 0,33, Δp et ΔV pris aux bornes de la phase pseudo-élastique', ou: 'geopressio.js — depouiller()', verifie: false, source: '' },
    { module: 'GéoPressio', sujet: 'Corrections : p = pr + ph − pe(V) et V = Vr − a·pr ; ph = γw·(z + hauteur du manomètre)', ou: 'geopressio.js — corriger()', verifie: false, source: '' },
    { module: 'GéoPressio', sujet: 'Pression limite conventionnelle au volume injecté VL = Vs + 2·V1 et extrapolation par l\'inverse du volume (4 derniers paliers au-delà de pf)', ou: 'geopressio.js — depouiller()', verifie: false, source: '' },
    { module: 'GéoPressio', sujet: 'pf prise à la fin de la phase pseudo-élastique (sinon saisie à partir de la courbe de fluage)', ou: 'geopressio.js — depouiller()', verifie: false, source: '' },
    { module: 'GéoPressio', sujet: 'p0 = K0·(σv − u) + u avec K0 = 0,5 par défaut', ou: 'geopressio.js — depouiller()', verifie: false, source: '' },
    { module: 'GéoPressio', sujet: 'Volume Vs = 535 cm³ par défaut (sonde Ø 60 mm) et critère de choix automatique de la phase pseudo-élastique (pente ≤ 1,5 × pente minimale)', ou: 'geopressio.js — VS_DEFAUT, phaseAuto()', verifie: false, source: '' },
    // GéoFond — NF P 94-261
    { module: 'GéoFond', sujet: 'Coefficients a, b, c de kp pour les 4 catégories de sol et kp0 = 0,8', ou: 'geofond.js — KP, KP0', verifie: false, source: '' },
    { module: 'GéoFond', sujet: 'Facteur de modèle γR;d;v = 1,2 (méthode pressiométrique)', ou: 'geofond.js — GAMMA_RDV', verifie: false, source: '' },
    { module: 'GéoFond', sujet: 'Facteurs γR;v : 1,4 (ELU fondamental), 1,2 (accidentel), 2,3 (ELS)', ou: 'geofond.js — COMBINAISONS', verifie: false, source: '' },
    { module: 'GéoFond', sujet: 'Surface comprimée minimale : 1/15 (ELU), 75 % (ELS caractéristique), 100 % (ELS quasi-permanent)', ou: 'geofond.js — COMBINAISONS', verifie: false, source: '' },
    { module: 'GéoFond', sujet: 'Terme R₀ = A\'·q₀ dans la vérification Vd − R₀ ≤ Rv;d', ou: 'geofond.js — calculer()', verifie: false, source: '' },
    { module: 'GéoFond', sujet: 'Zone de calcul de p*le (D à D + 1,5 B) et origine de l\'intégrale de De', ou: 'geofond.js — pressionEquivalente(), encastrementEquivalent()', verifie: false, source: '' },
    { module: 'GéoFond', sujet: 'Coefficient iδ = (1 − 2δ/π)² pour sols fins et roches', ou: 'geofond.js — inclinaison()', verifie: false, source: '' },
    { module: 'GéoFond', sujet: 'Tableau des coefficients de forme λc, λd et B0 = 0,6 m', ou: 'geofond.js — LAMBDA, B0', verifie: false, source: '' },
    { module: 'GéoFond', sujet: 'Tableau du coefficient rhéologique α selon le sol et EM/p*l', ou: 'geofond.js — ALPHA', verifie: false, source: '' },
    { module: 'GéoFond', sujet: 'Formules de Ed réduites (3,6 et 3,2) quand le profil est trop court', ou: 'geofond.js — modulesMenard()', verifie: false, source: '' },
    // GéoPieu — NF P 94-262
    { module: 'GéoPieu', sujet: 'Tableau kp,max par classe de pieu (1 à 4) et par sol (6 familles)', ou: 'geopieu.js — KPMAX', verifie: false, source: '' },
    { module: 'GéoPieu', sujet: 'Loi kp = 1 + (kp,max − 1)·(Def/B)/5, plafonnée pour Def/B ≥ 5, et hauteur hD = 10 B', ou: 'geopieu.js — calculer(), HD_SUR_B, DEF_B_LIM', verifie: false, source: '' },
    { module: 'GéoPieu', sujet: 'Zone de pointe D − b à D + 3a avec a = max(B/2 ; 0,5 m), b = min(a ; h) et écrêtement à 1,3 × la moyenne', ou: 'geopieu.js — calculer(), ECRETEMENT', verifie: false, source: '' },
    { module: 'GéoPieu', sujet: 'Courbes fsol = (a·p*l + b)(1 − e^−c·p*l) : coefficients a, b, c des 6 familles de sol', ou: 'geopieu.js — FSOL', verifie: false, source: '' },
    { module: 'GéoPieu', sujet: 'Coefficients α pieu-sol et qs,max des 6 catégories programmées (FS, FB, FTR, FTC, VM, BPF) et classes associées', ou: 'geopieu.js — CATEGORIES', verifie: false, source: '' },
    { module: 'GéoPieu', sujet: 'Facteurs de modèle γR;d1 = 1,15 (compression) / 1,4 (traction) et γR;d2 = 1,1', ou: 'geopieu.js — GAMMA_RD1, GAMMA_RD2', verifie: false, source: '' },
    { module: 'GéoPieu', sujet: 'Facteurs γt et γs;t : 1,1 / 1,15 (ELU fondamental), 1,0 / 1,05 (accidentel), 0,9 / 1,1 (ELS car.), 1,1 / 1,5 (ELS qp)', ou: 'geopieu.js — COMBINAISONS', verifie: false, source: '' },
    { module: 'GéoPieu', sujet: 'Charge de fluage : 0,5·Rb;k + 0,7·Rs;k (sans refoulement), 0,7·Rb;k + 0,7·Rs;k (avec refoulement), 0,7·Rt;k en traction', ou: 'geopieu.js — FLUAGE', verifie: false, source: '' }
];
