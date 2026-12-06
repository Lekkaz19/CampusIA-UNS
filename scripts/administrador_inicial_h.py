"""Conserva la entrada histórica de esta herramienta."""
from importlib import import_module
from pathlib import Path
from runpy import run_module
import sys

if __name__ == '__main__':
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    run_module('scripts.administracion.administrador_inicial_h', run_name='__main__', alter_sys=True)
else:
    sys.modules[__name__] = import_module('scripts.administracion.administrador_inicial_h')
