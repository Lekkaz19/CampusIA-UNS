param(
    [string]$Metro = 'C:\cia',
    [string]$PgBin = 'C:\Program Files\PostgreSQL\17\bin',
    [switch]$SoloPruebas
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $root
$python = Join-Path $root '.venv\Scripts\python.exe'
$catalogo = Join-Path $root 'dist\fase-h\exportacion\catalogo.sql'
foreach ($file in @($python, $catalogo, (Join-Path $PgBin 'initdb.exe'))) {
    if (!(Test-Path -LiteralPath $file)) { throw "Falta el recurso local $file" }
}
$arguments = @('-m', 'scripts.editor_cartografico.validacion_i423e', '--pg-bin', $PgBin, '--catalogo', $catalogo)
if (!$SoloPruebas) {
    $launcher = Join-Path $Metro 'node_modules\expo\bin\cli'
    if (!(Test-Path -LiteralPath $launcher)) { throw "Falta Expo en $Metro" }
    $arguments += @('--metro', $Metro)
}
& $python @arguments
exit $LASTEXITCODE
