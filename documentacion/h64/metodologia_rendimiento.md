# Metodología de rendimiento H.6.4.1

El benchmark usa un clúster PostgreSQL desechable por ejecución. Restaura las doce tablas autorizadas y aplica las migraciones de desarrollo. Las cuentas son sintéticas. Los procesos escuchan en loopback. Se comparan dos SHA en el mismo clon Windows x64, equipo, catálogo y modo de aplicación. Las versiones usadas fueron Python 3.11.9, PostgreSQL 17.11, PostGIS 3.6.2 y pgRouting 4.0.1. Los comandos requieren una terminal con FNM y el entorno Python del [clon QA](../h63/entorno_qa.md).

```powershell
fnm env --shell powershell | Out-String | Invoke-Expression
fnm use 24.23.0
.\.venv\Scripts\python.exe -m scripts.pruebas.qa_h635 --pg-bin 'C:\Program Files\PostgreSQL\17\bin' --evidencia dist/qa-perf.json --solo-rendimiento --rendimiento dist/perf.json
```

Ejecuta el comando en cada SHA con nombres de salida distintos. La suite completa se ejecuta con el mismo asistente al omitir `--solo-rendimiento` y `--rendimiento`. Desde la raíz, el comparador genera un CSV con los SHA en la cabecera.

```powershell
.\.venv\Scripts\python.exe -m scripts.pruebas.comparar_rendimiento_h641 documentacion/h64/metricas_antes.json documentacion/h64/metricas_despues.json dist/comparacion_h641.csv
```

- HTTP loopback con conexión reutilizada. Cada operación registra 30 muestras después de 5 calentamientos. Se mide latencia extremo a extremo de loopback, bytes del JSON decodificado y bytes del cuerpo HTTP transferidos. La latencia de red externa se mantiene aparte.
- SQL de lectura con `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)`. Se descarta la primera de 31 muestras por consulta. La evidencia resume el plan, lectura de bloques, planificación y ejecución, sin guardar parámetros.
- Se miden tres ciclos de arranque de FastAPI con un proceso Python ya cargado. La importación se registra por separado como una muestra de ese proceso. No son tres arranques de procesos independientes ni mediciones del bundle Metro.
- Mimi usa cuatro consultas sintéticas de la regresión existente para las mediciones directas, con 5 calentamientos y 30 repeticiones. Se distingue la recuperación del tiempo total. La serie HTTP mide una consulta de ruta. Las mediciones están agregadas por operación.
- Carga moderada de 32 solicitudes al mapa por escenario, con 1 y 4 trabajadores del generador de carga. FastAPI conserva un único proceso. RSS se toma desde Windows en el proceso que contiene el servidor y el cliente Python de pruebas.
- Reporte de latencia con mínimo, mediana, p95 de rango más cercano y máximo. Los tres arranques se analizan sin p95. Los resultados de PostgreSQL y HTTP no se mezclan.
- Las solicitudes y las pruebas del cliente Node verifican los flujos sin reemplazar una medición de Expo Go, FPS, batería, cámara o GPS real.

La instrumentación es local y registra métricas, no texto privado, coordenadas, credenciales ni tokens. Render y OpenRouter quedan fuera de la carga de prueba.
