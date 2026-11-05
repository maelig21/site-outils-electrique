// ---- logigramme complet (schéma de blocs relié par des fils, comme dans LOGO!Soft Comfort), animé en direct
// Disposition automatique en colonnes : entrées à gauche, sorties à droite. Un fil est vert quand le signal vaut 1.
// Cliquer sur une entrée agit sur la maquette (même effet que le bouton de la table des entrées).
let vueProg = memoire.lire('vueProg', 'graphe');         // 'graphe' ou 'blocs'
let grapheReel = false;                                   // taille réelle (sinon : ajusté à la largeur)
const COURTS = { et: 'ET', nonEt: 'NON-ET', ou: 'OU', nonOu: 'NON-OU', ouX: 'OU exclusif', non: 'NON', rs: 'RS', telerupteur: 'Télérupteur',
  retardEnc: 'Retard à l\'enclench.', retardDec: 'Retard au déclench.', retardEncDec: 'Retard enc. / déc.', retardEncMem: 'Retard enc. mémorisé',
  relaisPassage: 'Relais de passage', relaisFront: 'Passage sur front', clignoteur: 'Clignoteur', aleatoire: 'Aléatoire', escalier: 'Minuterie d\'escalier',
  confort: 'Interrupteur confort', compteur: 'Compteur', etFront: 'ET à front', nonEtFront: 'NON-ET à front', message: 'Message' };
const SVGNS = 'http://www.w3.org/2000/svg';
function svg(tag, attrs, texte) {
  const e = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs || {})) e.setAttribute(k, v);
  if (texte !== undefined) e.textContent = texte;
  return e;
}

