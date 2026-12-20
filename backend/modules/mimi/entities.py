"""Resoluci?n y presentaci?n compartidas de entidades del cat?logo."""
import re

from backend.modules.catalogo.lenguaje import normalize
from backend.modules.mimi.contracts import Accion, CampusTools


def ficha(row):
    if row["tipo"] == "ubicacion":
        return f"u-{row['id']}"
    if row["tipo"] == "edificio":
        return f"e-{row['id']}"
    return f"e-{row['edificio_id']}-a-{row['id']}"


def source_for(tools: CampusTools, key):
    return [doc.source() for doc in tools.retrieve('', ficha=key)]


def usable_reference(reference):
    return reference.strip() if reference and not re.search(r'\b(?:e|y|o|de|con)\s*$', reference, re.I) else None


def readable_name(name):
    if not name or not name.isupper() or re.search(r'\b[A-Z]{1,8}-\d+\b', name):
        return name or ''
    connectors = {'A', 'AL', 'CON', 'DE', 'DEL', 'EL', 'EN', 'LA', 'LAS', 'LOS', 'Y'}
    acronyms = {'UNS', 'EPISI', 'CEPUNS', 'CEIDUNS', 'CCSS'}
    return ' '.join(word.lower() if index and word in connectors else
                    word if word in acronyms or len(word) == 1 or not word.isalpha() else word.capitalize()
                    for index, word in enumerate(name.split()))


def candidates(tools: CampusTools, term, kind=None):
    records = tools.ranked_search(term, kind)
    # Una abreviatura breve sin coincidencia fuerte no basta para recomendar un lugar.
    short = re.fullmatch(r'[a-z]{1,3}', normalize(term))
    if short:
        records = [(score, row) for score, row in records if score >= 60]
    seen = set()
    output = []
    room_request = bool(re.search(r"\b(?:aula|salon|laboratorio|lab|ambiente)\b|\d", normalize(term)))
    for score, row in records:
        fids = set(row["ubicaciones_fid"])
        if seen.intersection(fids) and (row["tipo"] != "ambiente" or not room_request):
            continue
        if row["tipo"] != "ambiente":
            seen.update(fids)
        output.append((score, row))
    return output


def resolve(tools: CampusTools, term, kind=None):
    matches = candidates(tools, term, kind)
    if not matches:
        return None, []
    score, first = matches[0]
    close = [row for quality, row in matches if score - quality <= 4][:4]
    key = normalize(term)
    # Una sigla aproximada requiere confirmación incluso con un único resultado.
    uncertain = re.fullmatch(r'[a-z]{4,6}', key) and score < 60
    if len(close) > 1 or uncertain:
        return None, close
    return first, []


def choices(options, prefix=""):
    return [Accion(tipo="elegir", etiqueta=" · ".join(dict.fromkeys(filter(None, (
        row["nombre"], row.get('edificio_nombre') or row.get('categoria'),
        f"Piso {row['piso']}" if row.get('piso') is not None else None)))),
        mensaje=prefix + " ".join(dict.fromkeys(filter(None, (row["nombre"],
            row.get('edificio_nombre') if row['tipo'] == 'ambiente' else None))))) for row in options if row["nombre"]]
