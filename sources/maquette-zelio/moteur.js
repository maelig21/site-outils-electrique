/* =====================================================================
   Moteur de simulation Zelio Logic (langage à contacts)
   ---------------------------------------------------------------------
   Exécute la feuille de câblage produite par lecteur-zm2.js, cycle après cycle, comme le module :
   - les lignes sont scrutées de haut en bas ; les lignes reliées par des liaisons verticales forment
     un réseau calculé d'un bloc (une liaison verticale = OU des branches qu'elle relie) ;
   - une bobine agit tout de suite : les lignes suivantes voient déjà le nouvel état ;
   - bobine R (déclenchement) prioritaire sur S (enclenchement) dans un même cycle ;
   - temporisateurs, compteurs : les bobines TT / RT / CC / DC / RC du cycle sont appliquées en fin de cycle ;
   - les temps sont en millisecondes ; « dt » est le temps écoulé depuis le cycle précédent.
   ===================================================================== */
(function (global) {
  'use strict';

  // entrées analogiques : numéro de voie des comparateurs (ENTREE_ANAL_X1 / X2) -> repère ; 255 = valeur de référence
  const VOIES_ANALOGIQUES = ['IB', 'IC', 'ID', 'IE', 'IF', 'IG'];
  const VOLTS_MAX = 10;                       // pleine échelle des entrées 0-10 V
  const PLEINE_ECHELLE = 255;                 // valeur de référence enregistrée sur 8 bits

  class AutomateZelio {
    constructor(programme) {
      this.programme = programme;
      this.lignes = programme.lignes;
      this.elements = programme.elements || {};
      this.blocs = this.decouper();
      this.physique = {};                     // 'I1' / 'Z1' -> true / false
      this.analogique = {};                   // 'IB' -> volts
      this.date = new Date();                 // horloge du module (réglable depuis la maquette)
      this.reinitialiser();
    }

    reinitialiser() {
      this.bits = {};                         // Q, M, N, L, X
      this.tempos = {};                       // T1 -> état du temporisateur
      this.compteurs = {};                    // C1 -> { valeur, ccAvant }
      this.fronts = {};                       // bobines impulsionnelles : état précédent par ligne
      this.puissance = this.lignes.map(() => new Array(6).fill(false));   // bord droit de chaque case
      this.entreeCase = this.lignes.map(() => new Array(6).fill(false));  // bord gauche de chaque case
      for (const [rep, p] of Object.entries(this.elements)) {
        if (rep[0] === 'C') this.compteurs[rep] = { valeur: p.decompte ? p.preselection : 0, ccAvant: false };
      }
    }

    // réseaux : lignes consécutives reliées par au moins une liaison verticale
    decouper() {
      const blocs = [];
      let debut = 0;
      for (let r = 0; r < this.lignes.length; r++) {
        const lie = r + 1 < this.lignes.length && this.lignes[r].some((c, k) => (c && c.bas) || (this.lignes[r + 1][k] && this.lignes[r + 1][k].haut));
        if (!lie) { blocs.push([debut, r]); debut = r + 1; }
      }
      return blocs;
    }

    // repères utilisés (contacts et bobines), triés dans l'ordre Zelio
    reperes(famille) {
      const r = new Set();
      for (const l of this.lignes) for (const c of l) if (c && c.famille === famille) r.add(c.repere);
      const ordre = s => { const k = s.slice(1); return /^\d$/.test(k) ? +k : 10 + k.charCodeAt(0); };
      return [...r].sort((a, b) => ordre(a) - ordre(b));
    }

    // entrées analogiques lues par les comparateurs utilisés
    entreesAnalogiques() {
      const r = new Set();
      for (const rep of this.reperes('A')) {
        const p = this.elements[rep]; if (!p) continue;
        for (const x of [p.x1, p.x2]) if (VOIES_ANALOGIQUES[x]) r.add(VOIES_ANALOGIQUES[x]);
      }
      return [...r];
    }

    // ---- état d'un élément (lecture d'un contact)
    lire(rep) {
      const f = rep[0];
      switch (f) {
        case 'I': case 'Z': return !!this.physique[rep];
        case 'Q': case 'M': case 'N': case 'L': case 'X': return !!this.bits[rep];
        case 'T': return !!(this.tempos[rep] && this.tempos[rep].sortie);
        case 'C': return this.sortieCompteur(rep);
        case 'A': return this.comparateurAnalogique(rep);
        case 'H': return this.horloge(rep);
        default: return false;
      }
    }

    sortieCompteur(rep) {
      const c = this.compteurs[rep], p = this.elements[rep] || { preselection: 0 };
      if (!c) return false;
      return p.decompte ? c.valeur <= 0 : c.valeur >= p.preselection;
    }

    volts(voie, p) {
      if (voie === 255 || !VOIES_ANALOGIQUES[voie]) return p.reference * VOLTS_MAX / PLEINE_ECHELLE;
      return this.analogique[VOIES_ANALOGIQUES[voie]] || 0;
    }
    comparateurAnalogique(rep) {
      const p = this.elements[rep]; if (!p) return false;
      const x1 = this.volts(p.x1, p), x2 = this.volts(p.x2, p);
      switch (p.comparaison) {
        case 1: return x1 > x2;
        case 2: return x1 >= x2;
        case 3: return x1 === x2;
        case 4: return x1 !== x2;
        case 5: return x1 <= x2;
        case 6: return x1 < x2;
        case 7: { const h = p.hysteresis * VOLTS_MAX / PLEINE_ECHELLE; return x1 - h <= x2 && x2 <= x1 + h; }
        default: return false;
      }
    }

    // horloge hebdomadaire : chaque plage alterne marche / arrêt ; état = dernier événement passé
    horloge(rep) {
      const p = this.elements[rep]; if (!p) return false;
      const d = this.date;
      const maintenant = ((d.getDay() + 6) % 7) * 1440 + d.getHours() * 60 + d.getMinutes();   // lundi = 0
      const SEMAINE = 7 * 1440;
      for (const pl of p.plages) {
        let meilleur = null;
        for (const [evt, etat] of [[pl.marche, true], [pl.arret, false]]) {
          for (let j = 0; j < 7; j++) {
            if (!(evt.jours & (1 << j))) continue;
            const t = j * 1440 + evt.heure * 60 + evt.minute;
            const ecart = (maintenant - t + SEMAINE) % SEMAINE;          // temps écoulé depuis l'événement
            if (!meilleur || ecart < meilleur.ecart) meilleur = { ecart, etat };
          }
        }
        if (meilleur && meilleur.etat) return true;
      }
      return false;
    }

    // ---- un cycle complet
    cycle(dt) {
      this.dt = dt;
      this.commandes = {};                    // TT, RT, CC, DC, RC du cycle
      this.reset = new Set();                 // bobines R actives pendant ce cycle (prioritaires)
      for (const [a, b] of this.blocs) this.reseau(a, b);
      for (const rep of this.reset) this.bits[rep] = false;
      this.fonctions(dt);
    }

    passe(c) {
      if (c.fil || c.vide) return true;
      if (!c.repere || c.bobine) return false;
      return this.lire(c.repere) !== c.inverse;
    }

    reseau(r0, r1) {
      const L = this.lignes;
      for (let col = 0; col < 5; col++) {
        const apport = [];
        for (let r = r0; r <= r1; r++) {
          const c = L[r][col];
          const gauche = col === 0 ? true : !!(L[r][col - 1] && L[r][col - 1].droite && this.puissance[r][col - 1]);
          this.entreeCase[r][col] = gauche;
          apport[r] = !!(c && c.gauche && gauche && this.passe(c));
        }
        // liaisons verticales : les cases reliées partagent le même potentiel (OU)
        let debut = r0;
        for (let r = r0; r <= r1; r++) {
          const lie = r < r1 && ((L[r][col] && L[r][col].bas) || (L[r + 1][col] && L[r + 1][col].haut));
          if (!lie) {
            let v = false;
            for (let k = debut; k <= r; k++) v = v || apport[k];
            for (let k = debut; k <= r; k++) this.puissance[k][col] = v;
            debut = r + 1;
          }
        }
      }
      for (let r = r0; r <= r1; r++) {
        const avant = L[r][4];
        const v = !!(avant && avant.droite && this.puissance[r][4]);
        this.entreeCase[r][5] = v;
        this.puissance[r][5] = v;
        const b = L[r][5];
        if (b && b.repere && b.bobine) this.bobine(b, v, r);
      }
    }

    bobine(b, v, r) {
      const rep = b.repere, cmd = this.commandes;
      switch (b.famille) {
        case 'Q': case 'M': case 'N':
          if (b.bobine === '[') this.bits[rep] = v;
          else if (b.bobine === '↑') { if (v && !this.fronts[r]) this.bits[rep] = !this.bits[rep]; this.fronts[r] = v; }
          else if (b.bobine === 'S') { if (v) this.bits[rep] = true; }
          else if (b.bobine === 'R') { if (v) { this.bits[rep] = false; this.reset.add(rep); } }
          break;
        case 'T': case 'C': case 'K': {
          const k = rep + b.bobine;                                      // T1T, T1R, C1C, C1D, C1R
          cmd[k] = cmd[k] || v;
          break;
        }
        case 'L': if (b.bobine === 'T') this.bits[rep] = v; break;
        case 'X': if (b.bobine === 'T' && v) this.bits[rep] = true; if (b.bobine === 'R' && v) this.bits[rep] = false; break;
      }
    }

    // ---- temporisateurs et compteurs (fin de cycle)
    fonctions(dt) {
      const cmd = this.commandes;
      for (const rep of this.reperes('T')) {
        const p = this.elements[rep] || { type: 'A', t1: 1000, t2: 1000 };
        const s = this.tempos[rep] = this.tempos[rep] || { ecoule: 0, horsTension: 0, sortie: false, actif: false, avant: false };
        this.temporisateur(p, s, !!cmd[rep + 'T'], !!cmd[rep + 'R'], dt);
      }
      for (const rep of this.reperes('C')) {
        const p = this.elements[rep] || { preselection: 0, decompte: false };
        const s = this.compteurs[rep] = this.compteurs[rep] || { valeur: 0, ccAvant: false };
        const cc = !!cmd[rep + 'C'];
        if (cmd[rep + 'R']) s.valeur = p.decompte ? p.preselection : 0;
        else if (cc && !s.ccAvant) s.valeur = Math.max(-32768, Math.min(32767, s.valeur + (cmd[rep + 'D'] ? -1 : 1)));
        s.ccAvant = cc;
      }
    }

    temporisateur(p, s, tt, rt, dt) {
      const front = tt && !s.avant, descente = !tt && s.avant;
      s.avant = tt;
      const t1 = Math.max(p.t1, 1), t2 = Math.max(p.t2, 1);
      s.total = p.type === 'AC' && !tt && s.sortie ? t2 : t1;
      if (rt) { s.sortie = false; s.actif = false; s.ecoule = 0; s.horsTension = 0; return; }
      switch (p.type) {
        case 'A':                                                        // travail, commande maintenue
          if (tt) { s.ecoule += dt; s.sortie = s.ecoule >= t1; } else { s.ecoule = 0; s.sortie = false; }
          break;
        case 'a':                                                        // travail, départ par impulsion, arrêt par RT
          if (front) { s.actif = true; s.ecoule = 0; s.sortie = false; }
          if (s.actif && !s.sortie) { s.ecoule += dt; if (s.ecoule >= t1) s.sortie = true; }
          break;
        case 'C':                                                        // repos
          if (tt) { s.sortie = true; s.actif = false; s.ecoule = 0; }
          if (descente) s.actif = true;
          if (!tt && s.actif) { s.ecoule += dt; if (s.ecoule >= t1) { s.sortie = false; s.actif = false; } }
          break;
        case 'B':                                                        // impulsion calibrée sur front montant
        case 'W':                                                        // impulsion calibrée sur front descendant
          if ((p.type === 'B' ? front : descente) && !s.actif) { s.actif = true; s.ecoule = 0; s.sortie = true; }
          if (s.actif) { s.ecoule += dt; if (s.ecoule >= t1) { s.actif = false; s.sortie = false; } }
          break;
        case 'D': case 'L':                                              // clignoteur, commande maintenue
          if (tt) { s.ecoule += dt; const per = p.type === 'D' ? 2 * t1 : t1 + t2; s.sortie = (s.ecoule % per) < t1; }
          else { s.ecoule = 0; s.sortie = false; }
          break;
        case 'PD': case 'l':                                             // clignoteur, départ par impulsion, arrêt par RT
          if (front) { s.actif = true; s.ecoule = 0; }
          if (s.actif) { s.ecoule += dt; const per = p.type === 'PD' ? 2 * t1 : t1 + t2; s.sortie = (s.ecoule % per) < t1; }
          break;
        case 'T':                                                        // totalisateur de travail
          if (tt && !s.sortie) { s.ecoule += dt; if (s.ecoule >= t1) s.sortie = true; }
          break;
        case 'AC':                                                       // retard à l'enclenchement puis au déclenchement
          if (tt) { s.horsTension = 0; if (!s.sortie) { s.ecoule += dt; if (s.ecoule >= t1) s.sortie = true; } }
          else {
            s.ecoule = 0;
            if (s.sortie) { s.horsTension += dt; if (s.horsTension >= t2) { s.sortie = false; s.horsTension = 0; } }
          }
          break;
      }
    }
  }

  global.AutomateZelio = AutomateZelio;
  global.AutomateZelio.VOIES_ANALOGIQUES = VOIES_ANALOGIQUES;
})(typeof window !== 'undefined' ? window : globalThis);
