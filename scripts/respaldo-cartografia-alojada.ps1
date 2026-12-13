$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
$python = (Resolve-Path '.venv\Scripts\python.exe').Path
$credentials = (Resolve-Path 'credentials').Path
$folder = Join-Path $credentials ('i44a-' + (Get-Date -Format 'yyyyMMdd-HHmmss'))
New-Item -Path $folder -ItemType Directory | Out-Null
$identity = [Security.Principal.WindowsIdentity]::GetCurrent().Name
& icacls.exe $folder /inheritance:r /grant:r "$($identity):(OI)(CI)F" | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'No se pudo proteger la carpeta de respaldo.' }

try {
    $env:CAMPUSIA_AUDIT_DIR = $folder
    $env:CAMPUSIA_AUDIT_CERT = (Join-Path $credentials 'supabase-campusia.crt')
    $reader = (Get-Content -Raw -LiteralPath (Join-Path $credentials 'supabase-campusia-reader.secret')).Trim() | ConvertTo-SecureString
    $writer = (Get-Content -Raw -LiteralPath (Join-Path $credentials 'supabase-campusia-writer.secret')).Trim() | ConvertTo-SecureString
    $env:CAMPUSIA_READER_PASSWORD = [Net.NetworkCredential]::new('', $reader).Password
    $env:CAMPUSIA_WRITER_PASSWORD = [Net.NetworkCredential]::new('', $writer).Password

    & $python -m scripts.editor_cartografico.auditar_i44a
    if ($LASTEXITCODE -ne 0) { throw 'Falló la auditoría alojada.' }
    & $python -m scripts.editor_cartografico.respaldo_i44a
    if ($LASTEXITCODE -ne 0) { throw 'Falló el respaldo o su ensayo de restauración.' }
    & $python -m scripts.editor_cartografico.preparar_i44a (Join-Path $folder 'auditoria.json') (Join-Path $folder 'migracion')
    if ($LASTEXITCODE -ne 0) { throw 'Falló la generación de los SQL.' }
    Write-Output $folder
} finally {
    Remove-Item Env:CAMPUSIA_AUDIT_DIR,Env:CAMPUSIA_AUDIT_CERT,Env:CAMPUSIA_READER_PASSWORD,Env:CAMPUSIA_WRITER_PASSWORD -ErrorAction SilentlyContinue
}
