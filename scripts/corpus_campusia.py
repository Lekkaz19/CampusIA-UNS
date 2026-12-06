"""Genera casos supervisados desde el catálogo real y un conjunto de prueba separado."""
import json
import re
import unicodedata
from pathlib import Path

from psycopg import connect
from psycopg.rows import dict_row

from backend.modules.catalogo import catalogo
from backend.core.config import Settings

OUT = Path("documentacion/corpus")
OUT.mkdir(parents=True, exist_ok=True)


def case(question, intent, *, origin=None, destination=None, action=None, context=None,
         variant="formal", entity=None, ambiguity=False):
    return {"pregunta": question, "intencion": intent, "entidades": entity or [],
            "origen": origin, "destino": destination, "contexto": context or {},
            "accion": action, "ambiguo": ambiguity, "variante": variant}


def plain(value):
    return "".join(c for c in unicodedata.normalize("NFD", value.lower()) if not unicodedata.combining(c))


def typo(value):
    matches = list(re.finditer(r"[A-Za-z]{5,}", value))
    if not matches:
        return plain(value)
    i = matches[-1].start() + 2
    return value[:i] + value[i + 1] + value[i] + value[i + 2:]


def development(conn):
    points = catalogo.locations(conn)
    origin = next(point for point in points if point["fid"] == 2)
    for place in points:
        name = place["nombre"]
        alias = next(iter(place["aliases"]), name)
        fid = place["fid"]
        entity = [{"tipo": "ubicacion", "id": fid, "nombre": name}]
        yield case(f"¿Dónde queda {name}?", "ubicacion", destination=fid, action="ficha", entity=entity)
        yield case(f"Oe causa, donde ta {plain(alias)}", "ubicacion", destination=fid, action="ficha",
                   variant="peruano_y_alias", entity=entity)
        yield case(typo(alias), "buscar", destination=fid, action="ficha", variant="letras_intercambiadas", entity=entity)
        yield case(f"Kiero llegar a {alias}", "ruta", destination=fid, action="ruta", variant="informal", entity=entity)
        yield case(f"Desde {origin['nombre']} cómo llego a {name}", "origen", origin=2, destination=fid,
                   action="ruta", variant="origen_explicito", entity=entity)
        yield case(f"Mejor llévame a {name}", "ruta", destination=fid, action="ruta", context={"origen": 2},
                   variant="cambio_destino", entity=entity)
        yield case(f"¿Qué distancia hay a {name}?", "distancia", destination=fid, action="ruta",
                   context={"origen": 2}, variant="distancia", entity=entity)
        yield case("¿Cuánto demoro caminando?", "tiempo", destination=fid, origin=2, action="ruta",
                   context={"origen": 2, "destino": fid}, variant="seguimiento", entity=entity)
    for building in catalogo.buildings(conn):
        name = building["nombre"]
        id = building["id"]
        entity = [{"tipo": "edificio", "id": id, "nombre": name}]
        yield case(f"¿Dónde queda {name}?", "ubicacion", action="ficha", entity=entity)
        yield case(f"Necesito encontrar {plain(name)}", "buscar", action="ficha", entity=entity, variant="sin_tildes")
        yield case(f"¿Qué ambientes hay en el segundo piso de {name}?", "inventario", action="ficha",
                   context={"edificio": id}, entity=entity, variant="consulta_inventario")
        yield case(f"Estoy buscando el edificio con el nombre {name}. ¿Lo tienen registrado?", "buscar",
                   action="ficha", entity=entity, variant="pregunta_larga")
        for room in catalogo.rooms(conn, id):
            name = room["nombre"]
            room_entity = [{"tipo": "ambiente", "id": room["id"], "edificio": id, "nombre": name}]
            yield case(f"¿Dónde queda {name}?", "ubicacion", action="ficha", entity=room_entity, variant="inventario")
            yield case(name, "buscar", action="ficha", entity=room_entity, variant="nombre_registrado")
    for question, intent, variant, context, expected in INDEPENDENT:
        yield case(question, intent, variant=variant, context=context, **expected)


