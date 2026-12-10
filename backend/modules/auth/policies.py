from typing import Literal

from backend.core.application_errors import ApplicationError, Failure


Role = Literal["miembro", "empleado", "administrador"]


def allows(current: dict, *roles: Role) -> bool:
    return current["rol"] in roles


def require(current: dict, *roles: Role) -> None:
    if not allows(current, *roles):
        raise ApplicationError(Failure.FORBIDDEN, "Tu cuenta no tiene permiso para esta acción.")
