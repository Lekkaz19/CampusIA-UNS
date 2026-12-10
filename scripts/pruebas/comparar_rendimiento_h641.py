"""Compara dos ejecuciones de rendimiento y exporta un CSV para revisión."""
import argparse
import csv
import json
from pathlib import Path
from statistics import median


def compare(before, after):
    if before['http'].keys() != after['http'].keys() or before['sql'].keys() != after['sql'].keys():
        raise ValueError('Las dos ejecuciones deben usar la misma carga.')
    for category, metrics in (
        ('http', ('latencia_ms', 'bytes_json', 'bytes_transferidos')),
        ('sql', ('ejecucion_ms', 'planificacion_ms')),
    ):
        for name, initial in before[category].items():
            final = after[category][name]
            if category == 'http':
                yield [category, name, 'solicitudes', '', '', initial['solicitudes'], final['solicitudes']]
                for metric in ('errores', 'timeouts'):
                    yield [category, name, metric, '', '', initial[metric], final[metric]]
            for metric in metrics:
                left, right = initial[metric], final[metric]
                for field in ('min', 'mediana', 'p95', 'max'):
                    yield [category, name, f'{metric}.{field}', left['n'], right['n'], left.get(field), right.get(field)]
    for name, left in before['mimi_directo'].items():
        right = after['mimi_directo'][name]
        for field in ('min', 'mediana', 'p95', 'max'):
            yield ['mimi', name, field, left['n'], right['n'], left.get(field), right.get(field)]
    for key in ('lifespan_ms', 'primera_salud_ms'):
        left = [sample[key] for sample in before['arranques']]
        right = [sample[key] for sample in after['arranques']]
        yield ['arranque', key, 'mediana', len(left), len(right), round(median(left), 3), round(median(right), 3)]
    for key, left in before['rss_bytes'].items():
        yield ['memoria', key, 'rss_bytes', 1, 1, left, after['rss_bytes'][key]]
    for workers, group in before['carga_local'].items():
        final = after['carga_local'][workers]
        yield ['carga', workers, 'duracion_ms', 32, 32, group['duracion_ms'], final['duracion_ms']]
        for metric in ('errores', 'timeouts'):
            totals = [sum(batch[metric] for batch in run['lotes']) for run in (group, final)]
            yield ['carga', workers, metric, 32, 32, *totals]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('antes', type=Path)
    parser.add_argument('despues', type=Path)
    parser.add_argument('csv', type=Path)
    args = parser.parse_args()
    before, after = (json.loads(path.read_text(encoding='utf-8')) for path in (args.antes, args.despues))
    with args.csv.open('x', encoding='utf-8', newline='') as output:
        writer = csv.writer(output, lineterminator='\n')
        writer.writerow(('categoria', 'operacion', 'metrica', 'n_antes', 'n_despues', before['sha'], after['sha']))
        writer.writerows(compare(before, after))


if __name__ == '__main__':
    main()
