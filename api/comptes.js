// Gestion des comptes apprenants (fonction Vercel). Réservée aux formateurs.
// Seule cette fonction utilise la clé secrète SUPABASE_SERVICE_ROLE_KEY (variable d'environnement Vercel) :
// elle ne figure jamais dans le site ni dans le dépôt.
const crypto = require('crypto');

const SB = process.env.SUPABASE_URL || 'https://rbawulhabkujhwqysfwl.supabase.co';
const CLE = process.env.SUPABASE_SERVICE_ROLE_KEY;
const DOMAINE = '@apprenants.example.com';           // même valeur dans sources/accueil/espace.js (identifiant -> adresse interne)
const DOSSIERS = ['divers', 'logo', 'zelio', 'automatisme', 'electriques', 'maquettes', 'knx', 'etiquettes'];
const ALPHABET = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';   // sans 0/O, 1/l/I

class Refus extends Error { constructor(msg, code) { super(msg); this.code = code || 400; } }

async function sb(chemin, { methode = 'GET', corps, jeton, entetes } = {}) {
  // Les nouvelles clés secrètes (sb_secret_…) ne sont pas des jetons JWT : elles ne se passent que dans « apikey ».
  const auth = jeton ? { Authorization: 'Bearer ' + jeton } : (CLE.startsWith('sb_') ? {} : { Authorization: 'Bearer ' + CLE });
  const r = await fetch(SB + chemin, {
    method: methode,
    headers: Object.assign({ apikey: CLE, 'Content-Type': 'application/json' }, auth, entetes),
    body: corps === undefined ? undefined : JSON.stringify(corps)
  });
  const texte = await r.text();
  let json = null; try { json = texte ? JSON.parse(texte) : null; } catch (e) { /* réponse vide ou non JSON */ }
  if (!r.ok) throw new Refus((json && (json.msg || json.message || json.error_description || json.error)) || ('erreur ' + r.status), 502);
  return json;
}

const slug = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const motDePasse = () => Array.from({ length: 8 }, () => ALPHABET[crypto.randomInt(ALPHABET.length)]).join('');
const majuscule = t => t.charAt(0).toUpperCase() + t.slice(1);

async function formateur(req) {
  const jeton = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!jeton) throw new Refus('connexion requise', 401);
  let u; try { u = await sb('/auth/v1/user', { jeton }); } catch (e) { throw new Refus('session expirée : reconnectez-vous', 401); }
  const p = await sb('/rest/v1/profils?select=role&id=eq.' + u.id);
  if (!p || !p[0] || p[0].role !== 'formateur') throw new Refus('réservé aux formateurs', 403);
  return u.id;
}

async function groupeDuFormateur(fid, groupeId) {
  if (!/^[0-9a-f-]{36}$/.test(groupeId || '')) throw new Refus('groupe inconnu');
  const g = await sb('/rest/v1/groupes?select=id&id=eq.' + groupeId + '&formateur_id=eq.' + fid);
  if (!g || !g[0]) throw new Refus('ce groupe n\'est pas à vous', 403);
}

async function apprenantDuFormateur(fid, id) {
  if (!/^[0-9a-f-]{36}$/.test(id || '')) throw new Refus('compte inconnu');
  const groupes = await sb('/rest/v1/groupes?select=id&formateur_id=eq.' + fid);
  const ids = groupes.map(g => g.id);
  if (!ids.length) throw new Refus('compte introuvable', 404);
  const p = await sb('/rest/v1/profils?select=id,identifiant&role=eq.apprenant&id=eq.' + id + '&groupe_id=in.(' + ids.join(',') + ')');
  if (!p || !p[0]) throw new Refus('ce compte n\'est pas dans vos groupes', 403);
  return p[0];
}

async function creer(fid, { prenom, nom, groupe_id }) {
  prenom = String(prenom || '').trim(); nom = String(nom || '').trim();
  if (!prenom || !nom) throw new Refus('prénom et nom obligatoires');
  await groupeDuFormateur(fid, groupe_id);
  const base = (slug(prenom) + '.' + slug(nom)).slice(0, 40);
  if (base.length < 3) throw new Refus('nom invalide');
  const pris = await sb('/rest/v1/profils?select=identifiant&identifiant=like.' + encodeURIComponent(base + '*'));
  const utilises = new Set(pris.map(p => p.identifiant));
  let identifiant = base, n = 1; while (utilises.has(identifiant)) identifiant = base + (++n);
  const mdp = motDePasse();
  const u = await sb('/auth/v1/admin/users', { methode: 'POST', corps: { email: identifiant + DOMAINE, password: mdp, email_confirm: true } });
  const affiche = majuscule(prenom) + ' ' + nom.charAt(0).toUpperCase() + '.';       // minimum de données : prénom + initiale
  try {
    await sb('/rest/v1/profils', { methode: 'POST', corps: { id: u.id, identifiant, nom_affiche: affiche, role: 'apprenant', groupe_id } });
  } catch (e) {
    await sb('/auth/v1/admin/users/' + u.id, { methode: 'DELETE' }).catch(() => {});
    throw e;
  }
  return { id: u.id, identifiant, nom_affiche: affiche, motDePasse: mdp };
}

