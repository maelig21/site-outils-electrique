# Assemble la maquette KNX : original du collègue + points d'accroche (script6-fusion.js) + module CFA (cfa.js)
# Résultat : applications\maquette-knx.html (à la racine du dépôt)
$d = $PSScriptRoot
$ErrorActionPreference = 'Stop'
$enc = New-Object System.Text.UTF8Encoding($false)
$orig = [IO.File]::ReadAllText("$d\collegue-original.html", $enc)
$s6 = [IO.File]::ReadAllText("$d\script6-fusion.js", $enc)
$cfa = [IO.File]::ReadAllText("$d\cfa.js", $enc)
$enr = [IO.File]::ReadAllText("$d\..\commun\enregistrer.js", $enc)
$i = $s6.IndexOf("Simulateur KNX — interface, scène 3D"); if ($i -lt 0) { throw 'repère introuvable' }
$i = $s6.LastIndexOf('/* ====', $i)
$s6b = $s6.Substring(0, $i) + $enr + "`n" + $cfa + "`n" + $s6.Substring($i)
$pos = 0; for ($k = 1; $k -le 6; $k++) { $pos = $orig.IndexOf('<script>', $pos); if ($k -lt 6) { $pos = $orig.IndexOf('</script>', $pos) + 9 } }
$start = $pos + 8; $end = $orig.IndexOf('</script>', $start)
$out = $orig.Substring(0, $start) + $s6b + $orig.Substring($end)
$out = $out.Replace('<title>Simulateur KNX</title>', '<title>Simulateur KNX – version CFA</title>')
$dest = Join-Path $d '..\..\applications\maquette-knx.html'
[IO.File]::WriteAllText($dest, $out, $enc)
"OK $((Get-Item $dest).Length) octets -> applications\maquette-knx.html"
