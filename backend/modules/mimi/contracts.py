"""Contratos del diálogo y capacidades que puede invocar Mimi."""
from __future__ import annotations

from typing import Annotated, Literal, Protocol, TYPE_CHECKING

from pydantic import BaseModel, Field

from backend.modules.navegacion.gps import CoordinateRouteRequest, Measurement
from backend.modules.proximidad.service import NearbyNotices

if TYPE_CHECKING:
    from backend.modules.mimi.recuperacion import Fragment


Fid = Annotated[int, Field(gt=0, le=2**63 - 1)]


class RutaRecordada(BaseModel):
    origen: Fid | None = None
    destino: Fid
    distancia_m: Annotated[float, Field(ge=0)]
    minutos: Annotated[int, Field(ge=0)]
    desde_gps: bool = False


class Contexto(BaseModel):
    ultima_ruta: RutaRecordada | None = None
    origen: Fid | None = None
    destino: Fid | None = None
    edificio: Fid | None = None
    referencia: Fid | None = None
    cercano: Fid | None = None
    origen_cercano: Fid | None = None
    categoria: Fid | None = None
    radio: Literal[50, 100, 200, 300] | None = None
    herramienta: Literal['catalogo','inventario','ruta','proximidad','avisos','conocimiento'] | None = None
    consulta_pendiente: Annotated[str, Field(max_length=200)] | None = None
    parada: Fid | None = None
    pendiente: Literal["origen_ruta", "destino_ruta", "origen_cercania", "edificio_inventario", "origen_itinerario"] | None = None


class Consulta(BaseModel):
    mensaje: Annotated[str, Field(min_length=1, max_length=500)]
    contexto: Contexto = Field(default_factory=Contexto)
    gps: Measurement | None = None
    origen_preferido: Fid | None = None
    gps_fuera: bool = False


class Accion(BaseModel):
    tipo: Literal["ficha", "ruta", "elegir", "avisos", "cercanos", "aviso"]
    etiqueta: str
    ficha: str | None = None
    origen: Fid | None = None
    destino: Fid | None = None
    mensaje: str | None = None
    origen_gps: bool = False
    aviso: str | None = None


class Fuente(BaseModel):
    ficha: str
    titulo: str
    tipo: Literal['ubicacion', 'edificio', 'ambiente']
    revision: str


class Respuesta(BaseModel):
    texto: str
    contexto: Contexto
    acciones: list[Accion] = Field(default_factory=list)
    distancia_m: float | None = None
    intencion: str = 'buscar'
    fuentes: list[Fuente] = Field(default_factory=list)


class CampusTools(Protocol):
    def locations(self) -> list[dict]: ...
    def location(self, fid: int) -> dict | None: ...
    def ranked_search(self, term: str, kind: str | None) -> list[tuple[int, dict]]: ...
    def building(self, fid: int) -> dict | None: ...
    def rooms(self, fid: int) -> list[dict]: ...
    def floors(self, fid: int) -> list[dict]: ...
    def retrieve(self, term: str, *, ficha: str | None = None) -> list[Fragment]: ...
    def choose_public_fragment(self, terms: list[str], fragments: list[Fragment]) -> Fragment | None: ...
    def route_nodes(self, origin: int, destination: int) -> dict: ...
    def route(self, origin: int, destination: int) -> dict: ...
    def coordinate_route(self, request: CoordinateRouteRequest) -> dict: ...
    def nearby(self, request: NearbyNotices, *, notices: bool) -> dict: ...
    def route_stops(self, geometry: dict, origin: int, destination: int) -> list[dict]: ...
    def current_notices(self) -> list[dict]: ...
