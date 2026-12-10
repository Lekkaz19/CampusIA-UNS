# H.6.3.3 · Autenticación, usuarios, administración y avisos

Validación local del 10 de diciembre de 2026 en `h6/refactor-h63`, a partir de H.6.3.2 (`06a3f9f`). La versión publicada de referencia es `60c83ff4abf67cc68163cbfb4abae825a855e2a0`.

## Arquitectura

Antes, los routers combinaban validación de entrada, permisos, reglas de negocio y SQL. Mimi obtenía la sesión importando la dependencia HTTP de autenticación. Ahora los routers conservan los modelos, parámetros y códigos del contrato y delegan en funciones que reciben sus datos y conexiones explícitamente. `main.py` registra los adaptadores y traduce `ApplicationError` a la respuesta HTTP existente, incluida la cabecera `Retry-After` cuando corresponde.

```mermaid
flowchart LR
    HTTP["Routers FastAPI"] --> Dependencies["Dependencias HTTP de autenticación"]
    HTTP --> Auth["Servicio de autenticación"]
    HTTP --> Activity["Actividad privada"]
    HTTP --> Admin["Administración"]
    HTTP --> Notices["Servicio de avisos"]
    Dependencies --> Auth
    Mimi["Autorización privada de Mimi"] --> Auth
    Mimi --> Roles["Política de roles"]
    Admin --> Roles
    Notices --> Roles
    Auth --> Repository["Repositorio de cuentas y sesiones"]
    Activity --> Repository
    Admin --> Repository
    Admin --> Audit["Persistencia de auditoría"]
    Notices --> Audit
    Repository --> PG[("PostgreSQL")]
    Audit --> PG
    Activity --> PG
    Admin --> PG
    Notices --> PG
```

| Archivos | Responsabilidad |
| --- | --- |
| `backend/modules/auth/{router,dependencies,contracts}.py` | Validación de entrada, dependencias FastAPI y adaptación HTTP. El router conserva las exportaciones que usan los scripts locales antiguos. |
| `backend/modules/auth/{credentials,policies,service,repository}.py` | Scrypt, normalización de correo, roles, alta, inicio, resolución, renovación y revocación de sesiones. El repositorio reúne el acceso a cuentas, credenciales y sesiones activas, y la revocación por usuario. |
| `backend/modules/usuarios/{router,contracts,activity,administration}.py` | Preferencias, favoritos, recientes, recorridos, historial GPS y navegaciones. Administración conserva paginación, revalidación del administrador bajo bloqueo, revocación y edición de descripción y referencia del catálogo. |
| `backend/modules/avisos/{router,contracts,service,policies}.py` | Consultas públicas y de gestión, creación, edición, publicación y retiro. Reglas reutilizables de propiedad, vigencia y vencimiento. |
| `backend/core/application_errors.py`, `backend/main.py`, `backend/infrastructure/audit.py` | Fallos de negocio, traducción HTTP y escritura de auditoría dentro de la transacción del llamador. |
| `backend/modules/mimi/hosted.py`, `scripts/administracion/{administrador_inicial_h,cuentas_validacion_h4}.py` | Mimi resuelve directamente la sesión y comprueba el rol y la lista privada. Los scripts consumen las funciones de credenciales sin importar el router. |
| `backend/tests/{test_cuentas,test_account_architecture}.py` | Caracterización HTTP, pruebas independientes de políticas, fronteras y reversiones con PostgreSQL. |

Se usaron servicios de aplicación, adaptadores HTTP y un repositorio pequeño con inyección explícita de la conexión. Los servicios de actividad y avisos mantienen su SQL parametrizado. Los contextos de los pools conservan la responsabilidad de confirmar o revertir las operaciones. La única confirmación anticipada sigue siendo la del limitador de intentos, que debe persistir aun cuando falle la autenticación.

