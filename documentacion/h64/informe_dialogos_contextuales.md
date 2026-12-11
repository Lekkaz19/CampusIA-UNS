# Corrección del complemento H.6.4.5

El usuario comprobó en Android que `1433baa` corrigió Ruta peatonal sin trazado, y reportó que los avisos cercanos todavía salían de navegación y que las confirmaciones internas seguían usando cuadros nativos. Se conservó ese ajuste. El candidato necesita confirmación física para cerrar el complemento.

## Causa y cambio de ciclo de vida

La opción Avisos cercanos, el aviso destacado del recorrido y el banner de proximidad podían abrir el apartado de avisos mediante Expo Router. La pantalla perdía foco y el proveedor, montado sobre el stack, conservaba una sesión activa sin pantalla. El observador compartido seguía en modo `tracking`, mientras que Ruta peatonal solo habilita un nuevo inicio desde estados de consulta `ready`, `validating` o `ambiguous`. La combinación explica por qué cerrar o volver a una consulta de ruta podía dejar el siguiente inicio bloqueado. Se reprodujo la incompatibilidad de estados en la regresión automatizada. La secuencia de eventos nativos del dispositivo queda por verificar.

- El menú abre `NavigationNearbyNotices` dentro de la misma pantalla, asociado al ID de la sesión. El componente consulta `POST /avisos/cercanos` con la posición del dispositivo y el radio de las preferencias. Distingue carga, resultados, lista vacía, error de conexión y posición imprecisa o indisponible. Reutiliza las tarjetas de avisos y muestra el detalle en la misma hoja. El banner y el aviso del recorrido abren el detalle contextual sin acciones que cambien de pantalla.
- Abrir la hoja, volver del detalle y cerrar operan sobre estado de presentación. Durante una pausa, un observador temporal puede obtener una posición para la consulta y se libera al cerrar. La sesión permanece pausada. La hoja desmontada cancela el recurso y descarta respuestas antiguas.
- Al abandonar realmente navegación, la limpieza de foco de Expo Router solicita al proveedor que cierre solo la sesión cuyo ID y cuenta coinciden. El proveedor cancela la petición en curso, libera la sesión y el observador y guarda la cancelación una vez si el recorrido ya comenzó. Una sesión finalizada se limpia sin repetir el historial. Cambiar destino conserva la operación aprobada de cancelar el recorrido anterior y preparar otro. Las respuestas antiguas siguen sujetas al ID de sesión, cuenta y cancelación.

## Diálogos y avisos de interfaz

Había **15 llamadas a `Alert.alert`** en nueve archivos del frontend. Quedaron **0 llamadas**. Catorce sitios usan el diálogo institucional y el diagnóstico GPS se integró en la hoja de navegación. Se sustituyeron estos flujos:

- Avisos. Publicar, programar, actualizar, retirar y descartar edición.
- Administración. Cambiar rol, activar o desactivar cuenta, confirmar guardado y descartar cambios de ubicación.
- Navegación. Iniciar desde la ubicación actual, cambiar destino, advertir sobre una llegada incierta y confirmar finalización anticipada.
- Perfil y ubicación. Cerrar sesión, limpiar recientes, quitar una ruta del historial y explicar el permiso antes de pedirlo.

`CampusDialog` reutiliza los botones, colores e iconos de CampusIA. `BottomSheet` aloja el cuadro en la misma ventana cuando ya hay una hoja visible. El fondo y el contenido de la hoja se conservan al cancelar. El botón Atrás cierra primero el cuadro. `dialogState` liquida por identidad la solicitud activa antes de llamar la acción, con lo que un doble toque o una acción asociada a un cuadro anterior se descarta. Los mensajes de carga, estados vacíos, errores y éxitos que ya estaban integrados siguen en sus superficies.

Se conservan el aviso de permiso de ubicación del sistema, la resolución de habilitación del proveedor en Android y el acceso a Ajustes del dispositivo. Estos flujos son gestionados por el sistema operativo. Los dos usos del contenedor React Native `Modal` alojan las superficies con diseño propio. [Inventario de mensajes y superficies](inventario_mensajes_ui.csv)

