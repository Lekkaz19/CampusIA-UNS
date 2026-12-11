# H.6.4.5 · Acabado de navegación peatonal

El usuario aprobó el comportamiento general de H.6.4.4 tras probarlo en Android dentro del campus. Confirmó navegación real, separación de la vista previa, seguimiento GPS y confirmación manual. La aceptación funcional de esa versión se registró en `0efb919`. En el complemento, el usuario confirmó que probó H.6.4.5 y aprobó el marcador, la cámara y la distribución de controles dentro del alcance probado.

La revisión partió de `de59d45` en `h6/seguridad-h642`. El candidato H.6.4.4 es `49bb72c`, el punto de recuperación `h6.3-estable` sigue disponible y la versión publicada de referencia es `60c83ff4abf67cc68163cbfb4abae825a855e2a0`. Los cambios locales preexistentes en `tsconfig.json` y `documentacion/validacion_render_h3.md` quedaron fuera.

## Marcador y cámara

En Ruta peatonal el punto GPS se dibujaba como un círculo sólido de 3,5 m. Su tamaño en pantalla aumentaba al ampliar. Además podían coincidir el círculo de origen GPS, el marcador de origen del trazado, la proyección y la precisión. En navegación activa ya se usaba un marcador de tamaño fijo. El mapa de ruta inicializaba la cámara con los vértices del trazado y un mínimo por eje, sin conocer la proporción real del área visible. La región inicial solo se aplicaba al montar el mapa. En navegación, las órdenes de seguimiento solo cambiaban el centro, por lo que podían heredar un zoom amplio del campus o uno muy cerrado del trazado.

- El punto GPS compartido mide 18 unidades lógicas, con borde blanco. La última posición aceptada usa gris cuando el seguimiento pierde una lectura utilizable. Una lectura caducada se excluye. La precisión muestra su radio real cuando es finito, positivo y de hasta 30 m, con relleno translúcido. Si supera ese valor o falta, se indica «Ubicación imprecisa». La medición original sigue intacta para el algoritmo.
- Se retiraron el segundo punto azul de origen GPS y el marcador de origen proyectado redundante. El punto de conexión solo acompaña a la aproximación punteada y tiene un indicador ámbar de 9 unidades. Se conservan los marcadores del catálogo, la bandera de destino y el peatón de la vista previa. Cuando el origen manual y el punto GPS están a 5 m o menos, se prioriza el punto GPS.
- El ajuste espera a que el mapa esté listo y tenga dimensiones reales. El encuadre reúne la geometría, el punto exterior y el inicio de la aproximación cuando corresponde. Reserva hasta 62 unidades arriba y 28 abajo y a cada lado. Mantiene al menos 105 m visibles en el eje menor del mapa para dar contexto a rutas muy cortas.
- Al iniciar el seguimiento, se puede mostrar el trazado completo si el encuadre cabe en unos 260 m por eje. Para rutas más amplias se priorizan la posición y el siguiente tramo. La referencia de avance está 50 m por delante sobre el trazado, con un límite de 65 m respecto a la posición para el encuadre local. «Ver recorrido completo» encuadra toda la geometría.
- Durante el seguimiento se conserva la escala y se cambia el centro con desplazamientos de la posición aceptada de más de 3,5 m. Arrastrar o ampliar manualmente suspende el seguimiento. El botón de ubicación lo recupera y restablece un encuadre útil. Una nueva ruta puede reajustar el mapa si sigue activo el seguimiento. Al finalizar se muestra una vista general. Estas operaciones pertenecen a la presentación.

## Cambios por pantalla

| Pantalla | Resultado |
| --- | --- |
| Ruta peatonal | Destino primero, métricas agrupadas, origen y distancia de aproximación redondeada para lectura. La tarjeta se adapta al contenido. En el estado sin trazado se conserva el estado GPS, el reintento y el acceso directo a origen manual cuando corresponde. |
| Opciones de ruta y vista previa | La hoja compartida conserva filas con iconos para origen, destino, vista previa, encuadre y capa cartográfica. La reproducción muestra un bloque identificado como vista previa, con dos controles de peso equivalente para pausa, reanudación o repetición y cierre. Se pueden apilar con poco ancho. |
| Navegación activa y estados alternativos | Instrucción sobre azul institucional con icono o progreso de espera según el estado. El panel separa tiempo estimado, distancia, progreso, controles táctiles y avisos. Preparación, pausa, señal insuficiente y recálculo tienen indicaciones contextuales. El menú conserva accesos al trazado, campus, capas, avisos, estado GPS y confirmación manual. |
| Cercanía y resumen | La sugerencia usa un bloque integrado, con icono, confirmación y acción secundaria de texto para seguir. La hoja conserva tiempo activo y distancia estimada y solo se abre mediante confirmación. Cerrar la hoja deja disponibles Cerrar y Ver ficha. |
| Finalización anticipada | Estado neutro con destino y acciones agrupadas, sin apariencia de llegada exitosa. El fondo muestra el trazado completo. |

Las acciones principales usan el botón institucional. Las secundarias usan botones contorneados o texto con área táctil de al menos 44 unidades. Los controles de icono utilizan el componente compartido. Las pantallas mantienen el área segura inferior y los paneles pueden desplazarse.

## Archivos y commits

| Archivo | Cambio | Commit |
| --- | --- | --- |
| `documentacion/h64/navegacion_android_campo.md` | Aceptación funcional comunicada por el usuario y enlace al cierre visual | `0efb919` y cierre documental |
| `src/features/map/GeographicMap.tsx`, `src/features/map/routeViewport.ts` | Marcador compartido, capas y cálculo de encuadre | `e5657cd` |
| `src/features/navigation/GeographicRoute.tsx`, `src/features/navigation/NavigationScreen.tsx` | Composición de consulta, vista previa, navegación y llegada | `42e17ff` |
| `scripts/pruebas/verificar-navegacion-e.mjs` | Pruebas de encuadre corto y largo, dimensiones, precisión y conexiones con componentes | `45c7515` |

