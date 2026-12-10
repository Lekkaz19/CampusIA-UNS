from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from backend.modules.auth.policies import Role


class AccountChange(BaseModel):
    rol: Role
    activo: bool


class HistoryRecord(BaseModel):
    tipo: Literal['consulta', 'vista_previa'] = 'consulta'
    origen: int = Field(gt=0, le=2**63 - 1)
    destino: int = Field(gt=0, le=2**63 - 1)


class CatalogChange(BaseModel):
    descripcion: str | None = Field(default=None, max_length=1000)
    referencia: str | None = Field(default=None, max_length=500)


class Preferences(BaseModel):
    mapa_satelital: bool = False


class NavigationStart(BaseModel):
    model_config = ConfigDict(extra='forbid')
    destino: int = Field(gt=0, le=2**63-1)


class NavigationEnd(BaseModel):
    model_config = ConfigDict(extra='forbid')
    estado: Literal['llegada_aproximada','finalizada','cancelada']
    segundos_activos: int = Field(ge=0, le=43200)
    distancia_aprox_m: int | None = Field(default=None, ge=0, le=60000, multiple_of=10)
    recalculos: int = Field(default=0, ge=0, le=3600)


class GPSHistoryRecord(BaseModel):
    destino: int = Field(gt=0, le=2**63-1)
    distancia_m: int = Field(ge=0, le=20000, multiple_of=10)
