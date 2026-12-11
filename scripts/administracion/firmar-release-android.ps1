param([string]$UnsignedApk = 'C:\cia\android\app\build\outputs\apk\release\app-release-unsigned.apk')

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$config = (Get-Content -Raw -LiteralPath (Join-Path $root 'app.json') | ConvertFrom-Json).expo
$destination = Join-Path $root ('dist/UNS-CampusIA-v' + $config.version + '.apk')
$private = Join-Path $env:LOCALAPPDATA 'UNS CampusIA\firma'
$keystore = (Resolve-Path -LiteralPath (Join-Path $private 'campusia-release.p12')).Path
$credential = Join-Path $private 'campusia-release.secret'
$sdk = Join-Path $env:LOCALAPPDATA 'Android\Sdk\build-tools\37.0.0'
$env:JAVA_HOME = 'C:\Program Files\Eclipse Adoptium\jdk-17.0.17.10-hotspot'
$source = (Resolve-Path -LiteralPath $UnsignedApk).Path
if (Test-Path -LiteralPath $destination) { throw 'Ya existe un APK de esa versión. Consérvalo y verifica su firma.' }

$temporaryName = 'campusia-' + [guid]::NewGuid().ToString('N')
$aligned = Join-Path ([IO.Path]::GetTempPath()) ($temporaryName + '-aligned.apk')
$signed = Join-Path ([IO.Path]::GetTempPath()) ($temporaryName + '-signed.apk')
$secret = (Get-Content -Raw -LiteralPath $credential).Trim() | ConvertTo-SecureString
try {
    & (Join-Path $sdk 'zipalign.exe') -P 16 -f 4 $source $aligned
    if ($LASTEXITCODE -ne 0) { throw 'zipalign no pudo preparar el archivo.' }
    try {
        $env:UNS_I3_KEYSTORE_PASSWORD = [Net.NetworkCredential]::new('', $secret).Password
        & (Join-Path $sdk 'apksigner.bat') sign --ks $keystore --ks-type PKCS12 --ks-key-alias campusia-release `
            --ks-pass env:UNS_I3_KEYSTORE_PASSWORD --v4-signing-enabled false --out $signed $aligned
        if ($LASTEXITCODE -ne 0) { throw 'apksigner no pudo firmar el release.' }
    } finally {
        Remove-Item Env:UNS_I3_KEYSTORE_PASSWORD -ErrorAction SilentlyContinue
    }
    & (Join-Path $sdk 'apksigner.bat') verify --verbose --print-certs $signed
    if ($LASTEXITCODE -ne 0) { throw 'La firma del APK no pasó la verificación.' }
    & (Join-Path $sdk 'zipalign.exe') -c -P 16 4 $signed
    if ($LASTEXITCODE -ne 0) { throw 'El APK firmado perdió su alineación.' }
    Move-Item -LiteralPath $signed -Destination $destination
    Get-FileHash -Algorithm SHA256 -LiteralPath $destination
} finally {
    $secret.Dispose()
    Remove-Item -LiteralPath $aligned, $signed -ErrorAction SilentlyContinue
}
