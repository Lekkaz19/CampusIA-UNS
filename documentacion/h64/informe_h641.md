# H.6.4.1 · Rendimiento y eficiencia

Rama local `h6/optimizacion-h641`. La aceptación manual de H.6.3 informada por el usuario quedó en `b529a5d` y en la etiqueta local `h6.3-estable`. La línea base instrumentada es `088dc9ca2d376f092cbbc954c7d53cb958419bfb` y el candidato medido, `76ecaba3146910eaf31298f304815d86d91847ef`.

## Cambios retenidos

- **Transferencia geográfica.** FastAPI comprime las respuestas grandes de mapa y ubicaciones públicas con gzip cuando el cliente lo admite. El JSON decodificado, sus geometrías y campos se conservan. Para `identity` o gzip con calidad cero, el servidor entrega la representación sin comprimir. El perfil, la sesión y otras rutas privadas quedan fuera de la compresión.
- **Recuperación híbrida de Mimi.** Los términos de los títulos y las normas vectoriales se calculan al refrescar el índice público. Cada consulta reutiliza esos datos bajo el mismo TTL y la misma función de puntuación. Las consultas por ficha se resuelven antes de vectorizar el texto. La regresión comprueba el orden de resultados, las fuentes, las acciones y las continuaciones.

Se revirtió la memoria temporal de puntuaciones del buscador porque el ensayo HTTP no mostró una mejora reproducible. La mediana del ensayo pasó de 5,124 a 6,291 ms. El aislamiento impide atribuir toda la variación al cambio y la prueba no justifica conservarlo. No se cambiaron las consultas SQL, el algoritmo de rutas, los umbrales GPS ni la configuración de conexión. Las tablas pequeñas y el coste observado tampoco justificaron nuevos índices.

## Comparación local

Las mediciones se hicieron en el mismo equipo, en el mismo clon y con catálogos equivalentes restaurados en clústeres QA separados. Cada operación HTTP tiene 30 muestras y cinco calentamientos excluidos. La tabla muestra medianas, salvo la fila que indica p95. [Metodología](metodologia_rendimiento.md) · [Línea base](metricas_antes.json) · [Candidato](metricas_despues.json) · [CSV completo](comparacion_rendimiento.csv)

| Métrica | Antes | Candidato |
| --- | ---: | ---: |
| Mapa, bytes transferidos | 51 041 | 9 791 |
| Ubicaciones, bytes transferidos | 13 321 | 2 590 |
| Mapa comprimido, ms HTTP | 8,389 | 13,092 |
| Mapa solicitado con identity, ms HTTP | 11,325 | 12,780 |
| Búsqueda, ms HTTP | 5,124 | 8,936 |
| Catálogo de edificios, ms HTTP | 3,071 | 4,144 |
| Ruta de referencia, ms HTTP | 7,713 | 7,610 |
| Validación GPS, ms HTTP | 7,268 | 9,659 |
| Ruta desde GPS, ms HTTP | 10,228 | 15,702 |
| Proximidad, ms HTTP | 8,612 | 12,103 |
| Avisos, ms HTTP | 2,755 | 4,275 |
| Mimi, ms HTTP | 15,062 | 21,537 |
| Mimi directo, ms | 4,522 | 4,075 |
| Recuperación de Mimi, ms | 0,108 | 0,029 |
| Recuperación de Mimi, p95 ms | 2,368 | 0,232 |
| Ciclo de inicio de FastAPI, ms, n=3 | 535,274 | 540,799 |
| Primera salud posterior al inicio, ms, n=3 | 9,472 | 9,205 |
| RSS tras serie HTTP, bytes | 75 464 704 | 75 780 096 |

El ahorro de bytes del mapa es una mejora medida. Su tiempo local aumentó y el beneficio en redes móviles sigue pendiente de medir. Mimi mejoró en recuperación interna y su HTTP total fue más lento en la ejecución retenida. Varias operaciones de control variaron aun sin cambios en su lógica. Los resultados no demuestran una mejora general de latencia. El arranque de FastAPI y la memoria tampoco muestran una mejora atribuible. [Consultas PostgreSQL](resultados_consultas_sql.md) · [Recursos y arranque en Render](recursos_y_memoria.md)

