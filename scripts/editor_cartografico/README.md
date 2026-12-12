# Editor cartográfico local · I.4.2.3.A

Desde la raíz de la rama de trabajo, ejecuta en PowerShell:

```powershell
python scripts/editor_cartografico/servir.py
```

El navegador abre `http://127.0.0.1:8765/`. Usa `--port` si necesitas otro puerto o `--no-browser` para abrir la URL manualmente. El servidor solo escucha en el equipo local y entrega los recursos del editor. Requiere Python y Git con la etiqueta `v1.0.0`.

## Editar y exportar

1. En **Comparación**, selecciona Original, Candidato o Propuesta. Para ver el original como contorno discontinuo sobre la propuesta, activa **Superponer el mapa original**.
2. Usa la rueda para acercarte al cursor. **Desplazar**, Espacio o Alt permiten arrastrar el mapa sin editar. Pulsa una línea para seleccionarla o usa Mayús + clic para seleccionar más de una. En **Editar**, arrastra un vértice o pulsa dentro de un segmento seleccionado para insertar uno.
3. En **Conectar**, elige el camino emisor y su extremo. El indicador muestra el ajuste al acercar el cursor al receptor. Si confirmas un interior, el receptor se divide con un extremo compartido. La tolerancia de ajuste se configura en metros. **Unir** requiere caminos compatibles con un extremo común. **Dividir** admite un vértice o un punto interior. **Extender tramo** conserva el ID y añade puntos desde el extremo elegido. **Enderezar** conserva los extremos del intervalo y los vértices compartidos.
4. **Dibujar** permite incorporar un tramo, polígono físico o punto. Indica su fuente en el panel y pulsa **Terminar**. Las operaciones quedan en la propuesta y pueden deshacerse, rehacerse o restaurarse.
5. **Guardar copia** crea un borrador nuevo en ese navegador. El selector permite abrir copias y conserva el borrador anterior. **Exportar sesión** genera un archivo importable con geometrías y operaciones. **Exportar GeoJSON** genera la propuesta en EPSG:4326. **Exportar registro** identifica los IDs nuevos, modificados y eliminados.

Mapa visual, red peatonal, ruta calculada y posicionamiento se controlan de forma independiente. Los modos Normal, Red técnica y Mapa con ruta solo cambian la presentación. Las rutas de ejemplo son capturas de cálculos de la API local y siguen representando la red vigente aunque se edite la propuesta. El GPS opcional usa la ubicación del navegador y queda fuera del borrador y de las exportaciones.

## Comparación del campus

- La capa de caminos institucionales conserva los **107 IDs y geometrías** de `v1.0.0`. Los archivos comparten el blob Git `26d66894f48134d6b6ef6d628b3adab091853e2f`. También coinciden con la respuesta de `GET /api/v1/mapa` local. El mapa visual actual añade elementos verificados de OpenStreetMap y recorta calles de contexto, según [FUENTES.md](../../assets/cartografia/FUENTES.md).
- Las 34 referencias de catálogo y los dos recorridos se obtuvieron de `GET /api/v1/ubicaciones` y `GET /api/v1/rutas` del entorno local. El editor usa ese mismo catálogo de referencia en ambas versiones cartográficas. El paquete de `v1.0.0` contiene las geometrías originales, pero no un catálogo histórico de puntos.
- El **tramo 103**, clasificado como **vehicular/peatonal** en el inventario, existe en ambas versiones. La línea mide aproximadamente **711,5 m**. Las referencias de las puertas 1 y 2 se encuentran a **16,25 m** y **11,50 m** de su geometría, respectivamente. La ruta local **Puerta 1 → Puerta 2** devolvió **751,05 m y 7 tramos**. Su parte central recorre alrededor de **710,8 m** sobre el tramo 103. La geometría y el cálculo descartan que esa conexión haya desaparecido de los datos comparados. Queda verificar físicamente la zona transitable y los empalmes en ambas puertas antes de trazar cualquier corredor.
- La revisión por vértices de las líneas originales detectó 14 componentes geométricas, 47 cruces sin vértice compartido, 18 posibles empalmes próximos, 17 giros cerrados, 7 candidatos casi colineales y 2 segmentos menores de 25 cm. Son indicios para revisión, no defectos confirmados. El inventario visual no contiene la segmentación ni los costos de pgRouting. La auditoría previa de la red calculada registró una sola componente. Las coincidencias y cruces pueden deberse a la forma de la línea, a empalmes que ya existen en la red calculada o a tramos que físicamente no conectan.

El modo Normal muestra únicamente las superficies y referencias disponibles. Aún faltan geometrías verificadas de algunas veredas, jardines y patios interiores. La edición manual queda en I.4.2.3.B y la validación y aplicación en I.4.2.3.C. Los ajustes de zoom, GPS, instrucciones, recálculo y regreso tras la llegada quedan registrados para I.4.3.

## Pruebas

Con el editor iniciado:

```powershell
node scripts/editor_cartografico/verificar.mjs http://127.0.0.1:8765/
node scripts/editor_cartografico/verificar_chrome.mjs
```

Comprueba operaciones geométricas, rechazo de sesiones inválidas, historial, comparación de fuentes, incidencias y los dos recorridos de referencia. En Chrome también se comprobó la selección del tramo 103, la vista de ruta con la red oculta, el cambio de tema y el dibujo, guardado, deshacer y rehacer con una geometría sintética en un perfil temporal.
