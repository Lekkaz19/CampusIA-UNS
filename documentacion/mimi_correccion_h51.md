# Corrección conversacional H.5.1

## Diagnóstico de la versión desplegada

Se reprodujeron las consultas por HTTPS como visitante para garantizar cero inferencias externas. Las cuatro consultas incorrectas coinciden con el comportamiento desplegado. En esa revisión, OpenRouter solo podía recibir las diez frases sintéticas preaprobadas, y solo tras autenticación, elegibilidad local y reserva de cuota. Ninguna de las cuatro variantes entra en esa lista al normalizar. Sus fallos corresponden al flujo híbrido.

| Consulta | Causa |
|---|---|
| Distancia entre Sistemas y la segunda puerta | La intención de distancia se detectaba, pero faltaba la estructura «entre … y …» y el prefijo «Dime la». Se intentaba buscar ambos lugares como una sola entidad. «Segunda puerta» ya era un alias de Puerta 2. |
| En qué zona queda el. Comedor. | La puntuación ya se normalizaba. El extractor no quitaba «en qué zona queda», de modo que el buscador exigía palabras ajenas al nombre. |
| Onta la bibluo | Se entendía la expresión de ubicación y se perdía la abreviatura. La expansión de alias requería «biblio» exacto. |
| Cuandi demoro caminando de Sistemas a la puerta uno | Se reconocía la señal de tiempo y no el interrogativo defectuoso. El analizador de tramos no consumía el prefijo y el buscador terminaba con dos entidades dentro de una sola consulta. |

La consulta de Biblioteca, el recuento de pisos, la continuación sobre el tercero y la despedida se resuelven localmente. El salón de redes también se comprueba con el texto UTF-8 literal y el catálogo de ambientes. La reconstrucción corresponde al texto facilitado. La atribución de las solicitudes históricas concretas de Android requiere el registro de Render correspondiente. El espacio de trabajo no concede acceso al panel ni a la clave cargada allí. En los logs alojados, `mimi modo=A` indica una propuesta aplicada y `mimi respaldo=hibrido` una tentativa privada sin resultado verificado. Las consultas resueltas localmente salen antes de esos mensajes.

La clave DPAPI de la laptop autenticó la consulta de metadatos. OpenRouter devolvió el endpoint `scaledown/us`, ZDR, herramientas estructuradas y precios cero. Reportó 36 de 50 solicitudes usadas y consumo diario de USD 0,00. Supabase conservó 36 intentos activos, cero reservas y ninguna marca de consumo por administrador. Esa comprobación no valida que la clave que guardaste en Render sea la misma. La verificación del panel consiste en revisar `UNS_MIMI_OPENROUTER`, modo, modelo, UUID autorizado y la presencia del secreto, sin copiar su contenido. Busca advertencias de configuración inválida. No se envió ninguna inferencia externa durante el diagnóstico.

## Qué cambia localmente

- El análisis de recorridos admite formas como «entre … y …», verbos de solicitud y destinos u orígenes parciales. Conserva ambos extremos y usa el cálculo peatonal existente. Los ordinales de puertas se resuelven con las equivalencias públicas del catálogo.
- La extracción separa «dónde queda», «en qué sector se encuentra» y otras introducciones del nombre que debe buscarse. El índice combina coincidencias exactas, prefijos, flexión simple y distancia de edición. Una abreviatura puede expandirse cuando tiene una sola corrección de un paso. Los candidatos próximos conservan la confirmación por aclaración.
- Una petición sin interpretación pasa a `no_comprendida`. Una ubicación sin coincidencias pide otro nombre. Una consulta incompleta conserva el estado de origen o destino pendiente. Las fichas priorizan la referencia física registrada y ofrecen consultar el mapa cuando falta. El texto convierte etiquetas descriptivas a una capitalización legible y preserva los códigos con guion y las siglas.
- La revisión privada informa si se aplicó modo A o si se devolvió la respuesta híbrida por falta de una propuesta externa verificable. Los flujos de chat habituales conservan su interfaz y el respaldo automático.

## Revisión sintética privada por turno

