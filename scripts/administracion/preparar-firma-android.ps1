$ErrorActionPreference = 'Stop'
$keytool = 'C:\Program Files\Eclipse Adoptium\jdk-17.0.17.10-hotspot\bin\keytool.exe'
$directory = Join-Path $env:LOCALAPPDATA 'UNS CampusIA\firma'
$keystore = Join-Path $directory 'campusia-release.p12'
$credential = Join-Path $directory 'campusia-release.secret'
$backup = Join-Path $directory 'campusia-release-respaldo.p12'
if (!(Test-Path -LiteralPath $keytool)) { throw 'No se encontró keytool de Java 17.' }
if ((Test-Path -LiteralPath $keystore) -or (Test-Path -LiteralPath $credential) -or (Test-Path -LiteralPath $backup)) {
    throw 'Ya existe material de firma. Conserva ambos archivos y reutiliza la clave existente.'
}

$password = Read-Host 'Contraseña de firma nueva (al menos 16 caracteres ASCII imprimibles)' -AsSecureString
try {
    $confirmation = Read-Host 'Repite la contraseña de firma' -AsSecureString
    try {
        $plain = [Net.NetworkCredential]::new('', $password).Password
        if ($plain -cnotmatch '^[!-~]{16,}$' -or [Net.NetworkCredential]::new('', $confirmation).Password -cne $plain) {
            throw 'Las entradas no coinciden o el formato no es válido.'
        }
        New-Item -ItemType Directory -Path $directory -Force | Out-Null
        $env:UNS_I3_KEYSTORE_PASSWORD = $plain
        $password | ConvertFrom-SecureString | Set-Content -LiteralPath $credential -Encoding Ascii -NoNewline
        & $keytool -genkeypair -storetype PKCS12 -keystore $keystore -alias campusia-release `
            -keyalg RSA -keysize 3072 -sigalg SHA256withRSA -validity 10000 `
            -dname 'CN=UNS CampusIA' -storepass:env UNS_I3_KEYSTORE_PASSWORD
        if ($LASTEXITCODE -ne 0) { throw 'No se confirmó la creación de la keystore. Conserva el material para diagnosticar.' }
        [IO.File]::Copy($keystore, $backup)
        Write-Output 'Keystore privada, respaldo cifrado y contraseña DPAPI preparados en el perfil de Windows.'
    } finally {
        Remove-Item Env:UNS_I3_KEYSTORE_PASSWORD -ErrorAction SilentlyContinue
        $plain = $null
        $confirmation.Dispose()
    }
} finally { $password.Dispose() }
