"""Mismo conjunto para comparar G con G.1 y evaluar intención y contenido."""
import argparse
import json
from pathlib import Path
from statistics import median
from time import perf_counter

import httpx


def evaluate(client):
    from collections import Counter
    rows = json.loads(Path('documentacion/corpus/prueba_independiente_g1.json').read_text(encoding='utf-8'))
    errors, durations = [], []
    stats = Counter()
    for expected in rows:
        start = perf_counter()
        response = client.post('/asistente', json={'mensaje': expected['q'], 'contexto': expected.get('context', {})})
        response.raise_for_status()
        result = response.json()
        durations.append((perf_counter()-start)*1000)
        context = result['contexto']
        checks = {'intencion': result['intencion'] == expected['intent']}
        for field in ('origen', 'destino'):
            if field in expected:
                checks[field] = context.get(field) == expected[field]
        if 'ref' in expected:
            checks['referencia_contextual'] = context.get('referencia') == expected['ref']
        if 'pending' in expected:
            checks['aclaracion'] = context.get('pendiente') == expected['pending']
        if 'contains' in expected:
            checks['contenido'] = expected['contains'].casefold() in result['texto'].casefold()
        if 'reference' in expected:
            record = client.get('/ubicaciones/' + str(expected['reference'])).raise_for_status().json()
            checks['referencia_textual'] = bool(record['referencia'] and record['referencia'].strip() in result['texto'])
        if 'source' in expected:
            checks['fuente'] = any(item['ficha'] == expected['source'] for item in result.get('fuentes', []))
        if 'tool' in expected:
            route = client.get('/rutas', params={'origen': expected['origen'], 'destino': expected['destino']}).raise_for_status().json()
            checks['herramienta'] = route['distancia_m'] == result['distancia_m']
        if 'action' in expected:
            checks['accion'] = any(item['tipo'] == expected['action'] for item in result['acciones'])
        if 'empty' in expected:
            checks['abstencion'] = not result['acciones']
        for key, passed in checks.items():
            stats[key+'_total'] += 1
            stats[key+'_ok'] += int(passed)
        if not all(checks.values()):
            errors.append({'pregunta': expected['q'], 'pruebas': checks, 'respuesta': result['texto']})
    n = len(rows)
    return {'total': n, 'aprobadas': n-len(errors), 'checks': stats, 'mediana_ms': round(median(durations), 2),
            'p95_ms': round(sorted(durations)[(n*95+99)//100-1], 2), 'errores': errors}


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--url')
    parser.add_argument('--salida', default='dist/evaluacion-g1.json')
    args = parser.parse_args()
    if args.url:
        with httpx.Client(base_url=args.url.rstrip('/')+'/api/v1', timeout=20, trust_env=False) as client:
            report = evaluate(client)
    else:
        from scripts.verificar_gps_http import server_http
        with server_http() as client:
            report = evaluate(client)
    Path(args.salida).write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
    print(json.dumps(report, ensure_ascii=True))