Se completaron 480 solicitudes medidas por ejecución, y 64 adicionales de carga moderada al mapa, con cero errores y cero timeouts en ambos conjuntos. Con cuatro trabajadores del generador, los 32 pedidos al mapa tardaron 851,798 y 549,108 ms. Es una observación local de un lote en cada ejecución. La prueba no estima capacidad en Render ni presión sostenida de memoria. RSS se mantuvo cerca de 80 MB bajo ese escenario.

## Frontend y alcance

Se revisaron la restauración de SecureStore, los providers, la consulta de avisos al montar, el debounce de búsqueda de 250 ms, cancelación de respuestas antiguas y caché de catálogo. El cliente Node verifica dos solicitudes en la primera carga de ubicaciones y categorías y cero al repetir con caché. Se mantuvieron esas políticas, la invalidación al editar y las fronteras de sesión. No se introdujo una caché de respuestas privadas.

El mapa conserva agrupación y recursos. GPS conserva el observador compartido y el ciclo en primer plano. Avisos conserva su frecuencia y la agrupación de actualizaciones concurrentes. Se decidió conservar la interfaz y la coordinación existentes porque las pruebas sintéticas no identificaron una mejora física comprobable. FPS, batería, arranque de la aplicación en Expo Go, recorridos reales, red móvil y arranque frío del candidato en Render quedan fuera de la medición local.

## Regresión del candidato

| Control | Resultado |
| --- | --- |
| Pytest | 148 aprobadas, 0 omitidas, 0 errores. Incluye las 147 anteriores y la prueba de compresión, negociación y exclusión de perfil. Permanece el aviso de deprecación de OpenTelemetry visto en H.6.3.5. |
| MJS | 14 aprobados. Incluyen sesión, cancelación, privacidad, buscador, Mimi, GPS sintético, avisos y dependencias. |
| Expo y TypeScript | Expo Doctor 20/20 y TypeScript estricto aprobado con Node 24.23.0 en el clon. |
| Exportación Android | 476 archivos, 3 477 250 bytes de Hermes y 9 395 653 bytes totales. Se conservó el conjunto de recursos y los tamaños de referencia H.6.3.5. El SHA-256 del binario Hermes difiere entre exportaciones. |
| Arquitectura | 19 pantallas, 2 layouts, 429 PNG y ningún ciclo estático detectado. |
| Contrato HTTP | 54 operaciones, OpenAPI SHA-256 `d17c725cafb68f056b5bae9037ca3c27f12ebcb218bac2ea004829a18f88a477`. |
| Cartografía | 34 ubicaciones, 107 caminos, 9 categorías, 14 edificios, 36 pisos, 140 ambientes, 313 aristas, 223 nodos y una componente. Puerta 1 → EPISI conserva 325,31 m y 20 tramos. |
| Huellas | Aristas `dc629139fc69930bf9c8cf534424f9d6` y nodos `56777b55f8d0921f4fb197196e8cdf79`. |

La regresión usó solo PostgreSQL y FastAPI locales. El asistente detuvo y eliminó sus clústeres temporales. El árbol de trabajo original conserva las modificaciones preexistentes de `tsconfig.json` y `documentacion/validacion_render_h3.md` fuera de los commits. Para probar el candidato desde el celular contra el backend local, usa la modalidad B del [protocolo Android](../h63/protocolo_android.md). Los comandos de regresión están en la [metodología](metodologia_rendimiento.md).

## Commits y continuidad

| Commit | Contenido |
| --- | --- |
| `088dc9c` | Benchmark reproducible en QA aislado |
| `f134c76` | Ensayo de reutilización de puntuaciones de búsqueda |
| `8eb0f40` | Precomputación del índice público de Mimi |
| `8dafb42` | Compresión pública negociada y prueba de contrato |
| `76ecaba` | Reversión del ensayo de búsqueda |

Siguen pendientes los recorridos GPS físicos y los 71 turnos de evaluación externa de OpenRouter. Para H.6.4.2, el siguiente bloque es aislar alternativas compatibles para las tres entradas moderadas de minimatch, con un commit reversible y repetición de Expo Doctor, exportación y verificadores. H.6.4.1 mantuvo Expo SDK 58 y el coste de servicios en S/ 0,00.
