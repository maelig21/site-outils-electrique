/* =====================================================================
   Corrigés des exercices « magasin » et « portail battant » proposés comme exemples dans les maquettes LOGO! et Zelio.
   Les programmes viennent de sources/exercices/programmes.js (window.PROGRAMMES) ; ce fichier les convertit dans le format
   des exemples de chaque maquette :
     LOGO!  : { nom, aide, blocs: [[repère, type, { entrée: source }, params]] }
     Zelio  : { nom, aide, lignes: [[case × 6]], elements: { T1: { type, t1, t2 } } }
   Chaque exemple porte aussi la scène à afficher : 'tapis' | 'porte' | 'atelier' (box 3D) ou une fiche de câblage (box du projet).
   ===================================================================== */
(function (global) {
  'use strict';

  // fiche de câblage du portail battant : entrées (boutons) variables, sorties KM5 à KM8 et feu H3 (celles du vantail 2 seulement si l'exercice les utilise)
  const FICHE_BATTANT = (automate, titre, boutons, vantail2 = true) => ({
    format: 'fiche-cablage', version: 1, titre, automate, scene: '',
    es: [
      ...boutons.map(([rep, app, nom]) => ({ rep, type: 'bp', app, nom, nf: false, moteur: 1 })),
      { rep: 'Q1', type: 'battant1Ouvrir', app: 'KM5', nom: 'Vantail 1 (avec butée), ouverture', nf: false, moteur: 1 },
      { rep: 'Q2', type: 'battant1Fermer', app: 'KM6', nom: 'Vantail 1 (avec butée), fermeture', nf: false, moteur: 1 },
      ...(vantail2 ? [
        { rep: 'Q3', type: 'battant2Ouvrir', app: 'KM7', nom: 'Vantail 2, ouverture', nf: false, moteur: 1 },
        { rep: 'Q4', type: 'battant2Fermer', app: 'KM8', nom: 'Vantail 2, fermeture', nf: false, moteur: 1 }] : []),
      { rep: 'Q7', type: 'feu', app: 'H3', nom: 'Feu orange du portail', nf: false, moteur: 1 },
    ],
  });
  const FICHES = {
    'portail-battant': a => FICHE_BATTANT(a, 'Portail battant à deux vantaux', [['I1', 'S1', 'Bouton d\'ouverture'], ['I2', 'S2', 'Bouton de fermeture']]),
    'battant-corriger-defaut': a => FICHE_BATTANT(a, 'Portail battant à corriger', [['I1', 'S1', 'Bouton d\'ouverture'], ['I2', 'S2', 'Bouton de fermeture']]),
    'battant-pieton': a => FICHE_BATTANT(a, 'Portail battant : entrée piétonne', [['I1', 'BP1', 'Bouton piéton (ouverture du vantail 1)'], ['I2', 'BP2', 'Fermeture du vantail 1']], false),
    'battant-auto': a => FICHE_BATTANT(a, 'Portail battant : refermeture automatique', [['I1', 'BP1', 'Bouton d\'ouverture']]),
    'battant-trois-boutons': a => FICHE_BATTANT(a, 'Portail battant : piéton, complet, automatique', [['I1', 'BP1', 'Piéton'], ['I2', 'BP2', 'Ouverture complète'], ['I3', 'BP3', 'Ouverture complète automatique'], ['I4', 'BP4', 'Fermeture complète']]),
  };
  const LISTE = [
    { id: 'tapis-caisse', nom: 'Tapis de caisse : arrêt en bout de tapis', scene: 'tapis',
      aide: 'S1 (I1) lance le tapis, S3 (I3) l\'arrête ; la cellule B1 (I9) l\'arrête quand un article arrive au bout. Cliquez sur la bande pour poser un article.' },
    { id: 'tapis-urgence', nom: 'Tapis deux sens, arrêt d\'urgence et défaut', scene: 'tapis',
      aide: 'S1 avance, S2 recule (verrouillés), S3 / S0 / F2 arrêtent. H1 = marche, H2 clignote en cas de défaut.' },
    { id: 'tapis-bourrage', nom: 'Tapis : détection de bourrage', scene: 'tapis',
      aide: 'Un article bloqué 5 s devant la cellule fait reculer le tapis 2 s, puis le tapis s\'arrête avec le voyant rouge. S3 réarme.' },
    { id: 'eclairage-magasin', nom: 'Éclairage du magasin', scene: 'atelier',
      aide: 'Éclairage automatique (nuit + détection) ou permanent, selon le programme de l\'exercice.' },
    { id: 'porte-magasin', nom: 'Porte automatique de magasin', scene: 'porte',
      aide: 'Le détecteur (passez la souris devant la porte) ouvre la porte ; fermeture 5 s après le départ, seulement si la cellule est libre ; réouverture sur obstacle.' },
    { id: 'magasin-complet', nom: 'Magasin complet : tapis, porte et éclairage', scene: 'porte',
      aide: 'Tapis deux sens, porte automatique et éclairage dans un seul programme, avec S0 (I4) commun.' },
    { id: 'battant-pieton', nom: 'Portail battant : entrée piétonne', projet: true,
      aide: 'S1 ouvre le vantail 1 seul (piéton), S2 le referme. Le vantail 2 ne bouge pas.' },
    { id: 'portail-battant', nom: 'Portail battant à deux vantaux', projet: true,
      aide: 'S1 ouvre : vantail 1 puis vantail 2 trois secondes plus tard ; S2 ferme : vantail 2 puis vantail 1. Mauvais ordre = la butée bloque un vantail.' },
    { id: 'battant-corriger-defaut', nom: 'Portail battant à corriger (mauvais ordre)', projet: true, titreFiche: 'Portail battant à corriger',
      aide: 'Programme fautif : le vantail 2 s\'ouvre avant le vantail 1 et le vantail 1 se ferme avant le vantail 2. Observez les alertes de la maquette, puis corrigez.' },
    { id: 'battant-auto', nom: 'Portail battant : refermeture automatique', projet: true,
      aide: 'Un appui ouvre le portail (V1 puis V2), qui se referme seul 25 s plus tard (V2 puis V1).' },
    { id: 'battant-trois-boutons', nom: 'Portail battant : piéton, ouverture complète, automatique', projet: true,
      aide: 'S1 piéton (se referme seul), S2 ouverture complète, S3 ouverture complète avec refermeture automatique, S4 fermeture (valide seulement si le portail est ouvert).' },  ];

  const secondes = note => { const r = []; String(note || '').replace(/([\d.,]+)\s*s/g, (_, n) => r.push(Math.round(parseFloat(n.replace(',', '.')) * 1000))); return r; };
  const num = r => parseInt(String(r).replace(/\D/g, ''), 10) || 0;

  // ---------------------------------------------------------------- LOGO! : FBD de PROGRAMMES -> blocs de la maquette
  function logoBlocs(spec) {
    const entrees = new Set(), blocs = [];
    const src = n => { if (/^I\d+$/.test(n)) entrees.add(n); return n; };
    const ins = e => Array.isArray(e) ? Object.fromEntries(e.map((n, i) => [i + 1, src(n)])) : Object.fromEntries(Object.entries(e || {}).map(([k, n]) => [k, src(n)]));
    for (const [nom, t, e, note] of spec) {
      const T = t.replace(/\s+/g, ' ');
      const ms = secondes(note);
      if (T === 'out') blocs.push([nom, /^M\d+$/.test(nom) ? 'memoire' : 'sortie', ins(e)]);
      else if (T === 'NOT') blocs.push([nom, 'non', ins(e)]);
      else if (T === 'AND') blocs.push([nom, 'et', ins(e)]);
      else if (T === 'OR') blocs.push([nom, 'ou', ins(e)]);
      else if (T === 'RS') blocs.push([nom, 'rs', ins(e)]);
      else if (/^Retard à l.enclenchement mémorisé/.test(T)) blocs.push([nom, 'retardEncMem', ins(e), { temps: { fTimer: ms[0] || 0 } }]);
      else if (/^Retard à l.enclenchement/.test(T)) blocs.push([nom, 'retardEnc', ins(e), { temps: { fTimer: ms[0] || 0 } }]);
      else if (/^Retard au déclenchement/.test(T)) blocs.push([nom, 'retardDec', ins(e), { temps: { fTimer: ms[0] || 0 } }]);
      else if (/^Relais à impulsion/.test(T)) blocs.push([nom, 'telerupteur', ins(e)]);
      else if (/^Relais de passage déclenché par front/.test(T)) blocs.push([nom, 'relaisFront', ins(e), { temps: { fTimer: ms[0] || 0 } }]);
      else if (/^Relais de passage/.test(T)) blocs.push([nom, 'relaisPassage', ins(e), { temps: { fTimer: ms[0] || 0 } }]);
      else if (/^Générateur/.test(T)) blocs.push([nom, 'clignoteur', ins(e), { temps: { fTimerH: ms[0] || 1000, fTimerL: ms[1] || ms[0] || 1000 } }]);
      else throw new Error('bloc non converti : ' + T);
    }
    return [...[...entrees].sort((a, b) => num(a) - num(b)).map(r => [r, 'entree']), ...blocs];
  }

  // ---------------------------------------------------------------- Zelio : lignes de PROGRAMMES -> grille à 6 colonnes de la maquette
  function zelioLignes(spec) {
    const lignes = [], elements = {};
    const utilises = new Set();
    for (const [, es, note] of spec) for (const x of es.flat(2)) if (typeof x === 'string') { const m = /M(\d)/.exec(x); if (m) utilises.add(+m[1]); }
    let aux = 0;
    const libre = () => { do { aux++; } while (utilises.has(aux)); utilises.add(aux); return 'M' + aux; };
    const contact = c => { const nc = c[0] === '/'; const r = nc ? c.slice(1) : c; return nc ? r[0].toLowerCase() + r.slice(1) : r; };
    const bobine = (c, note) => {
      const m = /^\((?:([SR]):)?(\w+)\)$/.exec(c), t = m[2];
      if (/^TT/.test(t)) return 'T' + t.slice(1);
      if (m[1]) return m[1] + t;
      return (/Télérupteur/.test(note || '') && t[0] === 'M' ? '↑' : '[') + t;
    };
    const ligne = (contacts, coil) => {                              // contacts : chaînes ou groupe de branches d'un seul contact, en tête
      const row = ['-', '-', '-', '-', '-', coil];
      let k = 0, rows = [row];
      const items = contacts.slice();
      if (Array.isArray(items[0])) {
        const br = items.shift();
        rows = br.map((b, i) => {
          const r = i === 0 ? row : ['', '', '', '', '', ''];
          r[0] = contact(b[0]) + (i === 0 ? 'v' : i === br.length - 1 ? '^|' : 'v^|');
          return r;
        });
        k = 1;
      }
      for (const c of items) row[k++] = contact(c);
      return rows;
    };
    for (const [, es, note] of spec) {
      const m = /(T\d+) : Fonction (\w)[^,]*, (?:tA = ([\d.]+) s, tB = ([\d.]+) s|([\d.]+) s)/.exec(note || '');
      if (m) {
        const a = m[3] !== undefined ? parseFloat(m[3]) * 1000 : parseFloat(m[5]) * 1000, b = m[4] !== undefined ? parseFloat(m[4]) * 1000 : 0;
        elements[m[1]] = { type: m[2], t1: a, t2: b, valeurs: [a / 100, b / 100], unite: 2 };
      }
      let contacts = es.slice(0, -1);
      const coil = bobine(es[es.length - 1], note);
      // branches de plusieurs contacts, ou groupe qui n'est pas en tête : une mémoire auxiliaire (ligne ajoutée avant)
      contacts = contacts.map((c, i) => {
        if (!Array.isArray(c)) return c;
        const branches = c.map(b => { if (b.length === 1) return b; const mm = libre(); lignes.push(...ligne(b, '[' + mm)); return [mm]; });
        if (i === 0) return branches;
        const mm = libre(); lignes.push(...ligne([branches], '[' + mm)); return mm;
      });
      lignes.push(...ligne(contacts, coil));
    }
    return { lignes, elements };
  }

  const meta = id => LISTE.find(x => x.id === id);
  function exemples(techno) {
    const P = global.PROGRAMMES || {};
    const sortie = [];
    for (const m of LISTE) {
      const p = P[m.id] && P[m.id][techno]; if (!p) continue;
      try {
        const ex = { nom: 'Exercice : ' + m.nom, aide: m.aide, exercice: m.id, scene: m.scene || '', box: !m.projet };
        if (m.projet) ex.fiche = FICHES[m.id](techno);
        if (techno === 'logo') ex.blocs = logoBlocs(p); else Object.assign(ex, zelioLignes(p));
        sortie.push(ex);
      } catch (e) { if (global.console) console.warn('exemple ignoré', m.id, e.message); }
    }
    return sortie;
  }

  global.ExemplesExercices = { logo: () => exemples('logo'), zelio: () => exemples('zelio'), liste: LISTE, meta };
})(window);
