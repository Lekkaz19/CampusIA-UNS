# Arquitectura objetivo

CampusIA conservará el cliente Android, la API FastAPI con un proceso y PostgreSQL con PostGIS/pgRouting. Dentro de la API se propone un **monolito modular por capacidades**, con transacciones locales y el mismo despliegue. Los límites internos se introducirán después de congelar contratos y verificar cada traslado.

```text
app/                         rutas y layouts públicos de Expo Router
src/
  features/
    auth/                    acceso, restauración y sesión
    profile/                 actividad y preferencias
    map/                     mapa, marcadores y selección
    navigation/              GPS, rutas y seguimiento
    catalog/                 búsqueda, fichas y proximidad cliente
    notices/                 avisos públicos y editor de gestión
    admin/                   administración y edición de catálogo
    mimi/                    conversación y acciones
  shared/
    components/              UI comprobada en más de una función
    hooks/                   carga/cancelación reutilizable
    services/                transporte HTTP y caché
    theme/                   colores y tipografía
    types/                   tipos geográficos o contratos cruzados
backend/
  main.py                    entrada estable para Uvicorn
  core/                      configuración, errores y middleware
  modules/
    auth/                    autenticación, sesión y política de roles
    usuarios/                gestión y actividad privada
    catalogo/                ubicaciones, búsqueda e inventario
    navegacion/              rutas, GPS y contratos geográficos
    proximidad/              lugares y avisos cercanos
    avisos/                  visibilidad, vigencia, edición y persistencia
    mimi/                    conversación, privacidad y política de proveedor
  infrastructure/
    postgres.py              pools, configuración de sesión y TLS
  migrations/                rutas y contenido histórico conservados
  tests/                     pruebas locales y de contrato
scripts/                     comandos estables y herramientas por finalidad
assets/                      registros gráficos y futura ubicación assets/mimi/
documentacion/               índices por área y evidencia histórica
```

Separar `router.py` de `service.py` cuando una regla se reutilice fuera del endpoint o tenga transacciones propias. Los contratos de entrada y salida permanecen junto a su usuario principal. Un módulo simple puede permanecer en un solo archivo. Las reglas puras de intención y contexto reciben valores. Los roles, SQL y proveedores externos se resuelven mediante adaptadores o servicios cuando la frontera permite probar y sustituir un efecto concreto.

## Mimi como módulo

`dialogo.py` combina interpretación y normalización específicas de Mimi. El lenguaje compartido con el índice sigue en catálogo hasta separar qué gramática consume cada dominio. `service.py` coordina el contexto, la consulta y la respuesta híbrida; divide `_respond` por casos de inventario, búsqueda, rutas y proximidad. `retrieval.py` mantiene la recuperación léxica y la resolución de entidades apoyada en catálogo; `tools.py` se introduce si hace falta una fachada tipada para herramientas de varios módulos. `hosted.py` conserva la selección de modo y la autorización. `privacy.py` agrupa el protocolo de revisión y guardas específicas. `openrouter.py` adapta el proveedor a una propuesta validada. `quota.py` encapsula la reserva persistente. Los modelos locales alternativos tienen su adaptador de desarrollo o pasan a evaluación cuando se retire su ruta de ejecución de manera explícita.

La ejecución sigue la secuencia contexto → híbrido → decisión privada → interpretación opcional → validación → herramienta confiable → respuesta documentada. Los datos geográficos y la decisión final pertenecen a las herramientas CampusIA. Las evaluaciones permanecen fuera del arranque y conservan su corpus y checkpoints. Se mantiene la cuota global de 36 intentos en 24 horas, con el mismo esquema y límites por cuenta y concurrencia.

## Patrones justificados

| Patrón | Uso actual | Decisión |
|---|---|---|
| Adapter | `OpenRouter`, cliente de FastAPI, servicios Expo y búsqueda GIS | Conservar el contrato de interpretación y ocultar transporte y restricciones. Los adaptadores dependen del contrato de aplicación. |
| Repository | Consultas parametrizadas en catálogo y servicios con conexión explícita | Extraer repositorios pequeños para sesión y avisos cuando la misma persistencia se use fuera del handler. Conservar SQL especializado de GIS detrás de funciones con semántica espacial. |
| Strategy | `respond` permite un intérprete inyectado y vuelve al híbrido | Mantener la estrategia explícita y la política de elegibilidad en Mimi. Crear un contrato sustituible para interpretación y quizá cuota, sin jerarquía de clases para casos de uso simples. |
| Service Layer | `validate_position`, `coordinate_route`, `hybrid_response` y el servicio de búsqueda | Separar handlers HTTP de los casos de uso compartidos. Usar los modelos y resultados actuales mientras sean suficientes. |
| Dependency Injection | `Depends`, servicio de cuota con fábrica de conexión y tests con adaptador simulado | Mantener inyección explícita. Configurar los pools y el proveedor en composición durante lifespan. |
| Facade | `campusApi`, `accountApi` y la entrada `respond` | Mantener compatibilidad durante el traslado. Exponer una fachada pequeña por módulo cuando otros dominios la consuman. |

Los pools se abren y cierran por ciclo de vida de aplicación. Cada solicitud adquiere y devuelve conexiones. No convertir conexiones o sesiones privadas en objetos globales. El índice de búsqueda en memoria tiene TTL y bloqueo. Las confirmaciones de Mimi son efímeras y ligadas a la cuenta, con la expectativa de un worker. La cuota está en PostgreSQL y se comparte incluso ante reinicios.

## Comparación

| Criterio | Actual | Objetivo y verificación |
|---|---|---|
| Acoplamiento | Un grupo cíclico Python y dos grupos de tipos TS medidos. | Eliminar la arista de infraestructura a Mimi en arranque y resolver los tipos en capas compartidas. Repetir el grafo. |
| Cohesión y testabilidad | `auth.py` concentra 30 endpoints. `_respond` concentra 233 líneas físicas. | Distribuir casos de uso y probar cada dominio conservando los 54 contratos HTTP y las regresiones. No se fija un porcentaje de calidad. |
| Complejidad y reutilización | Las pantallas largas combinan estado, red y UI. Los clientes ya comparten caché. | Reducir responsabilidades por pantalla y preservar el transporte existente mediante delegación. Beneficio esperado cualitativo. |
| Mantenibilidad | Varios scripts tienen nombres por fase y algunas dependencias locales no están declaradas. | Entrada estable, manifiestos por perfil y rutas internas documentadas. Validar en clon limpio. |
| Escalabilidad y despliegue | Un worker Render y pools de Postgres. | Mantener el mismo punto de arranque y proceso. Las fronteras internas facilitan mantenimiento; capacidad, latencia y memoria se miden después de migrar. |
| Recursos y coste | Alojamiento gratuito e IA bajo presupuesto. | Mantener S/ 0,00, tamaño de imagen, arranque y memoria dentro de capacidad observada. Evitar nuevas dependencias obligatorias o modelos alojados. |

Los diagramas de objetivo y dependencias conservan la dirección hacia los casos de uso y contratos. [Diagramas editables](diagramas/README.md)
