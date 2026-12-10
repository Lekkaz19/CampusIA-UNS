# Corrección de navegación peatonal en Android

## H.6.4.4 · Segunda corrección

La validación física de `a09fc9f` y `97be067` cerca del Centro Cultural UNS y del auditorio reveló deriva e interrupciones por llegada involuntaria. La primera corrección queda como referencia histórica en la sección final. El 10 de diciembre de 2026, el usuario confirmó que probó H.6.4.4 en Android dentro del campus y aceptó el comportamiento general, incluida la navegación real, la separación de la vista previa, el seguimiento GPS y la confirmación manual. Su aceptación cubre lo que probó. Reportó detalles visuales y de cámara para H.6.4.5.

### Diagnóstico reproducido

El temporizador pertenecía a la vista previa y se detenía al salir de ella. El proveedor real comenzaba con progreso vacío y solo aceptaba muestras recientes del observador nativo. Una oscilación longitudinal de 9 m podía superar el filtro anterior y acumular avance. La posición dibujada incorporaba cada muestra y el mapa podía superponer el punto GPS, su precisión, el origen y la proyección. La primera respuesta de ambigüedad detenía la preparación. La comprobación de cercanía cerraba automáticamente una sesión aun con distancia recorrida cero. En rutas cortas, 8 m restantes podían quedar dentro del umbral de 14 m con apenas 34 % de progreso. El redondeo de la distancia y la coexistencia de controles activos con el resumen hacían más visible la incoherencia. La reproducción anterior se conserva en `5fcac29` con `node scripts/pruebas/caracterizar_campo_h644.mjs --referencia`.

### Flujo y criterios actuales

```mermaid
flowchart TD
  C[Consulta de ruta] --> V[Vista previa opcional]
  V --> C
  C --> P[Preparación GPS]
  P --> R[Resolución del camino inicial]
  R -->|Ambigüedad persistente| M[Elegir origen en el mapa o en el catálogo]
  M --> C
  R --> A[Aproximación referencial a la red]
  R --> N[Navegación activa]
  A --> N
  N <-->|Pausa o señal interrumpida| S[Esperar o reanudar]
  N -->|Desvío sostenido| D[Recálculo con el mismo destino]
  D --> N
  N <-->|Sugerencia no modal| F[Cerca del destino]
  N --> H[Confirmación manual]
  F --> H
  H --> U[Resumen de llegada]
  U --> T[Finalizar]
  N -->|Confirmación de abandono| T
```

- La vista previa se reinicia al perder el foco y su animación vive en la pantalla de consulta. No escribe historial de navegación ni cede su trazado o progreso a la sesión GPS.
- En la preparación se requieren tres muestras nuevas, con al menos 2 s entre la primera y la última, antigüedad máxima de 12 s y precisión de hasta 20 m. La separación entre cada par debe quedar dentro de 7 m o el 70 % de la suma de precisiones, lo que sea mayor. Se emplea una muestra real representativa. Hay hasta tres intentos separados al menos 2,2 s dentro de 20 s. La sesión puede cancelarse. Una respuesta de inicio se descarta si la posición más reciente ya se ha desplazado fuera de su margen.
- PostGIS conserva el máximo de 25 m, precisión de hasta 20 m y suma máxima de 35 m con la configuración predeterminada. Alternativas separadas hasta 5 m se consideran equivalentes únicamente si sus aristas comparten un nodo. Si persiste la duda, el mapa y el selector permiten elegir una ubicación del catálogo como origen manual para consultar el trazado. Si la conexión inicial supera 10 m aparece una aproximación punteada, sin instrucciones de giro hasta alcanzar el camino.
- El observador sigue entregando la medición original. El marcador usa la última posición aceptada y el progreso usa la proyección sobre el trazado. Avanzar exige dos pasos consecutivos con dirección compatible dentro de 65° y una separación respecto al ancla de al menos 3,5 m o el 75 % de la suma de precisiones, lo que sea mayor. La velocidad reportada es prescindible. La proyección usa una ventana acotada y limita el avance según los pasos observados para recuperar continuidad en curvas sin saltar a un tramo lejano. Una interrupción de señal reinicia la evidencia de movimiento.
- El desvío conserva el mínimo de 18 m, una separación superior a la incertidumbre por al menos 8 m, tres lecturas durante al menos 6 s y 12 s entre cálculos. La confirmación exige movimiento corroborado. Cambiar destino o cerrar la sesión cancela la solicitud en curso. El receptor descarta respuestas de otras sesiones o cuentas.
- Tres lecturas durante al menos 5 s pueden mostrar «Cerca del destino» si la distancia exterior más la incertidumbre está dentro de 14 m, la precisión es de hasta 8 m y el progreso está cerca del final del trazado. La sugerencia se puede descartar. «He llegado» requiere una acción explícita, con advertencia si la señal o la cercanía son inciertas. Se conserva el estado HTTP `llegada_aproximada` para el historial compatible y se distingue de `finalizada` y `cancelada`. La sesión se cierra una sola vez y el resumen muestra tiempo activo y distancia estimada sobre la red. Si la evidencia no alcanza 3 m, se muestra «No disponible».

