# UNS CampusIA · Android e iOS

Aplicación Expo SDK 58 para explorar el Campus I de la Universidad Nacional del Santa. Mapa, búsqueda, fichas y rutas consultan la API FastAPI conectada a `uns_campusia_dev`.

## Inicio reproducible

Usa Node.js **24.23.0**, npm **11.21.3** y Python **3.11**. Desde la raíz del repositorio:

```powershell
npm ci
py -3.11 -m venv .venv
./.venv/Scripts/python.exe -m pip install -r backend/requirements-dev.txt
./.venv/Scripts/python.exe -m pip check
npx tsc --noEmit
npx expo-doctor
./.venv/Scripts/python.exe -m pytest backend/tests --collect-only -q
```

`requirements.txt` define la ejecución local, `requirements-dev.txt` las pruebas y el lanzador, `requirements-eval.txt` los evaluadores y `requirements-resources.txt` la generación opcional de recursos. Render sigue usando `requirements-hosted.txt` y `uvicorn backend.main:app`.

Las pruebas funcionales requieren un catálogo CampusIA restaurado en PostgreSQL local con PostGIS y pgRouting y, en algunas pruebas, credenciales de QA para crear bases aisladas. Consulta [backend/README.md](backend/README.md) y el [informe de reproducibilidad](documentacion/h62/informe_h62.md). Mantén `backend/.env` local, partiendo de `backend/.env.example`. Para Expo Go contra el backend existente, configura `EXPO_PUBLIC_API_URL=https://uns-campusia-validation.onrender.com` en tu terminal y ejecuta `npx expo start --lan`.

Los comandos históricos de `scripts/` siguen funcionando y delegan en sus nuevos directorios. [Índice de documentación](documentacion/indice.md).

## Fase G · Mimi

La [Fase G.1](documentacion/mimi_sesion_fase_g1.md) corrige el acceso como visitante, amplía el español conversacional de Mimi y deja los pisos cerrados al entrar a una ficha de edificio.

Mimi combina el catálogo público, recuperación local y herramientas de rutas y proximidad. Puede retomar un edificio o un destino de la conversación y calcular itinerarios por tramos. El perfil agrupa las preferencias de proximidad en **Configurar alertas**. La [guía técnica de la Fase G](documentacion/mimi_fase_g.md) describe la evaluación y el adaptador opcional de modelo local.

## Fase F · Lugares y avisos por proximidad

Abre **Cerca de mí** desde Mapa o Buscar y consulta publicaciones en **Avisos → Cercanos**. Usa el GPS en el campus o selecciona una referencia del catálogo desde casa. El perfil permite activar alertas internas optativas. Consulta la [guía de la Fase F.1](documentacion/refinamiento_fase_f1.md) y la [documentación técnica de proximidad](documentacion/proximidad_fase_f.md).

## Fase E.1 · Pruebas por datos móviles

Para probar Expo Go fuera de tu Wi-Fi, conecta ambos dispositivos a tu red privada Tailscale y sigue la [guía de conexión remota](documentacion/conexion_remota_fase_e1.md). La [ficha de pruebas de campo](documentacion/pruebas_campo_fase_e1.md) contiene los cuatro recorridos y el registro de resultados.

## Fase E · Navegación peatonal

Abre **Cómo llegar** desde una ficha, el mapa, un aviso o Mimi. La vista previa admite un origen manual. **Iniciar navegación** activa una sesión cuando FastAPI acepta el GPS real y devuelve un recorrido conectado. Durante la sesión puedes explorar el mapa, volver a **Seguir ubicación**, pausar, cambiar de destino o finalizar.

El teléfono proyecta cada medición válida sobre los segmentos orientados de la ruta. Usa una aproximación métrica local sobre EPSG:4326, contrasta el largo del trazado con la distancia PostGIS y limita los saltos utilizando el avance precedente y el desplazamiento observado. La distancia restante y el porcentaje corresponden al trazado activo. Al recalcular se conserva la distancia observada de los trazados anteriores. La conexión punteada del GPS a la red se dibuja por separado. El tiempo estimado usa un paso fijo de 78 m/min. Los giros se deducen de la geometría agrupando cambios angulares cercanos.

