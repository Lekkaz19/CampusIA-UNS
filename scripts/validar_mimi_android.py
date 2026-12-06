"""Servicio de prueba independiente. Solo recibe números de casos sintéticos."""
import argparse
from ipaddress import IPv4Address, IPv4Network
import os
from time import perf_counter
from typing import Annotated

from fastapi import FastAPI, Request
from fastapi.responses import Response
from pydantic import BaseModel, ConfigDict, Field
from psycopg import connect
from psycopg.rows import dict_row
import uvicorn

from backend.core.config import Settings
from backend.modules.mimi.conversacion import Consulta, apply_interpretation, hybrid_response
from backend.modules.mimi.openrouter import Budget, OpenRouter
from backend.modules.mimi.quota import evaluation_budget
from backend.modules.mimi.recuperacion import retrieval_timings
from scripts.evaluar_mimi_h5 import QUOTA

CASES = (
    '¿Por qué sector puedo encontrar la Escuela de Sistemas e Informática?',
    '¿En qué zona queda el comedor de la UNS?',
    '¿Cuántas plantas figuran en el edificio Pool de Aulas?',
    'Desde Puerta 1 a EPISI, ¿qué distancia se camina?',
    '¿Puedes mostrarme el aula ficticia ZX-810?',
)
TAILNET = IPv4Network('100.64.0.0/10')


class CaseRequest(BaseModel):
    model_config = ConfigDict(extra='forbid')
    caso: Annotated[int, Field(strict=True, ge=1, le=len(CASES))]


def create_app(conninfo, provider, phone_ip):
    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)

    @app.middleware('http')
    async def restrict(request: Request, call_next):
        if request.client is None or request.client.host != phone_ip:
            return Response(status_code=403)
        return await call_next(request)

    @app.get('/health')
    async def health():
        return {'estado': 'ok'}

    @app.post('/caso')
    @app.post('/caso/hibrido')
    def run(test: CaseRequest, request: Request):
        started = perf_counter()
        query = Consulta(mensaje=CASES[test.caso - 1])
        timings = []
        token = retrieval_timings.set(timings)
        try:
            with connect(conninfo, row_factory=dict_row) as conn:
                answer, eligible = hybrid_response(conn, query)
            hybrid_ms = (perf_counter() - started) * 1000
            interpretation_ms = application_ms = 0.0
            applied = False
            if eligible and request.url.path == '/caso':
                step = perf_counter()
                proposal = provider(query.mensaje)
                interpretation_ms = (perf_counter() - step) * 1000
                if proposal:
                    step = perf_counter()
                    with connect(conninfo, row_factory=dict_row) as conn:
                        grounded = apply_interpretation(conn, query, query.contexto.model_copy(), proposal)
                    application_ms = (perf_counter() - step) * 1000
                    if grounded:
                        answer, applied = grounded, True
        finally:
            retrieval_timings.reset(token)
        return {
            **answer.model_dump(),
            'prueba': {
                'caso': test.caso, 'modo': 'A' if applied else 'hibrido',
                'hibrido_ms': round(hybrid_ms, 1),
                'interpretacion_externa_ms': round(interpretation_ms, 1),
                'recuperacion_ms': round(sum(timings), 1),
                'validacion_y_herramientas_ms': round(application_ms, 1),
                'servidor_ms': round((perf_counter() - started) * 1000, 1),
            },
        }

    return app


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--bind', required=True, type=IPv4Address)
    parser.add_argument('--phone', required=True, type=IPv4Address)
    args = parser.parse_args()
    if args.bind not in TAILNET or args.phone not in TAILNET or args.bind == args.phone:
        parser.error('Indica dos direcciones IPv4 distintas de Tailscale.')
    settings = Settings.load()
    if settings.environment != 'development' or os.getenv('RENDER') or os.getenv('RENDER_SERVICE_ID'):
        parser.error('El servicio de prueba requiere un entorno local de desarrollo.')
    key = os.getenv('OPENROUTER_API_KEY')
    if not key:
        parser.error('Carga la clave cifrada en el entorno temporal del proceso.')
    QUOTA.parent.mkdir(parents=True, exist_ok=True)
    provider = OpenRouter(key, 'scaledown/toolcall:free', evaluation_budget(Budget(QUOTA)), frozenset(CASES), timeout=8)
    uvicorn.run(create_app(settings.conninfo, provider, str(args.phone)), host=str(args.bind), port=8091,
                proxy_headers=False, access_log=False)


if __name__ == '__main__':
    main()
