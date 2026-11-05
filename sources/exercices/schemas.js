// Dessins des exercices LOGO! / Zelio : schéma de câblage de l'installation, programme corrigé (logigramme ou échelle à contacts), fiche de câblage pour la maquette.
(function (global) {
  'use strict';

  const BLEU = '#003566', GRIS = '#575757', TEXTE = '#1a1a1a';
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const nomZ = r => r === 'I10' ? 'IA' : r === 'I11' ? 'IB' : r === 'I12' ? 'IC' : r;
  const larg = (t, px) => t.length * px * 0.58;
  const svg = (w, h, corps) => `<svg class="schema" viewBox="0 0 ${Math.ceil(w)} ${Math.ceil(h)}" width="${Math.ceil(w)}" style="max-width:100%;height:auto" font-family="Arial, sans-serif" role="img">${corps}</svg>`;
  const txt = (x, y, t, o) => { o = o || {}; return `<text x="${x}" y="${y}" font-size="${o.t || 11}" ${o.b ? 'font-weight="700"' : ''} ${o.i ? 'font-style="italic"' : ''} text-anchor="${o.a || 'start'}" fill="${o.c || TEXTE}">${esc(t)}</text>`; };
  const trait = (d, o) => `<path d="${d}" fill="${(o && o.f) || 'none'}" stroke="${(o && o.c) || BLEU}" stroke-width="${(o && o.w) || 1.6}" ${(o && o.d) ? 'stroke-dasharray="' + o.d + '"' : ''} stroke-linejoin="round" stroke-linecap="round"/>`;

  // ======================================================================== logigramme (LOGO!)
  // noeuds : [id, type, entrées, note] ; entrées : tableau (broches sans nom) ou objet { S: 'I1', R: 'N1' } ; type 'out' = sortie Q ; une source inconnue devient une entrée I.
  function fbd(noeuds, noms) {
    noms = noms || {};
    const N = {}, ordre = [];
    for (const [id, type, ins, note] of noeuds) { N[id] = { id, type: type || 'in', ins: ins || [], note }; ordre.push(id); }
    const broches = n => Array.isArray(n.ins) ? n.ins.map(s => [null, s]) : Object.entries(n.ins);
    for (const id of ordre.slice()) for (const [, s] of broches(N[id])) if (!N[s]) { N[s] = { id: s, type: 'in', ins: [] }; ordre.push(s); }
    for (const id of ordre) { const n = N[id]; n.pins = broches(n); n.nom = noms[id]; }
    const profondeur = {};
    const prof = (id, pile) => {
      if (profondeur[id] !== undefined) return profondeur[id];
      if ((pile || []).includes(id)) return 0;
      const n = N[id];
      return (profondeur[id] = n.type === 'in' ? 0 : 1 + Math.max(0, ...n.pins.map(([, s]) => prof(s, (pile || []).concat(id)))));
    };
    ordre.forEach(id => prof(id));
    // dimensions
    for (const id of ordre) {
      const n = N[id];
      if (n.type === 'in' || n.type === 'out') { n.l = [id]; n.w = 62; n.h = n.nom ? 34 : 24; if (n.type === 'out') n.pinsY = [n.h / 2]; continue; }
      n.l = n.type === 'OR' ? ['≥1'] : n.type === 'AND' ? ['&'] : String(n.type).split('\n');
      const pinsLib = Math.max(...n.pins.map(([k]) => k ? k.length : 0), 0);
      const lignes = n.l.concat(n.note ? [n.note] : []);
      n.w = Math.max(54, Math.max(...lignes.map(t => larg(t, 11))) + 16 + pinsLib * 5);
      n.h = Math.max(n.pins.length * 24 + 10, lignes.length * 14 + 14);
      n.pinsY = n.pins.map((_, i) => 5 + 12 + i * 24 + (n.h - (n.pins.length * 24 + 10)) / 2);
    }
    const nbCol = Math.max(...ordre.map(id => profondeur[id])) + 1;
    const cols = Array.from({ length: nbCol }, () => []);
    ordre.forEach(id => cols[profondeur[id]].push(id));
    const X = []; let x = 14;
    cols.forEach((c, i) => { X[i] = x; x += Math.max(...c.map(id => N[id].w)) + 74; });
    // ordonnées : colonne par colonne, barycentre des sources
    cols.forEach((c, i) => {
      const voulu = id => { const n = N[id]; const ys = n.pins.map(([, s], k) => N[s].y !== undefined ? N[s].y + N[s].h / 2 : null).filter(v => v !== null); return ys.length ? ys.reduce((a, b) => a + b, 0) / ys.length - n.h / 2 : null; };
      const triees = c.map((id, k) => [id, voulu(id), k]).sort((a, b) => (a[1] === null ? 1e6 + a[2] : a[1]) - (b[1] === null ? 1e6 + b[2] : b[1]));
      let bas = 14;
      for (const [id, v] of triees) { const n = N[id]; n.y = Math.max(v === null ? bas : v, bas); bas = n.y + n.h + 18; n.x = X[i]; }
    });
    let H = Math.max(...ordre.map(id => N[id].y + N[id].h)) + 14, W = Math.max(...ordre.map(id => N[id].x + N[id].w)) + 14;
    let s = '';
    // liaisons
    ordre.forEach(id => {
      const n = N[id];
      n.pins.forEach(([, src], k) => {
        const a = N[src]; const x1 = a.x + a.w, y1 = a.y + a.h / 2, x2 = n.x, y2 = n.y + (n.pinsY ? n.pinsY[k] : n.h / 2);
        const cx = x2 - 14 - (k % 3) * 5;
        s += trait(y1 === y2 ? `M${x1} ${y1}H${x2}` : `M${x1} ${y1}H${cx}V${y2}H${x2}`, { c: GRIS, w: 1.3 });
      });
    });
    // blocs
    ordre.forEach(id => {
      const n = N[id];
      if (n.type === 'in' || n.type === 'out') {
        s += `<rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="${n.type === 'in' ? 4 : 12}" fill="${n.type === 'in' ? '#fff' : '#E8F0F8'}" stroke="${BLEU}" stroke-width="1.8"/>`;
        s += txt(n.x + n.w / 2, n.y + (n.nom ? 14 : 16), id, { a: 'middle', b: true, t: 12 });
        if (n.nom) s += txt(n.x + n.w / 2, n.y + 27, n.nom, { a: 'middle', t: 9.5, c: GRIS });
        return;
      }
      s += `<rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="3" fill="#F4F7FB" stroke="${BLEU}" stroke-width="1.8"/>`;
      const lignes = n.l.concat(n.note ? ['\u0001' + n.note] : []);
      const y0 = n.y + n.h / 2 - (lignes.length - 1) * 7 + 4;
      lignes.forEach((t, k) => { s += t[0] === '\u0001' ? txt(n.x + n.w / 2 + 6, y0 + k * 14, t.slice(1), { a: 'middle', t: 10.5, c: '#1E7D3A', b: true }) : txt(n.x + n.w / 2 + 6, y0 + k * 14, t, { a: 'middle', t: 11, b: true }); });
      n.pins.forEach(([nom], k) => { if (nom) s += txt(n.x + 4, n.y + n.pinsY[k] + 3.5, nom, { t: 9.5, c: GRIS }); });
    });
    return svg(W, H, s);
  }

  // ======================================================================== échelle à contacts (Zelio)
  // échelons : [numéro, éléments, note] ; élément : 'I1' (contact), '/I3' (contact à ouverture), '(Q1)' (bobine), '(S:Q1)' / '(R:Q1)', ou tableau de branches en parallèle [[…],[…]].
  const CW = 80, RH = 50, X0 = 60;
  const estBobine = e => typeof e === 'string' && e[0] === '(';
  function largeur(e) { return Array.isArray(e) ? Math.max(...e.map(b => b.reduce((a, x) => a + largeur(x), 0))) : 1; }
  function lignes(e) { return Array.isArray(e) ? e.reduce((a, b) => a + Math.max(...b.map(lignes)), 0) : 1; }
  function elem(e, x, y) {
    const m = x + CW / 2;
    if (estBobine(e)) {
      let nom = e.slice(1, -1), lettre = '';
      const p = nom.match(/^([SR]):(.*)$/); if (p) { lettre = p[1]; nom = p[2]; }
      return trait(`M${x} ${y}H${m - 9}M${m + 9} ${y}H${x + CW}`) + trait(`M${m - 3} ${y - 11}C${m - 13} ${y - 5} ${m - 13} ${y + 5} ${m - 3} ${y + 11}M${m + 3} ${y - 11}C${m + 13} ${y - 5} ${m + 13} ${y + 5} ${m + 3} ${y + 11}`) +
        (lettre ? txt(m, y + 4.5, lettre, { a: 'middle', b: true, t: 12, c: BLEU }) : '') + txt(m, y - 18, nom, { a: 'middle', b: true, t: 12 });
    }
    const nc = e[0] === '/', nom = nc ? e.slice(1) : e;
    return trait(`M${x} ${y}H${m - 7}M${m + 7} ${y}H${x + CW}`) + trait(`M${m - 7} ${y - 10}V${y + 10}M${m + 7} ${y - 10}V${y + 10}`) + (nc ? trait(`M${m - 11} ${y + 11}L${m + 11} ${y - 11}`, { c: '#C62828', w: 1.6 }) : '') + txt(m, y - 16, nom, { a: 'middle', b: true, t: 12 });
  }
  // dessine une suite d'éléments dont le premier est à (x, y) ; largeurTot : largeur imposée (fil de liaison jusqu'au bout)
  function suite(es, x, y, largeurTot) {
    let s = '', cur = x;
    for (const e of es) {
      if (Array.isArray(e)) {
        const w = largeur(e) * CW; let dy = 0;
        const lig = e.map(b => Math.max(...b.map(lignes)));
        e.forEach((b, i) => { s += suite(b, cur, y + dy * RH, w); dy += lig[i]; });
        const yb = y + (dy - lig[lig.length - 1]) * RH;
        s += trait(`M${cur} ${y}V${yb}M${cur + w} ${y}V${yb}`);
        cur += w;
      } else { s += elem(e, cur, y); cur += CW; }
    }
    const fin = x + largeurTot;
    if (cur < fin) s += trait(`M${cur} ${y}H${fin}`);
    return s;
  }
  function ladder(echelons) {
    const cl = e => estBobine(e) ? 0 : largeur(e);
    const W0 = Math.max(...echelons.map(([, es]) => es.reduce((a, e) => a + largeur(e), 0)));
    const largeurRung = W0 * CW;
    let s = '', y = 14;
    for (const [num, es, note] of echelons) {
      const nl = Math.max(...es.map(lignes)), yc = y + 24;
      s += txt(8, yc + 4, num, { b: true, t: 12, c: GRIS });
      const cont = es.filter(e => !estBobine(e)), bob = es.filter(estBobine);
      const wc = cont.reduce((a, e) => a + largeur(e), 0) * CW;
      s += suite(cont, X0, yc, largeurRung - bob.length * CW);
      bob.forEach((b, i) => { s += elem(b, X0 + largeurRung - (bob.length - i) * CW, yc); });
      y += nl * RH + 10;
      if (note) { s += txt(X0 + 4, y + 8, note, { i: true, t: 11, c: '#1E7D3A' }); y += 18; }
      y += 8;
    }
    s += trait(`M${X0} 10V${y - 8}M${X0 + largeurRung} 10V${y - 8}`, { w: 3 });
    return svg(X0 + largeurRung + 16, y + 4, s);
  }

  // ======================================================================== câblage de l'installation
  // ex.es = { entrees: [[rep, repère, rôle], …], sorties: [[rep, repère, rôle], …] }
  const TYPE_E = { S1: 'bp', S2: 'bp', S3: 'bpNF', S0: 'au', F2: 'thermique', S5: 'bp', S4: 'bp', SQ1: 'fdc', SQ2: 'fdc', B1: 'cellule', B2: 'detecteur', B3: 'crepuscule', BP1: 'bp', BP2: 'bp', BP3: 'bp', BP4: 'bp' };
  const FICHE_E = { SQ1: 'portailOuvert', SQ2: 'portailFerme' };
  function symboleEntree(app, x, y) {
    const t = TYPE_E[app] || 'bp';
    if (['cellule', 'detecteur', 'crepuscule'].includes(t)) {
      const mot = { cellule: 'Cellule', detecteur: 'Détecteur', crepuscule: 'Crépusc.' }[t];
      return trait(`M${x} ${y}H${x + 8}`) + `<rect x="${x + 8}" y="${y - 14}" width="54" height="28" rx="4" fill="#fff" stroke="${BLEU}" stroke-width="1.6"/>` + txt(x + 35, y + 4, mot, { a: 'middle', t: 10.5, b: true }) + trait(`M${x + 62} ${y}H${x + 72}`);
    }
    const nf = ['bpNF', 'au', 'thermique'].includes(t);
    let s = trait(`M${x} ${y}H${x + 16}M${x + 56} ${y}H${x + 72}`);
    s += trait(`M${x + 16} ${y}L${x + 52} ${y - (nf ? 6 : 14)}`);        // lame du contact
    s += trait(`M${x + 56} ${y - 4}V${y + 4}`);                          // borne fixe
    if (nf) s += trait(`M${x + 44} ${y - 18}V${y + 2}`, { w: 1.3 });      // barre : ouverture
    if (t === 'bp' || t === 'bpNF') s += trait(`M${x + 34} ${y - 11}V${y - 24}M${x + 26} ${y - 24}H${x + 42}`, { c: GRIS, w: 1.4 });
    if (t === 'au') s += `<circle cx="${x + 34}" cy="${y - 26}" r="7" fill="#C62828" stroke="#7a1010" stroke-width="1.2"/>`;
    if (t === 'thermique') s += txt(x + 34, y - 18, 'θ', { a: 'middle', t: 13, b: true, c: BLEU });
    if (t === 'fdc') s += trait(`M${x + 34} ${y - 10}V${y - 18}`, { c: GRIS }) + `<circle cx="${x + 34}" cy="${y - 22}" r="4" fill="#fff" stroke="${GRIS}" stroke-width="1.3"/>`;
    return s;
  }
  function symboleSortie(app, desc, x, y) {
    if (/^KM/.test(app)) return trait(`M${x} ${y}H${x + 12}M${x + 60} ${y}H${x + 72}`) + `<rect x="${x + 12}" y="${y - 12}" width="48" height="24" fill="#fff" stroke="${BLEU}" stroke-width="1.6"/>` + txt(x + 36, y + 4, 'A1 · A2', { a: 'middle', t: 9.5, c: GRIS });
    const col = /vert/i.test(desc) ? '#8fd6a5' : /rouge/i.test(desc) ? '#f0a29b' : /orange/i.test(desc) ? '#f6c56b' : '#fff7c2';
    return trait(`M${x} ${y}H${x + 18}M${x + 54} ${y}H${x + 72}`) + `<circle cx="${x + 36}" cy="${y}" r="16" fill="${col}" stroke="${BLEU}" stroke-width="1.6"/>` + trait(`M${x + 25} ${y - 11}L${x + 47} ${y + 11}M${x + 47} ${y - 11}L${x + 25} ${y + 11}`, { w: 1.3 });
  }
  function court(d) { return d.replace(/\s*\(.*$/, ''); }
  function precision(d) { const m = d.match(/\((.*)\)/); return m ? m[1] : ''; }
  function cablage(ex) {
    const ent = ex.es.entrees, sor = ex.es.sorties, zelio = ex.techno === 'zelio', rn = r => zelio ? nomZ(r) : r;
    const n = Math.max(ent.length, sor.length), RHc = 58, Y0 = 56;
    const Wm = 130, Mx = 330, H = Y0 + n * RHc + 34, W = 800;
    let s = '';
    s += trait(`M14 24V${H - 18}`, { w: 3, c: '#C62828' }) + txt(14, 16, 'L1', { b: true, a: 'middle', t: 12, c: '#C62828' });
    s += trait(`M${W - 14} 24V${H - 18}`, { w: 3, c: '#1565C0' }) + txt(W - 14, 16, 'N', { b: true, a: 'middle', t: 12, c: '#1565C0' });
    s += `<rect x="${Mx}" y="30" width="${Wm}" height="${H - 52}" rx="6" fill="#EEF2F7" stroke="${BLEU}" stroke-width="2.2"/>`;
    s += txt(Mx + Wm / 2, 52, zelio ? 'Zelio' : 'LOGO!', { a: 'middle', b: true, t: 16, c: BLEU }) + txt(Mx + Wm / 2, 68, 'module de la box', { a: 'middle', t: 10, c: GRIS });
    ent.forEach(([rep, app, desc], i) => {
      const y = Y0 + 24 + i * RHc;
      s += trait(`M14 ${y}H28`, { c: '#C62828' }) + symboleEntree(app, 28, y) + trait(`M100 ${y}H${Mx}`);
      s += `<circle cx="${Mx}" cy="${y}" r="3.5" fill="${BLEU}"/>` + txt(Mx + 8, y + 4, rn(rep), { b: true, t: 13, c: BLEU });
      s += txt(108, y - 22, app, { b: true, t: 12.5 }) + txt(108, y - 9, court(desc).slice(0, 40), { t: 10.5, c: GRIS });
      const p = precision(desc); if (p) s += txt(108, y + 17, p.slice(0, 44), { t: 10, c: '#6b6b6b', i: true });
    });
    sor.forEach(([rep, app, desc], i) => {
      const y = Y0 + 24 + i * RHc, xs = 712;
      s += trait(`M${Mx + Wm} ${y}H${xs}`) + `<circle cx="${Mx + Wm}" cy="${y}" r="3.5" fill="${BLEU}"/>` + txt(Mx + Wm - 8, y + 4, rn(rep), { b: true, t: 13, c: BLEU, a: 'end' });
      s += symboleSortie(app, desc, xs - 12 + 0, y).replace(/^/, '');
      s += trait(`M${xs + 60} ${y}H${W - 14}`, { c: '#1565C0' });
      s += txt(Mx + Wm + 10, y - 22, app, { b: true, t: 12.5 }) + txt(Mx + Wm + 10, y - 9, court(desc).slice(0, 38), { t: 10.5, c: GRIS });
    });
    return svg(W, H, s);
  }

  // ======================================================================== fiche de câblage pour la maquette (box 3D avec seulement ces appareils)
  function fiche(ex) {
    const zelio = ex.techno === 'zelio', rn = r => zelio ? nomZ(r) : r, es = [];
    const sor = ex.es.sorties;
    for (const [rep, app, desc] of ex.es.entrees) {
      const t = TYPE_E[app] || 'bp';
      es.push({ rep: rn(rep), type: FICHE_E[app] || t, app, nom: court(desc), nf: false, moteur: 1 });
    }
    const a = x => sor.some(s => s[1] === x);
    for (const [rep, app, desc] of sor) {
      let type = 'lampe';
      if (app === 'KM1') type = a('KM2') ? 'moteurAvant' : 'moteur';
      else if (app === 'KM2') type = 'moteurArriere';
      else if (app === 'KM3') type = 'portailOuvrir';
      else if (app === 'KM4') type = 'portailFermer';
      else if (app === 'KM5') type = 'battant1Ouvrir';
      else if (app === 'KM6') type = 'battant1Fermer';
      else if (app === 'KM7') type = 'battant2Ouvrir';
      else if (app === 'KM8') type = 'battant2Fermer';
      else if (app === 'KM▲') type = 'voletMonter';
      else if (app === 'KM▼') type = 'voletDescendre';
      else if (app === 'H1') type = 'voyantV';
      else if (app === 'H2') type = 'voyantR';
      else if (app === 'H3') type = 'feu';
      es.push({ rep: rn(rep), type, app, nom: court(desc), nf: false, moteur: 1 });
    }
    if (a('KM3') && !a('KM4')) es.push({ rep: 'Q6', type: 'portailFermer', app: 'KM4', nom: 'Contacteur portail, fermeture (non utilisé)', nf: false, moteur: 1 });
    const MAG = { 'tapis-caisse': 'tapis', 'tapis-bourrage': 'tapis', 'tapis-urgence': '', 'porte-magasin': 'porte', 'magasin-complet': 'porte', 'eclairage-magasin': '' };
    const magasin = ex.base in MAG;
    if (magasin && MAG[ex.base] === 'tapis') for (const l of es) if (l.app === 'B1') l.type = 'celluleTapis';
    return { format: 'fiche-cablage', version: 1, titre: ex.titre, automate: ex.techno, scene: magasin ? 'magasin' : '', es };
  }

  // ======================================================================== schéma de câblage complet (format de l'éditeur « Schémas d'automatisme »)
  // circuit de commande (boutons → entrées, sorties → bobines / voyants / lampes) + circuit de puissance du moteur, du portail ou du volet.
  // Se charge dans l'éditeur du site (« Ouvrir »), qui l'envoie ensuite à la maquette : la box n'affiche que ces appareils.
  function schemaAuto(ex) {
    const zelio = ex.techno === 'zelio', ZEL = '123456789ABCDEFG';
    const nomE = k => zelio ? 'I' + ZEL[k] : 'I' + (k + 1), nomS = k => zelio ? 'Q' + ZEL[k] : 'Q' + (k + 1);
    const d = { format: 'schema-automatisme', version: 1, titre: ex.titre + ' (câblage)', auteur: 'Site MEV', date: new Date().toLocaleDateString('fr-FR'), symboles: [], fils: [], suivant: 1 };
    let id = 1;
    const S = (type, x, y, rep, props, nom) => { const s = { id: id++, type, x, y, rot: 0, rep: rep || '', nom: nom || '', props: props || {} }; d.symboles.push(s); return s; };
    const F = (a, ia, b, ib, pts) => d.fils.push({ id: id++, a: { s: a.id, i: ia }, b: { s: b.id, i: ib }, pts: pts || [] });
    const cx = 200, cy = 150, x0 = cx - 85 + 10, NH = 14;       // automate à 12 E / 8 S : 14 bornes en haut, 16 en bas
    const iE = k => 2 + k, iQ1 = k => NH + 2 * k, iQ2 = k => NH + 2 * k + 1;
    const num = rep => parseInt(String(rep).slice(1), 10) - 1;
    const sor = ex.es.sorties.slice(), a = x => sor.some(s => s[1] === x);
    if (a('KM3') && !a('KM4')) sor.push(['Q6', 'KM4', 'Contacteur portail, fermeture (non utilisé)']);
    const railL = S('rail', 20, 25, '', { potentiel: 'L', longueur: 280 }), railN = S('rail', 20, 265, '', { potentiel: 'N', longueur: 280 });
    const api = S('automate', cx, cy, 'A1', { modele: zelio ? 'zelio-12' : 'logo-12' }, zelio ? 'Zelio' : 'LOGO!');
    S('texte', 20, 15, '', { texte: 'Circuit de commande' });
    F(railL, 0, api, 0, [[20, 120], [x0, 120]]);
    F(railN, 2, api, 1, [[30, 122], [x0 + 10, 122]]);
    // entrées : appareils alimentés par L, câblés en escalier vers l'automate
    const ent = ex.es.entrees.slice().sort((p, q) => num(p[0]) - num(q[0]));
    ent.forEach(([rep, app, desc], j) => {
      const x = 45 + 25 * j, k = num(rep), xI = x0 + 10 * iE(k), y = 115 - 5 * j, t = TYPE_E[app] || 'bp';
      const type = { bp: 'bpNO', bpNF: 'bpNF', au: 'au', thermique: 'thermique', fdc: 'fdc', cellule: 'cellule', detecteur: 'detecteur', crepuscule: 'crepuscule' }[t];
      const props = type === 'fdc' ? { contact: 'NO', fonction: app === 'SQ1' ? 'portailOuvert' : app === 'SQ2' ? 'portailFerme' : 'libre' } : type === 'detecteur' ? { contact: 'NO' } : {};
      const s = S(type, x, 60, app, props, app === 'S4' ? 'Bouton poussoir' : court(desc));   // « ouverture » dans le nom ferait lire un contact à ouverture
      F(railL, (x - 20) / 5, s, 0);
      F(s, 1, api, iE(k), [[x, y], [xI, y]]);
    });
    // sorties : communs Q.1 alimentés par L, Q.2 vers les bobines, voyants et lampes, puis vers N
    const sk = sor.map(s => [num(s[0]), s]).sort((p, q) => p[0] - q[0]);
    let prec = null;
    sk.forEach(([k, [rep, app, desc]]) => {
      const x1 = x0 + 20 * k, x2 = x1 + 10;
      if (prec === null) F(railL, 0, api, iQ1(k), [[20, 181], [x1, 181]]); else F(api, iQ1(prec), api, iQ1(k), [[x0 + 20 * prec, 181], [x1, 181]]);
      prec = k;
      let s;
      if (/^KM/.test(app)) s = S('bobine', x2, 220, app, {}, court(desc));
      else if (app === 'H1' || app === 'H2') s = S('voyant', x2, 220, app, { couleur: app === 'H1' ? 'vert' : 'rouge' }, court(desc));
      else if (app === 'H3') s = S('feu', x2, 220, app, {}, 'Feu orange');
      else s = S('lampe', x2, 220, 'E1', {}, court(desc));
      F(api, iQ2(k), s, 0);
      F(s, 1, railN, (x2 - 20) / 5);
    });
    // puissance : KM… alimentent le moteur (deux contacteurs = deux sens, deux phases croisées)
    const km = sor.filter(s => /^KM/.test(s[1])).map(s => s[1]);
    if (km.length) {
      const X = 305, qx = X + 30, therm = ex.es.entrees.some(e => e[1] === 'F2');
      const famille = /KM3|KM4/.test(km[0]) ? 'Portail' : /KM5|KM6/.test(km[0]) ? 'Vantail 1 (idem vantail 2)' : /KM[▲▼]/.test(km[0]) ? 'Volet roulant' : 'Moteur';
      S('texte', X, 30, '', { texte: 'Circuit de puissance' });
      const rails = ['L1', 'L2', 'L3'].map((p, k) => S('rail', X, 40 + 5 * k, '', { potentiel: p, longueur: 110 }));
      const q1 = S('disj3', qx, 80, 'Q1', {}, 'Disjoncteur moteur');
      rails.forEach((r, k) => F(r, (qx - 10 + 10 * k - X) / 5, q1, k));
      const kms = km.slice(0, 2).map((r, i) => S('contacteur3', qx + 50 * i, 140, r, {}, ''));
      const f2 = therm ? S('thermique3', qx, 190, 'F2', {}, 'Relais thermique') : null;
      const m = S('moteur3', qx, therm ? 240 : 190, 'M1', {}, famille);
      const cible = f2 || m, haut = k => f2 ? k : k;           // bornes hautes de la cible : indices 0, 1, 2
      [0, 1, 2].forEach(k => {
        F(q1, 3 + k, kms[0], k);
        if (kms[1]) F(q1, 3 + k, kms[1], k, [[qx - 10 + 10 * k, 105 + 5 * k], [qx + 40 + 10 * k, 105 + 5 * k]]);
        F(kms[0], 3 + k, cible, haut(k));
        if (f2) F(f2, 3 + k, m, k);
      });
      if (kms[1]) { d.fils = d.fils.filter(w => !(w.a.s === kms[1].id && w.b.s === cible.id)); [[0, 2, 170], [1, 1, 165], [2, 0, 160]].forEach(([k, j, y]) => F(kms[1], 3 + k, cible, haut(j), [[qx + 40 + 10 * k, y], [qx - 10 + 10 * j, y]])); }
    }
    d.suivant = id;
    return d;
  }

  global.SchemasExercices = { fbd, ladder, cablage, fiche, schemaAuto };
})(window);
