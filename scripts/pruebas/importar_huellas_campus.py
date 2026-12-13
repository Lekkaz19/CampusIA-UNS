"""Selecciona huellas Microsoft dentro del recinto y elimina duplicados con OSM."""

import argparse
import csv
import gzip
import hashlib
import json
from pathlib import Path

from psycopg import connect
from psycopg.types.json import Jsonb

from backend.core.config import Settings


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('tile', type=Path)
    parser.add_argument('proposal', type=Path)
    parser.add_argument('output', type=Path)
    parser.add_argument('--google', action='store_true')
    parser.add_argument('--existing', type=Path)
    args = parser.parse_args()
    features = json.loads(args.proposal.read_text(encoding='utf8'))['features']
    campus = next(f['geometry'] for f in features if f['properties']['kind'] == 'campus')
    ring = campus['coordinates'][0]
    gates = [f['geometry'] for f in features if f['id'] in ('ubicacion:2', 'ubicacion:30')]
    west, east = min(p[0] for p in ring), max(p[0] for p in ring)
    south, north = min(p[1] for p in ring), max(p[1] for p in ring)
    geometries = []
    with gzip.open(args.tile, 'rt', encoding='utf8') as lines:
        if args.google:
            for row in csv.DictReader(lines):
                if (west - .00055 <= float(row['longitude']) <= east + .00055
                        and south - .00055 <= float(row['latitude']) <= north + .00055
                        and float(row['confidence']) >= .7):
                    geometries.append({'wkt': row['geometry'], 'confidence': float(row['confidence'])})
        else:
            for line in lines:
                geometry = json.loads(line)['geometry']
                if geometry['type'] == 'Polygon' and all(
                    west <= lon <= east and south <= lat <= north
                    for coordinates in geometry['coordinates'] for lon, lat in coordinates
                ):
                    geometries.append(geometry)
    if args.existing:
        features += json.loads(args.existing.read_text(encoding='utf8'))['features']
    buildings = [f['geometry'] for f in features if f['properties']['kind'] == 'building']
    with connect(Settings.load().conninfo) as db:
        selected = db.execute("""
            WITH campus AS (SELECT ST_GeomFromGeoJSON(%s) AS g),
            existing AS (SELECT ST_GeomFromGeoJSON(value) AS g FROM jsonb_array_elements(%s)),
            gates AS (SELECT ST_GeomFromGeoJSON(value)::geography AS g FROM jsonb_array_elements(%s)),
            raw AS (SELECT value,CASE WHEN value ? 'wkt' THEN ST_GeomFromText(value->>'wkt',4326)
                                      ELSE ST_GeomFromGeoJSON(value) END AS g FROM jsonb_array_elements(%s)),
            valid AS MATERIALIZED (
                SELECT DISTINCT value,raw.g FROM raw,campus
                WHERE ST_IsValid(raw.g)
                  AND (ST_CoveredBy(raw.g,campus.g) OR (value ? 'wkt' AND NOT ST_Intersects(raw.g,campus.g)
                       AND EXISTS (SELECT FROM gates WHERE ST_DWithin(gates.g,ST_PointOnSurface(raw.g)::geography,45))))
                  AND ST_Area(raw.g::geography) >= 12
            )
            SELECT CASE WHEN value ? 'wkt' THEN ST_AsGeoJSON(g,15)::json ELSE value::json END,
                   value->>'confidence' FROM valid v WHERE NOT EXISTS (
                SELECT FROM existing e WHERE ST_Intersects(v.g,e.g)
                  AND ST_Area(ST_Intersection(v.g,e.g)) >= .2 * LEAST(ST_Area(v.g),ST_Area(e.g))
            ) ORDER BY v.value
            """, (Jsonb(campus), Jsonb(buildings), Jsonb(gates), Jsonb(geometries))).fetchall()
    result = []
    source_id, source, license_name = (
        ('google-ob', 'Google Open Buildings v3', 'CC-BY-4.0') if args.google else
        ('ms-footprint', 'Microsoft Global ML Building Footprints', 'CDLA-Permissive-2.0')
    )
    for geometry, confidence in selected:
        digest = hashlib.sha256(json.dumps(geometry, sort_keys=True, separators=(',', ':')).encode()).hexdigest()
        if args.google and digest.startswith('e9626459dd89c7e5'):
            # Detección sobre la Plaza Central sin evidencia de una cubierta.
            continue
        properties = {'kind': 'building', 'source': source, 'license': license_name}
        if confidence is not None:
            properties['confidence'] = float(confidence)
        result.append({'type': 'Feature', 'id': source_id + ':' + digest[:16], 'geometry': geometry,
                       'properties': properties})
    with args.output.open('x', encoding='utf8') as output:
        json.dump({'type': 'FeatureCollection', 'features': result}, output, ensure_ascii=False, separators=(',', ':'))
        output.write('\n')
    print(f'{len(geometries)} candidatas en la caja y {len(result)} huellas nuevas dentro del recinto')


if __name__ == '__main__':
    main()
