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

function etat(msg, erreur) { const s = $('etat'); s.textContent = msg || ''; s.className = erreur ? 'err' : ''; }
function message(msg) { const r = $('refus'); r.textContent = msg; r.hidden = !msg; }
function confirmerErreur(e) { return (e && e.message) || String(e); }

// ------------------------------------------------------------------ démarrage et accès
async function demarrer() {
  let acces = null; try { acces = JSON.parse(localStorage.getItem('mev:acces')); } catch (e) { /* rien */ }
  if (!EspaceFichiers.connecte()) return message('Connectez-vous dans « Mon espace » pour utiliser les grilles d\'évaluation.');
  if (!acces || acces.role !== 'formateur') return message('Cette page est réservée aux formateurs.');
  try {
    [groupes, apprenants] = await Promise.all([
      api('/rest/v1/groupes?select=id,nom&order=nom'),
      api('/rest/v1/profils?select=id,nom_affiche,groupe_id&role=eq.apprenant&order=nom_affiche')]);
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
async function chargerListe() {
  grilles = await api('/rest/v1/grilles?select=id,titre,cree_le,maj,data&order=maj.desc');
  dessinerListe();
}
function dessinerListe() {
  const L = $('liste'); L.innerHTML = '';
  if (!grilles.length) { L.appendChild(el('p', 'vide', 'Aucune grille pour le moment. Importez un fichier .json ou envoyez une maquette depuis « Schémas de maquettes ».')); return; }
  for (const g of grilles) {
    const c = el('div', 'carte'), n = arr(g.data && g.data.sections).reduce((a, s) => a + arr(s.criteres).length, 0);
    c.appendChild(el('h3', null, g.titre));
    c.appendChild(el('p', null, n + ' critères · /' + fmt((g.data && g.data.noteMax) || 50) + ' · modifiée le ' + new Date(g.maj).toLocaleDateString('fr-FR')));
    const a = el('div', 'acts');
    const o = el('button', 'btn', 'Ouvrir'); o.type = 'button'; o.onclick = () => ouvrir(g);
    const d = el('button', 'btn danger', 'Supprimer'); d.type = 'button'; d.onclick = () => supprimerGrille(g);
    a.append(o, d); c.appendChild(a); L.appendChild(c);
  }
}
async function supprimerGrille(g) {
  if (!confirm('Supprimer la grille « ' + g.titre + ' » et toutes les évaluations des élèves associées ? Cette action est définitive.')) return;
  try { await api('/rest/v1/grilles?id=eq.' + g.id, { methode: 'DELETE' }); await chargerListe(); } catch (e) { $('etatListe').textContent = confirmerErreur(e); }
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
  NOTEMAX = Number(D.noteMax) || 50; PLAF = D.plafond != null ? Number(D.plafond) : NOTEMAX / 4;
  const champs = (D.entete && arr(D.entete.champs)) || [];
  FIELDS = (champs.length ? champs : [{ id: 'date', label: 'Date', type: 'date', garder: true }, { id: 'evaluateur', label: 'Évaluateur', garder: true }])
    .filter(f => f.id !== 'nom' && f.id !== 'prenom');
  INFOS = (D.entete && arr(D.entete.infos)) || [];
  CR = []; SECS.forEach((s, si) => s.criteres.forEach(c => CR.push({ sec: si, texte: c.texte, max: Number(c.max) })));
  NC = CR.length;
  $('vueListe').hidden = true; $('vueGrille').hidden = false;
  construire();
  const sc = $('selClasse'); sc.innerHTML = '';
  const o0 = el('option', null, '— choisir la classe —'); o0.value = ''; sc.appendChild(o0);
  groupes.forEach(x => { const o = el('option', null, x.nom); o.value = x.id; sc.appendChild(o); });
  const derniere = (() => { try { return localStorage.getItem('mev:grille-classe'); } catch (e) { return null; } })();
  sc.value = groupes.some(x => x.id === derniere) ? derniere : (groupes.length === 1 ? groupes[0].id : '');
  remplirEleves(); eleve = null; cur = blanc(); evalExiste = false; remplirFormulaire(); majAffichage();
}
function remplirEleves() {
  const se = $('selEleve'); se.innerHTML = '';
  const o0 = el('option', null, '— choisir l\'élève —'); o0.value = ''; se.appendChild(o0);
  apprenants.filter(a => a.groupe_id === $('selClasse').value).forEach(a => { const o = el('option', null, a.nom_affiche); o.value = a.id; se.appendChild(o); });
  se.value = ''; recap();
}
function blanc() {
  const r = { levels: Array(NC).fill(-1), elim: false, fields: {}, rem: '', photos: [] };
  FIELDS.forEach(f => { r.fields[f.id] = ''; });
  if ('date' in r.fields) r.fields.date = today();
  try { const m = JSON.parse(localStorage.getItem('mev:grille-garde') || '{}'); FIELDS.forEach(f => { if (f.garder && f.id !== 'date' && m[f.id]) r.fields[f.id] = m[f.id]; }); } catch (e) { /* rien */ }
  return r;
}
function calcul(r) {
  let brut = 0, remplis = 0; const sub = SECS.map(() => 0);
  r.levels.forEach((l, i) => { if (l >= 0 && CR[i]) { const v = Math.round(CR[i].max * NIV[l].pct); brut += v; sub[CR[i].sec] += v; remplis++; } });
  let t = brut / 100, plafonne = false;
  if (r.elim && t > PLAF) { t = PLAF; plafonne = true; }
  const total = Math.round(t * 2) / 2;
  return { total, note: Math.round(total / NOTEMAX * 20 * 2) / 2, plafonne, manquants: NC - remplis, sub };
}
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
  const ncol = NIV.length + 3; let idx = 0;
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
        b.appendChild(el('span', 'g', '☐')); b.appendChild(el('span', 'p', fmt(ptsDe(i, l))));
        cell.appendChild(b); r.appendChild(cell); tds.push(cell);
      }
      const pt = el('td', 'pts'); r.appendChild(pt); tb.appendChild(r); rows[i] = { row: r, tds, pts: pt };
    });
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
  const c = calcul(cur), actif = !!eleve;
  $('grid').style.opacity = actif ? '' : '.45'; $('grid').style.pointerEvents = actif ? '' : 'none';
  $('elim').disabled = !actif; $('rem').disabled = !actif; $('bPhoto').disabled = !actif;
  FIELDS.forEach(f => { const i = $('f_' + f.id); if (i) i.disabled = !actif; });
  rows.forEach((r, i) => {
    const lv = cur.levels[i];
    r.tds.forEach((td, l) => { const on = lv === l; td.classList.toggle('on', on); td.firstChild.setAttribute('aria-pressed', on ? 'true' : 'false'); td.firstChild.firstChild.textContent = on ? '☒' : '☐'; });
    r.pts.textContent = lv >= 0 ? fmt(ptsDe(i, lv)) : ''; r.row.classList.toggle('todo', lv < 0);
  });
  const smax = SECS.map(() => 0); CR.forEach(x => { smax[x.sec] += x.max; });
  secSubs.forEach((s, si) => { s.textContent = fmt(c.sub[si] / 100) + ' / ' + fmt(smax[si]); });
  const l1 = 'TOTAL : ' + fmt(c.total) + ' / ' + fmt(NOTEMAX), l2 = 'Note : ' + fmt(c.note) + ' / 20';
  $('tot').textContent = l1; $('note').textContent = l2; $('cap').hidden = !c.plafonne;
  $('fTot').textContent = l1; $('fNote').textContent = '— ' + l2; $('fCap').hidden = !c.plafonne;
  $('miss').textContent = !actif ? 'Choisissez la classe puis l\'élève' : (c.manquants === 0 ? 'Tous les critères sont renseignés' : c.manquants + (c.manquants > 1 ? ' critères non renseignés' : ' critère non renseigné'));
}

