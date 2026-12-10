# Rotación privada de secretos

La clave de OpenRouter expuesta anteriormente queda pendiente de rotación. Esta fase no cambia servicios ni revoca credenciales. No uses la clave expuesta en un despliegue definitivo.

1. Cuando se autorice, deshabilita la integración externa en el entorno autorizado y comprueba que Mimi opera en modo híbrido. Conserva los registros de cuota y la revisión privada desactivada.
2. Crea una clave nueva en la cuenta autorizada de OpenRouter y guárdala directamente en el almacén de secretos aprobado. Usa una entrada oculta o el portapapeles local controlado. Evita pasarla como argumento de comandos, imprimirla, guardarla en variables Expo o registrarla en Git.
3. Revoca la clave anterior y revisa el historial de actividad del proveedor. Confirma que los registros de cuotas de CampusIA conservan su continuidad. Conserva ZDR, coste máximo cero, restricciones de cuenta y límite de concurrencia.
4. Solo cuando esté autorizado, introduce la nueva credencial en el entorno privado de validación. Usa el nombre de variable existente y un despliegue manual aprobado. Haz una comprobación con corpus sintético y registra únicamente parámetros operativos y resultados agregados.
5. Si falla la verificación, conserva la integración externa deshabilitada y usa el híbrido. El valor anterior queda revocado.

Para un secreto de base de datos, asigna un secreto nuevo al rol correspondiente en un mantenimiento autorizado, actualiza por separado el consumidor y verifica TLS y privilegios. Conserva cada credencial en almacenamiento local protegido o en el gestor del servicio. El certificado de confianza corresponde a un Secret File en Render. Mantén su ruta, CA y host verificados.
