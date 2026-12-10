"""Fallos de aplicación independientes del transporte."""
from enum import Enum, auto


class Failure(Enum):
    UNAUTHENTICATED = auto()
    FORBIDDEN = auto()
    NOT_FOUND = auto()
    CONFLICT = auto()
    INVALID = auto()
    RATE_LIMITED = auto()
    BUSY = auto()


class ApplicationError(Exception):
    def __init__(self, reason: Failure, detail: str, *, retry_after: str | None = None):
        super().__init__(detail)
        self.reason = reason
        self.retry_after = retry_after
