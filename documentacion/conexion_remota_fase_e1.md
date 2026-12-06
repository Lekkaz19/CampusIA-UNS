# UNS CampusIA · Conexión privada para pruebas

## Arquitectura y estado inicial

Android abre Expo Go con los datos móviles y la VPN Tailscale. En Windows, dos entradas TCP escuchan en la IPv4 privada de Tailscale. La entrada **8000** entrega FastAPI y la **8081** entrega el manifiesto, las imágenes, el bundle y WebSockets de Metro. El supervisor acepta en modo remoto la IP Tailscale del Android indicado y el tráfico de comprobación de la propia laptop. FastAPI y Metro escuchan en loopback en **18000** y **18081**, respectivamente. FastAPI consulta PostgreSQL por loopback en **5432**.

La red privada cifra el tránsito entre los dispositivos. HTTP en esta fase se usa dentro de Tailscale. Expo recibe `EXPO_PACKAGER_PROXY_URL` para anunciar la dirección del proxy en el QR y el manifiesto. La app usa `EXPO_PUBLIC_API_URL` con el origen de FastAPI y sin `/api/v1`. Las variables se asignan al iniciar los procesos y no contienen credenciales. Para trabajo local, el mismo supervisor escucha en una sola IPv4 LAN.

Se detectó Tailscale 1.106.4 conectado en Windows, con cero pares visibles. PostgreSQL 17.11, PostGIS 3.6.2 y pgRouting 4.0.1 respondieron usando los roles de la aplicación. PostgreSQL tenía escuchas en todas las interfaces, y 8000 y 8081 ya tenían servicios abiertos. El árbol local proviene de una copia sin repositorio Git. El punto de recuperación es `dist/recuperacion-e1-20261205-042359`.

## Enrolar el teléfono y limitar acceso

1. En Windows abre Tailscale desde la bandeja. Si necesitas instalarlo en otro equipo, descarga el instalador de Windows del sitio oficial. Ejecuta el instalador con aprobación UAC, abre Tailscale y elige **Log in**. Usa tu propia cuenta en el navegador. Para estos equipos personales, comprueba que la cuenta figura en el plan gratuito Personal y que el uso es académico no comercial. Si se trata de una red gestionada institucionalmente, confirma la elegibilidad con su administrador antes de usarla.
2. En Android instala **Tailscale** desde Google Play, inicia sesión en la misma red, permite que Android cree la VPN y activa la conexión. Si tu red requiere aprobación de dispositivos, aprueba Android en **Machines/Devices** con tu cuenta. Copia la IPv4 Tailscale del teléfono y comprueba que la laptop aparece entre los dispositivos. El interruptor de Tailscale activa o desactiva la VPN. La opción de exit node debe quedar sin seleccionar.
3. Revisa la política vigente en **Access controls**. En una red dedicada de pruebas, el permiso mínimo es un grant desde la IPv4 Tailscale del teléfono hacia la IPv4 de la laptop para `tcp:8000` y `tcp:8081`. Usa las IP reales o alias de hosts y comprueba que 5432, 445 y 3389 quedan fuera de los grants. Ejemplo con alias ya definidos:

```json
{ "src": ["campusia-android"], "dst": ["campusia-laptop"], "ip": ["tcp:8000", "tcp:8081"] }
```

Los grants son aditivos. Un permiso general preexistente sigue vigente aunque agregues esta entrada. Revisa la política completa y usa el validador del panel. Guarda una copia previa y solicita autorización antes de cambiar una red existente. Ningún script edita esa política.

