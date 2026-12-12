"""Enriquece el contexto local con objetos OSM del recinto, sin modificar la red UNS."""

import argparse
import json
from collections import Counter
from pathlib import Path
from xml.etree import ElementTree


def covered(point, ring):
    x, y = point
    inside = False
    for (a, b), (c, d) in zip(ring, ring[1:]):
        if min(a, c) <= x <= max(a, c) and min(b, d) <= y <= max(b, d):
            if abs((x-a)*(d-b) - (y-b)*(c-a)) < 1e-14:
                return True
        if (b > y) != (d > y) and x < (c-a)*(y-b)/(d-b)+a:
            inside = not inside
    return inside


def near_campus(point, ring):
    x, y = point
    for (a, b), (c, d) in zip(ring, ring[1:]):
        dx, dy = c-a, d-b
        length_squared = dx*dx + dy*dy
        if not length_squared:
            continue
        along = min(1, max(0, ((x-a)*dx+(y-b)*dy)/length_squared))
        if (x-a-along*dx)**2 + (y-b-along*dy)**2 <= .0005**2:
            return True
    return False


def category(tags, polygon, node):
    if node:
        if tags.get('natural') == 'tree':
            return 'tree'
        if tags.get('entrance') not in (None, 'no') or tags.get('barrier') in ('gate', 'lift_gate'):
            return 'access'
        return None
    if not polygon:
        if tags.get('natural') == 'tree_row':
            return 'tree_row'
        if tags.get('highway') in ('footway', 'path', 'pedestrian', 'steps') and tags.get('surface'):
            return 'walk_surface'
        return None
    if tags.get('building') not in (None, 'no'):
        return 'building'
    if tags.get('leisure') in ('pitch', 'sports_centre', 'playground'):
        return 'sport'
    if tags.get('leisure') == 'garden':
        return 'garden'
    if tags.get('leisure') == 'park' or tags.get('landuse') in ('grass', 'forest', 'village_green', 'recreation_ground') or tags.get('natural') in ('wood', 'scrub', 'grassland'):
        return 'green'
    if tags.get('place') == 'square':
        return 'square'
    if tags.get('area') != 'no' and (tags.get('area:highway') or tags.get('area') == 'yes' and tags.get('surface')):
        return 'surface'
    return None


def building_label(ring):
    y = (min(point[1] for point in ring) + max(point[1] for point in ring))/2
    crossings = sorted(a + (y-b)*(c-a)/(d-b) for (a, b), (c, d) in zip(ring, ring[1:])
                       if (b > y) != (d > y))
    spans = list(zip(crossings[::2], crossings[1::2]))
    if spans:
        start, end = max(spans, key=lambda span: span[1]-span[0])
        return [(start+end)/2, y]
    return None


def enrich(xml, existing):
    root = ElementTree.parse(xml).getroot()
    nodes = {node.attrib['id']: [float(node.attrib['lon']), float(node.attrib['lat'])]
             for node in root.findall('node')}
    features = {item['id']: item for item in existing['features']}
    ring = features['way/317534333']['geometry']['coordinates'][0]
    for item in [*root.findall('node'), *root.findall('way')]:
        key = item.tag + '/' + item.attrib['id']
        tags = {tag.attrib['k']: tag.attrib['v'] for tag in item.findall('tag')}
        references = [nd.attrib['ref'] for nd in item.findall('nd')]
        node = item.tag == 'node'
        polygon = len(references) >= 4 and references[0] == references[-1] and tags.get('area') != 'no'
        kind = category(tags, polygon, node)
        properties = {field: tags[field] for field in ('name', 'surface', 'building', 'sport', 'access', 'entrance')
                      if tags.get(field)}
        if key in features:
            features[key]['properties'].update(properties)
        elif kind:
            coordinates = [nodes.get(ref) for ref in references] if not node else [nodes[item.attrib['id']]]
            if not coordinates or any(point is None for point in coordinates):
                continue
            inside = all(covered(point, ring) for point in coordinates)
            nearby = kind in ('green', 'garden', 'tree', 'tree_row', 'square', 'sport') and any(
                covered(point, ring) or near_campus(point, ring) for point in coordinates)
            if inside or nearby:
                geometry = {'type': 'Point' if node else 'Polygon' if polygon else 'LineString',
                            'coordinates': coordinates[0] if node else [coordinates] if polygon else coordinates}
                features[key] = {'type': 'Feature', 'id': key, 'geometry': geometry,
                                 'properties': {'kind': kind, 'placement': 'campus' if inside else 'entorno', **properties}}
    for feature in features.values():
        props = feature['properties']
        if props['kind'] == 'building' and props.get('name') and feature['geometry']['type'] == 'Polygon':
            position = building_label(feature['geometry']['coordinates'][0])
            if position:
                props['labelPosition'] = position
    return {'type': 'FeatureCollection', 'features': list(features.values())}


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('xml', type=Path)
    parser.add_argument('baseline', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    result = enrich(args.xml, json.loads(args.baseline.read_text(encoding='utf-8')))
    args.output.write_text(json.dumps(result, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
    print(dict(Counter(feature['properties']['kind'] for feature in result['features'])))
