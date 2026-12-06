"""Compara estrategias sobre casos sintéticos con un presupuesto compartido y persistente."""
import argparse
import json
import math
import os
from pathlib import Path
from statistics import median
from time import perf_counter, sleep

from psycopg import connect
from psycopg.rows import dict_row

from backend.modules.mimi import conversacion
from backend.core.config import Settings
from backend.modules.mimi.openrouter import Budget, CANDIDATES, OpenRouter
from backend.modules.mimi.quota import evaluation_budget
from scripts.corpus_mimi_h5 import INDEPENDENT_H5, SELECTION

OUTPUT = Path('dist/fase-h/mimi-h5')
QUOTA = OUTPUT.parent / 'openrouter-h5-quota.sqlite3'
SAMPLE = [1, 8, 13, 20, 25, 32, 40, 44, 50, 57, 61, 70, 74, 85, 97, 102, 103, 105]


def score(conn, group, provider=None, presentation=False, completed=()):
    rows = list(completed)
    context = conversacion.Contexto.model_validate(rows[-1]['contexto']) if rows else conversacion.Contexto()
    for question, expected in group[len(rows):]:
        start = perf_counter()
        before = len(provider.metrics) if provider else 0
        answer = conversacion.respond(conn, conversacion.Consulta(mensaje=question, contexto=context),
                                       interpreter=provider)
        interpretation_used = provider and len(provider.metrics) > before
        if presentation and interpretation_used and (answer.fuentes or answer.distancia_m is not None):
            answer.texto = provider.present(question, answer.texto)
        if provider and provider.exhausted and not interpretation_used:
            break
        context = answer.contexto
        passed = expected.casefold() in answer.texto.casefold()
        if expected == 'ambiente':
            passed = passed and 'no encontr' in answer.texto.casefold() and not answer.fuentes
        rows.append({'pregunta': question, 'criterio': expected, 'correcta': passed, 'intencion': answer.intencion,
                     'herramienta': context.herramienta, 'destino': context.destino, 'origen': context.origen,
                     'parada': context.parada, 'metros': answer.distancia_m, 'respuesta': answer.texto,
                     'fuentes': [item.ficha for item in answer.fuentes], 'ms': round((perf_counter() - start) * 1000, 1),
                     'llamadas': provider.metrics[before:] if provider else [], 'contexto': context.model_dump()})
        if provider and (provider.blocked or provider.exhausted):
            break
    return rows


def summary(groups, name):
    rows = [row for group in groups.values() for row in group[name]]
    calls = [call for row in rows for call in row['llamadas']]
    times = sorted(row['ms'] for row in rows)
    return {'turnos': len(rows), 'aciertos': sum(row['correcta'] for row in rows),
            'mediana_ms': median(times) if times else None, 'p95_ms': times[math.ceil(.95 * len(times)) - 1] if times else None,
            'max_ms': max(times, default=None), 'solicitudes': len(calls),
            'errores': sum(call['estado'] != 'respuesta' for call in calls),
            'tokens_reportados': sum(call['tokens'] or 0 for call in calls),
            'coste_reportado': sum(float(call['coste'] or 0) for call in calls)}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--suite', choices=('seleccion', 'muestra', 'completa'), default='completa')
    parser.add_argument('--mode', choices=('local', 'A', 'B'), default='local')
    parser.add_argument('--model', choices=CANDIDATES, default='scaledown/toolcall:free')
    parser.add_argument('--offset', type=int, default=0)
    parser.add_argument('--limit', type=int)
    parser.add_argument('--timeout', type=int, default=15, choices=range(1, 26), metavar='SEGUNDOS')
    parser.add_argument('--max-tokens', type=int, default=180, choices=range(32, 257), metavar='TOKENS')
    args = parser.parse_args()
    if args.offset < 0 or (args.limit is not None and args.limit <= 0):
        parser.error('El desplazamiento debe ser no negativo y el límite positivo.')
    OUTPUT.mkdir(parents=True, exist_ok=True)
    work = SELECTION if args.suite == 'seleccion' else INDEPENDENT_H5 if args.suite == 'completa' else [
        INDEPENDENT_H5[index] for index in SAMPLE]
    provider = None
    os.environ['UNS_MIMI_LOCAL_NLU'] = '0'
    if args.mode != 'local':
        if not os.getenv('OPENROUTER_API_KEY'):
            parser.error('Carga OPENROUTER_API_KEY únicamente en el entorno del proceso.')
        synthetic = frozenset(question for _, group in work for question, _ in group)
        provider = OpenRouter(os.environ['OPENROUTER_API_KEY'], args.model, evaluation_budget(Budget(QUOTA)), synthetic,
                              timeout=args.timeout, max_tokens=args.max_tokens)
        try:
            provider.check()
        except Exception as error:
            print('Modelo excluido:', args.model, type(error).__name__)
            return
        before = provider.transport('/key')['data'].get('free_model_daily_requests')
        print('Cuota antes:', before)
    filename = OUTPUT / (args.suite + '-' + args.mode + '-' + (args.model.replace('/', '_').replace(':', '_') if provider else 'hibrido') + '.json')
    results = json.loads(filename.read_text(encoding='utf8')) if filename.exists() else {}
    if provider and args.suite == 'completa':
        sample_file = filename.with_name(filename.name.replace('completa-', 'muestra-', 1))
        if sample_file.exists():
            for index, result in json.loads(sample_file.read_text(encoding='utf8')).items():
                results.setdefault(str(SAMPLE[int(index)]), result)
    end = None if args.limit is None else args.offset + args.limit
    with connect(Settings.load().conninfo, row_factory=dict_row) as conn:
        for index, (category, group) in list(enumerate(work))[args.offset:end]:
            previous = results.get(str(index), {})
            if previous and (not provider or len(previous['asistido']) == len(group)):
                continue
            profile = previous or {'categoria': category, 'base': score(conn, group)}
            if provider:
                profile['asistido'] = score(conn, group, provider, args.mode == 'B', profile.get('asistido', ()))
                if not profile['asistido']:
                    print('Límite local alcanzado. Reanuda con el mismo comando cuando se libere la cuota.')
                    break
            results[str(index)] = profile
            temporary = filename.with_suffix('.tmp')
            temporary.write_text(json.dumps(results, ensure_ascii=False, indent=2), encoding='utf8')
            for attempt in range(6):
                try:
                    temporary.replace(filename)
                    break
                except PermissionError:
                    if attempt == 5:
                        raise
                    sleep(0.05 * (attempt + 1))
            if provider and provider.blocked:
                print('Proveedor detenido. Revisa el último resultado antes de continuar.')
                break
            if provider and provider.exhausted:
                print('Límite local alcanzado. Reanuda con el mismo comando cuando se libere la cuota.')
                break
    matched = {index: {**group, 'base': group['base'][:len(group['asistido'])]}
               for index, group in results.items()} if provider else results
    print('Híbrido', summary(matched, 'base'))
    if provider:
        print('Asistido', summary(results, 'asistido'))
        print('Cuota después:', provider.transport('/key')['data'].get('free_model_daily_requests'))
    print('Resultados locales:', filename)


if __name__ == '__main__':
    main()
