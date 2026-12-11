# I.1.1 — Correcciones posteriores a MapLibre

La corrección está en el commit local `1094a5d` de `i1/mapa-independiente`, a partir de `dbd9b1a`. El usuario confirmó la compilación nativa anterior con MapLibre 11.5.2, Java 17, CMake 3.31.6 y Ninja 1.12.1. La aceptación funcional de I.1 queda pendiente de las comprobaciones en Android.

## Marcadores y vista previa

- `CampusMapLayers.tsx` entregaba a `ViewAnnotation` un arreglo con una imagen sin clave y un callout con clave. Ahora ambos elementos tienen claves estables. Las anotaciones también conservan un identificador durante el montaje.
- `GeographicMap.tsx` pasa la posición animada a un marcador nativo con una vista React propia. H.6.5 ya enviaba la coordenada interpolada al marcador de su proveedor anterior. La migración conservó la interpolación y sustituyó la representación por una anotación estática, cuyos hijos se rasterizan en Android. El marcador móvil de MapLibre recibe las nuevas coordenadas directamente, sin cambiar la representación del GPS, del origen, del destino ni de los lugares.
- `GeographicRoute.tsx` encuadra el trazado al iniciar o repetir la animación. Pausar congela el fotograma, reanudar continúa desde el mismo punto y cerrar o salir limpia la simulación. La interpolación usa el GeoJSON de la ruta y permanece independiente del GPS, del progreso real y del historial.
- `scripts/pruebas/verificar-mapa-i1.mjs` comprueba las claves y el uso del marcador móvil, además de la correspondencia de los caminos con la API.

## Registro

`backend/core/config.py`, `backend/infrastructure/postgres.py` y `backend/modules/auth/router.py` aplican una regla común para `GET /api/v1/auth/capacidades` y `POST /api/v1/auth/registro`. Desarrollo conserva su valor por defecto. Validación requiere `UNS_PUBLIC_REGISTRATION=1`. Producción permanece cerrada. El formulario existente consulta la capacidad y ofrece crear una cuenta cuando el servidor la habilita. El servicio conserva scrypt, validación, limitación de intentos y auditoría. El registro concede el rol miembro sin verificación institucional, incluso si un cliente intenta enviar otro rol.

`backend/.env.example` documenta la variable. `backend/tests/test_cuentas.py` cubre desactivación, activación en validación, duplicados, rol, verificación y sesión.

Tras autorizar la publicación del candidato, configura `UNS_ENV=validation` y `UNS_PUBLIC_REGISTRATION=1` en **Environment** del servicio de validación. Usa **Save only** si vas a aplicar las variables con el posterior despliegue manual del commit. Comprueba que `GET /api/v1/auth/capacidades` devuelva `{"registro_publico":true}` y registra una cuenta básica de prueba desde el cliente. Para cerrar el registro, aplica `UNS_PUBLIC_REGISTRATION=0` a la compilación que incluye el cambio y confirma que capacidades devuelve `false`. La cuenta sigue siendo básica hasta que exista un procedimiento autorizado de verificación. [Documentación oficial de Render](https://render.com/docs/configure-environment-variables)

## Acceso administrativo

Supabase respondió mediante TLS con verificación de identidad. La cuenta alojada existe, está activa, tiene rol administrador y carece de verificación institucional. La contraseña local cifrada de H.4 coincide con su hash scrypt. El mismo correo existe en PostgreSQL local con una contraseña distinta. En Render se verificaron salud, inicio de sesión, perfil, acceso administrativo y renovación con HTTP 200. El cierre devolvió 204 y el token revocado devolvió 401. El registro remoto actual sigue deshabilitado. El mensaje observado en Android es compatible con usar la contraseña de desarrollo contra Render, aunque la prueba HTTPS no permite determinar qué se introdujo en el dispositivo.

Usa el backend de Render y el correo `admin@campusia.test`. La contraseña cifrada está en `credentials/h4-admin.secret`. Desde la raíz del repositorio, con el usuario de Windows que creó el archivo, puedes copiarla sin imprimirla.

```powershell
$secret = (Get-Content -Raw -LiteralPath 'credentials/h4-admin.secret').Trim() | ConvertTo-SecureString
try { Set-Clipboard -Value ([Net.NetworkCredential]::new('', $secret).Password) }
finally { $secret.Dispose() }
```

Pega la contraseña únicamente en CampusIA y vacía el portapapeles con `Set-Clipboard -Value ''`. Evita transferirla por mensajería o sincronizarla con un portapapeles compartido. Si la sesión inicia mediante HTTPS y falla solo en el cliente, revisa `EXPO_PUBLIC_API_URL` en la copia que ejecuta Metro. El almacenamiento seguro de sesión está separado por URL y la restauración consulta el perfil de la cuenta o renueva el token según corresponda.

## Probar en el dispositivo

En PowerShell, verifica los cambios locales de `C:\cia` antes de avanzar al candidato. Si Git detecta un conflicto, conserva los archivos y resuélvelo antes de continuar.

```powershell
git -c safe.directory=C:/cia -C C:/cia status --short -b
git -c safe.directory=C:/cia -C C:/cia switch --detach 1094a5d
Set-Location C:\cia
$env:EXPO_PUBLIC_API_URL = 'https://uns-campusia-validation.onrender.com'
npx.cmd expo start
```

Abre o recarga la aplicación de desarrollo instalada en el teléfono. Si usas USB y la aplicación busca Metro en el puerto 8081 del dispositivo, ejecuta `adb reverse tcp:8081 tcp:8081` en otra terminal. Los cambios de mapa son TypeScript y usan la versión nativa instalada. Las correcciones del backend se aplicarán cuando el candidato se despliegue con autorización. Conserva las carpetas nativas, las dependencias y las cachés existentes.

TypeScript pasó con `--noEmit --noUnusedLocals --noUnusedParameters`. La API de Render devolvió 456,15 m y una geometría `LineString` de 24 coordenadas para Puerta 1 → Segundo Baño Público. El verificador cartográfico pasó contra la misma API y confirmó la correspondencia de los 107 caminos. La comprobación de la geometría por HTTPS no verifica cómo se dibuja el marcador en el dispositivo.

La regresión aislada usó las nueve rutas del commit, comprobadas por hash contra la copia de QA. Pasaron 158 pruebas Pytest y 17 verificadores MJS. Se conservaron 19 pantallas, 429 PNG, cero ciclos y las 54 operaciones HTTP con huella OpenAPI `d17c725cafb68f056b5bae9037ca3c27f12ebcb218bac2ea004829a18f88a477`. La comparación cartográfica conservó las 34 ubicaciones, 107 caminos, 9 categorías, 14 edificios, 36 pisos, 140 ambientes, 313 aristas, 223 nodos y una componente. Puerta 1 → EPISI mantuvo 325,31 m.

En Android queda comprobar que la ruta Puerta 1 → Segundo Baño Público muestra el peatón desde el primer fotograma, avanza en el sentido correcto y permite pausar, reanudar, repetir y cerrar incluso fuera del campus. Verifica también que desaparece la advertencia de claves, que origen, destino, lugares y GPS siguen visibles y que salir de la vista previa conserva el historial y la restricción de navegación real fuera del campus.