function construireGraphe() {
  const zone = $('#graphe'); zone.innerHTML = '';
  const lad = !programme || programme.format === 'LAD';
  $('#vues-prog').hidden = lad;
  const afficher = !lad && vueProg === 'graphe';
  zone.hidden = !afficher; $('#blocs').hidden = !lad && vueProg === 'graphe';
  $('#vue-graphe').setAttribute('aria-pressed', vueProg === 'graphe'); $('#vue-liste').setAttribute('aria-pressed', vueProg !== 'graphe');
  $('#zoom-graphe').hidden = !afficher; $('#zoom-graphe').setAttribute('aria-pressed', grapheReel);
  if (!afficher) return;

  // ---- noeuds et liaisons
  const parId = new Map(programme.blocs.map(b => [b.id, b]));
  const aEntrees = b => b.entrees.filter(e => e.sources.some(s => parId.has(s)));
  const refs = new Set(); for (const b of programme.blocs) for (const e of b.entrees) for (const s of e.sources) refs.add(s);
  const noeuds = programme.blocs.filter(b => aEntrees(b).length || refs.has(b.id) || b.type === 'sortie' || b.type === 'entree');
  if (!noeuds.length) { zone.appendChild(el('div', 'vide', 'Le programme ne contient aucun bloc.')); return; }
  const idsN = new Set(noeuds.map(n => n.id));
  const liens = [];                                       // { de, vers, pin, nom, inverse }
  for (const b of noeuds) aEntrees(b).forEach((e, i) => { for (const s of e.sources) if (idsN.has(s)) liens.push({ de: s, vers: b.id, pin: i, nom: e.nom && !/^\d$/.test(e.nom) ? e.nom : '', inverse: !!e.inverse }); });

  // ---- niveaux : plus long chemin depuis les entrées, en ignorant les liaisons qui bouclent (rétroactions)
  const sortants = new Map(noeuds.map(n => [n.id, []])); for (const l of liens) sortants.get(l.de).push(l);
  const etat = new Map(), retour = new Set();
  const dfs = id => { etat.set(id, 1); for (const l of sortants.get(id)) { const s = etat.get(l.vers); if (s === 1) retour.add(l); else if (!s) dfs(l.vers); } etat.set(id, 2); };
  for (const n of noeuds) if (n.type === 'entree' && !etat.get(n.id)) dfs(n.id);
  for (const n of noeuds) if (!etat.get(n.id)) dfs(n.id);
  const entrantsDag = new Map(noeuds.map(n => [n.id, []])); for (const l of liens) if (!retour.has(l)) entrantsDag.get(l.vers).push(l.de);
  const niv = new Map();
  const niveau = id => { if (niv.has(id)) return niv.get(id); niv.set(id, 0); const p = entrantsDag.get(id); const v = p.length ? 1 + Math.max(...p.map(niveau)) : 0; niv.set(id, v); return v; };
  for (const n of noeuds) niveau(n.id);
  const maxNiv = Math.max(...niv.values());
  for (const n of noeuds) if (n.type === 'sortie' && !sortants.get(n.id).length) niv.set(n.id, Math.max(niv.get(n.id), maxNiv));
  const colonnes = Array.from({ length: Math.max(...niv.values()) + 1 }, () => []);
  for (const n of noeuds) colonnes[niv.get(n.id)].push(n);

  // ---- tailles et positions
  const LP = 20, EC = 78, LC = 132, LE = 58, MARGE = 14;     // pas de broche, écart entre colonnes, largeur bloc, largeur entrée / sortie
  const pins = n => Math.max(1, aEntrees(n).length);
  const est = n => n.type === 'entree' || n.type === 'sortie';
  const larg = n => est(n) ? LE : LC;
  const haut = n => est(n) ? 26 : 34 + LP * pins(n) - (pins(n) > 1 ? 0 : 0);
  const pos = new Map();
  const xCol = c => MARGE + c * (LC + EC);
  const parent = id => entrantsDag.get(id);
  colonnes.forEach((col, c) => {
    if (c > 0) col.sort((a, b) => moy(a) - moy(b));
    function moy(n) { const p = parent(n.id).filter(s => pos.has(s)); return p.length ? p.reduce((t, s) => t + pos.get(s).y, 0) / p.length : 1e6; }
    let y = MARGE;
    for (const n of col) {
      const p = parent(n.id).filter(s => pos.has(s));
      const voulu = p.length ? p.reduce((t, s) => t + pos.get(s).y + haut(parId.get(s)) / 2, 0) / p.length - haut(n) / 2 : y;
      const py = Math.max(y, voulu);
      pos.set(n.id, { x: xCol(c) + (est(n) ? (n.type === 'entree' ? LC - LE : 0) : 0), y: py, w: larg(n), h: haut(n) });
      y = py + haut(n) + 16;
    }
  });
  // les entrées sont alignées à droite de la première colonne ; les sorties à gauche de la dernière
  const largeur = xCol(colonnes.length - 1) + LC + MARGE;
  let bas = Math.max(...[...pos.values()].map(p => p.y + p.h)) + MARGE;

  // ---- tracé
  const nb = retour.size; const hauteur = bas + nb * 8 + 8;
  const s = svg('svg', { viewBox: `0 0 ${largeur} ${hauteur}`, class: 'fbd', role: 'img', 'aria-label': 'Logigramme du programme' });
  s.style.width = grapheReel ? largeur + 'px' : '100%'; s.style.maxWidth = grapheReel ? 'none' : largeur * 1.15 + 'px';
  const fils = svg('g', { class: 'fils' }), blocs = svg('g', { class: 'noeuds' });
  s.appendChild(fils); s.appendChild(blocs);
  const sortieDe = id => { const p = pos.get(id); return [p.x + p.w, p.y + p.h / 2]; };
  const broche = (id, i) => { const p = pos.get(id), n = parId.get(id); return est(n) ? [p.x, p.y + p.h / 2] : [p.x, p.y + 30 + LP * i]; };
  const parSource = new Map(); let kRetour = 0;
  for (const l of liens) {
    const [x1, y1] = sortieDe(l.de), [x2, y2] = broche(l.vers, l.pin);
    let d;
    if (retour.has(l) || x2 <= x1) {                       // rétroaction : le fil repasse sous le schéma
      const yb = bas + 4 + (kRetour++) * 8;
      d = `M${x1} ${y1}H${x1 + 8}V${yb}H${x2 - 10}V${y2}H${x2}`;
    } else {
      const k = parSource.get(l.de) ?? (parSource.set(l.de, parSource.size), parSource.size - 1);
      const xm = x1 + 10 + (k % 7) * ((EC - 20) / 7);
      d = `M${x1} ${y1}H${xm}V${y2}H${x2}`;
    }
    const p = svg('path', { d, class: 'fil', 'data-src': l.de, 'data-inv': l.inverse ? 1 : 0 });
    fils.appendChild(p);
    if (l.inverse) fils.appendChild(svg('circle', { cx: x2 - 5, cy: y2, r: 4, class: 'neg' }));
    if (l.nom) fils.appendChild(svg('text', { x: x2 + 4, y: y2 - 4, class: 'pin-nom' }, l.nom));
  }
  for (const n of noeuds) {
    const p = pos.get(n.id), g = svg('g', { class: 'noeud ' + (est(n) ? n.type : 'bloc'), 'data-id': n.id });
    if (n.type === 'entree' && n.repere) g.classList.add('cliquable');
    const nom = n.repere || n.nomType;
    g.appendChild(svg('rect', { x: p.x, y: p.y, width: p.w, height: p.h, rx: est(n) ? 13 : 6 }));
    const titre = svg('title'); titre.textContent = `${n.nomType}${n.repere ? ' ' + n.repere : ''}${n.nom ? ' « ' + n.nom + ' »' : ''}`; g.appendChild(titre);
    if (est(n)) g.appendChild(svg('text', { x: p.x + p.w / 2, y: p.y + 17, class: 'rep', 'text-anchor': 'middle' }, nom));
    else {
      g.appendChild(svg('text', { x: p.x + 8, y: p.y + 15, class: 'rep' }, nom));
      g.appendChild(svg('text', { x: p.x + p.w - 6, y: p.y + 15, class: 'typ', 'text-anchor': 'end' }, COURTS[n.type] || n.nomType));
      const t = n.params && n.params.temps ? Object.values(n.params.temps).map(ms => (ms / 1000).toLocaleString('fr-FR') + ' s').join(' / ') : '';
      if (t) g.appendChild(svg('text', { x: p.x + p.w - 6, y: p.y + p.h - 5, class: 'duree', 'text-anchor': 'end' }, t));
      const vive = svg('text', { x: p.x + 8, y: p.y + p.h - 5, class: 'vive', 'data-vive': n.id }); g.appendChild(vive);
      if (n.nom) g.appendChild(svg('text', { x: p.x + 8, y: p.y + 27, class: 'usr' }, '« ' + n.nom + ' »'));
    }
    if (n.type === 'entree' && n.repere) g.addEventListener('click', () => declencherEntree(n.repere));
    blocs.appendChild(g);
  }
  zone.appendChild(s);
}

