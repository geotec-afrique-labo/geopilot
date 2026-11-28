/*
 * GéoPilot — synchronisation avec la base partagée (version Apps Script uniquement).
 *
 * Remplace l'enregistrement dans le navigateur par un enregistrement sur le serveur :
 *   - au démarrage, la base partagée est chargée ;
 *   - chaque modification est envoyée au serveur (regroupées sur 0,8 s) ;
 *   - si un collègue a enregistré entre-temps, les deux versions sont fusionnées projet par projet (GeoSync) ;
 *   - sans connexion, les modifications restent sur ce poste et repartent dès que le serveur répond ;
 *   - toutes les 45 s (et au retour sur l'onglet), les modifications des collègues sont récupérées.
 * Le navigateur garde une copie de travail (clé STORAGE_KEY) et la dernière version commune (META_KEY).
 */
(function () {
    'use strict';
    if (!(window.google && google.script && google.script.run) || !window.GeoSync) return;

    const META_KEY = 'geopilot_cloud_meta';
    const call = (fn, ...args) => new Promise((ok, ko) => google.script.run.withSuccessHandler(ok).withFailureHandler(ko)[fn](...args));
    const clone = x => JSON.parse(JSON.stringify(x));
    const st = { ready: false, rev: null, base: null, pending: false, saving: false, again: false, timer: null, retry: null };
    const localSave = saveDatabase; // écriture dans le navigateur, fournie par l'application

    // ---------- indicateur d'état ----------
    const badge = document.createElement('div');
    badge.id = 'cloud-status';
    badge.setAttribute('role', 'status');
    badge.style.cssText = 'position:fixed;right:12px;bottom:12px;z-index:60;font:500 11px/1.2 system-ui,sans-serif;padding:6px 10px;border-radius:999px;box-shadow:0 1px 4px rgba(0,0,0,.15);background:#fff;color:#475569;border:1px solid #e2e8f0;pointer-events:none;transition:opacity .4s';
    const COULEURS = { info: ['#fff', '#475569', '#e2e8f0'], ok: ['#ecfdf5', '#047857', '#a7f3d0'], err: ['#fff1f2', '#be123c', '#fecdd3'] };
    let hideTimer = null;
    function status(txt, kind = 'info', persist = false) {
        const [bg, fg, bd] = COULEURS[kind];
        Object.assign(badge.style, { background: bg, color: fg, borderColor: bd, opacity: '1' });
        badge.textContent = txt;
        clearTimeout(hideTimer);
        if (!persist) hideTimer = setTimeout(() => { badge.style.opacity = '0'; }, 2500);
    }

    // ---------- mémoire locale de la synchronisation ----------
    function saveMeta() {
        try { localStorage.setItem(META_KEY, JSON.stringify({ rev: st.rev, base: st.base, pending: st.pending })); } catch (e) { /* stockage indisponible */ }
    }
    function readMeta() {
        try { return JSON.parse(localStorage.getItem(META_KEY) || 'null'); } catch (e) { return null; }
    }
    function readLocal() {
        try { const s = localStorage.getItem(STORAGE_KEY); return s ? JSON.parse(s) : null; } catch (e) { return null; }
    }

    // ---------- application d'une base reçue ----------
    function rerender() {
        renderAllViews();
        if (currentView === 'project-detail') { if (currentProject()) renderProjectDetail(); else navigate('projects'); }
        icons();
    }
    function apply(data) {
        appData = normalizeData(clone(data));
        localSave();
        rerender();
    }
    function adoptServer(rev, json) {
        const server = json ? normalizeData(JSON.parse(json)) : null;
        st.rev = rev;
        st.base = server ? clone(server) : null;
        return server;
    }

    // ---------- envoi ----------
    function schedule(delay = 800) {
        clearTimeout(st.timer);
        st.timer = setTimeout(push, delay);
    }
    let booting = true; // écritures faites par l'application pendant son initialisation : pas une modification
    saveDatabase = function () {
        localSave();
        if (booting) return;
        st.pending = true;
        saveMeta();
        if (!st.ready) return;
        status('Enregistrement…', 'info', true);
        schedule();
    };

    async function push() {
        if (!st.ready || !st.pending) return;
        if (st.saving) { st.again = true; return; }
        st.saving = true;
        clearTimeout(st.retry);
        const envoi = clone(appData);
        st.pending = false;
        try {
            const r = await call('saveDb', JSON.stringify(envoi), st.rev);
            if (r.conflict) {
                const local = clone(appData);
                const base = st.base; // version commune, à lire avant de prendre celle du serveur
                const server = adoptServer(r.rev, r.json);
                const m = GeoSync.merge(base, local, server || { currency: local.currency, projects: [], resources: [] });
                apply(m.data);
                if (m.conflits.length) {
                    showToast(`Modifié en même temps par un collègue : ${m.conflits.map(c => c.libelle || c.id).join(', ')}. Version la plus récente conservée.`, 'error');
                } else showToast('Modifications d\'un collègue fusionnées avec les vôtres');
                st.pending = !m.identiqueServeur;
                st.again = st.again || st.pending;
            } else {
                st.rev = r.rev;
                st.base = envoi;
                status(st.pending ? 'Enregistrement…' : 'Enregistré sur le serveur', 'ok', st.pending);
            }
        } catch (e) {
            st.pending = true;
            status('Hors connexion : modifications gardées sur ce poste', 'err', true);
            console.error('GéoPilot : échec de l\'enregistrement', e);
            st.retry = setTimeout(push, 15000);
        } finally {
            st.saving = false;
            saveMeta();
            if (st.again) { st.again = false; if (st.pending) schedule(50); }
        }
    }

    // ---------- réception des modifications des collègues ----------
    async function refresh() {
        if (!st.ready || st.pending || st.saving) return;
        try {
            const rev = await call('getRev');
            if (rev === st.rev || st.pending || st.saving) return;
            const r = await call('loadDb');
            if (st.pending || st.saving) return;
            const server = adoptServer(r.rev, r.json);
            if (server) { apply(server); status('Données mises à jour par un collègue', 'ok'); }
            saveMeta();
        } catch (e) { /* nouvel essai au prochain passage */ }
    }

    // ---------- démarrage ----------
    // Reprise de l'état de la session précédente (modifications non envoyées et version commune)
    const meta0 = readMeta();
    if (meta0) { st.rev = meta0.rev; st.base = meta0.base; st.pending = !!meta0.pending; }

    async function start() {
        try {
            const r = await call('loadDb');
            const local = st.pending ? readLocal() : null;
            const base = st.base;
            const server = adoptServer(r.rev, r.json);
            if (!server) {
                // Première ouverture : la base de ce poste devient la base partagée
                st.pending = true;
                showToast('Base partagée créée sur le serveur à partir des données de ce poste');
            } else if (local) {
                // Modifications faites hors connexion : fusion avec la base du serveur
                const m = GeoSync.merge(base, normalizeData(local), server);
                apply(m.data);
                st.pending = !m.identiqueServeur;
                if (st.pending) showToast('Modifications faites hors connexion reprises et fusionnées');
            } else {
                apply(server);
            }
            st.ready = true;
            saveMeta();
            if (st.pending) push(); else status('Base partagée chargée', 'ok');
            setInterval(refresh, 45000);
            document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
        } catch (e) {
            console.error('GéoPilot : base partagée inaccessible', e);
            status('Serveur inaccessible : travail sur la copie de ce poste', 'err', true);
            setTimeout(start, 20000); // nouvel essai
        }
    }

    window.addEventListener('DOMContentLoaded', () => {
        booting = false; // ce gestionnaire passe après celui de l'application
        document.body.appendChild(badge);
        status('Connexion à la base partagée…', 'info', true);
        start();
    });
    window.addEventListener('beforeunload', e => { if (st.pending || st.saving) { e.preventDefault(); e.returnValue = ''; } });
})();