async function viderFichiers(id) {
  for (const d of DOSSIERS) {
    const liste = await sb('/storage/v1/object/list/fichiers', { methode: 'POST', corps: { prefix: id + '/' + d, limit: 1000 } }).catch(() => []);
    const chemins = (liste || []).filter(o => o.name).map(o => id + '/' + d + '/' + o.name);
    if (chemins.length) await sb('/storage/v1/object/fichiers', { methode: 'DELETE', corps: { prefixes: chemins } }).catch(() => {});
  }
}

// Inscription d'un formateur : seul le code d'invitation (variable Vercel CODE_FORMATEUR, choisie par vous) ouvre l'accès.
async function inscrireFormateur({ code, nom, email, motDePasse: mdp }) {
  const attendu = process.env.CODE_FORMATEUR;
  if (!attendu) throw new Refus('L\'inscription des formateurs est fermée (aucun code d\'invitation défini).', 403);
  const empreinte = t => crypto.createHash('sha256').update(String(t || '').trim()).digest();
  if (!crypto.timingSafeEqual(empreinte(code), empreinte(attendu))) {
    await new Promise(r => setTimeout(r, 1500));                        // freine les essais au hasard
    throw new Refus('Code d\'invitation incorrect.', 403);
  }
  email = String(email || '').trim().toLowerCase(); nom = String(nom || '').trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || !nom) throw new Refus('nom et adresse e-mail valides obligatoires');
  if (String(mdp || '').length < 8) throw new Refus('mot de passe trop court (8 caractères minimum)');
  const u = await sb('/auth/v1/admin/users', { methode: 'POST', corps: { email, password: mdp, email_confirm: true } });
  try {
    await sb('/rest/v1/profils', { methode: 'POST', corps: { id: u.id, identifiant: email, nom_affiche: nom, role: 'formateur' } });
  } catch (e) {
    await sb('/auth/v1/admin/users/' + u.id, { methode: 'DELETE' }).catch(() => {});
    throw e;
  }
  return { id: u.id, identifiant: email };
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (req.method !== 'POST') throw new Refus('méthode non permise', 405);
    if (!CLE) throw new Refus('SUPABASE_SERVICE_ROLE_KEY non configurée dans Vercel', 500);
    const d = req.body || {};
    if (d.action === 'inscrireFormateur') return res.status(200).json(await inscrireFormateur(d));   // sans connexion : protégé par le code d'invitation
    const fid = await formateur(req);
    let rep;
    if (d.action === 'creer') rep = await creer(fid, d);
    else if (d.action === 'reinit') {
      const a = await apprenantDuFormateur(fid, d.id);
      const mdp = motDePasse();
      await sb('/auth/v1/admin/users/' + a.id, { methode: 'PUT', corps: { password: mdp } });
      rep = { id: a.id, identifiant: a.identifiant, motDePasse: mdp };
    } else if (d.action === 'deplacer') {
      const a = await apprenantDuFormateur(fid, d.id);
      await groupeDuFormateur(fid, d.groupe_id);
      await sb('/rest/v1/profils?id=eq.' + a.id, { methode: 'PATCH', corps: { groupe_id: d.groupe_id } });
      rep = { id: a.id };
    } else if (d.action === 'creerFormateur') {
      const email = String(d.email || '').trim().toLowerCase();
      const nom = String(d.nom || '').trim();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || !nom) throw new Refus('nom et adresse e-mail valides obligatoires');
      const mdp = motDePasse();
      const u = await sb('/auth/v1/admin/users', { methode: 'POST', corps: { email, password: mdp, email_confirm: true } });
      try {
        await sb('/rest/v1/profils', { methode: 'POST', corps: { id: u.id, identifiant: email, nom_affiche: nom, role: 'formateur' } });
      } catch (e) {
        await sb('/auth/v1/admin/users/' + u.id, { methode: 'DELETE' }).catch(() => {});
        throw e;
      }
      rep = { id: u.id, identifiant: email, nom_affiche: nom, motDePasse: mdp };
    } else if (d.action === 'supprimer') {
      const a = await apprenantDuFormateur(fid, d.id);
      await viderFichiers(a.id);
      await sb('/auth/v1/admin/users/' + a.id, { methode: 'DELETE' });
      rep = { id: a.id };
    } else throw new Refus('action inconnue');
    res.status(200).json(rep);
  } catch (e) {
    res.status(e.code || 500).json({ erreur: e.message || 'erreur' });
  }
};
