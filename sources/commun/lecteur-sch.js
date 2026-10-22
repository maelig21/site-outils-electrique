/* =====================================================================
   Lecture d'un schéma SchemaPlic (.sch) -> fiche de câblage (voir box-projet.js)
   ---------------------------------------------------------------------
   Le fichier .sch est un XML (racine Cls_Schema). Ce qui est utilisé :
     Classe_folio/Cls_folio                       un folio du schéma
       Comp_folio/symb_comp                      un appareil :
         n_macro                                   numéro (référencé par les fils du folio)
         repère_électrique/caractères + index      repère (KA + 1 = KA1)
         Les_bornes/string                         noms des bornes (I1, Q1.1, A1, 13…)
         tab_macro/Macro_Symb/n_bibli              n° du symbole dans bibli_DAO
       Cond_folio/conducteur                     un fil :
         tenant / aboutissant                      extrémités : compo_n_macro + compo_ex/nomborne
         n_equip                                   n° d'équipotentielle
     bibli_DAO/symbole/nom                        nom des symboles utilisés (« Bouton poussoir NO », « Bobine KA 24V »…)
   Méthode : on regroupe les bornes reliées (fils et équipotentielles), on trouve l'automate (Zelio, LOGO!,
   module logique…), puis pour chaque borne I / Q on suit les fils jusqu'à l'appareil raccordé.
   Les contacts en série (fin de course, contact de relais) sont traversés ; une bobine de relais renvoie
   vers ce que commandent ses contacts (moteur, lampe…). Le résultat est une proposition à vérifier.
   ===================================================================== */
