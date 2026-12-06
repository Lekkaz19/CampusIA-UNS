# Inventario base de UNS CampusIA · H.6.1

La referencia desplegada es `07b982ed6f7c73d94920a14838d9ebdac5067e23` y el punto de partida local es `03b4566a986bd7d180248b46be9b4645f4bb85eb`. Este commit contiene únicamente correcciones y evidencia H.5.1. El documento de validación de Render H.3 quedó local y separado. El respaldo externo a la raíz del proyecto contiene un bundle de `main` verificado, la diferencia de archivos versionados y la copia de los pendientes con hashes contrastados. Nombre de la carpeta hermana: `CampusIA-recuperacion-h61-20261206-133915`. Se puede clonar el bundle en una ruta nueva y recuperar los archivos desde `pendientes/` selectivamente.

## Métricas

| Indicador | Valor y alcance |
|---|---:|
| Archivos de la referencia desplegada | 615 |
| Archivos versionados del punto local | 619 |
| Directorios versionados, excluida la raíz | 19 |
| Directorios del recorrido local excluido | 6 188 |
| Código propio versionado | 155 archivos, 14 774 líneas físicas, 793 903 bytes |
| Pantallas/rutas `.tsx` de Expo Router | 19, excluidos 2 layouts |
| Componentes | 86 funciones nombradas en TSX, incluidas pantallas y providers. 23 archivos bajo `src/components`. |
| Módulos Python del backend | 25 archivos fuera de pruebas, incluido inicializador |
| Endpoints declarados | 54 en FastAPI principal y 3 en el servicio experimental de Android |
| Dependencias directas | npm 16 de ejecución y 2 de desarrollo. Python 4 entradas de aplicación en `requirements.txt`. |
| Pruebas | 126 locales, de las cuales 3 pertenecen a un archivo fuera de Git |
| Recursos gráficos versionados | 429 PNG, 1 788 328 bytes |
| Modelo local experimental | 1 GGUF, 491 400 032 bytes |
| Archivos en `dist/` | 15 583, 1 046 099 105 bytes. Incluye el modelo. |

| Lenguaje | Archivos | Líneas físicas | Bytes |
|---|---:|---:|---:|
| TSX | 47 | 5 390 | 319 651 |
| TypeScript | 27 | 1 541 | 82 475 |
| Python | 54 | 6 774 | 332 825 |
| JavaScript MJS | 12 | 668 | 37 733 |
| PowerShell | 5 | 193 | 10 086 |
| SQL | 10 | 208 | 11 133 |

Las líneas físicas incluyen comentarios y líneas vacías. Las métricas de código excluyen dependencias, cachés, HTML local, documentos, recursos y las salidas de esta auditoría. Los bytes locales son tamaños de archivo, sin medir bloques asignados. `dist/` cambia cuando se producen resultados. Los endpoints corresponden a decoradores declarados, sin contar las rutas automáticas de OpenAPI. El recuento de funciones TSX usa nombres con inicial mayúscula y no representa instancias renderizadas. Para reproducir desde la raíz, ejecuta `./.venv/Scripts/python.exe documentacion/h61/medir_h61.py`. [Datos y método](metricas_base.json) · [Inventario CSV](inventario_archivos.csv) · [Mapa estático](evidencia_estatica.json)

## Carpetas y control de versiones

| Ruta | Contenido y tratamiento |
|---|---|
| `app/` | Rutas de Expo Router, pantallas y layouts. Incluye accesos, navegación y parámetros dinámicos. |
| `src/api/`, `src/components/`, `src/data/` | 8 archivos de API, 23 de componentes y 22 de estado, tipos y reglas cliente. |
| `backend/` | 54 archivos versionados. FastAPI, módulos de aplicación, 8 migraciones, SQL de despliegue, pruebas y scripts locales. |
| `scripts/` | 32 archivos versionados. Desarrollo, despliegue, migración, administración, regresión y evaluación. Incluye otros procedimientos locales excluidos. |
| `assets/marcadores/` | 429 PNG del mapa, sin duplicados exactos por SHA-256. Los recursos de iconos de UI proceden de Ionicons. |
| `documentacion/` | 21 archivos versionados en el punto local y el documento H.3 sin seguimiento. Los PDF académicos y otros documentos excluidos permanecen disponibles en local. |
| `database/`, `ProjectoAppMovil/` | Respaldo PostgreSQL original, proyecto QGIS, GeoPackage y archivo de instrucciones. Excluidos por reglas locales. Conservar. El respaldo PostgreSQL es la referencia cartográfica. |
| `dist/` | Exportaciones Android, copias de recuperación, datos de evaluación, respaldos y el modelo local. Separar históricos irrepetibles de salidas regenerables antes de archivar. |
| `credentials/`, entornos reales y certificados | Inventariados por metadatos y agrupados para omitir nombres o contenido sensible. Excluidos de Git. |
| `node_modules/`, `.venv/`, `.git/`, `.expo/`, `.pytest_cache/`, `__pycache__/` | Árboles de dependencias, historial o caché fuera del recuento fuente. Node y el entorno Python ocupan 390 154 943 y 73 546 023 bytes respectivamente en esta captura. |
| Raíz | Manifiestos, lockfile, configuración Expo/TypeScript/Render, README, ejemplos de entorno y un prototipo HTML local excluido. |

