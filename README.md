# MEV – Maquette Électrique Virtuelle

> **À chaque mise en ligne (deux formateurs modifient ce site) :**
> 1. Ajoutez une entrée **en haut** de `sources/accueil/nouveautes.js` : numéro de version suivant (1.1, 1.2… ; 2.0 pour un gros changement), date, votre prénom, la liste des changements en phrases courtes.
> 2. Reconstruisez l'accueil : `pwsh -File sources/accueil/construire-accueil.ps1`, puis commit et push.
> 3. Avant de commencer, faites toujours `git pull` pour partir de la dernière version.
>
> Le numéro de version s'affiche sur l'accueil et dans l'espace formateur. À leur connexion, les formateurs voient une fenêtre « Nouveautés » avec les versions qu'ils n'ont pas encore validées.
>
> **Vercel** : seules les mises en ligne faites avec un compte GitHub reconnu par le projet Vercel sont publiées (sinon le déploiement est « Blocked »). Vérifiez dans Vercel › Deployments que votre version est « Ready ».

Site regroupant six applications pédagogiques pour l'électricité du bâtiment (nom et logo à définir) :

| Application | Fichier | Rôle |
|---|---|---|
| Maquette KNX virtuelle | `applications/maquette-knx.html` | Simulateur 3D, import de projet ETS (.knxproj), programmation réaliste |
| Maquette LOGO! virtuelle | `applications/maquette-logo.html` | Import de programme LOGO! Soft Comfort (.lsc, .lld, .lnp), test sur box industrielle 3D ou module seul |
| Maquette Zelio virtuelle | `applications/maquette-zelio.html` | Import de programme Zelio Soft 2 en langage à contacts (.zm2), test sur box industrielle 3D ou module seul, schéma animé |
| Schémas de maquettes | `applications/schemas-maquettes.html` | Implantation, cotes, nomenclature, impression A4 |
| Schémas d'automatisme | `applications/schemas-automatisme.html` | Éditeur de schémas LOGO!/Zelio, test dans la maquette, simulation des montages en logique câblée (SchemaPlic .sch) |
| Schémas électriques | `applications/schemas-electriques.html` | Prises, interrupteurs, voyants, va-et-vient, chauffe-eau, commande de moteurs en logique câblée |
| Étiquettes de tableau | `applications/etiquettes-tableau.html` | Étiquettes de tableau électrique imprimées à la taille réelle (gabarits réglables), couleurs de circuit, photo pour caler les rangées, enregistrement en ligne dans Mon espace (GÉNÉRÉ par `sources/etiquettes/assembler.ps1`) |
| Exercices | `applications/exercices.html` | Bibliothèque d'exercices KNX / LOGO! / Zelio (à programmer, à corriger) : feuille imprimable A4 (corrigé et coups de pouce au choix) ou donnés à un groupe (table `exercices_assignes`). Données dans `sources/exercices/donnees.js` ; GÉNÉRÉ par `sources/exercices/assembler.ps1` |

Les maquettes LOGO! et Zelio proposent aussi « ☁ Enregistrer dans Mon espace » / « ☁ Ouvrir depuis Mon espace » (dossiers `logo` et `zelio`) quand on est connecté ; code partagé : `sources/commun/programmes-en-ligne.js` + `espace-fichiers.js`.

L'enregistrement d'un fichier (programme, schéma, tableau, projet KNX) ouvre la fenêtre « Enregistrer sous » de Chrome / Edge (Documents par défaut, dernier dossier retenu) : `sources/commun/enregistrer.js` (`enregistrerFichier`). Firefox et Safari gardent le dossier Téléchargements.

Ouvrir `index.html` dans Chrome, Edge ou Firefox : rien à installer.
Chaque application est un fichier HTML autonome (fonctionne aussi hors ligne).

## Organisation du dépôt

```
index.html            page d'accueil + menu (GÉNÉRÉE, voir sources/accueil)
applications/         les applications (+ schemas-moteurs/ : montages SchemaPlic d'exemple pour la simulation)
documents/            guides PDF à télécharger
sources/
  maquette-knx/       sources de la maquette KNX (GÉNÈRE applications/maquette-knx.html)
  maquette-logo/      sources de la maquette LOGO! (GÉNÈRE applications/maquette-logo.html)
  maquette-zelio/     sources de la maquette Zelio (GÉNÈRE applications/maquette-zelio.html)
  commun/             box du projet, fiche de câblage, import SchemaPlic, simulateur de logique câblée
  schemas-electriques/ schémas électriques (GÉNÈRE applications/schemas-electriques.html)
  schemas-automatisme/ éditeur de schémas (GÉNÈRE applications/schemas-automatisme.html)
  accueil/            modèle de la page d'accueil + polices (GÉNÈRE index.html)
  guides/             contenu des guides + script Word de construction
```

