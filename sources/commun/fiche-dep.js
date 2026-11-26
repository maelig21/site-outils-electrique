// Fiche de dépannage : remplie par l'apprenti quand il veut, jointe (ou non) à un TP, relue par le formateur dans la grille.
// Module partagé par applications/fiche-depannage.html et applications/grilles.html. Les listes (appareils, valeurs, points de test)
// sont celles de la fiche de mise en service (FicheMS) : il faut charger fiche-ms.js avant ce fichier.
// Utilisation : FicheDep.rendre(conteneur, donnees, { lecture, onChange, apprenti, titre, date }) ; FicheDep.normaliser(d) ; FicheDep.resume(d).
(function (global) {
  'use strict';
  const APPAREILS = (global.FicheMS && FicheMS.APPAREILS) || ['Ohmmètre', 'Mégohmmètre', 'Voltmètre', 'Ampèremètre'];
  const VALEURS = (global.FicheMS && FicheMS.VALEURS) || ['0 V', '230 V'];
  const POINTS = (global.FicheMS && FicheMS.POINTS) || ['Phase', 'Neutre', 'Terre'];
  const ligne = () => ({ e: '', p1: '', p2: '', app: '', att: '', mes: '' });
  const MAX = 40;
  let compteur = 0;

  function normaliser(d) {
    d = (d && typeof d === 'object') ? d : {};
    const tests = Array.isArray(d.tests) ? d.tests.map(t => Object.assign(ligne(), t)) : [];
    while (tests.length < 4) tests.push(ligne());
    return { v: 1, remarque: d.remarque || '', schema: d.schema && d.schema.comps ? d.schema : null, pourquoi: d.pourquoi || '', tests, conclusion: d.conclusion || '' };
  }
  function resume(d) {
    d = normaliser(d);
    const t = d.tests.filter(l => String(l.mes || '').trim() || String(l.e || '').trim()).length;
    const n = d.schema ? d.schema.comps.filter(c => c.type !== 'source').length : 0;
    return { tests: t, schema: n, remarque: !!d.remarque.trim(), pourquoi: !!d.pourquoi.trim(), conclusion: !!d.conclusion.trim() };
  }

  const CSS = `
.fdp{font-family:Arial,Helvetica,sans-serif;font-size:15px;color:#1b1b1b;max-width:1100px;margin:0 auto}
.fdp h2{font-size:17px;margin:18px 0 6px;color:#003566}
.fdp .fdp-info{display:flex;flex-wrap:wrap;gap:4px 18px;font-size:14px;margin:4px 0 8px}
.fdp textarea,.fdp input[type=text],.fdp select{width:100%;box-sizing:border-box;border:1px solid #9AA6AC;border-radius:5px;padding:7px 8px;font:inherit;background:#fff}
.fdp textarea{min-height:74px;resize:vertical}
.fdp input:disabled,.fdp select:disabled,.fdp textarea:disabled{background:#F1F3F4;color:#222;border-color:#D5DADD}
.fdp .fdp-bac-boite{position:relative;border:1px solid #B8C1C6;border-radius:8px;overflow:hidden;background:#fff}
.fdp .fdp-bac{width:100%;height:340px;border:0;display:block;background:#fff}
.fdp .fdp-bac-barre{display:none}
.fdp .fdp-bac-voile{position:absolute;inset:0;width:100%;border:0;background:rgba(0,53,102,.06);color:#003566;font:bold 17px Arial,sans-serif;cursor:pointer;display:flex;align-items:flex-end;justify-content:center;padding-bottom:14px}
.fdp .fdp-bac-voile:hover{background:rgba(0,53,102,.12)}
.fdp .fdp-bac-boite.plein{position:fixed;inset:0;z-index:1000;border:0;border-radius:0;display:flex;flex-direction:column}
.fdp .fdp-bac-boite.plein .fdp-bac-barre{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:6px 10px;background:#003566;color:#fff}
.fdp .fdp-bac-boite.plein .fdp-bac{flex:1;height:auto}
.fdp .fdp-bac-boite.plein .fdp-bac-voile{display:none}
.fdp .fdp-bac-fini{border:0;background:#ffd707;color:#003566;font:bold 16px Arial,sans-serif;border-radius:8px;padding:8px 16px;min-height:44px;cursor:pointer}
html.fdp-plein,html.fdp-plein body{overflow:hidden}
.fdp .fdp-note{font-size:13.5px;color:#555;margin:0 0 6px}
.fdp table{border-collapse:collapse;width:100%;margin:6px 0}.fdp th{background:#455A64;color:#fff;text-align:left;padding:7px 8px;font-size:14px}
.fdp td{border:1px solid #B8C1C6;padding:5px 6px;vertical-align:middle}
.fdp .val{display:flex;flex-direction:column;gap:4px}.fdp .val input[hidden]{display:none}
.fdp .glis{display:flex;gap:4px;align-items:stretch}.fdp .glis>*:first-child{flex:1;min-width:0}
.fdp .poignee{flex:0 0 auto;width:38px;border:1px solid #1565C0;background:#E3F2FD;color:#0D47A1;border-radius:5px;font-size:18px;font-weight:bold;cursor:ns-resize;touch-action:none;user-select:none;padding:0}
.fdp tr.cible td{background:#E3F2FD}
.fdp .fdp-add{margin:4px 8px 0 0;border:1px solid #455A64;background:#fff;color:#455A64;border-radius:6px;padding:8px 14px;font:inherit;font-weight:bold;cursor:pointer;min-height:44px}
.fdp .fdp-x{border:0;background:none;color:#B3261E;font:inherit;font-size:13px;cursor:pointer;padding:2px 0}
@media (max-width:760px){
.fdp .fdp-bac{height:280px}
.fdp thead{display:none}.fdp table,.fdp tbody{display:block;width:100%}
.fdp tr{display:grid;grid-template-columns:1fr 1fr;gap:8px 10px;background:#fff;border:1px solid #B8C1C6;border-left:5px solid #455A64;border-radius:8px;margin:10px 0;padding:10px}
.fdp tr.cible{background:#E3F2FD}
.fdp td{display:block;border:0;padding:0;min-width:0}.fdp td.pl{grid-column:1/-1}
.fdp td[data-l]::before{content:attr(data-l);display:block;font-size:12px;color:#555;font-weight:bold;margin-bottom:3px}
.fdp textarea,.fdp input[type=text],.fdp select{font-size:16px;min-height:46px}
.fdp .poignee{width:46px}}
@media print{.fdp .noprint{display:none!important}.fdp textarea,.fdp input,.fdp select{border:0!important;background:none!important}}`;
  let cssPose = false;
  const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };

  function rendre(zone, donnees, opts) {
    opts = opts || {};
    if (!cssPose) { const s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s); cssPose = true; }
    const d = normaliser(donnees), lecture = !!opts.lecture;
    zone.innerHTML = ''; zone.classList.add('fdp');
    const change = () => { if (opts.onChange) opts.onChange(d); };
    const texte = (cle, ph) => { const t = el('textarea'); t.value = d[cle]; t.disabled = lecture; if (ph) t.placeholder = ph; t.oninput = () => { d[cle] = t.value; change(); }; return t; };

    const info = el('div', 'fdp-info');
    [['Apprenti(e)', opts.apprenti], ['Fiche', opts.titre], ['Date', opts.date]].forEach(([l, v]) => { if (v) { const s = el('span'); s.appendChild(el('b', null, l + ' : ')); s.appendChild(document.createTextNode(v)); info.appendChild(s); } });
    zone.appendChild(info);

    zone.appendChild(el('h2', null, 'Remarque visuelle'));
    zone.appendChild(texte('remarque', 'Ce que tu constates en regardant l\'installation (ce qui marche, ce qui ne marche pas, ce que tu vois)…'));

    // schéma : le bac à sable des Schémas électriques, intégré
    zone.appendChild(el('h2', null, 'Schéma du circuit que vous remettez en cause'));
    if (!lecture) zone.appendChild(el('p', 'fdp-note noprint', 'Touche le schéma pour l\'ouvrir en plein écran. Ajoute les appareils avec le menu « Ajouter un appareil… », puis relie les bornes. Le schéma s\'enregistre tout seul.'));
    // aperçu dans la fiche ; on dessine en plein écran (écran du téléphone ou de l'ordinateur)
    const boiteBac = el('div', 'fdp-bac-boite'), barre = el('div', 'fdp-bac-barre noprint');
    barre.appendChild(el('b', null, 'Schéma du circuit'));
    const fini = el('button', 'fdp-bac-fini', '✓ Terminer'); fini.type = 'button'; barre.appendChild(fini);
    const voile = el('button', 'fdp-bac-voile noprint', lecture ? '⛶ Agrandir le schéma' : '⛶ Toucher pour dessiner en plein écran'); voile.type = 'button';
    const fr = document.createElement('iframe'); fr.className = 'fdp-bac'; fr.title = 'Schéma du circuit'; fr.src = 'schemas-electriques.html?bac=1'; fr.setAttribute('allow', 'fullscreen');
    const plein = on => {
      boiteBac.classList.toggle('plein', on); document.documentElement.classList.toggle('fdp-plein', on);
      if (on && boiteBac.requestFullscreen && !document.fullscreenElement) boiteBac.requestFullscreen().catch(() => { /* refusé (iPhone…) : la boîte occupe toute la page */ });
      if (!on && document.fullscreenElement) document.exitFullscreen().catch(() => {});
    };
    voile.onclick = () => plein(true);
    fini.onclick = () => plein(false);
    document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && boiteBac.classList.contains('plein')) plein(false); });
    boiteBac.append(barre, fr, voile);
    fr.onload = () => {
      const w = fr.contentWindow; if (!w || !w.sandboxBoard) return;
      try {
        if (lecture) { w.sandboxBoard.voir(d.schema); return; }
        w.sandboxBoard.charger(d.schema);
        let t = null;
        w.__bacChange = () => { clearTimeout(t); t = setTimeout(() => { const s = w.sandboxBoard.lire(); const avant = JSON.stringify(d.schema); d.schema = s.comps.some(c => c.type !== 'source') || s.wires.length ? s : null; if (JSON.stringify(d.schema) !== avant) change(); }, 500); };
      } catch (e) { /* schéma indisponible : le reste de la fiche fonctionne */ }
    };
    zone.appendChild(boiteBac);
    if (lecture && !d.schema) zone.appendChild(el('p', 'fdp-note', 'Aucun schéma dessiné.'));

    zone.appendChild(el('h2', null, 'Pourquoi vous remettez ce circuit en cause et pas un autre ?'));
    zone.appendChild(texte('pourquoi'));

    // tests sous tension
    zone.appendChild(el('h2', null, 'Tests sous tension'));
    if (!lecture) zone.appendChild(el('p', 'fdp-note noprint', 'La valeur attendue et l\'appareil sont souvent les mêmes : fais glisser la poignée ⇩ vers les lignes du dessous pour les recopier (un simple appui recopie sur la ligne suivante).'));
    const boite = el('div'); zone.appendChild(boite);
    const choix = (obj, cle, liste, autre, unite) => {
      const w = el('div', 'val'), s = document.createElement('select'); s.disabled = lecture;
      [['', '— choisir —']].concat(liste.map(v => [v, v]), autre ? [['__autre', 'Autre…']] : []).forEach(([v, t]) => { const o = el('option', null, t); o.value = v; s.appendChild(o); });
      const v = obj[cle] || '', libre = !!v && !liste.includes(v);
      if (libre && !autre) { const o = el('option', null, v); o.value = v; s.appendChild(o); }
      s.value = libre && autre ? '__autre' : v;
      const inp = document.createElement('input'); inp.type = 'text'; inp.value = libre ? v : ''; inp.disabled = lecture; inp.placeholder = 'valeur exacte' + (unite || ''); inp.hidden = !(libre && autre);
      inp.oninput = () => { obj[cle] = inp.value; change(); };
      s.onchange = () => {
        if (s.value === '__autre') { inp.hidden = false; if (liste.includes(obj[cle])) { obj[cle] = ''; inp.value = ''; } inp.focus(); }
        else { obj[cle] = s.value; inp.hidden = true; inp.value = ''; }
        change();
      };
      w.append(s, inp); return w;
    };
    const champ = (obj, cle, liste) => {
      const i = document.createElement('input'); i.type = 'text'; i.value = obj[cle] || ''; i.disabled = lecture;
      if (liste && liste.length) { const id = 'fdpl' + (++compteur), dl = document.createElement('datalist'); dl.id = id; liste.forEach(v => { const o = document.createElement('option'); o.value = v; dl.appendChild(o); }); i.setAttribute('list', id); i._dl = dl; }
      i.oninput = () => { obj[cle] = i.value; change(); }; return i;
    };
    const avecListe = i => { const w = el('div'); w.appendChild(i); if (i._dl) w.appendChild(i._dl); return w; };

    const dessiner = () => {
      boite.innerHTML = '';
      const T = d.tests, t = el('table'), th = el('thead'), hr = el('tr');
      ['Élément testé', 'Point de test 1', 'Point de test 2', 'Appareil utilisé', 'Valeur attendue', 'Valeur mesurée'].forEach(h => hr.appendChild(el('th', null, h)));
      if (!lecture) hr.appendChild(el('th', 'noprint', ''));
      th.appendChild(hr); t.appendChild(th);
      const tb = el('tbody'); t.appendChild(tb);
      const deja = k => [...new Set(T.map(l => (l[k] || '').trim()).filter(Boolean))];
      // poignée : glisser vers le bas recopie la valeur de cette ligne sur les lignes survolées ; un appui la recopie sur la suivante
      const poignee = (i, cle, contenu) => {
        const w = el('div', 'glis'); w.appendChild(contenu);
        if (lecture) return w;
        const p = el('button', 'poignee noprint', '⇩'); p.type = 'button'; p.title = 'Glisser vers le bas pour recopier sur les lignes suivantes';
        let fin = i, bouge = false;
        const lignes = () => [...tb.querySelectorAll('tr[data-i]')];
        const marquer = () => lignes().forEach(r => r.classList.toggle('cible', +r.dataset.i > i && +r.dataset.i <= fin));
        p.onpointerdown = ev => { ev.preventDefault(); p.setPointerCapture(ev.pointerId); fin = i; bouge = false; };
        p.onpointermove = ev => {
          if (!p.hasPointerCapture(ev.pointerId)) return;
          const sous = document.elementFromPoint(ev.clientX, ev.clientY), tr = sous && sous.closest('tr[data-i]');
          if (tr && tb.contains(tr)) { const j = +tr.dataset.i; if (j !== fin) { fin = Math.max(i, j); bouge = true; marquer(); } }
        };
        p.onpointerup = ev => {
          if (!p.hasPointerCapture(ev.pointerId)) return; p.releasePointerCapture(ev.pointerId);
          const jusque = bouge ? fin : Math.min(i + 1, T.length - 1);
          if (jusque > i) { for (let k = i + 1; k <= jusque; k++) T[k][cle] = T[i][cle]; change(); }
          dessiner();
        };
        p.onpointercancel = () => dessiner();
        w.appendChild(p); return w;
      };
      T.forEach((l, i) => {
        const tr = el('tr'); tr.dataset.i = i;
        const cel = (lab, c, pleine) => { const td = el('td', pleine ? 'pl' : ''); td.dataset.l = lab; td.appendChild(c); tr.appendChild(td); };
        cel('Élément testé', avecListe(champ(l, 'e', deja('e'))), true);
        cel('Point de test 1', avecListe(champ(l, 'p1', POINTS))); cel('Point de test 2', avecListe(champ(l, 'p2', POINTS)));
        cel('Appareil utilisé', poignee(i, 'app', choix(l, 'app', APPAREILS, false)));
        cel('Valeur attendue', poignee(i, 'att', choix(l, 'att', VALEURS, true)));
        cel('Valeur mesurée', choix(l, 'mes', VALEURS, true));
        if (!lecture) { const x = el('button', 'fdp-x noprint', '× retirer'); x.type = 'button'; x.disabled = T.length <= 1; x.onclick = () => { T.splice(i, 1); change(); dessiner(); }; const td = el('td', 'noprint'); td.appendChild(x); tr.appendChild(td); }
        tb.appendChild(tr);
      });
      const w = el('div'); w.appendChild(t); boite.appendChild(w);
      if (!lecture) {
        const plus = el('button', 'fdp-add noprint', '+ Ajouter une ligne'); plus.type = 'button'; plus.disabled = T.length >= MAX;
        plus.title = 'Nouvelle ligne : l\'appareil et la valeur attendue de la dernière ligne sont repris';
        plus.onclick = () => { const p = T[T.length - 1] || {}, n = ligne(); n.app = p.app || ''; n.att = p.att || ''; T.push(n); change(); dessiner(); };
        boite.appendChild(plus);
      }
    };
    dessiner();

    zone.appendChild(el('h2', null, 'Conclusion'));
    zone.appendChild(texte('conclusion', 'La panne trouvée, sa cause et la réparation faite…'));
    return d;
  }

  global.FicheDep = { rendre, resume, normaliser };
})(window);