### Interfaz y archivos

| Archivo | Cambio |
| --- | --- |
| `backend/modules/navegacion/gps.py` | Equivalencia de proyecciones condicionada a la conexión del grafo. |
| `src/features/navigation/NavigationProvider.tsx`, `navigationModel.ts` | Adquisición acotada, filtrado, continuidad, recálculo y protección contra respuestas tardías. |
| `src/features/navigation/navigationSessionModel.ts` | Confirmación manual, cierre idempotente y métricas de resumen. |
| `app/route/[id].tsx`, `src/features/navigation/GeographicRoute.tsx`, `NavigationOption.tsx` | Consulta compacta, origen en el mapa y vista previa dentro de opciones. |
| `src/features/navigation/NavigationScreen.tsx`, `src/features/map/GeographicMap.tsx` | Mapa prioritario, pausa y menú compactos, seguimiento estable, marcador GPS único con precisión translúcida y resumen manual. |
| `scripts/pruebas/caracterizar_campo_h644.mjs`, `verificar-navegacion-e.mjs`, `verificar-proximidad-f.mjs` | Reproducción anterior, regresión de movimiento, llegada y habilitación de preparación con ambigüedad inicial. |

Commits locales de este bloque: `5fcac29` (diagnóstico), `e72f9a0` y `3c29ac7` (GPS), `0d65b3d` (llegada), `f8f3547` (interfaz) y `49bb72c` (regresión).

### Resultados de QA

- En el clon aislado de `49bb72c` aprobaron **154 pruebas Pytest sin omisiones y 14 verificadores MJS**. PostgreSQL 17.11, PostGIS 3.6.2 y pgRouting 4.0.1. Se verificaron 24 consultas GPS contra FastAPI local, incluida la ambigüedad y el rechazo por separación excesiva. La prueba de inicio proyectado cubre un punto real a más de 20 m y hasta 25 m de la red.
- Las pruebas reproducidas cubren 63 s quieto con coordenadas idénticas y con ruido, fluctuaciones cerca del destino, caminata con velocidad reportada cero, salto aislado, desvío sostenido, expiración, interrupción de señal y descarte de respuestas obsoletas. Comprueban la separación de vista previa mediante inspección estática y el cierre manual, métricas e idempotencia mediante pruebas del modelo. Se reprodujeron muestras sintéticas sobre cuatro rutas reales.
- TypeScript estricto aprobó con Node 24.23.0, Expo Doctor obtuvo **20/20** y la exportación Android con caché limpia generó el bundle Hermes en `dist/android-h644`. Pytest emitió un aviso de deprecación de OpenTelemetry procedente de FastAPI.
- Se conservaron las **54 operaciones HTTP** y la huella OpenAPI `d17c725cafb68f056b5bae9037ca3c27f12ebcb218bac2ea004829a18f88a477`. El análisis estático dio cero ciclos, 19 pantallas, dos layouts y 429 PNG. El grafo conservó las mismas huellas de **313 aristas, 223 nodos y una componente**. Puerta 1 → EPISI mantuvo **325,31 m y 20 tramos**.

