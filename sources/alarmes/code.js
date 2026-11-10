// CODE de la page « Alarme incendie » (le contenu pédagogique est dans contenu.js). Inséré dans alarmes-modele.html à la place de /*CODE*/.
const $ = s => document.querySelector(s);
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };
const echap = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const NS = 'http://www.w3.org/2000/svg';
const sv = (tag, attrs, texte) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs || {})) e.setAttribute(k, v); if (texte !== undefined) e.textContent = texte; return e; };
const mem = {
  lire(k, d) { try { const v = JSON.parse(localStorage.getItem('alarmes:' + k)); return v === null ? d : v; } catch (e) { return d; } },
  ecrire(k, v) { try { localStorage.setItem('alarmes:' + k, JSON.stringify(v)); } catch (e) { /* stockage indisponible */ } },
};
const MODES = ['cours', 'choisir', 'questions', 'implanter', 'cabler'];
const etat = { mode: MODES.includes(mem.lire('mode', 'cours')) ? mem.lire('mode', 'cours') : 'cours', eval: false };
const aValider = v => v ? '<span class="valider" title="Proposition à faire valider par le formateur">à valider</span>' : '';

// ---------------------------------------------------------------------------------------------------- suivi, exercices donnés, évaluation
const acces = (() => { try { return JSON.parse(localStorage.getItem('mev:acces')); } catch (e) { return null; } })();
const estApprenant = !!(acces && acces.role === 'apprenant'), estFormateur = !!(acces && acces.role === 'formateur');
const connecte = typeof EspaceFichiers !== 'undefined' && EspaceFichiers.connecte();
const idSuivi = exo => 'alarmes:incendie:' + exo;
let donnes = [];
const enEval = exo => etat.eval || (estApprenant && donnes.some(d => d.exercice_id === idSuivi(exo) && d.mode === 'evaluation'));
async function rendre(exo, score, total, reussi) {
  if (typeof Suivi === 'undefined') return '';
  const r = await Suivi.enregistrer(idSuivi(exo), { mode: enEval(exo) ? 'evaluation' : 'entrainement', score, total, reussi });
  return r.ok ? 'Résultat enregistré pour votre formateur.' : '';
}
const exoDe = id => CONTENU.exos.find(e => e.id === id);
async function chargerDonnes() {
  if (!connecte || !estApprenant) return;
  try { donnes = await EspaceFichiers.api('/rest/v1/exercices_assignes?select=exercice_id,mode,note&exercice_id=like.alarmes:incendie:*&order=cree_le') || []; } catch (e) { donnes = []; }
  const z = $('#donnes'); if (!donnes.length) { z.hidden = true; return; }
  const l = donnes.map(d => ({ d, x: exoDe(d.exercice_id.split(':')[2]) })).filter(o => o.x);
  if (!l.length) { z.hidden = true; return; }
  z.hidden = false;
  z.innerHTML = '<b>Donné par votre formateur :</b> ' + l.map((o, i) => `<button class="btn" data-i="${i}" style="padding:2px 9px;margin:2px">${echap(o.x.titre)}${o.d.mode === 'evaluation' ? ' · 📝 évaluation' : ''}</button>`).join('') +
    (l.some(o => o.d.note) ? '<div class="note">' + l.filter(o => o.d.note).map(o => echap(o.d.note)).join(' · ') + '</div>' : '');
  z.querySelectorAll('button').forEach(b => b.addEventListener('click', () => ouvrirExo(l[b.dataset.i].x)));
  afficher();                                                       // réaffiche avec le mode imposé (évaluation) pris en compte
}
function ouvrirExo(x) { etat.mode = x.mode; if (x.cab) mem.ecrire('scenario', x.cab); afficher(); }
function ouvrirDonner(exo) {
  const x = exoDe(exo), dlg = $('#fen-donner'); $('#dn-quoi').textContent = x.titre; $('#dn-etat').textContent = ''; $('#dn-note').value = '';
  $('#dn-groupe').innerHTML = '<option>Chargement…</option>'; dlg.showModal();
  EspaceFichiers.api('/rest/v1/groupes?select=id,nom&order=nom').then(g => { $('#dn-groupe').innerHTML = g.length ? g.map(y => `<option value="${echap(y.id)}">${echap(y.nom)}</option>`).join('') : '<option value="">(aucun groupe)</option>'; })
    .catch(e => { $('#dn-etat').textContent = e.message; });
  $('#dn-ok').onclick = async () => {
    const g = $('#dn-groupe').value; if (!g) return;
    try {
      await EspaceFichiers.api('/rest/v1/exercices_assignes?on_conflict=groupe_id,exercice_id', { methode: 'POST', entetes: { Prefer: 'resolution=merge-duplicates,return=minimal' },
        corps: [{ groupe_id: g, exercice_id: idSuivi(exo), note: $('#dn-note').value.trim() || null, mode: $('#dn-mode').value }] });
      dlg.close();
    } catch (e) { $('#dn-etat').textContent = /mode|relation|schema cache/.test(e.message) ? 'La base n’est pas à jour (voir supabase/schema.sql).' : e.message; }
  };
}
$('#dn-annuler').addEventListener('click', () => $('#fen-donner').close());
const boutonDonner = exo => { if (!estFormateur || !connecte) return null; const b = el('button', 'btn', '👥 Donner à un groupe…'); b.addEventListener('click', () => ouvrirDonner(exo)); return b; };
const bandeauEval = exo => enEval(exo) ? '<p class="eval-info">📝 <b>Évaluation</b> : pas de solution, seulement le score. Il est enregistré pour votre formateur.</p>' : '';