| Control | Valor inicial |
| --- | --- |
| Cadencia solicitada | 2,2 s, con prioridad a desplazamientos de al menos 2 m |
| Medición válida | Hasta 12 s de antigüedad y 20 m de precisión horizontal |
| Movimiento mínimo | 3,5 m o más según incertidumbre y rumbo observado |
| Corredor y desvío | Corredor de 10 m. Desvío desde 18 m y al menos 8 m por encima del error estimado. Requiere 3 mediciones y 6 s |
| Recálculo | Una consulta activa y un mínimo de 12 s entre intentos |
| Llegada exterior | Hasta 14 m contando la incertidumbre, precisión de hasta 8 m y 3 mediciones durante al menos 5 s |
| Instrucciones | Cambios de al menos 32° con agrupación dentro de 14 m |

La preparación pasa a seguimiento tras validar el origen. La señal insuficiente suspende el avance. Un posible desvío pasa por comprobación antes de solicitar otro trazado al mismo destino. Durante el recálculo se conserva la ruta anterior. Una pausa manual espera confirmación para continuar. Al volver a primer plano tras una suspensión, el teléfono pide una medición reciente y valida la continuidad o solicita otro trazado. La llegada y la finalización manual se registran por separado.

El seguimiento local continúa con el trazado cargado si hay GPS válido y se pierde acceso a FastAPI. Iniciar, revalidar al reanudar y recalcular requieren conexión. Las teselas también pueden depender de la red. Si se cierra la aplicación completamente, una sesión interrumpida puede quedar registrada como iniciada; la ruta en curso vive en memoria. La conexión de llegada es exterior y referencial. El campus carece de un polígono validado.

### Verificación desde casa

Usa las dos terminales de inicio local. En Expo Go puedes revisar vistas previas, permiso denegado, ubicación desactivada y GPS fuera de cobertura. La reproducción detallada se ejecuta desde la computadora con FastAPI activo:

```powershell
$env:EXPO_PUBLIC_API_URL = 'http://127.0.0.1:8000'
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts\verificar-navegacion-e.mjs
.\.venv\Scripts\python.exe -m scripts.verificar_gps_http
.\.venv\Scripts\python.exe -m pytest backend\tests -q
```

El script deriva las muestras sintéticas de rutas publicadas por FastAPI y analiza el mismo motor de progreso del teléfono. Las muestras se quedan en el proceso de pruebas. Para el ensayo físico, camina de Puerta 1 a EPISI, detente, retrocede, toma un camino alternativo, pausa, cambia temporalmente de aplicación y revisa la llegada exterior. Repite junto a edificios y en caminos paralelos para evaluar los umbrales, la batería y el comportamiento sin internet. El acceso mediante datos móviles se evaluará en E.1.

## Inicio local con un celular

Usa Node.js 24 LTS (24.3.0 o posterior dentro de la rama 24), las dependencias instaladas con `npm.cmd ci`, Python 3.11 y Expo Go compatible con SDK 58. Consulta el [README del backend](backend/README.md) para preparar el entorno virtual y el rol PostgreSQL.

**Terminal 1 · API**. Desde la raíz, expón FastAPI a tu red de pruebas:

```powershell
.\.venv\Scripts\python.exe -m uvicorn backend.main:app --host 0.0.0.0 --port 8000
```

**Terminal 2 · Expo**. Usa `ipconfig` para identificar la IPv4 de la computadora conectada a la misma Wi-Fi que el celular. Configura el host de la API sin el sufijo `/api/v1`:

```powershell
fnm env --shell powershell | Out-String | Invoke-Expression
fnm use 24.23.0
$apiHost = Read-Host 'IPv4 de la computadora en la red del celular'
$env:EXPO_PUBLIC_API_URL = "http://${apiHost}:8000"
npm.cmd start -- --go --lan
```

Puedes copiar `.env.example` como `.env.local` y configurar la variable allí en lugar de definirla en cada terminal. Para un despliegue futuro utiliza el origen HTTPS público de FastAPI. Expo incorpora las variables `EXPO_PUBLIC_*` al bundle. Las credenciales se configuran exclusivamente en el backend.