(function (global) {
  'use strict';

  const enfants = (n, nom) => n ? [...n.children].filter(c => c.tagName === nom) : [];
  const enfant = (n, nom) => enfants(n, nom)[0] || null;
  const texte = (n, nom) => { const c = enfant(n, nom); return c ? c.textContent.trim() : ''; };
  const sansAccent = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const nomBorne = s => String(s || '').replace(/^'+/, '').trim();

  function lireXml(texteXml) {
    const doc = new DOMParser().parseFromString(texteXml.replace(/^﻿/, ''), 'application/xml');
    const racine = doc.documentElement;
    if (!racine || racine.tagName !== 'Cls_Schema' || doc.getElementsByTagName('parsererror').length) throw new Error('ce n\'est pas un schéma SchemaPlic (.sch)');
    const symboles = enfants(enfant(racine, 'bibli_DAO'), 'symbole').map(s => texte(s, 'nom'));
    const comps = [], fils = [];
    enfants(enfant(racine, 'Classe_folio'), 'Cls_folio').forEach((folio, f) => {
      const nomFolio = texte(folio, 'NomFolio') || 'Folio ' + (f + 1);
      for (const c of enfants(enfant(folio, 'Comp_folio'), 'symb_comp')) {
        const r = enfant(c, 'repère_électrique');
        const car = r ? texte(r, 'caractères') : '', idx = r ? texte(r, 'index') : '';
        // un appareil peut regrouper plusieurs symboles (module logique : alimentation + blocs d'entrées + sorties)
        const macros = enfants(enfant(c, 'tab_macro'), 'Macro_Symb').map(m => symboles[+texte(m, 'n_bibli')] || '');
        comps.push({
          cle: f + ':' + texte(c, 'n_macro'), folio: nomFolio,
          rep: car ? car + (idx && idx !== '0' ? idx : '') : '',
          symbole: macros[0] || '', macros,
          bornes: enfants(enfant(c, 'Les_bornes'), 'string').map(s => s.textContent.trim()),
        });
      }
      for (const k of enfants(enfant(folio, 'Cond_folio'), 'conducteur')) {
        const bout = n => { const e = enfant(k, n); return e ? { comp: f + ':' + texte(e, 'compo_n_macro'), borne: nomBorne(texte(enfant(e, 'compo_ex'), 'nomborne')) } : null; };
        const a = bout('tenant'), b = bout('aboutissant');
        if (a && b) fils.push({ a, b, equip: texte(k, 'n_equip') });
      }
    });
    return { comps, fils };
  }

  // ---- regroupement des bornes reliées (union-find)
  function reseaux(schema) {
    const parent = new Map();
    const trouver = x => { while (parent.get(x) !== x) { parent.set(x, parent.get(parent.get(x))); x = parent.get(x); } return x; };
    const noeud = (comp, borne) => { const k = comp + '|' + borne; if (!parent.has(k)) parent.set(k, k); return k; };
    const unir = (a, b) => { const ra = trouver(a), rb = trouver(b); if (ra !== rb) parent.set(ra, rb); };
    const parEquip = new Map();
    for (const f of schema.fils) {
      const a = noeud(f.a.comp, f.a.borne), b = noeud(f.b.comp, f.b.borne);
      unir(a, b);
      if (f.equip && f.equip !== '0') { if (parEquip.has(f.equip)) unir(a, parEquip.get(f.equip)); else parEquip.set(f.equip, a); }
    }
    for (const c of schema.comps) for (const b of c.bornes) noeud(c.cle, nomBorne(b));
    const reseauDe = (comp, borne) => { const k = comp + '|' + borne; return parent.has(k) ? trouver(k) : null; };
    const membres = new Map();
    for (const k of parent.keys()) { const r = trouver(k); if (!membres.has(r)) membres.set(r, []); membres.get(r).push(k); }
    // bornes réellement raccordées : les fils peuvent nommer une borne autrement que la liste du symbole (X3 / 13)
    const bornesComp = new Map();
    for (const k of parent.keys()) { const i = k.lastIndexOf("|"); const c = k.slice(0, i); if (!bornesComp.has(c)) bornesComp.set(c, new Set()); bornesComp.get(c).add(k.slice(i + 1)); }
    return { bornesDe: c => [...(bornesComp.get(c) || [])], reseauDe, membres: r => (membres.get(r) || []).map(k => { const i = k.lastIndexOf('|'); return { comp: k.slice(0, i), borne: k.slice(i + 1) }; }) };
  }

  // ---- reconnaissance des appareils d'après le nom du symbole
  const famille = c => {
    const s = sansAccent(c.symbole + ' ' + (c.macros || []).join(' ') + ' ' + c.rep);
    if (/zelio|logo|module (programmable|logique)|millenium|\bapi\b|automate/.test(s)) return 'automate';
    if (/source|alimentation|batterie|pile|transformateur|redresseur|onduleur/.test(s)) return 'alim';
    if (/fusible|disjoncteur|sectionneur|parafoudre|differentiel/.test(s)) return 'protection';
    if (/^(borne|bornier|arrivee|depart|renvoi|destination|masse|terre|texte|ligne|rectangle|cercle|ref_croisee)/.test(sansAccent(c.symbole)) || !c.symbole) return 'passif';
    if (/bobine|contacteur|organe de commande|relais (statique|pas a pas)|minuterie|telerupteur/.test(s) && !/contact (no|nf)/.test(s)) return 'bobine';
    if (/moteur|motor/.test(s)) return 'moteur';
    return 'appareil';
  };
  function typeEntree(c) {
    const s = sansAccent(c.symbole);
    const nf = /\b(nf|nc)\b|ouverture/.test(s);
    if (/arret.{0,3}urgence|\batu\b|coup de poing|\bau\b/.test(s)) return { type: 'au' };
    if (/thermique/.test(s)) return { type: 'thermique', nf: /\bno\b|fermeture|97/.test(s) };     // contact 97-98 (à fermeture) : signal inversé
    if (/sonde|0-10|potentiometre|analogique/.test(s)) return { type: 'sonde' };
    if (/crepuscul|luminosite/.test(s)) return { type: 'crepuscule' };
    if (/thermostat|hygrostat|pressostat|niveau|debit/.test(s)) return { type: 'thermostat', nf };
    if (/infrarouge|mouvement|presence|detecteur (d.)?ir/.test(s)) return { type: 'detecteur', nf };
    if (/cellule|barrage|photo/.test(s)) return { type: 'cellule', nf };
    if (/rotative|selecteur|commutateur|tete tournante/.test(s)) return { type: 'selecteur', nf };
    if (/portail.*ouvert/.test(s)) return { type: 'portailOuvert', nf };
    if (/portail.*ferme/.test(s)) return { type: 'portailFerme', nf };
    if (/volet.*haut/.test(s)) return { type: 'voletHaut', nf };
    if (/volet.*bas/.test(s)) return { type: 'voletBas', nf };
    if (/fin de course|position|came|verin|\bils\b|optique|inductif|capacitif|proximite|magnetique/.test(s)) return { type: 'fdc', nf };
    if (/bouton|\bbp|poussoir|pedale/.test(s)) return { type: nf ? 'bpNF' : 'bp' };
    if (/selecteur|interrupteur|commutateur|inter a clef|tete tournante|tirette|inverseur/.test(s)) return { type: 'selecteur', nf };
    return { type: nf ? 'bpNF' : 'bp' };
  }
  function typeRecepteur(c) {
    const s = sansAccent(c.symbole);
    if (/volet/.test(s)) return 'volet';
    if (/portail/.test(s)) return 'portail';
    if (/moteur|motor/.test(s)) return 'moteur';
    if (/gyrophare|clignotant|flash/.test(s)) return 'feu';
    if (/voyant|led\b/.test(s)) return /rouge/.test(s) ? 'voyantR' : /orange|jaune/.test(s) ? 'voyantO' : /blanc|bleu/.test(s) ? 'voyantB' : 'voyantV';
    if (/lampe|tube fluo|eclairage|luminaire/.test(s)) return 'lampe';
    if (/sirene|sonnerie|klaxon|ronfleur|diffuseur sonore/.test(s)) return 'sirene';
    if (/vanne/.test(s)) return 'vanne';
    if (/ventil|vmc|extracteur|climatiseur/.test(s)) return 'ventil';
    if (/resist|chauff|radiateur|thermoplongeur/.test(s)) return 'chauffage';
    return null;
  }
  const majuscule = s => s ? s[0].toUpperCase() + s.slice(1) : s;
  const nomLisible = c => majuscule(c.symbole.replace(/^fab\s*-\s*[^-]+-\s*/i, '').replace(/\.$/, '').trim());

  function versFiche(texteXml, nomFichier) { return analyser(lireXml(texteXml), nomFichier); }

  // analyse d'un schéma déjà lu : { comps: [{ cle, rep, symbole, bornes }], fils: [{ a: { comp, borne }, b, equip }] }
  // (sert aussi à l'éditeur de schémas du site, qui fournit ses propres symboles)
  function analyser(schema, nomFichier) {
    const R = reseaux(schema);
    const parCle = new Map(schema.comps.map(c => [c.cle, c]));
    // l'automate : le composant qui a le plus de bornes I… / Q…
    // (bornes de la liste du symbole + bornes réellement câblées ; un « module logique » SchemaPlic nomme ses sorties
    //  par paires 11-12, 21-22… : la sortie n° k a les bornes « k1 » et « k2 »)
    const bornesTout = c => [...new Set([...c.bornes.map(nomBorne), ...R.bornesDe(c.cle)])].filter(Boolean);
    const sortiesModule = c => (c.macros || []).some(m => /sortie module logique/.test(sansAccent(m)))
      ? [...new Set(bornesTout(c).filter(b => /^[1-9][12]$/.test(b)).map(b => b[0]))].sort() : [];
    const bornesIQ = c => [...bornesTout(c).filter(b => /^[IQ][0-9A-Z]{1,2}(\.\d)?$/.test(b)), ...sortiesModule(c).map(k => 'Q' + k)];
    const candidats = schema.comps.filter(c => bornesIQ(c).some(b => b[0] === 'I') && bornesIQ(c).some(b => b[0] === 'Q'));
    candidats.sort((a, b) => (famille(b) === 'automate') - (famille(a) === 'automate') || bornesIQ(b).length - bornesIQ(a).length);
    const api = candidats[0];
    if (!api) throw new Error('aucun automate (LOGO!, Zelio, module logique) n\'a été trouvé dans ce schéma : c\'est sans doute un montage en logique câblée (contacteurs, boutons), sans programme à tester');
    const nomApi = sansAccent(api.symbole + ' ' + (api.macros || []).join(' '));
    const automate = /logo|siemens/.test(nomApi) ? 'logo' : /zelio|schneider/.test(nomApi) ? 'zelio' : 'module';   // « module » : module logique générique
    const rapport = [], es = [];
    rapport.push('Automate : ' + (api.rep || '?') + ' (' + nomLisible(api) + ').');

    // appareils raccordés à un réseau (hors automate, alimentations, protections, bornes)
    const appareilsDu = (reseau, exclus) => {
      if (!reseau) return [];
      const vus = new Map();
      for (const m of R.membres(reseau)) {
        if (m.comp === api.cle || exclus.has(m.comp)) continue;
        const c = parCle.get(m.comp); if (!c) continue;
        const f = famille(c);
        if (f === 'alim' || f === 'protection' || f === 'passif' || f === 'automate') continue;
        if (!vus.has(m.comp)) vus.set(m.comp, { c, borne: m.borne });
      }
      return [...vus.values()];
    };
    // réseaux reliés aux alimentations : un appareil qui y est raccordé est « de l'autre côté »
    const estAlim = reseau => reseau && R.membres(reseau).some(m => { const c = parCle.get(m.comp); return c && (famille(c) === 'alim' || famille(c) === 'protection'); });
    // suit une chaîne d'appareils en série depuis un réseau (au plus 4 étapes)
    function suivre(reseau, exclus, profondeur = 0) {
      const res = [];
      for (const { c, borne } of appareilsDu(reseau, exclus)) {
        const f = famille(c);
        if (f === 'bobine' || f === 'moteur' || typeRecepteur(c)) { res.push({ c, chaine: [] }); continue; }
        // contact en série : on continue par son autre borne
        if (profondeur < 4) {
          const autres = R.bornesDe(c.cle).filter(b => b && b !== borne);
          for (const b of autres) {
            const r2 = R.reseauDe(c.cle, b);
            if (!r2 || r2 === reseau || estAlim(r2)) continue;
            for (const x of suivre(r2, new Set([...exclus, c.cle]), profondeur + 1)) res.push({ c: x.c, chaine: [c, ...x.chaine] });
          }
        }
      }
      return res;
    }

    // ---- entrées
    const bornesApi = bornesTout(api);
    const paires = sortiesModule(api);
    for (const b of bornesApi.filter(b => /^I[0-9A-Z]{1,2}$/.test(b))) {
      const reseau = R.reseauDe(api.cle, b);
      const app = appareilsDu(reseau, new Set());
      if (!app.length) continue;
      const { c } = app[0];
      const t = typeEntree(c);
      es.push({ rep: b, type: t.type, app: c.rep, nom: nomLisible(c), nf: !!t.nf && !['bpNF', 'au', 'sonde'].includes(t.type) });
      if (app.length > 1) rapport.push(b + ' : plusieurs appareils raccordés (' + app.map(a => a.c.rep).join(', ') + '), seul ' + c.rep + ' est retenu.');
    }

    // ---- sorties : Qn, Qn.1 / Qn.2 (Zelio), Qn + borne « 'nn » qui suit (LOGO!)
    const sorties = [...new Set([...bornesApi.filter(b => /^Q[0-9A-Z]{1,2}(\.\d)?$/.test(b)).map(b => b.split('.')[0]), ...paires.map(k => 'Q' + k)])];
    const bornesDe = q => {
      const t = bornesApi.filter(b => b === q || b.startsWith(q + '.'));
      if (paires.includes(q.slice(1))) t.push(q.slice(1) + '1', q.slice(1) + '2');
      const i = api.bornes.findIndex(b => nomBorne(b) === q);
      if (i >= 0 && /^'/.test(api.bornes[i + 1] || '')) t.push(nomBorne(api.bornes[i + 1]));
      return t;
    };
    const communs = new Map();                        // réseau -> nombre de sorties qui y touchent (bornes communes pontées)
    for (const q of sorties) for (const b of bornesDe(q)) { const r = R.reseauDe(api.cle, b); if (r) communs.set(r, (communs.get(r) || 0) + 1); }
    const charges = [];                               // { q, recepteur, chaine, via }
    for (const q of sorties) {
      const res = bornesDe(q).map(b => R.reseauDe(api.cle, b)).filter(r => r && communs.get(r) === 1 && !estAlim(r));
      let trouve = null;
      for (const r of res) { const s = suivre(r, new Set()); if (s.length) { trouve = s[0]; break; } }
      if (!trouve) continue;
      let { c, chaine } = trouve, via = null;
      if (famille(c) === 'bobine' && c.rep) {
        // relais / contacteur : on cherche ce que commandent ses contacts (même repère)
        via = c;
        const contacts = schema.comps.filter(x => x.rep === c.rep && x.cle !== c.cle);
        let rec = null;
        for (const k of contacts) for (const b of R.bornesDe(k.cle)) {
          const r = R.reseauDe(k.cle, b);
          if (!r || estAlim(r)) continue;
          for (const x of suivre(r, new Set([k.cle]))) if (famille(x.c) !== 'bobine' && (famille(x.c) === 'moteur' || typeRecepteur(x.c))) { rec = rec || x.c; }
        }
        if (rec) c = rec;
      }
      charges.push({ q, c, chaine, via });
    }
    // un moteur commandé par deux sorties = deux sens de marche ; numéros de moteurs dans l'ordre d'apparition
    const numMoteur = new Map();
    for (const ch of charges) {
      const t = ['volet', 'portail'].includes(typeRecepteur(ch.c)) || famille(ch.c) === 'moteur' || typeRecepteur(ch.c) === 'moteur' ? 'moteur' : typeRecepteur(ch.c);
      ch.type = t;
      if (t === 'moteur' && !numMoteur.has(ch.c.cle)) numMoteur.set(ch.c.cle, numMoteur.size + 1);
    }
    for (const ch of charges) {
      let type = ch.type || 'lampe';
      let moteur = 1;
      if (type === 'moteur') {
        moteur = numMoteur.get(ch.c.cle);
        const memes = charges.filter(x => x.type === 'moteur' && x.c.cle === ch.c.cle);
        if (typeRecepteur(ch.c) === 'volet' && memes.length > 1) type = memes[0] === ch ? 'voletMonter' : 'voletDescendre';
        else if (typeRecepteur(ch.c) === 'portail') type = memes[0] === ch ? 'portailOuvrir' : 'portailFermer';
        else if (memes.length > 1) type = memes[0] === ch ? 'moteurAvant' : 'moteurArriere';
      }
      if (!ch.type) rapport.push(ch.q + ' : récepteur « ' + nomLisible(ch.c) + ' » non reconnu, mis en éclairage. À corriger.');
      const app = ch.via ? ch.via.rep : ch.c.rep;
      const nom = (ch.via ? nomLisible(ch.via) + ' → ' : '') + nomLisible(ch.c) + (ch.c.rep && ch.via ? ' ' + ch.c.rep : '') + (ch.chaine.length ? ' (en série : ' + ch.chaine.map(x => x.rep).join(', ') + ')' : '');
      es.push({ rep: ch.q, type, app, nom, moteur });
    }
    // relais thermique : rattaché au premier moteur
    for (const l of es) if (l.type === 'thermique') l.moteur = 1;
    // cellule sans portail : simple contact de position
    if (!es.some(l => l.type === 'portailOuvrir')) for (const l of es) if (l.type === 'cellule') l.type = 'fdc';
    const sansAppareil = [...bornesApi.filter(b => /^I[0-9A-Z]{1,2}$/.test(b)), ...sorties].filter(b => !es.some(l => l.rep === b));
    if (sansAppareil.length) rapport.push('Bornes sans appareil trouvé : ' + sansAppareil.join(', ') + '.');
    const ordre = r => (r[0] === 'I' ? 0 : 1000) + parseInt(r.slice(1), 36);
    es.sort((a, b) => ordre(a.rep) - ordre(b.rep));
    return {
      fiche: { format: 'fiche-cablage', version: 1, titre: String(nomFichier || '').replace(/\.sch$/i, ''), automate, es },
      rapport,
    };
  }

  global.LecteurSchemaplic = { versFiche, lireXml, analyser };
})(typeof window !== 'undefined' ? window : globalThis);
