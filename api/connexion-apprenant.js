// Connexion d'un apprenant avec l'adresse e-mail que son formateur a enregistrée (table apprenants_mails), au lieu de son identifiant.
// Le compte Supabase d'un apprenant est « identifiant@apprenants.example.com » : la fonction retrouve l'identifiant à partir de l'adresse
// (clé secrète, côté serveur) et ouvre la session avec le mot de passe donné. L'identifiant n'est jamais renvoyé sans le bon mot de passe.
const SB = process.env.SUPABASE_URL || 'https://rbawulhabkujhwqysfwl.supabase.co';
const CLE = process.env.SUPABASE_SERVICE_ROLE_KEY;
const CLE_PUBLIQUE = 'sb_publishable_TBUdFKEK5qe0HuHnG1GKYg_og0lVqqV';
const DOMAINE = '@apprenants.example.com';           // même valeur dans api/comptes.js et sources/accueil/espace.js

async function sb(chemin) {
  const auth = CLE.startsWith('sb_') ? {} : { Authorization: 'Bearer ' + CLE };
  const r = await fetch(SB + chemin, { headers: Object.assign({ apikey: CLE }, auth) });
  if (!r.ok) throw new Error('erreur ' + r.status);
  return r.json();
}

module.exports = async (req, res) => {
  const repondre = (code, o) => { res.status(code).setHeader('Content-Type', 'application/json'); res.setHeader('Cache-Control', 'no-store'); res.end(JSON.stringify(o)); };
  const refus = () => repondre(401, { erreur: 'Identifiant ou mot de passe incorrect.' });
  try {
    if (req.method !== 'POST') return repondre(405, { erreur: 'méthode non autorisée' });
    if (!CLE) return repondre(503, { erreur: 'connexion par adresse e-mail non configurée' });
    const b = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const email = String(b.email || '').trim().toLowerCase(), mdp = String(b.motDePasse || '');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 120 || !mdp || mdp.length > 200) return refus();
    const m = await sb('/rest/v1/apprenants_mails?select=apprenant_id&email=ilike.' + encodeURIComponent(email.replace(/[%_*]/g, '')));
    const ids = (m || []).map(x => x.apprenant_id).filter(Boolean).slice(0, 5);
    if (!ids.length) return refus();
    const p = await sb('/rest/v1/profils?select=identifiant&role=eq.apprenant&id=in.(' + ids.join(',') + ')');
    for (const x of p || []) {               // une même adresse peut servir à plusieurs comptes : le bon mot de passe désigne le bon
      const r = await fetch(SB + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { apikey: CLE_PUBLIQUE, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: x.identifiant + DOMAINE, password: mdp }) });
      if (r.ok) return repondre(200, await r.json());
      if (r.status === 429) return repondre(429, { erreur: 'rate limit' });
    }
    return refus();
  } catch (e) {
    return repondre(500, { erreur: 'connexion impossible pour le moment' });
  }
};
