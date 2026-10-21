/* =====================================================================
   Lecture des programmes Zelio Soft 2 (.zm2), langage à contacts (Ladder)
   ---------------------------------------------------------------------
   Le format n'est pas documenté par Schneider Electric : la correspondance ci-dessous a été établie
   en lisant les exemples livrés avec Zelio Soft 2 V5.4.2 (module SR2B121BD).
   - En-tête « SCHNEIDER_Z2 », puis une suite d'objets binaires. Chaque objet commence par
     04 00 00 20 <id 16 bits> 00 00 <classe> 00 <rang> et porte des paramètres nommés :
     longueur (32 bits), nom ASCII, 0, puis la valeur (32 bits pour « Pn… », 64 bits pour « On… »).
   - La feuille de câblage est l'objet aux ~1550 paramètres P1, P2… : P1 = nombre de lignes (240),
     puis une case par paramètre à partir de P3, 6 cases par ligne (5 contacts + 1 bobine).
     Chaque case = adresse de l'élément (10 bits de poids faible) + liaisons (6 bits de poids fort) :
       bit 0 contact inversé (normalement fermé), bit 2 relié à droite, bit 3 relié à gauche,
       bit 4 liaison verticale vers la ligne du dessous, bit 5 vers la ligne du dessus
       (les liaisons verticales sont sur le bord droit de la case).
     Adresse 0 = case vide, 1 = connexion horizontale.
   - Juste après la grille : la table des familles (I, Z, M, N, Q, T, C, K, V, A, H, X, L, W) avec,
     pour chacune, lettre, nombre, premier repère, adresse de base et liste des bobines possibles.
     Élément k d'une famille : adresse base + k × (1 + nb de bobines) ; bobine b : + 1 + b.
   - Les paramètres des fonctions (temporisateurs, compteurs, comparateurs, horloges…) sont dans des
     objets reconnus par les noms de leurs paramètres (MODE, VALEUR CONSIGNE_T, SENS_PRESELECTION…).
   Résultat : { format: 'LAD', materiel, lignes: [...], elements: {...}, avertissements: [...] }.
   ===================================================================== */
