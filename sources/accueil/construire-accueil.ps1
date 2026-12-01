# Construit la page d'accueil du site (index.html à la racine du dépôt) :
# insère les polices Barlow embarquées (/*POLICES*/) et le code de « Mon espace » (/*ESPACE*/, espace.js) dans le modèle.
$d = $PSScriptRoot
$ErrorActionPreference = 'Stop'
$enc = New-Object System.Text.UTF8Encoding($false)
$html = [IO.File]::ReadAllText("$d\site-index-modele.html", $enc)
$morceaux = [ordered]@{
  '/*POLICES*/' = "$d\polices-barlow.css"
  '/*NOUVEAUTES*/' = "$d\nouveautes.js"
  '/*ESPACE*/'  = "$d\espace.js"
}
foreach ($repere in $morceaux.Keys) {
  if (-not $html.Contains($repere)) { throw "repère $repere introuvable" }
  $html = $html.Replace($repere, [IO.File]::ReadAllText($morceaux[$repere], $enc))
}
$dest = Join-Path $d '..\..\index.html'
[IO.File]::WriteAllText($dest, $html, $enc)
"OK $((Get-Item $dest).Length) octets -> index.html"
