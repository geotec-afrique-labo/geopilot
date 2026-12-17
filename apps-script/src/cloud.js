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
 *
 * Deux façons de joindre le serveur :
 *   - page servie par Apps Script : google.script.run ;
 *   - application de terrain (page installable hors ligne, window.GEOPILOT_SERVEUR = adresse /exec) : requêtes POST
 *     vers doPost. L'identité et le jeton restent alors sur l'appareil, pour rouvrir l'application sans réseau.
 */
(function () {
    'use strict';
    const GAS = !!(window.google && google.script && google.script.run);
    const DISTANT = GAS ? '' : String(window.GEOPILOT_SERVEUR || '');
    if (!(GAS || DISTANT) || !window.GeoSync) return;

    const META_KEY = 'geopilot_cloud_meta';
    const TOKEN_KEY = 'geopilot_token';
    const IDENT_KEY = 'geopilot_identite'; // application de terrain : { token, id, nom, role }
    const session = window.GEOPILOT_SESSION || { token: null, nom: '', role: '' };
    if (DISTANT && !session.token) { try { Object.assign(session, JSON.parse(localStorage.getItem(IDENT_KEY) || 'null') || {}); } catch (e) { /* rien */ } }
    window.GEOPILOT_SESSION = session; // lu par l'application : nom pour l'historique, rôle pour les droits
    const memoriser = () => {
        try {
            if (DISTANT) localStorage.setItem(IDENT_KEY, JSON.stringify({ token: session.token, id: session.id, nom: session.nom, role: session.role, parametres: session.parametres || {} }));
            else sessionStorage.setItem(TOKEN_KEY, session.token);
        } catch (e) { /* rien */ }
    };
    const HORS_RESEAU = 'HORS_RESEAU';
    const rawCall = DISTANT ? async (fn, ...args) => {
        let rep;
        try {
            rep = await fetch(DISTANT, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ fn, args }), redirect: 'follow', credentials: 'omit', cache: 'no-store' });
        } catch (e) { throw new Error(HORS_RESEAU); }
        if (!rep.ok) throw new Error('Serveur indisponible (erreur ' + rep.status + ')');
        let o;
        try { o = await rep.json(); } catch (e) { throw new Error("Réponse du serveur illisible : vérifiez l'adresse du serveur et son déploiement"); }
        if (!o.ok) throw new Error(o.err);
        return o.r;
    } : (fn, ...args) => new Promise((ok, ko) => google.script.run.withSuccessHandler(ok).withFailureHandler(ko)[fn](...args));
    const estSession = e => /SESSION_EXPIREE/.test((e && e.message) || String(e));
    // Toute demande au serveur porte le jeton de session ; session expirée → nouveau code demandé, puis nouvel essai
    async function call(fn, ...args) {
        try { return await rawCall(fn, session.token, ...args); } catch (e) {
            if (!estSession(e)) throw e;
            await reconnexion(false);
            return rawCall(fn, session.token, ...args);
        }
    }
    // Appels réservés de l'application (paramètres de l'installation) : même jeton, même reconnexion
    window.GeoServeur = { appeler: (fn, ...args) => call(fn, ...args) };
    if (typeof appliquerDroits === 'function') appliquerDroits();
    const clone = x => JSON.parse(JSON.stringify(x));
    const st = { ready: false, rev: null, base: null, pending: false, saving: false, again: false, timer: null, retry: null, poll: null, stopped: false };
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

    // ---------- connexion : session expirée et déconnexion ----------
    let attente = null; // une seule fenêtre de connexion à la fois
    function reconnexion(apresDeconnexion) {
        if (attente) return attente;
        attente = new Promise(resolve => {
            const voile = document.createElement('div');
            voile.style.cssText = 'position:fixed;inset:0;z-index:100;background:rgba(15,23,42,.55);display:grid;place-items:center;padding:16px;font:15px/1.5 system-ui,sans-serif';
            voile.innerHTML = `<form style="width:100%;max-width:340px;background:#fff;color:#1e293b;border-radius:14px;padding:24px;box-shadow:0 10px 30px rgba(0,0,0,.25)" autocomplete="off">
                <div style="font-weight:700;font-size:18px;color:#1e4b7a">${apresDeconnexion ? 'Déconnecté' : 'Session expirée'}</div>
                <p style="margin:4px 0 14px;color:#64748b;font-size:13px">${apresDeconnexion ? 'Saisissez un identifiant et un code pour rouvrir GéoPilot.' : 'Vos modifications sont gardées sur ce poste. Saisissez à nouveau votre code pour continuer.'}</p>
                <label style="display:block;font-size:13px;font-weight:600;margin-bottom:4px">Identifiant</label>
                <input name="ident" required style="width:100%;box-sizing:border-box;padding:10px;border:1px solid #cbd5e1;border-radius:8px;font:inherit">
                <label style="display:block;font-size:13px;font-weight:600;margin:12px 0 4px">Code d'accès</label>
                <input name="code" type="password" required inputmode="numeric" style="width:100%;box-sizing:border-box;padding:10px;border:1px solid #cbd5e1;border-radius:8px;font:inherit">
                <button style="width:100%;margin-top:18px;padding:11px;border:0;border-radius:8px;background:#1e4b7a;color:#fff;font:600 15px system-ui,sans-serif;cursor:pointer">Se connecter</button>
                <div data-err role="alert" style="display:none;margin-top:12px;padding:8px 10px;border-radius:8px;background:#fff1f2;color:#be123c;font-size:13px"></div>
            </form>`;
            const form = voile.querySelector('form'), errBox = voile.querySelector('[data-err]'), btn = voile.querySelector('button');
            if (!apresDeconnexion && session.id) form.ident.value = session.id;
            form.addEventListener('submit', ev => {
                ev.preventDefault();
                btn.disabled = true; errBox.style.display = 'none';
                rawCall('connexion', form.ident.value, form.code.value, false).then(r => {
                    Object.assign(session, { token: r.token, id: r.id, nom: r.nom, role: r.role, parametres: r.parametres || {} });
                    memoriser();
                    if (typeof appliquerParametres === 'function') appliquerParametres();
                    etiquette();
                    if (typeof appliquerDroits === 'function') { appliquerDroits(); rerender(); }
                    voile.remove(); attente = null; resolve();
                }).catch(e => {
                    btn.disabled = false;
                    const m = (e && e.message) || String(e);
                    errBox.textContent = m === HORS_RESEAU ? 'Pas de réseau : la connexion demande Internet. Réessayez quand le réseau revient.' : m;
                    errBox.style.display = 'block';
                    form.code.select();
                });
            });
            document.body.appendChild(voile);
            (form.ident.value ? form.code : form.ident).focus();
        });
        return attente;
    }
    // Connexion demandée dans la page (déconnexion, ou page ouverte sans session) : la synchronisation repart de zéro
    async function connecterPuisDemarrer() {
        await reconnexion(true);
        Object.assign(st, { ready: false, rev: null, base: null, pending: false, saving: false, again: false, stopped: false });
        status('Connexion à la base partagée…', 'info', true);
        start();
    }
    async function deconnecter() {
        if ((st.pending || st.saving) && !confirm('Des modifications ne sont pas encore enregistrées sur le serveur et seront perdues. Se déconnecter quand même ?')) return;
        st.stopped = true;
        clearTimeout(st.timer); clearTimeout(st.retry); clearInterval(st.poll);
        rawCall('deconnexion', session.token).catch(() => {});
        // Aucune donnée ne reste dans ce navigateur après la déconnexion
        try { localStorage.removeItem(STORAGE_KEY); localStorage.removeItem(META_KEY); localStorage.removeItem(IDENT_KEY); sessionStorage.removeItem(TOKEN_KEY); } catch (e) { /* rien */ }
        session.token = null;
        appData = normalizeData({ currency: appData.currency, projects: [], resources: [] });
        try { rerender(); } catch (e) { /* rien */ }
        connecterPuisDemarrer();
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
        if (typeof histReset === 'function') histReset(); // données reçues : ni contrôle ni historique à refaire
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
        if (st.stopped || !st.ready || !st.pending) return;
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
                    showToast(`Modifié en même temps par un collègue : ${m.conflits.map(c => `${c.libelle || c.id} (${(c.details || []).slice(0, 3).join(' ; ')})`).join(', ')}. Pour ces valeurs, la version la plus récente est conservée ; tout le reste est fusionné.`, 'error');
                } else showToast('Modifications d\'un collègue fusionnées avec les vôtres');
                st.pending = !m.identiqueServeur;
                st.again = st.again || st.pending;
            } else {
                st.rev = r.rev;
                st.base = envoi;
                status(st.pending ? 'Enregistrement…' : 'Enregistré sur le serveur', 'ok', st.pending);
            }
        } catch (e) {
            if (/DROITS:/.test((e && e.message) || String(e))) {
                // Refus du serveur : la modification sort des droits du rôle ; on revient à la base du serveur
                // Les saisies refusées restent récupérables : copie gardée sur l'appareil et téléchargeable (format sauvegarde)
                const copie = JSON.stringify(envoi);
                try { localStorage.setItem('geopilot_saisies_refusees', copie); } catch (err) { /* stockage plein */ }
                showToast(String(e.message || e).replace(/^.*DROITS:\s*/, '') + ' Modifications non enregistrées sur le serveur.', 'error', {
                    label: 'Télécharger mes saisies',
                    fn: () => downloadFile(copie, `geopilot_saisies_refusees_${todayISO()}.json`, 'application/json')
                });
                try { const r = await call('loadDb'); const server = adoptServer(r.rev, r.json); if (server) apply(server); } catch (err) { /* nouvel essai au prochain passage */ }
                st.pending = false;
                status('Modification refusée par le serveur', 'err');
                return;
            }
            st.pending = true;
            status(DISTANT ? 'Hors réseau : modifications gardées sur cet appareil' : 'Hors connexion : modifications gardées sur ce poste', 'err', true);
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
        if (st.stopped || !st.ready || st.pending || st.saving) return;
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
            // Photos d'échantillons : rangées dans le Drive, partagées avec les collègues
            // Pièces jointes PDF (identifiants « pdf_… ») : même mécanisme, rangées dans le dossier des documents
            if (typeof PhotoStore !== 'undefined' && !PhotoStore.hasRemote()) {
                const pdf = id => /^pdf_/.test(id);
                const nomPdf = id => {
                    for (const p of appData.projects) { const d = p.documents.find(x => x.fichier === id); if (d) return p.code + ' ' + (d.filename || d.title); }
                    return 'document.pdf';
                };
                PhotoStore.setRemote({
                    put: (id, v) => pdf(id) ? call('saveFichier', id, v, nomPdf(id)) : call('savePhoto', id, v),
                    get: id => call(pdf(id) ? 'getFichier' : 'getPhoto', id),
                    remove: id => call(pdf(id) ? 'deleteFichier' : 'deletePhoto', id)
                });
                if (typeof currentView !== 'undefined' && currentView === 'project-detail') renderProjectDetail();
            }
            if (st.pending) push(); else status('Base partagée chargée', 'ok');
            clearInterval(st.poll);
            st.poll = setInterval(refresh, 45000);
            if (!st.ecoute) { st.ecoute = true; document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); }); }
        } catch (e) {
            console.error('GéoPilot : base partagée inaccessible', e);
            status(DISTANT ? 'Hors réseau : travail sur la copie de cet appareil' : 'Serveur inaccessible : travail sur la copie de ce poste', 'err', true);
            if (!st.stopped) st.retry = setTimeout(start, 20000); // nouvel essai
        }
    }

    // ---------- bouton de déconnexion ----------
    const sortie = document.createElement('button');
    sortie.type = 'button';
    sortie.id = 'cloud-logout';
    sortie.title = 'Se déconnecter';
    sortie.style.cssText = 'position:fixed;right:12px;bottom:12px;z-index:61;display:flex;align-items:center;gap:6px;font:600 11px/1 system-ui,sans-serif;padding:7px 10px;border-radius:999px;border:1px solid #cbd5e1;background:#fff;color:#1e4b7a;box-shadow:0 1px 4px rgba(0,0,0,.15);cursor:pointer';
    sortie.innerHTML = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/></svg><span></span>';
    sortie.addEventListener('click', deconnecter);
    badge.style.bottom = '48px';
    function etiquette() { sortie.querySelector('span').textContent = session.nom ? session.nom + ' · Déconnexion' : 'Déconnexion'; }

    window.addEventListener('DOMContentLoaded', () => {
        booting = false; // ce gestionnaire passe après celui de l'application
        etiquette();
        document.body.appendChild(badge);
        document.body.appendChild(sortie);
        if (!session.token) { connecterPuisDemarrer(); return; } // ouverte sans passer par la page de connexion
        status('Connexion à la base partagée…', 'info', true);
        start();
    });
    // Retour du réseau : envoi immédiat (sinon au prochain essai programmé)
    window.addEventListener('online', () => {
        if (st.stopped || !session.token) return;
        if (st.ready) { if (st.pending) push(); else refresh(); }
        else { clearTimeout(st.retry); start(); }
        if (typeof PhotoStore !== 'undefined') PhotoStore.flush();
    });
    window.addEventListener('beforeunload', e => { if (st.pending || st.saving) { e.preventDefault(); e.returnValue = ''; } });
})();
