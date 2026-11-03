// Bibliothèque d'exercices KNX / LOGO! / Zelio. Les textes acceptent **gras** ; chaque exercice peut être imprimé ou donné à un groupe.
// Les exercices LOGO! et Zelio partagent le même cahier des charges (câblage fixe de la box) : voir paire() plus bas.
(function (global) {
  'use strict';

  // ---- câblage fixe de la box (maquettes LOGO! et Zelio)
  const E = { S1: ['I1', 'S1', 'Bouton marche avant (vert, contact à fermeture)'], S2: ['I2', 'S2', 'Bouton marche arrière (vert, contact à fermeture)'],
    S3: ['I3', 'S3', 'Bouton arrêt (rouge, contact à ouverture : vaut 1 au repos)'], S0: ['I4', 'S0', 'Arrêt d\'urgence (contact à ouverture : vaut 1 au repos)'],
    F2: ['I5', 'F2', 'Relais thermique du moteur (contact à ouverture : vaut 1 au repos)'], S5: ['I12', 'S5', 'Bouton poussoir de l\'éclairage de l\'atelier'] };
  const S = { KM1: ['Q1', 'KM1', 'Contacteur moteur, sens avant'], KM2: ['Q2', 'KM2', 'Contacteur moteur, sens arrière'], H1: ['Q3', 'H1', 'Voyant vert « marche »'],
    H2: ['Q4', 'H2', 'Voyant rouge « défaut »'], E12: ['Q8', 'E1-E2', 'Luminaires de l\'atelier'],
    KM3: ['Q5', 'KM3', 'Contacteur portail, ouverture'], KM4: ['Q6', 'KM4', 'Contacteur portail, fermeture'], H3: ['Q7', 'H3', 'Feu orange du portail'] };
  Object.assign(E, { S4: ['I6', 'S4', 'Bouton d\'ouverture du portail'], SQ1: ['I7', 'SQ1', 'Fin de course portail ouvert (1 quand le portail est ouvert)'],
    SQ2: ['I8', 'SQ2', 'Fin de course portail fermé (1 quand le portail est fermé)'], B1: ['I9', 'B1', 'Cellule photoélectrique (1 = passage libre, 0 = obstacle)'],
    B2: ['I10', 'B2', 'Détecteur de présence (1 = présence)'], B3: ['I11', 'B3', 'Interrupteur crépusculaire (1 = nuit)'] });
  // sur le Zelio, I10 à I12 s'écrivent IA, IB, IC
  const nomZ = r => r === 'I10' ? 'IA' : r === 'I11' ? 'IB' : r === 'I12' ? 'IC' : r;
  const tabES = (entrees, sorties, zelio) => ({
    entetes: ['Entrée / sortie', 'Repère', 'Rôle'],
    lignes: entrees.map(e => [zelio ? nomZ(e[0]) : e[0], e[1], e[2]]).concat(sorties.map(s => [s[0], s[1], s[2]]))
  });

  const liste = [];

  // paire(base, l, z) : crée l'exercice LOGO! et l'exercice Zelio à partir d'un cahier des charges commun.
  // l / z : { consignes?, aide?, corrige?, tableau?, contexte? } propres à chaque logiciel.
  // Zelio : une temporisation demande plus de manipulations (bobine TT, fonction du contact T) : on ajoute quelques minutes
  const PLUS_ZELIO = { minuterie: 5, clignotant: 5, 'eclairage-presence': 5, 'portail-feu': 5, 'portail-auto': 10, 'volet-roulant': 10, 'feu-tricolore': 10, 'inversion-temps-mort': 10, 'portail-complet': 10, 'corriger-portail': 5, 'atelier-complet': 15, 'feu-pieton': 10, 'corriger-atelier': 10 };
  const dureeDe = (b, zelio) => zelio && PLUS_ZELIO[b.id] ? (parseInt(b.duree, 10) + PLUS_ZELIO[b.id]) + ' min' : b.duree;
  function paire(b, l, z) {
    [['logo', 'LOGO!', 'LOGO!Soft Comfort', 'en logigramme (FBD)', l, false], ['zelio', 'Zelio', 'Zelio Soft', 'en langage à contacts (LD)', z, true]].forEach(([techno, nom, logiciel, langage, spec, zelio]) => {
      liste.push({
        id: techno + '-' + b.id, techno, type: b.type || 'programmer', niveau: b.niveau, duree: dureeDe(b, zelio), titre: b.titre, comp: b.comp || 'CO4, CO5, CO7 (Titre Pro EEB : CP8)',
        objectifs: b.objectifs, contexte: b.contexte,
        tableaux: [Object.assign({ titre: b.cablage || 'Câblage de la box' }, tabES(b.entrees || [], b.sorties || [], zelio))].concat(spec.tableaux || []),
        consignes: spec.consignes || [
          'Avec ' + logiciel + ', crée un nouveau programme ' + langage + '.',
          'Écris le programme qui répond au cahier des charges.',
          'Teste-le avec la **simulation**, puis (facultatif) avec la maquette ' + nom + ' du site.',
          'Enregistre ton fichier sous le nom **NOM_Prenom_' + b.id + '**.'],
        criteres: b.criteres, aide: spec.aide, corrige: spec.corrige,
        es: { entrees: b.entrees || [], sorties: b.sorties || [] }, base: b.id
      });
    });
  }

  // ======================================================================== LOGO! et Zelio
  paire({ id: 'eclairage', titre: 'Éclairage de l\'atelier à l\'appui', niveau: 1, duree: '10 min',
    objectifs: ['Relier une entrée à une sortie.', 'Utiliser la simulation du logiciel.'],
    contexte: 'Dans l\'atelier, le bouton poussoir **S5** doit allumer les luminaires **E1-E2** uniquement **tant qu\'on appuie** dessus.',
    entrees: [E.S5], sorties: [S.E12],
    criteres: ['Les luminaires (Q8) s\'allument quand on appuie sur S5.', 'Ils s\'éteignent dès qu\'on relâche.', 'Le programme est enregistré avec le bon nom.'] },
  { aide: ['Une sortie peut être reliée **directement** à une entrée.'], corrige: ['Une entrée **I12** reliée directement à une sortie **Q8**. Aucun bloc n\'est nécessaire.'] },
  { aide: ['Un contact de l\'entrée IC, puis une bobine de la sortie Q8.'], corrige: ['Ligne 001 : un contact **IC** (entrée), puis une bobine **Q8** (sortie, action normale).'] });

  paire({ id: 'telerupteur', titre: 'Éclairage de l\'atelier au télérupteur', niveau: 1, duree: '15 min',
    objectifs: ['Mémoriser un état.', 'Utiliser un télérupteur programmé.'],
    contexte: 'Le même bouton **S5** doit maintenant se comporter comme un **télérupteur** : un appui allume les luminaires, l\'appui suivant les éteint. Le câblage ne change pas.',
    entrees: [E.S5], sorties: [S.E12],
    criteres: ['Un appui allume Q8 et la lumière reste allumée au relâchement.', 'Un second appui l\'éteint.', 'Aucun fil n\'a été modifié : seul le programme change.'] },
  { aide: ['Cherche, dans les fonctions spéciales (SF), un bloc « relais à impulsion ».'], corrige: ['Un bloc **relais à impulsion** : entrée **Trg** ← I12 ; sa sortie commande Q8. L\'entrée R reste libre.'] },
  { aide: ['Dans la liste des sorties, chaque sortie existe avec quatre types de bobine : normale, télérupteur, S (set) et R (reset).'], corrige: ['Même schéma que l\'exercice précédent, mais la bobine **Q8** est de type **Actif sur front (Télérupteur)** (2ᵉ colonne de la liste des sorties).'] });

  paire({ id: 'marche-arret', titre: 'Marche / arrêt d\'un moteur', niveau: 2, duree: '30 min',
    objectifs: ['Réaliser un auto-maintien.', 'Traiter un bouton d\'arrêt à contact à ouverture.'],
    contexte: 'Un moteur doit démarrer en **sens avant** quand on appuie sur **S1** et **continuer seul** après le relâchement. Un appui sur **S3** l\'arrête. Le voyant **H1** est allumé pendant la marche.',
    entrees: [E.S1, E.S3], sorties: [S.KM1, S.H1],
    criteres: ['Après un appui sur S1, le moteur (Q1) et le voyant (Q3) restent allumés.', 'Un appui sur S3 les éteint.', 'Le moteur ne démarre pas tout seul quand on lance la simulation.'] },
  { aide: ['Il faut une **mémoire** : le bloc RS (relais à automaintien).', 'S3 vaut **1 au repos** : que faut-il faire avant de l\'envoyer sur R ?'],
    corrige: ['Bloc **RS** (Relais à automaintien) : **S** ← I1 ; **R** ← bloc **NOT** dont l\'entrée est I3.', 'Q1 et Q3 sont commandées par la sortie du RS.', 'Le NOT est indispensable : I3 vaut 1 au repos, sans inversion la mémoire serait remise à zéro en permanence.'] },
  { aide: ['Le schéma ressemble à celui d\'un contacteur : marche en parallèle avec le maintien, le tout en série avec l\'arrêt.', 'I3 vaut 1 au repos : un contact **normal** suffit.'],
    corrige: ['Ligne 001 : contact **I1** (relié à la ligne du dessous), contact **I3**, bobine **Q1**.', 'Ligne 002 : contact **Q1** (maintien) en parallèle de I1.', 'Ligne 003 : contact **Q1**, bobine **Q3** (voyant).', 'Aucune inversion sur I3 : au repos le contact normal laisse passer le courant.'] });

  paire({ id: 'securites', titre: 'Moteur avec arrêt d\'urgence et thermique', niveau: 2, duree: '40 min',
    objectifs: ['Associer plusieurs sécurités à contact à ouverture.', 'Signaler un défaut.'],
    contexte: 'Reprends le moteur précédent. Il doit aussi s\'arrêter (et ne pas pouvoir démarrer) si l\'**arrêt d\'urgence S0** est enfoncé ou si le **relais thermique F2** a déclenché. Dans ce dernier cas, le voyant rouge **H2** s\'allume.',
    entrees: [E.S1, E.S3, E.S0, E.F2], sorties: [S.KM1, S.H1, S.H2],
    criteres: ['Le moteur démarre et s\'arrête avec S1 et S3.', 'Il s\'arrête aussi quand S0 ou F2 passe à 0.', 'H2 (Q4) s\'allume seulement quand F2 a déclenché.'] },
  { aide: ['Trois entrées à ouverture : il faut qu\'elles soient **toutes** à 1 pour que le moteur puisse tourner.', 'Un bloc AND peut regrouper plusieurs entrées.'],
    corrige: ['Bloc **AND** : entrées I3, I4 et I5. Sa sortie vaut 1 quand aucune sécurité n\'est active ; elle passe dans un **NOT** puis sur **R** du RS.', 'RS : **S** ← I1 ; Q1 et Q3 ← sortie du RS.', 'H2 : **NOT** de I5 → Q4 (I5 vaut 0 quand le thermique déclenche).'] },
  { aide: ['En série, les contacts à ouverture se comportent comme les « fermés au repos » d\'un schéma classique.'],
    corrige: ['Ligne 001 : contacts **I1** (relié à la ligne du dessous), **I3**, **I4**, **I5**, bobine **Q1**.', 'Ligne 002 : contact **Q1** (maintien) en parallèle de I1.', 'Ligne 003 : contact **I5 normalement fermé** (clic droit › Normalement fermé), bobine **Q4** (voyant défaut).', 'Ligne 004 : contact **Q1**, bobine **Q3** (voyant marche).'] });

  paire({ id: 'minuterie', titre: 'Éclairage temporisé 30 secondes', niveau: 1, duree: '20 min',
    objectifs: ['Utiliser une temporisation.', 'Tester avec un temps accéléré.'],
    contexte: 'Un appui sur **S5** allume les luminaires de l\'atelier pendant **30 secondes**, puis ils s\'éteignent seuls.',
    entrees: [E.S5], sorties: [S.E12],
    criteres: ['Q8 s\'allume dès l\'appui sur S5.', 'Q8 s\'éteint seule après 30 s, sans nouvel appui.', 'Le test a été fait en temps accéléré ou avec une durée courte.'] },
  { aide: ['Le logiciel propose un bloc « Interrupteur d\'éclairage d\'escalier » dans Fonctions spéciales › Temporisations.'],
    corrige: ['Bloc **Interrupteur d\'éclairage d\'escalier** (Fonctions spéciales › Temporisations) : entrée **Trg** ← I12 ; durée **T = 30 s** ; sortie → **Q8**.', 'Variante : un bloc **Retard au déclenchement** de 30 s dont l\'entrée est I12 et dont la sortie commande Q8 (la sortie reste à 1 pendant 30 s après la fin de l\'appui).'] },
  { aide: ['Le temporisateur Zelio a plusieurs **fonctions** (double-clic sur T1). L\'une d\'elles, « Repos », garde la sortie active un certain temps **après** la fin de la commande.', 'Un temporisateur se commande par une bobine « T » et se lit par un contact « T ».'],
    corrige: ['Ligne 001 : contact **IC**, bobine **TT1** (colonne « T » de la liste des temporisateurs).', 'Ligne 002 : contact **T1**, bobine **Q8**.', 'Double-clic sur le contact T1 : **Fonction C : Repos**, durée **30 s**.', 'Fonctionnement : pendant l\'appui sur IC, T1 est actif ; au relâchement, il reste actif encore 30 s, puis retombe, et Q8 avec lui.'] });

  paire({ id: 'deux-sens', titre: 'Moteur dans les deux sens, verrouillé', niveau: 3, duree: '50 min',
    objectifs: ['Réaliser un verrouillage des deux sens de marche.', 'Raisonner sur deux auto-maintiens.'],
    contexte: 'S1 démarre le moteur en **sens avant** (KM1), S2 en **sens arrière** (KM2), S3 arrête. Il doit être **impossible** que KM1 et KM2 soient alimentés en même temps.',
    entrees: [E.S1, E.S2, E.S3], sorties: [S.KM1, S.KM2],
    criteres: ['S1 démarre l\'avant, S2 l\'arrière, S3 arrête.', 'Appuyer sur le bouton de l\'autre sens ne fait jamais tourner les deux sens ensemble.', 'Q1 et Q2 ne sont jamais à 1 en même temps.'] },
  { aide: ['Deux blocs RS, un par sens.', 'Le logiciel **refuse** de renvoyer la sortie d\'un bloc vers un bloc placé avant lui : verrouille avec les **boutons** (entrées).'],
    corrige: ['RS avant (B1) : **S** ← I1 ; **R** ← OR(NOT(I3) ; I2).', 'RS arrière (B2) : **S** ← I2 ; **R** ← OR(NOT(I3) ; I1).', 'Q1 ← B1 ; Q2 ← B2.', 'Principe : appuyer sur le bouton de l\'autre sens remet à zéro le sens en cours. Si les deux boutons sont appuyés ensemble, les deux sens restent arrêtés.', 'Le logiciel refuse les boucles de retour (message « Les récurrences via les sorties et les mémentos ne sont pas autorisées »).'] },
  { aide: ['Deux lignes d\'auto-maintien, comme pour un inverseur à contacteurs.', 'Dans chaque ligne, un contact **normalement fermé** de la sortie de l\'autre sens (clic droit › Normalement fermé).'],
    corrige: ['Ligne 001 : **I1** (relié à la ligne du dessous), **I3**, **Q2 normalement fermé**, bobine **Q1**.', 'Ligne 002 : contact **Q1** en parallèle de I1.', 'Ligne 003 : **I2** (relié à la ligne du dessous), **I3**, **Q1 normalement fermé**, bobine **Q2**.', 'Ligne 004 : contact **Q2** en parallèle de I2.'] });

  // ---- lecture et correction de programme
  paire({ id: 'corriger-moteur', type: 'corriger', titre: 'Corriger un programme de moteur', niveau: 2, duree: '20 min',
    objectifs: ['Lire un programme existant.', 'Trouver une erreur à partir d\'un symptôme.'],
    contexte: 'Un collègue a écrit le programme ci-dessous pour le marche / arrêt du moteur (S1 marche, S3 arrêt, voyant H1 allumé pendant la marche). Il ne fonctionne pas : **le moteur ne démarre jamais**, et le voyant ne s\'allume que pendant l\'appui sur S1.',
    entrees: [E.S1, E.S3], sorties: [S.KM1, S.H1],
    criteres: ['Les deux erreurs sont trouvées et expliquées.', 'Le programme corrigé est écrit.', 'Il a été vérifié en simulation.'] },
  { tableaux: [{ titre: 'Programme à corriger', entetes: ['Élément', 'Entrée / liaison'], lignes: [['Bloc B1 (RS), entrée S', 'I1'], ['Bloc B1 (RS), entrée R', 'I3'], ['Sortie Q1 (moteur)', 'B1'], ['Sortie Q3 (voyant H1)', 'I1']] }],
    consignes: ['Ouvre le programme fourni dans LOGO!Soft Comfort (ou recopie-le à partir du tableau).', 'Lance la simulation et constate les deux symptômes.', 'Explique par écrit la cause de chacun.', 'Corrige le programme et vérifie-le en simulation.'],
    aide: ['Que vaut I3 au repos ? Que fait alors l\'entrée R ?', 'Le voyant doit suivre la **mémoire**, pas le bouton.'],
    corrige: ['**Erreur 1** : I3 (arrêt, contact à ouverture) vaut 1 au repos ; branchée directement sur R, elle remet la mémoire à zéro en permanence. **Solution** : placer un bloc **NOT** entre I3 et R.', '**Erreur 2** : Q3 est reliée à I1 (le bouton), donc le voyant ne suit que l\'appui. **Solution** : relier Q3 à la sortie de **B1**.'] },
  { tableaux: [{ titre: 'Programme à corriger', entetes: ['Ligne', 'Contenu'], lignes: [['001', 'Contact I1 (relié à la ligne 002) — contact I3 normalement fermé — bobine Q1'], ['002', 'Contact Q4 en parallèle de I1'], ['003', 'Contact Q1 — bobine Q3']] }],
    consignes: ['Ouvre le programme fourni dans Zelio Soft (ou recopie-le à partir du tableau).', 'Passe en simulation et constate les symptômes.', 'Explique par écrit la cause de chacun.', 'Corrige le programme et vérifie-le en simulation.'],
    aide: ['Que vaut I3 au repos ? Que fait un contact **normalement fermé** dans ce cas ?', 'Quel contact doit « tenir » la bobine Q1 ?'],
    corrige: ['**Erreur 1** : le contact de I3 est **normalement fermé** : I3 vaut 1 au repos, ce contact est donc ouvert et le courant ne passe jamais. **Solution** : utiliser un contact **normalement ouvert** (normal) de I3.', '**Erreur 2** : le contact de maintien est **Q4** au lieu de **Q1** : après le relâchement de S1, rien ne maintient la bobine. **Solution** : remplacer Q4 par Q1.'] });

  // ======================================================================== KNX (ETS5)
  const ktab = (titre, lignes) => ({ titre, entetes: ['Adresse de groupe', 'Nom', 'Type de donnée (DPT)'], lignes });
  const kmapping = (titre, lignes) => ({ titre, entetes: ['Appareil', 'Objet de communication', 'Adresse de groupe', 'Flags'], lignes });
  const kBase = { techno: 'knx', comp: 'CO5, CO7 (Titre Pro EEB : CP8)' };
  const ETS = ['Ouvre ton projet **ETS5** et vérifie que les appareils sont bien placés dans les lignes (voir le guide ETS5).'];

  liste.push(Object.assign({}, kBase, { id: 'knx-eclairage', type: 'programmer', niveau: 1, duree: '35 min', titre: 'Commander un éclairage avec un poussoir',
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

  // ======================================================================== exercices supplémentaires, de plus en plus difficiles
  // ---- LOGO! et Zelio
  paire({ id: 'eclairage-nuit', titre: 'Éclairage de nuit sur détection', niveau: 1, duree: '15 min',
    objectifs: ['Combiner deux conditions (ET).', 'Utiliser des capteurs.'],
    contexte: 'Les luminaires de l\'atelier **E1-E2** doivent s\'allumer seulement quand il fait **nuit** (interrupteur crépusculaire B3) **et** qu\'une **présence** est détectée (B2).',
    entrees: [E.B2, E.B3], sorties: [S.E12],
    criteres: ['Q8 s\'allume si B2 et B3 sont à 1.', 'Q8 reste éteinte si l\'une des deux conditions manque.', 'Les quatre combinaisons ont été testées.'] },
  { aide: ['Les deux conditions doivent être vraies **en même temps** : quel bloc logique ?'], corrige: ['Bloc **AND** (Fonctions de base) : entrées **I10** et **I11** ; sa sortie commande **Q8**.'] },
  { aide: ['Deux contacts **en série** : le courant passe si les deux sont fermés.'], corrige: ['Ligne 001 : contact **IA**, contact **IB**, bobine **Q8** (deux contacts en série = ET).'] });

  paire({ id: 'clignotant', titre: 'Voyant de défaut clignotant', niveau: 1, duree: '20 min',
    objectifs: ['Générer un clignotement.', 'Associer une signalisation à une sécurité.'],
    contexte: 'Quand le **relais thermique F2** déclenche, le voyant rouge **H2** doit **clignoter** : allumé 1 seconde, éteint 1 seconde. Il reste éteint tant que le thermique n\'a pas déclenché.',
    entrees: [E.F2], sorties: [S.H2],
    criteres: ['H2 est éteint quand I5 vaut 1.', 'H2 clignote (1 s / 1 s) quand I5 passe à 0.', 'Le clignotement s\'arrête quand I5 revient à 1.'] },
  { aide: ['Le logiciel propose un « Générateur d\'impulsions asynchrone » dans Fonctions spéciales › Temporisations.', 'Il doit être **validé** quand I5 vaut 0 : que faut-il faire avant ?'],
    corrige: ['Bloc **NOT** (Fonctions de base) : entrée I5. Son résultat valide (entrée **En**) un **Générateur d\'impulsions asynchrone**, réglé sur **1 s / 1 s** ; sa sortie commande **Q4**.'] },
  { aide: ['Le temporisateur Zelio a plusieurs **fonctions** (double-clic sur le contact T1), dont une fonction « clignoteur ».'],
    corrige: ['Ligne 001 : contact **I5 normalement fermé** (clic droit › Normalement fermé), bobine **TT1** (colonne « T » de la liste des temporisateurs).', 'Ligne 002 : contact **T1**, bobine **Q4**.', 'Double-clic sur T1 : **Fonction L : Clignoteur, commande maintenue asynchrone**, durée **tA = 1 s** (allumé) et **tB = 1 s** (éteint).', 'Tant que I5 vaut 0, T1 passe alternativement à 1 et à 0 : Q4 clignote.'] });

  paire({ id: 'eclairage-presence', titre: 'Éclairage de nuit qui reste allumé après la présence', niveau: 2, duree: '25 min',
    objectifs: ['Utiliser un retard au déclenchement.', 'Combiner temporisation et logique.'],
    contexte: 'Reprends l\'éclairage de nuit : les luminaires doivent maintenant **rester allumés 60 secondes après la dernière détection**, pour ne pas s\'éteindre pendant que la personne est immobile. Il doit toujours faire **nuit** pour qu\'ils s\'allument.',
    entrees: [E.B2, E.B3], sorties: [S.E12],
    criteres: ['Une détection de nuit allume Q8.', 'Q8 reste allumée 60 s après la fin de la détection.', 'Le jour (B3 = 0), Q8 ne s\'allume jamais.', 'Le test a été fait en temps accéléré ou avec une durée courte.'] },
  { aide: ['Un « retard au déclenchement » prolonge un signal après sa disparition (Fonctions spéciales › Temporisations).'],
    corrige: ['Bloc **Retard au déclenchement** : entrée **Trg** ← I10, durée **60 s**. Bloc **AND** : entrées **I11** et la sortie du retard. Sortie du AND → **Q8**.'] },
  { aide: ['Le temporisateur doit rester actif **après** la fin de la détection : cherche, dans sa fenêtre de paramètres, la fonction « Repos ».'],
    corrige: ['Ligne 001 : contact **IA**, bobine **TT1**.', 'Ligne 002 : contact **T1**, contact **IB**, bobine **Q8**.', 'Double-clic sur T1 : **Fonction C : Repos**, durée **60 s**.', 'Fonctionnement : T1 est actif pendant la détection et reste actif 60 s après sa fin ; Q8 s\'allume seulement si IB (la nuit) est aussi à 1.'] });

  paire({ id: 'portail', titre: 'Ouverture d\'un portail avec fin de course', niveau: 2, duree: '30 min',
    objectifs: ['Commander un mouvement jusqu\'à une fin de course.', 'Signaler un mouvement en cours.'],
    contexte: 'Un appui sur **S4** ouvre le portail (contacteur **KM3**). Le mouvement **continue seul** jusqu\'à ce que le portail atteigne le **fin de course ouvert SQ1**. Pendant tout le mouvement, le **feu orange H3** est allumé.',
    entrees: [E.S4, E.SQ1], sorties: [S.KM3, S.H3],
    criteres: ['Un appui sur S4 démarre l\'ouverture (Q5) et allume H3 (Q7).', 'Le mouvement continue après le relâchement.', 'Il s\'arrête et H3 s\'éteint quand SQ1 passe à 1.', 'S4 n\'a plus d\'effet quand le portail est déjà ouvert.'] },
  { aide: ['C\'est un auto-maintien : quelle entrée joue le rôle d\'arrêt ?', 'SQ1 vaut **1** quand le portail est ouvert : faut-il l\'inverser pour s\'en servir comme arrêt ?'],
    corrige: ['Bloc **RS** : **S** ← I6 ; **R** ← I7 (fin de course : vaut 1 à l\'arrivée, **sans** NOT). Q5 et Q7 ← sortie du RS.', 'Quand I7 vaut 1 la remise à zéro l\'emporte : un nouvel appui sur S4 ne relance pas l\'ouverture.'] },
  { aide: ['Le fin de course doit **couper** le circuit quand il passe à 1 : contact normalement ouvert ou normalement fermé ?'],
    corrige: ['Ligne 001 : contact **I6** (relié à la ligne du dessous), contact **I7 normalement fermé** (clic droit › Normalement fermé), bobine **Q5**.', 'Ligne 002 : contact **Q5** (maintien) en parallèle de I6.', 'Ligne 003 : contact **Q5**, bobine **Q7** (feu orange).'] });

  paire({ id: 'corriger-deux-sens', type: 'corriger', titre: 'Corriger un moteur deux sens dangereux', niveau: 3, duree: '30 min',
    objectifs: ['Repérer un défaut de sécurité.', 'Corriger un programme sans le réécrire entièrement.'],
    contexte: 'Un programme de marche avant / arrière fonctionne en apparence, mais l\'atelier a constaté **deux problèmes graves** : après un appui sur S1 puis sur S2, **les deux contacteurs KM1 et KM2 sont alimentés en même temps** ; et l\'**arrêt d\'urgence S0 n\'arrête pas le moteur**.',
    entrees: [E.S1, E.S2, E.S3, E.S0], sorties: [S.KM1, S.KM2],
    criteres: ['Les deux défauts sont expliqués.', 'Le verrouillage est ajouté.', 'S0 arrête les deux sens.', 'La correction a été vérifiée en simulation.'] },
  { tableaux: [{ titre: 'Programme à corriger', entetes: ['Élément', 'Entrée / liaison'], lignes: [['RS avant B1, entrée S', 'I1'], ['RS avant B1, entrée R', 'NOT de I3'], ['RS arrière B2, entrée S', 'I2'], ['RS arrière B2, entrée R', 'NOT de I3'], ['Sortie Q1', 'B1'], ['Sortie Q2', 'B2']] }],
    consignes: ['Ouvre le programme fourni dans LOGO!Soft Comfort (ou recopie-le à partir du tableau) et reproduis les deux défauts en simulation.', 'Explique par écrit la cause de chacun.', 'Corrige le programme : verrouillage des deux sens et prise en compte de S0.', 'Vérifie la correction en simulation.'],
    aide: ['Appuyer sur le bouton de l\'autre sens doit **remettre à zéro** le sens en cours. Le logiciel refuse de renvoyer la sortie d\'un bloc vers un bloc placé avant lui : utilise les **boutons** (entrées).', 'S0 et S3 sont tous les deux à ouverture : les deux doivent être à 1 pour que le moteur puisse tourner.'],
    corrige: ['**Défaut 1** : aucun verrouillage entre les deux RS. **Correction** : B1 : R ← OR(NOT(I3) ; I2) ; B2 : R ← OR(NOT(I3) ; I1). Ainsi le bouton d\'un sens arrête l\'autre, et deux boutons appuyés ensemble laissent les deux sens à l\'arrêt.', '**Défaut 2** : I4 (arrêt d\'urgence) n\'est utilisé nulle part. **Correction** : remplacer NOT(I3) par **NOT(AND(I3 ; I4))** dans les deux conditions R.', 'Le logiciel refuse les boucles de retour (message « Les récurrences via les sorties et les mémentos ne sont pas autorisées »).'] },
  { tableaux: [{ titre: 'Programme à corriger', entetes: ['Ligne', 'Contenu'], lignes: [['001', 'Contact I1 (relié à la ligne 002) — contact I3 — bobine Q1'], ['002', 'Contact Q1 en parallèle de I1'], ['003', 'Contact I2 (relié à la ligne 004) — contact I3 — bobine Q2'], ['004', 'Contact Q2 en parallèle de I2']] }],
    consignes: ['Ouvre le programme fourni dans Zelio Soft (ou recopie-le à partir du tableau) et reproduis les deux défauts en simulation.', 'Explique par écrit la cause de chacun.', 'Corrige le programme : verrouillage des deux sens et prise en compte de S0.', 'Vérifie la correction en simulation.'],
    aide: ['Dans la ligne d\'un sens, un contact **normalement fermé** de la sortie de l\'autre sens empêche le démarrage si elle est active (clic droit sur le contact › Normalement fermé).', 'S0 est comme S3 : un contact normalement ouvert **en série**.'],
    corrige: ['**Défaut 1** : pas de verrouillage. **Correction** : ajouter dans la ligne 001 un contact **Q2 normalement fermé** en série, et dans la ligne 003 un contact **Q1 normalement fermé**.', '**Défaut 2** : I4 n\'est pas dans le circuit. **Correction** : ajouter un contact **I4** (normal) en série dans les lignes 001 et 003.'] });

  paire({ id: 'portail-auto', titre: 'Portail automatique avec refermeture et sécurité', niveau: 4, duree: '90 min',
    objectifs: ['Concevoir une séquence complète.', 'Intégrer une sécurité (cellule photoélectrique).'],
    contexte: 'Un appui sur **S4** ouvre le portail (**KM3**) jusqu\'au fin de course **SQ1**. Il reste ouvert **10 secondes**, puis se **referme** seul (**KM4**) jusqu\'au fin de course **SQ2**. Si la **cellule B1** détecte un obstacle pendant la fermeture, le portail **s\'arrête de se fermer et se rouvre**. Le **feu orange H3** est allumé pendant tout mouvement.',
    entrees: [E.S4, E.SQ1, E.SQ2, E.B1], sorties: [S.KM3, S.KM4, S.H3],
    criteres: ['Séquence complète : ouverture, pause de 10 s, fermeture.', 'KM3 et KM4 ne sont jamais alimentés ensemble.', 'Un obstacle pendant la fermeture provoque la réouverture.', 'H3 est allumé pendant tous les mouvements et éteint à l\'arrêt.', 'Les tests ont été faits en temps accéléré.'] },
  { aide: ['Découpe en étapes : ouverture, pause, fermeture, sécurité.', 'Le logiciel refuse de renvoyer la sortie d\'un bloc vers un bloc placé avant lui : place d\'abord les blocs qui ne dépendent que des **entrées**, puis ceux qui en dépendent.'],
    corrige: ['**RS ouverture (B1)** : S ← OR(I6 ; AND(NOT(I9) ; NOT(I8))) ; R ← I7. (Obstacle détecté alors que le portail n\'est pas fermé : il s\'ouvre.)', '**Retard à l\'enclenchement (B2)**, 10 s : Trg ← I7.', '**RS fermeture (B3)** : S ← B2 ; R ← OR(I8 ; B1).', 'Sorties : Q5 ← B1 ; Q6 ← B3 ; Q7 ← OR(B1 ; B3).', 'Solution proposée, **sans boucle de retour** (le logiciel les refuse) : à valider sur la maquette portail avant de la donner.'] },
  { aide: ['Utilise un relais auxiliaire M1 pour mémoriser « obstacle détecté pendant la fermeture ».', 'Un temporisateur Zelio a plusieurs fonctions : choisis la fonction « Travail » pour la pause de 10 s.'],
    corrige: ['001 : contact **I6** (↓), contact **I7 normalement fermé**, bobine **Q5**.', '002 : contact **Q5** (maintien, ↓).', '003 : contact **M1** (réouverture sur obstacle).', '004 : contact **Q6**, contact **I9 normalement fermé**, bobine **M1**.', '005 : contact **I7**, bobine **TT1** (double-clic sur T1 : **Fonction A : Travail**, 10 s).', '006 : contact **T1** (↓), contact **I8 normalement fermé**, contact **Q5 normalement fermé**, bobine **Q6**.', '007 : contact **Q6** (maintien).', '008 : contact **Q5** (↓) ; 009 : contact **Q6**, bobine **Q7**.', 'Solution proposée : à valider sur la maquette portail avant de la donner.'] });

  paire({ id: 'portail-feu', titre: 'Portail avec feu orange de pré-signalisation', niveau: 3, duree: '45 min',
    objectifs: ['Retarder un démarrage.', 'Faire clignoter une signalisation pendant un cycle.'],
    contexte: 'Pour la sécurité des piétons, le portail ne démarre plus immédiatement. Un appui sur **S4** lance le cycle : le **feu orange H3 clignote** (1 s allumé, 1 s éteint) et, **3 secondes plus tard**, le portail s\'ouvre (**KM3**). H3 continue de clignoter pendant tout le mouvement. À l\'arrivée sur le fin de course **SQ1**, le portail s\'arrête et le feu s\'éteint.',
    entrees: [E.S4, E.SQ1], sorties: [S.KM3, S.H3],
    criteres: ['H3 clignote dès l\'appui sur S4.', 'KM3 (Q5) ne démarre qu\'après 3 s.', 'H3 clignote jusqu\'à l\'arrivée sur SQ1.', 'À SQ1, Q5 et Q7 retombent.', 'Le test a été fait en temps accéléré.'] },
  { aide: ['Une mémoire (RS) représente « le cycle est en cours » ; tout le reste en dépend.', 'Deux blocs dépendent de cette mémoire : une temporisation de 3 s et un clignotant.'],
    corrige: ['**RS cycle (B1)** : S ← I6 ; R ← I7 (fin de course : vaut 1 à l\'arrivée, sans NOT).', '**Retard à l\'enclenchement (B2)**, 3 s : Trg ← B1. Sortie de B2 → **Q5**.', '**Générateur d\'impulsions asynchrone (B3)**, 1 s / 1 s : En ← B1. Sortie de B3 → **Q7**.', 'Quand I7 passe à 1, B1 retombe : B2 et B3 s\'arrêtent, Q5 et Q7 retombent.'] },
  { aide: ['Une mémoire M1 « cycle en cours », en auto-maintien, coupée par le fin de course.', 'Deux temporisateurs : un de 3 s (fonction « Travail ») pour le moteur, un en fonction « clignoteur » pour le feu.'],
    corrige: ['001 : contact **I6** (↓), contact **I7 normalement fermé**, bobine **M1**.', '002 : contact **M1** (maintien).', '003 : contact **M1**, bobine **TT1** (double-clic sur T1 : **Fonction A : Travail**, 3 s).', '004 : contact **T1**, bobine **Q5**.', '005 : contact **M1**, bobine **TT2** (double-clic sur T2 : **Fonction L : Clignoteur, commande maintenue asynchrone**, tA = 1 s, tB = 1 s).', '006 : contact **T2**, bobine **Q7**.', 'Solution proposée : à valider sur la maquette portail avant de la donner.'] });

  // ---- niveau 4 : séquences complètes (solutions proposées, à valider sur la maquette avant de les donner)
  paire({ id: 'feu-tricolore', titre: 'Feu tricolore de chantier', niveau: 4, duree: '70 min',
    objectifs: ['Enchaîner trois phases dans un cycle qui se répète.', 'Combiner des temporisations sans boucle de retour.'],
    contexte: 'Un feu de chantier alterne **rouge 8 s**, **vert 6 s**, **orange 2 s**, puis recommence. **S1** met le feu en route (il démarre par le rouge) et **S3** l\'éteint complètement. Le **rouge** est le voyant **H2**, le **vert** le voyant **H1** et l\'**orange** le feu **H3**.',
    entrees: [E.S1, E.S3], sorties: [S.H1, S.H2, S.H3],
    criteres: ['Le cycle rouge 8 s, vert 6 s, orange 2 s se répète.', 'Un seul feu est allumé à la fois.', 'S1 démarre par le rouge, S3 éteint tout.', 'Les tests ont été faits en temps accéléré.'] },
  { aide: ['Une mémoire (RS) représente « le feu fonctionne ». Un **générateur d\'impulsions** de 8 s / 8 s donne le rouge pendant sa partie haute.', 'Pendant sa partie basse (16 s de cycle − 8 s de rouge), il faut distinguer le **vert** (6 premières secondes) de l\'**orange** (2 dernières) : un retard à l\'enclenchement de 6 s suffit.'],
    corrige: ['**RS marche (B1)** : S ← I1 ; R ← NOT(I3).', '**Générateur d\'impulsions asynchrone (B2)**, 8 s / 8 s : En ← B1. Sortie → **Q4** (rouge).', '**AND (A1)** : NOT(B2) et B1 (phase « pas rouge » pendant la marche).', '**Retard à l\'enclenchement (B3)**, 6 s : Trg ← A1.', 'Vert **Q3** ← AND(A1 ; NOT(B3)). Orange **Q7** ← AND(A1 ; B3).', 'Solution proposée : à valider sur la maquette avant de la donner.'] },
  { aide: ['Une mémoire M1 « feu en marche », en auto-maintien, coupée par S3.', 'Un temporisateur en fonction « clignoteur » (8 s / 8 s) donne le rouge ; un second, en « Travail » de 6 s, sépare le vert de l\'orange.'],
    corrige: ['001 : contact **I1** (↓), contact **I3**, bobine **M1** ; 002 : contact **M1** (maintien).', '003 : contact **M1**, bobine **TT1** (double-clic sur T1 : **Fonction L : Clignoteur, commande maintenue asynchrone**, tA = 8 s, tB = 8 s).', '004 : contact **T1**, bobine **Q4** (rouge).', '005 : contact **T1 normalement fermé**, contact **M1**, bobine **TT2** (double-clic sur T2 : **Fonction A : Travail**, 6 s).', '006 : T1 normalement fermé, M1, **T2 normalement fermé**, bobine **Q3** (vert).', '007 : T1 normalement fermé, M1, **T2**, bobine **Q7** (orange).', 'Solution proposée : à valider sur la maquette avant de la donner.'] });

  paire({ id: 'inversion-temps-mort', titre: 'Inversion de sens avec temps mort', niveau: 4, duree: '80 min',
    objectifs: ['Protéger un moteur contre une inversion brutale.', 'Combiner verrouillage, sécurités et temporisation.'],
    contexte: 'Un moteur tourne dans les deux sens. Pour ne pas abîmer le mécanisme, un contacteur ne s\'enclenche que **3 secondes après** la demande (**S1** avant, **S2** arrière) : l\'autre sens a le temps de retomber. Un appui sur le bouton de l\'autre sens arrête le sens en cours puis lance l\'autre après les 3 s. **S3**, **S0** et **F2** (tous à ouverture) arrêtent tout. Le voyant vert **H1** indique que le moteur tourne, le voyant rouge **H2** que la demande est **en attente** des 3 s.',
    entrees: [E.S1, E.S2, E.S3, E.S0, E.F2], sorties: [S.KM1, S.KM2, S.H1, S.H2],
    criteres: ['Un contacteur ne s\'enclenche que 3 s après la demande.', 'KM1 et KM2 ne sont jamais alimentés ensemble.', 'Le bouton de l\'autre sens arrête le sens en cours.', 'S3, S0 et F2 arrêtent tout.', 'H1 = moteur en marche, H2 = demande en attente.'] },
  { aide: ['Deux mémoires RS représentent la **demande** d\'un sens (comme dans l\'exercice du verrouillage). Les contacteurs ne sont pas commandés par les mémoires mais par des **retards à l\'enclenchement** placés derrière.', 'Le voyant d\'attente = une demande existe **et** aucun contacteur n\'est encore enclenché.'],
    corrige: ['**AND (A1)** : I3, I4 et I5 ; **NOT (N1)** de A1 ; **OR (O1)** : N1 et I2 ; **OR (O2)** : N1 et I1.', '**RS avant (B1)** : S ← I1 ; R ← O1. **RS arrière (B2)** : S ← I2 ; R ← O2.', '**Retard à l\'enclenchement (B3)**, 3 s : Trg ← B1 → **Q1**. **Retard (B4)**, 3 s : Trg ← B2 → **Q2**.', '**OR (O3)** : B3 et B4 → **Q3** (marche).', 'Attente **Q4** ← AND(OR(B1 ; B2) ; NOT(O3)).', 'Solution proposée : à valider sur la maquette avant de la donner.'] },
  { aide: ['Deux mémoires M1 et M2 (demande avant / arrière) avec auto-maintien, chacune coupée par le bouton de l\'autre sens.', 'Deux temporisateurs en fonction « Travail » de 3 s, commandés par M1 et M2, commandent les contacteurs.'],
    corrige: ['001 : contact **I1** (↓), contacts **I3**, **I4**, **I5**, contact **I2 normalement fermé**, bobine **M1** ; 002 : contact **M1** (maintien).', '003 : contact **I2** (↓), contacts **I3**, **I4**, **I5**, contact **I1 normalement fermé**, bobine **M2** ; 004 : contact **M2** (maintien).', '005 : contact **M1**, bobine **TT1** (**Fonction A : Travail**, 3 s) ; 006 : contact **M2**, bobine **TT2** (**Fonction A : Travail**, 3 s).', '007 : contact **T1**, bobine **Q1** ; 008 : contact **T2**, bobine **Q2**.', '009 : contact **Q1** (↓), contact **Q2**, bobine **Q3** (marche).', '010 : contact **M1** (↓), contact **M2**, contacts **Q1** et **Q2** normalement fermés, bobine **Q4** (attente).', 'Solution proposée : à valider sur la maquette avant de la donner.'] });

  paire({ id: 'portail-complet', titre: 'Portail complet avec arrêt d\'urgence et feu clignotant', niveau: 4, duree: '100 min',
    objectifs: ['Concevoir une séquence complète avec plusieurs sécurités.', 'Intégrer un arrêt d\'urgence prioritaire.'],
    contexte: 'Reprends le **portail automatique** (S4 ouvre, pause de 10 s, refermeture, réouverture si la cellule B1 détecte un obstacle) et ajoute deux exigences : le **feu orange H3 clignote** (1 s / 1 s) pendant tout mouvement, et l\'**arrêt d\'urgence S0** (contact à ouverture) **arrête immédiatement** le portail, quel que soit le sens. Après S0, le portail ne repart que sur un nouvel appui sur **S4** (ou, s\'il est resté ouvert, après la pause de 10 s).',
    entrees: [E.S4, E.SQ1, E.SQ2, E.B1, E.S0], sorties: [S.KM3, S.KM4, S.H3],
    criteres: ['Ouverture, pause de 10 s, fermeture.', 'Obstacle pendant la fermeture : réouverture.', 'S0 arrête le portail dans tous les cas.', 'H3 clignote pendant tout mouvement, éteint à l\'arrêt.', 'KM3 et KM4 ne sont jamais alimentés ensemble.'] },
  { aide: ['Pars de ton programme du portail automatique : S0 s\'ajoute dans la condition **d\'arrêt** (R) des deux mémoires.', 'Le feu clignote quand **au moins un** des deux mouvements est actif : OR puis générateur d\'impulsions.'],
    corrige: ['**NOT (N3)** de I4 ; **OR (O2)** : I7 et N3 ; **RS ouverture (B1)** : S ← OR(I6 ; AND(NOT(I9) ; NOT(I8))) ; R ← O2.', '**Retard à l\'enclenchement (B2)**, 10 s : Trg ← I7.', '**OR (O3)** : I8, B1 et N3 ; **RS fermeture (B3)** : S ← B2 ; R ← O3.', '**OR (O4)** : B1 et B3 ; **Générateur d\'impulsions asynchrone (B4)**, 1 s / 1 s : En ← O4.', 'Sorties : Q5 ← B1 ; Q6 ← B3 ; Q7 ← B4.', 'Solution proposée : à valider sur la maquette avant de la donner.'] },
  { aide: ['Pars de ton programme du portail automatique : I4 (arrêt d\'urgence, contact à ouverture) s\'ajoute en **série** dans les lignes qui commandent Q5 et Q6 et dans la ligne de M1.', 'Le feu clignote quand Q5 **ou** Q6 est actif : deux contacts en parallèle commandent un temporisateur en « clignoteur ».'],
    corrige: ['001 : contact **I6** (↓), **Q5** (↓), **M1**, puis contact **I7 normalement fermé**, contact **I4**, bobine **Q5**.', '002 : contact **Q6**, contact **I9 normalement fermé**, contact **I4**, bobine **M1**.', '003 : contact **I7**, bobine **TT1** (**Fonction A : Travail**, 10 s).', '004 : contact **T1** (↓), **Q6** (↓), puis contacts **I8 normalement fermé**, **Q5 normalement fermé**, **I4**, bobine **Q6**.', '005 : contact **Q5** (↓), **Q6**, bobine **TT2** (**Fonction L : Clignoteur**, tA = 1 s, tB = 1 s) ; 006 : contact **T2**, bobine **Q7**.', 'Solution proposée : à valider sur la maquette avant de la donner.'] });

  paire({ id: 'corriger-portail', type: 'corriger', titre: 'Corriger un portail qui ne fonctionne pas', niveau: 4, duree: '50 min',
    objectifs: ['Diagnostiquer plusieurs défauts à partir de symptômes.', 'Corriger un programme complet.'],
    contexte: 'Un portail automatique (même cahier des charges que « Portail automatique ») présente **trois symptômes** : **S4 ne fait rien**, le portail **ne se rouvre pas** quand la cellule détecte un obstacle pendant la fermeture, et le **feu orange H3 ne s\'allume que pendant l\'ouverture**.',
    entrees: [E.S4, E.SQ1, E.SQ2, E.B1], sorties: [S.KM3, S.KM4, S.H3],
    criteres: ['Les trois défauts sont expliqués.', 'Chaque défaut est corrigé dans le programme.', 'Le portail fait un cycle complet en simulation.'] },
  { tableaux: [{ titre: 'Programme à corriger', entetes: ['Élément', 'Entrée / liaison'], lignes: [['RS ouverture B1, entrée S', 'I6'], ['RS ouverture B1, entrée R', 'NOT de I7'], ['Retard B2, 10 s, entrée Trg', 'I7'], ['RS fermeture B3, entrée S', 'B2'], ['RS fermeture B3, entrée R', 'I8'], ['Sortie Q5', 'B1'], ['Sortie Q6', 'B3'], ['Sortie Q7', 'B1']] }],
    consignes: ['Ouvre le programme fourni dans LOGO!Soft Comfort (ou recopie-le à partir du tableau) et observe les trois symptômes en simulation.', 'Explique par écrit la cause de chacun.', 'Corrige le programme.', 'Vérifie un cycle complet, avec et sans obstacle.'],
    aide: ['I7 vaut **1** quand le portail est ouvert et 0 le reste du temps : que devient la mémoire B1 avec un NOT ?', 'La cellule I9 n\'apparaît nulle part dans le programme.'],
    corrige: ['**Défaut 1** (S4 ne fait rien) : R de B1 est relié à NOT(I7), donc à 1 tant que le portail n\'est pas ouvert : la mémoire est remise à zéro en permanence. **Correction** : R ← I7, sans NOT.', '**Défaut 2** (pas de réouverture) : la cellule I9 n\'est pas utilisée et B3 n\'est pas remis à zéro par B1. **Correction** : S de B1 ← OR(I6 ; AND(NOT(I9) ; NOT(I8))) et R de B3 ← OR(I8 ; B1).', '**Défaut 3** (feu) : Q7 est relié à B1 seulement. **Correction** : Q7 ← OR(B1 ; B3).', 'Solution proposée : à valider sur la maquette avant de la donner.'] },
  { tableaux: [{ titre: 'Programme à corriger', entetes: ['Ligne', 'Contenu'], lignes: [['001', 'Contact I6 (relié à la ligne 002) — contact I7 — bobine Q5'], ['002', 'Contact Q5 en parallèle de I6'], ['003', 'Contact I7 — bobine TT1 (T1 : Travail, 10 s)'], ['004', 'Contact T1 (relié à la ligne 005) — contact I8 normalement fermé — bobine Q6'], ['005', 'Contact Q6 en parallèle de T1'], ['006', 'Contact Q5 — bobine Q7']] }],
    consignes: ['Ouvre le programme fourni dans Zelio Soft (ou recopie-le à partir du tableau) et observe les trois symptômes en simulation.', 'Explique par écrit la cause de chacun.', 'Corrige le programme.', 'Vérifie un cycle complet, avec et sans obstacle.'],
    aide: ['I7 vaut **1** quand le portail est ouvert : quel type de contact faut-il dans la ligne 001 ?', 'Pour la réouverture, il faut mémoriser « obstacle pendant la fermeture » (relais auxiliaire M1) et empêcher les deux sens d\'être actifs ensemble.'],
    corrige: ['**Défaut 1** (S4 ne fait rien) : le contact I7 de la ligne 001 est normalement ouvert : I7 vaut 0 portail fermé, le courant ne passe jamais. **Correction** : contact **I7 normalement fermé**.', '**Défaut 2** (pas de réouverture) : la cellule I9 n\'est pas utilisée. **Correction** : ajouter une ligne « Q6, I9 normalement fermé, bobine M1 », mettre le contact **M1** en parallèle de I6 dans la ligne 001 et un contact **Q5 normalement fermé** dans la ligne de Q6.', '**Défaut 3** (feu) : la ligne du feu n\'utilise que Q5. **Correction** : mettre **Q6** en parallèle de Q5.', 'Solution proposée : à valider sur la maquette avant de la donner.'] });

  // ---- niveau 5 : programmes de synthèse (assemblent plusieurs fonctions ; solutions proposées, à valider sur la maquette)
  paire({ id: 'atelier-complet', titre: 'Atelier complet : moteur, sécurités et éclairage', niveau: 5, duree: '120 min',
    objectifs: ['Assembler plusieurs fonctions dans un même programme.', 'Organiser un programme long : un bloc par fonction.'],
    contexte: 'Un seul automate gère l\'atelier. **Moteur deux sens** : **S1** avant, **S2** arrière ; un contacteur ne s\'enclenche que **3 s après** la demande ; le bouton de l\'autre sens arrête le sens en cours ; **S3**, **S0** et **F2** (à ouverture) arrêtent tout. **H1** = moteur en marche, **H2** = demande en attente des 3 s. **Éclairage E1-E2** : il s\'allume (1) **30 s** après un appui sur **S5**, (2) **60 s** après chaque détection de présence **B2**, mais seulement **la nuit** (**B3** = 1), et (3) tant que le moteur tourne.',
    entrees: [E.S1, E.S2, E.S3, E.S0, E.F2, E.B2, E.B3, E.S5], sorties: [S.KM1, S.KM2, S.H1, S.H2, S.E12],
    criteres: ['Temps mort de 3 s, verrouillage et trois sécurités du moteur.', 'H1 et H2 se comportent comme demandé.', 'L\'éclairage répond aux trois conditions, chacune testée seule.', 'Le programme est organisé en blocs lisibles (un bloc par fonction).', 'Chaque fonction a été testée en simulation avant d\'assembler.'] },
  { aide: ['Découpe : moteur (reprends « Inversion de sens avec temps mort »), éclairage (reprends « Éclairage temporisé » et « Éclairage qui reste allumé après la présence »), puis relie.', 'L\'éclairage est un **OR** de trois conditions ; la troisième est la sortie « marche » du moteur.'],
    corrige: ['**Moteur** (comme « Inversion de sens avec temps mort ») : AND(I3 ; I4 ; I5) → NOT ; deux RS B1 / B2 (S ← I1 / I2 ; R ← OR(NOT ; bouton de l\'autre sens)) ; deux retards de 3 s B3 / B4 → **Q1** / **Q2** ; OR(B3 ; B4) → **Q3** ; attente **Q4** ← AND(OR(B1 ; B2) ; NOT(OR(B3 ; B4))).', '**Éclairage** : Interrupteur d\'escalier **B5** (Trg ← I12, 30 s) ; Retard au déclenchement **B6** (Trg ← I10, 60 s) ; **AND (A3)** : I11 et B6.', '**Q8** ← OR(B5 ; A3 ; OR(B3 ; B4)).', 'Solution proposée : à valider sur la maquette avant de la donner.'] },
  { aide: ['Une ligne (ou un groupe de lignes) par fonction. Le moteur est le même que dans « Inversion de sens avec temps mort ».', 'Deux temporisateurs pour l\'éclairage (30 s et 60 s, fonction « Repos »), avec le contact Q3 en parallèle.'],
    corrige: ['**Moteur** : lignes 001 à 008 comme dans « Inversion de sens avec temps mort » (M1, M2, T1 et T2 de 3 s, Q1, Q2, Q3, Q4).', '009 : contact **IC**, bobine **TT3** (**Fonction C : Repos**, 30 s). 010 : contact **IA**, bobine **TT4** (**Fonction C : Repos**, 60 s).', '011 : contact **T3**, ou contacts **T4** puis **IB**, ou contact **Q3** (trois branches en parallèle), bobine **Q8**.', 'Solution proposée : à valider sur la maquette avant de la donner.'] });

  paire({ id: 'feu-pieton', titre: 'Feu tricolore avec appel piéton', niveau: 5, duree: '90 min',
    objectifs: ['Mémoriser un événement et modifier un cycle en conséquence.', 'Combiner plusieurs temporisations et une mémoire.'],
    contexte: 'Reprends le **feu tricolore de chantier** (rouge 8 s, vert 6 s, orange 2 s). Ajoute un **bouton d\'appel piéton S4** : s\'il est appuyé **pendant le vert**, le vert est **raccourci à 3 s** (au lieu de 6 s) avant le passage à l\'orange. L\'appel n\'est mémorisé que pendant le vert et l\'orange ; il est effacé au début du rouge.',
    entrees: [E.S1, E.S3, ['I6', 'S4', 'Bouton d\'appel piéton']], sorties: [S.H1, S.H2, S.H3],
    criteres: ['Sans appel : rouge 8 s, vert 6 s, orange 2 s.', 'Appel pendant le vert : le vert dure 3 s.', 'Un appel pendant le rouge ne change pas le cycle suivant.', 'S3 éteint tout.', 'Les tests ont été faits en temps accéléré.'] },
  { aide: ['Deux retards sur la phase « pas rouge » : 6 s et 3 s. L\'orange démarre quand le premier est écoulé, **ou** quand le second est écoulé **et** qu\'un appel est mémorisé.', 'L\'appel est une mémoire RS dont la remise à zéro est le **rouge**.'],
    corrige: ['Comme « Feu tricolore de chantier » : **RS marche (B1)**, **générateur (B2)** 8 s / 8 s → **Q4**, **AND (A1)** : NOT(B2) et B1, **retard (B3)** 6 s ← A1.', '**Retard à l\'enclenchement (B4)**, 3 s : Trg ← A1. **RS appel (B5)** : S ← I6 ; R ← B2.', '**AND (A4)** : B4 et B5 ; **OR (O1)** : B3 et A4 = « passer à l\'orange ».', 'Vert **Q3** ← AND(A1 ; NOT(O1)). Orange **Q7** ← AND(A1 ; O1).', 'Solution proposée : à valider sur la maquette avant de la donner.'] },
  { aide: ['Une mémoire M2 pour l\'appel, remise à zéro par le rouge. Une mémoire M3 « passer à l\'orange ».', 'Trois temporisateurs : clignoteur 8 s / 8 s (le rouge), « Travail » 6 s et « Travail » 3 s.'],
    corrige: ['001 : contact **I1** (↓), contact **M1** (maintien, ↓), contact **I3**, bobine **M1**. 002 : contact **M1**, bobine **TT1** (**Fonction L : Clignoteur**, tA = 8 s, tB = 8 s). 003 : contact **T1**, bobine **Q4** (rouge).', '004 : **T1 normalement fermé**, **M1**, bobine **TT2** (**Fonction A : Travail**, 6 s). 005 : **T1 normalement fermé**, **M1**, bobine **TT3** (**Fonction A : Travail**, 3 s).', '006 : contact **I6** (↓), contact **M2** (maintien), contact **T1 normalement fermé**, bobine **M2**.', '007 : contact **T2**, ou contacts **T3** puis **M2** (deux branches en parallèle), bobine **M3**.', '008 : T1 normalement fermé, M1, **M3 normalement fermé**, bobine **Q3** (vert). 009 : T1 normalement fermé, M1, **M3**, bobine **Q7** (orange).', 'Solution proposée : à valider sur la maquette avant de la donner.'] });

  paire({ id: 'corriger-atelier', type: 'corriger', titre: 'Corriger l\'atelier : cinq défauts', niveau: 5, duree: '60 min',
    objectifs: ['Diagnostiquer plusieurs défauts dans un programme long.', 'Corriger sans tout réécrire.'],
    contexte: 'Le programme de l\'atelier (voir « Atelier complet ») a été écrit par un collègue. Il présente **cinq défauts** : **S0 et F2 n\'arrêtent pas le moteur** ; **on peut inverser le sens sans arrêt** ; le contacteur **s\'enclenche immédiatement**, sans le temps mort de 3 s ; le voyant **H2 reste allumé** tant que le moteur tourne ; l\'éclairage s\'allume **même de jour** sur détection de présence.',
    entrees: [E.S1, E.S2, E.S3, E.S0, E.F2, E.B2, E.B3, E.S5], sorties: [S.KM1, S.KM2, S.H1, S.H2, S.E12],
    criteres: ['Les cinq défauts sont repérés et expliqués.', 'Chacun est corrigé dans le programme.', 'Chaque correction est vérifiée séparément en simulation.'] },
  { tableaux: [{ titre: 'Programme à corriger', entetes: ['Élément', 'Entrée / liaison'], lignes: [['RS avant B1', 'S ← I1 ; R ← NOT(I3)'], ['RS arrière B2', 'S ← I2 ; R ← NOT(I3)'], ['Sortie Q1', 'B1'], ['Sortie Q2', 'B2'], ['Sortie Q3 (marche)', 'OR(B1 ; B2)'], ['Sortie Q4 (attente)', 'OR(B1 ; B2)'], ['Interrupteur d\'escalier B5, 30 s', 'Trg ← I12'], ['Retard au déclenchement B6, 60 s', 'Trg ← I10'], ['Sortie Q8', 'OR(B5 ; B6 ; Q3)']] }],
    consignes: ['Ouvre le programme fourni dans LOGO!Soft Comfort (ou recopie-le à partir du tableau) et observe les cinq défauts en simulation.', 'Explique par écrit la cause de chacun.', 'Corrige le programme.', 'Vérifie chaque correction séparément.'],
    aide: ['Compare chaque fonction avec « Inversion de sens avec temps mort » et « Éclairage qui reste allumé après la présence ».', 'Q4 doit s\'éteindre dès qu\'un contacteur est enclenché.'],
    corrige: ['**Défaut 1** : S0 et F2 absents. **Correction** : R ← OR(NOT(AND(I3 ; I4 ; I5)) ; bouton de l\'autre sens).', '**Défaut 2** : pas de verrouillage. **Correction** : R de B1 ← … OR I2 ; R de B2 ← … OR I1.', '**Défaut 3** : Q1 et Q2 reliés aux RS. **Correction** : deux **retards à l\'enclenchement** de 3 s (Trg ← B1, Trg ← B2) → Q1 et Q2 ; Q3 ← OR des deux retards.', '**Défaut 4** : Q4 ← AND(OR(B1 ; B2) ; NOT(OR des deux retards)).', '**Défaut 5** : B6 doit être combiné avec la nuit : **AND(I11 ; B6)** dans le OR de Q8.', 'Solution proposée : à valider sur la maquette avant de la donner.'] },
  { tableaux: [{ titre: 'Programme à corriger', entetes: ['Ligne', 'Contenu'], lignes: [['001', 'Contact I1 (relié à la ligne 002) — contact I3 — bobine M1'], ['002', 'Contact M1 en parallèle de I1'], ['003', 'Contact I2 (relié à la ligne 004) — contact I3 — bobine M2'], ['004', 'Contact M2 en parallèle de I2'], ['005', 'Contact M1 — bobine TT1 (Travail, 3 s)'], ['006', 'Contact M2 — bobine TT2 (Travail, 3 s)'], ['007', 'Contact M1 — bobine Q1'], ['008', 'Contact T2 — bobine Q2'], ['009', 'Contact Q1 (relié à la ligne 010) — bobine Q3'], ['010', 'Contact Q2 en parallèle de Q1'], ['011', 'Contact M1 (relié à la ligne 012) — bobine Q4'], ['012', 'Contact M2 en parallèle de M1'], ['013', 'Contact IC — bobine TT3 (Repos, 30 s)'], ['014', 'Contact IA — bobine TT4 (Repos, 60 s)'], ['015', 'Contact T3 (relié à la ligne 016) — bobine Q8'], ['016', 'Contact T4 (relié à la ligne 017) en parallèle de T3'], ['017', 'Contact Q3 en parallèle de T3 et T4']] }],
    consignes: ['Ouvre le programme fourni dans Zelio Soft (ou recopie-le à partir du tableau) et observe les cinq défauts en simulation.', 'Explique par écrit la cause de chacun.', 'Corrige le programme.', 'Vérifie chaque correction séparément.'],
    aide: ['Compare chaque fonction avec « Inversion de sens avec temps mort » et « Éclairage qui reste allumé après la présence ».', 'Dans les lignes 015 à 017, demande-toi quelles conditions doivent être réunies **en même temps** pour une des branches.'],
    corrige: ['**Défaut 1** : S0 et F2 absents. **Correction** : ajouter les contacts **I4** et **I5** en série dans les lignes 001 et 003.', '**Défaut 2** : pas de verrouillage. **Correction** : ajouter dans la ligne 001 un contact **I2 normalement fermé** et dans la ligne 003 un contact **I1 normalement fermé**.', '**Défaut 3** : la ligne 007 utilise **M1** au lieu de **T1** : pas de temps mort. **Correction** : contact **T1**.', '**Défaut 4** : les lignes 011 et 012 doivent être en série avec **Q1 et Q2 normalement fermés** : H2 ne doit s\'allumer que pendant l\'attente.', '**Défaut 5** : dans la ligne 016, **T4** doit être en série avec **IB** (nuit).', 'Solution proposée : à valider sur la maquette avant de la donner.'] });

  // volet roulant : câblage du « Module seul » de la maquette (pas de volet sur la box)
  const VOLET_E = [['I1', 'BP1', 'Bouton montée (contact à fermeture)'], ['I2', 'BP2', 'Bouton descente (contact à fermeture)'], ['I3', 'BP3', 'Bouton stop (contact à fermeture)']];
  const VOLET_S = [['Q1', 'KM▲', 'Moteur du volet : montée'], ['Q2', 'KM▼', 'Moteur du volet : descente']];
  paire({ id: 'volet-roulant', cablage: 'Entrées et sorties du module (mode « Module seul »)', titre: 'Volet roulant : montée, descente et arrêt automatique', niveau: 3, duree: '50 min',
    objectifs: ['Verrouiller deux sens de marche.', 'Arrêter un mouvement par temporisation.'],
    contexte: 'Un **volet roulant** est commandé par trois boutons : **BP1** monte, **BP2** descend, **BP3** arrête. Le volet ne doit **jamais** monter et descendre en même temps. Comme il n\'y a pas de fin de course, le moteur doit s\'arrêter **tout seul après 25 secondes** (la course complète dure 20 s). Dans la maquette, utilise le mode **Module seul**.',
    entrees: VOLET_E, sorties: VOLET_S,
    criteres: ['BP1 monte, BP2 descend, BP3 arrête.', 'Les deux sens ne sont jamais actifs en même temps, même si on appuie sur les deux boutons.', 'Le moteur s\'arrête seul au bout de 25 s.', 'Q1 et Q2 ne sont jamais à 1 en même temps.', 'Le test de la temporisation a été fait en temps accéléré.'] },
  { consignes: ['Avec LOGO!Soft Comfort, crée un nouveau programme en logigramme (FBD).', 'Écris le programme qui répond au cahier des charges.', 'Teste-le en **simulation**, puis (facultatif) avec la maquette LOGO! en mode **Module seul**.', 'Enregistre ton fichier sous le nom **NOM_Prenom_volet-roulant**.'],
    aide: ['Cherche, dans Fonctions spéciales › Temporisations, un bloc qui fournit une **impulsion de durée fixe** (« Relais de passage »).', 'BP3 est un contact à **fermeture** : il vaut 1 **quand on appuie**, comme un bouton vert.', 'Le logiciel refuse de renvoyer la sortie d\'un bloc vers un bloc placé avant lui : verrouille avec les **boutons**.'],
    corrige: ['**Relais de passage (sortie d\'impulsions) B1**, durée **25 s** : Trg ← I1 ; R ← OR(I3 ; I2). Sortie → **Q1**.', '**Relais de passage B2**, durée **25 s** : Trg ← I2 ; R ← OR(I3 ; I1). Sortie → **Q2**.', 'Ici I3 est à **fermeture** : **pas de NOT** sur le stop (à ne pas confondre avec S3 de la box).', 'Si on appuie sur l\'autre sens pendant la marche, le sens en cours s\'arrête et l\'autre démarre : les deux ne sont jamais actifs ensemble.', 'Solution proposée : à valider dans le logiciel (noms des entrées du bloc) avant de la donner.'] },
  { consignes: ['Avec Zelio Soft, crée un nouveau programme en langage à contacts (LD).', 'Écris le programme qui répond au cahier des charges.', 'Teste-le en **simulation**, puis (facultatif) avec la maquette Zelio en mode **Module seul**.', 'Enregistre ton fichier sous le nom **NOM_Prenom_volet-roulant**.'],
    aide: ['Chaque sens a une bobine **S** (set) qui le met en marche et une bobine **R** (reset) qui l\'arrête : ce sont les colonnes S et R de la liste des sorties.', 'Pour démarrer, l\'autre sens doit être arrêté : contact **normalement fermé** (clic droit › Normalement fermé).', 'Le temporisateur (fonction « Travail ») est commandé quand un sens est actif ; son contact arrête les deux sens.'],
    corrige: ['001 : contact **I1**, contact **Q2 normalement fermé**, bobine **Q1 de type S**.', '002 : contact **I2**, contact **Q1 normalement fermé**, bobine **Q2 de type S**.', '003 : contact **I3**, bobine **Q1 de type R**. 004 : contact **I3**, bobine **Q2 de type R**.', '005 : contact **T1**, bobine **Q1 de type R**. 006 : contact **T1**, bobine **Q2 de type R**.', '007 : contact **Q1** (↓) ; 008 : contact **Q2**, puis bobine **TT1** (double-clic sur T1 : **Fonction A : Travail**, 25 s).', 'Ici I3 est à **fermeture** : un contact normal suffit pour arrêter (à ne pas confondre avec S3 de la box).', 'Solution proposée : à valider dans le logiciel avant de la donner.'] });

  // ---- KNX
  liste.push(Object.assign({}, kBase, { id: 'knx-va-et-vient', type: 'programmer', niveau: 1, duree: '30 min', titre: 'Un éclairage commandé de deux endroits',
    objectifs: ['Associer plusieurs poussoirs à une même adresse de groupe.', 'Comprendre qu\'une adresse de groupe relie plusieurs appareils.'],
    contexte: 'Un couloir est éclairé par un **actionneur** (1.1.1). Deux **poussoirs** (1.1.2 et 1.1.3), placés aux deux extrémités, doivent commander cet éclairage. Les voyants des deux poussoirs indiquent l\'état.',
    tableaux: [ktab('Plan d\'adressage à créer', [['1/0/1', 'Couloir – commande', '1.001 Commutation'], ['1/1/1', 'Couloir – état', '1.001 Commutation']])],
    consignes: ETS.concat(['Crée les deux adresses de groupe.', 'Associe l\'actionneur et **les deux** poussoirs aux adresses (commande et état).', 'Programme les trois appareils.', 'Teste en appuyant sur chaque poussoir : l\'autre voyant doit suivre.']),
    criteres: ['Chaque poussoir allume et éteint l\'éclairage.', 'Les deux voyants indiquent l\'état réel.', 'Il n\'y a que deux adresses de groupe : pas une par poussoir.'],
    aide: ['En KNX, on ne « câble » pas deux poussoirs ensemble : ils partagent la même adresse de groupe.'],
    corrige: ['Les trois appareils sont associés aux **mêmes** adresses : actionneur Commutation ← 1/0/1 (C, W) et État ← 1/1/1 (C, R, T) ; poussoirs 1.1.2 et 1.1.3 : Commutation ← 1/0/1 (C, T), retour d\'état ← 1/1/1 (C, W, U).'] }));

  liste.push(Object.assign({}, kBase, { id: 'knx-corriger-variateur', type: 'corriger', niveau: 3, duree: '40 min', titre: 'Corriger un projet de variateur',
    objectifs: ['Contrôler des types de données.', 'Repérer des incohérences entre plusieurs adresses.'],
    contexte: 'Un projet doit permettre de **varier** un éclairage avec un poussoir. Symptômes : **l\'appui bref fonctionne**, mais **l\'appui long ne fait pas varier**, **la valeur directe est ignorée**, et **le retour d\'état de la valeur ne remonte pas**.',
    tableaux: [kmapping('Projet reçu', [['Variateur 1.1.1', 'Commutation', '1/0/1', 'C, W'], ['Variateur 1.1.1', 'Variation relative', '1/2/1  (DPT 1.001)', 'C, W'], ['Variateur 1.1.1', 'Valeur', '1/3/1  (DPT 5.001)', 'C, T'], ['Variateur 1.1.1', 'État de la valeur', '1/4/1', 'C, R'], ['Poussoir 1.1.2', 'Commutation', '1/0/1', 'C, T'], ['Poussoir 1.1.2', 'Variation relative', '1/2/1  (DPT 3.007)', 'C, T']]),
      ktab('Plan d\'adressage prévu', [['1/0/1', 'Salon – commutation', '1.001 Commutation'], ['1/2/1', 'Salon – variation relative', '3.007 Variation'], ['1/3/1', 'Salon – valeur', '5.001 Pourcentage'], ['1/4/1', 'Salon – état de la valeur', '5.001 Pourcentage']])],
    consignes: ['Compare le projet reçu au plan d\'adressage prévu.', 'Relève **tous** les défauts, relie chacun à un symptôme.', 'Écris la correction à faire pour chaque défaut.'],
    criteres: ['Les défauts sont trouvés et reliés à leurs symptômes.', 'Les corrections sont exactes.', 'Aucun objet n\'a de type incompatible avec son adresse.'],
    aide: ['Une adresse de groupe a **un seul** type de donnée : tous les objets associés doivent l\'avoir.', 'Quel flag permet à un objet de **recevoir** ? Lequel de **répondre** et d\'**émettre** ?'],
    corrige: ['1. **Variation relative du variateur en DPT 1.001** au lieu de 3.007 → l\'appui long envoie un ordre que le variateur ne comprend pas. Correction : DPT 3.007.', '2. **Valeur du variateur sans flag W** (C, T) → il ne peut pas recevoir de valeur directe. Correction : C, W.', '3. **État de la valeur sans flag T** (C, R) → il n\'émet jamais son état. Correction : C, R, T.', 'Remarque : l\'objet « Valeur » du poussoir n\'existe pas dans le projet reçu : si la valeur directe doit être envoyée par un poussoir, il faut l\'ajouter.'] }));

  liste.push(Object.assign({}, kBase, { id: 'knx-logique', type: 'programmer', niveau: 4, duree: '70 min', titre: 'Éclairage extérieur : présence ET nuit',
    objectifs: ['Utiliser un module de fonctions logiques.', 'Régler les flags des entrées et de la sortie d\'un module logique.'],
    contexte: 'Un **détecteur de présence** (1.1.1) et un **capteur crépusculaire** (1.1.2) envoient chacun leur état sur le bus. Un **module logique** (1.1.3) doit allumer l\'**éclairage extérieur** (actionneur 1.1.4) **seulement si** il y a une présence **et** qu\'il fait nuit.',
    tableaux: [ktab('Plan d\'adressage à créer', [['3/2/1', 'Présence détectée', '1.001 Commutation'], ['3/2/2', 'Il fait nuit', '1.001 Commutation'], ['3/0/1', 'Éclairage extérieur – commande', '1.001 Commutation'], ['3/1/1', 'Éclairage extérieur – état', '1.001 Commutation']])],
    consignes: ETS.concat(['Crée les quatre adresses.', 'Associe l\'objet « sortie » du détecteur à 3/2/1, celui du capteur à 3/2/2.', 'Dans le module logique, règle la **fonction ET** à deux entrées et associe les entrées à 3/2/1 et 3/2/2, la sortie à 3/0/1.', 'Associe l\'actionneur à 3/0/1 (commande) et 3/1/1 (état).', 'Programme et teste les quatre combinaisons.']),
    criteres: ['L\'éclairage ne s\'allume que si présence ET nuit.', 'Les quatre combinaisons ont été testées.', 'Le module logique n\'émet que sa sortie, et reçoit sur ses entrées.'],
    aide: ['Les entrées du module logique **reçoivent** : quel flag ? Sa sortie **émet** : quel flag ?', 'Le module logique peut avoir des paramètres pour son comportement au démarrage : pense à les vérifier.'],
    corrige: ['Détecteur : sortie ← 3/2/1 (C, T). Capteur crépusculaire : sortie ← 3/2/2 (C, T). Module logique : fonction **ET**, entrée 1 ← 3/2/1 et entrée 2 ← 3/2/2 (C, W), sortie ← 3/0/1 (C, T). Actionneur : Commutation ← 3/0/1 (C, W) et État ← 3/1/1 (C, R, T).', 'Les noms exacts des paramètres du module logique dépendent du fabricant : à adapter à l\'appareil du projet.'] }));

  liste.push(Object.assign({}, kBase, { id: 'knx-scene', type: 'programmer', niveau: 4, duree: '80 min', titre: 'Une scène « Cinéma »',
    objectifs: ['Utiliser un numéro de scène.', 'Régler des actionneurs pour qu\'ils exécutent une scène.'],
    contexte: 'Un **poussoir** (1.1.1) doit rappeler une scène « **Cinéma** » : le **variateur** (1.1.2) du salon passe à **30 %** et l\'**actionneur de volet** (1.1.3) **ferme** le volet. Les actionneurs mémorisent leur réglage pour cette scène.',
    tableaux: [ktab('Plan d\'adressage à créer', [['5/0/1', 'Scène salon', '17.001 Numéro de scène']])],
    consignes: ETS.concat(['Crée l\'adresse de groupe 5/0/1 avec le **DPT 17.001**.', 'Associe l\'objet « scène » du poussoir et ceux du variateur et de l\'actionneur de volet à 5/0/1.', 'Dans le poussoir, règle la scène à appeler : **scène n° 1**.', 'Dans chaque actionneur, enregistre pour la **scène n° 1** la valeur voulue (variateur 30 %, volet fermé).', 'Programme et teste.']),
    criteres: ['Un appui rappelle la scène : variateur à 30 % et volet fermé.', 'Une seule adresse de groupe suffit pour les trois appareils.', 'La numérotation des scènes est comprise.'],
    aide: ['Le numéro de scène 1 est transmis avec la **valeur 0** : les scènes sont numérotées à partir de 1 mais codées à partir de 0.', 'Le même objet « scène » est utilisé par le poussoir (envoi) et par les actionneurs (réception).'],
    corrige: ['Adresse 5/0/1 en **DPT 17.001**. Poussoir : objet Scène ← 5/0/1 (C, T), appel de la scène 1. Variateur : objet Scène ← 5/0/1 (C, W), scène 1 = 30 %. Actionneur de volet : objet Scène ← 5/0/1 (C, W), scène 1 = volet fermé.', 'Les noms des paramètres de scène dépendent du fabricant : à adapter aux appareils du projet.'] }));

  liste.push(Object.assign({}, kBase, { id: 'knx-depannage', type: 'corriger', niveau: 4, duree: '60 min', titre: 'Dépanner une installation KNX',
    objectifs: ['Mener un diagnostic méthodique.', 'Utiliser les outils de diagnostic d\'ETS5.'],
    contexte: 'Un client se plaint : **« un poussoir ne commande plus rien »**. Les autres poussoirs fonctionnent. L\'installation a été modifiée la semaine dernière (un appareil a été remplacé).',
    tableaux: [{ titre: 'Hypothèses de dépannage', entetes: ['Symptôme', 'Cause possible', 'À vérifier avec ETS5'], lignes: [
      ['Le poussoir ne réagit pas du tout (voyant éteint)', '………………', '………………'],
      ['Le poussoir envoie, mais l\'actionneur ne répond pas', '………………', '………………'],
      ['Seul ce poussoir est en cause après un remplacement d\'appareil', '………………', '………………'],
      ['Le voyant du poussoir est faux, l\'éclairage fonctionne', '………………', '………………']] }],
    consignes: ['Complète le tableau : pour chaque symptôme, propose **une cause possible** et **ce que tu vérifies avec ETS5** (moniteur de bus, diagnostic, adresse physique, ouverture des objets…).', 'Écris l\'**ordre** dans lequel tu mènerais les vérifications, de la plus simple à la plus longue.', 'Explique pourquoi un appareil remplacé doit être **reprogrammé**.'],
    criteres: ['Les quatre causes sont réalistes.', 'L\'ordre de vérification est logique.', 'La reprogrammation d\'un appareil remplacé est expliquée.'],
    aide: ['Un télégramme peut-il circuler sur le bus ? Qui l\'envoie ? Qui doit le recevoir ?', 'Un appareil neuf a une **adresse physique** par défaut et **aucune application**.'],
    corrige: ['1. **Pas d\'alimentation du bus** ou appareil non connecté : vérifier la tension du bus et le raccordement.', '2. **Adresse de groupe ou flag incorrect** : lire dans le moniteur de bus le télégramme émis, comparer l\'adresse de groupe à celle de l\'actionneur, vérifier les flags W / T.', '3. **Appareil remplacé non reprogrammé** : le nouvel appareil a l\'adresse physique par défaut et pas d\'application. Il faut lui attribuer **l\'adresse physique du projet** puis télécharger l\'**application**.', '4. **Retour d\'état non émis ou mal associé** : vérifier le flag T de l\'objet d\'état de l\'actionneur et son association au bon objet du poussoir.', 'Ordre conseillé : bus alimenté → télégramme visible dans le moniteur → adresse de groupe → flags → adresse physique et programmation.'] }));

  liste.sort((a, b) => a.niveau - b.niveau);           // du plus facile au plus difficile (l'ordre d'écriture est conservé à niveau égal)
  global.EXERCICES = liste;
})(window);
