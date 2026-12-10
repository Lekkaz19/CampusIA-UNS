import json
import sqlite3
from concurrent.futures import ThreadPoolExecutor
from time import time
from urllib.error import HTTPError

import pytest

from backend.modules.mimi.openrouter import Budget, OpenRouter


MODEL = 'scaledown/toolcall:free'
QUESTION = '¿Dónde queda Biblioteca Central?'


def adapter(tmp_path, result=None, *, catalog_price='0', zdr=True, cost=0, function='interpretacion'):
    requests = []

    def transport(path, payload=None):
        requests.append((path, payload))
        if path == '/models':
            return {'data': [{'id': MODEL, 'pricing': {'prompt': catalog_price, 'completion': '0'}}]}
        if path == '/endpoints/zdr':
            return {'data': [{'model_id': MODEL, 'tag': 'scaledown/us',
                              'pricing': {'prompt': '0', 'completion': '0'},
                              'supported_parameters': ['tools', 'tool_choice']}] if zdr else []}
        if isinstance(result, Exception):
            raise result
        arguments = result if result is not None else json.dumps({'intent': 'ubicacion', 'target': 'Biblioteca Central'})
        return {'model': MODEL, 'usage': {'cost': cost}, 'choices': [{'finish_reason': 'tool_calls',
                'message': {'tool_calls': [{'function': {'name': function, 'arguments': arguments}}]}}]}

    return OpenRouter('test', MODEL, Budget(tmp_path / 'budget.sqlite'), frozenset({QUESTION}),
                      transport=transport), requests


def test_only_synthetic_and_pinned_zero_price(tmp_path):
    provider, requests = adapter(tmp_path)
    assert provider('Mi consulta privada') is None
    assert not requests
    assert provider(QUESTION).target == 'Biblioteca Central'
    path, payload = requests[-1]
    assert path == '/chat/completions'
    assert payload['provider'] == {
        'only': ['scaledown/us'], 'allow_fallbacks': False, 'require_parameters': True,
        'data_collection': 'deny', 'zdr': True, 'max_price': {'prompt': 0, 'completion': 0, 'request': 0},
    }


@pytest.mark.parametrize('settings', [{'catalog_price': '0.001'}, {'zdr': False}])
def test_ineligible_endpoint_sends_no_question(tmp_path, settings):
    provider, requests = adapter(tmp_path, **settings)
    assert provider(QUESTION) is None
    assert [path for path, _ in requests] == ['/models', '/endpoints/zdr']


@pytest.mark.parametrize('settings', [
    {'result': TimeoutError()}, {'result': 'inválido'}, {'function': 'write_catalog'},
    {'cost': 0.01}, {'result': '{"intent":"ubicacion","target":"aula falsa"}'},
])
def test_invalid_response_falls_back(tmp_path, settings):
    provider, _ = adapter(tmp_path, **settings)
    assert provider(QUESTION) is None
    assert len(provider.metrics) == 1


@pytest.mark.parametrize('code', [401, 429])
def test_http_error_stops_requests(tmp_path, code):
    provider, _ = adapter(tmp_path, HTTPError('', code, '', {}, None))
    assert provider(QUESTION) is None
    assert provider(QUESTION) is None
    assert [item['estado'] for item in provider.metrics] == [f'HTTP {code}']


def test_presentation_cannot_rewrite_distance(tmp_path):
    provider, _ = adapter(tmp_path, '{"tono":"directo","distancia":10}', function='presentacion')
    assert provider.present(QUESTION, 'Distancia: 325,31 m.') == 'Distancia: 325,31 m.'


@pytest.mark.parametrize('body', [[], {'model': MODEL, 'usage': {'cost': 0}, 'choices': [None]},
                                  {'usage': 'inválido'}])
def test_provider_shapes_do_not_escape_fallback(tmp_path, body):
    provider, _ = adapter(tmp_path)
    original = provider.transport
    provider.transport = lambda path, payload=None: body if path == '/chat/completions' else original(path, payload)
    assert provider(QUESTION) is None
    assert provider.metrics[-1]['estado'] == 'rechazado'


def test_completion_rejects_oversized_bodies_even_with_valid_json_prefix(tmp_path, monkeypatch):
    from backend.modules.mimi import openrouter

    raw = b'{}' + b' ' * openrouter.COMPLETION_LIMIT

    class Response:
        def __enter__(self):
            return self

        def __exit__(self, *_):
            pass

        def read(self, limit):
            return raw[:limit]

    monkeypatch.setattr(openrouter.OPENER, 'open', lambda *_, **__: Response())
    provider, _ = adapter(tmp_path)
    with pytest.raises(ValueError, match='por encima del límite'):
        provider._request('/chat/completions')


def test_shared_quota_is_atomic(tmp_path):
    path = tmp_path / 'budget.sqlite'
    with ThreadPoolExecutor(max_workers=6) as pool:
        allowed = list(pool.map(lambda _: Budget(path, daily=3, minute=3).reserve(), range(12)))
    assert sum(allowed) == 3
    assert not Budget(path, daily=3, minute=3).reserve()


def test_expired_attempts_remain_in_ledger(tmp_path):
    path = tmp_path / 'budget.sqlite'
    budget = Budget(path, daily=1, minute=1)
    assert budget.reserve()
    with sqlite3.connect(path) as conn:
        conn.execute('UPDATE attempts SET at = ?', (time() - 86401,))
    assert budget.reserve()
    with sqlite3.connect(path) as conn:
        assert conn.execute('SELECT count(*) FROM attempts').fetchone()[0] == 2
