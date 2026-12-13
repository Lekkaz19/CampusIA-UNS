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

## Probar en Android con la sesión de 213 operaciones

La sesión de 213 operaciones conserva el historial de 201. El GeoJSON coincide con la sesión y el registro nuevos. Incorpora cinco caminos y retira uno respecto de la propuesta anterior. La colección que recibe MapLibre contiene 280 elementos, 127 caminos y 34 referencias. El SHA-256 del GeoJSON recibido es `a299dde541133748a83638e4ede0f9532270cf900e95213b4c9fd57a468e33d7`. La tabla anterior corresponde al ensayo previo de 201 operaciones.

Ruta peatonal y Navegación muestran iconos junto a las referencias visibles. Los edificios tienen un relieve gráfico bajo en ambos temas, generado a partir de sus contornos. Los trazos discontinuos del contexto y el enlace GPS se presentan con líneas continuas.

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

Abre CampusIA y selecciona el servidor de desarrollo `http://localhost:8082`. El indicador debe mostrar Propuesta, `a299dde54113`, 127 caminos, 34 referencias y Mapa dibujado. Revisa Mapa, Cerca de mí y los minimapas en ambos temas. Los mensajes `[CampusIA cartografia]` y `[CampusIA MapLibre]` identifican la fuente configurada y las entidades consultadas en la vista visible. Para probar los cambios visuales en Ruta peatonal y Navegación sobre la red vigente, detén Metro, ejecuta `Remove-Item Env:EXPO_PUBLIC_CARTOGRAPHY_PREVIEW` y vuelve a iniciarlo.

La [comparación de fuentes de la sesión anterior](comparacion_i423d.svg) representa EPISI, Primer Baño Público y el corredor entre puertas con la misma escala y orientación en cada par. Queda pendiente validar la versión actual en Android.
