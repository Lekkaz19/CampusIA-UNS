# UNS CampusIA · Mimi en la Fase G

## Diagnóstico y arquitectura

F.1 utilizaba normalización, coincidencia léxica y resolución de entidades sobre PostgreSQL. Las rutas y consultas espaciales ya se fundamentaban en PostGIS y pgRouting. La Fase G añade recuperación de fichas versionadas, referencias de varios turnos y composición de rutas. `POST /api/v1/asistente` conserva el contrato y añade fuentes opcionales y campos de contexto.

El frontend mantiene la huella de Mimi y `avatarSource`. El historial de pantalla se limita a 24 turnos en memoria. Si pasan 30 minutos sin una respuesta o el usuario cambia de cuenta, la consulta siguiente parte de un contexto nuevo. También se puede escribir «Empecemos de nuevo». La conversación sigue permitiendo reintentos y añade **Cancelar** para descartar la respuesta de una petición en curso. La cancelación del cliente no promete abortar una consulta SQL que el servidor ya está ejecutando.

| Módulo | Responsabilidad |
| --- | --- |
| `backend/lenguaje.py` | Normalización, alias, distancia de edición e intención. |
| `backend/mimi_dialogo.py` | Gramática composicional de origen, destino y paradas. Detección de solicitudes fuera de ámbito. |
| `backend/conversacion.py` | Contexto, desambiguación, herramientas de solo lectura y construcción de respuestas y acciones. |
| `backend/mimi_recuperacion.py` | Índice disperso en RAM y recuperación de fichas públicas. |
| `backend/mimi_modelo.py` | Adaptador optativo de Ollama para ordenar candidatos, con esquema estricto y destino fijo en loopback. |

NLP identifica qué pide el usuario. Un embedding representa un fragmento mediante un vector. En esta implementación, el vector combina términos y conceptos del campus ponderados por frecuencia inversa. La recuperación híbrida usa coseno y coincidencia con el título. El componente generativo compone una respuesta mediante plantillas y datos recuperados. Un LLM puede ordenar fichas candidatas mediante el adaptador, mientras que FastAPI valida la elección. Tool calling equivale a invocar una operación predefinida con argumentos validados. Indexar un catálogo y cambiar el vocabulario del dominio son tareas de recuperación y configuración.

## Base de conocimiento y fundamentos de las respuestas

La ingesta ejecuta una consulta de solo lectura. Usa 34 ubicaciones, sus categorías, alias, descripciones y referencias, 14 edificios y 140 ambientes con su vínculo y piso. La unidad de recuperación es la ficha. Cada fragmento lleva un identificador, título, tipo y huella de revisión. El índice guarda una fecha de reconstrucción en memoria y se actualiza al siguiente acceso después de 30 s. Las fichas ausentes dejan de ser recuperables en la reconstrucción. El umbral inicial para propuestas de recuperación es 0,22. Una coincidencia exacta o un código sigue pasando por el resolver del catálogo.

El índice no incluye PDFs técnicos, avisos dinámicos, coordenadas GPS personales, cuentas ni historiales. Los informes del proyecto y los documentos que carecen de autorización como fuente pública permanecen fuera de la base de conocimiento. Los pisos simulados se anuncian como referenciales. Los avisos vigentes, la cobertura y las rutas se consultan por sus herramientas al responder. El servidor devuelve fuentes con el identificador de ficha y su revisión. Si hay varios candidatos, Mimi pide elegir.

| Herramienta | Entrada | Resultado o límite |
| --- | --- | --- |
| Resolver ficha y alias | Texto del campus y tipo opcional | Ficha, candidatos ambiguos o ausencia de coincidencias. |
| Inventario | FID de edificio o contexto de lugar, piso opcional | Ambientes catalogados y referencia de piso. |
| Lugares y servicios cercanos | Referencia FID o GPS validado, radio y filtros | Distancia geográfica ordenada y lugares enlazados. |
| Avisos | Contexto, referencia o GPS, según el caso | Publicaciones vigentes. Se excluyen publicaciones de prueba en Mimi. |
| Rutas | Dos FID con conexión o GPS válido y destino | Distancia de red calculada por pgRouting, tiempo estimado y llegada exterior. |
| Itinerario | Origen, parada intermedia y destino | Dos recorridos verificables y total. Cada acción abre su tramo como ruta existente. |

Un resultado recuperado o un mensaje del usuario se trata como datos. El modelo local recibe únicamente términos compartidos con los títulos públicos candidatos, los títulos y sus FID de ficha. La respuesta del modelo queda limitada a uno de esos identificadores. FastAPI decide si hay ruta y qué acciones devolver. El asistente no incorpora herramientas para SQL libre, comandos, escrituras, roles ni historiales. Las medidas GPS se usan solo en FastAPI para resolver la consulta. La API marca las respuestas privadas del asistente con `Cache-Control: no-store`.

## Hardware y alternativas

Equipo comprobado con Windows 11 Pro, Intel Core i7‑1065G7 de 4 núcleos y 8 hilos, 8 GB de RAM y NVIDIA MX350 de 2 GiB. El controlador reportó 1.890 MiB de VRAM libres al medir. La memoria RAM disponible osciló entre aproximadamente 148 y 337 MiB durante el diagnóstico, con cerca de 586 GB libres en disco. La primera muestra de procesos mostró unos 150 MiB de memoria residente agregada para PostgreSQL y 140 MiB para Node. No había un proceso de inferencia. La GPU y el controlador se detectaron con `nvidia-smi`; la aceleración de Ollama quedó sin ensayo. PostgreSQL no ofrece `pgvector` en esta instalación.

