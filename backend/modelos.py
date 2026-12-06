from typing import Any, Literal

from pydantic import BaseModel

Position = tuple[float, float]


class Point(BaseModel):
    type: Literal["Point"]
    coordinates: Position


class LineString(BaseModel):
    type: Literal["LineString"]
    coordinates: list[Position]


class Feature(BaseModel):
    type: Literal["Feature"]
    id: str
    geometry: Point | LineString
    properties: dict[str, Any]


class FeatureCollection(BaseModel):
    type: Literal["FeatureCollection"]
    features: list[Feature]


class Tramo(BaseModel):
    paso: int
    distancia_m: float


class Ruta(BaseModel):
    origen: int
    destino: int
    estado: Literal["ok", "mismo_destino", "nodo_compartido"]
    distancia_m: float
    tramos: int
    tramos_detalle: list[Tramo]
    precision_llegada: Literal["aproximada"]
    geometria: LineString | None


class Salud(BaseModel):
    estado: Literal["ok"]
    base_de_datos: Literal["disponible"]


class Categoria(BaseModel):
    id: int
    nombre: str


class Ubicacion(BaseModel):
    fid: int
    nombre: str | None
    descripcion: str | None
    referencia: str | None
    categoria_id: int | None
    categoria: str | None
    aliases: list[str]
    edificios_ids: list[int]
    geometria: Point | None
    precision_llegada: Literal["aproximada"]
    ruta_disponible: bool


class Edificio(BaseModel):
    id: int
    nombre: str
    ubicaciones_fid: list[int]


class Ambiente(BaseModel):
    id: int
    nombre: str
    tipo: str | None
    estado: str | None
    capacidad: int | None
    piso: int
    piso_simulado: bool | None


class AmbientesEdificio(BaseModel):
    edificio: Edificio
    pisos: list[int]
    ambientes: list[Ambiente]


class ResultadoBusqueda(BaseModel):
    tipo: Literal["ubicacion", "edificio", "ambiente"]
    id: int
    nombre: str | None
    ubicaciones_fid: list[int]
    edificio_id: int | None
    edificio_nombre: str | None
    categoria: str | None
    piso: int | None
    piso_simulado: bool | None
    estado: str | None
