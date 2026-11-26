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
    if (demandeFiche) { const f = await api('/rest/v1/fiches_mise_en_service?select=apprenant_id,envoye_le,termine_le&demande_id=eq.' + demandeFiche.id); if (G !== g0) return; (f || []).forEach(x => { fichesEleves[x.apprenant_id] = x; });
      // fiches de dépannage que les élèves ont jointes à ce TP (table absente tant que supabase/fiche-depannage.sql n'est pas lancé)
      const dp = await api('/rest/v1/fiches_depannage?select=id,apprenant_id&demande_id=eq.' + demandeFiche.id).catch(() => []); if (G !== g0) return;
      (dp || []).forEach(x => { (depEleves[x.apprenant_id] ||= []).push(x.id); }); }
  } catch (e) { demandeFiche = null; ficheIndispo = /fiches_|schema cache|relation/i.test(confirmerErreur(e)) ? 'base à mettre à jour (supabase/fiche-mise-en-service.sql)' : confirmerErreur(e); }
  majBarreFiche();
  [...$('selEleve').options].forEach(o => { if (o.value) majOptionEleve(o.value); });
}
function majBarreFiche() {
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
  $('ficheResume').textContent = sit;
  $('bFicheRendre').hidden = !(f.envoye_le || f.termine_le);
  $('bFicheRendre').onclick = async () => {
    if (!confirm('Redonner la main à l\'élève ? Sa section 1 redeviendra modifiable (et il devra la renvoyer).')) return;
    try { await api('/rest/v1/fiches_mise_en_service?id=eq.' + f.id, { methode: 'PATCH', corps: { envoye_le: null, termine_le: null } }); } catch (e) { etat('Impossible : ' + confirmerErreur(e), true); return; }
    fermerFiche(); await chargerFiche();
  };
  FicheMS.rendre(C, f.data, { lecture: true, envoye: !!f.envoye_le, apprenti: a ? a.nom_affiche : '', tp: G.titre, date: f.envoye_le ? new Date(f.envoye_le).toLocaleDateString('fr-FR') : '' });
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
