# H.6.2 · Limpieza, organización y reproducibilidad

## Estado y recuperación

Rama local `h6/reorganizacion-local`. Referencia desplegada `07b982ed6f7c73d94920a14838d9ebdac5067e23`. Punto funcional previo `03b4566a986bd7d180248b46be9b4645f4bb85eb` en `main` local. Se verificaron el bundle, la reversibilidad del parche de archivos versionados y los hashes de la copia externa `CampusIA-recuperacion-h61-20261206-133915`. El checkout separado `CampusIA-h62-base` se abrió desde el punto funcional para medir el contrato y arranque. El clon limpio de verificación usa el candidato de código `a84dfee18c4b3ecaf50ee45b37bef64c1c247fa8`. Ninguno recibió copias de credenciales.

| Bloque | Commit local |
|---|---|
| Conservación de la auditoría H.6.1 | `bb134ed` |
| Perímetro, seguridad versionada y perfiles Python | `ed402f4` |
| Contratos de geografía y avisos, caché compartida | `0080a95` |
| Retiro del prototipo de avisos | `c197f65` |
| Frontend por dominios | `a2b00f1` |
| Monolito modular y contrato HTTP congelado | `d462747` |
| Organización de herramientas y comandos compatibles | `14311c6` |
| Pantalla Mimi y paleta compartida | `a84dfee` |

El documento local H.3 con validación histórica quedó fuera de estos commits. Para revisar o recuperar un bloque, abre un worktree separado en su commit o en su padre. Evita restaurar todo el árbol de trabajo. Para inspeccionar el prototipo retirado, por ejemplo, usa `git show c197f65^:src/components/NoticeUI.tsx`.

## Cambios y limpieza

- **Reproducibilidad.** TypeScript sigue estricto y con comprobación de locales y parámetros no usados. Se limita a rutas de Expo, `src` y declaraciones. `--listFilesOnly` confirmó que respaldos y datos privados no entran por import. Se retiró el import de `Position` detectado. Volvieron a Git los tres controles de `test_hosted_h.py`, que usan datos ficticios, puertos de prueba y certificado temporal. Se quitó solo su entrada de `.git/info/exclude`. Se añadieron exclusiones compartidas para GIS local.
- **Archivos retirados.** `NoticeUI.tsx` era la presentación demostrativa de avisos y `noticeSamples.ts` su fuente ficticia. Se cruzaron nombres, exportaciones, archivos MJS, imports dinámicos literales y rutas Expo. Solo existía la referencia del prototipo a su fuente. Se retiraron juntos en `c197f65`. Las tarjetas, vista previa y editor reales siguen en `features/notices`. Los respaldos y exportaciones históricas se conservaron.
- **Modelo archivado.** Se copió `qwen.gguf` al respaldo externo y se preservó el original y la ruta de prueba. Tamaño y hash coinciden. [Versión, licencia y restauración](modelo_experimental.md)
- **Frontend.** Desde `src/api`, `src/components` y `src/data` se trasladaron implementaciones a `features/{auth,profile,map,navigation,catalog,notices,admin,mimi}` y `shared/{components,hooks,services,theme,types,utils}`. El módulo de sesión sigue compuesto en el layout original. El chat mantiene una entrada delgada en `app/chat.tsx`. Las 19 pantallas, layouts, rutas antiguas, comportamientos y 429 PNG permanecen.
- **Backend.** `backend/main.py` presenta el mismo servicio Uvicorn. La composición del proveedor ocurre después de abrir la infraestructura, fuera del pool. `core` agrupa configuración, contratos y protección, `infrastructure` los pools, y `modules` las capacidades funcionales. Login y sesiones residen en auth. Preferencias, actividad y gestión pasan a usuarios. Se conserva la fachada `backend/api.py` y compatibilidad acotada para los scripts locales que todavía importan `backend.config` y `backend.auth`.
- **Herramientas.** Evaluación, pruebas, recursos, migración y administración se agruparon por finalidad. Se mantuvieron `scripts/campusia.ps1`, `scripts/campusia_dev.py` y delegadores en rutas históricas, sin duplicar implementaciones. Se probaron comandos de ayuda, scripts MJS y sintaxis PowerShell sin ejecutar procedimientos de administración ni migraciones. El inventario de traslados incluye renombres detectados y delegaciones. [Registro de movimientos y retiros](registro_movimientos.csv)

