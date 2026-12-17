// « Mon espace » : connexion, fichiers personnels (Supabase) et, pour les formateurs, gestion des groupes et apprenants.
// Inséré dans index.html à la place du repère /*ESPACE*/ (construire-accueil.ps1).
// La session est gardée dans localStorage (clé mev:session) : les applications (iframes du même site) peuvent la lire.
(function () {
  'use strict';
  const SB = 'https://rbawulhabkujhwqysfwl.supabase.co';
  const CLE = 'sb_publishable_TBUdFKEK5qe0HuHnG1GKYg_og0lVqqV';      // clé publique (la clé secrète n'est jamais dans le site)
  const DOMAINE = '@apprenants.example.com';                          // même valeur dans api/comptes.js
  const CLEF = 'mev:session';
  const TAILLE_MAX = 10 * 1024 * 1024;
  const DOSSIERS = [['divers', 'Divers'], ['logo', 'LOGO!'], ['zelio', 'Zelio'], ['automatisme', 'Schémas d\'automatisme'],
    ['electriques', 'Schémas électriques'], ['maquettes', 'Schémas de maquettes'], ['knx', 'KNX'], ['etiquettes', 'Étiquettes de tableau']];

  const racine = document.getElementById('espace-page');
  const etiquette = document.getElementById('espace-nom');
  let session = null, profil = null, onglet = 'fichiers', groupes = [], apprenants = [], groupeCourant = null, voir = null, resultats = null, message = null, mails = {};

  const $ = s => racine.querySelector(s);
  const echap = t => String(t == null ? '' : t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;' }[c]));
  const taille = n => n < 1024 ? n + ' o' : n < 1048576 ? Math.round(n / 1024) + ' Ko' : (n / 1048576).toFixed(1).replace('.', ',') + ' Mo';
  const nomSur = nom => nom.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || 'fichier';
  const seg = s => encodeURIComponent(s);

  // ------------------------------------------------------------------ session
  try { session = JSON.parse(localStorage.getItem(CLEF)); } catch (e) { session = null; }
  function garder(s) {
    session = s;
    try { if (s) localStorage.setItem(CLEF, JSON.stringify(s)); else localStorage.removeItem(CLEF); } catch (e) { /* stockage bloqué */ }
  }
  async function jeton() {
    try { const s = JSON.parse(localStorage.getItem(CLEF)); if (s) session = s; } catch (e) { /* garde la session en mémoire */ }   // une application a pu renouveler le jeton
    if (!session) return null;
    if (session.expires_at * 1000 - Date.now() < 60000) {
      try {
        const r = await brut('/auth/v1/token?grant_type=refresh_token', { methode: 'POST', corps: { refresh_token: session.refresh_token }, sansJeton: true });
        garder({ access_token: r.access_token, refresh_token: r.refresh_token, expires_at: r.expires_at, user: r.user });
      } catch (e) { garder(null); profil = null; return null; }
    }
    return session.access_token;
  }
  async function brut(chemin, { methode = 'GET', corps, entetes, sansJeton, binaire } = {}) {
    const h = Object.assign({ apikey: CLE }, entetes);
    if (!sansJeton) { const j = await jeton(); h.Authorization = 'Bearer ' + (j || CLE); } else h.Authorization = 'Bearer ' + CLE;
    if (corps !== undefined && !(corps instanceof Blob)) { h['Content-Type'] = 'application/json'; corps = JSON.stringify(corps); }
    const r = await fetch(SB + chemin, { method: methode, headers: h, body: corps });
    if (binaire && r.ok) return r.blob();
    const t = await r.text(); let j = null; try { j = t ? JSON.parse(t) : null; } catch (e) { /* vide */ }
    if (!r.ok) throw new Error((j && (j.msg || j.message || j.error_description || j.error || j.erreur)) || ('erreur ' + r.status));
    return j;
  }

  // ------------------------------------------------------------------ connexion
  async function seConnecter(identifiant, mdp) {
    const id = identifiant.trim().toLowerCase();
    const email = id.includes('@') ? id : id + DOMAINE;
    const trop = 'Trop d\'essais de connexion depuis ce réseau (toute la classe passe par la même connexion). Attendez quelques minutes, puis réessayez avec le bon mot de passe.';
    try {
      const r = await brut('/auth/v1/token?grant_type=password', { methode: 'POST', corps: { email, password: mdp }, sansJeton: true });
      garder({ access_token: r.access_token, refresh_token: r.refresh_token, expires_at: r.expires_at, user: r.user });
    } catch (e) {
      if (/rate limit|too many|429/i.test(e.message)) throw new Error(trop);
      if (!/invalid login|credentials/i.test(e.message)) throw e;
      if (!id.includes('@')) throw new Error('Identifiant ou mot de passe incorrect.');
      // adresse e-mail d'un apprenant (enregistrée par son formateur) : le serveur retrouve son compte (api/connexion-apprenant.js)
      let r = null;
      try { const x = await fetch('/api/connexion-apprenant', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: id, motDePasse: mdp }) }); if (x.status === 429) throw new Error(trop); if (x.ok) r = await x.json(); }
      catch (e2) { if (e2.message === trop) throw e2; }
      if (!r || !r.access_token) throw new Error('Identifiant ou mot de passe incorrect.');
      garder({ access_token: r.access_token, refresh_token: r.refresh_token, expires_at: r.expires_at || Math.floor(Date.now() / 1000) + (r.expires_in || 3600), user: r.user });
    }
    await chargerProfil();
  }
  async function chargerProfil() {
    if (!session) { profil = null; return; }
    try {
      let p;
      try { p = await brut('/rest/v1/profils?select=*,groupes(nom,applications,montrer_exemples)&id=eq.' + session.user.id); }
      catch (e) { p = await brut('/rest/v1/profils?select=*,groupes(nom,applications)&id=eq.' + session.user.id); }   // base pas encore à jour
      profil = p && p[0];
      if (!profil) { garder(null); throw new Error('Ce compte n\'est pas encore activé : demandez à votre formateur.'); }
    } catch (e) { profil = null; throw e; }
  }
  function deconnecter() { garder(null); profil = null; voir = null; resultats = null; message = null; onglet = 'fichiers'; dessiner(); }

  // ------------------------------------------------------------------ fichiers
  async function listerFichiers(uid) {
    const lots = await Promise.all(DOSSIERS.map(([d]) => brut('/storage/v1/object/list/fichiers', { methode: 'POST', corps: { prefix: uid + '/' + d, limit: 500, sortBy: { column: 'name', order: 'asc' } } }).catch(() => [])));
    const tout = [];
    lots.forEach((liste, i) => (liste || []).filter(o => o.name && o.id).forEach(o => tout.push({ dossier: DOSSIERS[i][0], nom: o.name, taille: (o.metadata && o.metadata.size) || 0, date: o.updated_at || o.created_at })));
    return tout;
  }
  async function envoyer(uid, dossier, fichier) {
    if (fichier.size > TAILLE_MAX) throw new Error(fichier.name + ' : fichier trop gros (10 Mo maximum).');
    const nom = nomSur(fichier.name);
    await brut('/storage/v1/object/fichiers/' + uid + '/' + dossier + '/' + seg(nom), { methode: 'POST', corps: fichier, entetes: { 'x-upsert': 'true', 'Content-Type': fichier.type || 'application/octet-stream' } });
    return nom;
  }
  async function telecharger(uid, dossier, nom) {
    const blob = await brut('/storage/v1/object/authenticated/fichiers/' + uid + '/' + dossier + '/' + seg(nom), { binaire: true });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nom; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  async function supprimerFichier(uid, dossier, nom) {
    await brut('/storage/v1/object/fichiers', { methode: 'DELETE', corps: { prefixes: [uid + '/' + dossier + '/' + nom] } });
  }

  // « NOM Prénom » (mots en majuscules = nom) ou « Prénom Nom » (aucun mot en majuscules : le 1er mot est le prénom)
  function separerNom(ligne) {
    const mots = ligne.trim().split(/\s+/);
    const majuscules = m => /[A-ZÀ-Ý]/.test(m) && m === m.toUpperCase();
    const nom = mots.filter(majuscules), prenom = mots.filter(m => !majuscules(m));
    if (nom.length && prenom.length) return { prenom: prenom.join(' '), nom: nom.join(' ') };
    return { prenom: mots[0], nom: mots.slice(1).join(' ') };
  }

  // Tri par nom de famille : on ne garde que « prénom + initiale », mais l'identifiant (prenom.nom) contient le nom complet.
  const comparer = (a, b) => String(a).localeCompare(String(b), 'fr', { sensitivity: 'base', numeric: true });
  const cleNom = a => { const i = String(a.identifiant || ''), p = i.indexOf('.'); return p > 0 ? i.slice(p + 1) : String(a.nom_affiche || ''); };
  const parNom = (a, b) => comparer(cleNom(a), cleNom(b)) || comparer(a.nom_affiche, b.nom_affiche);
  // Liste collée « NOM Prénom » ou « Prénom Nom » (adresse e-mail facultative en fin de ligne) : triée par nom de famille, puis prénom.
  function trierLignes(lignes) {
    const cle = l => { const m = l.match(/[^\s,;<>()]+@[^\s,;<>()]+\.[^\s,;<>()]+/), s = separerNom(m ? l.replace(m[0], ' ').replace(/\s+/g, ' ').trim() : l); return [s.nom || '', s.prenom || '']; };
    return lignes.slice().sort((x, y) => { const a = cle(x), b = cle(y); return comparer(a[0], b[0]) || comparer(a[1], b[1]); });
  }

  // ------------------------------------------------------------------ gestion formateur
  async function chargerGestion() {
    groupes = await brut('/rest/v1/groupes?select=*&order=nom');
    apprenants = (await brut('/rest/v1/profils?select=*&role=eq.apprenant&order=nom_affiche')).sort(parNom);      // ordre alphabétique des noms de famille
    mails = {}; try { (await brut('/rest/v1/apprenants_mails?select=apprenant_id,email')).forEach(r => { mails[r.apprenant_id] = r.email; }); } catch (e) { mails = {}; }      // adresses facultatives (table absente : on les ignore)
    if (!groupes.some(g => g.id === groupeCourant)) groupeCourant = groupes[0] ? groupes[0].id : null;
  }
  async function api(action, donnees) {
    const j = await jeton();
    const r = await fetch('/api/comptes', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + j }, body: JSON.stringify(Object.assign({ action }, donnees)) });
    const t = await r.text(); let json = null; try { json = JSON.parse(t); } catch (e) { /* page d'erreur */ }
    if (!r.ok) throw new Error((json && json.erreur) || (r.status === 404 ? 'Fonction de gestion des comptes introuvable (site ouvert hors ligne ?).' : 'erreur ' + r.status));
    return json;
  }

  // ------------------------------------------------------------------ affichage
  function signaler(texte, erreur) { message = texte ? { texte, erreur: !!erreur } : null; const z = $('#espace-msg'); if (z) { z.className = 'espace-msg' + (message ? (erreur ? ' err' : ' ok') : ''); z.textContent = message ? message.texte : ''; } }
  function occupe(oui) { racine.classList.toggle('occupe', oui); }
  async function action(f) { occupe(true); signaler(''); try { await f(); } catch (e) { signaler(e.message, true); } occupe(false); }

  // ------------------------------------------------------------------ accès aux applications (choisi par le formateur pour chaque groupe)
  const APPS = [['knx', 'Maquette KNX'], ['logo', 'Maquette LOGO!'], ['zelio', 'Maquette Zelio'], ['automatisme', 'Schémas d\'automatisme'], ['maquettes', 'Schémas de maquettes'], ['electriques', 'Schémas électriques'], ['etiquettes', 'Étiquettes de tableau'], ['alarmes', 'Alarme incendie'], ['exercices', 'Exercices']];
  // Mur de connexion : sans compte, seule la page « Mon espace » (connexion) est accessible.
  // Un apprenant connecté ne voit que les applications de son groupe ; les formateurs voient tout.
  // (Protection de l'affichage seulement : les fichiers du site restent atteignables par leur adresse directe.)
  let pret = false;                                                   // vrai quand la session a été vérifiée au démarrage
  const demande = location.hash.slice(1);
  const cible = demande && demande !== 'espace' ? demande : 'accueil'; // page demandée à l'arrivée, ouverte après la connexion
  function autorise(id) {
    if (id === 'espace') return true;
    if (!pret || !profil) return false;
    if (!APPS.some(a => a[0] === id) || profil.role !== 'apprenant') return true;
    const l = profil.groupes && profil.groupes.applications;
    return !Array.isArray(l) || l.includes(id);
  }
  // Les applications (même ouvertes seules dans un autre onglet) lisent localStorage « mev:acces » :
  // un apprenant dont le groupe n'a pas coché « exemples et corrigés » ne voit pas les programmes tout faits.
  function publierAcces() {
    try {
      if (!profil) localStorage.removeItem('mev:acces');
      else localStorage.setItem('mev:acces', JSON.stringify(profil.role === 'apprenant'
        ? { role: 'apprenant', exemples: !!(profil.groupes && profil.groupes.montrer_exemples) } : { role: 'formateur', exemples: true }));
    } catch (e) { /* stockage bloqué */ }
  }
  function appliquerAcces() {
    publierAcces();
    [['accueil']].concat(APPS).forEach(([id]) => {
      const ok = autorise(id);
      document.querySelectorAll('nav button[data-aller="' + id + '"]').forEach(b => { b.hidden = !ok; b.style.display = ok ? '' : 'none'; });
      document.querySelectorAll('.carte .bouton[data-aller="' + id + '"]').forEach(b => { const c = b.closest('.carte'); if (c) c.style.display = ok ? '' : 'none'; });
    });
    const actif = document.querySelector('.vue.active');
    if (actif && !autorise(actif.id)) location.hash = profil ? '#accueil' : '#espace';
  }

  // ------------------------------------------------------------------ versions du site (liste dans sources/accueil/nouveautes.js)
  // Les formateurs voient à la connexion les versions qu'ils n'ont pas encore validées (« OK, j'ai vu ») ; la dernière version
  // validée est gardée dans leur compte (user_metadata.version_vue) : elle les suit d'un ordinateur à l'autre.
  const VERSIONS = window.MEV_VERSIONS || [];
  const derniere = VERSIONS[0] ? VERSIONS[0].v : '';
  document.querySelectorAll('.num-version').forEach(e => { e.textContent = derniere; });
  const cmpV = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d; } return 0; };
  function fenetreVersions(liste, valider) {
    const v = document.createElement('div'); v.className = 'nv-voile';
    v.innerHTML = '<div class="nv-boite" role="dialog" aria-modal="true"><h2>' + (valider ? 'Nouveautés depuis votre dernière visite' : 'Versions du site MEV') + '</h2>'
      + liste.map(x => '<h3>Version ' + echap(x.v) + ' <small>· ' + echap(x.date) + (x.auteur ? ' · ' + echap(x.auteur) : '') + '</small></h3><ul>' + (x.changements || []).map(c => '<li>' + echap(c) + '</li>').join('') + '</ul>').join('')
      + '<div class="nv-actions"><button class="e-btn principal" id="nv-ok">' + (valider ? 'OK, j\'ai vu' : 'Fermer') + '</button></div></div>';
    document.body.appendChild(v);
    v.querySelector('#nv-ok').onclick = async () => { v.remove(); if (valider) await valider(); };
    if (!valider) v.onclick = e => { if (e.target === v) v.remove(); };
  }
  let nouveautesVues = false;
  function verifierNouveautes() {
    if (nouveautesVues || !derniere || !profil || profil.role !== 'formateur' || !session) return;
    nouveautesVues = true;
    const vue = (session.user && session.user.user_metadata && session.user.user_metadata.version_vue) || '';
    const liste = vue ? VERSIONS.filter(x => cmpV(x.v, vue) > 0) : VERSIONS.slice(0, 1);   // 1re fois : seulement la dernière version
    if (!liste.length) return;
    fenetreVersions(liste, async () => {
      try { const u = await brut('/auth/v1/user', { methode: 'PUT', corps: { data: { version_vue: derniere } } }); if (u && u.id && session) garder(Object.assign({}, session, { user: u })); }
      catch (e) { nouveautesVues = false; /* pas enregistré : la fenêtre reviendra à la prochaine connexion */ }
    });
  }
  document.addEventListener('click', e => { if (e.target.closest('[data-versions]')) fenetreVersions(VERSIONS); });

  function dessiner() {
    if (etiquette) etiquette.textContent = profil ? profil.nom_affiche : 'Mon espace';
    appliquerAcces();
    if (!profil) return dessinerConnexion();
    const formateur = profil.role === 'formateur';
    racine.innerHTML = `
      <div class="espace-haut"><div><h1>${formateur ? 'Espace formateur' : 'Mon espace'}</h1>
        <p class="intro">${echap(profil.nom_affiche)}${profil.groupes ? ' · groupe ' + echap(profil.groupes.nom) : ''}${formateur && derniere ? ` · <button type="button" class="espace-version" data-versions title="Voir les nouveautés de chaque version">site version ${echap(derniere)}</button>` : ''}</p></div>
        <div class="espace-actions"><button class="e-btn" id="e-mdp">Changer mon mot de passe</button><button class="e-btn" id="e-quitter">Se déconnecter</button></div></div>
      <div id="espace-msg" class="espace-msg"></div>
      ${formateur ? `<div class="espace-onglets"><button data-o="fichiers" aria-current="${onglet === 'fichiers'}">Mes fichiers</button><button data-o="gestion" aria-current="${onglet === 'gestion'}">Groupes et apprenants</button><button data-o="grilles" aria-current="${onglet === 'grilles'}">Grilles d'évaluation</button><button data-o="jeux" aria-current="${onglet === 'jeux'}">Jeux de classe</button></div>` : ''}
      ${!formateur ? `<div class="espace-onglets"><button data-o="fichiers" aria-current="${onglet !== 'fiches' && onglet !== 'depannage'}">Mes fichiers</button><button data-o="fiches" aria-current="${onglet === 'fiches'}">Fiche de mise en service<span class="pastille" id="pastille-fiche" hidden></span></button><button data-o="depannage" aria-current="${onglet === 'depannage'}">Fiche de dépannage</button></div>` : ''}
      <div id="espace-corps"></div>`;
    $('#e-quitter').onclick = deconnecter;
    $('#e-mdp').onclick = changerMdp;
    racine.querySelectorAll('.espace-onglets button').forEach(b => b.onclick = () => { onglet = b.dataset.o; voir = null; dessiner(); });
    if (formateur && onglet === 'grilles') { $('#espace-corps').innerHTML = '<iframe src="applications/grilles.html" title="Grilles d évaluation" style="position:fixed;top:var(--h);left:0;width:100%;height:calc(100% - var(--h));border:0;z-index:5;background:#fff"></iframe>'; }
    else if (formateur && onglet === 'jeux') dessinerJeux();
    else if (formateur && onglet === 'gestion') { if (voir) dessinerFichiers(voir.id, voir.nom, false); else action(async () => { await chargerGestion(); dessinerGestion(); }); }
    else if (!formateur && onglet === 'fiches') { $('#espace-corps').innerHTML = '<iframe src="applications/fiche-mise-en-service.html" title="Fiche de mise en service" scrolling="no" style="width:100%;height:520px;border:1px solid #B8C1C6;border-radius:8px;background:#fff;display:block"></iframe>'; hauteurAuto($('#espace-corps iframe')); }
    else if (!formateur && onglet === 'depannage') { $('#espace-corps').innerHTML = '<iframe src="applications/fiche-depannage.html" title="Fiche de dépannage" allow="fullscreen" scrolling="no" style="width:100%;height:520px;border:1px solid #B8C1C6;border-radius:8px;background:#fff;display:block"></iframe>'; hauteurAuto($('#espace-corps iframe')); }
    else dessinerFichiers(profil.id, null, true);
    // pastille rouge : le formateur a renvoyé une fiche de mise en service avec des points à refaire
    if (!formateur) brut('/rest/v1/fiches_mise_en_service?select=corrections,corrige_le,envoye_le,termine_le&apprenant_id=eq.' + profil.id).then(r => {
      const n = (r || []).filter(x => x.corrige_le && !x.envoye_le && !x.termine_le && Object.values(x.corrections || {}).some(Boolean)).length;
      const p = $('#pastille-fiche'); if (p && n) { p.hidden = false; p.textContent = '!'; p.title = n + ' fiche' + (n > 1 ? 's' : '') + ' à corriger'; }
    }).catch(() => { /* colonnes pas encore créées */ });
    if (message) signaler(message.texte, message.erreur);
    verifierNouveautes();
  }

  // « Envoyer vers une grille d'évaluation » (Schémas de maquettes) : on ouvre l'onglet des grilles de l'espace formateur
  window.addEventListener('storage', e => {
    if (e.key !== 'mev:grille-ouvrir' || !e.newValue || !profil || profil.role !== 'formateur') return;
    location.hash = '#espace';
    if (onglet === 'grilles' && racine.querySelector('iframe')) return;      // déjà ouvert : la page des grilles reçoit l'événement elle-même
    onglet = 'grilles'; voir = null; dessiner();
  });

  // L'onglet des grilles occupe tout l'écran : sa page demande ici de revenir à l'espace formateur
  window.addEventListener('message', e => {
    if (e.origin !== location.origin || !e.data || e.data.mev !== 'espace-onglet' || !profil) return;
    onglet = e.data.onglet === 'gestion' ? 'gestion' : 'fichiers'; voir = null; dessiner();
  });

  // petit œil à droite de chaque mot de passe : afficher / masquer ce qu'on tape
  function yeux() {
    racine.querySelectorAll('input[type="password"]').forEach(i => {
      if (i.parentElement.classList.contains('mdp-oeil')) return;
      const w = document.createElement('span'); w.className = 'mdp-oeil'; i.replaceWith(w); w.appendChild(i);
      const b = document.createElement('button'); b.type = 'button'; b.className = 'oeil'; b.title = 'Afficher le mot de passe'; b.setAttribute('aria-label', 'Afficher le mot de passe'); b.textContent = '👁';
      b.onclick = () => { const voir = i.type === 'password'; i.type = voir ? 'text' : 'password'; b.textContent = voir ? '🙈' : '👁'; b.title = voir ? 'Masquer le mot de passe' : 'Afficher le mot de passe'; b.setAttribute('aria-label', b.title); i.focus(); };
      w.appendChild(b);
    });
  }
  // Fiches dans Mon espace : le cadre prend toute la hauteur de la fiche, c'est la page entière qui défile (pas une petite fenêtre
  // sous l'en-tête). Quand le schéma de dépannage passe en plein écran (classe fdp-plein), le cadre couvre tout l'écran.
  function hauteurAuto(fr) {
    if (!fr) return;
    let ro = null, mo = null;
    const maj = () => {
      const d = fr.contentDocument; if (!d || !d.documentElement) return;
      if (d.documentElement.classList.contains('fdp-plein')) { fr.style.cssText += ';position:fixed;inset:0;width:100%;height:100%;z-index:50;border:0;border-radius:0'; return; }
      fr.style.position = ''; fr.style.inset = ''; fr.style.zIndex = ''; fr.style.width = '100%'; fr.style.border = '1px solid #B8C1C6'; fr.style.borderRadius = '8px';
      fr.style.height = Math.max(420, Math.ceil(d.body.getBoundingClientRect().height) + 4) + 'px';
    };
    fr.addEventListener('load', () => {
      if (ro) ro.disconnect(); if (mo) mo.disconnect();
      const d = fr.contentDocument; if (!d) return;
      ro = new ResizeObserver(maj); ro.observe(d.body);
      mo = new MutationObserver(maj); mo.observe(d.documentElement, { attributes: true, attributeFilter: ['class'] });
      maj();
    });
  }
  function dessinerConnexion() {
    racine.innerHTML = `
      <div class="espace-connexion">
        <h1>Mon espace</h1>
        <p class="intro">Connectez-vous pour retrouver vos fichiers (schémas, programmes…) sur n'importe quel ordinateur. Les apprenants se connectent avec l'identifiant (prenom.nom) donné par leur formateur, ou avec leur adresse e-mail si le formateur l'a enregistrée ; les formateurs avec leur adresse e-mail. Le site est réservé aux comptes : il faut se connecter pour utiliser les applications.</p>
        <form id="e-form">
          <label>Identifiant ou adresse e-mail<input id="e-id" autocomplete="username" autocapitalize="none" spellcheck="false" required placeholder="prenom.nom ou adresse e-mail"></label>
          <label>Mot de passe<input id="e-mdp1" type="password" autocomplete="current-password" required></label>
          <button class="e-btn principal" type="submit">Se connecter</button>
        </form>
        <p class="espace-note"><a href="#espace" id="e-oubli">Mot de passe oublié ?</a> (un lien pour en choisir un nouveau est envoyé par mail)</p>
        <p class="espace-note">Vous êtes formateur et n'avez pas de compte ? <a href="#espace" id="e-inscrire">Créer un compte formateur</a></p>
        <div id="espace-msg" class="espace-msg"></div>
      </div>`;
    $('#e-form').onsubmit = ev => { ev.preventDefault(); action(async () => { await seConnecter($('#e-id').value, $('#e-mdp1').value); dessiner(); location.hash = '#' + cible; }); };
    $('#e-inscrire').onclick = ev => { ev.preventDefault(); dessinerInscription(); };
    $('#e-oubli').onclick = ev => { ev.preventDefault(); dessinerOubli(); };
    yeux();
  }

  // Mot de passe oublié : formateur = adresse e-mail ; apprenant = identifiant (le lien part à l'adresse enregistrée par son formateur).
  // Le site envoie un lien à usage unique (fonction api/mot-de-passe-oublie.js).
  function dessinerOubli() {
    racine.innerHTML = `
      <div class="espace-connexion">
        <h1>Mot de passe oublié</h1>
        <p class="intro">Formateurs : indiquez l'adresse e-mail de votre compte. Apprenants : indiquez votre identifiant (prenom.nom) ou votre adresse e-mail ; le lien part à l'adresse e-mail que votre formateur a enregistrée pour vous. Le lien est valable environ une heure. Sans adresse enregistrée, demandez un nouveau mot de passe à votre formateur.</p>
        <form id="e-form">
          <label>Identifiant ou adresse e-mail<input id="o-mail" autocomplete="username" autocapitalize="none" spellcheck="false" required maxlength="120" placeholder="apprenant : prenom.nom · formateur : adresse e-mail"></label>
          <button class="e-btn principal" type="submit">Envoyer le lien</button>
          <button class="e-btn" type="button" id="o-retour">← Retour à la connexion</button>
        </form>
        <div id="espace-msg" class="espace-msg"></div>
      </div>`;
    $('#o-retour').onclick = dessinerConnexion;
    $('#e-form').onsubmit = ev => {
      ev.preventDefault();
      action(async () => {
        const saisie = $('#o-mail').value.trim();
        const r = await fetch('/api/mot-de-passe-oublie', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ identifiant: saisie }) });
        const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (e) { /* page d'erreur */ }
        if (!r.ok) throw new Error((j && j.erreur) || (r.status === 404 ? 'Fonction introuvable (site ouvert hors ligne ?).' : 'erreur ' + r.status));
        signaler(saisie.includes('@') ? 'Si un compte (formateur, ou apprenant dont le formateur a enregistré cette adresse) existe, un mail vient d\'être envoyé à cette adresse. Regardez aussi les courriers indésirables. Apprenant et rien reçu après quelques minutes ? Essayez avec votre identifiant (prenom.nom), ou demandez un nouveau mot de passe à votre formateur.'
          : 'Si ce compte existe et qu\'une adresse e-mail est enregistrée pour lui, un mail vient d\'y être envoyé (regardez aussi les courriers indésirables). Rien reçu ? Demandez un nouveau mot de passe à votre formateur.');
      });
    };
  }

  // Arrivée par le lien du mail (…/?reinit=jeton) : choix du nouveau mot de passe, puis connexion
  function dessinerReinit(jetonMail) {
    racine.innerHTML = `
      <div class="espace-connexion">
        <h1>Nouveau mot de passe</h1>
        <p class="intro">Choisissez le nouveau mot de passe de votre compte (8 caractères minimum).</p>
        <form id="e-form">
          <label>Nouveau mot de passe<input id="n-mdp1" type="password" autocomplete="new-password" minlength="8" required></label>
          <label>Confirmez-le<input id="n-mdp2" type="password" autocomplete="new-password" minlength="8" required></label>
          <button class="e-btn principal" type="submit">Enregistrer et me connecter</button>
          <button class="e-btn" type="button" id="n-retour">Annuler</button>
        </form>
        <div id="espace-msg" class="espace-msg"></div>
      </div>`;
    $('#n-retour').onclick = dessinerConnexion;
    yeux();
    $('#e-form').onsubmit = ev => {
      ev.preventDefault();
      const a = $('#n-mdp1').value, b = $('#n-mdp2').value;
      if (a !== b) { signaler('Les deux mots de passe ne sont pas identiques.', true); return; }
      action(async () => {
        let r;
        try { r = await brut('/auth/v1/verify', { methode: 'POST', corps: { type: 'recovery', token_hash: jetonMail }, sansJeton: true }); }
        catch (e) { throw new Error('Ce lien n\'est plus valable (il dure environ une heure et ne sert qu\'une fois) : demandez un nouveau mail depuis « Mot de passe oublié ».'); }
        garder({ access_token: r.access_token, refresh_token: r.refresh_token, expires_at: r.expires_at || Math.floor(Date.now() / 1000) + (r.expires_in || 3600), user: r.user });
        await brut('/auth/v1/user', { methode: 'PUT', corps: { password: a } });
        await chargerProfil(); dessiner(); location.hash = '#accueil';
      });
    };
  }

  // Inscription d'un formateur : le code d'invitation est donné par un collègue formateur (variable CODE_FORMATEUR dans Vercel)
  function dessinerInscription() {
    racine.innerHTML = `
      <div class="espace-connexion">
        <h1>Créer un compte formateur</h1>
        <p class="intro">Réservé aux formateurs : demandez le code d'invitation à un collègue. Les apprenants n'ont pas à s'inscrire : leur formateur leur crée un compte.</p>
        <form id="e-form">
          <label>Prénom Nom<input id="i-nom" autocomplete="name" required maxlength="60"></label>
          <label>Adresse e-mail<input id="i-mail" type="email" autocomplete="email" required maxlength="120"></label>
          <label>Mot de passe (8 caractères minimum)<input id="i-mdp" type="password" autocomplete="new-password" minlength="8" required></label>
          <label>Code d'invitation<input id="i-code" autocomplete="off" autocapitalize="none" spellcheck="false" required></label>
          <button class="e-btn principal" type="submit">Créer mon compte</button>
          <button class="e-btn" type="button" id="i-retour">← Retour à la connexion</button>
        </form>
        <div id="espace-msg" class="espace-msg"></div>
      </div>`;
    $('#i-retour').onclick = dessinerConnexion;
    yeux();
    $('#e-form').onsubmit = ev => {
      ev.preventDefault();
      action(async () => {
        const email = $('#i-mail').value.trim(), mdp = $('#i-mdp').value;
        const r = await fetch('/api/comptes', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'inscrireFormateur', code: $('#i-code').value, nom: $('#i-nom').value, email, motDePasse: mdp }) });
        const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (e) { /* page d'erreur */ }
        if (!r.ok) throw new Error((j && j.erreur) || (r.status === 404 ? 'Fonction d\'inscription introuvable (site ouvert hors ligne ?).' : 'erreur ' + r.status));
        await seConnecter(email, mdp); dessiner(); location.hash = '#' + cible;
      });
    };
  }

  function changerMdp() {
    const n = prompt('Nouveau mot de passe (8 caractères minimum) :');
    if (!n) return;
    if (n.length < 8) { signaler('Mot de passe trop court (8 caractères minimum).', true); return; }
    action(async () => { await brut('/auth/v1/user', { methode: 'PUT', corps: { password: n } }); signaler('Mot de passe changé.'); });
  }

  async function dessinerFichiers(uid, titre, modifiable) {
    const zone = $('#espace-corps');
    zone.innerHTML = `<div class="espace-carte">
      ${titre ? `<div class="espace-retour"><button class="e-btn" id="e-retour">← Retour à la liste</button><h2>Fichiers de ${echap(titre)}</h2></div>` : '<h2>Mes fichiers</h2>'}
      ${modifiable ? `<div class="espace-envoi"><label>Dossier <select id="e-dossier">${DOSSIERS.map(([d, n]) => `<option value="${d}">${echap(n)}</option>`).join('')}</select></label>
        <input type="file" id="e-fichier" multiple hidden><button class="e-btn principal" id="e-choisir">⬆ Ajouter des fichiers</button>
        <span class="espace-note">10 Mo maximum par fichier. Un fichier de même nom est remplacé.</span></div>` : ''}
      <div id="e-liste"><p class="espace-note">Chargement…</p></div></div>`;
    if (titre) $('#e-retour').onclick = () => { voir = null; dessiner(); };
    const rafraichir = async () => {
      let liste; try { liste = await listerFichiers(uid); } catch (e) { $('#e-liste').innerHTML = ''; signaler(e.message, true); return; }
      if (!liste.length) { $('#e-liste').innerHTML = '<p class="espace-note">Aucun fichier pour l\'instant.</p>'; return; }
      $('#e-liste').innerHTML = DOSSIERS.map(([d, n]) => {
        const l = liste.filter(f => f.dossier === d); if (!l.length) return '';
        return `<h3>${echap(n)}</h3><table class="espace-table">${l.map((f, i) => `<tr><td>${echap(f.nom)}</td><td>${taille(f.taille)}</td><td>${f.date ? new Date(f.date).toLocaleDateString('fr-FR') : ''}</td>
          <td class="droite"><button class="e-btn" data-t="${d}|${echap(f.nom)}">Télécharger</button>${modifiable ? ` <button class="e-btn danger" data-s="${d}|${echap(f.nom)}">Supprimer</button>` : ''}</td></tr>`).join('')}</table>`;
      }).join('');
      $('#e-liste').querySelectorAll('[data-t]').forEach(b => b.onclick = () => { const [d, nom] = b.dataset.t.split('|'); action(() => telecharger(uid, d, nom)); });
      $('#e-liste').querySelectorAll('[data-s]').forEach(b => b.onclick = () => { const [d, nom] = b.dataset.s.split('|'); if (confirm('Supprimer « ' + nom + ' » ?')) action(async () => { await supprimerFichier(uid, d, nom); await rafraichir(); }); });
    };
    if (modifiable) {
      $('#e-choisir').onclick = () => $('#e-fichier').click();
      $('#e-fichier').onchange = ev => {
        const fichiers = [...ev.target.files]; ev.target.value = ''; if (!fichiers.length) return;
        action(async () => { for (const f of fichiers) await envoyer(uid, $('#e-dossier').value, f); signaler(fichiers.length + ' fichier(s) enregistré(s).'); await rafraichir(); });
      };
    }
    rafraichir();
  }

  // Onglet « Jeux de classe » (formateurs) : QR codes à donner aux équipes, liens vers le jeu et son matériel
  function dessinerJeux() {
    $('#espace-corps').innerHTML = `
      <div style="display:flex;gap:24px;flex-wrap:wrap;align-items:center;border:1px solid var(--ligne);border-radius:12px;padding:18px;background:var(--surface);max-width:860px">
        <img src="jeux/qr-escape-chantier-consigne.svg" alt="QR code de l'escape game Le chantier consigné" width="220" height="220" style="background:#fff;border-radius:8px">
        <div style="flex:1;min-width:260px">
          <h2 style="margin:0 0 6px">Escape game : le chantier consigné</h2>
          <p style="margin:0 0 12px">1 h · EPI, consignation, câbles, grandeurs, pannes. Chaque équipe scanne le QR code avec sa tablette (à l'horizontale).</p>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <a class="e-btn principal" href="jeux/qr-escape-chantier-consigne.html" target="_blank" rel="noopener">Imprimer les QR codes</a>
            <a class="e-btn" href="jeux/escape-chantier-consigne.html#jeu" target="_blank" rel="noopener">Écran de jeu</a>
            <a class="e-btn" href="jeux/escape-chantier-consigne.html" target="_blank" rel="noopener">Matériel et guide formateur</a>
          </div>
        </div>
      </div>`;
  }

  function dessinerGestion() {
    const zone = $('#espace-corps');
    const mesApprenants = apprenants.filter(a => a.groupe_id === groupeCourant);
    const gc = groupes.find(g => g.id === groupeCourant);
    const partage = !!gc && gc.formateur_id !== profil.id;      // classe partagée par un collègue : je note, mais je ne gère ni les comptes ni les réglages
    const autorise2 = a => !gc || !Array.isArray(gc.applications) || gc.applications.includes(a);
    zone.innerHTML = `
      <div class="espace-carte"><h2>Groupes</h2>
        <div class="espace-envoi"><select id="g-liste">${groupes.map(g => `<option value="${g.id}"${g.id === groupeCourant ? ' selected' : ''}>${echap(g.nom)} (${apprenants.filter(a => a.groupe_id === g.id).length})${g.formateur_id !== profil.id ? ' · partagée' : ''}</option>`).join('') || '<option value="">Aucun groupe</option>'}</select>
          <button class="e-btn danger" id="g-suppr"${groupeCourant && !partage ? '' : ' disabled'}>Supprimer ce groupe</button>
          <input id="g-nom" placeholder="Nouveau groupe (ex. CAP1 2026)" maxlength="60"><button class="e-btn" id="g-creer">Créer le groupe</button></div>
        ${groupeCourant && partage ? '<p class="espace-note">Cette classe est partagée avec vous par un collègue : vous voyez ses apprentis et ses grilles d\'évaluation et vous pouvez les noter. Les réglages, les comptes des apprentis et la suppression restent au formateur propriétaire.</p>' : ''}
        ${groupeCourant && !partage ? `<h3>Applications accessibles à ce groupe</h3>
        <p class="espace-note">Les apprenants du groupe, une fois connectés, ne voient que les applications cochées.</p>
        <div class="espace-apps">${APPS.map(([a, n]) => `<label><input type="checkbox" data-app="${a}"${autorise2(a) ? ' checked' : ''}> ${echap(n)}</label>`).join('')}
        </div>
        <p class="espace-note"><label><input type="checkbox" id="g-exemples"${gc && gc.montrer_exemples ? ' checked' : ''}> <b>Afficher les exemples et corrigés</b> (programmes d'exemple LOGO! et Zelio, montages de moteurs tout faits). Décoché : les apprenants doivent le construire eux-mêmes.</label></p>
        <button class="e-btn" id="g-apps">Enregistrer</button>` : ''}</div>
      ${groupeCourant ? `<div class="espace-carte"><h2>Apprenants du groupe</h2>
        ${mesApprenants.length ? `<table class="espace-table"><tr><th>Nom</th><th>Identifiant</th><th>E-mail (facultatif)</th><th></th></tr>${mesApprenants.map(a => `<tr><td>${echap(a.nom_affiche)}</td><td><code>${echap(a.identifiant)}</code></td>
          <td><input data-m="${a.id}" type="email" value="${echap(mails[a.id] || '')}" placeholder="adresse e-mail" autocomplete="off" aria-label="Adresse e-mail de ${echap(a.nom_affiche)}" style="width:100%;min-width:210px;padding:6px 8px;border:1px solid #D6DEE4;border-radius:8px;font:inherit"></td>
          <td class="droite"><button class="e-btn" data-f="${a.id}">Fichiers</button>${partage ? '' : ` <button class="e-btn" data-r="${a.id}">Nouveau mot de passe</button> <button class="e-btn danger" data-x="${a.id}">Supprimer</button>`}</td></tr>`).join('')}</table>
        ${partage ? '' : '<div class="espace-envoi" style="margin-top:12px"><button class="e-btn" id="c-reinit">Nouveaux mots de passe pour toute la classe</button> <button class="e-btn danger" id="c-suppr">Supprimer toute la classe</button></div>'}` : '<p class="espace-note">Aucun apprenant dans ce groupe.</p>'}
        ${partage ? '' : `<h3>Ajouter des apprenants</h3>
        <p class="espace-note">Un apprenant par ligne, vous pouvez coller une liste de classe : <b>NOM Prénom</b> (nom en majuscules) ou <b>Prénom Nom</b>. L'identifiant (prenom.nom) et un mot de passe sont créés automatiquement. Seuls le prénom et l'initiale du nom sont conservés. Vous pouvez ajouter l'adresse e-mail de l'apprenti à la fin de la ligne (facultatif, utile pour lui envoyer ses grilles d'évaluation) ; elle peut aussi être saisie plus tard dans le tableau ci-dessus.</p>
        <textarea id="a-noms" rows="5" placeholder="MARTIN Camille camille.martin@exemple.fr&#10;DE GHELLINCK Malo&#10;Lucas Le Gall lucas@exemple.fr"></textarea>
        <button class="e-btn" id="a-trier" title="Range les lignes de la liste dans l'ordre alphabétique des noms de famille">Trier par nom de famille (A → Z)</button> <button class="e-btn principal" id="a-creer">Créer les comptes</button>`}</div>
      <div class="espace-carte" id="g-collegues" hidden></div>` : '<p class="espace-note">Créez d\'abord un groupe.</p>'}
      <div class="espace-carte"><h2>Ajouter un collègue formateur</h2>
        <p class="espace-note">Il se connectera avec son adresse e-mail et le mot de passe affiché ci-dessous (à lui transmettre ; il pourra le changer). Il aura les mêmes droits que vous, sur ses propres groupes.</p>
        <div class="espace-envoi"><input id="f-nom" placeholder="Prénom Nom" maxlength="60"><input id="f-mail" type="email" placeholder="adresse e-mail" maxlength="120"><button class="e-btn" id="f-creer">Créer le compte</button></div></div>
      ${resultats ? `<div class="espace-carte resultats"><h2>Comptes créés</h2><p class="espace-note"><b>Notez-les maintenant :</b> les mots de passe ne seront plus affichés (vous pourrez en générer de nouveaux).</p>
        <table class="espace-table"><tr><th>Nom</th><th>Identifiant</th><th>Mot de passe</th></tr>${resultats.map(r => `<tr><td>${echap(r.nom_affiche || '')}</td><td><code>${echap(r.identifiant || '')}</code></td><td>${r.erreur ? '<span class="err">' + echap(r.erreur) + '</span>' : '<code>' + echap(r.motDePasse) + '</code>'}</td></tr>`).join('')}</table>
        ${resultats.some(r => r.id && r.motDePasse && !r.erreur) ? '<button class="e-btn principal" id="r-mail" title="Envoie à chaque apprenant son identifiant et son mot de passe, à l\'adresse e-mail enregistrée dans la liste ci-dessus">Envoyer à chacun par mail</button> ' : ''}<button class="e-btn" id="r-copier">Copier</button> <button class="e-btn" id="r-imprimer">Imprimer</button> <button class="e-btn" id="r-fermer">Fermer</button> <span class="espace-note" id="r-etat"></span></div>` : ''}`;

    const ga = $('#g-apps');
    if (ga) ga.onclick = () => {
      const liste = [...zone.querySelectorAll('[data-app]')].filter(c => c.checked).map(c => c.dataset.app);
      action(async () => {
        await brut('/rest/v1/groupes?id=eq.' + groupeCourant, { methode: 'PATCH', corps: { applications: liste, montrer_exemples: $('#g-exemples').checked } }).catch(e => { throw new Error(/applications|montrer_exemples/.test(e.message) ? 'La base n\'est pas à jour : lancez dans Supabase (SQL Editor) les requêtes « alter table public.groupes add column … » à la fin de supabase/schema.sql.' : e.message); });
        await chargerGestion(); signaler('Accès enregistré pour ce groupe.'); dessinerGestion();
      });
    };
    $('#g-liste').onchange =e => { groupeCourant = e.target.value; dessinerGestion(); };
    $('#g-creer').onclick = () => { const nom = $('#g-nom').value.trim(); if (nom) action(async () => { await brut('/rest/v1/groupes', { methode: 'POST', corps: { nom, formateur_id: profil.id } }); await chargerGestion(); groupeCourant = (groupes.find(g => g.nom === nom) || {}).id || groupeCourant; dessinerGestion(); }); };
    $('#g-suppr').onclick = () => {
      const g = groupes.find(x => x.id === groupeCourant); const n = mesApprenants.length;
      if (g && confirm('Supprimer le groupe « ' + g.nom + ' » ?' + (n ? '\nLes ' + n + ' apprenants restent mais ne sont plus dans aucun groupe : supprimez-les d\'abord si besoin.' : ''))) action(async () => { await brut('/rest/v1/groupes?id=eq.' + g.id, { methode: 'DELETE' }); await chargerGestion(); dessinerGestion(); });
    };
    zone.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { const a = apprenants.find(x => x.id === b.dataset.f); voir = { id: a.id, nom: a.nom_affiche }; dessiner(); });
    zone.querySelectorAll('[data-r]').forEach(b => b.onclick = () => { const a = apprenants.find(x => x.id === b.dataset.r); if (confirm('Générer un nouveau mot de passe pour ' + a.nom_affiche + ' ?')) action(async () => { const r = await api('reinit', { id: a.id }); resultats = [{ id: a.id, nom_affiche: a.nom_affiche, identifiant: r.identifiant, motDePasse: r.motDePasse }]; dessinerGestion(); }); });
    zone.querySelectorAll('[data-x]').forEach(b => b.onclick = () => { const a = apprenants.find(x => x.id === b.dataset.x); if (confirm('Supprimer le compte de ' + a.nom_affiche + ' et tous ses fichiers ? Cette action est définitive.')) action(async () => { await api('supprimer', { id: a.id }); await chargerGestion(); dessinerGestion(); }); });
    $('#f-creer').onclick = () => {
      const nom = $('#f-nom').value.trim(), email = $('#f-mail').value.trim(); if (!nom || !email) return;
      action(async () => { resultats = [await api('creerFormateur', { nom, email })]; dessinerGestion(); });
    };
    // adresse e-mail facultative d'un apprenant : enregistrée en quittant la case, effacée si la case est vidée
    zone.querySelectorAll('[data-m]').forEach(i => i.onchange = async () => {
      const v = i.value.trim(), id = i.dataset.m;
      if (v && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) { i.style.borderColor = '#b00020'; signaler('Adresse e-mail invalide.', true); return; }
      try {
        if (v) await brut('/rest/v1/apprenants_mails?on_conflict=apprenant_id', { methode: 'POST', corps: { apprenant_id: id, formateur_id: profil.id, email: v }, entetes: { Prefer: 'resolution=merge-duplicates,return=minimal' } });
        else await brut('/rest/v1/apprenants_mails?apprenant_id=eq.' + id, { methode: 'PATCH', corps: { email: null } });      // garde l'adresse de l'entreprise
        if (v) mails[id] = v; else delete mails[id];
        i.style.borderColor = '#23704A'; setTimeout(() => { i.style.borderColor = '#D6DEE4'; }, 1200);
      } catch (e) { i.style.borderColor = '#b00020'; signaler(/apprenants_mails/.test(e.message) ? 'La base n\'est pas à jour : lancez dans Supabase la dernière partie de supabase/schema.sql.' : e.message, true); }
    });
    // Collègues formateurs sur cette classe : le propriétaire invite par identifiant de compte MEV ; le collègue peut ne plus suivre la classe
    const zc = $('#g-collegues');
    if (zc && groupeCourant) {
      const gid = groupeCourant;
      const dessinerCollegues = liste => {
        if (groupeCourant !== gid || !document.body.contains(zc)) return;
        const autres = liste.filter(c => c.formateur_id !== profil.id);
        zc.hidden = false;
        zc.innerHTML = '<h2>Collègues sur cette classe</h2>' +
          '<p class="espace-note">' + (partage
            ? 'Cette classe vous a été partagée : vous notez les mêmes grilles que le propriétaire, une seule copie pour vous deux.'
            : 'Invitez un collègue formateur avec son identifiant de compte MEV (son adresse e-mail de connexion). Il verra cette classe, ses apprentis et les grilles d\'évaluation attribuées à la classe, et pourra les noter et les modifier : une seule copie, partagée. Vous restez seul à pouvoir supprimer la classe ou une grille.') + '</p>' +
          (autres.length ? '<table class="espace-table">' + autres.map(c => '<tr><td>' + echap(c.nom_affiche) + (c.proprietaire ? ' <b>(propriétaire)</b>' : '') + '</td><td><code>' + echap(c.identifiant) + '</code></td><td class="droite">' + (!partage && !c.proprietaire ? '<button class="e-btn danger" data-ret="' + c.formateur_id + '">Retirer</button>' : '') + '</td></tr>').join('') + '</table>' : '<p class="espace-note">Aucun collègue pour l\'instant.</p>') +
          (partage ? '<div class="espace-envoi" style="margin-top:12px"><button class="e-btn danger" id="g-quitter">Ne plus suivre cette classe</button></div>'
            : '<div class="espace-envoi" style="margin-top:12px"><input id="g-inv" placeholder="Identifiant du collègue" maxlength="120" autocomplete="off"><button class="e-btn principal" id="g-inviter">Inviter</button></div>');
        const recharger = () => brut('/rest/v1/rpc/groupe_collegues', { methode: 'POST', corps: { g: gid } }).then(dessinerCollegues);
        zc.querySelectorAll('[data-ret]').forEach(b => b.onclick = () => { if (confirm('Retirer ce collègue de la classe ? Il ne verra plus ses grilles ni ses évaluations (rien n\'est supprimé).')) action(async () => { await brut('/rest/v1/rpc/groupe_retirer', { methode: 'POST', corps: { g: gid, f: b.dataset.ret } }); await recharger(); signaler('Collègue retiré.'); }); });
        const q = zc.querySelector('#g-quitter');
        if (q) q.onclick = () => { if (confirm('Ne plus suivre cette classe ? Vous ne verrez plus ses grilles ni ses évaluations (le propriétaire peut vous réinviter).')) action(async () => { await brut('/rest/v1/rpc/groupe_retirer', { methode: 'POST', corps: { g: gid, f: profil.id } }); await chargerGestion(); dessinerGestion(); signaler('Vous ne suivez plus cette classe.'); }); };
        const inv = zc.querySelector('#g-inviter');
        if (inv) inv.onclick = () => { const id = zc.querySelector('#g-inv').value.trim(); if (!id) return; action(async () => { const nom = await brut('/rest/v1/rpc/groupe_inviter', { methode: 'POST', corps: { g: gid, ident: id } }); await recharger(); signaler(nom + ' a maintenant accès à cette classe.'); }); };
      };
      brut('/rest/v1/rpc/groupe_collegues', { methode: 'POST', corps: { g: gid } }).then(dessinerCollegues)
        .catch(e => { if (/groupe_collegues|schema cache|function/i.test(e.message)) { zc.hidden = false; zc.innerHTML = '<h2>Collègues sur cette classe</h2><p class="espace-note">La base n\'est pas à jour : lancez dans Supabase (SQL Editor) le fichier supabase/partage-classes.sql.</p>'; } });
    }
    // Toute la classe d'un coup : nouveaux mots de passe (affichés dans le tableau des identifiants, à copier ou imprimer) ou suppression des comptes
    const cr = $('#c-reinit');
    if (cr) cr.onclick = () => {
      if (!mesApprenants.length || !confirm('Générer un nouveau mot de passe pour les ' + mesApprenants.length + ' apprenants du groupe « ' + (gc ? gc.nom : '') + ' » ?\n\nLes anciens mots de passe ne fonctionneront plus. Les nouveaux s\'afficheront dans un tableau à copier ou imprimer.')) return;
      action(async () => {
        const res = [];
        for (const a of mesApprenants) {
          try { const r = await api('reinit', { id: a.id }); res.push({ id: a.id, nom_affiche: a.nom_affiche, identifiant: r.identifiant, motDePasse: r.motDePasse }); }
          catch (e) { res.push({ nom_affiche: a.nom_affiche, erreur: e.message }); }
        }
        resultats = res; dessinerGestion(); zone.querySelector('.resultats') && zone.querySelector('.resultats').scrollIntoView();
      });
    };
    const cs = $('#c-suppr');
    if (cs) cs.onclick = () => {
      if (!mesApprenants.length) return;
      if (!confirm('Supprimer les ' + mesApprenants.length + ' comptes du groupe « ' + (gc ? gc.nom : '') + ' » et tous leurs fichiers ?\n\nCette action est définitive.')) return;
      const nom = prompt('Pour confirmer, tapez le nom du groupe :\n' + (gc ? gc.nom : ''));
      if (nom === null || !gc || nom.trim().toLowerCase() !== gc.nom.trim().toLowerCase()) { if (nom !== null) signaler('Le nom saisi ne correspond pas : rien n\'a été supprimé.', true); return; }
      action(async () => {
        let ok = 0; const echecs = [];
        for (const a of mesApprenants) { try { await api('supprimer', { id: a.id }); ok++; } catch (e) { echecs.push(a.nom_affiche); } }
        await chargerGestion(); dessinerGestion();
        signaler(ok + ' compte' + (ok > 1 ? 's' : '') + ' supprimé' + (ok > 1 ? 's' : '') + (echecs.length ? ' · échec pour : ' + echecs.join(', ') : '') + '.', !!echecs.length);
      });
    };
    const at = $('#a-trier');
    if (at) at.onclick = () => { const l = $('#a-noms').value.split('\n').map(x => x.trim()).filter(Boolean); if (l.length) $('#a-noms').value = trierLignes(l).join('\n'); };
    const ac = $('#a-creer');
    if (ac) ac.onclick = () => {
      const lignes = trierLignes($('#a-noms').value.split('\n').map(l => l.trim()).filter(Boolean)); if (!lignes.length) return;
      action(async () => {
        const res = [];
        for (const l of lignes) {
          const m = l.match(/[^\s,;<>()]+@[^\s,;<>()]+\.[^\s,;<>()]+/), adresse = m ? m[0] : '', ligneNom = m ? l.replace(m[0], ' ').replace(/[,;<>()\t]+/g, ' ').replace(/\s+/g, ' ').trim() : l;
          const { prenom, nom } = separerNom(ligneNom);
          if (!nom) { res.push({ nom_affiche: l, erreur: 'écrire « Prénom Nom »' }); continue; }
          try {
            const r = await api('creer', { prenom, nom, groupe_id: groupeCourant }); res.push(r);
            if (adresse && r.id) await brut('/rest/v1/apprenants_mails?on_conflict=apprenant_id', { methode: 'POST', corps: { apprenant_id: r.id, formateur_id: profil.id, email: adresse }, entetes: { Prefer: 'resolution=merge-duplicates,return=minimal' } }).catch(() => { r.avertissement = 'adresse e-mail non enregistrée'; });
          } catch (e) { res.push({ nom_affiche: l, erreur: e.message }); }
        }
        resultats = res; await chargerGestion(); dessinerGestion(); zone.querySelector('.resultats') && zone.querySelector('.resultats').scrollIntoView();
      });
    };
    if (resultats) {
      const texte = () => resultats.filter(r => !r.erreur).map(r => r.nom_affiche + '\t' + r.identifiant + '\t' + r.motDePasse).join('\n');
      $('#r-copier').onclick = () => { navigator.clipboard.writeText(texte()).then(() => signaler('Copié : collez-le dans un tableur ou un document.')); };
      $('#r-imprimer').onclick = () => {
        const w = window.open('', '_blank'); if (!w) return;
        w.document.write('<title>Comptes</title><style>body{font:15px Arial}table{border-collapse:collapse}td,th{border:1px solid #888;padding:6px 12px;text-align:left}</style><h2>Identifiants de connexion — ' + echap((groupes.find(g => g.id === groupeCourant) || {}).nom || '') + '</h2><table><tr><th>Nom</th><th>Identifiant</th><th>Mot de passe</th></tr>' +
          resultats.filter(r => !r.erreur).map(r => '<tr><td>' + echap(r.nom_affiche) + '</td><td>' + echap(r.identifiant) + '</td><td>' + echap(r.motDePasse) + '</td></tr>').join('') + '</table>');
        w.document.close(); w.print();
      };
      $('#r-fermer').onclick = () => { resultats = null; dessinerGestion(); };
      // Envoi des identifiants : un mail par apprenant (fonction api/envoyer-identifiants.js), à l'adresse enregistrée dans la liste
      const rm = $('#r-mail');
      if (rm) rm.onclick = async () => {
        const liste = resultats.filter(r => r.id && r.motDePasse && !r.erreur), avec = liste.filter(r => mails[r.id]), sans = liste.filter(r => !mails[r.id]);
        if (!avec.length) { signaler('Aucune adresse e-mail enregistrée pour ces apprenants : saisissez-les dans la colonne « E-mail » de la liste ci-dessus, puis réessayez.', true); return; }
        if (!confirm('Envoyer son identifiant et son mot de passe à ' + avec.length + ' apprenant' + (avec.length > 1 ? 's' : '') + ' ?\n\n' + avec.map(r => '• ' + r.nom_affiche + ' : ' + mails[r.id]).join('\n') + (sans.length ? '\n\nSans adresse (rien ne sera envoyé) :\n' + sans.map(r => '• ' + r.nom_affiche).join('\n') : ''))) return;
        rm.disabled = true; const etat = $('#r-etat'); let ok = 0; const echecs = [];
        for (const r of avec) {
          etat.textContent = 'Envoi ' + (ok + echecs.length + 1) + ' / ' + avec.length + ' : ' + r.nom_affiche + '…';
          try {
            const j = await jeton(); if (!j) throw new Error('session expirée : reconnectez-vous');
            let rep, corps = {};
            for (let essai = 0; essai < 3; essai++) {
              rep = await fetch('/api/envoyer-identifiants', { method: 'POST', headers: { Authorization: 'Bearer ' + j, 'Content-Type': 'application/json' }, body: JSON.stringify({ apprenant_id: r.id, mot_de_passe: r.motDePasse }) });
              corps = await rep.json().catch(() => ({}));
              if (rep.status === 429) { await new Promise(res => setTimeout(res, 1500)); continue; }
              break;
            }
            if (!rep.ok) throw new Error(corps.erreur || 'erreur ' + rep.status);
            ok++;
          } catch (e) { echecs.push(r.nom_affiche + ' (' + e.message + ')'); }
          await new Promise(res => setTimeout(res, 700));      // le service d'envoi limite le rythme
        }
        rm.disabled = false; etat.textContent = '';
        signaler(ok + ' mail' + (ok > 1 ? 's' : '') + ' envoyé' + (ok > 1 ? 's' : '') + (echecs.length ? ' · échec : ' + echecs.join(' ; ') : ' ✓') + (sans.length ? ' · sans adresse : ' + sans.map(r => r.nom_affiche).join(', ') : ''), !!echecs.length);
      };
    }
  }

  // ------------------------------------------------------------------ démarrage
  (async () => {
    const jetonMail = new URLSearchParams(location.search).get('reinit');      // lien « mot de passe oublié » reçu par mail
    if (jetonMail) {
      try { history.replaceState(null, '', location.pathname + '#espace'); } catch (e) { /* rien */ }
      garder(null); profil = null; pret = true;
      document.querySelectorAll('.vue').forEach(v => v.classList.toggle('active', v.id === 'espace'));
      return dessinerReinit(jetonMail);
    }
    if (session) { try { await chargerProfil(); } catch (e) { /* session invalide : retour à la connexion */ } }
    pret = true;
    dessiner();
    if (profil && document.querySelector('.vue.active').id === 'espace' && cible !== 'espace') location.hash = '#' + cible;   // retour à la page demandée
  })();
  window.Espace = { session: () => session, profil: () => profil, autorise };
})();