## Modifier une application

**Schémas de maquettes** : modifier directement le fichier dans `applications/`.

**Schémas électriques** : modifier `sources/schemas-electriques/modele.html`, puis `pwsh -File sources/schemas-electriques/assembler.ps1`
(insère le simulateur de logique câblée).

**Maquette KNX** : ne jamais modifier `applications/maquette-knx.html` à la main, il est régénéré.
Elle est assemblée à partir de trois fichiers :

- `collegue-original.html` : simulateur d'origine du collègue, **à ne pas modifier** (sert de base) ;
- `script6-fusion.js` : son script d'interface, avec les points d'accroche marqués `AJOUT CFA` / `CORRECTIF CFA` ;
- `cfa.js` : le module ajouté (programmation réaliste, boutons Legrand, paramètres Zennio/Hager/DIMinBOX, ambiance, câblage…).

Après modification :

```powershell
pwsh -File sources/maquette-knx/assembler.ps1
```

L'historique détaillé des ajouts est dans `sources/maquette-knx/notes-de-fusion.txt`.

**Maquette LOGO!** : ne pas modifier `applications/maquette-logo.html` à la main, il est régénéré à partir de :

- `maquette-modele.html` : la page (module, entrées, sorties, exemples intégrés) ;
- `lecteur-lsc.js` : lecture des fichiers LOGO! Soft Comfort. Les `.lsc` / `.lld` sont des flux de
  sérialisation Java (format non documenté, établi sur des programmes LOGO! 8 V8.0 à V8.2) ;
- `moteur.js` : exécution du programme cycle par cycle (portes, temporisations, bascules, compteurs, messages) ;
- `box3d.js` : la box industrielle 3D (coffret, pupitre, moteur deux sens, portail, luminaires…), son câblage
  fixe `BOX_ES` (affiché dans le « Dossier technique ») et sa simulation physique (courts-circuits, butées, obstacle) ;
- `vendor/` : three.js r128 et OrbitControls (licence MIT), repris de la maquette KNX.

```powershell
pwsh -File sources/maquette-logo/assembler.ps1
```

Un bloc LOGO! inconnu du lecteur est signalé à l'ouverture et sa sortie reste à 0 : pour l'ajouter,
compléter la table `TYPES` de `lecteur-lsc.js` et le `switch` de `moteur.js`.

**Maquette Zelio** : même principe, `applications/maquette-zelio.html` est régénéré à partir de
`sources/maquette-zelio/` (`maquette-modele.html`, `lecteur-zm2.js`, `moteur.js`) et de la box 3D partagée
avec la LOGO! (`sources/maquette-logo/box3d.js`, appelée avec `modele: 'zelio'` : module Zelio dans le coffret,
entrées I10 à I12 renommées IA à IC). Après une modification de `box3d.js`, reconstruire les deux maquettes :

```powershell
pwsh -File sources/maquette-zelio/assembler.ps1
```

Le format `.zm2` n'est pas documenté : son décodage est décrit en tête de `lecteur-zm2.js`
(établi sur les exemples de Zelio Soft 2 V5.4.2). Seul le langage à contacts (Ladder) est lu ;
les programmes en blocs fonctions (FBD) sont refusés avec un message.

**Box du projet** (mode « Box du projet » des maquettes LOGO! et Zelio) : la box 3D est construite d'après une
**fiche de câblage** (appareil raccordé sur chaque borne I / Q). Fichiers partagés dans `sources/commun/` :

- `box-projet.js` : catalogue des appareils (`ENTREES`, `SORTIES`), format de la fiche, construction 3D automatique
  (coffret, pupitre, moteurs, portail, volet, luminaires, capteurs…) et simulation ;
- `projet-ui.js` : fenêtre d'édition de la fiche, ouverture / enregistrement (`.fiche.json`), proposition d'après
  les noms du programme, panneau des entrées / sorties, dossier technique ;
