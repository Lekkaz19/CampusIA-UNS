# Validación alojada posterior al despliegue

Protocolo pendiente de ejecución.

1. Comprueba en Render el SHA Live, Auto-Deploy Off, variables y certificado. Consulta `/api/v1/health` por HTTPS con verificación TLS y confirma PostgreSQL disponible. Confirma que Swagger y el registro público mantienen la política aprobada.
2. Consulta catálogo, edificios, buscador y mapa. Comprueba Puerta 1 → EPISI de **325,31 m y 20 tramos**, GPS compatible y los casos de señal insuficiente y llegada aproximada.
3. Con cuentas de validación, comprueba inicio, renovación, cierre, permisos por rol, aislamiento, favoritos e historial. Comprueba avisos y proximidad con datos de prueba expresamente autorizados. Consulta a Mimi mediante el motor híbrido.
4. Comprueba compresión en una respuesta pública que supere el umbral usando `curl.exe -sS --compressed -D - -o NUL https://uns-campusia-validation.onrender.com/api/v1/mapa`. Revisa `Content-Encoding`, `Vary` y el funcionamiento de HTTPS a través del proxy. Evita registrar tokens o encabezados de autorización.
5. Tras inactividad natural, abre la app una vez y registra tiempo, mensajes y resultado. Interrumpe la conectividad del celular durante una prueba y comprueba que el trazado se mantiene y el recálculo se recupera mediante reintento. Verifica que se conserva la sesión. En campo, comprueba también recorridos consecutivos en Expo Go.
