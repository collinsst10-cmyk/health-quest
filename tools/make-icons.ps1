# 용원짐 아이콘 및 iOS 시작 화면 생성. Windows PowerShell과 System.Drawing을 사용한다.
# 실행: powershell -ExecutionPolicy Bypass -File tools/make-icons.ps1
# icon-512.png는 원본 이미지이므로 그대로 둔다.
Add-Type -AssemblyName System.Drawing
$out = Join-Path $PSScriptRoot '..\assets\icons'

function Draw-InstallIcon([System.Drawing.Image]$source, [int]$size, [int]$artSize, [string]$file) {
  $bmp = New-Object System.Drawing.Bitmap $size, $size
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  try {
    $g.Clear([System.Drawing.Color]::Black)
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

function Draw-Splash([System.Drawing.Image]$source, [int]$width, [int]$height) {
  $bmp = New-Object System.Drawing.Bitmap $width, $height
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $font = New-Object System.Drawing.Font 'Arial', ([float]($width * 0.05)), ([System.Drawing.FontStyle]::Bold), ([System.Drawing.GraphicsUnit]::Pixel)
  $format = New-Object System.Drawing.StringFormat
  try {
    $g.Clear([System.Drawing.Color]::Black)
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
    [int]$size = [Math]::Floor($width * 0.38)
    [int]$left = [Math]::Floor(($width - $size) / 2)
    [int]$top = [Math]::Floor($height * 0.40 - $size / 2)
    $g.DrawImage($source, $left, $top, $size, $size)
    $format.Alignment = [System.Drawing.StringAlignment]::Center
    $label = New-Object System.Drawing.RectangleF 0, ([float]($height * 0.40 + $width * 0.17)), $width, ([float]($width * 0.1))
    $g.DrawString('YONGWON GYM', $font, [System.Drawing.Brushes]::White, $label, $format)
    $file = Join-Path $out ('splash-{0}x{1}.png' -f $width, $height)
    $bmp.Save($file, [System.Drawing.Imaging.ImageFormat]::Png)
  }
  finally {
    $format.Dispose()
    $font.Dispose()
    $g.Dispose()
    $bmp.Dispose()
  }
}

$installIcon = [System.Drawing.Image]::FromFile((Join-Path $out 'icon-512.png'))
try {
  Draw-InstallIcon $installIcon 192 192 'icon-192.png'
  Draw-InstallIcon $installIcon 180 180 'apple-touch-icon.png'
  Draw-InstallIcon $installIcon 32 32 'favicon-32.png'
  Draw-InstallIcon $installIcon 192 150 'maskable-192.png'
  Draw-InstallIcon $installIcon 512 399 'maskable-512.png'
  Draw-Splash $installIcon 1206 2622
  Draw-Splash $installIcon 1179 2556
  Draw-Splash $installIcon 1320 2868
  Draw-Splash $installIcon 1290 2796
}
finally {
  $installIcon.Dispose()
}
Get-ChildItem $out | Select-Object Name, Length