1. Con el celular en la misma red, abre en su navegador `http://IP_DE_LA_COMPUTADORA:8000/api/v1/health`. La API debe responder con `estado: ok`. Si la conexión falla, comprueba la IPv4, que FastAPI esté activo y que Windows permita TCP 8000 en la red privada.
2. Abre Expo Go y escanea el QR del proyecto. En iOS también puedes utilizar la cámara. El celular tiene que poder alcanzar tanto Metro como la API. Un túnel de Expo solo cubre Metro.
3. Abre **Mapa**, desplaza y amplía el mapa, filtra por categoría y toca un marcador. Abre **Buscar** y consulta `EPISI`, un alias o un nombre de ambiente registrado. Revisa la ficha y prueba agregarla a favoritos.
4. En una ficha busca EPISI y selecciona **Cómo llegar → Elegir origen manual → Puerta 1 de la UNS**. La ruta de referencia contiene **20 tramos y 325,31 m**. La opción **Iniciar vista previa** anima el trazado sin usar el GPS.
5. Comprueba **Perfil → Recientes / Favoritos / Rutas**. Los registros pertenecen a la sesión actual. Volver a una ruta desde el historial recupera también el origen que quedó registrado.

El SDK incluye `react-native-maps` en Expo Go para Android e iOS. El mapa base usa Google Maps en Android y Apple Maps en iOS. Las capas de puntos, caminos y recorridos vienen del respaldo restaurado. Una futura compilación Android distribuible necesita configurar la clave del proveedor cartográfico.

## Alcance de la integración

| Función | Implementación |
| --- | --- |
| Mapa y categorías | 34 puntos agrupables y 9 categorías de la API. Los 107 caminos permanecen disponibles en el backend. La proximidad usa distancia en línea recta desde el origen elegido. |
| Catálogo | 34 ubicaciones, 14 edificios, 140 ambientes y 8 alias. La búsqueda pondera coincidencias, abreviaciones y errores de escritura sobre el inventario real. |
| Fichas | Los pisos simulados están etiquetados. Los edificios sin vínculo geográfico conservan su inventario. El recorrido acaba cerca del edificio, sin una entrada física verificada. |
| Rutas | Distancia real del grafo, geometría orientada y tiempo estimado a pie. El selector de origen manual permite distinguir destinos inexistentes, sin conexión y con nodo compartido. |
| Asistente | FastAPI resuelve consultas y conversaciones cortas con el catálogo y pgRouting. |
| Acceso, gestión y avisos | Los perfiles, borradores del administrador y avisos de ejemplo son locales. Los ejemplos de avisos pueden enlazar a una ubicación real. |

`src/shared/services/` centraliza el transporte REST y la caché. `src/shared/types/` contiene los tipos geográficos transversales. `src/features/map/GeographicMap.tsx` representa el GeoJSON de la API. El perfil guarda los identificadores geográficos y de inventario en la sesión. El prototipo HTML conserva la referencia del diseño original.

## Fase C.1 · Experiencia móvil y trazabilidad

| Historias del informe de avance | Entrega |
| --- | --- |
| HU01, HU08–HU10, HU42 | Mapa del campus, grupos de marcadores por zoom, filtros, capa satelital y selección de destino. |
| HU02–HU05, HU39 | Búsqueda tolerante y fichas agrupadas por piso y tipo. Los pisos pendientes se muestran como «Por confirmar». |
| HU11–HU13, HU44 | Trazado aislado, origen manual, distancia y tiempo estimado, y vista previa con marcador de peatón. |
| HU15, HU17–HU19, HU21, HU23–HU24 | Se conservan los avisos y el asistente de prueba. `backend/lenguaje.py` prepara la interpretación de consultas para los servicios futuros. |
| HU06–HU07, HU16, HU33, HU35, HU38 | GPS, alertas por proximidad y autenticación institucional se reservan para sus fases. Los perfiles de prueba conservan sus flujos. |
| HU45–HU46 | Pruebas automáticas y medición local. Gestos, render nativo y comportamiento en campo pendientes de prueba física. |

El cliente comparte peticiones simultáneas y conserva el catálogo cinco minutos en memoria. Las rutas repetidas se reutilizan un minuto. La búsqueda espera 250 ms tras la última pulsación y cancela solicitudes anteriores. El backend mantiene un índice de búsqueda en memoria durante 90 segundos. La normalización y la distancia de edición permiten trabajar con el catálogo piloto sin migraciones ni extensiones adicionales. Se conservaron los índices, tablas y registros de PostgreSQL.

### Mediciones locales

Se midieron 25 lotes HTTP por caso, con Uvicorn y PostgreSQL en el mismo equipo. Para los lotes de varias peticiones se midió la adquisición concurrente de datos con el mismo método. Los tamaños son bytes JSON sin compresión. Las medidas excluyen latencia de Wi-Fi, render nativo y carga de mosaicos.

