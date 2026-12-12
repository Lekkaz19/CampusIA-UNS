"""Ensaya el grafo en tablas temporales locales y revierte la transacción."""

import argparse
import json
from pathlib import Path

from psycopg import connect
from psycopg.conninfo import conninfo_to_dict
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb

from backend.core.config import Settings


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("geojson", type=Path)
    args = parser.parse_args()
    proposal = json.loads(args.geojson.read_text(encoding="utf-8-sig"))
    settings = Settings.load()
    cfg = conninfo_to_dict(settings.writer_conninfo or "")
    if (settings.environment != "development" or cfg.get("host") not in ("127.0.0.1", "localhost", "::1")
            or cfg.get("dbname") not in ("uns_campusia_dev", "uns_campusia_h_validation")):
        raise SystemExit("El ensayo requiere PostgreSQL local de desarrollo o validación.")
    with connect(settings.writer_conninfo, row_factory=dict_row) as conn:
        try:
            conn.execute("""
                CREATE TEMP TABLE proposal ON COMMIT DROP AS
                SELECT f->>'id' AS id, f->'properties'->>'kind' AS kind,
                       ST_Transform(ST_SetSRID(ST_GeomFromGeoJSON(f->'geometry'),4326),32717) AS geom
                FROM jsonb_array_elements(%s->'features') AS f
                """, (Jsonb(proposal),))
            conn.execute("""
                CREATE TEMP TABLE proposal_segments ON COMMIT DROP AS
                SELECT id AS source_id, s.geom, ST_AsEWKB(ST_StartPoint(s.geom)) AS a,
                       ST_AsEWKB(ST_EndPoint(s.geom)) AS b
                FROM proposal CROSS JOIN LATERAL ST_DumpSegments(proposal.geom) AS s
                WHERE kind='path' AND ST_Length(s.geom)>0
                """)
            conn.execute("""
                CREATE TEMP TABLE proposal_nodes ON COMMIT DROP AS
                SELECT row_number() OVER (ORDER BY point) AS id, ST_GeomFromEWKB(point) AS geom, point
                FROM (SELECT a AS point FROM proposal_segments UNION SELECT b FROM proposal_segments) AS points
                """)
            conn.execute("""
                CREATE TEMP TABLE proposal_edges ON COMMIT DROP AS
                SELECT row_number() OVER () AS id, p.source_id, a.id AS source, b.id AS target,
                       ST_Length(p.geom) AS cost, ST_Length(p.geom) AS reverse_cost
                FROM proposal_segments p JOIN proposal_nodes a ON a.point=p.a JOIN proposal_nodes b ON b.point=p.b
                """)
            graph = "SELECT id,source,target,cost,reverse_cost FROM pg_temp.proposal_edges"
            components = conn.execute("""
                SELECT (SELECT count(*) FROM proposal_edges) AS aristas,
                       (SELECT count(*) FROM proposal_nodes) AS nodos, count(DISTINCT component) AS componentes
                FROM pgr_connectedComponents(%s)
                """, (graph,)).fetchone()
            refs = conn.execute("""
                SELECT r.id, n.id AS node, round(ST_Distance(r.geom,n.geom)::numeric,2)::float AS metros_al_vertice
                FROM proposal r CROSS JOIN LATERAL
                    (SELECT id,geom FROM proposal_nodes ORDER BY geom <-> r.geom LIMIT 1) AS n
                WHERE r.kind='reference' ORDER BY r.id
                """).fetchall()
            nodes = {row["id"]: row["node"] for row in refs}
            start = nodes["ubicacion:2"]
            results = conn.execute("""
                SELECT end_vid, round(agg_cost::numeric,2)::float AS metros
                FROM pgr_dijkstraCost(%s, %s, %s::bigint[], directed := false)
                """, (graph, start, list(dict.fromkeys(nodes.values())))).fetchall()
            costs = {row["end_vid"]: row["metros"] for row in results}
            costs[start] = 0
            print(json.dumps({"modelo": "vértices explícitos; no une cruces visuales",
                              "grafo": components, "desde_puerta_1": [
                                  {**item, "ruta_red_m": costs.get(item["node"])} for item in refs]},
                             ensure_ascii=False, indent=2))
        finally:
            conn.rollback()


if __name__ == "__main__":
    main()
