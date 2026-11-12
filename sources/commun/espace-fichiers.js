// Fichiers en ligne (« Mon espace », Supabase) pour les applications du site.
// Utilise la session ouverte sur la page d'accueil (localStorage « mev:session ») : pas de nouvelle connexion.
// Les applications l'utilisent ainsi : EspaceFichiers.connecte(), .lister(dossier), .envoyer(dossier, nom, texte), .lire(dossier, nom), .supprimer(dossier, nom).
(function (global) {
  'use strict';
  const SB = 'https://rbawulhabkujhwqysfwl.supabase.co';
  const CLE = 'sb_publishable_TBUdFKEK5qe0HuHnG1GKYg_og0lVqqV';       // clé publique
  const CLEF = 'mev:session';

  const lire = () => { try { return JSON.parse(localStorage.getItem(CLEF)); } catch (e) { return null; } };
  const nomSur = nom => String(nom).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || 'fichier';
  const seg = encodeURIComponent;

  async function jeton() {
    const s = lire(); if (!s) return null;
    if (s.expires_at * 1000 - Date.now() > 60000) return s.access_token;
    const r = await fetch(SB + '/auth/v1/token?grant_type=refresh_token', { method: 'POST', headers: { apikey: CLE, 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh_token: s.refresh_token }) });
    if (!r.ok) return null;
    const j = await r.json();
    try { localStorage.setItem(CLEF, JSON.stringify({ access_token: j.access_token, refresh_token: j.refresh_token, expires_at: j.expires_at, user: j.user })); } catch (e) { /* stockage bloqué */ }
    return j.access_token;
  }
  async function appel(chemin, { methode = 'GET', corps, entetes, texte, blob } = {}) {
    const t = await jeton(); if (!t) throw new Error('Connectez-vous dans « Mon espace » pour utiliser l\'enregistrement en ligne.');
    const h = Object.assign({ apikey: CLE, Authorization: 'Bearer ' + t }, entetes);
    if (corps !== undefined && typeof corps !== 'string' && !(corps instanceof Blob)) { h['Content-Type'] = 'application/json'; corps = JSON.stringify(corps); }
    const r = await fetch(SB + chemin, { method: methode, headers: h, body: corps });
    if (blob && r.ok) return r.blob();
    const rep = await r.text();
    if (!r.ok) { let m = ''; try { const j = JSON.parse(rep); m = j.message || j.error || j.msg || ''; } catch (e) { /* non JSON */ } throw new Error(m || 'erreur ' + r.status); }
    if (texte) return rep;
    try { return rep ? JSON.parse(rep) : null; } catch (e) { return rep; }
  }
  const uid = () => { const s = lire(); if (!s || !s.user) throw new Error('Connectez-vous dans « Mon espace ».'); return s.user.id; };

  global.EspaceFichiers = {
    nomSur, api: appel, uid, jeton,
    connecte: () => { const s = lire(); return !!(s && s.access_token && s.user); },
    lister: async dossier => (await appel('/storage/v1/object/list/fichiers', { methode: 'POST', corps: { prefix: uid() + '/' + dossier, limit: 500, sortBy: { column: 'updated_at', order: 'desc' } } }))
      .filter(o => o.name && o.id).map(o => ({ nom: o.name, taille: (o.metadata && o.metadata.size) || 0, date: o.updated_at || o.created_at })),
    envoyer: (dossier, nom, contenu) => appel('/storage/v1/object/fichiers/' + uid() + '/' + dossier + '/' + seg(nomSur(nom)), { methode: 'POST', corps: contenu, entetes: { 'x-upsert': 'true', 'Content-Type': 'application/json' } }),
    lire: (dossier, nom) => appel('/storage/v1/object/authenticated/fichiers/' + uid() + '/' + dossier + '/' + seg(nom), { texte: true }),
    supprimer: (dossier, nom) => appel('/storage/v1/object/fichiers', { methode: 'DELETE', corps: { prefixes: [uid() + '/' + dossier + '/' + nom] } })
  };
})(window);
