/* =====================================================================
   Box industrielle 3D pour la maquette LOGO!
   ---------------------------------------------------------------------
   Panneau d'atelier avec coffret industriel (LOGO! 230RCE + extension DM8, disjoncteurs, contacteurs),
   pupitre de commande, chemin de câbles, tubes IRL, moteur deux sens, luminaires, portail coulissant
   avec fins de course, cellule, feu clignotant, détecteur de présence et interrupteur crépusculaire.
   Câblage FIXE (tableau BOX_ES) : l'élève programme à partir du dossier technique.
   Unités : mètres. x = gauche -> droite, y = hauteur, z = vers l'observateur ; panneau en z = 0.
   Utilise three.js r128 + OrbitControls (dossier vendor/).
   ===================================================================== */
(function (global) {
  'use strict';

  // ---- câblage de la box (affectation des entrées / sorties)
  const BOX_ES = {
    entrees: [
      { rep: 'I1', app: 'S1', nom: 'Bouton marche avant (vert, à fermeture)', type: 'bp' },
      { rep: 'I2', app: 'S2', nom: 'Bouton marche arrière (vert, à fermeture)', type: 'bp' },
      { rep: 'I3', app: 'S3', nom: 'Bouton arrêt (rouge, à ouverture)', type: 'bpNF' },
      { rep: 'I4', app: 'S0', nom: 'Arrêt d\'urgence coup de poing (à ouverture, à accrochage)', type: 'au' },
      { rep: 'I5', app: 'F2', nom: 'Relais thermique du moteur, contact 95-96 (à ouverture)', type: 'thermique' },
      { rep: 'I6', app: 'S4', nom: 'Bouton ouverture portail (à fermeture)', type: 'bp' },
      { rep: 'I7', app: 'SQ1', nom: 'Fin de course portail ouvert (1 = portail ouvert)', type: 'fdc' },
      { rep: 'I8', app: 'SQ2', nom: 'Fin de course portail fermé (1 = portail fermé)', type: 'fdc' },
      { rep: 'I9', app: 'B1', nom: 'Cellule photoélectrique portail (1 = passage libre)', type: 'cellule' },
      { rep: 'I10', app: 'B2', nom: 'Détecteur de présence atelier (1 = présence)', type: 'detecteur' },
      { rep: 'I11', app: 'B3', nom: 'Interrupteur crépusculaire (1 = nuit)', type: 'crepuscule' },
      { rep: 'I12', app: 'S5', nom: 'Bouton poussoir éclairage atelier (à fermeture)', type: 'bp' },
    ],
    sorties: [
      { rep: 'Q1', app: 'KM1', nom: 'Contacteur moteur M1, sens avant' },
      { rep: 'Q2', app: 'KM2', nom: 'Contacteur moteur M1, sens arrière' },
      { rep: 'Q3', app: 'H1', nom: 'Voyant vert « marche »' },
      { rep: 'Q4', app: 'H2', nom: 'Voyant rouge « défaut »' },
      { rep: 'Q5', app: 'KM3', nom: 'Contacteur portail, ouverture' },
      { rep: 'Q6', app: 'KM4', nom: 'Contacteur portail, fermeture' },
      { rep: 'Q7', app: 'H3', nom: 'Feu orange du portail (clignotement intégré)' },
      { rep: 'Q8', app: 'E1-E2', nom: 'Luminaires de l\'atelier' },
    ],
    materiel: 'LOGO! 230RCE (I1 à I8, Q1 à Q4) + extension DM8 230R (I9 à I12, Q5 à Q8)',
    securites: [
      'L\'arrêt d\'urgence S0 coupe aussi l\'alimentation des bobines KM1 à KM4 (sécurité câblée).',
      'KM1 et KM2 (ou KM3 et KM4) fermés en même temps = court-circuit : le disjoncteur moteur déclenche. Pensez au verrouillage !',
      'Le portail met 12 s pour s\'ouvrir complètement. Il s\'arrête mécaniquement en butée, mais le moteur force si le programme ne le coupe pas.',
    ],
  };
  const COURSE_PORTAIL = 12000;      // ms pour une course complète
  const DUREE_PRESENCE = 5000;       // une détection : 5 s à 1
  const BLOCAGE_OBSTACLE = 0.63;     // position du portail où il touche l'obstacle en se fermant

  // La même box sert à la maquette Zelio : module Zelio Logic à la place du LOGO!, même câblage.
  // Seuls les repères changent : Zelio numérote ses entrées I1 à I9 puis IA, IB, IC (sorties Q1 à Q8 identiques).
  // En interne, la box garde les repères LOGO! ; REPERES traduit à l'entrée et à la sortie.
  const REPERES = { logo: {}, zelio: { I10: 'IA', I11: 'IB', I12: 'IC' } };
  const MATERIEL = {
    logo: BOX_ES.materiel,
    zelio: 'Zelio Logic SR3B261FU (16 entrées I1 à IG, 10 sorties à relais Q1 à QA) : entrées I1 à IC et sorties Q1 à Q8 câblées',
  };
  function es(modele = 'logo') {
    const t = REPERES[modele] || {};
    const tr = r => t[r] || r;
    const texte = s => s.replace(/\b(I1[0-2])\b/g, tr);
    return {
      entrees: BOX_ES.entrees.map(e => Object.assign({}, e, { rep: tr(e.rep) })),
      sorties: BOX_ES.sorties.map(s => Object.assign({}, s, { rep: tr(s.rep) })),
      materiel: MATERIEL[modele] || BOX_ES.materiel,
      securites: BOX_ES.securites.map(texte),
    };
  }

  function creer(conteneur, options) {
    const T = global.THREE;
    const surAlerte = (options && options.alerte) || (() => {});
    const modele = (options && options.modele) === 'zelio' ? 'zelio' : 'logo';
    // scène « magasin » : le moteur M1 entraîne un tapis roulant (cellule en bout de tapis), le portail devient une porte vitrée.
    // celluleSur : 'tapis' = la cellule I9 est celle du tapis (exercices tapis de caisse / bourrage) ; 'porte' = celle de la porte (porte de magasin, magasin complet)
    const sceneMagasin = !!(options && options.scene === 'magasin' && global.MAGASIN_GLB);
    const celluleSur = options && options.celluleSur === 'tapis' ? 'tapis' : 'porte';
    const versRep = REPERES[modele];
    const R = r => versRep[r] || r;                                                         // repère interne -> repère affiché
    const depuisRep = Object.fromEntries(Object.entries(versRep).map(([a, b]) => [b, a]));
    const interne = r => depuisRep[r] || r;                                                 // repère affiché -> repère interne

    // ---------------------------------------------------------------- rendu
    const rendu = new T.WebGLRenderer({ antialias: true });
    rendu.setPixelRatio(Math.min(global.devicePixelRatio || 1, 2));
    rendu.outputEncoding = T.sRGBEncoding;
    conteneur.appendChild(rendu.domElement);
    const scene = new T.Scene();
    const camera = new T.PerspectiveCamera(42, 1, 0.02, 60);
    const ctrl = new T.OrbitControls(camera, rendu.domElement);
    ctrl.enableDamping = true; ctrl.dampingFactor = 0.12;
    ctrl.minDistance = 0.25; ctrl.maxDistance = 7; ctrl.maxPolarAngle = Math.PI * 0.53;
    ctrl.mouseButtons.MIDDLE = T.MOUSE.PAN;                                                // clic molette = déplacer (comme le clic droit)
    rendu.domElement.addEventListener('mousedown', e => { if (e.button === 1) e.preventDefault(); });   // pas de défilement automatique

    const ambiance = new T.HemisphereLight(0xffffff, 0x8a8f94, 0.85);
    scene.add(ambiance);
    const soleil = new T.DirectionalLight(0xffffff, 0.75);
    soleil.position.set(2.5, 4, 3.5); scene.add(soleil);
    const contre = new T.DirectionalLight(0xdfe8ff, 0.25);
    contre.position.set(-3, 2.5, 2); scene.add(contre);

    // ---------------------------------------------------------------- outils de modélisation
    const matCache = new Map();
    const mat = (couleur, o = {}) => {
      const cle = couleur + JSON.stringify(o);
      if (!matCache.has(cle)) matCache.set(cle, new T.MeshStandardMaterial(Object.assign({ color: couleur, roughness: 0.65, metalness: 0.05 }, o)));
      return matCache.get(cle);
    };
    const boite = (w, h, d, m, x = 0, y = 0, z = 0, parent = scene) => {
      const o = new T.Mesh(new T.BoxGeometry(w, h, d), typeof m === 'object' ? m : mat(m));
      o.position.set(x, y, z); parent.add(o); return o;
    };
    const cylindre = (r, h, m, x = 0, y = 0, z = 0, parent = scene, axe = 'y', seg = 24) => {
      const o = new T.Mesh(new T.CylinderGeometry(r, r, h, seg), typeof m === 'object' ? m : mat(m));
      if (axe === 'x') o.rotation.z = Math.PI / 2;
      if (axe === 'z') o.rotation.x = Math.PI / 2;
      o.position.set(x, y, z); parent.add(o); return o;
    };
    const groupe = (x = 0, y = 0, z = 0, parent = scene) => { const g = new T.Group(); g.position.set(x, y, z); parent.add(g); return g; };
    const V = (x, y, z) => new T.Vector3(x, y, z);

    // tube suivant une ligne brisée, coins arrondis (câbles, tubes IRL)
    function chemin(points, rayon, m, rCoude = 0.04, parent = scene) {
      const p = points.map(a => V(...a));
      const path = new T.CurvePath();
      let prec = p[0];
      for (let i = 1; i < p.length - 1; i++) {
        const c = p[i];
        const d1 = c.clone().sub(prec), d2 = p[i + 1].clone().sub(c);
        const r = Math.min(rCoude, d1.length() / 2, d2.length() / 2);
        const a = c.clone().sub(d1.normalize().multiplyScalar(r)), b = c.clone().add(d2.normalize().multiplyScalar(r));
        if (a.distanceTo(prec) > 1e-4) path.add(new T.LineCurve3(prec, a));
        path.add(new T.QuadraticBezierCurve3(a, c, b));
        prec = b;
      }
      path.add(new T.LineCurve3(prec, p[p.length - 1]));
      const o = new T.Mesh(new T.TubeGeometry(path, Math.max(16, p.length * 14), rayon, 8, false), typeof m === 'object' ? m : mat(m));
      parent.add(o); return o;
    }
    // tube IRL gris avec colliers de fixation
    function irl(points) {
      chemin(points, 0.0105, mat(0x8f969c, { roughness: 0.5 }), 0.06);
      for (let i = 0; i < points.length - 1; i++) {
        const a = V(...points[i]), b = V(...points[i + 1]);
        const n = Math.floor(a.distanceTo(b) / 0.35);
        for (let k = 1; k <= n; k++) {
          const q = a.clone().lerp(b, k / (n + 1));
          const c = boite(0.03, 0.03, 0.03, 0x6f767c, q.x, q.y, q.z);
          if (Math.abs(b.y - a.y) > Math.abs(b.x - a.x)) c.scale.set(1.2, 0.5, 0.8); else c.scale.set(0.5, 1.2, 0.8);
        }
      }
    }
    // étiquette (sprite) toujours tournée vers la caméra
    const etiquettes = [];
    function etiquette(texte, x, y, z, parent = scene, taille = 0.045, fond = 'rgba(28,34,38,.82)') {
      const c = document.createElement('canvas');
      const ctx = c.getContext('2d'); ctx.font = '600 44px Barlow, Arial, sans-serif';
      c.width = Math.ceil(ctx.measureText(texte).width) + 28; c.height = 64;
      ctx.font = '600 44px Barlow, Arial, sans-serif'; ctx.fillStyle = fond;
      const r = 14; ctx.beginPath(); ctx.moveTo(r, 0); ctx.arcTo(c.width, 0, c.width, c.height, r); ctx.arcTo(c.width, c.height, 0, c.height, r); ctx.arcTo(0, c.height, 0, 0, r); ctx.arcTo(0, 0, c.width, 0, r); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle'; ctx.fillText(texte, 14, 34);
      const tex = new T.CanvasTexture(c); tex.encoding = T.sRGBEncoding;
      const s = new T.Sprite(new T.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
      s.renderOrder = 10; s.scale.set(taille * c.width / c.height, taille, 1); s.position.set(x, y, z);
      parent.add(s); etiquettes.push(s); return s;
    }
    // plaque gravée (texte peint sur un plan, une ou deux lignes, police ajustée à la largeur)
    function plaque(texte, w, h, x, y, z, parent, couleur = '#1C2226', fond = '#F2F2EE') {
      const c = document.createElement('canvas'); c.width = 256; c.height = Math.round(256 * h / w);
      const ctx = c.getContext('2d'); ctx.fillStyle = fond; ctx.fillRect(0, 0, c.width, c.height);
      const lignes = texte.split('\n');
      let taille = Math.round(c.height * 0.62 / lignes.length);
      ctx.font = `700 ${taille}px Barlow, Arial, sans-serif`;
      const large = Math.max(...lignes.map(l => ctx.measureText(l).width));
      if (large > c.width * 0.9) taille = Math.floor(taille * c.width * 0.9 / large);
      ctx.fillStyle = couleur; ctx.font = `700 ${taille}px Barlow, Arial, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      lignes.forEach((l, i) => ctx.fillText(l, c.width / 2, c.height * (i + 0.5) / lignes.length + 2));
      const tex = new T.CanvasTexture(c); tex.encoding = T.sRGBEncoding;
      const o = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshStandardMaterial({ map: tex, roughness: 0.8 }));
      o.position.set(x, y, z); parent.add(o); return o;
    }
    const cliquables = [];
    const cliquable = (obj, cmd) => { obj.traverse(o => { o.userData.cmd = cmd; }); cliquables.push(obj); return obj; };

    // ---------------------------------------------------------------- sol et structure
    const texSol = (() => {
      const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
      g.fillStyle = '#b9bcbb'; g.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 2200; i++) { g.fillStyle = `rgba(${Math.random() < .5 ? '0,0,0' : '255,255,255'},${Math.random() * .06})`; g.fillRect(Math.random() * 256, Math.random() * 256, 2, 2); }
      g.strokeStyle = 'rgba(0,0,0,.12)'; g.lineWidth = 2; g.strokeRect(0, 0, 256, 256);
      const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(8, 8); t.encoding = T.sRGBEncoding; return t;
    })();
    const sol = new T.Mesh(new T.PlaneGeometry(10, 10), new T.MeshStandardMaterial({ map: texSol, roughness: 0.95 }));
    sol.rotation.x = -Math.PI / 2; scene.add(sol);

    // ossature en tube carré + panneau perforé
    const acier = mat(0x4a5258, { metalness: 0.5, roughness: 0.45 });
    for (const x of [-1.36, 1.36]) { boite(0.05, 2.4, 0.05, acier, x, 1.2, -0.02); boite(0.08, 0.02, 0.6, acier, x, 0.01, 0.15); }
    boite(2.77, 0.05, 0.05, acier, 0, 2.38, -0.02);
    boite(2.77, 0.05, 0.05, acier, 0, 0.25, -0.02);
    const texPerfo = (() => {
      const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
      g.fillStyle = '#d9dcdc'; g.fillRect(0, 0, 64, 64); g.fillStyle = '#a3a8aa';
      for (const [x, y] of [[16, 16], [48, 48]]) { g.beginPath(); g.arc(x, y, 5, 0, 7); g.fill(); }
      const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(52, 40); t.encoding = T.sRGBEncoding; return t;
    })();
    const panneau = new T.Mesh(new T.BoxGeometry(2.66, 2.1, 0.015), [mat(0xb8bcbd), mat(0xb8bcbd), mat(0xb8bcbd), mat(0xb8bcbd), new T.MeshStandardMaterial({ map: texPerfo, roughness: 0.7, metalness: 0.2 }), mat(0xb8bcbd)]);
    panneau.position.set(0, 1.3, -0.01); scene.add(panneau);
    // potence pour les luminaires
    for (const x of [-1.3, 1.3]) boite(0.04, 0.04, 0.42, acier, x, 2.33, 0.19);
    boite(2.64, 0.04, 0.04, acier, 0, 2.33, 0.4);
    plaque(modele === 'zelio' ? 'BOX AUTOMATISME — ZELIO' : 'BOX AUTOMATISME — LOGO!', 0.7, 0.07, 0, 2.27, 0.002, scene, '#ffffff', '#23704A');

    // ---------------------------------------------------------------- pièces modélisées dans Blender (sources/maquette-logo/blender/atelier.glb)
    // coffret et appareillage, pupitre, détecteurs, luminaires, moteur et portail : mêmes cotes que les versions en boîtes,
    // qui servent de repli si le modèle est absent. Les matériaux que la page anime (voyants, feu, LED, diffuseurs, dôme) restent à elle.
    const mFeu = new T.MeshStandardMaterial({ color: 0xf5a623, emissive: 0xff8c00, emissiveIntensity: 0, transparent: true, opacity: 0.9, roughness: 0.3 });
    const mDomeH1 = new T.MeshStandardMaterial({ color: 0x2eb85c, roughness: 0.3, emissive: 0x2eb85c, emissiveIntensity: 0.05, transparent: true, opacity: 0.85 });
    const mDomeH2 = new T.MeshStandardMaterial({ color: 0xe5372b, roughness: 0.3, emissive: 0xe5372b, emissiveIntensity: 0.05, transparent: true, opacity: 0.85 });
    const ledDet = new T.MeshStandardMaterial({ color: 0x661111, emissive: 0xff2a1a, emissiveIntensity: 0 });
    const mDomeCrep = new T.MeshStandardMaterial({ color: 0xcfe6f5, transparent: true, opacity: 0.7, roughness: 0.1 });
    const mDiff = new T.MeshStandardMaterial({ color: 0xf6f6f0, emissive: 0xfff4d6, emissiveIntensity: 0, roughness: 0.4 });
    const mVitre = new T.MeshStandardMaterial({ color: 0x9cc9f0, transparent: true, opacity: 0.4, roughness: 0.1, metalness: 0.1 });
    const matsPage = { feu_orange: mFeu, dome_H1: mDomeH1, dome_H2: mDomeH2, led_detecteur: ledDet, dome_crep: mDomeCrep, diffuseur: mDiff, vitre_magasin: mVitre };
    const atelier = global.LecteurGLB && global.ATELIER_GLB ? global.LecteurGLB.lire(global.ATELIER_GLB, T, { surMatiere: nom => matsPage[nom] }) : null;
    const magasinGlb = global.MAGASIN_GLB && global.LecteurGLB ? global.LecteurGLB.lire(global.MAGASIN_GLB, T, { surMatiere: nom => matsPage[nom] }) : null;   // tapis roulant, article, vantail vitré (blender/magasin.glb)
    const pieces = {};                                                          // nœuds du modèle par nom (ils restent trouvables une fois déplacés dans la scène)
    if (atelier) atelier.traverse(o => { if (o.name && !(o.name in pieces)) pieces[o.name] = o; });
    const magasin = !!(atelier && magasinGlb && sceneMagasin);
    const maison = !!(atelier && magasinGlb && !sceneMagasin);                        // scène atelier : portail coulissant de maison (modèle Blender) à côté de la maquette
    const GATE = { X: 2.4, Z: 0.5, TRAV: 1.7 };
    if (magasinGlb) magasinGlb.traverse(o => { if (o.name && !(o.name in pieces)) pieces[o.name] = o; });
    const piece = nom => pieces[nom];
    const PORTE = { X: 2.85, Z: 0.5 };                                          // scène magasin : porte automatique à côté de la maquette

    // ---------------------------------------------------------------- décor de la scène magasin : salle de vente carrelée, murs, enseigne, rayonnages, plafond lumineux
    if (magasin) {
      ctrl.maxDistance = 12;
      const toile = (l, h, f) => { const c = document.createElement('canvas'); c.width = l; c.height = h; f(c.getContext('2d'), l, h); const t = new T.CanvasTexture(c); t.encoding = T.sRGBEncoding; return t; };
      const carrelage = toile(256, 256, (g, l) => {
        g.fillStyle = '#ece8de'; g.fillRect(0, 0, l, l); g.fillStyle = '#d4cdbd'; g.fillRect(0, 0, 128, 128); g.fillRect(128, 128, 128, 128);
        for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(80,70,50,${Math.random() * .04})`; g.fillRect(Math.random() * l, Math.random() * l, 3, 3); }
        g.strokeStyle = 'rgba(95,88,70,.4)'; g.lineWidth = 2; g.strokeRect(0, 0, l, l);
        g.beginPath(); g.moveTo(128, 0); g.lineTo(128, 256); g.moveTo(0, 128); g.lineTo(256, 128); g.stroke();
      });
      carrelage.wrapS = carrelage.wrapT = T.RepeatWrapping; carrelage.repeat.set(12, 12);
      sol.scale.set(1.6, 1.6, 1);
      sol.material.map = carrelage; sol.material.roughness = 0.3; sol.material.metalness = 0.05; sol.material.needsUpdate = true;
      const mur = toile(64, 256, (g, l, h) => {                                // haut crème, soubassement vert sapin avec liseré
        g.fillStyle = '#f1e9d8'; g.fillRect(0, 0, l, h); g.fillStyle = '#1f5f45'; g.fillRect(0, h * 0.68, l, h * 0.32);
        g.fillStyle = '#e7c35a'; g.fillRect(0, h * 0.68 - 4, l, 5);
      });
      const matMur = new T.MeshStandardMaterial({ map: mur, roughness: 0.9 });
      const fond = new T.Mesh(new T.PlaneGeometry(16, 3.4), matMur); fond.position.set(1.6, 1.7, -1.05); scene.add(fond);
      const gauche = new T.Mesh(new T.PlaneGeometry(10, 3.4), matMur); gauche.rotation.y = Math.PI / 2; gauche.position.set(-6.4, 1.7, 3.9); scene.add(gauche);
      const droite = new T.Mesh(new T.PlaneGeometry(10, 3.4), matMur); droite.rotation.y = -Math.PI / 2; droite.position.set(9.6, 1.7, 3.9); scene.add(droite);
      // éclairage plus chaud, ambiance de magasin
      ambiance.color.set(0xfff4e2); ambiance.groundColor.set(0xb9ab92);
    } else {
      // décor de l'atelier : sol clair avec marquage jaune, mur bleu CFA et gris clair, enseigne, deux plantes (sobre, pour ne pas distraire)
      const toile = (l, h, f) => { const c = document.createElement('canvas'); c.width = l; c.height = h; f(c.getContext('2d'), l, h); const t = new T.CanvasTexture(c); t.encoding = T.sRGBEncoding; return t; };
      const dalles = toile(256, 256, (g, l) => {                              // sol d'atelier : dalle de béton lissé, joints de retrait
        g.fillStyle = '#bcbcb6'; g.fillRect(0, 0, l, l);
        for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(${Math.random() < .5 ? '60,60,55' : '230,230,220'},${0.03 + Math.random() * .05})`; g.beginPath(); g.arc(Math.random() * l, Math.random() * l, 8 + Math.random() * 30, 0, 7); g.fill(); }
        for (let i = 0; i < 1500; i++) { g.fillStyle = `rgba(${Math.random() < .5 ? '0,0,0' : '255,255,255'},${Math.random() * .07})`; g.fillRect(Math.random() * l, Math.random() * l, 2, 2); }
        g.strokeStyle = 'rgba(60,60,55,.55)'; g.lineWidth = 3; g.strokeRect(0, 0, l, l);
      });
      dalles.wrapS = dalles.wrapT = T.RepeatWrapping; dalles.repeat.set(12, 12);
      sol.scale.set(1.6, 1.6, 1); sol.material.map = dalles; sol.material.roughness = 0.55; sol.material.needsUpdate = true;
      const mur = toile(256, 512, (g, l, h) => {                              // mur en panneaux de contreplaqué (1,22 × 2,44 m) vissés
        g.fillStyle = '#d4aa70'; g.fillRect(0, 0, l, h);
        for (let i = 0; i < 70; i++) {                                         // veinage du bois
          const x = Math.random() * l, y0 = Math.random() * h;
          g.strokeStyle = `rgba(${Math.random() < .5 ? '120,80,40' : '240,205,150'},${0.12 + Math.random() * .18})`; g.lineWidth = 1 + Math.random() * 2; g.beginPath(); g.moveTo(x, y0);
          for (let k = 1; k <= 6; k++) g.lineTo(x + Math.sin(k + i) * 6, y0 + k * 40);
          g.stroke();
        }
        g.strokeStyle = 'rgba(70,45,20,.8)'; g.lineWidth = 4; g.strokeRect(0, 0, l, h);   // joint entre panneaux
        g.fillStyle = '#6b6e70'; for (const x of [14, l - 14]) for (let y = 16; y < h; y += 96) { g.beginPath(); g.arc(x, y, 3.5, 0, 7); g.fill(); }
      });
      mur.wrapS = mur.wrapT = T.RepeatWrapping; mur.repeat.set(13.1, 1.4);
      const fond = new T.Mesh(new T.PlaneGeometry(16, 3.4), new T.MeshStandardMaterial({ map: mur, roughness: 0.85 })); fond.position.set(0, 1.7, -1.05); scene.add(fond);
      const enseigne = new T.Mesh(new T.PlaneGeometry(3.6, 0.5), new T.MeshStandardMaterial({
        roughness: 0.5, metalness: 0.2, map: toile(1024, 142, (g, l, h) => {
          g.fillStyle = '#2c3135'; g.fillRect(0, 0, l, h); g.strokeStyle = '#8f969c'; g.lineWidth = 6; g.strokeRect(8, 8, l - 16, h - 16);
          g.fillStyle = '#f2c230'; g.font = '700 74px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('ATELIER D\u2019ÉLECTRICITÉ', l / 2, h / 2 + 3);
        })
      }));
      enseigne.position.set(0, 2.72, -1.03); scene.add(enseigne);
      const jaune = new T.MeshStandardMaterial({ color: 0xffd707, roughness: 0.6 });
      for (const [w, d, x, z] of [[3.9, 0.06, 0, -0.55], [3.9, 0.06, 0, 1.35], [0.06, 1.9, -1.95, 0.4], [0.06, 1.9, 1.95, 0.4]]) { const m = new T.Mesh(new T.BoxGeometry(w, 0.004, d), jaune); m.position.set(x, 0.003, z); scene.add(m); }   // marquage au sol de la zone de travail
      for (const x of [-4.6, 6.4]) {                                          // plantes vertes
        const pot = new T.Mesh(new T.CylinderGeometry(0.14, 0.1, 0.3, 20), new T.MeshStandardMaterial({ color: 0xc1693a, roughness: 0.8 })); pot.position.set(x, 0.15, 0.2); scene.add(pot);
        for (const [dx, dy, dz, r] of [[0, 0.5, 0, 0.2], [-0.1, 0.36, 0.06, 0.13], [0.1, 0.42, -0.05, 0.15], [0.02, 0.66, 0.03, 0.12]]) {
          const f = new T.Mesh(new T.SphereGeometry(r, 14, 10), new T.MeshStandardMaterial({ color: 0x3f9a53, roughness: 0.8 })); f.position.set(x + dx, dy + 0.15, 0.2 + dz); scene.add(f);
        }
      }
      // coin outillage à gauche : établi en bois avec étau et caisse à outils, panneau perforé avec les outils accrochés
      const bois = new T.MeshStandardMaterial({ color: 0xc9975a, roughness: 0.8 }), pied = new T.MeshStandardMaterial({ color: 0x6f767c, roughness: 0.4, metalness: 0.6 });
      const bx = (w, h, d, m, x, y, z) => { const o = new T.Mesh(new T.BoxGeometry(w, h, d), m); o.position.set(x, y, z); scene.add(o); return o; };
      bx(1.5, 0.06, 0.65, bois, -3.0, 0.92, -0.55);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) bx(0.06, 0.9, 0.06, pied, -3.0 + sx * 0.68, 0.45, -0.55 + sz * 0.26);
      bx(1.4, 0.04, 0.55, bois, -3.0, 0.25, -0.55);
      bx(0.14, 0.12, 0.14, new T.MeshStandardMaterial({ color: 0x2f5d8a, roughness: 0.5 }), -3.55, 1.01, -0.45);
      bx(0.4, 0.16, 0.2, new T.MeshStandardMaterial({ color: 0xc23a2e, roughness: 0.5 }), -2.8, 1.03, -0.5);
      bx(0.3, 0.025, 0.03, pied, -2.8, 1.125, -0.5);
      const panneauOutils = new T.Mesh(new T.PlaneGeometry(1.7, 1.0), new T.MeshStandardMaterial({ roughness: 0.8, map: toile(512, 300, (g, l, h) => {
        g.fillStyle = '#c9cdcf'; g.fillRect(0, 0, l, h);
        g.fillStyle = 'rgba(70,75,78,.55)'; for (let x = 8; x < l; x += 16) for (let y = 8; y < h; y += 16) { g.beginPath(); g.arc(x, y, 2, 0, 7); g.fill(); }
        const ombre = (f) => { g.save(); g.translate(5, 5); g.fillStyle = 'rgba(0,0,0,.18)'; f(); g.restore(); };
        const marteau = () => { g.fillStyle = '#8a5a2b'; g.fillRect(70, 70, 14, 150); g.fillStyle = '#4a4f54'; g.fillRect(44, 56, 66, 26); };
        const tournevis = (x, c) => () => { g.fillStyle = c; g.fillRect(x, 150, 18, 70); g.fillStyle = '#9aa1a6'; g.fillRect(x + 7, 80, 4, 72); };
        const pince = () => { g.strokeStyle = '#2f5d8a'; g.lineWidth = 12; g.beginPath(); g.moveTo(300, 210); g.lineTo(318, 130); g.moveTo(340, 210); g.lineTo(322, 130); g.stroke(); g.fillStyle = '#6f767c'; g.fillRect(306, 80, 28, 56); };
        const cle = () => { g.fillStyle = '#9aa1a6'; g.fillRect(410, 90, 16, 140); g.beginPath(); g.arc(418, 80, 24, 0, 7); g.fill(); g.fillStyle = '#c9cdcf'; g.fillRect(410, 56, 16, 28); };
        const metre = () => { g.fillStyle = '#f2c230'; g.beginPath(); g.arc(210, 150, 40, 0, 7); g.fill(); g.fillStyle = '#2c3135'; g.beginPath(); g.arc(210, 150, 14, 0, 7); g.fill(); };
        for (const f of [marteau, tournevis(150, '#c23a2e'), tournevis(180, '#2f5d8a'), metre, pince, cle]) { ombre(f); f(); }
      }) }));
      panneauOutils.position.set(-3.0, 1.75, -1.03); scene.add(panneauOutils);
      ambiance.color.set(0xfffaf0);
    }

    // ---------------------------------------------------------------- coffret industriel
    const tole = mat(0xc9cccc, { roughness: 0.55, metalness: 0.15 });
    const coffret = groupe(-0.82, 1.38, 0.0);
    const CW = 0.62, CH = 0.84, CD = 0.24;
    const rails = [0.232, 0.015, -0.198];
    if (atelier) {
      coffret.add(piece('coffret_coque'));       // coque, plaque de montage, porte ouverte, goulottes, rails DIN et bornier X1
    } else {
      boite(CW, CH, 0.01, tole, 0, 0, 0.005, coffret);
      boite(0.01, CH, CD, tole, -CW / 2, 0, CD / 2, coffret); boite(0.01, CH, CD, tole, CW / 2, 0, CD / 2, coffret);
      boite(CW, 0.01, CD, tole, 0, CH / 2, CD / 2, coffret); boite(CW, 0.01, CD, tole, 0, -CH / 2, CD / 2, coffret);
      boite(CW - 0.05, CH - 0.05, 0.004, mat(0xd8a24a, { metalness: 0.3, roughness: 0.5 }), 0, 0, 0.012, coffret);   // plaque de montage
      // porte ouverte (charnière à gauche)
      const charniere = groupe(-CW / 2, 0, CD, coffret);
      boite(CW, CH, 0.015, tole, CW / 2, 0, 0, charniere);
      boite(0.02, 0.1, 0.02, 0x2a3034, CW - 0.04, 0, 0.015, charniere);
      charniere.rotation.y = -1.95;
      // goulottes
      const goul = mat(0x9aa1a5, { roughness: 0.7 });
      for (const y of [0.34, 0.125, -0.095, -0.30]) boite(CW - 0.08, 0.045, 0.06, goul, 0, y, 0.044, coffret);
      for (const x of [-CW / 2 + 0.045, CW / 2 - 0.045]) boite(0.045, CH - 0.12, 0.06, goul, x, 0.02, 0.044, coffret);
      // rails DIN
      for (const y of rails) boite(CW - 0.16, 0.035, 0.008, mat(0xc0c5c8, { metalness: 0.7, roughness: 0.35 }), 0, y, 0.018, coffret);
    }

    const modulaire = mat(0xeeeeea, { roughness: 0.5 });
    function appareilModulaire(x, y, w, h, nom, parent = coffret) {
      const g = groupe(x, y, 0.022, parent);
      if (atelier && piece('app_' + nom)) g.add(piece('app_' + nom));          // boîtier, bornes, leviers et boutons modélisés dans Blender
      else {
        boite(w, h, 0.05, modulaire, 0, 0, 0.025, g);
        boite(w * 0.9, h * 0.35, 0.018, modulaire, 0, 0, 0.059, g);
        for (const yy of [h / 2 - 0.008, -h / 2 + 0.008]) for (let k = 0; k < Math.max(1, Math.round(w / 0.018)); k++)
          cylindre(0.0035, 0.004, 0x9a9a9a, -w / 2 + 0.009 + k * 0.018, yy, 0.052, g, 'z', 8);
      }
      if (nom) etiquette(nom, 0, h / 2 + 0.018, 0.07, g, 0.022);
      return g;
    }
    const fils = { bleu: mat(0x1f5fbf), marron: mat(0x6b3b1e), noir: mat(0x1a1a1a), gris: mat(0x8a8a8a), rouge: mat(0xc62828), vj: mat(0x3fa34d) };
    function filsVersGoulotte(g, w, h, yGoulHaut, yGoulBas, couleurs) {
      const n = couleurs.length;
      couleurs.forEach((c, i) => {
        const x = g.position.x - w / 2 + (i + 0.5) * w / n;
        chemin([[x, g.position.y + h / 2 - 0.006, 0.075], [x, yGoulHaut - 0.01, 0.07]], 0.0016, fils[c], 0.01, coffret);
        chemin([[x, g.position.y - h / 2 + 0.006, 0.075], [x, yGoulBas + 0.01, 0.07]], 0.0016, fils[c], 0.01, coffret);
      });
    }

    // rail 1 : disjoncteurs, LOGO!, DM8
    const r1 = rails[0];
    const Q0 = appareilModulaire(-0.19, r1, 0.036, 0.085, 'Q0');
    if (!atelier) boite(0.012, 0.022, 0.012, 0x2a3034, 0, 0.012, 0.074, Q0);                     // manette
    filsVersGoulotte(Q0, 0.036, 0.085, 0.34, 0.125, ['marron', 'bleu']);
    function disjMoteur(x, nom) {
      const g = appareilModulaire(x, r1, 0.045, 0.09, nom);
      let bouton, drapeau;
      if (atelier) {
        bouton = piece('bouton_' + nom); drapeau = piece('drapeau_' + nom);
      } else {
        bouton = groupe(0, 0.008, 0.07, g);
        cylindre(0.014, 0.012, 0x222222, 0, 0, 0, bouton, 'z');
        boite(0.02, 0.005, 0.006, 0x222222, 0, 0, 0.008, bouton);
        drapeau = boite(0.01, 0.006, 0.004, 0xd32f2f, 0, -0.03, 0.06, g);
      }
      drapeau.visible = false;
      filsVersGoulotte(g, 0.045, 0.09, 0.34, 0.125, ['marron', 'noir', 'gris']);
      return { g, bouton, drapeau };
    }
    const Q1M = disjMoteur(-0.135, 'Q1M'), Q2M = disjMoteur(-0.078, 'Q2M');
    cliquable(Q1M.g, 'Q1M'); cliquable(Q2M.g, 'Q2M');
    const F1 = appareilModulaire(-0.038, r1, 0.018, 0.085, 'F1');
    if (!atelier) boite(0.008, 0.018, 0.012, 0x2a3034, 0, 0.012, 0.074, F1);
    filsVersGoulotte(F1, 0.018, 0.085, 0.34, 0.125, ['rouge']);
    const canvasEcran = document.createElement('canvas'); canvasEcran.width = 256; canvasEcran.height = 160;
    const texEcran = new T.CanvasTexture(canvasEcran); texEcran.encoding = T.sRGBEncoding;
    if (modele === 'zelio') {
      // module Zelio Logic SR3B261 (8 pas de 17,5 mm) : bornes d'entrée en haut, écran + 6 touches, relais en bas
      const zelio = groupe(0.045, r1, 0.022, coffret);
      boite(0.124, 0.09, 0.045, mat(0xe4e6e5), 0, 0, 0.0225, zelio);
      boite(0.09, 0.05, 0.014, mat(0xe4e6e5), -0.008, 0.002, 0.052, zelio);
      const ecran3d = new T.Mesh(new T.PlaneGeometry(0.046, 0.026), new T.MeshBasicMaterial({ map: texEcran }));
      ecran3d.position.set(-0.024, 0.006, 0.0595); zelio.add(ecran3d);
      for (const [dx, dy, c] of [[0.014, 0.016, 0xf4f6f5], [0.025, 0.016, 0x9aa4a8], [0.036, 0.016, 0x3c9a55], [0.014, 0.004, 0x9aa4a8], [0.036, 0.004, 0x9aa4a8], [0.025, -0.008, 0x9aa4a8]])
        boite(0.008, 0.008, 0.003, c, dx - 0.008, dy, 0.06, zelio);
      plaque('Zelio Logic', 0.04, 0.008, -0.024, -0.016, 0.0595, zelio, '#1C2226', '#e4e6e5');
      for (let k = 0; k < 9; k++) cylindre(0.0035, 0.004, 0x9a9a9a, -0.056 + k * 0.014, 0.037, 0.047, zelio, 'z', 8);
      for (let k = 0; k < 9; k++) cylindre(0.0035, 0.004, 0x9a9a9a, -0.056 + k * 0.014, -0.037, 0.047, zelio, 'z', 8);
      etiquette('Zelio SR3B261FU', 0, 0.064, 0.07, zelio, 0.022);
      filsVersGoulotte(zelio, 0.124, 0.09, 0.34, 0.125, ['rouge', 'bleu', 'gris', 'gris', 'gris', 'gris', 'gris', 'gris', 'gris']);
    } else {
      // module LOGO! avec écran (texture dessinée par l'application)
      const logo = groupe(0.03, r1, 0.022, coffret);
      if (global.LecteurGLB && global.MODULE_LOGO_GLB) {
        // module modélisé dans Blender (sources/maquette-logo/blender/) : mêmes cotes que la version en boîtes ci-dessous
        const module3d = global.LecteurGLB.lire(global.MODULE_LOGO_GLB, T, {
          surMatiere: nom => nom === 'ecran_lcd' ? new T.MeshBasicMaterial({ map: texEcran }) : undefined,   // l'appli dessine l'écran
        });
        module3d.traverse(m => { if (m.isMesh && m.name === 'ecran') global.LecteurGLB.uvPlan(T, m); });
        logo.add(module3d);
      } else {
        boite(0.072, 0.09, 0.045, mat(0xdcdedd), 0, 0, 0.0225, logo);
        boite(0.072, 0.052, 0.014, mat(0xdcdedd), 0, 0, 0.052, logo);
        const ecran3d = new T.Mesh(new T.PlaneGeometry(0.04, 0.025), new T.MeshBasicMaterial({ map: texEcran }));
        ecran3d.position.set(-0.008, 0.004, 0.0595); logo.add(ecran3d);
        for (const [dx, dy] of [[0.022, 0.012], [0.022, -0.004], [0.016, 0.004], [0.028, 0.004]]) boite(0.005, 0.005, 0.003, 0x8e989c, dx, dy, 0.06, logo);
        plaque('LOGO!', 0.03, 0.008, -0.016, -0.019, 0.0595, logo, '#1C2226', '#dcdedd');
        for (let k = 0; k < 4; k++) cylindre(0.0035, 0.004, 0x9a9a9a, -0.027 + k * 0.018, 0.037, 0.047, logo, 'z', 8);
        for (let k = 0; k < 4; k++) cylindre(0.0035, 0.004, 0x9a9a9a, -0.027 + k * 0.018, -0.037, 0.047, logo, 'z', 8);
      }
      etiquette('LOGO! 230RCE', 0, 0.064, 0.07, logo, 0.022);
      filsVersGoulotte(logo, 0.072, 0.09, 0.34, 0.125, ['rouge', 'bleu', 'gris', 'gris', 'gris', 'gris']);
      const dm8 = appareilModulaire(0.095, r1, 0.036, 0.09, 'DM8');
      filsVersGoulotte(dm8, 0.036, 0.09, 0.34, 0.125, ['gris', 'gris', 'gris']);
    }

    // rail 2 : contacteurs + relais thermique
    const r2 = rails[1];
    function contacteur(x, nom) {
      const g = groupe(x, r2, 0.022, coffret);
      let temoin;
      if (atelier) {
        const c = piece('contacteur').clone(true); g.add(c);                      // un modèle, cloné pour chaque contacteur
        temoin = c.getObjectByName('temoin');
      } else {
        boite(0.045, 0.08, 0.075, mat(0x5b6266), 0, 0, 0.0375, g);
        boite(0.04, 0.05, 0.012, mat(0x4a5054), 0, 0, 0.081, g);
        temoin = boite(0.012, 0.012, 0.006, mat(0xf2f2ee), 0, 0.006, 0.089, g);
        boite(0.016, 0.03, 0.002, mat(0x222222), 0, 0, 0.0875, g);
        for (const yy of [0.034, -0.034]) for (let k = 0; k < 3; k++) cylindre(0.004, 0.004, 0x9a9a9a, -0.014 + k * 0.014, yy, 0.077, g, 'z', 8);
      }
      etiquette(nom, 0, 0.058, 0.09, g, 0.022);
      filsVersGoulotte(g, 0.045, 0.08, 0.125, -0.095, ['noir', 'noir', 'noir']);
      return { g, temoin };
    }
    const KM1 = contacteur(-0.17, 'KM1'), KM2 = contacteur(-0.112, 'KM2');
    boite(0.012, 0.012, 0.03, 0x4a5054, -0.141, r2, 0.04, coffret);           // verrouillage mécanique
    const F2 = groupe(-0.055, r2 - 0.012, 0.022, coffret);
    let boutonF2, drapeauF2;
    if (atelier) {
      F2.add(piece('relais_f2'));
      boutonF2 = piece('bouton_F2'); drapeauF2 = piece('drapeau_F2');
    } else {
      boite(0.045, 0.055, 0.06, mat(0x5b6266), 0, 0, 0.03, F2);
      boutonF2 = cylindre(0.006, 0.01, 0x1f5fbf, 0.01, 0.01, 0.065, F2, 'z');
      drapeauF2 = boite(0.012, 0.008, 0.004, 0xd32f2f, -0.01, -0.012, 0.062, F2);
    }
    drapeauF2.visible = false;
    etiquette('F2', 0, 0.045, 0.07, F2, 0.022);
    cliquable(F2, 'I5');
    const KM3 = contacteur(0.02, 'KM3'), KM4 = contacteur(0.078, 'KM4');
    boite(0.012, 0.012, 0.03, 0x4a5054, 0.049, r2, 0.04, coffret);

    // rail 3 : bornier X1
    const r3 = rails[2];
    for (let k = 0; k < 30; k++) {
      const c = k === 0 || k === 15 ? 0x3fa34d : (k === 1 || k === 16 ? 0x1f5fbf : 0x8a8f93);
      if (!atelier) boite(0.0075, 0.05, 0.045, mat(c), -0.12 + k * 0.0082, r3, 0.044, coffret);   // (avec le modèle Blender, les bornes sont dans la coque du coffret)
      chemin([[-0.12 + k * 0.0082, r3 + 0.02, 0.06], [-0.12 + k * 0.0082, -0.095 - 0.01, 0.06]], 0.0015, [fils.gris, fils.bleu, fils.noir, fils.marron][k % 4], 0.01, coffret);
    }
    etiquette('X1', -0.135, r3 + 0.04, 0.08, coffret, 0.022);
    etiquette('Coffret', 0, CH / 2 + 0.04, 0.12, coffret, 0.04);

    // ---------------------------------------------------------------- pupitre de commande
    const pupitre = groupe(-0.12, 1.22, 0.0);
    if (atelier) pupitre.add(piece('pupitre_coque'));
    else boite(0.32, 0.25, 0.1, mat(0xc9cccc, { roughness: 0.5 }), 0, 0, 0.05, pupitre);
    const facePup = 0.101;
    function bouton(x, y, couleur, texte, cmd) {
      const g = groupe(x, y, facePup, pupitre);
      let tete;
      if (atelier) {
        const rouge = couleur === 0xc62828;
        const b = piece(rouge ? 'bouton_rouge' : 'bouton_vert').clone(true); g.add(b);       // bague + poussoir mobile
        tete = b.getObjectByName(rouge ? 'tete_rouge' : 'tete_vert');
      } else {
        cylindre(0.024, 0.008, mat(0xb0b5b7, { metalness: 0.6, roughness: 0.3 }), 0, 0, 0.004, g, 'z');
        tete = cylindre(0.017, 0.016, mat(couleur, { roughness: 0.35 }), 0, 0, 0.014, g, 'z');
      }
      plaque(texte, 0.056, 0.024, 0, -0.04, 0.001, g);
      cliquable(g, cmd);
      return tete;
    }
    function voyant(x, y, couleur, texte) {
      const g = groupe(x, y, facePup, pupitre);
      let m;
      if (atelier) {
        const vert = couleur === 0x2eb85c;
        g.add(piece(vert ? 'voyant_H1' : 'voyant_H2').clone(true));
        m = vert ? mDomeH1 : mDomeH2;                                                        // matériau animé (allumé / éteint)
      } else {
        cylindre(0.022, 0.008, mat(0xb0b5b7, { metalness: 0.6, roughness: 0.3 }), 0, 0, 0.004, g, 'z');
        m = new T.MeshStandardMaterial({ color: couleur, roughness: 0.3, emissive: couleur, emissiveIntensity: 0.05, transparent: true, opacity: 0.85 });
        const dome = new T.Mesh(new T.SphereGeometry(0.016, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), m);
        dome.rotation.x = Math.PI / 2; dome.position.z = 0.008; g.add(dome);
      }
      plaque(texte, 0.056, 0.024, 0, -0.04, 0.001, g);
      return m;
    }
    const H1 = voyant(-0.1, 0.06, 0x2eb85c, 'H1 MARCHE\nQ3');
    const H2 = voyant(0, 0.06, 0xe5372b, 'H2 DÉFAUT\nQ4');
    const teteS1 = bouton(-0.1, -0.05, 0x2e8a5c, 'S1 AVANT\nI1', 'I1');
    const teteS2 = bouton(0, -0.05, 0x2e8a5c, 'S2 ARRIÈRE\nI2', 'I2');
    const teteS3 = bouton(0.1, -0.05, 0xc62828, 'S3 ARRÊT\nI3', 'I3');
    // arrêt d'urgence coup de poing
    const au = groupe(0.1, 0.06, facePup, pupitre);
    let champignon;
    if (atelier) {
      au.add(piece('arret_urgence'));                                                        // collerette jaune + coup de poing mobile
      champignon = piece('champignon');
    } else {
      cylindre(0.034, 0.003, mat(0xf2c200), 0, 0, 0.002, au, 'z');
      champignon = groupe(0, 0, 0, au);
      cylindre(0.009, 0.022, mat(0x8a1c1c), 0, 0, 0.012, champignon, 'z');
      const tetAU = new T.Mesh(new T.SphereGeometry(0.024, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2.4), mat(0xd32f2f, { roughness: 0.3 }));
      tetAU.rotation.x = Math.PI / 2; tetAU.position.z = 0.018; tetAU.scale.set(1, 0.6, 1); champignon.add(tetAU);
    }
    plaque('S0 AU\nI4', 0.056, 0.024, 0, -0.045, 0.001, au);
    cliquable(au, 'I4');
    etiquette('Pupitre', 0, 0.16, 0.11, pupitre, 0.04);

    // ---------------------------------------------------------------- détecteur, crépusculaire, BP éclairage
    const det = groupe(0.3, 2.31, 0.4);
    if (atelier) det.add(piece('detecteur'));                                                // plateau, dôme et LED (matériau animé par la page)
    else {
      cylindre(0.045, 0.02, mat(0xf4f4f2), 0, -0.03, 0, det);
      const domeDet = new T.Mesh(new T.SphereGeometry(0.035, 20, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), mat(0xf7f7f5, { roughness: 0.25 }));
      domeDet.position.y = -0.04; det.add(domeDet);
      const led = new T.Mesh(new T.SphereGeometry(0.005, 8, 6), ledDet); led.position.set(0, -0.06, 0.028); det.add(led);
    }
    cliquable(det, 'I10');
    etiquette('B2 · ' + R('I10'), 0, 0.04, 0, det, 0.035);

    const crep = groupe(1.12, 1.98, 0);
    if (atelier) crep.add(piece('crepusculaire'));
    else {
      boite(0.07, 0.1, 0.05, mat(0xe9ebea), 0, 0, 0.025, crep);
      const domeCrep = new T.Mesh(new T.SphereGeometry(0.02, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), mDomeCrep);
      domeCrep.position.set(0, 0.05, 0.025); crep.add(domeCrep);
    }
    cliquable(crep, 'I11');
    etiquette('B3 · ' + R('I11'), 0, 0.1, 0.03, crep, 0.035);

    const s5 = groupe(1.12, 1.45, 0);
    let teteS5;
    if (atelier) {
      s5.add(piece('s5'));
      teteS5 = piece('s5_tete');
    } else {
      boite(0.085, 0.085, 0.055, mat(0x8f969c), 0, 0, 0.0275, s5);
      boite(0.065, 0.065, 0.006, mat(0xa9b0b5), 0, 0, 0.058, s5);
      teteS5 = boite(0.04, 0.04, 0.008, mat(0xe9ebea), 0, 0, 0.064, s5);
    }
    cliquable(s5, 'I12');
    etiquette('S5 · ' + R('I12'), 0, 0.075, 0.03, s5, 0.035);

    // ---------------------------------------------------------------- luminaires
    const luminaires = [];
    for (const x of [-0.45, 0.6]) {
      const g = groupe(x, 2.08, 0.4);
      for (const dx of [-0.25, 0.25]) chemin([[dx, 0.02, 0], [dx, 0.23, 0]], 0.002, mat(0x777777), 0.01, g);
      if (atelier) g.add(piece('luminaire').clone(true));                                  // boîtier, embouts et diffuseur (matériau partagé, allumé par Q8)
      else {
        boite(0.62, 0.035, 0.08, mat(0xeeeeec), 0, 0.01, 0, g);
        boite(0.6, 0.012, 0.07, mDiff, 0, -0.012, 0, g);
      }
      const lum = new T.PointLight(0xfff1d0, 0, 3.2, 1.6); lum.position.set(0, -0.15, 0.05); g.add(lum);
      luminaires.push({ mDiff, lum });
    }
    etiquette('E1-E2 · Q8', 0.08, 2.15, 0.4, scene, 0.04);

    // ---------------------------------------------------------------- moteur M1 deux sens
    const table = groupe(magasin ? 0.62 : 0.5, 0, 0.32);                                   // scène magasin : pas de moteur visible, seul le tapis (repère de l'étiquette de sens)
    if (!magasin) table.scale.setScalar(2);                                              // moteur et table agrandis (plus lisibles à côté du panneau)
    const moteur = groupe(magasin ? 0 : -0.02, magasin ? 0.82 : 0.5, 0, table);
    let disque;
    if (atelier) {
      disque = piece('disque');                  // à chercher avant de déplacer la table dans la scène
      if (!magasin) table.add(piece('table')); // table + moteur + disque modélisés dans Blender (le moteur est à (-0.02, 0.5, 0) dans la table)
    } else {
      boite(0.46, 0.03, 0.3, acier, 0, 0.38, 0, table);
      for (const [x, z] of [[-0.2, -0.12], [0.2, -0.12], [-0.2, 0.12], [0.2, 0.12]]) boite(0.03, 0.38, 0.03, acier, x, 0.19, z, table);
      const carcasse = mat(0x3d6f9c, { roughness: 0.45, metalness: 0.3 });
      cylindre(0.08, 0.2, carcasse, 0, 0, 0, moteur, 'x', 32);
      for (let k = 0; k < 14; k++) {
        const a = (k / 14) * Math.PI * 2;
        const ail = boite(0.18, 0.012, 0.004, carcasse, 0, Math.sin(a) * 0.084, Math.cos(a) * 0.084, moteur);
        ail.rotation.x = -a;
      }
      cylindre(0.078, 0.06, mat(0x2f5a80), -0.13, 0, 0, moteur, 'x', 32);              // capot de ventilateur
      for (let k = 0; k < 6; k++) cylindre(0.079, 0.004, mat(0x24425e), -0.105 - k * 0.009, 0, 0, moteur, 'x', 32);
      boite(0.07, 0.045, 0.07, carcasse, 0.01, 0.1, 0, moteur);                         // boîte à bornes
      for (const [x, z] of [[-0.07, -0.06], [0.07, -0.06], [-0.07, 0.06], [0.07, 0.06]]) boite(0.04, 0.05, 0.03, carcasse, x, -0.08, z, moteur);
      cylindre(0.012, 0.07, mat(0xb8bec2, { metalness: 0.8, roughness: 0.3 }), 0.13, 0, 0, moteur, 'x');
      disque = groupe(0.17, 0, 0, moteur);
      const texDisque = (() => {
        const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
        for (let k = 0; k < 4; k++) { g.fillStyle = k % 2 ? '#f2f2ee' : '#d32f2f'; g.beginPath(); g.moveTo(64, 64); g.arc(64, 64, 64, k * Math.PI / 2, (k + 1) * Math.PI / 2); g.fill(); }
        const t = new T.CanvasTexture(c); t.encoding = T.sRGBEncoding; return t;
      })();
      const roue = new T.Mesh(new T.CylinderGeometry(0.075, 0.075, 0.012, 40), [mat(0x888888), new T.MeshStandardMaterial({ map: texDisque }), new T.MeshStandardMaterial({ map: texDisque })]);
      roue.rotation.z = Math.PI / 2; disque.add(roue);
      plaque('M1 3~', 0.05, 0.016, 0.01, 0, 0.0855, moteur, '#ffffff', '#2f5a80');
    }
    // flèche courbe au-dessus du disque, dans son plan : indique le sens de rotation (visible quand le moteur tourne)
    // repère local : x vers la droite, y vers le haut vu depuis le disque ; marche avant = sens horaire
    const flecheRot = groupe(0.19, 0, 0, moteur);
    flecheRot.rotation.y = Math.PI / 2;
    const plan = groupe(0, 0, 0, flecheRot);                         // miroir (scale.x = -1) pour la marche arrière
    const mFleche = new T.MeshStandardMaterial({ color: 0x1e9e4a, emissive: 0x1e9e4a, emissiveIntensity: 0.5, roughness: 0.4, side: T.DoubleSide });
    const R_FL = 0.1, A0 = Math.PI / 6, A1 = Math.PI * 5 / 6;             // arc de 30° à 150° (haut du disque)
    const arc = new T.Mesh(new T.TorusGeometry(R_FL, 0.006, 8, 32, A1 - A0), mFleche);
    arc.rotation.z = A0; plan.add(arc);
    const pointe = new T.Mesh(new T.ConeGeometry(0.016, 0.034, 16), mFleche);
    pointe.position.set(R_FL * Math.cos(A0), R_FL * Math.sin(A0), 0);
    pointe.rotation.z = A0 + Math.PI;                                // pointe tangente, tournée vers le sens horaire
    plan.add(pointe);
    flecheRot.visible = false;
    let fleche = etiquette((magasin ? 'Tapis · ' : 'M1 · ') + 'arrêt', 0, 0.2, 0, moteur, 0.04);
    fleche.userData.texte = 'arrêt';

    // ---------------------------------------------------------------- portail coulissant
    const portail = groupe(magasin ? PORTE.X : maison ? GATE.X : 0, 0, magasin ? PORTE.Z : maison ? GATE.Z : 0.78);
    if (!magasin && !maison) portail.scale.setScalar(1.8);                                            // portail agrandi
    let vantail, levierFerme, levierOuvert, teteS4, battants = null;
    if (magasin) {
      // porte automatique de magasin à deux battants coulissants (modèle Blender « porte_magasin ») : cellules sur potelets, bouton S4 sur le montant, fins de course dans le bandeau
      portail.add(piece('porte_magasin'));
      battants = [piece('battant_g'), piece('battant_d')];
      levierFerme = piece('porte_levier_ferme'); levierOuvert = piece('porte_levier_ouvert');
      cliquable(piece('porte_cellule_1'), 'I9'); cliquable(piece('porte_cellule_2'), 'I9');
      teteS4 = piece('porte_s4_tete'); cliquable(piece('porte_s4'), 'I6');
      vantail = battants[1];
      etiquette('M2 · porte', 0, 2.64, 0.1, portail, 0.035);
      etiquette('SQ2 · I8', -0.95, 2.52, 0.12, portail, 0.033);
      etiquette('SQ1 · I7', 0.95, 2.52, 0.12, portail, 0.033);
      etiquette('S4 · I6', 1.265, 1.22, 0.1, portail, 0.033);
    } else if (maison) {
      // portail coulissant de maison (modèle Blender « portail_maison ») : piliers en pierre, vantail vert, clôture, cellules sur les piliers, bouton S4 et feu orange
      portail.add(piece('portail_maison'));
      vantail = piece('maison_vantail');
      levierFerme = piece('maison_levier_ferme'); levierOuvert = piece('maison_levier_ouvert');
      cliquable(piece('maison_cellule_1'), 'I9'); cliquable(piece('maison_cellule_2'), 'I9');
      teteS4 = piece('maison_s4_tete'); cliquable(piece('maison_s4'), 'I6');
      etiquette('M2 portail', 1.95, 0.8, -0.22, portail, 0.035);
      etiquette('SQ2 · I8', 0.3, 0.3, -0.035, portail, 0.033);
      etiquette('SQ1 · I7', 3.3, 0.3, -0.035, portail, 0.033);
      etiquette('S4 · I6', 0, 1.28, 0.1, portail, 0.033);
    } else if (atelier) {
      // rail, poteaux, vantail, moteur, fins de course, cellules, feu et bouton S4 modélisés dans Blender
      vantail = piece('vantail'); levierFerme = piece('levier_ferme'); levierOuvert = piece('levier_ouvert');
      cliquable(piece('cellule_1'), 'I9'); cliquable(piece('cellule_2'), 'I9');
      teteS4 = piece('s4_tete'); cliquable(piece('s4'), 'I6');
      portail.add(piece('portail'));
      etiquette('M2 portail', 1.0, 0.28, -0.1, portail, 0.035);
      etiquette('SQ2 · I8', 0.34, 0.13, -0.045, portail, 0.033);
      etiquette('SQ1 · I7', 0.92, 0.13, -0.045, portail, 0.033);
      etiquette('S4 · I6', 0.32, 0.375, 0.12, portail, 0.033);
    } else {
      boite(1.3, 0.012, 0.03, mat(0x6f767c, { metalness: 0.5 }), 0.9, 0.006, 0, portail);          // rail au sol
      const poteau = (x) => boite(0.05, 0.42, 0.05, mat(0x3a4146, { metalness: 0.4 }), x, 0.21, 0.07, portail);
      poteau(0.32); poteau(0.94);
      vantail = groupe(0.355, 0.03, 0, portail);
      const fer = mat(0x2e6b4f, { metalness: 0.35, roughness: 0.5 });
      boite(0.55, 0.025, 0.02, fer, 0.275, 0.0125, 0, vantail); boite(0.55, 0.025, 0.02, fer, 0.275, 0.33, 0, vantail);
      for (let k = 0; k <= 11; k++) boite(0.012, 0.32, 0.012, fer, 0.006 + k * 0.0489, 0.17, 0, vantail);
      for (const x of [0.04, 0.5]) cylindre(0.018, 0.012, mat(0x222222), x, -0.012, 0, vantail, 'z');
      boite(0.03, 0.015, 0.02, mat(0xf2b705), 0.012, 0.0, -0.025, vantail);                          // came
      // moteur de portail
      const motPortail = groupe(1.0, 0, -0.1, portail);
      boite(0.14, 0.2, 0.12, mat(0xe9ebea), 0, 0.1, 0, motPortail); boite(0.14, 0.03, 0.12, mat(0x8f969c), 0, 0.215, 0, motPortail);
      etiquette('M2 portail', 0, 0.28, 0, motPortail, 0.035);
      // fins de course à galet
      function finDeCourse(x, nom) {
        const g = groupe(x, 0, -0.045, portail);
        boite(0.035, 0.05, 0.03, mat(0xd8a24a), 0, 0.025, 0, g);
        const levier = groupe(0, 0.05, 0, g);
        boite(0.004, 0.045, 0.004, mat(0x666666), 0, 0.022, 0, levier);
        cylindre(0.008, 0.01, mat(0x222222), 0, 0.045, 0, levier, 'z');
        etiquette(nom, 0, 0.13, 0, g, 0.033);
        return levier;
      }
      levierFerme = finDeCourse(0.34, 'SQ2 · I8'); levierOuvert = finDeCourse(0.92, 'SQ1 · I7');
      // cellule photoélectrique
      for (const x of [0.32, 0.94]) { const c = boite(0.04, 0.07, 0.035, mat(0x2a3034), x, 0.12, 0.115, portail); cliquable(c, 'I9'); }
      // feu orange
      const feu = new T.Mesh(new T.CylinderGeometry(0.03, 0.035, 0.07, 20), mFeu); feu.position.set(0.94, 0.46, 0.07); portail.add(feu);
      // bouton portail sur le poteau gauche
      const s4 = groupe(0.32, 0.3, 0.1, portail);
      boite(0.055, 0.07, 0.03, mat(0x8f969c), 0, 0, 0, s4);
      teteS4 = cylindre(0.012, 0.012, mat(0x2e8a5c), 0, 0, 0.018, s4, 'z');
      cliquable(s4, 'I6');
      etiquette('S4 · I6', 0, 0.075, 0.02, s4, 0.033);
    }
    const faisceau = maison ? cylindre(0.002, 1.5, new T.MeshBasicMaterial({ color: 0xff3b30, transparent: true, opacity: 0.55 }), 0.875, 0.3, 0, portail, 'x', 6)
      : magasin
      ? cylindre(0.002, 1.35, new T.MeshBasicMaterial({ color: 0xff3b30, transparent: true, opacity: 0.55 }), 0, 0.12, 0.2, portail, 'x', 6)
      : cylindre(0.002, 0.58, new T.MeshBasicMaterial({ color: 0xff3b30, transparent: true, opacity: 0.55 }), 0.63, 0.12, 0.115, portail, 'x', 6);
    if (maison) etiquette('B1 · I9', 0.875, 0.6, 0, portail, 0.033);
    else if (magasin) etiquette(celluleSur === 'porte' ? 'B1 · ' + R('I9') : 'Cellule de la porte (non câblée)', 0, 0.55, 0.2, portail, 0.033);
    else etiquette('B1 · I9', 0.32, 0.2, 0.14, portail, 0.033);
    const obstacle = maison ? boite(0.3, 0.22, 0.3, mat(0xb98a55, { roughness: 0.9 }), 0.875, 0.11, 0.14, portail)
      : magasin ? boite(0.16, 0.14, 0.16, mat(0xb98a55, { roughness: 0.9 }), 0, 0.07, 0.2, portail)   // carton dans l'embrasure
      : boite(0.16, 0.14, 0.32, mat(0xb98a55, { roughness: 0.9 }), 0.6, 0.07, 0.1, portail);                     // carton
    obstacle.visible = false;
    const lumFeu = new T.PointLight(0xff9a1a, 0, magasin ? 2 : 1.2, 2); lumFeu.position.set(...(maison ? [0, 1.95, 0.12] : magasin ? [1.0, 2.55, 0.12] : [0.94, 0.5, 0.12])); portail.add(lumFeu);
    // zone de détection devant la porte : passer la souris (ou toucher) = quelqu'un passe devant le détecteur de présence (I10)
    let zonePres = null, zoneV = null;
    if (magasin) {
      zonePres = new T.Mesh(new T.PlaneGeometry(1.9, 1.0), new T.MeshBasicMaterial({ color: 0x2f7fd0, transparent: true, opacity: 0.12, depthWrite: false }));
      zonePres.rotation.x = -Math.PI / 2; zonePres.position.set(0, 0.03, 0.75); portail.add(zonePres);
      cliquable(zonePres, 'I10');
      zoneV = new T.Mesh(new T.PlaneGeometry(2.4, 2.1), new T.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })); zoneV.position.set(0, 1.05, 0.14); portail.add(zoneV);   // invisible : devant les battants
      etiquette('Détecteur ' + R('I10') + ' : passez la souris ici', 0, 0.12, 0.75, portail, 0.03);
    }
    if (maison) etiquette('H3 · Q7', 0, 2.1, 0, portail, 0.033); else if (magasin) etiquette('H3 · Q7', 1.0, 2.7, 0, portail, 0.033); else etiquette('H3 · Q7', 0.94, 0.55, 0.07, portail, 0.033);

    // ---------------------------------------------------------------- tapis roulant (scène magasin)
    // « avant » = vers la droite (cellule et butée jaune). Un article se pose en amont du sens de marche : à l'arrière si le tapis est à l'arrêt ou avance,
    // à l'avant s'il recule : on le voit avancer jusqu'à la cellule (ou s'en éloigner).
    const TP = { L: 0.8, HB: 0.45, VT: 0.18, XC: 0.32, DEMI: 0.05 };
    let tapis = null;
    if (magasin) {
      const g = groupe(0.62, 0, 0.32);
      g.scale.setScalar(1.5);                                         // tapis agrandi
      g.add(piece('tapis'));
      const rayures = []; for (let k = 0; k < 10; k++) rayures.push(piece('rayure_' + k));
      cliquable(piece('bande'), 'TAPIS'); cliquable(piece('tcellule_1'), 'TCELL'); cliquable(piece('tcellule_2'), 'TCELL');
      const faisceauT = cylindre(0.002, 0.3, new T.MeshBasicMaterial({ color: 0xff3b30, transparent: true, opacity: 0.6 }), TP.XC, TP.HB + 0.04, 0, piece('tapis'), 'z', 6);
      etiquette(celluleSur === 'tapis' ? 'B1 · ' + R('I9') : 'Cellule du tapis (non câblée)', TP.XC, TP.HB + 0.16, 0, g, 0.033);
      // flèche posée sur la bande : sens de marche (visible quand le tapis tourne), retournée en marche arrière
      const sh = new T.Shape();
      sh.moveTo(-0.17, -0.02); sh.lineTo(0.03, -0.02); sh.lineTo(0.03, -0.058); sh.lineTo(0.17, 0); sh.lineTo(0.03, 0.058); sh.lineTo(0.03, 0.02); sh.lineTo(-0.17, 0.02); sh.closePath();
      const mFlT = new T.MeshStandardMaterial({ color: 0x23c25b, emissive: 0x23c25b, emissiveIntensity: 0.7, roughness: 0.4, side: T.DoubleSide });
      const flT = groupe(-0.05, TP.HB + 0.006, 0, g);
      const flMesh = new T.Mesh(new T.ShapeGeometry(sh), mFlT); flMesh.rotation.x = -Math.PI / 2; flT.add(flMesh);
      flT.visible = false;
      tapis = { g, rayures, faisceau: faisceauT, pos: 0, articles: [], butee: 0, fleche: flT };
    }
    function poserArticle() {
      if (!tapis || tapis.articles.length >= 4) return;
      const a = etat.vitesse < -0.05 ? TP.L / 2 - 0.12 : -TP.L / 2 + 0.07;                    // en amont du sens de marche
      if (tapis.articles.some(x => Math.abs(x.a - a) < 0.11)) return;
      const m = piece('carton').clone(true); m.position.set(a, TP.HB + 0.035, 0); tapis.g.add(m);
      m.traverse(o => { o.userData.cmd = 'ART'; }); cliquables.push(m);
      tapis.articles.push({ a, m });
    }
    function retirerArticles() {
      if (!tapis) return;
      for (const x of tapis.articles) { tapis.g.remove(x.m); const i = cliquables.indexOf(x.m); if (i >= 0) cliquables.splice(i, 1); }
      tapis.articles = [];
    }
    const articleSurCellule = () => !!tapis && celluleSur === 'tapis' && tapis.articles.some(x => Math.abs(x.a - TP.XC) < TP.DEMI + 0.002);

    // ---------------------------------------------------------------- chemin de câbles + câbles + tubes IRL
    const fil = mat(0xa8adb0, { metalness: 0.8, roughness: 0.3 });
    const CX0 = -0.5, CX1 = 1.22, CY = 2.02, CZ = 0.07, CL = 0.1;
    for (let x = CX0; x <= CX1 + 1e-6; x += 0.05) {
      chemin([[x, CY + 0.045, CZ - CL / 2], [x, CY, CZ - CL / 2], [x, CY, CZ + CL / 2], [x, CY + 0.045, CZ + CL / 2]], 0.0012, fil, 0.004);
    }
    for (const [y, z] of [[CY, CZ - 0.025], [CY, CZ + 0.025], [CY, CZ], [CY + 0.045, CZ - CL / 2], [CY + 0.045, CZ + CL / 2], [CY + 0.022, CZ - CL / 2], [CY + 0.022, CZ + CL / 2]])
      chemin([[CX0, y, z], [CX1, y, z]], 0.0013, fil, 0.004);
    for (const x of [CX0 + 0.1, 0.4, CX1 - 0.1]) boite(0.03, 0.03, 0.1, acier, x, CY - 0.02, 0.035);
    etiquette('Chemin de câbles', 0.35, CY + 0.09, CZ, scene, 0.035);
    const gaine = mat(0x2b2f33, { roughness: 0.6 }), gaine2 = mat(0x5f666b, { roughness: 0.6 });
    const ct = (z) => CY + 0.008 + z;
    // depuis le haut du coffret vers le chemin de câbles
    for (const [i, dz] of [[0, -0.03], [1, -0.01], [2, 0.01], [3, 0.03]]) {
      const x = -0.68 + i * 0.05;
      chemin([[x, 1.8, 0.1], [x, ct(0), CZ + dz], [CX0 + 0.02 + i * 0.01, ct(0), CZ + dz]], 0.006, i % 2 ? gaine2 : gaine, 0.08);
    }
    for (const [x0, x1, dz, m] of [[CX0, 1.1, -0.03, gaine], [CX0, 0.65, -0.01, gaine2], [CX0, 0.3, 0.01, gaine], [CX0, 1.1, 0.03, gaine2]]) chemin([[x0, ct(0), CZ + dz], [x1, ct(0), CZ + dz]], 0.006, m);
    // descentes en tubes IRL
    irl([[1.1, ct(0), CZ - 0.03], [1.1, 2.06, 0.03], [1.1, 1.98, 0.03]]);                          // crépusculaire
    irl([[1.1, ct(0), CZ + 0.03], [1.16, ct(0), 0.03], [1.16, 1.5, 0.03]]);                         // BP éclairage
    irl([[0.3, ct(0), CZ + 0.01], [0.3, 2.31, 0.2], [0.3, 2.31, 0.37]]);                            // détecteur
    irl([[0.65, ct(0), CZ - 0.01], [0.65, 2.31, 0.2], [0.65, 2.31, 0.38]]);                          // luminaires
    irl([[-0.12, ct(0), CZ - 0.03], [-0.12, 1.35, 0.03]]);                                          // pupitre (dessus)
    // sorties basses du coffret : moteur et portail
    if (magasin) {                                                                                  // scène magasin : un tube vers le pied du tapis, un vers la porte
      irl([[-0.66, 0.96, 0.12], [-0.66, 0.3, 0.12], [0.1, 0.3, 0.12], [0.1, 0.3, 0.14]]);
      irl([[-0.58, 0.96, 0.16], [-0.58, 0.012, 0.16], [-0.58, 0.012, 0.66], [PORTE.X, 0.012, 0.66], [PORTE.X, 0.012, PORTE.Z + 0.12]]);
    } else {
      irl([[-0.66, 0.96, 0.12], [-0.66, 0.3, 0.12], [0.1, 0.3, 0.12], [0.1, 0.3, 0.1]]);
      irl([[-0.58, 0.96, 0.16], [-0.58, 0.012, 0.16], [-0.58, 0.012, 0.66], [maison ? GATE.X + 1.95 : 1.8, 0.012, 0.66], [maison ? GATE.X + 1.95 : 1.8, 0.012, maison ? GATE.Z - 0.1 : 0.62]]);
      chemin([[0.1, 0.3, 0.1], [0.1, 1.0, 0.15], [0.3, 1.0, 0.3]], 0.006, gaine);                             // câble moteur
    }
    etiquette('Tube IRL', -0.66, 0.62, 0.15, scene, 0.03);

    // ---------------------------------------------------------------- état physique
    const etat = {
      appuis: {}, au: false, f2: false, obstacle: false, presenceFin: 0, nuit: false,
      q1m: true, q2m: true, vitesse: 0, angle: 0, portail: 0, butee: 0, thermique: 0, collision: false, clignote: 0, km: {},
      alertes: new Set(),
    };
    const alerter = (cle, texte) => { if (!etat.alertes.has(cle)) { etat.alertes.add(cle); surAlerte(texte); } };

    function entrees() {
      const p = { I1: appuye('I1'), I2: appuye('I2'), I3: appuye('I3'), I6: appuye('I6'), I12: appuye('I12') };
      const v = {
        I1: p.I1, I2: p.I2, I3: !p.I3, I4: !etat.au, I5: !etat.f2, I6: p.I6,
        I7: etat.portail >= 0.995, I8: etat.portail <= 0.005, I9: !etat.obstacle && !articleSurCellule(),
        I10: performance.now() < etat.presenceFin, I11: etat.nuit, I12: p.I12,
      };
      const r = {};
      for (const k in v) r[R(k)] = v[k];
      return r;
    }

    // un pas de simulation physique (dt en ms de temps simulé)
    function pas(Q, dt) {
      const bobine = r => !!Q[r] && !etat.au;
      const km = { KM1: bobine('Q1'), KM2: bobine('Q2'), KM3: bobine('Q5'), KM4: bobine('Q6') };
      etat.km = km;
      // moteur M1
      if (etat.q1m && km.KM1 && km.KM2) {
        etat.q1m = false;
        alerter('cc1', 'Court-circuit : KM1 et KM2 sont fermés en même temps. Le disjoncteur moteur Q1M a déclenché (cliquez dessus pour le réarmer). Ajoutez un verrouillage entre les deux sens.');
      }
      if (!(km.KM1 && km.KM2)) etat.alertes.delete('cc1');
      const cible = etat.q1m ? (km.KM1 && !km.KM2 ? 1 : km.KM2 && !km.KM1 ? -1 : 0) : 0;
      const dv = dt / 900;
      etat.vitesse = cible > etat.vitesse ? Math.min(cible, etat.vitesse + dv) : Math.max(cible, etat.vitesse - dv);
      etat.angle += etat.vitesse * dt / 1000 * Math.PI * 2 * 1.4;
      if (etat.f2 && cible !== 0) {
        etat.thermique += dt;
        if (etat.thermique > 3000) alerter('th', 'Défaut thermique F2 : le moteur M1 est toujours alimenté. Le programme doit couper KM1 / KM2 quand I5 passe à 0.');
      } else { etat.thermique = 0; etat.alertes.delete('th'); }
      // tapis roulant : la bande entraîne les articles (vitesse du moteur × 0,18 m/s) jusqu'aux butées
      if (tapis) {
        const dx = etat.vitesse * TP.VT * dt / 1000, m1 = TP.L / 2 - 0.05, m0 = -TP.L / 2 + 0.05;
        tapis.pos += dx;
        let coince = false;
        for (const x of tapis.articles) { const n = x.a + dx; x.a = Math.max(m0, Math.min(m1, n)); if (x.a !== n) coince = true; }
        if (coince && Math.abs(etat.vitesse) > 0.5) { tapis.butee += dt; if (tapis.butee > 2500) alerter('tpb', 'Un article est bloqué en bout de tapis alors que le moteur tourne toujours. Utilisez la cellule pour arrêter le tapis.'); }
        else { tapis.butee = 0; etat.alertes.delete('tpb'); }
      }
      // portail
      if (etat.q2m && km.KM3 && km.KM4) {
        etat.q2m = false;
        alerter('cc2', 'Court-circuit : KM3 et KM4 sont fermés en même temps. Le disjoncteur Q2M du portail a déclenché (cliquez dessus pour le réarmer).');
      }
      if (!(km.KM3 && km.KM4)) etat.alertes.delete('cc2');
      const sens = etat.q2m ? (km.KM3 && !km.KM4 ? 1 : km.KM4 && !km.KM3 ? -1 : 0) : 0;
      let pos = etat.portail + sens * dt / COURSE_PORTAIL;
      if (etat.obstacle && sens < 0 && pos < BLOCAGE_OBSTACLE && etat.portail >= BLOCAGE_OBSTACLE - 0.001) {
        pos = BLOCAGE_OBSTACLE;
        alerter('col', 'Collision : le portail se ferme sur l\'obstacle ! La cellule B1 (I9) doit arrêter la fermeture ou faire rouvrir le portail.');
      } else if (sens >= 0) etat.alertes.delete('col');
      const enButee = (sens > 0 && pos >= 1) || (sens < 0 && pos <= 0) || (sens < 0 && etat.obstacle && pos <= BLOCAGE_OBSTACLE);
      etat.portail = Math.max(0, Math.min(1, pos));
      if (enButee) { etat.butee += dt; if (etat.butee > 2000) alerter('but', 'Le moteur du portail force en butée : utilisez les fins de course SQ1 (I7) et SQ2 (I8) pour couper KM3 / KM4.'); }
      else { etat.butee = 0; etat.alertes.delete('but'); }
      etat.clignote += dt;
      etat.Q = Q;
    }

    // ---------------------------------------------------------------- mise à jour de l'affichage 3D
    function majVisuel() {
      const Q = etat.Q || {};
      const p = { I1: appuye('I1'), I2: appuye('I2'), I3: appuye('I3'), I6: appuye('I6'), I12: appuye('I12') };
      teteS1.position.z = p.I1 ? 0.008 : 0.014; teteS2.position.z = p.I2 ? 0.008 : 0.014; teteS3.position.z = p.I3 ? 0.008 : 0.014;
      teteS4.position.z = p.I6 ? 0.012 : 0.018; teteS5.position.z = p.I12 ? 0.059 : 0.064;
      champignon.position.z = etat.au ? -0.008 : 0;
      H1.emissiveIntensity = Q.Q3 ? 2.2 : 0.05; H2.emissiveIntensity = Q.Q4 ? 2.2 : 0.05;
      for (const [k, c] of [['KM1', KM1], ['KM2', KM2], ['KM3', KM3], ['KM4', KM4]]) c.temoin.position.y = etat.km[k] ? -0.008 : 0.006;
      for (const [d, ok] of [[Q1M, etat.q1m], [Q2M, etat.q2m]]) { d.bouton.rotation.z = ok ? 0 : -Math.PI / 4; d.drapeau.visible = !ok; }
      drapeauF2.visible = etat.f2; boutonF2.position.z = etat.f2 ? 0.072 : 0.065;
      disque.rotation.x = -etat.angle;                          // rotation autour de l'arbre (axe x) ; vu depuis le disque : avant = sens horaire ↻
      flecheRot.visible = !magasin && Math.abs(etat.vitesse) > 0.05;
      plan.scale.x = etat.vitesse < 0 ? -1 : 1;
      const sens = magasin ? (etat.vitesse > 0.05 ? 'AVANCE →' : etat.vitesse < -0.05 ? 'RECULE ←' : 'arrêt')
        : (etat.vitesse > 0.05 ? 'AVANT ↻' : etat.vitesse < -0.05 ? 'ARRIÈRE ↺' : 'arrêt');
      if (fleche.userData.texte !== sens) {                     // étiquette du sens de rotation, refaite à chaque changement
        const neuf = etiquette((magasin ? 'Tapis · ' : 'M1 · ') + sens, 0, 0.2, 0, moteur, 0.04, sens === 'arrêt' ? 'rgba(28,34,38,.82)' : 'rgba(30,125,58,.9)');
        neuf.userData.texte = sens; neuf.visible = fleche.visible;
        moteur.remove(fleche); etiquettes.splice(etiquettes.indexOf(fleche), 1);
        fleche = neuf;
      }
      if (tapis) {
        tapis.rayures.forEach((r, k) => { r.position.x = -TP.L / 2 + ((((k * TP.L / 10 + tapis.pos) % TP.L) + TP.L) % TP.L); });
        for (const x of tapis.articles) x.m.position.x = x.a;
        tapis.faisceau.visible = !articleSurCellule();
        tapis.fleche.visible = Math.abs(etat.vitesse) > 0.05;
        tapis.fleche.scale.x = etat.vitesse < 0 ? -1 : 1;
      }
      if (battants) { battants[0].position.x = -0.58 * etat.portail; battants[1].position.x = 0.58 * etat.portail; }   // deux battants qui s'écartent
      else if (maison) vantail.position.x = 0.1 + GATE.TRAV * etat.portail;
      else vantail.position.x = 0.355 + 0.55 * etat.portail;
      levierFerme.rotation.z = etat.portail <= 0.005 ? -0.6 : 0;
      levierOuvert.rotation.z = etat.portail >= 0.995 ? 0.6 : 0;
      obstacle.visible = etat.obstacle; faisceau.visible = !etat.obstacle;
      const feuOn = !!Q.Q7 && (etat.clignote % 1000) < 500;
      mFeu.emissiveIntensity = feuOn ? 2.5 : 0; lumFeu.intensity = feuOn ? 1.6 : 0;
      for (const l of luminaires) { l.mDiff.emissiveIntensity = Q.Q8 ? 1.4 : 0; l.lum.intensity = Q.Q8 ? 1.25 : 0; }
      ledDet.emissiveIntensity = performance.now() < etat.presenceFin ? 2.5 : 0;
      if (zonePres) zonePres.material.opacity = performance.now() < etat.presenceFin ? 0.5 : 0.12;
      ambiance.intensity = etat.nuit ? 0.22 : 0.85; soleil.intensity = etat.nuit ? 0.12 : 0.75; contre.intensity = etat.nuit ? 0.05 : 0.25;
      scene.background = new T.Color(etat.nuit ? 0x1a2230 : magasin ? 0xf1ead9 : 0xe9e7e1);
      mDomeCrep.color.set(etat.nuit ? 0x3a4a66 : 0xcfe6f5);
    }

    // écran du module dans le coffret : lignes = [[texte, inversé], …] par ligne
    const [FOND_LCD, ENCRE_LCD] = modele === 'zelio' ? ['#c9e3b5', '#1d3311'] : ['#dceff2', '#10343B'];
    function dessinerEcran(lignes, eteint) {
      const g = canvasEcran.getContext('2d');
      g.fillStyle = eteint ? '#9fb0b3' : FOND_LCD; g.fillRect(0, 0, 256, 160);
      g.font = '700 22px Consolas, "Courier New", monospace'; g.textBaseline = 'top';
      lignes.slice(0, 6).forEach((segs, i) => {
        let x = 8;
        for (const [t, inv] of segs) {
          const w = g.measureText(t).width;
          if (inv) { g.fillStyle = ENCRE_LCD; g.fillRect(x, 6 + i * 25, w, 24); g.fillStyle = FOND_LCD; } else g.fillStyle = ENCRE_LCD;
          g.fillText(t, x, 8 + i * 25); x += w;
        }
      });
      texEcran.needsUpdate = true;
    }

    // ---------------------------------------------------------------- interactions souris / tactile
    const BP = new Set(['I1', 'I2', 'I3', 'I6', 'I12']);
    const rayon = new T.Raycaster(), souris = new T.Vector2();
    let actif = null;
    function viser(e) {
      const r = rendu.domElement.getBoundingClientRect();
      souris.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      rayon.setFromCamera(souris, camera);
      const h = rayon.intersectObjects(cliquables, true)[0];
      return h ? h.object.userData.cmd : null;
    }
    rendu.domElement.addEventListener('pointerdown', e => {
      if (e.button !== 0) return;                              // clic droit / molette : déplacement de la vue uniquement
      const cmd = viser(e); if (!cmd) return;
      ctrl.enabled = false;
      if (BP.has(cmd)) { actif = cmd; appui(cmd, true); } else clic(cmd);
    });
    const relacher = () => { if (actif) appui(actif, false); actif = null; ctrl.enabled = true; };
    global.addEventListener('pointerup', relacher); global.addEventListener('pointercancel', relacher);
    rendu.domElement.addEventListener('pointermove', e => {
      if (zonePres && !e.buttons) {                                  // la souris passe devant la porte : le détecteur de présence voit quelqu'un
        const r = rendu.domElement.getBoundingClientRect();
        souris.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
        rayon.setFromCamera(souris, camera);
        if (rayon.intersectObjects([zonePres, zoneV])[0]) etat.presenceFin = performance.now() + 700;
      }
      if (!e.buttons) rendu.domElement.style.cursor = viser(e) ? 'pointer' : 'grab';
    });

    // un clic très bref reste vu par le programme : appui maintenu au moins 150 ms
    const finAppui = {};
    function appui(rep, v) { etat.appuis[rep] = v; if (v) finAppui[rep] = performance.now() + 150; }
    const appuye = rep => !!etat.appuis[rep] || performance.now() < (finAppui[rep] || 0);
    function clic(cmd) {
      if (cmd === 'I4') etat.au = !etat.au;
      else if (cmd === 'I5') etat.f2 = !etat.f2;
      else if (cmd === 'TAPIS') poserArticle();
      else if (cmd === 'ART') retirerArticles();
      else if (cmd === 'TCELL' || (cmd === 'I9' && tapis && celluleSur === 'tapis')) { if (tapis && tapis.articles.length) retirerArticles(); else poserArticle(); }   // cellule du tapis : poser / retirer un article
      else if (cmd === 'I9') etat.obstacle = !etat.obstacle;
      else if (cmd === 'I10') etat.presenceFin = performance.now() + DUREE_PRESENCE;
      else if (cmd === 'I11') etat.nuit = !etat.nuit;
      else if (cmd === 'Q1M') { etat.q1m = true; etat.alertes.delete('cc1'); }
      else if (cmd === 'Q2M') { etat.q2m = true; etat.alertes.delete('cc2'); }
      else if (BP.has(cmd)) { appui(cmd, true); setTimeout(() => appui(cmd, false), 200); }
    }

    // ---------------------------------------------------------------- caméra et vues
    const VUES = {
      ensemble: [[0.45, 1.5, 4.5], [0.1, 0.98, 0.4]],
      coffret: [[-0.74, 1.42, 1.15], [-0.82, 1.37, 0.05]],
      pupitre: [[-0.08, 1.26, 0.72], [-0.12, 1.2, 0.08]],
      moteur: [[1.8, 1.4, 1.8], [0.46, 1.0, 0.32]],          // de trois quarts, côté disque : on voit le sens de rotation
      portail: [[1.5, 1.2, 4.3], [1.4, 0.3, 0.78]],
    };
    if (tapis) {
      VUES.ensemble = [[1.5, 1.6, 5.6], [1.45, 1.05, 0.3]];
      VUES.tapis = [[0.62, 1.2, 1.9], [0.62, 0.68, 0.32]];
      VUES.portail = [[PORTE.X, 1.4, 4.6], [PORTE.X, 1.15, PORTE.Z]];
      VUES.moteur = VUES.tapis;                                                        // plus de moteur visible : le sens se lit sur le tapis
    }
    if (maison) {                                                                          // le portail de maison est à côté de la maquette : vues élargies
      VUES.ensemble = [[2.3, 1.6, 6.8], [2.3, 1.0, 0.3]];
      VUES.portail = [[GATE.X + 1.9, 1.5, 4.6], [GATE.X + 1.9, 0.8, GATE.Z]];
      ctrl.maxDistance = 12;
    }
    let anim = null;
    function vue(nom) {
      const [p, c] = VUES[nom] || VUES.ensemble;
      anim = { de: camera.position.clone(), deC: ctrl.target.clone(), a: V(...p), aC: V(...c), t: 0 };
    }
    camera.position.set(...VUES.ensemble[0]); ctrl.target.set(...VUES.ensemble[1]);

    function redimensionner() {
      const w = conteneur.clientWidth || 800, h = conteneur.clientHeight || 500;
      rendu.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    }
    if (global.ResizeObserver) new ResizeObserver(redimensionner).observe(conteneur);
    redimensionner();

    function rendre() {
      if (anim) {
        anim.t = Math.min(1, anim.t + 0.06);
        const e = anim.t < 0.5 ? 2 * anim.t * anim.t : 1 - Math.pow(-2 * anim.t + 2, 2) / 2;
        camera.position.lerpVectors(anim.de, anim.a, e); ctrl.target.lerpVectors(anim.deC, anim.aC, e);
        if (anim.t >= 1) anim = null;
      }
      ctrl.update();
      majVisuel();
      rendu.render(scene, camera);
    }

    function reinitialiser() {
      Object.assign(etat, { appuis: {}, au: false, f2: false, obstacle: false, presenceFin: 0, q1m: true, q2m: true, vitesse: 0, portail: 0, butee: 0, thermique: 0 });
      etat.alertes.clear();
      retirerArticles(); if (tapis) { tapis.pos = 0; tapis.butee = 0; }
    }
    function reperes(visibles) { for (const s of etiquettes) s.visible = visibles; }
    function infos() {
      return { au: etat.au, f2: etat.f2, obstacle: etat.obstacle, nuit: etat.nuit, q1m: etat.q1m, q2m: etat.q2m, portail: etat.portail, vitesse: etat.vitesse, km: etat.km, articles: tapis ? tapis.articles.length : 0 };
    }
    function detruire() {                                    // changement de scène : on libère le rendu et les écouteurs globaux
      global.removeEventListener('pointerup', relacher); global.removeEventListener('pointercancel', relacher);
      rendu.dispose(); rendu.domElement.remove();
    }

    // appui et clic reçoivent les repères affichés (IA, IB, IC pour Zelio)
    return {
      entrees, pas, rendre, dessinerEcran, vue, reinitialiser, reperes, infos, redimensionner, detruire, vues: () => Object.keys(VUES), magasin, celluleSur,
      appui: (rep, v) => appui(interne(rep), v), clic: cmd => clic(interne(cmd)),
    };
  }

  global.Box3D = { creer, BOX_ES, es };
})(typeof window !== 'undefined' ? window : globalThis);
