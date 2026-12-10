from datetime import datetime, timezone
from typing import Literal

from pydantic import AwareDatetime, BaseModel, Field


class Notice(BaseModel):
    titulo: str = Field(min_length=2, max_length=120)
    descripcion: str = Field(min_length=2, max_length=1500)
    categoria: Literal["evento", "mantenimiento", "comunicado", "importante"]
    fid: int | None = Field(default=None, gt=0, le=2**63 - 1)
    inicio: AwareDatetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    vence: AwareDatetime | None = None
    importancia: int = Field(default=0, ge=0, le=2)
    inicio_al_publicar: bool = False
    duracion: Literal["hour", "end", "day", "week"] | None = None


class StatusChange(BaseModel):
    estado: Literal["publicado", "retirado"]
