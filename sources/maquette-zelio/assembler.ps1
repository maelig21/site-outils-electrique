# Construit la maquette Zelio (applications/maquette-zelio.html) : un seul fichier HTML autonome.
# Insère dans maquette-modele.html les polices Barlow (/*POLICES*/), le lecteur de fichiers (/*LECTEUR*/)
# et le moteur de simulation (/*MOTEUR*/).
$d = $PSScriptRoot
$ErrorActionPreference = 'Stop'
$enc = New-Object System.Text.UTF8Encoding($false)
$html = [IO.File]::ReadAllText("$d\maquette-modele.html", $enc)
$morceaux = [ordered]@{
  '/*POLICES*/' = "$d\..\accueil\polices-barlow.css"
  '/*LECTEUR*/' = "$d\lecteur-zm2.js"
  '/*MOTEUR*/'  = "$d\moteur.js"
}
foreach ($repere in $morceaux.Keys) {
  if (-not $html.Contains($repere)) { throw "repère $repere introuvable" }
  $html = $html.Replace($repere, [IO.File]::ReadAllText($morceaux[$repere], $enc))
}
$dest = Join-Path $d '..\..\applications\maquette-zelio.html'
[IO.File]::WriteAllText($dest, $html, $enc)
"OK $((Get-Item $dest).Length) octets -> applications/maquette-zelio.html"
