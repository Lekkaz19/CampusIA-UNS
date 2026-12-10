# Consultas PostgreSQL

Se midieron planes reales de ocho consultas de lectura en QA. Para cada operación se conservan los nodos observados, la planificación, ejecución y los bloques leídos en los JSON de métricas. Se midieron además mediante HTTP los endpoints compuestos de GPS, ruta GPS, proximidad, perfil y Mimi.

| Área | Hallazgo y decisión |
| --- | --- |
| Catálogo y búsqueda | El buscador carga candidatos públicos desde PostgreSQL y reutiliza el índice publicado por el proceso. Las búsquedas activas también dependen del ranking en Python. Las subconsultas de alias y asociaciones existen sobre tablas pequeñas. Se midieron los planes sin cambios de SQL. |
| Edificios y ambientes | El endpoint de ambientes hace consultas separadas para cabecera, pisos y ambientes. Una consulta agregada podría ahorrar viajes en red remota. El coste observado en QA y el riesgo de cambiar orden o vacíos no justificaron modificarlo. |
| Mapa | El mapa completo necesita las geometrías públicas y la transformación a EPSG:4326. El plan de caminos examina el conjunto de 107 registros. La optimización retenida ocurre después de construir la respuesta, en la transferencia HTTP. |
| Rutas y GPS | Se conservaron las consultas PostGIS y pgRouting, las orientaciones, las distancias y los umbrales. Los tiempos HTTP incluyen el procesamiento espacial y la serialización. |
| Avisos | La vista vigente pudo medirse con el conjunto operativo vacío de QA. No se extrapola su plan a campañas con un volumen de publicaciones distinto. |
| Sesión, favoritos e historial | El perfil se midió autenticado y el aislamiento de actividad se verificó en regresión. Se mantuvieron las escrituras, consultas e invalidaciones existentes y no se compartieron respuestas privadas en caché. |
| Mimi | Se reutilizan términos de títulos y normas de vectores del corpus público durante la vida de la instantánea de 30 segundos. La consulta de recuperación mantiene el orden y el criterio de puntuación. |

Los escaneos secuenciales y ordenamientos de estas tablas pequeñas no bastan para justificar índices nuevos. Las mediciones no separan todos los operadores internos de GPS, proximidad, sesión o Mimi. Quedan fuera las consultas de escritura y los planes con datos operativos de producción.
