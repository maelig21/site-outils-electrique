# Construit l'application des schémas électriques (applications/schemas-electriques.html) : un seul fichier HTML autonome.
# Insère dans modele.html le simulateur de logique câblée (/*SIMSCH*/, sources/commun/simulateur-sch.js),
# qui fait fonctionner les montages de commande de moteurs (schémas SchemaPlic .sch du dossier applications/schemas-moteurs/).
$d = $PSScriptRoot
$ErrorActionPreference = 'Stop'
$enc = New-Object System.Text.UTF8Encoding($false)
$html = [IO.File]::ReadAllText("$d\modele.html", $enc)
$morceaux = [ordered]@{
  '/*SIMSCH*/' = "$d\..\commun\simulateur-sch.js"
}
foreach ($repere in $morceaux.Keys) {
  if (-not $html.Contains($repere)) { throw "repère $repere introuvable" }
  $html = $html.Replace($repere, [IO.File]::ReadAllText($morceaux[$repere], $enc))
}
$dest = Join-Path $d '..\..\applications\schemas-electriques.html'
[IO.File]::WriteAllText($dest, $html, $enc)
"OK $((Get-Item $dest).Length) octets -> applications/schemas-electriques.html"
