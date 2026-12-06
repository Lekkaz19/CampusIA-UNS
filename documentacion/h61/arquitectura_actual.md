# Arquitectura actual

CampusIA es un sistema cliente-servidor con tres capas físicas. Android ejecuta la interfaz React Native y administra la navegación, sesión y GPS. FastAPI ejecuta búsquedas, control de acceso, avisos, reglas conversacionales y rutas. PostgreSQL almacena catálogo, grafo y operaciones privadas. PostGIS transforma geometrías y pgRouting calcula recorridos. Render y Supabase soportan el entorno alojado. PostgreSQL local y Tailscale se conservan para desarrollo.

## Responsabilidades verificadas

| Área | Implementación | Dependencias y estado |
|---|---|---|
| Composición | `main.py`, `db.py`, `config.py`, `protection.py` | FastAPI registra cinco routers. Lifespan inicia pools y configura Mimi. Hay dos perfiles operativos y TLS verificado en alojamiento. |
| Identidad, usuarios y actividad | `auth.py`, `account.ts`, `session.tsx`, `authSession.ts` | Sesiones opacas, scrypt, roles, favoritos, historial, navegación y recientes. Reutiliza el rol escritor. |
| Catálogo | `catalogo.py`, `busqueda.py`, `lenguaje.py`, `modelos.py`, `catalogEntry.ts` | Edificios, pisos, ambientes, categorías, ranking con alias y búsqueda exacta/flexible. `SearchIndex` conserva un índice en memoria por TTL. |
| Navegación y proximidad | `geografia.py`, `gps.py`, `proximidad.py`, `NavigationProvider.tsx`, `GpsProvider.tsx` | La API valida GPS, proyecta sobre la red y calcula. El cliente controla avance, pausa, recálculo y visualización. |
| Avisos | `avisos.py`, `NoticeCard.tsx`, `NoticePreviewSheet.tsx`, editor y panel | Persistencia y visibilidad en backend; tarjetas y vista previa sobre estado del formulario en cliente. |
| Mimi | `conversacion.py`, `mimi_dialogo.py`, `mimi_recuperacion.py`, `mimi_nlu.py`, `mimi_modelo.py`, `mimi_hosted.py`, `mimi_openrouter.py`, `mimi_quota.py`, `mimi_review.py` | Normalización, extracción, resolución, recuperación léxica, contexto, herramientas GIS, respuesta híbrida y opción externa. La revisión libre controlada de H.5.1 pertenece al commit local. |
| UI y transporte | `app/`, `src/components/`, `src/api/campus.ts`, `requestCache.ts`, `useCampusResource.ts` | Expo resuelve rutas por convención. El transporte comparte conexión lógica, deduplicación, cancelación y errores. Las decisiones de tema se distribuyen en `CampusUI` y componentes especializados. |

## Mapa de dependencias

`main` compone HTTP y vida del proceso. Los routers dependen de `db` y los servicios, y `mimi_hosted` consulta autorización por `auth`. `db` importa `mimi_hosted` al iniciar, cuando ya existen los pools. `conversacion` usa `gps` y `proximidad` que contienen tanto casos de uso como rutas FastAPI. Este es el ciclo estructural Python registrado en el mapa, con una arista tardía. El arranque y las pruebas pasan. En el frontend, los dos ciclos comprobados son de tipos. [Aristas, endpoints y ciclos AST](evidencia_estatica.json)

El SQL geográfico de `geografia.py`, `gps.py` y `proximidad.py` conserva reglas del grafo y procesamiento espacial junto a sus usuarios. Conviene extraer puertos por caso de uso si requieren pruebas aisladas. Los SELECT/UPDATE de sesiones y avisos están junto a handlers y validación HTTP. La prioridad es separar la transacción de su respuesta HTTP al dividir esos flujos.

La API alojada usa Uvicorn con un worker. El arranque de Render Free y el acceso a Supabase explican variación de latencia fuera del proceso. Las referencias anteriores de arranque y memoria no se extrapolan a H.6. No hubo cambio de plan ni servicio. Los [diez diagramas](diagramas/README.md) incluyen el despliegue de referencia, los flujos y la propuesta distinguida.
