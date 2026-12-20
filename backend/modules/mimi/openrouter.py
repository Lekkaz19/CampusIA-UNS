"""Proveedor de interpretación con rutas gratuitas y ZDR explícitos."""
from collections.abc import Callable
from decimal import Decimal, InvalidOperation
import json
import logging
from pathlib import Path
import sqlite3
from threading import BoundedSemaphore
from time import monotonic, time
from urllib.error import HTTPError, URLError
from urllib.request import Request

from backend.modules.mimi.nlu import OPENER, Interpretation, PROMPT, validated_interpretation
from backend.modules.mimi.quota import QuotaUnavailable

LOGGER = logging.getLogger(__name__)
BASE = 'https://openrouter.ai/api/v1'
CATALOG_LIMIT = 2_800_000
COMPLETION_LIMIT = 64 * 1024
CANDIDATES = {
    'scaledown/toolcall:free': ('scaledown/us', 'tools'),
    'liquid/lfm-3-1.7b:free': ('liquid', 'structured_outputs'),
    'google/gemma-4-26b-a4b-it:free': ('google-ai-studio', 'response_format'),
}
INTENT_SCHEMA = Interpretation.model_json_schema()


def free_pricing(prices):
    if not isinstance(prices, dict) or not {'prompt', 'completion'} <= prices.keys():
        return False
    try:
        return all(Decimal(str(value)) == 0 for value in prices.values())
    except (InvalidOperation, ValueError):
        return False


class EligibilityError(RuntimeError):
    pass


class Budget:
    """Reserva incluso intentos fallidos. Las ventanas móviles sobreviven reinicios."""
    def __init__(self, path: Path, daily=36, minute=12):
        if not 1 <= daily <= 40 or not 1 <= minute <= 20:
            raise ValueError('Límite de inferencia fuera de rango.')
        self.path, self.daily, self.minute = path, daily, minute

    def reserve(self):
        now = time()
        with sqlite3.connect(self.path) as conn:
            conn.execute('CREATE TABLE IF NOT EXISTS attempts (at REAL NOT NULL)')
            conn.execute('BEGIN IMMEDIATE')
            count, recent = conn.execute('SELECT count(*),count(*) FILTER (WHERE at > ?) FROM attempts WHERE at > ?',
                                         (now - 60, now - 86400)).fetchone()
            if count >= self.daily or recent >= self.minute:
                return False
            conn.execute('INSERT INTO attempts VALUES (?)', (now,))
        return True


