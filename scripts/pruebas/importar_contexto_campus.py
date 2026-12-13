"""Extrae contexto interior ODbL sin restaurar elementos retirados en el editor."""
import argparse
import json
from collections import Counter
from pathlib import Path
from xml.etree import ElementTree

from scripts.pruebas.importar_contexto_i41 import building_label, category, covered


def extract(xml, proposal, previous, operations):
    root = ElementTree.parse(xml).getroot()
    nodes = {n.get('id'): [float(n.get('lon')), float(n.get('lat'))] for n in root.findall('node')}
    ring = next(f['geometry']['coordinates'][0] for f in proposal if f['properties']['kind'] == 'campus')
    included = {f['id'] for f in proposal + previous}
    retired = {key.split(':')[0] for op in operations for key in op['removed'] if key.startswith(('way/', 'node/'))}
    features = []
    for element in root:
        if element.tag not in ('node', 'way'):
            continue
        key = element.tag + '/' + element.get('id')
        if key in included or key in retired:
            continue
        tags = {tag.get('k'): tag.get('v') for tag in element.findall('tag')}
        is_node = element.tag == 'node'
        raw = [nodes.get(p.get('ref')) for p in element.findall('nd')] if not is_node else [nodes[element.get('id')]]
        if not raw or not all(p is not None and covered(p, ring) for p in raw):
            continue
        polygon = len(raw) >= 4 and raw[0] == raw[-1] and tags.get('area') != 'no'
        kind = category(tags, polygon, is_node)
        highway = tags.get('highway')
        if polygon and tags.get('area') == 'yes' and highway in ('pedestrian', 'footway'):
            kind = 'square' if tags.get('place') == 'square' else 'surface'
        elif polygon and tags.get('amenity') == 'parking':
            kind = 'parking'
        elif not polygon and not is_node and highway in ('footway', 'path', 'pedestrian', 'steps'):
            kind = 'walk_surface'
        elif not polygon and not is_node and highway == 'service':
            kind = 'service_road'
        if not kind:
            continue
        props = {field: tags[field] for field in ('name', 'highway', 'surface', 'access') if tags.get(field)}
        if kind == 'building' and props.get('name'):
            props['labelPosition'] = building_label(raw)
        features.append({'type': 'Feature', 'id': key,
                         'geometry': {'type': 'Point' if is_node else 'Polygon' if polygon else 'LineString',
                                      'coordinates': raw[0] if is_node else [raw] if polygon else raw},
                         'properties': {**props, 'kind': kind, 'source': 'OpenStreetMap · ODbL 1.0'}})
    return {'type': 'FeatureCollection', 'features': features}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('xml', 'proposal', 'previous', 'log', 'output'):
        parser.add_argument(name, type=Path)
    args = parser.parse_args()
    def read(path):
        return json.loads(path.read_text(encoding='utf-8-sig'))
    result = extract(args.xml, read(args.proposal)['features'], read(args.previous)['features'], read(args.log)['operations'])
    with args.output.open('x', encoding='utf8') as output:
        output.write(json.dumps(result, ensure_ascii=False, separators=(',', ':')) + '\n')
    print(dict(Counter(f['properties']['kind'] for f in result['features'])))