| Datos del flujo | Antes, mediana / bytes | Después, mediana / bytes |
| --- | ---: | ---: |
| Abrir mapa y categorías | 17,55 ms / 51 308 | 4,48 ms / 13 588 |
| Abrir ruta sin caché de catálogo | 14,48 ms / 66 196 | 6,04 ms / 15 165 |
| Buscar EPISI | 15,45 ms / 391 | 15,37 ms / 439 |
| Calcular ruta, llamada aislada | 6,24 ms / 1 854 | 10,93 ms / 1 854 |
| Cargar ambientes de un edificio | 15,17 ms / 1 342 | 11,32 ms / 1 342 |

El cliente TypeScript midió una carga inicial de puntos y categorías de **114,96 ms con dos peticiones** y la repetición de **0,04 ms con cero peticiones**. En Expo Go, el log `[CampusIA]` registra la carga de datos de Mapa, Buscar y Ficha, la inicialización nativa del mapa y el cálculo de una ruta desde que se elige el origen. La carga de mosaicos y la fluidez de los gestos se comprueban por separado en el teléfono.

## Fase C.2 · Correcciones de Expo Go

En Android, el marcador anterior dependía de que la captura nativa de una vista React incluyera la fuente de iconos y los textos. Los marcadores nuevos usan PNG locales en tres densidades y ya incluyen el símbolo o el número. Los grupos se recalculan sobre el conjunto filtrado. El marcador del origen se oculta en el mapa principal cuando su categoría queda fuera del filtro. La ruta sigue mostrando exclusivamente el recorrido elegido.

El asistente envía la pregunta y el contexto de la sesión a `POST /api/v1/asistente`. El servidor reutiliza la búsqueda flexible y pgRouting. Al faltar un origen o destino solicita ese dato, y presenta opciones cuando hay varias coincidencias. El servicio se apoya en reglas y queda separado del futuro RAG. Se retiraron el grafo, el asistente y las fichas antiguos del flujo operativo. El prototipo HTML se conserva como referencia académica.

### Pruebas en Android físico

1. En Expo Go, aleja el mapa y comprueba que los grupos muestren números. Acércalo paulatinamente y comprueba los símbolos de biblioteca, acceso, deporte y otros puntos. Usa **Normal/Satélite** y vuelve a centrar el campus.
2. Selecciona **Puerta 2** como origen y prueba cada categoría. Con un filtro distinto de **Acceso**, Puerta 2 debe ocultarse sin que cambie la cámara.
3. Desde el chat escribe «Toy en la puerta uno», «Oe donde queda sistemas», «Y como llego» y «Cuanto demoro caminando». La acción **Mostrar ruta** debe abrir el mapa georreferenciado con **325,31 m**. Inicia la vista previa y revisa el peatón, la bandera y **Cambiar destino**.
4. Con el historial del chat visible, escribe un mensaje de varias líneas y abre y cierra el teclado varias veces. Revisa que el editor y Enviar queden accesibles y que al responder se vea el final de la conversación. El código mide el solapamiento real como complemento del cambio de tamaño de Android.
5. En **Avisos**, abre **Ver ejemplos**, filtra por tipo y abre un detalle. **Ver ubicación** centra el mapa en su punto real si está vinculado. **Cómo llegar** abre la navegación georreferenciada. Cerca de mí queda reservado al GPS.

## Verificación

```powershell
.\.venv\Scripts\python.exe -m pytest backend\tests -q
.\node_modules\.bin\tsc.cmd --noEmit -p tsconfig.json
node scripts\verificar-integracion.mjs
npx.cmd expo-doctor
npx.cmd expo export --platform android --output-dir dist\fase-c2-android
```

Mantén FastAPI activo y configura `EXPO_PUBLIC_API_URL` antes de probar el cliente TypeScript o exportar el bundle. GPS, rutas desde coordenadas arbitrarias, autenticación real, avisos persistentes y asistente con IA quedan fuera de esta fase.

## Fase C.3 · Operación local

El API C.3 se identifica como **0.3.0** en /openapi.json e incluye POST /api/v1/asistente. Si otra terminal sirve una versión anterior, detenla con Ctrl+C desde esa terminal. Puedes usar el puerto 8001 si 8000 está ocupado. Usa el mismo puerto en EXPO_PUBLIC_API_URL. Reinicia Metro después de cambiar la variable.

