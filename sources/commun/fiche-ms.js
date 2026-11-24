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
  const ligne = () => ({ c: '', p1: '', p2: '', att: '', mes: '', app: '', ok: '' });
  const reserve = () => ({ a: '', act: '', date: '', par: '' });
  const MAX_LIGNES = 14;
  const APPAREILS = ['Ohmmètre', 'Mégohmmètre', 'Voltmètre', 'Ampèremètre'];
  const POINTS = ['Terre du tableau', 'Phase', 'Neutre', "Terre de l'appareil", 'Masse métallique'];
  // valeurs proposées partout (attendue et mesurée, continuité et isolement) : l'apprenti doit choisir la bonne ; « Autre… » pour noter la valeur exacte
  const VALEURS = ['0 V', '230 V', '400 V', '0 Ω', '< 2 Ω', '∞ (circuit ouvert)', '> 0,25 MΩ', '> 0,5 MΩ', '> 2 GΩ'];
  let compteur = 0;

  function vide() {
    return { v: 1, checks: MODELE.checks.map(() => ({ r: '', o: '' })), cont: [ligne(), ligne(), ligne(), ligne()], cc: [ligne(), ligne(), ligne(), ligne()],
      essais: MODELE.essais.map(() => ({ res: '', ok: '' })), reserves: [reserve(), reserve(), reserve()] };
  }
  // complète des données anciennes ou incomplètes
  function normaliser(d) {
    const b = vide(); d = (d && typeof d === 'object') ? d : {};
    const liste = (x, n, f) => { const a = Array.isArray(x) ? x.map(o => Object.assign(f(), o)) : []; while (a.length < n) a.push(f()); return a; };
    return { v: 1, checks: liste(d.checks, b.checks.length, () => ({ r: '', o: '' })).slice(0, b.checks.length), cont: liste(d.cont, 4, ligne), cc: liste(d.cc, 4, ligne),
      essais: liste(d.essais, b.essais.length, () => ({ res: '', ok: '' })).slice(0, b.essais.length), reserves: liste(d.reserves, 3, reserve) };
  }
  const rempli = l => Object.keys(l).some(k => k !== 'ok' && String(l[k]).trim());
  function resume(d) {
    d = normaliser(d);
    const c = d.checks.filter(x => x.r).length, cNC = d.checks.filter(x => x.r === 'nc').length;
    const cont = d.cont.filter(rempli), cc = d.cc.filter(rempli);
    const testsNC = cont.concat(cc).filter(l => l.ok === 'non').length;
    const ess = d.essais.filter(x => x.res.trim() || x.ok).length, essNC = d.essais.filter(x => x.ok === 'non').length;
    return { controles: c, controlesTotal: d.checks.length, controlesNC: cNC, continuite: cont.length, courtCircuit: cc.length, testsNC, essais: ess, essaisTotal: d.essais.length, essaisNC: essNC, reserves: d.reserves.filter(rempli).length,
      pret: c === d.checks.length && cont.length > 0 && cc.length > 0 };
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
.fms .val{display:flex;flex-direction:column;gap:4px}.fms .val input[hidden]{display:none}.fms .rap{display:flex;gap:4px}.fms .rap input{flex:1;min-width:0}.fms .fms-idem{flex:0 0 auto;border:1px solid #455A64;background:#fff;color:#455A64;border-radius:5px;font:inherit;font-weight:bold;font-size:16px;padding:0 10px;cursor:pointer}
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
    const change = () => { if (opts.onChange) opts.onChange(d); };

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
        g.className = 'duo'; cellule(tr, 'Résultat', g, true); cellule(tr, 'Observations', champ(o, 'o', bloque1), true); tb.appendChild(tr);
      });
    }));

    // tests de mesure (lignes ajoutables)
    const testsMesure = (titre, note, cle, unite) => {
      zone.appendChild(el('h3', null, titre)); zone.appendChild(el('p', 'fms-note', note));
      const boite = el('div'); zone.appendChild(boite);
      const dessiner = () => {
        boite.innerHTML = '';
        boite.appendChild(table(['Circuit testé', 'Point de test 1', 'Point de test 2', 'Valeur attendue', 'Valeur mesurée', 'Appareil utilisé', 'Conforme ?'], tb => {
          d[cle].forEach((l, i) => {
            const tr = el('tr');
            cellule(tr, 'Circuit testé', champRapide(d[cle], i, 'c', bloque1, '', [], dessiner), true); cellule(tr, 'Point de test 1', champRapide(d[cle], i, 'p1', bloque1, '', POINTS, dessiner)); cellule(tr, 'Point de test 2', champRapide(d[cle], i, 'p2', bloque1, '', POINTS, dessiner));
            cellule(tr, 'Valeur attendue', choixValeur(l, 'att', bloque1, unite)); cellule(tr, 'Valeur mesurée', choixValeur(l, 'mes', bloque1, unite)); cellule(tr, 'Appareil utilisé', choixListe(l, 'app', bloque1, APPAREILS));
            cellule(tr, 'Conforme ?', choixOui(l, 'ok', bloque1)); tb.appendChild(tr);
          });
        }));
        if (!bloque1) {
          const plus = el('button', 'fms-add noprint', '+ Ajouter une ligne (comme la précédente)'); plus.type = 'button'; plus.disabled = d[cle].length >= MAX_LIGNES;
          plus.onclick = () => { const p = d[cle][d[cle].length - 1] || {}, n = ligne(); n.p1 = p.p1 || ''; n.p2 = p.p2 || ''; n.att = p.att || ''; n.app = p.app || ''; d[cle].push(n); change(); dessiner(); };
          const moins = el('button', 'fms-add noprint', 'Retirer la dernière ligne'); moins.type = 'button'; moins.disabled = d[cle].length <= 1;
          moins.onclick = () => { d[cle].pop(); change(); dessiner(); };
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
        cellule(tr, 'Résultat mesuré / constaté', champ(o, 'res', bloque2), true); cellule(tr, 'Conforme ?', choixOui(o, 'ok', bloque2), true); tb.appendChild(tr);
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

  global.FicheMS = { rendre, resume, vide, normaliser };
})(window);
