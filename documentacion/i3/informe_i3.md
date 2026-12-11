# I.3 — Release Android de UNS CampusIA

El usuario comunicó que las funciones de I.1.3 responden correctamente en Android físico. El punto de recuperación local es la etiqueta `i3-base-fc0ca6d`, que apunta a `fc0ca6d`. El release se prepara desde la rama `i1/mapa-independiente` y el worktree corto `C:\cia`.

## Configuración

- UNS CampusIA · `pe.edu.uns.campusia` · versión 1.0.0 · `versionCode=2`. La compilación de desarrollo instalada informa 0.1.0 y código 1. Se mantiene la configuración de SDK del proyecto.
- `EXPO_PUBLIC_API_URL=https://uns-campusia-validation.onrender.com`. Render confirmó salud y disponibilidad de Supabase y devolvió `registro_publico: true`. El ingreso administrativo HTTPS, el perfil, el acceso a gestión de usuarios y el cierre pasaron con la credencial DPAPI local. La validación del acceso en el teléfono requiere confirmación separada.
- El recurso aprobado `assets/identidad/icon-definitivo.png` mantiene su diseño original. La versión del lanzador se adaptó a 1024 × 1024 y sus esquinas se rellenaron con rojo en lugar del negro de la máscara de referencia. El primer plano adaptativo y la máscara monocromática dejan margen transparente. La bienvenida de I.1.3 conserva su animación.
- Node 24.23.0, Java 17, SDK y NDK instalados, CMake 3.31.6, Ninja 1.12.1 y Gradle 9.4.1. Windows tiene rutas largas habilitadas. La regeneración de Expo recreó la carpeta Android del worktree corto durante Prebuild. El `android/` de la copia principal quedó intacto. Se reutilizaron las dependencias y la caché de Gradle del perfil.

## Firma, respaldo y futuras actualizaciones

Desde la copia principal, `scripts/administracion/preparar-firma-android.ps1` solicita la contraseña local dos veces con entrada oculta y genera una clave RSA de 3072 bits para el alias `campusia-release`. Todo el material privado se queda en `%LOCALAPPDATA%\UNS CampusIA\firma`. El archivo `campusia-release-respaldo.p12` es una copia del PKCS#12 protegido. Mantén otra copia del PKCS#12 en un soporte privado independiente y conserva la contraseña en tu gestor. La credencial DPAPI funciona bajo el perfil Windows que la creó y no constituye una copia portátil de la contraseña.

Se confirmó que el respaldo PKCS#12 coincide byte por byte con la keystore. El certificado público `CN=UNS CampusIA` usa RSA 3072 y SHA256withRSA. Su huella SHA-256 es `56B7F0DD0BDD9613ECECD36277B07D82BC57874A5D195920A9F96A30D37F6886`. Para una copia externa, sustituye `E:\` por la letra de una unidad privada cifrada y verifica la igualdad de los hashes del PKCS#12. Conserva la contraseña por separado.

```powershell
$firma = Join-Path $env:LOCALAPPDATA 'UNS CampusIA\firma'
$fuente = Join-Path $firma 'campusia-release-respaldo.p12'
$copia = 'E:\campusia-release-respaldo.p12'
[IO.File]::Copy($fuente, $copia)
(Get-FileHash -LiteralPath $fuente).Hash -eq (Get-FileHash -LiteralPath $copia).Hash
```

Mantén el mismo identificador y la misma clave privada para futuras actualizaciones. Aumenta `android.versionCode` en cada entrega. Desde `C:\cia\android`, compila el binario con `gradlew.bat --init-script C:\cia\scripts\administracion\android-release-unsigned.gradle :app:assembleRelease` en la terminal de compilación configurada con Java 17 y la URL anterior. El script de Gradle desactiva la configuración predeterminada de firma de depuración para release. Después, desde la copia principal, firma el archivo generado.

```powershell
Set-Location C:\cia
$env:JAVA_HOME = 'C:\Program Files\Eclipse Adoptium\jdk-17.0.17.10-hotspot'
$env:ANDROID_HOME = Join-Path $env:LOCALAPPDATA 'Android\Sdk'
$node = Join-Path $env:APPDATA 'fnm\node-versions\v24.23.0\installation'
$env:Path = "$node;$env:JAVA_HOME\bin;$env:ANDROID_HOME\cmake\3.31.6\bin;$env:Path"
$env:EXPO_PUBLIC_API_URL = 'https://uns-campusia-validation.onrender.com'
$env:EXPO_NO_DOTENV = '1'
npx.cmd expo prebuild --platform android --no-install
Set-Location .\android
.\gradlew.bat --console=plain --init-script C:\cia\scripts\administracion\android-release-unsigned.gradle :app:assembleRelease
```

```powershell
powershell.exe -NoProfile -File .\scripts\administracion\firmar-release-android.ps1
```

El script alinea el APK antes de firmarlo, verifica después el certificado y la alineación y calcula el SHA-256. Conserva la huella pública del certificado como referencia para validar próximas versiones. [Firma de aplicaciones Android](https://developer.android.com/studio/publish/app-signing) · [apksigner](https://developer.android.com/tools/apksigner)

## Instalación y comprobación independiente

Copia el APK release firmado al dispositivo y ábrelo mediante un gestor de archivos. Si Android solicita permiso de instalación para ese gestor, concédelo solo para la instalación y revócalo al terminar. Con una instalación previa firmada por la misma clave se puede actualizar mediante `adb install -r`.

La instalación de desarrollo con el mismo identificador usa una firma distinta. Android rechazará reemplazarla con el release. Para conservar esa instalación y sus datos, prueba el release en otro dispositivo o en un emulador independiente. Si luego quieres sustituirla en el teléfono actual, decide y respalda primero lo que necesites conservar. La desinstalación no se automatiza.

Prueba con Metro detenido y USB desconectado. Verifica bienvenida, registro, inicio de sesión, administración, mapa, búsqueda, rutas, vista previa, GPS, favoritos, historial, avisos y Mimi. Comprueba recuperación ante arranque en frío y pérdida de red. El mensaje «Cannot connect to Expo CLI» pertenece al flujo en el que una compilación de desarrollo intenta encontrar su servidor. La prueba de distribución debe confirmar que el bundle integrado se abre por sí solo.
