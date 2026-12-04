// Grilles d'évaluation pratique : espace formateur uniquement (tables grilles et grilles_evaluations, règles d'accès Supabase).
(function () {
'use strict';
const $ = id => document.getElementById(id);
const arr = x => Array.isArray(x) ? x : (x == null ? [] : [x]);
function el(tag, cls, txt) { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
const fmt = n => String(Math.round(n * 100) / 100).replace('.', ',');
const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const api = (p, o) => EspaceFichiers.api(p, o);
const NIVEAUX_DEFAUT = [
  { nom: 'Non acquis', def: 'absent, incorrect ou ne fonctionne pas.', pct: 0 },
  { nom: 'Insuffisant', def: 'défauts importants ou aide du formateur nécessaire.', pct: 25 },
  { nom: 'Passable', def: 'plusieurs défauts mineurs ou un défaut notable.', pct: 50 },
  { nom: 'Satisfaisant', def: 'un seul défaut mineur ou une remarque.', pct: 75 },
  { nom: 'Très satisfaisant', def: 'irréprochable, sans aide, sans remarque, sans retouche.', pct: 100 }];

let groupes = [], apprenants = [], grilles = [];
let G = null, D = null, NIV = [], SECS = [], CR = [], NC = 0, NOTEMAX = 50, PLAF = 12, FIELDS = [], INFOS = [];
let rows = [], secSubs = [];
let eleve = null, cur = null, evalExiste = false;       // élève choisi, évaluation en cours
let timer = null, enCours = Promise.resolve();
let construite = null;                                  // id de la grille dont le tableau est dessiné

function etat(msg, erreur) { const s = $('etat'); s.textContent = msg || ''; s.className = 'ligne-etat noprint' + (erreur ? ' err' : ''); }
function message(msg) { const r = $('refus'); r.textContent = msg; r.hidden = !msg; }
function confirmerErreur(e) { return (e && e.message) || String(e); }

// ------------------------------------------------------------------ démarrage et accès
async function demarrer() {
  let acces = null; try { acces = JSON.parse(localStorage.getItem('mev:acces')); } catch (e) { /* rien */ }
  if (!EspaceFichiers.connecte()) return message('Connectez-vous dans « Mon espace » pour utiliser les grilles d\'évaluation.');
  if (!acces || acces.role !== 'formateur') return message('Cette page est réservée aux formateurs.');
  try {
    [groupes, apprenants] = await Promise.all([
      api('/rest/v1/groupes?select=id,nom,formateur_id&order=nom'),
      api('/rest/v1/profils?select=id,nom_affiche,groupe_id,identifiant&role=eq.apprenant&order=nom_affiche')]);
    groupes = groupes.map(g => g.formateur_id && g.formateur_id !== EspaceFichiers.uid() ? Object.assign({}, g, { nom: g.nom + ' (partagée)' }) : g);      // classe partagée par un collègue
    const cleNom = a => { const i = String(a.identifiant || ''), p = i.indexOf('.'); return p > 0 ? i.slice(p + 1) : String(a.nom_affiche || ''); };      // le nom de famille complet est dans l'identifiant prenom.nom
    apprenants.sort((a, b) => String(cleNom(a)).localeCompare(String(cleNom(b)), 'fr', { sensitivity: 'base', numeric: true }) || String(a.nom_affiche).localeCompare(String(b.nom_affiche), 'fr'));
    await chargerListe();
  } catch (e) {
    return message(/grilles/.test(confirmerErreur(e)) ? 'La base n\'est pas à jour : lancez dans Supabase (SQL Editor) la dernière partie de supabase/schema.sql (grilles d\'évaluation).' : confirmerErreur(e));
  }
  $('vueListe').hidden = false;
  verifierDemande();
  window.addEventListener('storage', e => { if (e.key === 'mev:grille-ouvrir') { chargerListe().then(verifierDemande).catch(() => {}); } });
}
function verifierDemande() {
  let id = null; try { id = localStorage.getItem('mev:grille-ouvrir'); localStorage.removeItem('mev:grille-ouvrir'); } catch (e) { /* rien */ }
  const g = id && grilles.find(x => x.id === id);
  if (g) ouvrir(g);
}

// ------------------------------------------------------------------ liste des grilles
let stats = {};                                          // évaluations par grille (pour les moyennes affichées dans la liste)
async function chargerListe() {
  grilles = await api('/rest/v1/grilles?select=id,titre,cree_le,maj,data&order=maj.desc');
  try {
    const ev = await api('/rest/v1/grilles_evaluations?select=grille_id,apprenant_id,total,note,absent:data->>absent');
    stats = {}; ev.forEach(e => { (stats[e.grille_id] ||= []).push(e); });
  } catch (e) { stats = {}; }
  dessinerListe();
}
function moyenne(g, classeId) {                          // moyenne des élèves évalués (hors absents) ; classeId vide = tous
  const membres = new Set(apprenants.filter(a => !classeId || a.groupe_id === classeId).map(a => a.id));
  const ev = (stats[g.id] || []).filter(e => membres.has(e.apprenant_id)), ok = ev.filter(e => String(e.absent) !== 'true' && e.total != null);
  const abs = ev.length - ok.length, n = ok.length;
  return { n, abs, taille: classeId ? membres.size : null, total: n ? ok.reduce((a, e) => a + Number(e.total), 0) / n : null, note: n ? ok.reduce((a, e) => a + Number(e.note), 0) / n : null };
}
let filtreClasse = (() => { try { return localStorage.getItem('mev:grille-filtre') || ''; } catch (e) { return ''; } })();
// Une couleur par classe (stable : d'après la position de la classe dans la liste), pour les repérer d'un coup d'œil.
const COULEURS_CLASSES = ['#1565C0', '#C62828', '#2E7D32', '#EF6C00', '#6A1B9A', '#00838F', '#AD1457', '#5D4037', '#455A64', '#9E9D24'];
function couleurClasse(id) { const i = groupes.findIndex(x => x.id === id); return i < 0 ? '#607D8B' : COULEURS_CLASSES[i % COULEURS_CLASSES.length]; }
function teinterTitre() { const h = $('titre'), cl = G && classeDe(G); h.style.borderLeft = cl ? '8px solid ' + couleurClasse(cl) : ''; h.style.paddingLeft = cl ? '10px' : ''; chargerFiche(); }
function classeDe(g) { const d = g.data || {}, id = d.classe || arr(d.classes)[0]; return groupes.some(x => x.id === id) ? id : ''; }   // une seule classe par grille
const classesDe = g => classeDe(g) ? [classeDe(g)] : [];
function choisirFiltre(id) { filtreClasse = id; try { localStorage.setItem('mev:grille-filtre', id); } catch (e) { /* rien */ } dessinerListe(); }
function dessinerListe() {
  const L = $('liste'); L.innerHTML = '';
  if (filtreClasse && !groupes.some(x => x.id === filtreClasse)) filtreClasse = '';
  const fi = $('filtreInfo'); fi.innerHTML = '';
  if (filtreClasse) { const b = el('button', 'btn sec', 'Classe : ' + groupes.find(x => x.id === filtreClasse).nom + '  ✕'); b.type = 'button'; b.style.background = couleurClasse(filtreClasse); b.style.color = '#fff'; b.title = 'Afficher toutes les grilles'; b.onclick = () => choisirFiltre(''); fi.appendChild(b); }
  if (!grilles.length) { L.appendChild(el('p', 'vide', 'Aucune grille pour le moment. Importez un fichier .json ou envoyez une maquette depuis « Schémas de maquettes ».')); return; }
  const vues = grilles.filter(g => !filtreClasse || classeDe(g) === filtreClasse);
  if (!vues.length) { L.appendChild(el('p', 'vide', 'Aucune grille pour cette classe.')); return; }
  for (const g of vues) {
    const c = el('div', 'carte'), n = arr(g.data && g.data.sections).reduce((a, s) => a + arr(s.criteres).length, 0), NM = (g.data && g.data.noteMax) || 50, cl = classeDe(g);
    if (cl) { const bd = el('button', 'badge-classe', groupes.find(x => x.id === cl).nom); bd.type = 'button'; bd.style.background = couleurClasse(cl); c.style.borderLeft = '8px solid ' + couleurClasse(cl); bd.title = 'Afficher seulement les grilles de cette classe'; bd.onclick = () => choisirFiltre(cl); c.appendChild(bd); }
    c.appendChild(el('h3', null, g.titre));
    c.appendChild(el('p', null, n + ' critères · /' + fmt(NM) + ' · modifiée le ' + new Date(g.maj).toLocaleDateString('fr-FR')));
    const m = moyenne(g, cl), p = el('p', 'moy-l'); p.appendChild(el('b', null, 'Moyenne : '));
    p.appendChild(document.createTextNode(m.n ? fmt(m.total) + ' / ' + fmt(NM) + ' — ' + fmt(m.note) + ' / 20 (' + m.n + ' évalué' + (m.n > 1 ? 's' : '') + (m.taille ? ' sur ' + m.taille : '') + (m.abs ? ', ' + m.abs + ' absent' + (m.abs > 1 ? 's' : '') : '') + ')' : (m.abs ? m.abs + ' absent' + (m.abs > 1 ? 's' : '') + ', ' : '') + 'pas encore évaluée'));
    c.appendChild(p);
    const panneau = el('div', 'classes-choix'); panneau.hidden = true;
    const sel = document.createElement('select'); sel.setAttribute('aria-label', 'Classe de la grille');
    [['', 'Aucune classe'], ...groupes.map(x => [x.id, x.nom])].forEach(([v, t]) => { const o = el('option', null, t); o.value = v; sel.appendChild(o); });
    sel.value = cl; sel.onchange = () => attribuer(g, sel.value); panneau.appendChild(sel);
    const a = el('div', 'acts');
    const o = el('button', 'btn', 'Ouvrir'); o.type = 'button'; o.onclick = () => ouvrir(g);
    const at = el('button', 'btn sec', 'Classe…'); at.type = 'button'; at.title = 'Choisir la classe de cette grille'; at.onclick = () => { panneau.hidden = !panneau.hidden; };
    const rn = el('button', 'btn sec', 'Renommer'); rn.type = 'button'; rn.onclick = () => renommer(g);
    const d = el('button', 'btn danger', 'Supprimer'); d.type = 'button'; d.onclick = () => supprimerGrille(g);
    a.append(o, at, rn, d); c.append(panneau, a); L.appendChild(c);
  }
}
async function attribuer(g, id) {
  const data = Object.assign({}, g.data, { classe: id || null }); delete data.classes;
  try { await api('/rest/v1/grilles?id=eq.' + g.id, { methode: 'PATCH', corps: { data } }); g.data = data; dessinerListe(); } catch (e) { $('etatListe').textContent = confirmerErreur(e); }
}
async function renommer(g) {  const nom = prompt('Nom de la grille :', g.titre); if (nom === null) return;
  const t = nom.trim(); if (!t || t === g.titre) return;
  try { await api('/rest/v1/grilles?id=eq.' + g.id, { methode: 'PATCH', corps: { titre: t, maj: new Date().toISOString() } }); await chargerListe(); } catch (e) { $('etatListe').textContent = confirmerErreur(e); }
}
async function supprimerGrille(g) {
  if (!confirm('Supprimer la grille « ' + g.titre + ' » et toutes les évaluations des élèves associées ? Cette action est définitive.')) return;
  try { const r = await api('/rest/v1/grilles?id=eq.' + g.id, { methode: 'DELETE', entetes: { Prefer: 'return=representation' } }); if (Array.isArray(r) && !r.length) { $('etatListe').textContent = 'Seul le formateur qui a créé cette grille peut la supprimer.'; return; } await chargerListe(); } catch (e) { $('etatListe').textContent = confirmerErreur(e); }
}
async function importer(fichier) {
  try {
    const j = JSON.parse(await fichier.text());
    if (!j || !arr(j.sections).length) throw new Error('fichier de grille non reconnu (sections manquantes)');
    const titre = j.titre || fichier.name.replace(/\.json$/i, '');
    delete j.planImage; delete j.fichierSortie; delete j.fichierSortieHtml; delete j.nbEleves;
    const r = await api('/rest/v1/grilles', { methode: 'POST', corps: { formateur_id: EspaceFichiers.uid(), titre, data: j }, entetes: { Prefer: 'return=representation' } });
    await chargerListe(); $('etatListe').textContent = 'Grille importée.';
    const g = grilles.find(x => x.id === (r && r[0] && r[0].id)); if (g) ouvrir(g);
  } catch (e) { $('etatListe').textContent = 'Import impossible : ' + confirmerErreur(e); }
}

// ------------------------------------------------------------------ grille ouverte
function ouvrir(g) {
  G = g; D = g.data || {};
  NIV = arr(D.niveaux).length ? arr(D.niveaux) : NIVEAUX_DEFAUT;
  SECS = arr(D.sections).map(s => ({ titre: s.titre, criteres: arr(s.criteres) }));
  MALUS = Array.isArray(D.malus) ? D.malus : MALUS_DEFAUT;
  NOTEMAX = Number(D.noteMax) || 50; PLAF = D.plafond != null ? Number(D.plafond) : NOTEMAX / 4;
  const champs = (D.entete && arr(D.entete.champs)) || [];
  FIELDS = (champs.length ? champs : [{ id: 'date', label: 'Date', type: 'date', garder: true }, { id: 'evaluateur', label: 'Évaluateur', garder: true }])
    .filter(f => f.id !== 'nom' && f.id !== 'prenom');
  INFOS = (D.entete && arr(D.entete.infos)) || [];
  CR = []; SECS.forEach((s, si) => s.criteres.forEach(c => CR.push({ sec: si, texte: c.texte, max: Number(c.max), id: c.id || 'c' + (CR.length + 1) })));
  NC = CR.length;
  $('vueListe').hidden = true; $('vueGrille').hidden = false;
  construire();
  const sc = $('selClasse'); sc.innerHTML = '';
  const o0 = el('option', null, '— choisir la classe —'); o0.value = ''; sc.appendChild(o0);
  groupes.forEach(x => { const o = el('option', null, x.nom); o.value = x.id; sc.appendChild(o); });
  const derniere = (() => { try { return localStorage.getItem('mev:grille-classe'); } catch (e) { return null; } })();
  const cg = classeDe(G); sc.value = cg || ''; sc.hidden = $('lblClasse').hidden = !!cg;      // la classe est celle de la grille ; sans classe attribuée, le choix ici l'attribue
  remplirEleves(); eleve = null; cur = blanc(); evalExiste = false; remplirFormulaire(); majAffichage(); teinterTitre();
}
// État de la notation de chaque élève, affiché dans la liste déroulante : ✅ terminé · 🟠 en cours · ⚪ pas commencé · 🚫 absent
const ICONES = { fini: '✅', cours: '🟠', rien: '⚪', absent: '🚫' };
let statuts = {};
function statutDe(d) {
  d = d || {};
  if (d.absent) return 'absent';
  const lv = d.lv || {}, n = CR.filter(c => (lv[c.id] ?? -1) >= 0).length;
  if (NC > 0 && n === NC) return 'fini';
  return (n > 0 || d.elim || d.rem || Object.values(d.malus || {}).some(v => Number(v) > 0)) ? 'cours' : 'rien';
}
function majOptionEleve(id) {
  const o = [...$('selEleve').options].find(x => x.value === id), a = apprenants.find(x => x.id === id);
  if (o && a) o.textContent = ICONES[statuts[id] || 'rien'] + ' ' + a.nom_affiche + suffixeFiche(id);
}
async function chargerStatuts() {
  statuts = {}; if (!G) return;
  let evs = []; try { evs = await api('/rest/v1/grilles_evaluations?select=apprenant_id,data&grille_id=eq.' + G.id); } catch (e) { /* pas de statut */ }
  evs.forEach(e => { statuts[e.apprenant_id] = statutDe(e.data); });
  [...$('selEleve').options].forEach(o => { if (o.value) majOptionEleve(o.value); });
}
function remplirEleves() {
  const se = $('selEleve'); se.innerHTML = '';
  const o0 = el('option', null, '— choisir l\'élève (✅ terminé · 🟠 en cours · ⚪ à faire) —'); o0.value = ''; se.appendChild(o0);
  apprenants.filter(a => a.groupe_id === $('selClasse').value).forEach(a => { const o = el('option', null, ICONES[statuts[a.id] || 'rien'] + ' ' + a.nom_affiche + suffixeFiche(a.id)); o.value = a.id; se.appendChild(o); });
  se.value = ''; recap(); chargerMails(); chargerStatuts();
}
function blanc() {
  const r = { lv: {}, elim: false, absent: false, malus: {}, fields: {}, rem: '', photos: [], mesures: {} };
  FIELDS.forEach(f => { r.fields[f.id] = ''; });
  if ('date' in r.fields) r.fields.date = today();
  try { const m = JSON.parse(localStorage.getItem('mev:grille-garde') || '{}'); FIELDS.forEach(f => { if (f.garder && f.id !== 'date' && m[f.id]) r.fields[f.id] = m[f.id]; }); } catch (e) { /* rien */ }
  return r;
}
function calcul(r) {
  let brut = 0, remplis = 0; const sub = SECS.map(() => 0);
  CR.forEach((cr, i) => { const l = r.lv[cr.id] ?? -1; if (l >= 0) { const v = Math.round(CR[i].max * NIV[l].pct); brut += v; sub[CR[i].sec] += v; remplis++; } });
  let t = brut / 100, plafonne = false;
  if (r.elim && t > PLAF) { t = PLAF; plafonne = true; }
  // pénalités cumulables (pas d'EPI, poste non rangé…) : points retirés d'un coup sur le résultat final
  let penal = 0; const penalNoms = [];
  MALUS.forEach(m => { const n = Math.max(0, Math.floor(Number(r.malus && r.malus[m.id]) || 0)); if (n) { penal += (Number(m.pts) || 0) * n; penalNoms.push(m.label + (n > 1 ? ' ×' + n : '')); } });      // une pénalité peut se répéter (EPI oubliés plusieurs fois)
  t = Math.max(0, t - penal * NOTEMAX / 20);     // une pénalité s'exprime en points SUR 20 : −2 retire 2 points de la note finale, quel que soit le barème de la grille
  const total = Math.round(t * 2) / 2;
  return { total, note: Math.round(total / NOTEMAX * 20 * 2) / 2, plafonne, manquants: NC - remplis, sub, penal, penalNoms };
}
// pénalités proposées par défaut (modifiables avec « Modifier la grille »)
const MALUS_DEFAUT = [{ id: 'epi', label: 'Pas d\'EPI', pts: 2 }, { id: 'rangement', label: 'Poste non rangé', pts: 2 }];
let MALUS = MALUS_DEFAUT;
const ptsDe = (i, l) => Math.round(CR[i].max * NIV[l].pct) / 100;

function construire() {
  if (construite === G.id) { $('titre').textContent = G.titre; majPlan(); return; }
  construite = G.id; rows = []; secSubs = [];
  $('titre').textContent = G.titre; document.title = G.titre;
  const c = $('consigne'); c.innerHTML = ''; c.hidden = !D.consigne;
  if (D.consigne) { c.appendChild(el('b', null, 'Consigne : ')); c.appendChild(document.createTextNode(D.consigne)); }
  const ent = $('entete'); ent.innerHTML = '';
  const nom = el('div', 'info'); nom.appendChild(document.createTextNode('Élève')); nom.appendChild(el('span', null, '')); nom.id = 'enteteEleve'; ent.appendChild(nom);
  const cl = el('div', 'info'); cl.appendChild(document.createTextNode('Classe')); cl.appendChild(el('span', null, '')); cl.id = 'enteteClasse'; ent.appendChild(cl);
  FIELDS.forEach(f => {
    const lab = el('label'); lab.appendChild(el('span', null, f.label));
    const inp = document.createElement('input'); inp.type = f.type || 'text'; inp.id = 'f_' + f.id; inp.autocomplete = 'off';
    inp.addEventListener('input', () => { cur.fields[f.id] = inp.value; if (f.garder && f.id !== 'date') { try { const m = JSON.parse(localStorage.getItem('mev:grille-garde') || '{}'); m[f.id] = inp.value; localStorage.setItem('mev:grille-garde', JSON.stringify(m)); } catch (e) { /* rien */ } } modifie(); });
    lab.appendChild(inp); ent.appendChild(lab);
  });
  INFOS.forEach(it => { const d = el('div', 'info'); d.appendChild(document.createTextNode(it.label)); d.appendChild(el('span', null, it.valeur)); ent.appendChild(d); });
  const ex = $('explic'); ex.innerHTML = '';
  ex.appendChild(document.createTextNode((D.explication || 'Cochez le niveau atteint : les points se reportent automatiquement.') + ' '));
  for (let l = NIV.length - 1; l >= 0; l--) { if (!NIV[l].def) continue; ex.appendChild(el('b', null, NIV[l].nom)); ex.appendChild(document.createTextNode(' : ' + NIV[l].def + ' ')); }
  const th = document.querySelector('#grid thead'), tb = document.querySelector('#grid tbody'); th.innerHTML = ''; tb.innerHTML = '';
  const head = document.createElement('tr'); head.appendChild(el('th', 'crith', 'Critère')); head.appendChild(el('th', null, 'Max'));
  NIV.forEach((n, l) => { const t = el('th', 'lvh', n.nom); t.style.borderBottomColor = 'var(--c' + Math.min(l, 4) + ')'; head.appendChild(t); });
  head.appendChild(el('th', null, 'Points')); th.appendChild(head);
  $('grid').style.setProperty('--nl', NIV.length); const ncol = NIV.length + 3; let idx = 0;
  SECS.forEach((s, si) => {
    const tr = el('tr', 'sec'), td = el('td'); td.colSpan = ncol;
    const d = el('div', 'secrow'); d.appendChild(el('span', 'st', s.titre));
    const ss = el('span', 'ss'); d.appendChild(ss); secSubs[si] = ss; td.appendChild(d); tr.appendChild(td); tb.appendChild(tr);
    s.criteres.forEach(cr => {
      const i = idx++, r = el('tr', 'todo');
      r.appendChild(el('td', 'crit', cr.texte)); r.appendChild(el('td', 'max', fmt(Number(cr.max))));
      const tds = [];
      for (let l = 0; l < NIV.length; l++) {
        const cell = el('td', 'lv l' + Math.min(l, 4)); cell.dataset.i = i; cell.dataset.l = l;
        const b = el('button'); b.type = 'button'; b.setAttribute('aria-pressed', 'false');
        b.setAttribute('aria-label', cr.texte + ' : ' + NIV[l].nom + ', ' + fmt(ptsDe(i, l)) + ' points');
        b.appendChild(el('span', 'nm-niv', NIV[l].nom)); b.appendChild(el('span', 'g', '☐')); b.appendChild(el('span', 'p', fmt(ptsDe(i, l))));
        cell.appendChild(b); r.appendChild(cell); tds.push(cell);
      }
      const pt = el('td', 'pts'); r.appendChild(pt); tb.appendChild(r); rows[i] = { row: r, tds, pts: pt };
    });
  });
  // boutons de pénalités (rouges, cumulables)
  const mb = $('malusBtns'); mb.innerHTML = ''; $('malusBox').hidden = !MALUS.length;
  MALUS.forEach(m => {
    // un appui = une fois de plus ; le petit bouton « − » en retire une (erreur d'appui)
    const grp = el('div', 'malus-grp'), moins = el('button', 'malus-moins', '−'), b = el('button', 'malus-btn');
    moins.type = b.type = 'button'; moins.dataset.id = b.dataset.id = m.id; moins.title = 'Retirer une fois'; moins.setAttribute('aria-label', 'Retirer une fois : ' + m.label);
    const nb = () => Math.max(0, Math.floor(Number(cur.malus && cur.malus[m.id]) || 0));
    b.onclick = () => { if (!eleve || cur.absent) return; cur.malus = Object.assign({}, cur.malus); cur.malus[m.id] = nb() + 1; modifie(); };
    moins.onclick = () => { if (!eleve || cur.absent || !nb()) return; cur.malus = Object.assign({}, cur.malus); cur.malus[m.id] = nb() - 1; modifie(); };
    grp.append(moins, b); mb.appendChild(grp);
  });
  $('elimTxt').textContent = 'Critère éliminatoire : ' + (D.eliminatoire || 'faute grave de sécurité') + ' (note plafonnée à ' + fmt(PLAF) + '/' + fmt(NOTEMAX) + ')';
  document.querySelectorAll('.nm').forEach(n => { n.textContent = fmt(NOTEMAX); });
  const somme = CR.reduce((a, x) => a + x.max, 0);
  $('alert').hidden = Math.abs(somme - NOTEMAX) <= 0.001;
  if (!$('alert').hidden) $('alert').textContent = 'Attention : la somme des points des critères (' + fmt(somme) + ') est différente du total prévu (' + fmt(NOTEMAX) + ').';
  majPlan();
}
function majPlan() {
  const p = $('plan'); p.hidden = !D.plan; if (D.plan) $('planImg').src = D.plan;
}

// ------------------------------------------------------------------ affichage
function remplirFormulaire() {
  FIELDS.forEach(f => { const i = $('f_' + f.id); if (i) i.value = cur.fields[f.id] || ''; });
  $('elim').checked = !!cur.elim; $('rem').value = cur.rem || '';
  const a = apprenants.find(x => x.id === eleve), cl = groupes.find(x => x.id === $('selClasse').value);
  $('enteteEleve').lastChild.textContent = a ? a.nom_affiche : '—'; $('enteteClasse').lastChild.textContent = cl ? cl.nom : '—';
  dessinerPhotos();
}
function majAffichage() {
  const c = calcul(cur), absent = !!(eleve && cur.absent), actif = !!eleve && !absent;
  $('bAbsent').disabled = !eleve; $('bAbsent').hidden = absent; $('banAbsent').hidden = !absent;
  $('grid').style.opacity = actif ? '' : '.45'; $('grid').style.pointerEvents = actif ? '' : 'none';
  $('elim').disabled = !actif; $('rem').disabled = !actif; $('bPhoto').disabled = !actif;
  FIELDS.forEach(f => { const i = $('f_' + f.id); if (i) i.disabled = !actif; });
  rows.forEach((r, i) => {
    const lv = cur.lv[CR[i].id] ?? -1;
    r.tds.forEach((td, l) => { const on = lv === l; td.classList.toggle('on', on); td.firstChild.setAttribute('aria-pressed', on ? 'true' : 'false'); td.querySelector('.g').textContent = on ? '☒' : '☐'; });
    r.pts.textContent = lv >= 0 ? fmt(ptsDe(i, lv)) : ''; r.row.classList.toggle('todo', lv < 0);
  });
  const smax = SECS.map(() => 0); CR.forEach(x => { smax[x.sec] += x.max; });
  secSubs.forEach((s, si) => { s.textContent = fmt(c.sub[si] / 100) + ' / ' + fmt(smax[si]); });
  const l1 = 'TOTAL : ' + fmt(c.total) + ' / ' + fmt(NOTEMAX), l2 = 'Note : ' + fmt(c.note) + ' / 20';
  $('tot').textContent = absent ? 'ABSENT' : l1; $('note').textContent = absent ? '' : l2; $('cap').hidden = !c.plafonne || absent;
  $('fTot').textContent = l1; $('fNote').textContent = '— ' + l2; $('fCap').hidden = !c.plafonne;
  // pénalités : boutons enfoncés, pastille rouge à côté de la note, ligne rouge sous le total
  MALUS.forEach(m => {
    const b = document.querySelector('#malusBtns .malus-btn[data-id="' + m.id + '"]'), moins = document.querySelector('#malusBtns .malus-moins[data-id="' + m.id + '"]'); if (!b) return;
    const n = Math.max(0, Math.floor(Number(cur.malus && cur.malus[m.id]) || 0)), on = n > 0, pts = Number(m.pts) || 0;
    b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); b.disabled = !actif; moins.disabled = !actif || !on;
    b.textContent = (on ? '✔ ' : '⚠ ') + m.label + '  −' + fmt(pts) + (n > 1 ? '   ×' + n + ' = −' + fmt(pts * n) : '');
  });
  $('malusBar').hidden = !c.penal || absent; $('malusBar').textContent = '−' + fmt(c.penal) + ' pts sur 20';
  $('fMalus').hidden = !c.penal; $('fMalus').textContent = 'Pénalités : −' + fmt(c.penal) + ' point' + (c.penal > 1 ? 's' : '') + ' sur 20 (' + c.penalNoms.join(', ') + ')';
  majMail();
  $('miss').textContent = !actif ? 'Choisissez la classe puis l\'élève' : (c.manquants === 0 ? 'Tous les critères sont renseignés' : c.manquants + (c.manquants > 1 ? ' critères non renseignés' : ' critère non renseigné'));
}

// ------------------------------------------------------------------ enregistrement
function modifie() { majAffichage(); if (!eleve) return; statuts[eleve] = statutDe(cur); majOptionEleve(eleve); etat('Modifications non enregistrées…'); clearTimeout(timer); timer = setTimeout(enregistrer, 700); }
function enregistrer() {
  clearTimeout(timer); timer = null;
  if (!eleve || !G) return enCours;
  const id = eleve, gid = G.id, mien = cur;
  enCours = enCours.then(async () => {
    // fusion à 3 voies : on relit la version du serveur (modifiée peut-être depuis un autre appareil)
    // et on n'y applique que ce qui a changé ici depuis le dernier chargement/enregistrement.
    let serveur = null;
    try { const r = await api('/rest/v1/grilles_evaluations?select=data&grille_id=eq.' + gid + '&apprenant_id=eq.' + id); if (r && r[0]) serveur = r[0].data || {}; } catch (e) { /* on enregistre quand même */ }
    const fusion = serveur ? fusionner(serveur, baseEval, mien) : mien;
    const c = calcul(fusion), corps = { grille_id: gid, apprenant_id: id, formateur_id: EspaceFichiers.uid(), data: fusion, total: fusion.absent ? null : c.total, note: fusion.absent ? null : c.note, maj: new Date().toISOString() };
    await api('/rest/v1/grilles_evaluations?on_conflict=grille_id,apprenant_id', { methode: 'POST', corps, entetes: { Prefer: 'resolution=merge-duplicates,return=minimal' } });
    baseEval = JSON.parse(JSON.stringify(fusion));
    if (eleve === id && G && G.id === gid && cur === mien && JSON.stringify(fusion) !== JSON.stringify(mien) && !timer) {
      cur = Object.assign(blanc(), fusion); cur.lv = Object.assign({}, fusion.lv); cur.photos = arr(fusion.photos);
      remplirFormulaire(); majAffichage(); statuts[eleve] = statutDe(cur); majOptionEleve(eleve);
    }
  }).then(() => { evalExiste = true; etat('Enregistré ✓'); recap(); })
    .catch(e => etat('Enregistrement impossible : ' + confirmerErreur(e), true));
  return enCours;
}
let baseEval = {};
const egal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function fusionner(serveur, base, local) {
  const res = JSON.parse(JSON.stringify(serveur)), objet = v => v && typeof v === 'object' && !Array.isArray(v);
  new Set([...Object.keys(local), ...Object.keys(base || {})]).forEach(k => {
    const l = local[k], b = (base || {})[k];
    if (objet(l) && objet(res[k] === undefined ? {} : res[k])) {
      res[k] = res[k] || {};
      new Set([...Object.keys(l), ...Object.keys(objet(b) ? b : {})]).forEach(s => {
        const bs = objet(b) ? b[s] : undefined;
        if (!egal(l[s], bs)) { if (l[s] === undefined) delete res[k][s]; else res[k][s] = l[s]; }
      });
    } else if (!egal(l, b)) { if (l === undefined) delete res[k]; else res[k] = l; }
  });
  return res;
}
async function choisirEleve(id) {
  await enregistrer(); await enCours;
  eleve = id || null; cur = blanc(); evalExiste = false; baseEval = JSON.parse(JSON.stringify(cur));
  if (eleve) {
    try {
      const r = await api('/rest/v1/grilles_evaluations?select=data&grille_id=eq.' + G.id + '&apprenant_id=eq.' + eleve);
      if (r && r[0]) { const d = r[0].data || {}; cur = Object.assign(blanc(), d); cur.lv = Object.assign({}, d.lv); if (Array.isArray(d.levels) && !d.lv) d.levels.forEach((l, i) => { if (CR[i] && l >= 0) cur.lv[CR[i].id] = l; }); delete cur.levels; cur.photos = arr(d.photos); evalExiste = true; baseEval = JSON.parse(JSON.stringify(cur)); }
    } catch (e) { etat('Lecture impossible : ' + confirmerErreur(e), true); }
  }
  etat(eleve ? (evalExiste ? 'Évaluation retrouvée' : 'Nouvelle évaluation') : ''); remplirFormulaire(); majAffichage(); recap(); chargerEmail(); majBarreFiche();
}

// ------------------------------------------------------------------ récap de la classe
let recapTour = 0;   // le récap peut être relancé pendant qu'un précédent attend la base : seul le dernier remplit le tableau (sinon lignes en double)
async function recap() {
  const tour = ++recapTour;
  const tb = document.querySelector('#rtab tbody'), tf = document.querySelector('#rtab tfoot'); tb.innerHTML = ''; tf.innerHTML = '';
  const cls = $('selClasse').value; if (!G) return;
  const liste = apprenants.filter(a => a.groupe_id === cls);
  $('moy').textContent = '';
  if (!liste.length) { const e = document.createElement('tr'), d = el('td', null, 'Choisissez une classe.'); d.colSpan = 4; e.appendChild(d); tb.appendChild(e); return; }
  let ev = [];
  try { ev = await api('/rest/v1/grilles_evaluations?select=apprenant_id,total,note,absent:data->>absent,envoye_ent:data->>envoye_entreprise&grille_id=eq.' + G.id); } catch (e) { /* tableau vide */ }
  let ments = {}; try { (await api('/rest/v1/apprenants_mails?select=apprenant_id,email_entreprise')).forEach(m => { ments[m.apprenant_id] = m.email_entreprise; }); } catch (e) { /* colonne absente */ }
  if (choixEnt.grille !== G.id) { choixEnt.grille = G.id; choixEnt.v = {}; }
  if (tour !== recapTour) return;          // un récap plus récent a été lancé entre-temps
  tb.innerHTML = ''; tf.innerHTML = '';
  const par = {}; ev.forEach(x => { par[x.apprenant_id] = x; });
  let n = 0, st = 0, sn = 0, abs = 0;
  liste.forEach(a => {
    const e = par[a.id], absent = !!(e && String(e.absent) === 'true'), ok = !!e && !absent, tr = document.createElement('tr'); if (a.id === eleve) tr.className = 'cur';
    tr.appendChild(el('td', null, a.nom_affiche + (absent ? ' (absent)' : '')));
    tr.appendChild(el('td', 'n', ok ? fmt(Number(e.total)) : (absent ? 'Abs.' : '—'))); tr.appendChild(el('td', 'n', ok ? fmt(Number(e.note)) : (absent ? 'Abs.' : '—')));
    if (ok) { n++; st += Number(e.total); sn += Number(e.note); } else if (absent) abs++;
    tr.appendChild(caseEnt(a, ok, ments[a.id], e && e.envoye_ent));
    tr.onclick = () => { $('selEleve').value = a.id; choisirEleve(a.id); };
    tb.appendChild(tr);
  });
  const detail = n + ' évalué' + (n > 1 ? 's' : '') + (abs ? ', ' + abs + ' absent' + (abs > 1 ? 's' : '') : '') + ' sur ' + liste.length;
  if (n) {
    const m = document.createElement('tr'); m.className = 'moy'; m.appendChild(el('td', null, 'Moyenne de la classe (' + detail + ')')); m.appendChild(el('td', 'n', fmt(st / n))); m.appendChild(el('td', 'n', fmt(sn / n))); m.appendChild(el('td')); tf.appendChild(m);
    $('moy').textContent = 'Moyenne de la classe : ' + fmt(st / n) + ' / ' + fmt(NOTEMAX) + ' — ' + fmt(sn / n) + ' / 20 (' + detail + ')';
  }
  recap.donnees = liste.map(a => { const e = par[a.id], absent = !!(e && String(e.absent) === 'true'); return [a.nom_affiche, absent ? 'Absent' : (e ? fmt(Number(e.total)) : ''), absent ? 'Absent' : (e ? fmt(Number(e.note)) : '')]; });
  if (n) recap.donnees.push(['Moyenne', fmt(st / n), fmt(sn / n)]);
  majToutEnt();
}
// ---- colonne « Entreprise » du récap : cases à cocher des élèves dont l'entreprise recevra la grille (bouton « Envoyer à l'entreprise »)
// cochée par défaut si l'envoi est possible et pas encore fait ; le choix du formateur est gardé tant qu'on reste sur la grille
const choixEnt = { grille: null, v: {} };
function caseEnt(a, evalue, adresse, deja) {
  const td = el('td', 'n'), possible = evalue && !!adresse && mailOk(adresse);
  td.onclick = ev => ev.stopPropagation();
  if (!possible) { td.appendChild(el('span', null, '—')); td.title = !evalue ? 'Pas évalué ou absent' : 'Pas d\'adresse d\'entreprise (voir « E-mails des élèves de la classe »)'; td.style.color = '#999'; return td; }
  const c = document.createElement('input'); c.type = 'checkbox'; c.className = 'chkEnt'; c.value = a.id; c.style.cssText = 'width:20px;height:20px;cursor:pointer';
  c.checked = a.id in choixEnt.v ? choixEnt.v[a.id] : !deja; c.setAttribute('aria-label', 'Envoyer la grille de ' + a.nom_affiche + ' à son entreprise');
  c.onchange = () => { choixEnt.v[a.id] = c.checked; majToutEnt(); };
  td.title = adresse + (deja ? ' — déjà envoyé le ' + new Date(deja).toLocaleDateString('fr-FR') : '');
  td.appendChild(c); if (deja) { const d = el('span', null, ' ✓'); d.style.color = '#1d6b2f'; td.appendChild(d); }
  return td;
}
function majToutEnt() {
  const cs = Array.from(document.querySelectorAll('#rtab .chkEnt')), t = $('entToutR'), n = cs.filter(c => c.checked).length;
  if (t) { t.disabled = !cs.length; t.checked = !!cs.length && n === cs.length; t.indeterminate = n > 0 && n < cs.length; }
  $('bEntreprise').textContent = '📤 Envoyer à l\'entreprise' + (n ? ' (' + n + ')' : '');
}
function copier() {
  const lignes = ['Élève\tTotal /' + fmt(NOTEMAX) + '\tNote /20'].concat((recap.donnees || []).map(l => l.join('\t')));
  const fin = ok => { const s = $('copied'); s.textContent = ok ? 'Copié : collez dans Excel.' : 'Copie impossible.'; setTimeout(() => { s.textContent = ''; }, 3500); };
  navigator.clipboard.writeText(lignes.join('\n')).then(() => fin(true), () => fin(false));
}

// ------------------------------------------------------------------ images (photos de l'installation, plan)
function reduire(fichier, max, qualite) {
  return new Promise((ok, ko) => {
    const url = URL.createObjectURL(fichier), img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height)), cv = document.createElement('canvas');
      cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
      const x = cv.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, cv.width, cv.height); x.drawImage(img, 0, 0, cv.width, cv.height);
      URL.revokeObjectURL(url); cv.toBlob(b => b ? ok(b) : ko(new Error('image vide')), 'image/jpeg', qualite);
    };
    img.onerror = () => { URL.revokeObjectURL(url); ko(new Error('image illisible')); };
    img.src = url;
  });
}
const blobUrls = {};
async function urlPhoto(chemin) {
  if (blobUrls[chemin]) return blobUrls[chemin];
  const b = await api('/storage/v1/object/authenticated/fichiers/' + chemin, { blob: true });
  return (blobUrls[chemin] = URL.createObjectURL(b));
}
function dessinerPhotos() {
  const P = $('photos'); P.innerHTML = ''; $('figPhoto').classList.toggle('sans', !arr(cur.photos).length);
  arr(cur.photos).forEach(chemin => {
    const f = el('div', 'photo charge', 'Chargement…'); P.appendChild(f);
    urlPhoto(chemin).then(u => {
      f.className = 'photo'; f.innerHTML = '';
      const im = document.createElement('img'); im.src = u; im.alt = 'Photo de l\'installation'; im.onclick = () => agrandir(u);
      const x = el('button', null, '×'); x.type = 'button'; x.title = 'Supprimer la photo'; x.setAttribute('aria-label', 'Supprimer la photo');
      x.onclick = () => supprimerPhoto(chemin);
      const r = el('button', 'regle', '📏'); r.type = 'button'; r.title = 'Mesurer sur la photo (cotes des appareillages)'; r.setAttribute('aria-label', 'Mesurer sur la photo'); r.onclick = () => ouvrirMesure(chemin, u);
      f.append(im, x, r);
    }).catch(() => { f.textContent = 'Photo introuvable'; });
  });
}
async function ajouterPhotos(fichiers) {
  if (!eleve) return;
  etat('Envoi de la photo…');
  try {
    for (const f of fichiers) {
      const b = await reduire(f, 1600, 0.82), chemin = EspaceFichiers.uid() + '/grilles/' + G.id + '/' + eleve + '/' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5) + '.jpg';
      await api('/storage/v1/object/fichiers/' + chemin, { methode: 'POST', corps: b, entetes: { 'Content-Type': 'image/jpeg', 'x-upsert': 'true' } });
      cur.photos = arr(cur.photos).concat(chemin);
    }
    dessinerPhotos(); await enregistrer();
  } catch (e) { etat('Photo impossible : ' + confirmerErreur(e), true); }
}
async function supprimerPhoto(chemin) {
  if (!confirm('Supprimer cette photo ?')) return;
  try { await api('/storage/v1/object/fichiers', { methode: 'DELETE', corps: { prefixes: [chemin] } }); } catch (e) { /* déjà absente */ }
  cur.photos = arr(cur.photos).filter(p => p !== chemin); if (cur.mesures) delete cur.mesures[chemin]; dessinerPhotos(); enregistrer();
}
function agrandir(src) { $('lbImg').src = src; $('lightbox').classList.add('on'); }
async function changerPlan(fichier) {
  try {
    const b = await reduire(fichier, 1500, 0.85), url = await new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(b); });
    D = Object.assign({}, D, { plan: url }); G.data = D;
    await api('/rest/v1/grilles?id=eq.' + G.id, { methode: 'PATCH', corps: { data: D, maj: new Date().toISOString() } });
    majPlan(); $('plan').open = true;
  } catch (e) { etat('Plan impossible : ' + confirmerErreur(e), true); }
}

