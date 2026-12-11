# H.6.5 · Consolidación y disponibilidad

El usuario confirmó el 10 de diciembre de 2026 que probó CampusIA en Android y aprobó H.6.4.5 y su complemento de diálogos, avisos contextuales, navegación y GPS dentro del alcance probado. H.6.4.5 queda cerrada en `551d1c23dc656253123e0672d072278f76230b58`. Se conserva el cierre de diálogos `344c246`, su candidato `2bc016279d36b52f9ab8614a94c27c0e3e7f3992` y la etiqueta anterior `h6.3-estable`.

La rama local `h6/consolidacion-h65` deriva de ese candidato. GitHub confirmó que `main` apuntaba a `60c83ff4abf67cc68163cbfb4abae825a855e2a0`. Es ancestro de la revisión de consolidación. El punto de recuperación `h6.4.5-aceptado` está incluido en un bundle Git local verificado. [Candidato y respaldo](candidato_estable.md)

## Cambios de conexión

- La aplicación comprueba `GET /api/v1/health` al abrirse y al volver al primer plano cuando necesita revalidar. Una comprobación en curso se comparte entre arranque, inicio de sesión y restauración. El último éxito se reutiliza durante 60 s. Salir del primer plano cancela el chequeo y el siguiente acceso puede retomarlo. No hay consultas periódicas de mantenimiento.
- Render puede recuperar una instancia Free en alrededor de un minuto tras la inactividad. El chequeo reserva hasta 55 s para el primer intento, 12 s para cada uno de los otros dos, y espera 2 s y 5 s entre intentos. El máximo programado es 86 s. En local, tres intentos de 4,5 s con pausas de 1 s y 2,5 s suman 17 s. A los 3,5 s se muestra la espera prolongada. El presupuesto de tiempo es exclusivo de salud. [Render Free](https://render.com/docs/free)
- Servicios disponibles, conexión recuperada, lentitud, indisponibilidad del servidor y fallo de PostgreSQL se distinguen por el resultado HTTP. El dato explícito de desconexión se usa solo cuando la plataforma lo proporciona. En Android un fallo de transporte por sí solo se muestra como «No pudimos conectar». Un fallo explícito de base de datos permite decidir cuándo reintentar manualmente.
- La interfaz de bienvenida mantiene acceso a la pantalla de cuenta. Los componentes de catálogo conservan la caché existente dentro de su vigencia. Se conserva la sesión guardada en SecureStore si la salud impide comprobarla. Cuando vuelve la conexión se retoma la renovación aplazada, que todavía no se había enviado. Una renovación ya enviada que falla se puede intentar de nuevo por acción del usuario. Solo un 401 confirmado sigue el flujo de expiración. Las solicitudes de escritura conservan un intento por acción explícita.
- Durante un recorrido, la pérdida de conectividad no elimina el trazado ya obtenido. El procesamiento local de GPS continúa y un recálculo fallido informa que puede mantenerse el recorrido y reintentar cuando vuelva la conexión.

Sin cambios de dependencias, migraciones, geometrías, contratos HTTP ni servicios remotos. H.6.5.3 y H.6.5.4 quedan preparadas para después de la autorización. Presupuesto adicional **S/ 0,00**.

## Dependencias y distribución

`npm audit` devolvió cero avisos y `pip-audit` no detectó vulnerabilidades conocidas en las versiones fijadas del manifiesto alojado. `pip check` aprobó en el entorno de QA. Se conserva Expo 58.1.2 y el override de minimatch 11.0.12. La revisión de rutas versionadas y de patrones de credenciales de alta confianza en el árbol candidato no produjo coincidencias. Las revisiones por patrones complementan la exclusión de secretos y respaldos de Git. [Auditoría de referencia H.6.4.2](../h64/auditoria_dependencias.md)

En el clon independiente, `npm ci` instaló 535 paquetes, TypeScript estricto aprobó con revisión de variables y parámetros sin uso y Expo Doctor aprobó 20/20. La exportación Android con caché limpia quedó en `dist/h635-clon/dist/android-h65`. Se inspeccionaron 476 archivos, incluido un bundle Hermes, sin coincidencias con los patrones de secretos o archivos privados utilizados. Se generó una exportación de Expo.

## Regresión local y cartografía

La única regresión integral aprobó 154 pruebas Pytest sin omisiones y 16 verificadores MJS. Se simuló arranque lento, recuperación, concurrencia, cancelación, conservación de sesión, una escritura sin repetición y avance GPS local con transporte caído. Se observó el aviso de deprecación de OpenTelemetry en la dependencia de FastAPI del clon. Se verificaron 54 operaciones HTTP y la huella OpenAPI `d17c725cafb68f056b5bae9037ca3c27f12ebcb218bac2ea004829a18f88a477`. Se conservaron 19 pantallas, dos layouts y 429 PNG, sin ciclos estáticos ni llamadas internas a Alert.alert.

El catálogo mantuvo 34 ubicaciones, 107 caminos, 9 categorías, 14 edificios, 36 pisos y 140 ambientes. El grafo mantuvo 313 aristas, 223 nodos y una componente conectada. Coincidieron las huellas de aristas `dc629139fc69930bf9c8cf534424f9d6` y nodos `56777b55f8d0921f4fb197196e8cdf79`. Puerta 1 → EPISI mantuvo 325,31 m y 20 tramos.

## Aceptación alojada comunicada por el usuario

El usuario confirmó que probó el candidato publicado `c3012d79d5b288c889d2425bc7ba714915283cd8` con Render y Supabase y aprobó las funcionalidades dentro del alcance probado. Informó que Supabase se pausó por inactividad, que lo reanudó manualmente y que la comprobación de salud volvió a indicar disponibilidad. La reanudación es la solución aplicada a esa incidencia. El informe del usuario no incluye una medición de rendimiento ni de arranque en frío. El punto de recuperación local para I.1 es `h6.5-estable`.