function afficher() {
  for (const m of MODES) $('#mode-' + m).setAttribute('aria-pressed', etat.mode === m);
  $('#mode-eval').setAttribute('aria-pressed', etat.eval);
  mem.ecrire('mode', etat.mode);
  ({ cours, choisir, questions, implanter, cabler })[etat.mode]();
  $('#principal').scrollTop = 0;
}

// ---------------------------------------------------------------------------------------------------- schémas de principe (cases reliées)
function dessinerSchema(S, avecClic) {
  const s = sv('svg', { viewBox: '0 0 720 350', role: 'img', 'aria-label': 'Schéma de principe' });
  const cases = Object.fromEntries(S.cases.map(c => [c.id, c]));
  for (const [a, b, nom] of S.liens) {
    const A = cases[a], B = cases[b], x1 = A.x + A.w / 2, y1 = A.y + A.h / 2, x2 = B.x + B.w / 2, y2 = B.y + B.h / 2;
    s.appendChild(sv('line', { x1, y1, x2, y2, class: 'lien' }));
    if (nom) { const t = sv('text', { x: (x1 + x2) / 2, y: (y1 + y2) / 2 - 5, 'text-anchor': 'middle', 'font-size': 12, class: 'etiq' }, nom); s.appendChild(t); }
  }
  for (const c of S.cases) {
    const g = sv('g', { class: 'comp' });
    g.appendChild(sv('rect', { x: c.x, y: c.y, width: c.w, height: c.h, rx: 12, class: 'cadre' }));
    g.appendChild(sv('text', { x: c.x + c.w / 2, y: c.y + c.h / 2 + (c.t[1] ? -3 : 5), 'text-anchor': 'middle', 'font-size': 15, 'font-weight': 700 }, c.t[0]));
    if (c.t[1]) g.appendChild(sv('text', { x: c.x + c.w / 2, y: c.y + c.h / 2 + 15, 'text-anchor': 'middle', 'font-size': 13 }, c.t[1]));
    s.appendChild(g);
  }
  return s;
}