La ruta nueva solo se registra funcionalmente cuando coinciden `UNS_MIMI_OPENROUTER=1` y `UNS_MIMI_REVIEW=1`, con el modo A y el UUID de administrador autorizados. La primera petición verifica la sesión, filtra el texto contra una gramática y vocabulario de lugares públicos, y devuelve el texto exacto que se enviaría. El administrador lo lee y lo confirma con un segundo POST que lleva solo una referencia aleatoria, válida dos minutos, de un solo uso y ligada a esa cuenta. El servidor no envía contexto, GPS, identificadores, cabeceras ni historial a OpenRouter. La revisión permanece en memoria mientras está pendiente y se invalida cuando se genera otra para la misma cuenta. El texto de revisión no se registra en logs.

La gramática permite componer preguntas inéditas sobre los nombres públicos incluidos. El filtro rechaza texto fuera del vocabulario, correos, coordenadas, números sueltos, credenciales e instrucciones ajenas. La lista de vocabulario es deliberadamente conservadora. Algunas erratas que el híbrido entiende no pasan la revisión externa. El chat normal conserva su comportamiento y la evaluación de corpus mantiene sus checkpoints históricos.

## Pruebas

Pasaron 126 pruebas de pytest. La verificación focalizada del flujo de revisión y conversación pasó 27 pruebas tras agregar la comprobación del respaldo al fallar el proveedor. Las preguntas nuevas contrastaron distancias con la API real de rutas y fichas con el catálogo. Se verificó, por ejemplo, «Cuantp tardo a pie de la segunda puerta hasta la biblioteca» (736,11 m) y la aclaración entre las dos puertas ante «Dónde queda la puerta». La regresión GPS preservó 313 aristas, 223 nodos y una componente conectada.

La revisión se probó con un proveedor simulado y PostgreSQL local real. La confirmación, el resultado de modo A y el respaldo se comprobaron en ese entorno. La inferencia remota de preguntas inéditas queda pendiente por la cuota de 36/36 y por la autorización de despliegue.

### Cómo probar tras una autorización de despliegue

Además de los valores de [la guía H.5.1](despliegue_mimi_h51.md), configura `UNS_MIMI_REVIEW=1` en el entorno privado solo cuando el código actualizado esté alojado. Los endpoints son `POST /api/v1/asistente/revision` y `POST /api/v1/asistente/revision/confirmar`. La prueba requiere que se haya liberado al menos una reserva de cuota. Este ejemplo conserva la interfaz habitual y utiliza PowerShell como herramienta de revisión administrativa.

```powershell
$api = 'https://uns-campusia-validation.onrender.com/api/v1'
$secret = Read-Host 'Contraseña de la cuenta administrativa de validación' -AsSecureString
try {
    $login = Invoke-RestMethod -Method Post -Uri "$api/auth/login" -ContentType 'application/json' -Body (
        @{correo='admin@campusia.test'; clave=[Net.NetworkCredential]::new('', $secret).Password} | ConvertTo-Json -Compress
    )
    $headers = @{Authorization = "Bearer $($login.token)"}
    try {
        $question = Read-Host 'Escribe únicamente una pregunta sintética sobre el campus'
        $preview = Invoke-RestMethod -Method Post -Uri "$api/asistente/revision" -Headers $headers -ContentType 'application/json; charset=utf-8' -Body (
            @{mensaje=$question} | ConvertTo-Json -Compress
        )
        Write-Host $preview.texto
        if ((Read-Host 'Escribe AUTORIZO si este es el texto sintético que quieres enviar') -ceq 'AUTORIZO') {
            $result = Invoke-RestMethod -Method Post -Uri "$api/asistente/revision/confirmar" -Headers $headers -ContentType 'application/json' -Body (
                @{revision=$preview.revision} | ConvertTo-Json -Compress
            )
            $result.modo
            $result.respuesta.texto
        }
    } finally {
        Invoke-RestMethod -Method Post -Uri "$api/auth/salir" -Headers $headers | Out-Null
    }
} finally {
    $secret.Dispose()
    Remove-Variable login,headers,secret -ErrorAction SilentlyContinue
}
```

Para dejar solo el modo de diez casos, aplica `UNS_MIMI_REVIEW=0`. Para volver completamente al híbrido, aplica `UNS_MIMI_OPENROUTER=0`. Ninguno de los dos cambios requiere borrar cuotas o modificar el catálogo.
