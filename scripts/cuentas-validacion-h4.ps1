param([switch]$SoloVerificar)
& (Join-Path $PSScriptRoot "administracion/cuentas-validacion-h4.ps1") -SoloVerificar:$SoloVerificar
