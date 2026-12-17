/*
 * GéoDroits — droits par rôle de GéoPilot.
 * Le même fichier sert à la page (affichage et contrôles de saisie) et au serveur Apps Script
 * (Droits.gs : refus de tout enregistrement qui sort des droits du rôle connecté).
 *
 * Domaines :
 *   terrain    sondages, programme, journal de chantier, photos, relevés piézométriques
 *   labo       essais de laboratoire (et photos d'échantillons)
 *   etudes     fiche de l'affaire, jalons, documents et notes de calcul, rapports ; création et suppression d'affaires
 *   ressources équipes, matériel, étalonnages, logo des rapports
 *   finances   budget, dépenses, factures, marges (lecture comprise)
 */
(function (root) {
    'use strict';

    const DOMAINES = {
        terrain: 'le terrain (sondages, programme, journal, photos, piézométrie)',
        labo: 'les essais de laboratoire',
        etudes: "la fiche de l'affaire, les jalons, les documents et les rapports",
        ressources: 'les ressources et les réglages',
        finances: 'les finances (budget, dépenses, factures, marges)'
    };
    const TOUS = Object.keys(DOMAINES);
    const ROLES = {
        'Technicien': ['terrain'],
        'Laborantin': ['labo'],
        'Ingénieur': ['terrain', 'labo', 'etudes', 'ressources'],
        'Direction': TOUS,
        'Administrateur': TOUS
    };
    const sansAccent = v => String(v || '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();

    // Rôle écrit dans la feuille « Utilisateurs » → rôle connu (vide ou inconnu : Technicien, le plus restreint)
    function role(nom) {
        const k = sansAccent(nom);
        const trouve = Object.keys(ROLES).find(r => sansAccent(r) === k || (k && sansAccent(r).startsWith(k)));
        return trouve || 'Technicien';
    }
    const domaines = nom => ROLES[role(nom)];
    const peut = (nom, domaine) => domaines(nom).includes(domaine);

    // Domaine de chaque partie d'un projet (une liste peut dépendre de plusieurs domaines : l'un suffit)
    const LISTES = {
        sondages: ['terrain'], journal: ['terrain'], piezo: ['terrain'], programme: ['terrain'],
        photos: ['terrain', 'labo'],
        labo: ['labo'],
        milestones: ['etudes'], documents: ['etudes'],
        invoices: ['finances'], budget: ['finances'], expenses: ['finances']
    };
    // Champs tenus à jour par l'application elle-même, ou ouverts à tous
    const LIBRES = ['updatedAt', 'progress', 'historique'];
    const domainesChamp = k => LIBRES.includes(k) ? null : (LISTES[k] || ['etudes']);
    // Valeurs par défaut que l'application donne d'elle-même à un champ absent (base enregistrée par une version
    // précédente, sans les champs ajoutés depuis) : les compléter n'est pas une modification.
    const DEFAUTS = new Set(['Saisi', 'G1', 'Commande reçue', 'Planifié', 'Demandé', 'Émise', 'Personnel', 'Autre']);
    const neutre = v => v === undefined || v === null || v === '' || v === 0 || typeof v === 'boolean'
        || (typeof v === 'string' && DEFAUTS.has(v))
        || (Array.isArray(v) && v.length === 0)
        || (!!v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).every(k => neutre(v[k])));
    const objet = v => !!v && typeof v === 'object' && !Array.isArray(v);
    // Égalité, à ceci près qu'un champ absent d'un côté peut valoir une valeur neutre de l'autre
    // (ajout ou retrait d'une vraie valeur, ou d'un élément de liste : toujours une modification)
    function same(a, b) {
        if (a === undefined) return neutre(b);
        if (b === undefined) return neutre(a);
        if (JSON.stringify(a) === JSON.stringify(b)) return true;
        if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => same(x, b[i]));
        if (objet(a) && objet(b)) return [...new Set([...Object.keys(a), ...Object.keys(b)])].every(k => same(a[k], b[k]));
        return false;
    }
    const byId = l => new Map((Array.isArray(l) ? l : []).filter(x => x && typeof x.id === 'string').map(x => [x.id, x]));

    /**
     * Compare la base enregistrée et la base envoyée : liste des modifications interdites au rôle,
     * sous la forme [{ domaine, objet }] (vide si tout est permis).
     */
    function controle(nomRole, avant, apres) {
        const ok = domaines(nomRole);
        const refus = [];
        const exiger = (doms, objet) => { if (doms && !doms.some(d => ok.includes(d))) refus.push({ domaine: doms[0], objet }); };
        avant = avant || {}; apres = apres || {};

        const A = byId(avant.projects), N = byId(apres.projects);
        A.forEach((p, id) => { if (!N.has(id)) exiger(['etudes'], `suppression de l'affaire ${p.code || id}`); });
        N.forEach((p, id) => {
            const a = A.get(id);
            if (!a) {
                exiger(['etudes'], `création de l'affaire ${p.code || id}`);
                ['invoices'].forEach(k => { if (Array.isArray(p[k]) && p[k].length) exiger(LISTES[k], `${k} de ${p.code || id}`); });
                if (Number(p.budget) || Number(p.expenses)) exiger(['finances'], `budget de ${p.code || id}`);
                return;
            }
            const cles = new Set([...Object.keys(a), ...Object.keys(p)]);
            cles.forEach(k => { if (!same(a[k], p[k])) exiger(domainesChamp(k), `${k} de ${p.code || id}`); });
        });
        if (!same(avant.resources || [], apres.resources || [])) exiger(['ressources'], 'ressources');
        const reglages = s => (s && typeof s === 'object') ? s : { logoId: '' };
        if (apres.settings !== undefined && !same(reglages(avant.settings), reglages(apres.settings))) exiger(['ressources'], 'réglages');
        return refus;
    }

    function message(nomRole, refus) {
        const doms = [...new Set(refus.map(r => r.domaine))].map(d => DOMAINES[d]);
        return `Votre rôle (${role(nomRole)}) ne permet pas de modifier ${doms.join(', ')}.`;
    }

    const api = { DOMAINES, ROLES, role, domaines, peut, controle, message };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.GeoDroits = api;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