| Alternativa | Evaluación y decisión |
| --- | --- |
| Índice disperso de dominio con Python 3.11 | Selección activa. Funciona con el catálogo pequeño y admite español de CampusIA mediante conceptos, alias y coincidencia léxica. No requiere pesos ni servicio adicional. |
| Qwen2.5 de 0,5 B con Ollama | Candidato optativo `qwen2.5:0.5b-instruct`, Q4_K_M, manifiesto `a8b0c5157701`, 398 MB y licencia Apache‑2.0. El modelo declara soporte multilingüe y JSON. Sus pesos, el runtime y el contexto compiten por memoria que actualmente está ocupada. Quedó sin descarga ni medición de inferencia. |
| llama.cpp con GGUF cuantizado | Runtime MIT. Ofrece control de cuantización, CPU y aceleración. Requiere binario compatible y un modelo GGUF probado. Útil para una evaluación futura comparable. |
| Sentence Transformers con multilingual‑e5‑small | Modelo MIT con vectores de 384 dimensiones. Alternativa de recuperación multilingüe que requiere pesos y runtime de inferencia. Quedó como comparación documental. |
| pgvector | Alternativa si crece el catálogo y se instala y mide la extensión. La búsqueda directa evita una migración en esta fase. |

Fuentes oficiales. [Qwen2.5 0.5B](https://ollama.com/library/qwen2.5%3A0.5b-instruct) · [Salida estructurada de Ollama](https://docs.ollama.com/capabilities/structured-outputs) · [llama.cpp](https://github.com/ggml-org/llama.cpp) · [Multilingual E5 Small](https://huggingface.co/intfloat/multilingual-e5-small)

El adaptador optativo se habilita con `UNS_MIMI_OLLAMA=1` **en el entorno del proceso** y usa `127.0.0.1:11434`. Tiene máximo de cuatro candidatos, 768 tokens de contexto, 48 de salida, una consulta simultánea y timeout de socket de 2 s. Se probó con respuestas controladas válidas, identificadores ajenos, campos extra y servicio caído. Si falla, mantiene la recuperación local. Para producción gratuita, el modo activo requiere solo la API y la base de CampusIA. Verifica presupuesto de memoria, tiempo de actividad, HTTPS y condiciones antes de seleccionar un proveedor. Mantén la inferencia en loopback.

## Perfil y verificación

**Perfil → Configurar alertas** abre una ventana con importancia, eventos, mantenimiento, comunicados y los radios de 50, 100 y 200 m. El interruptor principal afecta únicamente a la activación. Cambiarlo mantiene la altura de la tarjeta, conserva las preferencias por cuenta o visitante y se apoya en los permisos existentes. La demostración se retiró. La detección automática conserva los parámetros de F.1.

```powershell
.\.venv\Scripts\python.exe -m pytest backend/tests/test_mimi_g.py -q
.\.venv\Scripts\python.exe -m scripts.evaluar_mimi_g
.\.venv\Scripts\python.exe -m scripts.verificar_gps_http
```

La evaluación G usa `documentacion/corpus/prueba_independiente_g.json`. El corpus anterior permanece disponible y permite comparar intenciones, destinos, acciones y abstenciones. La regresión cartográfica comprueba la ruta Puerta 1 → EPISI y las huellas del grafo. La validación de navegación peatonal, permisos, desplazamiento y Atrás en Android sigue siendo física.

La primera ejecución del corpus nuevo aprobó 17/20 turnos. El comando «Ubícame» se trataba como parte del nombre. La corrección de esa familia de verbos permite pasar 20/20 turnos en 11 conversaciones. Esa segunda ejecución registra una regresión del corpus ya revisado. El corpus anterior conservó 32/32 intenciones, 12/14 destinos, 19/21 acciones y 6/6 abstenciones. Sus errores de destino y acción se mantienen en `dist/evaluacion-g-base.json`.

La medición HTTP se hizo en la laptop durante otras comprobaciones del proyecto. El primer acceso que construyó el índice tomó 1.837,12 ms. En 20 solicitudes por grupo, recuperación en caliente obtuvo mediana de 34,07 ms y p95 de 39,83 ms. La ruta compuesta por origen y destino obtuvo 56,04 ms y 506,05 ms. La consulta simple con ficha obtuvo 38,54 ms y 93,52 ms. Los tiempos incluyen FastAPI y PostgreSQL. Quedan pendientes las mediciones de un LLM real y de Android sobre la red móvil.

Durante la comprobación remota, el proceso principal de Metro marcó 337 MiB y Uvicorn 61 MiB de memoria residente en una muestra. Son mediciones de procesos bajo carga de desarrollo. No hubo consumo atribuido a inferencia neuronal, que quedó desactivada.

Para probar desde Android, abre Expo Go con el mismo Tailscale y escribe «¿Dónde queda Sistemas?», «¿Qué salones tiene?» y «¿Cuáles están en el segundo piso?». Prueba luego «Desde Puerta 1 hasta EPISI pasando por Biblioteca Central». En Perfil, cambia el radio, apaga y vuelve a activar alertas y comprueba que se conserva. El supervisor se inicia con el comando remoto existente y recibe `-PuertoApi 18010 -PuertoExpo 18011` en este equipo.

Punto de recuperación previo en `dist/recuperacion-g-20261205-171937`. Esta fase utiliza el esquema existente y las dependencias ya instaladas. Coste de servicios contratados de S/ 0.00.
