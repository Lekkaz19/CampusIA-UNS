from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Header, HTTPException, Path, Query, Request
from psycopg import Connection
from pydantic import BaseModel, ConfigDict, Field

from backend.modules.catalogo import catalogo
from backend.modules.navegacion import geografia
from backend.infrastructure.postgres import connection
from backend.modules.mimi.conversacion import Consulta, Respuesta
from backend.modules.mimi.hosted import answer as assistant_answer
from backend.core.contracts import (
    AmbientesEdificio, Categoria, Edificio, FeatureCollection,
    ResultadoBusqueda, Ruta, Salud, Ubicacion,
)

router = APIRouter(prefix="/api/v1")
DB = Annotated[Connection, Depends(connection)]
MAX_ID = 2**63 - 1
Id = Annotated[int, Path(gt=0, le=MAX_ID)]
RouteId = Annotated[int, Query(gt=0, le=MAX_ID)]


@router.get("/health", tags=["Estado"], response_model=Salud)
def health(conn: DB):
    conn.execute("SELECT 1").fetchone()
    return {"estado": "ok", "base_de_datos": "disponible"}


@router.get("/ubicaciones", tags=["Catálogo"], response_model=list[Ubicacion])
def locations(conn: DB):
    return catalogo.locations(conn)


@router.get("/ubicaciones/{fid}", tags=["Catálogo"], response_model=Ubicacion)
def location(fid: Id, conn: DB):
    result = catalogo.location(conn, fid)
    if result is None:
        raise HTTPException(404, "Ubicación inexistente")
    return result


@router.get("/categorias", tags=["Catálogo"], response_model=list[Categoria])
def categories(conn: DB):
    return catalogo.categories(conn)


@router.get("/edificios", tags=["Catálogo"], response_model=list[Edificio])
def buildings(conn: DB):
    return catalogo.buildings(conn)


@router.get("/edificios/{id}/ambientes", tags=["Catálogo"], response_model=AmbientesEdificio)
def rooms(id: Id, conn: DB):
    result = catalogo.building(conn, id)
    if result is None:
        raise HTTPException(404, "Edificio inexistente")
    return {"edificio": result, "pisos": catalogo.floors(conn, id), "ambientes": catalogo.rooms(conn, id)}


@router.get("/buscar", tags=["Catálogo"], response_model=list[ResultadoBusqueda])
def search(
    conn: DB,
    q: Annotated[str, Query(max_length=120)] = '',
    limite: Annotated[int, Query(ge=1, le=100)] = 30,
    tipo: Literal['ubicacion', 'edificio', 'ambiente'] | None = None,
    grupo: Literal['aulas', 'pabellones', 'laboratorios', 'bibliotecas', 'servicios', 'deportes', 'oficinas', 'accesos'] | None = None,
):
    query = q.strip()
    if (not query and not grupo) or "\x00" in query:
        raise HTTPException(422, "La consulta debe contener texto válido")
    return catalogo.search(conn, query, limite, tipo, grupo)


@router.post("/asistente", tags=["Asistente"], response_model=Respuesta)
def assistant(data: Consulta, request: Request, authorization: Annotated[str | None, Header()] = None):
    return assistant_answer(request.app, data, authorization)


class ReviewText(BaseModel):
    model_config = ConfigDict(extra='forbid')
    mensaje: str = Field(min_length=8, max_length=180)


class ConfirmReview(BaseModel):
    model_config = ConfigDict(extra='forbid')
    revision: str = Field(pattern=r'^[a-zA-Z0-9_-]{32}$')


def private_review(request, authorization):
    mimi = getattr(request.app.state, 'mimi', None)
    if mimi is None or mimi.reviews is None:
        raise HTTPException(404, 'Revisión privada deshabilitada.')
    account = mimi.authorized(request.app, authorization)
    if not account:
        raise HTTPException(403, 'Revisión reservada a administradores autorizados.')
    return mimi, account


@router.post('/asistente/revision', include_in_schema=False)
def preview_assistant(data: ReviewText, request: Request, authorization: Annotated[str | None, Header()] = None):
    mimi, account = private_review(request, authorization)
    return mimi.preview(account, data.mensaje)


@router.post('/asistente/revision/confirmar', include_in_schema=False)
def confirm_assistant(data: ConfirmReview, request: Request, authorization: Annotated[str | None, Header()] = None):
    mimi, account = private_review(request, authorization)
    return mimi.confirm(request.app, account, data.revision)


@router.get("/mapa", tags=["Geografía"], response_model=FeatureCollection)
def campus_map(conn: DB, caminos: bool = True):
    return geografia.campus_map(conn, include_paths=caminos)


@router.get("/rutas", tags=["Geografía"], response_model=Ruta)
def route(origen: RouteId, destino: RouteId, conn: DB):
    nodes = geografia.route_nodes(conn, origen, destino)
    for fid in (origen, destino):
        if fid not in nodes:
            raise HTTPException(404, f"Ubicación FID {fid} inexistente")
        if nodes[fid] is None:
            raise HTTPException(404, f"Ubicación FID {fid} sin asociación a la red")

    metadata = {"origen": origen, "destino": destino, "precision_llegada": "aproximada"}
    if nodes[origen] == nodes[destino]:
        state = "mismo_destino" if origen == destino else "nodo_compartido"
        return {**metadata, "estado": state, "distancia_m": 0, "tramos": 0, "tramos_detalle": [], "geometria": None}

    result = geografia.route(conn, origen, destino)
    if not result["tramos"] or result["distancia_m"] is None:
        raise HTTPException(404, "No existe una ruta entre las ubicaciones")
    return {**metadata, "estado": "ok", **result}
