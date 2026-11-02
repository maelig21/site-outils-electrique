# Construit l'application « Étiquettes de tableau » (applications/etiquettes-tableau.html) : un seul fichier HTML autonome.
# Insère dans etiquettes-modele.html les polices Barlow (/*POLICES*/) et l'accès aux fichiers en ligne (/*ESPACEFICHIERS*/, sources/commun/espace-fichiers.js).
$d = $PSScriptRoot
$ErrorActionPreference = 'Stop'
$enc = New-Object System.Text.UTF8Encoding($false)
$html = [IO.File]::ReadAllText("$d\etiquettes-modele.html", $enc)
$morceaux = [ordered]@{
  '/*POLICES*/' = "$d\..\accueil\polices-barlow.css"
  '/*ESPACEFICHIERS*/' = "$d\..\commun\espace-fichiers.js"
  '/*ENREGISTRER*/' = "$d\..\commun\enregistrer.js"
}
foreach ($repere in $morceaux.Keys) {
  if (-not $html.Contains($repere)) { throw "repère $repere introuvable" }
  $html = $html.Replace($repere, [IO.File]::ReadAllText($morceaux[$repere], $enc))
}
$dest = Join-Path $d '..\..\applications\etiquettes-tableau.html'
[IO.File]::WriteAllText($dest, $html, $enc)
"OK $((Get-Item $dest).Length) octets -> applications/etiquettes-tableau.html"
