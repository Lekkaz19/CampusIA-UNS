# I.4.2.3.C — Propuesta cartográfica en Android

La sesión de 201 operaciones conserva como prefijo exacto la de 196 y coincide con el GeoJSON y el registro posteriores. Añade tres caminos y ajusta los tramos 27 y 30. La propuesta final contiene 123 caminos respecto a los 107 vigentes: 35 nuevos, 22 modificados y 19 retirados. Se preservan las coordenadas e identificadores de la exportación.

En Android, los trazados se dibujan desde los recursos locales de MapLibre. La API sigue sirviendo el catálogo y las consultas vigentes, incluidas las distancias de proximidad. El modo de desarrollo sustituye los trazados y el contexto visual por los de la propuesta, y ubica los marcadores del catálogo en sus posiciones editadas donde corresponda. El mapa identifica la propuesta y las entradas de Ruta y Navegación muestran un estado de bloqueo.

## Ensayo topológico local

| Comprobación | Vigente | Propuesta exacta | Ensayo con empalmes |
| --- | ---: | ---: | ---: |
| Aristas | 313 | 376 | 416 |
| Nodos | 223 | 350 | 350 |
| Componentes | 1 | 11 | 1 |
| Referencias alcanzables desde Puerta 1 | 34 | 28 | 34 |

Las referencias desconectadas en la exportación exacta eran 12, 15, 16, 31, 32 y 34. El ensayo añade 40 vértices en coincidencias de un extremo con el interior de otro tramo a menos de 1 mm. Los vértices originales conservan sus coordenadas. El ensayo conserva los retiros y omite uniones en cruces de interiores, separaciones reales y posibles obstáculos. Se ejecutó en tablas temporales de PostGIS/pgRouting con reversión de la transacción.

Puerta 1 → Puerta 2 mide 737,70 m en el ensayo frente a 751,05 m en la red vigente. Puerta 1 → EPISI mide 309,62 m frente a 325,31 m. El camino 104 enlaza con el extremo editado de 103 y con 67 mediante un empalme inferior a 1 mm. El otro empalme de la exportación posterior sobre 103 conserva su coordenada exacta. El [mapa de incidencias](incidencias_i423.svg) señala dónde comprobar la franja peatonal continua y el acceso físico por ambas puertas antes de sustituir la red persistente y habilitar rutas.

## Probar en Android después de I.4.2.3.D

El bundle anterior inspeccionado en el puerto 8081 carecía de un valor para `EXPO_PUBLIC_CARTOGRAPHY_PREVIEW`. En ese estado se cargaba la cartografía vigente. El candidato corregido entrega directamente a MapLibre una sola colección con los 276 elementos de la propuesta, con tolerancia de simplificación en cero. El tema cambia la presentación de esa fuente. El indicador de desarrollo permite ocultar y mostrar la red de revisión e informa el estado de renderizado. En el mapa vigente, la red técnica queda oculta.

Conecta el teléfono por USB y utiliza el cliente de desarrollo de CampusIA que ya está instalado. Usa el puerto 8082 para distinguir este bundle de la instancia anterior.

```powershell
$adb = Join-Path $env:LOCALAPPDATA 'Android/Sdk/platform-tools/adb.exe'
& $adb reverse tcp:8082 tcp:8082
Set-Location C:\cia
$env:EXPO_PUBLIC_API_URL = 'https://uns-campusia-validation.onrender.com'
$env:EXPO_PUBLIC_CARTOGRAPHY_PREVIEW = '1'
$env:EXPO_PUBLIC_CARTOGRAPHY_BUILD = git -c safe.directory=C:/cia rev-parse --short HEAD
node node_modules/expo/bin/cli start --dev-client --localhost --port 8082 --clear
```

Abre CampusIA y selecciona el servidor de desarrollo `http://localhost:8082`. El indicador debe mostrar Propuesta, `d30ca5d36d56`, 123 caminos, 34 referencias y Mapa dibujado. Revisa Mapa, Cerca de mí y los minimapas en ambos temas. Los mensajes `[CampusIA cartografia]` y `[CampusIA MapLibre]` identifican la fuente configurada y las entidades consultadas en la vista visible. Para volver al trazado vigente y a las rutas habituales, detén Metro, ejecuta `Remove-Item Env:EXPO_PUBLIC_CARTOGRAPHY_PREVIEW` y vuelve a iniciarlo.

La [comparación de fuentes](comparacion_i423d.svg) representa EPISI, Primer Baño Público y el corredor entre puertas con la misma escala y orientación en cada par. Está generada a partir de los recursos cartográficos. Queda pendiente contrastarla con el candidato ejecutado en Android.
