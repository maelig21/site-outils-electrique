# Construit la page « Fiche de mise en service » (applications/fiche-mise-en-service.html) : un seul fichier HTML autonome (côté apprenti).
$d = $PSScriptRoot
$ErrorActionPreference = 'Stop'
$enc = New-Object System.Text.UTF8Encoding($false)
$html = [IO.File]::ReadAllText("$d\fiche-modele.html", $enc)
$morceaux = [ordered]@{
  '/*ESPACEFICHIERS*/' = "$d\..\commun\espace-fichiers.js"
  '/*FICHEMS*/' = "$d\..\commun\fiche-ms.js"
  '/*CODE*/' = "$d\code.js"
}
foreach ($repere in $morceaux.Keys) {
  if (-not $html.Contains($repere)) { throw "repère $repere introuvable" }
  $html = $html.Replace($repere, [IO.File]::ReadAllText($morceaux[$repere], $enc))
}
$dest = Join-Path $d '..\..\applications\fiche-mise-en-service.html'
[IO.File]::WriteAllText($dest, $html, $enc)
"OK $((Get-Item $dest).Length) octets -> applications/fiche-mise-en-service.html"
