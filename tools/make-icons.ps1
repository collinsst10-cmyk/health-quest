# YONGWON GYM 앱 아이콘(PNG) 생성 — Windows 기본 System.Drawing만 사용 (추가 설치·비용 없음)
# 실행: powershell -ExecutionPolicy Bypass -File tools/make-icons.ps1
# 설치 아이콘은 저장소의 icon-512.png를 원본으로 사용한다.
Add-Type -AssemblyName System.Drawing
$out = Join-Path $PSScriptRoot '..\assets\icons'
New-Item -ItemType Directory -Force $out | Out-Null

# 빨간 둥근 사각형 + 흰 덤벨 (x, y: 왼쪽 위, m: 한 변)
function Draw-Mark($g, [float]$x, [float]$y, [float]$m) {
  [float]$d = $m * 0.48; [float]$e = $x + $m - $d; [float]$f = $y + $m - $d
  $p = New-Object System.Drawing.Drawing2D.GraphicsPath
  $p.AddArc((New-Object System.Drawing.RectangleF $x, $y, $d, $d), [float]180, [float]90); $p.AddArc((New-Object System.Drawing.RectangleF $e, $y, $d, $d), [float]270, [float]90)
  $p.AddArc((New-Object System.Drawing.RectangleF $e, $f, $d, $d), [float]0, [float]90); $p.AddArc((New-Object System.Drawing.RectangleF $x, $f, $d, $d), [float]90, [float]90); $p.CloseFigure()
  $lg = New-Object System.Drawing.Drawing2D.LinearGradientBrush (New-Object System.Drawing.PointF $x, $y), (New-Object System.Drawing.PointF $x, ([float]($y + $m))), ([System.Drawing.Color]::FromArgb(255, 255, 59, 66)), ([System.Drawing.Color]::FromArgb(255, 196, 16, 24))
  $g.FillPath($lg, $p)
  # 흰 덤벨 (32칸 격자 기준: 9,11-21 / 23,11-21 / 6,13.5-18.5 / 26,13.5-18.5 / 9-23,16)
  $u = $m / 32
  $pen = New-Object System.Drawing.Pen ([System.Drawing.Color]::White), ($u * 2.6)
  $pen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round; $pen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
  $L = { param($a, $b, $c, $d) $g.DrawLine($pen, [float]($x + $a * $u), [float]($y + $b * $u), [float]($x + $c * $u), [float]($y + $d * $u)) }
  & $L 9 11 9 21; & $L 23 11 23 21; & $L 6 13.5 6 18.5; & $L 26 13.5 26 18.5; & $L 9 16 23 16
}

function Draw-Icon([int]$size, [double]$markRatio, [string]$file) {
  $bmp = New-Object System.Drawing.Bitmap $size, $size
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.Clear([System.Drawing.Color]::FromArgb(255, 10, 9, 9))
  # 은은한 붉은 빛(위쪽)
  $glow = New-Object System.Drawing.Drawing2D.GraphicsPath
  $glow.AddEllipse(-$size * 0.3, -$size * 0.55, $size * 1.6, $size * 1.1)
  $pg = New-Object System.Drawing.Drawing2D.PathGradientBrush $glow
  $pg.CenterColor = [System.Drawing.Color]::FromArgb(70, 229, 27, 35)
  $pg.SurroundColors = @([System.Drawing.Color]::FromArgb(0, 229, 27, 35))
  $g.FillPath($pg, $glow)
  [float]$m = $size * $markRatio; [float]$x = ($size - $m) / 2
  Draw-Mark $g $x $x $m
  $g.Dispose()
  $bmp.Save((Join-Path $out $file), [System.Drawing.Imaging.ImageFormat]::Png)
  $bmp.Dispose()
}

# iOS 시작 화면: 검정 바탕 가운데 아이콘 + 글자 (iPhone 17 Pro, 15/16, Pro Max 크기)
function Draw-Splash([int]$w, [int]$h, [string]$file) {
  $bmp = New-Object System.Drawing.Bitmap $w, $h
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
  $g.Clear([System.Drawing.Color]::FromArgb(255, 10, 9, 9))
  [float]$s = $w * 0.26; [float]$ix = ($w - $s) / 2; [float]$iy = $h * 0.40 - $s / 2
  Draw-Mark $g $ix $iy $s
  $font = New-Object System.Drawing.Font 'Arial', ([float]($w * 0.05)), ([System.Drawing.FontStyle]::Bold), ([System.Drawing.GraphicsUnit]::Pixel)
  $fmt = New-Object System.Drawing.StringFormat; $fmt.Alignment = [System.Drawing.StringAlignment]::Center
  $g.DrawString('YONGWON GYM', $font, [System.Drawing.Brushes]::White, (New-Object System.Drawing.RectangleF 0, ([float]($iy + $s + $w * 0.04)), $w, ([float]($w * 0.1))), $fmt)
  $g.Dispose()
  $bmp.Save((Join-Path $out $file), [System.Drawing.Imaging.ImageFormat]::Png); $bmp.Dispose()
}

function Draw-InstallIcon([System.Drawing.Image]$source, [int]$size, [int]$artSize, [string]$file) {
  $bmp = New-Object System.Drawing.Bitmap $size, $size
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  try {
    $g.Clear([System.Drawing.Color]::FromArgb(255, 5, 5, 5))
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    [int]$offset = [Math]::Floor(($size - $artSize) / 2)
    $g.DrawImage($source, $offset, $offset, $artSize, $artSize)
    $bmp.Save((Join-Path $out $file), [System.Drawing.Imaging.ImageFormat]::Png)
  }
  finally {
    $g.Dispose()
    $bmp.Dispose()
  }
}

$installIcon = [System.Drawing.Image]::FromFile((Join-Path $out 'icon-512.png'))
try {
  Draw-InstallIcon $installIcon 192 192 'icon-192.png'
  Draw-InstallIcon $installIcon 180 180 'apple-touch-icon.png'
  Draw-InstallIcon $installIcon 192 150 'maskable-192.png'
  Draw-InstallIcon $installIcon 512 399 'maskable-512.png'
}
finally {
  $installIcon.Dispose()
}
Draw-Icon 32 0.84 'favicon-32.png'
Draw-Splash 1206 2622 'splash-1206x2622.png'
Draw-Splash 1179 2556 'splash-1179x2556.png'
Draw-Splash 1320 2868 'splash-1320x2868.png'
Draw-Splash 1290 2796 'splash-1290x2796.png'
Get-ChildItem $out | Select-Object Name, Length
