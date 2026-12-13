"""Genera SQL revisable y reversible, sin conectarse a ninguna base."""
import argparse
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
ASSETS = HERE.parents[1] / 'assets/cartografia/revision-i423-213'


def literal(value):
    return "'" + str(value).replace("'", "''") + "'"


PREAMBLE = """\\set ON_ERROR_STOP on
BEGIN;
SET LOCAL search_path=pg_catalog,public,extensions;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='120s';
SET LOCAL standard_conforming_strings=on;
LOCK TABLE public.caminos_uns,public.ubicaciones_uns,public.red_aristas_uns,
           public.red_nodos_uns,public.ubicaciones_red_uns IN SHARE ROW EXCLUSIVE MODE;
"""


def generate(graph):
    if (graph['caminos'], graph['referencias'], graph['aristas'], graph['nodos']) != (107, 34, 313, 223):
        raise ValueError('La evidencia no corresponde a la red vigente.')
    raw, noded = (json.loads((ASSETS / name).read_text(encoding='utf8'))
                  for name in ('propuesta.json', 'ensayo.geojson'))
    if len(raw['features']) != 280 or [x['id'] for x in raw['features']] != [x['id'] for x in noded['features']]:
        raise ValueError('Los recursos candidatos no concuerdan.')
    return PREAMBLE + f"""
DO $$
BEGIN
  IF current_database() <> 'postgres' OR to_regrole('uns_campusia_api') IS NULL THEN
    RAISE EXCEPTION 'Destino inesperado';
  END IF;
  IF (SELECT md5(string_agg(id||':'||encode(ST_AsEWKB(geom),'hex')||':'||source||':'||target||':'||
          cost||':'||reverse_cost, ',' ORDER BY id)) FROM public.red_aristas_uns)
        IS DISTINCT FROM {literal(graph['aristas_md5'])}
     OR (SELECT md5(string_agg(id||':'||encode(ST_AsEWKB(geom),'hex'), ',' ORDER BY id))
         FROM public.red_nodos_uns) IS DISTINCT FROM {literal(graph['nodos_md5'])} THEN
    RAISE EXCEPTION 'La red cambió después del respaldo';
  END IF;
END $$;
CREATE TEMP TABLE propuesta ON COMMIT DROP AS
SELECT f->>'id' AS id, f->'properties'->>'kind' AS kind, f->'properties'->>'pathType' AS path_type,
       ST_Transform(ST_GeomFromGeoJSON(f->'geometry'),32717) AS geom,
       ST_Transform(ST_GeomFromGeoJSON(o->'geometry'),32717) AS original_geom
FROM jsonb_array_elements({literal(json.dumps(noded))}::jsonb->'features') f
JOIN jsonb_array_elements({literal(json.dumps(raw))}::jsonb->'features') o ON f->>'id'=o->>'id'
WHERE f->'properties'->>'kind' IN ('path','reference');
DO $$
BEGIN
  IF EXISTS (SELECT fid FROM public.ubicaciones_uns EXCEPT
             SELECT split_part(id,':',2)::bigint FROM propuesta WHERE kind='reference') OR
     EXISTS (SELECT 1 FROM public.ubicaciones_uns u JOIN propuesta p ON p.id='ubicacion:'||u.fid
             WHERE u.fid NOT IN (10,15,16) AND NOT COALESCE(ST_DWithin(u.geom,p.geom,.05),false)) THEN
    RAISE EXCEPTION 'El catálogo cambió y requiere conciliación';
  END IF;
END $$;
""" + (HERE / 'red_i423e.sql').read_text(encoding='utf8').replace(
        "WHERE p.id='ubicacion:'||u.fid AND p.kind='reference';",
        "WHERE p.id='ubicacion:'||u.fid AND p.kind='reference' AND u.fid IN (10,15,16);"
    ) + """
REVOKE ALL ON SCHEMA respaldo_i423e FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON public.revision_cartografica_uns FROM PUBLIC, anon, authenticated, service_role;
ALTER TABLE public.revision_cartografica_uns ENABLE ROW LEVEL SECURITY;
CREATE POLICY lectura_api ON public.revision_cartografica_uns FOR SELECT TO uns_campusia_api USING (true);
GRANT SELECT ON public.revision_cartografica_uns TO uns_campusia_api;
DO $$
BEGIN
  IF (SELECT count(*) FROM public.red_aristas_uns) <> 420 OR
     (SELECT count(*) FROM public.red_nodos_uns) <> 352 OR
     (SELECT round(max(distancia_acumulada_m),2) FROM public.ruta_entre_ubicaciones(2,10))
        IS DISTINCT FROM 285.11 OR
     (SELECT round(max(distancia_acumulada_m),2) FROM public.ruta_entre_ubicaciones(2,30))
        IS DISTINCT FROM 737.70 THEN
    RAISE EXCEPTION 'La topología o las rutas no coinciden con la validación';
  END IF;
END $$;
COMMIT;
"""


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('audit', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    audit = json.loads(args.audit.read_text(encoding='utf8'))
    args.output.mkdir()
    apply = args.output / '01_aplicar_a299dde54113.sql'
    apply.write_text(generate(audit['lector']['grafo']), encoding='utf8')
    rollback = (HERE / 'revertir_i423e.sql').read_text(encoding='utf8').removeprefix('BEGIN;\n')
    reverse = args.output / '02_revertir_a299dde54113.sql'
    reverse.write_text(PREAMBLE + rollback.replace('WHERE r.fid=u.fid;', 'WHERE r.fid=u.fid AND u.fid IN (10,15,16);'),
                       encoding='utf8')
