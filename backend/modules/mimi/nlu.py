"""Interpretación local opcional. El modelo solo propone texto presente en la consulta."""
import json
import os
import re
from threading import BoundedSemaphore
from urllib.error import URLError
from urllib.request import ProxyHandler, Request, build_opener

from pydantic import BaseModel, ConfigDict, Field, ValidationError
from typing import Literal

from backend.modules.catalogo.lenguaje import normalize
from backend.modules.mimi.modelo_local import NoRedirect


class Interpretation(BaseModel):
    model_config = ConfigDict(extra='forbid')
    intent: Literal['saludo', 'agradecimiento', 'despedida', 'ayuda', 'ubicacion',
                    'ambiente', 'inventario', 'pisos', 'descripcion', 'ruta', 'tiempo',
                    'cercania', 'servicios', 'incierto']
    target: str = Field(default='', max_length=80)
    origin: str = Field(default='', max_length=80)
    via: str = Field(default='', max_length=80)
    floor: int | None = Field(default=None, ge=1, le=20)


SLOT = BoundedSemaphore(1)
OPENER = build_opener(ProxyHandler({}), NoRedirect())
PROMPT = (
    'Extrae la intención del usuario en español y devuelve JSON. '
    'target: nombre literal del lugar o ambiente; origin: origen; via: parada; floor: piso. '
    'Para «en qué zona queda», usa ubicacion y conserva solo el nombre del lugar. '
    'Separa los saludos y vocativos como Mimi, bot y asistente del nombre de un lugar. '
    'Si el usuario saluda y luego pregunta por un lugar, prioriza la pregunta. '
    'Si dice «ahí», «allí» o «allá» sin nombrar un lugar, no adivines el referente. '
    'No incluyas artículos iniciales ni «de la UNS» como parte del nombre común. '
    'Omite campos ausentes. Nunca inventes un nombre. Conserva alias y errores tal como aparecen. '
    'Una petición de dibujar, indicar o preparar un trayecto es ruta. Si pide duración, usa tiempo. '
    'Usa servicios para un inventario general de servicios y ubicacion para un servicio concreto. '
    'Ante una referencia contextual, devuelve solo los lugares expresados y deja los demás campos ausentes. '
    'No respondas la pregunta ni calcules distancias. '
    '«oriéntame para caminar al vivero saliendo del gimnasio» → '
    '{"intent":"ruta","origin":"gimnasio","target":"vivero"}; '
    '«de portería a talleres, ¿cuánto me toma a pie?» → '
    '{"intent":"tiempo","origin":"portería","target":"talleres"}; '
    '«y luego al auditorio» → {"intent":"ruta","target":"auditorio"}; '
    'Ejemplos: «buen día gente» → {"intent":"saludo"}; '
    '«me dices en qué zona queda el estadio» → {"intent":"ubicacion","target":"estadio"}; '
    '«voy de rectorado a portería por el jardín» → '
    '{"intent":"ruta","target":"portería","origin":"rectorado","via":"jardín"}; '
    '«qué aulas hay en medicina» → {"intent":"inventario","target":"medicina"}.'
)


def validated_interpretation(message, content):
    result = Interpretation.model_validate_json(content)
    text = normalize(message)
    if any(not re.search(r'(?<!\w)' + re.escape(normalize(value)) + r'(?!\w)', text)
           for value in (result.target, result.origin, result.via) if value):
        return None
    return result


def interpret_local(message: str, *, enabled: bool = False) -> Interpretation | None:
    if not enabled and os.getenv('UNS_MIMI_LOCAL_NLU') != '1':
        return None
    if not SLOT.acquire(blocking=False):
        return None
    try:
        payload = {
            'messages': [{'role': 'system', 'content': PROMPT}, {'role': 'user', 'content': message}],
            'temperature': 0, 'max_tokens': 100,
            'response_format': {'type': 'json_schema', 'json_schema': {
                'name': 'interpretacion', 'strict': True, 'schema': Interpretation.model_json_schema()}},
        }
        request = Request('http://127.0.0.1:18142/v1/chat/completions',
                          data=json.dumps(payload).encode(), headers={'Content-Type': 'application/json'})
        with OPENER.open(request, timeout=6) as response:
            choice = json.loads(response.read(32000))['choices'][0]
        if choice['finish_reason'] != 'stop':
            return None
        return validated_interpretation(message, choice['message']['content'])
    except (URLError, OSError, ValueError, KeyError, IndexError, TypeError, ValidationError):
        return None
    finally:
        SLOT.release()

