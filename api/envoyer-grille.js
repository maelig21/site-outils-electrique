// Envoi d'une grille d'évaluation à un apprenant par mail (fonction Vercel). Réservée aux formateurs.
// Service d'envoi : Resend (comme le site DEP). Variables d'environnement Vercel ://   RESEND_API_KEY   clé API Resend (jamais dans le site ni dans le dépôt)//   MAIL_EXPEDITEUR  adresse d'expéditeur d'un domaine vérifié dans Resend (ex. noreply@votre-domaine.fr)
// L'adresse du destinataire n'est jamais prise dans la requête : c'est celle enregistrée pour cet apprenant (table apprenants_mails).
const SB = process.env.SUPABASE_URL || 'https://rbawulhabkujhwqysfwl.supabase.co';
const CLE_PUBLIQUE = 'sb_publishable_TBUdFKEK5qe0HuHnG1GKYg_og0lVqqV';      // même clé publique que dans le site

class Refus extends Error { constructor(msg, code) { super(msg); this.code = code || 400; } }

async function sb(chemin, jeton) {
  const r = await fetch(SB + chemin, { headers: { apikey: CLE_PUBLIQUE, Authorization: 'Bearer ' + jeton } });
  const t = await r.text(); let j = null; try { j = t ? JSON.parse(t) : null; } catch (e) { /* vide */ }
  if (!r.ok) throw new Refus((j && (j.message || j.msg || j.error)) || 'erreur ' + r.status, r.status === 401 ? 401 : 502);
  return j;
}
const uuid = v => /^[0-9a-f-]{36}$/i.test(v || '');

module.exports = async (req, res) => {
  const repondre = (code, o) => { res.status(code).setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(o)); };
  try {
    if (req.method !== 'POST') throw new Refus('méthode non autorisée', 405);
    if (!process.env.RESEND_API_KEY || !process.env.MAIL_EXPEDITEUR) throw new Refus('envoi de mail non configuré : variables RESEND_API_KEY et MAIL_EXPEDITEUR à renseigner dans Vercel', 503);
    const jeton = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    if (!jeton) throw new Refus('connexion requise', 401);
    const u = await sb('/auth/v1/user', jeton);
    const p = await sb('/rest/v1/profils?select=role,nom_affiche&id=eq.' + u.id, jeton);
    if (!p || !p[0] || p[0].role !== 'formateur') throw new Refus('réservé aux formateurs', 403);

    const b = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    if (!uuid(b.apprenant_id) || !uuid(b.grille_id)) throw new Refus('demande incomplète');
    const sujet = String(b.sujet || '').slice(0, 200).trim(), html = String(b.html || '');
    if (!sujet || !html || html.length > 400000) throw new Refus('contenu du mail invalide');
    // l'évaluation doit exister et appartenir au formateur (règles d'accès Supabase), l'adresse vient de la base
    const ev = await sb('/rest/v1/grilles_evaluations?select=id&grille_id=eq.' + b.grille_id + '&apprenant_id=eq.' + b.apprenant_id, jeton);
    if (!ev || !ev[0]) throw new Refus('évaluation introuvable', 404);
    // destinataire « entreprise » : l'adresse du tuteur enregistrée par le formateur (colonne email_entreprise)
    const ent = b.destinataire === 'entreprise';
    const m = await sb('/rest/v1/apprenants_mails?select=' + (ent ? 'email:email_entreprise' : 'email') + '&apprenant_id=eq.' + b.apprenant_id, jeton);
    if (!m || !m[0] || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(m[0].email || '')) throw new Refus(ent ? 'aucune adresse d\'entreprise enregistrée pour cet apprenant' : 'aucune adresse mail enregistrée pour cet apprenant');
    const pieces = (Array.isArray(b.pieces) ? b.pieces : []).slice(0, 12).map((x, i) => ({
      name: String(x.nom || 'piece-' + (i + 1) + '.jpg').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9._-]+/g, '-').slice(0, 60),
      content: String(x.contenu || '').replace(/^data:[^,]*,/, '')
    })).filter(x => /^[A-Za-z0-9+/=\r\n]+$/.test(x.content) && x.content.length < 2500000);

    const nom = String(p[0].nom_affiche || 'Formateur').replace(/["<>\r\n]/g, '').slice(0, 60);
    const corps = {
      from: nom + ' via MEV <' + process.env.MAIL_EXPEDITEUR + '>',       // comme sur DEP : « Nom via MEV », les réponses vont au formateur (reply_to)
      to: [m[0].email], subject: sujet, html
    };
    if (u.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(u.email)) corps.reply_to = u.email;
    if (pieces.length) corps.attachments = pieces.map(x => ({ filename: x.name, content: x.content }));
    const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: 'Bearer ' + process.env.RESEND_API_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(corps) });
    if (!r.ok) { let e = ''; try { e = (await r.json()).message || ''; } catch (x) { /* rien */ } throw new Refus('le service d\'envoi a refusé le mail' + (e ? ' : ' + e : ''), 502); }
    repondre(200, { ok: true, a: m[0].email });
  } catch (e) {
    repondre(e.code || 500, { erreur: e.message || 'erreur' });
  }
};
