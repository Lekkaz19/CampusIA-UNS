# Configuración alojada de validación

| Ajuste | Valor revisado en el repositorio |
| --- | --- |
| Plan y despliegue | Render Free, `autoDeployTrigger: 'off'` |
| Python y dependencias | Python 3.11.14, `pip install -r backend/requirements-hosted.txt`, FastAPI 0.165.1 y Uvicorn 0.55.0 |
| Inicio | `uvicorn backend.main:app --host 0.0.0.0 --port $PORT --workers 1 --no-access-log --log-level info` |
| Salud | `/api/v1/health`, comprobación PostgreSQL con `SELECT 1` |
| Base de datos | Session pooler. Los roles de lectura y escritura se configuran por separado mediante variables privadas. TLS con `verify-full` y certificado en `/etc/secrets/uns-db.crt` |
| GPS | `UNS_GPS_MAX_SNAP_M` predeterminado a 25 m y separación más precisión de hasta 35 m con los valores predeterminados. Verifica en el Dashboard que el valor esté ausente o sea 25 |
| Proxy y compresión | Configuración actual de Uvicorn. Validar en Render las cabeceras de proxy con una solicitud normal. Gzip negociado para GET públicos de mapa y ubicaciones desde 4096 bytes. Se conserva el middleware de límites e identificación de solicitudes |
| Mimi | Conservar el motor híbrido con `UNS_MIMI_OPENROUTER=0` para distribución. El propietario mantiene pendiente la rotación de una clave expuesta. La integración externa sigue siendo un riesgo residual hasta rotarla |

No se requieren migraciones adicionales respecto a la revisión publicada de referencia ni al anterior despliegue comunicado. No se cambió ninguna variable en Render. Las comprobaciones del Dashboard siguen pendientes. [Configuración previa de despliegue](../despliegue_fase_h.md)
