# Arquitectura implementada

CampusIA se organiza en tres niveles. Expo ejecuta la interfaz y administra el estado del dispositivo. FastAPI compone un único proceso modular y expone los contratos HTTP. PostgreSQL aplica permisos y transacciones, con PostGIS y pgRouting para las operaciones espaciales.

| Nivel | Responsabilidades y límites |
| --- | --- |
| Expo | Rutas y pantallas en `app` y `src/features`. SecureStore conserva el token opaco. El GPS opera en primer plano y comparte un observador. La actividad del visitante tiene almacenamiento local separado. |
| FastAPI | `backend/main.py` registra routers, ciclo de vida y manejadores de errores. Los módulos de catálogo, navegación, proximidad, cuentas, usuarios, avisos y Mimi reciben dependencias explícitas. |
| PostgreSQL | Pools de lectura y escritura, SQL parametrizado y transacciones del llamador. La cartografía, sus costes y el enrutamiento se mantienen en la base. |

Mimi coordina los casos de uso con el puerto `CampusTools`. Su adaptador consulta los servicios del campus y el modo híbrido no depende de OpenRouter. La validación privada externa conserva autorización, política de datos sintéticos, cuota persistente y confirmación de un solo uso. El cliente contiene el texto específico ante un 404 del asistente.

La versión validada aquí es local. Render y Supabase representan la configuración alojada existente. La publicación de H.6.3 requiere autorización posterior. La estructura detallada de cada bloque se conserva en los informes de [navegación](informe_h631.md), [Mimi](informe_h632.md), [cuentas y avisos](informe_h633.md) y [frontend](informe_h634.md).
