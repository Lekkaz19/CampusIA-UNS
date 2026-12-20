"""Índice de lectura del catálogo piloto, actualizado periódicamente desde PostgreSQL."""

from dataclasses import dataclass
import re
from threading import Lock
from time import monotonic

from psycopg import Connection

from backend.modules.catalogo.lenguaje import interpret, token_score, tokens


@dataclass(frozen=True)
class Candidate:
    record: dict
    forms: tuple[tuple[str, ...], ...]
    groups: frozenset[str]
    acronyms: frozenset[str] = frozenset()


def groups_for(row: dict) -> frozenset[str]:
    name = " ".join(tokens(row["nombre"] or ""))
    category = " ".join(tokens(row["categoria"] or ""))
    kind = " ".join(tokens(row["clase"] or ""))
    groups = set()
    if kind == "aula" or "aula" in name.split() or "aulas" in name.split():
        groups.add("aulas")
    if row["tipo"] == "edificio":
        groups.add("pabellones")
    if "laboratorio" in name.split() or kind == "laboratorio":
        groups.add("laboratorios")
    if "biblioteca" in name:
        groups.add("bibliotecas")
    if category in ("servicio", "sanitario"):
        groups.add("servicios")
    if category == "deportivo":
        groups.add("deportes")
    if category == "administrativo" or any(word.startswith(("oficin", "secretar")) for word in name.split()):
        groups.add("oficinas")
    if category == "acceso":
        groups.add("accesos")
    return frozenset(groups)


def relevance(query: tuple[str, ...], variant: tuple[str, ...]) -> int:
    if query == variant:
        return 100
    compact = "".join(query)
    # Busca códigos como SIST-1, SIST 1 y SIST1 sobre el texto registrado.
    if any(char.isdigit() for char in compact) and any(compact == "".join(variant[start:end])
                                                      for start in range(len(variant))
                                                      for end in range(start + 1, min(len(variant), start + 4) + 1)):
        return 85
    scores = [max((token_score(word, term) for term in variant), default=0) for word in query]
    if not all(scores):
        return 0
    return 30 + sum(scores) * 36 // (12 * len(scores)) - min(6, max(0, len(variant) - len(query)))


class SearchIndex:
    def __init__(self, sql: str, ttl: int = 90):
        self.sql = sql
        self.ttl = ttl
        self._lock = Lock()
        self._expires = 0.0
        self._candidates: tuple[Candidate, ...] = ()

    def candidates(self, conn: Connection) -> tuple[Candidate, ...]:
        with self._lock:
            if monotonic() < self._expires:
                return self._candidates
            candidates = []
            for row in conn.execute(self.sql).fetchall():
                forms = tuple(dict.fromkeys(tokens(value) for value in row["terminos"] if value))
                groups = groups_for(row)
                record = {key: value for key, value in row.items() if key not in ("terminos", "clase")}
                acronyms = frozenset(key.casefold() for term in row['terminos'] if term
                                     for key in re.findall(r'\b[A-Z]{4,6}\b', term))
                candidates.append(Candidate(record, forms, groups, acronyms))
            self._candidates = tuple(candidates)
            self._expires = monotonic() + self.ttl
            return self._candidates

    def ranked(self, conn: Connection, query: str, kind: str | None = None, group: str | None = None):
        forms = interpret(query).terms
        if query and not forms:
            return []
        matches = []
        for candidate in self.candidates(conn):
            row = candidate.record
            if (kind and row["tipo"] != kind) or (group and group not in candidate.groups):
                continue
            quality = max((relevance(form, variant) for form in forms for variant in candidate.forms),
                          default=0) if forms else 1
            if not quality and kind == 'ubicacion' and len(forms) == 1 and len(forms[0]) == 1:
                word = forms[0][0]
                if 4 <= len(word) <= 6 and any(len(code) == len(word) and code[0] == word[0] and code[-1] == word[-1]
                    and any(word[:i] + word[i + 1:] == code[:j] + code[j + 1:]
                            for i in range(1, len(word) - 1) for j in range(1, len(word) - 1))
                    for code in candidate.acronyms):
                    quality = 41
            if quality:
                matches.append((quality + (3 if row['tipo'] == 'ubicacion' and forms else 0), row))
        matches.sort(key=lambda match: (-match[0], match[1]["nombre"] or "", match[1]["id"]))
        return matches

    def search(self, conn: Connection, query: str, limit: int, kind: str | None, group: str | None):
        return [row for _, row in self.ranked(conn, query, kind, group)[:limit]]
