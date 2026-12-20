"""Revisión privada por turno. El texto revisado se conserva brevemente en memoria."""
from secrets import token_urlsafe
from threading import Lock
from time import monotonic
import re

from backend.modules.catalogo.lenguaje import normalize
from backend.modules.mimi.dialogo import sensitive_request

PUBLIC_PLACES = (
    'biblioteca central', 'biblioteca', 'biblio', 'episi', 'sistemas', 'informatica',
    'comedor universitario', 'comedor', 'pool de aulas', 'pool',
    'laboratorio de redes', 'salon de redes', 'laboratorio', 'plaza central',
    'puerta 1', 'puerta 2', 'puerta uno', 'puerta dos', 'primera puerta', 'segunda puerta',
    'puerta primera', 'puerta segunda', 'centro de idiomas', 'enfermeria', 'auditorio',
)
GRAMMAR = frozenset("""
    a acerca al alguna algun aqui aula aulas ambiente ambientes antes ayuda busca buscar
    calcula caminar caminando camino cerca como con consulta consultar cuanto cuantos cual cuales
    da de del demora demoro desde destino dime distancia distancias donde el en encuentra
    entre edificio entrada es esta estan este existe hay hasta hacia hola indica indicame
    informacion ir la las lejos llegada llegar llego los mapa mas me metros mimi minutos muestra
    necesito numero oye para parada pasar pasando peatonal pie piso pisos planta plantas
    poco por porque primero primera proxima proximo punto que queda quedan quiero rapido referencia
    ruta rutas saber sabes sala salon se sector segunda segundo sitio sobre tarda tardo tercero
    tercer termina tiempo tiene total trayecto ubi ubica ubicacion universidad usa ver veces voy y zona
    onta onde puedes decir mencionar orientar orientarme recorrido tramo paso
    """.split())
VOCABULARY = GRAMMAR | {word for entity in PUBLIC_PLACES for word in entity.split()}


NATURAL_PLACES = (*PUBLIC_PLACES, 'agroindustria', 'agroindustrial', 'ingenieria agroindustrial',
                  'facultad de ciencias', 'centro cultural', 'primer bano publico',
                  'segundo bano publico', 'laboratorios', 'servicios del campus')
NATURAL_WORDS = GRAMMAR | frozenset(
    "campus uns podrias podria favor explicame orientame encuentra encontrar llevo llegarme "
    "ahi alli alla despues siguiente antes alrededor cerca necesito quiero ubicame ubicar "
    "ingenieria profesional escuela facultad publico camino sendero tomar tomo conviene evitar "
    "recomiendas recomiendame comunicar conecta cruzar cruzo atravesar quisiera podria decirme indicarme mostrarme explicarme haz hazme arma armame tracemos trazar dibujar planea planear planifica planificar recorrido trayecto itinerario saliendo partiendo vereda sendero ".split()
)


def public_question(text):
    if not 8 <= len(text) <= 180 or not re.fullmatch(r'[A-Za-zÁÉÍÓÚÜÑáéíóúüñ ¿?¡!.,\-12]+', text):
        return None
    normalized = normalize(text)
    if sensitive_request(normalized) or re.search(r'\d', re.sub(r'\bpuerta [12]\b', '', normalized)):
        return None
    return normalized


def reviewable(text, *, natural=False, public_names=()):
    if not (normalized := public_question(text)):
        return None
    entities = NATURAL_PLACES if natural else PUBLIC_PLACES
    if natural and public_names:
        entities = (*entities, *(name for name in map(normalize, public_names) if len(name) >= 4))
    # Acepta expresiones del catálogo completas, no palabras sueltas de nombres.
    if natural:
        vocabulary = NATURAL_WORDS
        remainder = re.sub(r'\b(?:' + '|'.join(map(re.escape, sorted(entities, key=len, reverse=True))) + r')\b',
                           '', normalized)
    else:
        vocabulary, remainder = VOCABULARY, normalized
    if any(word not in vocabulary for word in remainder.split()):
        return None
    if not any(re.search(r'\b' + entity + r'\b', normalized) for entity in entities):
        return None
    return text.strip()


class Reviews:
    def __init__(self):
        self.lock = Lock()
        self.pending = {}

    def preview(self, account, text):
        with self.lock:
            now = monotonic()
            self.pending = {key: item for key, item in self.pending.items()
                            if item[2] > now and item[0] != account}
            if len(self.pending) >= 32:
                return None
            key = token_urlsafe(24)
            self.pending[key] = (account, text, now + 120)
            return key

    def consume(self, account, key):
        with self.lock:
            item = self.pending.get(key)
            if not item or item[0] != account:
                return None
            del self.pending[key]
            return item[1] if item[2] > monotonic() else None
