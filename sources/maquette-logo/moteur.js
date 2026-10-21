/* =====================================================================
   Moteur de simulation LOGO!
   ---------------------------------------------------------------------
   Exécute le programme produit par lecteur-lsc.js, cycle après cycle, comme le module LOGO! :
   - chaque cycle lit les entrées physiques, calcule tous les blocs, puis écrit les sorties ;
   - une boucle (auto-maintien, sortie réutilisée en entrée) prend la valeur du cycle précédent ;
   - une entrée de bloc non raccordée vaut 1 pour ET / NON-ET, 0 pour les autres blocs ;
   - les temps sont en millisecondes ; « dt » est le temps écoulé depuis le cycle précédent.
   ===================================================================== */
(function (global) {
  'use strict';

  class Automate {
    constructor(programme) {
      this.programme = programme;
      this.blocs = new Map(programme.blocs.map(b => [b.id, b]));
      this.bobines = new Map();                    // id de sortie -> bobines qui la commandent (schéma à contacts)
      for (const b of programme.blocs) if (b.type === 'bobine' && b.cible) {
        if (!this.bobines.has(b.cible)) this.bobines.set(b.cible, []);
        this.bobines.get(b.cible).push(b.id);
      }
      this.physique = {};                          // 'I1' -> true / false (entrées et touches)
      this.reinitialiser();
    }

    reinitialiser() {
      this.etats = new Map(this.programme.blocs.map(b => [b.id, { q: false }]));
      this.precedent = new Map();
      this.valeurs = new Map();
      for (const b of this.programme.blocs) if (b.type === 'compteur') this.etats.get(b.id).compte = b.params.depart || 0;
    }

    // repères utilisés par le programme
    reperes(prefixe) {
      const types = { I: ['entree'], Q: ['sortie'], M: ['memoire'] }[prefixe];
      const r = new Set();
      for (const b of this.programme.blocs) if (types.includes(b.type) && b.repere) r.add(b.repere);
      return [...r].sort((a, b) => parseInt(a.slice(1)) - parseInt(b.slice(1)));
    }

    // valeur d'une sortie Q / d'un mémento M (plusieurs blocs peuvent porter le même repère)
    lire(repere) {
      for (const b of this.programme.blocs) if (b.repere === repere && (b.type === 'sortie' || b.type === 'memoire') && this.valeurs.get(b.id)) return true;
      return false;
    }

    messageActif() {
      let m = null;
      for (const b of this.programme.blocs) if (b.type === 'message' && this.etats.get(b.id).q) {
        if (!m || (b.params.priorite || 0) >= (m.params.priorite || 0)) m = b;
      }
      return m;
    }

    cycle(dt) {
      this.precedent = this.valeurs;
      this.valeurs = new Map();
      this.enCours = new Set();
      this.dt = dt;
      for (const b of this.programme.blocs) this.valeur(b.id);
    }

    valeur(id) {
      if (this.valeurs.has(id)) return this.valeurs.get(id);
      if (this.enCours.has(id)) return !!this.precedent.get(id);   // boucle : valeur du cycle précédent
      this.enCours.add(id);
      const b = this.blocs.get(id);
      const v = b ? !!this.calculer(b, this.etats.get(id)) : false;
      this.enCours.delete(id);
      this.valeurs.set(id, v);
      return v;
    }

    // entrée nommée (ou numéro d'ordre) : undefined si non raccordée
    entree(b, nom) {
      const e = typeof nom === 'number' ? b.entrees[nom] : b.entrees.find(x => x.nom === nom);
      if (!e || !e.sources.length) return undefined;
      let v = false;
      for (const s of e.sources) if (this.valeur(s)) v = true;   // sources en parallèle = OU
      return e.inverse ? !v : v;
    }
    toutes(b, defaut) {
      return b.entrees.map((e, i) => { const v = this.entree(b, i); return v === undefined ? defaut : v; });
    }
    temps(b, rang) {
      const t = b.params.temps || {};
      const cles = Object.keys(t);
      if (rang === 0 && 'fTimer' in t) return t.fTimer;
      return t[cles[rang]] !== undefined ? t[cles[rang]] : (t[cles[0]] || 0);
    }

    calculer(b, s) {
      const dt = this.dt;
      const front = (nom, v) => { const k = 'p_' + nom; const r = v && !s[k]; s[k] = v; return r; };
      const descente = (nom, v) => { const k = 'd_' + nom; const r = !v && s[k]; s[k] = v; return r; };
      const E = (nom, d = false) => { const v = this.entree(b, nom); return v === undefined ? d : v; };

      switch (b.type) {
        case 'entree': case 'touche': return !!this.physique[b.repere];
        case 'hi': case 'rail': return true;
        case 'lo': case 'inconnu': return false;

        case 'sortie': case 'memoire': case 'sortieVirtuelle': {
          let v = E(0);
          for (const c of this.bobines.get(b.id) || []) if (this.valeur(c)) v = true;
          return v;
        }
        case 'bobine': return E(0);
        case 'contactNO': return E(0) && !!(b.operande && this.valeur(b.operande));
        case 'contactNF': return E(0) && !(b.operande && this.valeur(b.operande));

        case 'et': return this.toutes(b, true).every(Boolean);
        case 'nonEt': return !this.toutes(b, true).every(Boolean);
        case 'ou': return this.toutes(b, false).some(Boolean);
        case 'nonOu': return !this.toutes(b, false).some(Boolean);
        case 'ouX': { const v = this.toutes(b, false); return (v[0] ? 1 : 0) + (v[1] ? 1 : 0) === 1; }
        case 'non': return !E(0);
        case 'etFront': return front('q', this.toutes(b, true).every(Boolean));
        case 'nonEtFront': return front('q', !this.toutes(b, true).every(Boolean));

        case 'retardEnc': {                                  // Trg maintenu pendant T -> Q
          const T = this.temps(b, 0);
          if (E('Trg')) { s.ecoule = (s.ecoule || 0) + dt; s.q = s.ecoule >= T; }
          else { s.ecoule = 0; s.q = false; }
          s.total = T; return s.q;
        }
        case 'retardDec': {                                  // Q suit Trg, retombe T après la retombée de Trg
          const T = this.temps(b, 0), trg = E('Trg');
          if (E('R')) { s.q = false; s.compte = false; }
          else if (trg) { s.q = true; s.compte = false; s.ecoule = 0; }
          else if (descente('Trg', trg) || s.compte) {
            if (!s.compte) { s.compte = true; s.ecoule = 0; }
            s.ecoule += dt; if (s.ecoule >= T) { s.q = false; s.compte = false; }
          }
          s.d_Trg = trg; s.total = T; return s.q;
        }
        case 'retardEncDec': {
          const TH = this.temps(b, 0), TL = this.temps(b, 1), trg = E('Trg');
          if (trg) { s.ecouleOff = 0; s.ecoule = (s.ecoule || 0) + dt; if (s.ecoule >= TH) s.q = true; }
          else { s.ecoule = 0; if (s.q) { s.ecouleOff = (s.ecouleOff || 0) + dt; if (s.ecouleOff >= TL) s.q = false; } }
          s.total = trg ? TH : TL; return s.q;
        }
        case 'retardEncMem': {                               // front sur Trg lance T ; seul R remet à 0
          const T = this.temps(b, 0);
          if (E('R')) { s.q = false; s.compte = false; s.ecoule = 0; }
          else {
            if (front('Trg', E('Trg')) && !s.q) { s.compte = true; s.ecoule = 0; }
            if (s.compte) { s.ecoule += dt; if (s.ecoule >= T) { s.q = true; s.compte = false; } }
          }
          s.total = T; return s.q;
        }
        case 'relaisPassage': {                              // Q = 1 pendant T au plus, tant que Trg = 1
          const T = this.temps(b, 0), trg = E('Trg');
          if (front('Trg', trg)) { s.q = true; s.ecoule = 0; }
          if (!trg) s.q = false;
          if (s.q) { s.ecoule += dt; if (s.ecoule >= T) s.q = false; }
          s.total = T; return s.q;
        }
        case 'relaisFront': {                                // impulsion de durée T sur front de Trg
          const T = this.temps(b, 0);
          if (E('R')) { s.q = false; }
          else {
            if (front('Trg', E('Trg'))) { s.q = true; s.ecoule = 0; }
            if (s.q) { s.ecoule += dt; if (s.ecoule >= T) s.q = false; }
          }
          s.total = T; return s.q;
        }
        case 'clignoteur': {                                 // TH impulsion, TL pause, tant que En = 1
          const TH = this.temps(b, 0), TL = this.temps(b, 1);
          if (!E('En')) { s.phase = null; s.ecoule = 0; return false; }
          if (s.phase == null) { s.phase = true; s.ecoule = 0; }
          s.ecoule += dt;
          if (s.phase && s.ecoule >= TH) { s.phase = false; s.ecoule = 0; }
          else if (!s.phase && s.ecoule >= TL) { s.phase = true; s.ecoule = 0; }
          s.total = s.phase ? TH : TL;
          return E('Inv') ? !s.phase : s.phase;
        }
        case 'aleatoire': {
          const TH = this.temps(b, 0), TL = this.temps(b, 1), en = E('En');
          if (front('En', en)) { s.ecoule = 0; s.cible = Math.random() * TH; }
          if (en && !s.q) { s.ecoule += dt; if (s.ecoule >= s.cible) s.q = true; }
          if (descente('En2', en) && s.q) { s.ecoule = 0; s.cible = Math.random() * TL; s.retombe = true; }
          if (!en && s.retombe) { s.ecoule += dt; if (s.ecoule >= s.cible) { s.q = false; s.retombe = false; } }
          return s.q;
        }
        case 'escalier': {                                   // Trg 0->1 : Q = 1 ; Trg 1->0 : T démarre
          const T = this.temps(b, 0), trg = E('Trg');
          if (front('Trg', trg)) { s.q = true; s.compte = false; }
          if (descente('Trg', trg) && s.q) { s.compte = true; s.ecoule = 0; }
          if (s.compte) { s.ecoule += dt; if (s.ecoule >= T) { s.q = false; s.compte = false; } }
          s.d_Trg = trg; s.total = T; return s.q;
        }
        case 'confort': {                                    // impulsion : marche / arrêt, arrêt auto après T
          const T = this.temps(b, 0);
          if (E('R')) { s.q = false; }
          else if (front('Trg', E('Trg'))) { s.q = !s.q; s.ecoule = 0; }
          if (s.q && T) { s.ecoule += dt; if (s.ecoule >= T) s.q = false; }
          s.total = T; return s.q;
        }
        case 'rs': {                                         // R prioritaire
          if (E('R')) s.q = false; else if (E('S')) s.q = true;
          return s.q;
        }
        case 'telerupteur': {
          const trg = E('Trg');
          if (E('R')) s.q = false; else if (E('S')) s.q = true; else if (front('Trg', trg)) s.q = !s.q;
          s.p_Trg = trg; return s.q;
        }
        case 'compteur': {
          const on = b.params.on || 0, off = b.params.off || 0;
          if (E('R')) s.compte = 0;
          else if (front('Cnt', E('Cnt'))) s.compte += E('Dir') ? -1 : 1;
          if (on >= off) { if (s.compte >= on) s.q = true; else if (s.compte < off) s.q = false; }
          else s.q = s.compte >= on && s.compte < off;
          return s.q;
        }
        case 'message': s.q = E('En'); return s.q;
      }
      return false;
    }
  }

  global.Automate = Automate;
})(typeof window !== 'undefined' ? window : globalThis);