// ------------------------------------------------------------------ enregistrement
function modifie() { majAffichage(); if (!eleve) return; etat('Modifications non enregistrées…'); clearTimeout(timer); timer = setTimeout(enregistrer, 700); }
function enregistrer() {
  clearTimeout(timer); timer = null;
  if (!eleve || !G) return enCours;
  const c = calcul(cur), corps = { grille_id: G.id, apprenant_id: eleve, formateur_id: EspaceFichiers.uid(), data: cur, total: c.total, note: c.note, maj: new Date().toISOString() };
  enCours = enCours.then(() => api('/rest/v1/grilles_evaluations?on_conflict=grille_id,apprenant_id', { methode: 'POST', corps, entetes: { Prefer: 'resolution=merge-duplicates,return=minimal' } }))
    .then(() => { evalExiste = true; etat('Enregistré ✓'); recap(); })
    .catch(e => etat('Enregistrement impossible : ' + confirmerErreur(e), true));
  return enCours;
}
async function choisirEleve(id) {
  await enregistrer(); await enCours;
  eleve = id || null; cur = blanc(); evalExiste = false;
  if (eleve) {
    try {
      const r = await api('/rest/v1/grilles_evaluations?select=data&grille_id=eq.' + G.id + '&apprenant_id=eq.' + eleve);
      if (r && r[0]) { const d = r[0].data || {}; cur = Object.assign(blanc(), d); cur.levels = Array.from({ length: NC }, (_, i) => (d.levels && d.levels[i] != null) ? d.levels[i] : -1); cur.photos = arr(d.photos); evalExiste = true; }
    } catch (e) { etat('Lecture impossible : ' + confirmerErreur(e), true); }
  }
  etat(eleve ? (evalExiste ? 'Évaluation retrouvée' : 'Nouvelle évaluation') : ''); remplirFormulaire(); majAffichage(); recap();
}

