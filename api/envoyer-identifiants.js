// Envoi par mail de l'identifiant et du mot de passe d'un apprenant (fonction Vercel). Réservée aux formateurs.
// Service d'envoi : Resend (comme envoyer-grille.js). Variables d'environnement Vercel : RESEND_API_KEY et MAIL_EXPEDITEUR.
// Le destinataire n'est jamais pris dans la requête : c'est l'adresse enregistrée pour cet apprenant (table apprenants_mails),
// et l'identifiant vient de son profil (lu avec le jeton du formateur : seuls ses propres apprenants sont visibles).
const SB = process.env.SUPABASE_URL || 'https://rbawulhabkujhwqysfwl.supabase.co';
const CLE_PUBLIQUE = 'sb_publishable_TBUdFKEK5qe0HuHnG1GKYg_og0lVqqV';      // même clé publique que dans le site
const SITE = process.env.SITE_URL || 'https://mev-formation.fr';

class Refus extends Error { constructor(msg, code) { super(msg); this.code = code || 400; } }

async function sb(chemin, jeton) {
  const r = await fetch(SB + chemin, { headers: { apikey: CLE_PUBLIQUE, Authorization: 'Bearer ' + jeton } });
  const t = await r.text(); let j = null; try { j = t ? JSON.parse(t) : null; } catch (e) { /* vide */ }
  if (!r.ok) throw new Refus((j && (j.message || j.msg || j.error)) || 'erreur ' + r.status, r.status === 401 ? 401 : 502);
  return j;
}
const uuid = v => /^[0-9a-f-]{36}$/i.test(v || '');
const echap = t => String(t == null ? '' : t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

module.exports = async (req, res) => {
  const repondre = (code, o) => { res.status(code).setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(o)); };
  try {
    if (req.method !== 'POST') throw new Refus('méthode non autorisée', 405);
    if (!process.env.RESEND_API_KEY || !process.env.MAIL_EXPEDITEUR) throw new Refus('envoi de mail non configuré : variables RESEND_API_KEY et MAIL_EXPEDITEUR à renseigner dans Vercel', 503);
    const jeton = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    if (!jeton) throw new Refus('connexion requise', 401);
    const u = await sb('/auth/v1/user', jeton);
    const f = await sb('/rest/v1/profils?select=role,nom_affiche&id=eq.' + u.id, jeton);
    if (!f || !f[0] || f[0].role !== 'formateur') throw new Refus('réservé aux formateurs', 403);

    const b = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const mdp = String(b.mot_de_passe || '');
    if (!uuid(b.apprenant_id) || !/^[A-Za-z0-9]{6,40}$/.test(mdp)) throw new Refus('demande incomplète');
    const p = await sb('/rest/v1/profils?select=identifiant,nom_affiche,role&id=eq.' + b.apprenant_id, jeton);
    if (!p || !p[0] || p[0].role !== 'apprenant') throw new Refus('apprenant introuvable', 404);
    const m = await sb('/rest/v1/apprenants_mails?select=email&apprenant_id=eq.' + b.apprenant_id, jeton);
    if (!m || !m[0] || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(m[0].email)) throw new Refus('aucune adresse mail enregistrée pour cet apprenant');

    const nom = String(f[0].nom_affiche || 'Formateur').replace(/["<>\r\n]/g, '').slice(0, 60);
    const html = '<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;color:#1b1b1b;max-width:560px">'
      + '<p>Bonjour ' + echap(p[0].nom_affiche) + ',</p>'
      + '<p>Voici vos identifiants pour vous connecter au site MEV (outils d\'électricité de la formation) :</p>'
      + '<table cellpadding="8" cellspacing="0" style="border-collapse:collapse;margin:10px 0">'
      + '<tr><td style="border:1px solid #bbb;background:#f3f6f8">Adresse du site</td><td style="border:1px solid #bbb"><a href="' + echap(SITE) + '">' + echap(SITE.replace(/^https?:\/\//, '')) + '</a></td></tr>'
      + '<tr><td style="border:1px solid #bbb;background:#f3f6f8">Identifiant</td><td style="border:1px solid #bbb;font-family:Consolas,monospace;font-size:16px"><b>' + echap(p[0].identifiant) + '</b></td></tr>'
      + '<tr><td style="border:1px solid #bbb;background:#f3f6f8">Mot de passe</td><td style="border:1px solid #bbb;font-family:Consolas,monospace;font-size:16px"><b>' + echap(mdp) + '</b></td></tr></table>'
      + '<p>Après votre première connexion, vous pouvez changer ce mot de passe depuis « Mon espace » (bouton « Changer mon mot de passe »). Ne le communiquez à personne.</p>'
      + '<p>Cordialement,<br>' + echap(nom) + '</p></div>';
    const corps = { from: nom + ' via MEV <' + process.env.MAIL_EXPEDITEUR + '>', to: [m[0].email], subject: 'Vos identifiants pour le site MEV', html };
    if (u.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(u.email)) corps.reply_to = u.email;
    const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: 'Bearer ' + process.env.RESEND_API_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(corps) });
    if (!r.ok) { let e = ''; try { e = (await r.json()).message || ''; } catch (x) { /* rien */ } throw new Refus('le service d\'envoi a refusé le mail' + (e ? ' : ' + e : ''), 502); }
    repondre(200, { ok: true, a: m[0].email });
  } catch (e) {
    repondre(e.code || 500, { erreur: e.message || 'erreur' });
  }
};
