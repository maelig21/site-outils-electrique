// CONTENU PÉDAGOGIQUE de la page « Alarme incendie » : d'après le cours « Alarme incendie » de R. Genç (BP Électricien, 2ème année, Technologie, mise à jour du 6 mars 2026).
// Tout ce qui est propre au cours est ici. Les éléments marqués v: true sont des propositions (scénarios, règles de l'exercice d'implantation, schémas de câblage
// refaits à partir des schémas de principe du cours) : à faire valider par le formateur. Insérer dans alarmes-modele.html à la place de /*CONTENU*/.
const C = (id, x, y, w, h, a, b) => ({ id, x, y, w, h, t: [a, b] });
const CONTENU = {
  cours: {
    titre: 'Alarme incendie',
    diplome: 'BP Électricien · 2ème année · Technologie', formateur: 'R. Genç', maj: '6 mars 2026',
    objectifs: ['Comprendre les principes d’une alarme incendie et des SSI.', 'Identifier les différents types d’Équipements d’Alarme (EA).', 'Connaître les normes en vigueur et leurs évolutions.',
      'Savoir installer et vérifier une alarme incendie dans un bâtiment tertiaire.', 'Comprendre les obligations réglementaires dans les ERP.'],
    competences: [
      ['Analyse et préparation', ['Analyser les conditions d’une opération et son contexte (technique, sécurité, environnement)', 'Évaluer les risques et proposer des mesures de prévention (dont incendie, électricité, co-activité)', 'Exploiter des outils numériques et professionnels (logiciels, schémas, normes, maquettes 3D…)']],
      ['Conception et documentation', ['Définir une installation à l’aide de solutions préétablies (lecture de plans, choix des matériels, identification des contraintes réglementation incendie/ERP)', 'Compléter les documents de l’opération (dossier technique, analyse de risques, fiches d’intervention)']],
      ['Organisation et mise en œuvre', ['Organiser une opération dans son contexte (planning, approvisionnement, coordination des tâches)', 'Réaliser une installation électrique conforme (pose, câblage, raccordements, normes, tests) — inclus : SSI, EA, câblages de sécurité, respect des normes NF S 61-9xx']],
      ['Vérification et réglages', ['Contrôler les caractéristiques de l’installation (continuité, isolement, sélectivité, essais fonctionnels)', 'Régler et paramétrer les matériels (centrale incendie, EA, détecteurs, automatismes, protections…)']],
      ['Validation et communication', ['Valider le fonctionnement de l’installation', 'Communiquer avec le client / usager (explications, consignes, documentation technique)']]],
    role: ['Détecter un début d’incendie', 'Alerter les occupants et déclencher l’évacuation', 'Commander automatiquement des fonctions de sécurité : désenfumage, compartimentage, fermeture de portes coupe-feu, arrêt d’installations techniques', 'Faciliter l’intervention des secours'],
    ssi: 'L’alarme incendie s’intègre dans un SSI : un système de sécurité incendie se compose de l’ensemble des matériels servant à collecter les informations et les ordres liés à la seule sécurité incendie (ceci ne concerne pas les BAES).',
    composition: { cases: [C('ssi', 250, 10, 220, 60, 'SSI', 'Système de Sécurité Incendie'), C('sdi', 40, 130, 220, 70, 'SDI', 'Détection Incendie'), C('smsi', 460, 130, 220, 70, 'SMSI', 'Mise en Sécurité Incendie'),
        C('cmsi', 330, 260, 100, 70, 'CMSI', ''), C('das', 440, 260, 70, 70, 'DAS', ''), C('ea', 520, 260, 80, 70, 'EA', ''), C('us', 610, 260, 80, 70, 'US', '')],
      liens: [['ssi', 'sdi', ''], ['ssi', 'smsi', ''], ['smsi', 'cmsi', ''], ['smsi', 'das', ''], ['smsi', 'ea', ''], ['smsi', 'us', '']] },
    glossaire: [['SSI', 'Système de Sécurité Incendie'], ['SDI', 'Système de Détection Incendie'], ['SMSI', 'Système de Mise en Sécurité Incendie'], ['CMSI', 'Centralisateur de Mise en Sécurité Incendie'],
      ['DAS', 'Dispositif Actionné de Sécurité'], ['EA', 'Équipement d’Alarme'], ['US', 'Unité de Signalisation'], ['ECS', 'Équipement de Contrôle avec Signalisations'], ['UGA', 'Unité de Gestion d’Alarme'],
      ['DM', 'Déclencheur Manuel'], ['BAAL', 'Dispositif autonome qui produit une alarme sonore locale ; il fonctionne seul et ne communique pas avec une centrale d’alarme'],
      ['BAAS type SA', 'Autonome simple : il sonne tout seul'], ['BAAS type MA', 'Autonome mais commandé par une centrale ou un DM'], ['BAAS type MA/ME', 'Combine alarme sonore et message d’évacuation']],
    normes: [['NF S 61-932 (déc. 2024)', 'Installation des SMSI'], ['NF S 61-936 (déc. 2024 / A1 2024)', 'Conception des Équipements d’Alarme (EA)'], ['NF S 61-970 (2024)', 'Installation des SDI'],
      ['NF S 61-942 (2022 + A1 2024)', 'Alarme menace (notion intégrée dans les SSI récents)'], ['NF S 61-933 (et amendements jusqu’en 2025)', 'Maintenance : vérifications mensuelles, trimestrielles, annuelles ; traçabilité et registre de sécurité ; signalisation des défauts'],
      ['NF S 32-001', 'Signal sonore normalisé des diffuseurs']],
    pyramide: [['E', '4'], ['D', '3'], ['C', '2b'], ['B', '2a'], ['A', '1']],      // catégorie de SSI -> type d’EA (du risque le plus faible au plus élevé)
    types: {
      '1': { nom: 'Type 1', cat: 'A', resume: 'Alarme intégrée au SDI', texte: ['Alarme intégrée au SDI, utilisée dans la majorité des grands ERP et du tertiaire à forte occupation.', 'Les alarmes incendie de type 1 sont obligatoirement associées à des SSI (ECS : Équipement de Contrôle avec Signalisations, avec un CMSI intégré ou dissocié).', 'C’est le système le plus avancé, composé notamment d’un système de détection d’incendie automatique (SDI).'],
        schema: { cases: [C('ecs', 250, 125, 200, 110, 'ECS + CMSI', 'centrale SSI'), C('rep', 20, 140, 160, 80, 'Report', 'd’informations'), C('det', 530, 10, 170, 65, 'Détecteurs', 'automatiques'), C('dm', 530, 95, 170, 65, 'Déclencheurs', 'manuels'), C('dif', 530, 180, 170, 65, 'Diffuseurs', 'sonores (EA)'), C('das', 530, 265, 170, 65, 'DAS', 'désenfumage, portes')],
          liens: [['ecs', 'rep', ''], ['ecs', 'det', 'bus de détection'], ['ecs', 'dm', 'bus de détection'], ['ecs', 'dif', 'ligne diffuseurs'], ['ecs', 'das', 'commande DAS']] } },
      '2a': { nom: 'Type 2a', cat: 'B', resume: 'UGA + CMSI', texte: ['UGA + CMSI (nouveauté 2024 : possibilité d’utiliser un CMSI de catégorie B uniquement pour l’évacuation) : elle allège les contraintes d’un SSI de catégorie B.',
        'Composé d’un tableau d’alarme et d’un centralisateur de mise en sécurité incendie conventionnel, avec unité de gestion d’alarme (UGA) qui permet de gérer l’évacuation du bâtiment.',
        'La gamme ECB est idéale pour les petits établissements nécessitant 2 à 8 zones de détection manuelle conventionnelle et la gestion de quelques zones de mise en sécurité (établissements scolaires, magasins…), mais où la détection automatique d’incendie n’est pas exigée.'],
        schema: { cases: [C('c', 250, 125, 200, 110, 'Centrale', 'UGA + CMSI'), C('al', 20, 40, 160, 70, 'Alimentation', '230 V'), C('rep', 20, 250, 160, 70, 'Report', 'd’informations'), C('dm', 530, 10, 170, 70, 'Déclencheurs', 'manuels'), C('dif', 530, 105, 170, 70, 'Diffuseurs', 'sonores'), C('das', 530, 200, 170, 70, 'DAS', 'désenfumage, portes'), C('ren', 530, 290, 170, 60, 'Renvoi', 'd’état d’alarme')],
          liens: [['al', 'c', '230 V'], ['c', 'rep', ''], ['c', 'dm', 'ligne DM'], ['c', 'dif', 'ligne diffuseurs'], ['c', 'das', 'commande DAS'], ['c', 'ren', 'contact']] } },
      '2b': { nom: 'Type 2b', cat: 'C', resume: 'BAAS + déclencheurs manuels', texte: ['BAAS (type Pr, principal) + déclencheurs manuels.', 'Le BAAS principal reçoit les boucles de DM (2 boucles) et commande les BAAS : jusqu’à 200 BAAS par ligne.', 'Autonomie du BAAS type Pr : 12 h en veille + 5 min en alarme ; type Sa : 72 h en veille + 5 min en alarme.'],
        schema: { cases: [C('pr', 250, 125, 200, 110, 'BAAS type Pr', 'principal'), C('al', 20, 40, 160, 70, 'Alimentation', '230 V'), C('dm', 20, 250, 160, 70, 'Boucles de DM', '(2 boucles)'), C('baas', 530, 40, 170, 80, 'BAAS', 'sonores / lumineux'), C('syn', 530, 240, 170, 80, 'Tableaux', 'de synthèse')],
          liens: [['al', 'pr', '230 V'], ['dm', 'pr', 'boucle DM'], ['pr', 'baas', 'ligne BAAS'], ['pr', 'syn', 'liaison']] } },
      '3': { nom: 'Type 3', cat: 'D', resume: 'BAAS principal (maître) + BAAS satellite (esclave)', texte: ['BAAS principal (maître) + BAAS satellite (esclave).', 'Les déclencheurs manuels (32 au maximum par ligne) sont reliés au BAAS maître, qui communique avec les satellites par un bus.', 'Option : commande de mise en sécurité (DAS), par exemple compartimentage avec portes coupe-feu, avec une alimentation électrique pour les DAS.'],
        schema: { cases: [C('ma', 250, 125, 200, 110, 'BAAS maître', 'Ma / Ma ME'), C('al', 20, 40, 160, 70, 'Alimentation', '230 V'), C('dm', 20, 250, 160, 70, 'Déclencheurs', 'manuels (32 max)'), C('sat', 530, 20, 170, 70, 'BAAS satellites', 'Ma'), C('tlu', 530, 125, 170, 70, 'Option : TLU', 'vers éclairage sécurité'), C('das', 530, 240, 170, 80, 'Option : DAS', 'portes coupe-feu')],
          liens: [['al', 'ma', '230 V'], ['dm', 'ma', 'ligne DM'], ['ma', 'sat', 'bus de communication'], ['ma', 'tlu', ''], ['ma', 'das', 'commande MS']] } },
      '4': { nom: 'Type 4', cat: 'E', resume: 'Matériel autonome simple', texte: ['Matériel autonome simple (typique des petits locaux).', 'C’est le dispositif d’alerte incendie le plus couramment utilisé dans les ERP de petite taille et dans de nombreux locaux professionnels.', 'Simple à installer, économique et conforme aux normes françaises, il joue un rôle essentiel dans la détection précoce d’un départ de feu et dans l’organisation d’une évacuation rapide et maîtrisée.',
        'Sa mission est claire : alerter immédiatement les occupants en diffusant un signal sonore distinct et suffisamment puissant pour être entendu en tout point du bâtiment.'],
        schema: { cases: [C('b', 220, 100, 280, 160, 'Alarme de type 4', 'autonome (BAAS SA)'), C('dm', 20, 135, 160, 90, 'Déclencheur', 'manuel intégré'), C('s', 540, 135, 160, 90, 'Signal', 'sonore')], liens: [['dm', 'b', ''], ['b', 's', '']] } },
    },
    criteres: [['Type d’ERP', 'Détermine le niveau réglementaire obligatoire', 'Les ERP recevant du public → EA type 2 ou 1'], ['Effectif total', 'Plus l’effectif est élevé, plus l’alarme doit être performante', '< 300 : EA 3 ou 4 • > 700 : EA 1'],
      ['Vulnérabilité du public', 'Implique une alarme plus directive, souvent vocale', 'Crèches, hôpitaux, EHPAD → EA type 1 (vocale)'], ['Complexité du bâtiment', 'Nécessite une gestion par zones et un pilotage centralisé', 'Bâtiments à plusieurs niveaux → EA 1 ou 2a'],
      ['Nature du risque incendie', 'Peut imposer une alarme automatique et plus réactive', 'Locaux techniques, ateliers → EA 1 ou 2'], ['Exigences acoustiques', 'Impose le type et le nombre de diffuseurs sonores', 'Zones bruyantes → EA renforcée (plusieurs BAAS)'],
      ['Présence d’un SSI', 'Le type de SSI conditionne directement l’alarme', 'SSI A → EA 1 • SSI B → EA 2a/2b'], ['Besoin d’un déclenchement centralisé', 'Oriente vers des systèmes plus complexes', 'Évacuation par zones → EA 1 ou 2a'],
      ['Besoin ou non de message vocal', 'Si évacuation dirigée, alarme vocale obligatoire', 'BAAS MA/ME • UGA sur SSI A']],
    evolutions: [['Mise à jour des normes SSI (AFNOR – déc. 2024 / mars 2025)', 'UGA2 (unité de gestion d’alarme de type 2) ; intégration de l’alarme menace dans le SSI ; services à distance (supervision / télémaintenance).'],
      ['Évolutions réglementaires ERP (2025–2026)', 'L’arrêté du 1er décembre 2025, applicable au 1er janvier 2026, modifie le règlement de sécurité incendie ERP. Tous les ERP de 5ᵉ catégorie doivent afficher un plan d’intervention incendie visible à chaque accès, pour faciliter l’action des secours et compléter les obligations SSI.']],
    pose: [['Positionnement des DM', ['1,30 m ± 0,20 m du sol', 'À proximité des issues', 'Visibles et accessibles']], ['Diffuseurs sonores EA', ['Niveau minimal : 65 dB(A) ; 5 dB au-dessus du bruit ambiant', 'Signal normalisé (NF S 32-001)']], ['Diffuseurs lumineux (si nécessaire)', ['Obligatoires pour locaux bruyants', 'Couleur rouge']]],
    etapes: ['Étude des risques et du type d’ERP', 'Détermination du type d’EA', 'Implantation des DM (déclencheurs manuels)', 'Implantation des diffuseurs sonores / lumineux', 'Câblage selon règles SMSI / SDI', 'Essais de réception et PV'],
    maintenance: 'La maintenance régulière est obligatoire. La norme NF S 61-933 (et amendements jusqu’en 2025) détaille : vérifications mensuelles, trimestrielles, annuelles ; traçabilité et registre de sécurité ; signalisation des défauts.',
    etude: ['Déterminer les risques et le type d’alarme nécessaire aux locaux (plan)', 'Choisir / lister les équipements nécessaires à installer (Excel)', 'Implanter les déclencheurs manuels sur le plan (AutoCAD)', 'Implanter les diffuseurs sonores et lumineux (AutoCAD)', 'Implanter les BAES pour l’évacuation (AutoCAD)', 'Réaliser le câblage unifilaire selon les règles incendie (AutoCAD)', 'Créer un fichier Word résumant les travaux nécessaires ainsi que les plans et le listing'],
    recherche: ['Relever les obligations NF S 61-936 pour les diffuseurs', 'Identifier les annexes de la NF S 61-932 sur le désenfumage'],
  },

  // ---- Exercice « Choisir le type d’alarme » : d’abord la correspondance catégorie de SSI -> EA (schéma du cours), puis des situations tirées du tableau des critères
  choix: {
    situations: [   // texte, types acceptés (tous ceux que donne le tableau du cours), réponse affichée
      { q: 'Un établissement recevant du public (ERP) : quel niveau d’EA est obligatoire ?', ok: ['1', '2a', '2b'], rep: 'EA type 2 ou 1' },
      { q: 'Un établissement dont l’effectif total est inférieur à 300 personnes.', ok: ['3', '4'], rep: 'EA 3 ou 4' },
      { q: 'Un établissement dont l’effectif total dépasse 700 personnes.', ok: ['1'], rep: 'EA 1' },
      { q: 'Une crèche, un hôpital ou un EHPAD (public vulnérable).', ok: ['1'], rep: 'EA type 1 (vocale)' },
      { q: 'Un bâtiment à plusieurs niveaux (gestion par zones, pilotage centralisé).', ok: ['1', '2a'], rep: 'EA 1 ou 2a' },
      { q: 'Des locaux techniques ou des ateliers (nature du risque incendie).', ok: ['1', '2a', '2b'], rep: 'EA 1 ou 2' },
      { q: 'Un bâtiment équipé d’un SSI de catégorie A.', ok: ['1'], rep: 'SSI A → EA 1' },
      { q: 'Une évacuation à gérer par zones (déclenchement centralisé).', ok: ['1', '2a'], rep: 'EA 1 ou 2a' }],
    v: true,
  },

  // ---- Questions de cours (QCM) : toutes les réponses viennent du cours ; les mauvais choix sont proposés par nous
  questions: [
    { q: 'À quelle hauteur place-t-on les déclencheurs manuels (DM) ?', o: ['0,80 m ± 0,20 m du sol', '1,30 m ± 0,20 m du sol', '1,80 m ± 0,20 m du sol', '2,10 m ± 0,20 m du sol'], r: 1, e: 'DM à 1,30 m ± 0,20 m du sol, à proximité des issues, visibles et accessibles.' },
    { q: 'Quel est le niveau sonore minimal d’un diffuseur sonore d’EA ?', o: ['45 dB(A)', '55 dB(A), quel que soit le bruit ambiant', '65 dB(A) et 5 dB au-dessus du bruit ambiant', '90 dB(A) à 1 mètre uniquement'], r: 2, e: 'Niveau minimal : 65 dB(A) ; 5 dB au-dessus du bruit ambiant.' },
    { q: 'Quelle norme définit le signal sonore normalisé ?', o: ['NF S 32-001', 'NF S 61-932', 'NF S 61-970', 'NF C 15-100'], r: 0, e: 'Signal normalisé : NF S 32-001.' },
    { q: 'Quelle norme traite de la conception des Équipements d’Alarme (EA) ?', o: ['NF S 61-932', 'NF S 61-936', 'NF S 61-970', 'NF S 61-933'], r: 1, e: 'NF S 61-936 : conception des EA (NF S 61-932 : installation des SMSI ; NF S 61-970 : installation des SDI).' },
    { q: 'Quelle norme traite de l’installation des SDI (détection) ?', o: ['NF S 61-970', 'NF S 61-936', 'NF S 61-942', 'NF S 61-933'], r: 0, e: 'NF S 61-970 : installation des SDI.' },
    { q: 'Quelle norme détaille la maintenance (vérifications mensuelles, trimestrielles, annuelles) ?', o: ['NF S 61-932', 'NF S 61-936', 'NF S 61-933', 'NF S 61-942'], r: 2, e: 'NF S 61-933 (et amendements jusqu’en 2025) : maintenance, registre de sécurité, signalisation des défauts.' },
    { q: 'De quelle couleur sont les diffuseurs lumineux, obligatoires dans les locaux bruyants ?', o: ['Blanc', 'Vert', 'Rouge', 'Bleu'], r: 2, e: 'Diffuseurs lumineux : obligatoires pour locaux bruyants, de couleur rouge.' },
    { q: 'Qu’est-ce qu’un BAAL ?', o: ['Un dispositif autonome qui produit une alarme sonore locale, sans centrale', 'Un centralisateur de mise en sécurité incendie', 'Un détecteur automatique de fumée', 'Un bloc autonome d’éclairage de sécurité'], r: 0, e: 'BAAL : dispositif autonome qui produit une alarme sonore locale ; il fonctionne seul et ne communique pas avec une centrale d’alarme.' },
    { q: 'Que combine un BAAS de type MA/ME ?', o: ['Une alarme sonore et un message d’évacuation', 'Une alarme sonore et une alarme lumineuse', 'Un détecteur et un déclencheur manuel', 'Une centrale et un répétiteur'], r: 0, e: 'BAAS MA/ME : alarme sonore + message d’évacuation.' },
    { q: 'Quel type de BAAS « sonne tout seul » ?', o: ['Le type MA', 'Le type SA', 'Le type MA/ME', 'Aucun : un BAAS est toujours commandé'], r: 1, e: 'BAAS type SA : autonome simple, il sonne tout seul (MA : commandé par une centrale ou un DM).' },
    { q: 'Quel équipement d’alarme correspond à un SSI de catégorie A ?', o: ['Type 4', 'Type 3', 'Type 2b', 'Type 1'], r: 3, e: 'Catégorie E → type 4 ; D → 3 ; C → 2b ; B → 2a ; A → 1.' },
    { q: 'Que doivent afficher, depuis le 1er janvier 2026, tous les ERP de 5ᵉ catégorie ?', o: ['Un plan d’intervention incendie visible à chaque accès', 'Le registre de sécurité à l’entrée', 'Le certificat de l’alarme au guichet', 'La liste des occupants par étage'], r: 0, e: 'Arrêté du 1er décembre 2025 : plan d’intervention incendie visible à chaque accès, pour faciliter l’action des secours.' },
    { q: 'Les BAES font-ils partie du SSI ?', o: ['Oui, comme les diffuseurs', 'Oui, comme les DAS', 'Non, le SSI ne concerne pas les BAES', 'Seulement dans un ERP de 5ᵉ catégorie'], r: 2, e: 'Le SSI regroupe les matériels liés à la seule sécurité incendie (ceci ne concerne pas les BAES).' },
    { q: 'Combien de déclencheurs manuels au maximum sur la ligne d’un BAAS maître (EA de type 3) ?', o: ['8', '16', '32', '200'], r: 2, e: 'Déclencheurs manuels (maximum : 32) — d’après le schéma d’application du cours.' },
  ],

  // ---- Implantation : le plan est celui d’un petit bâtiment de plain-pied (proposition, à valider)
  batiment: {
    salles: [
      { id: 'bureau', nom: 'Bureau', x: 40, y: 40, w: 220, h: 190 }, { id: 'atelier', nom: 'Atelier (bruyant)', x: 260, y: 40, w: 260, h: 190 }, { id: 'stockage', nom: 'Stockage', x: 520, y: 40, w: 180, h: 190 },
      { id: 'entree', nom: 'Entrée', x: 40, y: 230, w: 200, h: 160 }, { id: 'couloir', nom: 'Couloir', x: 240, y: 230, w: 270, h: 160 }, { id: 'technique', nom: 'Local technique', x: 510, y: 230, w: 190, h: 160 }],
    portes: [[40, 310, 'v'], [700, 310, 'v'], [150, 230, 'h'], [330, 230, 'h'], [510, 310, 'v'], [620, 230, 'h']],
    issues: [{ nom: 'la porte d’entrée', x: 40, y: 310 }, { nom: 'l’issue de secours', x: 700, y: 310 }],
    fenetres: [[110, 40, 'h'], [370, 40, 'h'], [590, 40, 'h']],
  },
  implantation: {
    appareils: [
      { id: 'dm', nom: 'Déclencheur manuel (DM)', couleur: '#D0342C', forme: 'carre-petit' },
      { id: 'sonore', nom: 'Diffuseur sonore', couleur: '#E8A317', forme: 'triangle' },
      { id: 'lumineux', nom: 'Diffuseur lumineux', couleur: '#C4561F', forme: 'rond' },
      { id: 'baes', nom: 'BAES (évacuation)', couleur: '#2E8B57', forme: 'carre' }],
    regles: [
      { txt: 'Un déclencheur manuel à proximité de chaque issue (porte d’entrée et issue de secours)', test: p => p.issues().every(i => p.pres('dm', i, 90) >= 1) },
      { txt: 'Un diffuseur sonore dans chaque local et dans le couloir, pour être entendu en tout point du bâtiment', test: p => ['bureau', 'atelier', 'stockage', 'entree', 'couloir', 'technique'].every(s => p.nb('sonore', [s]) >= 1), salles: s => s !== '' && 'sonore' },
      { txt: 'Un diffuseur lumineux dans l’atelier (local bruyant)', test: p => p.nb('lumineux', ['atelier']) >= 1, salles: s => s === 'atelier' && 'lumineux' },
      { txt: 'Un BAES à proximité de chaque issue, pour l’évacuation', test: p => p.issues().every(i => p.pres('baes', i, 100) >= 1) }],
    v: true,
  },

  // ---- Câblage : liaisons entre les équipements, d’après les schémas de principe du cours (les câbles sont ceux annotés sur ces schémas)
  cablages: [
    { id: 'type1', titre: 'EA type 1 : centrale ECS + CMSI', consigne: 'Reliez la centrale aux détecteurs et déclencheurs manuels (bus de détection), aux diffuseurs sonores et aux DAS.', v: true,
      boites: [{ id: 'c', nom: 'ECS + CMSI', centrale: true, x: 30, y: 30, w: 170, bornes: [['bus', 'Bus de détection', 'r'], ['dif', 'Ligne diffuseurs', 'r'], ['das', 'Commande DAS', 'r']] },
        { id: 'det', nom: 'Détecteurs et DM', x: 400, y: 20, w: 170, bornes: [['bus', 'Bus', 'l']] }, { id: 'dif', nom: 'Diffuseurs sonores', x: 400, y: 120, w: 170, bornes: [['l', 'Ligne', 'l']] }, { id: 'das', nom: 'DAS', x: 400, y: 220, w: 170, bornes: [['cde', 'Commande', 'l']] }],
      attendus: [['c.bus', 'det.bus', '1 paire 8/10 (type SYT)'], ['c.dif', 'dif.l', '2 × 1,5 mm² (type CR1)'], ['c.das', 'das.cde', '2 × 1,5 mm² (type CR1)']] },
    { id: 'type2a', titre: 'EA type 2a : UGA + CMSI', consigne: 'Alimentez la centrale en 230 V, puis reliez-la aux déclencheurs manuels, aux diffuseurs sonores, aux DAS et au tableau de report.', v: true,
      boites: [{ id: 'al', nom: 'Alimentation 230 V', x: 20, y: 20, w: 150, bornes: [['s', 'Sortie 230 V', 'r']] },
        { id: 'c', nom: 'UGA + CMSI', centrale: true, x: 270, y: 20, w: 170, bornes: [['alim', 'Alimentation', 'l'], ['dm', 'Ligne DM', 'r'], ['dif', 'Ligne diffuseurs', 'r'], ['das', 'Commande DAS', 'r'], ['rep', 'Report', 'r']] },
        { id: 'dm', nom: 'Déclencheurs manuels', x: 540, y: 10, w: 150, bornes: [['l', 'Ligne', 'l']] }, { id: 'dif', nom: 'Diffuseurs sonores', x: 540, y: 95, w: 150, bornes: [['l', 'Ligne', 'l']] },
        { id: 'das', nom: 'DAS', x: 540, y: 180, w: 150, bornes: [['cde', 'Commande', 'l']] }, { id: 'rep', nom: 'Tableau de report', x: 540, y: 265, w: 150, bornes: [['l', 'Liaison', 'l']] }],
      attendus: [['al.s', 'c.alim', '230 V ~ 50/60 Hz'], ['c.dm', 'dm.l', '1 paire 8/10 ou 9/10 (CR1)'], ['c.dif', 'dif.l', '2 conducteurs (CR1), 2 × 1,5 mm² minimum'], ['c.das', 'das.cde', '2 conducteurs, 8/10 à 1,5 mm²'], ['c.rep', 'rep.l', '2 paires (CR1)']] },
    { id: 'type2b', titre: 'EA type 2b : BAAS principal + boucles de DM', consigne: 'Alimentez le BAAS principal, reliez les deux boucles de déclencheurs manuels, la ligne de BAAS et le tableau de synthèse.', v: true,
      boites: [{ id: 'al', nom: 'Alimentation 230 V', x: 20, y: 20, w: 150, bornes: [['s', 'Sortie 230 V', 'r']] },
        { id: 'pr', nom: 'BAAS type Pr', centrale: true, x: 270, y: 20, w: 170, bornes: [['alim', 'Alimentation', 'l'], ['b1', 'Boucle DM 1', 'l'], ['b2', 'Boucle DM 2', 'l'], ['ligne', 'Ligne BAAS', 'r'], ['syn', 'Synthèse', 'r']] },
        { id: 'd1', nom: 'Boucle de DM 1', x: 20, y: 130, w: 150, bornes: [['s', 'Boucle', 'r']] }, { id: 'd2', nom: 'Boucle de DM 2', x: 20, y: 230, w: 150, bornes: [['s', 'Boucle', 'r']] },
        { id: 'baas', nom: 'BAAS', x: 540, y: 20, w: 150, bornes: [['l', 'Ligne', 'l']] }, { id: 'syn', nom: 'Tableau de synthèse', x: 540, y: 140, w: 150, bornes: [['l', 'Liaison', 'l']] }],
      attendus: [['al.s', 'pr.alim', '2 × 1,5 mm² (type C2)'], ['d1.s', 'pr.b1', '1 paire 8/10 (type SYS)'], ['d2.s', 'pr.b2', '1 paire 8/10 (type SYS)'], ['pr.ligne', 'baas.l', '1 paire 8/10 (type SYS), 1000 m max'], ['pr.syn', 'syn.l', '1 paire 8/10 (type SYS)']] },
    { id: 'type3', titre: 'EA type 3 : BAAS maître + BAAS satellite', consigne: 'Alimentez le BAAS maître et le satellite, reliez le bus de communication, les deux lignes de déclencheurs manuels et la commande du boîtier TLU.', v: true,
      boites: [{ id: 'al', nom: 'Alimentation 230 V', x: 20, y: 20, w: 150, bornes: [['s1', 'Sortie 1', 'r'], ['s2', 'Sortie 2', 'r']] },
        { id: 'ma', nom: 'BAAS maître', centrale: true, x: 270, y: 20, w: 170, bornes: [['alim', 'Alimentation', 'l'], ['dm1', 'Ligne DM 1', 'l'], ['dm2', 'Ligne DM 2', 'l'], ['bus', 'Bus', 'r'], ['tlu', 'Sortie TLU', 'r']] },
        { id: 'd1', nom: 'DM ligne 1 (32 max)', x: 20, y: 150, w: 150, bornes: [['s', 'Ligne', 'r']] }, { id: 'd2', nom: 'DM ligne 2 (32 max)', x: 20, y: 250, w: 150, bornes: [['s', 'Ligne', 'r']] },
        { id: 'sat', nom: 'BAAS satellite', x: 540, y: 20, w: 150, bornes: [['alim', 'Alimentation', 'l'], ['bus', 'Bus', 'l']] }, { id: 'tlu', nom: 'Boîtier TLU', x: 540, y: 150, w: 150, bornes: [['cde', 'Commande', 'l']] }],
      attendus: [['al.s1', 'ma.alim', '2 × 1,5 mm² (cat. C2)'], ['al.s2', 'sat.alim', '2 × 1,5 mm² (cat. C2)'], ['ma.bus', 'sat.bus', '1 paire 8/10 ou 9/10 (cat. C2, ex. SYT1)'], ['d1.s', 'ma.dm1', '1 paire 8/10 ou 9/10 (cat. C2)'], ['d2.s', 'ma.dm2', '1 paire 8/10 ou 9/10 (cat. C2)'], ['ma.tlu', 'tlu.cde', '1 paire 8/10 ou 9/10 (cat. C2, ex. SYT1)']] },
  ],

  // exercices « donnables » (identifiants du suivi : alarmes:incendie:<id>)
  exos: [
    { id: 'choix', mode: 'choisir', titre: 'Choisir le type d’alarme' }, { id: 'questions', mode: 'questions', titre: 'Questions de cours' }, { id: 'implantation', mode: 'implanter', titre: 'Implantation sur plan' },
    { id: 'cablage-type1', mode: 'cabler', cab: 'type1', titre: 'Câblage EA type 1' }, { id: 'cablage-type2a', mode: 'cabler', cab: 'type2a', titre: 'Câblage EA type 2a' },
    { id: 'cablage-type2b', mode: 'cabler', cab: 'type2b', titre: 'Câblage EA type 2b' }, { id: 'cablage-type3', mode: 'cabler', cab: 'type3', titre: 'Câblage EA type 3' }],
};
