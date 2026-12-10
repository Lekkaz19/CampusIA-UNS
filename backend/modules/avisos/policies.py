"""Permisos de edición y condiciones SQL de visibilidad de avisos."""
from datetime import datetime
from uuid import UUID

from backend.core.application_errors import ApplicationError, Failure
from backend.modules.auth.policies import allows

PUBLIC_STATE = "estado='publicado' AND (NOT prueba OR %s)"
STARTED = "inicio<=now()"
NOT_EXPIRED = "(vence IS NULL OR vence>now())"
ACTIVE = f"{STARTED} AND {NOT_EXPIRED}"


def require_owner(current: dict, author: UUID) -> None:
    if not allows(current, "administrador") and author != current["id"]:
        raise ApplicationError(Failure.FORBIDDEN, "Solo puedes gestionar tus propios avisos.")


def validate_publication(start: datetime, end: datetime | None, now: datetime) -> None:
    if end and (end <= start or end <= now):
        raise ApplicationError(Failure.INVALID, "Actualiza el vencimiento antes de publicar.")
