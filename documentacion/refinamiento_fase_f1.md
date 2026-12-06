# UNS CampusIA · Refinamiento F.1

La demostración visual descrita en esta fase fue retirada del perfil en la [Fase G](mimi_fase_g.md).

## Cambios de interfaz

| Apartado | Antes | F.1 |
| --- | --- | --- |
| Mapa | El campo enviaba a Buscar. El origen ocupaba varios controles. | Búsqueda en el propio mapa y selector compacto de origen. La búsqueda puede revelar un resultado temporalmente fuera de los filtros. |
| Buscar | Cerca de mí aparecía antes del campo de texto. | Primero el campo, luego Cerca de mí y Filtros. Conserva categorías, recientes, favoritos, resultados y accesos rápidos. |
| Cerca de mí | Categorías, servicios y referencias ocupaban varias filas. | Selector de referencia, radio, filtros en una ventana, etiquetas removibles, contador y Lista/Mapa. |
| Mapa de proximidad | El marcador abría una ficha y el botón centraba el campus. | El marcador destaca su tarjeta. Centrar resultados encuadra los puntos y el radio. Una referencia manual tiene marcador propio. |
| Avisos | Cerca de mí llevaba a otra pantalla. | Todos y Cercanos dentro de la misma pestaña. Cada modo conserva sus filtros. |
| Perfil | Ajustes de alertas. | Conserva los ajustes y ofrece una demostración identificada en desarrollo. |

Las cinco pestañas siguen siendo Mapa, Buscar, Avisos, Mimi y Perfil. El buscador comparte `useCampusSearch`, la API de catálogo, el orden y la deduplicación de fichas equivalentes. El debounce es de 250 ms y la caché de texto dura 15 s. Las solicitudes sustituidas se cancelan. Seleccionar una ubicación no cambia el origen de la ruta. Para un ambiente con varios puntos exteriores, el usuario elige el punto. Sin geometría asociada se ofrece la ficha. En ambientes, la llegada sigue siendo exterior.

El selector de proximidad reúne GPS, origen manual de ruta si está disponible y cualquier ubicación geográfica del catálogo. Los radios siguen siendo 50, 100, 200 y 300 m. Para baños, bibliotecas y comedor se usan sus categorías verificadas. Elegir un servicio ajusta una categoría incompatible. Elegir una categoría incompatible retira el servicio. Los laboratorios se consultan por su relación con el edificio. La estrella compacta refleja operaciones pendientes y usa la misma actividad por cuenta que las fichas.

## Alertas automáticas y prueba visual

`src/data/ProximityAlerts.tsx` usa `GpsProvider` para consultar avisos vigentes. `src/data/proximityModel.ts` conserva la histéresis, confirmación y deduplicación. `ProximityNoticeCard` dibuja título, tipo, prioridad, ubicación, distancia disponible y acciones. En una navegación activa aparece dentro del panel, después de los controles. La vista previa de una ruta suspende las alertas automáticas mientras está visible.

| Condición | Comportamiento |
| --- | --- |
| Activación | Optativa, con permisos GPS de primer plano y preferencias de la cuenta o visitante. |
| Calidad | Precisión de hasta 20 m y medición de hasta 45 s, con validación de cobertura. |
| Entrada / salida | 50/70 m por defecto. Otros radios elegibles son 100 y 200 m, con margen de salida de 20 m. Se incluye la incertidumbre. |
| Confirmación | Dos muestras de GPS distintas durante al menos 8 s. Una consulta activa y al menos 8 s entre consultas. |
| Repetición | 60 s entre alertas y 24 h por aviso y revisión. Una permanencia continua no repite la misma revisión. El cierre conserva la publicación en su listado. |
| Ciclo de vida | Cambiar de cuenta o dejar el primer plano cancela la solicitud. La deduplicación persiste por cuenta o visitante con identificador, revisión y hora. |
| Vigencia | Futuros, vencidos y retirados quedan fuera de las consultas de avisos activos. El banner se elimina al vencer o al detectar ausencia en la siguiente consulta. |
| Avisos de prueba | Identificados en desarrollo. El motor automático los excluye. |

Desde casa, entra a **Perfil → Demostración de alerta** en Expo Go de desarrollo. La demostración usa una publicación vigente de prueba con asociación cuando existe. Si falta un aviso de prueba, muestra una tarjeta de ejemplo etiquetada, sin ubicación ni distancia. Abrir la demostración no cambia preferencias, GPS o historial. La consulta **Avisos → Cercanos** funciona aunque las alertas automáticas estén apagadas.

## Validación

`scripts/verificar-interfaz-f1.mjs` prueba consultas de nombre completo, alias, errores de escritura y códigos de aula contra FastAPI y PostgreSQL. Comprueba el punto exterior catalogado, categoría de servicio, singular/plural y reutilización de consultas. Los bancos F y E comprueban las reglas GPS y el cálculo por la red. Para repetir el nuevo banco, usa Node 24 y el origen de FastAPI:

```powershell
$env:EXPO_PUBLIC_API_URL = 'http://127.0.0.1:8000'
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/verificar-interfaz-f1.mjs
```

En Android, abre Mapa y busca «Sistemas», «Biblioteca» y «Agroindustrial AG-1». Toca un resultado, confirma que el teclado cierra y comprueba el marcador, ficha y botón Atrás. Repite con filtros activos. En Cerca de mí selecciona el origen manual, busca en ambos modos y guarda un resultado. Ve a Avisos y alterna Todos/Cercanos, revisa una ficha y vuelve. Comprueba el ejemplo de alerta desde el perfil. La presentación física, el teclado SwiftKey, el zoom y los gestos en diferentes tamaños de pantalla requieren prueba en el dispositivo. El disparo automático requiere GPS real y un aviso vigente dentro del Campus I.

La fase conserva el supervisor, firewall, Tailscale y PostgreSQL. Punto de recuperación previo en `dist/recuperacion-f1-20261205-161234`.
