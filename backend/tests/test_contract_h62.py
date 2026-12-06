import asyncio
import json
from pathlib import Path
from types import SimpleNamespace

import pytest

from backend.infrastructure import postgres
from backend.main import app
from scripts.contratos_h62 import contract


def test_effective_routes_and_openapi_match_baseline():
    baseline = Path(__file__).resolve().parents[2] / 'documentacion/h62/contrato_http_base.json'
    assert contract(app) == json.loads(baseline.read_text(encoding='utf8'))


def test_pool_cleanup_after_partial_open(monkeypatch):
    events = []

    class Pool:
        def __init__(self, conninfo, **kwargs):
            self.name = conninfo

        def open(self, **kwargs):
            events.append(('open', self.name))
            if self.name == 'reader':
                raise RuntimeError('simulated pool failure')

        def close(self):
            events.append(('close', self.name))

    settings = SimpleNamespace(conninfo='reader', writer_conninfo='writer',
                               environment='development', pool_size=2)
    monkeypatch.setattr(postgres.Settings, 'load', lambda: settings)
    monkeypatch.setattr(postgres, 'ConnectionPool', Pool)

    async def start():
        async with postgres.database_lifespan(SimpleNamespace(state=SimpleNamespace())):
            pytest.fail('startup should have failed before serving requests')

    with pytest.raises(RuntimeError, match='simulated'):
        asyncio.run(start())
    assert events == [('open', 'writer'), ('open', 'reader'), ('close', 'writer'), ('close', 'reader')]
