# H.6.4.2 · Seguridad y preparación para producción

Rama local `h6/seguridad-h642`, derivada de `daf5009`. Candidato probado `a299874ab603c800501f908443dc3a5f1d61b290`. La etiqueta de recuperación local `h6.3-estable` permanece en `b529a5d`.

| Commit | Cambio |
| --- | --- |
| `b976c83` | Override de minimatch restringido a Expo Fingerprint. |
| `e1de197` | Revalidación de credenciales antes de emitir sesión. |
| `a299874` | Límite de cuerpos externos y fallback seguro de Mimi. |

## Hallazgos y correcciones

- **Dependencias JavaScript.** Tres entradas moderadas iniciales, correspondientes a dos avisos directos en `minimatch 10.2.6` y sus efectos transitivos. La actualización limitada a Fingerprint instala 11.0.12. Ambas auditorías npm posteriores devolvieron cero entradas conocidas. Se conserva Expo 58.1.2. El mapa de fuentes de Android no incluye esos módulos de herramientas. [Auditoría de dependencias](auditoria_dependencias.md)
- **Autenticación.** Una credencial reemplazada mientras se verificaba su hash podía continuar a la emisión. El servicio comprueba de nuevo credencial y cuenta activa bajo bloqueo de fila. La prueba comprueba 401 y ausencia de sesión para una credencial reemplazada.
- **Mimi.** El proveedor ahora tiene límites de respuesta explícitos y convierte formatos inesperados o excesivos en un fallo recuperable. Se conserva el híbrido y los controles de cuota, cuenta, ZDR, coste y concurrencia. Todos los ensayos de proveedor fueron simulados.
- **Controles conservados.** SecureStore, aislamiento de actividad, roles de API, privilegios del lector, restricción de `accesos_uns`, RLS de cuota, TLS y compresión pública negociada. La prueba existente de compresión comprueba que el perfil privado conserva `no-store` y se excluye de gzip. [Seguridad implementada](seguridad_implementada.md)

## Validación local

| Control | Resultado |
| --- | --- |
| QA PostgreSQL | 153 Pytest aprobadas, 0 omitidas, 0 fallos. Se conservaron las 148 anteriores y se añadieron 5 casos. |
| Cliente | 14 verificadores MJS, TypeScript estricto y Expo Doctor 20/20. Una ejecución intermedia de Expo Doctor falló al establecer TLS con la API de Expo. Se repitió y aprobó. |
| Dependencias Python | `pip check` aprobado y cero avisos conocidos en los tres perfiles auditados. |
| Expo | Instalación limpia, configuración prebuild, Fingerprint y exportación Android con caché limpia. Se conservaron 19 pantallas, 2 layouts, 429 PNG y 476 archivos de distribución. El mapa fuente adicional es un artefacto local de diagnóstico. |
| Contrato | 54 operaciones y OpenAPI SHA-256 `d17c725cafb68f056b5bae9037ca3c27f12ebcb218bac2ea004829a18f88a477`. |
| Cartografía | PostgreSQL 17.11, PostGIS 3.6.2 y pgRouting 4.0.1 en QA. Se conservan 34 ubicaciones, 107 caminos, 9 categorías, 14 edificios, 36 pisos, 140 ambientes, 313 aristas, 223 nodos y una componente. Ruta Puerta 1 → EPISI de 325,31 m en 20 tramos. |
| Dependencias internas | 0 ciclos estáticos detectados para el SHA validado. |
| Huellas | Aristas `dc629139fc69930bf9c8cf534424f9d6` y nodos `56777b55f8d0921f4fb197196e8cdf79`. |

La revisión por patrones de secretos en el árbol, índice, historial desde `60c83ff`, exportación y Hermes devolvió cero coincidencias. `backend/.env` y `credentials` se mantienen ignorados. Las plantillas dotenv siguen versionadas. El chequeo estático cubre sus patrones y archivos accesibles. La búsqueda de logs históricos en el directorio inspeccionado quedó limitada por el acceso al respaldo privado bajo `dist`, que quedó fuera de lectura y del conjunto distribuible. [Escáner local](../../scripts/pruebas/auditar_artefactos_h642.py)

Los cambios locales de `tsconfig.json` y `documentacion/validacion_render_h3.md` quedaron fuera. No se publicó ni desplegó el candidato. Supabase, Render y la cuota de OpenRouter se conservaron. Coste acumulado de servicios contratados S/ 0,00.

## Pendientes

La clave OpenRouter reportada como expuesta requiere rotación autorizada. La comprobación del proxy alojado, los recorridos GPS de campo, la aceptación física del nuevo candidato y los permisos definitivos del APK se mantienen como trabajos separados. H.6.4.3 debe comenzar tras la rotación, con validación privada, corpus sintético, proveedor y precio revisados, y conservación de los 71 turnos pendientes y del registro histórico de cuota. [Matriz de riesgos](matriz_riesgos.csv) · [Preparación para producción](checklist_produccion.md) · [Rotación](procedimiento_rotacion_secretos.md)
