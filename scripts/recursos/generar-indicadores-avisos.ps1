$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$project = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$assets = Join-Path $project 'assets/marcadores'
$files = Get-ChildItem -LiteralPath $assets -Filter '*.png' | Where-Object {
    $_.BaseName -match '^(access|classroom|building|lab|library|office|service|sport|food|restroom|culture|location|origin|cluster_\d+|cluster_more)(@\dx)?$'
}
foreach ($source in $files) {
    foreach ($tone in @('normal','high')) {
        $bitmap = [Drawing.Bitmap]::new($source.FullName)
        try {
            $g = [Drawing.Graphics]::FromImage($bitmap)
            try {
                $g.SmoothingMode = 'AntiAlias'
                $edge = [float]$bitmap.Width
                $d = [float]($edge * 0.35)
                $x = $edge - $d
                $color = if ($tone -eq 'high') { '#B3132B' } else { '#9A5C0A' }
                $brush = [Drawing.SolidBrush]::new([Drawing.ColorTranslator]::FromHtml($color))
                $pen = [Drawing.Pen]::new([Drawing.Color]::White, [float]($d * 0.11))
                try {
                    $g.FillEllipse([Drawing.Brushes]::White, $x, 0, $d, $d)
                    $g.FillEllipse($brush, [float]($x + .095 * $d), [float](.095 * $d), [float](.81 * $d), [float](.81 * $d))
                    $cx = [float]($x + .5 * $d)
                    if ($tone -eq 'high') {
                        $g.DrawLine($pen, $cx, [float](.25*$d), $cx, [float](.57*$d))
                    } else {
                        $g.DrawArc($pen, [float]($x+.31*$d), [float](.25*$d), [float](.38*$d), [float](.38*$d), 180, 180)
                        $g.DrawLine($pen, [float]($x+.31*$d), [float](.44*$d), [float]($x+.26*$d), [float](.60*$d))
                        $g.DrawLine($pen, [float]($x+.69*$d), [float](.44*$d), [float]($x+.74*$d), [float](.60*$d))
                        $g.DrawLine($pen, [float]($x+.26*$d), [float](.60*$d), [float]($x+.74*$d), [float](.60*$d))
                    }
                    $g.FillEllipse([Drawing.Brushes]::White, [float]($cx-.065*$d), [float](.68*$d), [float](.13*$d), [float](.13*$d))
                    $target = $source.BaseName -replace '^([^@]+)', ('$1_' + $tone)
                    $bitmap.Save((Join-Path $assets ($target + '.png')), [Drawing.Imaging.ImageFormat]::Png)
                } finally { $brush.Dispose(); $pen.Dispose() }
            } finally { $g.Dispose() }
        } finally { $bitmap.Dispose() }
    }
}
