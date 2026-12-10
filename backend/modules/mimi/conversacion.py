"""Entrada compatible para el backend y los evaluadores de Mimi."""
from psycopg import Connection

from backend.modules.mimi import service
from backend.modules.mimi.contracts import Accion, Consulta, Contexto, Fuente, Respuesta
from backend.modules.mimi.nlu import interpret_local
from backend.modules.mimi.tools import PostgresCampusTools

__all__ = ['Accion', 'Consulta', 'Contexto', 'Fuente', 'Respuesta',
           'apply_interpretation', 'hybrid_response', 'interpret_local', 'respond']


def respond(conn: Connection, request: Consulta, *, interpreter: service.Interpreter | None = None) -> Respuesta:
    tools = PostgresCampusTools(conn)
    answer, eligible = service.hybrid_response(tools, request, local_interpreter=interpret_local if interpreter is None else None)
    if interpreter and eligible and (proposal := interpreter(request.mensaje)):
        return service.apply_interpretation(tools, request, request.contexto.model_copy(), proposal) or answer
    return answer


def hybrid_response(conn: Connection, request: Consulta, *, allow_local_model=False):
    return service.hybrid_response(PostgresCampusTools(conn), request,
                                   local_interpreter=interpret_local if allow_local_model else None)


def apply_interpretation(conn: Connection, request: Consulta, context: Contexto, proposal):
    return service.apply_interpretation(PostgresCampusTools(conn), request, context, proposal)
