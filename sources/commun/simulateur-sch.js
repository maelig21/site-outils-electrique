/* =====================================================================
   Simulateur de schémas en logique câblée (fichiers SchemaPlic .sch)
   ---------------------------------------------------------------------
   Le fichier .sch contient, pour chaque symbole utilisé (bibli_DAO/symbole) :
     - son dessin : éléments fixes + éléments mobiles au repos (« initiaux ») et actionnés (« final1 », « final2 ») ;
     - ses bornes (position locale) et sa zone (largeur × hauteur) ;
     - son rôle : typ_ele (contact_maitre, contact_esclave, recepteur, source, transfo_mono, moteur_tri_…),
       type_simul (BP_elec, Inter_elec, inter_2_position, fusible, disjoncteur, thermique, bobine, lampe_…, temporisation…),
       simul_1 / simul_2 : paires de bornes reliées en position actionnée (1re / 2e position).
   Position d'un appareil (symb_comp) : x, y, angle (0/90/180/270, sens horaire), Miroir ; un point local (px, py) d'un symbole
   de zone W × H donne, pour angle 90 : (x + H - py, y + px) — vérifié sur les extrémités des fils.
   Simulation : réseaux équipotentiels (fils + contacts fermés), potentiels des sources (L1, L2, L3, N) et des secondaires
   de transformateur ; une bobine colle quand elle voit une tension ; les contacts « esclaves » suivent l'appareil qui porte
   le même repère (bobine, relais thermique, sectionneur) ; contacts temporisés = retard au travail (consigne_tempo, 3 s par défaut).
   Court-circuit : la plus petite protection fermée qui le supprime fond / déclenche.
   ===================================================================== */