// ---------------------------------------------------------------------------------------------------- 1 · Cours
function cours() {
  const K = CONTENU.cours, zone = $('#principal'); zone.innerHTML = '';
  zone.appendChild(el('section', 'carte', `<h2>${echap(K.titre)}</h2><p class="note">${echap(K.diplome)} · formateur : ${echap(K.formateur)} · mis à jour le ${echap(K.maj)}</p>
    <h3>Objectifs pédagogiques</h3><ul>${K.objectifs.map(o => `<li>${echap(o)}</li>`).join('')}</ul>
    <details><summary><b>Compétences professionnelles visées</b></summary>${K.competences.map(([t, l]) => `<h3>${echap(t)}</h3><ul>${l.map(x => `<li>${echap(x)}</li>`).join('')}</ul>`).join('')}</details>`));
  const intro = el('section', 'carte', `<h2>Introduction aux systèmes d’alarme incendie</h2><p>Dans les bâtiments tertiaires (bureaux, commerces, établissements recevant du public), l’alarme incendie sert à :</p><ul>${K.role.map(r => `<li>${echap(r)}</li>`).join('')}</ul><p>${echap(K.ssi)}</p><h3>Composition d’un SSI</h3>`);
  const sc = el('div', 'schema'); sc.appendChild(dessinerSchema(K.composition)); intro.appendChild(sc);
  intro.appendChild(el('p', 'note', 'SDI : Système de Détection Incendie · SMSI : Système de Mise en Sécurité Incendie · CMSI (centralisateur), DAS (dispositif actionné de sécurité), EA (équipement d’alarme), US (unité de signalisation)…'));
  zone.appendChild(intro);
  zone.appendChild(el('section', 'carte', `<h2>Vocabulaire</h2><table class="tab"><tbody>${K.glossaire.map(([a, b]) => `<tr><th>${echap(a)}</th><td>${echap(b)}</td></tr>`).join('')}</tbody></table>
    <h3>Normes de référence</h3><table class="tab"><tbody>${K.normes.map(([a, b]) => `<tr><th>${echap(a)}</th><td>${echap(b)}</td></tr>`).join('')}</tbody></table>`));

  // types d'EA : un onglet par type, avec son schéma de principe
  const T = el('section', 'carte'); zone.appendChild(T);
  T.innerHTML = '<h2>Classification des équipements d’alarme (NF S 61-936)</h2><p class="note">Plus le niveau de risque est élevé, plus la catégorie de SSI est haute et plus l’équipement d’alarme est complet. Cliquez sur un type.</p>';
  const pyr = el('div', 'pyramide'); T.appendChild(pyr);
  const corps = el('div', 'type-corps'); const puces = el('div', 'palette');
  T.append(puces, corps);
  let courant = mem.lire('type', '1');
  const afficherType = id => {
    courant = id; mem.ecrire('type', id); const t = K.types[id];
    for (const b of puces.children) b.setAttribute('aria-pressed', b.dataset.t === id);
    corps.innerHTML = `<h3>${echap(t.nom)} · SSI de catégorie ${t.cat} — ${echap(t.resume)}</h3>${t.texte.map(x => `<p>${echap(x)}</p>`).join('')}<div class="schema"></div><p class="note">Schéma de principe simplifié, redessiné d’après le cours.</p>`;
    corps.querySelector('.schema').appendChild(dessinerSchema(t.schema));
  };
  pyr.innerHTML = `<div class="pyr-ligne"><span>Niveau de risque</span>${K.pyramide.map((p, i) => `<i style="height:${18 + i * 12}px"></i>`).join('')}</div>
    <div class="pyr-ligne"><span>Catégorie de SSI</span>${K.pyramide.map(p => `<b>${p[0]}</b>`).join('')}</div><div class="pyr-ligne"><span>Équipement d’alarme</span>${K.pyramide.map(p => `<b class="ea">${p[1]}</b>`).join('')}</div>`;
  for (const id of Object.keys(K.types)) { const b = el('button', 'pal', `<span>${echap(K.types[id].nom)}</span>`); b.dataset.t = id; b.addEventListener('click', () => afficherType(id)); puces.appendChild(b); }
  afficherType(K.types[courant] ? courant : '1');

  zone.appendChild(el('section', 'carte', `<h2>Critères pour le choix de l’alarme</h2><div style="overflow:auto"><table class="tab"><thead><tr><th>Critère</th><th>Influence sur le choix</th><th>Impact typique</th></tr></thead><tbody>${K.criteres.map(r => `<tr><th>${echap(r[0])}</th><td>${echap(r[1])}</td><td>${echap(r[2])}</td></tr>`).join('')}</tbody></table></div>
    <p class="note">UGA = Unité de Gestion d’Alarme · EA = équipements d’alarme</p>`));
  zone.appendChild(el('section', 'carte', `<h2>Évolutions des normes et de la réglementation</h2>${K.evolutions.map(([t, x]) => `<h3>${echap(t)}</h3><p>${echap(x)}</p>`).join('')}`));
  zone.appendChild(el('section', 'carte', `<h2>Installation d’une alarme incendie dans le tertiaire</h2><h3>Informations de pose</h3>${K.pose.map(([t, l]) => `<p><b>${echap(t)}</b></p><ul>${l.map(x => `<li>${echap(x)}</li>`).join('')}</ul>`).join('')}
    <h3>Étapes générales (NF S 61-932 et NF S 61-970)</h3><ol>${K.etapes.map(e => `<li>${echap(e)}</li>`).join('')}</ol><h3>Maintenance et vérifications</h3><p>${echap(K.maintenance)}</p>`));
  const e = el('section', 'carte', `<h2>Étude d’une installation</h2><p>On vous demande de :</p><ol>${K.etude.map(x => `<li>${echap(x)}</li>`).join('')}</ol><h3>Recherche dans les normes</h3><ul>${K.recherche.map(x => `<li>${echap(x)}</li>`).join('')}</ul>
    <p class="note">Les exercices de ce site (choisir le type, questions, implantation sur plan, câblage) complètent ce travail ; ils se lancent depuis la barre du haut.</p>`);
  zone.appendChild(e);
}

