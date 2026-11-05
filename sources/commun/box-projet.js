/* =====================================================================
   Box 3D adaptée au projet (maquettes LOGO! et Zelio)
   ---------------------------------------------------------------------
   Construit une box à partir d'une FICHE DE CÂBLAGE : pour chaque borne de l'automate (I…, Q…),
   l'appareil raccordé (bouton, fin de course, contacteur + moteur, voyant…), son repère et son nom.
   Format de la fiche (fichier .json) :
     { format: 'fiche-cablage', version: 1, titre: '…', automate: 'logo' | 'zelio',
       es: [ { rep: 'I1', type: 'bp', app: 'S1', nom: 'Marche', nf: false, moteur: 1 }, … ] }
     - type : une clé de ENTREES (bornes I) ou de SORTIES (bornes Q) ;
     - nf : contact câblé à ouverture (le signal est inversé) ;
     - moteur : numéro du moteur concerné (types moteur…, thermique), 1 par défaut.
   Mêmes principes que la box type (sources/maquette-logo/box3d.js) : unités en mètres,
   x = gauche -> droite, y = hauteur, z = vers l'observateur ; panneau en z = 0. three.js r128.
   ===================================================================== */
(function (global) {
  'use strict';

  // ---- catalogue des appareils raccordables
  // lieu : où l'appareil est posé dans la box ; commande : comment l'élève l'actionne dans le panneau
  const ENTREES = {
    bp: { nom: 'Bouton poussoir à fermeture', lieu: 'pupitre', commande: 'appui' },
    bpNF: { nom: 'Bouton poussoir d\'arrêt (à ouverture)', lieu: 'pupitre', commande: 'appui' },
    au: { nom: 'Arrêt d\'urgence (à ouverture, à accrochage)', lieu: 'pupitre', commande: 'bascule', etats: ['Enclencher', 'Déverrouiller'], alarme: true },
    selecteur: { nom: 'Sélecteur / interrupteur 2 positions', lieu: 'pupitre', commande: 'bascule', etats: ['Position 0', 'Position 1'] },
    detecteur: { nom: 'Détecteur de présence (1 = présence)', lieu: 'plafond', commande: 'impulsion', etats: ['Passer devant'] },
    crepuscule: { nom: 'Interrupteur crépusculaire (1 = nuit)', lieu: 'mur', commande: 'bascule', etats: ['Jour', 'Nuit'] },
    thermostat: { nom: 'Thermostat (1 = trop froid)', lieu: 'mur', commande: 'bascule', etats: ['Chaud', 'Froid'] },
    sonde: { nom: 'Sonde 0-10 V (température, luminosité…)', lieu: 'mur', commande: 'curseur' },
    fdc: { nom: 'Fin de course / détecteur de position', lieu: 'mur', commande: 'bascule', etats: ['Libre', 'Actionné'] },
    thermique: { nom: 'Relais thermique d\'un moteur (contact 95-96)', lieu: 'coffret', commande: 'bascule', etats: ['Déclencher', 'Réarmer'], alarme: true, moteur: true },
    portailOuvert: { nom: 'Fin de course portail ouvert (1 = ouvert)', lieu: 'portail', commande: 'auto' },
    portailFerme: { nom: 'Fin de course portail fermé (1 = fermé)', lieu: 'portail', commande: 'auto' },
    cellule: { nom: 'Cellule photoélectrique du portail (1 = passage libre)', lieu: 'portail', commande: 'bascule', etats: ['Poser obstacle', 'Retirer obstacle'] },
    celluleTapis: { nom: 'Cellule photoélectrique en bout de tapis (1 = libre, 0 = un article la coupe)', lieu: 'tapis', commande: 'article', etats: ['Poser un article', 'Retirer les articles'] },
    voletHaut: { nom: 'Fin de course volet en haut (1 = en haut)', lieu: 'volet', commande: 'auto' },
    voletBas: { nom: 'Fin de course volet en bas (1 = en bas)', lieu: 'volet', commande: 'auto' },
  };
  const SORTIES = {
    voyantV: { nom: 'Voyant vert', lieu: 'pupitre', couleur: 0x2eb85c },
    voyantR: { nom: 'Voyant rouge', lieu: 'pupitre', couleur: 0xe5372b },
    voyantO: { nom: 'Voyant orange', lieu: 'pupitre', couleur: 0xf29f05 },
    voyantB: { nom: 'Voyant blanc', lieu: 'pupitre', couleur: 0xf2f2ee },
    lampe: { nom: 'Éclairage (luminaire)', lieu: 'plafond' },
    moteur: { nom: 'Contacteur + moteur, un sens', lieu: 'moteur', km: true, moteur: true },
    moteurAvant: { nom: 'Contacteur + moteur deux sens : marche avant', lieu: 'moteur', km: true, moteur: true },
    moteurArriere: { nom: 'Contacteur + moteur deux sens : marche arrière', lieu: 'moteur', km: true, moteur: true },
    portailOuvrir: { nom: 'Contacteur portail : ouverture', lieu: 'portail', km: true },
    portailFermer: { nom: 'Contacteur portail : fermeture', lieu: 'portail', km: true },
    battant1Ouvrir: { nom: 'Portail battant, vantail 1 (avec butée) : ouverture', lieu: 'portail', km: true },
    battant1Fermer: { nom: 'Portail battant, vantail 1 (avec butée) : fermeture', lieu: 'portail', km: true },
    battant2Ouvrir: { nom: 'Portail battant, vantail 2 : ouverture', lieu: 'portail', km: true },
    battant2Fermer: { nom: 'Portail battant, vantail 2 : fermeture', lieu: 'portail', km: true },
    voletMonter: { nom: 'Volet roulant : montée', lieu: 'volet', km: true },
    voletDescendre: { nom: 'Volet roulant : descente', lieu: 'volet', km: true },
    feu: { nom: 'Feu orange clignotant', lieu: 'mur' },
    sirene: { nom: 'Sirène / sonnerie', lieu: 'bas' },
    ventil: { nom: 'Ventilateur / VMC', lieu: 'bas' },
    chauffage: { nom: 'Chauffage (radiateur)', lieu: 'bas', km: true },
    vanne: { nom: 'Électrovanne (arrosage)', lieu: 'bas' },
  };
  const COURSE_PORTAIL = 12000;      // ms pour une course complète
  const COURSE_VOLET = 15000;
  const DUREE_PRESENCE = 5000;       // une détection : 5 s à 1
  const BLOCAGE_OBSTACLE = 0.63;     // position du portail où il touche l'obstacle en se fermant

  // ---- bornes de chaque automate (Zelio : chiffres puis lettres, sans I, M, O)
  const CHIFFRES_ZELIO = '123456789ABCDEFGHJKLNPQR';
  const BORNES = {
    logo: { entrees: Array.from({ length: 24 }, (_, i) => 'I' + (i + 1)), sorties: Array.from({ length: 16 }, (_, i) => 'Q' + (i + 1)) },
    zelio: { entrees: [...CHIFFRES_ZELIO].map(c => 'I' + c), sorties: [...CHIFFRES_ZELIO.slice(0, 16)].map(c => 'Q' + c) },
  };

  const estEntree = rep => /^I/.test(rep);
  // fiche propre : champs connus seulement, types vérifiés
  function normaliser(f) {
    const fiche = { format: 'fiche-cablage', version: 1, titre: String((f && f.titre) || ''), automate: f && f.automate === 'zelio' ? 'zelio' : 'logo', scene: f && f.scene === 'magasin' ? 'magasin' : '', es: [] };
    for (const l of (f && Array.isArray(f.es) ? f.es : [])) {
      const rep = String(l.rep || '').toUpperCase().trim();
      if (!/^[IQ][0-9A-Z]+$/.test(rep)) continue;
      const cat = estEntree(rep) ? ENTREES : SORTIES;
      const type = cat[l.type] ? l.type : (estEntree(rep) ? 'bp' : 'lampe');
      fiche.es.push({ rep, type, app: String(l.app || '').trim(), nom: String(l.nom || '').trim(), nf: !!l.nf, moteur: Math.max(1, Math.min(4, +l.moteur || 1)) });
    }
    return fiche;
  }
  // contrôle de cohérence : messages à montrer au formateur (la box se construit quand même)
  function verifier(fiche) {
    const m = [];
    const vus = new Set();
    for (const l of fiche.es) { if (vus.has(l.rep)) m.push('La borne ' + l.rep + ' est utilisée deux fois.'); vus.add(l.rep); }
    const bornes = BORNES[fiche.automate];
    for (const l of fiche.es) if (![...bornes.entrees, ...bornes.sorties].includes(l.rep)) m.push('La borne ' + l.rep + ' n\'existe pas sur ce module.');
    const a = t => fiche.es.some(l => l.type === t);
    const moteurs = new Set(fiche.es.filter(l => SORTIES[l.type] && SORTIES[l.type].moteur).map(l => l.moteur));
    for (const n of moteurs) {
      const av = fiche.es.some(l => l.moteur === n && l.type === 'moteurAvant'), ar = fiche.es.some(l => l.moteur === n && l.type === 'moteurArriere');
      if (av !== ar) m.push('Moteur ' + n + ' : il faut une sortie « marche avant » et une sortie « marche arrière ».');
    }
    for (const l of fiche.es) if (l.type === 'thermique' && !moteurs.has(l.moteur)) m.push('Relais thermique ' + l.rep + ' : aucun moteur ' + l.moteur + ' dans la fiche.');
    if ((a('portailOuvert') || a('portailFerme') || a('cellule')) && !(a('portailOuvrir') && a('portailFermer'))) m.push('Portail : il manque la sortie d\'ouverture ou de fermeture.');
    if (a('portailOuvrir') !== a('portailFermer')) m.push('Portail : il faut une sortie d\'ouverture et une sortie de fermeture.');
    for (const n of [1, 2]) if (a('battant' + n + 'Ouvrir') !== a('battant' + n + 'Fermer')) m.push('Portail battant, vantail ' + n + ' : il faut une sortie d\'ouverture et une sortie de fermeture.');
    if ((a('voletHaut') || a('voletBas')) && !(a('voletMonter') || a('voletDescendre'))) m.push('Volet : il manque les sorties montée / descente.');
    return m;
  }

  function creer(conteneur, ficheBrute, options) {
    const T = global.THREE;
    const fiche = normaliser(ficheBrute);
    const surAlerte = (options && options.alerte) || (() => {});
    const modele = fiche.automate;
    const magasin = fiche.scene === 'magasin';                 // scène « magasin » : le moteur 1 entraîne un tapis roulant, le portail devient une porte vitrée
    const lignes =fiche.es.filter((l, i, t) => t.findIndex(x => x.rep === l.rep) === i);
    const entreesF = lignes.filter(l => estEntree(l.rep));
    const sortiesF = lignes.filter(l => !estEntree(l.rep));
    const de = (types) => lignes.filter(l => types.includes(l.type));
    const appDe = (l, defaut) => l.app || defaut;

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
    ctrl.mouseButtons.MIDDLE = T.MOUSE.PAN;                                                // clic molette = déplacer
    rendu.domElement.addEventListener('mousedown', e => { if (e.button === 1) e.preventDefault(); });
    const ambiance = new T.HemisphereLight(0xffffff, 0x8a8f94, 0.85); scene.add(ambiance);
    const soleil = new T.DirectionalLight(0xffffff, 0.75); soleil.position.set(2.5, 4, 3.5); scene.add(soleil);
    const contre = new T.DirectionalLight(0xdfe8ff, 0.25); contre.position.set(-3, 2.5, 2); scene.add(contre);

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
    function plaque(texte, w, h, x, y, z, parent, couleur = '#1C2226', fond = '#F2F2EE') {
      const c = document.createElement('canvas'); c.width = 256; c.height = Math.round(256 * h / w);
      const ctx = c.getContext('2d'); ctx.fillStyle = fond; ctx.fillRect(0, 0, c.width, c.height);
      const ls = texte.split('\n');
      let taille = Math.round(c.height * 0.62 / ls.length);
      ctx.font = `700 ${taille}px Barlow, Arial, sans-serif`;
      const large = Math.max(...ls.map(l => ctx.measureText(l).width));
      if (large > c.width * 0.9) taille = Math.floor(taille * c.width * 0.9 / large);
      ctx.fillStyle = couleur; ctx.font = `700 ${taille}px Barlow, Arial, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ls.forEach((l, i) => ctx.fillText(l, c.width / 2, c.height * (i + 0.5) / ls.length + 2));
      const tex = new T.CanvasTexture(c); tex.encoding = T.sRGBEncoding;
      const o = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshStandardMaterial({ map: tex, roughness: 0.8 }));
      o.position.set(x, y, z); parent.add(o); return o;
    }
    const cliquables = [];
    const cliquable = (obj, cmd) => { obj.traverse(o => { o.userData.cmd = cmd; }); cliquables.push(obj); return obj; };
    const repere = l => (l.app ? l.app + ' · ' : '') + l.rep;
    // scène magasin : tapis, carton et porte automatique modélisés dans Blender (maquette-logo/blender/magasin.glb), mêmes modèles que la box 3D de l'atelier
    const mFeuGlb = new T.MeshStandardMaterial({ color: 0xf5a623, emissive: 0xff8c00, emissiveIntensity: 0, transparent: true, opacity: 0.9, roughness: 0.3 });
    const mVitreGlb = new T.MeshStandardMaterial({ color: 0x9cc9f0, transparent: true, opacity: 0.4, roughness: 0.1, metalness: 0.1 });
    const gl = global.LecteurGLB && global.MAGASIN_GLB
      ? global.LecteurGLB.lire(global.MAGASIN_GLB, T, { surMatiere: nom => nom === 'feu_orange' ? mFeuGlb : nom === 'vitre_magasin' ? mVitreGlb : undefined }) : null;
    const glb = magasin ? gl : null;                                              // scène magasin : tapis et porte vitrée
    const maison = !magasin && !!gl;                                              // autres scènes : portails de maison (coulissant ou battant) à côté de la maquette
    const pieceM = {}; if (gl) gl.traverse(o => { if (o.name && !(o.name in pieceM)) pieceM[o.name] = o; });
    const PORTE = { X: 2.85, Z: 0.5 };                                            // porte automatique à côté de la maquette
    const GATE = { X: 2.4, Z: 0.5, TRAV: 1.7 };                                   // portail coulissant de maison
    const BATT = { X: 3.2, Z: 0.5 };                                              // portail battant : centre entre les piliers
    const COURSE_BATTANT = 10000, LIM_BATTANT = 0.09;                             // 10 s pour 90° ; en dessous de 8° la butée du vantail 1 recouvre le vantail 2
    let zonePres = null, zoneV = null;                                            // zone de détection devant la porte (la souris y simule un passage)

    // ---------------------------------------------------------------- sol, ossature, panneau
    const texSol = (() => {
      const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
      g.fillStyle = '#b9bcbb'; g.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 2200; i++) { g.fillStyle = `rgba(${Math.random() < .5 ? '0,0,0' : '255,255,255'},${Math.random() * .06})`; g.fillRect(Math.random() * 256, Math.random() * 256, 2, 2); }
      g.strokeStyle = 'rgba(0,0,0,.12)'; g.lineWidth = 2; g.strokeRect(0, 0, 256, 256);
      const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(8, 8); t.encoding = T.sRGBEncoding; return t;
    })();
    const sol = new T.Mesh(new T.PlaneGeometry(10, 10), new T.MeshStandardMaterial({ map: texSol, roughness: 0.95 }));
    sol.rotation.x = -Math.PI / 2; scene.add(sol);
    if (glb) {                                                                    // décor sobre de la scène magasin : sol carrelé clair, mur du fond uni
      ctrl.maxDistance = 12;
      const toile = (l, h, f) => { const c = document.createElement('canvas'); c.width = l; c.height = h; f(c.getContext('2d'), l, h); const t = new T.CanvasTexture(c); t.encoding = T.sRGBEncoding; return t; };
      const carrelage = toile(256, 256, (g, l) => {
        g.fillStyle = '#ece8de'; g.fillRect(0, 0, l, l); g.fillStyle = '#d4cdbd'; g.fillRect(0, 0, 128, 128); g.fillRect(128, 128, 128, 128);
        g.strokeStyle = 'rgba(95,88,70,.4)'; g.lineWidth = 2; g.strokeRect(0, 0, l, l);
        g.beginPath(); g.moveTo(128, 0); g.lineTo(128, 256); g.moveTo(0, 128); g.lineTo(256, 128); g.stroke();
      });
      carrelage.wrapS = carrelage.wrapT = T.RepeatWrapping; carrelage.repeat.set(12, 12);
      sol.scale.set(1.6, 1.6, 1); sol.material.map = carrelage; sol.material.roughness = 0.3; sol.material.needsUpdate = true;
      const mur = toile(64, 256, (g, l, h) => {
        g.fillStyle = '#f1e9d8'; g.fillRect(0, 0, l, h); g.fillStyle = '#1f5f45'; g.fillRect(0, h * 0.68, l, h * 0.32);
        g.fillStyle = '#e7c35a'; g.fillRect(0, h * 0.68 - 4, l, 5);
      });
      const matMur = new T.MeshStandardMaterial({ map: mur, roughness: 0.9 });
      const fond = new T.Mesh(new T.PlaneGeometry(16, 3.4), matMur); fond.position.set(1.6, 1.7, -1.05); scene.add(fond);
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
    for (const x of [-1.3, 1.3]) boite(0.04, 0.04, 0.42, acier, x, 2.33, 0.19);
    boite(2.64, 0.04, 0.04, acier, 0, 2.33, 0.4);
    const titre = (fiche.titre || 'Box du projet').toUpperCase().slice(0, 42);
    plaque(titre + (modele === 'zelio' ? ' — ZELIO' : ' — LOGO!'), Math.min(1.3, 0.22 + titre.length * 0.022), 0.07, 0, 2.27, 0.002, scene, '#ffffff', '#23704A');

    // ---------------------------------------------------------------- coffret industriel
    const tole = mat(0xc9cccc, { roughness: 0.55, metalness: 0.15 });
    const coffret = groupe(-0.82, 1.38, 0.0);
    const CW = 0.62, CH = 0.84, CD = 0.24;
    boite(CW, CH, 0.01, tole, 0, 0, 0.005, coffret);
    boite(0.01, CH, CD, tole, -CW / 2, 0, CD / 2, coffret); boite(0.01, CH, CD, tole, CW / 2, 0, CD / 2, coffret);
    boite(CW, 0.01, CD, tole, 0, CH / 2, CD / 2, coffret); boite(CW, 0.01, CD, tole, 0, -CH / 2, CD / 2, coffret);
    boite(CW - 0.05, CH - 0.05, 0.004, mat(0xd8a24a, { metalness: 0.3, roughness: 0.5 }), 0, 0, 0.012, coffret);
    const charniere = groupe(-CW / 2, 0, CD, coffret);
    boite(CW, CH, 0.015, tole, CW / 2, 0, 0, charniere);
    boite(0.02, 0.1, 0.02, 0x2a3034, CW - 0.04, 0, 0.015, charniere);
    charniere.rotation.y = -1.95;
    const goul = mat(0x9aa1a5, { roughness: 0.7 });
    for (const y of [0.34, 0.125, -0.095, -0.30]) boite(CW - 0.08, 0.045, 0.06, goul, 0, y, 0.044, coffret);
    for (const x of [-CW / 2 + 0.045, CW / 2 - 0.045]) boite(0.045, CH - 0.12, 0.06, goul, x, 0.02, 0.044, coffret);
    const rails = [0.232, 0.015, -0.198];
    for (const y of rails) boite(CW - 0.16, 0.035, 0.008, mat(0xc0c5c8, { metalness: 0.7, roughness: 0.35 }), 0, y, 0.018, coffret);
    const modulaire = mat(0xeeeeea, { roughness: 0.5 });
    const fils = { bleu: mat(0x1f5fbf), marron: mat(0x6b3b1e), noir: mat(0x1a1a1a), gris: mat(0x8a8a8a), rouge: mat(0xc62828) };
    function filsVersGoulotte(g, w, h, yHaut, yBas, couleurs) {
      couleurs.forEach((c, i) => {
        const x = g.position.x - w / 2 + (i + 0.5) * w / couleurs.length;
        chemin([[x, g.position.y + h / 2 - 0.006, 0.075], [x, yHaut - 0.01, 0.07]], 0.0016, fils[c], 0.01, coffret);
        chemin([[x, g.position.y - h / 2 + 0.006, 0.075], [x, yBas + 0.01, 0.07]], 0.0016, fils[c], 0.01, coffret);
      });
    }
    function appareilModulaire(x, y, w, h, nom) {
      const g = groupe(x, y, 0.022, coffret);
      boite(w, h, 0.05, modulaire, 0, 0, 0.025, g);
      boite(w * 0.9, h * 0.35, 0.018, modulaire, 0, 0, 0.059, g);
      for (const yy of [h / 2 - 0.008, -h / 2 + 0.008]) for (let k = 0; k < Math.max(1, Math.round(w / 0.018)); k++)
        cylindre(0.0035, 0.004, 0x9a9a9a, -w / 2 + 0.009 + k * 0.018, yy, 0.052, g, 'z', 8);
      if (nom) etiquette(nom, 0, h / 2 + 0.018, 0.07, g, 0.022);
      return g;
    }
    // rail 1 : Q0, disjoncteurs moteur, F1, automate (placés de gauche à droite)
    const XMIN = -0.215;
    let x1 = XMIN;
    const placer1 = w => { const x = x1 + w / 2; x1 += w + 0.008; return x; };
    const r1 = rails[0];
    const Q0 = appareilModulaire(placer1(0.036), r1, 0.036, 0.085, 'Q0');
    boite(0.012, 0.022, 0.012, 0x2a3034, 0, 0.012, 0.074, Q0);
    filsVersGoulotte(Q0, 0.036, 0.085, 0.34, 0.125, ['marron', 'bleu']);
    // moteurs (numéros utilisés dans la fiche) et équipements commandés par contacteur
    const numsMoteurs = [...new Set(lignes.filter(l => SORTIES[l.type] && SORTIES[l.type].moteur).map(l => l.moteur))].sort();
    const aPortail = de(['portailOuvrir', 'portailFermer']).length > 0;
    const aVolet = de(['voletMonter', 'voletDescendre']).length > 0;
    const aBattant = de(['battant1Ouvrir', 'battant1Fermer', 'battant2Ouvrir', 'battant2Fermer']).length > 0;
    const disj = [];                 // { id, nom, ok, bouton, drapeau }
    function disjMoteur(id, nom) {
      const x = placer1(0.045);
      const g = appareilModulaire(x, r1, 0.045, 0.09, nom);
      const bouton = groupe(0, 0.008, 0.07, g);
      cylindre(0.014, 0.012, 0x222222, 0, 0, 0, bouton, 'z');
      boite(0.02, 0.005, 0.006, 0x222222, 0, 0, 0.008, bouton);
      const drapeau = boite(0.01, 0.006, 0.004, 0xd32f2f, 0, -0.03, 0.06, g); drapeau.visible = false;
      filsVersGoulotte(g, 0.045, 0.09, 0.34, 0.125, ['marron', 'noir', 'gris']);
      const d = { id, nom, ok: true, bouton, drapeau };
      disj.push(d); cliquable(g, 'DISJ:' + id);
      return d;
    }
    const disjMot = {};
    numsMoteurs.forEach((n, i) => { disjMot[n] = disjMoteur('M' + n, 'Q' + (i + 1) + 'M'); });
    const disjPortail = aPortail ? disjMoteur('portail', 'Q' + (numsMoteurs.length + 1) + 'M') : null;
    const disjB1 = de(['battant1Ouvrir', 'battant1Fermer']).length ? disjMoteur('bat1', 'Q' + (numsMoteurs.length + (aPortail ? 2 : 1)) + 'M') : null;
    const disjB2 = de(['battant2Ouvrir', 'battant2Fermer']).length ? disjMoteur('bat2', 'Q' + (numsMoteurs.length + (aPortail ? 3 : 2)) + 'M') : null;
    const disjVolet = aVolet ? disjMoteur('volet', 'Q' + (numsMoteurs.length + (aPortail ? 2 : 1) + (aBattant ? 2 : 0)) + 'M') : null;
    const F1 = appareilModulaire(placer1(0.018), r1, 0.018, 0.085, 'F1');
    boite(0.008, 0.018, 0.012, 0x2a3034, 0, 0.012, 0.074, F1);
    filsVersGoulotte(F1, 0.018, 0.085, 0.34, 0.125, ['rouge']);
    // automate avec écran (texture dessinée par l'application)
    const canvasEcran = document.createElement('canvas'); canvasEcran.width = 256; canvasEcran.height = 160;
    const texEcran = new T.CanvasTexture(canvasEcran); texEcran.encoding = T.sRGBEncoding;
    const nbI = Math.max(0, ...entreesF.map(l => BORNES[modele].entrees.indexOf(l.rep) + 1));
    const nbQ = Math.max(0, ...sortiesF.map(l => BORNES[modele].sorties.indexOf(l.rep) + 1));
    if (modele === 'zelio') {
      const z = groupe(placer1(0.124), r1, 0.022, coffret);
      boite(0.124, 0.09, 0.045, mat(0xe4e6e5), 0, 0, 0.0225, z);
      boite(0.09, 0.05, 0.014, mat(0xe4e6e5), -0.008, 0.002, 0.052, z);
      const e3 = new T.Mesh(new T.PlaneGeometry(0.046, 0.026), new T.MeshBasicMaterial({ map: texEcran }));
      e3.position.set(-0.024, 0.006, 0.0595); z.add(e3);
      for (const [dx, dy, c] of [[0.014, 0.016, 0xf4f6f5], [0.025, 0.016, 0x9aa4a8], [0.036, 0.016, 0x3c9a55], [0.014, 0.004, 0x9aa4a8], [0.036, 0.004, 0x9aa4a8], [0.025, -0.008, 0x9aa4a8]])
        boite(0.008, 0.008, 0.003, c, dx - 0.008, dy, 0.06, z);
      plaque('Zelio Logic', 0.04, 0.008, -0.024, -0.016, 0.0595, z, '#1C2226', '#e4e6e5');
      for (let k = 0; k < 9; k++) { cylindre(0.0035, 0.004, 0x9a9a9a, -0.056 + k * 0.014, 0.037, 0.047, z, 'z', 8); cylindre(0.0035, 0.004, 0x9a9a9a, -0.056 + k * 0.014, -0.037, 0.047, z, 'z', 8); }
      etiquette(nbI > 16 || nbQ > 10 ? 'Zelio SR3B261FU + ext.' : 'Zelio SR3B261FU', 0, 0.064, 0.07, z, 0.022);
      filsVersGoulotte(z, 0.124, 0.09, 0.34, 0.125, ['rouge', 'bleu', 'gris', 'gris', 'gris', 'gris', 'gris', 'gris', 'gris']);
    } else {
      const lg = groupe(placer1(0.072), r1, 0.022, coffret);
      boite(0.072, 0.09, 0.045, mat(0xdcdedd), 0, 0, 0.0225, lg);
      boite(0.072, 0.052, 0.014, mat(0xdcdedd), 0, 0, 0.052, lg);
      const e3 = new T.Mesh(new T.PlaneGeometry(0.04, 0.025), new T.MeshBasicMaterial({ map: texEcran }));
      e3.position.set(-0.008, 0.004, 0.0595); lg.add(e3);
      for (const [dx, dy] of [[0.022, 0.012], [0.022, -0.004], [0.016, 0.004], [0.028, 0.004]]) boite(0.005, 0.005, 0.003, 0x8e989c, dx, dy, 0.06, lg);
      plaque('LOGO!', 0.03, 0.008, -0.016, -0.019, 0.0595, lg, '#1C2226', '#dcdedd');
      for (let k = 0; k < 4; k++) { cylindre(0.0035, 0.004, 0x9a9a9a, -0.027 + k * 0.018, 0.037, 0.047, lg, 'z', 8); cylindre(0.0035, 0.004, 0x9a9a9a, -0.027 + k * 0.018, -0.037, 0.047, lg, 'z', 8); }
      etiquette('LOGO! 230RCE', 0, 0.064, 0.07, lg, 0.022);
      filsVersGoulotte(lg, 0.072, 0.09, 0.34, 0.125, ['rouge', 'bleu', 'gris', 'gris', 'gris', 'gris']);
      const nExt = Math.max(Math.ceil(Math.max(0, nbI - 8) / 4), Math.ceil(Math.max(0, nbQ - 4) / 4));      // extensions DM8 (4 E + 4 S)
      for (let k = 0; k < Math.min(nExt, 3); k++) {
        if (x1 + 0.036 > -XMIN) break;
        const dm = appareilModulaire(placer1(0.036), r1, 0.036, 0.09, 'DM8');
        filsVersGoulotte(dm, 0.036, 0.09, 0.34, 0.125, ['gris', 'gris', 'gris']);
      }
    }
    // rail 2 (puis rail 3 s'il est plein) : relais thermiques et contacteurs (une sortie de puissance = un contacteur)
    const emplacements = [];          // [x, y] : 8 places sur le rail 2, puis 8 sur le rail 3
    for (const r of [rails[1], rails[2]]) for (let k = 0; k < 8; k++) emplacements.push([XMIN + 0.0225 + k * 0.053, r]);
    const placeLibre = () => emplacements.shift() || null;
    const contacteurs = {};          // rep -> { temoin }
    function contacteur(nom, p) {
      const g = groupe(p[0], p[1], 0.022, coffret);
      boite(0.045, 0.08, 0.075, mat(0x5b6266), 0, 0, 0.0375, g);
      boite(0.04, 0.05, 0.012, mat(0x4a5054), 0, 0, 0.081, g);
      const temoin = boite(0.012, 0.012, 0.006, mat(0xf2f2ee), 0, 0.006, 0.089, g);
      boite(0.016, 0.03, 0.002, mat(0x222222), 0, 0, 0.0875, g);
      etiquette(nom, 0, 0.058, 0.09, g, 0.022);
      for (const yy of [0.034, -0.034]) for (let k = 0; k < 3; k++) cylindre(0.004, 0.004, 0x9a9a9a, -0.014 + k * 0.014, yy, 0.077, g, 'z', 8);
      if (p[1] === rails[1]) filsVersGoulotte(g, 0.045, 0.08, 0.125, -0.095, ['noir', 'noir', 'noir']);
      else filsVersGoulotte(g, 0.045, 0.08, -0.095, -0.30, ['noir', 'noir', 'noir']);
      return { temoin };
    }
    const thermiques = {};           // rep -> { bouton, drapeau }
    for (const l of entreesF.filter(l => l.type === 'thermique')) {
      const p = placeLibre(); if (!p) break;
      const g = groupe(p[0], p[1] - 0.012, 0.022, coffret);
      boite(0.045, 0.055, 0.06, mat(0x5b6266), 0, 0, 0.03, g);
      const bouton = cylindre(0.006, 0.01, 0x1f5fbf, 0.01, 0.01, 0.065, g, 'z');
      const drapeau = boite(0.012, 0.008, 0.004, 0xd32f2f, -0.01, -0.012, 0.062, g); drapeau.visible = false;
      etiquette(appDe(l, 'F2') + ' · ' + l.rep, 0, 0.045, 0.07, g, 0.022);
      cliquable(g, l.rep);
      thermiques[l.rep] = { bouton, drapeau };
    }
    let nKM = 0;
    for (const l of sortiesF) if (SORTIES[l.type].km) { const p = placeLibre(); if (!p) break; contacteurs[l.rep] = contacteur(appDe(l, 'KM' + (++nKM)), p); }
    // rail 3 : bornier X1, à droite des appareils qui ont débordé du rail 2
    const r3 = rails[2];
    const surRail3 = 8 - emplacements.filter(p => p[1] === r3).length;
    const x0B = XMIN + 0.01 + surRail3 * 0.053;
    const nBornes = Math.max(0, Math.min(30, 6 + entreesF.length + sortiesF.length * 2, Math.floor((-XMIN - x0B) / 0.0082)));
    for (let k = 0; k < nBornes; k++) {
      const c = k === 0 ? 0x3fa34d : (k === 1 ? 0x1f5fbf : 0x8a8f93);
      boite(0.0075, 0.05, 0.045, mat(c), x0B + k * 0.0082, r3, 0.044, coffret);
      chemin([[x0B + k * 0.0082, r3 + 0.02, 0.06], [x0B + k * 0.0082, -0.095 - 0.01, 0.06]], 0.0015, [fils.gris, fils.bleu, fils.noir, fils.marron][k % 4], 0.01, coffret);
    }
    if (nBornes) etiquette('X1', x0B - 0.015, r3 + 0.04, 0.08, coffret, 0.022);
    etiquette('Coffret', 0, CH / 2 + 0.04, 0.12, coffret, 0.04);

    // ---------------------------------------------------------------- pupitre de commande (taille selon le nombre d'appareils)
    const surPupitre = lignes.filter(l => (estEntree(l.rep) ? ENTREES : SORTIES)[l.type].lieu === 'pupitre');
    const nCol = Math.max(2, Math.min(4, surPupitre.length));
    const nLig = Math.max(1, Math.ceil(surPupitre.length / nCol));
    const PW = 0.1 * nCol + 0.06, PH = 0.11 * nLig + 0.04;
    const pupitre = groupe(-0.45 + PW / 2, 1.42 - PH / 2, 0.0);
    pupitre.visible = surPupitre.length > 0;                          // pas de pupitre sans bouton ni voyant
    boite(PW, PH, 0.1, mat(0xc9cccc, { roughness: 0.5 }), 0, 0, 0.05, pupitre);
    const facePup = 0.101;
    const pieces = {};               // rep -> objets animés
    // voyants d'abord (rangée du haut), puis commandes
    const ordre = [...surPupitre.filter(l => !estEntree(l.rep)), ...surPupitre.filter(l => estEntree(l.rep))];
    ordre.forEach((l, i) => {
      const col = i % nCol, lig = Math.floor(i / nCol);
      const x = -PW / 2 + 0.08 + col * 0.1, y = PH / 2 - 0.065 - lig * 0.11;
      const g = groupe(x, y, facePup, pupitre);
      const texte = (l.app || l.rep) + '\n' + l.rep;
      if (!estEntree(l.rep)) {
        const c = SORTIES[l.type].couleur;
        cylindre(0.022, 0.008, mat(0xb0b5b7, { metalness: 0.6, roughness: 0.3 }), 0, 0, 0.004, g, 'z');
        const m = new T.MeshStandardMaterial({ color: c, roughness: 0.3, emissive: c, emissiveIntensity: 0.05, transparent: true, opacity: 0.85 });
        const dome = new T.Mesh(new T.SphereGeometry(0.016, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), m);
        dome.rotation.x = Math.PI / 2; dome.position.z = 0.008; g.add(dome);
        pieces[l.rep] = { voyant: m };
      } else if (l.type === 'au') {
        cylindre(0.034, 0.003, mat(0xf2c200), 0, 0, 0.002, g, 'z');
        const champignon = groupe(0, 0, 0, g);
        cylindre(0.009, 0.022, mat(0x8a1c1c), 0, 0, 0.012, champignon, 'z');
        const t = new T.Mesh(new T.SphereGeometry(0.024, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2.4), mat(0xd32f2f, { roughness: 0.3 }));
        t.rotation.x = Math.PI / 2; t.position.z = 0.018; t.scale.set(1, 0.6, 1); champignon.add(t);
        pieces[l.rep] = { champignon };
      } else if (l.type === 'selecteur') {
        cylindre(0.024, 0.008, mat(0xb0b5b7, { metalness: 0.6, roughness: 0.3 }), 0, 0, 0.004, g, 'z');
        const manette = groupe(0, 0, 0.012, g);
        cylindre(0.016, 0.01, mat(0x222222), 0, 0, 0, manette, 'z');
        boite(0.008, 0.03, 0.012, mat(0x222222), 0, 0, 0.008, manette);
        pieces[l.rep] = { manette };
      } else {
        cylindre(0.024, 0.008, mat(0xb0b5b7, { metalness: 0.6, roughness: 0.3 }), 0, 0, 0.004, g, 'z');
        const tete = cylindre(0.017, 0.016, mat(l.type === 'bpNF' ? 0xc62828 : 0x2e8a5c, { roughness: 0.35 }), 0, 0, 0.014, g, 'z');
        pieces[l.rep] = { tete };
      }
      plaque(texte, 0.07, 0.026, 0, -0.042, 0.001, g);
      if (estEntree(l.rep)) cliquable(g, l.rep);
    });
    etiquette('Pupitre', 0, PH / 2 + 0.06, 0.11, pupitre, 0.04);

    // ---------------------------------------------------------------- emplacements libres sur le panneau
    const slotsMur = [[0.3, 1.92], [0.57, 1.92], [0.84, 1.92], [1.11, 1.92], [0.3, 1.5], [0.57, 1.5], [0.84, 1.5], [1.11, 1.5]];
    if (aVolet) slotsMur.splice(6, 2);                                   // le volet occupe le bas à droite
    const slotsBas = [[-1.0, 0.62], [-0.6, 0.62], [-0.2, 0.62]];
    const prendre = (liste, secours) => liste.shift() || (secours && secours.shift()) || null;
    const descentes = [];            // [x, y] des appareils à raccorder au chemin de câbles par un tube IRL

    // entrées murales
    for (const l of entreesF.filter(l => ENTREES[l.type].lieu === 'mur')) {
      const s = prendre(slotsMur, slotsBas); if (!s) continue;
      const g = groupe(s[0], s[1], 0);
      if (l.type === 'crepuscule') {
        boite(0.07, 0.1, 0.05, mat(0xe9ebea), 0, 0, 0.025, g);
        const d = new T.Mesh(new T.SphereGeometry(0.02, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), new T.MeshStandardMaterial({ color: 0xcfe6f5, transparent: true, opacity: 0.7, roughness: 0.1 }));
        d.position.set(0, 0.05, 0.025); g.add(d);
        pieces[l.rep] = { dome: d };
      } else if (l.type === 'thermostat') {
        boite(0.08, 0.1, 0.03, mat(0xf2f2f0), 0, 0, 0.015, g);
        const ecran = plaque('20 °C', 0.05, 0.022, 0, 0.018, 0.0305, g, '#1d3311', '#c9e3b5');
        cylindre(0.014, 0.008, mat(0xb0b5b7), 0, -0.02, 0.034, g, 'z');
        pieces[l.rep] = { ecran };
      } else if (l.type === 'sonde') {
        boite(0.06, 0.08, 0.04, mat(0xeeeeec), 0, 0, 0.02, g);
        cylindre(0.006, 0.08, mat(0xb8bec2, { metalness: 0.8, roughness: 0.3 }), 0, -0.08, 0.02, g);
        const barre = boite(0.012, 0.05, 0.004, mat(0xe8a317, { emissive: 0xe8a317, emissiveIntensity: 0.4 }), 0.018, 0, 0.042, g);
        pieces[l.rep] = { barre };
      } else {                                                   // fin de course à galet sur le panneau
        boite(0.035, 0.05, 0.03, mat(0xd8a24a), 0, 0, 0.015, g);
        const levier = groupe(0, 0.025, 0.03, g);
        boite(0.004, 0.045, 0.004, mat(0x666666), 0, 0.022, 0, levier);
        cylindre(0.008, 0.01, mat(0x222222), 0, 0.045, 0, levier, 'z');
        pieces[l.rep] = { levier };
      }
      cliquable(g, l.rep);
      etiquette(repere(l), 0, 0.09, 0.03, g, 0.033);
      descentes.push([s[0], s[1] + 0.06]);
    }
    // détecteurs au plafond (sur la potence)
    entreesF.filter(l => l.type === 'detecteur').forEach((l, i) => {
      const g = groupe(0.3 - i * 0.3, 2.31, 0.4);
      cylindre(0.045, 0.02, mat(0xf4f4f2), 0, -0.03, 0, g);
      const d = new T.Mesh(new T.SphereGeometry(0.035, 20, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), mat(0xf7f7f5, { roughness: 0.25 }));
      d.position.y = -0.04; g.add(d);
      const m = new T.MeshStandardMaterial({ color: 0x661111, emissive: 0xff2a1a, emissiveIntensity: 0 });
      const led = new T.Mesh(new T.SphereGeometry(0.005, 8, 6), m); led.position.set(0, -0.06, 0.028); g.add(led);
      cliquable(g, l.rep);
      etiquette(repere(l), 0, 0.04, 0, g, 0.035);
      pieces[l.rep] = { led: m };
    });
    // luminaires sur la potence
    const lampes = sortiesF.filter(l => l.type === 'lampe');
    lampes.forEach((l, i) => {
      const x = lampes.length === 1 ? 0.15 : -0.6 + i * (1.6 / (lampes.length - 1));
      const g = groupe(x, 2.08, 0.4);
      const L = Math.min(0.62, 1.4 / lampes.length);
      for (const dx of [-L / 2.5, L / 2.5]) chemin([[dx, 0.02, 0], [dx, 0.23, 0]], 0.002, mat(0x777777), 0.01, g);
      boite(L, 0.035, 0.08, mat(0xeeeeec), 0, 0.01, 0, g);
      const mDiff = new T.MeshStandardMaterial({ color: 0xf6f6f0, emissive: 0xfff4d6, emissiveIntensity: 0, roughness: 0.4 });
      boite(L - 0.02, 0.012, 0.07, mDiff, 0, -0.012, 0, g);
      const lum = new T.PointLight(0xfff1d0, 0, 3.2, 1.6); lum.position.set(0, -0.15, 0.05); g.add(lum);
      etiquette(repere(l), 0, 0.08, 0, g, 0.035);
      pieces[l.rep] = { mDiff, lum };
    });
    // récepteurs muraux du bas : sirène, ventilateur, chauffage, électrovanne ; feu clignotant
    for (const l of sortiesF.filter(l => ['sirene', 'ventil', 'chauffage', 'vanne', 'feu'].includes(l.type))) {
      if (l.type === 'feu' && (aPortail || aBattant)) continue;                         // le feu du portail est posé sur son poteau
      const s = l.type === 'feu' ? prendre(slotsMur, slotsBas) : prendre(slotsBas, slotsMur); if (!s) continue;
      const g = groupe(s[0], s[1], 0);
      if (l.type === 'sirene') {
        boite(0.09, 0.09, 0.04, mat(0xd32f2f), 0, 0, 0.02, g);
        const pav = new T.Mesh(new T.CylinderGeometry(0.035, 0.015, 0.04, 20), mat(0xb71c1c)); pav.rotation.x = Math.PI / 2; pav.position.z = 0.06; g.add(pav);
        const mFlash = new T.MeshStandardMaterial({ color: 0xff6b5b, emissive: 0xff2a1a, emissiveIntensity: 0, transparent: true, opacity: 0.85 });
        const fl = new T.Mesh(new T.SphereGeometry(0.014, 12, 8), mFlash); fl.position.set(0, 0.06, 0.02); g.add(fl);
        pieces[l.rep] = { flash: mFlash };
      } else if (l.type === 'ventil') {
        cylindre(0.08, 0.05, mat(0xe9ebea), 0, 0, 0.025, g, 'z', 32);
        const helice = groupe(0, 0, 0.055, g);
        for (let k = 0; k < 4; k++) { const p = boite(0.065, 0.022, 0.004, mat(0x8f969c), 0.032, 0, 0, helice); const piv = groupe(0, 0, 0, helice); helice.remove(p); piv.add(p); piv.rotation.z = k * Math.PI / 2; }
        cylindre(0.012, 0.012, mat(0x5b6266), 0, 0, 0.06, g, 'z');
        pieces[l.rep] = { helice };
      } else if (l.type === 'chauffage') {
        const mRad = new T.MeshStandardMaterial({ color: 0xe9ebea, emissive: 0xff5a1f, emissiveIntensity: 0, roughness: 0.5 });
        for (let k = 0; k < 7; k++) boite(0.03, 0.22, 0.05, mRad, -0.105 + k * 0.035, 0, 0.04, g);
        pieces[l.rep] = { rad: mRad };
      } else if (l.type === 'vanne') {
        cylindre(0.012, 0.3, mat(0xb87333, { metalness: 0.6, roughness: 0.35 }), 0, 0, 0.04, g, 'x');
        boite(0.05, 0.05, 0.05, mat(0x2a3034), 0, 0, 0.04, g);
        boite(0.035, 0.04, 0.035, mat(0x1f5fbf), 0, 0.045, 0.04, g);
        const gouttes = [];
        for (let k = 0; k < 4; k++) { const gt = new T.Mesh(new T.SphereGeometry(0.008, 8, 6), new T.MeshStandardMaterial({ color: 0x4fa3e0, transparent: true, opacity: 0.8 })); gt.position.set(0.15, -0.02 - k * 0.05, 0.04); gt.visible = false; g.add(gt); gouttes.push(gt); }
        pieces[l.rep] = { gouttes };
      } else {
        const mFeu = new T.MeshStandardMaterial({ color: 0xf5a623, emissive: 0xff8c00, emissiveIntensity: 0, transparent: true, opacity: 0.9, roughness: 0.3 });
        const feu = new T.Mesh(new T.CylinderGeometry(0.03, 0.035, 0.07, 20), mFeu); feu.position.z = 0.04; g.add(feu);
        boite(0.07, 0.015, 0.05, mat(0x2a3034), 0, -0.04, 0.03, g);
        const lum = new T.PointLight(0xff9a1a, 0, 1.2, 2); lum.position.set(0, 0.03, 0.1); g.add(lum);
        pieces[l.rep] = { mFeu, lum };
      }
      etiquette(repere(l), 0, l.type === 'chauffage' ? 0.15 : 0.1, 0.05, g, 0.033);
      descentes.push([s[0], s[1] + 0.08]);
    }

    // ---------------------------------------------------------------- moteurs sur table (un par numéro)
    const moteurs = {};              // n -> { vitesse, angle, disque, roue, flecheRot, plan, etiquette }
    const COUL_MOTEURS = [0x3d6f9c, 0x6a5a9c, 0x3d8c6f, 0x9c6a3d];
    numsMoteurs.forEach((n, i) => {
      const tpG = !!glb && i === 0;                                  // moteur du tapis modélisé dans Blender : on ne voit que le tapis (le moteur reste invisible)
      const SC = numsMoteurs.length === 1 ? 2 : 1.5;                              // moteurs et tables agrandis
      const xT = magasin && i === 0 ? (glb ? 0.62 : -0.05) : 0.5 + (i - (numsMoteurs.length - 1) / 2) * (numsMoteurs.length > 1 ? 0.8 : 0.52);   // en scène magasin, le moteur du tapis est à gauche, le tapis à sa droite
      const table = groupe(xT, 0, 0.32); if (!magasin) table.scale.setScalar(SC);
      boite(0.46, 0.03, 0.3, acier, 0, 0.38, 0, table);
      for (const [x, z] of [[-0.2, -0.12], [0.2, -0.12], [-0.2, 0.12], [0.2, 0.12]]) boite(0.03, 0.38, 0.03, acier, x, 0.19, z, table);
      const mo = groupe(-0.02, 0.5, 0, table);
      const carcasse = mat(COUL_MOTEURS[i % 4], { roughness: 0.45, metalness: 0.3 });
      cylindre(0.08, 0.2, carcasse, 0, 0, 0, mo, 'x', 32);
      for (let k = 0; k < 14; k++) {
        const a = (k / 14) * Math.PI * 2;
        const ail = boite(0.18, 0.012, 0.004, carcasse, 0, Math.sin(a) * 0.084, Math.cos(a) * 0.084, mo);
        ail.rotation.x = -a;
      }
      cylindre(0.078, 0.06, mat(0x2f5a80), -0.13, 0, 0, mo, 'x', 32);
      boite(0.07, 0.045, 0.07, carcasse, 0.01, 0.1, 0, mo);
      for (const [x, z] of [[-0.07, -0.06], [0.07, -0.06], [-0.07, 0.06], [0.07, 0.06]]) boite(0.04, 0.05, 0.03, carcasse, x, -0.08, z, mo);
      cylindre(0.012, 0.07, mat(0xb8bec2, { metalness: 0.8, roughness: 0.3 }), 0.13, 0, 0, mo, 'x');
      const disque = groupe(0.17, 0, 0, mo);
      const texD = (() => {
        const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
        for (let k = 0; k < 4; k++) { g.fillStyle = k % 2 ? '#f2f2ee' : '#d32f2f'; g.beginPath(); g.moveTo(64, 64); g.arc(64, 64, 64, k * Math.PI / 2, (k + 1) * Math.PI / 2); g.fill(); }
        const t = new T.CanvasTexture(c); t.encoding = T.sRGBEncoding; return t;
      })();
      const roue = new T.Mesh(new T.CylinderGeometry(0.075, 0.075, 0.012, 40), [mat(0x888888), new T.MeshStandardMaterial({ map: texD }), new T.MeshStandardMaterial({ map: texD })]);
      roue.rotation.z = Math.PI / 2; disque.add(roue);
      const lM = lignes.find(l => l.moteur === n && SORTIES[l.type] && SORTIES[l.type].moteur);
      const nomM = 'M' + n;
      plaque(nomM + ' 3~', 0.05, 0.016, 0.01, 0, 0.0855, mo, '#ffffff', '#2f5a80');
      // flèche du sens de rotation, dans le plan du disque (voir box3d.js)
      const flecheRot = groupe(0.19, 0, 0, mo); flecheRot.rotation.y = Math.PI / 2;
      const plan = groupe(0, 0, 0, flecheRot);
      const mF = new T.MeshStandardMaterial({ color: 0x1e9e4a, emissive: 0x1e9e4a, emissiveIntensity: 0.5, roughness: 0.4, side: T.DoubleSide });
      const A0 = Math.PI / 6, A1 = Math.PI * 5 / 6;
      const arc = new T.Mesh(new T.TorusGeometry(0.1, 0.006, 8, 32, A1 - A0), mF); arc.rotation.z = A0; plan.add(arc);
      const pointe = new T.Mesh(new T.ConeGeometry(0.016, 0.034, 16), mF);
      pointe.position.set(0.1 * Math.cos(A0), 0.1 * Math.sin(A0), 0); pointe.rotation.z = A0 + Math.PI; plan.add(pointe);
      flecheRot.visible = false;
      if (tpG) { table.traverse(o => { if (o.isMesh) o.visible = false; }); mo.position.set(0, 0.82, 0); }
      const et = etiquette((tpG ? 'Tapis' : nomM) + ' · arrêt', 0, 0.2, 0, mo, 0.04);
      et.userData.texte = 'arrêt';
      moteurs[n] = { vitesse: 0, angle: 0, disque, flecheRot, plan, et, mo, nom: nomM, f2: false, chauffe: 0, x: xT, lM, tapisGlb: tpG };
      if (tpG) irl([[-0.66, 0.96, 0.12], [-0.66, 0.3, 0.12], [0.1, 0.3, 0.12], [0.1, 0.3, 0.14]]);
      else irl([[-0.66 + i * 0.04, 0.96, 0.12], [-0.66 + i * 0.04, 0.3 - i * 0.03, 0.12], [xT - 0.2 * SC, 0.3 - i * 0.03, 0.12], [xT - 0.2 * SC, 0.3 - i * 0.03, 0.32 - 0.12 * SC]]);
    });

    // ---------------------------------------------------------------- tapis roulant (scène magasin) : bande, articles, cellule en bout de tapis
    // « avant » = vers la droite, du côté de la cellule et de la butée. Un article se pose en amont du sens de marche : à l'arrière si le tapis est à l'arrêt ou avance,
    // à l'avant s'il recule : on le voit alors avancer jusqu'à la cellule (ou s'en éloigner).
    let tapis = null;
    if (glb && numsMoteurs.length) {
      const g = groupe(0.62, 0, 0.32); g.scale.setScalar(1.5);                                      // tapis agrandi, modèle Blender
      const tp = pieceM.tapis; g.add(tp);
      const HB = 0.45, lCelT = de(['celluleTapis'])[0];
      let faisceauT = null;
      if (lCelT) {
        cliquable(pieceM.tcellule_1, lCelT.rep); cliquable(pieceM.tcellule_2, lCelT.rep);
        faisceauT = cylindre(0.002, 0.3, new T.MeshBasicMaterial({ color: 0xff3b30, transparent: true, opacity: 0.6 }), 0.32, HB + 0.04, 0, tp, 'z', 6);
        etiquette(repere(lCelT), 0.32, HB + 0.16, 0, g, 0.033);
      }
      cliquable(pieceM.bande, 'TAPIS');
      // flèche de sens posée sur la bande (visible quand le tapis tourne, retournée en marche arrière)
      const sh = new T.Shape();
      sh.moveTo(-0.17, -0.02); sh.lineTo(0.03, -0.02); sh.lineTo(0.03, -0.058); sh.lineTo(0.17, 0); sh.lineTo(0.03, 0.058); sh.lineTo(0.03, 0.02); sh.lineTo(-0.17, 0.02); sh.closePath();
      const flT = groupe(-0.05, HB + 0.006, 0, g);
      const flM = new T.Mesh(new T.ShapeGeometry(sh), new T.MeshStandardMaterial({ color: 0x23c25b, emissive: 0x23c25b, emissiveIntensity: 0.7, roughness: 0.4, side: T.DoubleSide }));
      flM.rotation.x = -Math.PI / 2; flT.add(flM); flT.visible = false;
      tapis = { g, L: 0.8, W: 0.24, HB, VT: 0.18, XC: 0.32, DEMI: 0.05, rayures: Array.from({ length: 10 }, (_, k) => pieceM['rayure_' + k]), NS: 10, faisceau: faisceauT, pos: 0, articles: [], butee: 0, n: numsMoteurs[0], fleche: flT };
    } else if (magasin && numsMoteurs.length) {
      const L = 0.8, W = 0.24, HB = 0.45, VT = 0.18, XC = L / 2 - 0.08, DEMI = 0.05;
      const g = groupe(0.62, 0, 0.32);
      const cadre = mat(0x6f7a82, { metalness: 0.5, roughness: 0.45 }), caout = mat(0x2a2d30, { roughness: 0.9 });
      for (const [x, z] of [[-L / 2 + 0.05, -W / 2], [L / 2 - 0.05, -W / 2], [-L / 2 + 0.05, W / 2], [L / 2 - 0.05, W / 2]]) boite(0.03, HB - 0.03, 0.03, acier, x, (HB - 0.03) / 2, z, g);
      for (const z of [-1, 1]) boite(L + 0.04, 0.05, 0.02, cadre, 0, HB - 0.045, z * (W / 2 + 0.01), g);
      const bande = boite(L, 0.012, W, caout, 0, HB - 0.006, 0, g);
      for (const x of [-L / 2, L / 2]) cylindre(0.03, W, mat(0x9aa3a8, { metalness: 0.6, roughness: 0.4 }), x, HB - 0.03, 0, g, 'z');
      const rayures = [], NS = 10;
      for (let k = 0; k < NS; k++) rayures.push(boite(0.012, 0.0015, W - 0.012, mat(0xd8d8d4), 0, HB + 0.0008, 0, g));
      boite(0.02, 0.09, W + 0.04, mat(0xf2b705), L / 2 + 0.03, HB + 0.02, 0, g);                    // butée de bout de tapis
      boite(0.02, 0.05, W, cadre, -L / 2 - 0.02, HB + 0.005, 0, g);
      const lCelT = de(['celluleTapis'])[0];
      let faisceauT = null;
      for (const z of [-1, 1]) { const c = boite(0.03, 0.05, 0.03, mat(0x2a3034), XC, HB + 0.04, z * (W / 2 + 0.03), g); if (lCelT) cliquable(c, lCelT.rep); }
      if (lCelT) {
        faisceauT = cylindre(0.002, W + 0.06, new T.MeshBasicMaterial({ color: 0xff3b30, transparent: true, opacity: 0.6 }), XC, HB + 0.04, 0, g, 'z', 6);
        etiquette(repere(lCelT), XC, HB + 0.16, 0, g, 0.033);
      }
      cliquable(bande, 'TAPIS');                                                                   // un clic sur la bande pose un article
      etiquette('Tapis roulant', -0.2, HB + 0.14, 0, g, 0.035);
      tapis = { g, L, W, HB, VT, XC, DEMI, rayures, NS, faisceau: faisceauT, pos: 0, articles: [], butee: 0, n: numsMoteurs[0] };
      irl([[xT_tapis(), 0.45, 0.3], [0.2, 0.45, 0.32]]);
    }
    function xT_tapis() { return -0.19; }
    function poserArticle() {
      if (!tapis || tapis.articles.length >= 4) return;
      const sens = moteurs[tapis.n].vitesse;
      const a = sens < -0.05 ? tapis.L / 2 - 0.12 : -tapis.L / 2 + 0.07;          // en amont du sens de marche
      if (tapis.articles.some(x => Math.abs(x.a - a) < 0.11)) return;
      if (glb) {
        const m = pieceM.carton.clone(true); m.position.set(a, tapis.HB + 0.035, 0); tapis.g.add(m);
        cliquable(m, 'ART'); tapis.articles.push({ a, m }); return;
      }
      const m = groupe(a, tapis.HB + 0.035, 0, tapis.g);
      const carton = boite(0.1, 0.07, 0.1, mat(0xb98a55, { roughness: 0.9 }), 0, 0, 0, m);
      boite(0.102, 0.071, 0.02, mat(0xd7c39a), 0, 0, 0, m);
      cliquable(carton, 'ART');
      tapis.articles.push({ a, m });
    }
    function retirerArticles() {
      if (!tapis) return;
      for (const x of tapis.articles) { tapis.g.remove(x.m); const i = cliquables.findIndex(c => c === x.m || x.m.children.includes(c)); if (i >= 0) cliquables.splice(i, 1); }
      tapis.articles = [];
    }
    const articleSurCellule = () => !!tapis && tapis.articles.some(x => Math.abs(x.a - tapis.XC) < tapis.DEMI + 0.002);

    // ---------------------------------------------------------------- portail coulissant
    const portail = { pos: 0, butee: 0, obstacle: false };
    let glissant = false, battants = null, vantail = null, levierFerme = null, levierOuvert = null, faisceau = null, obstacle = null, mFeuP = null, lumFeuP = null;
    if (aPortail || de(['portailOuvert', 'portailFerme', 'cellule']).length) {
      const pg = groupe(glb ? PORTE.X : maison ? GATE.X : 0, 0, glb ? PORTE.Z : maison ? GATE.Z : 0.78); if (!magasin && !maison) pg.scale.setScalar(1.8);       // portail agrandi
      if (maison) {                                                    // portail coulissant de maison (modèle Blender), à côté de la maquette
        pg.add(pieceM.portail_maison);
        vantail = pieceM.maison_vantail; glissant = true;
        levierFerme = pieceM.maison_levier_ferme; levierOuvert = pieceM.maison_levier_ouvert;
        const lf = de(['portailFerme'])[0], lo = de(['portailOuvert'])[0];
        if (lf) etiquette(repere(lf), 0.3, 0.3, -0.035, pg, 0.033);
        if (lo) etiquette(repere(lo), 3.3, 0.3, -0.035, pg, 0.033);
        etiquette('Portail', 1.95, 0.8, -0.22, pg, 0.035);
      } else if (glb) {                                                       // porte automatique à deux battants coulissants (modèle Blender)
        pg.add(pieceM.porte_magasin);
        battants = [pieceM.battant_g, pieceM.battant_d]; vantail = battants[1];
        levierFerme = pieceM.porte_levier_ferme; levierOuvert = pieceM.porte_levier_ouvert;
        const lf = de(['portailFerme'])[0], lo = de(['portailOuvert'])[0];
        if (lf) etiquette(repere(lf), -0.95, 2.52, 0.12, pg, 0.033);
        if (lo) etiquette(repere(lo), 0.95, 2.52, 0.12, pg, 0.033);
        etiquette('Porte', 0, 2.64, 0.1, pg, 0.035);
        if (de(['detecteur']).length) {                                // la souris passe devant la porte = quelqu'un passe devant le détecteur de présence
          zonePres = new T.Mesh(new T.PlaneGeometry(1.9, 1.0), new T.MeshBasicMaterial({ color: 0x2f7fd0, transparent: true, opacity: 0.12, depthWrite: false }));
          zonePres.rotation.x = -Math.PI / 2; zonePres.position.set(0, 0.03, 0.75); pg.add(zonePres); cliquable(zonePres, 'ZONE');
          zoneV = new T.Mesh(new T.PlaneGeometry(2.4, 2.1), new T.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })); zoneV.position.set(0, 1.05, 0.14); pg.add(zoneV);
          etiquette('Détecteur ' + repere(de(['detecteur'])[0]) + ' : passez la souris ici', 0, 0.12, 0.75, pg, 0.03);
        }
      } else {
      boite(1.3, 0.012, 0.03, mat(0x6f767c, { metalness: 0.5 }), 0.9, 0.006, 0, pg);
      for (const x of [0.32, 0.94]) boite(0.05, 0.42, 0.05, mat(0x3a4146, { metalness: 0.4 }), x, 0.21, 0.07, pg);
      vantail = groupe(0.355, 0.03, 0, pg);
      const fer = mat(magasin ? 0xb8c0c6 : 0x2e6b4f, { metalness: 0.35, roughness: 0.5 });
      boite(0.55, 0.025, 0.02, fer, 0.275, 0.0125, 0, vantail); boite(0.55, 0.025, 0.02, fer, 0.275, 0.33, 0, vantail);
      if (magasin) {                                                  // porte automatique de magasin : cadre aluminium et vitre
        boite(0.025, 0.32, 0.02, fer, 0.0125, 0.17, 0, vantail); boite(0.025, 0.32, 0.02, fer, 0.5375, 0.17, 0, vantail);
        boite(0.5, 0.31, 0.006, new T.MeshStandardMaterial({ color: 0x9cc9f0, transparent: true, opacity: 0.4, roughness: 0.1, metalness: 0.1 }), 0.275, 0.17, 0, vantail);
        boite(0.5, 0.03, 0.007, mat(0xffffff), 0.275, 0.17, 0.0005, vantail);                 // bande de signalisation sur la vitre
      } else for (let k = 0; k <= 11; k++) boite(0.012, 0.32, 0.012, fer, 0.006 + k * 0.0489, 0.17, 0, vantail);
      for (const x of [0.04, 0.5]) cylindre(0.018, 0.012, mat(0x222222), x, -0.012, 0, vantail, 'z');
      boite(0.03, 0.015, 0.02, mat(0xf2b705), 0.012, 0.0, -0.025, vantail);
      const motP = groupe(1.0, 0, -0.1, pg);
      boite(0.14, 0.2, 0.12, mat(0xe9ebea), 0, 0.1, 0, motP); boite(0.14, 0.03, 0.12, mat(0x8f969c), 0, 0.215, 0, motP);
      etiquette(magasin ? 'M porte' : 'M portail', 0, 0.28, 0, motP, 0.035);
      const fdcPortail = (x, l) => {
        const g = groupe(x, 0, -0.045, pg);
        boite(0.035, 0.05, 0.03, mat(0xd8a24a), 0, 0.025, 0, g);
        const lev = groupe(0, 0.05, 0, g);
        boite(0.004, 0.045, 0.004, mat(0x666666), 0, 0.022, 0, lev);
        cylindre(0.008, 0.01, mat(0x222222), 0, 0.045, 0, lev, 'z');
        if (l) etiquette(repere(l), 0, 0.13, 0, g, 0.033);
        return lev;
      };
      levierFerme = fdcPortail(0.34, de(['portailFerme'])[0]);
      levierOuvert = fdcPortail(0.92, de(['portailOuvert'])[0]);
      }
      const lCel = de(['cellule'])[0];
      if (lCel) {
        if (maison) {
          cliquable(pieceM.maison_cellule_1, lCel.rep); cliquable(pieceM.maison_cellule_2, lCel.rep);
          faisceau = cylindre(0.002, 1.5, new T.MeshBasicMaterial({ color: 0xff3b30, transparent: true, opacity: 0.55 }), 0.875, 0.3, 0, pg, 'x', 6);
          etiquette(repere(lCel), 0.875, 0.6, 0, pg, 0.033);
          obstacle = boite(0.3, 0.22, 0.3, mat(0xb98a55, { roughness: 0.9 }), 0.875, 0.11, 0.14, pg);
        } else if (glb) {
          cliquable(pieceM.porte_cellule_1, lCel.rep); cliquable(pieceM.porte_cellule_2, lCel.rep);
          faisceau = cylindre(0.002, 1.35, new T.MeshBasicMaterial({ color: 0xff3b30, transparent: true, opacity: 0.55 }), 0, 0.12, 0.2, pg, 'x', 6);
          etiquette(repere(lCel), 0, 0.55, 0.2, pg, 0.033);
          obstacle = boite(0.16, 0.14, 0.16, mat(0xb98a55, { roughness: 0.9 }), 0, 0.07, 0.2, pg);
        } else {
          for (const x of [0.32, 0.94]) { const c = boite(0.04, 0.07, 0.035, mat(0x2a3034), x, 0.12, 0.115, pg); cliquable(c, lCel.rep); }
          faisceau = cylindre(0.002, 0.58, new T.MeshBasicMaterial({ color: 0xff3b30, transparent: true, opacity: 0.55 }), 0.63, 0.12, 0.115, pg, 'x', 6);
          etiquette(repere(lCel), 0.32, 0.2, 0.14, pg, 0.033);
          obstacle = boite(0.16, 0.14, 0.32, mat(0xb98a55, { roughness: 0.9 }), 0.6, 0.07, 0.1, pg);
        }
        obstacle.visible = false;
      }
      const lFeu = de(['feu'])[0];
      if (lFeu) {
        if (maison) {
          mFeuP = mFeuGlb;
          lumFeuP = new T.PointLight(0xff9a1a, 0, 2, 2); lumFeuP.position.set(0, 1.95, 0.12); pg.add(lumFeuP);
          etiquette(repere(lFeu), 0, 2.1, 0, pg, 0.033);
        } else if (glb) {                                                     // le feu orange est dans le modèle ; son matériau est animé par la page
          mFeuP = mFeuGlb;
          lumFeuP = new T.PointLight(0xff9a1a, 0, 2, 2); lumFeuP.position.set(1.0, 2.55, 0.12); pg.add(lumFeuP);
          etiquette(repere(lFeu), 1.0, 2.7, 0, pg, 0.033);
        } else {
          mFeuP = new T.MeshStandardMaterial({ color: 0xf5a623, emissive: 0xff8c00, emissiveIntensity: 0, transparent: true, opacity: 0.9, roughness: 0.3 });
          const f = new T.Mesh(new T.CylinderGeometry(0.03, 0.035, 0.07, 20), mFeuP); f.position.set(0.94, 0.46, 0.07); pg.add(f);
          lumFeuP = new T.PointLight(0xff9a1a, 0, 1.2, 2); lumFeuP.position.set(0.94, 0.5, 0.12); pg.add(lumFeuP);
          etiquette(repere(lFeu), 0.94, 0.55, 0.07, pg, 0.033);
        }
        pieces[lFeu.rep] = { mFeu: mFeuP, lum: lumFeuP };
      }
      if (maison) irl([[-0.58, 0.96, 0.16], [-0.58, 0.012, 0.16], [-0.58, 0.012, 0.66], [GATE.X + 1.95, 0.012, 0.66], [GATE.X + 1.95, 0.012, GATE.Z - 0.1]]);
      else if (glb) irl([[-0.58, 0.96, 0.16], [-0.58, 0.012, 0.16], [-0.58, 0.012, 0.66], [PORTE.X, 0.012, 0.66], [PORTE.X, 0.012, PORTE.Z + 0.12]]);
      else irl([[-0.58, 0.96, 0.16], [-0.58, 0.012, 0.16], [-0.58, 0.012, 0.66], [magasin ? 1.0 : 1.8, 0.012, 0.66], [magasin ? 1.0 : 1.8, 0.012, 0.68]]);
    }

    // ---------------------------------------------------------------- portail battant à deux vantaux (ils s'ouvrent vers l'observateur)
    // Le vantail 1 porte une butée qui recouvre le bord du vantail 2 : il doit s'ouvrir en premier et se fermer en dernier.
    const bat = { a1: 0, a2: 0, bloc: 0, force1: 0, force2: 0 };         // angles de 0 (fermé) à 1 (ouvert à 90°)
    let batV1 = null, batV2 = null;
    if (aBattant) {
      const bg = groupe(BATT.X, 0, BATT.Z);
      if (maison) {
        bg.add(pieceM.portail_battant); batV1 = pieceM.batt_v1; batV2 = pieceM.batt_v2;
      } else {                                                         // repli sans modèle Blender : vantaux en boîtes
        const fer = mat(0x2b2f33, { metalness: 0.5, roughness: 0.5 });
        bg.add(batV1 = groupe(-1.42, 0, 0)); bg.add(batV2 = groupe(1.42, 0, 0));
        boite(1.5, 1.25, 0.04, fer, 0.75, 0.8, 0.035, batV1); boite(1.42, 1.25, 0.04, fer, -0.71, 0.8, -0.015, batV2);
        boite(0.08, 1.3, 0.06, mat(0xf2b705), 1.495, 0.8, 0.038, batV1);
        for (const x of [-1.55, 1.55]) boite(0.2, 1.7, 0.2, mat(0xc9c3b6), x, 0.85, 0, bg);
      }
      etiquette('Vantail 1 · butée', -0.72, 1.75, 0.1, bg, 0.035);
      etiquette('Vantail 2', 0.72, 1.75, 0.1, bg, 0.035);
      for (const [t, x] of [['battant1Ouvrir', -1.55], ['battant1Fermer', -1.55], ['battant2Ouvrir', 1.55], ['battant2Fermer', 1.55]]) {
        const l = de([t])[0];
        if (l) etiquette(repere(l), x + (t.endsWith('Fermer') ? 0.3 : -0.3) * (x < 0 ? -1 : 1), 0.45, -0.22, bg, 0.03);
      }
      const lFeuB = de(['feu'])[0];
      if (lFeuB) {
        mFeuP = mFeuGlb;
        lumFeuP = new T.PointLight(0xff9a1a, 0, 2, 2); lumFeuP.position.set(-1.55, 1.95, 0.12); bg.add(lumFeuP);
        if (!maison) { const f = new T.Mesh(new T.CylinderGeometry(0.05, 0.06, 0.12, 20), mFeuP); f.position.set(-1.55, 1.82, 0); bg.add(f); }
        etiquette(repere(lFeuB), -1.55, 2.1, 0, bg, 0.033);
        pieces[lFeuB.rep] = { mFeu: mFeuP, lum: lumFeuP };
      }
      irl([[-0.58, 0.96, 0.16], [-0.58, 0.012, 0.16], [-0.58, 0.012, 0.66], [BATT.X, 0.012, 0.66], [BATT.X, 0.012, BATT.Z + 0.35]]);
    }

    // ---------------------------------------------------------------- volet roulant (fenêtre sur le panneau, en bas à droite)
    const volet = { pos: 0, butee: 0 };               // 0 = en haut (ouvert), 1 = en bas (fermé)
    let tablier = null;
    if (aVolet || de(['voletHaut', 'voletBas']).length) {
      const vg = groupe(0.95, 0.9, 0.0);
      const cadre = mat(0xf2f2ee, { roughness: 0.5 });
      boite(0.56, 0.03, 0.06, cadre, 0, 0.31, 0.03, vg); boite(0.56, 0.03, 0.06, cadre, 0, -0.31, 0.03, vg);
      boite(0.03, 0.62, 0.06, cadre, -0.265, 0, 0.03, vg); boite(0.03, 0.62, 0.06, cadre, 0.265, 0, 0.03, vg);
      boite(0.5, 0.59, 0.006, new T.MeshStandardMaterial({ color: 0x9cc9f0, transparent: true, opacity: 0.55, roughness: 0.1 }), 0, 0, 0.02, vg);
      boite(0.6, 0.1, 0.1, mat(0xe9ebea), 0, 0.37, 0.05, vg);                          // coffre du volet
      tablier = groupe(0, 0.31, 0.045, vg);                                           // les lames descendent depuis le coffre
      const lames = new T.Group(); tablier.add(lames);
      for (let k = 0; k < 15; k++) boite(0.5, 0.036, 0.012, mat(k % 2 ? 0xc9cccc : 0xbfc3c3), 0, -0.02 - k * 0.04, 0, lames);
      tablier.userData.lames = lames;
      etiquette('Volet', 0, 0.47, 0.05, vg, 0.035);
      for (const [t, y] of [['voletHaut', 0.28], ['voletBas', -0.28]]) { const l = de([t])[0]; if (l) etiquette(repere(l), 0.38, y, 0.05, vg, 0.03); }
      descentes.push([0.95, 1.37]);
    }

    // ---------------------------------------------------------------- chemin de câbles + tubes IRL
    const fil = mat(0xa8adb0, { metalness: 0.8, roughness: 0.3 });
    const CX0 = -0.5, CX1 = 1.22, CY = 2.02, CZ = 0.07, CL = 0.1;
    for (let x = CX0; x <= CX1 + 1e-6; x += 0.05) chemin([[x, CY + 0.045, CZ - CL / 2], [x, CY, CZ - CL / 2], [x, CY, CZ + CL / 2], [x, CY + 0.045, CZ + CL / 2]], 0.0012, fil, 0.004);
    for (const [y, z] of [[CY, CZ - 0.025], [CY, CZ + 0.025], [CY, CZ], [CY + 0.045, CZ - CL / 2], [CY + 0.045, CZ + CL / 2]]) chemin([[CX0, y, z], [CX1, y, z]], 0.0013, fil, 0.004);
    for (const x of [CX0 + 0.1, 0.4, CX1 - 0.1]) boite(0.03, 0.03, 0.1, acier, x, CY - 0.02, 0.035);
    const gaine = mat(0x2b2f33, { roughness: 0.6 }), gaine2 = mat(0x5f666b, { roughness: 0.6 });
    for (const [i, dz] of [[0, -0.03], [1, -0.01], [2, 0.01], [3, 0.03]]) {
      const x = -0.68 + i * 0.05;
      chemin([[x, 1.8, 0.1], [x, CY + 0.008, CZ + dz], [CX0 + 0.02 + i * 0.01, CY + 0.008, CZ + dz]], 0.006, i % 2 ? gaine2 : gaine, 0.08);
    }
    chemin([[CX0, CY + 0.008, CZ], [CX1 - 0.05, CY + 0.008, CZ]], 0.006, gaine);
    for (const [x, y] of descentes) if (y < CY - 0.05 && x > CX0) irl([[x, CY + 0.008, CZ], [x, CY - 0.02, 0.03], [x, y, 0.03]]);
    if (surPupitre.length) irl([[pupitre.position.x, CY + 0.008, CZ - 0.03], [pupitre.position.x, pupitre.position.y + PH / 2 + 0.02, 0.03]]);
    for (const [x, y] of descentes) if (x <= CX0) irl([[-0.5, 0.96, 0.1], [-0.5, y + 0.12, 0.1], [x, y + 0.12, 0.1]]);

    // ---------------------------------------------------------------- état et entrées
    const etat = { appuis: {}, bascules: {}, impulsions: {}, volts: {}, km: {}, Q: {}, clignote: 0, au: () => entreesF.some(l => l.type === 'au' && etat.bascules[l.rep]), alertes: new Set() };
    for (const l of entreesF) if (l.type === 'sonde') etat.volts[l.rep] = 0;
    const alerter = (cle, texte) => { if (!etat.alertes.has(cle)) { etat.alertes.add(cle); surAlerte(texte); } };
    const finAppui = {};
    const appuye = rep => !!etat.appuis[rep] || performance.now() < (finAppui[rep] || 0);
    function brut(l) {                                // état physique du contact (avant câblage NF)
      switch (l.type) {
        case 'bp': return appuye(l.rep);
        case 'bpNF': return !appuye(l.rep);
        case 'au': return !etat.bascules[l.rep];
        case 'thermique': return !etat.bascules[l.rep];
        case 'detecteur': return performance.now() < (etat.impulsions[l.rep] || 0);
        case 'sonde': return (etat.volts[l.rep] || 0) >= 5;
        case 'portailOuvert': return portail.pos >= 0.995;
        case 'portailFerme': return portail.pos <= 0.005;
        case 'cellule': return !portail.obstacle;
        case 'celluleTapis': return !articleSurCellule();
        case 'voletHaut': return volet.pos <= 0.005;
        case 'voletBas': return volet.pos >= 0.995;
        default: return !!etat.bascules[l.rep];
      }
    }
    function entrees() {
      const r = {};
      for (const l of entreesF) r[l.rep] = l.type === 'sonde' ? brut(l) : brut(l) !== l.nf;
      return r;
    }
    function analogiques() {
      const r = {};
      for (const l of entreesF) r[l.rep] = l.type === 'sonde' ? (etat.volts[l.rep] || 0) : (entrees()[l.rep] ? 10 : 0);
      return r;
    }

    // ---------------------------------------------------------------- un pas de simulation (dt en ms de temps simulé)
    const actif = (types, filtre = () => true) => sortiesF.some(l => types.includes(l.type) && filtre(l) && etat.km[l.rep]);
    function pas(Q, dt) {
      etat.Q = Q;
      const au = etat.au();
      for (const l of sortiesF) etat.km[l.rep] = !!Q[l.rep] && !(au && SORTIES[l.type].km);   // l'arrêt d'urgence coupe les bobines KM
      // moteurs
      for (const n of numsMoteurs) {
        const m = moteurs[n], d = disjMot[n];
        const av = actif(['moteur', 'moteurAvant'], l => l.moteur === n), ar = actif(['moteurArriere'], l => l.moteur === n);
        if (d.ok && av && ar) { d.ok = false; alerter('cc' + n, 'Court-circuit : les deux sens du moteur ' + m.nom + ' sont commandés en même temps. Le disjoncteur ' + d.nom + ' a déclenché (cliquez dessus pour le réarmer). Ajoutez un verrouillage.'); }
        if (!(av && ar)) etat.alertes.delete('cc' + n);
        const cible = d.ok ? (av && !ar ? 1 : ar && !av ? -1 : 0) : 0;
        const dv = dt / 900;
        m.vitesse = cible > m.vitesse ? Math.min(cible, m.vitesse + dv) : Math.max(cible, m.vitesse - dv);
        m.angle += m.vitesse * dt / 1000 * Math.PI * 2 * 1.4;
        const f2 = entreesF.some(l => l.type === 'thermique' && l.moteur === n && etat.bascules[l.rep]);
        if (f2 && cible !== 0) { m.chauffe += dt; if (m.chauffe > 3000) alerter('th' + n, 'Défaut thermique sur ' + m.nom + ' : le moteur est toujours alimenté. Le programme doit le couper quand le relais thermique déclenche.'); }
        else { m.chauffe = 0; etat.alertes.delete('th' + n); }
      }
      // tapis roulant : la bande entraîne les articles (vitesse du moteur × 0,18 m/s) jusqu'aux butées
      if (tapis) {
        const v = moteurs[tapis.n].vitesse, dx = v * tapis.VT * dt / 1000, m1 = tapis.L / 2 - 0.05, m0 = -tapis.L / 2 + 0.05;
        tapis.pos += dx;
        let coince = false;
        for (const x of tapis.articles) { const n = x.a + dx; x.a = Math.max(m0, Math.min(m1, n)); if (x.a !== n) coince = true; }
        if (coince && Math.abs(v) > 0.5) { tapis.butee += dt; if (tapis.butee > 2500) alerter('tpb', 'Un article est bloqué en bout de tapis alors que le moteur tourne toujours. Utilisez la cellule pour arrêter le tapis.'); }
        else { tapis.butee = 0; etat.alertes.delete('tpb'); }
      }
      // portail
      if (vantail) {
        const ouv = actif(['portailOuvrir']), fer = actif(['portailFermer']);
        if (disjPortail && disjPortail.ok && ouv && fer) { disjPortail.ok = false; alerter('ccp', 'Court-circuit : ouverture et fermeture du portail commandées en même temps. Le disjoncteur ' + disjPortail.nom + ' a déclenché (cliquez dessus pour le réarmer).'); }
        if (!(ouv && fer)) etat.alertes.delete('ccp');
        const ok = !disjPortail || disjPortail.ok;
        const sens = ok ? (ouv && !fer ? 1 : fer && !ouv ? -1 : 0) : 0;
        let p = portail.pos + sens * dt / COURSE_PORTAIL;
        if (portail.obstacle && sens < 0 && p < BLOCAGE_OBSTACLE && portail.pos >= BLOCAGE_OBSTACLE - 0.001) {
          p = BLOCAGE_OBSTACLE;
          alerter('col', 'Collision : le portail se ferme sur l\'obstacle ! La cellule doit arrêter la fermeture ou faire rouvrir le portail.');
        } else if (sens >= 0) etat.alertes.delete('col');
        const enButee = (sens > 0 && p >= 1) || (sens < 0 && p <= 0) || (sens < 0 && portail.obstacle && p <= BLOCAGE_OBSTACLE);
        portail.pos = Math.max(0, Math.min(1, p));
        if (enButee) { portail.butee += dt; if (portail.butee > 2000) alerter('butp', 'Le moteur du portail force en butée : utilisez les fins de course pour couper l\'ouverture / la fermeture.'); }
        else { portail.butee = 0; etat.alertes.delete('butp'); }
      }
      // portail battant : chaque vantail tourne de 0 à 90° en 10 s. Tant que le vantail 1 est (presque) fermé, sa butée recouvre le bord du vantail 2 :
      // le vantail 2 ne peut ni s'ouvrir ni se fermer complètement (il reste entrouvert à 8°).
      if (aBattant) {
        const o1 = actif(['battant1Ouvrir']), f1 = actif(['battant1Fermer']), o2 = actif(['battant2Ouvrir']), f2 = actif(['battant2Fermer']);
        for (const [cle, d, o, f, n] of [['b1', disjB1, o1, f1, 1], ['b2', disjB2, o2, f2, 2]]) {
          if (!d) continue;
          if (d.ok && o && f) { d.ok = false; alerter('cc' + cle, 'Court-circuit : ouverture et fermeture du vantail ' + n + ' commandées en même temps. Le disjoncteur ' + d.nom + ' a déclenché (cliquez dessus pour le réarmer).'); }
          if (!(o && f)) etat.alertes.delete('cc' + cle);
        }
        const s1 = !disjB1 || disjB1.ok ? (o1 && !f1 ? 1 : f1 && !o1 ? -1 : 0) : 0, s2 = !disjB2 || disjB2.ok ? (o2 && !f2 ? 1 : f2 && !o2 ? -1 : 0) : 0;
        const p2 = bat.a2;
        bat.a1 = Math.max(0, Math.min(1, bat.a1 + s1 * dt / COURSE_BATTANT));
        let n2 = Math.max(0, Math.min(1, bat.a2 + s2 * dt / COURSE_BATTANT)), bloque = '';
        if (bat.a1 < LIM_BATTANT && s2 !== 0) {
          if (p2 >= LIM_BATTANT && n2 < LIM_BATTANT) { n2 = LIM_BATTANT; bloque = 'fermeture'; }
          else if (p2 <= 0.0005 && n2 > p2) { n2 = 0; bloque = 'ouverture'; }
        }
        bat.a2 = n2;
        if (bloque) {
          bat.bloc += dt;
          if (bat.bloc > 600) alerter('bat' + bloque, bloque === 'fermeture'
            ? 'Le vantail 2 se ferme alors que le vantail 1 est déjà fermé : la butée du vantail 1 le bloque, le portail reste entrouvert. Le vantail 2 doit se fermer AVANT le vantail 1.'
            : 'Le vantail 2 ne peut pas s\'ouvrir : la butée du vantail 1 le bloque. Le vantail 1 doit s\'ouvrir AVANT le vantail 2.');
        } else { bat.bloc = 0; etat.alertes.delete('batfermeture'); etat.alertes.delete('batouverture'); }
        const butee1 = (s1 > 0 && bat.a1 >= 1) || (s1 < 0 && bat.a1 <= 0), butee2 = (s2 > 0 && bat.a2 >= 1) || (s2 < 0 && bat.a2 <= 0);
        bat.force1 = butee1 ? bat.force1 + dt : 0; bat.force2 = butee2 ? bat.force2 + dt : 0;
        if (bat.force1 > 2000 || bat.force2 > 2000) alerter('batbut', 'Un moteur de vantail reste alimenté alors que le vantail est déjà en bout de course (ordre de fermeture sur un vantail déjà fermé, ou ouverture sur un vantail déjà ouvert, ou temporisation trop longue). Coupez le moteur : la course complète dure 10 s.');
        else etat.alertes.delete('batbut');
      }
      // volet
      if (tablier) {
        const mo = actif(['voletMonter']), ds = actif(['voletDescendre']);
        if (disjVolet && disjVolet.ok && mo && ds) { disjVolet.ok = false; alerter('ccv', 'Court-circuit : montée et descente du volet commandées en même temps. Le disjoncteur ' + disjVolet.nom + ' a déclenché (cliquez dessus pour le réarmer).'); }
        if (!(mo && ds)) etat.alertes.delete('ccv');
        const ok = !disjVolet || disjVolet.ok;
        const sens = ok ? (ds && !mo ? 1 : mo && !ds ? -1 : 0) : 0;
        const p = volet.pos + sens * dt / COURSE_VOLET;
        const enButee = (sens > 0 && p >= 1) || (sens < 0 && p <= 0);
        volet.pos = Math.max(0, Math.min(1, p));
        if (enButee && de(['voletHaut', 'voletBas']).length) { volet.butee += dt; if (volet.butee > 2000) alerter('butv', 'Le moteur du volet force en butée : utilisez les fins de course pour couper la montée / la descente.'); }
        else { volet.butee = 0; etat.alertes.delete('butv'); }
      }
      etat.clignote += dt;
    }

    // ---------------------------------------------------------------- mise à jour de l'affichage 3D
    let nuit = false;
    function majVisuel() {
      const Q = etat.Q, km = etat.km;
      for (const l of entreesF) {
        const p = pieces[l.rep]; if (!p) continue;
        if (p.tete) p.tete.position.z = appuye(l.rep) ? 0.008 : 0.014;
        if (p.champignon) p.champignon.position.z = etat.bascules[l.rep] ? -0.008 : 0;
        if (p.manette) p.manette.rotation.z = etat.bascules[l.rep] ? -Math.PI / 4 : Math.PI / 4;
        if (p.levier) p.levier.rotation.z = etat.bascules[l.rep] ? -0.6 : 0;
        if (p.led) p.led.emissiveIntensity = performance.now() < (etat.impulsions[l.rep] || 0) ? 2.5 : 0;
        if (p.dome) p.dome.material.color.set(etat.bascules[l.rep] ? 0x3a4a66 : 0xcfe6f5);
        if (p.barre) p.barre.scale.y = Math.max(0.05, (etat.volts[l.rep] || 0) / 10);
        if (p.ecran && p.froid !== !!etat.bascules[l.rep]) {
          p.froid = !!etat.bascules[l.rep];
          const neuf = plaque(p.froid ? '15 °C' : '21 °C', 0.05, 0.022, 0, 0.018, 0.0305, p.ecran.parent, '#1d3311', p.froid ? '#b5d3e3' : '#c9e3b5');
          p.ecran.parent.remove(p.ecran); p.ecran = neuf;
        }
      }
      for (const [rep, t] of Object.entries(thermiques)) { t.drapeau.visible = !!etat.bascules[rep]; t.bouton.position.z = etat.bascules[rep] ? 0.072 : 0.065; }
      for (const d of disj) { d.bouton.rotation.z = d.ok ? 0 : -Math.PI / 4; d.drapeau.visible = !d.ok; }
      for (const [rep, c] of Object.entries(contacteurs)) c.temoin.position.y = km[rep] ? -0.008 : 0.006;
      const flash = (etat.clignote % 1000) < 500;
      for (const l of sortiesF) {
        const p = pieces[l.rep]; if (!p) continue;
        const on = !!km[l.rep];
        if (p.voyant) p.voyant.emissiveIntensity = on ? 2.2 : 0.05;
        if (p.mDiff) { p.mDiff.emissiveIntensity = on ? 1.4 : 0; p.lum.intensity = on ? 1.25 : 0; }
        if (p.mFeu) { const f = on && flash; p.mFeu.emissiveIntensity = f ? 2.5 : 0; p.lum.intensity = f ? 1.6 : 0; }
        if (p.flash) p.flash.emissiveIntensity = on && (etat.clignote % 400) < 200 ? 2.5 : 0;
        if (p.helice) p.helice.rotation.z -= on ? 0.35 : 0;
        if (p.rad) p.rad.emissiveIntensity = on ? 0.35 : 0;
        if (p.gouttes) p.gouttes.forEach((g, k) => { g.visible = on; g.position.y = -0.02 - ((etat.clignote / 300 + k / 4) % 1) * 0.2; });
      }
      for (const n of numsMoteurs) {
        const m = moteurs[n];
        m.disque.rotation.x = -m.angle;
        m.flecheRot.visible = !m.tapisGlb && Math.abs(m.vitesse) > 0.05;
        m.plan.scale.x = m.vitesse < 0 ? -1 : 1;
        const tg = m.tapisGlb, sens = m.vitesse > 0.05 ? (tg ? 'AVANCE →' : 'AVANT ↻') : m.vitesse < -0.05 ? (tg ? 'RECULE ←' : 'ARRIÈRE ↺') : 'arrêt';
        if (m.et.userData.texte !== sens) {
          const neuf = etiquette((tg ? 'Tapis' : m.nom) + ' · ' + sens, 0, 0.2, 0, m.mo, 0.04, sens === 'arrêt' ? 'rgba(28,34,38,.82)' : 'rgba(30,125,58,.9)');
          neuf.userData.texte = sens; neuf.visible = m.et.visible;
          m.mo.remove(m.et); etiquettes.splice(etiquettes.indexOf(m.et), 1);
          m.et = neuf;
        }
      }
      if (tapis) {
        tapis.rayures.forEach((r, k) => { r.position.x = -tapis.L / 2 + ((((k * tapis.L / tapis.NS + tapis.pos) % tapis.L) + tapis.L) % tapis.L); });
        for (const x of tapis.articles) x.m.position.x = x.a;
        if (tapis.faisceau) tapis.faisceau.visible = !articleSurCellule();
        if (tapis.fleche) { const v = moteurs[tapis.n].vitesse; tapis.fleche.visible = Math.abs(v) > 0.05; tapis.fleche.scale.x = v < 0 ? -1 : 1; }
      }
      if (vantail) {
        if (battants) { battants[0].position.x = -0.58 * portail.pos; battants[1].position.x = 0.58 * portail.pos; } else if (glissant) vantail.position.x = 0.1 + GATE.TRAV * portail.pos; else vantail.position.x = 0.355 + 0.55 * portail.pos;
        levierFerme.rotation.z = portail.pos <= 0.005 ? -0.6 : 0;
        levierOuvert.rotation.z = portail.pos >= 0.995 ? 0.6 : 0;
        if (obstacle) { obstacle.visible = portail.obstacle; faisceau.visible = !portail.obstacle; }
      }
      if (batV1) { batV1.rotation.y = -bat.a1 * Math.PI / 2; batV2.rotation.y = bat.a2 * Math.PI / 2; }      // les vantaux s'ouvrent vers l'observateur
      if (tablier) {                                        // les lames remontent dans le coffre : celles qui y sont entrées sont cachées
        const lames = tablier.userData.lames, decalage = (1 - volet.pos) * 0.6;
        lames.position.y = decalage;
        lames.children.forEach((lame, k) => { lame.visible = -0.02 - k * 0.04 + decalage < -0.005; });
      }
      nuit = entreesF.some(l => l.type === 'crepuscule' && etat.bascules[l.rep]);
      ambiance.intensity = nuit ? 0.22 : 0.85; soleil.intensity = nuit ? 0.12 : 0.75; contre.intensity = nuit ? 0.05 : 0.25;
      scene.background = new T.Color(nuit ? 0x1a2230 : glb ? 0xf1ead9 : 0xe9e7e1);
      if (zonePres) zonePres.material.opacity = de(['detecteur']).some(l => performance.now() < (etat.impulsions[l.rep] || 0)) ? 0.5 : 0.12;
    }

    // écran de l'automate dans le coffret : lignes = [[texte, inversé], …] par ligne
    const [FOND_LCD, ENCRE_LCD] = modele === 'zelio' ? ['#c9e3b5', '#1d3311'] : ['#dceff2', '#10343B'];
    function dessinerEcran(ls, eteint) {
      const g = canvasEcran.getContext('2d');
      g.fillStyle = eteint ? '#9fb0b3' : FOND_LCD; g.fillRect(0, 0, 256, 160);
      g.font = '700 22px Consolas, "Courier New", monospace'; g.textBaseline = 'top';
      ls.slice(0, 6).forEach((segs, i) => {
        let x = 8;
        for (const [t, inv] of segs) {
          const w = g.measureText(t).width;
          if (inv) { g.fillStyle = ENCRE_LCD; g.fillRect(x, 6 + i * 25, w, 24); g.fillStyle = FOND_LCD; } else g.fillStyle = ENCRE_LCD;
          g.fillText(t, x, 8 + i * 25); x += w;
        }
      });
      texEcran.needsUpdate = true;
    }

    // ---------------------------------------------------------------- interactions
    const parRep = Object.fromEntries(entreesF.map(l => [l.rep, l]));
    const rayon = new T.Raycaster(), souris = new T.Vector2();
    let enCours = null;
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
      const l = parRep[cmd];
      if (l && ENTREES[l.type].commande === 'appui') { enCours = cmd; appui(cmd, true); } else clic(cmd);
    });
    const relacher = () => { if (enCours) appui(enCours, false); enCours = null; ctrl.enabled = true; };
    global.addEventListener('pointerup', relacher); global.addEventListener('pointercancel', relacher);
    rendu.domElement.addEventListener('pointermove', e => {
      if (zonePres && !e.buttons) {                                  // la souris passe devant la porte : les détecteurs de présence voient quelqu'un
        const r = rendu.domElement.getBoundingClientRect();
        souris.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
        rayon.setFromCamera(souris, camera);
        if (rayon.intersectObjects([zonePres, zoneV])[0]) for (const l of de(['detecteur'])) etat.impulsions[l.rep] = performance.now() + 700;
      }
      if (!e.buttons) rendu.domElement.style.cursor = viser(e) ? 'pointer' : 'grab';
    });
    function appui(rep, v) { etat.appuis[rep] = v; if (v) finAppui[rep] = performance.now() + 150; }
    function clic(cmd) {
      if (cmd.startsWith('DISJ:')) { const d = disj.find(x => 'DISJ:' + x.id === cmd); if (d) d.ok = true; return; }
      if (cmd === 'TAPIS') { poserArticle(); return; }
      if (cmd === 'ART') { retirerArticles(); return; }
      if (cmd === 'ZONE') { for (const l of de(['detecteur'])) etat.impulsions[l.rep] = performance.now() + DUREE_PRESENCE; return; }
      const l = parRep[cmd]; if (!l) return;
      if (l.type === 'celluleTapis') { if (tapis && tapis.articles.length) retirerArticles(); else poserArticle(); return; }
      const c = ENTREES[l.type].commande;
      if (c === 'appui') { appui(cmd, true); setTimeout(() => appui(cmd, false), 200); }
      else if (c === 'impulsion') etat.impulsions[cmd] = performance.now() + DUREE_PRESENCE;
      else if (c === 'curseur') etat.volts[cmd] = ((etat.volts[cmd] || 0) + 2.5) % 12.5;           // clic dans la vue 3D : 0, 2,5, 5, 7,5, 10 V
      else if (l.type === 'cellule') portail.obstacle = !portail.obstacle;
      else if (c === 'bascule') etat.bascules[cmd] = !etat.bascules[cmd];
    }
    function regler(rep, volts) { etat.volts[rep] = Math.max(0, Math.min(10, +volts || 0)); }

    // ---------------------------------------------------------------- caméra et vues
    const VUES = {
      ensemble: [[0.3, 1.5, 4.5], [0.1, 0.98, 0.4]],
      coffret: [[-0.74, 1.42, 1.15], [-0.82, 1.37, 0.05]],
      pupitre: [[pupitre.position.x + 0.04, pupitre.position.y + 0.04, 0.55 + PW * 0.6], [pupitre.position.x, pupitre.position.y, 0.08]],
    };
    if (!surPupitre.length) delete VUES.pupitre;
    if (numsMoteurs.length) VUES.moteur = magasin ? [[0.5 + numsMoteurs.length * 0.4, 0.78, 0.9 + numsMoteurs.length * 0.15], [0.5, 0.52, 0.32]] : [[0.5 + numsMoteurs.length * 0.8, 1.4, 1.8 + numsMoteurs.length * 0.1], [0.5, 1.0, 0.32]];
    if (vantail) VUES.portail = magasin ? [[0.75, 0.75, 1.95], [0.75, 0.12, 0.78]] : [[1.5, 1.2, 4.3], [1.4, 0.3, 0.78]];
    if (tapis) VUES.tapis = [[0.62, 0.95, 1.25], [0.62, 0.45, 0.32]];
    if (tapis && VUES.moteur) VUES.moteur = [[0.55, 0.78, 0.95], [-0.05, 0.52, 0.32]];
    if (glb) {
      VUES.ensemble = [[1.5, 1.6, 5.6], [1.45, 1.05, 0.3]];
      if (tapis) { VUES.tapis = [[0.62, 1.2, 1.9], [0.62, 0.68, 0.32]]; if (VUES.moteur) VUES.moteur = VUES.tapis; }
      if (battants) VUES.portail = [[PORTE.X, 1.4, 4.6], [PORTE.X, 1.15, PORTE.Z]];
    }
    if (maison && vantail && glissant) { VUES.ensemble = [[2.3, 1.6, 6.8], [2.3, 1.0, 0.3]]; VUES.portail = [[GATE.X + 1.9, 1.5, 4.6], [GATE.X + 1.9, 0.8, GATE.Z]]; ctrl.maxDistance = 12; }
    if (aBattant) { VUES.ensemble = [[2.2, 1.7, 7.4], [2.2, 1.0, 0.3]]; VUES.portail = [[BATT.X, 1.5, 4.8], [BATT.X, 0.8, BATT.Z + 0.3]]; ctrl.maxDistance = 12; }
    if (tablier) VUES.volet = [[0.95, 1.0, 1.3], [0.95, 0.95, 0.0]];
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
    let obs = null;
    if (global.ResizeObserver) { obs = new ResizeObserver(redimensionner); obs.observe(conteneur); }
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
      Object.assign(etat, { appuis: {}, bascules: {}, impulsions: {}, km: {}, Q: {} });
      for (const l of entreesF) if (l.type === 'sonde') etat.volts[l.rep] = 0;
      for (const d of disj) d.ok = true;
      for (const n of numsMoteurs) Object.assign(moteurs[n], { vitesse: 0, chauffe: 0 });
      Object.assign(portail, { pos: 0, butee: 0, obstacle: false }); Object.assign(volet, { pos: 0, butee: 0 }); Object.assign(bat, { a1: 0, a2: 0, bloc: 0, force1: 0, force2: 0 });
      retirerArticles(); if (tapis) { tapis.pos = 0; tapis.butee = 0; }
      etat.alertes.clear();
    }
    function reperes(visibles) { for (const s of etiquettes) s.visible = visibles; }
    // état d'une commande pour le panneau : { actif, libelle }
    function etatCommande(rep) {
      const l = parRep[rep]; if (!l) return { actif: false, libelle: '' };
      const def = ENTREES[l.type];
      let actifC = !!etat.bascules[rep];
      if (l.type === 'cellule') actifC = portail.obstacle;
      if (l.type === 'celluleTapis') actifC = !!tapis && tapis.articles.length > 0;
      if (def.commande === 'impulsion') actifC = performance.now() < (etat.impulsions[rep] || 0);
      if (def.commande === 'appui') actifC = appuye(rep);
      const lib = def.etats ? def.etats[actifC && def.etats[1] ? 1 : 0] : '';
      return { actif: actifC, libelle: lib, volts: etat.volts[rep] };
    }
    function detruire() {
      if (obs) obs.disconnect();
      global.removeEventListener('pointerup', relacher); global.removeEventListener('pointercancel', relacher);
      rendu.dispose(); rendu.domElement.remove();
    }

    return {
      fiche, entrees, analogiques, pas, rendre, dessinerEcran, vue, vues: Object.keys(VUES), appui, clic, regler, reinitialiser, reperes, redimensionner, detruire,
      etatCommande, disjoncteurs: () => disj.map(d => ({ id: 'DISJ:' + d.id, nom: d.nom, ok: d.ok })),
      sorties: () => sortiesF.map(l => l.rep), lignesEntrees: () => entreesF, lignesSorties: () => sortiesF,
      infos: () => ({ portail: portail.pos, battants: [bat.a1, bat.a2], volet: volet.pos, moteurs: Object.fromEntries(numsMoteurs.map(n => [n, moteurs[n].vitesse])), km: Object.assign({}, etat.km) }),
    };
  }

  global.BoxProjet = { creer, normaliser, verifier, ENTREES, SORTIES, BORNES };
})(typeof window !== 'undefined' ? window : globalThis);
