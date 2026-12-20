"""Interpretación externa de preguntas canónicas y revisión privada."""
from collections import deque
from contextvars import ContextVar
import logging
from time import perf_counter
from uuid import UUID

from fastapi import HTTPException, Response
from psycopg import Error
from psycopg_pool import PoolTimeout

from backend.core.application_errors import ApplicationError
from backend.modules.auth.credentials import digest
from backend.modules.auth.policies import allows
from backend.modules.auth.service import resolve_session as session
from backend.modules.mimi.conversacion import Consulta, apply_interpretation, hybrid_response, respond
from backend.modules.catalogo.lenguaje import normalize
from backend.modules.catalogo.catalogo import locations
from backend.modules.mimi.openrouter import OpenRouter
from backend.modules.mimi.quota import PostgresBudget
from backend.modules.mimi.review import Reviews, public_question, reviewable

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
        self.audience = env.get('UNS_MIMI_AUDIENCE', 'admins')
        if (self.audience not in ('admins', 'registered') or
                (self.audience == 'admins' and not self.admins) or
                env.get('UNS_MIMI_MODE') != 'A' or env.get('UNS_MIMI_MODEL') != MODEL):
            raise ValueError('Configuración de validación privada incompleta.')
        self.account = ContextVar('mimi_account', default=None)
        self.reviews = Reviews() if env.get('UNS_MIMI_REVIEW') == '1' else None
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

    def authorized(self, app, authorization, *, private_review=False):
        if not authorization or app.state.writer is None:
            return None
        try:
            with self.writer(app) as conn:
                current = session(conn, authorization)
            if not private_review and self.audience == 'registered' and allows(current, 'miembro', 'empleado', 'administrador'):
                return digest('mimi-quota:' + str(current['id']))
            if allows(current, 'administrador') and current['id'] in self.admins:
                return digest('mimi-quota:' + str(current['id']))
        except (ApplicationError, HTTPException, Error, PoolTimeout):
            return None
        return None

    def answer(self, app, query, authorization, response: Response | None = None):
        canonical = SYNTHETIC.get(normalize(query.mensaje))
        with app.state.pool.connection() as conn:
            baseline, eligible = hybrid_response(conn, query)
        natural = not canonical and self.audience == 'registered'
        if not eligible or not (canonical or natural) or not (account := self.authorized(app, authorization)):
            return baseline
        if natural:
            canonical = reviewable(query.mensaje, natural=True)
            if not canonical and public_question(query.mensaje):
                try:
                    with app.state.pool.connection() as conn:
                        names = [name for row in locations(conn) for name in (row['nombre'], *row['aliases'])]
                    canonical = reviewable(query.mensaje, natural=True, public_names=names)
                except (Error, PoolTimeout):
                    return baseline
            if not canonical:
                return baseline

        external = self.interpret(app, query, canonical, account, reviewed=natural)
        if external and response is not None:
            response.headers['X-CampusIA-Mimi'] = 'openrouter'
        return external or baseline

    def interpret(self, app, query, canonical, account, *, reviewed=False):
        token = self.account.set(account)
        started = perf_counter()
        try:
            proposal = (self.provider.interpret_reviewed(canonical) if reviewed else self.provider(canonical))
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
        return None

    def preview(self, account, message):
        text = reviewable(message)
        if not text:
            raise HTTPException(422, 'No se puede revisar este texto como pregunta sintética del campus.')
        key = self.reviews.preview(account, text)
        if not key:
            raise HTTPException(429, 'Espera antes de solicitar otra revisión.')
        return {'revision': key, 'texto': text, 'vence_en_s': 120}

    def confirm(self, app, account, revision):
        message = self.reviews.consume(account, revision)
        if not message:
            raise HTTPException(404, 'La revisión no está disponible o venció.')
        query = Consulta(mensaje=message)
        with app.state.pool.connection() as conn:
            baseline, _ = hybrid_response(conn, query)
        result = self.interpret(app, query, message, account, reviewed=True)
        return {
            'modo': 'A' if result else 'hibrido',
            'estado': 'propuesta_aplicada' if result else 'validacion_externa_sin_resultado_verificable',
            'respuesta': result or baseline,
            'comparacion_hibrida': baseline if result else None,
        }


def configure(app, env):
    if env.get('UNS_MIMI_OPENROUTER') != '1':
        return
    try:
        app.state.mimi = HostedMimi(app, env)
    except (ValueError, RuntimeError):
        LOGGER.warning('Configuración privada de Mimi inválida. Se conserva el híbrido.')


def answer(app, query, authorization, response: Response | None = None):
    if response is not None:
        response.headers['X-CampusIA-Mimi'] = 'hibrido'
        response.headers['Cache-Control'] = 'no-store'
    mimi = getattr(app.state, 'mimi', None)
    if mimi:
        return mimi.answer(app, query, authorization, response)
    with app.state.pool.connection() as conn:
        return respond(conn, query)
