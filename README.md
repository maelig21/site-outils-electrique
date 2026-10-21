# Outils électricité

Site regroupant quatre applications pédagogiques pour l'électricité du bâtiment (nom et logo à définir) :

| Application | Fichier | Rôle |
|---|---|---|
| Maquette KNX virtuelle | `applications/maquette-knx.html` | Simulateur 3D, import de projet ETS (.knxproj), programmation réaliste |
| Maquette LOGO! virtuelle | `applications/maquette-logo.html` | Import de programme LOGO! Soft Comfort (.lsc, .lld, .lnp), test sur module virtuel |
| Schémas de maquettes | `applications/schemas-maquettes.html` | Implantation, cotes, nomenclature, impression A4 |
| Schémas électriques | `applications/schemas-electriques.html` | Prises, interrupteurs, voyants, va-et-vient… |

Ouvrir `index.html` dans Chrome, Edge ou Firefox : rien à installer.
Chaque application est un fichier HTML autonome (fonctionne aussi hors ligne).

## Organisation du dépôt

```
index.html            page d'accueil + menu (GÉNÉRÉE, voir sources/accueil)
applications/         les quatre applications
documents/            guides PDF à télécharger
sources/
  maquette-knx/       sources de la maquette KNX (GÉNÈRE applications/maquette-knx.html)
  maquette-logo/      sources de la maquette LOGO! (GÉNÈRE applications/maquette-logo.html)
  accueil/            modèle de la page d'accueil + polices (GÉNÈRE index.html)
  guides/             contenu des guides + script Word de construction
```

## Modifier une application

**Schémas de maquettes / schémas électriques** : modifier directement le fichier dans `applications/`.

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
- `moteur.js` : exécution du programme cycle par cycle (portes, temporisations, bascules, compteurs, messages).

```powershell
pwsh -File sources/maquette-logo/assembler.ps1
```

Un bloc LOGO! inconnu du lecteur est signalé à l'ouverture et sa sortie reste à 0 : pour l'ajouter,
compléter la table `TYPES` de `lecteur-lsc.js` et le `switch` de `moteur.js`.

**Page d'accueil** : modifier `sources/accueil/site-index-modele.html`, puis :

```powershell
pwsh -File sources/accueil/construire-accueil.ps1
```

**Guides** : modifier `sources/guides/guide-*.txt`, puis lancer `construire-guide.ps1` (nécessite Microsoft Word).
Les PDF du site (`documents/`) sont en **version neutre** (couleurs du site, sans nom d'établissement) :

```powershell
pwsh -File sources/guides/construire-guide.ps1 -Neutre -Contenu sources/guides/guide-ets5.txt -SortieDocx ets5.docx -SortiePdf "documents/Guide ETS5 - Programmer une installation KNX en autonomie.pdf"
pwsh -File sources/guides/construire-guide.ps1 -Neutre -Contenu sources/guides/guide-maquette.txt -SortieDocx maquette.docx -SortiePdf "documents/Guide - Utiliser la maquette KNX virtuelle.pdf"
```

Sans `-Neutre`, le guide est construit sur le gabarit Word d'un établissement (paramètre `-Gabarit`),
avec son en-tête (diplôme, compétences, formateur). En mode neutre, les mentions propres à un
établissement sont remplacées automatiquement, et la construction s'arrête s'il en reste.

## Sauvegardes des utilisateurs

Le travail de chaque utilisateur est enregistré dans son navigateur, sur son poste.
Pour le conserver ou le transmettre : boutons « Enregistrer » / « Exporter » / « Fichier » de chaque application.
