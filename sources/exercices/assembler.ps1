# Construit la page « Exercices » (applications/exercices.html) : un seul fichier HTML autonome.
# Insère dans exercices-modele.html les polices Barlow (/*POLICES*/), l'accès aux fichiers et à l'API en ligne (/*ESPACEFICHIERS*/)
# et la bibliothèque d'exercices (/*DONNEES*/, donnees.js).
$d = $PSScriptRoot
$ErrorActionPreference = 'Stop'
$enc = New-Object System.Text.UTF8Encoding($false)
$html = [IO.File]::ReadAllText("$d\exercices-modele.html", $enc)
$morceaux = [ordered]@{
  '/*POLICES*/' = "$d\..\accueil\polices-barlow.css"
  '/*ESPACEFICHIERS*/' = "$d\..\commun\espace-fichiers.js"
  '/*SUIVI*/' = "$d\..\commun\suivi.js"
  '/*DONNEES*/' = "$d\donnees.js"
  '/*SCHEMAS*/' = "$d\schemas.js"
  '/*PROGRAMMES*/' = "$d\programmes.js"
}
foreach ($repere in $morceaux.Keys) {
  if (-not $html.Contains($repere)) { throw "repère $repere introuvable" }
  $html = $html.Replace($repere, [IO.File]::ReadAllText($morceaux[$repere], $enc))
}
$dest = Join-Path $d '..\..\applications\exercices.html'
[IO.File]::WriteAllText($dest, $html, $enc)
"OK $((Get-Item $dest).Length) octets -> applications/exercices.html"
