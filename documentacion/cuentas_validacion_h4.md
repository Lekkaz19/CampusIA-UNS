# Fase H.4 · Cuentas de validación y verificación de usuarios

## Alta de las tres cuentas

Abre una terminal interactiva de PowerShell en la raíz del proyecto.

```powershell
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\scripts\cuentas-validacion-h4.ps1
```

Confirma el proyecto escribiendo `campusia-uns`. El asistente solicita correo, nombre, contraseña y confirmación para administrador, empleado y miembro. Introduce tres correos y contraseñas distintos. Usa datos de validación bajo tu control. La contraseña se introduce sin eco y se conserva un hash scrypt en PostgreSQL. El asistente lee el secreto DPAPI de la cuenta de migración, conecta con `verify-full` y comprueba TLS en el tramo interno. Las cuentas se crean en una transacción y conservan `verificado=false`. Si uno de los correos existe, se cancela el alta de las tres.

El programa prueba automáticamente el inicio de sesión real en Render, renovación, rol, gestión, permisos, revocación y actividad aislada. En una cuenta de miembro vacía agrega y retira un favorito, una ficha reciente y una consulta de ruta para verificar persistencia y separación. La prueba de edición administrativa usa un identificador inexistente. Puedes repetir la comprobación de las mismas cuentas sin darlas de alta de nuevo:

```powershell
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\scripts\cuentas-validacion-h4.ps1 -SoloVerificar
```

En Expo Go, abre el backend HTTPS de Render. Inicia con cada cuenta, vuelve a abrir la app para verificar SecureStore, comprueba su actividad y cierra sesión antes de cambiar de rol. Ajusta las preferencias de proximidad y verifica que otro perfil conserva sus propios valores. Las preferencias de proximidad son locales, se guardan por usuario y se verifican en dispositivo. El endpoint `/auth/preferencias` de la API cubre el mapa satelital. Si la computadora agota el contador temporal de intentos, espera la pausa indicada por el backend antes de repetir.

El ensayo HTTPS con tres usuarios técnicos independientes confirmó inicio de sesión real, rotación del token, recuperación de perfil, lectura de preferencias, revocación, permisos de administración y avisos, rechazo y alcance de la edición de ubicaciones, favoritos, recientes, historial y separación entre cuentas. Las tres identidades técnicas se retiraron al terminar. Las tres cuentas que el operador cree con el asistente se conservan. La prueba física con esas cuentas y las preferencias de proximidad sigue pendiente.

## Registro y verificación

La pantalla local consulta la capacidad de registro antes de mostrar la opción de crear cuenta. Un backend anterior que devuelva 404 se trata como registro cerrado. El backend de desarrollo actualizado conserva el registro. Expo Go toma el cambio cuando recarga el bundle de Metro de esta carpeta.

La UNS documenta uso de `@uns.edu.pe` y la asignación de cuentas institucionales al alumnado. La evidencia disponible identifica un dominio usado por la universidad. Antes de habilitar un flujo institucional, la unidad responsable debe aprobar expresamente dominios y subdominios, poblaciones válidas, fuente de afiliación, vigencia, responsable del alta y de la baja y permisos de cada rol. Controlar un buzón comprueba la capacidad de recibir correo. La afiliación vigente requiere aprobación administrativa, un padrón autorizado o SSO institucional. El empleo y la administración se asignan por autorización específica. [Reglamento oficial UNS, art. 7](https://www.uns.edu.pe/transparencia/recursos/be3a5a5c21dd2d03630d6fa01a926ca5.pdf#page=5) · [Guía de matrícula UNS](https://www.uns.edu.pe/archivos/guia_basica_matricula_2022.pdf)

Las cuentas personales verificadas son una opción para guardar actividad propia y preferencias, con un perfil básico distinto del miembro institucional. Su habilitación requiere una decisión expresa de la UNS y un modelo de permisos aprobado. El alta de validación sigue siendo administrativa.

Para un futuro flujo de correo, un código permite verificar desde la app. Usa un código aleatorio almacenado mediante HMAC con clave del servidor, vinculado a cuenta y propósito, con vencimiento, límite de intentos y consumo atómico. Un enlace puede usar un token de mayor entropía almacenado por hash. La apertura del enlace muestra la pantalla y una confirmación explícita consume el token mediante POST, para tolerar escáneres de enlaces. Por ejemplo, se pueden ensayar diez minutos de vigencia, cinco intentos y un intervalo mínimo de un minuto entre envíos. Rota el token al reenviar y usa respuestas uniformes en la recuperación. Registra estado y latencia sin guardar códigos, enlaces completos ni cuerpos de correo. Limita retención, restringe las claves del proveedor y evalúa sus encargados, transferencias y registros con la unidad institucional. La interfaz habilitará cada estado solo cuando exista su operación real.

## Opciones gratuitas de correo

| Proveedor | Cuota, restricciones y requisitos |
| --- | --- |
| Brevo Free | Publica 300 envíos al día y anuncia alta sin tarjeta. Necesita un remitente verificado y habilitación transaccional. El dominio autenticado mediante DNS permite mantener el remitente institucional y cumplir requisitos de entrega de los destinatarios. El envío transaccional se rige por las políticas de uso y activación. [Cuotas](https://help.brevo.com/hc/en-us/articles/208580669-FAQs-What-are-the-limits-of-the-Free-plan) · [Oferta transaccional](https://www.brevo.com/products/transactional-email/) · [Activación y remitente](https://help.brevo.com/hc/en-us/articles/115000188150-Troubleshooting-Issues-with-Brevo-SMTP) |
| Resend Free | Publica 3.000 envíos mensuales y 100 diarios. El dominio de pruebas entrega al correo de la propia cuenta. El envío a otras direcciones requiere verificar el dominio emisor y controlar sus DNS. La cuota gratuita se revisa en el alta y se conserva Free. [Precios](https://resend.com/pricing) · [Restricción de prueba](https://resend.com/docs/knowledge-base/403-error-resend-dev-domain) · [Dominios](https://resend.com/docs/dashboard/domains/introduction) |
| MailerSend Free | Publica 500 envíos mensuales. Su suscripción Free aprobada solicita una tarjeta. El dominio de prueba tiene límites propios. Bajo la restricción de la fase, se mantiene fuera del despliegue. [Precios y tarjeta](https://www.mailersend.com/pricing) · [Límites](https://www.mailersend.com/help/plans-features-and-limits) |

Los proveedores pueden integrarse con FastAPI mediante API HTTPS. Render Free restringe los puertos SMTP 25, 465 y 587. La opción para una prueba autorizada sería una API transaccional HTTPS con dominio de la UNS y clave restringida en Render. Configura la retención mínima que se apruebe y desactiva las vistas previas con códigos de autenticación. Brevo documenta que los registros y vistas previas pueden conservarse indefinidamente por defecto. Conserva la aprobación administrativa hasta disponer de autorización de remitente, DNS, plan y tratamiento de datos. [Limitación SMTP de Render](https://render.com/articles/can-i-send-email-over-smtp-from-render) · [Retención en Brevo](https://help.brevo.com/hc/en-us/articles/4415743225746-Configure-a-custom-retention-period-for-your-transactional-logs-and-email-previews) · [Acuerdo de tratamiento de Resend](https://resend.com/static/documents/resend-dpa-signed.pdf)

El [ensayo de Groq](seguridad_fase_h.md#experimento-de-mimi-con-groq) permanece separado y utiliza solo consultas sintéticas. Coste de servicios contratados S/ 0,00.
