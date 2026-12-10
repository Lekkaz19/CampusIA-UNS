# Auditoría de dependencias H.6.4.2

## JavaScript

La línea base usa Expo 58.1.2 y Fingerprint 0.22.0. Tanto `npm audit --json` como `npm audit --omit=dev --json` informaron tres entradas moderadas. Dos avisos afectan directamente a la misma dependencia transitiva, `minimatch 10.2.6`. Las entradas de `@expo/fingerprint` y `expo` son el efecto de esa cadena, no avisos directos adicionales.

| Aviso | Severidad | Primera versión corregida | Alcance |
| --- | --- | --- | --- |
| [GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249) | Moderada | 11.0.1 | Trabajo de procesamiento de patrones. Afectaba a 10.2.6. |
| [GHSA-c859-jr93-m5j4](https://github.com/advisories/GHSA-c859-jr93-m5j4) | Moderada | 11.0.8 | Fidelidad del escape de patrones. Afectaba a 10.2.6. |
| [GHSA-cf2h-pxjq-68xw](https://github.com/advisories/GHSA-cf2h-pxjq-68xw) | Alta | 11.0.7 | Regresión de compilación de patrones en parte de 11.x. |
| [GHSA-hqmv-qgp3-jx75](https://github.com/advisories/GHSA-hqmv-qgp3-jx75) | Moderada | 11.0.8 | Retención de memoria de caché en parte de 11.x. |
| [GHSA-3924-r96c-gp9w](https://github.com/advisories/GHSA-3924-r96c-gp9w) | Baja | 11.0.10 | Integridad de la caché en parte de 11.x. |

El registro devolvió 58.1.2 como Expo estable más reciente de la línea 58 y 0.22.0 como única versión 0.22.x de Fingerprint. Esta última exige `^10.2.6`. El issue SDK 58 continúa documentando el pin. La corrección de npm que proponía bajar a Expo 52 no es compatible con la fase. [Issue de Expo](https://github.com/expo/expo/issues/52735)

El override fija 11.0.12 únicamente para `@expo/fingerprint@0.22.0`. Fingerprint consume el constructor `Minimatch` por CommonJS y sus miembros `pattern`, `negate` y `match()`. El lockfile agrega `@isaacs/nonrecursive-glob-match`. La versión 11 mantiene los puntos de entrada CommonJS y ESM, cambia el procesamiento interno de segmentos y retira `makeRe`, `AST`, la propiedad `regexp` y opciones de depuración. Esos cambios motivan el alcance restringido del override y la verificación del fingerprint. [Cambios en minimatch 11](https://github.com/isaacs/minimatch/blob/main/changelog.md) · [Versión 11.0.12](https://github.com/isaacs/minimatch/releases/tag/v11.0.12)

La presencia en `--omit=dev` describe cómo npm clasifica la dependencia transitiva. La inspección del bundle Android mediante mapas de fuentes distingue esa clasificación del código efectivamente empaquetado. Los mapas generados para esta inspección quedan en la copia local de QA.

Ambas auditorías posteriores devolvieron cero entradas. El clon ejecutó `npm ci`, `npm ls`, `expo install --check` y las pruebas de configuración y exportación. Fingerprint generó 27 fuentes. En las 1 295 rutas del mapa de fuentes Android no se identificaron módulos de `minimatch` ni `@expo/fingerprint`. La exportación de auditoría contiene 476 archivos de distribución y un mapa adicional de diagnóstico. La aceptación física en Expo Go de este candidato específico queda pendiente.

## Python

Se ejecutó `pip-audit` 2.10.1 desde un entorno independiente. El perfil alojado fija 19 dependencias, entre ellas FastAPI 0.165.1, Starlette 1.10.0, Uvicorn 0.55.0, Psycopg 3.3.9 y Pydantic 2.14.4. El perfil de desarrollo agrega herramientas de prueba y bibliotecas HTTP, y el de evaluación agrega HTTPX. El perfil de recursos para generar gráficos y los modelos experimentales tienen uso local.

El aviso de OpenTelemetry observado en QA corresponde a una API de logs deprecada desde `opentelemetry-api 1.46.0`. El manifiesto alojado fija 1.45.3. El aviso no se trató como una vulnerabilidad ni motivó una actualización de producción.

`pip-audit` devolvió cero avisos conocidos para los 19 paquetes alojados, los 26 resueltos para evaluación y los 34 instalados en el entorno de desarrollo del clon. `pip check` aprobó. Los manifiestos Python se conservaron, por lo que su línea base y su estado final coinciden. El alcance de esta auditoría son los paquetes Python enumerados por perfil.