Desde la raíz del proyecto:

```powershell
.\.venv\Scripts\python.exe -m uvicorn backend.main:app --host 0.0.0.0 --port 8000 --reload --reload-dir backend
```

En otra terminal:

```powershell
fnm env --shell powershell | Out-String | Invoke-Expression
fnm use 24.23.0
$apiHost = Read-Host 'IPv4 LAN de esta computadora'
$env:EXPO_PUBLIC_API_URL = "http://${apiHost}:8000"
npm.cmd start -- --go --lan --clear
```

Antes de escanear el QR, comprueba desde el celular /api/v1/health y /docs. Usa HTTP solo en una red local de desarrollo. El servicio público deberá usar HTTPS. En Expo Go el teclado se gestiona por el componente compartido de la app. Los selectores de origen y destino usan un modal de pantalla completa. La opción Android resize también queda declarada para compilaciones propias.

### Permisos y trazabilidad

| Flujo | Alcance |
| --- | --- |
| Visitante | Mapa, catálogo, rutas, asistente y avisos vigentes. |
| Miembro UNS · HU33, HU35, HU38 | Cuenta, favoritos, recorridos, preferencias y contraseña. La verificación institucional queda pendiente de un canal autorizado. |
| Empleado · HU30–HU32, HU35 | Gestiona sus publicaciones y borradores. El servidor valida autoría. |
| Administrador · HU28, HU35–HU36 | Gestiona roles y estado de otras cuentas, todos los avisos y textos de ubicaciones. Las operaciones administrativas se auditan. |
| HU01–HU05, HU08–HU13 | Mapa centrable, fichas integradas, rutas directas y navegación exterior contextualizada para ambientes. |
| HU19, HU21, HU23–HU24 | Recuperación real del catálogo y contexto conversacional. |
| HU45–HU47 | Pruebas de API, sesiones, permisos e integración. Los gestos y el teclado se vuelven a comprobar en Android físico. |

Las tres cuentas locales se inicializaron con contraseñas distintas. Abre `credentials/campusia-dev.txt` en el equipo. La carpeta queda excluida del repositorio. El script `python -m scripts.inicializar_cuentas` solo funciona con `UNS_ENV=development` y `uns_campusia_dev` local, y conserva las contraseñas existentes.

### Método lingüístico y evaluación

`backend/lenguaje.py` normaliza y clasifica señales. `busqueda.py` puntúa coincidencias, alias, prefijos y errores ortográficos. `conversacion.py` resuelve entidades y ambigüedades, conserva el contexto explícito y consulta el catálogo o pgRouting antes de construir la respuesta y acciones. Se seleccionó la recuperación léxica por el tamaño del catálogo, por su trazabilidad y por la ausencia de infraestructura de modelos. El corpus sirve para adaptación y evaluación. Esta fase no entrenó un modelo.

