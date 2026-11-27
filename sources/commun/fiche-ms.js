// Fiche de mise en service d'une installation : formulaire rempli par l'apprenti avant la mise sous tension,
// relu par le formateur dans la grille d'évaluation. Module partagé par applications/fiche-mise-en-service.html et applications/grilles.html.
// Utilisation : FicheMS.rendre(conteneur, donnees, { lecture, envoye, onChange, apprenti, tp, date }) puis FicheMS.resume(donnees).
(function (global) {
  'use strict';
  const MODELE = {
    checks: ['Serrage de toutes les connexions', 'Respect des couleurs réglementaires des conducteurs', 'Respect du schéma de câblage prévu',
      'Aucun conducteur dénudé apparent, aucun isolant endommagé', 'Sections de conducteurs conformes à la norme'],
    essais: [['Tension mesurée entre phase et neutre', '230 V (± 10 %)'], ['Fonctionnement de la commande – marche', 'Allumage effectif'],
      ['Fonctionnement de la commande – arrêt', 'Extinction effective'], ['Fonctionnement du voyant / témoin (si présent)', 'Conforme au fonctionnement attendu'],
      ['Test du disjoncteur différentiel (bouton test)', 'Déclenchement immédiat'], ['Absence d\'échauffement anormal des appareillages', 'Aucun échauffement constaté']]
  };
  // s : point de test supplémentaire du bloc au-dessus (même circuit, même valeur attendue, même appareil, recopiés de la 1re ligne du bloc)
  const ligne = () => ({ id: Math.random().toString(36).slice(2, 9), c: '', p1: '', p2: '', att: '', mes: '', app: '', ok: '', s: false });
  // repris de la 1re ligne du bloc : circuit, valeur attendue, appareil et « Conforme ? » (une seule fois par circuit)
  const HERITE = ['c', 'att', 'app', 'ok'];
  function synchro(liste) { let tete = null; for (const l of liste) { if (l.s && tete) HERITE.forEach(k => { l[k] = tete[k]; }); else { l.s = false; tete = l; } } }
  // isolement d'un circuit : 3 mesures sur le même disjoncteur, points déjà posés
  const ISOLEMENT = [['Phase', 'Neutre'], ['Phase', 'Terre'], ['Neutre', 'Terre']];
  const blocIsolement = () => ISOLEMENT.map(([p1, p2], i) => Object.assign(ligne(), { p1, p2, s: i > 0 }));
  const reserve = () => ({ a: '', act: '', date: '', par: '' });
  const MAX_LIGNES = 30;
  const APPAREILS = ['Ohmmètre', 'Mégohmmètre', 'Voltmètre', 'Ampèremètre'];
  const POINTS = ['Terre du tableau', 'Phase', 'Neutre', 'Terre', "Terre de l'appareil", 'Masse métallique'];
  // valeurs proposées partout (attendue et mesurée, continuité et isolement) : l'apprenti doit choisir la bonne ; « Autre… » pour noter la valeur exacte
  const VALEURS = ['0 V', '230 V', '400 V', '0 Ω', '< 2 Ω', '∞ (circuit ouvert)', '> 0,25 MΩ', '> 0,5 MΩ', '> 2 GΩ'];
  let compteur = 0;

  function vide() {
    return { v: 1, checks: MODELE.checks.map(() => ({ r: '', o: '' })), cont: [ligne(), ligne(), ligne(), ligne()], cc: blocIsolement().concat(blocIsolement()),
      essais: MODELE.essais.map(() => ({ res: '', ok: '' })), reserves: [reserve(), reserve(), reserve()] };
  }
  // complète des données anciennes ou incomplètes
  function normaliser(d) {
    const b = vide(); d = (d && typeof d === 'object') ? d : {};
    const liste = (x, n, f) => { const a = Array.isArray(x) ? x.map(o => Object.assign(f(), o)) : []; while (a.length < n) a.push(f()); return a; };
    const ids = (a, k) => { a.forEach((l, i) => { if (!d[k] || !d[k][i] || !d[k][i].id) l.id = k + i; }); return a; };   // anciennes fiches : identifiant d'après la position
    return { v: 1, sansPE: !!d.sansPE, checks: liste(d.checks, b.checks.length, () => ({ r: '', o: '' })).slice(0, b.checks.length), cont: ids(liste(d.cont, 4, ligne), 'cont'), cc: Array.isArray(d.cc) && d.cc.length ? ids(liste(d.cc, 1, ligne), 'cc') : b.cc,
      essais: liste(d.essais, b.essais.length, () => ({ res: '', ok: '' })).slice(0, b.essais.length), reserves: liste(d.reserves, 3, reserve) };
  }
  // corrections du formateur : { 'checks:2': true, 'cont:<id>': true, 'cc:<id>': true, 'essais:1': true } ; seules comptent celles qui existent encore
  function corrActives(d, corr) {
    d = normaliser(d); corr = corr || {};
    const cles = d.checks.map((x, i) => 'checks:' + i).concat(d.cont.map(l => 'cont:' + l.id), d.cc.map(l => 'cc:' + l.id), d.essais.map((x, i) => 'essais:' + i));
    return cles.filter(k => corr[k]);
  }
  const rempli = l => Object.keys(l).some(k => k !== 'ok' && k !== 's' && String(l[k]).trim());
  function resume(d) {
    d = normaliser(d);
    const c = d.checks.filter(x => x.r).length, cNC = d.checks.filter(x => x.r === 'nc').length;
    const fait = l => String(l.mes || '').trim() || String(l.c || '').trim();      // mesure faite (les points d'isolement sont posés d'avance)
    const cont = d.cont.filter(fait), cc = d.cc.filter(fait);
    const testsNC = cont.concat(cc).filter(l => !l.s && l.ok === 'non').length;   // « Conforme ? » une fois par circuit
    const ess = d.essais.filter(x => x.res.trim() || x.ok).length, essNC = d.essais.filter(x => x.ok === 'non').length;
    return { sansPE: !!d.sansPE, controles: c, controlesTotal: d.checks.length, controlesNC: cNC, continuite: cont.length, courtCircuit: cc.length, testsNC, essais: ess, essaisTotal: d.essais.length, essaisNC: essNC, reserves: d.reserves.filter(rempli).length,
      pret: c === d.checks.length && (cont.length > 0 || !!d.sansPE) && cc.length > 0 };
  }

  const CSS = `
.fms{font-family:Arial,Helvetica,sans-serif;font-size:15px;color:#1b1b1b;max-width:1100px;margin:0 auto}
.fms h2{font-size:18px;margin:22px 0 8px;padding-bottom:4px;border-bottom:2px solid #455A64}.fms h3{font-size:16px;margin:18px 0 6px}
.fms .fms-info{display:flex;flex-wrap:wrap;gap:6px 24px;margin:6px 0 12px;font-size:14px}.fms .fms-info b{font-weight:bold}
.fms .fms-regle{background:#FFF3B0;border:2px solid #E0B400;border-radius:6px;padding:9px 12px;margin:10px 0;font-weight:bold}
.fms .fms-note{color:#555;font-size:13.5px;margin:4px 0 8px}
.fms .fms-wrap{overflow-x:auto}
.fms table{border-collapse:collapse;width:100%;margin:6px 0}.fms th{background:#455A64;color:#fff;text-align:left;padding:7px 8px;font-size:14px}
.fms td{border:1px solid #B8C1C6;padding:5px 6px;vertical-align:middle}
.fms input[type=text],.fms input[type=date],.fms select,.fms textarea{width:100%;box-sizing:border-box;border:1px solid #9AA6AC;border-radius:5px;padding:7px 8px;font:inherit;background:#fff}
.fms input:disabled,.fms select:disabled,.fms textarea:disabled{background:#F1F3F4;color:#222;border-color:#D5DADD}
.fms .fms-oui,.fms .fms-non{border:2px solid #9AA6AC;background:#fff;border-radius:6px;padding:7px 10px;font:inherit;font-weight:bold;cursor:pointer;margin-right:5px}
.fms .fms-oui.on{background:#2E7D32;border-color:#2E7D32;color:#fff}.fms .fms-non.on{background:#C62828;border-color:#C62828;color:#fff}
.fms button:disabled{cursor:default;opacity:.85}
.fms .fms-add{margin:4px 8px 4px 0;border:1px solid #455A64;background:#fff;color:#455A64;border-radius:6px;padding:6px 12px;font:inherit;cursor:pointer}.fms .fms-add:disabled{opacity:.4}
.fms .fms-sanspe{display:flex;align-items:center;gap:8px;margin:4px 0 6px;font-weight:bold;color:#0D47A1;cursor:pointer}.fms .fms-sanspe input{width:20px;height:20px}
.fms .fms-gris{opacity:.4;pointer-events:none}
.fms tr.fms-ko td{background:#FDECEA!important}.fms tr.fms-ko{outline:3px solid #B3261E;outline-offset:-3px}
.fms tr.fms-ko input,.fms tr.fms-ko select,.fms tr.fms-ko td.tit,.fms tr.fms-ko .fms-idem-txt{text-decoration:line-through;text-decoration-color:#B3261E;text-decoration-thickness:2px}
.fms .fms-ko-badge{display:inline-block;background:#B3261E;color:#fff;font-weight:bold;font-size:12px;border-radius:4px;padding:1px 7px;margin:0 6px 3px 0;text-decoration:none}
.fms tr.fms-corrigeable{cursor:pointer}.fms tr.fms-corrigeable:hover td{background:#FFF4F3}
.fms .val{display:flex;flex-direction:column;gap:4px}.fms .fms-fin{display:flex;flex-direction:column;gap:4px}
.fms .fms-pt{border:1px solid #1565C0;background:#E3F2FD;color:#0D47A1;border-radius:5px;font:inherit;font-size:13px;font-weight:bold;padding:4px 8px;cursor:pointer;white-space:nowrap}
.fms .fms-x{border:0;background:none;color:#B3261E;font:inherit;font-size:12px;cursor:pointer;padding:0;text-align:left}
.fms tr.fms-suite td{border-top:1px dashed #B8C1C6;background:#FAFBFC}.fms .fms-idem-txt{color:#607D8B;font-size:13px}.fms .val input[hidden]{display:none}.fms .rap{display:flex;gap:4px}.fms .rap input{flex:1;min-width:0}.fms .fms-idem{flex:0 0 auto;border:1px solid #455A64;background:#fff;color:#455A64;border-radius:5px;font:inherit;font-weight:bold;font-size:16px;padding:0 10px;cursor:pointer}
.fms .fms-verrou{background:#ECEFF1;border-radius:6px;padding:10px 12px;margin:10px 0;font-size:14px}
.fms .fms-ok{color:#2E7D32;font-weight:bold}.fms .fms-ko{color:#C62828;font-weight:bold}
.fms .fms-att{background:#E8EAF6;color:#222;font-weight:normal}
@media (max-width:760px){
.fms{font-size:16px}.fms h2{font-size:17px;margin:20px 0 8px}.fms .fms-regle{font-size:14px}
.fms thead{display:none}.fms table,.fms tbody{display:block;width:100%}
.fms tr{display:grid;grid-template-columns:1fr 1fr;gap:8px 10px;background:#fff;border:1px solid #B8C1C6;border-left:5px solid #455A64;border-radius:8px;margin:10px 0;padding:10px;box-shadow:0 1px 2px rgba(0,0,0,.08)}
.fms td{display:block;border:0;padding:0;min-width:0}.fms td.pl{grid-column:1/-1}
.fms td[data-l]::before{content:attr(data-l);display:block;font-size:12px;color:#555;font-weight:bold;margin-bottom:3px}
.fms td.tit{font-weight:bold;font-size:16px}.fms td.tit::before{display:none}
.fms td.fms-att{background:#E8EAF6;border-radius:6px;padding:6px 8px}
.fms input[type=text],.fms input[type=date],.fms select,.fms textarea{font-size:16px;min-height:46px;padding:9px 10px}
.fms .duo{display:flex;gap:8px}.fms .duo button{flex:1;margin:0;min-height:48px;font-size:15px}
.fms .fms-add{min-height:44px;font-size:15px}
}
@media print{.fms .fms-add,.fms .noprint{display:none!important}.fms input,.fms select,.fms textarea{border:0!important;background:none!important;padding:2px 0!important}.fms .fms-wrap{overflow:visible}}
`;
  let cssPose = false;
  const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };

  function rendre(zone, donnees, opts) {
    opts = opts || {};
    if (!cssPose) { const s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s); cssPose = true; }
    const d = normaliser(donnees);
    const lecture = !!opts.lecture, envoye = !!opts.envoye;
    const bloque1 = lecture || envoye;                // partie « hors tension » verrouillée après l'envoi
    const bloque2 = lecture || !envoye;               // essais sous tension : seulement après l'envoi de la partie hors tension
    zone.innerHTML = ''; zone.classList.add('fms');
    const change = () => { synchro(d.cont); synchro(d.cc); if (opts.onChange) opts.onChange(d); };
    // lignes « à refaire » : barrées en rouge ; en mode correction (formateur), un clic sur la ligne la marque ou l'enlève
    const corr = opts.corrections || {}, corrige = !!opts.correction && typeof opts.onCorrige === 'function';
    const marque = (tr, cle) => {
      if (corr[cle]) { tr.classList.add('fms-ko'); const p = tr.firstChild; if (p) p.insertBefore(el('span', 'fms-ko-badge', '✗ À refaire'), p.firstChild); }
      if (corrige) { tr.classList.add('fms-corrigeable'); tr.title = corr[cle] ? 'Cliquer pour retirer « À refaire »' : 'Cliquer pour marquer « À refaire »'; tr.onclick = () => opts.onCorrige(cle, !corr[cle]); }
    };

    const champ = (obj, cle, bloque, ph, type) => {
      const i = document.createElement('input'); i.type = type || 'text'; i.value = obj[cle] || ''; i.disabled = bloque; if (ph) i.placeholder = ph;
      i.oninput = () => { obj[cle] = i.value; change(); }; return i;
    };
    const choixOui = (obj, cle, bloque) => {
      const s = document.createElement('select'); s.disabled = bloque;
      [['', '—'], ['oui', 'Oui'], ['non', 'Non']].forEach(([v, t]) => { const o = el('option', null, t); o.value = v; s.appendChild(o); });
      s.value = obj[cle] || ''; s.onchange = () => { obj[cle] = s.value; change(); }; return s;
    };
    // champ avec suggestions (valeurs déjà saisies + usuelles) et bouton « comme la ligne du dessus »
    const champRapide = (liste, i, cle, bloque, ph, usuels, redessiner) => {
      const l = liste[i], w = el('div', 'rap'), id = 'dl' + (++compteur), dl = document.createElement('datalist'); dl.id = id;
      const vus = new Set(usuels || []); liste.forEach(x => { if (x[cle] && x[cle].trim()) vus.add(x[cle].trim()); });
      vus.forEach(v => { const o = document.createElement('option'); o.value = v; dl.appendChild(o); });
      const inp = champ(l, cle, bloque, ph); inp.setAttribute('list', id); w.append(inp, dl);
      if (!bloque && i > 0) {
        const b = el('button', 'fms-idem noprint', '↑'); b.type = 'button'; b.title = 'Comme la ligne du dessus';
        b.onclick = () => { const v = liste[i - 1][cle]; if (v) { l[cle] = v; change(); redessiner(); } };
        w.appendChild(b);
      }
      return w;
    };
    const choixListe = (obj, cle, bloque, options) => {
      const s = document.createElement('select'); s.disabled = bloque;
      const vals = options.slice(); if (obj[cle] && !vals.includes(obj[cle])) vals.push(obj[cle]);
      [''].concat(vals).forEach(v => { const o = el('option', null, v || '— choisir —'); o.value = v; s.appendChild(o); });
      s.value = obj[cle] || ''; s.onchange = () => { obj[cle] = s.value; change(); }; return s;
    };
    // liste de valeurs + « Autre… » qui ouvre une case pour la valeur exacte (la donnée reste un simple texte)
    const choixValeur = (obj, cle, bloque, unite) => {
      const w = el('div', 'val'), s = document.createElement('select'); s.disabled = bloque;
      [['', '— choisir —']].concat(VALEURS.map(v => [v, v]), [['__autre', 'Autre…']]).forEach(([v, t]) => { const o = el('option', null, t); o.value = v; s.appendChild(o); });
      const v = obj[cle] || '', libre = !!v && !VALEURS.includes(v);
      s.value = libre ? '__autre' : v;
      const inp = champ(obj, cle, bloque, 'valeur exacte' + (unite ? ' (' + unite + ')' : '')); inp.hidden = !libre;
      s.onchange = () => {
        if (s.value === '__autre') { inp.hidden = false; if (VALEURS.includes(obj[cle])) { obj[cle] = ''; inp.value = ''; } inp.focus(); }
        else { obj[cle] = s.value; inp.value = s.value; inp.hidden = true; }
        change();
      };
      w.append(s, inp); return w;
    };
    const cellule = (tr, etiquette, contenu, pleine) => { const td = el('td', pleine ? 'pl' : ''); td.dataset.l = etiquette; td.appendChild(contenu); tr.appendChild(td); return td; };
    const table = (entetes, rempliCorps) => {
      const w = el('div', 'fms-wrap'), t = el('table'), th = el('thead'), r = el('tr');
      entetes.forEach(h => r.appendChild(el('th', null, h))); th.appendChild(r); t.appendChild(th);
      const tb = el('tbody'); rempliCorps(tb); t.appendChild(tb); w.appendChild(t); return w;
    };

    // en-tête
    const info = el('div', 'fms-info');
    [['Apprenti(e)', opts.apprenti], ['TP', opts.tp], ['Date', opts.date]].forEach(([l, v]) => { if (v) { const s = el('span'); s.appendChild(el('b', null, l + ' : ')); s.appendChild(document.createTextNode(v)); info.appendChild(s); } });
    zone.appendChild(info);

    // 1. Contrôles hors tension
    zone.appendChild(el('h2', null, '1. Contrôles avant mise sous tension (hors tension)'));
    zone.appendChild(el('div', 'fms-regle', 'RÈGLE D\'OR DE SÉCURITÉ : ne jamais mettre sous tension une installation qui n\'a pas été entièrement contrôlée hors tension.'));
    zone.appendChild(table(['Vérification', 'Résultat', 'Observations'], tb => {
      MODELE.checks.forEach((nom, i) => {
        const o = d.checks[i], tr = el('tr'); cellule(tr, 'Vérification', document.createTextNode(nom), true).classList.add('tit');
        const g = el('div');
        [['oui', 'Conforme', 'c'], ['non', 'Non conforme', 'nc']].forEach(([cl, t, val]) => {
          const b = el('button', 'fms-' + cl, t); b.type = 'button'; b.disabled = bloque1; b.classList.toggle('on', o.r === val);
          b.onclick = () => { o.r = o.r === val ? '' : val; g.querySelectorAll('button').forEach(x => x.classList.remove('on')); if (o.r) b.classList.add('on'); change(); };
          g.appendChild(b);
        });
        g.className = 'duo'; cellule(tr, 'Résultat', g, true); cellule(tr, 'Observations', champ(o, 'o', bloque1), true); marque(tr, 'checks:' + i); tb.appendChild(tr);
      });
    }));

    // tests de mesure (lignes ajoutables)
    const testsMesure = (titre, note, cle, unite) => {
      zone.appendChild(el('h3', null, titre)); zone.appendChild(el('p', 'fms-note', note));
      const boite = el('div');
      if (cle === 'cont') {
        // installation sans conducteur de protection sur le schéma : pas de test de continuité à faire
        const lab = el('label', 'fms-sanspe'), cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = !!d.sansPE; cb.disabled = bloque1;
        cb.onchange = () => { d.sansPE = cb.checked; change(); dessiner(); };
        lab.append(cb, document.createTextNode(' Pas de conducteur de protection (PE) sur le schéma : pas de test de continuité'));
        zone.appendChild(lab);
      }
      zone.appendChild(boite);
      const dessiner = () => {
        boite.innerHTML = '';
        const gris = cle === 'cont' && d.sansPE, B = bloque1 || gris;
        boite.classList.toggle('fms-gris', !!gris);
        synchro(d[cle]);
        const L = d[cle], idem = () => { const s = el('span', 'fms-idem-txt', '″ idem'); s.title = 'Comme la première ligne du bloc'; return s; };
        boite.appendChild(table(['Circuit testé', 'Point de test 1', 'Point de test 2', 'Valeur attendue', 'Valeur mesurée', 'Appareil utilisé', 'Conforme ?'], tb => {
          L.forEach((l, i) => {
            const tr = el('tr', l.s ? 'fms-suite' : 'fms-tete'), finBloc = !L[i + 1] || !L[i + 1].s;
            // ligne supplémentaire : circuit, valeur attendue et appareil repris de la 1re ligne du bloc (non modifiables ici)
            cellule(tr, 'Circuit testé', l.s ? idem(l.c) : champRapide(L, i, 'c', B, '', [], dessiner), true);
            cellule(tr, 'Point de test 1', champRapide(L, i, 'p1', B, '', POINTS, dessiner)); cellule(tr, 'Point de test 2', champRapide(L, i, 'p2', B, '', POINTS, dessiner));
            cellule(tr, 'Valeur attendue', l.s ? idem(l.att) : choixValeur(l, 'att', B, unite)); cellule(tr, 'Valeur mesurée', choixValeur(l, 'mes', B, unite));
            cellule(tr, 'Appareil utilisé', l.s ? idem(l.app) : choixListe(l, 'app', B, APPAREILS));
            const fin = el('div', 'fms-fin'); fin.appendChild(l.s ? idem() : choixOui(l, 'ok', B));
            if (!B) {
              if (!l.s && L.filter(x => !x.s).length > 1) {
                const x = el('button', 'fms-x noprint', '🗑 supprimer ce circuit'); x.type = 'button'; x.title = 'Supprime ce circuit et tous ses points de test';
                x.onclick = () => { let n = 1; while (L[i + n] && L[i + n].s) n++; if (n > 1 && !confirm('Supprimer ce circuit et ses ' + n + ' lignes ?')) return; L.splice(i, n); change(); dessiner(); };
                fin.appendChild(x);
              }
              if (l.s) { const x = el('button', 'fms-x noprint', '× retirer ce point'); x.type = 'button'; x.onclick = () => { L.splice(i, 1); change(); dessiner(); }; fin.appendChild(x); }
              if (finBloc) {
                const p = el('button', 'fms-pt noprint', '+ point de test'); p.type = 'button'; p.disabled = L.length >= MAX_LIGNES;
                p.title = 'Ajoute un point de test pour ce même circuit : la valeur attendue et l\'appareil sont repris';
                p.onclick = () => { const n = ligne(); n.s = true; L.splice(i + 1, 0, n); change(); dessiner(); };
                fin.appendChild(p);
              }
            }
            cellule(tr, 'Conforme ?', fin); marque(tr, cle + ':' + l.id); tb.appendChild(tr);
          });
        }));
        if (!B) {
          const plus = el('button', 'fms-add noprint', '+ Ajouter un autre circuit'); plus.type = 'button'; plus.disabled = d[cle].length >= MAX_LIGNES;
          plus.onclick = () => {
            if (cle === 'cc') { if (d[cle].length + 3 > MAX_LIGNES) return; d[cle].push(...blocIsolement()); change(); dessiner(); return; }   // nouveau circuit : ses 3 mesures d'isolement
            const p = d[cle][d[cle].length - 1] || {}, n = ligne(); n.p1 = p.p1 || ''; n.p2 = p.p2 || ''; n.att = p.att || ''; n.app = p.app || ''; d[cle].push(n); change(); dessiner();
          };
          const moins = el('button', 'fms-add noprint', 'Retirer le dernier circuit'); moins.type = 'button';
          let debut = d[cle].length - 1; while (debut > 0 && d[cle][debut].s) debut--;      // 1re ligne du dernier bloc
          moins.disabled = debut <= 0;
          moins.onclick = () => { d[cle].splice(debut); change(); dessiner(); };
          boite.append(plus, moins);
        }
      };
      dessiner();
    };
    testsMesure('Test de continuité des conducteurs de protection', 'Mesure hors tension (en ohms) entre la borne de terre du tableau et chaque masse métallique ou borne de terre des appareils.', 'cont', 'Ω');
    testsMesure('Test de risque de court-circuit et de fuite de courant', 'Mesures hors tension (en mégohms) : isolement entre conducteurs actifs, et entre chaque conducteur actif et la terre.', 'cc', 'MΩ');

    // envoi de la partie hors tension (uniquement côté apprenti)
    if (opts.zoneEnvoi) { opts.zoneEnvoi(); }

    // 2. Essais sous tension
    zone.appendChild(el('h2', null, '2. Essais fonctionnels sous tension'));
    zone.appendChild(el('div', 'fms-regle', 'Mettre sous tension uniquement après validation complète de la section 1, et sous le contrôle du formateur.'));
    if (!lecture && !envoye) zone.appendChild(el('p', 'fms-verrou', 'Cette partie se remplit après l\'envoi de la section 1 au formateur, une fois l\'installation mise sous tension par lui.'));
    zone.appendChild(table(['Essai', 'Résultat attendu', 'Résultat mesuré / constaté', 'Conforme ?'], tb => {
      MODELE.essais.forEach(([nom, att], i) => {
        const o = d.essais[i], tr = el('tr'); cellule(tr, 'Essai', document.createTextNode(nom), true).classList.add('tit');
        const a = cellule(tr, 'Résultat attendu', document.createTextNode(att), true); a.classList.add('fms-att');
        cellule(tr, 'Résultat mesuré / constaté', champ(o, 'res', bloque2), true); cellule(tr, 'Conforme ?', choixOui(o, 'ok', bloque2), true); marque(tr, 'essais:' + i); tb.appendChild(tr);
      });
    }));

    // 3. Réserves
    zone.appendChild(el('h2', null, '3. Levée de réserves / anomalies constatées'));
    const bR = el('div'); zone.appendChild(bR);
    const dessinerR = () => {
      bR.innerHTML = '';
      bR.appendChild(table(['Anomalie constatée', 'Action corrective', 'Date', 'Vérifié par'], tb => {
        d.reserves.forEach(l => { const tr = el('tr'); cellule(tr, 'Anomalie constatée', champ(l, 'a', bloque2), true); cellule(tr, 'Action corrective', champ(l, 'act', bloque2), true); cellule(tr, 'Date', champ(l, 'date', bloque2, '', 'date')); cellule(tr, 'Vérifié par', champ(l, 'par', bloque2)); tb.appendChild(tr); });
      }));
      if (!bloque2) {
        const plus = el('button', 'fms-add noprint', '+ Ajouter une ligne'); plus.type = 'button'; plus.disabled = d.reserves.length >= MAX_LIGNES;
        plus.onclick = () => { d.reserves.push(reserve()); change(); dessinerR(); }; bR.appendChild(plus);
      }
    };
    dessinerR();
    if (opts.zoneFin) opts.zoneFin();
    return { donnees: () => d };
  }

  global.FicheMS = { rendre, resume, vide, normaliser, corrActives, APPAREILS, VALEURS, POINTS };   // listes reprises par la fiche de dépannage
})(window);