function majGraphe() {
  if (!automate || $('#graphe').hidden) return;
  const val = id => !!automate.valeurs.get(id);
  for (const g of document.querySelectorAll('#graphe .noeud')) g.classList.toggle('on', val(g.dataset.id));
  for (const p of document.querySelectorAll('#graphe .fil')) p.classList.toggle('on', p.dataset.inv === '1' ? !val(p.dataset.src) : val(p.dataset.src));
  for (const t of document.querySelectorAll('#graphe [data-vive]')) {
    const st = automate.etats.get(t.dataset.vive), b = automate.blocs.get(t.dataset.vive);
    t.textContent = st && b && (st.total || b.type === 'compteur') ? (b.type === 'compteur' ? 'valeur ' + st.compte : (Math.min(st.ecoule || 0, st.total || 0) / 1000).toFixed(1).replace('.', ',') + ' s') : '';
  }
}

{
  const _construireBlocs = construireBlocs, _majBlocs = majBlocs;
  construireBlocs = function () { _construireBlocs(); construireGraphe(); };
  majBlocs = function () { _majBlocs(); majGraphe(); };
  $('#vue-graphe').addEventListener('click', () => { vueProg = 'graphe'; memoire.ecrire('vueProg', vueProg); construireGraphe(); majGraphe(); });
  $('#vue-liste').addEventListener('click', () => { vueProg = 'blocs'; memoire.ecrire('vueProg', vueProg); construireGraphe(); });
  $('#zoom-graphe').addEventListener('click', () => { grapheReel = !grapheReel; construireGraphe(); majGraphe(); });
}