- `lecteur-sch.js` : lecture des schémas **SchemaPlic** (`.sch`, XML) : l'automate est repéré, puis chaque borne
  est suivie jusqu'à l'appareil raccordé (contacts en série traversés, bobines de relais suivies jusqu'à leur charge).

- `simulateur-sch.js` : **simulation des montages en logique câblée** à partir d'un schéma SchemaPlic (`.sch`) : dessin
  fidèle des symboles, réseaux électriques (phases, neutre, 24 V), bobines, contacts, temporisations, protections,
  sens et couplage du moteur. Utilisé par les schémas d'automatisme et les schémas électriques ; exemples dans
  `applications/schemas-moteurs/`.

Après une modification de ces fichiers, reconstruire les maquettes LOGO! et Zelio (et, pour `simulateur-sch.js`,
les schémas d'automatisme et électriques).

**Schémas d'automatisme** (`applications/schemas-automatisme.html`, régénéré) : éditeur de schémas sur le site.
Source unique `sources/schemas-automatisme/editeur-modele.html` (bibliothèque de symboles `TYPES`, routage des fils,
cartouche, impression A3, schéma d'exemple). Le bouton « Tester dans la maquette » analyse le schéma avec
`sources/commun/lecteur-sch.js` (fonction `analyser`, la même que pour SchemaPlic) et envoie la fiche de câblage à la
maquette LOGO! ou Zelio (clé `localStorage` `fiche-cablage:transfert`).

```powershell
pwsh -File sources/schemas-automatisme/assembler.ps1
```

**Page d'accueil** : modifier `sources/accueil/site-index-modele.html`, puis :

```powershell
pwsh -File sources/accueil/construire-accueil.ps1
```

**Guides** : modifier `sources/guides/guide-*.txt`, puis lancer `construire-guide.ps1` (nécessite Microsoft Word).
Les captures d'écran se placent avec une ligne « [image] dossier/fichier.png | légende » dans le fichier de contenu (chemin relatif à ce fichier) ;les originaux d'ETS5 sont dans `sources/guides/captures-ets5/` (la barre des tâches Windows est retirée et l'image réduite à la construction).
Les PDF du site (`documents/`) sont en **version neutre** (couleurs du site, sans nom d'établissement) :

```powershell
pwsh -File sources/guides/construire-guide.ps1 -Neutre -Contenu sources/guides/guide-ets5.txt -SortieDocx ets5.docx -SortiePdf "documents/Guide ETS5 - Programmer une installation KNX en autonomie.pdf"
pwsh -File sources/guides/construire-guide.ps1 -Neutre -Contenu sources/guides/guide-maquette.txt -SortieDocx maquette.docx -SortiePdf "documents/Guide - Utiliser la maquette KNX virtuelle.pdf"
pwsh -File sources/guides/construire-guide.ps1 -Neutre -Contenu sources/guides/guide-logo.txt -SortieDocx logo.docx -SortiePdf "documents/Guide - Prendre en main LOGO!Soft Comfort.pdf"
pwsh -File sources/guides/construire-guide.ps1 -Neutre -Contenu sources/guides/guide-zelio.txt -SortieDocx zelio.docx -SortiePdf "documents/Guide - Prendre en main Zelio Soft.pdf"
```

Sans `-Neutre`, le guide est construit sur le gabarit Word d'un établissement (paramètre `-Gabarit`),
avec son en-tête (diplôme, compétences, formateur). En mode neutre, les mentions propres à un
établissement sont remplacées automatiquement, et la construction s'arrête s'il en reste.

## Sauvegardes des utilisateurs

Le travail de chaque utilisateur est enregistré dans son navigateur, sur son poste.
Pour le conserver ou le transmettre : boutons « Enregistrer » / « Exporter » / « Fichier » de chaque application.

## Comptes formateur / apprenant (« Mon espace »)

- Base : **Supabase** (projet MEV, région Paris). Le script `supabase/schema.sql` crée les tables `groupes` et `profils`,
  les règles d'accès et le dossier privé `fichiers` (10 Mo par fichier, un sous-dossier par compte).
- Site : `sources/accueil/espace.js` (inséré dans `index.html` par `construire-accueil.ps1`) : connexion, fichiers, gestion
  des groupes et apprenants. La session est dans `localStorage` (`mev:session`).
- Création des comptes apprenants : `api/comptes.js` (fonction Vercel, réservée aux formateurs). Elle utilise la clé secrète
  `SUPABASE_SERVICE_ROLE_KEY`, à définir dans Vercel (Settings > Environment Variables), jamais dans le dépôt.
- Le premier compte formateur se crée à la main dans Supabase (Authentication > Users), puis une ligne dans `profils` ; les suivants se créent depuis le site (Groupes et apprenants > Ajouter un collègue formateur, ouvert à tous les formateurs).

## Grilles d'évaluation pratique (espace formateur)

Onglet « Grilles d'évaluation » de l'Espace formateur (`applications/grilles.html`, GÉNÉRÉ par `sources/grilles/assembler.ps1`). Réservé aux formateurs (tables `grilles`, `grilles_evaluations`, `apprenants_mails`, sans aucune règle de lecture pour les apprenants). Une grille vient d'un import .json ou du bouton « Envoyer vers une grille d'évaluation » de Schémas de maquettes ; une classe par grille ; évaluation par élève (niveaux, absent, remarques, photos, plan), moyenne de classe, impression.
Envoi par mail à l'apprenti : fonction `api/envoyer-grille.js` (service Resend, comme le site DEP). Le mail part en « Prénom via MEV » depuis une adresse d'un domaine vérifié dans Resend ; les réponses vont à l'adresse de connexion du formateur (`reply_to`). Variables d'environnement Vercel : `RESEND_API_KEY` et `MAIL_EXPEDITEUR` (ex. `noreply@votre-domaine.fr`). L'adresse de l'apprenti est dans la table `apprenants_mails` ; le destinataire n'est jamais pris dans la requête.

Envoi des identifiants : `api/envoyer-identifiants.js` (Resend, mêmes variables que l'envoi des grilles) : un mail par apprenant avec son identifiant et son mot de passe, à l'adresse enregistrée dans « Groupes et apprenants » (bouton « Envoyer à chacun par mail » du tableau des comptes créés).
Simulateur de logique câblée : dans `sources/commun/simulateur-sch.js`, `RETIRER` liste les appareils des montages d'exemple remplacés par un simple fil (Q3 et Q4 autour du transformateur de commande). Le fichier `moteur-2-sens-etoile-triangle.sch` a ses repères KM3 / KM4 des contacteurs de puissance échangés pour que le moteur démarre en étoile puis passe en triangle.

### Partager une classe avec un collègue formateur

Dans « Mon espace » → « Groupes et apprenants », le propriétaire d'une classe invite un collègue par son identifiant de compte MEV (carte « Collègues sur cette classe »). Le collègue voit la classe (« · partagée »), ses apprentis et les grilles d'évaluation attribuées à cette classe ; il peut les noter et les modifier (une seule copie, partagée, photos et mesures comprises). Seul le propriétaire supprime la classe ou une grille, crée les comptes d'apprentis et retire le partage ; le collègue peut « Ne plus suivre » la classe.
Base de données : `supabase/partage-classes.sql` (table `groupes_partage`, fonctions `groupe_inviter` / `groupe_collegues` / `groupe_retirer`, règles d'accès étendues) ; à exécuter une fois dans Supabase (SQL Editor). Le même texte est à la fin de `supabase/schema.sql`.

### Mot de passe oublié (formateurs)

Sur l'écran de connexion de « Mon espace », le lien « Mot de passe oublié ? » demande l'adresse e-mail du compte formateur. La fonction `api/mot-de-passe-oublie.js` envoie alors (par Resend, comme les mails de grilles) un lien `https://mev-formation.fr/?reinit=…` valable environ une heure et à usage unique ; la page demande le nouveau mot de passe, puis connecte la personne. La réponse du site est la même que le compte existe ou non. Réservé aux formateurs (un apprenant demande un nouveau mot de passe à son formateur). Variables Vercel utilisées : `SUPABASE_SERVICE_ROLE_KEY`, `RESEND_API_KEY`, `MAIL_EXPEDITEUR` (déjà en place).

### Fiche de mise en service (apprentis → formateur)

Le formateur ouvre une grille (une classe doit lui être attribuée) et clique sur « Demander la fiche à la classe » : les apprentis de la classe voient ce TP dans « Mon espace » → « Fiche de mise en service » (ils ne voient que le titre, jamais la grille). Ils remplissent la section 1 (contrôles hors tension, continuité, isolement) et l'envoient ; elle est alors verrouillée. Les essais sous tension (section 2) et la levée de réserves (section 3) se remplissent ensuite, puis « Terminer la fiche ».
Dans la grille, le formateur voit pour la classe « n / N envoyées », l'état de chaque élève dans la liste déroulante (fiche à faire / en cours / envoyée ✔ / terminée ✔) et un bouton « Voir la fiche de l'élève » (consultation, impression, « Redonner la main à l'élève »).
Fichiers : `sources/commun/fiche-ms.js` (formulaire, partagé), `sources/fiche/` (page de l'apprenti → `applications/fiche-mise-en-service.html`), `sources/grilles/fiche.js` (côté formateur), `supabase/fiche-mise-en-service.sql` (tables `fiches_demandes` et `fiches_mise_en_service`, à lancer après `partage-classes.sql`).
