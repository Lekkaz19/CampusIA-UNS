# H.6.3.5 · Integración y cierre técnico

Candidato de código `ba790440c3b5de37c0f2abc695a12e1b937dc1bb` de `h6/refactor-h63`. Base de la fase `d710469`. Versión estable publicada `60c83ff4abf67cc68163cbfb4abae825a855e2a0`. El usuario aprobó la aceptación funcional tras probar H.6.3 manualmente en su celular mediante Expo Go.

## Compatibilidad y seguridad

| Dependencia | Anterior | Candidato |
| --- | --- | --- |
| Expo | 58.1.1 | 58.1.2 |
| Expo Router | 58.0.34 | 58.0.35 |
| Expo SecureStore | 58.0.3 | 58.0.4 |
| Expo Status Bar | 58.0.5 | 58.0.6 |
| React Native | 0.88.1 | 0.88.2 |
| React Native Screens | 4.30.1 | 4.31.0 |

La alineación se realizó con `expo install` dentro del SDK 58. `expo install --check` confirmó la compatibilidad y `npm ls` resolvió las dependencias pares revisadas. Expo Doctor pasó de 19/20 a **20/20** en la copia independiente. La configuración de plugins de la aplicación se conservó.

Antes y después, npm informó tres entradas moderadas que describen la misma cadena `expo → @expo/fingerprint 0.22.0 → minimatch 10.2.6`. Los avisos directos son amplificación del trabajo al procesar patrones y discrepancias de coincidencia después de escaparlos. La remediación automática propuesta por npm exige Expo 52.0.49. Se conserva SDK 58 y queda registrada la revisión de una alternativa compatible para H.6.4. [GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249) · [GHSA-c859-jr93-m5j4](https://github.com/advisories/GHSA-c859-jr93-m5j4)

El clon usó Node 24.23.0, npm 11.21.3 y Python 3.11.9, con `npm ci` y un entorno virtual instalado desde los manifiestos y restricciones versionados. `pip check` aprobó. TypeScript aprobó en modo estricto con comprobación de parámetros y variables locales sin uso. Una prueba con archivos temporales en el clon confirmó la inclusión de declaraciones equivalentes a `expo-env.d.ts` y `.expo/types/**/*.ts` y la exclusión de `dist`. La modificación local de `tsconfig.json` elimina las dos inclusiones explícitas y cambia el formato de la lista de exclusión. Quedó fuera de los commits junto con `documentacion/validacion_render_h3.md`.

## Arquitectura y verificación

El texto del error 404 de Mimi quedó en su cliente. La caracterización confirmó que la fachada histórica conserva el mensaje de Mimi, mientras una consulta de catálogo conserva su 404 genérico. Los servicios de aplicación, puertos, adaptadores, infraestructura y fachadas se describen en [arquitectura implementada](arquitectura_implementada.md) y [reglas de dependencias](reglas_dependencias.md).

La primera ejecución del clúster aislado recopiló y ejecutó 147 pruebas, con 146 aprobadas y una fallida. La prueba de permisos detectó que el aprovisionamiento había concedido lectura de `accesos_uns` al lector. El commit `ba79044` sustituyó ese permiso general por la lista explícita permitida. La corrección afecta solo al asistente de QA. [Entorno reproducible](entorno_qa.md)

| Control final del clon | Resultado |
| --- | --- |
| PostgreSQL aislado | PostgreSQL 17.11, PostGIS 3.6.2 y pgRouting 4.0.1. El clúster se detuvo y el directorio temporal se eliminó al terminar. |
| Suite Pytest | 147 recopiladas, 147 ejecutadas y aprobadas, 0 fallos, 0 errores y 0 omisiones. FastAPI emitió un aviso de deprecación por la API de logs de OpenTelemetry. |
| Verificadores MJS | 14 ejecutados y aprobados, con cuentas y avisos sintéticos y el motor híbrido. |
| Contrato HTTP | 54 operaciones, incluidas las dos privadas de revisión de Mimi. Huella OpenAPI `d17c725cafb68f056b5bae9037ca3c27f12ebcb218bac2ea004829a18f88a477`. Las pruebas de configuración alojada conservaron el cierre de documentación pública. |
| Cartografía | 34 ubicaciones, 107 caminos, 9 categorías, 14 edificios, 36 pisos, 140 ambientes, 313 aristas, 223 nodos y una componente. Puerta 1 → EPISI mantuvo 325,31 m y 20 tramos. |
| Huellas del grafo | Aristas `dc629139fc69930bf9c8cf534424f9d6` y nodos `56777b55f8d0921f4fb197196e8cdf79`. |
| Validación manual | Aceptación funcional confirmada por el usuario en Expo Go. Quedan pendientes los recorridos GPS físicos dentro del campus y la evaluación externa de OpenRouter. |

## Comparación cuantitativa

| Medición | H.6.1 | H.6.2 | H.6.3 candidato |
| --- | ---: | ---: | ---: |
| Pantallas / layouts | 19 / 2 | 19 / 2 | 19 / 2 |
| PNG | 429 | 429 | 429 |
| Grupos cíclicos estáticos | 3 | 0 | 0 |
| Pytest recopiladas | 126 | 128 | 147 |
| Líneas de frontend, sin delegadores de una línea | 6 931 | 6 897 | 7 110 |
| Líneas de backend, sin código de pruebas | 4 025 | 4 002 | 4 497 |
| Referencias estáticas internas, incluidas pruebas y tipos | 624 | 650 | 812 |

La medición de los tres árboles lee los blobs de cada commit con `git archive` y separa frontend, backend, pruebas, delegadores, herramientas y documentación. Los resultados históricos de rutas AST se distinguen de la comparación de rutas efectivas en FastAPI. Las cifras de cobertura de H.6.2 corresponden a 27 pruebas aprobadas en su clon sin la base. Las referencias estáticas incluyen imports dentro de funciones y tipos, y tienen el alcance documentado en [reglas de dependencias](reglas_dependencias.md).

## Exportación Android

| Medición | H.6.3.4 | H.6.3.5 |
| --- | ---: | ---: |
| Bundle Hermes, bytes | 3 457 668 | 3 477 250 |
| Total, bytes | 9 376 071 | 9 395 653 |
| Archivos / recursos | 476 / 474 | 476 / 474 |

La exportación se ejecutó con caché limpia, dependencias propias del clon y carga de dotenv deshabilitada. La comparación de recursos conservó el mismo conjunto de nombres. La revisión del manifiesto de archivos y de patrones de tokens y cadenas de conexión en Hermes no detectó coincidencias. No se generó un APK. Las cifras describen tamaño, sin inferencias de rendimiento. [Métricas y evidencia por SHA](metricas_h63.json)

## Commits de trabajo

| Commit | Cambio |
| --- | --- |
| `b18ab77` | Alineación de las seis dependencias Expo |
| `5e67b54` | Mensaje 404 de Mimi en su cliente y caracterización |
| `f70b5cd` | Asistente QA aislado y medición por SHA |
| `ba79044` | Permisos mínimos del lector QA y trazabilidad del contrato |

## Aceptación funcional del usuario

El 10 de diciembre de 2026, el usuario confirmó que ejecutó H.6.3 desde su celular mediante Expo Go y que todas las funcionalidades que probó funcionaron correctamente. La aceptación corresponde al alcance probado por el usuario. La confirmación no enumera casos individuales ni identifica cuál modalidad utilizó. Los recorridos GPS físicos dentro del campus y los 71 turnos de evaluación externa de OpenRouter quedan pendientes. El punto local de recuperación es la etiqueta `h6.3-estable`. [Protocolo Android](protocolo_android.md)

Render, Supabase, Tailscale y la cuota exterior quedaron intactos. Los 71 turnos históricos de evaluación externa siguen pendientes. La fase tuvo un coste de S/ 0,00 y se conserva en commits locales. Para H.6.4 quedan la revisión compatible de minimatch y las mediciones controladas de arranque, búsqueda, navegación y latencia de Mimi.
