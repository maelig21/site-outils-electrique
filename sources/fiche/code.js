// Fiche de mise en service (côté apprenti) : liste des TP demandés par le formateur pour la classe, formulaire, envoi au formateur.
(function () {
'use strict';
const $ = id => document.getElementById(id);
const api = (p, o) => EspaceFichiers.api(p, o);
const message = t => { const r = $('refus'); r.textContent = t || ''; r.hidden = !t; };
const jour = iso => iso ? new Date(iso).toLocaleDateString('fr-FR') : '';
const heure = iso => iso ? new Date(iso).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
let demandes = [], fiches = {}, moi = null, nom = '';
let courant = null, donnees = null, timer = null, enCours = Promise.resolve(), derniereErreur = '';

function etat(msg, erreur) { const s = $('enreg'); s.textContent = msg || ''; s.className = 'enreg' + (erreur ? ' err' : ''); }
// points que le formateur demande de refaire (tant que la fiche n'est pas renvoyée)
const aRefaire = f => (f && !f.envoye_le && !f.termine_le && f.corrections) ? FicheMS.corrActives(f.data, f.corrections).length : 0;
function statut(f) {
  const n = aRefaire(f); if (n) return { t: '⚠ ' + n + ' point' + (n > 1 ? 's' : '') + ' à refaire (en rouge), puis renvoie la section 1', c: 'ko' };
  if (f && f.termine_le) return { t: 'Terminée le ' + jour(f.termine_le), c: 'ok' };
  if (f && f.envoye_le) return { t: 'Envoyée au formateur le ' + heure(f.envoye_le) + ' · essais sous tension à faire', c: 'att' };
  if (f) return { t: 'En cours (non envoyée)', c: '' };
  return { t: 'Pas encore commencée', c: '' };
}

async function demarrer() {
  if (!EspaceFichiers.connecte()) return message('Connecte-toi dans « Mon espace » pour remplir la fiche.');
  try {
    moi = EspaceFichiers.uid();
    const [d, f, p] = await Promise.all([
      api('/rest/v1/fiches_demandes?select=id,titre,cree_le&order=cree_le.desc'),
      api('/rest/v1/fiches_mise_en_service?select=id,demande_id,data,envoye_le,termine_le,maj,corrections,corrige_le&apprenant_id=eq.' + moi)
        .catch(() => api('/rest/v1/fiches_mise_en_service?select=id,demande_id,data,envoye_le,termine_le,maj&apprenant_id=eq.' + moi)),   // colonnes de correction pas encore créées
      api('/rest/v1/profils?select=nom_affiche&id=eq.' + moi)]);
    demandes = d || []; fiches = {}; (f || []).forEach(x => { fiches[x.demande_id] = x; }); nom = (p && p[0] && p[0].nom_affiche) || '';
  } catch (e) {
    return message(/fiches_|schema cache|relation/i.test(e.message) ? 'La fiche n\'est pas encore activée sur le site (base de données à mettre à jour par le formateur).' : e.message);
  }
  dessinerListe();
}

function dessinerListe() {
  $('vueFiche').hidden = true; $('vueListe').hidden = false;
  const L = $('liste'); L.innerHTML = '';
  if (!demandes.length) { const p = document.createElement('p'); p.textContent = 'Aucune fiche demandée pour le moment : ton formateur la rend disponible pour chaque TP.'; L.appendChild(p); return; }
  demandes.forEach(d => {
    const c = document.createElement('div'); c.className = 'carte';
    const h = document.createElement('h3'); h.textContent = d.titre; c.appendChild(h);
    const s = statut(fiches[d.id]), e = document.createElement('span'); e.className = 'etat ' + s.c; e.textContent = s.t; c.appendChild(e);
    const b = document.createElement('button'); b.type = 'button'; b.className = 'btn'; b.textContent = fiches[d.id] ? (fiches[d.id].termine_le ? 'Revoir' : 'Continuer') : 'Remplir la fiche'; b.onclick = () => ouvrir(d); c.appendChild(b);
    L.appendChild(c);
  });
}

function ouvrir(d) {
  courant = d; const f = fiches[d.id];
  donnees = FicheMS.normaliser(f && f.data);
  $('vueListe').hidden = true; $('vueFiche').hidden = false; etat('');
  dessinerFiche();
  window.scrollTo(0, 0); try { if (window.frameElement) window.frameElement.scrollIntoView({ block: 'start' }); } catch (e) { /* page ouverte seule */ }   // dans Mon espace, c'est la page entière qui défile
}

function dessinerFiche() {
  const f = fiches[courant.id] || {}, envoye = !!f.envoye_le, termine = !!f.termine_le;
  const zone = $('fiche');
  FicheMS.rendre(zone, donnees, {
    corrections: f.corrections || {},
    apprenti: nom, tp: courant.titre, date: new Date().toLocaleDateString('fr-FR'), envoye, lecture: termine,
    onChange: d => { donnees = d; planifier(); },
    zoneEnvoi: () => {
      const b = document.createElement('div'); b.className = 'envoi noprint';
      if (envoye) { b.innerHTML = '<p><b>✔ Section 1 envoyée au formateur le ' + heure(f.envoye_le) + '.</b> Elle n\'est plus modifiable. Attends que ton formateur mette l\'installation sous tension, puis remplis la section 2.</p>'; }
      else {
        const r = FicheMS.resume(donnees);
        b.innerHTML = '<p><b>Quand toute la section 1 est remplie</b> (les 5 vérifications et au moins une ligne dans chaque test), envoie-la au formateur : il verra que tu as contrôlé ton installation avant de la mettre sous tension.</p>';
        const bt = document.createElement('button'); bt.type = 'button'; bt.className = 'btn'; bt.textContent = 'Envoyer la section 1 au formateur'; bt.disabled = !r.pret; b.appendChild(bt);
        const aide = document.createElement('p'); aide.style.cssText = 'margin:8px 0 0;font-size:13.5px;color:#555';
        aide.textContent = r.pret ? '' : 'Il manque : ' + [r.controles < r.controlesTotal ? 'des vérifications (' + r.controles + '/' + r.controlesTotal + ')' : '', r.continuite || r.sansPE ? '' : 'le test de continuité', r.courtCircuit ? '' : 'le test court-circuit / fuite'].filter(Boolean).join(', ') + '.';
        b.appendChild(aide);
        bt.onclick = () => envoyer(aide, bt);
        // le bouton se met à jour quand on remplit (sans redessiner le formulaire)
        window.__majEnvoi = () => { const r2 = FicheMS.resume(donnees); bt.disabled = !r2.pret; aide.textContent = r2.pret ? '' : 'Il manque : ' + [r2.controles < r2.controlesTotal ? 'des vérifications (' + r2.controles + '/' + r2.controlesTotal + ')' : '', r2.continuite || r2.sansPE ? '' : 'le test de continuité', r2.courtCircuit ? '' : 'le test court-circuit / fuite'].filter(Boolean).join(', ') + '.'; };
      }
      zone.appendChild(b);
    },
    zoneFin: () => {
      const b = document.createElement('div'); b.className = 'fin noprint';
      if (termine) b.innerHTML = '<p><b>✔ Fiche terminée le ' + jour(f.termine_le) + '.</b></p>';
      else if (envoye) {
        b.innerHTML = '<p>Quand les essais sous tension et la levée des réserves sont remplis, termine la fiche.</p>';
        const bt = document.createElement('button'); bt.type = 'button'; bt.className = 'btn'; bt.textContent = 'Terminer la fiche'; bt.onclick = () => terminer(); b.appendChild(bt);
      } else b.innerHTML = '<p>La section 2 et la section 3 se remplissent après l\'envoi de la section 1 et la mise sous tension par le formateur.</p>';
      zone.appendChild(b);
    }
  });
  // bandeau : ce que le formateur demande de refaire
  const n = aRefaire(f);
  if (n) { const b = document.createElement('div'); b.className = 'arefaire noprint'; b.innerHTML = '<b>⚠ Ton formateur demande de refaire ' + n + ' point' + (n > 1 ? 's' : '') + '.</b> Ils sont en rouge et barrés ci-dessous. Corrige-les, puis renvoie la section 1.'; zone.insertBefore(b, zone.firstChild); }
}

function planifier() { etat('Modifications non enregistrées…'); clearTimeout(timer); timer = setTimeout(sauver, 900); if (window.__majEnvoi) window.__majEnvoi(); }
function sauver(extra) {
  clearTimeout(timer); timer = null;
  if (!courant) return enCours;
  const corps = Object.assign({ demande_id: courant.id, apprenant_id: moi, data: donnees, maj: new Date().toISOString() }, extra || {});
  enCours = enCours.then(() => api('/rest/v1/fiches_mise_en_service?on_conflict=demande_id,apprenant_id', { methode: 'POST', corps, entetes: { Prefer: 'resolution=merge-duplicates,return=representation' } }))
    .then(r => { derniereErreur = ''; const x = r && r[0]; if (x) fiches[courant.id] = Object.assign(fiches[courant.id] || {}, x); etat('Enregistré ✓'); })
    .catch(e => { derniereErreur = String(e.message || e); etat('Enregistrement impossible : ' + derniereErreur, true); });
  return enCours;
}
// le résultat de l'envoi s'affiche sous le bouton (le haut de la fiche peut être hors de l'écran)
async function envoyer(aide, bt) {
  const dire = (t, err) => { if (aide) { aide.textContent = t; aide.style.color = err ? '#B3261E' : '#555'; aide.style.fontWeight = err ? 'bold' : ''; } };
  const r = FicheMS.resume(donnees);
  if (!r.pret) { dire('Il manque encore des réponses dans la section 1.', true); return; }
  let ok = true;
  try {
    if (r.controlesNC || r.testsNC) ok = confirm('Attention : ' + (r.controlesNC + r.testsNC) + ' point(s) « non conforme(s) ». Ton formateur ne mettra pas l\'installation sous tension tant que tout n\'est pas conforme.\n\nEnvoyer quand même ?');
    else ok = confirm('Envoyer la section 1 au formateur ? Tu ne pourras plus la modifier.');
  } catch (e) { ok = true; }   // fenêtre de confirmation bloquée par le navigateur : on envoie quand même
  if (!ok) return;
  if (bt) bt.disabled = true; dire('Envoi en cours…');
  await sauver({ envoye_le: new Date().toISOString() });
  if (fiches[courant.id] && fiches[courant.id].envoye_le) { dessinerFiche(); return; }
  if (bt) bt.disabled = false;
  dire('Envoi impossible' + (derniereErreur ? ' : ' + derniereErreur : '') + '. Vérifie ta connexion internet et réessaie ; si ça recommence, montre ce message à ton formateur.', true);
}
async function terminer() {
  if (!confirm('Terminer la fiche ? Elle ne sera plus modifiable.')) return;
  await sauver({ termine_le: new Date().toISOString() });
  if (fiches[courant.id] && fiches[courant.id].termine_le) dessinerFiche();
}

$('retour').onclick = async () => { if (timer) await sauver(); courant = null; window.__majEnvoi = null; dessinerListe(); };
$('imprimer').onclick = () => window.print();
window.addEventListener('beforeunload', () => { if (timer) sauver(); });
demarrer();
})();
