# UNS CampusIA API

API de solo lectura para el catálogo y la red peatonal del Campus I. Requiere Python 3.11 y la base restaurada `uns_campusia_dev` con PostGIS y pgRouting.

## Fase E · Sesiones de navegación

La migración aditiva `006_navegacion.sql` crea `campusia.navegaciones` y concede al rol de escritura los permisos de lectura, inserción y actualización sobre esa tabla de desarrollo.

```powershell
$psql = Join-Path $env:ProgramFiles 'PostgreSQL\17\bin\psql.exe'
& $psql -h 127.0.0.1 -U postgres -d uns_campusia_dev -W -v ON_ERROR_STOP=1 -f backend\migrations\006_navegacion.sql
```

| Endpoint autenticado | Operación |
| --- | --- |
| GET /api/v1/auth/navegaciones | Lista las sesiones de la cuenta actual |
| PUT /api/v1/auth/navegaciones/{session_id} | Registra el UUID y el FID del destino conectado |
| PUT /api/v1/auth/navegaciones/{session_id}/fin | Guarda llegada aproximada, finalización manual o cancelación |

El cierre utiliza bloqueo de fila. Repetir un inicio con el mismo destino o un cierre con el mismo estado es idempotente. Los endpoints registran destino, tiempos, distancia aproximada redondeada a 10 m y número de recálculos. Rechazan campos adicionales como coordenadas. Las posiciones que consulta el motor GPS son efímeras. Los invitados guardan su propio historial en el dispositivo.

Para revertir la aplicación, restaura sus archivos desde el punto de recuperación local y conserva la tabla con sus datos. El volcado previo al cambio está en `dist/recuperacion-e-20261204-200834/esquema-campusia.sql`. La prueba de cuentas usa una transacción que se revierte al finalizar.

## Inicio local

Desde la raíz del proyecto, en PowerShell:

```powershell
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend\requirements-dev.txt
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\backend\configurar-postgres.ps1
.\.venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

Si ya existe `.venv`, usa su intérprete. El script de PostgreSQL se usa una sola vez sobre la base de desarrollo. Pide la contraseña administrativa con entrada oculta, crea el rol `uns_campusia_api` y escribe una contraseña aleatoria en `backend/.env`. El archivo queda excluido de Git. Si el rol ya fue gestionado por otra persona, configura la conexión tomando `backend/.env.example` como plantilla. Las variables del proceso tienen precedencia. El pool abre entre una y cuatro conexiones. El rol puede consultar las tablas utilizadas por la API y ejecutar la función de recorrido.

Swagger está en `http://127.0.0.1:8000/docs` y su esquema en `http://127.0.0.1:8000/openapi.json`.

## Endpoints

| Método y ruta | Datos |
|---|---|
| GET /api/v1/health | Estado del servicio y comprobación de PostgreSQL |
| GET /api/v1/ubicaciones | Catálogo de ubicaciones con alias y edificios asociados |
| GET /api/v1/ubicaciones/{fid} | Ficha por FID geográfico |
| GET /api/v1/categorias | Categorías del catálogo |
| GET /api/v1/edificios | Edificios y FID asociados, con lista vacía cuando no hay vínculo |
| GET /api/v1/edificios/{id}/ambientes | Edificio e inventario por piso, con indicación de piso simulado |
| GET /api/v1/buscar?q=EPISI | Ubicaciones, alias, edificios y ambientes. La opción `limite` acepta de 1 a 100. `tipo` filtra por `ubicacion`, `edificio` o `ambiente`. `grupo` explora las categorías de la interfaz y permite omitir `q`. La búsqueda reconoce alias, abreviaciones y errores frecuentes |
| POST /api/v1/asistente | Recibe `mensaje` y `contexto` opcional. Devuelve texto, contexto actualizado, acciones y distancia real cuando tiene ambos puntos. |
| GET /api/v1/mapa | FeatureCollection GeoJSON de ubicaciones y caminos. Con `caminos=false` devuelve solo ubicaciones |
| GET /api/v1/rutas?origen=2&destino=10 | Ruta por FID, distancia total y por tramo en metros, GeoJSON orientado de origen a destino |

