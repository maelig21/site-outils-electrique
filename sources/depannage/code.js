// Fiche de dépannage (côté apprenti) : autant de fiches que l'apprenti veut, enregistrées en ligne ;
// une fiche peut être jointe à un TP donné à la classe (fiches_demandes) : seul le formateur des fiches jointes la voit.
(function () {
'use strict';
const $ = id => document.getElementById(id);
const api = (p, o) => EspaceFichiers.api(p, o);
const message = t => { const r = $('refus'); r.textContent = t || ''; r.hidden = !t; };
const jour = iso => iso ? new Date(iso).toLocaleDateString('fr-FR') : '';
let fiches = [], tps = [], moi = null, nom = '', courant = null, donnees = null, timer = null, enCours = Promise.resolve();

function etat(msg, erreur) { const s = $('enreg'); s.textContent = msg || ''; s.className = 'enreg' + (erreur ? ' err' : ''); }
const tpDe = id => tps.find(t => t.id === id);

async function demarrer() {
  if (!EspaceFichiers.connecte()) return message('Connecte-toi dans « Mon espace » pour faire tes fiches de dépannage.');
  try {
    moi = EspaceFichiers.uid();
    const [f, d, p] = await Promise.all([
      api('/rest/v1/fiches_depannage?select=id,titre,demande_id,data,cree_le,joint_le,maj&apprenant_id=eq.' + moi + '&order=maj.desc'),
      api('/rest/v1/fiches_demandes?select=id,titre,cree_le&order=cree_le.desc').catch(() => []),
      api('/rest/v1/profils?select=nom_affiche&id=eq.' + moi)]);
    fiches = f || []; tps = d || []; nom = (p && p[0] && p[0].nom_affiche) || '';
  } catch (e) {
    return message(/fiches_depannage|schema cache|relation/i.test(e.message) ? 'La fiche de dépannage n\'est pas encore activée sur le site (base de données à mettre à jour par le formateur : supabase/fiche-depannage.sql).' : e.message);
  }
  dessinerListe();
}

function dessinerListe() {
  $('vueFiche').hidden = true; $('vueListe').hidden = false;
  const L = $('liste'); L.innerHTML = '';
  if (!fiches.length) { const p = document.createElement('p'); p.textContent = 'Aucune fiche pour le moment.'; L.appendChild(p); return; }
  fiches.forEach(f => {
    const c = document.createElement('div'); c.className = 'carte';
    const h = document.createElement('h3'); h.textContent = f.titre; c.appendChild(h);
    const tp = f.demande_id && tpDe(f.demande_id), e = document.createElement('span');
    e.className = 'etat' + (tp ? ' ok' : ''); e.textContent = (tp ? 'Jointe au TP « ' + tp.titre + ' »' : 'Non jointe') + ' · modifiée le ' + jour(f.maj);
    c.appendChild(e);
    const b = document.createElement('button'); b.type = 'button'; b.className = 'btn'; b.textContent = 'Ouvrir'; b.onclick = () => ouvrir(f); c.appendChild(b);
    L.appendChild(c);
  });
}

async function nouvelle() {
  const titre = 'Dépannage du ' + new Date().toLocaleDateString('fr-FR');
  try {
    const r = await api('/rest/v1/fiches_depannage', { methode: 'POST', corps: { apprenant_id: moi, titre, data: FicheDep.normaliser(null) }, entetes: { Prefer: 'return=representation' } });
    const f = r && r[0]; if (!f) return; fiches.unshift(f); ouvrir(f);
  } catch (e) { message('Création impossible : ' + e.message); }
}

function ouvrir(f) {
  courant = f; donnees = FicheDep.normaliser(f.data); etat('');
  $('vueListe').hidden = true; $('vueFiche').hidden = false;
  $('titre').value = f.titre;
  const s = $('tp'); s.innerHTML = '';
  [['', 'Non jointe (seulement pour moi)']].concat(tps.map(t => [t.id, t.titre])).forEach(([v, t]) => { const o = document.createElement('option'); o.value = v; o.textContent = t; s.appendChild(o); });
  s.value = f.demande_id && tpDe(f.demande_id) ? f.demande_id : '';
  aideTp();
  FicheDep.rendre($('fiche'), donnees, { apprenti: nom, onChange: d => { donnees = d; planifier(); } });
  window.scrollTo(0, 0); try { if (window.frameElement) window.frameElement.scrollIntoView({ block: 'start' }); } catch (e) { /* page ouverte seule */ }   // dans Mon espace, c'est la page entière qui défile
}
function aideTp() {
  $('tpAide').textContent = !tps.length ? 'Aucun TP donné à ta classe pour l\'instant : la fiche reste dans ton espace.'
    : courant.demande_id ? 'Jointe le ' + jour(courant.joint_le) + ' : ton formateur la voit dans ta grille d\'évaluation.' : 'Joins-la au TP seulement si ton formateur doit la voir (une autre fiche jointe au même TP reste visible aussi).';
}

function planifier(extra) { etat('Modifications non enregistrées…'); clearTimeout(timer); timer = setTimeout(() => sauver(extra), 900); }
function sauver(extra) {
  clearTimeout(timer); timer = null;
  if (!courant) return enCours;
  const id = courant.id, corps = Object.assign({ titre: ($('titre').value || '').trim() || 'Dépannage', data: donnees, maj: new Date().toISOString() }, extra || {});
  enCours = enCours.then(() => api('/rest/v1/fiches_depannage?id=eq.' + id, { methode: 'PATCH', corps, entetes: { Prefer: 'return=representation' } }))
    .then(r => { const x = r && r[0]; if (x) { const f = fiches.find(y => y.id === id); if (f) Object.assign(f, x); } etat('Enregistré ✓'); })
    .catch(e => etat('Enregistrement impossible : ' + (e.message || e), true));
  return enCours;
}

$('titre').oninput = () => planifier();
$('tp').onchange = async () => {
  const v = $('tp').value || null;
  if (v && !confirm('Joindre cette fiche au TP « ' + tpDe(v).titre + ' » ? Ton formateur pourra la lire.')) { $('tp').value = courant.demande_id || ''; return; }
  courant.demande_id = v; courant.joint_le = v ? new Date().toISOString() : null;
  await sauver({ demande_id: v, joint_le: courant.joint_le }); aideTp();
};
$('nouvelle').onclick = nouvelle;
$('retour').onclick = async () => { if (timer) await sauver(); courant = null; dessinerListe(); };
$('imprimer').onclick = () => window.print();
$('supprimer').onclick = async () => {
  if (!confirm('Supprimer définitivement la fiche « ' + courant.titre + ' » ?')) return;
  clearTimeout(timer); timer = null;
  try { await api('/rest/v1/fiches_depannage?id=eq.' + courant.id, { methode: 'DELETE' }); } catch (e) { etat('Suppression impossible : ' + e.message, true); return; }
  fiches = fiches.filter(f => f.id !== courant.id); courant = null; dessinerListe();
};
window.addEventListener('beforeunload', () => { if (timer) sauver(); });
demarrer();
})();
