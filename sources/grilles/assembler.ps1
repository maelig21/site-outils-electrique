# Construit la page « Grilles d'évaluation » (applications/grilles.html) : un seul fichier HTML autonome, réservé aux formateurs.
$d = $PSScriptRoot
$ErrorActionPreference = 'Stop'
$enc = New-Object System.Text.UTF8Encoding($false)
$html = [IO.File]::ReadAllText("$d\grilles-modele.html", $enc)
$morceaux = [ordered]@{
  '/*POLICES*/' = "$d\..\accueil\polices-barlow.css"
  '/*ESPACEFICHIERS*/' = "$d\..\commun\espace-fichiers.js"
  '/*FICHEMS*/' = "$d\..\commun\fiche-ms.js"
  '/*FICHEDEP*/' = "$d\..\commun\fiche-dep.js"
  '/*CODE*/' = "$d\code.js"
  '/*MESURE*/' = "$d\mesure.js"
  '/*FICHE*/' = "$d\fiche.js"
}
foreach ($repere in $morceaux.Keys) {
  if (-not $html.Contains($repere)) { throw "repère $repere introuvable" }
  $html = $html.Replace($repere, [IO.File]::ReadAllText($morceaux[$repere], $enc))
}
$dest = Join-Path $d '..\..\applications\grilles.html'
[IO.File]::WriteAllText($dest, $html, $enc)
"OK $((Get-Item $dest).Length) octets -> applications/grilles.html"