// ---------------------------------------------------------------------------------------------------- 2 · Choisir le type d'alarme
function choisir() {
  const K = CONTENU.cours, X = CONTENU.choix, zone = $('#principal'); zone.innerHTML = ''; const exo = 'choix';
  const carte = el('section', 'carte', `<h2>Choisir le type d’alarme ${aValider(X.v)}</h2><p>Première partie : associez chaque catégorie de SSI à l’équipement d’alarme (EA) correspondant. Deuxième partie : pour chaque situation, choisissez le type d’EA qui convient d’après le tableau des critères.</p>${bandeauEval(exo)}`);
  const don = boutonDonner(exo); if (don) carte.appendChild(don); zone.appendChild(carte);
  const A = el('section', 'carte', '<h3>1 · Catégorie de SSI → équipement d’alarme</h3>'); zone.appendChild(A);
  const types = Object.keys(K.types);
  const optsT = `<option value="">—</option>${types.map(t => `<option value="${t}">EA type ${t}</option>`).join('')}`;
  const cat = [...K.pyramide].reverse();                                     // A, B, C, D, E
  A.appendChild(el('div', 'grille-choix', cat.map(([c, ea]) => `<label>SSI de catégorie <b>${c}</b> <select data-c="${c}">${optsT}</select><span class="verdict" data-v="c${c}"></span></label>`).join('')));
  const B = el('section', 'carte', '<h3>2 · Situations</h3>'); zone.appendChild(B);
  X.situations.forEach((s, i) => B.appendChild(el('div', 'situation', `<p>${echap(s.q)}</p><select data-s="${i}">${optsT}</select><span class="verdict" data-v="s${i}"></span>`)));
  const bas = el('section', 'carte resultat'); zone.appendChild(bas);
  const bV = el('button', 'btn', '✔ Vérifier mes réponses'); bas.appendChild(bV); const msg = el('div'); bas.appendChild(msg);
  bV.addEventListener('click', async () => {
    const ev = enEval(exo); let bons = 0, total = cat.length + X.situations.length;
    zone.querySelectorAll('select[data-c]').forEach(s => { const bon = s.value === K.pyramide.find(p => p[0] === s.dataset.c)[1]; if (bon) bons++; const v = zone.querySelector(`[data-v="c${s.dataset.c}"]`); v.textContent = ev ? '' : bon ? ' ✔' : ' ✖ → EA type ' + K.pyramide.find(p => p[0] === s.dataset.c)[1]; v.className = 'verdict ' + (bon ? 'ok' : 'ko'); });
    zone.querySelectorAll('select[data-s]').forEach(s => { const x = X.situations[s.dataset.s], bon = x.ok.includes(s.value); if (bon) bons++; const v = zone.querySelector(`[data-v="s${s.dataset.s}"]`); v.textContent = ev ? '' : bon ? ' ✔' : ' ✖ ' + x.rep; v.className = 'verdict ' + (bon ? 'ok' : 'ko'); });
    msg.innerHTML = `<p><b>Score : ${bons} / ${total}</b>${bons === total ? ' · 🎉 parfait' : ''}</p>`;
    const suite = await rendre(exo, bons, total, bons === total); if (suite) msg.insertAdjacentHTML('beforeend', `<p class="note">${suite}</p>`);
  });
}

// ---------------------------------------------------------------------------------------------------- 3 · Questions de cours
function questions() {
  const Q = CONTENU.questions, zone = $('#principal'); zone.innerHTML = ''; const exo = 'questions';
  const carte = el('section', 'carte', `<h2>Questions de cours</h2><p>Une seule bonne réponse par question. Les réponses viennent du cours.</p>${bandeauEval(exo)}`);
  const don = boutonDonner(exo); if (don) carte.appendChild(don); zone.appendChild(carte);
  const L = el('section', 'carte'); zone.appendChild(L);
  Q.forEach((q, i) => L.appendChild(el('fieldset', 'qcm', `<legend>${i + 1}. ${echap(q.q)}</legend>${q.o.map((o, j) => `<label><input type="radio" name="q${i}" value="${j}"> ${echap(o)}</label>`).join('')}<div class="expl" data-e="${i}"></div>`)));
  const bas = el('section', 'carte resultat'); zone.appendChild(bas);
  const bV = el('button', 'btn', '✔ Vérifier mes réponses'); bas.appendChild(bV); const msg = el('div'); bas.appendChild(msg);
  bV.addEventListener('click', async () => {
    const ev = enEval(exo); let bons = 0;
    Q.forEach((q, i) => {
      const c = zone.querySelector(`input[name="q${i}"]:checked`), bon = !!c && +c.value === q.r; if (bon) bons++;
      const e = zone.querySelector(`[data-e="${i}"]`); e.textContent = ev ? '' : (bon ? '✔ ' : '✖ ') + q.e; e.className = 'expl ' + (ev ? '' : bon ? 'ok' : 'ko');
    });
    msg.innerHTML = `<p><b>Score : ${bons} / ${Q.length}</b>${bons === Q.length ? ' · 🎉 parfait' : ''}</p>`;
    const suite = await rendre(exo, bons, Q.length, bons === Q.length); if (suite) msg.insertAdjacentHTML('beforeend', `<p class="note">${suite}</p>`);
  });
}