(function (global) {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  const enfants = (n, nom) => n ? [...n.children].filter(c => c.tagName === nom) : [];
  const enfant = (n, nom) => enfants(n, nom)[0] || null;
  const tx = (n, nom) => { const c = enfant(n, nom); return c ? c.textContent.trim() : ''; };
  const num = (n, nom) => parseFloat(tx(n, nom).replace(',', '.')) || 0;
  const sansAccent = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const echap = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // ---------------------------------------------------------------- lecture du fichier
  function couleur(s) {
    const p = String(s || '0;0;0').split(';').map(x => parseInt(x, 10) || 0);
    if (p.length === 4) return `rgba(${p[1]},${p[2]},${p[3]},${(p[0] / 255).toFixed(2)})`;
    return `rgb(${p[0]},${p[1]},${p[2]})`;
  }
  const points = cordox => enfants(cordox, 'PointF').map(p => [num(p, 'X'), num(p, 'Y')]).concat(
    // polygones : X / Y à plat dans cordox
    (() => { const xs = enfants(cordox, 'X'), ys = enfants(cordox, 'Y'); return xs.map((x, i) => [parseFloat(x.textContent) || 0, parseFloat((ys[i] || {}).textContent) || 0]); })());
  function primitives(bloc) {
    const r = [];
    if (!bloc) return r;
    for (const l of enfants(enfant(bloc, 'lignes'), 'ligne')) r.push({ t: 'l', pts: points(enfant(l, 'cordox')), c: couleur(tx(l, 'couleur')), e: num(l, 'épaisseur'), tirets: /dash|dot/i.test(tx(l, 'style')) });
    for (const a of enfants(enfant(bloc, 'arcs'), 'arc')) {
      const x = num(a, 'x'), y = num(a, 'y'), w = num(a, 'largeur'), h = num(a, 'hauteur'), d = num(a, 'angle_début'), s = num(a, 'secteur_angulaire');
      const n = Math.max(8, Math.round(Math.abs(s) / 12)), pts = [];
      for (let k = 0; k <= n; k++) { const t = (d + s * k / n) * Math.PI / 180; pts.push([x + w / 2 + w / 2 * Math.cos(t), y + h / 2 + h / 2 * Math.sin(t)]); }
      r.push({ t: Math.abs(s) >= 360 ? 'p' : 'l', pts, c: couleur(tx(a, 'couleur')), e: num(a, 'épaisseur'), plein: tx(a, 'plein') === 'true' });
    }
    for (const p of enfants(enfant(bloc, 'polygones'), 'polygone')) r.push({ t: 'p', pts: points(enfant(p, 'cordox')), c: couleur(tx(p, 'couleur')), plein: true, e: 0.1 });
    for (const t of enfants(enfant(bloc, 'textes'), 'texte')) {
      const s = tx(t, 'tex'); if (!s || s[0] === "'") continue;
      const m = /([\d,.]+)\s*pt/.exec(tx(t, 'font_text')); r.push({ t: 't', x: num(t, 'x'), y: num(t, 'y'), s, taille: m ? parseFloat(m[1].replace(',', '.')) : 1.5 });
    }
    return r;
  }
  const paires = n => enfants(n, 'simul').map(s => [num(s, 'borne1'), num(s, 'borne2')]).filter(([a, b]) => a !== b);
  function lire(texteXml) {
    const doc = new DOMParser().parseFromString(texteXml.replace(/^﻿/, ''), 'application/xml');
    const racine = doc.documentElement;
    if (!racine || racine.tagName !== 'Cls_Schema' || doc.getElementsByTagName('parsererror').length) throw new Error('ce n\'est pas un schéma SchemaPlic (.sch)');
    const symboles = enfants(enfant(racine, 'bibli_DAO'), 'symbole').map(s => ({
      nom: tx(s, 'nom'), typ: tx(s, 'typ_ele'), simul: tx(s, 'type_simul'),
      zone: [num(enfant(s, 'zone'), 'largeur'), num(enfant(s, 'zone'), 'hauteur')],
      bornes: enfants(enfant(s, 'bornes'), 'borne').map(b => ({ n: tx(b, 'nomborne'), x: num(b, 'x'), y: num(b, 'y') })),
      s1: paires(enfant(s, 'simul_1')), s2: paires(enfant(s, 'simul_2')),
      fixe: primitives(enfant(s, 'éléments_fixes')), repos: primitives(enfant(s, 'éléments_mobiles_initiaux')),
      f1: primitives(enfant(s, 'éléments_mobiles_final1')), f2: primitives(enfant(s, 'éléments_mobiles_final2')),
    }));
    const folios = enfants(enfant(racine, 'Classe_folio'), 'Cls_folio').map((folio, f) => {
      const appareils = [];
      for (const c of enfants(enfant(folio, 'Comp_folio'), 'symb_comp')) {
        const macros = enfants(enfant(c, 'tab_macro'), 'Macro_Symb').map(m => ({ sym: symboles[num(m, 'n_bibli')], ox: num(m, 'x'), oy: num(m, 'y') })).filter(m => m.sym);
        if (!macros.length) continue;
        const r = enfant(c, 'repère_électrique'), car = r ? tx(r, 'caractères') : '', idx = r ? tx(r, 'index') : '';
        const rp = enfant(enfant(c, 'Reperage_comp'), 'Reperage');
        const angle = ((num(c, 'angle') % 360) + 360) % 360, w = num(c, 'largeur'), h = num(c, 'hauteur');
        const [W, H] = angle === 90 || angle === 270 ? [h, w] : [w, h];
        const x = num(c, 'x'), y = num(c, 'y'), miroir = tx(c, 'Miroir') === 'true';
        const T = (px, py) => {
          let X = miroir ? W - px : px, Y = py;
          if (angle === 90) [X, Y] = [H - Y, X]; else if (angle === 180) [X, Y] = [W - X, H - Y]; else if (angle === 270) [X, Y] = [Y, W - X];
          return [x + X, y + Y];
        };
        appareils.push({
          id: f + ':' + tx(c, 'n_macro'), rep: car ? car + (idx && idx !== '0' ? idx : '') : '', macros, T, x, y, W, H, angle,
          sym: macros[0].sym, tempo: num(c, 'consigne_tempo'), texteLibre: tx(c, 'Le_texte'),
          repere: rp ? [num(rp, 'X_reperage'), num(rp, 'Y_reperage')] : null,
          bornes: macros.flatMap(m => m.sym.bornes.map(b => ({ n: b.n, p: T(b.x + m.ox, b.y + m.oy) }))),
        });
      }
      const fils = enfants(enfant(folio, 'Cond_folio'), 'conducteur').map(k => {
        const bout = n => { const e = enfant(k, n); return e ? { comp: f + ':' + tx(e, 'compo_n_macro'), borne: tx(enfant(e, 'compo_ex'), 'nomborne'), p: [num(e, 'x'), num(e, 'y')] } : null; };
        const a = bout('tenant'), b = bout('aboutissant');
        const inter = enfants(enfant(k, 'point_inter'), 'conduc_points_inter').map(p => [num(p, 'x'), num(p, 'y')]);
        return a && b ? { a, b, pts: [a.p, ...inter, b.p] } : null;
      }).filter(Boolean);
      return { nom: tx(folio, 'NomFolio') || 'Folio ' + (f + 1), appareils, fils };
    });
    return { folios };
  }

  // ---------------------------------------------------------------- simulation
  // rôle de chaque appareil, d'après typ_ele / type_simul (et le nom du symbole pour les contacts NO / NF)
  function role(a) {
    const s = a.sym, nom = sansAccent(s.nom);
    if (a.fil) return 'fil';                                            // appareil retiré du montage : remplacé par un simple fil
    if (s.typ === 'source') return 'source';
    if (s.typ === 'transfo_mono') return /tri/.test(s.simul) || a.sym.bornes.length >= 6 ? 'transfoTri' : 'transfo';
    if (/^moteur_tri_6/.test(s.typ)) return 'moteur6';
    if (/^moteur_tri/.test(s.typ)) return 'moteur3';
    if (s.typ === 'recepteur' && s.simul === 'bobine') return 'bobine';
    if (s.typ === 'recepteur') return 'lampe';
    if (s.typ === 'contact_maitre') {
      if (s.simul === 'fusible' || s.simul === 'disjoncteur') return 'protection';
      if (s.simul === 'thermique') return 'thermique';
      if (s.simul === 'BP_elec') return 'bp';
      if (s.simul === 'inter_2_position') return 'inter3';
      return 'inter';
    }
    if (s.typ === 'contact_esclave') return s.simul === 'temporisation' ? 'tempo' : 'esclave';
    if (s.typ === 'contact' || /^borne/.test(nom)) return 'borne';
    return 'autre';
  }
  // Appareils des montages d'exemple qui n'ont pas lieu d'être autour du transformateur de commande (le disjoncteur Q2 le protège déjà) : remplacés par un fil.
  const RETIRER = {};
  for (const f of ['moteur-1-sens-automaintien', 'moteur-2-sens-automaintien', 'moteur-2-sens-manu', 'moteur-2-sens-auto', 'moteur-2-sens-auto-manu', 'moteur-2-sens-auto-manu-cellule', 'etoile-triangle', 'moteur-2-sens-etoile-triangle']) RETIRER[f] = ['Q3', 'Q4'];
  const PHASES = { ph1: 'L1', ph2: 'L2', ph3: 'L3', n: 'N' };
  const COULEURS = { L1: '#8B4513', L2: '#1C2226', L3: '#7d8890', N: '#1f6fd1', '+': '#d32f2f', '-': '#3949ab' };

  function creerSimulation(folio, surMessage) {
    const app = folio.appareils.map(a => Object.assign(a, { role: role(a), etat: { position: 0, ferme: true, declenche: false, alim: false, depuis: 0 } }));
    const parId = new Map(app.map(a => [a.id, a]));
    const maitres = new Map();               // repère -> appareil qui commande les contacts « esclaves »
    for (const a of app) if (a.rep && ['bobine', 'thermique', 'protection'].includes(a.role) && !maitres.has(a.rep)) maitres.set(a.rep, a);
    for (const a of app) if (a.rep && a.role === 'bobine') maitres.set(a.rep, a);   // une bobine l'emporte
    const tempoDe = new Map();
    for (const a of app) if (a.rep && a.tempo > 0) tempoDe.set(a.rep, Math.max(tempoDe.get(a.rep) || 0, a.tempo));
    const messages = [];
    let panne = null;                        // dépannage : { type, app | fil } (voir poserPanne)

    // paires de bornes (indices dans la liste du symbole) reliées selon l'état
    function pairesFermees(a) {
      const s = a.sym, n = s.bornes.length;
      const reposParDefaut = () => {
        if (s.s1.length) {
          if (n === 3 && s.s1.length === 1) { const [p, q] = s.s1[0]; const autre = [0, 1, 2].find(k => k !== p && k !== q); return [[p, autre]]; }
          return [];
        }
        return n === 2 ? [[0, 1]] : [];
      };
      if (panne && panne.app === a) {
        if (panne.type === 'contact_ouvert' || panne.type === 'fondu') return [];
        if (panne.type === 'contact_colle') return s.s1.length ? s.s1 : reposParDefaut();
      }
      switch (a.role) {
        case 'fil': return n >= 2 ? [[0, 1]] : [];
        case 'protection': return a.etat.ferme ? s.s1 : [];
        case 'thermique': return s.s1;
        case 'bp': case 'inter': return a.etat.position ? (s.s1.length ? s.s1 : []) : reposParDefaut();
        case 'inter3': return a.etat.position === 1 ? s.s1 : a.etat.position === 2 ? s.s2 : [];
        case 'esclave': case 'tempo': return actionne(a) ? (s.s1.length ? s.s1 : []) : reposParDefaut();
        default: return [];
      }
    }
    function actionne(a) {
      const m = maitres.get(a.rep); if (!m || m === a) return false;
      let act = m.role === 'bobine' ? m.etat.alim : m.role === 'thermique' ? (m.etat.declenche || !!(panne && panne.type === 'thermique_decl' && panne.app === m)) : m.role === 'protection' ? m.etat.ferme : false;
      if (a.role === 'tempo' && m.role === 'bobine') act = m.etat.alim && (performance.now() - m.etat.depuis) >= (tempoDe.get(a.rep) || 3) * 1000;
      return act;
    }

    // réseaux équipotentiels et potentiels
    function calculer() {
      const parent = new Map();
      const trouve = k => { if (!parent.has(k)) parent.set(k, k); while (parent.get(k) !== k) { parent.set(k, parent.get(parent.get(k))); k = parent.get(k); } return k; };
      const unir = (a, b) => { const x = trouve(a), y = trouve(b); if (x !== y) parent.set(x, y); };
      const cle = (id, n) => id + '|' + n;
      for (const f of folio.fils) if (!(panne && panne.fil === f)) unir(cle(f.a.comp, f.a.borne), cle(f.b.comp, f.b.borne));      // fil coupé : pas de liaison
      for (const a of app) {
        const noms = a.sym.bornes.map(b => b.n);
        for (const [p, q] of pairesFermees(a)) if (noms[p] !== undefined && noms[q] !== undefined) unir(cle(a.id, noms[p]), cle(a.id, noms[q]));
        if (a.role === 'borne') {                                    // bornier : chaque borne traverse (1re moitié <-> 2de moitié)
          const t = [...new Set(noms)];
          if (t.length <= 2) t.forEach(n => unir(cle(a.id, t[0]), cle(a.id, n)));
          else { const h = Math.floor(t.length / 2); for (let k = 0; k < h; k++) unir(cle(a.id, t[k]), cle(a.id, t[k + h])); }
        }
      }
      // sources : réseau -> { étiquette, système }
      const pot = new Map(), conflits = new Set();
      const poser = (k, lab, sys) => { const r = trouve(k); const p = pot.get(r); if (p && (p.lab !== lab || p.sys !== sys)) conflits.add(r); else pot.set(r, { lab, sys }); };
      for (const a of app) if (a.role === 'source') for (const b of a.sym.bornes) { const k = sansAccent(b.n.replace(/^'/, '')); if (PHASES[k]) poser(cle(a.id, b.n), PHASES[k], 'reseau'); }
      // transformateurs (plusieurs passes : un secondaire peut en alimenter un autre)
      for (let passe = 0; passe < 3; passe++) for (const a of app) {
        const bs = a.sym.bornes;
        const lab = n => { const r = trouve(cle(a.id, n)); return conflits.has(r) ? null : pot.get(r); };
        if (a.role === 'transfo') {
          const prim = bs.filter(b => /230|400/.test(b.n)), sec = bs.filter(b => !/230|400/.test(b.n));
          const p1 = prim[0] && lab(prim[0].n), p2 = prim[1] && lab(prim[1].n);
          if (p1 && p2 && p1.sys === p2.sys && p1.lab !== p2.lab) for (const b of sec) poser(cle(a.id, b.n), /^'?0V/.test(b.n) ? '-' : '+', 'T:' + a.id);
        } else if (a.role === 'transfoTri') {
          const h = Math.floor(bs.length / 2);
          const ps = bs.slice(0, h).map(b => lab(b.n));
          if (ps.every(Boolean) && new Set(ps.map(p => p.lab)).size === h) bs.slice(h).forEach((b, k) => poser(cle(a.id, b.n), ps[k].lab, 'T:' + a.id));
        }
      }
      const potentiel = (id, n) => { const r = trouve(cle(id, n)); return conflits.has(r) ? null : pot.get(r) || null; };
      return { trouve, cle, potentiel, conflits, pot };
    }
    const tension = (R, a, n1, n2) => { const p = R.potentiel(a.id, n1), q = R.potentiel(a.id, n2); return !!(p && q && p.sys === q.sys && p.lab !== q.lab); };

    // court-circuit : on ouvre la plus petite protection qui le supprime
    function traiterCourtCircuit(R) {
      if (!R.conflits.size) return false;
      const prot = app.filter(a => a.role === 'protection' && a.etat.ferme).sort((a, b) => a.sym.bornes.length - b.sym.bornes.length);
      for (const p of prot) {
        p.etat.ferme = false;
        const R2 = calculer();
        if (R2.conflits.size < R.conflits.size) { surMessage('Court-circuit ! ' + (p.rep || 'La protection') + ' a ' + (/fusible/.test(p.sym.simul) ? 'fondu' : 'déclenché') + '. Cliquez dessus pour la réarmer après avoir corrigé la cause.', 'erreur'); return true; }
        p.etat.ferme = true;
      }
      surMessage('Court-circuit entre deux potentiels, sans protection pour le couper.', 'erreur');
      return false;
    }

    let R = null;
    function stabiliser() {
      for (let tour = 0; tour < 30; tour++) {
        R = calculer();
        if (traiterCourtCircuit(R)) continue;
        let change = false;
        for (const a of app) if (a.role === 'bobine') {
          const ns = a.sym.bornes.map(b => b.n);
          const v = (panne && panne.type === 'bobine_coupee' && panne.app === a) ? false : tension(R, a, ns[0], ns[1]);
          if (v !== a.etat.alim) { a.etat.alim = v; a.etat.depuis = performance.now(); change = true; }
        }
        if (!change) break;
      }
      return R;
    }

    // état des récepteurs pour l'affichage
    function moteur(a) {
      const P = n => R.potentiel(a.id, n);
      const U = P('U'), V = P('V'), W = P('W');
      if (!(U && V && W) || U.sys !== V.sys || V.sys !== W.sys) return null;
      const ordre = [U, V, W].map(p => ({ L1: 0, L2: 1, L3: 2 })[p.lab]);
      if (ordre.some(o => o === undefined) || new Set(ordre).size !== 3) return { marche: false, texte: 'deux phases seulement' };
      const sens = (ordre[1] - ordre[0] + 3) % 3 === 1 ? 1 : -1;
      if (a.role === 'moteur6') {
        const r = n => R.trouve(R.cle(a.id, n));
        const etoile = r('X') === r('Y') && r('Y') === r('Z');
        const triangle = r('U') === r('Z') && r('V') === r('X') && r('W') === r('Y');
        if (!etoile && !triangle) return { marche: false, texte: 'enroulements non couplés' };
        return { marche: true, sens, couplage: etoile ? 'étoile' : 'triangle' };
      }
      return { marche: true, sens };
    }

    function cliquer(a, appui) {
      if (a.role === 'bp') { a.etat.position = appui ? 1 : 0; }
      else if (appui === false) return;
      else if (a.role === 'inter') a.etat.position = a.etat.position ? 0 : 1;
      else if (a.role === 'inter3') a.etat.position = (a.etat.position + 1) % 3;
      else if (a.role === 'protection') a.etat.ferme = !a.etat.ferme;
      else if (a.role === 'thermique') a.etat.declenche = !a.etat.declenche;
      stabiliser();
    }
    function reinitialiser() {
      for (const a of app) Object.assign(a.etat, { position: 0, ferme: true, declenche: false, alim: false, depuis: 0 });
      stabiliser();
    }
    // ------------------------------------------------------------ dépannage : pannes cachées, mesures
    const nomApp = a => (a.rep || '?') + ' (' + String(a.sym.nom || '').replace(/\.$/, '').toLowerCase() + ')';
    const decrire = p => {
      if (p.type === 'fil') { const A = parId.get(p.fil.a.comp), B = parId.get(p.fil.b.comp); return 'Fil coupé (ou borne desserrée) entre ' + nomApp(A) + ', borne ' + p.fil.a.borne + ', et ' + nomApp(B) + ', borne ' + p.fil.b.borne; }
      if (p.type === 'contact_ouvert') return 'Contact ' + nomApp(p.app) + ' qui ne se ferme plus';
      if (p.type === 'contact_colle') return 'Contact ' + nomApp(p.app) + ' collé : il reste fermé';
      if (p.type === 'fondu') return (p.app.sym.simul === 'fusible' ? 'Fusible fondu : ' : 'Protection hors service : ') + nomApp(p.app);
      if (p.type === 'thermique_decl') return 'Relais thermique ' + (p.app.rep || '') + ' déclenché';
      return 'Bobine ' + (p.app.rep || '') + ' coupée (enroulement ouvert)';
    };
    // signature de comportement : ce que fait le montage quand on manœuvre chaque commande (pour ne choisir que des pannes visibles)
    function signature() {
      reinitialiser();
      const obs = () => app.filter(x => x.role === 'bobine' && x.etat.alim).map(x => x.id).join('.') + '/' + app.filter(x => /^moteur/.test(x.role)).map(x => { const m = moteur(x); return m ? (m.marche ? m.sens + (m.couplage || '') : m.texte) : '-'; }).join('.') + '/' + app.filter(x => x.role === 'lampe' && allumeApp(x)).map(x => x.id).join('.');
      const sig = [obs()];
      for (const a of app.filter(x => x.role === 'bp' || x.role === 'inter')) {
        cliquer(a, true); sig.push(obs()); if (a.role === 'bp') { cliquer(a, false); sig.push(obs()); }
        reinitialiser();
      }
      return sig.join('|');
    }
    const allumeApp = a => { const ns = a.sym.bornes.map(b => b.n); return R && tension(R, a, ns[0], ns[1]); };
    function candidatsPannes(filtre) {
      const c = [];
      if (!filtre || filtre === 'fil') for (const f of folio.fils) if (parId.get(f.a.comp) && parId.get(f.b.comp) && parId.get(f.a.comp).role !== 'fil' && parId.get(f.b.comp).role !== 'fil') c.push({ type: 'fil', fil: f });
      for (const a of app) {
        if (!filtre || filtre === 'contact') { if (['bp', 'inter', 'esclave', 'tempo'].includes(a.role)) { c.push({ type: 'contact_ouvert', app: a }); c.push({ type: 'contact_colle', app: a }); } }
        if (!filtre || filtre === 'bobine') if (a.role === 'bobine') c.push({ type: 'bobine_coupee', app: a });
        if (!filtre || filtre === 'protection') if (a.role === 'protection') c.push({ type: 'fondu', app: a });
        if (!filtre || filtre === 'thermique') if (a.role === 'thermique') c.push({ type: 'thermique_decl', app: a });
      }
      return c;
    }
    function poserPanne(p) { panne = p; if (p) p.description = decrire(p); reinitialiser(); return p; }
    // choisit au hasard une panne qui change réellement le comportement du montage
    function panneAuHasard(filtre) {
      panne = null; const ref = signature(), cands = candidatsPannes(filtre);
      for (let i = cands.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [cands[i], cands[j]] = [cands[j], cands[i]]; }
      for (const p of cands) { panne = p; if (signature() !== ref) { panne = null; return poserPanne(p); } }
      panne = null; reinitialiser(); return null;
    }
    // mesures : points = { app, borne } ou { fil, bout:'a'|'b' }
    const potPoint = pt => pt.fil ? (R && R.potentiel(pt.fil[pt.bout].comp, pt.fil[pt.bout].borne)) : (R && R.potentiel(pt.app.id, pt.borne));
    const reseauPoint = pt => pt.fil ? R.trouve(R.cle(pt.fil[pt.bout].comp, pt.fil[pt.bout].borne)) : R.trouve(R.cle(pt.app.id, pt.borne));
    function voltmetre(A, B) {
      const p = potPoint(A), q = potPoint(B);
      if (!p || !q || p.sys !== q.sys || p.lab === q.lab) return 0;
      if (p.sys === 'reseau') return (p.lab === 'N' || q.lab === 'N') ? 230 : 400;
      return /^T:/.test(p.sys) && /^L/.test(p.lab) ? 400 : 24;
    }
    function continuite(A, B) {
      if (A.app && B.app && A.app === B.app && A.app.role === 'bobine' && A.borne !== B.borne) return panne && panne.type === 'bobine_coupee' && panne.app === A.app ? { ok: false, texte: 'circuit ouvert (∞) : la bobine est coupée' } : { ok: true, texte: 'bobine : environ 160 Ω (bobine en bon état)' };
      const ok = reseauPoint(A) === reseauPoint(B);
      return { ok, texte: ok ? 'continuité (le buzzer sonne)' : 'pas de continuité (circuit ouvert)' };
    }
    stabiliser();
    return {
      app, parId, cliquer, reinitialiser, stabiliser, actionne, moteur, pairesFermees, messages,
      panne: () => panne, poserPanne, retirerPanne: () => { panne = null; reinitialiser(); }, panneAuHasard, voltmetre, continuite, pointVivant: pt => !!potPoint(pt), nomApp,
      potentielBorne: (id, n) => R && R.potentiel(id, n),
      allume: a => { const ns = a.sym.bornes.map(b => b.n); return R && tension(R, a, ns[0], ns[1]); },
      tempoEnCours: () => app.some(a => a.role === 'bobine' && a.etat.alim && [...tempoDe.keys()].includes(a.rep) && performance.now() - a.etat.depuis < (tempoDe.get(a.rep) || 3) * 1000 + 200),
    };
  }

  // ---------------------------------------------------------------- affichage
  const CLIQUABLES = { bp: 'Maintenir appuyé', inter: 'Cliquer pour basculer', inter3: 'Cliquer pour changer de position', protection: 'Cliquer pour ouvrir / fermer', thermique: 'Cliquer pour faire déclencher / réarmer le relais thermique' };
  function svgPrim(pr, T, epaisseurMin) {
    if (pr.t === 't') { const [x, y] = T(pr.x, pr.y); return `<text x="${x.toFixed(2)}" y="${(y + pr.taille * 0.9).toFixed(2)}" font-size="${(pr.taille * 1.3).toFixed(2)}" font-family="Arial, sans-serif" fill="#1C2226">${echap(pr.s)}</text>`; }
    if (!pr.pts.length) return '';
    const d = pr.pts.map((p, i) => { const [x, y] = T(p[0], p[1]); return (i ? 'L' : 'M') + x.toFixed(2) + ',' + y.toFixed(2); }).join('') + (pr.t === 'p' ? 'Z' : '');
    const plein = pr.t === 'p' && pr.plein;
    return `<path d="${d}" fill="${plein ? pr.c : 'none'}" stroke="${pr.c}" stroke-width="${Math.max(epaisseurMin, pr.e * 2).toFixed(2)}" stroke-linecap="round" stroke-linejoin="round"${pr.tirets ? ' stroke-dasharray="1 .8"' : ''}/>`;
  }

  function monter(conteneur) {
    conteneur.classList.add('simsch');
    conteneur.innerHTML = `
      <div class="simsch-barre"><span class="simsch-titre"></span><span class="simsch-folio"></span>
        <button type="button" class="simsch-btn" data-a="raz" title="Remettre tous les appareils au repos">⟲ Remise à zéro</button>
        <button type="button" class="simsch-btn" data-a="ajuster" title="Voir tout le schéma">Tout voir</button>
        <button type="button" class="simsch-btn" data-a="dep" aria-pressed="false" title="Dépannage : une panne cachée est introduite, à trouver avec le voltmètre">🔧 Dépannage</button></div>
      <div class="simsch-dep" hidden>
        <div class="simsch-dep-l"><select data-d="type" aria-label="Type de panne"><option value="">Panne au hasard</option><option value="fil">Fil coupé / borne desserrée</option><option value="contact">Contact (ne se ferme plus, collé)</option><option value="bobine">Bobine coupée</option><option value="protection">Fusible fondu</option><option value="thermique">Relais thermique déclenché</option></select>
          <button type="button" class="simsch-btn principal" data-d="nouvelle">Nouvelle panne</button>
          <button type="button" class="simsch-btn" data-d="reveler" hidden>Voir la panne</button><button type="button" class="simsch-btn" data-d="reparer" hidden>Réparer</button></div>
        <div class="simsch-dep-outils" role="group" aria-label="Outils"><button type="button" class="simsch-btn" data-o="manoeuvre" aria-pressed="true">☝ Manœuvrer</button><button type="button" class="simsch-btn" data-o="volt" aria-pressed="false">Voltmètre</button><button type="button" class="simsch-btn" data-o="continuite" aria-pressed="false">Continuité (hors tension)</button><button type="button" class="simsch-btn" data-o="designer" aria-pressed="false">Désigner la panne</button>
          <button type="button" class="simsch-btn principal" data-d="valider" hidden>Valider mon diagnostic</button></div>
        <div class="simsch-dep-info" aria-live="polite">Cliquez sur « Nouvelle panne » : une panne cachée est introduite. Manœuvrez le montage, observez ce qui ne va pas, puis cherchez avec le voltmètre.</div>
      </div>
      <div class="simsch-corps"><svg class="simsch-svg" xmlns="${NS}"></svg>
        <div class="simsch-aide">Cliquez sur les boutons (maintenir appuyé), interrupteurs, fins de course, commutateurs, fusibles et relais thermique. Fils en couleur = sous tension (L1 marron, L2 noir, L3 gris, N bleu ; 24 V : rouge / bleu foncé). Molette = zoom, glisser = déplacer. <button type="button" class="simsch-fermer-aide" aria-label="Masquer l'aide">✕</button></div></div>
      <div class="simsch-etat"></div>`;
    const svg = conteneur.querySelector('svg'), etat = conteneur.querySelector('.simsch-etat');
    let sim = null, folio = null, vue = null, bornesVue = null, minuterie = null;
    const dep = { actif: false, outil: 'manoeuvre', sondes: [], choix: null, revele: false, essais: 0, resolu: false };   // état du mode dépannage
    let message = null;
    const surMessage = (t, genre) => { message = { t, genre, quand: Date.now() }; };

    function dessiner() {
      if (!sim) return;
      let html = '';
      // fils colorés selon le potentiel
      for (const f of folio.fils) {
        const p = sim.potentielBorne(f.a.comp, f.a.borne) || sim.potentielBorne(f.b.comp, f.b.borne);
        const c = dep.actif ? '#8a948f' : p ? (COULEURS[p.lab] || '#d32f2f') : '#aeb6b2';      // en dépannage, les fils ne se colorent plus : il faut mesurer
        html += `<polyline points="${f.pts.map(q => q.join(',')).join(' ')}" fill="none" stroke="${c}" stroke-width="${dep.actif ? 0.4 : p ? 0.55 : 0.3}" stroke-linejoin="round"/>`;
      }
      for (const a of sim.app) {
        if (a.role === 'fil') {                                          // appareil retiré : un fil direct entre ses deux bornes, coloré selon le potentiel
          const p = a.bornes.length >= 2 ? (sim.potentielBorne(a.id, a.sym.bornes[0].n) || sim.potentielBorne(a.id, a.sym.bornes[1].n)) : null;
          if (a.bornes.length >= 2) html += `<line x1="${a.bornes[0].p[0]}" y1="${a.bornes[0].p[1]}" x2="${a.bornes[1].p[0]}" y2="${a.bornes[1].p[1]}" stroke="${p ? (COULEURS[p.lab] || '#d32f2f') : '#aeb6b2'}" stroke-width="${p ? 0.55 : 0.3}" stroke-linecap="round"/>`;
          continue;
        }
        const actionne = a.role === 'bp' || a.role === 'inter' ? a.etat.position > 0 : a.role === 'inter3' ? a.etat.position : a.role === 'esclave' || a.role === 'tempo' ? sim.actionne(a)
          : a.role === 'protection' ? a.etat.ferme : a.role === 'thermique' ? a.etat.declenche : false;   // protection fermée = dessin « actionné » (contacts reliés, comme les paires simul_1) ; ouverte = dessin au repos
        let g = '';
        for (const m of a.macros) {
          const T = (px, py) => a.T(px + m.ox, py + m.oy);
          const mob = actionne === 2 ? (m.sym.f2.length ? m.sym.f2 : m.sym.f1) : actionne ? (m.sym.f1.length ? m.sym.f1 : m.sym.repos) : m.sym.repos;
          for (const pr of [...m.sym.fixe, ...mob]) g += svgPrim(pr, T, 0.22);
        }
        // surbrillances : bobine alimentée, voyant allumé, moteur en marche
        const [x0, y0] = [a.x, a.y], w = a.angle === 90 || a.angle === 270 ? a.H : a.W, h = a.angle === 90 || a.angle === 270 ? a.W : a.H;
        if (a.role === 'bobine' && a.etat.alim && !dep.actif) g =`<rect x="${x0}" y="${y0}" width="${w}" height="${h}" rx="1.5" fill="rgba(46,184,92,.28)"/>` + g;
        if (a.role === 'lampe' && sim.allume(a)) g = `<circle cx="${x0 + w / 2}" cy="${y0 + h / 2}" r="${Math.min(w, h) * 0.55}" fill="rgba(255,200,40,.75)"/>` + g;
        if (a.role === 'moteur3' || a.role === 'moteur6') {
          const m = sim.moteur(a);
          if (m && m.marche) g += `<text x="${x0 + w / 2}" y="${y0 - 2}" text-anchor="middle" font-size="3.2" font-weight="700" fill="#1e7d3a" font-family="Arial">${m.sens > 0 ? '↻ sens 1' : '↺ sens 2'}${m.couplage ? ' · ' + m.couplage : ''}</text>`;
          else if (m) g += `<text x="${x0 + w / 2}" y="${y0 - 2}" text-anchor="middle" font-size="2.6" fill="#b3261e" font-family="Arial">${m.texte}</text>`;
        }
        if (a.rep && a.repere) g += `<text x="${a.repere[0]}" y="${a.repere[1]}" font-size="2.4" font-weight="700" fill="#1C2226" font-family="Arial">${echap(a.rep)}</text>`;
        if (a.texteLibre) g += `<text x="${a.x}" y="${a.y + 3}" font-size="3" fill="#1C2226" font-family="Arial">${echap(a.texteLibre)}</text>`;
        if (CLIQUABLES[a.role]) g += `<rect class="simsch-clic" data-id="${a.id}" x="${x0 - 1}" y="${y0 - 1}" width="${w + 2}" height="${h + 2}" rx="1.5"><title>${echap((a.rep ? a.rep + ' : ' : '') + CLIQUABLES[a.role])}</title></rect>`;
        html += `<g>${g}</g>`;
      }
      if (dep.actif) html += surcouchesDep();
      svg.innerHTML = html;
      majEtat();
    }
    // ---------------------------------------------------------------- dépannage : outils, mesures, diagnostic
    const panneauDep = conteneur.querySelector('.simsch-dep'), infoDep = conteneur.querySelector('.simsch-dep-info');
    const dimsApp = a => [a.angle === 90 || a.angle === 270 ? a.H : a.W, a.angle === 90 || a.angle === 270 ? a.W : a.H];
    function surcouchesDep() {
      let s = '';
      const cadre = (a, c) => { const [w, h] = dimsApp(a); return `<rect x="${a.x - 0.8}" y="${a.y - 0.8}" width="${w + 1.6}" height="${h + 1.6}" rx="1.2" fill="rgba(255,152,0,.12)" stroke="${c}" stroke-width=".6" pointer-events="none"/>`; };
      const trait = (f, c) => `<polyline points="${f.pts.map(q => q.join(',')).join(' ')}" fill="none" stroke="${c}" stroke-width="1.1" stroke-linejoin="round" opacity=".8" pointer-events="none"/>`;
      const marque = (x, y, c, t) => `<circle cx="${x}" cy="${y}" r="1.1" fill="${c}" stroke="#fff" stroke-width=".35" pointer-events="none"/><text x="${x + 1.5}" y="${y - 1.2}" font-size="2.3" font-weight="700" fill="${c}" font-family="Arial" pointer-events="none">${t}</text>`;
      if (dep.choix) s += dep.choix.app ? cadre(dep.choix.app, '#ef6c00') : trait(dep.choix.fil, '#ef6c00');
      const p = sim.panne();
      if (dep.revele && p) s += p.fil ? trait(p.fil, '#d32f2f') : cadre(p.app, '#d32f2f');
      dep.sondes.forEach((q, i) => { s += marque(q.p[0], q.p[1], i ? '#d32f2f' : '#1c2226', i ? 'rouge' : 'noire'); });
      return s;
    }
    const pointSvg = e => { const q = svg.createSVGPoint(); q.x = e.clientX; q.y = e.clientY; const r = q.matrixTransform(svg.getScreenCTM().inverse()); return [r.x, r.y]; };
    const distSeg = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy, t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0; return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy); };
    function viser(pt, designer) {
      let best = null, bd = 2.4;
      for (const a of sim.app) for (const b of a.bornes) { const d = Math.hypot(b.p[0] - pt[0], b.p[1] - pt[1]); if (d < bd) { bd = d; best = { app: a, borne: b.n, p: b.p }; } }
      if (best && !designer) return best;
      let bf = null, bdf = 1.5;
      for (const f of folio.fils) for (let i = 1; i < f.pts.length; i++) { const d = distSeg(pt, f.pts[i - 1], f.pts[i]); if (d < bdf) { bdf = d; bf = { fil: f, bout: Math.hypot(pt[0] - f.a.p[0], pt[1] - f.a.p[1]) <= Math.hypot(pt[0] - f.b.p[0], pt[1] - f.b.p[1]) ? 'a' : 'b', p: pt }; } }
      if (designer) {
        for (const a of sim.app) { if (a.role === 'fil' || a.role === 'borne') continue; const [w, h] = dimsApp(a); if (pt[0] >= a.x && pt[0] <= a.x + w && pt[1] >= a.y && pt[1] <= a.y + h) return { app: a }; }
        return bf;
      }
      return bf;
    }
    const nomPoint = q => q.fil ? 'fil' : (q.app.rep || '?') + ' borne ' + q.borne;
    function infoOutil() {
      if (dep.resolu) return;
      const t = { manoeuvre: 'Manœuvrez les commandes (boutons, interrupteurs, protections) et observez le moteur, les voyants. En dépannage, un bouton poussoir reste appuyé jusqu\'au clic suivant : vous pouvez mesurer pendant ce temps.', volt: 'Voltmètre : cliquez sur un premier point (pointe noire), puis sur un second (pointe rouge) : la tension entre les deux s\'affiche. Le circuit doit être sous tension.', continuite: 'Continuité : ouvrez d\'abord le sectionneur Q1 (circuit hors tension), puis cliquez deux points. Sur une bobine, cliquez ses deux bornes : on mesure sa résistance.', designer: 'Cliquez sur l\'appareil ou le fil que vous accusez, puis « Valider mon diagnostic ».' }[dep.outil];
      infoDep.textContent = t;
    }
    function choisirOutil(o) {
      dep.outil = o; dep.sondes = []; if (o !== 'designer') dep.choix = null;
      for (const b of panneauDep.querySelectorAll('[data-o]')) b.setAttribute('aria-pressed', b.dataset.o === o);
      panneauDep.querySelector('[data-d="valider"]').hidden = o !== 'designer' || !sim.panne();
      svg.style.cursor = o === 'manoeuvre' ? 'grab' : 'crosshair'; infoOutil(); dessiner();
    }
    function actionOutil(pt) {
      if (dep.outil === 'designer') {
        const c = viser(pt, true); dep.choix = c ? (c.app ? { app: c.app } : { fil: c.fil }) : null;
        infoDep.textContent = dep.choix ? 'Vous accusez : ' + (dep.choix.app ? sim.nomApp(dep.choix.app) : 'un fil') + '. Validez ou choisissez autre chose.' : 'Rien à cet endroit : visez un appareil ou un fil.';
        dessiner(); return;
      }
      const c = viser(pt, false);
      if (!c) { infoDep.textContent = 'Visez une borne d\'appareil ou un fil.'; return; }
      if (dep.outil === 'continuite' && sim.pointVivant(c)) { infoDep.textContent = 'Danger : ce point est sous tension. Ne mesurez jamais la continuité sous tension : ouvrez d\'abord le sectionneur Q1 (clic dessus, en mode « Manœuvrer »), puis recommencez.'; return; }
      if (dep.sondes.length >= 2) dep.sondes = [];
      dep.sondes.push(c);
      if (dep.sondes.length === 1) infoDep.textContent = 'Pointe noire posée sur ' + nomPoint(c) + '. Cliquez le second point.';
      else {
        const [A, B] = dep.sondes;
        if (dep.outil === 'volt') { const u = sim.voltmetre(A, B); infoDep.innerHTML = 'Entre ' + echap(nomPoint(A)) + ' et ' + echap(nomPoint(B)) + ' : <b>' + u + ' V</b>' + (u ? '' : ' (aucune tension)'); }
        else { const r = sim.continuite(A, B); infoDep.innerHTML = 'Entre ' + echap(nomPoint(A)) + ' et ' + echap(nomPoint(B)) + ' : <b>' + echap(r.texte) + '</b>'; }
      }
      dessiner();
    }
    function nouvellePanne() {
      const filtre = panneauDep.querySelector('[data-d="type"]').value;
      const p = sim.panneAuHasard(filtre);
      dep.sondes = []; dep.choix = null; dep.revele = false; dep.resolu = false; dep.essais = 0;
      if (!p) { infoDep.textContent = 'Aucune panne de ce type ne change le comportement de ce montage : choisissez un autre type.'; panneauDep.querySelector('[data-d="reveler"]').hidden = true; dessiner(); return; }
      panneauDep.querySelector('[data-d="reveler"]').hidden = false; panneauDep.querySelector('[data-d="reparer"]').hidden = true;
      message = null; choisirOutil('manoeuvre');
      infoDep.textContent = 'Une panne a été introduite. Essayez de démarrer le montage : qu\'est-ce qui ne va pas ? Puis mesurez pour trouver la cause.';
    }
    function valider() {
      const p = sim.panne(), c = dep.choix; if (!p || !c) { infoDep.textContent = 'Choisissez d\'abord un appareil ou un fil.'; return; }
      dep.essais++;
      const bon = p.fil ? c.fil === p.fil : c.app === p.app;
      if (bon) { dep.resolu = true; dep.revele = true; infoDep.innerHTML = '<b>Bravo !</b> C\'est bien cela : ' + echap(p.description) + '. (' + dep.essais + ' essai' + (dep.essais > 1 ? 's' : '') + ')'; panneauDep.querySelector('[data-d="reparer"]').hidden = false; }
      else infoDep.innerHTML = '<b>Ce n\'est pas la panne.</b> Revenez à vos mesures : où la tension disparaît-elle ?';
      dessiner();
    }
    function basculerDep() {
      dep.actif = !dep.actif; const b = conteneur.querySelector('[data-a="dep"]');
      b.setAttribute('aria-pressed', dep.actif); panneauDep.hidden = !dep.actif;
      if (!dep.actif) { sim.retirerPanne(); dep.sondes = []; dep.choix = null; dep.revele = false; dep.outil = 'manoeuvre'; svg.style.cursor = ''; message = null; }
      else { infoDep.textContent = 'Cliquez sur « Nouvelle panne » : une panne cachée est introduite. Manœuvrez le montage, observez ce qui ne va pas, puis cherchez avec le voltmètre.'; }
      dessiner();
    }
    function majEtat() {
      const lignes = [];
      if (message && Date.now() - message.quand < 20000) lignes.push(`<div class="simsch-msg ${message.genre || ''}">${echap(message.t)}</div>`);
      for (const a of sim.app) {
        if (a.role === 'moteur3' || a.role === 'moteur6') { const m = sim.moteur(a); lignes.push(`<div><b>${echap(a.rep || 'Moteur')}</b> : ${m && m.marche ? 'tourne ' + (m.sens > 0 ? 'dans le sens 1 ↻' : 'dans le sens 2 ↺') + (m.couplage ? ' (' + m.couplage + ')' : '') : m ? m.texte : 'à l\'arrêt'}</div>`); }
      }
      const bobines = sim.app.filter(a => a.role === 'bobine');
      if (bobines.length && !dep.actif) lignes.push('<div>Bobines alimentées : ' + (bobines.filter(a => a.etat.alim).map(a => '<b>' + echap(a.rep) + '</b>').join(', ') || 'aucune') + '</div>');
      const voyants = sim.app.filter(a => a.role === 'lampe');
      if (voyants.length) lignes.push('<div>Voyants allumés : ' + (voyants.filter(a => sim.allume(a)).map(a => '<b>' + echap(a.rep) + '</b>').join(', ') || 'aucun') + '</div>');
      const ouverts = sim.app.filter(a => a.role === 'protection' && !a.etat.ferme);
      if (ouverts.length) lignes.push('<div class="simsch-msg erreur">Protection ouverte : ' + ouverts.map(a => echap(a.rep || '?')).join(', ') + '</div>');
      const th = sim.app.filter(a => a.role === 'thermique' && a.etat.declenche);
      if (th.length) lignes.push('<div class="simsch-msg erreur">Relais thermique déclenché : ' + th.map(a => echap(a.rep)).join(', ') + '</div>');
      etat.innerHTML = lignes.join('');
    }
    function appliquerVue() { svg.setAttribute('viewBox', `${vue.x} ${vue.y} ${vue.w} ${vue.h}`); }
    function ajuster() {
      if (!bornesVue) return;
      const r = svg.getBoundingClientRect(); if (!r.width) return;
      const [x0, y0, x1, y1] = bornesVue, m = 6;
      const k = Math.max((x1 - x0 + 2 * m) / r.width, (y1 - y0 + 2 * m) / r.height);
      vue = { w: r.width * k, h: r.height * k }; vue.x = (x0 + x1) / 2 - vue.w / 2; vue.y = (y0 + y1) / 2 - vue.h / 2;
      appliquerVue();
    }
    // interactions
    let appuye = null, glisse = null;
    svg.addEventListener('pointerdown', e => {
      const c = e.target.closest('.simsch-clic');
      if (c && e.button === 0 && !(dep.actif && dep.outil !== 'manoeuvre')) { const a = sim.parId.get(c.dataset.id);
        if (a.role === 'bp' && dep.actif) sim.cliquer(a, !a.etat.position);      // dépannage : le bouton reste appuyé jusqu'au clic suivant (on peut mesurer pendant ce temps)
        else { sim.cliquer(a, true); if (a.role === 'bp') { appuye = a; svg.setPointerCapture(e.pointerId); } }
        dessiner(); return; }
      glisse = { x: e.clientX, y: e.clientY, v: Object.assign({}, vue) }; svg.setPointerCapture(e.pointerId);
    });
    svg.addEventListener('pointermove', e => {
      if (!glisse) return;
      const k = vue.w / svg.getBoundingClientRect().width;
      vue.x = glisse.v.x - (e.clientX - glisse.x) * k; vue.y = glisse.v.y - (e.clientY - glisse.y) * k; appliquerVue();
    });
    const fin = () => { if (appuye) { sim.cliquer(appuye, false); appuye = null; dessiner(); } glisse = null; };
    svg.addEventListener('pointerup', e => { const g = glisse; fin(); if (g && dep.actif && dep.outil !== 'manoeuvre' && Math.hypot(e.clientX - g.x, e.clientY - g.y) < 5) actionOutil(pointSvg(e)); });
    svg.addEventListener('pointercancel', fin);
    svg.addEventListener('wheel', e => {
      e.preventDefault(); if (!vue) return;
      const r = svg.getBoundingClientRect(), k = e.deltaY > 0 ? 1.15 : 1 / 1.15;
      const px = vue.x + (e.clientX - r.left) / r.width * vue.w, py = vue.y + (e.clientY - r.top) / r.height * vue.h;
      vue.x = px - (px - vue.x) * k; vue.y = py - (py - vue.y) * k; vue.w *= k; vue.h *= k; appliquerVue();
    }, { passive: false });
    conteneur.querySelector('[data-a="raz"]').addEventListener('click', () => { if (sim) { message = null; sim.reinitialiser(); dessiner(); } });
    conteneur.querySelector('[data-a="ajuster"]').addEventListener('click', ajuster);
    conteneur.querySelector('.simsch-fermer-aide').addEventListener('click', () => { conteneur.querySelector('.simsch-aide').hidden = true; });
    conteneur.querySelector('[data-a="dep"]').addEventListener('click', () => { if (sim) basculerDep(); });
    panneauDep.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b || !sim) return;
      if (b.dataset.o) { choisirOutil(b.dataset.o); return; }
      const d = b.dataset.d;
      if (d === 'nouvelle') nouvellePanne();
      else if (d === 'valider') valider();
      else if (d === 'reveler') { const p = sim.panne(); if (p) { dep.revele = true; infoDep.innerHTML = 'La panne était : <b>' + echap(p.description) + '</b>.'; panneauDep.querySelector('[data-d="reparer"]').hidden = false; dessiner(); } }
      else if (d === 'reparer') { sim.retirerPanne(); dep.revele = false; dep.choix = null; dep.sondes = []; dep.resolu = false; message = null; panneauDep.querySelector('[data-d="reparer"]').hidden = true; panneauDep.querySelector('[data-d="reveler"]').hidden = true; panneauDep.querySelector('[data-d="valider"]').hidden = true; infoDep.textContent = 'Panne réparée : le montage fonctionne de nouveau. Cliquez sur « Nouvelle panne » pour continuer.'; dessiner(); }
    });
    if (global.ResizeObserver) new ResizeObserver(() => { if (vue) { const r = svg.getBoundingClientRect(); if (r.width) { vue.h = vue.w * r.height / r.width; appliquerVue(); } } }).observe(svg);

    function ouvrir(texteXml, nom) {
      const modele = lire(texteXml);
      folio = modele.folios.find(f => f.appareils.length) || modele.folios[0];
      if (!folio) throw new Error('schéma vide');
      // montages d'exemple : certains appareils sont retirés (remplacés par un fil), voir RETIRER
      const retirer = RETIRER[String(nom || '').toLowerCase().replace(/\.sch$/, '')] || [];
      if (retirer.length) for (const a of folio.appareils) a.fil = !!(a.rep && retirer.includes(a.rep));
      message = null;
      sim = creerSimulation(folio, surMessage);
      dep.sondes = []; dep.choix = null; dep.revele = false; dep.resolu = false; dep.outil = 'manoeuvre';       // nouveau schéma : plus de panne en cours
      if (dep.actif) { for (const x of panneauDep.querySelectorAll('[data-o]')) x.setAttribute('aria-pressed', x.dataset.o === 'manoeuvre'); for (const x of panneauDep.querySelectorAll('[data-d="reveler"],[data-d="reparer"],[data-d="valider"]')) x.hidden = true; infoDep.textContent = 'Cliquez sur « Nouvelle panne » : une panne cachée est introduite.'; }
      const xs = [], ys = [];
      for (const a of folio.appareils) for (const b of a.bornes) { xs.push(b.p[0]); ys.push(b.p[1]); }
      for (const a of folio.appareils) { xs.push(a.x, a.x + Math.max(a.W, a.H)); ys.push(a.y, a.y + Math.max(a.W, a.H)); }
      for (const f of folio.fils) for (const p of f.pts) { xs.push(p[0]); ys.push(p[1]); }
      bornesVue = [Math.min(...xs), Math.min(...ys) - 4, Math.max(...xs), Math.max(...ys)];
      conteneur.querySelector('.simsch-titre').textContent = String(nom || '').replace(/\.sch$/i, '');
      conteneur.querySelector('.simsch-folio').textContent = modele.folios.length > 1 ? ' · ' + folio.nom + ' (seul le 1er folio est simulé)' : '';
      dessiner(); ajuster();
      clearInterval(minuterie);
      minuterie = setInterval(() => { if (sim && sim.tempoEnCours()) { sim.stabiliser(); dessiner(); } else if (message && Date.now() - message.quand > 20000) { message = null; majEtat(); } }, 200);
      return { appareils: folio.appareils.length, roles: sim.app.reduce((o, a) => (o[a.role] = (o[a.role] || 0) + 1, o), {}) };
    }
    return { ouvrir, ajuster, sim: () => sim };
  }

  const CSS = `
  .simsch { display: flex; flex-direction: column; min-height: 0; height: 100%; background: var(--surface, #fafbfa); }
  .simsch-barre { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 8px 10px; border-bottom: 1px solid var(--line, #d3d9d6); }
  .simsch-titre { font: 600 17px "Barlow Semi Condensed", Barlow, sans-serif; }
  .simsch-folio { color: var(--text-2, #5b666c); font-size: 13px; flex: 1; }
  .simsch-btn { border: 1px solid var(--line, #d3d9d6); background: var(--surface-2, #f0f3f1); border-radius: 9px; padding: 5px 10px; cursor: pointer; font: 600 14px "Barlow Semi Condensed", Barlow, sans-serif; color: inherit; }
  .simsch-corps { position: relative; flex: 1; min-height: 300px; background: #fff; }
  .simsch-svg { width: 100%; height: 100%; display: block; touch-action: none; cursor: grab; }
  .simsch-clic { fill: transparent; cursor: pointer; }
  .simsch-clic:hover { fill: rgba(232,163,23,.18); stroke: #E8A317; stroke-width: .3; }
  .simsch-aide { position: absolute; left: 8px; right: 8px; bottom: 8px; background: rgba(250,251,250,.92); color: #1C2226; border-radius: 9px; padding: 6px 9px; font-size: 12.5px; line-height: 1.35; }
  .simsch-aide[hidden] { display: none; }
  .simsch-fermer-aide { float: right; border: 0; background: none; cursor: pointer; color: #5b666c; }
  .simsch-etat { padding: 8px 12px; border-top: 1px solid var(--line, #d3d9d6); font-size: 14px; line-height: 1.5; display: flex; flex-direction: column; gap: 2px; max-height: 30vh; overflow: auto; }
  .simsch-msg { border-radius: 8px; padding: 5px 9px; background: var(--warn-bg, #fbf0d9); color: var(--warn, #9a5b00); }
  .simsch-msg.erreur { background: var(--err-bg, #f8e1df); color: var(--err, #b3261e); }
  .simsch-btn[aria-pressed="true"] { background: var(--primary, #23704a); color: #fff; border-color: var(--primary, #23704a); }
  .simsch-btn.principal { background: var(--primary, #23704a); color: #fff; border-color: var(--primary, #23704a); }
  .simsch-btn[hidden] { display: none; }
  .simsch-dep { display: flex; flex-direction: column; gap: 8px; padding: 8px 10px; border-bottom: 1px solid var(--line, #d3d9d6); background: #fff8e6; }
  .simsch-dep[hidden] { display: none; }
  .simsch-dep-l, .simsch-dep-outils { display: flex; flex-wrap: wrap; gap: 6px 8px; align-items: center; }
  .simsch-dep select { padding: 6px 8px; border: 1px solid var(--line, #d3d9d6); border-radius: 8px; background: #fff; font: inherit; }
  .simsch-dep-info { font-size: 14px; line-height: 1.4; min-height: 2.8em; }`;
  function installerCss() { if (document.getElementById('simsch-css')) return; const s = document.createElement('style'); s.id = 'simsch-css'; s.textContent = CSS; document.head.appendChild(s); }

  // ---------------------------------------------------------------- panneau complet : liste d'exemples + ouverture d'un fichier + simulateur
  // exemples : [{ nom, fichier, note }] ; base : dossier des fichiers .sch (relatif à la page)
  const CSS_PANNEAU = `
  .simsch-panneau { display: grid; grid-template-columns: 250px minmax(0, 1fr); height: 100%; min-height: 0; }
  .simsch-liste { overflow-y: auto; border-right: 1px solid var(--line, #d3d9d6); padding: 10px; background: var(--surface-2, #f0f3f1); }
  .simsch-liste h3 { margin: 4px 2px 8px; font: 600 15px "Barlow Semi Condensed", Barlow, sans-serif; }
  .simsch-liste button.ex { display: block; width: 100%; text-align: left; border: 1px solid var(--line, #d3d9d6); background: var(--surface, #fafbfa); border-radius: 9px; padding: 7px 9px; margin-bottom: 6px; cursor: pointer; font-size: 13.5px; color: inherit; line-height: 1.3; }
  .simsch-liste button.ex small { display: block; color: var(--text-2, #5b666c); font-size: 12px; }
  .simsch-liste button.ex[aria-current="true"] { border-color: var(--primary, #23704a); background: var(--ok-bg, #e2f1e6); }
  .simsch-liste .ouvrir { width: 100%; margin: 4px 0 10px; }
  .simsch-liste p { font-size: 12.5px; color: var(--text-2, #5b666c); line-height: 1.4; }
  .simsch-vide { padding: 30px; color: var(--text-2, #5b666c); }
  @media (max-width: 760px) { .simsch-panneau { grid-template-columns: 1fr; grid-template-rows: auto minmax(420px, 1fr); } .simsch-liste { max-height: 180px; border-right: 0; border-bottom: 1px solid var(--line, #d3d9d6); } }`;
  // Montages d'exemple livrés avec le site (dossier applications/schemas-moteurs/)
  const EXEMPLES = [
    { nom: 'Moteur 1 sens, auto-maintien', fichier: 'moteur-1-sens-automaintien.sch', note: 'Marche S1, arrêt S2' },
    { nom: 'Moteur 2 sens, auto-maintien', fichier: 'moteur-2-sens-automaintien.sch', note: 'Verrouillage électrique KM1 / KM2' },
    { nom: 'Moteur 2 sens, commande manuelle', fichier: 'moteur-2-sens-manu.sch', note: 'Circuit de commande seul' },
    { nom: 'Moteur 2 sens automatique', fichier: 'moteur-2-sens-auto.sch', note: 'Fins de course : cliquez dessus' },
    { nom: 'Moteur 2 sens auto / manu', fichier: 'moteur-2-sens-auto-manu.sch', note: 'Sélecteur S6 : 1 = auto, 2 = manu' },
    { nom: 'Moteur 2 sens auto / manu + cellule', fichier: 'moteur-2-sens-auto-manu-cellule.sch', note: 'Avec cellule de détection' },
    { nom: 'Moteur 2 sens, variante auto / manu', fichier: 'etoile-triangle.sch', note: 'Ce fichier ne contient pas d’étoile-triangle : voir « Moteur 2 sens + étoile-triangle »' },
    { nom: 'Moteur 2 sens + étoile-triangle', fichier: 'moteur-2-sens-etoile-triangle.sch', note: 'Couplage affiché sur le moteur' }
  ];

  function panneau(conteneur, options) {
    installerCss();
    if (!document.getElementById('simsch-css2')) { const s = document.createElement('style'); s.id = 'simsch-css2'; s.textContent = CSS_PANNEAU; document.head.appendChild(s); }
    const exemples = (options && options.exemples) || EXEMPLES, base = (options && options.base) || '';
    conteneur.innerHTML = `<div class="simsch-panneau"><div class="simsch-liste">
        <button type="button" class="simsch-btn ouvrir">📂 Ouvrir un schéma SchemaPlic (.sch)</button><input type="file" accept=".sch" hidden>
        ${exemples.length ? '<h3>Montages d\'exemple</h3>' : ''}<div class="ex-liste"></div>
        <p>Schéma en logique câblée : boutons, contacteurs, auto-maintien, verrouillage, temporisations, étoile-triangle… Le schéma s'affiche comme dans SchemaPlic et fonctionne : cliquez sur les commandes.</p>
      </div><div class="simsch-zone"><div class="simsch-vide">Choisissez un montage dans la liste, ou ouvrez un fichier .sch enregistré par SchemaPlic.</div></div></div>`;
    const zone = conteneur.querySelector('.simsch-zone'), liste = conteneur.querySelector('.ex-liste'), choix = conteneur.querySelector('input');
    let vue = null;
    const afficher = (texte, nom, bouton) => {
      if (!vue) { zone.innerHTML = ''; vue = monter(zone); }
      try { vue.ouvrir(texte, nom); } catch (e) { zone.innerHTML = `<div class="simsch-vide">Impossible d'ouvrir ce fichier : ${echap(e.message)}.</div>`; vue = null; }
      for (const b of liste.querySelectorAll('button')) b.setAttribute('aria-current', b === bouton);
    };
    for (const ex of exemples) {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'ex';
      b.innerHTML = echap(ex.nom) + (ex.note ? `<small>${echap(ex.note)}</small>` : '');
      b.addEventListener('click', async () => {
        try { const r = await fetch(base + encodeURIComponent(ex.fichier)); if (!r.ok) throw new Error(); afficher(await r.text(), ex.nom, b); }
        catch (e) { zone.innerHTML = '<div class="simsch-vide">Ce montage ne peut pas être chargé ici (page ouverte directement depuis le disque ?). Utilisez le site en ligne, ou « Ouvrir un schéma » avec le fichier .sch.</div>'; vue = null; }
      });
      liste.appendChild(b);
    }
    conteneur.querySelector('.ouvrir').addEventListener('click', () => choix.click());
    choix.addEventListener('change', async e => { const f = e.target.files[0]; e.target.value = ''; if (f) afficher(await f.text(), f.name, null); });
    return { ouvrirTexte: (t, n) => afficher(t, n, null), ajuster: () => vue && vue.ajuster() };
  }

  global.SimulateurSch = { lire, creerSimulation, monter: c => { installerCss(); return monter(c); }, panneau, EXEMPLES };
})(typeof window !== 'undefined' ? window : globalThis);
