# Fuentes cartográficas

- `caminos-campus.json` contiene 107 líneas exportadas el 10 de diciembre de 2026 desde `GET /api/v1/mapa` de FastAPI local, con el catálogo PostgreSQL restaurado de UNS CampusIA. Se conservan el ID y las coordenadas EPSG:4326, y se omiten otros atributos. Este recurso institucional se usa para el proyecto académico. La autorización institucional para una distribución pública se confirma antes de distribuir el APK.
- `entorno-osm.json` deriva de una consulta acotada a OpenStreetMap del 10 de diciembre de 2026. Incluye el recinto referencial de la universidad, edificios y deportes contenidos y vías nombradas de contexto. Los objetos conservan su identificador OSM. El archivo se distribuye separadamente bajo ODbL 1.0. [Origen de la extracción](https://api.openstreetmap.org/api/0.6/map?bbox=-78.5168,-9.1249,-78.5096,-9.1176) · [Universidad Nacional del Santa en OSM](https://www.openstreetmap.org/way/317534333) · [© OpenStreetMap contributors y licencia](https://www.openstreetmap.org/copyright)

Las fuentes se superponen como capas separadas. El contexto de OSM es referencial. Los caminos de UNS CampusIA y su red PostgreSQL siguen siendo los datos de navegación. El mapa no solicita teselas ni usa una capa satelital.

## I.4.1

La [extracción OSM del 12 de diciembre de 2026](https://api.openstreetmap.org/api/0.6/map?bbox=-78.5173,-9.1255,-78.5081,-9.1172) se procesó con `scripts/pruebas/importar_contexto_i41.py`. Las tres consultas Overpass intentadas devolvieron errores de servicio, restricción de consulta o tiempo de espera. El archivo deriva de la respuesta XML oficial de OSM. Conserva los identificadores y las 45 geometrías anteriores, y ahora contiene 140.

| Capa | 1.0.0 | I.4.1 |
| --- | ---: | ---: |
| Edificios | 22 | 23 |
| Canchas y polígonos deportivos | 3 | 3 |
| Calles de contexto | 19 | 19 |
| Recinto referencial | 1 | 1 |
| Árboles observados en OSM del entorno | 0 | 69 |
| Polígonos verdes del entorno | 0 | 16 |
| Senderos interiores OSM con superficie etiquetada | 0 | 9 |
| Caminos institucionales en la capa independiente | 107 | 107 |

Ocho edificios tienen nombre OSM y un punto interior calculado exclusivamente para dibujar su rótulo. La vegetación incorporada corresponde al entorno inmediato, marcado como `entorno`, y no acredita cobertura vegetal interior. El catálogo UNS registra las puertas 1 y 2 como ubicaciones. No hay accesos levantados en `accesos_uns` ni se encontraron geometrías verificables de jardines, plazas o patios interiores en la extracción utilizada. El [plano institucional PU-01](https://www.uns.edu.pe/transparencia/recursos/110-2018-CU-R-UNS-2018.pdf#page=103) se consultó como referencia, sin vectorizarlo ni usar las capturas satelitales como fuente de coordenadas.

`scripts/pruebas/auditar_red_i41.sql` ejecuta una transacción local de solo lectura. Verificó 313 aristas, 223 nodos, una componente, cero duplicados, cruces interiores, solapes, extremos desalineados o costos inconsistentes, y 325,31 m en 20 tramos de Puerta 1 a EPISI. Hay siete bucles cerrados y una arista mínima de 0,015 m. La auditoría no demostró que deban eliminarse. Se conservaron las huellas de aristas y nodos, sin cambios al grafo ni migraciones.
