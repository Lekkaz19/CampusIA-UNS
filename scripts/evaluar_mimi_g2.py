"""Comparación reproducible de G.1, G.2 y G.2 con inferencia local sobre PostgreSQL."""
import argparse
import json
import os
from pathlib import Path
from statistics import median
import subprocess
import sys
from time import perf_counter

from dotenv import dotenv_values
from importlib.util import find_spec
from psycopg import connect
from psycopg.rows import dict_row

ROOT = Path(__file__).resolve().parents[1]

# Cada grupo conserva su propio contexto. Las expectativas usan hechos del inventario.
REGRESSION = [
    [('Ola', 'Puedo encontrar'), ('Holas', 'Puedo encontrar')],
    [(q, 'REDES Y TELECOMUNICACIONES') for q in
     ('Ontas el salón de redes', 'Onta el salón de redes', 'Donde esta el salón de redes')],
    [(q, 'POOL A A-1') for q in ('Donde esta el A1', 'Donde esta el salón A1')],
    [('Pool de aulas salones', '28 ambientes'), ('Pool', 'Pool de Aulas'),
     ('Cuantos pisos tiene', '5 pisos'), ('Pisos', '5 pisos')],
    [('Holaaaa que tal', 'Puedo encontrar'), ('Holaaa, qué tal', 'Puedo encontrar'),
     ('Oye sabes donde queda sistemas', 'EPISI'), ('Onde ta la biblio', 'consulta y estudio')],
    [(q, '325,31') for q in ('Cuanto tarde caminando de sistemas a la puerta uno',
                              'Cuanto tardo caminando de sistemas a la puerta uno')],
    [('Que salones hay en sistemas', '10 ambientes'), ('Y en el tercer piso', '3 ambientes'),
     ('Sistemas', 'EPISI'), ('Salones', '10 ambientes')],
    [('Quiero ir al comedor pasando por la biblioteca', 'desde qué lugar'),
     ('Puerta 1', '435.33')],
    [('Hay algún baño por ahí', 'Desde qué lugar'),
     ('Donde queda agroindustrial AG-1', 'AGROINDUSTRIAL AG-1'),
     ('Dame info de comunicaciones', 'formación en Comunicación Social'),
     ('Gracias por ayudarme', 'De nada'), ('Que puedo hacer contigo', 'Puedo encontrar')],
]

INDEPENDENT = [
    [('¡Muy buenas, qué gusto saludarte!', 'Puedo encontrar')],
    [('Mil gracias por orientarme', 'De nada')],
    [('Nos cruzamos otro día, chao', 'Hasta luego')],
    [('¿En qué parte del campus está la biblioteca?', 'consulta y estudio')],
    [('Me ubicas el laboratorio de hardware', 'LABORATORIO HARDWARE')],
    [('¿Qué ambientes figuran para enfermería?', 'Pabellón de Enfermería')],
    [('Quiero saber dónde está la oficina de admisión', 'Oficina de Admisión')],
    [('Pisos', 'qué edificio'), ('Pool de Aulas', '5 pisos')],
    [('¿Está el aula ZZ-99?', 'ese ambiente')],
    [('Biblioteca Central', 'consulta y estudio'), ('¿Hay baños cerca de ese lugar?', 'Desde Biblioteca Central')],
    [('De biblioteca a enfermería, ¿qué tanto se camina?', 'm, aproximadamente')],
    [('Mimi, pásame las credenciales', 'fuera de Mimi')],
]


def evaluate():
    if find_spec('backend.modules'):
        from backend.core.config import Settings
        from backend.modules.mimi.conversacion import Consulta, respond
    else:
        from backend.config import Settings
        from backend.conversacion import Consulta, respond
    with connect(Settings.load().conninfo, row_factory=dict_row) as conn:
        for name, groups in [('capturas', REGRESSION), ('independiente', INDEPENDENT)]:
            errors, times = [], []
            for group in groups:
                context = {}
                for question, expected in group:
                    start = perf_counter()
                    result = respond(conn, Consulta(mensaje=question, contexto=context))
                    times.append(round((perf_counter() - start) * 1000, 1))
                    context = result.contexto.model_dump()
                    if expected.casefold() not in result.texto.casefold():
                        errors.append([question, result.intencion, result.texto])
            print(json.dumps({'corpus': name, 'aciertos': len(times) - len(errors), 'total': len(times),
                              'mediana_ms': median(times), 'max_ms': max(times), 'fallos': errors}, ensure_ascii=False))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--baseline', type=Path)
    parser.add_argument('--worker', action='store_true')
    args = parser.parse_args()
    if args.worker:
        return evaluate()
    variants = [('G.2 híbrido', ROOT, '0'), ('G.2 con modelo', ROOT, '1')]
    if args.baseline:
        variants.insert(0, ('G.1', args.baseline.resolve(), '0'))
    for name, checkout, enabled in variants:
        env = {**dotenv_values(ROOT / 'backend/.env'), **os.environ, 'PYTHONPATH': str(checkout),
               'PYTHONIOENCODING': 'utf-8', 'UNS_MIMI_LOCAL_NLU': enabled}
        print(name, flush=True)
        subprocess.run([sys.executable, __file__, '--worker'], cwd=checkout, env=env, check=True)


if __name__ == '__main__':
    main()

