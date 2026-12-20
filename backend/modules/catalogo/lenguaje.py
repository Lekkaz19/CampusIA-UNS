"""Normalización y señales de intención para consultas sobre el campus."""

from dataclasses import dataclass
from functools import lru_cache
import re
import unicodedata

STOP_WORDS = frozenset(
    "a al de del d el la las los un una unos unas y en mi me por para "
    "donde como cual que esta estan queda quedan puedo ir quiero busco ubico "
    "llego llegar dime oye oe hola causa ubiquen ubicar ubicame ubicanos localizame localiza hay algun alguna mas cerca cercano cercana aqui aca desde hago necesito encontrar hasta alla pasar pasame sabes existe es seria llegaria ruta cuanto cuantos mejor quiero kiero destino cambia cambialo cambiar lleves llevame ta pal pa".split()
)

# Estas equivalencias amplían la consulta. Los resultados siempre provienen del catálogo.
EQUIVALENCES = {
    "bano uno": "primer bano publico",
    "bano 1": "primer bano publico",
    "primer bano": "primer bano publico",
    "bano dos": "segundo bano publico",
    "bano 2": "segundo bano publico",
    "segundo bano": "segundo bano publico",
    "centro idiomas": "ceiduns",
    "ing sistemas": "episi",
    "puerta principal": "puerta 1",
    "puerta uno": "puerta 1",
    "puerta dos": "puerta 2",
    "segunda puerta": "puerta 2",
    "primera puerta": "puerta 1",
    "puerta segunda": "puerta 2",
    "puerta primera": "puerta 1",
    "tengo hambre": "comedor",
    "venden comida": "comedor",
    "consigo comida": "comedor",
    "comida": "comedor",
    "pol aulas": "pool de aulas",
    "pol": "pool",
    "biblio": "biblioteca",
    "biblioteka": "biblioteca",
    "almorzar": "comedor",
    "almorsar": "comedor",
    "comer": "comedor",
    "servicios higienicos": "bano",
    "banos": "bano",
    "sshh": "bano",
    "lab": "laboratorio",
    "labs": "laboratorio",
}


def normalize(value: str) -> str:
    plain = "".join(char for char in unicodedata.normalize("NFKD", value.casefold())
                    if not unicodedata.combining(char))
    return " ".join(re.findall(r"[a-z0-9]+", plain))


def tokens(value: str) -> tuple[str, ...]:
    return tuple(word for word in normalize(value).split() if word not in STOP_WORDS)


def query_forms(value: str) -> tuple[tuple[str, ...], ...]:
    original = tokens(value)
    # Recupera abreviaturas registradas con una errata, sin corregir códigos ni nombres ambiguos.
    words = []
    for word in original:
        nearby = {alias for alias in EQUIVALENCES if alias.isalpha() and
                  len(alias) >= 4 and len(word) >= 4 and token_score(word, alias) == 5}
        words.append(next(iter(nearby)) if word not in EQUIVALENCES and len(nearby) == 1 else word)
    expanded = " ".join(words)
    for phrase in sorted(EQUIVALENCES, key=len, reverse=True):
        target = EQUIVALENCES[phrase]
        expanded = re.sub(r"(?<!\S)" + phrase + r"(?!\S)(?! publico\b)", target, expanded)
    return tuple(dict.fromkeys((tokens(expanded), original))) if original else ()


@lru_cache(maxsize=4096)
def token_score(query: str, word: str) -> int:
    if query == word:
        return 12
    if query.isalpha() and word.isalpha() and min(len(query), len(word)) >= 4:
        short, long = sorted((query, word), key=len)
        if long in (short + 's', short + 'es'):
            return 10
    if len(query) >= 2 and word.startswith(query):
        return 8
    if len(query) < 4 or len(word) < 4 or abs(len(query) - len(word)) > 2:
        return 0
    # Distancia de edición, con una corrección adicional para inversiones contiguas.
    if len(query) == len(word):
        differences = [i for i, (a, b) in enumerate(zip(query, word)) if a != b]
        if len(differences) == 2:
            i, j = differences
            if j == i + 1 and query[i] == word[j] and query[j] == word[i]:
                return 5
    row = list(range(len(word) + 1))
    for index, left in enumerate(query, 1):
        next_row = [index]
        for column, right in enumerate(word, 1):
            next_row.append(min(row[column] + 1, next_row[column - 1] + 1,
                                row[column - 1] + (left != right)))
        row = next_row
    distance = row[-1]
    return 5 if distance == 1 else 2 if distance == 2 and len(query) >= 7 else 0


@dataclass(frozen=True)
class LanguageQuery:
    intent: str
    terms: tuple[tuple[str, ...], ...]
    origin: str | None = None
    contextual: bool = False


def interpret(value: str) -> LanguageQuery:
    plain = normalize(value)
    origin_match = re.search(r"\b(?:(?:estoy|toy|parto|salgo) (?:en|de|por)|desde) (.+?) como (?:llego|llegar)\b", plain)
    source = origin_match.group(1) if origin_match else None
    target = plain[origin_match.end():] if origin_match else plain
    patterns = (
        ("avisos", r"\b(?:avisos?|alertas?|eventos?)\b"),
        ("distancia", r"\b(?:distancia|metros|me falta)\b"),
        ("tiempo", r"\b(?:demoro|tardo|tiempo)\b"),
        ("ruta", r"\b(?:como (?:(?:hago|voy) (?:pa|para) )?(?:llego|llegar)|por donde llegaria|ruta|llevame|(?:quiero|kiero|necesito) (?:ir|llegar)|cambia (?:mi |el )?destino|desde aqui)\b"),
        ("cercania", r"\b(?:cerca|cercano|cercana|proximo)\b"),
        ("ambiente", r"\b(?:salon|aula|ambiente)\b"),
        ("ubicacion", r"\b(?:donde|ubicacion|ubicame|ubicanos|localizame|localiza|queda)\b"),
    )
    intent = next((name for name, pattern in patterns if re.search(pattern, plain)), "buscar")
    contextual = bool(re.search(r"\b(?:desde aqui|por aca|mi salon|ese lugar|hasta ahi)\b", plain))
    return LanguageQuery(intent, query_forms(target), source, contextual)
