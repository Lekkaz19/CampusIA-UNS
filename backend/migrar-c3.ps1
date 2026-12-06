$ErrorActionPreference='Stop'
$psql=Join-Path $env:ProgramFiles 'PostgreSQL\17\bin\psql.exe'
$dotenv=Join-Path $PSScriptRoot '.env'
if (-not (Test-Path -LiteralPath $dotenv -PathType Leaf)) {throw 'Falta backend/.env'}
$already=Select-String -LiteralPath $dotenv -Pattern '^UNS_WRITE_PASSWORD=' -Quiet
$secret=Read-Host 'Contraseña administrativa de PostgreSQL' -AsSecureString
try {
    $env:PGPASSWORD=[Net.NetworkCredential]::new('', $secret).Password
    $sql=[IO.File]::ReadAllText((Join-Path $PSScriptRoot 'migrations\001_operaciones.sql'))
    if (-not $already) {
        $buffer=New-Object byte[] 32
        $rng=[Security.Cryptography.RandomNumberGenerator]::Create()
        try {$rng.GetBytes($buffer)} finally {$rng.Dispose()}
        $password=[BitConverter]::ToString($buffer).Replace('-','').ToLowerInvariant()
        $sql=$sql.Replace('BEGIN;', "BEGIN;`nCREATE ROLE uns_campusia_writer LOGIN CONNECTION LIMIT 8 PASSWORD '$password';")
    }
    $OutputEncoding=[Text.UTF8Encoding]::new($false)
    $sql | & $psql -X -w -h 127.0.0.1 -U postgres -d uns_campusia_dev -v ON_ERROR_STOP=1 -f -
    if ($LASTEXITCODE -ne 0) {throw 'Migración no confirmada'}
    & $psql -X -w -h 127.0.0.1 -U postgres -d uns_campusia_dev -v ON_ERROR_STOP=1 -f (Join-Path $PSScriptRoot 'migrations\002_avisos_vigentes.sql')
    if ($LASTEXITCODE -ne 0) {throw 'No se completó la vista de avisos'}
    if (-not $already) {
        [IO.File]::AppendAllText($dotenv, "`nUNS_WRITE_USER=uns_campusia_writer`nUNS_WRITE_PASSWORD=$password`nUNS_ENV=development`n")
    }
} finally {
    Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue
    $secret.Dispose()
}
