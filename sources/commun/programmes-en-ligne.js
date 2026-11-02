// Enregistrement en ligne des programmes (« Mon espace ») pour les maquettes LOGO! et Zelio. Nécessite EspaceFichiers (espace-fichiers.js).
// ProgrammesEnLigne.brancher({ dossier, suffixe, apres, fournir, ouvrir })
//   dossier : dossier de Mon espace ('logo' | 'zelio') ; suffixe : '.logo.json' | '.zelio.json'
//   apres   : bouton « Enregistrer le programme » (les deux boutons en ligne sont insérés juste après)
//   fournir : () => { nom, contenu } du programme affiché, ou null
//   ouvrir  : (File) => ouvre le programme (même fonction que l'ouverture d'un fichier local)
(function (global) {
  'use strict';
  const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function brancher({ dossier, suffixe, apres, fournir, ouvrir }) {
    if (typeof EspaceFichiers === 'undefined' || !EspaceFichiers.connecte()) return;     // sans compte : seul l'enregistrement sur l'ordinateur reste proposé
    const ref = document.querySelector(apres);
    if (!ref) return;
    const bEnreg = document.createElement('button'), bOuvrir = document.createElement('button');
    bEnreg.className = bOuvrir.className = 'btn';
    bEnreg.textContent = '☁ Enregistrer dans Mon espace'; bEnreg.title = 'Enregistrer le programme en ligne, pour le retrouver sur un autre ordinateur';
    bOuvrir.textContent = '☁ Ouvrir depuis Mon espace'; bOuvrir.title = 'Rouvrir un programme enregistré en ligne';
    ref.after(bEnreg, bOuvrir);

    const fen = document.createElement('dialog');
    fen.style.cssText = 'border:1px solid var(--line);border-radius:14px;background:var(--surface);color:var(--text);padding:16px 18px;width:min(520px,92vw)';
    fen.innerHTML = '<h3 style="margin:0 0 8px">Mes programmes en ligne</h3><div id="pel-liste"></div><p id="pel-etat" style="min-height:1.2em;font-size:14px;margin:8px 0 0"></p><div style="text-align:right;margin-top:10px"><button class="btn" id="pel-fermer">Fermer</button></div>';
    document.body.appendChild(fen);
    const liste = fen.querySelector('#pel-liste'), etat = fen.querySelector('#pel-etat');
    const dire = (t, err) => { etat.textContent = t; etat.style.color = err ? 'var(--err)' : 'var(--text-2)'; };

    bEnreg.addEventListener('click', async () => {
      const p = fournir(); if (!p) return;
      const nom = p.nom.replace(/[\\/:*?"<>|]+/g, '-') + suffixe;
      const texte = bEnreg.textContent;
      try { bEnreg.disabled = true; bEnreg.textContent = 'Enregistrement…'; await EspaceFichiers.envoyer(dossier, nom, JSON.stringify(p.contenu)); bEnreg.textContent = '✔ Enregistré'; }
      catch (e) { bEnreg.textContent = '✖ Échec'; alert('Échec de l\'enregistrement en ligne : ' + e.message); }
      setTimeout(() => { bEnreg.textContent = texte; bEnreg.disabled = false; }, 2000);
    });

    async function afficher() {
      liste.innerHTML = '<p>Chargement…</p>'; dire('');
      try {
        const l = await EspaceFichiers.lister(dossier);
        liste.innerHTML = l.length ? l.map(f => `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin:6px 0"><span>${esc(f.nom.slice(0, -suffixe.length))} <small style="color:var(--text-2)">${f.date ? new Date(f.date).toLocaleDateString('fr-FR') : ''}</small></span>
          <span><button class="btn" data-o="${esc(f.nom)}">Ouvrir</button> <button class="btn" data-s="${esc(f.nom)}">Supprimer</button></span></div>`).join('') : '<p>Aucun programme enregistré en ligne pour l\'instant.</p>';
      } catch (e) { liste.innerHTML = ''; dire(e.message, true); }
    }
    bOuvrir.addEventListener('click', () => { fen.showModal(); afficher(); });
    fen.querySelector('#pel-fermer').addEventListener('click', () => fen.close());
    liste.addEventListener('click', async e => {
      const o = e.target.closest('[data-o]'), s = e.target.closest('[data-s]');
      try {
        if (o) { const texte = await EspaceFichiers.lire(dossier, o.dataset.o); fen.close(); await ouvrir(new File([texte], o.dataset.o, { type: 'application/json' })); }
        if (s && confirm('Supprimer « ' + s.dataset.s + ' » de Mon espace ?')) { await EspaceFichiers.supprimer(dossier, s.dataset.s); afficher(); }
      } catch (err) { dire('Erreur : ' + err.message, true); }
    });
  }
  global.ProgrammesEnLigne = { brancher };
})(window);
