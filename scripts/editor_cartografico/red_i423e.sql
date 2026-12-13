-- Ejecutar en una transacción, con propuesta(id, kind, path_type, geom) preparada.
-- Las copias de reversión se crean antes de reemplazar la red.
CREATE SCHEMA respaldo_i423e;
CREATE TABLE respaldo_i423e.caminos AS TABLE public.caminos_uns;
CREATE TABLE respaldo_i423e.aristas AS TABLE public.red_aristas_uns;
CREATE TABLE respaldo_i423e.nodos AS TABLE public.red_nodos_uns;
CREATE TABLE respaldo_i423e.enlaces AS TABLE public.ubicaciones_red_uns;
CREATE TABLE respaldo_i423e.referencias AS SELECT fid,geom FROM public.ubicaciones_uns;

CREATE TEMP TABLE segmentos ON COMMIT DROP AS
SELECT p.id AS camino, s.path AS orden, s.geom,
       ST_AsEWKB(ST_StartPoint(s.geom)) AS a, ST_AsEWKB(ST_EndPoint(s.geom)) AS b
FROM propuesta p CROSS JOIN LATERAL ST_DumpSegments(p.geom) s
WHERE p.kind='path' AND ST_Length(s.geom)>0;

DO $$
BEGIN
  IF EXISTS (SELECT FROM propuesta WHERE NOT ST_IsValid(geom)) OR
     EXISTS (SELECT FROM propuesta WHERE kind='path' AND ST_Length(geom)<=0) THEN
    RAISE EXCEPTION 'Geometría inválida o segmento de longitud cero';
  END IF;
END $$;

DELETE FROM public.ubicaciones_red_uns;
DELETE FROM public.red_aristas_uns;
DELETE FROM public.red_nodos_uns;
DELETE FROM public.caminos_uns;

INSERT INTO public.caminos_uns(id,geom,fid,nombre,tipo,accesible) OVERRIDING SYSTEM VALUE
SELECT new_id, p.original_geom, old.fid, old.nombre,
       CASE WHEN p.id='camino:103' THEN 'vehicular/peatonal'
            ELSE COALESCE(old.tipo, NULLIF(p.path_type,'')) END, old.accesible
FROM (
  SELECT *, CASE WHEN id LIKE 'camino:%' THEN split_part(id,':',2)::integer
                 ELSE 1000+row_number() OVER (ORDER BY id) END AS new_id
  FROM propuesta WHERE kind='path'
) p LEFT JOIN respaldo_i423e.caminos old ON old.id=p.new_id;

INSERT INTO public.red_nodos_uns(id,geom) OVERRIDING SYSTEM VALUE
SELECT row_number() OVER (ORDER BY wkb), ST_GeomFromEWKB(wkb)
FROM (SELECT a AS wkb FROM segmentos UNION SELECT b FROM segmentos) n;

INSERT INTO public.red_aristas_uns(id,geom,source,target,cost,reverse_cost) OVERRIDING SYSTEM VALUE
SELECT row_number() OVER (ORDER BY s.camino, s.orden), s.geom, a.id, b.id, ST_Length(s.geom), ST_Length(s.geom)
FROM segmentos s JOIN public.red_nodos_uns a ON ST_AsEWKB(a.geom)=s.a
JOIN public.red_nodos_uns b ON ST_AsEWKB(b.geom)=s.b;

CREATE TABLE respaldo_i423e.procedencia_aristas AS
SELECT row_number() OVER (ORDER BY camino,orden) AS arista_id, camino, orden FROM segmentos;

UPDATE public.ubicaciones_uns u SET geom=p.geom FROM propuesta p
WHERE p.id='ubicacion:'||u.fid AND p.kind='reference';

INSERT INTO public.ubicaciones_red_uns(ubicacion_id,nodo_id,distancia_nodo_m,distancia_camino_m) OVERRIDING SYSTEM VALUE
SELECT u.fid,n.id,ST_Distance(u.geom,n.geom),
       (SELECT min(ST_Distance(u.geom,e.geom)) FROM public.red_aristas_uns e)
FROM public.ubicaciones_uns u JOIN propuesta p ON p.id='ubicacion:'||u.fid
CROSS JOIN LATERAL (
  SELECT id,geom FROM public.red_nodos_uns ORDER BY u.geom <-> geom,id LIMIT 1
) n;

DO $$
BEGIN
  IF (SELECT count(*) FROM public.caminos_uns) <> 127 OR
     (SELECT count(*) FROM public.ubicaciones_red_uns) <> 34 OR
     (SELECT count(DISTINCT component) FROM pgr_connectedComponents(
       'SELECT id,source,target,cost,reverse_cost FROM public.red_aristas_uns')) <> 1 THEN
    RAISE EXCEPTION 'Red candidata incompleta';
  END IF;
END $$;

CREATE TABLE public.revision_cartografica_uns (revision text PRIMARY KEY);
INSERT INTO public.revision_cartografica_uns VALUES ('a299dde54113');