La geometría se transforma a EPSG:4326 y las posiciones GeoJSON se expresan como longitud y latitud. Las ubicaciones de llegada son aproximadas y el inventario conserva el campo `piso_simulado`. La tabla de accesos físicos está vacía. El mapa publica puntos y caminos del respaldo. Los edificios se entregan como catálogo con sus asociaciones disponibles.

Las rutas reutilizan `ruta_entre_ubicaciones`. El total usa todos los pasos, mientras que la geometría usa solo los segmentos con línea. Un par asociado al mismo nodo devuelve distancia cero y geometría nula con estado `nodo_compartido` o `mismo_destino`. Un FID inexistente, sin asociación o sin recorrido devuelve 404. Las entradas inválidas devuelven 422. Los fallos de conexión en ejecución se exponen con 503 sin incluir detalles de credenciales ni SQL.

## Pruebas

```powershell
.\.venv\Scripts\python.exe -m pytest backend\tests -q
```

### Fase D · geolocalización y rutas desde coordenadas

El entorno verificado usa Node.js 24.23.0, npm 11.21.3, Expo SDK 58, `expo-location` 58.0.24, Python 3.11.9, PostgreSQL 17.11, PostGIS 3.6.2 y pgRouting 4.0.1. El catálogo verificado contiene 34 ubicaciones, 107 caminos, 9 categorías, 14 edificios, 36 pisos y 140 ambientes. La red contiene 313 aristas y 223 nodos en una sola componente. Los costes positivos de ambos sentidos coinciden con las longitudes de las aristas. Las geometrías operativas están en EPSG:32717 y las respuestas GeoJSON en EPSG:4326. El esquema no contiene un polígono validado del Campus I.

| Parámetro | Valor inicial | Uso |
| --- | --- | --- |
| `UNS_GPS_MAX_ACCURACY_M` | 20 m | Precisión horizontal mínima para considerar una posición apta. |
| `UNS_GPS_MAX_AGE_S` | 45 s | Antigüedad máxima de la medición. El servidor tolera hasta 8 s de adelanto de reloj. |
| `UNS_GPS_MAX_SNAP_M` | 18 m | Distancia máxima al punto proyectado. Se comprueba también la distancia más la incertidumbre hasta 23 m con los valores iniciales. |
| `UNS_GPS_MAX_ACCESS_M` | 30 m | Proximidad a accesos del catálogo conectados a la red. |
| `UNS_GPS_COVERAGE_M` | 45 m | Radio provisional para distinguir cercanía a la red de una posición fuera de cobertura. |

Configura estas variables en el entorno del proceso y ajusta los controles correspondientes en `src/features/navigation/gpsModel.ts` al cambiar la política del cliente. Los valores son conservadores para espacios peatonales y se ajustarán con mediciones en campo. La cercanía geométrica puede cruzar obstáculos sin representar una conexión transitable. Si hay proyecciones distintas a distancias similares, la API devuelve `ambigua`.

La API usa `ST_Transform`, `ST_DWithin`, `ST_LineLocatePoint`, `ST_LineInterpolatePoint` y `ST_LineSubstring`. Orienta el segmento respecto a `source` y `target`, computa las dos salidas virtuales según `cost` y `reverse_cost` y ejecuta Dijkstra dirigido. Usa costes parciales proporcionales a la fracción y suma longitudes de las geometrías para la distancia de red. Une los tramos orientados en orden. Proyecta sobre el nodo cuando la fracción queda a 15 cm de su extremo. No hay inserciones en la topología. El escaneo de proximidad sobre 313 aristas se midió localmente antes de considerar un índice GiST. En 24 solicitudes a Uvicorn en la misma máquina, la ruta GPS obtuvo 6,59 ms de mediana y 11,60 ms de p95. Esta medición no incluye red móvil ni adquisición de señal.

