/*
 * GéoSync — fusion à trois voies de la base GéoPilot (version Apps Script).
 *
 * base   : dernière version commune (celle reçue du serveur lors de la dernière synchronisation)
 * local  : la base telle que modifiée sur ce poste
 * server : la base enregistrée entre-temps par un collègue
 *
 * La fusion se fait élément par élément (projets, ressources) d'après leur identifiant :
 *   - modifié seulement ici          → version locale (y compris suppression)
 *   - modifié seulement par le collègue → version du serveur (y compris suppression)
 *   - modifié des deux côtés          → la version la plus récente (updatedAt), signalée en conflit
 */
(function (root) {
    'use strict';

    const COLLECTIONS = ['projects', 'resources'];
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    const index = list => {
        const m = new Map();
        (Array.isArray(list) ? list : []).forEach(x => { if (x && typeof x.id === 'string') m.set(x.id, x); });
        return m;
    };
    const label = x => (x && (x.code || x.name || x.title)) || '';

    function mergeList(baseL, localL, serverL, conflits, nom) {
        const B = index(baseL), L = index(localL), S = index(serverL);
        // Ordre : celui du serveur, puis les nouveaux éléments locaux
        const ids = [...S.keys(), ...[...L.keys()].filter(id => !S.has(id))];
        [...B.keys()].forEach(id => { if (!ids.includes(id)) ids.push(id); });
        const out = [];
        ids.forEach(id => {
            const b = B.get(id), l = L.get(id), s = S.get(id);
            const lChange = !same(l, b), sChange = !same(s, b);
            let v;
            if (!lChange) v = s;
            else if (!sChange) v = l;
            else if (same(l, s)) v = l;
            else {
                // Modifié des deux côtés : on garde l'élément s'il existe encore d'un côté, sinon le plus récent
                if (!l) v = s;
                else if (!s) v = l;
                else v = (Number(l.updatedAt) || 0) >= (Number(s.updatedAt) || 0) ? l : s;
                conflits.push({ collection: nom, id, libelle: label(l || s), retenu: v === l ? 'local' : 'serveur' });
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
