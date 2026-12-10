# H.6.3.2 · Refactorización interna de Mimi

Rama `h6/refactor-h63`. La caracterización quedó en `d7d98b9` y el código en `13a10d90b9621e7e53e99d656e50badbe2ef222c`. Ambos commits pueden revisarse por separado.

## Estructura y responsabilidades

Antes, `conversacion.py` reunía contratos, SQL, selección de herramientas y una función `_respond` de 233 líneas. Ahora conserva la entrada compatible para FastAPI y los evaluadores. El coordinador `service.dispatch` tiene 30 líneas y conserva el orden de los casos de uso.

| Archivo | Responsabilidad |
|---|---|
| `contracts.py` | Modelos de diálogo y puerto tipado `CampusTools`. |
| `service.py` | Coordinación, elegibilidad externa y aplicación de propuestas estructuradas. |
| `entities.py` | Resolución, aclaraciones, fichas y fuentes. |
| `route_cases.py` | Rutas, distancias, tiempos, itinerarios y continuaciones. |
| `use_cases.py` | Saludos, búsqueda, inventario, conocimiento, avisos y proximidad. |
| `tools.py` | Adaptador de PostgreSQL sobre los servicios existentes. Recibe la conexión de la llamada y encapsula las consultas de avisos vigentes y paradas. |

La dirección es fachada → aplicación → contrato. El adaptador implementa las capacidades del contrato. La aplicación ya no importa routers ni ejecuta SQL directamente. Los intérpretes sustituibles se pasan como funciones. El proveedor propone una interpretación y las herramientas del campus resuelven entidades y distancias. La autorización alojada queda para H.6.3.3.

## Verificación

La suite completa con PostgreSQL local aprobó **140 pruebas sin omisiones**, incluidas las 135 anteriores. La ejecución focalizada durante el bloque aprobó 73 y omitió la prueba que requiere credenciales administrativas de QA. Esa prueba pasó en la suite completa.

Se fijaron respuestas, intenciones, acciones, fuentes y transiciones antes de modificar el código. La prueba conserva las cuatro correcciones lingüísticas H.5.1 y las continuaciones de pisos, rutas y proximidad. Se añadieron pruebas con herramientas simuladas para el saludo sin acceso a datos, la ruta fundamentada, el respaldo ante una entidad inexistente y la dirección de imports. La revisión de fuentes es el único campo volátil excluido de la instantánea.

El contrato conservó **54 rutas efectivas** y la huella OpenAPI `d17c725cafb68f056b5bae9037ca3c27f12ebcb218bac2ea004829a18f88a477`. El análisis estático detectó **cero ciclos**. La regresión HTTP ejecutó 24 consultas GPS sintéticas. Las huellas del grafo permanecieron iguales, con **313 aristas, 223 nodos y una componente**. La prueba de ruta verifica Puerta 1 → EPISI en **325,31 m y 20 tramos**.

Se conservaron el modo A, la revisión privada apagada por defecto, la validación estructurada, la autorización y las reglas de privacidad y cuota. No hubo inferencias externas, cambios remotos, push ni despliegue. Los 71 turnos históricos siguen pendientes. Los cambios previos de `tsconfig.json` y el documento local de Render H.3 quedaron fuera del bloque. Coste acumulado de servicios contratados: **S/ 0,00**.
