# Inventario preparatorio para H.6

La base publicada H.5.1 registra 429 archivos de recursos, 21 rutas/pantallas de Expo Router, 53 archivos de `src`, 52 de backend, 32 scripts y 19 documentos. Esta fase agrega la revisión privada y sus pruebas en el árbol local. La reorganización permanece pendiente.

| Responsabilidad | Archivos o áreas actuales | Revisión para H.6 |
|---|---|---|
| Composición de FastAPI y contratos | `backend/main.py`, `api.py`, `modelos.py`, `db.py`, `config.py` | Mantener una aplicación. Separar rutas HTTP, casos de uso y acceso a datos por responsabilidad. |
| Autenticación y actividad | `backend/auth.py`, `protection.py`, `src/data/session.tsx`, `src/api/account.ts` | Separar identidad, sesiones y actividad privada. Revisar expiración, límites y dependencias del rol escritor. |
| Catálogo y búsqueda | `backend/catalogo.py`, `busqueda.py`, `lenguaje.py`, `src/data/catalogEntry.ts` | Delimitar el índice de búsqueda respecto de la normalización conversacional y medir aciertos de candidatos. |
| GIS y navegación | `backend/geografia.py`, `gps.py`, `proximidad.py`, `src/data`, `app/route` y `app/navigation.tsx` | Separar consulta geográfica de navegación y GPS en el cliente. Revisar caché GeoJSON y escenarios sin cobertura, con el grafo como referencia. |
| Avisos y administración | `backend/avisos.py`, `app/manage-notices.tsx`, `app/notice-editor.tsx`, `src/components/NoticePreviewSheet.tsx` | Inventariar componentes compartidos y consultas duplicadas antes de extraer lógica. |
| Mimi | `backend/conversacion.py`, `mimi_dialogo.py`, `mimi_recuperacion.py`, `mimi_hosted.py`, `mimi_openrouter.py`, `mimi_review.py`, `mimi_quota.py` | `conversacion.py` concentra clasificación, orquestación, mensajes y GIS. Delimitar servicios de intención, contexto, herramientas, política de proveedor y presentación. |
| Entrega y operación | `render.yaml`, `backend/migrations`, `scripts`, `documentacion` | Mantener las pruebas y los procedimientos separados del arranque de producción. Comprobar copias de seguridad, límites gratuitos y recuperación. |

Dependencias observadas del frontend: Expo ~58.1.1, React 19.3.0, React Native 0.88.1, Expo Router ~58.0.34, React Native Maps 1.29.11 y TypeScript ~6.0.3. El backend alojado usa Python 3.11, FastAPI 0.165.1, Uvicorn 0.55.0, Psycopg 3.3.9, Psycopg Pool 3.3.3 y Pydantic 2.14.4 según su manifiesto bloqueado. PostgreSQL, PostGIS y pgRouting siguen siendo fuentes de datos y rutas. La nueva revisión utiliza bibliotecas existentes.

Candidatos a revisar como herramientas históricas: `scripts/evaluar_groq_h.py`, el experimento G.1 en `mimi_neuronal_g1.py`, el evaluador G.2 y el servicio anterior de pruebas numéricas `scripts/validar_mimi_android.py`. `mimi_nlu.py` y `mimi_modelo.py` todavía tienen importaciones de ejecución e historias de respaldo. La prueba por Tailscale sigue disponible y tiene cobertura automatizada. Antes de mover componentes, documenta entrada, consumidor y cobertura y conserva el historial de evaluación y las migraciones aplicadas.

Orden propuesto: congelar contratos HTTP y huellas cartográficas, introducir límites de módulo detrás de las rutas vigentes, trasladar casos de uso incrementalmente y repetir pruebas por dominio. Después auditar permisos y conectividad Android, rendimiento de arranque en frío y uso de memoria antes de preparar un APK.