Fuentes oficiales para instalación, plan y controles. [Windows](https://tailscale.com/docs/install/windows) · [Android](https://tailscale.com/docs/install/android) · [Planes gratuitos](https://tailscale.com/docs/account/manage-plans/free-plans-discounts) · [Controles de acceso](https://tailscale.com/docs/features/access-control)

## Firewall de Windows

La sesión actual carece de privilegios administrativos. Ejecuta este bloque en PowerShell **como administrador** antes de la primera prueba. Conserva el firewall activo. La regla de bloqueo es necesaria mientras PostgreSQL escuche fuera de loopback. Las reglas de entrada limitan el programa, interfaz, IP de origen, IP local y puertos. Si usas otros puertos en el supervisor, adapta también los grants y estas reglas.

```powershell
$adaptador = @(Get-NetAdapter | Where-Object { $_.InterfaceDescription -match 'Tailscale' -and $_.Status -eq 'Up' })
if ($adaptador.Count -ne 1) { throw 'Conecta Tailscale y comprueba la interfaz.' }
$interfaz = $adaptador[0].Name
$laptop = & "$env:ProgramFiles\Tailscale\tailscale.exe" ip -4 | Select-Object -First 1
$android = Read-Host 'IPv4 Tailscale de Android'
$python = & .\.venv\Scripts\python.exe -c "import sys; print(sys._base_executable)"
New-NetFirewallRule -Name 'UNS-CampusIA-E1-Block-PostgreSQL' -DisplayName 'CampusIA E.1 bloquear PostgreSQL' -Direction Inbound -Action Block -Protocol TCP -LocalPort 5432 -InterfaceAlias $interfaz -Profile Any
New-NetFirewallRule -Name 'UNS-CampusIA-E1-Allow-Android' -DisplayName 'CampusIA E.1 FastAPI y Metro' -Direction Inbound -Action Allow -Protocol TCP -LocalPort 8000,8081 -LocalAddress $laptop -RemoteAddress $android -InterfaceAlias $interfaz -Program $python -Profile Any
```

Se usa `Any` porque Windows puede cambiar la categoría de la interfaz VPN. La interfaz y las IP limitan la regla. Los puertos internos quedan en loopback. Evita aceptar avisos de Windows que habiliten Node o Python en todas las redes.

## Inicio, verificación y cierre

Ejecuta desde la raíz del proyecto. Comprueba antes que el servicio Windows de PostgreSQL esté iniciado. Si lo detuviste, abre `services.msc`, ubica el servicio de PostgreSQL 17 e inícialo con permisos administrativos.

```powershell
Get-Service *postgres*
$android = Read-Host 'IPv4 Tailscale de Android'
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File scripts\campusia.ps1 remoto -Android $android
```

Si 8000 o 8081 ya están ocupados, cierra desde sus terminales los servicios que tú iniciaste o elige puertos libres mediante `-PuertoApi` y `-PuertoExpo`. El supervisor no termina procesos encontrados por puerto. Deja abierta su terminal y usa una segunda:

```powershell
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File scripts\campusia.ps1 verificar
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File scripts\campusia.ps1 detener
```

La verificación descarga el bundle desde la dirección anunciada por el manifiesto. Un resultado positivo desde Windows verifica el servidor y el anuncio de direcciones. Para LAN, usa `local` en vez de `remoto`. Si hay varias interfaces, añade `-Direccion` con la IPv4 Wi-Fi o Ethernet elegida en `ipconfig`. También puedes iniciar en `127.0.0.1` para pruebas exclusivamente desde Windows.

## Prueba desde casa con datos móviles

1. Conecta Tailscale en ambos equipos. Desactiva Wi-Fi en Android y activa datos móviles. Comprueba que Android tiene acceso a internet y que la VPN está conectada.
2. Abre en el navegador del teléfono la URL **FastAPI** impresa por el script. Debe responder `estado: ok`. Escanea el QR de Expo o introduce la URL `exp://` impresa en Expo Go.
3. Comprueba mapa, satélite, filtros, búsqueda de EPISI, fichas, avisos, registro con una cuenta de prueba, inicio de sesión, favoritos, historial, origen manual y Mimi. En casa, revisa el aviso de cobertura GPS si estás fuera del campus. Verifica Puerta 1 → EPISI con origen manual.
4. Cierra Expo Go por completo y abre de nuevo la misma URL. Con la laptop supervisada, guarda un cambio de desarrollo solo si necesitas verificar la recarga y confirma que el teléfono lo recibe por WebSocket. Desconecta temporalmente la VPN en Android con Wi-Fi todavía apagado. El endpoint y el arranque nuevo deben fallar. Reconecta y vuelve a probar.

## Rendimiento y diagnóstico

```powershell
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File scripts\campusia.ps1 medir -Direccion 127.0.0.1 -PuertoApi 18000 -Muestras 10
```

El script hace un GET inicial y hasta 20 muestras por endpoint en serie. Usa una posición del catálogo para la ruta GPS sintética, imprime mediana, p95 y fallos. Desde un cliente fuera de casa, repite las mismas consultas hacia la IP Tailscale con una herramienta HTTP de confianza del dispositivo autorizado. Usa diez solicitudes por caso y etiqueta la red. El tiempo HTTP incluye red, API y base de datos. Mide por separado el arranque inicial/reapertura de Expo y el tiempo observado hasta renderizar el mapa. Las llamadas desde la laptop a su propia IP Tailscale siguen siendo mediciones de escritorio.

| Síntoma | Comprobación |
| --- | --- |
| La laptop no aparece | Revisa cuenta, aprobación, VPN activa, conectividad doméstica y suspensión. |
| Falla 8000 | Prueba `/api/v1/health` en la laptop. Revisa el rol de PostgreSQL, estado del servicio, la regla y el grant TCP. |
| Falla 8081 o el QR | Comprueba el manifiesto desde Windows con `verificar`, usa el QR del supervisor actual y comprueba que Expo Go admite SDK 58. |
| Bundle o WebSocket fallan | Confirma que ambos salen por la IP y puerto anunciados. Revisa Metro en la terminal, Android VPN y la regla de entrada. |
| La IP cambió | Consulta `tailscale ip -4` y el teléfono. Actualiza la IP autorizada y las reglas correspondientes. |
| Pierde internet en marcha | El trazado cargado y GPS válido permiten progreso local. Los nuevos cálculos requieren FastAPI; reintenta cuando vuelva la conexión. Las teselas pueden quedar en blanco. |

Deja la laptop con corriente y conectada a internet. En **Configuración → Sistema → Energía y batería → Pantalla y suspensión**, anota el valor original y cambia temporalmente la suspensión con corriente a **Nunca**. Permite que la pantalla se apague. Mantén la tapa abierta y bloquea Windows con **Win+L**. Al terminar restaura el valor original. Si la laptop se apaga, suspende, reinicia o pierde internet, no habrá acceso desde el teléfono. Si cae PostgreSQL, el API falla para los datos. Si cae Metro, falla el arranque en frío. Tras un reinicio revisa Tailscale, PostgreSQL y arranca el supervisor de nuevo.

## Privacidad, alternativas y reversión

El backend conserva autenticación, roles, separación de cuentas, validación y la política `no-store` de GPS y rutas. El supervisor inicia Uvicorn sin el log de acceso por solicitud. Los errores de base registran clase y SQLSTATE y la validación devuelve nombres de campos. Swagger está disponible en el acceso privado; la aplicación nativa no requiere CORS y el backend conserva su configuración sin orígenes web habilitados. Los datos de autenticación, GPS y navegación siguen bajo la política de desarrollo y pruebas de las fases previas. Usa cuentas de prueba y evita capturas con datos personales.

Tailscale Serve es una opción futura para HTTPS privado. Antes de habilitarlo, revisa MagicDNS, los certificados y la publicación del nombre en registros de transparencia. La CLI Expo 58 instalada incluye el proveedor ngrok para su opción de túnel público, que requiere evaluación y autorización previa. Cloudflare Quick Tunnel crea una URL pública temporal; CampusIA mantiene la opción privada para esta fase. [Tailscale Serve](https://tailscale.com/docs/features/tailscale-serve) · [Certificados](https://tailscale.com/kb/1153/enabling-https) · [Expo CLI](https://docs.expo.dev/more/expo-cli/) · [Cloudflare Quick Tunnels](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/)

Para revertir, detén el supervisor, restaura el ajuste de energía y vuelve al inicio LAN original del README. Si aplicaste las reglas, retira con PowerShell administrativo la de permiso. Mantén el bloqueo de PostgreSQL mientras la laptop pertenezca a Tailscale y la base siga escuchando en todas las interfaces.

```powershell
Remove-NetFirewallRule -Name 'UNS-CampusIA-E1-Allow-Android'
# Solo tras retirar la laptop de la red de pruebas o limitar PostgreSQL a loopback:
Remove-NetFirewallRule -Name 'UNS-CampusIA-E1-Block-PostgreSQL'
```
