# Construit l'éditeur de schémas d'automatisme (applications/schemas-automatisme.html) : un seul fichier HTML autonome.
# Insère dans editeur-modele.html les polices Barlow (/*POLICES*/) et le moteur d'analyse des schémas
# (/*LECTEURSCH*/, sources/commun/lecteur-sch.js : le même que pour l'import SchemaPlic des maquettes).
# Le simulateur de logique câblée (/*SIMSCH*/, sources/commun/simulateur-sch.js) fait fonctionner les schémas SchemaPlic .sch.
$d = $PSScriptRoot
$ErrorActionPreference = 'Stop'
$enc = New-Object System.Text.UTF8Encoding($false)
$html = [IO.File]::ReadAllText("$d\editeur-modele.html", $enc)
$morceaux = [ordered]@{
  '/*POLICES*/'    = "$d\..\accueil\polices-barlow.css"
  '/*LECTEURSCH*/' = "$d\..\commun\lecteur-sch.js"
  '/*SIMSCH*/'     = "$d\..\commun\simulateur-sch.js"
  '/*ENREGISTRER*/' = "$d\..\commun\enregistrer.js"
}
foreach ($repere in $morceaux.Keys) {
  if (-not $html.Contains($repere)) { throw "repère $repere introuvable" }
  $html = $html.Replace($repere, [IO.File]::ReadAllText($morceaux[$repere], $enc))
}
$dest = Join-Path $d '..\..\applications\schemas-automatisme.html'
[IO.File]::WriteAllText($dest, $html, $enc)
"OK $((Get-Item $dest).Length) octets -> applications/schemas-automatisme.html"
