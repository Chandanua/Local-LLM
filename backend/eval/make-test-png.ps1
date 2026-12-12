# Renders one sentence to a PNG for the OCR checks (p1-6-checks.mjs).
param([Parameter(Mandatory = $true)][string]$Text, [Parameter(Mandatory = $true)][string]$Path)
Add-Type -AssemblyName System.Drawing
$bitmap = New-Object System.Drawing.Bitmap 1400, 200
$graphics = [System.Drawing.Graphics]::FromImage($bitmap)
$font = New-Object System.Drawing.Font 'Arial', 40
try {
  $graphics.Clear([System.Drawing.Color]::White)
  $graphics.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAlias
  $graphics.DrawString($Text, $font, [System.Drawing.Brushes]::Black, 30, 70)
  $bitmap.Save($Path, [System.Drawing.Imaging.ImageFormat]::Png)
} finally {
  $font.Dispose(); $graphics.Dispose(); $bitmap.Dispose()
}
