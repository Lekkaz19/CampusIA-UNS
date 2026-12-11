# I.1.2 — Acceso, bienvenida, cartografía e identidad

El usuario confirmó físicamente I.1.1. Se vieron los marcadores de lugares y el peatón animado, funcionaron pausa, reanudación, repetición y cierre, desapareció la advertencia de claves y pudo ejecutar la vista previa fuera del campus. La aceptación de I.1.2 sigue abierta.

## Acceso administrativo desde Android

Render aceptó la credencial cifrada de `admin@campusia.test`. Verifiqué inicio de sesión, perfil administrativo, consulta de usuarios y renovación con HTTP 200. El cierre devolvió 204 y el perfil con el token revocado devolvió 401. La credencial se leyó con DPAPI en Windows bajo la cuenta que la creó. Queda por confirmar qué credencial se introdujo en Android y qué URL usaba Metro en esa prueba.

Para recuperar el acceso desde el teléfono, guarda temporalmente la credencial de Render en tu gestor de contraseñas personal si ya lo tienes configurado y protegido en los dos dispositivos. En PowerShell, desde la raíz del repositorio, cópiala al portapapeles de Windows sin mostrarla.

```powershell
$secret = (Get-Content -Raw -LiteralPath 'credentials/h4-admin.secret').Trim() | ConvertTo-SecureString
try { Set-Clipboard -Value ([Net.NetworkCredential]::new('', $secret).Password) }
finally { $secret.Dispose() }
```

Pégala en el campo de contraseña del gestor, asociada al correo y a Render. Limpia el portapapeles de Windows con `Set-Clipboard -Value ''`. Abre el gestor en Android y usa autocompletado o copia y pega localmente en CampusIA. Comprueba que el correo sea `admin@campusia.test` y que el Metro usado por esa compilación tenga la URL indicada más abajo. Evita mensajes, capturas, portapapeles compartidos o comandos ADB con la contraseña como argumento.

Si prefieres una nueva credencial o careces de un canal privado entre los dispositivos, la rotación requiere autorización adicional. El procedimiento es solicitar la nueva contraseña dos veces mediante `Read-Host -AsSecureString`, validar con las reglas existentes, generar el hash scrypt y actualizar la única fila administrativa de validación sobre TLS con verificación de identidad. La transacción revoca las sesiones anteriores. Tras validar el ingreso por HTTPS, se guarda la nueva credencial con DPAPI en un archivo excluido de Git. El asistente de alta de H.4 está diseñado para crear cuentas y rechaza las existentes. I.1.2 conserva la contraseña vigente.

## Registro y despliegue

GitHub confirmó `7da5598efdaeb1bd6d88c3f97c82b31c069e480a` en `main` tras la autorización. El commit desciende de `c3012d7` y contiene los cinco archivos de backend de registro. Los cambios del cliente de esta fase están en la rama local `i1/mapa-independiente`.

La sesión de trabajo carece de acceso autenticado a Render. En la última consulta HTTPS la capacidad devolvió `registro_publico: false`. La activación y el alta remota quedan pendientes. El alta, la separación de roles, el rechazo de duplicados y el acceso a datos de la propia cuenta se comprobaron en el entorno QA aislado.

