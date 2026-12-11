"""Select a small, separate ODbL backdrop from an OSM /api/0.6/map extract."""
import argparse
import json
import xml.etree.ElementTree as XML
from pathlib import Path

CAMPUS_ID = '317534333'
STREETS = {'secondary', 'tertiary', 'residential', 'unclassified', 'secondary_link'}
SPORTS = {'pitch', 'sports_centre', 'stadium', 'track'}


def inside(point, polygon):
    longitude, latitude = point
    crossing = False
    for (a, b), (c, d) in zip(polygon, polygon[1:]):
        if (b > latitude) != (d > latitude) and longitude < a + (c - a) * (latitude - b) / (d - b):
            crossing = not crossing
    return crossing


def export(source):
    root = XML.parse(source).getroot()
    nodes = {node.attrib['id']: (float(node.attrib['lon']), float(node.attrib['lat'])) for node in root.findall('node')}
    ways = {
        way.attrib['id']: ({tag.attrib['k']: tag.attrib['v'] for tag in way.findall('tag')},
                           [nodes.get(node.attrib['ref']) for node in way.findall('nd')])
        for way in root.findall('way')
    }
    campus_tags, boundary = ways[CAMPUS_ID]
    assert campus_tags['amenity'] == 'university' and campus_tags['name'] == 'Universidad Nacional del Santa'
    assert None not in boundary and len(boundary) >= 4 and boundary[0] == boundary[-1]
    features = []
    for identifier, (tags, points) in ways.items():
        if len(points) < 2 or None in points:
            continue
        closed = len(points) >= 4 and points[0] == points[-1]
        kind = None
        if identifier == CAMPUS_ID:
            kind = 'campus'
        elif closed and all(inside(point, boundary) for point in points[:-1]):
            if tags.get('building', 'no') != 'no':
                kind = 'building'
            elif tags.get('leisure') in ('garden', 'park') or tags.get('landuse') == 'grass':
                kind = 'green'
            elif tags.get('leisure') in SPORTS:
                kind = 'sport'
            elif tags.get('place') == 'square':
                kind = 'square'
        if kind is None and tags.get('highway') in STREETS and tags.get('name'):
            kind = 'street'
        if kind is None:
            continue
        geometry = {'type': 'LineString', 'coordinates': points} if kind == 'street' else {
            'type': 'Polygon', 'coordinates': [points],
        }
        features.append({'type': 'Feature', 'id': 'way/' + identifier, 'geometry': geometry, 'properties': {'kind': kind}})
    return {'type': 'FeatureCollection', 'features': features}


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('source', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    args.output.write_text(json.dumps(export(args.source), separators=(',', ':')) + '\n', encoding='utf-8')
