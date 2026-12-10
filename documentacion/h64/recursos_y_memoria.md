# Recursos, memoria y almacenamiento

El benchmark observa RSS del proceso local de prueba, incluido su cliente Python, antes de la serie HTTP, después de ella y bajo los dos niveles de concurrencia. No es una medición del contenedor de Render ni una prueba prolongada de fugas. El pool conserva su configuración y el cierre verificado por el ciclo de vida de FastAPI. La fase mantiene el manifiesto ligero y el worker único.

## Render

La evidencia histórica H.3, en el informe local del usuario, mostró 22,969 s para la primera salud tras inactividad y 0,828 s en tres consultas HTTPS posteriores. Es una medición extremo a extremo de la versión alojada anterior. La fase no modificó ni midió el arranque frío del candidato en Render.

Tras un futuro despliegue autorizado, registra la espera natural hasta la suspensión, la primera petición HTTPS de salud y tres o más solicitudes posteriores. Correlaciona marcas de tiempo con activación de instancia, inicio de FastAPI y conexión disponible. Usa varias ventanas reales en días o periodos distintos. No programes tráfico para mantener el servicio despierto.

## Almacenamiento local

| Grupo inspeccionado | Directorios | Archivos | Bytes |
| --- | ---: | ---: | ---: |
| Exportaciones Android bajo la raíz de dist | 24 | 8 727 | 209 665 326 |
| Directorios de recuperación | 18 | 4 323 | 195 970 383 |
| Clon independiente de QA | 1 | 40 302 | 532 476 479 |
| Directorio del modelo experimental local | 1 | 57 | 584 374 774 |

El inventario omitió uniones de directorios y enlaces, y tomó solo nombres y tamaños. Exportaciones y dependencias del clon son regenerables. Se conservaron las exportaciones que sirven de evidencia, las recuperaciones, el modelo original y sus archivos auxiliares, los respaldos y QGIS. El inventario de directorios locales no expresa tamaño de un APK.

Para repetirlo desde la raíz, ejecuta `python -m scripts.pruebas.inventario_dist_h641`. El clon puede crecer con nuevas exportaciones y resultados.
