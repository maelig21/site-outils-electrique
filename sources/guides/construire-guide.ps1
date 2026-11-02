# Construit un guide Word à partir d'un fichier de contenu balisé.
#  - par défaut : sur le gabarit A4 portrait du CFA (en-tête obligatoire, charte CFA) ;
#  - avec -Neutre : document vierge aux couleurs du site MEV, sans charte ni nom d'établissement.
# Le gabarit d'origine n'est jamais modifié : on travaille sur une copie.
param([string]$Contenu, [string]$SortieDocx, [string]$SortiePdf, [switch]$Neutre,
  [string]$Gabarit = 'C:\Users\maelig.oger\OneDrive - Batiment CFA Bretagne\Documents\Cours\_ressources_cfa\Gabarit A4 portrait.docx')

$ErrorActionPreference = 'Stop'   # toute commande Word refusée arrête la construction (pas d'erreur silencieuse)
# On construit hors de OneDrive (la synchronisation peut bloquer Word), puis on copie le résultat.
$travail = Join-Path ([IO.Path]::GetTempPath()) ('guide-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $travail | Out-Null
$docxTravail = Join-Path $travail 'guide.docx'; $pdfTravail = Join-Path $travail 'guide.pdf'

# Prépare une capture d'écran pour le guide : retire la barre des tâches Windows (en bas), réduit à 1400 px de large, enregistre en JPEG.
Add-Type -AssemblyName System.Drawing
function Convert-Capture([string]$source, [string]$destination, [bool]$retirerBarre) {
  $img = [System.Drawing.Image]::FromFile($source)
  try {
    $h = $(if ($retirerBarre) { [int]($img.Height * 0.947) } else { $img.Height })   # barre des tâches Windows : seulement sur les captures du poste (ETS5)
    $k = [Math]::Min(1.0, 1400.0 / $img.Width)
    $bmp = New-Object System.Drawing.Bitmap([int]($img.Width * $k), [int]($h * $k))
    $g = [System.Drawing.Graphics]::FromImage($bmp); $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.DrawImage($img, (New-Object System.Drawing.Rectangle(0, 0, $bmp.Width, $bmp.Height)), 0, 0, $img.Width, $h, [System.Drawing.GraphicsUnit]::Pixel)
    $g.Dispose()
    $codec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }
    $params = New-Object System.Drawing.Imaging.EncoderParameters(1)
    $params.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter([System.Drawing.Imaging.Encoder]::Quality, [long]88)
    $bmp.Save($destination, $codec, $params); $bmp.Dispose()
  } finally { $img.Dispose() }
}
if (-not $Neutre) { Copy-Item -LiteralPath $Gabarit -Destination $docxTravail -Force }

# Couleurs (format BGR de Word). Les noms désignent un rôle : BLEU = couleur principale, JAUNE = soulignement / attention.
if ($Neutre) {
  # palette du site : anthracite #1F2529, vert #23704A, ambre #E8A317, bleu #2F7DE1
  $BLEU = 2696479; $TITRE2 = 4878371; $JAUNE = 1549288; $JAUNE_CLAIR = 14480381; $BLEU_CLAIR = 16510691; $INFO = 14777647
  $VERT = 4878371; $VERT_CLAIR = 15332066; $GRIS_FONCE = 7104091; $GRIS_CLAIR = 14999254; $BLANC = 16777215; $AUTO = -16777216
  $POLICE_T1 = 'Arial'; $POLICE_T2 = 'Arial'; $GRAS_T1 = $true
} else {
  $BLEU = 6698240; $TITRE2 = 6698240; $JAUNE = 514047; $JAUNE_CLAIR = 13433087; $BLEU_CLAIR = 16511982; $INFO = 14175773
  $VERT = 4099614; $VERT_CLAIR = 15398631; $GRIS_FONCE = 5723991; $GRIS_CLAIR = 14671581; $BLANC = 16777215; $AUTO = -16777216
  $POLICE_T1 = 'Gobold'; $POLICE_T2 = 'Montserrat'; $GRAS_T1 = $false
}