// ---------------------------------------------------------------------------------------------------- 4 · Implanter
function formeAppareil(ap, cx, cy, t) {
  const c = ap.couleur, g = sv('g');
  if (ap.forme === 'carre') g.appendChild(sv('rect', { x: cx - t, y: cy - t, width: 2 * t, height: 2 * t, rx: 3, fill: c, stroke: '#fff', 'stroke-width': 2 }));
  else if (ap.forme === 'carre-petit') g.appendChild(sv('rect', { x: cx - t * .7, y: cy - t * .7, width: 1.4 * t, height: 1.4 * t, rx: 2, fill: c, stroke: '#fff', 'stroke-width': 2 }));
  else if (ap.forme === 'rond') g.appendChild(sv('circle', { cx, cy, r: t, fill: c, stroke: '#fff', 'stroke-width': 2 }));
  else g.appendChild(sv('path', { d: `M${cx} ${cy - t} L${cx + t} ${cy + t * .8} L${cx - t} ${cy + t * .8} Z`, fill: c, stroke: '#fff', 'stroke-width': 2 }));
  return g;
}
function implanter() {
  const I = CONTENU.implantation, B = CONTENU.batiment, zone = $('#principal'); zone.innerHTML = ''; const exo = 'implantation', cle = 'plan';
  let poses = mem.lire(cle, []), choix = I.appareils[0].id;
  const intro = el('section', 'carte', `<h2>Implantation sur plan ${aValider(I.v)}</h2><p>Choisissez un appareil, puis cliquez sur le plan pour le poser (cliquez sur un appareil posé pour le retirer) : déclencheurs manuels, diffuseurs sonores et lumineux, BAES pour l’évacuation. Rappel : DM à 1,30 m ± 0,20 m du sol, près des issues, visibles et accessibles.</p>${bandeauEval(exo)}`);
  const don = boutonDonner(exo); if (don) intro.appendChild(don); zone.appendChild(intro);
  const deux = el('div', 'deux'); zone.appendChild(deux);
  const gauche = el('section', 'carte'); deux.appendChild(gauche);
  const pal = el('div', 'palette'); gauche.appendChild(pal);
  const s = sv('svg', { viewBox: '0 0 740 430', class: 'plan', role: 'img', 'aria-label': 'Plan du bâtiment' }); gauche.appendChild(s);
  const droite = el('section', 'carte resultat'); deux.appendChild(droite);
  const salleDe = (x, y) => (B.salles.find(r => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) || { id: 'exterieur' }).id;
  const compter = () => ({
    nb: (id, salles) => poses.filter(p => p.t === id && (!salles || salles.includes(salleDe(p.x, p.y)))).length,
    pres: (id, pt, r) => poses.filter(p => p.t === id && Math.hypot(p.x - pt.x, p.y - pt.y) <= r).length,
    issues: () => B.issues,
  });
  for (const ap of I.appareils) {
    const b = el('button', 'pal', `<svg viewBox="0 0 30 30" width="26" height="26">${formeAppareil(ap, 15, 15, 10).outerHTML}</svg><span>${echap(ap.nom)}</span>`); b.setAttribute('aria-pressed', ap.id === choix);
    b.addEventListener('click', () => { choix = ap.id; for (const x of pal.children) x.setAttribute('aria-pressed', x === b); }); pal.appendChild(b);
  }
  const dessiner = verif => {
    s.innerHTML = '';
    s.appendChild(sv('text', { x: 370, y: 20, 'text-anchor': 'middle', 'font-size': 14, fill: 'currentColor', opacity: .6 }, 'Extérieur'));
    for (const r of B.salles) {
      let cls = 'salle'; if (verif) cls += verif.salles[r.id] === false ? ' manque' : verif.salles[r.id] === true ? ' ok' : '';
      s.appendChild(sv('rect', { x: r.x, y: r.y, width: r.w, height: r.h, class: cls })); s.appendChild(sv('text', { x: r.x + 10, y: r.y + 22, class: 'nom' }, r.nom));
    }
    for (const [x, y, o] of B.portes) s.appendChild(o === 'v' ? sv('line', { x1: x, y1: y - 22, x2: x, y2: y + 22, class: 'ouv' }) : sv('line', { x1: x - 22, y1: y, x2: x + 22, y2: y, class: 'ouv' }));
    for (const [x, y, o] of B.fenetres) s.appendChild(sv('line', { x1: x - 24, y1: y, x2: x + 24, y2: y, class: 'fen' }));
    for (const i of B.issues) { s.appendChild(sv('circle', { cx: i.x, cy: i.y, r: 5, fill: '#2E8B57' })); }
    s.appendChild(sv('text', { x: 40, y: 410, 'font-size': 13, fill: 'currentColor', opacity: .7 }, '◀ porte d’entrée'));
    s.appendChild(sv('text', { x: 700, y: 410, 'text-anchor': 'end', 'font-size': 13, fill: 'currentColor', opacity: .7 }, 'issue de secours ▶'));
    poses.forEach((p, i) => {
      const ap = I.appareils.find(a => a.id === p.t), g = sv('g', { class: 'poste' }); g.appendChild(formeAppareil(ap, p.x, p.y, 11));
      const tt = sv('title'); tt.textContent = ap.nom + ' (cliquer pour retirer)'; g.appendChild(tt);
      g.addEventListener('click', e => { e.stopPropagation(); poses.splice(i, 1); mem.ecrire(cle, poses); dessiner(null); majResultat(null); }); s.appendChild(g);
    });
  };
  s.addEventListener('click', e => {
    const r = s.getBoundingClientRect(), x = (e.clientX - r.left) * 740 / r.width, y = (e.clientY - r.top) * 430 / r.height;
    poses.push({ t: choix, x: Math.round(x), y: Math.round(y) }); mem.ecrire(cle, poses); dessiner(null); majResultat(null);
  });
  const majResultat = (verif, extra) => {
    droite.innerHTML = `<h2>Vérification</h2><button class="btn" id="verifier">✔ Vérifier mon implantation</button> <button class="btn" id="vider">🗑 Tout effacer</button><p class="note">${poses.length} appareil(s) posé(s).</p><div id="res"></div>`;
    if (verif) {
      const z = $('#res');
      if (verif.ev) z.innerHTML = `<p><b>Score : ${verif.nbOk} / ${verif.liste.length}</b>${verif.ok ? ' · 🎉 implantation correcte' : ''}</p>`;
      else { z.innerHTML = '<ul class="reset">' + verif.liste.map(r => `<li><span class="${r.ok ? 'ok' : 'ko'}">${r.ok ? '✔' : '✖'}</span> ${echap(r.txt)}</li>`).join('') + '</ul>' + (verif.ok ? '<p class="ok">🎉 Toutes les règles sont respectées.</p>' : '<p class="note">Les locaux en rouge ont encore un appareil à poser.</p>'); }
      if (extra) z.insertAdjacentHTML('beforeend', `<p class="note">${extra}</p>`);
    }
    $('#verifier').addEventListener('click', verifier);
    $('#vider').addEventListener('click', () => { poses = []; mem.ecrire(cle, poses); dessiner(null); majResultat(null); });
  };
  const verifier = async () => {
    const p = compter(), liste = I.regles.map(r => ({ txt: r.txt, ok: !!r.test(p) })), ev = enEval(exo), salles = {};
    for (const r of I.regles) if (r.salles) for (const sa of B.salles) { const ap = r.salles(sa.id); if (ap) salles[sa.id] = (salles[sa.id] !== false) && p.nb(ap, [sa.id]) >= 1; }
    const nbOk = liste.filter(r => r.ok).length, v = { liste, ok: nbOk === liste.length, salles, nbOk, ev };
    dessiner(ev ? null : v); majResultat(v);
    const suite = await rendre(exo, nbOk, liste.length, v.ok); if (suite) majResultat(v, suite);
  };
  dessiner(null); majResultat(null);
}

