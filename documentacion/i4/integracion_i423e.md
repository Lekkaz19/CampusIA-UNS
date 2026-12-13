# Validación cartográfica I.4.2.3.E

La sesión y el registro coinciden en 213 operaciones. El GeoJSON oficial tiene SHA-256 `a299dde541133748a83638e4ede0f9532270cf900e95213b4c9fd57a468e33d7` y coincide elemento por elemento con la sesión y el recurso de MapLibre. Contiene 280 elementos, 127 caminos y 34 referencias.

El Metro anterior escuchaba en 8081 y su bundle carecía de la configuración de propuesta y del identificador de commit. Android mostraba la cartografía vigente y el cálculo alojado devolvía la ruta anterior. El entorno de validación inicia FastAPI en 8002 y Metro desde `C:\cia` en 8082. El bundle servido por 8082 incorpora la API local, el commit y la revisión. FastAPI verifica el identificador de la base al arrancar y lo publica en `X-CampusIA-Cartography`. El cliente rechaza respuestas exitosas con una revisión incompatible antes de guardarlas en caché o usar sus rutas.

## Red aislada

El script restaura el catálogo local de Fase H en un clúster efímero de loopback. Las tablas de respaldo se crean dentro del clúster antes de sustituir la red. Quedan 420 aristas, 352 nodos, una componente y 34 referencias conectadas. Se ensayaron 41 inserciones por coincidencias numéricas. Se excluyeron tres segmentos nulos de la topología en `camino:3`, `camino:19` y `path:borrador:8282c246-c43b-4f2d-82b4-84bedefa9f58`. La visualización conserva los trazados exactos. Los caminos sin tipo preservan su metadato institucional cuando existe. El 103 conserva su carácter mixto y la ruta Puerta 1 a Puerta 2 usa 103 y 104. El camino 1 retirado queda fuera de la red importada.

| Recorrido | Anterior | Editado | Tramos editados |
| --- | ---: | ---: | ---: |
| Puerta 1 → EPISI | 325,31 m | 285,11 m | 19 |
| Puerta 1 → Puerta 2 | 751,05 m | 737,70 m | 9 |
| Puerta 1 → Biblioteca | 201,51 m | 194,86 m | 19 |
| Puerta 1 → Comedor | 114,09 m | 225,43 m | 16 |
| Puerta 1 → Primer Baño Público | 276,92 m | 256,92 m | 18 |
| Puerta 1 → Segundo Baño Público | 456,15 m | 406,66 m | 23 |
| EPISI → CECOMP | 94,09 m | 86,35 m | 6 |

También se ejecutaron las siete rutas inversas. El informe `dist/i423e-*/rutas.json` conserva las coordenadas, el orden de aristas y la correspondencia con los identificadores del editor. El [comparativo](rutas_i423e.svg) dibuja las respuestas de FastAPI con el mismo encuadre por recorrido. Se comprobaron el recálculo HTTP desde dos orígenes GPS, la proyección, el desvío y la llegada sintética. Para la prueba física, conviene revisar el acceso hacia Comedor, que gana 111,34 m con los trazados actuales, y la continuidad peatonal del [corredor entre puertas](incidencias_i423.svg).

## Android y reversión

Desde el repositorio principal:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/cartografia-validacion.ps1
```

Abre el cliente de desarrollo de CampusIA conectado por USB y selecciona `http://localhost:8082`. Debe mostrar el hash `a299dde54113`, 127 caminos, 34 referencias y coincidencia con la red local. Comprueba Puerta 1 → EPISI en Ruta peatonal y revisa el trazado sobre el mapa. Windows bloqueó la orden de abrir el cliente mediante ADB desde la sesión de trabajo. La lectura del bundle desde el equipo y la respuesta de FastAPI quedaron verificadas. La confirmación del bundle ejecutado en el teléfono requiere abrir el cliente.

`-SoloPruebas` ejecuta la comparación y verifica la reversión sin iniciar Metro. Para una futura migración alojada, `red_i423e.sql` requiere la tabla temporal que prepara el importador con la geometría original y la segmentada. `revertir_i423e.sql` recupera la red y las referencias respaldadas. Antes de aplicar ambos en un entorno alojado se debe comprobar el esquema de extensiones, el rol de lectura y la publicación coordinada de la revisión del cliente. El presente trabajo se ejecutó exclusivamente en clústeres locales aislados.