## Dependencias y compatibilidad

El clon limpio usó Node 24.23.0, npm 11.21.3 y Python 3.11.9. Se fijaron Pydantic 2.14.4 en la ejecución; `httpx` 0.29.0, `httpx2` 2.17.1 y `websockets` 17.4 en sus perfiles de desarrollo y evaluación; Pillow 13.0.0 queda en un perfil exclusivo de generación. TestClient usa `httpx2`. Los scripts operativos mantienen `httpx`. El manifiesto ligero de Render quedó intacto. La instalación limpia de Python instaló una versión transitiva de OpenTelemetry 1.46.1 y emitió un aviso de deprecación en FastAPI. El manifiesto de Render conserva 1.45.3.

Completaron `npm ci`, instalación Python, `pip check`, TypeScript estricto, Expo Doctor 20/20 y exportación Android en el clon. Para repetir exactamente el conjunto de Python observado en este Windows, usa `-c documentacion/h62/python_clon.txt` al instalar los perfiles. [Versiones resueltas](python_clon.txt)

Se verificaron los pares de Expo Router, Expo CLI y Metro con `npm explain`. Se conservan `expo-constants`, `expo-font`, `expo-linking`, `react-dom` y `react-native-screens`. `npm audit` mantiene tres entradas moderadas de la cadena Expo 58.1.1 → `@expo/fingerprint` 0.22.0 → `minimatch` 10.2.6. El rango declarado es `^10.2.6` y no hay una versión parcheada dentro de ese rango en el registro consultado. Pasar a la rama 11 sería una anulación mayor del árbol. El arreglo automático propone Expo 52. Se preservaron las versiones actuales y la mitigación consiste en mantener los patrones de compilación bajo control del proyecto y probar una actualización de la dependencia padre cuando exista una compatible. [Advisory de disponibilidad](https://github.com/advisories/GHSA-g3hv-75wg-m249) · [Advisory de escape](https://github.com/advisories/GHSA-c859-jr93-m5j4)

## Contrato HTTP y validación

Los **54 endpoints efectivos** coinciden en método, ruta completa, orden, estado declarado, visibilidad, dependencias y esquemas. Se verificó el documento OpenAPI canónico de 52 operaciones públicas en desarrollo y también las dos rutas privadas excluidas de él. La huella OpenAPI es `d17c725cafb68f056b5bae9037ca3c27f12ebcb218bac2ea004829a18f88a477`. El clon confirmó que Swagger y OpenAPI se mantienen deshabilitados en configuración alojada. El testsuite verifica autorización y efectos con PostgreSQL, además de confirmar que ambos pools se cierran cuando falla la apertura del lector.

| Entorno | Recopiladas | Ejecutadas y aprobadas | Omitidas o dependientes de infraestructura |
|---|---:|---:|---|
| Árbol local con PostgreSQL de QA | 128 | 128, incluidos los 126 casos originales y dos de contrato/arranque | 0 |
| Clon limpio sin credenciales | 128 | 27 portables | 101 no ejecutadas allí. Requieren PostgreSQL local y/o perfiles de base de datos para la suite restante. |

Pasaron en el árbol local 11 verificadores MJS de navegación, GPS, sesión, proximidad, catálogo y avisos. La prueba MJS adicional de cuentas requiere un archivo privado de cuentas y crea datos efímeros, por lo que sus flujos se verificaron mediante los tests transaccionales de PostgreSQL. Las pruebas del clon no involucran Supabase ni OpenRouter. SQL local verificó 34 ubicaciones, 107 caminos, 9 categorías, 14 edificios, 36 pisos, 140 ambientes, 313 aristas, 223 nodos y una componente. Huellas: `dc629139fc69930bf9c8cf534424f9d6` para aristas y `56777b55f8d0921f4fb197196e8cdf79` para nodos. Puerta 1 → EPISI conserva **325,31 m y 20 tramos**.

Mimi conserva las cuatro correcciones locales H.5.1, el motor híbrido, validación privada con revisión apagada por defecto, cuota persistente y adaptadores de desarrollo. Quedan los mismos 71 turnos históricos por evaluar externamente. No se hicieron inferencias externas durante los traslados.

## Comparación

| Indicador | H.6.1 | Candidato H.6.2 |
|---|---:|---:|
| Archivos versionados comparables, sin auditorías | 619 | 661 |
| Archivos fuente con delegadores y pruebas | 155 | 194 |
| Líneas físicas | 14 774 | 15 135 |
| Código medido, bytes | 793 903 | 818 032 |
| Directorios versionados comparables | 19 | 49 |
| Pantallas Expo | 19 | 19 |
| Rutas FastAPI efectivas | 54 | 54 |
| Grupos cíclicos Python detectados | 1 | 0 |
| Grupos cíclicos TS, incluidas importaciones de tipos | 2 | 0 |
| Pruebas en Git / ejecutadas localmente | 123 / 126 | 128 / 128 |
| Dependencias directas npm / dev | 16 / 2 | 16 / 2 |
| Entradas del perfil base Python | 4 | 5 |
| PNG base / densidad | 143 / 286 | 143 / 286 |
| Archivos en `dist`, bytes | 15 583 / 1 046 099 105 | 16 065 / 1 055 644 630 |
| TypeScript, una muestra | 14,93 s en árbol previo | 9,68 s en clon limpio; 21,28 s en árbol activo con tareas concurrentes |
| Inicio local, 3 procesos, mediana | 2 223,85 ms | 1 741,46 ms |
| Exportación Android, bytes totales / Hermes | 9 361 498 / 3 443 095 | 9 362 517 / 3 444 114 |

Las métricas comparables incluyen delegadores de comandos y pruebas y excluyen entregables H.6.1/H.6.2. El total del candidato con auditorías ya versionadas era 673 archivos, 52 directorios, antes de agregar este informe. El modelo de 491 400 032 bytes ya está incluido en `dist`. Las mediciones de tiempo son observaciones de Windows con Node 24.23.0/Python 3.11.9 y carga variable; los inicios incluyen proceso, comprobación HTTP local y salida. No permiten atribuir una mejora de rendimiento al traslado. El grafo es estático y no representa todas las cargas dinámicas. [Métricas reproducibles](metricas_posteriores.json) · [Dependencias actualizadas](dependencias_actualizadas.json) · [Diagramas editables](diagramas_actualizados.md)

Por responsabilidad, el código cliente pasó de 6 931 a 6 899 líneas físicas y backend/SQL, fuera de pruebas, de 4 025 a 4 002. Las demás líneas corresponden a pruebas, herramientas, evaluadores y sus delegadores. El manifiesto JSON conserva archivos y bytes por grupo.

## Android y H.6.3

Para probar la interfaz del candidato con el backend desplegado, ejecuta en la raíz `npm ci`, configura `EXPO_PUBLIC_API_URL=https://uns-campusia-validation.onrender.com` y ejecuta `npx expo start --lan`. Abre la sesión en Expo Go. Para probar también el backend local reorganizado, inicia `./.venv/Scripts/python.exe -m uvicorn backend.main:app --host 0.0.0.0 --port 8000` en la laptop con su `.env` local y usa la IPv4 LAN o Tailscale alcanzable desde Android. La validación sintética de H.6.2 no equivale a una caminata física en el campus.

En H.6.3, dividir casos de uso de Mimi y extraer un servicio de navegación invocable sin FastAPI. Después reducir las fachadas HTTP con pruebas que fijen entradas, estados, cancelación y aislamiento. Mantener una sola implantación, la misma cartografía y los mismos contratos. En paralelo, preparar una instancia QA local reproducible con la configuración de roles exigida por las pruebas y validar manualmente GPS y arranque frío en Android. La activación de OpenRouter y un eventual APK definitivo se mantienen como decisiones separadas.

No hubo despliegue, cambios en Supabase, push, modificación del grafo ni reinicio de cuotas. Coste de servicios contratados: **S/ 0,00**.