// ---------------------------------------------------------------------------------------------------- 5 · Câbler
function cabler() {
  const zone = $('#principal'); zone.innerHTML = '';
  let sc = CONTENU.cablages.find(c => c.id === mem.lire('scenario', '')) || CONTENU.cablages[0];
  const idEx = () => 'cablage-' + sc.id;
  const entete = el('section', 'carte'); zone.appendChild(entete);
  const sel = el('select'); for (const c of CONTENU.cablages) sel.appendChild(new Option(c.titre, c.id)); sel.value = sc.id;
  entete.appendChild(el('h2', '', 'Câbler un équipement d’alarme'));
  entete.appendChild(el('label', '', 'Schéma à câbler : ')); entete.lastChild.appendChild(sel);
  const consigne = el('p', '', ''), evInfo = el('div'); entete.append(consigne, evInfo);
  entete.appendChild(el('p', 'note', 'Cliquez sur une borne, puis sur la borne à relier : le fil se trace. Cliquez sur un fil pour le supprimer. Les repères des bornes sont génériques : ils représentent les raccordements des schémas de principe du cours.'));
  const barre = el('div'); entete.appendChild(barre);
  const bV = el('button', 'btn', '✔ Vérifier le câblage'), bE = el('button', 'btn', '🗑 Effacer les fils'), bS = el('button', 'btn', '👁 Voir la solution'); bS.setAttribute('aria-pressed', 'false');
  barre.append(bV, ' ', bE, ' ', bS);
  const don = estFormateur && connecte ? el('button', 'btn', '👥 Donner à un groupe…') : null; if (don) { don.addEventListener('click', () => ouvrirDonner(idEx())); barre.append(' ', don); }
  const carte = el('section', 'carte cabl'); zone.appendChild(carte);
  const dessin = el('div'), msg = el('div', 'resultat'); carte.append(dessin, msg);
  let fils = [], choix = null, solution = false;
  const COUL = ['#D0342C', '#2F5DA8', '#1E7D3A', '#8A5CC4', '#C4561F', '#0E9AA7', '#B5651D', '#5B6B7A'];
  const egal = (a, z, p, q) => (a === p && z === q) || (a === q && z === p);
  function charger(c) {
    sc = c; mem.ecrire('scenario', c.id); consigne.innerHTML = `${echap(c.consigne)} ${aValider(c.v)}`; evInfo.innerHTML = bandeauEval(idEx());
    bS.style.display = enEval(idEx()) ? 'none' : ''; solution = false; bS.setAttribute('aria-pressed', 'false');
    fils = mem.lire('fils:' + c.id, []); choix = null; msg.innerHTML = ''; dessiner();
  }
  const trouver = ref => { const [b, ...r] = ref.split('.'), id = r.join('.'), bo = sc.boites.find(x => x.id === b); return [b, bo.bornes.find(n => n[0] === id)]; };
  const position = (b, born) => { const bo = sc.boites.find(x => x.id === b), cote = bo.bornes.filter(n => n[2] === born[2]); return [bo.x + (born[2] === 'l' ? 0 : bo.w), bo.y + 46 + cote.indexOf(born) * 30]; };
  const hauteurBoite = b => 46 + Math.max(b.bornes.filter(n => n[2] === 'l').length, b.bornes.filter(n => n[2] === 'r').length) * 30 - 6;
  function dessiner() {
    const s = sv('svg', { viewBox: `0 0 700 ${Math.max(...sc.boites.map(b => b.y + hauteurBoite(b))) + 14}`, role: 'img', 'aria-label': 'Schéma de câblage' });
    for (const b of sc.boites) { s.appendChild(sv('rect', { x: b.x, y: b.y, width: b.w, height: hauteurBoite(b), rx: 10, class: 'boite' + (b.centrale ? ' centrale' : '') })); s.appendChild(sv('text', { x: b.x + b.w / 2, y: b.y + 24, 'text-anchor': 'middle', class: 'nomb' }, b.nom)); }
    const fg = sv('g'); s.appendChild(fg);
    const trace = (a, z, cls, couleur) => {
      const [ba, na] = trouver(a), [bz, nz] = trouver(z), [x1, y1] = position(ba, na), [x2, y2] = position(bz, nz), dx = Math.max(40, Math.abs(x2 - x1) / 2), sa = na[2] === 'r' ? 1 : -1, sz = nz[2] === 'r' ? 1 : -1;
      return sv('path', { d: `M${x1} ${y1} C${x1 + sa * dx} ${y1} ${x2 + sz * dx} ${y2} ${x2} ${y2}`, class: cls, stroke: couleur || 'currentColor' });
    };
    if (solution) for (const [a, z] of sc.attendus) fg.appendChild(trace(a, z, 'sol'));
    fils.forEach(([a, z], i) => {
      const bon = sc.attendus.some(([p, q]) => egal(a, z, p, q)), p = trace(a, z, 'fil' + (bon ? '' : ' faux'), COUL[i % COUL.length]);
      const t = sv('title'); t.textContent = 'Cliquer pour supprimer'; p.appendChild(t); p.addEventListener('click', () => { fils.splice(i, 1); sauver(); dessiner(); }); fg.appendChild(p);
    });
    for (const b of sc.boites) for (const n of b.bornes) {
      const ref = b.id + '.' + n[0], [x, y] = position(b.id, n), c = sv('circle', { cx: x, cy: y, r: 9, class: 'borne' + (choix === ref ? ' sel' : ''), 'data-ref': ref });
      c.addEventListener('click', () => {
        if (!choix) { choix = ref; dessiner(); return; }
        if (choix === ref) { choix = null; dessiner(); return; }
        if (!fils.some(([a, z]) => egal(a, z, choix, ref))) fils.push([choix, ref]);
        choix = null; sauver(); dessiner();
      });
      s.appendChild(c); s.appendChild(sv('text', { x: x + (n[2] === 'l' ? 16 : -16), y: y + 4, 'text-anchor': n[2] === 'l' ? 'start' : 'end', class: 'born' }, n[1]));
    }
    dessin.innerHTML = ''; dessin.appendChild(s);
  }
  const sauver = () => mem.ecrire('fils:' + sc.id, fils);
  const nom = ref => { const [b, n] = trouver(ref); return sc.boites.find(x => x.id === b).nom + ' · ' + n[1]; };
  bV.addEventListener('click', async () => {
    const ev = enEval(idEx()), manque = sc.attendus.filter(([p, q]) => !fils.some(([a, z]) => egal(a, z, p, q))), faux = fils.filter(([a, z]) => !sc.attendus.some(([p, q]) => egal(a, z, p, q)));
    const bons = sc.attendus.length - manque.length, total = sc.attendus.length, juste = !manque.length && !faux.length, score = Math.max(0, bons - faux.length);   // chaque fil en trop retire un point
    let h;
    if (ev) h = `<p><b>Score : ${score} / ${total}</b>${juste ? ' · 🎉 câblage correct' : ''}</p>`;
    else {
      h = `<p><b>${bons} / ${total}</b> liaison(s) correcte(s).</p><ul class="liste-m">`;
      for (const [a, z] of faux) h += `<li class="ko">✖ Fil en trop : ${echap(nom(a))} → ${echap(nom(z))}</li>`;
      for (const [a, z] of manque) h += `<li class="ko">✖ Liaison manquante : ${echap(nom(a))} ↔ ${echap(nom(z))}</li>`;
      h += '</ul>';
      const bonnes = sc.attendus.filter(x => !manque.includes(x));
      if (bonnes.length) h += '<p class="note"><b>Câbles prévus pour les liaisons réussies :</b></p><ul class="liste-m">' + bonnes.map(([a, z, c]) => `<li class="ok">${echap(nom(a))} ↔ ${echap(nom(z))} : ${echap(c || '')}</li>`).join('') + '</ul>';
      if (juste) h = '<p class="ok"><b>🎉 Câblage correct.</b></p><ul class="liste-m">' + sc.attendus.map(([a, z, c]) => `<li class="ok">${echap(nom(a))} ↔ ${echap(nom(z))} : ${echap(c || '')}</li>`).join('') + '</ul>';
    }
    msg.innerHTML = h;
    const suite = await rendre(idEx().replace(/^/, ''), score, total, juste); if (suite) msg.insertAdjacentHTML('beforeend', `<p class="note">${suite}</p>`);
  });
  bE.addEventListener('click', () => { fils = []; sauver(); choix = null; msg.innerHTML = ''; dessiner(); });
  bS.addEventListener('click', () => { solution = !solution; bS.setAttribute('aria-pressed', solution); dessiner(); });
  sel.addEventListener('change', () => charger(CONTENU.cablages.find(c => c.id === sel.value)));
  charger(sc);
}

// ---------------------------------------------------------------------------------------------------- démarrage
$('#mode-eval').addEventListener('click', () => {
  if (!etat.eval && !confirm('Passer en mode évaluation ?\n\nPas de solution ni de détail des erreurs : seul le score est donné, et il est enregistré pour votre formateur.')) return;
  etat.eval = !etat.eval; afficher();
});
for (const m of MODES) $('#mode-' + m).addEventListener('click', () => { etat.mode = m; afficher(); });
afficher();
chargerDonnes();
