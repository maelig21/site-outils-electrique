# Construit la page d'accueil du site (index.html à la racine du dépôt)
# en insérant les polices Barlow embarquées à la place du repère /*POLICES*/ du modèle.
$d = $PSScriptRoot
$ErrorActionPreference = 'Stop'
$enc = New-Object System.Text.UTF8Encoding($false)
$modele = [IO.File]::ReadAllText("$d\site-index-modele.html", $enc)
$polices = [IO.File]::ReadAllText("$d\polices-barlow.css", $enc)
if (-not $modele.Contains('/*POLICES*/')) { throw 'repère /*POLICES*/ introuvable' }
$dest = Join-Path $d '..\..\index.html'
[IO.File]::WriteAllText($dest, $modele.Replace('/*POLICES*/', $polices), $enc)
"OK $((Get-Item $dest).Length) octets -> index.html"
