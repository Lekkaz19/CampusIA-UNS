# Fase H · despliegue y operación de UNS CampusIA

## Estado y arquitectura

El flujo alojado previsto es Android → HTTPS → FastAPI en Render → PostgreSQL en Supabase por TLS verificado. Metro y Tailscale siguen disponibles para desarrollo. Groq queda fuera de las solicitudes de la aplicación. El catálogo y las cuentas de ejecución ya están preparados en el proyecto Supabase de validación. GitHub aloja el código en el repositorio privado `Lekkaz19/CampusIA-UNS`. Falta configurar el servicio Render. La [validación H.2](migracion_supabase_h2.md) documenta la migración real.

La copia de trabajo es un ZIP sin metadatos Git. El respaldo anterior a los cambios está en `dist/recuperacion-h-20261205-233236` con ACL de acceso restringido. Contiene el código, la copia completa `uns_campusia_dev.backup` y su índice. El SHA-256 de la copia de base es `2B43743314A34C506383770037AEE49C36790B17E2FB4B6741F5A5429F5AE792`. La base local medía 18.626.227 bytes y usa PostgreSQL 17.11, PostGIS 3.6.2 y pgRouting 4.0.1. Las dos extensiones espaciales estaban instaladas en `public`.

El ensayo local restauró el catálogo en `uns_campusia_h_validation`, con las extensiones en `extensions`, y ejecutó las siete migraciones de cuentas y operaciones. Conservó 34 ubicaciones, 107 caminos, 9 categorías, 8 alias, 14 edificios, 36 pisos, 140 ambientes, 313 aristas y 223 nodos. Las cuatro tablas geométricas comprobadas conservaron SRID 32717, sin nulos ni geometrías inválidas. Hay tres índices GiST y una componente. Las huellas de aristas y nodos son `dc629139fc69930bf9c8cf534424f9d6` y `56777b55f8d0921f4fb197196e8cdf79`. La ruta Puerta 1 → EPISI conservó 325,31 m y 20 tramos internos. El itinerario vía Biblioteca Central hasta Comedor Universitario conservó 435,33 m. La copia de ensayo quedó sin usuarios, sesiones ni avisos.

El banco local obtuvo 89 pruebas Pytest aprobadas. Pasaron TypeScript, la exportación Android con una URL HTTPS ficticia, las integraciones HTTP de catálogo, búsqueda y proximidad y el banco de navegación sintética. Mimi híbrido conservó 28/28 en la regresión de G.2 y 8/14 en el conjunto independiente. La prueba local del modo alojado comprobó salud y catálogo en 200, documentación en 404, perfil y administración sin sesión en 401 y registro alojado en 403.

Expo Doctor reportó 20/20 tanto en modo offline como en línea. La verificación en línea pasó al repetirla con IPv4 primero y el almacén de CA del sistema, después de un error inicial de conexión TLS.

En Windows, con la base de ensayo y 12 solicitudes secuenciales por operación, obtuvimos los tiempos siguientes. El p95 usa rango más cercano y coincide con el máximo por el tamaño de la muestra. La medición coexistió con tareas de compilación y diagnóstico. No representa la latencia de una red o alojamiento.

| Operación | Mediana (ms) | p95 y máximo (ms) |
| --- | ---: | ---: |
| Salud | 30,2 | 388,7 |
| Catálogo | 41,8 | 571,9 |
| Búsqueda | 31,9 | 227,1 |
| Ruta manual | 41,4 | 114,2 |
| Mimi híbrido | 59,0 | 342,0 |

La memoria residente del proceso de medición con FastAPI fue de 72,6 MiB al inicio y 75,5 MiB tras las consultas. Un hash scrypt llevó el pico observado a 203,4 MiB. El ensayo de rutas GPS ejecutó 24 peticiones en la copia y dio una mediana de 59,84 ms y p95 de 287,88 ms.

## Servicios sin gastos

