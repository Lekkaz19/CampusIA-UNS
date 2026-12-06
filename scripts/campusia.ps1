param(
    [Parameter(Mandatory=$true, Position=0)]
    [ValidateSet('local','remoto','verificar','detener','medir')][string]$Accion,
    [string]$Direccion,
    [string]$Android,
    [ValidateRange(1024,65535)][int]$PuertoApi=8000,
    [ValidateRange(1024,65535)][int]$PuertoExpo=8081,
    [ValidateRange(1,20)][int]$Muestras=10
)
$ErrorActionPreference='Stop'
Set-Location (Join-Path $PSScriptRoot '..')
$python=Join-Path $PWD '.venv\Scripts\python.exe'
if (!(Test-Path -LiteralPath $python)) { throw 'Falta .venv con Python 3.11.' }
$arguments=@('-m','scripts.campusia_dev',$Accion,'--api-port',$PuertoApi,'--expo-port',$PuertoExpo,'--samples',$Muestras)
if ($Direccion) { $arguments+=@('--address',$Direccion) }
if ($Accion -in 'local','remoto') {
    fnm env --shell powershell | Out-String | Invoke-Expression
    fnm use 24.23.0
    if ($LASTEXITCODE -ne 0) { throw 'FNM no pudo seleccionar Node 24.23.0.' }
}
if ($Accion -eq 'local' -and !$Direccion) {
    $routes=@(Get-NetRoute -AddressFamily IPv4 -DestinationPrefix '0.0.0.0/0' | Where-Object InterfaceAlias -NotMatch Tailscale)
    $addresses=@($routes | ForEach-Object { Get-NetIPAddress -InterfaceIndex $_.InterfaceIndex -AddressFamily IPv4 } |
        Where-Object { $_.AddressState -eq 'Preferred' -and $_.IPAddress -notlike '169.254.*' } | Select-Object -ExpandProperty IPAddress -Unique)
    if ($addresses.Count -ne 1) { throw 'Indica la IPv4 de Wi-Fi o Ethernet con -Direccion. Consulta ipconfig.' }
    $arguments+=@('--address',$addresses[0])
}
if ($Accion -eq 'remoto') {
    if (!$Android) { throw 'Indica la IPv4 Tailscale que muestra el celular con -Android.' }
    $arguments+=@('--peer',$Android)
    $adapter=Get-NetAdapter | Where-Object { $_.InterfaceDescription -match 'Tailscale' -and $_.Status -eq 'Up' }
    $rule=Get-NetFirewallRule -PolicyStore ActiveStore -Name 'UNS-CampusIA-E1-Block-PostgreSQL' -ErrorAction SilentlyContinue
    $listeners=@(Get-NetTCPConnection -State Listen -LocalPort 5432 -ErrorAction SilentlyContinue |
        Where-Object { $_.LocalAddress -notin @('127.0.0.1','::1') })
    if ($listeners) {
        if (!$adapter -or !$rule -or $rule.Enabled -ne 'True' -or $rule.Direction -ne 'Inbound' -or $rule.Action -ne 'Block' -or
            [string]$rule.Profile -ne 'Any' -or ($rule | Get-NetFirewallInterfaceFilter).InterfaceAlias -notcontains $adapter.Name -or
            ($rule | Get-NetFirewallPortFilter).LocalPort -notcontains '5432' -or
            ($rule | Get-NetFirewallPortFilter).Protocol -ne 'TCP' -or
            @(Get-NetFirewallProfile -PolicyStore ActiveStore | Where-Object Enabled -ne 'True').Count -gt 0) {
            throw 'PostgreSQL escucha fuera de loopback. Configura primero el bloqueo de 5432 para la interfaz Tailscale descrito en la guía E.1.'
        }
    }
}
& $python @arguments
exit $LASTEXITCODE
