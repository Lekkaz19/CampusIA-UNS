# I.1.3 — Identidad, navegación y recuperación administrativa

El usuario validó físicamente en I.1.2 la bienvenida, el acceso a la pantalla de inicio de sesión, el registro en Render y las funciones de usuario registrado. La prueba de ingreso administrativo en Android permanece pendiente.

## Identidad y navegación

- `app/index.tsx` recupera el pin rojo sobre el círculo blanco de H.6.5. Conserva el fondo rojo, los anillos animados, la adaptación a movimiento reducido, los textos, los estados de servicios e inicialización y los botones Comenzar y Continuar.
- `assets/identidad/` contiene los PNG de 1024 × 1024 para el lanzador, el primer plano adaptativo y la versión monocromática. Se usa la composición del símbolo de referencia aportado por el usuario. `app.json` conserva la configuración del fondo rojo adaptativo y el identificador `pe.edu.uns.campusia`. Los cambios del icono instalado se aplicarán en I.3.
- `app/_layout.tsx` utiliza `anchor: 'index'` en el stack raíz. `app/(tabs)/_layout.tsx` conserva `backBehavior="history"` sin declarar un ancla para las pestañas. El acceso sigue apuntando explícitamente a `/(tabs)/map` y la bienvenida conserva la ruta raíz. Se mantiene la elección explícita de visitante y la restauración de sesiones.

## Rotación de la credencial de validación

El procedimiento queda disponible en `scripts/administracion/rotar-admin-validacion.ps1`. Ejecútalo desde la raíz del repositorio con el mismo usuario de Windows que guardó `credentials/supabase-campusia.secret`. La operación requiere autorización explícita en la terminal mediante la palabra `ROTAR`. Introduce dos veces una contraseña nueva de 12 a 128 caracteres cuando PowerShell lo solicite. Usa una contraseña única que puedas guardar en tu gestor y autofill desde Android.

```powershell
powershell.exe -NoProfile -File .\scripts\administracion\rotar-admin-validacion.ps1
```

PowerShell mantiene la entrada oculta y prepara `credentials/h4-admin-pendiente.secret` con DPAPI antes de contactar a la base. Python usa las reglas de contraseña y el hash scrypt de FastAPI. Se conecta únicamente a Supabase de validación mediante `sslmode=verify-full` y exige TLS en el tramo interno del pooler. Una transacción bloquea la fila del correo exacto, confirma que sea una cuenta administrativa activa, actualiza la contraseña, y revoca las sesiones de ese identificador. El correo, identificador, rol y estado permanecen intactos.

Tras confirmar por HTTPS el ingreso en Render, el perfil, el permiso administrativo y el cierre de la sesión de prueba, el script reemplaza `credentials/h4-admin.secret` y conserva una copia anterior cifrada de recuperación. El hash cambiado y las sesiones revocadas hacen que la contraseña anterior deje de servir. Ningún archivo de credenciales forma parte de Git.

Si se interrumpe el proceso después de preparar el archivo cifrado, ejecuta la verificación de recuperación. Este modo comprueba si la contraseña pendiente funciona por HTTPS antes de convertirla en la credencial vigente. Si falla, conserva ambos archivos hasta determinar si la transacción se confirmó.

```powershell
powershell.exe -NoProfile -File .\scripts\administracion\rotar-admin-validacion.ps1 -RecuperarPendiente
```

Después de la rotación, abre CampusIA en Android, confirma que Metro apunta a Render e ingresa con `admin@campusia.test` y la nueva contraseña de tu gestor. Comprueba que el panel de administración abra. La sesión de desarrollo almacenada anteriormente puede requerir volver a autenticarse.

## Actualizar el worktree Android

```powershell
git -c safe.directory=C:/cia -C C:/cia status --short -b
git -c safe.directory=C:/cia -C C:/cia switch --detach i1/mapa-independiente
Set-Location C:\cia
$env:EXPO_PUBLIC_API_URL = 'https://uns-campusia-validation.onrender.com'
npx.cmd expo start
```

Si Git advierte que el cambio afectaría archivos locales, conserva esos archivos y resuelve el conflicto antes de cambiar de commit. Recarga la compilación de desarrollo instalada para verificar la bienvenida, el acceso, el mapa y el botón Atrás con el historial de pestañas. Verifica en Metro que las dos advertencias indicadas ya no aparecen.

## Validación

Pasaron TypeScript estricto con comprobación de variables y parámetros sin uso, los verificadores MJS de sesión y arquitectura, cuatro pruebas Pytest focalizadas del procedimiento de rotación y el análisis de sintaxis de PowerShell. Los tres PNG tienen 1024 × 1024 píxeles y el primer plano adaptativo y la máscara monocromática tienen fondo transparente. Render respondió con la base disponible y `registro_publico: true`. La rotación alojada, el ingreso administrativo en el teléfono y la confirmación visual de la navegación siguen pendientes. No se generó un APK.
