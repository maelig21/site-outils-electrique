# Construit la maquette LOGO! (applications/maquette-logo.html) : un seul fichier HTML autonome.
# Insère dans maquette-modele.html les polices Barlow (/*POLICES*/), le lecteur de fichiers (/*LECTEUR*/),
# le moteur de simulation (/*MOTEUR*/), three.js + OrbitControls, la box type 3D (/*BOX3D*/)
# et la box du projet avec sa fiche de câblage et l'import SchemaPlic (sources/commun/).
$d = $PSScriptRoot
$ErrorActionPreference = 'Stop'
$enc = New-Object System.Text.UTF8Encoding($false)
$html = [IO.File]::ReadAllText("$d\maquette-modele.html", $enc)
$morceaux = [ordered]@{
  '/*POLICES*/'    = "$d\..\accueil\polices-barlow.css"
  '/*LECTEUR*/'    = "$d\lecteur-lsc.js"
  '/*MOTEUR*/'     = "$d\moteur.js"
  '/*THREE*/'      = "$d\vendor\three.min.js"        # three.js r128 (MIT), repris de la maquette KNX
  '/*ORBIT*/'      = "$d\vendor\OrbitControls.js"
  '/*LECTEURGLB*/' = "$d\lecteur-glb.js"
  '/*PROGRAMMESEX*/' = "$d\..\exercices\programmes.js"
  '/*EXEMPLESEX*/' = "$d\..\commun\exemples-exercices.js"
  '/*GRAPHEFBD*/'  = "$d\graphe-fbd.js"
  '/*BOX3D*/'      = "$d\box3d.js"
  '/*BOXPROJET*/'  = "$d\..\commun\box-projet.js"
  '/*LECTEURSCH*/' = "$d\..\commun\lecteur-sch.js"
  '/*PROJETUI*/'   = "$d\..\commun\projet-ui.js"
  '/*ESPACEFICHIERS*/' = "$d\..\commun\espace-fichiers.js"
  '/*PROGRAMMESLIGNE*/' = "$d\..\commun\programmes-en-ligne.js"
  '/*ENREGISTRER*/' = "$d\..\commun\enregistrer.js"
}
foreach ($repere in $morceaux.Keys) {
  if (-not $html.Contains($repere)) { throw "repère $repere introuvable" }
  $html = $html.Replace($repere, [IO.File]::ReadAllText($morceaux[$repere], $enc))
}
# module LOGO! modélisé dans Blender (blender/module-logo.glb), embarqué en base64 pour garder un seul fichier
$glb = [Convert]::ToBase64String([IO.File]::ReadAllBytes("$d\blender\module-logo.glb"))
if (-not $html.Contains('/*MODULEGLB*/')) { throw 'repère /*MODULEGLB*/ introuvable' }
$html = $html.Replace('/*MODULEGLB*/', "window.MODULE_LOGO_GLB = '$glb';")
# moteur, table et portail modélisés dans Blender (blender/atelier.glb), partagés avec la maquette Zelio
$atelier = [Convert]::ToBase64String([IO.File]::ReadAllBytes("$d\blender\atelier.glb"))
if (-not $html.Contains('/*ATELIERGLB*/')) { throw 'repère /*ATELIERGLB*/ introuvable' }
$html = $html.Replace('/*ATELIERGLB*/', "window.ATELIER_GLB = '$atelier';")
# scène « magasin » (tapis roulant, article, vantail vitré) modélisée dans Blender (maquette-logo/blender/magasin.glb)
$magasin = [Convert]::ToBase64String([IO.File]::ReadAllBytes("$d\blender\magasin.glb"))
if (-not $html.Contains('/*MAGASINGLB*/')) { throw 'repère /*MAGASINGLB*/ introuvable' }
$html = $html.Replace('/*MAGASINGLB*/', "window.MAGASIN_GLB = '$magasin';")

$dest = Join-Path $d '..\..\applications\maquette-logo.html'
[IO.File]::WriteAllText($dest, $html, $enc)
"OK $((Get-Item $dest).Length) octets -> applications/maquette-logo.html"
