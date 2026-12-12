# CampusIA 1.0.1 · Candidato local

## I.4.2.3.C · Resultado del ensayo cartográfico

La sesión y el GeoJSON entregados tienen los mismos 273 elementos. El registro separado contiene las primeras 13 operaciones de la sesión de 196. Usando el historial completo, todos los identificadores afectados aparecen en alguna operación. Respecto a los 107 caminos vigentes y de `v1.0.0`, la propuesta contiene 120 caminos, con 32 altas, 20 modificaciones y 19 bajas. Además modifica las referencias 10, 15 y 16. El desplazamiento de la referencia 16 es de aproximadamente 5,08 m. La propuesta no incorpora polígonos nuevos.

El ensayo PostGIS/pgRouting construye aristas métricas en EPSG:32717 a partir de los vértices explícitos del GeoJSON y utiliza tablas temporales de una conexión local en una transacción que finaliza con `ROLLBACK`. Evita convertir un cruce visual en un empalme. La red vigente tiene 313 aristas, 223 nodos y una componente. El ensayo tiene 375 aristas, 351 nodos y 11 componentes. Con asociación al vértice más cercano, Puerta 1 queda separada de Acuicultura, ambos baños públicos, el Edificio de Judo, las Losas Deportivas y el Estadio. El diagnóstico geométrico señala 35 cruces sin vértice compartido y 13 extremos próximos a otro tramo. Estos datos permiten localizar puntos a revisar. Un cruce o un extremo próximo, por sí solo, carece de evidencia de paso peatonal.

| Desde Puerta 1 | API local vigente | Ensayo de la propuesta |
| --- | ---: | ---: |
| Puerta 2 | 751,05 m | 877,03 m |
| EPISI | 325,31 m | 309,62 m |
| Biblioteca Central | 201,51 m | 228,21 m |
| Comedor Universitario | 114,09 m | 155,22 m |
| IITA | 783,55 m | 774,73 m |

El ensayo utiliza vértices existentes y una asociación diagnóstica al más cercano. Las cifras no incluyen aproximaciones GPS y no son rutas candidatas para publicación. El tramo 103 tiene 711,50 m en el inventario vigente y 700,37 m en el borrador. Su extremo hacia Puerta 2 comparte un vértice con el camino 104. El camino 67 queda a 10,14 m de ese extremo. La diferencia de ruta de 126 m hacia Puerta 2 requiere comprobar el empalme peatonal real antes de promover el borrador. No se dedujo ninguna conexión con la avenida exterior.

**Estado de integración:** los archivos entregados quedan como fuente del borrador, intactos. El candidato usa la cartografía vigente. No existe una migración aplicable ni cambios persistentes que revertir. Tras confirmar los empalmes físicos, el siguiente candidato debe demostrar la conexión de todas las ubicaciones, conservar la correspondencia de identificadores y probar una migración con respaldo de las tablas cartográficas, ejecución transaccional y restauración del respaldo ensayada en una copia local antes de considerar Supabase.

```powershell
# Con el editor ejecutándose en el puerto 8765
$d = Join-Path $env:USERPROFILE 'Downloads'
node scripts/editor_cartografico/verificar_propuesta.mjs (Join-Path $d 'campusia-sesion (1).json') (Join-Path $d 'campusia-propuesta.geojson') (Join-Path $d 'campusia-registro.json')
$env:UNS_ENV = 'development'
$env:UNS_DB_HOST = '127.0.0.1'
$env:UNS_WRITE_HOST = '127.0.0.1'
.\.venv\Scripts\python.exe -m scripts.editor_cartografico.validar_borrador_postgis (Join-Path $d 'campusia-propuesta.geojson')
```

## I.4.3 e I.4.4 · Candidato móvil y API

- Mapa prioriza superficies, edificios y vegetación disponibles. La pista mixta y los senderos institucionales vigentes se ven como contexto discreto, con diferencias por zoom. En Ruta y Navegación se muestran referencias físicas y de catálogo alrededor del trazado, con la ruta calculada en azul y el GPS visualmente separado.
- Navegación reutiliza el cálculo GPS cuando la medición es reciente, coincide con el origen del cálculo y el proveedor GPS sigue en estado apto. Si debe adquirir una lectura, mantiene el trazado como vista de referencia sin avanzar el progreso. El resumen de llegada vuelve al mapa al finalizar, centrado en el destino.
- El inicio de sesión informa que la cuenta está inactiva solo con la contraseña correcta. Las pruebas locales usan una transacción reversible con cuentas sintéticas para los permisos de miembro, empleado y administrador. También se verificó la restauración y el modo invitado con las pruebas de sesión.
- Mimi conserva la interfaz, la integración privada y el híbrido. El catálogo público de OpenRouter anunció el modelo gratuito y su endpoint ZDR devolvió un proveedor a precio cero. El entorno local carece de una clave configurada y se probó con el híbrido. La inferencia real de CampusIA mediante OpenRouter sigue pendiente.

## I.4.5 · Validación y Android

TypeScript estricto, 161 pruebas Pytest aprobadas y 2 omitidas, 12 verificadores de frontend y API local, ensayo PostGIS y exportación JavaScript para Android aprobados. La exportación emitió un aviso de entorno de Node por `NO_COLOR` y `FORCE_COLOR`. El bundle fue generado correctamente. No hubo teléfono conectado para capturar Logcat o medir el renderizado nativo.

Para probar los cambios de API y de interfaz juntos, inicia FastAPI en la raíz del repositorio principal con la configuración local y mantén esa terminal abierta:

```powershell
$env:UNS_ENV = 'development'
$env:UNS_DB_HOST = '127.0.0.1'
$env:UNS_WRITE_HOST = '127.0.0.1'
$env:UNS_MIMI_OPENROUTER = '0'
.\.venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8019
```

En otra terminal, conecta Android por USB, comprueba la depuración y abre la compilación de desarrollo existente:

```powershell
$adb = Join-Path $env:LOCALAPPDATA 'Android/Sdk/platform-tools/adb.exe'
& $adb devices
& $adb reverse tcp:8019 tcp:8019
& $adb reverse tcp:8081 tcp:8081
Set-Location C:\cia
$env:EXPO_PUBLIC_API_URL = 'http://127.0.0.1:8019'
node node_modules/expo/bin/cli start --dev-client --localhost --port 8081
```

Para probar solo el candidato móvil con la API publicada existente, sustituye la URL de Metro por `https://uns-campusia-validation.onrender.com`. El cambio de autenticación está en el backend local. Quedan por comprobar en campo los empalmes y la franja peatonal entre puertas, inicio GPS desde una vista previa, recálculo y llegada, encuadre y rendimiento en MapLibre, fuente grande, teclado de Mimi y recuperación tras perder conexión.