## Validación automatizada

El clon `45c7515` se verificó con Node 24.23.0, TypeScript estricto y comprobación de variables y parámetros sin uso. Expo Doctor aprobó 20/20. La exportación Android con caché limpia produjo un bundle Hermes y sus recursos en `dist/h635-clon/dist/android-h645`. El artefacto es una exportación para Android.

En el clúster de QA temporal aprobaron 154 pruebas Pytest sin omisiones y los 14 verificadores MJS. FastAPI emitió un aviso de deprecación de OpenTelemetry. La comprobación HTTP conservó las 54 operaciones y la huella OpenAPI `d17c725cafb68f056b5bae9037ca3c27f12ebcb218bac2ea004829a18f88a477`. El análisis estático conservó 19 pantallas, dos layouts y 429 PNG, con cero ciclos.

El inventario conservó 34 ubicaciones, 107 caminos, 9 categorías, 14 edificios, 36 pisos y 140 ambientes. El grafo conserva 313 aristas, 223 nodos y una componente conectada. Las huellas de aristas y nodos coincidieron con `dc629139fc69930bf9c8cf534424f9d6` y `56777b55f8d0921f4fb197196e8cdf79`. Puerta 1 → EPISI mantuvo 325,31 m y 20 tramos. Se ejecutaron 24 consultas GPS sintéticas por HTTP y cuatro recorridos con muestras reproducidas sobre trazados reales.

## Validación física pendiente

Desde la raíz ejecuta `.\scripts\campusia.ps1 local -PuertoApi 8000 -PuertoExpo 8081` y abre el QR en Expo Go. Comprueba una ruta corta de alrededor de 13 m, una larga, una aproximación punteada, un cambio de destino y un recálculo. Amplía y arrastra durante el seguimiento y comprueba que el botón de ubicación recupere la cámara. Revisa la recuperación de señal, el marcador en ambos extremos de zoom y los estados de cercanía, llegada y finalización. Repite con fuente grande y un destino largo. Las pruebas automatizadas comprueban la geometría del encuadre y la conexión estática con el componente, mientras que el sensor, los gestos, la colocación visual del marcador nativo y las transiciones requieren dispositivo. No se obtuvieron capturas nuevas del candidato.

Coste acumulado de servicios adicionales en este bloque: **S/ 0,00**.

## Complemento · Ruta peatonal sin trazado

La pantalla indica por separado si recibió una lectura GPS y por qué todavía no hay un recorrido calculado. Distingue validación en curso, señal insuficiente, falta de cobertura o conexión a la red y fallo de cálculo. Si FastAPI descarta una posición, la pantalla puede recalcular al recibir una validación más reciente del observador. Conserva el trazado cuando ya existe y evita repetir solicitudes para la misma medición. Los fallos de permiso, servicio o conexión mantienen acciones compactas de recuperación.

**Cambiar origen** abre el selector compartido con ubicación actual, búsqueda y elección en el mapa. La selección en el mapa sigue usando puntos del catálogo. El panel adapta su altura al contenido y deja accesos compactos a origen y destino. Las rutas calculadas conservan el menú de opciones. Se conservan la tolerancia, el observador GPS, la navegación activa y la cartografía.

Archivos del ajuste: `GeographicRoute.tsx`, `OriginPicker.tsx`, `gpsModel.ts` y `verificar-gps-d.mjs`. Aprobaron TypeScript estricto, el verificador GPS, el verificador de arquitectura y Expo Doctor (20/20). Queda pendiente comprobar en Expo Go la recuperación al acercarse a un camino y los tres métodos del selector de origen. `7d9f284` conserva el punto anterior a este complemento.

## Corrección de avisos contextuales y diálogos

Los avisos próximos permanecen en navegación y al abandonar realmente la pantalla se libera la sesión que mantiene el observador en modo navegación. Las confirmaciones internas usan el diálogo compartido y el diagnóstico GPS queda integrado en su hoja. La comprobación física de esta corrección está pendiente. [Informe de la corrección](informe_dialogos_contextuales.md) · [Inventario de mensajes](inventario_mensajes_ui.csv)

## Ajustes finales de navegación

El usuario confirmó el funcionamiento general del candidato anterior. Este ajuste mueve el estado GPS al panel inferior y permite actualizar el origen desde una lectura válida dentro de la misma sesión, conservando el destino y el historial. Si origen y destino coinciden, la consulta ofrece cambiar cualquiera de los dos. El encuadre final usa las dimensiones reales del mapa y diferencia la finalización anticipada de la llegada confirmada. La sugerencia de llegada usa la cercanía al punto exterior y al tramo final, incluso si se ha rezagado el progreso proyectado. Solo una confirmación explícita registra la llegada.

TypeScript estricto y el verificador focalizado de navegación aprobaron. Se comprobaron cuatro recorridos contra FastAPI local, incluida la ruta Puerta 1 → EPISI de 325,31 m y 20 tramos, y se reprodujo la cercanía con progreso proyectado rezagado. La comprobación visual de estos ajustes queda pendiente en Android.

## Aceptación y cierre

El 10 de diciembre de 2026 el usuario confirmó una nueva prueba física en Android y aprobó H.6.4.5 y su complemento de diálogos, avisos contextuales, navegación y GPS dentro del alcance probado. El código aprobado corresponde a `551d1c2`. [Inicio de la consolidación H.6.5](../h65/informe_h65.md)
