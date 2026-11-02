// Enregistrement d'un fichier avec choix du dossier : enregistrerFichier(blob, nom, id) → 'choisi' | 'annule' | 'telecharge'.
// Chrome et Edge ouvrent la fenêtre « Enregistrer sous » (Documents au premier usage, puis le dernier dossier retenu pour cet id) ;
// les autres navigateurs (Firefox, Safari) gardent le téléchargement classique dans le dossier Téléchargements.
(function (global) {
  'use strict';
  global.enregistrerFichier = async function (blob, nom, id) {
    nom = String(nom).replace(/[\\/:*?"<>|]+/g, '-');
    if (global.showSaveFilePicker) {
      try {
        const ext = (nom.match(/\.[A-Za-z0-9]{1,8}$/) || ['.json'])[0];
        const h = await global.showSaveFilePicker({ suggestedName: nom, id: id || 'mev', startIn: 'documents',
          types: [{ description: 'Fichier ' + ext, accept: { [blob.type || 'application/octet-stream']: [ext] } }] });
        const w = await h.createWritable(); await w.write(blob); await w.close();
        return 'choisi';
      } catch (e) {
        if (e && e.name === 'AbortError') return 'annule';          // l'utilisateur a annulé : rien n'est enregistré
        /* autre échec (fenêtre non autorisée…) : téléchargement classique */
      }
    }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nom;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    return 'telecharge';
  };
})(window);
