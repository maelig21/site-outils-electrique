# Construit applications/schemas-maquettes-3d.js : la vue 3D du box de « Schémas de maquettes » (chargée à la demande par la page).
# Assemble le lecteur de .glb, l'appareillage modélisé sous Blender (blender/appareillage.glb, en base64) et le code de la vue (vue3d.js).
# three.js et OrbitControls sont dans applications/vendor/. Pour refaire le modèle :  blender -b -P blender/appareillage.py -- blender
$d = $PSScriptRoot
$ErrorActionPreference = 'Stop'
$enc = New-Object System.Text.UTF8Encoding($false)
$glb = [Convert]::ToBase64String([IO.File]::ReadAllBytes("$d\blender\appareillage.glb"))
$js = [IO.File]::ReadAllText("$d\..\maquette-logo\lecteur-glb.js", $enc) + "`n" +
  'window.APPAREILLAGE_GLB = "' + $glb + '";' + "`n" + [IO.File]::ReadAllText("$d\vue3d.js", $enc)
$dest = Join-Path $d '..\..\applications\schemas-maquettes-3d.js'
[IO.File]::WriteAllText($dest, $js, $enc)
"OK $((Get-Item $dest).Length) octets -> applications/schemas-maquettes-3d.js"
