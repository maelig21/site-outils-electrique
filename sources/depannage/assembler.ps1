# Construit la page « Fiche de dépannage » (applications/fiche-depannage.html) : un seul fichier HTML autonome (côté apprenti).
# Le schéma se dessine dans le bac à sable de applications/schemas-electriques.html (ouvert avec ?bac=1 dans la fiche).
$d = $PSScriptRoot
$ErrorActionPreference = 'Stop'
$enc = New-Object System.Text.UTF8Encoding($false)
$html = [IO.File]::ReadAllText("$d\modele.html", $enc)
$morceaux = [ordered]@{
  '/*ESPACEFICHIERS*/' = "$d\..\commun\espace-fichiers.js"
  '/*FICHEMS*/' = "$d\..\commun\fiche-ms.js"
  '/*FICHEDEP*/' = "$d\..\commun\fiche-dep.js"
  '/*CODE*/' = "$d\code.js"
}
foreach ($repere in $morceaux.Keys) {
  if (-not $html.Contains($repere)) { throw "repère $repere introuvable" }
  $html = $html.Replace($repere, [IO.File]::ReadAllText($morceaux[$repere], $enc))
}
$dest = Join-Path $d '..\..\applications\fiche-depannage.html'
[IO.File]::WriteAllText($dest, $html, $enc)
"OK $((Get-Item $dest).Length) octets -> applications/fiche-depannage.html"
