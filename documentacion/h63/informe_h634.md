# H.6.3.4 · Arquitectura del frontend

Validación local del 10 de diciembre de 2026 en `h6/refactor-h63`, con `5b81c99` como base y `60c83ff4abf67cc68163cbfb4abae825a855e2a0` como versión publicada de referencia.

## Separación de responsabilidades

Las fachadas de API reunían transporte, caché, sesión y operaciones de varios dominios. El contexto global de sesión coordinaba SecureStore, actividad y datos de pantalla. Mimi procesaba contexto, respuestas y navegación en el componente visual. El proveedor GPS administraba directamente el observador nativo. Ahora `app/` mantiene los segmentos y layouts de Expo Router. Nueve entradas largas delegan en sus pantallas de dominio. Las rutas históricas y el cableado de los proveedores conservan sus puntos de entrada.

```mermaid
flowchart LR
  Routes["19 rutas + 2 layouts de Expo Router"] --> Screens["Pantallas y componentes de dominio"]
  Screens --> Overlay["Controles compartidos"]
  Screens --> Auth["useAuthState / authSession"]
  Screens --> Activity["useActivity / activityModel"]
  Screens --> Mimi["useMimiConversation / conversationModel"]
  Screens --> Nav["NavigationProvider / navigationSessionModel"]
  Screens --> Notices["CampusNotices / noticeRefresh"]
  Nav --> GPS["GpsProvider / gpsObserver / gpsModel"]
  Auth --> Secure["SecureStore"]
  Activity --> Guest["Actividad local del visitante"]
  Auth --> APIs["Clientes de dominio"]
  Activity --> APIs
  Mimi --> APIs
  Nav --> APIs
  GPS --> APIs
  Notices --> APIs
  APIs --> Session["Vinculación de sesión privada"]
  APIs --> HTTP["Transporte HTTP"]
  Session --> HTTP
  HTTP --> Cache["Caché y deduplicación"]
  HTTP --> FastAPI["FastAPI"]
  Facades["Fachadas de compatibilidad"] --> APIs
```

| Área | Implementación |
| --- | --- |
| Transporte | `shared/services/http.ts` concentra URL, JSON, errores, cabeceras, cancelación y timeouts. `privateSession.ts` vincula las peticiones a la sesión activa. Ambos usan la caché existente. Las fachadas `campus.ts` y `account.ts` mantienen sus exportaciones históricas. |
| Servicios | Clientes de autenticación, actividad privada, catálogo, proximidad, navegación, avisos, administración y Mimi en sus dominios. Conservan métodos, rutas, plazos y política de caché. Los clientes de dominio consumen el transporte directamente. |
| Sesión y perfil | `useAuthState` adapta SecureStore, vencimiento y vinculación del token a las peticiones. `authSession` comparte una renovación ante restauraciones concurrentes y mantiene el control por generación. `activityModel` separa la lectura de datos del visitante y el filtrado de instantáneas por cuenta. |
| Mimi | `useMimiConversation` controla envíos, cancelación y contexto. `conversationModel` decide de forma comprobable cuándo incluir una medición aprobada y cómo representar acciones de ficha, ruta, aviso y proximidad. Una respuesta de un token anterior queda descartada. El teclado, el avatar y la presentación siguen en los componentes visuales. |
| Navegación y GPS | `navigationSessionModel` valida rutas preparadas y calcula duración e historial. `gpsObserver` posee permisos, suscripción nativa, temporizadores y cancelación. `GpsProvider` coordina el primer plano y comparte ese observador. `gpsModel` conserva los umbrales y separa el criterio de reutilización de validaciones. El historial continúa sin coordenadas exactas. |
| Catálogo y mapa | Se conservaron transformaciones existentes de búsqueda, marcadores, inventario por piso y agrupación. Permanecen el proveedor del mapa y las variantes de densidad. |
| Avisos y administración | `noticeRefresh` controla la consulta periódica, la actualización agrupada tras cambios y la cancelación al desmontar. Los componentes consumen los clientes de avisos y catálogo. El servidor conserva la decisión de vigencia y los permisos. |
| Componentes compartidos | `OverlayControls` reúne los paneles inferiores, la barra de búsqueda y los botones que ya compartían varios dominios. Conserva el JSX, estilos y medidas existentes. La dependencia del selector de fecha hacia navegación desapareció. |

Los patrones utilizados son composición, adaptadores, hooks personalizados, servicios por dominio y funciones puras comprobables. Las dos fachadas mantienen dependencias hacia funcionalidades para compatibilidad y quedan fuera del transporte genérico. Se conservó el tratamiento específico de una respuesta 404 de Mimi en la capa HTTP para mantener el mensaje de los consumidores históricos. Las renovaciones y revocaciones mantienen su excepción de cancelación para que el coordinador pueda invalidar una sesión saliente.

## Comparación

