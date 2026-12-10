# Seguridad implementada en H.6.4.2

## Cuentas y autorización

CampusIA conserva scrypt, tokens opacos aleatorios de 32 bytes, almacenamiento del hash del token, expiración, renovación y revocación. El servidor verifica sesión vigente y cuenta activa. El inicio de sesión usa la misma respuesta para contraseña incorrecta, cuenta inexistente con correo válido y cuenta desactivada. La búsqueda de una cuenta inexistente pasa por una verificación con sal de respaldo. El limitador de autenticación consume intentos aunque la operación falle.

El inicio de sesión ahora verifica bajo un bloqueo de fila que la credencial comprobada sigue vigente y la cuenta sigue activa justo antes de emitir la sesión. El hash se calcula antes de tomar el bloqueo. La regresión simula una sustitución de la credencial durante la verificación y comprueba que no se emita sesión.

Los servicios aplican roles en el servidor y vinculan favoritos, preferencias, historial y navegación a la identidad autenticada. Los empleados gestionan sus avisos y los administradores mantienen los permisos documentados. La edición del catálogo se limita a descripción y referencia. Las pruebas de QA comprueban lectura sin escritura, la restricción de `accesos_uns`, permisos de cuota y reversión transaccional. El SQL de permisos y RLS alojados se revisó como código; la instancia Supabase queda fuera de las pruebas.

## HTTP y compresión

La configuración alojada conserva un worker, encabezados de protección, límite de cuerpo de 16 KiB para mutaciones, ventanas de frecuencia por grupos, CORS explícito HTTPS y documentación pública deshabilitada. Los errores de base de datos exponen un mensaje genérico. Los endpoints privados conservan `Cache-Control: no-store`. Los límites alojados están en memoria por proceso, mientras la cuota de Mimi y los intentos de autenticación usan PostgreSQL. La identidad IP detrás del proxy depende de su configuración efectiva en el entorno desplegado, pendiente de comprobación operativa.

La compresión se limita a GET de mapa y ubicaciones. QA compara el JSON descomprimido contra identity, verifica `gzip;q=0`, los encabezados de longitud y negociación y la exclusión del perfil. Los datos comprimidos son públicos y no incorporan tokens ni texto privado del usuario.

## Frontend y GPS

La sesión se guarda en SecureStore. Los datos locales del visitante viven por separado y la actividad autenticada se acota a su sesión. La invalidación aborta peticiones anteriores ante cambio de sesión y los resultados tardíos se descartan. El cliente exige HTTPS en compilación de producción. Las variables públicas de Expo se reservan para configuración no secreta.

GPS mantiene un observador compartido en primer plano. La configuración de Expo prohíbe el servicio de ubicación en segundo plano. El historial conserva datos agregados, no coordenadas exactas. Mimi recibe una medición aprobada y vigente solo cuando el flujo de origen o proximidad la requiere. Los recorridos físicos siguen pendientes.

## Mimi

El híbrido sigue siendo la base. La validación privada conserva la cuenta autorizada, la confirmación de un solo uso, ZDR, coste cero, concurrencia limitada y cuota persistente. Las pruebas simulan datos inválidos, acciones ajenas al esquema, manipulación textual y respuestas de proveedor lentas o excesivas. El transporte rechaza cuerpos por encima del límite antes de deserializarlos, trata formas inesperadas como fallo recuperable y deja el fallback híbrido disponible. Los hechos, lugares y rutas siguen resueltos por servicios internos.

El límite de lectura es de 64 KiB para completaciones y 2 800 000 bytes para catálogos. Se conserva la contabilización de intentos de validación y se registra el proveedor configurado en vez de texto externo arbitrario. Las pruebas no realizan inferencias reales.
