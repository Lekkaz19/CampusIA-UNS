param([switch]$SoloVerificar)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
Push-Location $root
try {
    if ($SoloVerificar) {
        & .\.venv\Scripts\python.exe -m scripts.cuentas_validacion_h4 --verify-only
        exit $LASTEXITCODE
    }
    $secret = (Get-Content -Raw -LiteralPath 'credentials/supabase-campusia.secret').Trim() | ConvertTo-SecureString
    try {
        $env:CAMPUSIA_H4_DB_PASSWORD = [Net.NetworkCredential]::new('', $secret).Password
        & .\.venv\Scripts\python.exe -m scripts.cuentas_validacion_h4
        exit $LASTEXITCODE
    } finally {
        Remove-Item Env:CAMPUSIA_H4_DB_PASSWORD -ErrorAction SilentlyContinue
        $secret.Dispose()
    }
} finally {
    Pop-Location
}