- `POST /api/v1/geolocalizacion/validar` recibe latitud, longitud, precisión horizontal y hora con zona. Devuelve calidad, cobertura, conexión al camino y acceso cercano si corresponde.
- `POST /api/v1/rutas/coordenadas` añade `destino`. Devuelve GeoJSON orientado, llegada exterior, distancia de red, separación inicial, total aproximado, tiempo estimado y tramos. `origen_no_apto` y `sin_ruta` son estados de negocio con HTTP 200. Un destino inexistente devuelve 404. Datos inválidos o un destino desconectado devuelven 422. Una caída de PostgreSQL devuelve un error sin detalles SQL.
- `POST /api/v1/asistente` admite una medición efímera para consultas de ruta. Un origen explícito o el punto manual compartido tiene prioridad. El contrato de rutas manuales permanece disponible.
- `PUT /api/v1/auth/recorridos-gps` y `DELETE /api/v1/auth/recorridos-gps/{destino}` gestionan vistas previas por cuenta. `GET /api/v1/auth/recorridos` añade `modo` y usa origen nulo para GPS. La migración aditiva guarda destino, fecha y distancia redondeada, sin posición, rumbo, altitud o trazado.

Ejemplo reproducible en PowerShell. El punto sale del catálogo y la hora se genera en el momento de la consulta.

```powershell
$api = 'http://127.0.0.1:8000/api/v1'
$punto = (Invoke-RestMethod "$api/ubicaciones/2").geometria.coordinates
$medicion = @{ longitud = $punto[0]; latitud = $punto[1]; precision_m = 3; medido = (Get-Date).ToUniversalTime().ToString('o') }
Invoke-RestMethod "$api/geolocalizacion/validar" -Method Post -ContentType 'application/json' -Body ($medicion | ConvertTo-Json)
$medicion.destino = 10
Invoke-RestMethod "$api/rutas/coordenadas" -Method Post -ContentType 'application/json' -Body ($medicion | ConvertTo-Json)
```

Una validación apta devuelve `estado: apto`, `navegable: true`, `cobertura_referencial: true` y un objeto `conexion` con fracción, punto y separación. La ruta devuelve `estado: ok`, `tipo_origen: gps` y un objeto `geometria` de tipo LineString. Swagger está disponible en `/docs`.

Aplica la migración en desarrollo antes de iniciar la API. `-W` solicita la contraseña interactivamente.

```powershell
$psql = Join-Path $env:ProgramFiles 'PostgreSQL\17\bin\psql.exe'
& $psql -X -W -h 127.0.0.1 -U postgres -d uns_campusia_dev -v ON_ERROR_STOP=1 -f backend/migrations/005_historial_gps.sql
```

El proveedor central del frontend limita la adquisición a pantallas interesadas en primer plano. El observador usa un intervalo de 7 s y un desplazamiento de 5 m. Limita validaciones a un mínimo de 5 s, con revalidación después de 18 s o un cambio de 10 m. El tiempo de espera inicial es de 16 s. Al pasar a segundo plano se cancela la validación y se descarta la posición en memoria. La ruta congela la medición inicial. La Fase E podrá reutilizar el observador, la posición proyectada y el resultado orientado para progreso real y recálculo.

### Avisos públicos C.6

`GET /api/v1/avisos/mapa` devuelve el total por ubicación, los tres avisos prioritarios, el número de publicaciones de prueba y el próximo cambio de vigencia según la hora de PostgreSQL. `GET /api/v1/avisos/{id}` devuelve el detalle de un aviso visible y vigente. `GET /api/v1/avisos?fid=…` entrega el listado completo de la ubicación. Los tres endpoints comparten la misma política pública y declaran `Cache-Control: no-store`.

### Migraciones C.5

