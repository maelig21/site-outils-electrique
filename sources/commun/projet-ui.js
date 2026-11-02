/* =====================================================================
   Interface « box du projet » commune aux maquettes LOGO! et Zelio
   ---------------------------------------------------------------------
   - éditeur de la fiche de câblage (fenêtre) : une ligne par borne utilisée ;
   - ouverture d'une fiche (.json) ou d'un schéma SchemaPlic (.sch, via LecteurSchemaplic) ;
   - proposition de fiche d'après les noms du programme ;
   - enregistrement de la fiche (.json) ;
   - panneau des entrées / sorties de la box du projet ;
   - reprise d'une fiche envoyée par l'éditeur de schémas du site (clé localStorage TRANSFERT).
   Dépend de BoxProjet (box-projet.js) et LecteurSchemaplic (lecteur-sch.js).
   ===================================================================== */
(function (global) {
  'use strict';
  const TRANSFERT = 'fiche-cablage:transfert';
  const $c = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };
  const echap = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const sansAccent = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const lireStock = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } };
  const ecrireStock = (k, v) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* stockage indisponible */ } };

  const CSS = `
  dialog.pj { max-width: 980px; width: calc(100% - 24px); border: 0; border-radius: 16px; padding: 20px 22px; background: var(--surface); color: var(--text); box-shadow: 0 20px 60px rgba(0,0,0,.35); }
  dialog.pj::backdrop { background: rgba(20, 26, 28, .55); }
  .pj h2 { margin: 0 0 4px; font-size: 23px; }
  .pj .pj-aide { color: var(--text-2); font-size: 14px; margin: 0 0 12px; line-height: 1.45; }
  .pj .pj-outils { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 12px; align-items: center; }
  .pj .pj-outils input[type=text] { flex: 1; min-width: 200px; border: 1px solid var(--line); background: var(--surface-2); border-radius: 8px; padding: 7px 9px; font-weight: 600; }
  .pj table { width: 100%; border-collapse: collapse; font-size: 14px; }
  .pj th { text-align: left; font-size: 12.5px; color: var(--text-2); font-weight: 700; padding: 4px 4px; border-bottom: 1px solid var(--line); }
  .pj td { padding: 3px 4px; border-bottom: 1px solid var(--line); vertical-align: middle; }
  .pj td select, .pj td input[type=text] { width: 100%; border: 1px solid var(--line); background: var(--surface-2); border-radius: 7px; padding: 5px 6px; font-size: 13.5px; min-width: 0; }
  .pj td.b select { font-weight: 700; }
  .pj .pj-sep td { background: var(--surface-2); font: 700 14px "Barlow Semi Condensed", Barlow, sans-serif; padding: 6px; }
  .pj .pj-suppr { border: 0; background: none; cursor: pointer; color: var(--text-2); font-size: 16px; }
  .pj .pj-defile { max-height: min(56vh, 520px); overflow: auto; border: 1px solid var(--line); border-radius: 10px; }
  .pj .pj-msg { margin-top: 10px; font-size: 14px; line-height: 1.45; }
  .pj .pj-msg div { border-radius: 10px; padding: 8px 11px; margin-top: 6px; }
  .pj .pj-msg .av { background: var(--warn-bg); color: var(--warn); }
  .pj .pj-msg .ok { background: var(--ok-bg); color: var(--ok); }
  .pj .pj-actions { display: flex; gap: 8px; justify-content: flex-end; margin-top: 14px; flex-wrap: wrap; }
  .pj .btn.pj-principal { background: var(--primary); border-color: var(--primary); color: var(--on-primary); }
  .pj-curseur { display: flex; align-items: center; gap: 6px; }
  .pj-curseur input { width: 90px; accent-color: var(--primary); }
  `;

  // proposition d'appareil d'après le nom donné dans le programme (ou le repère)
  function deviner(rep, nom) {
    const s = sansAccent(nom);
    if (rep[0] === 'I') {
      if (/urgence|\bau\b|atu/.test(s)) return { type: 'au' };
      if (/thermique|\bf2\b|surcharge/.test(s)) return { type: 'thermique' };
      if (/arret|stop/.test(s)) return { type: 'bpNF' };
      if (/portail.*ouvert|ouvert.*portail/.test(s)) return { type: 'portailOuvert' };
      if (/portail.*ferme|ferme.*portail/.test(s)) return { type: 'portailFerme' };
      if (/volet.*haut|haut.*volet/.test(s)) return { type: 'voletHaut' };
      if (/volet.*bas|bas.*volet/.test(s)) return { type: 'voletBas' };
      if (/cellule|barrage/.test(s)) return { type: 'cellule' };
      if (/fin de course|fdc|\bsq\d|position|capteur/.test(s)) return { type: 'fdc' };
      if (/detect|presence|mouvement|\bb\d/.test(s)) return { type: 'detecteur' };
      if (/crepus|nuit|jour/.test(s)) return { type: 'crepuscule' };
      if (/thermostat|froid|chaud/.test(s)) return { type: 'thermostat' };
      if (/sonde|temperature|0-10|lumino/.test(s)) return { type: 'sonde' };
      if (/selecteur|inter\b|interrupteur|auto|manu/.test(s)) return { type: 'selecteur' };
      return { type: 'bp' };
    }
    if (/voyant|\bh\d/.test(s)) return { type: /rouge|defaut|alarme/.test(s) ? 'voyantR' : /orange/.test(s) ? 'voyantO' : /blanc/.test(s) ? 'voyantB' : 'voyantV' };
    if (/portail/.test(s)) return { type: /ferm/.test(s) ? 'portailFermer' : 'portailOuvrir' };
    if (/volet|store/.test(s)) return { type: /desc|bas/.test(s) ? 'voletDescendre' : 'voletMonter' };
    if (/arriere|gauche|\bar\b/.test(s)) return { type: 'moteurArriere' };
    if (/avant|droite|\bav\b/.test(s)) return { type: 'moteurAvant' };
    if (/moteur|\bkm\d|pompe|convoyeur|tapis/.test(s)) return { type: 'moteur' };
    if (/feu|gyro|clignot/.test(s)) return { type: 'feu' };
    if (/sirene|alarme|sonnerie|klaxon/.test(s)) return { type: 'sirene' };
    if (/vmc|ventil|extracteur/.test(s)) return { type: 'ventil' };
    if (/chauff|radiateur|resistance/.test(s)) return { type: 'chauffage' };
    if (/vanne|arros|eau/.test(s)) return { type: 'vanne' };
    return { type: 'lampe' };
  }

  function creer(options) {
    const modele = options.modele;
    const BP = global.BoxProjet;
    const cleFiche = 'fiche-cablage:' + modele;
    const surAppliquer = options.onAppliquer || (() => {});
    if (!document.getElementById('pj-css')) { const st = $c('style'); st.id = 'pj-css'; st.textContent = CSS; document.head.appendChild(st); }

    let fiche = BP.normaliser(lireStock(cleFiche, null) || { automate: modele, es: [] });
    fiche.automate = modele;

    // ---------------------------------------------------------------- fenêtre d'édition
    const dlg = $c('dialog', 'pj');
    dlg.innerHTML = `
      <h2>Fiche de câblage du projet</h2>
      <p class="pj-aide">Une ligne par borne utilisée : l'appareil raccordé, son repère sur le schéma (S1, SQ1, KM1, H1…) et son nom.
      La box 3D est construite d'après cette fiche. Vous pouvez aussi ouvrir un schéma SchemaPlic (.sch) : la fiche est alors proposée automatiquement, à vérifier.</p>
      <div class="pj-outils">
        <input type="text" class="pj-titre" placeholder="Titre du projet (ex. Portail de l'atelier)" aria-label="Titre du projet">
        <button class="btn pj-ouvrir" title="Ouvrir une fiche (.json) ou un schéma SchemaPlic (.sch)">📂 Ouvrir</button>
        <button class="btn pj-proposer" title="Proposer une fiche d'après les entrées / sorties et les noms du programme chargé">✨ D'après le programme</button>
        <button class="btn pj-enregistrer" title="Enregistrer la fiche dans un fichier .json (à donner aux apprentis)">💾 Enregistrer</button>
        <button class="btn pj-vider" title="Effacer toutes les lignes">🗑 Vider</button>
        <input type="file" class="pj-choix" accept=".json,.sch" hidden>
      </div>
      <div class="pj-defile"><table><thead><tr><th style="width:82px">Borne</th><th>Appareil raccordé</th><th style="width:90px">Repère</th><th>Nom</th><th style="width:74px">Moteur</th><th style="width:44px" title="Contact câblé à ouverture">NF</th><th style="width:30px"></th></tr></thead><tbody></tbody></table></div>
      <div class="pj-outils" style="margin-top:8px"><button class="btn pj-plus-e">+ Entrée</button><button class="btn pj-plus-s">+ Sortie</button></div>
      <div class="pj-msg"></div>
      <div class="pj-actions"><button class="btn pj-fermer">Annuler</button><button class="btn pj-principal pj-appliquer">Construire la box</button></div>`;
    document.body.appendChild(dlg);
    const q = s => dlg.querySelector(s);
    let brouillon = null;                 // copie modifiée dans la fenêtre
    let rapport = [];

    const optsBornes = (rep) => {
      const b = BP.BORNES[modele], liste = rep[0] === 'I' ? b.entrees : b.sorties;
      return liste.map(r => `<option${r === rep ? ' selected' : ''}>${r}</option>`).join('');
    };
    const optsTypes = (rep, type) => Object.entries(rep[0] === 'I' ? BP.ENTREES : BP.SORTIES).map(([k, v]) => `<option value="${k}"${k === type ? ' selected' : ''}>${echap(v.nom)}</option>`).join('');
    const aMoteur = l => (l.rep[0] === 'I' ? BP.ENTREES : BP.SORTIES)[l.type].moteur;
    const sansNF = l => l.rep[0] === 'Q' || ['bpNF', 'au', 'thermique', 'sonde', 'portailOuvert', 'portailFerme', 'voletHaut', 'voletBas'].includes(l.type);
    function dessiner() {
      const tb = q('tbody'); tb.innerHTML = '';
      const trier = (a, b) => { const L = BP.BORNES[modele]; const ia = [...L.entrees, ...L.sorties].indexOf(a.rep), ib = [...L.entrees, ...L.sorties].indexOf(b.rep); return ia - ib; };
      brouillon.es.sort(trier);
      for (const [titre, filtre] of [['Entrées', l => l.rep[0] === 'I'], ['Sorties', l => l.rep[0] === 'Q']]) {
        const lignes = brouillon.es.filter(filtre);
        tb.appendChild($c('tr', 'pj-sep', `<td colspan="7">${titre} (${lignes.length})</td>`));
        for (const l of lignes) {
          const tr = $c('tr');
          tr.innerHTML = `<td class="b"><select aria-label="Borne">${optsBornes(l.rep)}</select></td>
            <td><select aria-label="Appareil">${optsTypes(l.rep, l.type)}</select></td>
            <td><input type="text" value="${echap(l.app)}" placeholder="S1" aria-label="Repère"></td>
            <td><input type="text" value="${echap(l.nom)}" placeholder="Nom" aria-label="Nom"></td>
            <td>${aMoteur(l) ? `<select aria-label="Numéro du moteur">${[1, 2, 3, 4].map(n => `<option value="${n}"${n === l.moteur ? ' selected' : ''}>M${n}</option>`).join('')}</select>` : ''}</td>
            <td style="text-align:center">${sansNF(l) ? '' : `<input type="checkbox"${l.nf ? ' checked' : ''} aria-label="Contact à ouverture">`}</td>
            <td><button class="pj-suppr" title="Supprimer la ligne" aria-label="Supprimer">✕</button></td>`;
          const [sB, sT] = tr.querySelectorAll('select');
          const [iA, iN] = tr.querySelectorAll('input[type=text]');
          sB.addEventListener('change', () => { l.rep = sB.value; controler(); });
          sT.addEventListener('change', () => { l.type = sT.value; if (sansNF(l)) l.nf = false; dessiner(); });
          iA.addEventListener('input', () => { l.app = iA.value; });
          iN.addEventListener('input', () => { l.nom = iN.value; });
          const sM = tr.querySelector('select[aria-label="Numéro du moteur"]'); if (sM) sM.addEventListener('change', () => { l.moteur = +sM.value; controler(); });
          const cN = tr.querySelector('input[type=checkbox]'); if (cN) cN.addEventListener('change', () => { l.nf = cN.checked; });
          tr.querySelector('.pj-suppr').addEventListener('click', () => { brouillon.es.splice(brouillon.es.indexOf(l), 1); dessiner(); });
          tb.appendChild(tr);
        }
      }
      controler();
    }
    function controler() {
      const m = q('.pj-msg'); m.innerHTML = '';
      for (const r of rapport) m.appendChild($c('div', 'av', echap(r)));
      const av = BP.verifier(BP.normaliser(brouillon));
      for (const a of av) m.appendChild($c('div', 'av', '⚠ ' + echap(a)));
      if (!brouillon.es.length) m.appendChild($c('div', 'av', 'La fiche est vide : ajoutez des lignes, ouvrez un schéma SchemaPlic ou proposez une fiche d\'après le programme.'));
    }
    const libre = (lettre) => { const L = BP.BORNES[modele][lettre === 'I' ? 'entrees' : 'sorties']; return L.find(r => !brouillon.es.some(l => l.rep === r)) || L[0]; };
    q('.pj-plus-e').addEventListener('click', () => { brouillon.es.push({ rep: libre('I'), type: 'bp', app: '', nom: '', nf: false, moteur: 1 }); dessiner(); q('.pj-defile').scrollTop = 1e6; });
    q('.pj-plus-s').addEventListener('click', () => { brouillon.es.push({ rep: libre('Q'), type: 'lampe', app: '', nom: '', nf: false, moteur: 1 }); dessiner(); q('.pj-defile').scrollTop = 1e6; });
    q('.pj-vider').addEventListener('click', () => { if (!brouillon.es.length || confirm('Effacer toutes les lignes de la fiche ?')) { brouillon.es = []; rapport = []; dessiner(); } });
    q('.pj-titre').addEventListener('input', e => { brouillon.titre = e.target.value; });
    q('.pj-fermer').addEventListener('click', () => dlg.close());
    q('.pj-appliquer').addEventListener('click', () => { definir(brouillon); dlg.close(); });
    q('.pj-enregistrer').addEventListener('click', () => {
      const f = BP.normaliser(brouillon); f.automate = modele;
      const blob = new Blob([JSON.stringify(f, null, 2)], { type: 'application/json' });
      const nom = (f.titre || 'fiche-cablage').replace(/[\\/:*?"<>|]+/g, '-') + '.fiche.json';
      if (window.enregistrerFichier) { window.enregistrerFichier(blob, nom, 'mev-fiche'); return; }
      const a = $c('a'); a.href = URL.createObjectURL(blob); a.download = nom;
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    });
    q('.pj-proposer').addEventListener('click', () => {
      const p = options.reperesProgramme ? options.reperesProgramme() : null;
      if (!p || (!p.entrees.length && !p.sorties.length)) { rapport = ['Chargez d\'abord un programme : la fiche est proposée d\'après ses entrées, ses sorties et leurs noms.']; controler(); return; }
      const garder = new Map(brouillon.es.map(l => [l.rep, l]));
      for (const { rep, nom } of [...p.entrees, ...p.sorties]) if (!garder.has(rep)) garder.set(rep, Object.assign({ rep, app: '', nom: nom || '', nf: false, moteur: 1 }, deviner(rep, nom || '')));
      brouillon.es = [...garder.values()];
      rapport = ['Fiche proposée d\'après le programme : vérifiez chaque appareil (les noms donnés dans le programme ont servi d\'indice).'];
      dessiner();
    });
    q('.pj-ouvrir').addEventListener('click', () => q('.pj-choix').click());
    q('.pj-choix').addEventListener('change', async e => {
      const f = e.target.files[0]; e.target.value = ''; if (!f) return;
      try { const r = await lireFichier(f); brouillon = r.fiche; rapport = r.rapport; q('.pj-titre').value = brouillon.titre; dessiner(); }
      catch (err) { rapport = ['Impossible d\'ouvrir ce fichier : ' + err.message + '.']; controler(); }
    });

    async function lireFichier(f) {
      const txt = await f.text();
      if (/\.sch$/i.test(f.name) || /<Cls_Schema/.test(txt.slice(0, 600))) {
        const r = global.LecteurSchemaplic.versFiche(txt, f.name);
        const avert = [...r.rapport];
        if (r.fiche.automate !== modele && r.fiche.automate !== 'module') avert.unshift('Ce schéma utilise un automate ' + (r.fiche.automate === 'logo' ? 'LOGO!' : 'Zelio') + ' : vérifiez les numéros des bornes.');
        r.fiche.automate = modele;
        return { fiche: BP.normaliser(r.fiche), rapport: ['Schéma SchemaPlic lu : fiche proposée, à vérifier.', ...avert] };
      }
      const j = JSON.parse(txt);
      if (!j || j.format !== 'fiche-cablage') throw new Error('ce n\'est pas une fiche de câblage');
      const fi = BP.normaliser(j); const msg = [];
      if (j.automate && j.automate !== modele) msg.push('Fiche prévue pour ' + (j.automate === 'logo' ? 'LOGO!' : 'Zelio') + ' : vérifiez les numéros des bornes.');
      fi.automate = modele;
      return { fiche: fi, rapport: msg };
    }
    function ouvrirEditeur() {
      brouillon = JSON.parse(JSON.stringify(fiche)); rapport = [];
      q('.pj-titre').value = brouillon.titre;
      dessiner(); dlg.showModal();
    }
    function definir(f) {
      fiche = BP.normaliser(f); fiche.automate = modele;
      ecrireStock(cleFiche, fiche);
      surAppliquer(fiche);
    }
    // fiche envoyée par l'éditeur de schémas du site
    function verifierTransfert() {
      const t = lireStock(TRANSFERT, null);
      if (!t || !t.fiche || Date.now() - (t.t || 0) > 10 * 60 * 1000 || (t.pour && t.pour !== modele)) return false;
      ecrireStock(TRANSFERT, null);
      definir(t.fiche);
      return true;
    }

    // ---------------------------------------------------------------- panneau des entrées / sorties de la box du projet
    function construirePanneau(box, ti, ts) {
      ti.innerHTML = ''; ts.innerHTML = '';
      const lignesE = box.lignesEntrees(), lignesS = box.lignesSorties();
      if (!lignesE.length) ti.innerHTML = '<tr><td class="n">Aucune entrée dans la fiche.</td></tr>';
      for (const l of lignesE) {
        const def = BP.ENTREES[l.type];
        const tr = $c('tr');
        tr.innerHTML = `<td class="r"><span style="display:flex;align-items:center;gap:6px"><span class="led" data-ledpj="${l.rep}"></span>${l.rep}</span></td><td class="a">${echap(l.app)}</td><td class="n">${echap(l.nom || def.nom)}${l.nf ? ' <small>(NF)</small>' : ''}</td><td></td>`;
        const td = tr.lastChild;
        if (def.commande === 'auto') td.innerHTML = '<span class="auto">automatique</span>';
        else if (def.commande === 'appui') {
          const b = $c('button', '', 'Appuyer');
          const fin = () => { b.classList.remove('on'); box.appui(l.rep, false); };
          b.addEventListener('pointerdown', ev => { b.setPointerCapture(ev.pointerId); b.classList.add('on'); box.appui(l.rep, true); });
          b.addEventListener('pointerup', fin); b.addEventListener('pointercancel', fin);
          b.addEventListener('keydown', ev => { if ((ev.key === ' ' || ev.key === 'Enter') && !ev.repeat) { ev.preventDefault(); b.classList.add('on'); box.appui(l.rep, true); } });
          b.addEventListener('keyup', ev => { if (ev.key === ' ' || ev.key === 'Enter') fin(); });
          td.appendChild(b);
        } else if (def.commande === 'curseur') {
          const c = $c('label', 'pj-curseur', `<input type="range" min="0" max="10" step="0.1" value="0" aria-label="Tension sur ${l.rep}"><output>0 V</output>`);
          const inp = c.querySelector('input'), out = c.querySelector('output');
          inp.addEventListener('input', () => { box.regler(l.rep, +inp.value); out.textContent = (+inp.value).toFixed(1).replace('.', ',') + ' V'; });
          c.dataset.curseur = l.rep;
          td.appendChild(c);
        } else {
          const b = $c('button', '', (def.etats || ['Basculer'])[0]); b.dataset.pj = l.rep; b.dataset.alarme = def.alarme ? 1 : '';
          b.addEventListener('click', () => box.clic(l.rep));
          td.appendChild(b);
        }
        ti.appendChild(tr);
      }
      if (!lignesS.length) ts.innerHTML = '<tr><td class="n">Aucune sortie dans la fiche.</td></tr>';
      for (const l of lignesS) {
        const tr = $c('tr');
        tr.innerHTML = `<td class="r"><span style="display:flex;align-items:center;gap:6px"><span class="led" data-ledpj="${l.rep}"></span>${l.rep}</span></td><td class="a">${echap(l.app)}</td><td class="n">${echap(l.nom || BP.SORTIES[l.type].nom)}</td>`;
        ts.appendChild(tr);
      }
      const dj = box.disjoncteurs();
      if (dj.length) {
        const tr = $c('tr');
        tr.innerHTML = `<td class="r" colspan="2">${dj.map(d => d.nom).join(' ')}</td><td class="n">Disjoncteurs moteur (déclenchent en cas de court-circuit)</td>`;
        const td = $c('td'); tr.appendChild(td);
        for (const d of dj) { const b = $c('button', '', d.nom); b.dataset.disjpj = d.id; b.title = 'Réarmer ' + d.nom; b.addEventListener('click', () => box.clic(d.id)); td.appendChild(b); }
        ts.appendChild(tr);
      }
    }
    function majPanneau(box, entreesBox, sortiesBox) {
      for (const l of document.querySelectorAll('[data-ledpj]')) { const r = l.dataset.ledpj; l.classList.toggle('on', r[0] === 'I' ? !!entreesBox[r] : !!sortiesBox[r]); }
      for (const b of document.querySelectorAll('[data-pj]')) {
        const e = box.etatCommande(b.dataset.pj);
        if (b.textContent !== e.libelle && e.libelle) b.textContent = e.libelle;
        b.classList.toggle(b.dataset.alarme ? 'alarme' : 'on', e.actif);
      }
      const dj = box.disjoncteurs();
      for (const b of document.querySelectorAll('[data-disjpj]')) { const d = dj.find(x => x.id === b.dataset.disjpj); if (d) { b.classList.toggle('alarme', !d.ok); b.textContent = d.nom + (d.ok ? '' : ' ⟲'); } }
    }

    // dossier technique de la box du projet (fiche mise en page, imprimable)
    function dossierHtml() {
      const ligne = (l, cat) => `<tr><td><b>${l.rep}</b></td><td>${echap(l.app)}</td><td>${echap(l.nom || cat[l.type].nom)}${l.nom ? '<br><small>' + echap(cat[l.type].nom) + '</small>' : ''}${l.nf ? ' (câblé à ouverture)' : ''}</td></tr>`;
      const E = fiche.es.filter(l => l.rep[0] === 'I'), S = fiche.es.filter(l => l.rep[0] === 'Q');
      return `<p>Automate : ${modele === 'zelio' ? 'Zelio Logic' : 'LOGO!'}. Câblage décrit par la fiche du projet.</p>
        <h3>Entrées</h3>${E.length ? `<table><tr><th>Entrée</th><th>Repère</th><th>Appareil raccordé</th></tr>${E.map(l => ligne(l, BP.ENTREES)).join('')}</table>` : '<p>Aucune.</p>'}
        <h3>Sorties</h3>${S.length ? `<table><tr><th>Sortie</th><th>Repère</th><th>Appareil commandé</th></tr>${S.map(l => ligne(l, BP.SORTIES)).join('')}</table>` : '<p>Aucune.</p>'}
        <h3>Sécurités et précautions</h3><ul><li>L'arrêt d'urgence coupe l'alimentation des bobines des contacteurs (sécurité câblée).</li>
        <li>Deux sens de marche (ou ouverture / fermeture, montée / descente) commandés en même temps = court-circuit : le disjoncteur déclenche. Pensez au verrouillage !</li></ul>`;
    }

    return { ouvrirEditeur, fiche: () => fiche, definir, lireFichier, verifierTransfert, construirePanneau, majPanneau, dossierHtml, vide: () => !fiche.es.length };
  }

  global.ProjetUI = { creer, deviner, TRANSFERT };
})(typeof window !== 'undefined' ? window : globalThis);
