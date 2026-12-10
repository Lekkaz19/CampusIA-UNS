# Corrección de navegación peatonal en Android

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
