# Cartografía plana del Campus I

El contexto complementario incluye 23 veredas OSM sin material registrado, dos vías de servicio, una superficie peatonal `way/607820007` y un estacionamiento `way/954801054`. Los elementos se importaron completos dentro del recinto y conservan ID y coordenadas. El filtro excluyó los retiros OSM de la sesión. Un cruce de 0,5 m de una vereda OSM con la banda de un camino retirado no corresponde a la recuperación de ese camino. El corredor mixto conserva el trazado institucional del 103. Los objetos nuevos solo se dibujan en el mapa.

Fuentes. [Extracción OSM](https://api.openstreetmap.org/api/0.6/map?bbox=-78.5173,-9.1255,-78.5081,-9.1172), [licencia ODbL](https://www.openstreetmap.org/copyright). Se contrastaron la [vista de Google Maps](https://www.unirank.org/pe/uni/universidad-nacional-del-santa/map/), el [plano institucional del campus](https://www.uns.edu.pe/transparencia/recursos/110-2018-CU-R-UNS-2018.pdf#page=103) y el [plano de Ingeniería Civil](https://www.uns.edu.pe/transparencia/recursos/RCU-2018-589-APROBARPLANOUBICACIONP.pdf#page=3) como referencias. Las imágenes y planos consultados no se vectorizaron.

| Sector | Contexto disponible al revisar 65 m alrededor de la referencia | Pendiente |
| --- | --- | --- |
| Plaza Central | Dos edificios cercanos, tres trazos nuevos y estacionamiento cercano | Perímetro y pavimento de la plaza |
| CEIDUNS | Un edificio cercano, tres trazos nuevos y estacionamiento cercano | Huella identificada de CEIDUNS y accesos |
| Puerta 1 | Dos trazos nuevos y estacionamiento cercano | Contorno y accesos diferenciados |
| Comedor | Un tramo nuevo cercano | Huella y patio |
| Vicerrectorado | Un tramo nuevo cercano | Huella identificada |
| Admisión | Un tramo nuevo cercano | Huella identificada |
| Iglesia | Referencia del catálogo | Huella y veredas inmediatas |
| Primer baño público | Tres edificios cercanos y tres trazos nuevos | Huella identificada del baño |
| Segundo baño público | Dos edificios cercanos en la cartografía previa | Huella identificada y accesos |
| Enfermería | Dos edificios cercanos y un tramo nuevo | Asociación de huellas y accesos |
| Facultad de Ingeniería Civil | Un edificio cercano y dos trazos nuevos | Confirmación de huellas y patios actuales |
| Puerta 2 | Cuatro trazos nuevos, incluida la superficie peatonal cercana. El corredor mixto sigue el 103 | Accesos físicos y bordes del corredor |

La cercanía geométrica sirve para auditar cobertura y no atribuye edificios a una referencia. Se conserva el punto del catálogo en las zonas sin huellas verificadas.

El error de MapLibre apareció porque el clonador de hijos de GeoJSONSource quita los hijos condicionales vacíos antes de asignar claves posicionales. Al cambiar de perspectiva se desplazaban las capas siguientes y React reutilizaba instancias con otro ID. Cada capa ahora tiene clave explícita. Los indicadores de la red técnica mantienen su posición y solo cambia su visibilidad. La vista es plana en ambas paletas y en las tres pantallas.
