# Evaluación de Mimi en H.5

La fase comenzó en la revisión local `06aa5fb`, con cambios aprobados de H.4 en acceso, sesiones, avisos y vista previa. Se respaldó el árbol antes de editar y se conservaron esos cambios. Los resultados indexados por caso están en `dist/fase-h/mimi-h5`.

## OpenRouter y modelos observados

La clave autenticó mediante `GET /key`. La cuenta reportó plan gratuito y 50 solicitudes diarias de modelos gratuitos. La primera inferencia fue una consulta sintética sobre Biblioteca Central. Respondió ScaleDown con intención de ubicación, la entidad literal correcta, 467 tokens y coste informado de USD 0.

El catálogo mostró las variantes gratuitas `scaledown/toolcall:free`, `google/gemma-4-26b-a4b-it:free`, `google/gemma-4-31b-it:free`, `liquid/lfm-3-1.7b:free`, `baidu/ernie-5.5-flash-preview:free`, `particle-ai/particle-1:free`, `recursive/flint-v1.1:free`, `~recursive/flint-latest:free` y variantes Nemotron Super VL, Lightning, Ultra y Nano Omni. Los identificadores y precios del catálogo pueden cambiar. [Modelos gratuitos de OpenRouter](https://openrouter.ai/collections/free-models)

| Candidato | Compatibilidad observada | Resultado |
|---|---|---|
| `scaledown/toolcall:free` | Endpoint `scaledown/us`, gratuito, ZDR y herramientas estructuradas | Único candidato ejecutado |
| `google/gemma-4-26b-a4b-it:free` | Salida estructurada y precio cero, sin endpoint compatible en la lista ZDR consultada | Excluido |
| `liquid/lfm-3-1.7b:free` | Precio cero y salida estructurada, sin endpoint compatible en la lista ZDR consultada | Excluido |

Se reservaron 36 solicitudes de inferencia en el registro local, incluida la primera comprobación. Se contabilizaron 17 564 tokens en las respuestas registradas. El coste de inferencia reportado fue USD 0,00 y el de servicios contratados S/ 0,00. Al cierre, `/key` reportó 24 de 50 solicitudes usadas y 26 disponibles. Su contador puede actualizarse con retraso. El límite operativo local agotó su ventana de 24 horas durante la suite completa A.

## Resultados

| Conjunto | Híbrido | Modo A | Modo B |
|---|---:|---:|---:|
| Selección, 5 turnos | 2/5 | 3/5 | — |
| Muestra fija H.5, 21 turnos | 15/21 | 20/21 | 20/21 |
| Subconjunto H.5 evaluado en A, 41 turnos | 23/41 | 40/41 | — |
| Corpus H.5 local, 112 turnos | 65/112 | — | — |
| G.2 independiente, 14 turnos | 8/14 | — | — |

El corpus contiene 102 consultas de un turno y cinco grupos de dos turnos. Cubre variantes informales, erratas, ubicaciones, aulas, laboratorios, pisos, rutas, itinerarios, proximidad, avisos, ambigüedad, peticiones sin datos e intentos de inducir al asistente a salir de su ámbito. La regresión existente y la selección de modelos se ejecutan aparte. Algunas preguntas habituales de navegación y contexto repiten formulaciones anteriores. El conjunto fue reservado para esta evaluación, con independencia parcial respecto de regresiones históricas.

El acierto automático requiere el texto esperado. Para aulas ficticias exige además una abstención sin fuentes. Es una rúbrica de cribado. Registra conjuntamente respuesta, intención, herramienta, destino, origen, parada, distancia, fuentes y latencia por turno. Se revisaron individualmente los casos que cambiaron en el subconjunto externo. Queda pendiente una anotación ciega de exactitud factual, manejo de ambigüedad, naturalidad y completitud y un desglose cuantitativo por campo. Las tasas de G.2 y del corpus H.5 completo corresponden a preguntas distintas.

En la muestra fija se recuperaron consultas a Sistemas, Comedor y pisos del Pool de Aulas con fichas reales, además de un itinerario de 435,33 m por Biblioteca Central. «Nos estamos viendo» siguió interpretándose como saludo. «Buen día, ¿cómo andas?» alcanzó el criterio textual con una respuesta de ayuda, aunque la naturalidad fue limitada. El recuento de pisos mantiene la etiqueta referencial. En las salidas mejoradas revisadas se conservaron nombres, fuentes y distancias del sistema. Esto aporta evidencia sobre esos casos, con auditoría factual integral pendiente. Los fallos y respuestas originales son reproducibles desde el checkpoint.

El modo A obtuvo la misma puntuación que B en los 21 turnos compartidos con ocho llamadas frente a doce. Los 40 aciertos sobre 41 son evidencia parcial. Quedan 71 turnos del corpus para el modo A, con distribución adicional pendiente. Para completar la evaluación usa el mismo comando cuando se libere la cuota. La evidencia actual favorece A para continuar las pruebas sintéticas y mantener el híbrido como política de producción.

## Rendimiento

| Medición | Muestras | Mediana | p95 | Máximo |
|---|---:|---:|---:|---:|
| Recuperación del catálogo en frío, local | 1 | 32,61 ms | — | 32,61 ms |
| Recuperación en caché, local | 30 | 1,29 ms | 1,46 ms | 1,50 ms |
| Análisis de intención local | 30 | 0,07 ms | 0,08 ms | 2,02 ms |
| Itinerario con resolución, herramienta y respuesta, local | 30 | 4,57 ms | 7,95 ms | 50,40 ms |
| HTTP de salud, bucle local | 30 | 2,38 ms | 4,95 ms | 43,51 ms |
| Híbrido, corpus completo | 112 | 6,85 ms | 41,70 ms | 289,60 ms |
| Modo A, subconjunto ampliado de 41 turnos | 41 | 8,00 ms | 1381,10 ms | 2258,30 ms |
| Modo A, muestra fija | 21 | 3,80 ms | 832,70 ms | 1381,10 ms |
| Modo B, muestra fija | 21 | 4,40 ms | 1607,10 ms | 1766,70 ms |

En la muestra fija, la llamada de interpretación en A tuvo una mediana de 757,5 ms y un máximo de 1375 ms. Las cuatro llamadas adicionales de presentación en B tuvieron una mediana de 687,5 ms y un máximo de 938 ms. Esos tiempos incluyen red y servicio OpenRouter. El tiempo de red externo y la ejecución aislada del renderizado de texto quedan sin medición separada. El proceso local que reunió FastAPI y el cliente de prueba usó 77,02 MiB de memoria residente. Es una referencia de Windows, sin extrapolación a Render. El arranque en frío permanece como referencia H.3 de 22,97 s, con aproximadamente 20 s observados por el usuario en Android.

## Recuperación y siguiente comparación

La búsqueda actual utiliza recuperación léxica e identificadores verificados. Para una comparación semántica local, Multilingual E5 Small y Multilingual MiniLM L12 v2 producen vectores de 384 dimensiones. Un vector de 384 valores float32 consume 1536 bytes. La memoria del codificador y su latencia en CPU son los costes principales a medir. La evaluación documental permite priorizar E5 para recuperación consulta–pasaje; su calidad en CampusIA queda por medir. Se conservó el índice existente y se evitó incorporar dependencias, modelos descargados o pgvector en esta fase. [Multilingual E5 Small](https://huggingface.co/intfloat/multilingual-e5-small) · [Multilingual MiniLM](https://huggingface.co/sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2)

## Regresión y cartografía

Pasaron TypeScript, Expo Doctor (20 de 20), la exportación Android y 101 pruebas de pytest, incluidas 12 pruebas del adaptador. También pasaron las verificaciones de sesión, proximidad, catálogo, avisos, calendario de Lima, inventario por piso y navegación con FastAPI local. Las 24 consultas HTTP de ruta GPS sintética dieron mediana de 9,81 ms y p95 de 12,44 ms.

La base mantuvo 34 ubicaciones, 107 caminos, 9 categorías, 14 edificios, 36 pisos, 140 ambientes, 313 aristas, 223 nodos y una componente conectada. La ruta Puerta 1 → EPISI verificó 325,31 m y 20 tramos. Las huellas de aristas y nodos fueron `dc629139fc69930bf9c8cf534424f9d6` y `56777b55f8d0921f4fb197196e8cdf79`.

Para preparar H.6, completar primero la muestra externa por estratos y la revisión factual, realizar una prueba física de navegación y Mimi con la aplicación actualizada, y decidir con una autorización explícita si se publica el código local de H.4 y H.5. La activación externa pública lleva una decisión propia. El APK definitivo queda fuera de H.5.
