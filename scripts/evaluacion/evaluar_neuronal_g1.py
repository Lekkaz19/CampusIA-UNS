"""Entrena fuera de FastAPI y mide inferencia neuronal real, sin descargar modelos."""
import json
from pathlib import Path
from statistics import median
from time import perf_counter
import tracemalloc

from backend.modules.mimi.dialogo import normalize_dialogue
from scripts.evaluacion.mimi_neuronal_g1 import SmallIntentNetwork, BUCKETS, HIDDEN


def main():
    folder = Path('documentacion/corpus')
    held_out = json.loads((folder/'prueba_independiente_g1.json').read_text(encoding='utf-8'))
    excluded = {normalize_dialogue(row['q']) for row in held_out}
    corpus = [json.loads(line) for line in (folder/'adaptacion.jsonl').read_text(encoding='utf-8').splitlines() if line.strip()]
    examples = {(normalize_dialogue(row['pregunta']), row['intencion']) for row in corpus}
    usable = sorted((text, label) for text, label in examples if text not in excluded)
    labels = {label for _, label in usable}
    tracemalloc.start()
    tick = perf_counter()
    network = SmallIntentNetwork(labels)
    network.fit(usable)
    train_ms = (perf_counter()-tick)*1000
    results = []
    for row in held_out:
        start = perf_counter()
        label, probability = network.predict(row['q'])
        results.append({'q': row['q'], 'expected': row['intent'], 'predicted': label,
                        'confidence': round(probability, 4), 'ms': (perf_counter()-start)*1000})
    _, peak = tracemalloc.get_traced_memory()
    tracemalloc.stop()
    times = sorted(item['ms'] for item in results)
    report = {'examples': len(usable), 'labels': len(labels), 'buckets': BUCKETS, 'hidden': HIDDEN,
              'training_ms': round(train_ms, 2), 'peak_python_mib': round(peak/(1024**2), 3),
              'correct': sum(item['expected'] == item['predicted'] for item in results), 'total': len(results),
              'median_ms': round(median(times), 3), 'p95_ms': round(times[(len(times)*95+99)//100-1], 3),
              'missing_training_labels': sorted({row['intent'] for row in held_out}-labels), 'results': results}
    Path('dist/evaluacion-neuronal-g1.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
    print(json.dumps({key:value for key,value in report.items() if key != 'results'}, ensure_ascii=True))


if __name__ == '__main__':
    main()