## Clases

A identifica archivos activos de soporte y recursos. B indica código propio activo para evaluar reorganización. C identifica duplicidad demostrada. D queda reservado para obsolescencia confirmada. E reúne investigación y evaluadores. F agrupa cachés y salidas generadas. G conserva evidencia, migraciones, QGIS y documentación histórica. H agrupa material privado. I indica procedencia o uso pendiente de verificar. El CSV asigna la clasificación primaria. Las muestras de riesgo y sus acciones constan en [candidatos de limpieza](candidatos_limpieza.csv). No se aprobó ninguna eliminación.

Se verificaron 104 copias byte a byte entre código vigente (`app/`, `src/`, `backend/`) y `dist/recuperacion-h51-20261206-095335`. Son duplicados de recuperación intencionales. La copia externa nueva permite revisar cómo excluirlos del compilador sin descartar el respaldo. Las exportaciones, logs y modelos se identificaron por función y metadatos. Su similitud por tamaño no demuestra duplicidad.

## Recursos, scripts y documentos

- **Gráficos.** Los componentes `markerImages.ts` y `noticeMarkerImages.ts` cargan los iconos por registro estático. Metro resuelve las variantes `@2x` y `@3x` por convención. `app.json` no declara rutas de imagen para un icono o splash propio. `MimiAvatar.tsx` usa un icono de respaldo y una fuente opcional. La futura mascota puede vivir en `assets/mimi/` con la imagen fuente y variantes aprobadas. Las fuentes de UI se gestionan mediante dependencias de Expo.
- **Desarrollo y prueba.** `campusia.ps1` y `campusia_dev.py` arrancan componentes locales. `verificar-*.mjs` y `verificar_gps_http.py` cubren flujo cliente y rutas. Los generadores de marcadores y avisos reconstruyen recursos. Los comandos actuales son contratos operativos durante H.6.2.
- **Operación.** `preparar_catalogo_h.py` y `preparar_cuota_mimi.py` preparan los datos para migración; `administrador_inicial_h.py` y los scripts H.4 se usan bajo confirmación para administración. Mantener explícito su acceso a datos externos. Los procedimientos C.3/C.5 locales necesitan una revisión separada de vigencia y procedencia.
- **IA experimental.** `evaluar_groq_h.py`, `evaluar_neuronal_g1.py`, `mimi_neuronal_g1.py` y las evaluaciones G/G.1/G.2 corresponden a ensayos reproducibles. Los corpus, resultados y configuraciones de cada fase conservan su procedencia. El evaluador H.5 y el mecanismo de OpenRouter permanecen activos. `dist/mimi-local` es local.
- **Documentación vigente.** `README.md` es entrada de desarrollo. Los documentos H.2/H.4/H.5.1 son referencia de base de datos, cuentas, Mimi y despliegue. Los documentos E.1/F/F.1/G/G.1 y los corpus son evidencia histórica. La validación H.3 pendiente se mantiene separada.
- **PDF académicos locales.** Se extrajo texto en memoria con un lector instalado en un directorio temporal fuera del proyecto. El informe de avance, de 52 páginas, contiene requisitos, historias de usuario, sprints, cartografía y enrutamiento. La documentación de base, de 45 páginas, contiene EPSG:32717, inventario, QGIS, red y la función de rutas. Ambos deben conservarse. El respaldo PostgreSQL y las comprobaciones SQL prevalecen para el estado cartográfico efectivo.
- **Índice futuro.** Arquitectura, instalación/desarrollo, base de datos/cartografía, IA, seguridad, despliegue, pruebas, manual de usuario e historial académico son áreas de navegación. Crear un índice primero conserva enlaces. Mantener como documentos distintos la validación localhost, la prueba Android privada y el despliegue alojado aunque compartan pasos.