Se evaluaron extracción y modelos de español con [spaCy es](https://spacy.io/models/es), clasificación supervisada con n-gramas de palabras y caracteres de [scikit-learn](https://scikit-learn.org/stable/modules/feature_extraction.html), búsqueda semántica multilingüe con [Sentence Transformers](https://sbert.net/examples/sentence_transformer/applications/semantic-search/README.html) y [RAG](https://arxiv.org/abs/2005.11401). Un siguiente experimento puede reordenar candidatos mediante un modelo local y compararlos con el evaluador actual, manteniendo los identificadores y la información factual en PostgreSQL.

`documentacion/corpus/adaptacion.jsonl` se genera con datos reales. `prueba_independiente.jsonl` tiene expresiones redactadas por separado. Tras revisar la primera evaluación, una segunda ejecución del mismo conjunto es una regresión y ya no constituye una muestra nueva.

```powershell
.\.venv\Scripts\python.exe -m scripts.corpus_campusia
.\.venv\Scripts\python.exe -m scripts.evaluar_campusia http://127.0.0.1:8000 --salida dist/evaluacion-c3-regresion.json
.\.venv\Scripts\python.exe -m pytest backend\tests -q
node scripts\verificar-integracion.mjs
node scripts\verificar-cuentas-http.mjs
npx.cmd expo-doctor
npx.cmd expo export --platform android --output-dir dist\fase-c3-android
```

### Fase C.7

Los filtros y el detalle de avisos se ajustan al contenido. Cuando el contenido supera el espacio disponible, el cuerpo se desplaza y las acciones quedan en el pie. Se mantienen los selectores y el comportamiento de teclado compartido. Los iconos de categorías y estados se reutilizan entre los filtros y las tarjetas.

El mapa muestra una sola vista previa de aviso por ubicación y la ficha utiliza la misma tarjeta, con un resumen y la vigencia. Si hay más avisos, el acceso a la lista completa indica cuántos hay. El detalle conserva la ubicación vinculada y permite abrir el mapa existente. Así se evita cargar otra vista cartográfica al abrir cada aviso.

Las listas formadas solo por avisos de prueba muestran una indicación conjunta. En listas mixtas, la indicación se muestra solo en cada aviso de prueba. La clasificación de PostgreSQL y la exclusión de pruebas en producción se mantienen.

### Fase C.6

El mapa y las fichas muestran avisos vigentes a partir de `GET /api/v1/avisos/mapa`. El resumen se actualiza al enfocarse la pantalla, después de una edición local y automáticamente al cambiar la vigencia o cada 30 segundos. Los indicadores conservan el símbolo PNG y el número de ubicaciones de los grupos. En desarrollo se incluyen avisos de prueba identificados; en producción quedan fuera del listado público, el detalle y el resumen.

Los avisos se vinculan a ubicaciones, no a ambientes. Una ficha de ambiente puede mostrar el aviso de la ubicación vinculada al edificio, con esa procedencia explícita. La ficha y la tarjeta inferior abren el mismo detalle, con acciones hacia el mapa y la ruta.

`documentacion/corpus/pendientes_c6.jsonl` registra los cuatro casos observados con Mimi. Los ejemplos servirán para evaluar detección de varias entidades, dirección origen–destino, consultas de ambientes, lenguaje coloquial y contexto cuando se incorpore recuperación semántica y RAG. Se mantiene intacto el corpus de 604 expresiones.

### Fase C.5

El perfil abre Recientes, Favoritos y Mis rutas en pantallas independientes. Una ficha entra a Recientes al abrirla desde el catálogo o al consultar un ambiente dentro de un edificio. Los favoritos solo cambian tras confirmarse el guardado. Iniciar una vista previa registra el par origen–destino, con hora y distancia. Consultar o reabrir la ruta por sí solo no registra una vista previa. Los recorridos históricos conservan sus datos y se muestran como consultas cuando no existe constancia de una vista previa.

Las cuentas guardan la actividad en PostgreSQL. El visitante guarda sus registros en AsyncStorage en el dispositivo. Ambas actividades permanecen separadas al iniciar y cerrar sesión. El token continúa en SecureStore. La actividad de esta fase utiliza identificadores de catálogo y no contiene coordenadas del dispositivo.

El editor muestra fecha y hora solo al programar y permite ajustar la importancia y el vencimiento en Opciones adicionales. Un borrador con inicio al publicar conserva la duración elegida. PostgreSQL calcula su vencimiento desde el inicio efectivo al publicarlo. «Hasta el final del día» vence a medianoche de Lima.

### Fase D · GPS y Mimi

Expo Go utiliza `expo-location` para obtener la posición del dispositivo durante el uso de la app. El botón **Mi ubicación** explica el permiso y centra la cámara por acción del usuario. **Centrar campus** recupera la vista del campus. Los filtros y las agrupaciones conservan sus ubicaciones y avisos. El punto azul y su círculo muestran la posición y precisión medidas. La conexión inicial a la red se muestra punteada y es referencial.

Las rutas comparten el selector de origen. Cuando existe una lectura reciente y apta, **Cómo llegar** calcula una ruta desde la posición proyectada sobre un camino. Un origen manual explícito tiene prioridad. **Mi ubicación actual** vuelve al modo GPS. Si falta permiso, señal, cobertura o conexión a FastAPI, se puede continuar con un punto manual. Los recorridos quedan como vistas previas, con origen manual o GPS. Reabrir una vista GPS calcula una ruta nueva. El historial GPS conserva destino, fecha y distancia redondeada a 10 m.

**Mimi** significa **Mapa Interactivo de Movilidad Inteligente**. Su presentación se desplaza con la conversación y conserva la huella y `avatarSource`. Las consultas de ruta pueden usar el origen GPS disponible o el origen manual. El lenguaje y el catálogo existentes siguen siendo la base de sus respuestas.

#### Ejecutar y probar localmente

```powershell
.\.venv\Scripts\python.exe -m uvicorn backend.main:app --host 0.0.0.0 --port 8000
```

En otra terminal:

```powershell
fnm use 24.23.0
$apiHost = Read-Host 'IPv4 LAN de la laptop'
$env:EXPO_PUBLIC_API_URL = "http://${apiHost}:8000"
npm.cmd start -- --go --lan --clear
```

En casa, escanea el QR en la misma red. Pulsa **Mi ubicación**, prueba rechazo y permiso concedido, vuelve de Ajustes y verifica el marcador y el círculo. Si estás lejos de la UNS, espera el estado fuera de cobertura. Examina **Centrar campus**, el origen manual, el regreso al modo automático y la tarjeta de Mimi. El banco de pruebas local utiliza puntos derivados de PostgreSQL y no sustituye el GPS del dispositivo.

```powershell
.\.venv\Scripts\python.exe -B -X utf8 -m scripts.verificar_gps_http
.\.venv\Scripts\python.exe -B -m pytest backend\tests -q
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts\verificar-gps-d.mjs
```

Para la prueba de campo en el Campus I, conecta el teléfono a una instancia de FastAPI accesible y prueba en espacios abiertos, junto a pabellones y cerca de ambas puertas. Compara precisión, separación al camino y punto proyectado. Prueba una ruta desde el medio de un camino y verifica qué ocurre al salir de cobertura, apagar GPS, perder señal y volver al origen manual. Registra precisión y latencia sin guardar posiciones personales. La conexión remota y el despliegue quedan para las fases previstas.

El cálculo usa PostGIS y pgRouting locales. No se incorporó un servicio de pago. En un futuro despliegue se pueden evaluar un backend local con conexión remota de prueba y PostgreSQL autogestionado con las extensiones instaladas. El proveedor cartográfico actual conserva sus propias condiciones para una futura app instalada.

### Origen de ruta y avatar de Mimi

La pantalla de rutas muestra el nombre del punto manual elegido o **Mi ubicación** cuando existe una conexión válida a la red.

| Estado del GPS | Comportamiento |
| --- | --- |
| Permiso concedido y origen enrutable | Usar «Mi ubicación actual» por defecto. Mostrar «Desde tu ubicación» y ofrecer «Usar otro punto». Conservar una selección manual explícita hasta que el usuario decida volver al GPS. |
| Servicio desactivado o sin señal | Mostrar «GPS no disponible» y ofrecer «Elegir origen». |
| Permiso rechazado | Indicar que se puede continuar con un punto manual. |
| Fallo temporal | Ofrecer «Reintentar» y mantener «Elegir origen» disponible. |

Añade la foto local a `assets/` y asigna `require('../assets/nombre-del-archivo.png')` a `avatarSource` en `app/chat.tsx`. El encabezado y las respuestas usan el mismo componente de avatar.

### Fase C.4

El asistente abre una pantalla independiente de las pestañas. Para verificar el ajuste en Android, abre y cierra el teclado, escribe varias líneas y envía una pregunta con SwiftKey o Gboard. En el registro de desarrollo, `[CampusIA teclado]` muestra el borde inferior del editor, el borde superior del teclado y el margen entre ambos en unidades de pantalla de React Native.

Desde el buscador, abre Agroindustrial AG-1 y entra en **Ver edificio**. Abre un piso y selecciona un ambiente. Cierra la ventana inferior y confirma que el piso sigue abierto y que el desplazamiento se conserva. Otra comprobación es iniciar **Cómo llegar** desde esa ventana y volver al edificio. Repite con Pool de Aulas y EPISI.

El perfil del administrador ofrece **Panel de administración**. El empleado accede a **Gestión de avisos** y puede gestionar sus propios avisos. Las fechas del editor se muestran en hora de Lima. Se pueden guardar borradores, programar publicaciones y conservar avisos retirados en el historial.

```powershell
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts\verificar-calendario-c4.mjs
```


## Fase H

La preparación del entorno alojado y el procedimiento de migración están en [Despliegue de la Fase H](documentacion/despliegue_fase_h.md). Consulta también [Seguridad, identidad y privacidad](documentacion/seguridad_fase_h.md) para la verificación institucional y el experimento opcional de Mimi.

