# I.4.4.A · Integración alojada preparada

I.4.3.A quedó aceptada en `8cf86b4`. Sus pruebas físicas quedan pendientes del APK candidato independiente.

## Diagnóstico de solo lectura

| Comprobación | Local | Supabase |
| --- | --- | --- |
| PostgreSQL | 17.11 | 17.12 |
| PostGIS | 3.6.2 en public | 3.3.7 en extensions |
| pgRouting | 4.0.1 en public | 3.4.1 en extensions |
| Red vigente | 107 caminos, 34 referencias, 313 aristas, 223 nodos | Iguales conteos |

Las cinco tablas geográficas comparadas coinciden en columnas, tipos, restricciones, índices y dependencias registradas. El lector puede ejecutar las funciones espaciales y de rutas necesarias. El escritor conserva sus permisos de aplicación y carece de escritura en las tablas del grafo. `anon` y `authenticated` carecen de acceso efectivo a las tablas consultadas. Se autenticaron los dos roles mediante Session Pooler con `sslmode=verify-full`. El tramo hasta PostgreSQL reportó SSL activo para ambos.

Al comparar las aristas por ID, coinciden los extremos y las geometrías binarias. Los costos de 283 aristas difieren por precisión de punto flotante, con un máximo de aproximadamente 4×10⁻¹³ m. La migración fija las huellas del entorno alojado para detectar cambios posteriores al respaldo. Un ensayo SQL de solo lectura con las extensiones alojadas reconstruyó **420 aristas, 352 nodos, una componente y 34 referencias**. Obtuvo **285,11 m** a EPISI y **737,70 m** a Puerta 2.

