param([Parameter(Mandatory)][string]$Apk)

$ErrorActionPreference = 'Stop'
$env:JAVA_HOME = 'C:\Program Files\Eclipse Adoptium\jdk-17.0.17.10-hotspot'
$tools = Join-Path $env:LOCALAPPDATA 'Android\Sdk\build-tools\37.0.0'
$apkPath = (Resolve-Path -LiteralPath $Apk).Path
& (Join-Path $tools 'apksigner.bat') verify --verbose --print-certs $apkPath
if ($LASTEXITCODE -ne 0) { throw 'El APK no supera la comprobación de firma.' }
& (Join-Path $tools 'zipalign.exe') -c -P 16 4 $apkPath
if ($LASTEXITCODE -ne 0) { throw 'El APK no supera la comprobación de alineación.' }
$badging = & (Join-Path $tools 'aapt.exe') dump badging $apkPath
if ($LASTEXITCODE -ne 0) { throw 'No se pudo inspeccionar el manifiesto del APK.' }
$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$config = (Get-Content -Raw -LiteralPath (Join-Path $root 'app.json') | ConvertFrom-Json).expo
$package = $badging | Where-Object { $_ -match '^package:' }
if (!$package -or !$package.Contains("name='$($config.android.package)'") -or
    !$package.Contains("versionName='$($config.version)'") -or !$package.Contains("versionCode='$($config.android.versionCode)'")) {
    throw 'El identificador o la versión del manifiesto no coincide con app.json.'
}
if ($badging -match '^application-debuggable') { throw 'El APK permite depuración.' }
if ($badging -notcontains "application-label:'$($config.name)'") { throw 'El nombre de la aplicación no coincide con app.json.' }

Add-Type -AssemblyName System.IO.Compression.FileSystem
$archive = [IO.Compression.ZipFile]::OpenRead($apkPath)
try {
    # AAPT2 acorta las rutas de res en release. Compara el contenido de los WebP.
    $packagedIcons = @{}
    foreach ($icon in ($archive.Entries | Where-Object FullName -Match '^res/.+\.webp$')) {
        $iconStream = $icon.Open()
        try { $packagedIcons[(Get-FileHash -InputStream $iconStream).Hash] = $icon.FullName }
        finally { $iconStream.Dispose() }
    }
    foreach ($name in 'ic_launcher', 'ic_launcher_foreground', 'ic_launcher_monochrome') {
        $nativeIcon = "C:/cia/android/app/src/main/res/mipmap-mdpi/$name.webp"
        $expected = (Get-FileHash -LiteralPath $nativeIcon).Hash
        if (!$packagedIcons.ContainsKey($expected)) { throw "Falta el recurso generado $name en el APK." }
        Write-Output "$name coincide con $($packagedIcons[$expected])"
    }
    $entry = $archive.GetEntry('assets/index.android.bundle')
    if (!$entry) { throw 'Falta el bundle JavaScript integrado.' }
    $buffer = [IO.MemoryStream]::new()
    $stream = $entry.Open()
    try {
        $stream.CopyTo($buffer)
        $bundle = [Text.Encoding]::UTF8.GetString($buffer.ToArray())
    } finally {
        $stream.Dispose()
        $buffer.Dispose()
    }
    if ($bundle -notmatch 'https://uns-campusia-validation\.onrender\.com' -or
        $bundle -notmatch 'caminos-campus' -or $bundle -notmatch 'entorno-osm') {
        throw 'Falta la URL de Render o la cartografía local en el bundle.'
    }
    if ($bundle -match 'postgres(?:ql)?://|sk-or-v1-[a-f0-9]{32,}|OPENROUTER_API_KEY|UNS_(?:DB|WRITE)_PASSWORD|BEGIN (?:RSA )?PRIVATE KEY') {
        throw 'Se detectó un patrón de información privada en el bundle.'
    }
    if ($archive.Entries.FullName -match '(?i)(?:^|/)(?:\.env(?:\.[^/]+)?|credentials)(?:/|$)|\.(?:p12|keystore|jks|backup)$') {
        throw 'Se detectó un nombre de recurso excluido en el APK.'
    }
} finally { $archive.Dispose() }

$badging | Where-Object { $_ -match '^(?:package|sdkVersion|targetSdkVersion|application-label|application-icon-[0-9]+|native-code):' }
Get-Item -LiteralPath $apkPath | Select-Object Name, Length
Get-FileHash -Algorithm SHA256 -LiteralPath $apkPath
