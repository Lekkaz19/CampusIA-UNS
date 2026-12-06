"""Evalúa Groq exclusivamente con el corpus sintético independiente de G.2."""
import argparse
import json
import os
from statistics import median
from time import perf_counter
from urllib.error import HTTPError, URLError
from urllib.request import Request

from psycopg import connect
from psycopg.rows import dict_row
from pydantic import ValidationError

from backend.modules.mimi import conversacion
from backend.core.config import Settings
from backend.modules.mimi.nlu import OPENER, PROMPT, validated_interpretation
from scripts.evaluar_mimi_g2 import INDEPENDENT

URL = 'https://api.groq.com/openai/v1/chat/completions'
QUERIES = frozenset(question for group in INDEPENDENT for question, _ in group)


class SyntheticProvider:
    def __init__(self, model, key):
        self.model = model
        self.key = key
        self.remaining = len(QUERIES)
        self.timings = []
        self.tokens = 0
        self.errors = 0

    def __call__(self, message):
        if message not in QUERIES or self.remaining <= 0:
            return None
        self.remaining -= 1
        payload = {'model': self.model, 'messages': [
            {'role': 'system', 'content': PROMPT}, {'role': 'user', 'content': message}],
            'response_format': {'type': 'json_object'}, 'temperature': 0, 'max_completion_tokens': 120}
        request = Request(URL, data=json.dumps(payload).encode(),
                          headers={'Authorization': 'Bearer ' + self.key, 'Content-Type': 'application/json'})
        started = perf_counter()
        try:
            with OPENER.open(request, timeout=7) as response:
                result = json.loads(response.read(64000))
            self.tokens += int(result.get('usage', {}).get('total_tokens', 0))
            choice = result['choices'][0]
            if choice['finish_reason'] == 'stop':
                return validated_interpretation(message, choice['message']['content'])
        except HTTPError:
            self.errors += 1
            self.remaining = 0
        except (URLError, OSError, KeyError, IndexError, ValueError, ValidationError):
            self.errors += 1
        finally:
            self.timings.append(round((perf_counter() - started) * 1000, 1))
        return None


def score(conn):
    correct = 0
    for group in INDEPENDENT:
        context = conversacion.Contexto()
        for question, expected in group:
            result = conversacion.respond(conn, conversacion.Consulta(mensaje=question, contexto=context))
            context = result.contexto
            correct += expected.casefold() in result.texto.casefold()
    return correct


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--model', required=True, help='ID confirmado en la consola Free de Groq')
    parser.add_argument('--confirm-free', action='store_true', required=True)
    args = parser.parse_args()
    key = os.getenv('GROQ_API_KEY')
    if not key:
        raise SystemExit('GROQ_API_KEY debe existir exclusivamente en el entorno del proceso.')
    provider = SyntheticProvider(args.model, key)
    with connect(Settings.load().conninfo, row_factory=dict_row) as conn:
        original = conversacion.interpret_local
        try:
            conversacion.interpret_local = lambda _: None
            baseline = score(conn)
            conversacion.interpret_local = provider
            assisted = score(conn)
        finally:
            conversacion.interpret_local = original
    print(json.dumps({'modelo': args.model, 'hibrido': baseline, 'asistido': assisted,
                      'total': sum(map(len, INDEPENDENT)), 'solicitudes': len(provider.timings),
                      'errores': provider.errors, 'tokens_reportados': provider.tokens,
                      'mediana_ms': median(provider.timings) if provider.timings else None,
                      'max_ms': max(provider.timings, default=None)}))


if __name__ == '__main__':
    main()

