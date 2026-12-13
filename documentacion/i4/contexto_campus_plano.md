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

## Huellas complementarias

Se cruzaron las geometrías de OSM con las huellas abiertas de Microsoft y Google. Se descartaron polígonos pequeños, inválidos y los que se superponían con edificios incorporados previamente. Para Google se exigió confianza de al menos 0,70. El filtro conserva el recinto y añade contexto urbano únicamente a 45 m de las puertas. Se excluyó una detección sobre la Plaza Central cuya forma y posición no respaldan tratarla como techo. Las geometrías nuevas se muestran sin rótulos propios. Los nombres y posiciones de los marcadores siguen procediendo del catálogo UNS.

La tesis del edificio administrativo permite identificar el sector donde se encuentran Iglesia, Vicerrectorado, Admisión y CEIDUNS. Vicerrectorado y Admisión caen en una misma detección, de modo que la capa no separa sus inmuebles. El plano institucional permite contrastar los sectores de Comedor, Enfermería e Ingeniería Civil. En ambos baños la huella más cercana es una candidata útil para orientar al usuario, con identidad aún pendiente. Puerta 1 y Puerta 2 son accesos y la Plaza Central es un espacio abierto. Sus referencias visibles siguen diferenciadas de las huellas de construcciones. [Tesis de la UNS, figura 6](https://repositorio.uns.edu.pe/bitstream/handle/20.500.14278/5162/Tesis%20Toribio%20Arroyo.pdf?isAllowed=y&sequence=1#page=40) · [Plano de la UNS](https://www.uns.edu.pe/transparencia/recursos/RCU-2018-589-APROBARPLANOUBICACIONP.pdf#page=2)

### Reproducción y licencias

Microsoft Global ML Building Footprints, tile de Perú `210012202`, índice del 12 de noviembre de 2026. SHA-256 `133d298d1e5ca218ffd4c753352033c423da9430d5074a61495fbeab8f56e829`. La licencia CDLA Permissive 2.0 acompaña al recurso. [Índice del proveedor](https://bfppub.blob.core.windows.net/%24web/2026-11-12/dataset-links.csv) · [Microsoft Global ML Building Footprints](https://github.com/microsoft/GlobalMLBuildingFootprints)

Google Open Buildings v3, celda `91b`. SHA-256 `9d7bf42d51c6e550f0464a2725e07f2e20d29e70de6b6a2ee514158e4be9d87a`. Se utiliza la licencia CC BY 4.0. Se recortó el conjunto por selección de polígonos completos y se convirtieron a GeoJSON. [Google Open Buildings](https://sites.research.google/open-buildings/?authuser=00) · [Archivo de origen](https://storage.googleapis.com/open-buildings-data/v3/polygons_s2_level_4_gzip/91b_buildings.csv.gz) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)

El importador `scripts/pruebas/importar_huellas_campus.py` consulta PostGIS en modo lectura. Ejecuta primero la selección Microsoft y después la de Google con `--google --existing assets/cartografia/huellas-campus-ms.json`. Las huellas se incorporan exclusivamente al contexto de MapLibre.

## Detalles de plazas, baño y veredas

- **Plaza Central.** Se muestran como veredas los seis ejes peatonales que convergen junto a la referencia del catálogo (94 a 99). La foto institucional confirma una fuente en el centro de la explanada. Se representa con un símbolo en el punto de referencia, sin asignarle diámetro real ni delimitar la plaza con un polígono supuesto. [Fotografía institucional de 2024](https://www.uns.edu.pe/transparencia/recursos/d2626bf36260496e543492d00cca753b.pdf#page=1)
- **Primer Baño Público.** Se deja de mostrar la detección `google-ob:9372e1f498e1e5ed`, cuya forma fue cuestionada en la prueba de campo. Se conserva la referencia sanitaria del catálogo. Falta una fuente compatible que identifique el contorno.
- **Enfermería a Ciencias.** Se dibuja el tramo final del camino 37 con sus vértices originales. Las franjas de césped fueron identificadas por el usuario. Las fuentes disponibles no aportan sus perímetros georreferenciados reutilizables. [Plano institucional](https://www.uns.edu.pe/transparencia/recursos/RCU-2018-589-APROBARPLANOUBICACIONP.pdf#page=2)
- **Planta Piloto y Agroindustria.** Se muestran el acceso del camino 56 y las conexiones 57 y 58 con sus vértices existentes. El plano confirma la distribución de los edificios y las circulaciones. Queda pendiente delimitar la plazoleta con una geometría de uso autorizado. [Plano del acceso 2 y laboratorios](https://www.uns.edu.pe/transparencia/recursos/RCU-2018-727-APROBARPLANODELTERRENO.pdf#page=3)
- **Frente a Educación.** Se distingue con relleno y contorno el área peatonal OSM existente, a unos 19 m de la referencia de Educación. Conserva su clasificación de área peatonal. [Geometría OSM](https://www.openstreetmap.org/way/607820007)

La revisión visual posterior retira dos huellas automáticas al norte de la Plaza Central (`google-ob:bda5ea6737f941d6` y `google-ob:31972acf320d4939`). La pileta y la superficie peatonal se distinguen mediante símbolos cuyo tamaño se define en píxeles. El sendero frente a Enfermería muestra los segmentos finales de los caminos 37 y 38 con un relleno que destaca sobre el fondo. Se conservan sus vértices y extremos.

El error de MapLibre apareció porque el clonador de hijos de GeoJSONSource quita los hijos condicionales vacíos antes de asignar claves posicionales. Al cambiar de perspectiva se desplazaban las capas siguientes y React reutilizaba instancias con otro ID. Cada capa ahora tiene clave explícita. Los indicadores de la red técnica mantienen su posición y solo cambia su visibilidad. La vista es plana en ambas paletas y en las tres pantallas.