### Guion de repetición en Android

Usa el backend local de esta revisión con `.\scripts\campusia.ps1 local -PuertoApi 8000 -PuertoExpo 8081` desde la red de desarrollo y abre el QR con Expo Go. Comprueba en el Centro Cultural y el auditorio la inmovilidad durante 60 s, el inicio cerca de caminos paralelos y entre 20–25 m de la red, el paso de vista previa a GPS, la recuperación al perder señal, el desvío sostenido y la llegada explícita. Comprueba también el marcador con distintos niveles de zoom y las hojas con un tamaño de fuente grande.

## H.6.4.5 · Pulido visual posterior

El candidato `45c7515` unifica la representación GPS, ajusta el encuadre al área visible y mejora los controles de consulta, vista previa y llegada. La aceptación de H.6.4.4 cubre el comportamiento funcional. La revisión de cámara, gestos y distribución de H.6.4.5 queda pendiente en Android. [Informe y guion de comprobación](informe_h645.md)

## H.6.4.3 · Referencia histórica

La prueba física anterior detectó que iniciar exigía demasiada cercanía al camino, que la transición desde vista previa se parecía a un recorrido animado y que la interfaz y el panel de llegada estaban saturados.

## Flujo y tolerancias

- **Vista previa.** Mantiene el trazado de origen manual o GPS y su animación opcional, identificada como tal. La animación se pausa al salir de la pantalla. El origen manual sigue disponible para consultar recorridos.
- **Navegación activa.** El botón abre una sesión en preparación. El proveedor espera una lectura de seguimiento recibida desde el observador nativo y con marca de tiempo posterior o igual al inicio. No acepta una ruta preparada por la vista previa. En navegación se omiten la última posición conocida y las mediciones que Android marca como simuladas. El seguimiento se mantiene en primer plano.
- **Inicio junto al camino.** FastAPI acepta por defecto una proyección inequívoca a hasta 25 m de la red, antes 18 m. También exige precisión de hasta 20 m y una suma de separación y precisión de hasta 35 m con la configuración predeterminada. Se conserva la decisión de ambigüedad y el límite de cobertura. La conexión punteada indica cercanía y el usuario debe elegir un acceso peatonal. Fuera de tolerancia el mensaje indica acercarse o usar origen manual. `UNS_GPS_MAX_SNAP_M` conserva su capacidad de sobrescribir el máximo.
- **Aproximación y recálculo.** Cuando la proyección queda a más de 10 m, el progreso de red se mantiene en cero durante la aproximación. Una posición quieta en esa fase no dispara un desvío. Un cambio sostenido de posición vuelve a pasar por la validación de desvío y el intervalo de recálculo existentes. Se conservan 18 m para detectar desvío, tres lecturas durante al menos 6 s y 12 s entre cálculos. Se descartan duplicados y saltos. Una recuperación de señal no adelanta por sí sola el progreso. Se admite desplazamiento claro por GPS cuando el sistema entrega velocidad cero, con un mínimo de 8 m o la precisión indicada si es mayor.
- **Llegada.** Requiere tres mediciones válidas durante al menos 5 s. Se conserva el límite de 14 m hasta el punto exterior, incluyendo la incertidumbre del GPS, con precisión de hasta 8 m y coincidencia con el tramo final. Una proyección al mismo nodo por sí sola no confirma la llegada. La distancia de la hoja es el recorrido estimado sobre tramos y no contabiliza el acceso punteado.

## Interfaz

La vista previa mantiene el mapa arriba. El cambio de origen y destino se agrupa en «Opciones de ruta». Los controles de animación usan etiquetas de vista previa. En navegación, la instrucción actual domina el encabezado. El panel inferior reserva espacio para tiempo estimado, distancia restante y progreso, con pausar o reanudar y finalizar como acciones principales. El botón volver conserva el encabezado de Expo Router, centrar queda sobre el mapa y el cambio de destino y controles cartográficos secundarios se agrupan en «Más opciones». Solo aparece un aviso de recorrido cuando existe, además de la alerta contextual de proximidad cuando corresponda.