El listado, el detalle y los marcadores del mapa comparten los predicados públicos. El mapa conserva las publicaciones futuras solo para calcular el próximo cambio. El resumen administrativo reutiliza la vigencia temporal y mantiene su conteo de borradores y programados. Proximidad y Mimi conservan la vista restringida `campusia.avisos_vigentes` para el rol lector. Proximidad incorpora su vista separada de pruebas cuando corresponde. El panel de gestión conserva borradores, retirados, vencidos y las reglas de acceso del autor y los administradores.

## Verificación

| Control | Resultado |
| --- | --- |
| Caracterización antes de la extracción | 12 pruebas aprobadas en `test_cuentas.py`. Se fijó el mismo 401 y cuerpo de error para la sesión vencida y la cuenta desactivada en perfil, favoritos y renovación. |
| Cuentas y Mimi alojado en QA, después de la extracción | 16 aprobadas, incluidas sesión, privacidad y cuota con proveedor simulado. |
| Pytest completo | 147 aprobadas, 0 omitidas en la ejecución final. Se conservaron las 140 anteriores y se añadieron 7. |
| Atomicidad | Fallos inducidos de emisión y auditoría confirmaron la reversión de la renovación, cambio de clave, cambio de rol y activación, revocación asociada y publicación de avisos. Las pruebas usaron transacciones locales desechables. |
| Contrato HTTP | 54 rutas efectivas y la misma huella OpenAPI `d17c725cafb68f056b5bae9037ca3c27f12ebcb218bac2ea004829a18f88a477`. Se utilizó el comparador existente. |
| Importaciones y frontend | 0 ciclos estáticos. TypeScript estricto aprobado con Node 24.23.0 y la configuración local preexistente. Se conservaron 19 pantallas, 2 layouts y 429 PNG versionados. |
| Cartografía y rutas | 34 ubicaciones, 107 caminos, 9 categorías, 14 edificios, 36 pisos y 140 ambientes. Grafo de 313 aristas y 223 nodos, en una componente. Puerta 1 → EPISI conservó 325,31 m y 20 tramos. La regresión GPS verificó 24 consultas HTTP locales. |

Comandos de validación ejecutados desde la raíz, con las variables de QA locales para las pruebas que las requieren.

```powershell
.\.venv\Scripts\python.exe -m pytest backend/tests -q
.\.venv\Scripts\python.exe -m scripts.contratos_h62 --compare documentacion/h62/contrato_http_base.json
.\.venv\Scripts\python.exe -m scripts.verificar_gps_http
fnm use 24.23.0
node node_modules/typescript/bin/tsc --noEmit
```

Se conservaron el hash scrypt, los tokens opacos, el registro público cerrado en el entorno alojado, el aislamiento por cuenta y las restricciones privadas de Mimi. La revisión privada sigue desactivada por defecto. Las comprobaciones fueron locales, con inferencia simulada. Los 71 turnos históricos siguen pendientes y la cuota externa quedó intacta. Coste de servicios contratados en esta fase: S/ 0,00.

## Commits y alcance pendiente

| Commit | Contenido |
| --- | --- |
| `4893b28` | Caracterización de sesiones vencidas y cuentas inactivas. |
| `5141779` | Autenticación, sesiones, políticas y desacoplamiento de Mimi. |
| `6231721` | Servicio de avisos y políticas compartidas. |
| `646efdd` | Actividad privada y administración. |
| `222afa3` | Pruebas de arquitectura y atomicidad. |

La etapa cerró con commits locales. Las modificaciones preexistentes de `tsconfig.json` y `documentacion/validacion_render_h3.md` quedaron fuera. La comprobación física y alojada corresponde a una futura publicación autorizada. El SQL de las vistas y el de los endpoints públicos expresan reglas similares bajo permisos distintos. Cualquier cambio futuro de vigencia requiere verificar ambas superficies.

Para H.6.3.4 se propone caracterizar y separar la lógica de sesión y actividad de los componentes de presentación del frontend, en un bloque independiente y conservando los flujos aprobados.