| Servicio | Condición para validación |
| --- | --- |
| Supabase Free | La página publica 500 MB por base, pausa tras una semana de inactividad y ausencia de respaldos automáticos. El pooler en modo sesión permite IPv4; verifica las extensiones y sus versiones en el proyecto efectivo. [Plan](https://supabase.com/pricing) · [Conexiones](https://supabase.com/docs/guides/database/connecting-to-postgres) · [PostGIS](https://supabase.com/docs/guides/database/extensions/postgis) · [pgRouting](https://supabase.com/docs/guides/database/extensions/pgrouting) |
| Render Free | Suspende un servicio tras 15 minutos sin tráfico. El arranque puede tardar cerca de un minuto. Usa un proceso y dos conexiones máximas por rol. Al agotarse el límite, espera el reinicio de la cuota o utiliza el entorno local. [Límites](https://render.com/docs/free) · [FastAPI](https://render.com/docs/deploy-fastapi) |
| GitHub Free | Selecciona un repositorio privado bajo la cuenta autorizada. Restringe el acceso de la aplicación GitHub de Render a ese repositorio. [Planes](https://docs.github.com/en/get-started/learning-about-github/githubs-plans) |
| Groq | Evalúa el acceso Free mostrado en tu consola y consulta sus límites efectivos por modelo. Si requiere facturación, deja la evaluación deshabilitada. [Modelos](https://console.groq.com/docs/models) · [Límites](https://console.groq.com/docs/rate-limits) |

### Paso 1 · elegir repositorio privado

El responsable debe indicar la cuenta y repositorio exactos y autorizar el primer push. Si será nuevo, créalo **Private** y vacío. Antes del primer commit usa una lista de inclusión explícita (`app/`, `src/`, `assets/`, fuentes del backend, scripts, documentación revisada y configuración). Verifica `git status --short`, `git diff --cached --stat`, `git ls-files` y `git check-ignore backend/.env database/UNS_CampusIA_BD_COMPLETA.backup dist/`. Se excluyen entornos, llaves, archivos de firma, credenciales, registros, respaldos y modelos, además de archivos exportados bajo dist. Revisa por separado el proyecto QGIS original y cualquier artefacto informativo antes de incluirlo. Si el repositorio elegido ya posee historial, revisa los secretos también ahí antes de conectar Render. Las cuentas ficticias de los scripts de fases anteriores solo sirven para desarrollo y quedan fuera de la inicialización alojada.

### Paso 2 · preparar y restaurar una base nueva

En Supabase crea un **proyecto nuevo Free** y apunta su referencia. Confirma en el panel que no contiene datos ni objetos autorizados de otra aplicación. En Settings deshabilita la Data API si el proyecto ofrece el interruptor. Limita los esquemas expuestos y confirma que `campusia` queda fuera. Descarga desde Connect el certificado adecuado para la conexión seleccionada. Define un servicio libpq privado `campusia_h_owner` con host, puerto 5432, base, propietario, `sslmode=verify-full` y `sslrootcert`; ingresa la contraseña mediante el prompt de psql o un archivo de contraseña privado. Comprueba el nombre y referencia del proyecto y `\conninfo` en cada sesión. El pooler en modo sesión usa un nombre de usuario compuesto como `postgres.<referencia>`; usa cada nombre exacto del panel.

Antes de importar, ejecuta en la base nueva:

```sql
SELECT current_database(), current_user, version();
SELECT name, default_version, installed_version FROM pg_available_extensions
WHERE name IN ('postgis','pgrouting');
SELECT e.extname,e.extversion,e.extnamespace::regnamespace
FROM pg_extension e WHERE e.extname IN ('postgis','pgrouting');
SELECT to_regclass('public.ubicaciones_uns'), to_regnamespace('campusia');
```

Ejemplo del servicio libpq, en un archivo externo al repositorio indicado por `PGSERVICEFILE`:

```ini
[campusia_h_owner]
host=POOLER_REAL_DEL_PROYECTO
port=5432
dbname=postgres
user=postgres.REFERENCIA_REAL
sslmode=verify-full
sslrootcert=C:/ruta/privada/uns-db.crt
```

Las dos últimas referencias del catálogo deben ser nulas antes de restaurar. Si faltan las extensiones y el entorno ofrece (extensions), instálalas en el orden `CREATE EXTENSION postgis WITH SCHEMA extensions;` y `CREATE EXTENSION pgrouting WITH SCHEMA extensions;`. Si PostGIS ya existe en otro esquema, usa su ubicación efectiva en la generación automática (`public` o `extensions`); si es un tercer esquema, adapta y valida en una base independiente. Conserva `pg_catalog, public, extensions` como ruta de búsqueda de la conexión y función de la aplicación. La función original usaba `public.geometry` y referencias a pgRouting sin calificar. La adaptación del volcado ajusta el tipo, sin tocar geometrías ni aristas.

Desde Windows, configura la contraseña administrativa local mediante una entrada oculta:

```powershell
$secret = Read-Host 'Contraseña de PostgreSQL local' -AsSecureString
try {
  $env:PGPASSWORD = [Net.NetworkCredential]::new('', $secret).Password
  .\.venv\Scripts\python.exe scripts/preparar_catalogo_h.py --pg-bin 'C:/Program Files/PostgreSQL/17/bin' --output dist/fase-h/exportacion-nueva --geometry-schema extensions
  if ($LASTEXITCODE) { throw 'Falló la exportación' }
} finally {
  Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue
  $secret.Dispose()
}
```

El script comprueba los nombres de las 12 tablas con datos del catálogo y genera un archivo custom, su índice y `catalogo.sql`. El respaldo completo de recuperación se guarda por separado. Excluye `campusia` y todo su contenido, el respaldo de nombres de caminos y `spatial_ref_sys`. La instalación estándar de PostGIS provee las definiciones EPSG, que se verifican con las rutas. Las aclaraciones interiores y llegadas aproximadas conservan su carácter referencial.

En la base de destino, como operador de migración, crea los usuarios mínimos con dos contraseñas independientes de al menos 24 caracteres desde `psql`. Cada línea `\password` solicita el secreto sin ponerlo en el comando.

```sql
CREATE ROLE uns_campusia_api LOGIN CONNECTION LIMIT 4;
CREATE ROLE uns_campusia_writer LOGIN CONNECTION LIMIT 4;
\password uns_campusia_api
\password uns_campusia_writer
```

```powershell
$pg = 'C:/Program Files/PostgreSQL/17/bin'
& "$pg/psql.exe" 'service=campusia_h_owner' -X -v ON_ERROR_STOP=1 -1 -f dist/fase-h/exportacion-nueva/catalogo.sql
if ($LASTEXITCODE) { throw 'Falló el catálogo' }
foreach ($file in Get-ChildItem backend/migrations/*.sql | Sort-Object Name) {
  & "$pg/psql.exe" 'service=campusia_h_owner' -X -v ON_ERROR_STOP=1 -f $file.FullName
  if ($LASTEXITCODE) { throw "Falló $($file.Name)" }
}
& "$pg/psql.exe" 'service=campusia_h_owner' -X -v ON_ERROR_STOP=1 -f backend/hosted_permissions.sql
if ($LASTEXITCODE) { throw 'Fallaron los permisos' }
```

Cada migración aplica su propia transacción. Si una falla, detén el procedimiento, registra el último archivo exitoso y revisa la versión y permisos antes de reanudar. Ante una incompatibilidad, repite en un proyecto o base vacíos autorizados y conserva el respaldo original. Evita `--clean` y restauraciones sobre bases activas.

Verifica cuentas, sesiones y avisos vacíos antes de cargar datos ficticios nuevos. Compara las huellas cartográficas documentadas abajo y valida con los dos usuarios de ejecución. El lector debe fallar al consultar `campusia.usuarios`. La cuenta de escritura puede editar descripciones y referencias, y PostgreSQL debe impedirle alterar `geom`. Comprueba que los roles de Data API carecen de acceso a datos privados. Si Supabase ofrece otra versión de pgRouting, verifica con consultas reales `pgr_dijkstra`, `pgr_dijkstraCost` y `pgr_connectedComponents`, incluidas geometrías y costes parciales. Una diferencia de versión por sí sola no valida compatibilidad.

### Paso 3 · configurar el servicio Free

Importa `render.yaml` desde el repositorio autorizado o crea el servicio manualmente con el mismo build y arranque. El Blueprint deja el despliegue automático desactivado. Carga el certificado como secret file `uns-db.crt`, y las variables `UNS_DB_*` y `UNS_WRITE_*` en Render. Usa los valores del pooler en modo sesión para ambos roles. Ninguna contraseña ni URL con credenciales va en Expo. Backend Linux usa Python 3.11, un worker, dependencias fijadas y los controles de red del alojamiento. Swagger y OpenAPI quedan ocultos y se puede omitir CORS si solo hay clientes móviles.

El servicio de H.3 se crea como **Web Service Free**, con rama `main`, raíz del repositorio, despliegue manual y ruta de salud `/api/v1/health`. Para configurar todos los valores antes del primer arranque, usa el mismo build y comando de inicio del Blueprint desde la configuración manual. Autoriza a la integración de Render exclusivamente para el repositorio privado de CampusIA. El servicio se conecta a la base Supabase existente. [FastAPI en Render](https://render.com/docs/deploy-fastapi) · [Plan Free](https://render.com/docs/free)

| Ajuste | Valor |
| --- | --- |
| `UNS_ENV` | `validation` |
| `PYTHON_VERSION` | `3.11.14` |
| `UNS_DB_HOST`, `UNS_WRITE_HOST` | `aws-0-sa-east-1.pooler.supabase.com` |
| `UNS_DB_PORT`, `UNS_WRITE_PORT` | `5432` |
| `UNS_DB_NAME`, `UNS_WRITE_NAME` | `postgres` |
| `UNS_DB_USER` | `uns_campusia_api.<referencia>`, con la referencia del proyecto Supabase |
| `UNS_WRITE_USER` | `uns_campusia_writer.<referencia>`, con la referencia del proyecto Supabase |
| `UNS_DB_PASSWORD`, `UNS_WRITE_PASSWORD` | Secretos independientes de los dos roles, ingresados en Render |
| `UNS_DB_SSLROOTCERT` | `/etc/secrets/uns-db.crt` |

En **Environment → Secret Files** usa `uns-db.crt` como nombre y carga el certificado raíz que se validó con el pooler. Usa exclusivamente los roles de ejecución en Render. Los archivos DPAPI locales se descifran bajo la cuenta Windows que los creó. [Variables y archivos de Render](https://render.com/docs/configure-environment-variables)

Después del primer despliegue verifica por HTTPS los endpoints `/api/v1/health` y `/api/v1/rutas?origen=2&destino=10`. Comprueba **325,31 m y 20 tramos**, más un 401 de `/api/v1/auth/perfil` sin sesión y un 404 de `/docs`. Mide el arranque en frío por separado. Solo entonces apunta `EXPO_PUBLIC_API_URL` a la URL HTTPS del servicio de validación.

Antes de permitir uso general, valida HTTPS, el proxy, salud, autenticación, registro cerrado, límites, ausencia de avisos de prueba y todos los casos geográficos. Render entrega registros de API con identificador, grupo de operación, estado y tiempo; consulta la sección Logs. Supabase Logs muestra eventos PostgreSQL y gráficos de conexiones. Evita copiar consultas o cuerpos privados a informes. El limitador en RAM actúa por dirección de cliente y reinicia con el proceso. Comprueba si Render transmite una IP confiable bajo su configuración efectiva. No actives confianza de proxies arbitrarios.

### Paso 4 · Android, disponibilidad y actualizaciones

Tras validar HTTPS, ajusta `EXPO_PUBLIC_API_URL` a la URL pública autorizada y reinicia Metro. Usa Expo Go con el método de acceso habitual a Metro. Prueba inicio de sesión, visitante, mapa, fichas, rutas, avisos, proximidad y Mimi. Comprueba desde datos móviles que FastAPI responde sin Tailscale por su HTTPS, y conserva Tailscale durante la sesión de Expo Go si es lo que usa Metro. La app empaquetada en la Fase I permitirá comprobar la independencia completa con Metro y laptop apagados.

Registra salud en frío tras una suspensión natural y luego repite con servidor activo. Mide mediana, p95, máximo y errores de catálogo, búsqueda, rutas y Mimi con pocas solicitudes. El cliente espera hasta 65 segundos en HTTPS y conserva reintentos manuales. Separa ese tiempo del GPS del dispositivo. Las pruebas de caminar, desvío, recálculo, llegada, alertas, batería y señal siguen pendientes en Android en el Campus I.

Para actualizar, prueba localmente, respalda base y código, revisa los cambios con el responsable y despliega manualmente una revisión autorizada. Render permite volver a la última revisión aprobada. Para datos, restaura al margen y cambia la conexión tras verificarla. Exporta la base alojada con `pg_dump -Fc --no-owner --no-privileges --schema=public --schema=campusia -d 'service=campusia_h_owner' -f <ruta-privada>` usando la versión de cliente compatible. Protege con permisos y cifrado los archivos con datos personales. Los cambios de backend compatibles no requieren recompilar Android. Los cambios nativos, firma, permisos, dependencia de mapas y los cambios JS incorporados al binario requieren una nueva compilación si no existe una estrategia de actualizaciones autorizada.

## Preparación cartográfica para la Fase I

Expo Go provee la configuración de Google Maps para probar. El binario Android independiente con `react-native-maps` requiere una clave restringida a identificador de paquete y certificado SHA-1. Google documenta el requisito de habilitar facturación del proyecto. Como la Fase H exige coste cero y ninguna facturación, evalúa con autorización **MapLibre** en una compilación de desarrollo y una fuente de tiles autorizada, o un fondo propio basado en el catálogo geográfico. Conserva las rutas, geometrías, marcadores y diseño. Define atribución y licencia según la fuente. Los tiles públicos de OpenStreetMap tienen una política de uso y restricciones de descarga. [Expo](https://docs.expo.dev/versions/latest/sdk/map-view/) · [Google Maps](https://developers.google.com/maps/documentation/android-sdk/usage-and-billing) · [MapLibre](https://maplibre.org/maplibre-react-native/docs/setup/expo/) · [Política de tiles](https://operations.osmfoundation.org/policies/tiles/)