class OpenRouter:
    def __init__(self, key: str, model: str, budget: Budget, synthetic: frozenset[str], *,
                 timeout=10, max_tokens=180, transport: Callable | None = None):
        if not key or model not in CANDIDATES:
            raise EligibilityError('Se requiere una clave y una variante gratuita autorizada.')
        if not 1 <= timeout <= 25 or not 32 <= max_tokens <= 256:
            raise ValueError('Tiempo de espera o tokens fuera de rango.')
        self._key, self.model, self.budget = key, model, budget
        self.synthetic, self.timeout, self.max_tokens = synthetic, timeout, max_tokens
        self.route, self.mode = CANDIDATES[model]
        self.transport = transport or self._request
        self.checked = None
        self.blocked = False
        self.exhausted = False
        self.slot = BoundedSemaphore(1)
        self.metrics = []

    def _request(self, path, payload=None):
        data = json.dumps(payload).encode() if payload is not None else None
        headers = {'Authorization': 'Bearer ' + self._key, 'Content-Type': 'application/json'}
        with OPENER.open(Request(BASE + path, data=data, headers=headers), timeout=self.timeout) as response:
            limit = COMPLETION_LIMIT if path == '/chat/completions' else CATALOG_LIMIT
            raw = response.read(limit + 1)
            if len(raw) > limit:
                raise ValueError('Respuesta del proveedor por encima del límite.')
            return json.loads(raw)

    def check(self):
        models = self.transport('/models')['data']
        candidate = next((m for m in models if isinstance(m, dict) and m.get('id') == self.model), None)
        approved = self.transport('/endpoints/zdr')['data']
        endpoint = next((m for m in approved if isinstance(m, dict) and m.get('model_id') == self.model and
                         m.get('tag') == self.route and self.mode in m.get('supported_parameters', []) and
                         ('tool_choice' if self.mode == 'tools' else 'max_tokens') in m.get('supported_parameters', []) and
                         free_pricing(m.get('pricing'))), None)
        if not candidate or not free_pricing(candidate.get('pricing')) or not endpoint:
            raise EligibilityError('Catálogo, modalidad, precio cero o ruta ZDR sin confirmar.')
        self.checked = monotonic()

    def _complete(self, prompt, message, name, schema):
        if self.blocked or not self.slot.acquire(blocking=False):
            return None
        started = monotonic()
        metric = {'tipo': name, 'modelo': self.model, 'estado': 'rechazado', 'ms': 0, 'tokens': None, 'coste': None}
        reserved = False
        try:
            if self.checked is None or monotonic() - self.checked > 60:
                self.check()
            if not self.budget.reserve():
                self.exhausted = True
                LOGGER.info('mimi proveedor=%s estado=presupuesto_no_disponible', self.model)
                return None
            reserved = True
            payload = {'model': self.model, 'messages': [
                {'role': 'system', 'content': prompt}, {'role': 'user', 'content': message}],
                'provider': {'only': [self.route], 'allow_fallbacks': False, 'require_parameters': True,
                             'data_collection': 'deny', 'zdr': True,
                             'max_price': {'prompt': 0, 'completion': 0, 'request': 0}},
            }
            if self.mode == 'tools':
                payload['tools'] = [{'type': 'function', 'function': {'name': name,
                                    'description': 'Devuelve la interpretación sin ejecutar acciones.',
                                    'parameters': schema}}]
                payload['tool_choice'] = {'type': 'function', 'function': {'name': name}}
            else:
                payload['max_tokens'] = self.max_tokens
                payload['response_format'] = {'type': 'json_schema', 'json_schema': {
                    'name': name, 'strict': True, 'schema': schema}} if self.mode == 'structured_outputs' else {'type': 'json_object'}
            response = self.transport('/chat/completions', payload)
            if not isinstance(response, dict):
                return None
            usage = response.get('usage') or {}
            if not isinstance(usage, dict):
                return None
            try:
                zero_cost = Decimal(str(usage.get('cost'))) == 0
            except InvalidOperation:
                zero_cost = False
            if response.get('model') != self.model or not zero_cost:
                self.blocked = True
                LOGGER.warning('mimi proveedor=%s estado=modelo_o_coste_no_verificado', self.model)
                return None
            tokens = usage.get('total_tokens')
            metric.update(proveedor=self.route, tokens=tokens if type(tokens) is int and tokens >= 0 else None, coste=0)
            choice = response['choices'][0]
            if self.mode == 'tools':
                if choice['finish_reason'] not in ('tool_calls', 'stop'):
                    return None
                calls = choice['message']['tool_calls'] or []
                if len(calls) != 1 or calls[0]['function']['name'] != name:
                    return None
                result = calls[0]['function']['arguments']
            else:
                if choice['finish_reason'] != 'stop':
                    return None
                result = choice['message']['content']
            if not isinstance(result, str) or len(result.encode('utf-8')) > COMPLETION_LIMIT:
                return None
            if not isinstance(json.loads(result), dict):
                return None
            metric['estado'] = 'respuesta'
            return result
        except HTTPError as error:
            metric['estado'] = f'HTTP {error.code}'
            LOGGER.warning('mimi proveedor=%s estado=HTTP_%s', self.model, error.code)
            self.blocked = error.code in (401, 402, 403, 404, 429)
        except EligibilityError:
            LOGGER.warning('mimi proveedor=%s estado=ruta_gratuita_zdr_no_verificada', self.model)
            self.blocked = True
        except (URLError, OSError, KeyError, IndexError, TypeError, ValueError, InvalidOperation,
                sqlite3.Error, QuotaUnavailable) as error:
            LOGGER.info('mimi proveedor=%s estado=%s', self.model, type(error).__name__)
        finally:
            if reserved:
                metric['ms'] = round((monotonic() - started) * 1000, 1)
                self.metrics.append(metric)
                if finish := getattr(self.budget, 'finish', None):
                    finish()
            self.slot.release()
        return None

    def __call__(self, message):
        if message not in self.synthetic:
            return None
        return self.interpret_reviewed(message)

    def interpret_reviewed(self, message):
        try:
            result = self._complete(PROMPT, message, 'interpretacion', INTENT_SCHEMA)
            return validated_interpretation(message, result) if result else None
        except ValueError:
            return None

    def present(self, question, factual):
        """El modelo selecciona una apertura fija. Los hechos quedan intactos."""
        if question not in self.synthetic or len(factual) > 700:
            return factual
        choices = {'directo': '', 'orientacion': 'Te oriento. ', 'consulta': 'Esto figura en el catálogo. '}
        schema = {'type': 'object', 'properties': {'tono': {'enum': list(choices)}},
                  'required': ['tono'], 'additionalProperties': False}
        result = self._complete('Selecciona una apertura de la lista. No reformules los hechos ni agregues datos.',
                                factual, 'presentacion', schema)
        if not result:
            return factual
        data = json.loads(result)
        value = data.get('tono')
        return choices[value] + factual if set(data) == {'tono'} and isinstance(value, str) and value in choices else factual
