# I.4.3.A · Validación técnica de navegación GPS

El usuario aprobó y dio por finalizada la mejora visual y cartográfica I.4.2.4. Esta fase conserva la revisión `a299dde54113`, sus 127 caminos y 34 referencias, y la confirmación manual de la llegada.

- El marcador pasa a la capa nativa móvil, por encima del recorrido. Conserva su identidad entre una lectura válida y la última posición aceptada. La posición sigue partiendo de una medición filtrada y la proyección se usa para calcular el progreso.
- La cámara acompaña desplazamientos confirmados. Solo orienta el mapa con dos muestras de movimiento coherentes, con zona muerta de 12° y un cambio máximo de 28° por actualización. La exploración manual suspende el seguimiento y la vista del recorrido completo recupera el norte.
- Tras más de 12 s sin muestras, puede recuperarse la distancia restante cuando el usuario vuelve a desplazarse con buena precisión sobre un tramo inequívoco de la misma ruta. Los metros no observados durante el corte quedan fuera de la distancia recorrida.
- Tras un fallo temporal de conexión durante un recálculo se conserva la ruta. Un desvío que siga confirmado permite un reintento automático, respetando la espera de 12 s. Si vuelve a fallar, queda disponible el control manual. Los rechazos de posición fuera de cobertura no disparan el reintento.
- La reanudación desde segundo plano evita solicitar una segunda observación al volver. Se mantiene el observador compartido, la cadencia de 2,2 s solicitada a Android y el límite de precisión de 20 m. La frecuencia efectiva depende del dispositivo.

Las pruebas automatizadas de navegación y GPS cubren inmovilidad, ruido, rechazo de saltos, corte de señal, recuperación de distancia, giro de cámara, desvío sostenido, recálculo HTTP, reanudación y llegada sintética. El verificador también cubre recorridos con origen de catálogo y desde coordenadas GPS. En una ejecución local, el p95 de proyección y avance fue de aproximadamente 0,15 ms en 320 muestras. La autonomía, la memoria y la fluidez nativa quedan pendientes de medición en el dispositivo.

## Prueba física en Android

Usar el cliente de desarrollo conectado por USB al equipo que ejecuta FastAPI 8002 y Metro 8082. Abrir `http://localhost:8082` en el cliente y comprobar la revisión `a299dde54113`. Si se cerró el entorno, iniciar `powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/cartografia-validacion.ps1` desde el repositorio principal.

1. Cerca de Puerta 1, denegar el permiso y comprobar que el origen manual sigue disponible. Habilitar el permiso durante el uso e iniciar la marcha con origen GPS.
2. Detenerse durante unos 20 segundos. Observar que el progreso y la cámara permanecen estables. Caminar hacia EPISI, hacer un giro real, arrastrar el mapa y recuperar el seguimiento con Centrar.
3. Desviarse usando un camino permitido. Comprobar que una oscilación aislada no recalcula. En una prueba separada, interrumpir momentáneamente el acceso a FastAPI y verificar que la ruta azul permanece durante la recuperación.
4. En un punto de parada, desactivar temporalmente la ubicación y volver a activarla. Comprobar el estado de señal y la recuperación. Revisar también el rechazo de inicio desde fuera del Campus I.
5. Al llegar a EPISI, comprobar la sugerencia, confirmar manualmente y pulsar Finalizar. La app debe volver al mapa con el destino seleccionado.
6. Registrar modelo, versión Android y duración de un recorrido de 10–15 minutos para comparar la fluidez de cámara, memoria y consumo de batería en el mismo equipo.