// ------------------------------------------------------------------ modification de la grille (critères, points, titres)
let B = null;                                                // brouillon en cours d'édition
const nid = () => 'n' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
const num = v => { const x = parseFloat(String(v).replace(',', '.')); return isFinite(x) && x >= 0 ? x : 0; };
const sommeSec = s => s.criteres.reduce((a, c) => a + num(c.max), 0);
async function editer() {
  await enregistrer(); await enCours;
  B = { titre: G.titre, consigne: D.consigne || '', eliminatoire: D.eliminatoire || '', plafond: PLAF, malus: MALUS.map(m => ({ id: m.id, label: m.label, pts: m.pts })),
        sections: SECS.map(s => ({ titre: s.titre, criteres: s.criteres.map((c, i) => ({ id: c.id || null, texte: c.texte, max: c.max })) })) };
  CR.forEach(c => { /* les identifiants des critères existants sont conservés : les évaluations déjà saisies restent valables */ });
  let k = 0; B.sections.forEach((s, si) => s.criteres.forEach((c, ci) => { c.id = CR[k++].id; }));
  $('corps').hidden = true; $('edition').hidden = false; $('bEdit').hidden = true; $('bPrint').hidden = true; $('bPlan').hidden = true; $('selClasse').disabled = true; $('selEleve').disabled = true;
  dessinerEdition();
}
function dessinerEdition() {
  const E = $('edition'); E.innerHTML = '';
  const h = el('h1', null, 'Modifier la grille'); E.appendChild(h);
  E.appendChild(el('p', 'hint', 'Les évaluations déjà saisies sont conservées : les critères gardés comptent toujours, ceux que vous supprimez disparaissent du calcul. Le total de la grille est la somme des points des critères ; la note reste sur 20.'));
  const g = el('div', 'ed-g');
  const champ = (lib, val, set, multi) => { const l = el('label', null, lib), i = document.createElement(multi ? 'textarea' : 'input'); if (!multi) i.type = 'text'; i.value = val; i.oninput = () => set(i.value); l.appendChild(i); g.appendChild(l); };
  champ('Titre de la grille', B.titre, v => { B.titre = v; });
  champ('Consigne', B.consigne, v => { B.consigne = v; }, true);
  champ('Faute éliminatoire (texte)', B.eliminatoire, v => { B.eliminatoire = v; }, true);
  E.appendChild(g);
  const tot = el('div', 'ed-tot'); const majTot = () => { const t = B.sections.reduce((a, s) => a + sommeSec(s), 0); tot.textContent = 'Total de la grille : ' + fmt(t) + ' points'; return t; };
  const pl = el('label', null, 'Note maximale si faute éliminatoire (en points)'); pl.style.cssText = 'font-size:12px;font-weight:bold;color:var(--bleu);display:flex;flex-direction:column;gap:3px;max-width:260px';
  const pi = document.createElement('input'); pi.type = 'number'; pi.step = '0.5'; pi.min = '0'; pi.value = B.plafond; pi.style.cssText = 'padding:6px;border:1px solid #8a8a8a;border-radius:4px'; pi.oninput = () => { B.plafond = num(pi.value); }; pl.appendChild(pi); E.appendChild(pl);
  // pénalités : un bouton rouge par ligne, cumulables, qui retirent leurs points d'un coup sur le résultat final
  const mh = el('h2', null, 'Pénalités (boutons rouges, cumulables)'); E.appendChild(mh);
  B.malus.forEach((m, mi) => {
    const r = el('div', 'ed-c'), ti = document.createElement('input'); ti.type = 'text'; ti.value = m.label; ti.setAttribute('aria-label', 'Intitulé de la pénalité'); ti.oninput = () => { m.label = ti.value; };
    const mx = document.createElement('input'); mx.type = 'number'; mx.step = '0.5'; mx.min = '0'; mx.value = m.pts; mx.title = 'Points retirés'; mx.setAttribute('aria-label', 'Points retirés'); mx.oninput = () => { m.pts = num(mx.value); };
    r.append(ti, mx, bouton('×', 'Supprimer la pénalité', () => { B.malus.splice(mi, 1); dessinerEdition(); }, true)); E.appendChild(r);
  });
  const am = el('button', 'btn sec', '+ Ajouter une pénalité'); am.type = 'button'; am.onclick = () => { B.malus.push({ id: nid(), label: '', pts: 1 }); dessinerEdition(); }; E.appendChild(am);
  B.sections.forEach((s, si) => {
    const box = el('div', 'ed-sec'), t = el('div', 'ed-t');
    const ti = document.createElement('input'); ti.type = 'text'; ti.value = s.titre; ti.setAttribute('aria-label', 'Titre de la section'); ti.oninput = () => { s.titre = ti.value; };
    const sp = el('span', 'hint', fmt(sommeSec(s)) + ' pts'); s.__sp = sp;
    t.append(ti, sp, bouton('↑', 'Monter la section', () => deplacer(B.sections, si, -1)), bouton('↓', 'Descendre la section', () => deplacer(B.sections, si, 1)), bouton('×', 'Supprimer la section', () => { if (!s.criteres.length || confirm('Supprimer cette section et ses critères ?')) { B.sections.splice(si, 1); dessinerEdition(); } }, true));
    box.appendChild(t);
    s.criteres.forEach((c, ci) => {
      const r = el('div', 'ed-c'), ta = document.createElement('textarea'); ta.value = c.texte; ta.setAttribute('aria-label', 'Texte du critère'); ta.oninput = () => { c.texte = ta.value; };
      const mx = document.createElement('input'); mx.type = 'number'; mx.step = '0.5'; mx.min = '0'; mx.value = c.max; mx.setAttribute('aria-label', 'Points'); mx.title = 'Points';
      mx.oninput = () => { c.max = num(mx.value); sp.textContent = fmt(sommeSec(s)) + ' pts'; majTot(); };
      r.append(ta, mx, bouton('↑', 'Monter', () => deplacer(s.criteres, ci, -1)), bouton('↓', 'Descendre', () => deplacer(s.criteres, ci, 1)), bouton('×', 'Supprimer le critère', () => { s.criteres.splice(ci, 1); dessinerEdition(); }, true));
      box.appendChild(r);
    });
    const a = el('button', 'btn sec', '+ Ajouter un critère'); a.type = 'button'; a.onclick = () => { s.criteres.push({ id: nid(), texte: '', max: 1 }); dessinerEdition(); };
    box.appendChild(a); E.appendChild(box);
  });
  const as = el('button', 'btn sec', '+ Ajouter une section'); as.type = 'button'; as.onclick = () => { B.sections.push({ titre: 'Nouvelle section', criteres: [{ id: nid(), texte: '', max: 1 }] }); dessinerEdition(); };
  E.appendChild(as); majTot(); E.appendChild(tot);
  const bar = el('div', 'toolbar'), ok = el('button', 'btn', 'Enregistrer la grille'), no = el('button', 'btn sec', 'Annuler');
  ok.type = no.type = 'button'; ok.onclick = enregistrerGrille; no.onclick = quitterEdition; bar.append(ok, no); E.appendChild(bar);
}
function bouton(txt, titre, f, danger) { const b = el('button', 'ed-b' + (danger ? ' x' : ''), txt); b.type = 'button'; b.title = titre; b.setAttribute('aria-label', titre); b.onclick = f; return b; }
function deplacer(liste, i, d) { const j = i + d; if (j < 0 || j >= liste.length) return; [liste[i], liste[j]] = [liste[j], liste[i]]; dessinerEdition(); }
function quitterEdition() {
  B = null; $('edition').hidden = true; $('corps').hidden = false; $('bEdit').hidden = false; $('bPrint').hidden = false; $('bPlan').hidden = false; $('selClasse').disabled = false; $('selEleve').disabled = false;
}
async function enregistrerGrille() {
  const sections = B.sections.map(s => {
    const criteres = s.criteres.filter(c => String(c.texte).trim()).map(c => ({ id: c.id || nid(), texte: String(c.texte).trim(), max: num(c.max) }));
    const p = criteres.reduce((a, c) => a + c.max, 0);
    return { titre: s.titre.replace(/:\s*[\d,.]+\s*points?\s*$/i, ': ' + fmt(p) + ' point' + (p > 1 ? 's' : '')), criteres };
  }).filter(s => s.criteres.length);
  if (!sections.length) { alert('La grille doit contenir au moins un critère.'); return; }
  const noteMax = sections.reduce((a, s) => a + s.criteres.reduce((b, c) => b + c.max, 0), 0);
  if (!(noteMax > 0)) { alert('Le total des points doit être supérieur à 0.'); return; }
  const titre = B.titre.trim() || G.titre;
  const malus = B.malus.filter(m => String(m.label).trim()).map(m => ({ id: m.id || nid(), label: String(m.label).trim(), pts: num(m.pts) }));
  const data = Object.assign({}, D, { consigne: B.consigne, eliminatoire: B.eliminatoire, plafond: Math.min(B.plafond, noteMax), noteMax, sections, malus });
  try {
    await api('/rest/v1/grilles?id=eq.' + G.id, { methode: 'PATCH', corps: { titre, data, maj: new Date().toISOString() } });
    G.titre = titre; G.data = data; construite = null; quitterEdition(); ouvrir(G); etat('Grille enregistrée ✓');
  } catch (e) { alert('Enregistrement impossible : ' + confirmerErreur(e)); }
}
// ------------------------------------------------------------------ envoi de la grille à l'apprenti par mail (fonction api/envoyer-grille.js)
let emailEnreg = '';
const mailOk = v => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
const esc = t => String(t == null ? '' : t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
async function chargerEmail() {
  $('emailEleve').value = ''; emailEnreg = '';
  if (eleve) { try { const r = await api('/rest/v1/apprenants_mails?select=email&apprenant_id=eq.' + eleve); if (r && r[0]) { $('emailEleve').value = r[0].email; emailEnreg = r[0].email; } } catch (e) { /* pas encore de table ou d'adresse */ } }
  majMail();
}
function majMail() {
  const ok = !!eleve && !cur.absent && mailOk($('emailEleve').value.trim());
  $('barreMail').classList.toggle('cache', !eleve); $('bMail').disabled = !ok;
  if (!$('etatMail').dataset.fige) $('etatMail').textContent = cur.envoye ? 'Dernier envoi le ' + new Date(cur.envoye).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '';
}
async function sauverEmail() {
  const v = $('emailEleve').value.trim(); if (!eleve || !mailOk(v) || v === emailEnreg) return;
  try {
    await api('/rest/v1/apprenants_mails?on_conflict=apprenant_id', { methode: 'POST', corps: { apprenant_id: eleve, formateur_id: EspaceFichiers.uid(), email: v, maj: new Date().toISOString() }, entetes: { Prefer: 'resolution=merge-duplicates,return=minimal' } });
    emailEnreg = v;
  } catch (e) { $('etatMail').dataset.fige = '1'; $('etatMail').textContent = 'Adresse non enregistrée : ' + (/apprenants_mails/.test(confirmerErreur(e)) ? 'la base n\'est pas à jour (voir supabase/schema.sql)' : confirmerErreur(e)); }
}
// Corps du mail : la grille complète, présentée comme sur le site (en-tête, niveaux cochés en couleur, points par section, total, remarques).
// Mise en page par tableaux et styles « en ligne » : seule façon d'être affichée de façon fiable par Outlook et les messageries.
const NIV_COUL = ['#f4b6b6', '#fcd5b4', '#fff2a8', '#d5ebc3', '#8fd19e'];
function corpsMail(rec, appId, pourEntreprise) {
  const c = calcul(rec), a = apprenants.find(x => x.id === appId), cl = groupes.find(x => x.id === (a && a.groupe_id)), f = rec.fields || {};
  const date = f.date ? new Date(f.date).toLocaleDateString('fr-FR') : '';
  const S = (css) => 'style="' + css + '"';
  const info = (lib, val) => '<td ' + S('padding:6px 10px;border:1px solid #bbb;background:#fafafa;vertical-align:top;width:33%') + '><div ' + S('font-size:11px;font-weight:bold;color:#1F2529;text-transform:uppercase') + '>' + esc(lib) + '</div><div ' + S('font-size:14px;padding-top:2px') + '>' + (esc(val) || '&nbsp;') + '</div></td>';
  const cases = [['Élève', a ? a.nom_affiche : ''], ['Classe', cl ? cl.nom : ''], ['Date', date]];
  FIELDS.forEach(ch => { if (ch.id !== 'date') cases.push([ch.label, f[ch.id] || '']); });
  INFOS.forEach(it => cases.push([it.label, it.valeur]));
  let entete = '<table width="100%" cellspacing="0" cellpadding="0" ' + S('border-collapse:collapse;margin:8px 0') + '>';
  for (let i = 0; i < cases.length; i += 3) { entete += '<tr>' + cases.slice(i, i + 3).map(x => info(x[0], x[1])).join('') + (cases.length - i < 3 ? '<td colspan="' + (3 - (cases.length - i)) + '" ' + S('border:1px solid #bbb;background:#fafafa') + '></td>' : '') + '</tr>'; }
  entete += '</table>';
  const th = (t, extra) => '<th ' + S('background:#1F2529;color:#fff;font-size:12px;padding:6px 4px;border:1px solid #fff;text-align:center;' + (extra || '')) + '>' + t + '</th>';
  let rows = '', i = 0;
  const smax = SECS.map(() => 0); CR.forEach(x => { smax[x.sec] += x.max; });
  SECS.forEach((s, si) => {
    rows += '<tr><td colspan="' + (NIV.length + 3) + '" ' + S('background:#dddedf;font-weight:bold;padding:6px 8px;font-size:13px;border:1px solid #999') + '>' + esc(s.titre) + ' <span ' + S('float:right;color:#1F2529') + '>' + fmt(c.sub[si] / 100) + ' / ' + fmt(smax[si]) + '</span></td></tr>';
    s.criteres.forEach(() => {
      const cr = CR[i], lv = rec.lv[cr.id] ?? -1;
      rows += '<tr><td ' + S('border:1px solid #999;padding:5px 8px;font-size:13px') + '>' + esc(cr.texte) + '</td><td ' + S('border:1px solid #999;text-align:center;font-weight:bold;font-size:13px') + '>' + fmt(cr.max) + '</td>';
      NIV.forEach((n, l) => {
        const on = lv === l;
        rows += '<td ' + S('border:1px solid #999;text-align:center;padding:4px 2px;font-size:12px;width:64px;' + (on ? 'background:' + NIV_COUL[Math.min(l, 4)] + ';font-weight:bold;color:#000' : 'color:#555')) + '><div ' + S('font-size:17px;line-height:18px') + '>' + (on ? '&#9746;' : '&#9744;') + '</div>' + fmt(ptsDe(i, l)) + '</td>';
      });
      rows += '<td ' + S('border:1px solid #999;text-align:center;font-weight:bold;color:#1F2529;font-size:14px;width:48px') + '>' + (lv >= 0 ? fmt(ptsDe(i, lv)) : '') + '</td></tr>';
      i++;
    });
  });
  const legende = NIV.filter(n => n.def).map(n => '<b>' + esc(n.nom) + '</b> : ' + esc(n.def)).join(' ');
  return '<div ' + S('font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#1b1b1b;max-width:820px') + '>'
    + (pourEntreprise
      ? '<p ' + S('white-space:pre-wrap') + '>' + esc(String(pourEntreprise.texte || '').replace(/\{apprenti\}/g, a ? a.nom_affiche : '').replace(/\{classe\}/g, cl ? cl.nom : '').replace(/\{tp\}/g, G.titre || '')).replace(/\r?\n/g, '<br>') + '</p>'
      :'<p>Bonjour ' + esc(a ? a.nom_affiche : '') + ',</p><p>Voici votre évaluation pratique, présentée comme la grille remplie pendant l\'épreuve. Les cases cochées indiquent le niveau atteint pour chaque critère.</p>')
    + '<h2 ' + S('color:#1F2529;font-size:20px;margin:14px 0 6px;padding-bottom:6px;border-bottom:4px solid #23704A') + '>' + esc(G.titre) + '</h2>'
    + entete
    + (D.consigne ? '<p ' + S('margin:8px 0;padding:8px 12px;border-left:6px solid #23704A;background:#f3f6f8') + '><b>Consigne :</b> ' + esc(D.consigne) + '</p>' : '')
    + '<p ' + S('font-size:12.5px;margin:8px 0') + '>' + legende + '</p>'
    + '<table width="100%" cellspacing="0" cellpadding="0" ' + S('border-collapse:collapse') + '><thead><tr>' + th('Critère', 'text-align:left;padding-left:8px') + th('Max') + NIV.map((n, l) => th(esc(n.nom), 'border-bottom:5px solid ' + NIV_COUL[Math.min(l, 4)])).join('') + th('Points') + '</tr></thead><tbody>' + rows + '</tbody></table>'
    + '<p ' + S('margin:10px 0;padding:8px 12px;border:2px solid #b00020;border-radius:6px;background:#fff6f6;font-size:13px') + '>' + (rec.elim ? '&#9746;' : '&#9744;') + ' <b>Critère éliminatoire :</b> ' + esc(D.eliminatoire || 'faute grave de sécurité') + ' (note plafonnée à ' + fmt(PLAF) + ' / ' + fmt(NOTEMAX) + ')</p>'
    + (c.penal ? '<p ' + S('margin:10px 0;padding:8px 12px;border:2px solid #b00020;border-radius:6px;background:#b00020;color:#fff;font-size:16px;font-weight:bold') + '>Pénalités : &minus;' + fmt(c.penal) + ' point' + (c.penal > 1 ? 's' : '') + ' sur 20 (' + esc(c.penalNoms.join(', ')) + ')</p>' : '')
    + '<p ' + S('margin:12px 0;padding:10px 12px;border:2px solid #1F2529;border-radius:6px;font-size:20px;font-weight:bold;color:#1F2529') + '>TOTAL : ' + fmt(c.total) + ' / ' + fmt(NOTEMAX) + ' &mdash; Note : ' + fmt(c.note) + ' / 20' + (c.plafonne ? ' <span ' + S('font-size:13px;color:#b00020') + '>(plafonnée)</span>' : '') + '</p>'
    + (rec.rem ? '<p><b>Remarques</b><br>' + esc(rec.rem).replace(/\n/g, '<br>') + '</p>' : '')
    + (pourEntreprise      // mail à l'entreprise : le texte du formateur (en haut) contient déjà la formule de politesse
      ? ((arr(rec.photos).length || D.plan) ? '<p ' + S('font-size:12.5px;color:#555') + '>La photo de l\'installation et le plan de la maquette sont en pièces jointes.</p>' : '') + '</div>'
      : '<p>' + ((arr(rec.photos).length || D.plan) ? 'La photo de votre installation et le plan de la maquette sont en pièces jointes. ' : '') + 'Pour toute question, répondez à ce message.</p>'
        + '<p>Cordialement' + (f.evaluateur ? ',<br>' + esc(f.evaluateur) : '') + '</p></div>');
}
const versBase64 = blob => new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(String(r.result).replace(/^data:[^,]*,/, '')); r.onerror = () => ko(new Error('lecture de la photo impossible')); r.readAsDataURL(blob); });
// ---- fiches de dépannage jointes par l'élève au TP : ajoutées au mail (texte + tableau des tests), schéma en image jointe
async function depannagesPour(appId) {
  if (typeof demandeFiche === 'undefined' || !demandeFiche) return [];
  try { return await api('/rest/v1/fiches_depannage?select=titre,data,joint_le&demande_id=eq.' + demandeFiche.id + '&apprenant_id=eq.' + appId + '&order=joint_le.asc') || []; } catch (e) { return []; }
}
function htmlDepannage(f, n, avecImage) {
  const d = FicheDep.normaliser(f.data), S = css => 'style="' + css + '"';
  const bloc = (titre, txt) => '<p ' + S('margin:8px 0 2px;font-weight:bold;color:#003566') + '>' + titre + '</p><p ' + S('margin:0 0 6px;white-space:pre-wrap') + '>' + (esc(txt) || '<i>non rempli</i>') + '</p>';
  const td = t => '<td ' + S('border:1px solid #999;padding:4px 6px;font-size:13px') + '>' + (esc(t) || '&nbsp;') + '</td>';
  const tests = d.tests.filter(l => Object.values(l).some(v => String(v || '').trim()));
  const tab = tests.length ? '<table cellspacing="0" cellpadding="0" ' + S('border-collapse:collapse;width:100%;margin:4px 0') + '><tr>' + ['Élément testé', 'Point 1', 'Point 2', 'Appareil', 'Valeur attendue', 'Valeur mesurée'].map(h => '<th ' + S('background:#455A64;color:#fff;font-size:12px;padding:5px;border:1px solid #fff;text-align:left') + '>' + h + '</th>').join('') + '</tr>'
    + tests.map(l => '<tr>' + [l.e, l.p1, l.p2, l.app, l.att, l.mes].map(td).join('') + '</tr>').join('') + '</table>' : '<p><i>Aucun test noté.</i></p>';
  return '<div ' + S('font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#1b1b1b;max-width:820px;margin-top:22px;padding-top:12px;border-top:4px solid #003566') + '>'
    + '<h2 ' + S('font-size:18px;margin:0 0 6px;color:#003566') + '>Fiche de dépannage ' + n + ' : ' + esc(f.titre) + '</h2>'
    + bloc('Remarque visuelle', d.remarque)
    + '<p ' + S('margin:8px 0 2px;font-weight:bold;color:#003566') + '>Schéma du circuit remis en cause</p><p ' + S('margin:0 0 6px') + '>' + (d.schema ? (avecImage ? 'Voir l\'image jointe « schema-depannage-' + n + '.png ».' : 'Schéma visible dans la fiche (Mon espace).') : '<i>aucun schéma</i>') + '</p>'
    + bloc('Pourquoi ce circuit et pas un autre ?', d.pourquoi)
    + '<p ' + S('margin:8px 0 2px;font-weight:bold;color:#003566') + '>Tests sous tension</p>' + tab
    + bloc('Conclusion', d.conclusion) + '</div>';
}
// image PNG du schéma : le bac à sable l'affiche dans un cadre caché, ses couleurs sont recopiées dans le dessin avant conversion
function imageSchema(spec) {
  return new Promise(ok => {
    const fr = document.createElement('iframe'); fr.style.cssText = 'position:fixed;left:-3000px;top:0;width:1100px;height:900px;border:0'; fr.src = 'schemas-electriques.html?bac=1';
    const fin = v => { fr.remove(); ok(v); };
    const delai = setTimeout(() => fin(null), 15000);
    fr.onload = () => setTimeout(() => {
      try {
        const w = fr.contentWindow; w.sandboxBoard.voir(spec);
        setTimeout(() => {
          try {
            const svg = w.document.getElementById('sandbox-svg'), copie = svg.cloneNode(true);
            const src = svg.querySelectorAll('*'), dst = copie.querySelectorAll('*');
            src.forEach((e, i) => { const cs = w.getComputedStyle(e); ['fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'opacity', 'font-family', 'font-size', 'font-weight', 'display', 'visibility'].forEach(p => dst[i].style.setProperty(p, cs.getPropertyValue(p))); });
            const vb = (svg.getAttribute('viewBox') || '0 0 640 460').split(/\s+/).map(Number);
            copie.setAttribute('width', vb[2]); copie.setAttribute('height', vb[3]); copie.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
            const img = new Image();
            img.onload = () => { const c = document.createElement('canvas'), k = 2; c.width = vb[2] * k; c.height = vb[3] * k; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height); clearTimeout(delai); fin(c.toDataURL('image/png').replace(/^data:[^,]*,/, '')); };
            img.onerror = () => { clearTimeout(delai); fin(null); };
            img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(copie));
          } catch (e) { clearTimeout(delai); fin(null); }
        }, 400);
      } catch (e) { clearTimeout(delai); fin(null); }
    }, 300);
    document.body.appendChild(fr);
  });
}
// Envoie le mail d'un apprenant (pièces jointes : photos de l'installation et plan). Lève une erreur claire en cas d'échec.
async function envoyerPour(appId, rec, pourEntreprise) {
  const pieces = []; let k = 1;
  for (const chemin of arr(rec.photos)) pieces.push({ nom: 'photo-installation-' + (k++) + '.jpg', contenu: await versBase64(await api('/storage/v1/object/authenticated/fichiers/' + chemin, { blob: true })) });
  if (D.plan) pieces.push({ nom: 'plan-maquette.jpg', contenu: String(D.plan).replace(/^data:[^,]*,/, '') });
  // fiches de dépannage jointes au TP par l'élève
  let html = corpsMail(rec, appId, pourEntreprise);
  const deps = await depannagesPour(appId);
  for (let n = 1; n <= deps.length; n++) {
    const f = deps[n - 1], d = FicheDep.normaliser(f.data), img = d.schema ? await imageSchema(d.schema) : null;
    if (img) pieces.push({ nom: 'schema-depannage-' + n + '.png', contenu: img });
    html += htmlDepannage(f, n, !!img);
  }
  const nomA = (apprenants.find(x => x.id === appId) || {}).nom_affiche || '';
  const corps = JSON.stringify({ apprenant_id: appId, grille_id: G.id, destinataire: pourEntreprise ? 'entreprise' : 'apprenant', sujet: pourEntreprise ? (pourEntreprise.sujet || 'Évaluation pratique : {apprenti}').replace(/\{apprenti\}/g, nomA).replace(/\{tp\}/g, G.titre || '') : 'Évaluation pratique : ' + G.titre, html, pieces });
  for (let essai = 0; essai < 3; essai++) {
    const jeton = await EspaceFichiers.jeton(); if (!jeton) throw new Error('session expirée : reconnectez-vous');
    const r = await fetch('/api/envoyer-grille', { method: 'POST', headers: { Authorization: 'Bearer ' + jeton, 'Content-Type': 'application/json' }, body: corps });
    let j = {}; try { j = await r.json(); } catch (e) { /* réponse non JSON */ }
    if (r.ok) return j;
    if (r.status === 429 || /rate|too many/i.test(j.erreur || '')) { await new Promise(ok => setTimeout(ok, 1500)); continue; }      // trop d'envois rapprochés : on patiente
    throw new Error(j.erreur || 'erreur ' + r.status);
  }
  throw new Error('trop d\'envois rapprochés, réessayez dans un instant');
}
async function envoyerMail() {
  const v = $('emailEleve').value.trim(), st = $('etatMail'); st.dataset.fige = '';
  if (!eleve || cur.absent || !mailOk(v)) return;
  if (!confirm('Envoyer la grille de ' + (apprenants.find(x => x.id === eleve) || {}).nom_affiche + ' à ' + v + ' ?')) return;
  $('bMail').disabled = true; st.dataset.fige = '1'; st.textContent = 'Envoi en cours…';
  try {
    await sauverEmail(); if (emailEnreg !== v) throw new Error('adresse non enregistrée');
    await enregistrer(); await enCours;
    await envoyerPour(eleve, cur);
    cur.envoye = new Date().toISOString(); st.dataset.fige = ''; await enregistrer(); majMail(); etat('Grille envoyée à ' + v + ' ✓');
  } catch (e) { st.textContent = 'Envoi impossible : ' + confirmerErreur(e); st.style.color = '#b00020'; setTimeout(() => { st.style.color = ''; st.dataset.fige = ''; majMail(); }, 8000); }
  majMail();
}
// Envoi à toute la classe : élèves évalués, présents, avec une adresse. Les absents, les non évalués et les élèves sans adresse sont laissés de côté et listés.
async function envoyerClasse() {
  const cls = $('selClasse').value, liste = apprenants.filter(a => a.groupe_id === cls), st = $('etatClasse'), btn = $('bClasse');
  if (!liste.length || !G) return;
  await enregistrer(); await enCours;
  btn.disabled = true; st.textContent = 'Préparation…';
  try {
    const [evs, ms] = await Promise.all([api('/rest/v1/grilles_evaluations?select=apprenant_id,data&grille_id=eq.' + G.id), api('/rest/v1/apprenants_mails?select=apprenant_id,email').catch(() => [])]);
    const ev = {}; evs.forEach(e => { ev[e.apprenant_id] = e.data || {}; }); const adr = {}; ms.forEach(m => { adr[m.apprenant_id] = m.email; });
    const aEnvoyer = [], ignores = [];
    liste.forEach(a => {
      const d = ev[a.id];
      if (!d) ignores.push(a.nom_affiche + ' (pas évalué)');
      else if (d.absent) ignores.push(a.nom_affiche + ' (absent)');
      else if (!adr[a.id] || !mailOk(adr[a.id])) ignores.push(a.nom_affiche + ' (pas d\'adresse)');
      else aEnvoyer.push(a);
    });
    if (!aEnvoyer.length) { st.textContent = 'Aucun élève à qui envoyer.' + (ignores.length ? ' Ignorés : ' + ignores.join(', ') + '.' : ''); return; }
    const deja = aEnvoyer.filter(a => ev[a.id].envoye), nouveaux = aEnvoyer.filter(a => !ev[a.id].envoye);
    let cibles = aEnvoyer;
    if (deja.length && !confirm(deja.length + ' élève' + (deja.length > 1 ? 's ont' : ' a') + ' déjà reçu la grille (' + deja.map(a => a.nom_affiche).join(', ') + ').\n\nOK : leur renvoyer aussi la grille.\nAnnuler : l\'envoyer seulement aux ' + nouveaux.length + ' autre' + (nouveaux.length > 1 ? 's' : '') + '.')) cibles = nouveaux;
    if (!cibles.length) { st.textContent = 'Tous les élèves ont déjà reçu la grille.'; return; }
    if (!confirm('Envoyer la grille à ' + cibles.length + ' élève' + (cibles.length > 1 ? 's' : '') + ' de la classe ?\n\n' + cibles.map(a => '• ' + a.nom_affiche + ' : ' + adr[a.id]).join('\n') + (ignores.length ? '\n\nNe recevront pas la grille :\n' + ignores.map(x => '• ' + x).join('\n') : ''))) { st.textContent = ''; return; }
    let ok = 0; const echecs = [];
    for (const a of cibles) {
      st.textContent = 'Envoi ' + (ok + echecs.length + 1) + ' / ' + cibles.length + ' : ' + a.nom_affiche + '…';
      try {
        const d = ev[a.id], rec = Object.assign(blanc(), d); rec.lv = Object.assign({}, d.lv); rec.photos = arr(d.photos);
        await envoyerPour(a.id, rec); ok++;
        rec.envoye = new Date().toISOString();
        await api('/rest/v1/grilles_evaluations?grille_id=eq.' + G.id + '&apprenant_id=eq.' + a.id, { methode: 'PATCH', corps: { data: Object.assign({}, d, { envoye: rec.envoye }) } }).catch(() => {});
        if (a.id === eleve) { cur.envoye = rec.envoye; majMail(); }
      } catch (e) { echecs.push(a.nom_affiche + ' (' + confirmerErreur(e) + ')'); }
      await new Promise(r => setTimeout(r, 700));      // le service d'envoi limite le rythme
    }
    st.style.color = echecs.length ? '#b00020' : '#1d6b2f';
    st.textContent = ok + ' mail' + (ok > 1 ? 's' : '') + ' envoyé' + (ok > 1 ? 's' : '') + (echecs.length ? ' · échec : ' + echecs.join(' ; ') : ' ✓') + (ignores.length ? ' · ignorés : ' + ignores.join(', ') : '');
    recap();
  } catch (e) { st.style.color = '#b00020'; st.textContent = 'Envoi impossible : ' + confirmerErreur(e); }
  finally { btn.disabled = false; setTimeout(() => { st.style.color = ''; }, 20000); }
}
// Fenêtre « texte du mail aux entreprises » : objet et message modifiables (texte proposé, ou le dernier utilisé),
// {apprenti}, {classe} et {tp} sont remplacés pour chaque mail. Renvoie { sujet, texte } ou null si on annule.
const TEXTE_ENT = 'Bonjour,\n\nVoici l\'évaluation pratique de votre apprenti(e) {apprenti} ({classe}), réalisée au CFA sur le TP « {tp} ». Les cases cochées indiquent le niveau atteint pour chaque critère.\n\nPour toute question, n\'hésitez pas à répondre à ce message.\n\nCordialement,';
const SUJET_ENT = 'Évaluation pratique de {apprenti} : {tp}';
function texteEntreprise(cibles, adr, ignores, ev) {
  return new Promise(fin => {
    let memo = {}; try { memo = JSON.parse(localStorage.getItem('mev:texte-entreprise') || '{}') || {}; } catch (e) { memo = {}; }
    const voile = document.createElement('div');
    voile.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:9999;display:flex;align-items:flex-start;justify-content:center;overflow:auto;padding:16px';
    const b = document.createElement('div'); b.setAttribute('role', 'dialog'); b.setAttribute('aria-label', 'Texte du mail aux entreprises');
    b.style.cssText = 'background:#fff;border-radius:10px;max-width:680px;width:100%;padding:16px 18px;font-family:Arial,sans-serif;box-shadow:0 8px 30px rgba(0,0,0,.3)';
    b.innerHTML = '<h2 style="margin:0 0 8px;color:#003566;font-size:20px">📤 Mail aux entreprises</h2>'
      + '<label style="font-weight:bold;display:block;margin-top:6px">Objet</label><input id="entSujet" style="width:100%;box-sizing:border-box;padding:8px;border:2px solid #003566;border-radius:6px;font-size:15px">'
      + '<label style="font-weight:bold;display:block;margin-top:10px">Message (au-dessus de la grille)</label><textarea id="entTexte" rows="10" style="width:100%;box-sizing:border-box;padding:8px;border:2px solid #003566;border-radius:6px;font:15px Arial,sans-serif;resize:vertical"></textarea>'
      + '<p class="hint" style="margin:4px 0 8px">{apprenti}, {classe} et {tp} sont remplacés par le nom de l\'apprenti, la classe et le TP dans chaque mail. <button type="button" id="entDefaut" class="btn sec" style="padding:2px 8px;min-height:0">Remettre le texte proposé</button></p>'
      + '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:6px"><b>À qui envoyer ?</b><button type="button" class="btn sec" id="entTous" style="padding:2px 8px;min-height:0">Tout cocher</button><button type="button" class="btn sec" id="entAucun" style="padding:2px 8px;min-height:0">Tout décocher</button></div>'
      + '<ul id="entListe" style="margin:6px 0;padding:0;list-style:none;font-size:15px;max-height:40vh;overflow:auto;border:1px solid #dddedf;border-radius:6px"></ul>'
      + '<div style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px;flex-wrap:wrap"><button type="button" class="btn sec" id="entAnnuler">Annuler</button><button type="button" class="btn" id="entOk" style="background:#003566;border-color:#003566;color:#fff">Envoyer</button></div>';
    voile.appendChild(b); document.body.appendChild(voile);
    const q = s => b.querySelector(s);
    q('#entSujet').value = memo.sujet || SUJET_ENT; q('#entTexte').value = memo.texte || TEXTE_ENT;
    const ul = q('#entListe');
    cibles.forEach(a => {
      const li = document.createElement('li'), lab = document.createElement('label'), c = document.createElement('input'), deja = ev && ev[a.id] && ev[a.id].envoye_entreprise;
      li.style.cssText = 'border-bottom:1px solid #eee'; lab.style.cssText = 'display:flex;gap:10px;align-items:center;padding:8px 10px;cursor:pointer';
      c.type = 'checkbox'; c.value = a.id; c.checked = true; c.style.cssText = 'width:22px;height:22px;flex:none';
      const t = document.createElement('span'); t.innerHTML = '<b>' + esc(a.nom_affiche) + '</b> → ' + esc(adr[a.id]) + (deja ? ' <span style="color:#b26a00">(déjà envoyé le ' + new Date(deja).toLocaleDateString('fr-FR') + ')</span>' : '');
      lab.append(c, t); li.appendChild(lab); ul.appendChild(li);
    });
    ignores.forEach(x => { const li = document.createElement('li'); li.style.cssText = 'color:#777;padding:6px 10px 6px 42px;border-bottom:1px solid #eee'; li.textContent = 'Impossible : ' + x; ul.appendChild(li); });
    const coches = () => Array.from(ul.querySelectorAll('input:checked')).map(c => c.value);
    const majBouton = () => { const n = coches().length; q('#entOk').textContent = n ? 'Envoyer (' + n + ' mail' + (n > 1 ? 's' : '') + ')' : 'Cochez au moins un élève'; q('#entOk').disabled = !n; };
    ul.onchange = majBouton;
    q('#entTous').onclick = () => { ul.querySelectorAll('input').forEach(c => { c.checked = true; }); majBouton(); };
    q('#entAucun').onclick = () => { ul.querySelectorAll('input').forEach(c => { c.checked = false; }); majBouton(); };
    const fermer = v => { voile.remove(); fin(v); };
    q('#entDefaut').onclick = () => { q('#entSujet').value = SUJET_ENT; q('#entTexte').value = TEXTE_ENT; };
    q('#entAnnuler').onclick = () => fermer(null);
    q('#entOk').onclick = () => {
      const sujet = q('#entSujet').value.trim(), texte = q('#entTexte').value.trim();
      if (!sujet || !texte) { (sujet ? q('#entTexte') : q('#entSujet')).style.borderColor = '#b00020'; return; }
      try { localStorage.setItem('mev:texte-entreprise', JSON.stringify({ sujet, texte })); } catch (e) { /* rien */ }
      const choisis = coches(); if (!choisis.length) return;
      fermer({ sujet, texte, choisis });
    };
    majBouton(); q('#entTexte').focus();
  });
}
// Envoi aux entreprises : chaque entreprise (tuteur) reçoit la grille de SON apprenti uniquement, jamais le récapitulatif de la classe.
async function envoyerEntreprises() {
  const cls = $('selClasse').value, liste = apprenants.filter(a => a.groupe_id === cls), st = $('etatEntreprise'), btn = $('bEntreprise');
  if (!liste.length || !G) { st.textContent = 'Choisissez d\'abord une classe.'; return; }
  await enregistrer(); await enCours;
  btn.disabled = true; st.style.color = ''; st.textContent = 'Préparation…';
  try {
    let ms = [];
    try { ms = await api('/rest/v1/apprenants_mails?select=apprenant_id,email_entreprise'); }
    catch (e) { throw new Error(/email_entreprise/.test(confirmerErreur(e)) ? 'la base n\'est pas à jour (lancer supabase/mail-entreprise.sql dans Supabase)' : confirmerErreur(e)); }
    const evs = await api('/rest/v1/grilles_evaluations?select=apprenant_id,data&grille_id=eq.' + G.id);
    const ev = {}; evs.forEach(e => { ev[e.apprenant_id] = e.data || {}; }); const adr = {}; ms.forEach(m => { adr[m.apprenant_id] = m.email_entreprise; });
    const aEnvoyer = [], ignores = [];
    liste.forEach(a => {
      const d = ev[a.id];
      if (!d) ignores.push(a.nom_affiche + ' (pas évalué)');
      else if (d.absent) ignores.push(a.nom_affiche + ' (absent)');
      else if (!adr[a.id] || !mailOk(adr[a.id])) ignores.push(a.nom_affiche + ' (pas d\'adresse d\'entreprise)');
      else aEnvoyer.push(a);
    });
    if (!aEnvoyer.length) { st.textContent = 'Aucune entreprise à qui envoyer.' + (ignores.length ? ' Ignorés : ' + ignores.join(', ') + '.' : '') + ' Les adresses se saisissent dans « E-mails des élèves de la classe ».'; return; }
    // les élèves cochés dans la colonne « Entreprise » du récap
    const coches = Array.from(document.querySelectorAll('#rtab .chkEnt:checked')).map(c => c.value);
    const choisis = aEnvoyer.filter(a => coches.includes(a.id));
    if (!choisis.length) { st.textContent = 'Cochez dans le récap (colonne « Entreprise ») les élèves dont l\'entreprise doit recevoir la grille.'; return; }
    const message = await texteEntreprise(choisis, adr, [], ev);
    if (!message) { st.textContent = ''; return; }
    const cibles = choisis.filter(a => message.choisis.includes(a.id));
    let ok = 0; const echecs = [];
    for (const a of cibles) {
      st.textContent = 'Envoi ' + (ok + echecs.length + 1) + ' / ' + cibles.length + ' : entreprise de ' + a.nom_affiche + '…';
      try {
        const d = ev[a.id], rec = Object.assign(blanc(), d); rec.lv = Object.assign({}, d.lv); rec.photos = arr(d.photos);
        await envoyerPour(a.id, rec, message); ok++;
        const quand = new Date().toISOString();
        await api('/rest/v1/grilles_evaluations?grille_id=eq.' + G.id + '&apprenant_id=eq.' + a.id, { methode: 'PATCH', corps: { data: Object.assign({}, d, { envoye_entreprise: quand }) } }).catch(() => {});
        if (a.id === eleve) cur.envoye_entreprise = quand;
      } catch (e) { echecs.push(a.nom_affiche + ' (' + confirmerErreur(e) + ')'); }
      await new Promise(r => setTimeout(r, 700));      // le service d'envoi limite le rythme
    }
    st.style.color = echecs.length ? '#b00020' : '#1d6b2f';
    cibles.forEach(a => { delete choixEnt.v[a.id]; }); recap();
    st.textContent = ok + ' mail' + (ok > 1 ? 's' : '') + ' envoyé' + (ok > 1 ? 's' : '') + ' aux entreprises' + (echecs.length ? ' · échec : ' + echecs.join(' ; ') : ' ✓') + (ignores.length ? ' · ignorés : ' + ignores.join(', ') : '');
  } catch (e) { st.style.color = '#b00020'; st.textContent = 'Envoi impossible : ' + confirmerErreur(e); }
  finally { btn.disabled = false; }
}
// ------------------------------------------------------------------ adresses mail de toute la classe (saisie en une fois)
async function chargerMails() {
  const d = $('mails'), tb = document.querySelector('#mtab tbody'), cls = $('selClasse').value;
  const liste = apprenants.filter(a => a.groupe_id === cls);
  d.classList.toggle('cache', !liste.length); $('barreClasse').classList.toggle('cache', !liste.length); tb.innerHTML = ''; if (!liste.length) return;
  let rows = [], avecEnt = true;
  try { rows = await api('/rest/v1/apprenants_mails?select=apprenant_id,email,email_entreprise'); }
  catch (e) { avecEnt = false; try { rows = await api('/rest/v1/apprenants_mails?select=apprenant_id,email'); } catch (x) { /* table absente ou vide */ } }      // base pas encore à jour : sans la colonne entreprise
  const par = {}; rows.forEach(r => { par[r.apprenant_id] = r; });
  // une case d'adresse ; champ = 'email' (apprenti) ou 'email_entreprise' (tuteur). Vider la case efface seulement cette adresse.
  const caseMail = (a, champ, exemple, nomCase) => {
    const td = el('td'), i = document.createElement('input');
    i.type = 'email'; i.value = (par[a.id] && par[a.id][champ]) || ''; i.placeholder = exemple; i.autocomplete = 'off'; i.setAttribute('aria-label', nomCase + ' de ' + a.nom_affiche); i.style.cssText = 'width:100%;min-width:200px;padding:6px 8px;border:1px solid #8a8a8a;border-radius:4px;font-size:14px';
    if (!avecEnt && champ === 'email_entreprise') { i.disabled = true; i.placeholder = 'base à mettre à jour (supabase/mail-entreprise.sql)'; }
    i.onchange = async () => {
      const v = i.value.trim();
      if (v && !mailOk(v)) { i.style.borderColor = '#b00020'; return; }
      i.style.borderColor = '#8a8a8a';
      try {
        const corps = { apprenant_id: a.id, formateur_id: EspaceFichiers.uid(), maj: new Date().toISOString() }; corps[champ] = v || null;
        await api('/rest/v1/apprenants_mails?on_conflict=apprenant_id', { methode: 'POST', corps, entetes: { Prefer: 'resolution=merge-duplicates,return=minimal' } });
        i.style.borderColor = '#1d6b2f'; setTimeout(() => { i.style.borderColor = '#8a8a8a'; }, 1200);
        if (eleve === a.id && champ === 'email') chargerEmail();
      } catch (e) { i.style.borderColor = '#b00020'; i.title = confirmerErreur(e); }
    };
    td.appendChild(i); return td;
  };
  liste.forEach(a => {
    const tr = document.createElement('tr');
    tr.append(el('td', null, a.nom_affiche), caseMail(a, 'email', 'prenom.nom@…', 'Adresse'), caseMail(a, 'email_entreprise', 'tuteur@entreprise.fr', 'Adresse de l\'entreprise'));
    tb.appendChild(tr);
  });
}
// ------------------------------------------------------------------ branchements
if (window.parent !== window) { $('bEspace').hidden = false; $('bEspace').onclick = () => window.parent.postMessage({ mev: 'espace-onglet', onglet: 'fichiers' }, location.origin); }
$('bImport').onclick = () => $('fImport').click();
$('fImport').onchange = e => { if (e.target.files[0]) importer(e.target.files[0]); e.target.value = ''; };
$('bRetour').onclick = async () => { await enregistrer(); await enCours; $('vueGrille').hidden = true; $('vueListe').hidden = false; document.title = 'Grilles d\'évaluation'; chargerListe().catch(() => {}); };
$('selClasse').onchange = async () => { if ($('selClasse').value && !classeDe(G)) { await attribuer(G, $('selClasse').value); $('selClasse').hidden = $('lblClasse').hidden = true; teinterTitre(); } try { localStorage.setItem('mev:grille-classe', $('selClasse').value); } catch (e) { /* rien */ } await enregistrer(); await enCours; remplirEleves(); eleve = null; cur = blanc(); remplirFormulaire(); majAffichage(); etat(''); };
$('selEleve').onchange = () => choisirEleve($('selEleve').value);
$('bEdit').onclick = editer;
$('bClasse').onclick = envoyerClasse; $('bEntreprise').onclick = envoyerEntreprises; $('entToutR').onchange = () => { document.querySelectorAll('#rtab .chkEnt').forEach(c => { c.checked = $('entToutR').checked; choixEnt.v[c.value] = c.checked; }); majToutEnt(); }; $('emailEleve').oninput = majMail; $('emailEleve').onchange = sauverEmail; $('bMail').onclick = envoyerMail;
$('bPlan').onclick = () => $('fPlan').click();
$('fPlan').onchange = e => { if (e.target.files[0]) changerPlan(e.target.files[0]); e.target.value = ''; };
$('bPhoto').onclick = () => $('fPhoto').click();
$('fPhoto').onchange = e => { const l = Array.from(e.target.files); e.target.value = ''; if (l.length) ajouterPhotos(l); };
$('bPrint').onclick = () => { enregistrer(); window.print(); };
$('bCopy').onclick = copier;
$('bAbsent').onclick = () => {
  if (!eleve) return;
  const n = (apprenants.find(x => x.id === eleve) || {}).nom_affiche;
  if (!confirm('Marquer ' + n + ' absent ?\n\nVous pourrez le remettre présent d\'un clic : ce qui était déjà coché est conservé.')) return;
  cur.absent = true; modifie();
};
$('bPresent').onclick = () => { cur.absent = false; modifie(); };
$('elim').onchange = () => { cur.elim = $('elim').checked; modifie(); };
$('rem').oninput = () => { cur.rem = $('rem').value; modifie(); };
$('grid').addEventListener('click', e => {
  const td = e.target.closest ? e.target.closest('td.lv') : null; if (!td || !eleve) return;
  const i = +td.dataset.i, l = +td.dataset.l; const k = CR[i].id; cur.lv[k] = cur.lv[k] === l ? -1 : l; modifie();
});
$('grid').addEventListener('keydown', e => {
  const b = e.target; if (!b || b.tagName !== 'BUTTON') return;
  const td = b.parentNode, i = +td.dataset.i, l = +td.dataset.l; let ni = i, nl = l;
  if (e.key === 'ArrowRight') nl = Math.min(NIV.length - 1, l + 1); else if (e.key === 'ArrowLeft') nl = Math.max(0, l - 1);
  else if (e.key === 'ArrowDown') ni = Math.min(NC - 1, i + 1); else if (e.key === 'ArrowUp') ni = Math.max(0, i - 1); else return;
  e.preventDefault(); rows[ni].tds[nl].firstChild.focus();
});
$('planBtn').onclick = () => agrandir($('planImg').src);
$('lightbox').onclick = () => $('lightbox').classList.remove('on');
document.addEventListener('keydown', e => { if (e.key === 'Escape') { $('lightbox').classList.remove('on'); if (M) fermerMesure(); fermerFiche(); } });
window.addEventListener('beforeunload', () => { if (timer) enregistrer(); });
/*MESURE*/
/*FICHE*/
window.__grilles = { calcul: () => calcul(cur), ouvrir };
demarrer();
})();
