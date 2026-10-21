/* =====================================================================
   Lecture des programmes LOGO! Soft Comfort (.lsc logigramme, .lld schéma à contacts, .lnp projet réseau)
   ---------------------------------------------------------------------
   Les fichiers .lsc / .lld sont des flux de sérialisation Java standard (en-tête AC ED 00 05).
   Le format n'est pas documenté par Siemens : la correspondance ci-dessous a été établie en lisant
   des programmes LOGO! 8 (V8.0 à V8.2). Les blocs sont des classes DE.siemens.ad.logo.model.block.*,
   chaque entrée de bloc (InBlockConnector) pointe vers la sortie qui l'alimente (fPreviousConnector),
   dont le propriétaire (fOwner) est le bloc source. Les temps sont en millisecondes (fTime).
   Résultat : un programme neutre { format, materiel, blocs: [...], avertissements: [...] } utilisé par le moteur.
   ===================================================================== */
(function (global) {
  'use strict';

  // ---- 1. Lecteur générique de flux de sérialisation Java (java.io.ObjectOutputStream)
  function lireFluxJava(octets) {
    const dv = new DataView(octets.buffer, octets.byteOffset, octets.byteLength);
    let p = 0;
    const poignees = [];
    const u8 = () => dv.getUint8(p++);
    const i8 = () => dv.getInt8(p++);
    const u16 = () => { const v = dv.getUint16(p); p += 2; return v; };
    const i16 = () => { const v = dv.getInt16(p); p += 2; return v; };
    const i32 = () => { const v = dv.getInt32(p); p += 4; return v; };
    const i64 = () => { const v = dv.getBigInt64(p); p += 8; return Number(v); };
    const f32 = () => { const v = dv.getFloat32(p); p += 4; return v; };
    const f64 = () => { const v = dv.getFloat64(p); p += 8; return v; };
    const utfN = n => {                                   // UTF-8 « modifié » de Java
      let s = ''; const fin = p + n;
      while (p < fin) {
        const a = octets[p++];
        if (a < 0x80) s += String.fromCharCode(a);
        else if ((a & 0xe0) === 0xc0) s += String.fromCharCode(((a & 0x1f) << 6) | (octets[p++] & 0x3f));
        else { const b = octets[p++], c = octets[p++]; s += String.fromCharCode(((a & 0x0f) << 12) | ((b & 0x3f) << 6) | (c & 0x3f)); }
      }
      return s;
    };
    const utf = () => utfN(u16());
    const nouvelle = o => { poignees.push(o); return o; };

    function primitif(t) {
      switch (t) {
        case 'B': return i8(); case 'C': return String.fromCharCode(u16());
        case 'D': return f64(); case 'F': return f32(); case 'I': return i32();
        case 'J': return i64(); case 'S': return i16(); case 'Z': return u8() !== 0;
      }
      throw new Error('type primitif inconnu ' + t + ' à l\'octet ' + p);
    }

    function descClasse() {
      const tc = u8();
      if (tc === 0x70) return null;                                   // TC_NULL
      if (tc === 0x71) return poignees[i32() - 0x7e0000];             // TC_REFERENCE
      if (tc === 0x7d) {                                              // TC_PROXYCLASSDESC
        const d = nouvelle({ nom: '$Proxy', champs: [], drapeaux: 0x02 });
        const n = i32(); for (let i = 0; i < n; i++) utf();
        annotation(); d.parent = descClasse(); return d;
      }
      if (tc !== 0x72) throw new Error('description de classe attendue à l\'octet ' + (p - 1));
      const nom = utf(); p += 8;                                      // serialVersionUID
      const d = nouvelle({ nom });
      d.drapeaux = u8();
      const nb = u16(); d.champs = [];
      for (let i = 0; i < nb; i++) {
        const t = String.fromCharCode(u8()); const n = utf();
        if (t === 'L' || t === '[') contenu();                        // nom de classe du champ (ignoré)
        d.champs.push({ t, n });
      }
      annotation();
      d.parent = descClasse();
      return d;
    }

    function annotation() {
      const liste = [];
      while (dv.getUint8(p) !== 0x78) liste.push(contenu());          // jusqu'à TC_ENDBLOCKDATA
      p++;
      return liste;
    }

    function contenu() {
      const tc = u8();
      switch (tc) {
        case 0x70: return null;
        case 0x71: return poignees[i32() - 0x7e0000];
        case 0x74: return nouvelle(utf());
        case 0x7c: return nouvelle(utfN(i64()));
        case 0x77: { const n = u8(); p += n; return { $bloc: n }; }
        case 0x7a: { const n = i32(); p += n; return { $bloc: n }; }
        case 0x72: case 0x7d: p--; return descClasse();
        case 0x76: { const d = descClasse(); return nouvelle({ $refClasse: d && d.nom }); }
        case 0x7e: { const d = descClasse(); const o = nouvelle({ $enum: d.nom }); o.valeur = contenu(); return o; }
        case 0x75: {
          const d = descClasse(); const t = nouvelle([]);
          const n = i32(); const ct = d.nom[1];
          for (let i = 0; i < n; i++) t.push(ct === 'L' || ct === '[' ? contenu() : primitif(ct));
          return t;
        }
        case 0x73: {
          const d = descClasse();
          const o = nouvelle({ $classe: d.nom, $champs: {}, $annot: [] });
          const hierarchie = []; for (let c = d; c; c = c.parent) hierarchie.unshift(c);
          for (const c of hierarchie) {
            if (c.drapeaux & 0x04) {                                  // Externalizable
              if (!(c.drapeaux & 0x08)) throw new Error('format externalisable ancien non pris en charge : ' + c.nom);
              o.$annot.push(...annotation()); continue;
            }
            for (const ch of c.champs) {
              const v = (ch.t === 'L' || ch.t === '[') ? contenu() : primitif(ch.t);
              o.$champs[ch.n] = v;                                    // un champ de la sous-classe masque celui du parent
            }
            if (c.drapeaux & 0x01) o.$annot.push(...annotation());   // données de writeObject()
          }
          return o;
        }
        case 0x79: poignees.length = 0; return contenu();             // TC_RESET
        default: throw new Error('code inattendu 0x' + tc.toString(16) + ' à l\'octet ' + (p - 1));
      }
    }

    if (u16() !== 0xaced) throw new Error('ce fichier n\'est pas un programme LOGO! Soft Comfort');
    u16();
    while (p < octets.length) contenu();
    return poignees;
  }

  // ---- 2. Types de blocs LOGO! (nom de classe Java -> type du moteur)
  // Classes vérifiées sur des fichiers réels : And?, Or, Not, OnDelay, LatchingRelay, Counter, AsymPulseGenerator,
  // Message, Marker, Output, Input, High, contacts / bobines du schéma à contacts. Les autres noms sont déduits
  // des noms de fonctions LOGO! et restent à confirmer avec des fichiers d'exemple.
  const TYPES = [
    [/^InputBlock$/, 'entree'], [/^KeyInputBlock$/, 'touche'], [/^OutputBlock$/, 'sortie'],
    [/^MarkerBlock$/, 'memoire'], [/^VirtualOutputBlock$/, 'sortieVirtuelle'],
    [/^HighBlock$/, 'hi'], [/^LowBlock$/, 'lo'], [/^OpenConnectorBlock$/, 'lo'],
    [/^LeftPowerRailBlock$/, 'rail'],
    [/^NegativContactBlock$/, 'contactNF'], [/^ContactBlock$/, 'contactNO'], [/^CoilBlock$/, 'bobine'],
    [/^AndEdgeBlock$|^EdgeAndBlock$/, 'etFront'], [/^NandEdgeBlock$|^EdgeNandBlock$/, 'nonEtFront'],
    [/^AndBlock$/, 'et'], [/^NandBlock$/, 'nonEt'], [/^OrBlock$/, 'ou'], [/^NorBlock$/, 'nonOu'],
    [/^XorBlock$/, 'ouX'], [/^NotBlock$/, 'non'],
    [/^OnDelayBlock$/, 'retardEnc'], [/^OffDelayBlock$/, 'retardDec'], [/^OnOffDelayBlock$/, 'retardEncDec'],
    [/^RetentiveOnDelayBlock$|^StoredOnDelayBlock$/, 'retardEncMem'],
    [/^EdgeTriggered.*Wip/i, 'relaisFront'], [/Wiping|IntervalTime|PulseOutput/i, 'relaisPassage'],
    [/^AsymPulseGeneratorBlock$/, 'clignoteur'], [/Random/i, 'aleatoire'],
    [/Stair/i, 'escalier'], [/MultipleFunctionSwitch|ComfortSwitch|MultiFunction/i, 'confort'],
    [/^LatchingRelayBlock$/, 'rs'], [/PulseRelay|ImpulseRelay|CurrentImpulse/i, 'telerupteur'],
    [/^CounterBlock$|UpDownCounter/, 'compteur'],
    [/^MessageBlock$/, 'message'],
  ];
  const NOMS = {
    entree: 'Entrée', touche: 'Touche de curseur', sortie: 'Sortie', memoire: 'Mémento', sortieVirtuelle: 'Sortie non raccordée',
    hi: 'Niveau haut (1)', lo: 'Niveau bas (0)', rail: 'Barre d\'alimentation', contactNO: 'Contact à fermeture', contactNF: 'Contact à ouverture',
    bobine: 'Bobine', et: 'ET', nonEt: 'NON-ET', etFront: 'ET avec front', nonEtFront: 'NON-ET avec front', ou: 'OU', nonOu: 'NON-OU',
    ouX: 'OU exclusif', non: 'NON', retardEnc: 'Retard à l\'enclenchement', retardDec: 'Retard au déclenchement',
    retardEncDec: 'Retard à l\'enclenchement et au déclenchement', retardEncMem: 'Retard à l\'enclenchement mémorisé',
    relaisPassage: 'Relais de passage', relaisFront: 'Relais de passage déclenché par front', clignoteur: 'Générateur d\'impulsions asynchrone',
    aleatoire: 'Générateur aléatoire', escalier: 'Minuterie d\'escalier', confort: 'Interrupteur confort', rs: 'Relais à automaintien (RS)',
    telerupteur: 'Télérupteur', compteur: 'Compteur avant / arrière', message: 'Texte de message',
  };

  const court = c => (c || '').split('.').pop();
  const vecteur = v => v && v.$champs ? (v.$champs.elementData || []).slice(0, v.$champs.elementCount || 0).filter(Boolean) : [];
  const estBloc = o => o && o.$champs && 'fBlockNumber' in o.$champs && 'fInConnectors' in o.$champs;

  // tous les objets Timer contenus dans un paramètre -> { nomDuChamp: millisecondes }
  function temps(param) {
    const t = {};
    if (!param || !param.$champs) return t;
    for (const [k, v] of Object.entries(param.$champs)) {
      if (v && v.$classe && court(v.$classe) === 'Timer' && v.$champs.fParamTime) t[k] = v.$champs.fParamTime.$champs.fTime || 0;
    }
    return t;
  }
  const valeurEntiere = r => r && r.$champs && r.$champs.fIntValueProperties ? r.$champs.fIntValueProperties.$champs.currentValue : undefined;

  function materiel(o) {
    const n = court(o && o.$classe);
    if (/^Logo8/.test(n)) return 'LOGO! 8' + (/Update/.test(n) ? ' (' + n.replace('Logo8', '').replace('Update', 'FS') + ')' : '');
    const m = /^Logo(\d)/.exec(n); return m ? 'LOGO! 0BA' + m[1] : 'LOGO! (version non précisée)';
  }

  // ---- 3. Programme LOGO! -> modèle neutre
  function extraire(poignees, nomFichier) {
    const objets = poignees.filter(estBloc);
    const ids = new Map();          // objet Java -> identifiant interne unique
    const avertissements = [];
    const blocs = [];
    let format = 'FBD', hw = null;
    objets.forEach((o, i) => ids.set(o, 'b' + i));

    for (const o of objets) {
      const classe = court(o.$classe);
      const f = o.$champs;
      if (/kop\./.test(o.$classe)) format = 'LAD';
      if (!hw && f.fHardware) hw = f.fHardware;
      const regle = TYPES.find(([re]) => re.test(classe));
      const type = regle ? regle[1] : 'inconnu';
      // dans les .lld, les entrées / sorties portent souvent le préfixe générique « B » : on prend celui du type
      const prefixeType = { entree: 'I', sortie: 'Q', memoire: 'M', touche: 'C' }[type];
      const prefixe = prefixeType && (!f.fBlockNumberPrefix || f.fBlockNumberPrefix === 'B') ? prefixeType : (f.fBlockNumberPrefix || '');
      const bloc = {
        id: ids.get(o), type, classe, nomType: NOMS[type] || classe,
        repere: prefixe && prefixe !== '?' ? prefixe + f.fBlockNumber : '',
        nom: f.fUserDefinedName || '', entrees: [], params: {},
      };

      // entrées : sources (plusieurs en parallèle possibles dans le schéma à contacts), inversion
      for (const c of f.fInConnectors || []) {
        if (!c) continue;
        const cf = c.$champs;
        const param = court(c.$classe) === 'ParameterInBlockConnector';
        if (param) {                                   // entrée de paramètre (T, Par…)
          const p = cf.fParameter;
          if (p && p.$champs) bloc.paramObjet = bloc.paramObjet || p;
          continue;
        }
        let precedents = vecteur(cf.fPreviousConnectors);
        if (!precedents.length && cf.fPreviousConnector) precedents = [cf.fPreviousConnector];
        bloc.entrees.push({
          nom: cf.fConnectorName || '',
          inverse: !!cf.fNegated,
          sources: precedents.map(s => ids.get(s.$champs.fOwner)).filter(Boolean),
        });
      }
      const param = bloc.paramObjet || f.fParameter || f.fLadderDiagramContactParameter || null;
      delete bloc.paramObjet;

      // paramètres selon le type
      const t = temps(param);
      if (Object.keys(t).length) bloc.params.temps = t;
      if (type === 'compteur' && param) {
        const pc = param.$champs;
        Object.assign(bloc.params, { on: valeurEntiere(pc.fOn), off: valeurEntiere(pc.fOff), depart: pc.fStartValue || 0, mode: pc.fMode || '' });
      }
      if (type === 'message' && param) {
        const pc = param.$champs;
        let lignes = (pc.fMessage || []).filter(Boolean).map(l => (l.$champs.fText || '').replace(/\s+$/, ''));
        if (!lignes.some(Boolean)) {                 // LOGO! 8 : texte dans fMessageRTFs (codes de caractères)
          const rtf = (pc.fMessageRTFs || []).filter(Boolean)[0];
          const lr = rtf && rtf.$champs ? (rtf.$champs.fMessageLineRTF || []).filter(Boolean) : [];
          lignes = lr.map(l => String.fromCharCode(...(l.$champs.fContents || []).filter(c => c >= 32 && c < 0x2000)).replace(/\s+$/, ''));
        }
        bloc.params.lignes = lignes;
        bloc.params.priorite = pc.fPriority && pc.fPriority.$champs ? pc.fPriority.$champs.value : 0;
      }
      if (param && param.$champs && param.$champs.fRemanence) bloc.params.remanent = !!param.$champs.fRemanence.$champs.fRemanence;

      // schéma à contacts : opérande d'un contact, sortie commandée par une bobine
      if (f.fValueSourceInConnector) {
        const s = f.fValueSourceInConnector.$champs.fPreviousConnector;
        bloc.operande = s ? ids.get(s.$champs.fOwner) : null;
      }
      if (f.fReferencedOutputBlock) bloc.cible = ids.get(f.fReferencedOutputBlock) || null;

      if (type === 'inconnu') avertissements.push('Bloc non pris en charge : ' + classe + (bloc.repere ? ' (' + bloc.repere + ')' : '') + '. Sa sortie reste à 0.');
      blocs.push(bloc);
    }

    // repère lisible des contacts / bobines (ils n'ont pas de numéro propre) : celui de leur opérande
    const parId = new Map(blocs.map(b => [b.id, b]));
    for (const b of blocs) if (b.cible && parId.get(b.cible)) b.repere = parId.get(b.cible).repere;
    for (const b of blocs) if (b.operande && parId.get(b.operande)) b.repere = parId.get(b.operande).repere;   // un contact peut lire une bobine
    if (!blocs.some(b => b.type === 'sortie' || b.type === 'memoire')) avertissements.push('Aucune sortie Q ni mémento M trouvé dans ce programme.');
    return { nomFichier: nomFichier || '', format, materiel: materiel(hw), blocs, avertissements };
  }

  // ---- 4. Projet réseau .lnp (archive ZIP contenant un ou plusieurs .lsc / .lld)
  async function extraireZip(octets) {
    const dv = new DataView(octets.buffer, octets.byteOffset, octets.byteLength);
    const fichiers = [];
    let p = 0;
    while (p + 30 < octets.length && dv.getUint32(p, true) === 0x04034b50) {
      const methode = dv.getUint16(p + 8, true), drap = dv.getUint16(p + 6, true);
      let taille = dv.getUint32(p + 18, true);
      const ln = dv.getUint16(p + 26, true), lx = dv.getUint16(p + 28, true);
      const nom = new TextDecoder().decode(octets.subarray(p + 30, p + 30 + ln));
      const debut = p + 30 + ln + lx;
      if (drap & 0x08 && taille === 0) {                             // taille connue seulement après les données
        let q = debut; while (q < octets.length - 4 && dv.getUint32(q, true) !== 0x08074b50) q++;
        taille = q - debut; p = q + 16;
      } else p = debut + taille;
      const brut = octets.subarray(debut, debut + taille);
      fichiers.push({ nom, lire: async () => methode === 0 ? brut
        : new Uint8Array(await new Response(new Blob([brut]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()) });
    }
    return fichiers;
  }

  async function lireProgramme(octets, nomFichier) {
    if (octets[0] === 0x50 && octets[1] === 0x4b) {                  // « PK » : projet réseau
      const progs = (await extraireZip(octets)).filter(f => /\.(lsc|lld)$/i.test(f.nom));
      if (!progs.length) throw new Error('aucun programme .lsc ou .lld dans ce projet');
      const prog = extraire(lireFluxJava(await progs[0].lire()), nomFichier);
      if (progs.length > 1) prog.avertissements.unshift('Projet réseau : seul le premier appareil (' + progs[0].nom.split('/').pop() + ') est chargé.');
      return prog;
    }
    return extraire(lireFluxJava(octets), nomFichier);
  }

  global.LecteurLogo = { lireProgramme, lireFluxJava, extraire, NOMS };
})(typeof window !== 'undefined' ? window : globalThis);
