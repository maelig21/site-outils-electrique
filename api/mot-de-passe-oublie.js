// « Mot de passe oublié » (fonction Vercel) : envoie par mail un lien à usage unique pour choisir un nouveau mot de passe.
// Formateurs : ils donnent leur adresse e-mail. Apprenants : ils donnent leur identifiant ; le mail part à l'adresse que le formateur
// a enregistrée pour eux (table apprenants_mails), sinon rien n'est envoyé. La réponse est toujours la même, que le compte existe ou non.
// Variables d'environnement Vercel : SUPABASE_SERVICE_ROLE_KEY (déjà utilisée par comptes.js), RESEND_API_KEY et MAIL_EXPEDITEUR (déjà utilisées pour les mails de grilles).
// Le lien (https://mev-formation.fr/?reinit=…) contient le jeton de récupération ; la page « Mon espace » l'échange contre une session au moment où la personne valide son nouveau mot de passe.
const SB = process.env.SUPABASE_URL || 'https://rbawulhabkujhwqysfwl.supabase.co';
const CLE = process.env.SUPABASE_SERVICE_ROLE_KEY;
const SITE = process.env.SITE_URL || 'https://mev-formation.fr';
const DOMAINE = '@apprenants.example.com';           // même valeur dans api/comptes.js et sources/accueil/espace.js

class Refus extends Error { constructor(msg, code) { super(msg); this.code = code || 400; } }

async function sb(chemin, { methode = 'GET', corps } = {}) {
  const auth = CLE.startsWith('sb_') ? {} : { Authorization: 'Bearer ' + CLE };      // les clés « sb_secret_… » ne sont pas des JWT : seulement dans « apikey »
  const r = await fetch(SB + chemin, { method: methode, headers: Object.assign({ apikey: CLE, 'Content-Type': 'application/json' }, auth), body: corps === undefined ? undefined : JSON.stringify(corps) });
  const t = await r.text(); let j = null; try { j = t ? JSON.parse(t) : null; } catch (e) { /* vide */ }
  if (!r.ok) throw new Error((j && (j.msg || j.message || j.error_description || j.error)) || ('erreur ' + r.status));
  return j;
}
const echap = t => String(t == null ? '' : t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const recents = new Map();      // une demande par minute et par adresse (au mieux : la mémoire d'une fonction Vercel n'est pas garantie)

module.exports = async (req, res) => {
  const repondre = (code, o) => { res.status(code).setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(o)); };
  try {
    if (req.method !== 'POST') throw new Refus('méthode non autorisée', 405);
    if (!CLE || !process.env.RESEND_API_KEY || !process.env.MAIL_EXPEDITEUR) throw new Refus('envoi de mail non configuré : variables SUPABASE_SERVICE_ROLE_KEY, RESEND_API_KEY et MAIL_EXPEDITEUR à renseigner dans Vercel', 503);
    const b = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    // formateur : son adresse e-mail ; apprenant : son identifiant (prenom.nom), le lien part à l'adresse enregistrée par le formateur
    const saisie = String(b.identifiant || b.email || '').trim().toLowerCase();
    const estFormateur = saisie.includes('@');
    if (estFormateur ? (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(saisie) || saisie.length > 120) : !/^[a-z0-9.-]{3,60}$/.test(saisie)) throw new Refus(estFormateur ? 'adresse e-mail invalide' : 'identifiant invalide (de la forme prenom.nom)');
    const derniere = recents.get(saisie);
    if (derniere && Date.now() - derniere < 60000) return repondre(200, { ok: true });
    recents.set(saisie, Date.now());

    try {
      let p, compte, email, apprenant = !estFormateur;   // compte : adresse du compte Supabase ; email : où part le mail
      if (estFormateur) {
        p = await sb('/rest/v1/profils?select=id,nom_affiche&role=eq.formateur&identifiant=eq.' + encodeURIComponent(saisie));
        compte = email = saisie;
        if (!p || !p[0]) {
          // pas de formateur à cette adresse : c'est peut-être l'adresse qu'un formateur a enregistrée pour un apprenant
          const m = await sb('/rest/v1/apprenants_mails?select=apprenant_id,email&email=ilike.' + encodeURIComponent(saisie.replace(/[%_*]/g, '')));
          const a = m && m[0] ? await sb('/rest/v1/profils?select=id,nom_affiche,identifiant&role=eq.apprenant&id=eq.' + m[0].apprenant_id) : null;
          if (a && a[0]) { p = a; compte = a[0].identifiant + DOMAINE; email = m[0].email; apprenant = a[0].identifiant; }
        }
      } else {
        p = await sb('/rest/v1/profils?select=id,nom_affiche&role=eq.apprenant&identifiant=eq.' + encodeURIComponent(saisie));
        const m = p && p[0] ? await sb('/rest/v1/apprenants_mails?select=email&apprenant_id=eq.' + p[0].id) : null;
        email = m && m[0] && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(m[0].email) ? m[0].email : null;
        compte = saisie + DOMAINE;
        if (!email) p = null;          // pas d'adresse enregistrée : seul le formateur peut donner un nouveau mot de passe
      }
      if (p && p[0]) {
        const l = await sb('/auth/v1/admin/generate_link', { methode: 'POST', corps: { type: 'recovery', email: compte } });
        const jeton = l && (l.hashed_token || (l.properties && l.properties.hashed_token));
        if (!jeton) throw new Error('jeton de récupération absent');
        const lien = SITE + '/?reinit=' + encodeURIComponent(jeton);
        const html = '<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;color:#1b1b1b;max-width:560px">'
          + '<p>Bonjour ' + echap(p[0].nom_affiche) + ',</p>'
          + '<p>Vous avez demandé à choisir un nouveau mot de passe pour votre compte ' + (apprenant ? '<b>' + echap(apprenant === true ? saisie : apprenant) + '</b>' : 'formateur') + ' du site MEV.</p>'
          + '<p style="margin:18px 0"><a href="' + echap(lien) + '" style="background:#1565C0;color:#fff;padding:11px 18px;border-radius:6px;text-decoration:none;font-weight:bold">Choisir un nouveau mot de passe</a></p>'
          + '<p>Ce lien est valable environ une heure et ne fonctionne qu\'une seule fois. Si le bouton ne marche pas, copiez cette adresse dans votre navigateur :<br><span style="font-size:13px;word-break:break-all">' + echap(lien) + '</span></p>'
          + '<p>Si vous n\'êtes pas à l\'origine de cette demande, ignorez simplement ce message : votre mot de passe actuel reste valable.</p></div>';
        const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: 'Bearer ' + process.env.RESEND_API_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ from: 'MEV <' + process.env.MAIL_EXPEDITEUR + '>', to: [email], subject: 'Votre nouveau mot de passe MEV', html }) });
        if (!r.ok) { let e = ''; try { e = (await r.json()).message || ''; } catch (x) { /* rien */ } throw new Error('le service d\'envoi a refusé le mail ' + e); }
      }
    } catch (e) { console.error('mot de passe oublié :', e.message); }      // pas d'indication au visiteur : on ne révèle pas quelles adresses ont un compte
    repondre(200, { ok: true });
  } catch (e) {
    repondre(e.code || 500, { erreur: e.message || 'erreur' });
  }
};
