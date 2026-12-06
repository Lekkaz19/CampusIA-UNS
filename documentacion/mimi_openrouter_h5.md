# Mimi y OpenRouter en H.5

## Arquitectura

FastAPI sigue atendiendo a Android con el motor híbrido del Campus I. El evaluador de Python es el único flujo que inyecta el adaptador OpenRouter. Primero ejecuta la respuesta local. Si faltan fuentes, acciones o datos de ruta y la consulta pertenece al corpus sintético autorizado, el modelo puede proponer una interpretación estructurada. Las consultas sociales reconocidas y las solicitudes sensibles se resuelven localmente.

El esquema admite una intención conocida, destino, origen, parada y piso. Los nombres deben aparecer en la pregunta y resolverse contra el catálogo real. El modelo jamás selecciona identificadores, SQL ni herramientas ejecutables. Python decide si consulta una ficha, resuelve un ambiente, lista inventario o calcula una ruta. El contexto permanece local y conserva los identificadores y aclaraciones que el motor reconoce. El sistema mantiene los pisos referenciales y las llegadas aproximadas. Los avisos, GPS y proximidad siguen utilizando sus manejadores locales.

La recuperación utiliza el índice léxico en memoria del catálogo de PostgreSQL, sus alias y revisiones de fichas. En modo A, Python redacta la respuesta y devuelve las fuentes. En modo B, cuando la interpretación externa produjo una respuesta verificable, otra llamada escoge una apertura fija para ese texto público. Python conserva distancias, nombres, fuentes y datos íntegros. ScaleDown admite llamadas estructuradas. La redacción libre fundamentada requeriría un endpoint gratuito y ZDR distinto y una evaluación propia.

## Coste y privacidad

El adaptador verifica el modelo fijo con sufijo `:free` y sus precios, el endpoint concreto y su presencia en la lista ZDR. La solicitud establece `data_collection=deny`, `zdr=true`, `allow_fallbacks=false`, `require_parameters=true` y máximos de precio cero. Si el modelo de respuesta cambia o no existe confirmación de coste cero, descarta el resultado y detiene el adaptador para esa ejecución. Los errores HTTP de autenticación, facturación, permisos y cuota también detienen la ejecución externa. Una respuesta inválida, una espera agotada o un presupuesto agotado conservan la salida local. [Routing de proveedores](https://openrouter.ai/docs/guides/routing/provider-selection) · [ZDR](https://openrouter.ai/docs/guides/features/zdr) · [Límites](https://openrouter.ai/docs/api_reference/limits)

El evaluador solo acepta preguntas sintéticas enumeradas. Envía la pregunta de ese corpus para interpretar y, en modo B, una respuesta pública del caso sintético para elegir su apertura. Mantiene fuera de la solicitud el contexto completo, las posiciones GPS, los datos de cuenta, las credenciales de Supabase y los historiales. En esta fase ZDR se verificó mediante el catálogo de OpenRouter y el enrutamiento solicitado. Cualquier futura incorporación de conversaciones reales requiere una revisión de privacidad adicional y autorización.

La cuota propia almacena marcas de tiempo en `dist/fase-h/openrouter-h5-quota.sqlite3` y cuenta cada intento, incluso si falla. Limita a 36 solicitudes en 24 horas y 12 en 60 segundos, con reservas atómicas en el archivo. Cada adaptador admite una inferencia simultánea. Comparte el mismo archivo entre ejecuciones y evita abrir dos evaluadores sobre el mismo checkpoint. Al alcanzar un límite, vuelve a usar el comando cuando haya expirado la ventana correspondiente.

## Repetir la evaluación desde PowerShell

Desde la raíz, con el PostgreSQL de desarrollo configurado, ejecuta el híbrido sin clave.

```powershell
.\.venv\Scripts\python.exe -m scripts.evaluar_mimi_h5 --suite completa --mode local
```

Usa la misma cuenta de Windows que cifró el archivo DPAPI. La clave se carga en el proceso y se retira al terminar. Ejecuta primero la opción A y compara con B sobre la muestra fija.

```powershell
$secureKey = Get-Content -Raw -LiteralPath 'credentials/openrouter-mimi.secret' |
    ForEach-Object { ConvertTo-SecureString $_.Trim() }
try {
    $env:OPENROUTER_API_KEY = [Net.NetworkCredential]::new('', $secureKey).Password
    .\.venv\Scripts\python.exe -m scripts.evaluar_mimi_h5 --suite completa --mode A
} finally {
    Remove-Item Env:OPENROUTER_API_KEY -ErrorAction SilentlyContinue
    $secureKey.Dispose()
}
```

El modo externo requiere `--mode A` o `--mode B`. `--model` fija el identificador permitido. `--timeout` y `--max-tokens` configuran el adaptador. El endpoint ScaleDown excluye `max_tokens` de su petición porque la ruta ZDR declara solo `tools` y `tool_choice`. Los JSON de salida incluyen resultados por turno y permanecen fuera de Git. Una ejecución de la suite completa reaprovecha los casos ya evaluados en su muestra para el mismo modo y modelo. El modo B requiere `--suite muestra --mode B` para repetir la comparación fija.

Antes de una activación posterior, rota la clave previamente expuesta desde OpenRouter. Guarda la sustituta con `Read-Host -AsSecureString` y `ConvertFrom-SecureString` en el archivo ignorado de credenciales, verifica `--suite seleccion --mode A` y revoca la clave anterior. El motor híbrido sigue disponible cerrando el evaluador o ejecutándolo en modo local.

## Expo Go, Render y recuperación

Desde la raíz del proyecto, inicia Expo con la URL HTTPS ya validada. Esto prueba la interfaz H.5 y el motor híbrido que atiende en Render. Para probar el backend del árbol local desde Android, sustituye la URL por la dirección LAN o Tailscale de tu laptop e inicia FastAPI en esa red.

```powershell
fnm env --shell powershell | Out-String | Invoke-Expression
fnm use 24.23.0
$env:EXPO_PUBLIC_API_URL = 'https://uns-campusia-validation.onrender.com'
npx expo start --lan --port 8082
```

`render.yaml` ya fija plan Free, un worker, compilación desde `backend/requirements-hosted.txt`, TLS PostgreSQL con `verify-full` y certificado en `/etc/secrets/uns-db.crt`. Los roles de lectura y escritura se mantienen en la configuración existente. Para desplegar el código H.5 en modo híbrido, las variables adicionales requeridas en Render son **ninguna**. La clave y los parámetros del evaluador se utilizan solo en la terminal local. La activación pública requeriría aprobación, un presupuesto persistente entre reinicios de Render, verificación de un candidato apto, control de concurrencia y pruebas de privacidad y rendimiento en el servicio real.

El respaldo local previo a H.5 está en `dist/recuperacion-h5-20261206-092206`. Conserva el trabajo anterior de H.4. Para revertir H.5 localmente, recupera selectivamente `app/chat.tsx` y `backend/conversacion.py` desde ese respaldo y retira los archivos nuevos de H.5 después de revisar el diff. El evaluador y el adaptador usan las dependencias existentes y carecen de migraciones PostgreSQL.
