"""Compatibilidad con herramientas locales de fases anteriores."""
import sys

from backend.modules.auth import router

sys.modules[__name__] = router
