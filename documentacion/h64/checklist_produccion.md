# Checklist de preparación para producción

## Revisado en el candidato

- FastAPI bajo Uvicorn con un worker, `--no-access-log`, comprobación `/api/v1/health` y publicación automática desactivada.
- Perfil alojado separado de desarrollo. Pool tamaño 2 y roles de API y escritura independientes. TLS `verify-full` requiere CA confiable y host coincidente. El móvil solo usa HTTPS hacia FastAPI.
- Configuración Expo SDK 58 con identificador `pe.edu.uns.campusia`. Plugins Expo Router, SecureStore y ubicación. Permiso de ubicación durante el uso, precauciones de primer plano y teclado `resize`.
- Render usa `backend/requirements-hosted.txt`. Las herramientas de auditoría, la inferencia local y los modelos experimentales quedan fuera de este perfil.
- Estado local y contratos documentados sin transferir credenciales, respaldos, certificados privados ni mapas fuente a una distribución.

## Antes de publicar

1. Verifica que el repositorio y la rama de despliegue sean los autorizados y conserva la publicación automática desactivada. Publica solo después de aprobación.
2. Confirma en el entorno alojado TLS, CA, `UNS_ENV`, credenciales de mínimo privilegio, identificación de cliente detrás del proxy, CORS explícito y cierre de Swagger, OpenAPI y registro público.
3. Rota la clave de OpenRouter previamente expuesta antes de cualquier uso definitivo. Conserva el híbrido si la validación privada sigue deshabilitada. [Procedimiento de rotación](procedimiento_rotacion_secretos.md)
4. Prueba arranque, cierre de sesión, roles, Mimi y GPS con la [lista de aceptación Android](../h63/protocolo_android.md).

## I.3

Genera el APK únicamente en la fase correspondiente. Usa firma Android protegida, URL pública HTTPS, perfiles de compilación separados y verifica permisos efectivos del manifiesto, SDK de Android objetivo, superficie de enlaces, SecureStore, recursos, historial sin coordenadas exactas y que no se empaqueten mapas fuente ni secretos. Guarda la clave de firma y sus datos de recuperación fuera de Git.
