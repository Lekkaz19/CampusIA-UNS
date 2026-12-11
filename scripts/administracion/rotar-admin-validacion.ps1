param([switch]$RecuperarPendiente)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$OutputEncoding = [Text.UTF8Encoding]::new($false)
Push-Location $root
try {
    $python = (Resolve-Path '.venv/Scripts/python.exe').Path
    $current = Join-Path $root 'credentials/h4-admin.secret'
    $pending = Join-Path $root 'credentials/h4-admin-pendiente.secret'
    if ($RecuperarPendiente) {
        $secret = (Get-Content -Raw -LiteralPath $pending).Trim() | ConvertTo-SecureString
    } else {
        if (Test-Path -LiteralPath $pending) {
            throw 'Ya existe una credencial pendiente. Ejecuta el procedimiento con -RecuperarPendiente.'
        }
        if ((Read-Host 'Para autorizar la rotación de admin@campusia.test en Supabase de validación escribe ROTAR') -cne 'ROTAR') {
            return
        }
        $secret = Read-Host 'Contraseña nueva (12 a 128 caracteres)' -AsSecureString
    }
    try {
        $password = [Net.NetworkCredential]::new('', $secret).Password
        if (!$RecuperarPendiente) {
            $confirmation = Read-Host 'Repite la nueva contraseña' -AsSecureString
            try {
                if ([Net.NetworkCredential]::new('', $confirmation).Password -cne $password) {
                    throw 'Las contraseñas no coinciden.'
                }
            } finally { $confirmation.Dispose() }
            if ([string]::IsNullOrWhiteSpace($password) -or $password.Length -lt 12 -or $password.Length -gt 128) {
                throw 'Usa una contraseña de 12 a 128 caracteres.'
            }
            $owner = (Get-Content -Raw -LiteralPath 'credentials/supabase-campusia.secret').Trim() | ConvertTo-SecureString
            try {
                # CreateNew evita reemplazar una credencial preparada por otra ejecución.
                $file = [IO.FileStream]::new($pending, [IO.FileMode]::CreateNew)
                try {
                    $encrypted = [Text.Encoding]::ASCII.GetBytes(($secret | ConvertFrom-SecureString))
                    $file.Write($encrypted, 0, $encrypted.Length)
                    $file.Flush($true)
                } finally { $file.Dispose() }
                @{ password = $password; database_password = [Net.NetworkCredential]::new('', $owner).Password } |
                    ConvertTo-Json -Compress | & $python -m scripts.administracion.rotar_admin_validacion rotar
                if ($LASTEXITCODE -ne 0) { throw 'Cambio sin confirmar. Conserva el archivo DPAPI pendiente.' }
            } finally { $owner.Dispose() }
        }
        @{ password = $password } | ConvertTo-Json -Compress |
            & $python -m scripts.administracion.rotar_admin_validacion verificar
        if ($LASTEXITCODE -ne 0) { throw 'Verificación pendiente. Conserva ambos archivos y reintenta con -RecuperarPendiente.' }
        if ([IO.File]::Exists($current)) {
            $backup = Join-Path $root ('credentials/h4-admin-anterior-' + [guid]::NewGuid().ToString('N') + '.secret')
            [IO.File]::Replace($pending, $current, $backup)
        } else {
            [IO.File]::Move($pending, $current)
        }
        Write-Output 'Credencial DPAPI actualizada. Valida el ingreso desde Android.'
    } finally {
        $password = $null
        $secret.Dispose()
    }
} finally { Pop-Location }
