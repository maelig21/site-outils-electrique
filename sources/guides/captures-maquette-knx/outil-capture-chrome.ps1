# Outil de capture d'écran net pour les guides : pilote un Chrome INVISIBLE (profil temporaire, rien de l'utilisateur n'est touché)
# par le protocole de débogage (CDP), et enregistre des captures en double résolution (device scale factor 2).
#
#   pwsh -File outil-capture-chrome.ps1 -Demarrer                       lance Chrome (port 9333) sur about:blank
#   pwsh -File outil-capture-chrome.ps1 -Aller http://localhost:8769/...  ouvre une page
#   pwsh -File outil-capture-chrome.ps1 -Js "document.title"            exécute du JavaScript dans la page (résultat affiché)
#   pwsh -File outil-capture-chrome.ps1 -Clic "640,300"                 clic souris aux coordonnées (pixels CSS de la page)
#   pwsh -File outil-capture-chrome.ps1 -Molette "640,300,-600"         molette (delta Y négatif = zoom avant en 3D)
#   pwsh -File outil-capture-chrome.ps1 -Capture fichier.png            capture la page
#   pwsh -File outil-capture-chrome.ps1 -Arreter                        ferme Chrome
# Les options se combinent dans cet ordre : Aller, Js, Clic, Molette, Attendre (ms), Capture.
#   (en mode -Etapes, « presser » et « relacher » maintiennent / lâchent un bouton de souris : bouton poussoir maintenu)
#   pwsh -File outil-capture-chrome.ps1 -Etapes etapes.json            exécute une liste d'étapes (JSON : aller, js, clic, molette, attendre, capture) dans une seule connexion
param([switch]$Demarrer, [switch]$Arreter, [string]$Aller, [string]$Js, [string]$Clic, [string]$Molette, [int]$Attendre = 0, [string]$Capture, [string]$Etapes,
  [int]$Largeur = 1280, [int]$Hauteur = 800, [int]$Port = 9333)
$ErrorActionPreference = 'Stop'
$profil = Join-Path ([IO.Path]::GetTempPath()) 'chrome-capture-guides'

if ($Arreter) {
  Get-CimInstance Win32_Process -Filter "Name = 'chrome.exe'" | Where-Object { $_.CommandLine -like "*chrome-capture-guides*" } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  'Chrome de capture arrêté.'; return
}
if ($Demarrer) {
  $chrome = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
  Start-Process $chrome -ArgumentList @('--headless=new', "--remote-debugging-port=$Port", "--user-data-dir=$profil", '--no-first-run', '--no-default-browser-check',
    '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', "--window-size=$Largeur,$Hauteur", 'about:blank')
  for ($i = 0; $i -lt 40; $i++) { try { Invoke-RestMethod "http://127.0.0.1:$Port/json/version" | Out-Null; 'Chrome de capture prêt.'; return } catch { Start-Sleep -Milliseconds 500 } }
  throw 'Chrome ne répond pas.'
}

$cible = (Invoke-RestMethod "http://127.0.0.1:$Port/json") | Where-Object { $_.type -eq 'page' } | Select-Object -First 1
if (-not $cible) { throw 'Aucune page : lancez d''abord -Demarrer.' }
$ws = New-Object System.Net.WebSockets.ClientWebSocket
$ws.ConnectAsync([Uri]$cible.webSocketDebuggerUrl, [Threading.CancellationToken]::None).Wait()
$script:n = 0
function Cdp([string]$methode, $parametres = @{}) {
  $script:n++
  $json = @{ id = $script:n; method = $methode; params = $parametres } | ConvertTo-Json -Depth 12 -Compress
  $octets = [Text.Encoding]::UTF8.GetBytes($json)
  $ws.SendAsync([ArraySegment[byte]]::new($octets), 'Text', $true, [Threading.CancellationToken]::None).Wait()
  while ($true) {
    $tampon = New-Object byte[] 1048576; $flux = New-Object IO.MemoryStream
    do { $r = $ws.ReceiveAsync([ArraySegment[byte]]::new($tampon), [Threading.CancellationToken]::None).Result; $flux.Write($tampon, 0, $r.Count) } until ($r.EndOfMessage)
    $rep = [Text.Encoding]::UTF8.GetString($flux.ToArray()) | ConvertFrom-Json
    if ($rep.id -eq $script:n) { if ($rep.error) { throw ("CDP : " + $rep.error.message) }; return $rep.result }
  }
}
Cdp 'Page.enable' | Out-Null
Cdp 'Emulation.setDeviceMetricsOverride' @{ width = $Largeur; height = $Hauteur; deviceScaleFactor = 2; mobile = $false } | Out-Null
function Etape($e) {
  if ($e.aller) { Cdp 'Page.navigate' @{ url = $e.aller } | Out-Null; Start-Sleep -Milliseconds 2500 }
  if ($e.js) {
    $r = Cdp 'Runtime.evaluate' @{ expression = $e.js; awaitPromise = $true; returnByValue = $true }
    if ($r.exceptionDetails) { "ERREUR JS : " + $r.exceptionDetails.exception.description } else { $r.result.value }
  }
  if ($e.clic) {
    $x, $y = $e.clic -split ','; $p = @{ x = [double]$x; y = [double]$y; button = 'left'; clickCount = 1 }
    Cdp 'Input.dispatchMouseEvent' ($p + @{ type = 'mouseMoved' }) | Out-Null
    Cdp 'Input.dispatchMouseEvent' ($p + @{ type = 'mousePressed' }) | Out-Null
    Cdp 'Input.dispatchMouseEvent' ($p + @{ type = 'mouseReleased' }) | Out-Null
  }
  if ($e.presser) {
    $x, $y = $e.presser -split ','; $p = @{ x = [double]$x; y = [double]$y; button = 'left'; clickCount = 1 }
    Cdp 'Input.dispatchMouseEvent' ($p + @{ type = 'mouseMoved' }) | Out-Null
    Cdp 'Input.dispatchMouseEvent' ($p + @{ type = 'mousePressed' }) | Out-Null
  }
  if ($e.relacher) {
    $x, $y = $e.relacher -split ','; $p = @{ x = [double]$x; y = [double]$y; button = 'left'; clickCount = 1 }
    Cdp 'Input.dispatchMouseEvent' ($p + @{ type = 'mouseReleased' }) | Out-Null
  }
  if ($e.molette) {
    $x, $y, $dy = $e.molette -split ','
    Cdp 'Input.dispatchMouseEvent' @{ type = 'mouseWheel'; x = [double]$x; y = [double]$y; deltaX = 0; deltaY = [double]$dy } | Out-Null
  }
  if ($e.attendre) { Start-Sleep -Milliseconds ([int]$e.attendre) }
  if ($e.capture) {
    $r = Cdp 'Page.captureScreenshot' @{ format = 'png' }
    [IO.File]::WriteAllBytes($e.capture, [Convert]::FromBase64String($r.data)); "Capture : $($e.capture) ($((Get-Item $e.capture).Length) octets)"
  }
}
if ($Etapes) { foreach ($e in (Get-Content -Raw -Encoding UTF8 $Etapes | ConvertFrom-Json)) { Etape $e } }
else { Etape ([pscustomobject]@{ aller = $Aller; js = $Js; clic = $Clic; molette = $Molette; attendre = $Attendre; capture = $Capture }) }
$ws.Dispose()
