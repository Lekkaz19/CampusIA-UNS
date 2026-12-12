\set ON_ERROR_STOP on
BEGIN READ ONLY;

SELECT count(*) AS aristas, (SELECT count(*) FROM red_nodos_uns) AS nodos,
       count(*) FILTER (WHERE source=target) AS bucles,
       count(*) FILTER (WHERE geom IS NULL OR ST_SRID(geom)<>32717 OR NOT ST_IsValid(geom) OR NOT ST_IsSimple(geom) OR ST_Length(geom)<=0) AS geometrias_problematicas,
       count(*) FILTER (WHERE cost<=0 OR reverse_cost<=0 OR cost IS NULL OR reverse_cost IS NULL) AS costos_no_positivos,
       count(*) FILTER (WHERE abs(cost-ST_Length(geom))>0.01 OR abs(reverse_cost-ST_Length(geom))>0.01) AS costos_distintos_de_longitud,
       round(sum(ST_Length(geom))::numeric,2) AS metros_totales,
       round(min(ST_Length(geom))::numeric,3) AS minima_m,
       round(max(ST_Length(geom))::numeric,3) AS maxima_m,
       md5(string_agg(row_to_json(e)::text,',' ORDER BY id)) AS huella_aristas
FROM red_aristas_uns e;

SELECT count(DISTINCT component) AS componentes
FROM pgr_connectedComponents('SELECT id,source,target,cost,reverse_cost FROM public.red_aristas_uns');

SELECT md5(string_agg(row_to_json(n)::text,',' ORDER BY id)) AS huella_nodos,
       count(*) FILTER (WHERE geom IS NULL OR ST_IsEmpty(geom) OR ST_SRID(geom)<>32717 OR NOT ST_IsValid(geom)) AS nodos_invalidos,
       count(*)-count(DISTINCT ST_AsEWKB(geom)) AS nodos_coincidentes
FROM red_nodos_uns n;

SELECT count(*) FILTER (WHERE s.id IS NULL OR t.id IS NULL) AS aristas_huerfanas,
       count(*) FILTER (WHERE NOT ST_DWithin(s.geom,ST_StartPoint(e.geom),0.01)
                           OR NOT ST_DWithin(t.geom,ST_EndPoint(e.geom),0.01)) AS extremos_desalineados
FROM red_aristas_uns e LEFT JOIN red_nodos_uns s ON s.id=e.source
LEFT JOIN red_nodos_uns t ON t.id=e.target;

SELECT count(*) FILTER (WHERE ST_Equals(a.geom,b.geom)) AS pares_duplicados,
       count(*) FILTER (WHERE ST_Crosses(a.geom,b.geom)) AS cruces_interiores,
       count(*) FILTER (WHERE ST_Overlaps(a.geom,b.geom)) AS solapes,
       count(*) FILTER (WHERE ST_Touches(a.geom,b.geom)
          AND NOT (ARRAY[a.source,a.target] && ARRAY[b.source,b.target])) AS contactos_sin_nodo_comun
FROM red_aristas_uns a JOIN red_aristas_uns b ON a.id<b.id AND a.geom && b.geom;

SELECT count(*) AS ubicaciones_en_red, count(*) FILTER (WHERE n.id IS NULL OR u.fid IS NULL) AS asociaciones_huerfanas,
       round(max(r.distancia_nodo_m)::numeric,2) AS max_al_nodo_m,
       round(max(r.distancia_camino_m)::numeric,2) AS max_al_camino_m
FROM ubicaciones_red_uns r LEFT JOIN red_nodos_uns n ON n.id=r.nodo_id
LEFT JOIN ubicaciones_uns u ON u.fid=r.ubicacion_id;

SELECT count(*) AS accesos_registrados FROM accesos_uns;
SELECT fid, nombre FROM ubicaciones_uns WHERE lower(categoria)='acceso' ORDER BY fid;
SELECT tipo, count(*) AS caminos FROM caminos_uns GROUP BY tipo ORDER BY tipo;
SELECT max(distancia_acumulada_m) AS metros_puerta_1_episi,
       count(*) FILTER (WHERE geom IS NOT NULL) AS tramos
FROM ruta_entre_ubicaciones(2,10);
ROLLBACK;
