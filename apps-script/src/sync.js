/*
 * GéoSync — fusion à trois voies de la base GéoPilot (version Apps Script).
 *
 * base   : dernière version commune (celle reçue du serveur lors de la dernière synchronisation)
 * local  : la base telle que modifiée sur ce poste
 * server : la base enregistrée entre-temps par un collègue
 *
 * La fusion descend jusqu'au plus petit élément modifié :
 *   - projets et ressources d'après leur identifiant ;
 *   - dans un projet, champ par champ (intitulé, échéance, budget…) ;
 *   - dans les listes à identifiant (sondages, essais, jalons, factures, documents, journal, photos,
 *     relevés, lignes du programme, historique…), élément par élément puis champ par champ.
 * Règles, à chaque niveau :
 *   - modifié seulement ici             → version locale (y compris suppression)
 *   - modifié seulement par le collègue → version du serveur (y compris suppression)
 *   - modifié des deux côtés à l'identique → sans conflit
 *   - supprimé d'un côté, modifié de l'autre → l'élément modifié est gardé
 *   - même valeur modifiée différemment des deux côtés → version de l'élément principal le plus
 *     récent (updatedAt du projet ou de la ressource), signalée en conflit.
 * Deux collègues qui saisissent l'un un sondage, l'autre une facture du même projet ne sont donc plus en conflit.
 */
(function (root) {
    'use strict';

    const COLLECTIONS = ['projects', 'resources'];
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
    const isIdList = v => Array.isArray(v) && v.every(x => isObj(x) && typeof x.id === 'string');
    const index = list => {
        const m = new Map();
        (Array.isArray(list) ? list : []).forEach(x => { if (x && typeof x.id === 'string') m.set(x.id, x); });
        return m;
    };
    const label = x => (x && (x.code || x.name || x.title || x.sample || x.num || x.date)) || '';

    // Fusion d'une valeur modifiée des deux côtés ; ctx.local indique si la version locale est la plus récente
    function fusion(b, l, s, ctx, chemin) {
        if (same(l, b)) return s;
        if (same(s, b)) return l;
        if (same(l, s)) return l;
        if (l !== undefined && s !== undefined) {
            if (isIdList(l) && isIdList(s) && (b === undefined || isIdList(b))) return liste(b, l, s, ctx, chemin);
            if (isObj(l) && isObj(s) && (b === undefined || isObj(b))) return objet(b || {}, l, s, ctx, chemin);
        }
        // Supprimé d'un côté, modifié de l'autre : l'élément modifié est gardé
        if (l === undefined) return s;
        if (s === undefined) return l;
        ctx.details.push(chemin);
        return ctx.local ? l : s;
    }

    function objet(b, l, s, ctx, chemin) {
        const out = {};
        const cles = [...Object.keys(s), ...Object.keys(l).filter(k => !(k in s))];
        cles.forEach(k => {
            const v = k === 'updatedAt' ? Math.max(Number(l[k]) || 0, Number(s[k]) || 0) : fusion(b[k], l[k], s[k], ctx, chemin ? chemin + ' › ' + k : k);
            if (v !== undefined) out[k] = v;
        });
        return out;
    }

    function liste(baseL, localL, serverL, ctx, chemin) {
        const B = index(baseL), L = index(localL), S = index(serverL);
        // Ordre : celui du serveur, puis les nouveaux éléments locaux
        const ids = [...S.keys(), ...[...L.keys()].filter(id => !S.has(id))];
        const out = [];
        ids.forEach(id => {
            const v = fusion(B.get(id), L.get(id), S.get(id), ctx, `${chemin} › ${label(L.get(id) || S.get(id)) || id}`);
            if (v) out.push(v);
        });
        return out;
    }

    // Collection principale (projets, ressources) : un conflit par élément, avec le détail des valeurs en cause
    function mergeList(baseL, localL, serverL, conflits, nom) {
        const B = index(baseL), L = index(localL), S = index(serverL);
        const ids = [...S.keys(), ...[...L.keys()].filter(id => !S.has(id))];
        const out = [];
        ids.forEach(id => {
            const b = B.get(id), l = L.get(id), s = S.get(id);
            const ctx = { local: !!l && !!s && (Number(l.updatedAt) || 0) >= (Number(s.updatedAt) || 0), details: [] };
            const v = fusion(b, l, s, ctx, '');
            if (ctx.details.length) {
                conflits.push({ collection: nom, id, libelle: label(l || s), retenu: ctx.local ? 'local' : 'serveur', details: ctx.details });
            }
            if (v) out.push(v);
        });
        return out;
    }

    function merge(base, local, server) {
        base = base || {}; local = local || {}; server = server || {};
        const conflits = [];
        const data = Object.assign({}, server, { currency: server.currency || local.currency });
        COLLECTIONS.forEach(k => { data[k] = mergeList(base[k], local[k], server[k], conflits, k); });
        // Réglages communs (logo des rapports…) : un changement fait sur ce poste l'emporte, sinon ceux du serveur
        // (une base d'avant les réglages vaut « aucun logo »)
        const reglages = s => (s && typeof s === 'object') ? s : { logoId: '' };
        if (local.settings !== undefined && !same(reglages(local.settings), reglages(base.settings))) data.settings = local.settings;
        return { data, conflits, identiqueServeur: same(data, server) };
    }

    const api = { merge, mergeList };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.GeoSync = api;
})(typeof window !== 'undefined' ? window : this);