Render respondió por HTTPS con salud 200 y base disponible. Devuelve todavía 325,31 m a EPISI y 751,05 m a Puerta 2. Swagger y OpenAPI devolvieron 404. Capacidades indicó registro público habilitado en validación. Perfil, favoritos y resumen administrativo devolvieron 401 sin sesión. El estado exacto de despliegue automático, el SHA activo, Data API y las variables efectivas de Mimi requieren revisión en sus paneles. No se invocó OpenRouter. El código conserva las restricciones de cuenta y cuota de Mimi, y la migración no toca sus intentos. [Conexiones PostgreSQL en Supabase](https://supabase.com/docs/guides/database/connecting-to-postgres) · [Despliegues manuales en Render](https://render.com/docs/deploys)

## Respaldo y ensayos

El respaldo válido está en `credentials/i44a-20261213-033046/`, protegido por ACL y excluido de Git. Consiste en cinco CSV de una misma transacción de solo lectura y un manifiesto con SHA-256, columnas y conteos. Incluye 107 caminos, 313 aristas, 223 nodos, 34 enlaces y 34 pares `fid,geom`. `pg_dump` pidió acceso a secuencias que el lector no tiene. El formato CSV evita elevar privilegios y mantiene intactas las secuencias. Los archivos `.backup` incompletos de esos intentos no forman parte de la recuperación.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/respaldo-cartografia-alojada.ps1
```

El comando refresca el diagnóstico, crea y comprueba un respaldo nuevo, y genera `migracion/01_aplicar_a299dde54113.sql` y `migracion/02_revertir_a299dde54113.sql` dentro de esa carpeta. El importador verificó las cinco copias byte por byte en tablas temporales locales. Los dos SQL se ejecutaron en un clúster local aislado con las filas del respaldo y se compararon 14 rutas antes de aplicar, después de aplicar y tras revertir. Se probó la compatibilidad HTTP del cliente antiguo, el modo de mantenimiento y el cliente de revisión correcta. La prueba alojada de compatibilidad espacial fue de solo lectura.

El script completo generó además un segundo respaldo comprobado en `credentials/i44a-20261213-033918/`.

## Orden de ejecución después de la aprobación

1. En Render, registrar el SHA desplegado, mantener Auto-Deploy desactivado y verificar los valores efectivos de `UNS_ENV`, `UNS_PUBLIC_REGISTRATION`, `UNS_MIMI_OPENROUTER` y las restricciones de Mimi. Verificar que Data API siga desactivada en Supabase. No rotar roles ni certificados durante este cambio.
2. Publicar y desplegar manualmente el candidato aprobado de FastAPI con `UNS_CARTOGRAPHY_CUTOVER=1` y `UNS_CARTOGRAPHY_REVISION` ausente. Esperar que Render confirme la sustitución de la instancia anterior. Comprobar salud 200 y rutas y Mimi con 503. Autenticación y los servicios no cartográficos deben seguir disponibles.
3. Ejecutar de nuevo el respaldo de solo lectura. Guardar la ruta del directorio, el manifiesto y el SHA desplegado. Validar que sigue habiendo 107 caminos y 34 referencias. Usar el SQL generado en ese mismo directorio.
4. Conectar mediante el Session Pooler y TLS verificado usando el servicio protegido `campusia_h_owner`, con un rol propietario de las tablas. Ejecutar el SQL de aplicación una sola vez. El lote comprueba huellas anteriores, referencias, 127 caminos, 420 aristas, 352 nodos, una componente y las rutas de control antes del commit. Solo modifica la red y las coordenadas de las referencias 10, 15 y 16.

```powershell
$respaldo = (Resolve-Path 'credentials/i44a-AAAAmmdd-HHmmss').Path
$pg = 'C:\Program Files\PostgreSQL\17\bin\psql.exe'
& $pg -X -v ON_ERROR_STOP=1 -d 'service=campusia_h_owner' -f (Join-Path $respaldo 'migracion\01_aplicar_a299dde54113.sql')
```

5. En Render, guardar `UNS_CARTOGRAPHY_REVISION=a299dde54113` y desactivar `UNS_CARTOGRAPHY_CUTOVER` en la misma actualización. Desplegar el mismo SHA de FastAPI. Confirmar por HTTPS que una solicitud antigua sin cabecera recibe 409 en rutas y Mimi. Con `X-CampusIA-Cartography: a299dde54113` deben funcionar el mapa, las rutas, GPS y proximidad. Confirmar 285,11 m y 737,70 m y la revisión de respuesta. Probar cuentas, favoritos y avisos con las cuentas autorizadas.
6. Al preparar el APK candidato en su fase autorizada, fijar `EXPO_PUBLIC_API_URL=https://uns-campusia-validation.onrender.com` y `EXPO_PUBLIC_CARTOGRAPHY_NETWORK=a299dde54113`. Mantener `EXPO_PUBLIC_CARTOGRAPHY_PREVIEW` ausente. La versión 1.0.0 conserva el acceso a cuenta. Las funciones que dependen de la red quedan bloqueadas hasta actualizar el cliente.

## Reversión

Volver primero al modo de mantenimiento con la revisión de Render ausente y verificar 503 en rutas. Ejecutar `02_revertir_a299dde54113.sql` mediante el mismo servicio propietario. Recupera las tablas respaldadas dentro del esquema privado, restaura las tres coordenadas y retira la revisión. Si el respaldo interno no está disponible, cargar los cinco CSV verificados en tablas temporales tipadas y recuperar la red en una transacción con las mismas restricciones de origen. El ensayo local sirve para comprobar el contenido antes de una recuperación. Confirmar otra vez 107 caminos, 313 aristas, 223 nodos, 34 enlaces y las distancias anteriores. Retirar el modo de mantenimiento únicamente después de comprobar la red previa. Los usuarios, sesiones, claves, roles, favoritos, avisos y cuota de Mimi quedan fuera de la migración y la reversión.

```powershell
& $pg -X -v ON_ERROR_STOP=1 -d 'service=campusia_h_owner' -f (Join-Path $respaldo 'migracion\02_revertir_a299dde54113.sql')
```

## I.4.4.B · Verificación del 15 de diciembre de 2026

Render completó los dos despliegues del commit `6217dad`. El mantenimiento devolvió 503 en rutas, mapa, proximidad y Mimi. Salud y capacidades de cuenta siguieron disponibles. Se aplicó una vez el SQL del respaldo protegido `credentials/i44a-20261215-212822/`. Tras la activación, HTTPS confirmó la revisión `a299dde54113`, 127 caminos, 34 referencias y 409 para solicitudes de rutas antiguas. Supabase confirmó 420 aristas, 352 nodos, una componente y ambas distancias de referencia.

Por HTTPS se comprobó la validación GPS, la proximidad de lugares y avisos, el listado de avisos, y el inicio y cierre de sesión con los tres roles de prueba. Perfil, favoritos y preferencias respondieron para cada rol. El resumen administrativo estuvo disponible para el administrador y se rechazó para el miembro. El registro rechazó un correo existente y creó una cuenta sintética de miembro cuya sesión se cerró. La cuenta sintética queda registrada en validación.

Mimi respondió mediante el híbrido. Una consulta elegible con la cuenta administrativa quedó sin reserva externa. Se corrigió un defecto que enviaba el proveedor del identificador de cuenta como parámetro SQL en vez del identificador resuelto. El catálogo confirmó la ruta gratuita ZDR. Una única inferencia directa con la corrección y la cuota compartida devolvió una interpretación válida, con 520 tokens y costo cero. Queda pendiente comprobar el mismo flujo desde Render tras desplegar la corrección y confirmar en Logs `mimi modo=A`. Las pruebas focalizadas dieron 22 aprobadas y una omitida por requerir credenciales del clúster local de QA.

### Inferencia con cuentas registradas

En Render, añadir `UNS_MIMI_AUDIENCE=registered` y conservar `UNS_MIMI_OPENROUTER=1`, `UNS_MIMI_MODE=A`, `UNS_MIMI_MODEL=scaledown/toolcall:free`, `UNS_MIMI_DAILY_LIMIT=36`, `UNS_MIMI_CONCURRENCY=1` y `UNS_MIMI_TIMEOUT=8`. Mantener `UNS_CARTOGRAPHY_REVISION=a299dde54113` y el mantenimiento desactivado. La lista de administradores sigue aplicándose a la revisión privada si se habilita. `UNS_MIMI_REVIEW` puede quedar ausente o en `0`. La clave existente permanece como secreto.

La inferencia externa recibe únicamente preguntas canónicas elegibles. El contexto, las coordenadas y el texto libre se utilizan localmente. OpenRouter devuelve una interpretación y FastAPI redacta la respuesta con los datos públicos del catálogo y el grafo. Invitados, consultas ya resueltas localmente, respuestas externas sin respaldo y fallos del proveedor usan el motor híbrido. La cuota admite hasta 36 intentos por 24 horas en total, ocho por cuenta y una inferencia concurrente.

Una prueba local de FastAPI en modo de validación conectada a Supabase y OpenRouter devolvió `X-CampusIA-Mimi: openrouter` a un miembro. El modelo interpretó una pregunta en español sobre el Comedor y FastAPI devolvió su ubicación registrada. La inferencia usó 476 tokens, tardó aproximadamente 6 s en el proveedor y costó cero. La respuesta de seguimiento con «Y cómo llego desde Puerta 1» conserva el destino y calcula 225,43 m mediante el motor híbrido. Cada respuesta de Mimi identifica su origen con `X-CampusIA-Mimi: openrouter` o `hibrido`. Queda pendiente repetir una consulta elegible por HTTPS en Render con la configuración actualizada.
