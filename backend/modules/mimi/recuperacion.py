"""Índice híbrido pequeño sobre campos públicos. La generación usa datos recuperados."""
from collections import Counter
from contextvars import ContextVar
from dataclasses import dataclass
from datetime import datetime, timezone
from hashlib import sha256
from math import log, sqrt
import re
from threading import Lock
from time import monotonic, perf_counter

from backend.modules.catalogo.lenguaje import normalize

retrieval_timings: ContextVar[list[float] | None] = ContextVar('retrieval_timings', default=None)

CATALOG_SQL = """
SELECT 'u-'||u.fid AS ficha,'ubicacion' AS tipo,u.nombre AS titulo,u.descripcion,u.referencia,
       concat_ws(' ',c.nombre,u.categoria,
          (SELECT string_agg(a.alias,' ' ORDER BY a.alias) FROM public.alias_lugares a WHERE a.ubicacion_id=u.fid)) AS claves
FROM public.ubicaciones_uns u LEFT JOIN public.categorias_uns c ON c.id=u.categoria_id
UNION ALL
SELECT 'e-'||e.id,'edificio',e.nombre,NULL,NULL,'edificio'
FROM public.edificios_uns e
UNION ALL
SELECT 'e-'||e.id||'-a-'||a.id,'ambiente',a.nombre,NULL,NULL,
       concat_ws(' ', e.nombre,a.tipo,'piso',p.numero)
FROM public.edificios_uns e JOIN public.pisos_uns p ON p.edificio_id=e.id
JOIN public.ambientes_uns a ON a.piso_id=p.id
ORDER BY ficha
"""
NOISE = frozenset('cual cuales cuanto como donde que quien por para con desde hasta al el la los las un una de del y en '
                  'es hay tiene tengo dame dime quiero puedo necesito informacion descripcion referencia ofrece figura '.split())
CONCEPTS = {
    'episi': ('episi', 'sistemas e informatica', 'ingenieria de sistemas', 'ing sistemas', 'sistemas'),
    'sanitarios': ('bano', 'banos', 'sanitario', 'servicios higienicos', 'sshh'),
    'accesos': ('ingreso', 'entrada', 'acceso', 'puerta'),
    'alimentacion': ('comedor', 'alimentacion', 'almorzar', 'comida'),
    'biblioteca': ('biblioteca', 'biblio', 'biblioteka'),
    'aulas': ('aulas', 'salones', 'salon', 'ambiente', 'pabellon'),
}
TTL_SECONDS = 30


def features(text):
    plain = normalize(text)
    words = Counter(word for word in plain.split() if word not in NOISE and (len(word) > 1 or word.isdigit()))
    for key, variants in CONCEPTS.items():
        if any(re.search(r'\b' + variant + r'\b', plain) for variant in variants):
            words['@' + key] = 2
    return words


def weighted(vector, inverse_frequency):
    return {term: (1 + log(count)) * inverse_frequency.get(term, 1) for term, count in vector.items()}


def similarity(a, b):
    return cosine(a, b, sum(x*x for x in a.values()), sum(x*x for x in b.values()))


def cosine(a, b, a_squared, b_squared):
    norm = sqrt(a_squared * b_squared)
    return sum(value*b.get(term, 0) for term, value in a.items()) / norm if norm else 0


@dataclass(frozen=True)
class Fragment:
    ficha: str
    tipo: str
    titulo: str
    descripcion: str | None
    referencia: str | None
    claves: str
    revision: str

    def source(self):
        return {'ficha': self.ficha, 'titulo': self.titulo, 'tipo': self.tipo, 'revision': self.revision}


@dataclass(frozen=True)
class IndexedFragment:
    doc: Fragment
    vector: dict
    squared: float
    title: frozenset[str]


class CampusKnowledge:
    def __init__(self):
        self._lock = Lock()
        self._expires = 0.0
        self._rows = ()
        self._idf = {}
        self.updated_at: datetime | None = None

    def snapshot(self, conn):
        with self._lock:
            if monotonic() < self._expires:
                return self._rows, self._idf
            fragments = []
            for row in conn.execute(CATALOG_SQL).fetchall():
                if not row['titulo']:
                    continue
                fields = {key: row[key] for key in ('ficha', 'tipo', 'titulo', 'descripcion', 'referencia', 'claves')}
                fingerprint = sha256(repr(tuple(fields.values())).encode()).hexdigest()[:16]
                fragments.append(Fragment(**fields, revision=fingerprint))
            vectors = [features(' '.join(filter(None, (doc.titulo, doc.titulo, doc.claves, doc.descripcion, doc.referencia))))
                       for doc in fragments]
            frequency = Counter(term for vector in vectors for term in vector)
            idf = {term: 1 + log((1+len(vectors))/(1+count)) for term, count in frequency.items()}
            indexed = []
            for doc, counts in zip(fragments, vectors):
                vector = weighted(counts, idf)
                title = frozenset(features(doc.titulo)) if doc.tipo == 'ubicacion' else frozenset()
                indexed.append(IndexedFragment(doc, vector, sum(x*x for x in vector.values()), title))
            self._rows = tuple(indexed)
            self._idf = idf
            self.updated_at = datetime.now(timezone.utc)
            self._expires = monotonic() + TTL_SECONDS
            return self._rows, self._idf

    def retrieve(self, conn, query, *, ficha=None, limit=4):
        timings = retrieval_timings.get()
        if timings is None:
            return self._retrieve(conn, query, ficha=ficha, limit=limit)
        start = perf_counter()
        try:
            return self._retrieve(conn, query, ficha=ficha, limit=limit)
        finally:
            timings.append((perf_counter() - start) * 1000)

    def _retrieve(self, conn, query, *, ficha, limit):
        rows, idf = self.snapshot(conn)
        if ficha:
            return [row.doc for row in rows if row.doc.ficha == ficha]
        q = features(query)
        projected = weighted(q, idf)
        squared = sum(x*x for x in projected.values())
        terms = set(q)
        scored = []
        for row in rows:
            if row.doc.tipo != 'ubicacion':
                continue
            lexical = len(terms.intersection(row.title)) / max(1, len(q))
            score = .78*cosine(projected, row.vector, squared, row.squared) + .22*lexical
            if score >= .22:
                scored.append((score, row.doc))
        return [doc for _, doc in sorted(scored, key=lambda item: (-item[0], item[1].ficha))[:limit]]


knowledge = CampusKnowledge()