(function (global) {
  'use strict';

  // repères Zelio : 1 à 9 puis A à V, sans I, M ni O (28 repères)
  const CHIFFRES = '123456789ABCDEFGHJKLNPQRSTUV';
  const BOBINES = { 0xfa: '[', 0x12: '↑', 0x53: 'S', 0x52: 'R', 0x54: 'T', 0x43: 'C', 0x44: 'D' };
  const FAMILLES = {
    I: 'Entrée', Z: 'Touche Z', M: 'Relais auxiliaire', N: 'Relais auxiliaire', Q: 'Sortie',
    T: 'Temporisateur', C: 'Compteur', K: 'Compteur rapide', V: 'Comparateur de compteurs',
    A: 'Comparateur analogique', H: 'Horloge', X: 'Texte', L: 'Rétro-éclairage', W: 'Changement d\'heure été/hiver',
  };
  const TYPES_TEMPO = ['A', 'a', 'C', 'B', 'W', 'D', 'PD', 'T', 'AC', 'L', 'l'];     // P2_MODE = 1 à 11
  const UNITES = ['1/100 s', '1/10 s', 'min:s', 'h:min', 'h'];                      // UNITE_CONSIGNE = 1 à 5

  // ---- 1. Objets et paramètres
  function lireObjets(o) {
    const dv = new DataView(o.buffer, o.byteOffset, o.byteLength);
    const objets = [];
    let courant = null;
    for (let i = 0; i < o.length - 12;) {
      if (o[i] === 4 && o[i + 1] === 0 && o[i + 2] === 0 && o[i + 3] === 0x20 && o[i + 6] === 0 && o[i + 7] === 0 && o[i + 9] === 0) {
        courant = { pos: i, classe: o[i + 8], rang: o[i + 10], noms: {}, num: [] };
        objets.push(courant);
        i += 11; continue;
      }
      const L = dv.getInt32(i, true);
      if (L >= 2 && L <= 48 && (o[i + 4] === 0x50 || o[i + 4] === 0x4f) && i + 5 + L + 8 <= o.length && o[i + 4 + L] === 0) {
        let nom = '';
        for (let k = 0; k < L; k++) nom += String.fromCharCode(o[i + 4 + k]);
        const m = /^[PO](\d+)R?(?:_(.*))?$/.exec(nom);
        if (m && /^[\x20-\x7e]+$/.test(nom)) {
          const long = nom[0] === 'O';
          const v = long ? Number(dv.getBigInt64(i + 5 + L, true)) : dv.getUint32(i + 5 + L, true);
          if (courant) {
            if (m[2]) {                                            // paramètre nommé (un nom peut revenir : on garde la liste)
              const cle = m[2].trim();
              (courant.noms[cle] = courant.noms[cle] || []).push(v);
            } else courant.num[+m[1]] = v;
          }
          i += 5 + L + (long ? 8 : 4); continue;
        }
      }
      i++;
    }
    return objets;
  }

  // ---- 2. Table des familles (juste après la grille)
  function lireFamilles(g, debut) {
    const familles = [];
    for (let p = debut; p < g.length && g[p];) {
      const lettre = String.fromCharCode(g[p]), nb = g[p + 2] || 0, premier = String.fromCharCode(g[p + 3]), base = g[p + 4] || 0;
      const nbB = g[p + 5] || 0, bobines = [];
      for (let k = 0; k < nbB; k++) bobines.push(BOBINES[g[p + 6 + k]] || '?');
      if (!/[A-Z]/.test(lettre) || nb > 64) break;
      familles.push({ lettre, nb, premier, base, bobines, taille: 1 + nbB });
      p += 6 + nbB;
    }
    return familles;
  }

  function repere(f, k) {
    if (f.premier === '1') return f.lettre + (CHIFFRES[k] || '?');
    return f.lettre + String.fromCharCode(f.premier.charCodeAt(0) + k);       // IB, IC, ID…
  }

  function decoder(familles, adr) {
    if (adr === 0) return null;
    if (adr === 1) return { fil: true };
    for (const f of familles) {
      if (adr >= f.base && adr < f.base + f.nb * f.taille) {
        const k = Math.floor((adr - f.base) / f.taille), s = (adr - f.base) % f.taille;
        return { famille: f.lettre, rang: k, repere: repere(f, k), bobine: s ? f.bobines[s - 1] : null };
      }
    }
    return { inconnu: adr };
  }

  // ---- 3. Paramètres des fonctions
  const premier = (o, cle, d) => (o.noms[cle] ? o.noms[cle][0] : d);
  function dureeMs(v, unite) {
    switch (unite) {
      case 1: return v * 10;                                    // 1/100 s
      case 2: return v * 100;                                   // 1/10 s
      case 3: return v * 1000;                                  // min:s (valeur en secondes)
      case 4: return v * 60000;                                 // h:min (valeur en minutes)
      case 5: return v * 3600000;                               // heures (type T)
      default: return v * 1000;
    }
  }

  function parametres(objets) {
    const groupes = { I: [], Q: [], MN: [], T: [], C: [], K: [], V: [], A: [], H: [], X: [], Z: [] };
    for (const o of objets) {
      const n = o.noms;
      if (n.MODE && n['VALEUR CONSIGNE_T']) groupes.T.push(o);
      else if (n.SENS_PRESELECTION) groupes.C.push(o);
      else if (n['VALEUR DE PRESELECTION']) groupes.K.push(o);
      else if (n.TYPE_COMP && n.OFFSET_X) groupes.V.push(o);
      else if (n.TYPE_COMP && n.ENTREE_ANAL_X1) groupes.A.push(o);
      else if (n.DESCR_CHAINE) groupes.X.push(o);
      else if (n.NUM_BOUTON) groupes.Z.push(o);
      else if (n.N0_SORTIE_PHYSIQUE) (n.RECUP_COUPURE_SECT ? groupes.Q : groupes.I).push(o);
      else if (n.RECUP_COUPURE_SECT && Object.keys(n).length === 1) groupes.MN.push(o);
      else if (n.LOCKIHM && Object.keys(n).length === 1 && o.num.length > 40) groupes.H.push(o);
    }
    const el = {};
    groupes.T.forEach((o, k) => {
      const unite = premier(o, 'UNITE_CONSIGNE', 2), c = o.noms['VALEUR CONSIGNE_T'];
      const mode = premier(o, 'MODE', 1);
      el['T' + CHIFFRES[k]] = { type: TYPES_TEMPO[mode - 1] || 'A', unite, uniteNom: UNITES[unite - 1] || '?', valeurs: [c[0] || 0, c[1] || 0],
        t1: dureeMs(c[0] || 0, unite), t2: dureeMs(c[1] || 0, unite), remanent: !!premier(o, 'RECUP_COUPURE_SECT', 0) };
    });
    groupes.C.forEach((o, k) => {
      el['C' + CHIFFRES[k]] = { preselection: premier(o, 'VALEUR DE PRESELECTION', 0), decompte: premier(o, 'SENS_PRESELECTION', 0) === 1 };
    });
    groupes.V.forEach((o, k) => {
      el['V' + CHIFFRES[k]] = { comparaison: premier(o, 'TYPE_COMP', 3), x: premier(o, 'OFFSET_X', 0), y: premier(o, 'OFFSET_Y', 0), brut: o.num.slice() };
    });
    groupes.A.forEach((o, k) => {
      el['A' + CHIFFRES[k]] = { comparaison: premier(o, 'TYPE_COMP', 3), x1: premier(o, 'ENTREE_ANAL_X1', 255), x2: premier(o, 'ENTREE_ANAL_X2', 255),
        reference: premier(o, 'VALEUR_REF', 0), hysteresis: premier(o, 'VALEUR_HYSTERESIS', 0) };
    });
    groupes.H.forEach((o, k) => {
      // 4 plages (A à D) de 10 valeurs à partir de P4 : marche (code, ?, jours, heure, minute) puis arrêt (idem)
      const plages = [];
      for (let p = 0; p < 4; p++) {
        const b = 4 + p * 10, g = o.num;
        const evt = j => ({ jours: g[b + j + 2] || 0, heure: g[b + j + 3] || 0, minute: g[b + j + 4] || 0 });
        const marche = evt(0), arret = evt(5);
        if (marche.jours || arret.jours) plages.push({ marche, arret });
      }
      el['H' + CHIFFRES[k]] = { plages };
    });
    return el;
  }

  // ---- 4. Programme complet
  async function lireProgramme(octets, nomFichier) {
    const o = octets instanceof Uint8Array ? octets : new Uint8Array(octets);
    const entete = String.fromCharCode(...o.slice(0, 12));
    if (entete !== 'SCHNEIDER_Z2') throw new Error('ce n\'est pas un fichier Zelio Soft 2 (.zm2)');
    const avertissements = [];
    const texte = Array.from(o.slice(0, 0x400), c => (c >= 32 && c < 127 ? String.fromCharCode(c) : ' ')).join('');
    const mat = /SR[23][A-Z0-9]{4,8}/.exec(texte);
    const materiel = mat ? mat[0] : 'Zelio Logic';

    const objets = lireObjets(o);
    const grille = objets.reduce((m, ob) => (ob.num.length > (m ? m.num.length : 0) ? ob : m), null);
    if (!grille || grille.num.length < 200) {
      throw new Error('ce programme n\'est pas en langage à contacts (Ladder). Les programmes en blocs fonctions (FBD) ne sont pas encore pris en charge');
    }
    const g = grille.num;
    const nbLignes = g[1] || 240, LARGEUR = 6;
    const familles = lireFamilles(g, 3 + nbLignes * LARGEUR);
    if (!familles.length) throw new Error('table des éléments introuvable');

    const lignes = [];
    let derniere = -1;
    for (let r = 0; r < nbLignes; r++) {
      const cases = [];
      for (let c = 0; c < LARGEUR; c++) {
        const v = g[3 + r * LARGEUR + c] || 0;
        if (v) derniere = r;
        const adr = v & 0x3ff, f = v >> 10;
        const d = decoder(familles, adr);
        cases.push(v ? { brut: v, ...(d || {}), vide: !d, inverse: !!(f & 1), droite: !!(f & 4), gauche: !!(f & 8), bas: !!(f & 16), haut: !!(f & 32) } : null);
      }
      lignes.push(cases);
    }
    lignes.length = derniere + 1;

    const inconnus = new Set();
    for (const l of lignes) for (const c of l) if (c && c.inconnu) inconnus.add(c.inconnu);
    if (inconnus.size) avertissements.push(`${inconnus.size} élément(s) non reconnu(s) : ils resteront inactifs.`);
    const utilises = new Set();
    for (const l of lignes) for (const c of l) if (c && c.famille) utilises.add(c.famille);
    for (const f of ['K', 'X', 'W']) if (utilises.has(f)) avertissements.push(`Les éléments ${FAMILLES[f]} (${f}) ne sont que partiellement simulés.`);
    if (!lignes.length) avertissements.push('La feuille de câblage est vide.');

    return { nomFichier: nomFichier || '', format: 'LAD', materiel, familles, lignes, elements: parametres(objets), avertissements };
  }

  global.LecteurZelio = { lireProgramme, lireObjets, CHIFFRES, FAMILLES, TYPES_TEMPO, UNITES };
})(typeof window !== 'undefined' ? window : globalThis);