$lignes = [IO.File]::ReadAllLines($Contenu, [Text.Encoding]::UTF8)
if ($Neutre) {
  # textes propres à un établissement remplacés par des formulations génériques
  $lignes = $lignes | ForEach-Object { $_ -replace 'la box du CFA', 'la maquette de formation' -replace "Au CFA c'est", "En formation, c'est souvent" }
  if ($lignes -match 'CFA') { throw "Il reste « CFA » dans le contenu : $($lignes -match 'CFA' | Select-Object -First 1)" }
}
$meta = @{}; $objectifs = @(); $corps = @()
foreach ($l in $lignes) {
  if ($l -match '^@objectif (.*)$') { $objectifs += $Matches[1] }
  elseif ($l -match '^@(\w+) (.*)$') { $meta[$Matches[1]] = $Matches[2] }
  else { $corps += $l }
}

$w = New-Object -ComObject Word.Application
$w.Visible = $false; $w.ScreenUpdating = $false; $w.DisplayAlerts = 0
if ($Neutre) {
  $d = $w.Documents.Add()
  $d.PageSetup.PaperSize = 7   # A4
  foreach ($m in 'TopMargin', 'BottomMargin', 'LeftMargin', 'RightMargin') { $d.PageSetup.$m = 56.7 }   # 2 cm
  $n = $d.Styles.Item(-1); $n.Font.Name = 'Arial'; $n.Font.Size = 11; $n.ParagraphFormat.SpaceAfter = 0; $n.LanguageID = 1036
} else { $d = $w.Documents.Open($docxTravail) }
$ok = $false
try {
  # ---------- Styles du guide ----------
  function Set-GuideStyle([string]$nom, [string]$police, [double]$taille, [bool]$gras, [int]$couleur, [int]$niveau, [double]$avant, [double]$apres) {
    $s = $null; try { $s = $d.Styles.Item($nom) } catch { $s = $d.Styles.Add($nom, 1) }
    $s.BaseStyle = ''
    $s.Font.Name = $police; $s.Font.Size = $taille; $s.Font.Bold = [int]$gras; $s.Font.Italic = 0; $s.Font.Color = $couleur
    $s.ParagraphFormat.SpaceBefore = $avant; $s.ParagraphFormat.SpaceAfter = $apres
    $s.ParagraphFormat.LineSpacingRule = 5; $s.ParagraphFormat.LineSpacing = 13.8
    $s.ParagraphFormat.OutlineLevel = $niveau
    if ($niveau -lt 10) { $s.ParagraphFormat.KeepWithNext = -1 }
    $s.NoProofing = 0; $s.LanguageID = 1036
    return $s
  }
  $null = Set-GuideStyle 'Guide Titre 1' $POLICE_T1 20 $GRAS_T1 $BLEU 1 6 12
  $s2 = Set-GuideStyle 'Guide Titre 2' $POLICE_T2 13 $true $TITRE2 2 14 6
  $b = $s2.ParagraphFormat.Borders.Item(-3); $b.LineStyle = 1; $b.LineWidth = 12; $b.Color = $JAUNE
  $null = Set-GuideStyle 'Guide Titre 3' $POLICE_T2 11.5 $true $GRIS_FONCE 3 10 4
  $null = Set-GuideStyle 'Guide Texte' 'Arial' 11 $false 0 10 0 6
  $null = Set-GuideStyle 'Guide Sommaire' $POLICE_T1 20 $GRAS_T1 $BLEU 10 6 12
  $listePuces = $w.ListGalleries.Item(1).ListTemplates.Item(1)
  $listeNum = $w.ListGalleries.Item(2).ListTemplates.Item(1)

  # ---------- En-tête du gabarit ----------
  if (-not $Neutre) {
    function Add-AfterLabel([int]$i, [string]$texte) {
      $r = $d.Paragraphs.Item($i).Range; $null = $r.MoveEnd(1, -1); $r.Collapse(0)
      $r.InsertAfter(' ' + $texte); $r.Font.Name = 'Arial'; $r.Font.Size = 12; $r.Font.Bold = 0; $r.Font.Color = $BLEU
    }
    $r = $d.Paragraphs.Item(3).Range; $null = $r.MoveEnd(1, -1); $r.Text = $meta['titre']
    Add-AfterLabel 1 $meta['date']
    Add-AfterLabel 5 $meta['diplome']
    Add-AfterLabel 6 $meta['matiere']
    Add-AfterLabel 7 $meta['annee']
    Add-AfterLabel 8 $meta['competences']
    # les lignes d'en-tête du gabarit ne doivent pas apparaître dans le sommaire
    $d.Paragraphs.Item(1).OutlineLevel = 10; $d.Paragraphs.Item(3).OutlineLevel = 10
    # on efface les paragraphes vides du gabarit après « Objectifs : »
    $fin9 = $d.Paragraphs.Item(9).Range.End
    $d.Range($fin9, $d.Content.End).Delete() | Out-Null
  }

  $sel = $w.Selection
  $sel.EndKey(6) | Out-Null

  function Reset-Para([string]$style) {
    $sel.Style = $d.Styles.Item($style)
    $sel.Range.ListFormat.RemoveNumbers()
    $sel.ParagraphFormat.Shading.BackgroundPatternColor = $AUTO
    $sel.ParagraphFormat.Borders.Enable = 0
    $sel.ParagraphFormat.LeftIndent = 0; $sel.ParagraphFormat.FirstLineIndent = 0
    $sel.Font.Bold = 0
  }
  function Write-Rich([string]$texte) {
    $morceaux = $texte -split '\*\*'
    for ($k = 0; $k -lt $morceaux.Count; $k++) {
      if ($morceaux[$k] -ne '') { $sel.Font.Bold = [int]($k % 2 -eq 1); $sel.TypeText($morceaux[$k]) }
    }
    $sel.Font.Bold = 0
  }
  function Write-Line([string]$style, [string]$texte) { Reset-Para $style; Write-Rich $texte; $sel.TypeParagraph() }

  if ($Neutre) {
    # Page de garde neutre : bandeau, titre, objectifs, version (ni diplôme, ni compétences, ni nom de formateur)
    Reset-Para 'Normal'; $sel.ParagraphFormat.SpaceBefore = 120; $sel.ParagraphFormat.SpaceAfter = 6
    $sel.Font.Size = 11; $sel.Font.Bold = 1; $sel.Font.Color = $VERT; $sel.TypeText('MEV  ·  GUIDE'); $sel.TypeParagraph()
    Reset-Para 'Normal'; $sel.ParagraphFormat.SpaceAfter = 18
    $bt = $sel.ParagraphFormat.Borders.Item(-3); $bt.LineStyle = 1; $bt.LineWidth = 36; $bt.Color = $JAUNE
    $sel.Font.Size = 26; $sel.Font.Bold = 1; $sel.Font.Color = $BLEU
    $sel.TypeText(($meta['titre'] -replace '^GUIDE\s*([–-]\s*)?', '')); $sel.TypeParagraph()
    Reset-Para 'Normal'; $sel.ParagraphFormat.SpaceBefore = 24; $sel.ParagraphFormat.SpaceAfter = 8
    $sel.Font.Size = 13; $sel.Font.Bold = 1; $sel.Font.Color = $TITRE2; $sel.TypeText('Ce que tu vas apprendre'); $sel.TypeParagraph()
    foreach ($o in $objectifs) {
      Reset-Para 'Guide Texte'; $sel.Font.Size = 12
      $sel.Range.ListFormat.ApplyListTemplate($listePuces, $false)
      $sel.TypeText($o); $sel.TypeParagraph()
    }
    Reset-Para 'Normal'; $sel.ParagraphFormat.SpaceBefore = 30
    $sel.Font.Size = 10; $sel.Font.Color = $GRIS_FONCE; $sel.TypeText("Version $($meta['version']) – mise à jour le $($meta['date'])"); $sel.TypeParagraph()
  } else {
    # Objectifs (puces) puis les 3 champs obligatoires de fin d'en-tête
    $sel.TypeParagraph()
    $premier = $true
    foreach ($o in $objectifs) {
      Reset-Para 'Guide Texte'; $sel.Font.Size = 12
      if ($premier) { $sel.ParagraphFormat.SpaceBefore = 14; $premier = $false }
      $sel.Range.ListFormat.ApplyListTemplate($listePuces, $false)
      $sel.TypeText($o); $sel.TypeParagraph()
    }
    foreach ($champ in @(@('Nom du formateur :', $meta['formateur']), @('Date de mise à jour :', $meta['date']), @('Numéro de la version :', $meta['version']))) {
      Reset-Para 'Normal'; $sel.ParagraphFormat.SpaceBefore = 6
      $sel.Font.Name = 'Montserrat SemiBold'; $sel.Font.Size = 14; $sel.Font.Color = 0; $sel.TypeText($champ[0])
      $sel.Font.Name = 'Arial'; $sel.Font.Size = 12; $sel.Font.Color = $BLEU; $sel.TypeText(' ' + $champ[1])
      $sel.TypeParagraph()
    }
  }

  # Sommaire
  Reset-Para 'Normal'; $sel.InsertBreak(7)
  Reset-Para 'Guide Sommaire'; $sel.TypeText('SOMMAIRE'); $sel.TypeParagraph()
  Reset-Para 'Guide Texte'
  $sep = $w.International(17)   # séparateur de liste régional (« ; » en français)
  $null = $d.TablesOfContents.Add($sel.Range, $false, 1, 2, $false, '', $true, $true, "Guide Titre 1${sep}1${sep}Guide Titre 2${sep}2", $true, $true, $false)
  $sel.EndKey(6) | Out-Null
  Reset-Para 'Normal'; $sel.InsertBreak(7)

  # ---------- Corps ----------
  $i = 0; $dansListeNum = $false
  while ($i -lt $corps.Count) {
    $l = $corps[$i]
    if ($l -notmatch '^\d+\. ') { $dansListeNum = $false }
    if ($l.Trim() -eq '') { $i++; continue }
    if ($l -eq '---') { Reset-Para 'Normal'; $sel.InsertBreak(7); $i++; continue }
    if ($l -match '^# (.*)$') { Write-Line 'Guide Titre 1' $Matches[1]; $i++; continue }
    if ($l -match '^## (.*)$') { Write-Line 'Guide Titre 2' $Matches[1]; $i++; continue }
    if ($l -match '^### (.*)$') { Write-Line 'Guide Titre 3' $Matches[1]; $i++; continue }
    if ($l -match '^- (.*)$') {
      Reset-Para 'Guide Texte'; $sel.ParagraphFormat.SpaceAfter = 3
      $sel.Range.ListFormat.ApplyListTemplate($listePuces, $false); Write-Rich $Matches[1]; $sel.TypeParagraph(); $i++; continue
    }
    if ($l -match '^\d+\. (.*)$') {
      Reset-Para 'Guide Texte'; $sel.ParagraphFormat.SpaceAfter = 4
      $sel.Range.ListFormat.ApplyListTemplate($listeNum, [bool]$dansListeNum)
      $dansListeNum = $true; Write-Rich $Matches[1]; $sel.TypeParagraph(); $i++; continue
    }
    if ($l -match '^(!!|ii|✅) ?(.*)$') {
      $type = $Matches[1]; $txt = $Matches[2]; if ($type -eq '✅') { $txt = '✅ ' + $txt }
      $fond = @{ '!!' = $JAUNE_CLAIR; 'ii' = $BLEU_CLAIR; '✅' = $VERT_CLAIR }[$type]
      $bord = @{ '!!' = $JAUNE; 'ii' = $INFO; '✅' = $VERT }[$type]
      Reset-Para 'Guide Texte'
      $sel.ParagraphFormat.Shading.BackgroundPatternColor = $fond
      $bl = $sel.ParagraphFormat.Borders.Item(-2); $bl.LineStyle = 1; $bl.LineWidth = 36; $bl.Color = $bord
      $sel.ParagraphFormat.LeftIndent = 6; $sel.ParagraphFormat.SpaceBefore = 6; $sel.ParagraphFormat.SpaceAfter = 8
      Write-Rich $txt; $sel.TypeParagraph(); $i++; continue
    }
    if ($l -match '^☐ (.*)$') {
      Reset-Para 'Guide Texte'; $sel.ParagraphFormat.LeftIndent = 8
      $sel.Font.Color = $BLEU; $sel.TypeText('☐  '); $sel.Font.Color = 0; Write-Rich $Matches[1]; $sel.TypeParagraph(); $i++; continue
    }
    if ($l -match '^\[image\] ([^|]+?)\s*(\|\s*(.*))?$') {
      # Capture d'écran : « [image] dossier/fichier.png | légende » (chemin relatif au fichier de contenu)
      $src = Join-Path (Split-Path -Parent (Resolve-Path -LiteralPath $Contenu)) $Matches[1].Trim()
      $legende = $Matches[3]
      if (-not (Test-Path -LiteralPath $src)) { throw "Image introuvable : $src" }
      $jpg = Join-Path $travail ([IO.Path]::GetFileNameWithoutExtension($src) + '.jpg')
      Convert-Capture $src $jpg ($src -match "captures-ets5")
      Reset-Para 'Guide Texte'; $sel.ParagraphFormat.Alignment = 1; $sel.ParagraphFormat.SpaceBefore = 6; $sel.ParagraphFormat.SpaceAfter = 2; $sel.ParagraphFormat.KeepWithNext = -1
      $pic = $sel.InlineShapes.AddPicture($jpg, $false, $true)
      $pic.LockAspectRatio = -1; if ($pic.Width -gt 440) { $pic.Width = 440 }
      $sel.TypeParagraph()
      Reset-Para 'Guide Texte'; $sel.ParagraphFormat.Alignment = 1; $sel.ParagraphFormat.KeepWithNext = 0; $sel.ParagraphFormat.SpaceAfter = 8
      $sel.Font.Size = 9; $sel.Font.Italic = 1; $sel.Font.Color = $GRIS_FONCE
      if ($legende) { $sel.TypeText($legende) }
      $sel.TypeParagraph()
      $sel.ParagraphFormat.Alignment = 0; $sel.ParagraphFormat.KeepWithNext = 0
      $sel.Font.Size = 11; $sel.Font.Italic = 0; $sel.Font.Color = 0
      $i++; continue
    }
    if ($l -match '^\|') {
      $rows = @(); while ($i -lt $corps.Count -and $corps[$i] -match '^\|') { $c = $corps[$i].Trim().Trim('|') -split '\s\|\s|\|'; $rows += , @($c | ForEach-Object { $_.Trim() }); $i++ }
      $nc = ($rows | ForEach-Object { $_.Count } | Measure-Object -Maximum).Maximum
      Reset-Para 'Guide Texte'
      $t = $d.Tables.Add($sel.Range, $rows.Count, $nc)
      $t.Borders.Enable = 1; $t.Borders.OutsideColor = $GRIS_FONCE; $t.Borders.InsideColor = $GRIS_CLAIR
      $t.Range.Font.Name = 'Arial'; $t.Range.Font.Size = 10; $t.Range.ParagraphFormat.SpaceAfter = 2; $t.Range.ParagraphFormat.SpaceBefore = 2
      $t.TopPadding = 2; $t.BottomPadding = 2
      for ($ri = 0; $ri -lt $rows.Count; $ri++) {
        for ($ci = 0; $ci -lt $nc; $ci++) {
          $txt = $(if ($ci -lt $rows[$ri].Count) { $rows[$ri][$ci] } else { '' })
          $cell = $t.Cell($ri + 1, $ci + 1)
          $cell.Range.Text = ($txt -replace '\*\*', '')
          if ($ri -eq 0) { $cell.Shading.BackgroundPatternColor = $BLEU; $cell.Range.Font.Color = $BLANC; $cell.Range.Font.Bold = 1 }
          elseif ($txt -match '^☐$') { $cell.Range.ParagraphFormat.Alignment = 1; $cell.Range.Font.Size = 12 }
          elseif ($ri % 2 -eq 0) { $cell.Shading.BackgroundPatternColor = 16316664 }
        }
      }
      $t.Rows.Item(1).HeadingFormat = -1
      $t.AutoFitBehavior(1); $t.PreferredWidthType = 2; $t.PreferredWidth = 100
      $sel.EndKey(6) | Out-Null
      # petit espace après le tableau
      Reset-Para 'Guide Texte'; $sel.ParagraphFormat.SpaceAfter = 0; $sel.Font.Size = 4; $sel.TypeParagraph()
      continue
    }
    Write-Line 'Guide Texte' $l; $i++
  }
  # dernier paragraphe vide
  $last = $d.Paragraphs.Last.Range; if ($last.Text.Trim() -eq '') { $last.Delete() | Out-Null }

  # Numéro de page en pied de page (si absent)
  $pied = $d.Sections.Item(1).Footers.Item(1)
  if ($Neutre) {
    $pied.Range.Text = 'MEV  ·  ' + ($meta['titre'] -replace '^GUIDE\s*([–-]\s*)?', '').ToLower() -replace 'knx', 'KNX' -replace 'ets5', 'ETS5'
    $pied.Range.Font.Name = 'Arial'; $pied.Range.Font.Size = 8; $pied.Range.Font.Color = $GRIS_FONCE
  }
  if ($pied.PageNumbers.Count -eq 0 -and $pied.Range.Fields.Count -eq 0) { $null = $pied.PageNumbers.Add(2, $true) }

  # sommaire limité aux titres du guide (pas les lignes d'en-tête du gabarit)
  foreach ($f in $d.Fields) { if ($f.Type -eq 13) { $f.Code.Text = " TOC \h \z \t `"Guide Titre 1${sep}1${sep}Guide Titre 2${sep}2`" "; $f.Update() | Out-Null } }
  $d.TablesOfContents.Item(1).Update()
  $tocTxt = $d.TablesOfContents.Item(1).Range.Text
  if ($tocTxt -match 'Mise à jour') { throw 'Le sommaire contient encore les lignes du gabarit' }
  if ($Neutre) {
    if ($d.Content.Text -match 'CFA|Bretagne|formateur :') { throw 'Le document neutre contient encore une mention d''établissement' }
    $d.SaveAs2($docxTravail, 16)
  } else {
    # contrôle de l'en-tête avant d'enregistrer
    $verif = @(1, 3, 5, 6, 7, 8) | ForEach-Object { $d.Paragraphs.Item($_).Range.Text }
    $double = $verif | Where-Object { $deb = $_.Substring(0, [Math]::Min(12, $_.Length)); ([regex]::Matches($_, [regex]::Escape($deb))).Count -gt 1 }
    $vide = $verif | Where-Object { $_.Trim() -match ':$' }
    if ($verif[1] -notmatch [regex]::Escape($meta['titre'].Substring(0, 10)) -or $double -or $vide) { throw "En-tête incorrect : $($verif -join ' | ')" }
    $d.Save()
  }
  $d.ExportAsFixedFormat($pdfTravail, 17)
  $pages = $d.ComputeStatistics(2)
  $ok = $true
} catch { "ERREUR : $($_.Exception.Message) (ligne $($_.InvocationInfo.ScriptLineNumber), contenu n°$i : $($corps[$i]))" }
finally { $d.Close(0); $w.Quit() }
if ($ok) {
  Copy-Item -LiteralPath $docxTravail -Destination $SortieDocx -Force
  Copy-Item -LiteralPath $pdfTravail -Destination $SortiePdf -Force
  Remove-Item -LiteralPath $travail -Recurse -Force
  "OK : $pages pages"
}
