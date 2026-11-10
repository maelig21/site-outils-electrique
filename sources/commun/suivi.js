// Suivi des apprenants : enregistre le résultat d'un exercice dans la table « resultats » (Supabase), pour le formateur.
// Dépend de espace-fichiers.js (EspaceFichiers). Sans compte connecté, ne fait rien (l'exercice reste utilisable).
// Suivi.enregistrer(idExercice, { mode: 'entrainement' | 'evaluation', score, total, reussi }) -> garde le meilleur score et compte les essais.
(function (global) {
  'use strict';
  const session = () => { try { return JSON.parse(localStorage.getItem('mev:session')); } catch (e) { return null; } };
  const seg = encodeURIComponent;

  async function enregistrer(exercice, r) {
    if (typeof EspaceFichiers === 'undefined' || !EspaceFichiers.connecte()) return { ok: false, raison: 'hors-connexion' };
    const s = session(), moi = s && s.user && s.user.id; if (!moi) return { ok: false, raison: 'hors-connexion' };
    const mode = r.mode === 'evaluation' ? 'evaluation' : 'entrainement';
    try {
      const filtre = `apprenant_id=eq.${seg(moi)}&exercice_id=eq.${seg(exercice)}&mode=eq.${mode}`;
      const avant = (await EspaceFichiers.api('/rest/v1/resultats?select=score,total,reussi,tentatives&' + filtre) || [])[0];
      const meilleur = avant && avant.score != null && (r.score == null || avant.score > r.score) ? avant.score : r.score;
      // en évaluation, on garde le dernier résultat rendu (pas le meilleur) : un seul rendu fait foi
      const score = mode === 'evaluation' ? r.score : meilleur;
      await EspaceFichiers.api('/rest/v1/resultats?on_conflict=apprenant_id,exercice_id,mode', {
        methode: 'POST', entetes: { Prefer: 'resolution=merge-duplicates,return=minimal' },
        corps: { apprenant_id: moi, exercice_id: exercice, mode, score: score == null ? null : score, total: r.total == null ? null : r.total,
          reussi: !!r.reussi || !!(avant && avant.reussi), tentatives: (avant ? avant.tentatives : 0) + 1, maj: new Date().toISOString() }
      });
      return { ok: true };
    } catch (e) { return { ok: false, raison: e.message }; }
  }
  global.Suivi = { enregistrer };
})(window);
