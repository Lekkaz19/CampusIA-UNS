# Fase H · seguridad, identidad y privacidad

## Controles aplicados

- FastAPI mantiene sesiones opacas almacenadas por hash. Los tokens se generan aleatoriamente con 32 bytes, expiran a los siete días y tienen un máximo de treinta días desde la emisión original. Al renovar se invalida el token anterior. Cerrar sesión o cambiar la contraseña revoca las credenciales correspondientes. Expo utiliza SecureStore. Las URL HTTPS tienen espacios de sesión independientes.
- Las contraseñas se verifican con scrypt con N=131072, r=8, p=1 y sal aleatoria. Se ejecuta un hash a la vez por proceso para evitar que las peticiones paralelas agoten la memoria de Render. El cliente conserva su comportamiento de visitante. El backend comprueba los permisos de miembro, empleado y administrador con la sesión vigente.
- El alojamiento bloquea el registro público mientras se valida un mecanismo institucional y oculta Swagger, ReDoc y OpenAPI. Las rutas públicas de visitante siguen disponibles. Las rutas sensibles y las de GPS responden con `Cache-Control: no-store`.
- El control externo limita los cuerpos JSON a 16 KiB y aplica límites por grupo por minuto de 24 para Mimi, 100 para GIS y 240 para las demás rutas de la API. Autenticación conserva el contador PostgreSQL por IP y correo. El contador general por proceso vive en memoria y reinicia si Render suspende la instancia. La salud queda fuera de esos límites. El registro de solicitudes evita URL, conversaciones, coordenadas, tokens y direcciones.
- PostgreSQL alojado exige `verify-full`, roles separados y certificado de confianza. Los permisos se configuran expresamente después de restaurar. La app de producción usa HTTPS y solamente recibe la dirección pública. Para activar webs cliente, configura orígenes CORS exactos.
- La clasificación de Mimi y sus herramientas permanecen separadas. Los modelos solo proponen argumentos estructurados; las entidades se resuelven contra el catálogo. El proceso web carece de un proveedor externo activo y no expone ejecutores de diagnóstico.

