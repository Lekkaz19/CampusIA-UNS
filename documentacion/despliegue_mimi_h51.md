# H.5.1 · Validación privada de Mimi en Render

## Estado y funcionamiento

La API `POST /api/v1/asistente` conserva la interfaz actual. Expo envía a FastAPI el token opaco de la sesión si existe. FastAPI verifica que la sesión esté activa y que el usuario tenga rol administrador y un UUID incluido en la configuración privada. Primero intenta resolver con el híbrido. Las respuestas con fuentes, rutas, acciones de aclaración, un itinerario que solo pide origen y los actos sociales reconocidos permanecen locales.

Para usar el modo A, la pregunta debe corresponder a una frase sintética aprobada en `backend/mimi_hosted.py`. Puede escribirse de manera natural en la interfaz habitual. Variaciones de mayúsculas, tildes y puntuación se aceptan mediante normalización. Otras frases siguen usando el híbrido. El proveedor recibe la frase canónica del código, con exclusión del mensaje original, las acciones, los identificadores, el contexto completo y el GPS. La respuesta es únicamente una propuesta estructurada. FastAPI valida los fragmentos de texto, resuelve las referencias contra PostgreSQL y ejecuta las herramientas locales.

El código fija ZDR, `data_collection=deny`, precio máximo cero, `require_parameters=true`, proveedor `scaledown/us` y deshabilita el cambio de proveedor. Si cambia el modelo o el coste informado, falta elegibilidad, se agota la cuota o el proveedor falla, la conversación conserva la respuesta híbrida. Un error definitivo como 429 detiene el uso externo en ese proceso. Las conexiones de lectura y de sesión se liberan antes de esperar a OpenRouter. Los logs del servicio contienen únicamente el modo aplicado y tiempos, sin texto ni cuentas. [Controles de enrutamiento de OpenRouter](https://openrouter.ai/docs/guides/routing/provider-selection)

## Cuota y migración incremental

`backend/migrations/009_mimi_quota.sql` agrega una tabla aparte en el esquema operativo. Registra el ID del intento, el instante UTC, el vencimiento de la reserva activa y, para administradores, un hash de su UUID para el límite individual. Conserva 36 intentos por cada 24 horas móviles, 12 por minuto, 8 diarios y 2 por minuto por administrador y una solicitud externa concurrente. La reserva es atómica mediante transacción y bloqueo en PostgreSQL. La concesión de concurrencia vence si un proceso termina a mitad de la solicitud. La fila cuenta hasta salir de la ventana, incluso si la llamada falla.

El script `scripts/preparar_cuota_mimi.py` lee el SQLite local en modo de solo lectura y genera SQL idempotente bajo `dist/fase-h/` con las marcas históricas. El archivo no incluye preguntas ni credenciales. El contador compartido reside en PostgreSQL porque Render Free puede suspender el servicio y carece de disco persistente. [Render Free](https://render.com/docs/free)

### Orden tras autorización específica

1. Detén los evaluadores y el servicio privado de la laptop. Regenera la importación justo antes del cambio usando `..venvScriptspython.exe -m scripts.preparar_cuota_mimi`. Confirma el número de filas esperado. Al preparar H.5.1 fueron 36.
2. Con la conexión del propietario ya validada mediante Session pooler y `sslmode=verify-full`, aplica `backend/migrations/009_mimi_quota.sql` y después `dist/fase-h/importar-cuota-mimi.sql`, con `psql -X -v ON_ERROR_STOP=1 -f <archivo>`. Conserva el certificado y el procedimiento de contraseña de H.2. Ejecuta `SELECT count(*) FROM campusia.mimi_intentos;` y verifica que los instantes originales y el recuento coincidan. El lector de catálogo y los roles de Data API carecen de acceso a la tabla.
3. Crea `dist/fase-h/openrouter-shared-required` para impedir que las herramientas locales vuelvan a SQLite. Antes de ejecutar un evaluador, configura `UNS_MIMI_SHARED_QUOTA_FILE` con la ruta del archivo local protegido y excluido de Git que contiene `UNS_WRITE_HOST`, `UNS_WRITE_PORT`, `UNS_WRITE_NAME`, `UNS_WRITE_USER` y `UNS_DB_SSLROOTCERT`. Carga la contraseña DPAPI del escritor únicamente en `UNS_MIMI_SHARED_QUOTA_PASSWORD` para ese proceso. Se utiliza la conexión TLS del rol escritor para la cuota y se conserva la base local para las respuestas evaluadas.
4. Autoriza y publica el conjunto revisado de H.4/H.5/H.5.1. En Render ejecuta **Deploy a specific commit** con `UNS_MIMI_OPENROUTER=0`. Verifica salud, login, alertas, catálogo y ruta de referencia. Conserva Auto-Deploy apagado.
5. Después de validar el primer despliegue, rota la clave. Configura los secretos y el administrador autorizado. La activación del interruptor privado requiere una operación posterior autorizada. Si hay problemas, fija `UNS_MIMI_OPENROUTER=0` y usa la opción **Save and deploy** para aplicar la variable. Si falla la versión, selecciona el commit anterior conservando la tabla y su historial.

### Ejecutar el evaluador con la cuota compartida

Desde la raíz del proyecto, usa los archivos DPAPI locales y el archivo de conexión de la cuota. Para evitar dos presupuestos con la misma clave, conserva el marcador de cuota compartida. El SQLite histórico sigue disponible como respaldo de las marcas originales.

```powershell
$mimiKey = ConvertTo-SecureString (Get-Content -Raw 'credentials/openrouter-mimi.secret').Trim()
$mimiWriter = ConvertTo-SecureString (Get-Content -Raw 'credentials/supabase-campusia-writer.secret').Trim()
try {
    $env:OPENROUTER_API_KEY = [Net.NetworkCredential]::new('', $mimiKey).Password
    $env:UNS_MIMI_SHARED_QUOTA_FILE = (Resolve-Path 'credentials/campusia-quota.env').Path
    $env:UNS_MIMI_SHARED_QUOTA_PASSWORD = [Net.NetworkCredential]::new('', $mimiWriter).Password
    .\.venv\Scripts\python.exe -m scripts.evaluar_mimi_h5 --suite completa --mode A
} finally {
    Remove-Item Env:OPENROUTER_API_KEY, Env:UNS_MIMI_SHARED_QUOTA_FILE, Env:UNS_MIMI_SHARED_QUOTA_PASSWORD -ErrorAction SilentlyContinue
    $mimiKey.Dispose()
    $mimiWriter.Dispose()
}
```

## Variables exactas de Render

| Variable | Valor |
|---|---|
| `UNS_MIMI_OPENROUTER` | `0` en el primer despliegue. `1` solo después de autorización y migración. |
| `UNS_MIMI_MODE` | `A` |
| `UNS_MIMI_MODEL` | `scaledown/toolcall:free` |
| `UNS_MIMI_DAILY_LIMIT` | `36` |
| `UNS_MIMI_TIMEOUT` | `8` segundos por petición al proveedor |
| `UNS_MIMI_CONCURRENCY` | `1` |
| `UNS_MIMI_ADMIN_IDS` | UUID exacto del administrador autorizado. Obtenerlo tras autorización desde su perfil o con `SELECT id FROM campusia.usuarios WHERE correo = 'admin@campusia.test' AND rol = 'administrador' AND activo;`. El código acepta una lista separada por comas. |
| `OPENROUTER_API_KEY` | Clave nueva en Environment, únicamente en el servidor. |

HTTPS, el certificado de Supabase en `/etc/secrets/uns-db.crt`, los roles existentes, TLS verificado, Render Free, un worker y Auto-Deploy apagado se conservan. El modo privado y las restricciones ZDR están fijados en código.

### Rotación y entrada segura

Crea una clave nueva desde el mismo proyecto de OpenRouter y mantén los controles sin facturación. Guarda el nuevo valor cifrado por DPAPI desde la cuenta de Windows que ejecutará el evaluador. Mantén el interruptor de Render en cero mientras introduces la clave.

```powershell
$newMimiKey = Read-Host 'Nueva clave de OpenRouter' -AsSecureString
try {
    $newMimiKey | ConvertFrom-SecureString |
        Set-Content -LiteralPath 'credentials/openrouter-mimi.secret' -Encoding Ascii
    Set-Clipboard -Value ([Net.NetworkCredential]::new('', $newMimiKey).Password)
} finally {
    $newMimiKey.Dispose()
}
```

Pega el contenido directamente en `OPENROUTER_API_KEY` en Render y vacía el portapapeles con `Set-Clipboard -Value ''`. Si Windows tiene historial de portapapeles activado, quita esa entrada del historial también. Valida la nueva clave con el evaluador compartido y revoca personalmente la anterior una vez comprobada la sustitución. No uses la clave expuesta para el servicio alojado.

## Android y regresión

Inicia Expo Go con `EXPO_PUBLIC_API_URL=https://uns-campusia-validation.onrender.com`, sin la variable `EXPO_PUBLIC_MIMI_TEST_URL` de la prueba anterior. Inicia sesión con el administrador permitido y escribe «¿En qué zona queda el comedor de la UNS?». El híbrido considera ese caso elegible para A. Para contrastar, prueba «Onta la biblio» y una consulta de pisos seguida por «Y qué aulas hay en el tercero». La validación de seguridad debe repetir las consultas como visitante, miembro y empleado y comprobar que solo el administrador autorizado puede generar consumo. El modo A aplicado se distingue en los logs con `mimi modo=A`.

Se conserva el resultado histórico de 40/41 frente a 23/41. Los 71 turnos restantes se reanudan con el mismo checkpoint y se reportarán como una cohorte posterior a los cambios generales de diálogo. La verificación del modelo al 6 de diciembre confirmó `scaledown/us`, ZDR y precio cero. La cuota local seguía en 36/36. El portal del proveedor mostró 14 de 50 disponibles y gasto diario de USD 0,00.

Verificación local: 109 pruebas de pytest, TypeScript, Expo Doctor 20/20 y exportación del bundle Android. Pasaron las comprobaciones de sesión, catálogo, avisos, proximidad y navegación sintética. La prueba de la migración aislada confirmó los permisos del rol escritor, el bloqueo concurrente y la continuidad del contador al crear una nueva instancia. La ruta Puerta 1 → EPISI conserva 325,31 m y 20 tramos, con 313 aristas, 223 nodos y una componente conectada en el grafo.

## Publicación y preparación de H.6

Archivos de H.4 para revisar conjuntamente: acceso y estados de sesión, cliente de cuenta, autenticación, gestión y editor de avisos, componentes de tarjetas y paneles, vista previa y scripts de cuentas. Archivos de H.5/H.5.1: chat y cliente API, motor conversacional, adaptadores, cuota, migración, scripts de evaluación e importación, pruebas, `render.yaml`, `backend/.env.example` y documentación. El respaldo previo se encuentra en `dist/recuperacion-h51-20261206-095335`. `dist/`, archivos cifrados, bases de datos, certificados locales y entornos privados quedan fuera de Git.

Para H.6, medir arranque frío y caliente de Render desde Android y revisar la latencia contra la referencia histórica de 22,97 s en frío. Verificar que la deduplicación de catálogo y el estado de sesión funcionen después de cambios de red. Medir memoria real de Render con un worker y comparar con la referencia local previa de 77 MiB. Revisar dependencias bloqueadas, fallos de GPS y conectividad, el flujo de recuperación y el modo de mapa con catálogo/GeoJSON antes de decidir un proveedor cartográfico independiente. El futuro APK requiere revisión del identificador y permisos Android, firma y pruebas en Android físico sobre HTTPS.