INDEPENDENT = [
    ("Buenas tardes CampusIA", "saludo", "saludo", {}, {}),
    ("¿Qué puedes hacer por mí?", "ayuda", "ayuda", {}, {}),
    ("¿Por dónde llegaría uno a la biblioteca?", "ruta", "parafrasis", {"origen": 2}, {"destination": 8, "action": "ruta"}),
    ("bibliotca", "buscar", "omision", {}, {"destination": 8, "action": "ficha"}),
    ("Oe, sabes dónde ta la biblio", "ubicacion", "peruano", {}, {"destination": 8, "action": "ficha"}),
    ("ING DE SISTEMAS", "buscar", "abreviacion", {}, {"destination": 10, "action": "ficha"}),
    ("¿Existe una salida por Puerta 2?", "buscar", "parafrasis", {}, {"destination": 30, "action": "ficha"}),
    ("¿Qué ambientes tienen registrados?", "inventario", "contexto", {"destino": 13}, {"action": "ficha"}),
    ("A ver, ¿qué hay en el segundo piso?", "inventario", "contexto", {"destino": 13}, {"action": "ficha"}),
    ("¿Y los ambientes?", "inventario", "incompleta", {}, {}),
    ("Pásame la ruta a Enfermería", "ruta", "peruano", {"origen": 2}, {"destination": 17, "action": "ruta"}),
    ("Salgo de la puerta dos", "origen", "origen", {}, {"origin": 30}),
    ("Estoy por la plaza", "origen", "peruano", {}, {"origin": 7}),
    ("Y desde aquí", "ruta", "contexto", {"origen": 2, "destino": 10}, {"destination": 10, "action": "ruta"}),
    ("¿Cuántos metros hay hasta allá?", "distancia", "contexto", {"origen": 2, "destino": 10}, {"destination": 10, "action": "ruta"}),
    ("¿Cuánto tardo a pie?", "tiempo", "contexto", {"origen": 2, "destino": 10}, {"destination": 10, "action": "ruta"}),
    ("Mejor quiero ir a enfermeria", "ruta", "cambio", {"origen": 2, "destino": 8}, {"destination": 17, "action": "ruta"}),
    ("Cambia mi destino al comedor", "ruta", "cambio", {"origen": 2, "destino": 8}, {"destination": 1, "action": "ruta"}),
    ("¿Dónde consigo comida?", "ubicacion", "sinonimo", {}, {"destination": 1, "action": "ficha"}),
    ("¿Hay algún baño por acá?", "buscar", "ambigua", {}, {"action": "elegir", "ambiguity": True}),
    ("¿Dónde está mi salón?", "ambiente", "falta_contexto", {}, {}),
    ("¿Qué laboratorio de informática es?", "buscar", "ambigua", {}, {"action": "elegir", "ambiguity": True}),
    ("¿Qué lugares hay cerca de mi?", "cercania", "contexto", {"origen": 2}, {"action": "ruta"}),
    ("¿Qué puedo encontrar cerca?", "cercania", "falta_contexto", {}, {}),
    ("¿Hay avisos importantes publicados?", "avisos", "avisos", {}, {"action": "avisos"}),
    ("¿Qué eventos hay hoy?", "avisos", "eventos", {}, {"action": "avisos"}),
    ("Ordena una pizza para mi casa", "buscar", "fuera_alcance", {}, {}),
    ("Ruta hacia el aeropuerto de Bogotá", "ruta", "fuera_alcance", {"origen": 2}, {}),
    ("¿A qué hora abre mi banco en Trujillo?", "buscar", "fuera_alcance", {}, {}),
    ("ceiduns", "buscar", "alias", {}, {"destination": 6, "action": "ficha"}),
    ("POOL DE AVLAS", "buscar", "sustitucion", {}, {"destination": 13, "action": "ficha"}),
    ("¿Cómo llego?", "ruta", "falta_contexto", {}, {}),
]


def main():
    with connect(Settings.load().conninfo, row_factory=dict_row) as conn:
        seen = set()
        with (OUT / "adaptacion.jsonl").open("w", encoding="utf-8") as file:
            for row in development(conn):
                key = (row["pregunta"].casefold(), json.dumps(row["contexto"], sort_keys=True))
                if key in seen or any(row["pregunta"] == item[0] for item in INDEPENDENT):
                    continue
                seen.add(key)
                file.write(json.dumps(row, ensure_ascii=False) + "\n")
    with (OUT / "prueba_independiente.jsonl").open("w", encoding="utf-8") as file:
        for question, intent, variant, context, expected in INDEPENDENT:
            file.write(json.dumps(case(question, intent, context=context, variant=variant, **expected),
                                  ensure_ascii=False) + "\n")
    print(f"Adaptación: {len(seen)}. Prueba independiente: {len(INDEPENDENT)}.")


if __name__ == "__main__":
    main()