| Medición | Base | Candidato |
| --- | ---: | ---: |
| Archivos TypeScript de app y src analizados | 77 | 103 |
| Referencias estáticas relativas | 510 | 577 |
| Referencias de shared hacia features | 6 | 18, todas en las dos fachadas |
| Ciclos estáticos | 0 | 0 |
| Pantallas / layouts / PNG | 19 / 2 / 429 | 19 / 2 / 429 |
| Líneas de fachada de campus / cuentas | 260 / 75 | 22 / 12 |
| Líneas del contexto de sesión / hook de autenticación | 179 / — | 107 / 82 |
| Líneas de la vista de Mimi / hook / modelo | 284 / — / — | 175 / 103 / 53 |
| Líneas del proveedor de navegación / modelo de sesión | 271 / — | 239 / 47 |
| Líneas del proveedor GPS / observador | 214 / — | 95 / 135 |
| Líneas del proveedor de avisos / coordinador | 96 / — | 62 / 56 |
| Bytes del bundle Android Hermes | 3 444 117 | 3 457 668 |
| Bytes de la exportación Android | 9 362 520 | 9 376 071 |

Las referencias cuentan imports y reexportaciones, incluidas las de tipos. El aumento refleja la separación en módulos y las reexportaciones compatibles. El conteo estático complementa las comprobaciones de ejecución.

## Validación

- **TypeScript.** Pasó en el árbol local y en una copia de Git del candidato con Node 24.23.0, TypeScript estricto, control de variables locales y parámetros sin uso. La copia usó el `tsconfig.json` versionado y las dependencias instaladas del mismo lockfile.
- **Configuración local previa.** La diferencia de `tsconfig.json` retira `expo-env.d.ts` y `.expo/types/**/*.ts` de la lista explícita y reformatea `exclude`. Esa omisión podría reducir la cobertura de declaraciones generadas si se habilitan y existen. El export verificado no generó esos archivos ni utiliza rutas tipadas habilitadas. El candidato conserva las inclusiones versionadas. Tanto este cambio local como `documentacion/validacion_render_h3.md` siguen fuera de los commits.
- **Verificadores MJS.** Pasaron los 14. Incluyen la nueva prueba de arquitectura y los casos focalizados de sesión, cancelación, deduplicación, ámbito de actividad, Mimi, navegación, GPS y avisos. El verificador HTTP de cuentas usó tres roles efímeros en una transacción local revertida al finalizar.
- **Backend y cartografía.** Pytest aprobó 147 pruebas sin omisiones. El comparador mantuvo 54 rutas y la huella OpenAPI `d17c725cafb68f056b5bae9037ca3c27f12ebcb218bac2ea004829a18f88a477`. Se confirmaron 34 ubicaciones, 107 caminos, 9 categorías, 14 edificios, 36 pisos, 140 ambientes, 313 aristas, 223 nodos y una componente. Puerta 1 → EPISI conservó 325,31 m y 20 tramos.
- **Expo Doctor.** El commit base y el frontend refactorizado obtuvieron 19/20. El diagnóstico de versiones señaló Expo 58.1.1 → 58.1.2, Expo Router 58.0.34 → 58.0.35, SecureStore 58.0.3 → 58.0.4, Expo Status Bar 58.0.5 → 58.0.6, React Native 0.88.1 → 0.88.2 y React Native Screens 4.30.1 → 4.31.0. El ajuste de versiones queda separado del refactor.
- **Exportación Android.** La exportación limpia de `63f2ec2` pasó. Ambas exportaciones contienen 476 archivos y el mismo conjunto de 474 recursos exportados. En un primer intento con directorios que compartían las dependencias instaladas, Metro volvió a usar referencias de la copia base. La medición del candidato procede de la ejecución verificada con `--clear`, que resolvió los recursos desde la copia correcta. Las cifras miden tamaño, sin inferir rendimiento.
- **Compatibilidad visual.** Las extracciones conservaron la presentación y las configuraciones de interfaz. La comparación en Android físico, incluidos GPS en campo, teclado, gestos y áreas seguras, queda pendiente.

## Commits

| Commit | Bloque |
| --- | --- |
| `416bbdb` | Caracterización de concurrencia de sesión y caché |
| `45a1bd8` | Transporte HTTP y clientes por dominio |
| `2e4a8b0` | Autenticación y actividad privada |
| `c7acd7c` | Conversación y acciones de Mimi |
| `f786fd1` | Reglas de navegación y GPS |
| `d67c009` | Delegación de pantallas y actualización de avisos |
| `590937b` | Controles transversales y verificación arquitectónica |
| `63f2ec2` | Ciclo de observación GPS independiente de React |

## Expo Go en Android

Desde la raíz, activa Node 24.23.0 y arranca Metro. Conecta el teléfono y la PC a la misma red para abrir la vista de desarrollo por LAN. Expo Go usa ese enlace para cargar el código local y la aplicación consume la API publicada por HTTPS.

```powershell
fnm env --shell powershell | Out-String | Invoke-Expression
fnm use 24.23.0
$env:EXPO_PUBLIC_API_URL = 'https://uns-campusia-validation.onrender.com'
npx expo start --lan
```

Para repetir la exportación con la misma URL, ejecuta `npx expo export --clear --platform android --output-dir dist/h634-android`. El resultado local contiene el bundle y los recursos para Android.

Escanea el QR con Expo Go. Verifica cambio entre cuenta y visitante, favoritos por cuenta, envío y cancelación en Mimi, edición de un aviso de prueba y actualización en el mapa. Dentro del campus, comprueba permisos GPS, recálculo y llegada aproximada. La espera de Render Free puede afectar la primera consulta.

La fase se mantuvo local con coste de S/ 0,00. Los servicios alojados, las migraciones, el grafo y la cuota de OpenRouter quedaron intactos. H.6.3.5 puede comenzar con un bloque independiente de alineación de dependencias de Expo, seguido de una validación física de los flujos críticos.
