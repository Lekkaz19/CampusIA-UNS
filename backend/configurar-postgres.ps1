param([string]$Admin = 'postgres')

$ErrorActionPreference = 'Stop'
$envFile = Join-Path $PSScriptRoot '.env'
if (Test-Path -LiteralPath $envFile) {
    throw 'backend/.env ya existe. Conserva su configuración y verifica el rol existente.'
}

$psql = Join-Path $env:ProgramFiles 'PostgreSQL\17\bin\psql.exe'
if (-not (Test-Path -LiteralPath $psql)) {
    $psql = (Get-Command psql.exe -ErrorAction Stop).Source
}

$bytes = New-Object byte[] 32
$rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
try {
    $rng.GetBytes($bytes)
} finally {
    $rng.Dispose()
}
$apiPassword = [BitConverter]::ToString($bytes).Replace('-', '').ToLowerInvariant()
$adminPassword = Read-Host 'Contraseña del administrador de PostgreSQL' -AsSecureString

try {
    $sql = @"
BEGIN;
CREATE ROLE uns_campusia_api LOGIN CONNECTION LIMIT 8 PASSWORD '$apiPassword';
GRANT CONNECT ON DATABASE uns_campusia_dev TO uns_campusia_api;
GRANT USAGE ON SCHEMA public TO uns_campusia_api;
GRANT SELECT ON public.ubicaciones_uns, public.caminos_uns, public.categorias_uns,
    public.alias_lugares, public.edificios_uns, public.edificios_ubicaciones_uns,
    public.pisos_uns, public.ambientes_uns, public.red_aristas_uns,
    public.red_nodos_uns, public.ubicaciones_red_uns TO uns_campusia_api;
GRANT EXECUTE ON FUNCTION public.ruta_entre_ubicaciones(bigint, bigint) TO uns_campusia_api;
ALTER ROLE uns_campusia_api IN DATABASE uns_campusia_dev SET default_transaction_read_only = on;
COMMIT;
"@
    $previousPassword = [Environment]::GetEnvironmentVariable('PGPASSWORD', 'Process')
    $env:PGPASSWORD = [System.Net.NetworkCredential]::new('', $adminPassword).Password
    $sql | & $psql -X -w -h 127.0.0.1 -p 5432 -U $Admin -d uns_campusia_dev -v ON_ERROR_STOP=1 -f -
    if ($LASTEXITCODE -ne 0) {
        throw 'Falló la creación del rol. No se guardó un archivo de credenciales.'
    }

    $contents = @"
UNS_DB_HOST=127.0.0.1
UNS_DB_PORT=5432
UNS_DB_NAME=uns_campusia_dev
UNS_DB_USER=uns_campusia_api
UNS_DB_PASSWORD=$apiPassword
"@
    [System.IO.File]::WriteAllText($envFile, $contents + [Environment]::NewLine)
    Write-Output 'Rol de lectura configurado. Credenciales guardadas en backend/.env.'
} finally {
    [Environment]::SetEnvironmentVariable('PGPASSWORD', $previousPassword, 'Process')
    $adminPassword.Dispose()
}
