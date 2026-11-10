# Construit l'application « Alarmes incendie et intrusion » (applications/alarmes.html) : un seul fichier HTML autonome.
# Insère dans alarmes-modele.html les polices Barlow (/*POLICES*/).
$d = $PSScriptRoot
$ErrorActionPreference = 'Stop'
$enc = New-Object System.Text.UTF8Encoding($false)
$html = [IO.File]::ReadAllText("$d\alarmes-modele.html", $enc)
$morceaux = [ordered]@{
  '/*POLICES*/' = "$d\..\accueil\polices-barlow.css"
  '/*ESPACEFICHIERS*/' = "$d\..\commun\espace-fichiers.js"
  '/*SUIVI*/' = "$d\..\commun\suivi.js"
  '/*CONTENU*/' = "$d\contenu.js"
  '/*CODE*/' = "$d\code.js"
}
foreach ($repere in $morceaux.Keys) {
  if (-not $html.Contains($repere)) { throw "repère $repere introuvable" }
  $html = $html.Replace($repere, [IO.File]::ReadAllText($morceaux[$repere], $enc))
}
$dest = Join-Path $d '..\..\applications\alarmes.html'
[IO.File]::WriteAllText($dest, $html, $enc)
"OK $((Get-Item $dest).Length) octets -> applications/alarmes.html"
