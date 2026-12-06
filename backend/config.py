"""Compatibilidad con herramientas locales de fases anteriores."""
import sys

from backend.core import config

sys.modules[__name__] = config