## Archivos y commits locales

| Commit | Archivos y alcance |
| --- | --- |
| `e668121` | `app/_layout.tsx`, `CampusDialog.tsx`, `dialogState.ts`, `OverlayControls.tsx` y los diálogos de administración, perfil, edición de avisos y consulta GPS |
| `504fe86` | `NavigationScreen.tsx`, `NavigationProvider.tsx`, `navigationSessionModel.ts`, `NavigationNearbyNotices.tsx`, `ProximityAlerts.tsx` y `NoticeDetails.tsx` |
| `eacc9e7` | `verificar-navegacion-e.mjs` y `verificar-dialogos-ui.mjs` |
| `2bc0162` | Atenuación única al superponer un diálogo a una hoja transparente y ajuste de la muestra de regresión |

## Validación

La regresión automatizada comprueba la incompatibilidad del estado huérfano, el cierre con identidad de sesión, la limpieza de una sesión ya finalizada, el inicio sucesivo, la conservación del progreso en los controles contextuales por inspección de su conexión y el descarte de respuestas tardías. Las pruebas de diálogos ejecutan cancelación, confirmación y doble toque en el controlador compartido y comprueban su montaje en hojas. El control estático inspecciona `app/` y `src/` para detectar identificadores y alias de `Alert` y `ToastAndroid`. Las pruebas HTTP de avisos y cuentas utilizan datos sintéticos en QA.

El SHA del candidato de código es `2bc016279d36b52f9ab8614a94c27c0e3e7f3992`. La primera ejecución de regresión detectó que la prueba leía una muestra antes de inicializarla. Se corrigió la prueba y se reinició la regresión sobre este SHA. El inventario registra 146 referencias, incluidas las 14 confirmaciones institucionales, los mensajes integrados, las hojas y las tres interacciones gestionadas por el sistema.

TypeScript estricto aprobó con comprobación de variables y parámetros sin uso. Expo Doctor obtuvo 20/20 al repetir la consulta tras un fallo transitorio de TLS con la API de Expo. La exportación limpia de Android generó el bundle Hermes y los recursos en `dist/h635-clon/dist/android-h645-dialogos-final`.

En el clon aislado aprobaron **154 pruebas Pytest sin omisiones y 15 verificadores MJS**. Pytest emitió un aviso de deprecación de OpenTelemetry procedente de FastAPI. Se conservaron **54 operaciones HTTP** y la huella OpenAPI `d17c725cafb68f056b5bae9037ca3c27f12ebcb218bac2ea004829a18f88a477`, **19 pantallas, dos layouts, 429 PNG y cero ciclos estáticos**.

El inventario de 34 ubicaciones, 107 caminos, 9 categorías, 14 edificios, 36 pisos y 140 ambientes coincide con la referencia. El grafo mantiene 313 aristas, 223 nodos y una componente conectada. Las huellas de aristas y nodos son `dc629139fc69930bf9c8cf534424f9d6` y `56777b55f8d0921f4fb197196e8cdf79`. Puerta 1 → EPISI mantuvo **325,31 m y 20 tramos**. Coste adicional de servicios **S/ 0,00**.

### Prueba física pendiente

El usuario confirmó posteriormente la aceptación del funcionamiento general del candidato anterior. Esa confirmación corresponde al alcance probado por el usuario. Los ajustes posteriores del indicador GPS, actualización de origen, origen igual al destino, encuadre final y sugerencia de llegada se registran en el informe H.6.4.5.

En la raíz del proyecto ejecuta `.\scripts\campusia.ps1 local -PuertoApi 8000 -PuertoExpo 8081` y abre el QR con Expo Go. Inicia un recorrido, abre Avisos cercanos, consulta el detalle y cierra la hoja. Repite con el recorrido pausado y confirma que permanece pausado. Comprueba la lista vacía, el fallo de conexión, Atrás desde el cuadro y desde la pantalla, el cambio de destino y dos recorridos consecutivos. Con cuentas y avisos de prueba, cancela y confirma publicación, retiro, cambios administrativos, finalización y cierre de sesión. Repite con fuente grande y pantalla pequeña para verificar disposición, contraste y pulsaciones.
