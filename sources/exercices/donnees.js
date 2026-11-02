// Bibliothèque d'exercices KNX / LOGO! / Zelio. Les textes acceptent **gras** ; chaque exercice peut être imprimé ou donné à un groupe.
// Les exercices LOGO! et Zelio partagent le même cahier des charges (câblage fixe de la box) : voir paire() plus bas.
(function (global) {
  'use strict';

  // ---- câblage fixe de la box (maquettes LOGO! et Zelio)
  const E = { S1: ['I1', 'S1', 'Bouton marche avant (vert, contact à fermeture)'], S2: ['I2', 'S2', 'Bouton marche arrière (vert, contact à fermeture)'],
    S3: ['I3', 'S3', 'Bouton arrêt (rouge, contact à ouverture : vaut 1 au repos)'], S0: ['I4', 'S0', 'Arrêt d\'urgence (contact à ouverture : vaut 1 au repos)'],
    F2: ['I5', 'F2', 'Relais thermique du moteur (contact à ouverture : vaut 1 au repos)'], S5: ['I12', 'S5', 'Bouton poussoir de l\'éclairage de l\'atelier'] };
  const S = { KM1: ['Q1', 'KM1', 'Contacteur moteur, sens avant'], KM2: ['Q2', 'KM2', 'Contacteur moteur, sens arrière'], H1: ['Q3', 'H1', 'Voyant vert « marche »'],
    H2: ['Q4', 'H2', 'Voyant rouge « défaut »'], E12: ['Q8', 'E1-E2', 'Luminaires de l\'atelier'] };
  // sur le Zelio, I10 à I12 s'écrivent IA, IB, IC
  const nomZ = r => r === 'I10' ? 'IA' : r === 'I11' ? 'IB' : r === 'I12' ? 'IC' : r;
  const tabES = (entrees, sorties, zelio) => ({
    entetes: ['Entrée / sortie', 'Repère', 'Rôle'],
    lignes: entrees.map(e => [zelio ? nomZ(e[0]) : e[0], e[1], e[2]]).concat(sorties.map(s => [s[0], s[1], s[2]]))
  });

  const liste = [];

  // paire(base, l, z) : crée l'exercice LOGO! et l'exercice Zelio à partir d'un cahier des charges commun.
  // l / z : { consignes?, aide?, corrige?, tableau?, contexte? } propres à chaque logiciel.
  function paire(b, l, z) {
    [['logo', 'LOGO!', 'LOGO!Soft Comfort', 'en logigramme (FBD)', l, false], ['zelio', 'Zelio', 'Zelio Soft', 'en langage à contacts (LD)', z, true]].forEach(([techno, nom, logiciel, langage, spec, zelio]) => {
      liste.push({
        id: techno + '-' + b.id, techno, type: b.type || 'programmer', niveau: b.niveau, duree: b.duree, titre: b.titre, comp: b.comp || 'CO4, CO5, CO7 (Titre Pro EEB : CP8)',
        objectifs: b.objectifs, contexte: b.contexte,
        tableaux: [Object.assign({ titre: 'Câblage de la box' }, tabES(b.entrees || [], b.sorties || [], zelio))].concat(spec.tableaux || []),
        consignes: spec.consignes || [
          'Avec ' + logiciel + ', crée un nouveau programme ' + langage + '.',
          'Écris le programme qui répond au cahier des charges.',
          'Teste-le avec la **simulation**, puis (facultatif) avec la maquette ' + nom + ' du site.',
          'Enregistre ton fichier sous le nom **NOM_Prenom_' + b.id + '**.'],
        criteres: b.criteres, aide: spec.aide, corrige: spec.corrige
      });
    });
  }

  // ======================================================================== LOGO! et Zelio
  paire({ id: 'eclairage', titre: 'Éclairage de l\'atelier à l\'appui', niveau: 1, duree: '20 min',
    objectifs: ['Relier une entrée à une sortie.', 'Utiliser la simulation du logiciel.'],
    contexte: 'Dans l\'atelier, le bouton poussoir **S5** doit allumer les luminaires **E1-E2** uniquement **tant qu\'on appuie** dessus.',
    entrees: [E.S5], sorties: [S.E12],
    criteres: ['Les luminaires (Q8) s\'allument quand on appuie sur S5.', 'Ils s\'éteignent dès qu\'on relâche.', 'Le programme est enregistré avec le bon nom.'] },
  { aide: ['Une sortie peut être reliée **directement** à une entrée.'], corrige: ['Une entrée **I12** reliée directement à une sortie **Q8**. Aucun bloc n\'est nécessaire.'] },
  { aide: ['Un contact de l\'entrée IC, puis une bobine de la sortie Q8.'], corrige: ['Ligne 001 : un contact **IC** (entrée), puis une bobine **Q8** (sortie, action normale).'] });

  paire({ id: 'telerupteur', titre: 'Éclairage de l\'atelier au télérupteur', niveau: 1, duree: '20 min',
    objectifs: ['Mémoriser un état.', 'Utiliser un télérupteur programmé.'],
    contexte: 'Le même bouton **S5** doit maintenant se comporter comme un **télérupteur** : un appui allume les luminaires, l\'appui suivant les éteint. Le câblage ne change pas.',
    entrees: [E.S5], sorties: [S.E12],
    criteres: ['Un appui allume Q8 et la lumière reste allumée au relâchement.', 'Un second appui l\'éteint.', 'Aucun fil n\'a été modifié : seul le programme change.'] },
  { aide: ['Cherche, dans les fonctions spéciales (SF), un bloc « relais à impulsion ».'], corrige: ['Un bloc **relais à impulsion** : entrée **Trg** ← I12 ; sa sortie commande Q8. L\'entrée R reste libre.'] },
  { aide: ['Une bobine peut avoir plusieurs « actions » : normale, impulsionnelle…'], corrige: ['Même schéma que l\'exercice précédent, mais la bobine **Q8** est de type **impulsionnelle (télérupteur)**.'] });

  paire({ id: 'marche-arret', titre: 'Marche / arrêt d\'un moteur', niveau: 2, duree: '40 min',
    objectifs: ['Réaliser un auto-maintien.', 'Traiter un bouton d\'arrêt à contact à ouverture.'],
    contexte: 'Un moteur doit démarrer en **sens avant** quand on appuie sur **S1** et **continuer seul** après le relâchement. Un appui sur **S3** l\'arrête. Le voyant **H1** est allumé pendant la marche.',
    entrees: [E.S1, E.S3], sorties: [S.KM1, S.H1],
    criteres: ['Après un appui sur S1, le moteur (Q1) et le voyant (Q3) restent allumés.', 'Un appui sur S3 les éteint.', 'Le moteur ne démarre pas tout seul quand on lance la simulation.'] },
  { aide: ['Il faut une **mémoire** : le bloc RS (relais autoentretenu).', 'S3 vaut **1 au repos** : que faut-il faire avant de l\'envoyer sur R ?'],
    corrige: ['Bloc **RS** : **S** ← I1 ; **R** ← bloc **NON** dont l\'entrée est I3.', 'Q1 et Q3 sont commandées par la sortie du RS.', 'Le NON est indispensable : I3 vaut 1 au repos, sans inversion la mémoire serait remise à zéro en permanence.'] },
  { aide: ['Le schéma ressemble à celui d\'un contacteur : marche en parallèle avec le maintien, le tout en série avec l\'arrêt.', 'I3 vaut 1 au repos : un contact **normal** suffit.'],
    corrige: ['Ligne 001 : contact **I1** (relié à la ligne du dessous), contact **I3**, bobine **Q1**.', 'Ligne 002 : contact **Q1** (maintien) en parallèle de I1.', 'Ligne 003 : contact **Q1**, bobine **Q3** (voyant).', 'Aucune inversion sur I3 : au repos le contact normal laisse passer le courant.'] });

  paire({ id: 'securites', titre: 'Moteur avec arrêt d\'urgence et thermique', niveau: 2, duree: '45 min',
    objectifs: ['Associer plusieurs sécurités à contact à ouverture.', 'Signaler un défaut.'],
    contexte: 'Reprends le moteur précédent. Il doit aussi s\'arrêter (et ne pas pouvoir démarrer) si l\'**arrêt d\'urgence S0** est enfoncé ou si le **relais thermique F2** a déclenché. Dans ce dernier cas, le voyant rouge **H2** s\'allume.',
    entrees: [E.S1, E.S3, E.S0, E.F2], sorties: [S.KM1, S.H1, S.H2],
    criteres: ['Le moteur démarre et s\'arrête avec S1 et S3.', 'Il s\'arrête aussi quand S0 ou F2 passe à 0.', 'H2 (Q4) s\'allume seulement quand F2 a déclenché.'] },
  { aide: ['Trois entrées à ouverture : il faut qu\'elles soient **toutes** à 1 pour que le moteur puisse tourner.', 'Un bloc ET peut regrouper plusieurs entrées.'],
    corrige: ['Bloc **ET** : entrées I3, I4 et I5. Sa sortie vaut 1 quand aucune sécurité n\'est active ; elle passe dans un **NON** puis sur **R** du RS.', 'RS : **S** ← I1 ; Q1 et Q3 ← sortie du RS.', 'H2 : **NON** de I5 → Q4 (I5 vaut 0 quand le thermique déclenche).'] },
  { aide: ['En série, les contacts à ouverture se comportent comme les « fermés au repos » d\'un schéma classique.'],
    corrige: ['Ligne 001 : contacts **I1** (relié à la ligne du dessous), **I3**, **I4**, **I5**, bobine **Q1**.', 'Ligne 002 : contact **Q1** (maintien) en parallèle de I1.', 'Ligne 003 : contact **I5 inversé**, bobine **Q4** (voyant défaut).', 'Ligne 004 : contact **Q1**, bobine **Q3** (voyant marche).'] });

  paire({ id: 'minuterie', titre: 'Éclairage temporisé 30 secondes', niveau: 2, duree: '40 min',
    objectifs: ['Utiliser une temporisation.', 'Tester avec un temps accéléré.'],
    contexte: 'Un appui sur **S5** allume les luminaires de l\'atelier pendant **30 secondes**, puis ils s\'éteignent seuls.',
    entrees: [E.S5], sorties: [S.E12],
    criteres: ['Q8 s\'allume dès l\'appui sur S5.', 'Q8 s\'éteint seule après 30 s, sans nouvel appui.', 'Le test a été fait en temps accéléré ou avec une durée courte.'] },
  { aide: ['Le logiciel propose un bloc « minuterie d\'escalier » dans les fonctions spéciales (SF).'],
    corrige: ['Bloc **Minuterie d\'escalier** (SF) : entrée **Trg** ← I12 ; durée **T = 30 s** ; sortie → **Q8**.', 'Variante : un bloc RS mis à 1 par I12, une temporisation « retard à l\'enclenchement » de 30 s, et sa sortie qui remet le RS à zéro.'] },
  { aide: ['Il faut une mémoire (relais auxiliaire M1) et un temporisateur T1 « retard à l\'enclenchement » de 30 s.', 'Quand T1 a fini de compter, il faut couper la mémoire.'],
    corrige: ['Ligne 001 : contact **IC** (relié à la ligne du dessous), contact **T1 inversé**, bobine **M1**.', 'Ligne 002 : contact **M1** (maintien) en parallèle de IC.', 'Ligne 003 : contact **M1**, bobine **T1** (temporisateur, retard à l\'enclenchement, 30 s).', 'Ligne 004 : contact **M1**, bobine **Q8**.', 'Fonctionnement : IC enclenche M1 qui se maintient ; T1 compte 30 s ; son contact ouvre le circuit de M1 ; Q8 retombe.'] });

  paire({ id: 'deux-sens', titre: 'Moteur dans les deux sens, verrouillé', niveau: 3, duree: '60 min',
    objectifs: ['Réaliser un verrouillage des deux sens de marche.', 'Raisonner sur deux auto-maintiens.'],
    contexte: 'S1 démarre le moteur en **sens avant** (KM1), S2 en **sens arrière** (KM2), S3 arrête. Il doit être **impossible** que KM1 et KM2 soient alimentés en même temps : pour changer de sens, il faut d\'abord arrêter.',
    entrees: [E.S1, E.S2, E.S3], sorties: [S.KM1, S.KM2],
    criteres: ['S1 démarre l\'avant, S2 l\'arrière, S3 arrête.', 'Appuyer sur S2 quand le moteur tourne en avant ne fait rien (et inversement).', 'Q1 et Q2 ne sont jamais à 1 en même temps.'] },
  { aide: ['Deux blocs RS, un par sens.', 'Chaque RS ne doit pouvoir démarrer que si **l\'autre est arrêté**.'],
    corrige: ['RS avant (B1) : **S** ← ET(I1 ; NON(B2)) ; **R** ← NON(I3).', 'RS arrière (B2) : **S** ← ET(I2 ; NON(B1)) ; **R** ← NON(I3).', 'Q1 ← B1 ; Q2 ← B2.', 'À vérifier avec votre version du logiciel : la liaison de B2 vers B1 et de B1 vers B2 est une boucle de rétroaction.'] },
  { aide: ['Deux lignes d\'auto-maintien, comme pour un inverseur à contacteurs.', 'Dans chaque ligne, un contact **inversé** de la sortie de l\'autre sens.'],
    corrige: ['Ligne 001 : **I1** (relié à la ligne du dessous), **I3**, **Q2 inversé**, bobine **Q1**.', 'Ligne 002 : contact **Q1** en parallèle de I1.', 'Ligne 003 : **I2** (relié à la ligne du dessous), **I3**, **Q1 inversé**, bobine **Q2**.', 'Ligne 004 : contact **Q2** en parallèle de I2.'] });

  // ---- lecture et correction de programme
  paire({ id: 'corriger-moteur', type: 'corriger', titre: 'Corriger un programme de moteur', niveau: 2, duree: '30 min',
    objectifs: ['Lire un programme existant.', 'Trouver une erreur à partir d\'un symptôme.'],
    contexte: 'Un collègue a écrit le programme ci-dessous pour le marche / arrêt du moteur (S1 marche, S3 arrêt, voyant H1 allumé pendant la marche). Il ne fonctionne pas : **le moteur ne démarre jamais**, et le voyant ne s\'allume que pendant l\'appui sur S1.',
    entrees: [E.S1, E.S3], sorties: [S.KM1, S.H1],
    criteres: ['Les deux erreurs sont trouvées et expliquées.', 'Le programme corrigé est écrit.', 'Il a été vérifié en simulation.'] },
  { tableaux: [{ titre: 'Programme à corriger', entetes: ['Élément', 'Entrée / liaison'], lignes: [['Bloc B1 (RS), entrée S', 'I1'], ['Bloc B1 (RS), entrée R', 'I3'], ['Sortie Q1 (moteur)', 'B1'], ['Sortie Q3 (voyant H1)', 'I1']] }],
    consignes: ['Recopie ce programme dans LOGO!Soft Comfort.', 'Lance la simulation et constate les deux symptômes.', 'Explique par écrit la cause de chacun.', 'Corrige le programme et vérifie-le en simulation.'],
    aide: ['Que vaut I3 au repos ? Que fait alors l\'entrée R ?', 'Le voyant doit suivre la **mémoire**, pas le bouton.'],
    corrige: ['**Erreur 1** : I3 (arrêt, contact à ouverture) vaut 1 au repos ; branchée directement sur R, elle remet la mémoire à zéro en permanence. **Solution** : placer un bloc **NON** entre I3 et R.', '**Erreur 2** : Q3 est reliée à I1 (le bouton), donc le voyant ne suit que l\'appui. **Solution** : relier Q3 à la sortie de **B1**.'] },
  { tableaux: [{ titre: 'Programme à corriger', entetes: ['Ligne', 'Contenu'], lignes: [['001', 'Contact I1 (relié à la ligne 002) — contact I3 inversé — bobine Q1'], ['002', 'Contact Q4 en parallèle de I1'], ['003', 'Contact Q1 — bobine Q3']] }],
    consignes: ['Recopie ce programme dans Zelio Soft.', 'Passe en simulation et constate les symptômes.', 'Explique par écrit la cause de chacun.', 'Corrige le programme et vérifie-le en simulation.'],
    aide: ['Que vaut I3 au repos ? Que fait un contact **inversé** dans ce cas ?', 'Quel contact doit « tenir » la bobine Q1 ?'],
    corrige: ['**Erreur 1** : le contact de I3 est **inversé** : I3 vaut 1 au repos, le contact inversé est donc ouvert et le courant ne passe jamais. **Solution** : utiliser un contact **normal** de I3.', '**Erreur 2** : le contact de maintien est **Q4** au lieu de **Q1** : après le relâchement de S1, rien ne maintient la bobine. **Solution** : remplacer Q4 par Q1.'] });

  // ======================================================================== KNX (ETS5)
  const ktab = (titre, lignes) => ({ titre, entetes: ['Adresse de groupe', 'Nom', 'Type de donnée (DPT)'], lignes });
  const kmapping = (titre, lignes) => ({ titre, entetes: ['Appareil', 'Objet de communication', 'Adresse de groupe', 'Flags'], lignes });
  const kBase = { techno: 'knx', comp: 'CO5, CO7 (Titre Pro EEB : CP8)' };
  const ETS = ['Ouvre ton projet **ETS5** et vérifie que les appareils sont bien placés dans les lignes (voir le guide ETS5).'];

  liste.push(Object.assign({}, kBase, { id: 'knx-eclairage', type: 'programmer', niveau: 1, duree: '40 min', titre: 'Commander un éclairage avec un poussoir',
    objectifs: ['Créer des adresses de groupe.', 'Associer les objets de communication.', 'Vérifier les flags.'],
    contexte: 'Le projet contient un **actionneur de commutation** (1.1.1) qui alimente un éclairage, et un **poussoir** (1.1.2) avec voyant. Un appui sur le poussoir doit allumer ou éteindre l\'éclairage, et le voyant du poussoir doit indiquer l\'état réel.',
    tableaux: [ktab('Plan d\'adressage à créer', [['1/0/1', 'Éclairage – commande', '1.001 Commutation'], ['1/1/1', 'Éclairage – état', '1.001 Commutation']])],
    consignes: ETS.concat(['Crée les deux **adresses de groupe** du plan d\'adressage.', 'Associe-les aux **objets de communication** des deux appareils.', 'Contrôle les **flags** de chaque objet.', '**Programme** les appareils (adresse physique, puis application).', 'Teste avec la maquette KNX ou l\'installation.']),
    criteres: ['Un appui sur le poussoir allume puis éteint l\'éclairage.', 'Le voyant du poussoir suit l\'état de l\'éclairage.', 'Les deux adresses de groupe ont le bon nom et le bon DPT.'],
    aide: ['La commande va du poussoir vers l\'actionneur ; l\'état fait le chemin inverse.', 'L\'objet « État » de l\'actionneur doit pouvoir **émettre** (flag T).'],
    corrige: ['Associations :'],
    corrigeTableaux: [kmapping('Associations et flags attendus', [['Actionneur 1.1.1', 'Commutation', '1/0/1', 'C, W'], ['Actionneur 1.1.1', 'État', '1/1/1', 'C, R, T'], ['Poussoir 1.1.2', 'Commutation', '1/0/1', 'C, T'], ['Poussoir 1.1.2', 'Voyant / retour d\'état', '1/1/1', 'C, W, U']])] }));

  liste.push(Object.assign({}, kBase, { id: 'knx-variation', type: 'programmer', niveau: 2, duree: '50 min', titre: 'Variateur : commande, variation et retour d\'état',
    objectifs: ['Choisir les bons types de données.', 'Associer plusieurs objets à un même appareil.'],
    contexte: 'Un **variateur** (1.1.1) commande l\'éclairage du salon et un **poussoir** (1.1.2) permet de l\'allumer, l\'éteindre, le faire varier. Le poussoir affiche aussi l\'état.',
    tableaux: [ktab('Plan d\'adressage à créer', [['1/0/1', 'Salon – commutation', '1.001 Commutation'], ['1/2/1', 'Salon – variation relative', '3.007 Variation'], ['1/3/1', 'Salon – valeur', '5.001 Pourcentage'], ['1/1/1', 'Salon – état', '1.001 Commutation'], ['1/4/1', 'Salon – état de la valeur', '5.001 Pourcentage']])],
    consignes: ETS.concat(['Crée les cinq adresses avec le **bon type de donnée**.', 'Associe chaque objet du variateur et du poussoir à l\'adresse correspondante.', 'Contrôle les flags.', 'Programme et teste : appui bref, appui long, valeur.']),
    criteres: ['Appui bref : allume / éteint.', 'Appui long : fait varier l\'intensité.', 'Le poussoir reçoit l\'état et la valeur.', 'Aucun objet n\'a un type de donnée incompatible avec son adresse.'],
    aide: ['Un objet de commande binaire est en 1 bit, une valeur en pourcentage en 1 octet.', 'Les objets « état » du variateur émettent ; ceux du poussoir reçoivent.'],
    corrige: ['Mêmes principes que l\'exercice précédent :'],
    corrigeTableaux: [kmapping('Associations et flags attendus', [['Variateur 1.1.1', 'Commutation', '1/0/1', 'C, W'], ['Variateur 1.1.1', 'Variation relative', '1/2/1', 'C, W'], ['Variateur 1.1.1', 'Valeur', '1/3/1', 'C, W'], ['Variateur 1.1.1', 'État', '1/1/1', 'C, R, T'], ['Variateur 1.1.1', 'État de la valeur', '1/4/1', 'C, R, T'], ['Poussoir 1.1.2', 'Commutation', '1/0/1', 'C, T'], ['Poussoir 1.1.2', 'Variation relative', '1/2/1', 'C, T'], ['Poussoir 1.1.2', 'Retour d\'état', '1/1/1', 'C, W, U']])] }));

  liste.push(Object.assign({}, kBase, { id: 'knx-volet', type: 'programmer', niveau: 2, duree: '45 min', titre: 'Commander un volet roulant',
    objectifs: ['Programmer un actionneur de volet.', 'Distinguer mouvement et arrêt.'],
    contexte: 'Un **actionneur de volet roulant** (1.1.1) est commandé par deux poussoirs : **1.1.2** pour monter, **1.1.3** pour descendre. Un nouvel appui pendant le mouvement arrête le volet.',
    tableaux: [ktab('Plan d\'adressage à créer', [['2/0/1', 'Volet salon – montée', '1.008 Haut / bas'], ['2/0/0', 'Volet salon – descente', '1.008 Haut / bas'], ['2/1/1', 'Volet salon – arrêt (montée)', '1.007 Pas / arrêt'], ['2/1/0', 'Volet salon – arrêt (descente)', '1.007 Pas / arrêt'], ['2/3/1', 'Volet salon – position', '5.001 Pourcentage']])],
    consignes: ETS.concat(['Crée les adresses de groupe et attribue le bon DPT.', 'Associe l\'objet « mouvement » et l\'objet « arrêt » de l\'actionneur **aux deux adresses de montée et de descente**.', 'Associe chaque poussoir à la bonne adresse.', 'Programme et teste.']),
    criteres: ['Le volet monte avec le poussoir « montée » et descend avec « descente ».', 'Un second appui arrête le mouvement.', 'La position est reportée sur l\'adresse 2/3/1.'],
    aide: ['Plusieurs adresses de groupe peuvent être associées au même objet : la première liste sert à **émettre**, les autres à **recevoir**.'],
    corrige: ['Actionneur 1.1.1 : objet **Mouvement** ← 2/0/1 (émission) et 2/0/0 ; objet **Arrêt** ← 2/1/1 et 2/1/0 ; objet **Position** ← 2/3/1. Poussoir 1.1.2 : mouvement 2/0/1, arrêt 2/1/1. Poussoir 1.1.3 : mouvement 2/0/0, arrêt 2/1/0.'] }));

  liste.push(Object.assign({}, kBase, { id: 'knx-centralise', type: 'programmer', niveau: 3, duree: '60 min', titre: 'Deux circuits et une commande « Tout éteindre »',
    objectifs: ['Associer plusieurs adresses à un même objet.', 'Organiser une commande centralisée.'],
    contexte: 'L\'actionneur 4 sorties (1.1.1) commande l\'éclairage du **salon** (sortie A) et de la **cuisine** (sortie B). Deux poussoirs commandent chacun un circuit. Un troisième poussoir **central** (1.1.4) doit **éteindre les deux circuits** d\'un appui.',
    tableaux: [ktab('Plan d\'adressage à créer', [['1/0/1', 'Salon – commande', '1.001 Commutation'], ['1/0/2', 'Cuisine – commande', '1.001 Commutation'], ['1/1/1', 'Salon – état', '1.001 Commutation'], ['1/1/2', 'Cuisine – état', '1.001 Commutation'], ['0/0/1', 'Tout éteindre', '1.001 Commutation']])],
    consignes: ETS.concat(['Crée les cinq adresses.', 'Associe les objets de l\'actionneur : chaque sortie reçoit **sa** commande et **0/0/1**.', 'Règle le poussoir central pour qu\'il envoie **« éteindre »** (valeur 0) à chaque appui.', 'Programme et teste : chaque circuit seul, puis le « Tout éteindre ».']),
    criteres: ['Chaque poussoir commande son circuit.', 'Le poussoir central éteint les deux circuits.', 'Les voyants des poussoirs suivent les états.'],
    aide: ['Dans ETS, un objet peut avoir plusieurs adresses ; la première reste l\'adresse d\'**émission**.', 'Le poussoir central n\'a pas besoin de connaître l\'état.'],
    corrige: ['Sortie A (salon) : Commutation ← 1/0/1 (puis 0/0/1) ; État ← 1/1/1. Sortie B (cuisine) : Commutation ← 1/0/2 (puis 0/0/1) ; État ← 1/1/2. Poussoir central 1.1.4 : objet Commutation ← 0/0/1, paramètre « valeur envoyée : 0 (arrêt) » à chaque appui.'] }));

  liste.push(Object.assign({}, kBase, { id: 'knx-corriger', type: 'corriger', niveau: 2, duree: '30 min', titre: 'Corriger un projet ETS qui ne fonctionne pas',
    objectifs: ['Lire un tableau d\'associations.', 'Repérer des erreurs d\'adresse, de flag et de type de donnée.'],
    contexte: 'Un projet doit allumer un éclairage avec un poussoir et renvoyer l\'état au voyant. Il ne fonctionne pas : **l\'appui sur le poussoir ne change rien** et **le voyant ne s\'allume jamais**. Voici ce qui est programmé :',
    tableaux: [kmapping('Projet reçu', [['Actionneur 1.1.1', 'Commutation', '1/0/1', 'C, R'], ['Actionneur 1.1.1', 'État', '1/1/1', 'C, W'], ['Poussoir 1.1.2', 'Commutation', '1/0/2', 'C, T'], ['Poussoir 1.1.2', 'Voyant / retour d\'état', '1/1/1  (DPT 5.001)', 'C, W, U']]),
      ktab('Plan d\'adressage prévu', [['1/0/1', 'Éclairage – commande', '1.001 Commutation'], ['1/1/1', 'Éclairage – état', '1.001 Commutation']])],
    consignes: ['Compare le projet reçu au plan d\'adressage prévu.', 'Relève **quatre erreurs** et explique l\'effet de chacune.', 'Écris la correction à faire pour chaque erreur.'],
    criteres: ['Les quatre erreurs sont trouvées.', 'L\'effet de chaque erreur est expliqué.', 'La correction proposée est exacte.'],
    aide: ['Une commande doit utiliser la **même** adresse sur le poussoir et sur l\'actionneur.', 'Qui doit **recevoir** une commande ? Qui doit **émettre** un état ?'],
    corrige: ['1. **Poussoir : commutation sur 1/0/2** au lieu de 1/0/1 → l\'actionneur ne reçoit rien. Correction : 1/0/1.', '2. **Actionneur : commutation sans flag W** (C, R) → il ne peut pas **recevoir** d\'ordre. Correction : C, W.', '3. **Actionneur : état sans flag T** (C, W) → il n\'**émet** jamais son état. Correction : C, R, T.', '4. **Poussoir : retour d\'état en DPT 5.001** (pourcentage, 1 octet) pour une adresse en 1.001 (1 bit) → incompatible. Correction : DPT 1.001.'] }));

  global.EXERCICES = liste;
})(window);
