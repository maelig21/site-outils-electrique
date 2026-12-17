// =====================================================================================================
// VERSIONS DU SITE MEV ET NOUVEAUTÉS — à mettre à jour à CHAQUE mise en ligne, par chacun des formateurs.
// Ajoutez une entrée EN HAUT de la liste : numéro suivant (1.1, 1.2… ; 2.0 pour un gros changement),
// date, auteur, et les changements en phrases courtes. Puis reconstruisez l'accueil :
//     pwsh -File sources/accueil/construire-accueil.ps1
// À la connexion, chaque formateur voit une fenêtre avec les versions qu'il n'a pas encore validées
// (bouton « OK, j'ai vu ») : on sait ainsi ce que l'autre a modifié.
// =====================================================================================================
window.MEV_VERSIONS = [
  {
    v: '3.3', date: '17/12/2026', auteur: 'Maëlig',
    changements: [
      'Espace formateur : nouvel onglet « Jeux de classe » avec l\'escape game « Le chantier consigné » (QR code à imprimer pour les tablettes des équipes, écran de jeu, matériel et guide).'
    ]
  },
  {
    v: '3.2', date: '17/12/2026', auteur: 'Maëlig',
    changements: [
      'Schémas de maquettes : avec plusieurs murs, les cotes du bas repartent de zéro au début de chaque mur (un zéro et une largeur par mur). Même chose dans la grille d\'évaluation (positions attendues depuis la gauche du mur).'
    ]
  },
  {
    v: '3.1', date: '17/12/2026', auteur: 'Maëlig',
    changements: [
      'Schémas de maquettes : un appareil au bout d\'une goulotte y reste quand on le déplace, et la goulotte le suit (plus de goulotte qui raccourcit). Pour le coller sur le côté de la goulotte, il faut le glisser en maintenant la touche Alt.'
    ]
  },
  {
    v: '3.0', date: '17/12/2026', auteur: 'Maëlig',
    changements: [
      'Schémas de maquettes : un appareil sans repère (par exemple un thermostat posé dans une boîte encastrée) affiche maintenant TH1, ou au minimum TH, au lieu d\'un carré blanc vide.'
    ]
  },
  {
    v: '2.9', date: '16/12/2026', auteur: 'Maëlig',
    changements: [
      'Schémas de maquettes : un appareil décollé du bout de sa goulotte a maintenant un bouton « Remettre au bout de la goulotte » (dans ses propriétés), qui marche aussi quand la goulotte est en biais. Le glisser près de l\'embout accepte une distance plus grande.'
    ]
  },
  {
    v: '2.8', date: '16/12/2026', auteur: 'Maëlig',
    changements: [
      'Schémas de maquettes : un appareil qui s\'est décollé du bout de sa goulotte se remet en place en le glissant près de l\'embout (ou en glissant l\'embout sur l\'appareil) : la goulotte repart de l\'appareil et l\'embout disparaît.'
    ]
  },
  {
    v: '2.7', date: '16/12/2026', auteur: 'Maëlig',
    changements: [
      'Schémas de maquettes : l\'embout de goulotte suit l\'orientation de la goulotte, même quand elle est en biais.'
    ]
  },
  {
    v: '2.6', date: '16/12/2026', auteur: 'Maëlig',
    changements: [
      'Schémas de maquettes : raccord de goulottes refait. On choisit la goulotte principale (clic sur le raccord, « Goulotte principale ») ; les autres viennent s\'y raccorder en épousant sa paroi, et les parties blanches se relient en une seule pièce.'
    ]
  },
  {
    v: '2.5', date: '16/12/2026', auteur: 'Maëlig',
    changements: [
      'Schémas de maquettes : quand plusieurs goulottes se rejoignent, plus de gros carré blanc. Les goulottes forment une seule pièce avec des traits de coupe. On choisit la coupe en cliquant sur le raccord : automatique, onglet 45°, bout droit 90° ou sans trait.'
    ]
  },
  {
    v: '2.4', date: '16/12/2026', auteur: 'Maëlig',
    changements: [
      'Schémas de maquettes : en pose encastrée aussi, un appareil posé sur le tableau devient un module rangé dans la rangée (plus de rond dans le tableau).'
    ]
  },
  {
    v: '2.3', date: '16/12/2026', auteur: 'Maëlig',
    changements: [
      'Schémas de maquettes : le tableau Drivia peut être à 1 ou 2 rangées (choix dans ses propriétés quand on clique dessus). À 1 rangée, le coffret est moins haut (19 cm, modifiable) et les modules se rangent dans l\'unique rangée.'
    ]
  },
  {
    v: '2.2', date: '14/12/2026', auteur: 'Maëlig',
    changements: [
      'Schémas de maquettes : un appareil posé sur le tableau (minuterie, télérupteur, contacteur, prise, interrupteur, bouton poussoir) devient un module qui se range tout seul dans une des 2 rangées, sans coordonnées ni cote. Sorti du tableau, il redevient un appareil normal.'
    ]
  },
  {
    v: '2.1', date: '14/12/2026', auteur: 'Maëlig',
    changements: [
      'Schémas de maquettes : avec plusieurs murs, la coordonnée X repart de 0 à la gauche du mur où l\'on se trouve (barre d\'état et propriétés de l\'appareil).'
    ]
  },
  {
    v: '2.0', date: '10/12/2026', auteur: 'Maëlig',
    changements: [
      'Schémas de maquettes : la prise spécialisée s\'appelle simplement « Prise spécialisée » (plus de « 20/32 A »).'
    ]
  },
  {
    v: '1.9', date: '10/12/2026', auteur: 'Maëlig',
    changements: [
      'Schémas électriques : les repères 1 et 2 des va-et-vient ne sont plus cachés par les bornes grises (bac à sable et schémas de dépannage).'
    ]
  },
  {
    v: '1.8', date: '10/12/2026', auteur: 'Maëlig',
    changements: [
      'Schémas électriques : les interrupteurs, va-et-vient, poussoirs et inverseurs de volet sont dessinés dans un carré, comme les appareils des schémas multifilaires des cours (bornes en points + lame), au lieu d\'un rond. Va-et-vient : bornes repérées L, 1, 2 et appareil écarté du disjoncteur.'
    ]
  },
  {
    v: '1.7', date: '09/12/2026', auteur: 'Maëlig',
    changements: [
      'Schémas de maquettes : le tableau est un coffret Drivia 2 rangées de 13 modules (25 × 30 cm), dessiné avec ses deux rangées (deux rectangles vides) sur la maquette.'
    ]
  },
  {
    v: '1.6', date: '04/12/2026', auteur: 'Maëlig',
    changements: [
      'Récap de la classe : colonne « Entreprise » avec une case à cocher par élève (✓ = déjà envoyé) pour choisir à qui « Envoyer à l\'entreprise ».'
    ]
  },
  {
    v: '1.5', date: '04/12/2026', auteur: 'Maëlig',
    changements: [
      '« Envoyer à l\'entreprise » : on coche les élèves dont l\'entreprise reçoit la grille (ceux déjà envoyés sont décochés, avec la date).'
    ]
  },
  {
    v: '1.4', date: '04/12/2026', auteur: 'Maëlig',
    changements: [
      '« Envoyer à l\'entreprise » : avant l\'envoi, une fenêtre montre l\'objet et le message proposés, modifiables ({apprenti}, {classe}, {tp} remplacés automatiquement) ; le dernier texte est retenu.'
    ]
  },
  {
    v: '1.3', date: '03/12/2026', auteur: 'Maëlig',
    changements: [
      'Grille d\'évaluation : adresse e-mail de l\'entreprise (tuteur) de chaque apprenti, dans « E-mails des élèves de la classe ».',
      'Bouton « Envoyer à l\'entreprise » branché : chaque entreprise reçoit la grille complète de son apprenti uniquement (photos et fiches de dépannage jointes).'
    ]
  },
  {
    v: '1.2', date: '03/12/2026', auteur: 'Maëlig',
    changements: [
      'Grille d\'évaluation : bouton « Envoyer à l\'entreprise » sous le récapitulatif de la classe (affiché seulement, l\'envoi n\'est pas encore branché).'
    ]
  },
  {
    v: '1.1', date: '01/12/2026', auteur: 'Maëlig',
    changements: [
      'Grille d\'évaluation : le récapitulatif de la classe n\'affiche plus les élèves en double.'
    ]
  },
  {
    v: '1.0', date: '01/12/2026', auteur: 'Maëlig',
    changements: [
      'Numéro de version du site et fenêtre « Nouveautés » à la connexion des formateurs.',
      'Fiche de mise en service : le formateur marque les lignes « À refaire » (en rouge) et renvoie la fiche ; pastille rouge chez l\'apprenti.',
      'Grille d\'évaluation : tableau de suivi de la fiche de mise en service pour toute la classe.',
      'Fiche de dépannage des apprentis (schéma en plein écran, tests, jointe à un TP) ; envoyée avec la grille par mail.',
      'Schémas de maquettes : contacteur, thermostat et radiateur ; maquette de base de Vannes en pose encastrée ; grilles à 3 critères par circuit (8 + 2 + 2).',
      'Connexion des apprentis avec leur adresse e-mail, mot de passe oublié pour tous, œil pour voir le mot de passe.',
      'Maquette KNX : exercices de la bibliothèque avec le matériel imposé (références ETS) ; touche Prog des modules dans le tableau.'
    ]
  }
];
