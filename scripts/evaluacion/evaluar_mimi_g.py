"""Evalúa turnos encadenados y contrasta distancias con el endpoint peatonal."""
from collections import Counter
import json
import math
from pathlib import Path
from statistics import median
from time import perf_counter, process_time

from scripts.verificar_gps_http import server_http


def main():
    cases = json.loads(Path('documentacion/corpus/prueba_independiente_g.json').read_text(encoding='utf-8'))
    counts = Counter()
    errors = []
    times = []
    with server_http() as client:
        cpu_start = process_time()
        for case in cases:
            context = {}
            for expected in case['turnos']:
                tick = perf_counter()
                reply = client.post('/asistente', json={'mensaje': expected['mensaje'], 'contexto': context})
                times.append((perf_counter()-tick)*1000)
                reply.raise_for_status()
                result = reply.json()
                context = result['contexto']
                actions = result['acciones']
                types = {action['tipo'] for action in actions}
                checks = {}
                for field, value in expected.get('contexto', {}).items():
                    checks['contexto.' + field] = context.get(field) == value
                if 'accion' in expected:
                    checks['accion'] = expected['accion'] in types
                if 'intencion' in expected:
                    checks['intencion'] = expected['intencion'] == result['intencion']
                if 'texto' in expected:
                    checks['texto'] = expected['texto'] in result['texto']
                if 'fuente' in expected:
                    checks['fuente'] = any(source['ficha'] == expected['fuente'] for source in result['fuentes'])
                if 'sin_acciones' in expected:
                    checks['abstencion'] = not actions
                if 'metros' in expected:
                    checks['distancia'] = result['distancia_m'] == expected['metros']
                if 'tramos' in expected:
                    pairs = [[action['origen'], action['destino']] for action in actions if action['tipo'] == 'ruta']
                    checks['tramos'] = pairs == expected['tramos']
                    expected_length = sum(client.get('/rutas', params={'origen': a, 'destino': b})
                                          .raise_for_status().json()['distancia_m'] for a,b in expected['tramos'])
                    checks['distancia'] = abs((result['distancia_m'] or 0)-expected_length) < .01
                for key, passed in checks.items():
                    counts[key + '_total'] += 1
                    counts[key + '_ok'] += int(passed)
                if not all(checks.values()):
                    errors.append({'caso': case['caso'], 'mensaje': expected['mensaje'], 'pruebas': checks,
                                   'respuesta': result['texto']})
        observed_cpu = round((process_time()-cpu_start)*1000, 2)
    report = {'casos': len(cases), 'turnos': len(times), 'turnos_aprobados': len(times)-len(errors),
              'comprobaciones': dict(counts), 'cpu_proceso_total_ms': observed_cpu,
              'mediana_ms': round(median(times), 2), 'p95_ms': round(sorted(times)[math.ceil(.95*len(times))-1], 2),
              'errores': errors}
    output = Path('dist/evaluacion-g-independiente.json')
    output.parent.mkdir(exist_ok=True)
    output.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
    print(json.dumps(report, ensure_ascii=True))
    if errors:
        raise SystemExit(1)


if __name__ == '__main__':
    main()