Desde la raíz del proyecto, aplica en orden las migraciones aditivas sobre `uns_campusia_dev`. `-W` solicita la contraseña de PostgreSQL de forma interactiva.

```powershell
$psql = Join-Path $env:ProgramFiles 'PostgreSQL\17\bin\psql.exe'
& $psql -X -W -h 127.0.0.1 -U postgres -d uns_campusia_dev -v ON_ERROR_STOP=1 -f backend/migrations/003_actividad.sql
& $psql -X -W -h 127.0.0.1 -U postgres -d uns_campusia_dev -v ON_ERROR_STOP=1 -f backend/migrations/004_programacion_avisos.sql
```

La migración 003 crea `campusia.recientes` y amplía `campusia.recorridos`. Los endpoints de actividad operan sobre el usuario de la sesión. La API confirma la distancia de una vista previa con el grafo en la conexión de lectura. La migración 004 conserva la configuración de inicio al publicar y duración relativa de los avisos.

`python -m scripts.verificar_actividad_c5` ejecuta dos instancias consecutivas de FastAPI y verifica actividad confirmada en PostgreSQL. Está restringida al entorno local de desarrollo. Usa `PGPASSWORD` solo para limpiar las cuentas desechables que la propia prueba creó.

### Administración C.4

`GET /api/v1/admin/resumen` agrega usuarios, avisos y actividad reciente. `GET /api/v1/admin/usuarios/pagina` admite búsqueda, rol, estado, orden y paginación. `GET /api/v1/admin/auditoria` admite responsable, tipo, fechas locales de Lima, límite y desplazamiento. Estos endpoints requieren una cuenta administradora.

El listado `GET /api/v1/gestion/avisos` admite búsqueda, categoría, estado visible y paginación. El servidor evalúa inicio y vencimiento contra PostgreSQL. El detalle de gestión está disponible para el autor empleado y para una cuenta administradora. Las pruebas de cuentas generan datos sintéticos dentro de una transacción que se revierte al finalizar.

Las pruebas usan `uns_campusia_dev` y el rol de lectura a través del ciclo de vida de FastAPI. Cubren los diez endpoints, OpenAPI, los permisos de la cuenta, coordenadas y límites del inventario, los dos sentidos de la ruta de 325,31 m, y errores de validación. No requieren arrancar Uvicorn para ejecutarse.

## Migraciones C.3 y cuentas

Los cambios se aplican solo a `uns_campusia_dev`. El respaldo previo está en `dist/recuperacion-c3/`. El script solicita la clave de PostgreSQL en un prompt enmascarado.

```powershell
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\backend\migrar-c3.ps1
.\.venv\Scripts\python.exe -m scripts.inicializar_cuentas
```

`001_operaciones.sql` crea cuentas, sesiones, límites de intentos, favoritos, recorridos, avisos y auditoría en `campusia`. `002_avisos_vigentes.sql` expone al rol lector únicamente una vista de avisos oficiales vigentes. El rol de escritura se configura en `backend/.env`; puede actualizar solo descripción y referencia en el catálogo público. Las geometrías y la red quedan fuera de sus escrituras. Las contraseñas usan scrypt con sal y las sesiones guardan un hash de un token aleatorio. La renovación rota el token y respeta el límite de 30 días. Las respuestas privadas llevan Cache-Control: no-store.

| Prefijo bajo /api/v1 | Operaciones |
| --- | --- |
| /auth | Registro, login, perfil, renovar, salir, clave, preferencias, favoritos y recorridos |
| /admin | Consultar usuarios, cambiar roles o estado, auditoría y textos de ubicaciones |
| /avisos | Listar avisos publicados vigentes, con filtro de categoría o FID |
| /gestion/avisos | Listar, crear, editar, publicar y retirar con permisos de autoría |

El despliegue utiliza `requirements-hosted.txt` y la configuración de [Fase H](../documentacion/despliegue_fase_h.md). Los modos `validation` y `production` requieren roles separados y TLS con verificación de identidad para PostgreSQL.

