// ------------------------------------------------------------------ fiche de mise en service : demande aux apprentis de la classe, suivi par élève, consultation
// (table fiches_demandes : une demande par grille et par classe ; table fiches_mise_en_service : la fiche de chaque apprenti)
let demandeFiche = null, fichesEleves = {}, ficheIndispo = '', depEleves = {};   // depEleves : fiches de dépannage jointes au TP, par élève
function suffixeFiche(id) {
  if (!demandeFiche) return '';
  const f = fichesEleves[id];
  return f && f.termine_le ? '  · fiche terminée ✔' : f && f.envoye_le ? '  · fiche envoyée ✔' : f ? '  · fiche en cours' : '  · fiche à faire';
}
function libelleFiche(f) {
  if (!f) return 'pas encore commencée';
  if (f.termine_le) return 'terminée le ' + new Date(f.termine_le).toLocaleDateString('fr-FR');
  if (f.envoye_le) return 'section 1 envoyée le ' + new Date(f.envoye_le).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  return 'en cours (pas encore envoyée)';
}
async function chargerFiche() {
  const g0 = G; demandeFiche = null; fichesEleves = {}; ficheIndispo = ''; depEleves = {};
  if (!G) return majBarreFiche();
  try {
    const d = await api('/rest/v1/fiches_demandes?select=id,groupe_id,titre&grille_id=eq.' + G.id);
    if (G !== g0) return;
    demandeFiche = (d || []).find(x => x.groupe_id === classeDe(G)) || null;
    if (demandeFiche) { const q = '/rest/v1/fiches_mise_en_service?demande_id=eq.' + demandeFiche.id + '&select=apprenant_id,envoye_le,termine_le,data';
      // colonnes de correction absentes tant que supabase/fiche-corrections.sql n'est pas lancé : on relit sans elles
      const f = await api(q + ',corrections,corrige_le').catch(() => api(q)); if (G !== g0) return;
      (f || []).forEach(x => { fichesEleves[x.apprenant_id] = x; });
      // fiches de dépannage que les élèves ont jointes à ce TP (table absente tant que supabase/fiche-depannage.sql n'est pas lancé)
      const dp = await api('/rest/v1/fiches_depannage?select=id,apprenant_id&demande_id=eq.' + demandeFiche.id).catch(() => []); if (G !== g0) return;
      (dp || []).forEach(x => { (depEleves[x.apprenant_id] ||= []).push(x.id); }); }
  } catch (e) { demandeFiche = null; ficheIndispo = /fiches_|schema cache|relation/i.test(confirmerErreur(e)) ? 'base à mettre à jour (supabase/fiche-mise-en-service.sql)' : confirmerErreur(e); }
  majBarreFiche();
  [...$('selEleve').options].forEach(o => { if (o.value) majOptionEleve(o.value); });
}
function majBarreFiche() {
  majSuiviFiche();
  const cl = G ? classeDe(G) : '', b = $('bFicheDemande'), v = $('bFicheVoir'), s = $('ficheEtat');
  const dv = $('bDepVoir'); b.hidden = true; v.hidden = true; dv.hidden = true;
  if (!G) { s.textContent = ''; return; }
  if (ficheIndispo) { s.textContent = ficheIndispo; return; }
  if (!cl) { s.textContent = 'attribuez d\'abord une classe à la grille.'; return; }
  if (!demandeFiche) { s.textContent = 'non demandée aux apprentis de la classe.'; b.hidden = false; b.textContent = 'Demander la fiche à la classe'; return; }
  const ids = apprenants.filter(a => a.groupe_id === cl).map(a => a.id), env = ids.filter(i => fichesEleves[i] && fichesEleves[i].envoye_le).length;
  const e = eleve && fichesEleves[eleve] !== undefined ? ' · cet élève : ' + libelleFiche(fichesEleves[eleve]) : (eleve ? ' · cet élève : ' + libelleFiche(null) : '');
  s.textContent = 'demandée à la classe · ' + env + ' / ' + ids.length + ' envoyée' + (env > 1 ? 's' : '') + e;
  b.hidden = false; b.textContent = 'Retirer la demande';
  v.hidden = false; v.disabled = !eleve || !fichesEleves[eleve]; v.textContent = 'Voir la fiche de l\'élève';
  const nd = eleve && depEleves[eleve] ? depEleves[eleve].length : 0;
  dv.hidden = !eleve; dv.disabled = !nd; dv.textContent = 'Fiches de dépannage (' + nd + ')';
}
// suivi de la classe (aucun élève choisi) : qui n'a pas commencé, qui a envoyé la partie 1, qui a terminé
const ETAPES = [['non', 'Pas commencée'], ['corr', 'Renvoyée pour correction'], ['cours', 'Commencée, pas envoyée'], ['p1', 'Partie 1 envoyée'], ['fin', 'Terminée']];
const etapeDe = f => !f ? 'non' : f.termine_le ? 'fin' : f.envoye_le ? 'p1' : (f.corrige_le && FicheMS.corrActives(f.data, f.corrections).length) ? 'corr' : 'cours';
function majSuiviFiche() {
  const z = $('ficheSuivi'); z.innerHTML = '';
  const cl = G ? classeDe(G) : '';
  if (!G || !demandeFiche || eleve || !cl) { z.hidden = true; return; }
  const liste = apprenants.filter(a => a.groupe_id === cl).map(a => ({ a, f: fichesEleves[a.id], e: etapeDe(fichesEleves[a.id]) }));
  if (!liste.length) { z.hidden = true; return; }
  const ordre = ETAPES.map(x => x[0]);
  liste.sort((x, y) => ordre.indexOf(x.e) - ordre.indexOf(y.e) || String(x.a.nom_affiche).localeCompare(String(y.a.nom_affiche), 'fr'));
  const r = document.createElement('div'); r.className = 'fsr';
  ETAPES.forEach(([k, t]) => { const n = liste.filter(x => x.e === k).length; const b = document.createElement('span'); b.innerHTML = '<span class="fst ' + k + '">' + n + '</span> ' + t.toLowerCase(); r.appendChild(b); });
  z.appendChild(r);
  const t = document.createElement('table'); t.innerHTML = '<thead><tr><th>Élève</th><th>Fiche de mise en service</th><th>Depuis le</th><th>Dépannages joints</th></tr></thead>';
  const tb = document.createElement('tbody');
  liste.forEach(({ a, f, e }) => {
    const tr = document.createElement('tr'); tr.title = 'Ouvrir l\'évaluation de cet élève';
    const d = f ? (f.termine_le || f.envoye_le) : null, lib = ETAPES.find(x => x[0] === e)[1];
    tr.innerHTML = '<td>' + esc(a.nom_affiche) + '</td><td><span class="fst ' + e + '">' + lib + '</span></td><td>' + (d ? new Date(d).toLocaleDateString('fr-FR') : '') + '</td><td>' + (depEleves[a.id] ? depEleves[a.id].length : '') + '</td>';
    tr.onclick = () => { $('selEleve').value = a.id; choisirEleve(a.id); };
    tb.appendChild(tr);
  });
  t.appendChild(tb); z.appendChild(t); z.hidden = false;
}
async function demanderFiche() {
  const cl = classeDe(G); if (!cl) return;
  if (demandeFiche) {
    if (!confirm('Retirer la demande ?\n\nLes apprentis ne verront plus cette fiche et toutes les fiches déjà remplies pour cette grille seront SUPPRIMÉES. Cette action est définitive.')) return;
    try { await api('/rest/v1/fiches_demandes?id=eq.' + demandeFiche.id, { methode: 'DELETE' }); } catch (e) { etat('Impossible : ' + confirmerErreur(e), true); return; }
  } else {
    try { await api('/rest/v1/fiches_demandes', { methode: 'POST', corps: { grille_id: G.id, groupe_id: cl, titre: G.titre }, entetes: { Prefer: 'return=minimal' } }); } catch (e) { etat('Impossible : ' + confirmerErreur(e), true); return; }
  }
  await chargerFiche();
}
async function voirFiche() {
  if (!demandeFiche || !eleve) return;
  let r; try { r = await api('/rest/v1/fiches_mise_en_service?select=*&demande_id=eq.' + demandeFiche.id + '&apprenant_id=eq.' + eleve); } catch (e) { etat('Impossible : ' + confirmerErreur(e), true); return; }
  const f = r && r[0]; if (!f) { etat('Cet élève n\'a pas commencé sa fiche.', true); return; }
  const a = apprenants.find(x => x.id === eleve), res = FicheMS.resume(f.data);
  const M = $('ficheModal'), C = $('ficheContenu');
  $('ficheTitre').textContent = 'Fiche de mise en service — ' + (a ? a.nom_affiche : '') + ' — ' + G.titre;
  const sit = [libelleFiche(f),
    'vérifications ' + res.controles + '/' + res.controlesTotal + (res.controlesNC ? ' (dont ' + res.controlesNC + ' non conforme' + (res.controlesNC > 1 ? 's' : '') + ')' : ''),
    res.sansPE ? 'continuité : pas de PE sur le schéma' : 'continuité : ' + res.continuite + ' ligne' + (res.continuite > 1 ? 's' : ''), 'court-circuit / fuite : ' + res.courtCircuit + ' ligne' + (res.courtCircuit > 1 ? 's' : ''),
    res.testsNC ? res.testsNC + ' mesure' + (res.testsNC > 1 ? 's' : '') + ' non conforme' + (res.testsNC > 1 ? 's' : '') : 'mesures : aucune non conforme',
    'essais sous tension ' + res.essais + '/' + res.essaisTotal + (res.essaisNC ? ' (dont ' + res.essaisNC + ' non conforme' + (res.essaisNC > 1 ? 's' : '') + ')' : '')].join(' · ');
  // corrections : un clic sur une ligne la marque « À refaire » (barrée en rouge) ; enregistré tout de suite, à part des réponses de l'élève
  const corr = Object.assign({}, f.corrections || {});
  const nbCorr = () => FicheMS.corrActives(f.data, corr).length;
  const majCorr = () => {
    const n = nbCorr();
    $('ficheResume').textContent = sit + ' · ' + (n ? n + ' point' + (n > 1 ? 's' : '') + ' à refaire (en rouge)' : 'cliquez sur une ligne pour la marquer « À refaire »');
    const b = $('bFicheRendre'); b.hidden = !(f.envoye_le || f.termine_le || n);
    b.textContent = n ? 'Renvoyer à l\'élève pour correction (' + n + ')' : 'Redonner la main à l\'élève';
  };
  const dessiner = () => FicheMS.rendre(C, f.data, {
    lecture: true, envoye: !!f.envoye_le, apprenti: a ? a.nom_affiche : '', tp: G.titre, date: f.envoye_le ? new Date(f.envoye_le).toLocaleDateString('fr-FR') : '',
    corrections: corr, correction: true,
    onCorrige: async (cle, on) => {
      if (on) corr[cle] = true; else delete corr[cle];
      dessiner(); majCorr();
      try { await api('/rest/v1/fiches_mise_en_service?id=eq.' + f.id, { methode: 'PATCH', corps: { corrections: corr } }); f.corrections = Object.assign({}, corr); }
      catch (e) { etat('Correction non enregistrée : ' + (/corrections/.test(confirmerErreur(e)) ? 'base à mettre à jour (supabase/fiche-corrections.sql)' : confirmerErreur(e)), true); }
    }
  });
  $('bFicheRendre').onclick = async () => {
    const n = nbCorr();
    if (!confirm(n ? 'Renvoyer la fiche à l\'élève ? Il verra les ' + n + ' point(s) à refaire en rouge, sa fiche redeviendra modifiable et il devra la renvoyer.' : 'Redonner la main à l\'élève ? Sa section 1 redeviendra modifiable (et il devra la renvoyer).')) return;
    const corps = { envoye_le: null, termine_le: null }; if (n) corps.corrige_le = new Date().toISOString();
    try { await api('/rest/v1/fiches_mise_en_service?id=eq.' + f.id, { methode: 'PATCH', corps }); } catch (e) { etat('Impossible : ' + confirmerErreur(e), true); return; }
    fermerFiche(); await chargerFiche();
  };
  dessiner(); majCorr();
  M.classList.add('on'); document.body.classList.add('ficheOuverte'); M.scrollTop = 0;
}
// fiches de dépannage jointes par l'élève à ce TP (lecture seule)
async function voirDepannage() {
  if (!demandeFiche || !eleve) return;
  let r; try { r = await api('/rest/v1/fiches_depannage?select=*&demande_id=eq.' + demandeFiche.id + '&apprenant_id=eq.' + eleve + '&order=joint_le.asc'); } catch (e) { etat('Impossible : ' + confirmerErreur(e), true); return; }
  if (!r || !r.length) { etat('Cet élève n\'a joint aucune fiche de dépannage à ce TP.', true); return; }
  const a = apprenants.find(x => x.id === eleve), M = $('ficheModal'), C = $('ficheContenu');
  $('ficheTitre').textContent = 'Fiches de dépannage — ' + (a ? a.nom_affiche : '') + ' — ' + G.titre;
  $('ficheResume').textContent = r.length + ' fiche' + (r.length > 1 ? 's' : '') + ' jointe' + (r.length > 1 ? 's' : '') + ' à ce TP.';
  $('bFicheRendre').hidden = true; C.innerHTML = '';
  r.forEach((f, i) => {
    const h = document.createElement('h2'); h.style.cssText = 'margin:18px 16px 0;font-size:19px;border-top:' + (i ? '3px solid #455A64' : '0') + ';padding-top:' + (i ? '14px' : '0');
    h.textContent = f.titre + (f.joint_le ? ' (jointe le ' + new Date(f.joint_le).toLocaleDateString('fr-FR') + ')' : ''); C.appendChild(h);
    const z = document.createElement('div'); z.style.padding = '0 16px'; C.appendChild(z);
    FicheDep.rendre(z, f.data, { lecture: true, apprenti: a ? a.nom_affiche : '', date: new Date(f.maj).toLocaleDateString('fr-FR') });
  });
  M.classList.add('on'); document.body.classList.add('ficheOuverte'); M.scrollTop = 0;
}
function fermerFiche() { $('ficheModal').classList.remove('on'); document.body.classList.remove('ficheOuverte'); }
$('bFicheDemande').onclick = demanderFiche;
$('bFicheVoir').onclick = voirFiche;
$('bDepVoir').onclick = voirDepannage;
$('bFicheFermer').onclick = fermerFiche;
$('bFicheImprimer').onclick = () => window.print();