En Render, abre **uns-campusia-validation** y conserva **Auto-Deploy: Off**. Anota el commit que muestra como activo para poder regresar a él. En **Environment**, conserva `UNS_ENV=validation`, agrega `UNS_PUBLIC_REGISTRATION=1` y usa **Save only**. En **Manual Deploy → Deploy a specific commit**, elige `7da5598efdaeb1bd6d88c3f97c82b31c069e480a`. Después comprueba salud y la capacidad pública. Para revertir el registro, establece `UNS_PUBLIC_REGISTRATION=0` y aplica el cambio con el mismo build. Para revertir el código, vuelve al despliegue anteriormente activo mediante **Rollback**. [Despliegues manuales de Render](https://render.com/docs/deploys) · [Variables en Render](https://render.com/docs/configure-environment-variables)

```powershell
$api='https://uns-campusia-validation.onrender.com/api/v1'
Invoke-RestMethod "$api/health"
Invoke-RestMethod "$api/auth/capacidades"
```

El registro crea un miembro con `verificado=false`, aunque el cliente envíe un rol diferente. El miembro puede usar su perfil, favoritos, recientes, recorridos y preferencias de su propia cuenta. La gestión de avisos exige empleado o administrador. Usuarios, auditoría y edición del catálogo exigen administrador. La verificación institucional sigue siendo independiente del registro.

## Bienvenida y mapa

- **`275d82e`**. `app/index.tsx` y `app/(tabs)/index.tsx` resolvían a la raíz porque el grupo `(tabs)` no forma parte de la URL. Además, la bienvenida redirigía al mapa al restaurar el modo visitante. El mapa vive ahora en `/(tabs)/map`. La bienvenida roja presenta la comprobación de servicios existentes de H.6.5 y espera la restauración de sesión. **Comenzar** abre acceso en una instalación nueva o cuando no hay sesión válida. **Continuar** abre el mapa con la cuenta restaurada. Entrar como visitante es explícito en cada arranque con el coordinador recién montado. Se conservan el registro local previo, los tokens válidos y la recuperación ante fallos temporales.
- **`7dd4f05`**. Los extremos sin interacción se dibujaban mediante la anotación estática de MapLibre, a diferencia de los marcadores nativos que ya funcionaban en Android. Ahora el origen usa un marcador nativo verde en la vista de ruta y el destino un pin nativo rojo, con etiqueta y anclaje inferior. El pin usa la ubicación de catálogo como primera opción y el final del recorrido conserva su geometría de pgRouting. Los extremos dependen de la ruta y del destino, por lo que siguen presentes después de cerrar la vista previa.
- **`196f595`**. `CampusMapLayers.tsx` usa fondo neutro, edificios cálidos, calles exteriores diferenciadas y senderos claros con contornos y grosores por zoom. `GeographicMap.tsx` y `markerClusters.ts` muestran nombres del catálogo a escala cercana, priorizan puertas, biblioteca, servicios higiénicos y edificios vinculados, y limitan colisiones. El texto usa vistas nativas locales, sin fuentes cartográficas remotas. Las áreas y límites solo representan las geometrías ya suministradas. La atribución UNS y OpenStreetMap permanece visible.
- **`30e2cf9`**. `app.json`, la bienvenida y `assets/identidad/` comparten un símbolo original de ubicación y trayectoria con rojo institucional, blanco y azul oscuro. Preparé PNG principal, primer plano adaptativo y máscara monocromática de 1024 × 1024. El fondo adaptativo es `#8A0F21`. El icono mantiene el nombre y el paquete `pe.edu.uns.campusia`. Para incorporar arquitectura reconocible haría falta una fotografía frontal autorizada de Puerta 1.

La API devolvió **308,56 m y 18 coordenadas** para Plaza Central → Segundo Baño Público. TypeScript estricto y los verificadores focalizados de arquitectura, sesión y mapa pasaron. El verificador de recursos comprobó los tres PNG y la configuración del icono. El inventario contiene 19 pantallas, cero ciclos y 429 PNG previos más tres recursos de identidad.

La regresión completa aislada aprobó **158 pruebas Pytest y 17 verificadores MJS**. Conservó 54 operaciones HTTP, la huella OpenAPI `d17c725cafb68f056b5bae9037ca3c27f12ebcb218bac2ea004829a18f88a477`, 313 aristas, 223 nodos y una componente conectada. Puerta 1 → EPISI mantuvo 325,31 m. La exportación de JavaScript y recursos Android terminó en `dist/i112-android`. No se generó un APK ni se tomaron capturas del candidato en Android.

## Prueba desde C:\cia

```powershell
git -c safe.directory=C:/cia -C C:/cia status --short -b
git -c safe.directory=C:/cia -C C:/cia switch --detach 30e2cf9
Set-Location C:\cia
$env:EXPO_PUBLIC_API_URL='https://uns-campusia-validation.onrender.com'
npx.cmd expo start
```

Conserva `package.json`, `tsconfig.json`, `android/` y las cachés locales. Si Metro estaba iniciado con otra URL, reinícialo con la variable indicada. Abre la aplicación de desarrollo instalada y recarga el JavaScript. Para el icono del lanzador hace falta regenerar los recursos nativos y compilar en I.3. El registro remoto depende del despliegue de FastAPI.

La validación física pendiente incluye un entorno sin sesión, reapertura con sesión válida, recarga Metro, usuario visitante, cierre y sesión revocada, arranque en frío y recuperación de red, registro remoto, marcadores de los extremos y legibilidad del mapa a varios niveles de zoom. El caso de instalación nueva requiere un entorno sin datos o un perfil desechable. Conserva los datos de la instalación actual.
