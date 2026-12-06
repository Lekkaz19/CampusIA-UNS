# UNS CampusIA · Validación física E.1

Estado inicial de las pruebas E.1: **No comprobado**. Antes de ir al campus, completa la prueba de Android con Wi-Fi apagado, datos móviles y Tailscale desde casa. Repite una vez con Expo Go cerrado y confirma que la VPN es necesaria para volver a abrir el proyecto desde la red móvil.

| Recorrido del catálogo | Objetivo |
| --- | --- |
| Puerta 1 → EPISI | Validar el origen GPS, conexión inicial, avance, giros y llegada exterior. La referencia manual es 325,31 m y 20 tramos. Desde GPS la distancia depende del punto de inicio. |
| Puerta 2 → Biblioteca Central | Comprobar otro acceso, origen automático, giros y llegada. |
| Plaza Central → Pool de Aulas | Revisar precisión entre edificios, cámara y estabilidad al elegir un tramo. |
| Comedor Universitario → EPISI | Desviarse deliberadamente por un camino peatonal existente y transitable. Revisar detección, recálculo y continuidad. |

Realiza las observaciones en un sitio seguro. Detente durante 20 s y comprueba el progreso. Retrocede algunos metros. Junto a un edificio revisa la señal. En un punto seguro corta brevemente los datos móviles, comprueba el trazado ya descargado, activa los datos y prueba la recuperación. Pausa, cambia de posición y reanuda. Abre otra aplicación y vuelve. Finaliza antes de llegar en una sesión independiente y revisa **Mis rutas**. Para la llegada, utiliza el punto exterior referencial de la ficha.

## Ficha por recorrido

| Campo | Registro |
| --- | --- |
| Fecha y hora de Lima | |
| Recorrido y puntos públicos de referencia | |
| Dispositivo, versión Android y Expo Go | |
| Versión de CampusIA | |
| Tipo de conexión y calidad de datos móviles | |
| Condiciones de señal GPS y precisión observada | |
| Tiempo de adquisición de GPS | |
| Estado del origen automático | |
| Distancia inicial y tiempo estimado | |
| Instrucciones y distancia restante | |
| Estabilidad de cámara | |
| Desvíos detectados y número de recálculos | |
| Pausa, segundo plano y recuperación | |
| Llegada exterior o finalización anticipada | |
| Fallos de conexión, problemas y observaciones | |
| Capturas sin coordenadas exactas ni información personal | |
| Resultado | Aprobado / Aprobado con observaciones / Requiere ajuste / No comprobado |
| Recomendaciones con evidencia | |

El servidor conserva la política de Fase D: 20 m de precisión horizontal, hasta 45 s de antigüedad y 18 m de separación máxima para conectarse al camino, con un control adicional de incertidumbre. En seguimiento activo el teléfono utiliza 12 s de antigüedad. La Fase E exige tres mediciones y al menos seis segundos para confirmar desvíos y estima 78 m/min. Registra falsos desvíos, recálculos repetidos, llegadas prematuras, rechazo de puntos válidos, saltos o cambios entre caminos paralelos. Usa ese registro para justificar ajustes posteriores. La cobertura sigue siendo referencial y la navegación interior queda fuera del ensayo.
