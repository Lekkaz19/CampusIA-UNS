# H.6.3.1 · Navegación, GPS y proximidad

Rama `h6/refactor-h63`. Base funcional `60c83ff4abf67cc68163cbfb4abae825a855e2a0`. Commit de código reversible `82724d464d2d2286ecad0c472760f5a6deaf9eb4`.

Antes, Mimi llamaba a un endpoint GPS y cargaba el router de proximidad. El endpoint de rutas entre ubicaciones incluía sus reglas de validación. Ahora los adaptadores HTTP y Mimi llaman a servicios con la conexión PostgreSQL explícita. Los servicios conservan el SQL espacial y sus parámetros. Los fallos espaciales se expresan sin FastAPI y `main.py` los traduce al mismo estado y cuerpo HTTP.

| Archivos | Responsabilidad |
|---|---|
| `backend/modules/navegacion/geografia.py`, `backend/api.py` | `walking_route` valida la relación con la red, gestiona nodos compartidos y calcula el recorrido. El endpoint delega. |
| `backend/modules/navegacion/gps.py`, `gps_router.py` | Validación, proyección sobre la red y ruta desde coordenadas en el servicio. Registro y adaptación HTTP en el router. |
| `backend/modules/proximidad/service.py`, `router.py` | Consulta geográfica, filtros y contratos de entrada independientes de HTTP. El router conserva cabeceras y la política pública de radio y avisos de prueba. |
| `backend/modules/navegacion/errors.py`, `backend/main.py` | Fallos de recurso ausente y consulta inválida traducidos a 404 y 422. |
| `backend/modules/mimi/conversacion.py` | Llama a los servicios directamente. Se mantuvo la composición conversacional. |
| `backend/tests/test_spatial_services.py` | Casos directos con conexión simulada y comprobaciones AST, incluidas importaciones dentro de funciones. |

Se verificaron **54 rutas efectivas** y la misma huella OpenAPI `d17c725cafb68f056b5bae9037ca3c27f12ebcb218bac2ea004829a18f88a477`. El análisis estático no detectó ciclos Python ni TypeScript. La prueba focalizada inicial dio **77 aprobadas y una omitida** porque esa ejecución carecía de la configuración administrativa de QA. La regresión local ejecutó **24 consultas GPS sintéticas por HTTP**. Puerta 1 → EPISI conserva **325,31 m y 20 tramos**. La red mantiene 313 aristas, 223 nodos y una componente, con las mismas huellas de aristas y nodos.

La suite completa con PostgreSQL de QA aprobó **135 pruebas sin omisiones**, incluidas las 128 anteriores y siete nuevas del bloque. Las consultas reales siguen dependiendo de PostgreSQL, PostGIS y pgRouting. Las pruebas GPS fueron sintéticas. La edición local previa de `tsconfig.json` y el documento pendiente de Render H.3 quedaron fuera de los commits del bloque. No hubo inferencias externas, cambios de infraestructura, push ni despliegues.
