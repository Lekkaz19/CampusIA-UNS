"""Validación privada. Solo los textos canónicos pueden salir del backend."""
from collections import deque
from contextvars import ContextVar
import logging
from time import perf_counter
from uuid import UUID

from fastapi import HTTPException
from psycopg import Error
from psycopg_pool import PoolTimeout

from .auth import digest, session
from .conversacion import apply_interpretation, hybrid_response, respond
from .lenguaje import normalize
from .mimi_openrouter import OpenRouter
from .mimi_quota import PostgresBudget

LOGGER = logging.getLogger(__name__)
MODEL = 'scaledown/toolcall:free'
SYNTHETIC = {
    normalize(text): text for text in (
        'Oye Mimi, ¿sabes dónde queda el salón de redes?',
        'Onta la biblio.',
        'Cuánto demoro caminando de Sistemas a la puerta uno.',
        'Quiero ir al comedor pasando por el Pool.',
        'Cuántos pisos tiene Sistemas.',
        'Y qué aulas hay en el tercero.',
        'Nos estamos viendo.',
        '¿En qué zona queda el comedor de la UNS?',
        'Desde Puerta 1 a EPISI, ¿qué distancia se camina?',
        '¿Me indicas por dónde queda la escuela de Sistemas?',
    )
}


class HostedMimi:
    def __init__(self, app, env):
        self.admins = frozenset(UUID(value.strip()) for value in env.get('UNS_MIMI_ADMIN_IDS', '').split(',') if value.strip())
        if not self.admins or env.get('UNS_MIMI_MODE') != 'A' or env.get('UNS_MIMI_MODEL') != MODEL:
            raise ValueError('Configuración de validación privada incompleta.')
        self.account = ContextVar('mimi_account', default=None)
        quota = PostgresBudget(lambda: self.writer(app), account=self.account.get,
                               daily=int(env.get('UNS_MIMI_DAILY_LIMIT', '36')),
                               concurrent=int(env.get('UNS_MIMI_CONCURRENCY', '1')))
        timeout = int(env.get('UNS_MIMI_TIMEOUT', '8'))
        if not 1 <= timeout <= 8 or quota.concurrent != 1:
            raise ValueError('Usa una sola inferencia y un timeout de hasta ocho segundos.')
        self.provider = OpenRouter(env.get('OPENROUTER_API_KEY', ''), MODEL, quota,
                                   frozenset(SYNTHETIC.values()), timeout=timeout)
        self.provider.metrics = deque(maxlen=64)

    @staticmethod
    def writer(app):
        return app.state.writer.connection(timeout=1)

    def authorized(self, app, authorization):
        if not authorization or app.state.writer is None:
            return None
        try:
            with self.writer(app) as conn:
                current = session(conn, authorization)
            if current['rol'] == 'administrador' and current['id'] in self.admins:
                return digest('mimi-quota:' + str(current['id']))
        except (HTTPException, Error, PoolTimeout):
            return None
        return None

    def answer(self, app, query, authorization):
        canonical = SYNTHETIC.get(normalize(query.mensaje))
        with app.state.pool.connection() as conn:
            baseline, eligible = hybrid_response(conn, query)
        if not eligible or not canonical or not (account := self.authorized(app, authorization)):
            return baseline

        token = self.account.set(account)
        started = perf_counter()
        try:
            proposal = self.provider(canonical)
        finally:
            self.account.reset(token)
        if proposal:
            try:
                with app.state.pool.connection() as conn:
                    grounded = apply_interpretation(conn, query, query.contexto.model_copy(), proposal)
                if grounded:
                    LOGGER.info('mimi modo=A ms=%.1f', (perf_counter() - started) * 1000)
                    return grounded
            except (Error, PoolTimeout):
                pass
        LOGGER.info('mimi respaldo=hibrido ms=%.1f', (perf_counter() - started) * 1000)
        return baseline


def configure(app, env):
    if env.get('UNS_MIMI_OPENROUTER') != '1':
        return
    try:
        app.state.mimi = HostedMimi(app, env)
    except (ValueError, RuntimeError):
        LOGGER.warning('Configuración privada de Mimi inválida. Se conserva el híbrido.')


def answer(app, query, authorization):
    mimi = getattr(app.state, 'mimi', None)
    if mimi:
        return mimi.answer(app, query, authorization)
    with app.state.pool.connection() as conn:
        return respond(conn, query)
