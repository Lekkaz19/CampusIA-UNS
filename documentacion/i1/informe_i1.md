# I.1 · Sistema cartográfico independiente

Se confirmó que `main` en GitHub apuntaba al candidato H.6.5 aprobado, `c3012d79d5b288c889d2425bc7ba714915283cd8`. Se creó la rama local `i1/mapa-independiente` y la etiqueta local de recuperación `h6.5-estable`. El usuario confirmó la aceptación de H.6.5 en Render y Supabase dentro del alcance que probó. Supabase llegó a pausarse por inactividad, el usuario lo reanudó manualmente y la comprobación de salud confirmó disponibilidad. Su prueba no incluyó mediciones de arranque en frío ni de rendimiento. Los cambios locales de `tsconfig.json` y `documentacion/validacion_render_h3.md` quedaron fuera de los commits.

## Motor y fuentes

Se seleccionó MapLibre React Native **11.5.2** (MIT), con MapLibre Native Android **13.6.1**. Sus dependencias pares admiten Expo 54 o posterior y React Native 0.80 o posterior con arquitectura nueva. CampusIA conserva Expo **58.1.2**, React Native **0.88.2** y React **19.3**. La versión inspeccionada de MapLibre declara Android mínimo 24 en Gradle. Se añadió su plugin de Expo y se retiró `react-native-maps`. El cliente anterior queda disponible con Expo Go desde la etiqueta de recuperación. Para I.1 se usa una compilación nativa. [Requisitos MapLibre](https://maplibre.org/maplibre-react-native/docs/setup/getting-started/) · [Plugin Expo](https://maplibre.org/maplibre-react-native/docs/setup/expo/) · [Expo SDK 58](https://docs.expo.dev/versions/v58.0.0/)

Se evaluó conservar Google Maps y sustituir únicamente las capas. Esa opción mantenía la dependencia del proveedor en el binario. MapLibre permite usar dos GeoJSON locales. Las teselas de demostración y los servicios públicos para descarga masiva quedaron fuera del diseño. OpenStreetMap se usó para contexto mediante una única extensión pequeña.

| Fuente | Contenido incorporado |
| --- | --- |
| Catálogo PostgreSQL restaurado de UNS CampusIA | 107 líneas EPSG:4326 desde FastAPI local. El catálogo completo ofrece 34 puntos mediante la API. El respaldo contiene un catálogo de edificios y ambientes, sin que el endpoint de mapa suministre sus huellas. |
| OpenStreetMap | 1 recinto referencial de la universidad, 22 edificios interiores, 3 instalaciones deportivas y 19 vías nombradas. La selección no produjo áreas verdes ni plazas que cumplieran los filtros. |

Las geometrías de OpenStreetMap se usan como contexto de visualización y se conservan en un archivo separado bajo ODbL. La atribución enlaza al aviso de OpenStreetMap desde el mapa. Las vías de contexto no intervienen en las rutas. Las coordenadas institucionales se conservan tal como fueron exportadas. No se generaron polígonos a partir de fichas de edificios. La [ficha de fuentes](../../assets/cartografia/FUENTES.md) identifica origen y licencias. [Licencia y atribución OSM](https://www.openstreetmap.org/copyright)

## Comportamiento del mapa

El cambio está en `GeographicMap.tsx`, `CampusMapLayers.tsx` y `mapGeometry.ts`. Se conservaron las pantallas y su estado. MapLibre dibuja el contexto, los caminos y las polilíneas encima de un estilo local. La adaptación de cámara traduce la región existente a los límites de MapLibre y usa los eventos de gesto para suspender el seguimiento automático. El círculo GPS usa una geometría geodésica en metros y el marcador conserva 18 unidades lógicas.

Se conservaron los controles de selección, grupos, filtros, origen manual, destino, encuadre del campus y de la ruta, aproximación punteada y vista previa. La navegación conserva el proveedor GPS, el cálculo de ruta, el recálculo, los avisos y la confirmación manual. El anterior control satelital ahora permite resaltar los caminos locales. El nombre del campo de preferencias HTTP se conserva por compatibilidad.

El fondo vectorial está disponible al cargar el mapa incluso si falla la consulta del catálogo. Las fichas, las ubicaciones no cargadas, las rutas nuevas y el recálculo dependen de la API. El seguimiento GPS y un trazado ya disponible mantienen el comportamiento de H.6.5 ante una pérdida de conexión.

Una comprobación HTTPS a `https://uns-campusia-validation.onrender.com/api/v1/health` devolvió estado `ok` y base de datos `disponible`. La exportación del candidato usa esa URL. La comprobación de salud fue puntual y no se usó para evaluar el rendimiento ni el arranque en frío.

## Compilación de desarrollo en Windows

En la laptop está disponible Adoptium JDK 17. El comando `java` del PATH puede resolver a JDK 25. No se encontró el SDK Android 37 en las rutas comprobadas. Abre **SDK Manager** de Android Studio e instala Android SDK Platform 37, Platform Tools, Build-Tools 37.0.0, Command-line Tools y NDK Side by Side 27.1.12297006. Para emulador, añade una imagen Android compatible y el emulador. Se puede usar un Android físico con depuración USB y autorización de la laptop. [Android Studio](https://developer.android.com/studio) · [Configuración de Android para Expo](https://docs.expo.dev/workflow/android-studio-emulator/)

Desde la raíz de una copia local dedicada a I.1, en PowerShell:

```powershell
fnm env --shell powershell | Out-String | Invoke-Expression
fnm use 24.23.0
$env:JAVA_HOME = 'C:\Program Files\Eclipse Adoptium\jdk-17.0.17.10-hotspot'
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
$env:Path = "$env:JAVA_HOME\bin;$env:ANDROID_HOME\platform-tools;$env:Path"
$env:EXPO_PUBLIC_API_URL = 'https://uns-campusia-validation.onrender.com'
java -version
adb devices
npm.cmd ci
npx.cmd expo run:android --device
```

Si instalaste el SDK en otra ruta, usa la indicada por SDK Manager. Para inspeccionar la configuración antes de compilar puedes ejecutar `npx.cmd expo prebuild --platform android --no-install` en una copia. `expo run:android` genera e instala una compilación de desarrollo cuando el SDK y el dispositivo están disponibles. Es la opción local gratuita en Windows. EAS Build alojado se evaluó como alternativa de cuota gratuita, pero no se utilizó. [Compilación local Expo](https://docs.expo.dev/guides/local-app-development/) · [Límites de EAS local](https://docs.expo.dev/build-reference/local-builds/)

## Recuperación

En la rama I.1 queda el commit local de integración `69d0b68df3582c27d1fca05509942d26f5e57e06`. Para volver a Expo Go sin tocar los archivos de trabajo actuales:

```powershell
git worktree add --detach ..\campusia-h65-expo-go h6.5-estable
Set-Location ..\campusia-h65-expo-go
npm.cmd ci
$env:EXPO_PUBLIC_API_URL = 'https://uns-campusia-validation.onrender.com'
npx.cmd expo start --clear
```

## Verificación

- La regresión aislada pasó **154 pruebas Pytest y 17 verificadores MJS**. TypeScript estricto pasó con variables y parámetros sin uso habilitados. Expo Doctor obtuvo 20/20 y npm audit informó cero vulnerabilidades. El autolinking Expo detectó MapLibre para Android y no encontró `react-native-maps`.
- El bundle JavaScript Android y sus recursos se exportaron limpiamente en `dist/h635-clon/dist/android-i1`, con la URL de Render. La exportación no ejecuta el renderizador nativo. La prueba de cartografía comparó coordenada por coordenada los 107 caminos locales con FastAPI y verificó la caja de cámara y el radio del círculo. Los recorridos se comprobaron con muestras reproducidas.
- `expo prebuild --platform android --no-install` terminó en el clon con su propia instalación. Generó Gradle Wrapper **9.4.1**, `newArchEnabled=true` y el identificador `pe.edu.uns.campusia`. La generación emitió un aviso de Expo porque el ajuste preexistente `userInterfaceStyle` no se aplica a nivel de sistema Android sin `expo-system-ui`. Se mantuvo el tema de la aplicación y no se añadió esa dependencia. La compilación de desarrollo y la prueba física quedan pendientes del SDK Android.
- Se conservaron 19 pantallas, dos layouts, 429 PNG, cero ciclos estáticos y cero llamadas internas a `Alert.alert`. Se verificaron 54 operaciones HTTP y la huella OpenAPI `d17c725cafb68f056b5bae9037ca3c27f12ebcb218bac2ea004829a18f88a477`.
- La regresión conservó 34 ubicaciones, 107 caminos, 9 categorías, 14 edificios, 36 pisos y 140 ambientes. El grafo mantiene 313 aristas, 223 nodos, una componente y las huellas `dc629139fc69930bf9c8cf534424f9d6` y `56777b55f8d0921f4fb197196e8cdf79`. Puerta 1 → EPISI mantiene **325,31 m y 20 tramos**.

Permanece pendiente comprobar en Android la carga de MapLibre y el render real, interacción, cámara, marcadores, avisos y llegada. No se hicieron push, despliegues, cambios de base de datos, ni una compilación firmada de distribución. Coste adicional **S/ 0,00**.