La hoja «Llegada aproximada» usa el panel compacto compartido, identifica el punto exterior con una tarjeta verde y muestra tiempo activo y distancia estimada en dos columnas. «Ver ficha» y «Finalizar» quedan juntas en el pie respetando el área segura. Se conservan las fichas de ambientes cuando corresponden.

## Archivos

| Archivo | Cambio |
| --- | --- |
| `backend/modules/navegacion/gps.py` | Tolerancia de proyección al iniciar y de incertidumbre. |
| `src/features/navigation/GeographicRoute.tsx` | Separación de vista previa y acción de iniciar, y opciones agrupadas. |
| `src/features/navigation/NavigationProvider.tsx` | Inicio desde la primera lectura de seguimiento, aproximación y protección frente a avances tardíos. |
| `src/features/navigation/gpsObserver.ts` | Seguimiento en vivo sin lectura archivada ni mediciones marcadas como simuladas. |
| `src/features/navigation/navigationModel.ts` | Reglas de lectura activa, aproximación, estabilidad, movimiento y llegada. |
| `src/features/navigation/NavigationScreen.tsx` | Instrucción, mapa, acciones y hoja de llegada. |
| `backend/tests/test_gps.py`, `scripts/pruebas/verificar_gps_http.py`, `scripts/pruebas/verificar-navegacion-e.mjs`, `scripts/pruebas/verificar-proximidad-f.mjs` | Regresión de proyección, origen lejano, inmovilidad, lectura activa, aproximación y contratos existentes. |

## Validación de QA

El código `a09fc9f` pasó 154 pruebas Pytest sin omisiones y los 14 verificadores MJS en el clon con PostgreSQL aislado. TypeScript estricto aprobó, Expo Doctor obtuvo 20/20 y la exportación limpia de Android terminó correctamente. El nuevo caso de integración usa un origen a más de 20 m de la red con precisión de 8 m y comprueba que el trazado empieza en el punto proyectado. También se verificó rechazo fuera de la tolerancia, ambigüedad, estancamiento sin movimiento, descarte de posiciones antiguas, deriva, desvío sostenido y confirmación de llegada con muestras sintéticas.

Se conservaron 54 operaciones HTTP y la huella OpenAPI `d17c725cafb68f056b5bae9037ca3c27f12ebcb218bac2ea004829a18f88a477`. El grafo conservó 313 aristas, 223 nodos, una componente y las huellas de aristas y nodos. Puerta 1 → EPISI mantuvo 325,31 m y 20 tramos. La validación visual y del sensor en el celular está pendiente.

## Prueba de campo pendiente

Para probar ambos cambios usa el backend **local** del candidato. El backend actualmente publicado mantiene su propia tolerancia hasta que exista un despliegue autorizado. Desde el proyecto, en una red de desarrollo permitida, ejecuta `.\scripts\campusia.ps1 local -PuertoApi 8000 -PuertoExpo 8081` y abre el QR con Expo Go.

1. Prueba un recorrido manual y su animación. Inicia luego navegación real y confirma que espera el GPS del dispositivo y mantiene el mapa estable al quedarte quieto.
2. Inicia a ambos lados de un camino, entre unos 20 y 25 m con señal adecuada. Acércate por un acceso peatonal, confirma el inicio del progreso y repite más lejos para ver el aviso que sugiere origen manual.
3. Prueba un desvío breve y uno sostenido, una pausa, una pérdida de señal y la reanudación. Comprueba que no se recalcule por quedarse quieto ni salte el progreso al volver la señal.
4. Pasa cerca del destino por un camino paralelo, luego llega al punto exterior. Verifica que la hoja se abra solamente tras las mediciones válidas y que sus dos acciones funcionen con fuente normal y grande.