La auditoría npm de dependencias de producción reportó tres entradas moderadas en la cadena `expo → @expo/fingerprint → minimatch` y ninguna alta o crítica. Los avisos de origen afectan a patrones glob y al escapado de cadenas. La propuesta automática de npm implica volver a Expo 52.0.49. Se conservó SDK 58 y se dejó pendiente una actualización compatible de la dependencia de Expo. El informe JSON está bajo `dist/fase-h`. [GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249) · [GHSA-c859-jr93-m5j4](https://github.com/advisories/GHSA-c859-jr93-m5j4)

## Verificación institucional

La documentación de matrícula de la UNS confirma que la institución asigna cuentas a estudiantes y que usa un sistema académico. Falta confirmar con la unidad responsable qué dominios y subdominios se autorizan para cada población y si existe SSO aprobado para CampusIA. Un correo con un dominio determinado no acredita matrícula vigente, empleo ni permisos. [Guía de matrícula UNS](https://www.uns.edu.pe/archivos/guia_basica_matricula_2022.pdf) · [Reglamento de datos de estudiantes](https://www.uns.edu.pe/archivos/reglamento_proteccion_datos_estudiantes.pdf)

Resend publica un nivel Free y exige un dominio emisor verificado para correo general. Sin ese permiso, mantén desactivados la verificación automática, la recuperación de contraseña y el registro alojado. El cambio autenticado con la contraseña actual continúa disponible. Con correo más adelante, usa tokens opacos de alta entropía guardados por hash, vencimiento corto, consumo atómico, rotación con cada reenvío, límites por cuenta y dirección, una respuesta pública uniforme y revocación de sesiones al restablecer. [Precios Resend](https://resend.com/pricing) · [Dominios verificados](https://resend.com/docs/dashboard/domains/introduction)

Para validación, el responsable aprueba manualmente cuentas ficticias. Crea el primer administrador con el comando siguiente desde un proceso local autorizado. El script usa TLS y solicita el destino y la contraseña en la terminal. Se bloquea cuando ya existe un administrador.

```powershell
$env:PGSSLROOTCERT = 'C:/ruta/privada/uns-db.crt'
.\.venv\Scripts\python.exe -m scripts.administrador_inicial_h --service campusia_h_owner --database postgres
```

La aprobación manual institucional consiste en corroborar la identidad y relación vigente por un canal autorizado y registrar la decisión en un entorno administrativo. Un operador autorizado puede marcar `verificado` en una transacción sobre el UUID exacto de la cuenta, dejando constancia en `campusia.auditoria` con el UUID de un administrador que aprobó la acción. Confirma que se ha actualizado una sola cuenta. Para asignar un rol aplica la autorización administrativa existente. En una recuperación de administrador, confirma su identidad y autorización fuera de la app, toma un respaldo, actualiza la contraseña con un hash generado por `backend.auth.password_hash` desde un prompt oculto y revoca sus sesiones en la misma transacción. No uses una contraseña predeterminada ni envíes credenciales por canales públicos.

## Borrador de aviso de privacidad para revisión de la UNS

CampusIA orienta a visitantes y usuarios dentro del Campus I. Puede utilizarse como visitante. Para una cuenta, se procesan el nombre, el correo y los datos necesarios para iniciar sesión y gestionar favoritos, consultas recientes, recorridos, avisos y preferencias. Las contraseñas se guardan como hashes. Si concedes permiso, el dispositivo obtiene la ubicación mientras utilizas la aplicación y la envía a la API para validar cobertura, calcular recorridos y consultar lugares próximos. Puedes revocar el permiso y seguir buscando mediante referencias manuales. El historial de recorridos guarda referencias y métricas de sesión. Las coordenadas personales y las trayectorias completas se procesan de forma transitoria. El uso de Mimi en esta validación consulta el catálogo del campus sin un proveedor externo de conversación.

En validación alojada, Render procesa las solicitudes y Supabase almacena los datos autorizados. Antes de aceptar cuentas reales, la UNS debe aprobar el responsable, los canales de contacto y atención de derechos, finalidades, base jurídica, periodos de retención, encargados y transferencias internacionales aplicables. Debe revisarse también el inventario de datos, el procedimiento de incidentes y la inscripción del banco si corresponde. Este borrador se somete a revisión institucional antes de publicarse, conforme a la Ley N.º 29733 y su Reglamento aprobado por el D. S. N.º 016-2024-JUS. [Reglamento oficial](https://www.gob.pe/institucion/anpd/normas-legales/6554453-16-2024-jus)

## Experimento de Mimi con Groq

La base de comparación es G.2 híbrido y su evaluación sintética independiente. Hasta revisar la consola Free, son candidatos `openai/gpt-oss-20b` y `qwen/qwen3.8-27b` si ambos aparecen habilitados en la cuenta. Groq documenta JSON estructurado para esos modelos. El experimento usa el modo JSON común y valida el esquema en CampusIA. La prueba usa exclusivamente el corpus sintético cerrado y solo consulta el modelo cuando el híbrido necesita ayuda. Conserva las respuestas deterministas ante fallos, aplica un máximo de llamadas igual al tamaño del corpus y corta ante el primer error HTTP. Registra puntuación, llamadas, errores, tokens devueltos por el proveedor y latencias. [Modelos](https://console.groq.com/docs/models) · [Cuotas](https://console.groq.com/docs/rate-limits) · [Salidas estructuradas](https://console.groq.com/docs/structured-outputs)

La tabla publicada de Free para ambos candidatos indica 30 solicitudes por minuto, 1.000 por día, 8.000 tokens por minuto y 200.000 por día. Confirma los valores efectivos de la cuenta antes de usar la clave. [Límites de Groq](https://console.groq.com/docs/rate-limits)

Crea una clave solo tras comprobar que el proyecto permanece en Free sin facturación. Revisa Data Controls y Zero Data Retention. Groq documenta almacenamiento excepcional por fiabilidad o abuso en ausencia de ese ajuste y ubica su almacenamiento en EE. UU. En la evaluación excluye cuentas, GPS, conversaciones reales y datos personales; cualquier envío real requiere autorización expresa y revisión institucional. [Tratamiento de datos](https://console.groq.com/docs/your-data)

```powershell
$secret = Read-Host 'Clave Free de Groq' -AsSecureString
try {
  $env:GROQ_API_KEY = [Net.NetworkCredential]::new('', $secret).Password
  .\.venv\Scripts\python.exe -m scripts.evaluar_groq_h --confirm-free --model openai/gpt-oss-20b
} finally {
  Remove-Item Env:GROQ_API_KEY -ErrorAction SilentlyContinue
  $secret.Dispose()
}
```

La fase local prepara el experimento. En este entorno aún faltan una clave Free y la confirmación de cuota de la cuenta para ejecutar inferencia con Groq.