// ------------------------------------------------------------------ récap de la classe
async function recap() {
  const tb = document.querySelector('#rtab tbody'), tf = document.querySelector('#rtab tfoot'); tb.innerHTML = ''; tf.innerHTML = '';
  const cls = $('selClasse').value; if (!G) return;
  const liste = apprenants.filter(a => a.groupe_id === cls);
  if (!liste.length) { const e = document.createElement('tr'), d = el('td', null, 'Choisissez une classe.'); d.colSpan = 3; e.appendChild(d); tb.appendChild(e); return; }
  let ev = [];
  try { ev = await api('/rest/v1/grilles_evaluations?select=apprenant_id,total,note&grille_id=eq.' + G.id); } catch (e) { /* tableau vide */ }
  const par = {}; ev.forEach(x => { par[x.apprenant_id] = x; });
  let n = 0, st = 0, sn = 0;
  liste.forEach(a => {
    const e = par[a.id], tr = document.createElement('tr'); if (a.id === eleve) tr.className = 'cur';
    tr.appendChild(el('td', null, a.nom_affiche)); tr.appendChild(el('td', 'n', e ? fmt(Number(e.total)) : '—')); tr.appendChild(el('td', 'n', e ? fmt(Number(e.note)) : '—'));
    if (e) { n++; st += Number(e.total); sn += Number(e.note); }
    tr.onclick = () => { $('selEleve').value = a.id; choisirEleve(a.id); };
    tb.appendChild(tr);
  });
  if (n) { const m = document.createElement('tr'); m.className = 'moy'; const t = el('td', null, 'Moyenne (' + n + ' évalué' + (n > 1 ? 's' : '') + ')'); m.appendChild(t); m.appendChild(el('td', 'n', fmt(st / n))); m.appendChild(el('td', 'n', fmt(sn / n))); tf.appendChild(m); }
  recap.donnees = liste.map(a => [a.nom_affiche, par[a.id] ? fmt(Number(par[a.id].total)) : '', par[a.id] ? fmt(Number(par[a.id].note)) : '']);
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
  const P = $('photos'); P.innerHTML = '';
  arr(cur.photos).forEach(chemin => {
    const f = el('div', 'photo charge', 'Chargement…'); P.appendChild(f);
    urlPhoto(chemin).then(u => {
      f.className = 'photo'; f.innerHTML = '';
      const im = document.createElement('img'); im.src = u; im.alt = 'Photo de l\'installation'; im.onclick = () => agrandir(u);
      const x = el('button', null, '×'); x.type = 'button'; x.title = 'Supprimer la photo'; x.setAttribute('aria-label', 'Supprimer la photo');
      x.onclick = () => supprimerPhoto(chemin); f.append(im, x);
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
  cur.photos = arr(cur.photos).filter(p => p !== chemin); dessinerPhotos(); enregistrer();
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

// ------------------------------------------------------------------ branchements
$('bImport').onclick = () => $('fImport').click();
$('fImport').onchange = e => { if (e.target.files[0]) importer(e.target.files[0]); e.target.value = ''; };
$('bRetour').onclick = async () => { await enregistrer(); await enCours; $('vueGrille').hidden = true; $('vueListe').hidden = false; document.title = 'Grilles d\'évaluation'; chargerListe().catch(() => {}); };
$('selClasse').onchange = async () => { try { localStorage.setItem('mev:grille-classe', $('selClasse').value); } catch (e) { /* rien */ } await enregistrer(); await enCours; remplirEleves(); eleve = null; cur = blanc(); remplirFormulaire(); majAffichage(); etat(''); };
$('selEleve').onchange = () => choisirEleve($('selEleve').value);
$('bPlan').onclick = () => $('fPlan').click();
$('fPlan').onchange = e => { if (e.target.files[0]) changerPlan(e.target.files[0]); e.target.value = ''; };
$('bPhoto').onclick = () => $('fPhoto').click();
$('fPhoto').onchange = e => { const l = Array.from(e.target.files); e.target.value = ''; if (l.length) ajouterPhotos(l); };
$('bPrint').onclick = () => { enregistrer(); window.print(); };
$('bCopy').onclick = copier;
$('elim').onchange = () => { cur.elim = $('elim').checked; modifie(); };
$('rem').oninput = () => { cur.rem = $('rem').value; modifie(); };
$('grid').addEventListener('click', e => {
  const td = e.target.closest ? e.target.closest('td.lv') : null; if (!td || !eleve) return;
  const i = +td.dataset.i, l = +td.dataset.l; cur.levels[i] = cur.levels[i] === l ? -1 : l; modifie();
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
document.addEventListener('keydown', e => { if (e.key === 'Escape') $('lightbox').classList.remove('on'); });
window.addEventListener('beforeunload', () => { if (timer) enregistrer(); });
window.__grilles = { calcul: () => calcul(cur), ouvrir };
demarrer();
})();
