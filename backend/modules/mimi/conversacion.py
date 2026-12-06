"""Asistente determinista sobre el catálogo y las rutas del campus."""

import json
import re
from typing import Annotated, Literal

from psycopg import Connection
from pydantic import BaseModel, Field

from backend.modules.catalogo import catalogo
from backend.modules.navegacion import geografia
from backend.modules.navegacion.gps import CoordinateRouteRequest, Measurement, coordinate_route
from backend.modules.catalogo.lenguaje import interpret, normalize
from backend.modules.mimi.dialogo import compound_origin, legs_from_text, location_subject, measured_trip, normalize_dialogue, sensitive_request, social_intent
from backend.modules.mimi.nlu import interpret_local
from backend.modules.mimi.modelo_local import choose_public_fragment
from backend.modules.mimi.recuperacion import features, knowledge

Fid = Annotated[int, Field(gt=0, le=2**63 - 1)]


class Contexto(BaseModel):
    origen: Fid | None = None
    destino: Fid | None = None
    edificio: Fid | None = None
    referencia: Fid | None = None
    cercano: Fid | None = None
    origen_cercano: Fid | None = None
    categoria: Fid | None = None
    radio: Literal[50, 100, 200, 300] | None = None
    herramienta: Literal['catalogo','inventario','ruta','proximidad','avisos','conocimiento'] | None = None
    consulta_pendiente: Annotated[str, Field(max_length=200)] | None = None
    parada: Fid | None = None
    pendiente: Literal["origen_ruta", "destino_ruta", "origen_cercania", "edificio_inventario", "origen_itinerario"] | None = None


class Consulta(BaseModel):
    mensaje: Annotated[str, Field(min_length=1, max_length=500)]
    contexto: Contexto = Field(default_factory=Contexto)
    gps: Measurement | None = None
    origen_preferido: Fid | None = None


class Accion(BaseModel):
    tipo: Literal["ficha", "ruta", "elegir", "avisos", "cercanos", "aviso"]
    etiqueta: str
    ficha: str | None = None
    origen: Fid | None = None
    destino: Fid | None = None
    mensaje: str | None = None
    origen_gps: bool = False
    aviso: str | None = None


class Fuente(BaseModel):
    ficha: str
    titulo: str
    tipo: Literal['ubicacion', 'edificio', 'ambiente']
    revision: str


class Respuesta(BaseModel):
    texto: str
    contexto: Contexto
    acciones: list[Accion] = Field(default_factory=list)
    distancia_m: float | None = None
    intencion: str = 'buscar'
    fuentes: list[Fuente] = Field(default_factory=list)


def ficha(row):
    if row["tipo"] == "ubicacion":
        return f"u-{row['id']}"
    if row["tipo"] == "edificio":
        return f"e-{row['id']}"
    return f"e-{row['edificio_id']}-a-{row['id']}"


def source_for(conn, key):
    return [doc.source() for doc in knowledge.retrieve(conn, '', ficha=key)]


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


def explain(conn, context, plain):
    term = re.sub(r'\b(?:que|cual|dime|dame|info|informacion|descripcion|referencia|sobre|del|de|el|la|es|ofrece|tiene)\b', ' ', plain)
    term = ' '.join(term.split())
    row, options = resolve(conn, term, 'ubicacion') if term else (None, [])
    if options:
        return Respuesta(texto='¿De cuál de estos lugares quieres información?', contexto=context,
                         acciones=choices(options, 'Información de '))
    key = ficha(row) if row else ('u-' + str(context.destino) if not term and context.destino else None)
    fragments = knowledge.retrieve(conn, term, ficha=key)
    if not fragments:
        return Respuesta(texto='No encontré información verificable sobre ese lugar en el catálogo.', contexto=context)
    fragment = fragments[0]
    if not key and len(fragments) > 1:
        public = set().union(*(features(doc.titulo).keys() for doc in fragments))
        terms = sorted(set(features(term)).intersection(public))
        selected = choose_public_fragment(terms, fragments)
        options = [selected, *[item for item in fragments if item != selected]] if selected else fragments
        return Respuesta(texto='Hay varias fichas relacionadas. ¿Cuál quieres consultar?', contexto=context,
                         fuentes=[doc.source() for doc in options],
                         acciones=[Accion(tipo='elegir', etiqueta=doc.titulo, mensaje='Información de ' + doc.titulo) for doc in options])
    context.destino = int(fragment.ficha[2:]) if fragment.tipo == 'ubicacion' else None
    context.referencia = context.destino
    context.herramienta = 'conocimiento'
    context.pendiente = None
    reference = usable_reference(fragment.referencia)
    details = [reference, fragment.descripcion] if reference != fragment.descripcion else [reference]
    actions = [Accion(tipo='ficha', etiqueta='Ver ficha', ficha=fragment.ficha)]
    if fragment.tipo == 'ubicacion' and not reference:
        details.append('La ficha no incluye una referencia física. Puedes ver el punto registrado en el mapa.')
    message = ' '.join(piece.strip() for piece in details if piece and piece.strip())
    return Respuesta(texto=fragment.titulo + '. ' + (message or 'La ficha no contiene una descripción o referencia adicional.'),
                     contexto=context, fuentes=[fragment.source()],
                     acciones=actions)


def itinerary(conn, context, terms):
    places = []
    for index, text in enumerate(terms):
        row, options = resolve(conn, re.sub(r'^(?:la|el) ', '', text), 'ubicacion')
        if not row:
            if options:
                actions = []
                for candidate in options:
                    resolved = list(terms)
                    resolved[index] = candidate['nombre']
                    continuation = (f"Desde {resolved[0]} hasta {resolved[-1]} pasando por {resolved[1]}"
                                    if len(resolved) == 3 else f"Desde {resolved[0]} hasta {resolved[1]}")
                    actions.append(Accion(tipo='elegir', etiqueta=candidate['nombre'], mensaje=continuation))
                return Respuesta(texto='¿Cuál de estos lugares corresponde a ese tramo?', contexto=context, acciones=actions)
            missing = 'el origen' if index == 0 else 'el destino' if index == len(terms) - 1 else 'la parada'
            return Respuesta(texto=f'No pude identificar {missing} de la ruta. ¿Puedes indicar su nombre o alias del campus?',
                             contexto=context)
        places.append(row)
    origin, target = places[0]['id'], places[-1]['id']
    context.origen = origin
    context.destino = target
    context.referencia = target
    context.pendiente = None
    context.herramienta = 'ruta'
    if len(places) == 2:
        return described_route(conn, context)
    legs = []
    labels = []
    distance = 0
    for first, last in zip(places, places[1:]):
        result = described_route(conn, Contexto(origen=first['id'], destino=last['id']))
        if result.distancia_m is None:
            return Respuesta(texto='Al menos uno de los tramos carece de una conexión peatonal disponible.', contexto=context)
        distance += result.distancia_m
        text = first['nombre'] + ' → ' + last['nombre']
        labels.append(f"{text}: {result.distancia_m:.2f} m")
        legs.append(Accion(tipo='ruta', etiqueta='Ver tramo ' + str(len(legs)+1), origen=first['id'], destino=last['id']))
    return Respuesta(texto='Recorrido por tramos: ' + '; '.join(labels) +
                     f'. Total aproximado: {distance:.2f} m a pie. Las llegadas son exteriores.',
                     contexto=context, acciones=legs, distancia_m=round(distance, 2), intencion='ruta')


def suggest_stops(conn, context):
    if not context.origen:
        context.pendiente = 'origen_ruta'
        context.consulta_pendiente = 'paradas'
        return Respuesta(texto='¿Desde qué lugar del campus partes? Así puedo buscar paradas cerca del recorrido.', contexto=context)
    trip = described_route(conn, context)
    if not trip.distancia_m:
        return trip
    graph = geografia.route(conn, context.origen, context.destino)
    if not graph['geometria']:
        return trip
    candidates = conn.execute("""
        WITH trayecto AS (SELECT ST_Transform(ST_SetSRID(ST_GeomFromGeoJSON(%s),4326),32717) AS geom)
        SELECT u.fid,u.nombre
        FROM public.ubicaciones_uns u JOIN public.ubicaciones_red_uns r ON r.ubicacion_id=u.fid
        CROSS JOIN trayecto t
        WHERE u.fid NOT IN (%s,%s) AND u.nombre IS NOT NULL AND ST_DWithin(u.geom,t.geom,25)
          AND ST_LineLocatePoint(t.geom,u.geom) BETWEEN .05 AND .95
        ORDER BY ST_LineLocatePoint(t.geom,u.geom),u.fid LIMIT 3
    """, (json.dumps(graph['geometria']), context.origen, context.destino)).fetchall()
    context.consulta_pendiente = None
    if not candidates:
        return Respuesta(texto='El catálogo no muestra paradas conectadas cerca del recorrido.', contexto=context, acciones=trip.acciones)
    start = catalogo.location(conn, context.origen)
    end = catalogo.location(conn, context.destino)
    return Respuesta(texto='Estas ubicaciones del catálogo están cerca del camino: ' + ', '.join(row['nombre'] for row in candidates) +
                     '. Elige una para calcular el recorrido por tramos.', contexto=context,
                     acciones=[Accion(tipo='elegir', etiqueta=row['nombre'],
                        mensaje=f"Desde {start['nombre']} hasta {end['nombre']} pasando por {row['nombre']}") for row in candidates])


def numbered_room(conn, context, plain):
    code = re.search(r'\b(?:aula|salon) (sistemas|sist) (\d{1,2})\b', plain)
    if not code:
        return None
    place, _ = resolve(conn, code[1], 'ubicacion')
    if not place:
        return None
    location = catalogo.location(conn, place['id'])
    matches = [(building, room) for building in location['edificios_ids']
               for room in catalogo.rooms(conn, building)
               if re.search(r'\bsist\s*' + str(int(code[2])) + r'$', normalize(room['nombre']))]
    if len(matches) != 1:
        return None
    building, room = matches[0]
    key = f"e-{building}-a-{room['id']}"
    context.edificio = building
    context.destino = place['id']
    context.referencia = place['id']
    context.herramienta = 'inventario'
    text = f"{room['nombre']} figura en el piso {room['piso']} del inventario."
    if room['piso_simulado']:
        text += ' La distribución por piso es referencial.'
    return Respuesta(texto=text + ' La ruta llega al exterior del edificio.', contexto=context, fuentes=source_for(conn, key),
                     acciones=[Accion(tipo='ficha', etiqueta='Ver ambiente', ficha=key),
                              Accion(tipo='ruta', etiqueta='Mostrar ruta', destino=place['id'], origen=context.origen, ficha=key)])


def route_action(context):
    return Accion(tipo="ruta", etiqueta="Mostrar ruta", origen=context.origen, destino=context.destino)


def candidates(conn, term, kind=None):
    records = catalogo.ranked_search(conn, term, kind)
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


def resolve(conn, term, kind=None):
    matches = candidates(conn, term, kind)
    if not matches:
        return None, []
    score, first = matches[0]
    close = [row for quality, row in matches if score - quality <= 4][:4]
    if len(close) > 1:
        return None, close
    return first, []


def choices(options, prefix=""):
    return [Accion(tipo="elegir", etiqueta=" · ".join(dict.fromkeys(filter(None, (
        row["nombre"], row.get('edificio_nombre') or row.get('categoria'),
        f"Piso {row['piso']}" if row.get('piso') is not None else None)))),
        mensaje=prefix + " ".join(dict.fromkeys(filter(None, (row["nombre"],
            row.get('edificio_nombre') if row['tipo'] == 'ambiente' else None))))) for row in options if row["nombre"]]


def described_route(conn, context, gps=None, preferred=None):
    destination = catalogo.location(conn, context.destino) if context.destino else None
    if not destination or not destination["ruta_disponible"]:
        context.destino = None
        context.pendiente = "destino_ruta"
        return Respuesta(texto="¿A qué lugar quieres llegar?", contexto=context)
    if not context.origen and not preferred and gps:
        route = coordinate_route(conn, CoordinateRouteRequest(**gps.model_dump(), destino=context.destino))
        if route['estado'] in ('ok', 'mismo_nodo'):
            context.pendiente = None
            context.herramienta = 'ruta'
            meters = route['distancia_red_m']
            distance = f"{meters:.2f}".rstrip('0').rstrip('.').replace('.', ',')
            minutes = max(1, round(route['tiempo_estimado_min'])) if meters else 0
            text = (f"Desde tu ubicación hasta {destination['nombre']} hay {distance} m sobre la red peatonal "
                    f"(aprox. {minutes} min). La conexión inicial y la llegada son aproximadas.")
            return Respuesta(texto=text, contexto=context, distancia_m=meters,
                             acciones=[Accion(tipo='ruta', etiqueta='Mostrar ruta', destino=context.destino, origen_gps=True)])
        context.pendiente = "origen_ruta"
        return Respuesta(texto="No tengo una ubicación apta para esa ruta. Puedes elegir un origen del campus.",
                         contexto=context, acciones=[route_action(context)])
    origin_id = context.origen or preferred
    if not origin_id:
        context.pendiente = "origen_ruta"
        return Respuesta(texto=f"¿Desde dónde partes para ir a {destination['nombre']}?",
                         contexto=context, acciones=[route_action(context)])
    origin = catalogo.location(conn, origin_id)
    if not origin or not origin['ruta_disponible']:
        context.origen = None
        return described_route(conn, context, gps)
    nodes = geografia.route_nodes(conn, origin_id, context.destino)
    context.herramienta = 'ruta'
    action = route_action(context.model_copy(update={'origen': origin_id}))
    context.pendiente = None
    if nodes[origin_id] == nodes[context.destino]:
        return Respuesta(texto="El origen y el destino comparten el mismo punto de llegada aproximado.",
                         contexto=context, acciones=[action], distancia_m=0)
    route = geografia.route(conn, origin_id, context.destino)
    if route["distancia_m"] is None:
        return Respuesta(texto="No hay un recorrido peatonal disponible entre esos lugares.", contexto=context)
    meters = route["distancia_m"]
    duration = max(1, round(meters / 78))
    distance = f"{meters:.2f}".rstrip("0").rstrip(".").replace(".", ",")
    return Respuesta(
        texto=f"Desde {origin['nombre']} hasta {destination['nombre']} son {distance} m, "
              f"aproximadamente {duration} min a pie. La llegada es aproximada.",
        contexto=context, acciones=[action], distancia_m=meters,
    )


def nearby(conn, context, *, gps=None, plain=''):
    from backend.modules.proximidad.service import NearbyNotices, nearby as spatial_nearby

    reference = context.origen
    term = re.search(r'\bcerca (?:de|del) (.+)$', plain)
    if term and term[1] in ('ahi', 'alli', 'ese lugar', 'esa ubicacion'):
        reference, gps = context.referencia or context.destino or context.origen, None
    elif term and term[1] not in ('mi', 'aqui', 'mi ubicacion'):
        name = re.sub(r'^(?:la|el) ', '', term[1])
        row, alternatives = resolve(conn, re.sub(r'\s+(?:a|en|dentro de) (?:50|100|200|300) (?:m|metros)$', '', name), 'ubicacion')
        if not row:
            return Respuesta(texto='Elige una referencia del campus para consultar proximidad.', contexto=context,
                             acciones=choices(alternatives, 'Qué hay cerca de ') or [Accion(tipo='cercanos', etiqueta='Cerca de mí')])
        reference, gps = row['id'], None
    screen = Accion(tipo='cercanos', etiqueta='Ver lugares cercanos', origen=reference)
    if not gps and (not reference or not catalogo.location(conn, reference)):
        context.pendiente = "origen_cercania"
        context.consulta_pendiente = plain[:200] or None
        return Respuesta(texto="¿Desde qué lugar del campus quieres buscar cerca?", contexto=context)
    context.pendiente = None
    service = next((value for pattern, value in [(r'baños?|banos?|higienic|sanitario','sanitarios'),
        ('biblioteca','bibliotecas'), ('laboratorio','laboratorios'), ('comedor','comedor')]
        if re.search(pattern, plain.split(' cerca de')[0])), None)
    reports = bool(re.search(r'\b(?:avisos?|alertas?|eventos?)\b', plain))
    radius = re.search(r'\b(50|100|200|300) (?:m|metros)\b', plain)
    payload = NearbyNotices(gps=gps, referencia=None if gps else reference, radio=int(radius[1]) if radius else 100,
        servicio=None if reports else service, categoria=6 if not reports and re.search(r'\b(?:puertas?|accesos?)\b', plain) else
        3 if not reports and not service and re.search(r'\bservicios\b', plain) else None,
        importancia_alta=reports and 'importante' in plain, limite=4)
    response = spatial_nearby(conn, payload, notices=reports)
    if response['estado'] != 'ok':
        context.pendiente = 'origen_cercania'
        return Respuesta(texto='No tengo una posición válida para buscar cerca. Elige una referencia del campus.',
                         contexto=context, acciones=[screen])
    rows = response['resultados']
    context.herramienta = 'avisos' if reports else 'proximidad'
    context.referencia = None if gps else reference
    context.categoria = payload.categoria
    context.radio = payload.radio
    context.consulta_pendiente = None
    if not reports:
        context.cercano = rows[0]['fid'] if rows else None
        context.origen_cercano = None if gps else reference
    if not rows:
        return Respuesta(texto='No encontré coincidencias en este radio.', contexto=context, acciones=[screen])
    if reports:
        return Respuesta(texto='Avisos vigentes cerca: ' + '; '.join(
            f"{row['titulo']} ({round(row['distancia_m'])} m en línea recta)" for row in rows),
            contexto=context, acciones=[Accion(tipo='aviso', etiqueta=row['titulo'], aviso=str(row['id']), origen=reference) for row in rows])
    actions = [Accion(tipo='ruta' if row['ruta_disponible'] else 'ficha', etiqueta=row['nombre'] or 'Ver lugar',
        origen=None if gps else reference, origen_gps=bool(gps), destino=row['fid'], ficha=f"u-{row['fid']}") for row in rows]
    place = catalogo.location(conn, reference) if reference and not gps else None
    label = place['nombre'] if place else 'tu ubicación actual'
    return Respuesta(texto=f'Desde {label}, en línea recta: ' + '; '.join(
        f"{row['nombre']} ({round(row['distancia_m'])} m)" for row in rows) + '. Puedes calcular el recorrido por la red peatonal.',
        contexto=context, acciones=[*actions, screen])


def classify(request: Consulta):
    plain = normalize_dialogue(request.mensaje)
    if social := social_intent(plain):
        return social
    if re.search(r"\b(?:ayuda|que (?:puedes hacer|puedo hacer contigo|me puedes ayudar)|como funciona)\b", plain):
        return "ayuda"
    if re.search(r'\b(?:(?:info|informacion) (?:de|del|sobre)|descripcion (?:de|del)|referencia (?:de|del)|que ofrece)\b', plain):
        return 'descripcion'
    trip = measured_trip(plain)
    if trip and trip[1]:
        return trip[0]
    if (legs_from_text(plain) and not plain.startswith('desde aqui')) or compound_origin(plain):
        return 'ruta'
    if re.search(r"\b(?:pisos?|ambientes|salones)\b", plain) and not re.search(r"\b(?:llego|llegar|ruta|donde queda)\b", plain):
        return "inventario"
    if re.match(r"^(?:(?:estoy|toy) (?:en|por)|parto de|salgo de|(?:y )?desde (?!aqui\b)) ", plain):
        return "origen"
    if trip and interpret(plain).intent == 'buscar':
        return trip[0]
    return interpret(plain).intent


def asks_floor_count(plain):
    return bool(re.search(r'\b(?:cuantos pisos|(?:numero|cantidad|total) de pisos)\b', plain)
                or re.search(r'\bpisos\b', plain) and not re.search(r'\b(?:aulas|salones|ambientes)\b', plain))


def inventory(conn, context, plain):
    count_floors = asks_floor_count(plain)
    building_term = re.search(r'\b(?:salones|aulas|ambientes|pisos) (?:hay en |tiene |de |del |en )?(.+)$', plain)
    if building_term and not re.match(r'^(?:tiene$|en |hay |tiene en )', building_term[1]):
        row, options = resolve(conn, building_term[1])
        if options:
            return Respuesta(texto='¿De qué edificio quieres consultar el inventario?',
                             contexto=context, acciones=choices(options, 'Ambientes de '), intencion='inventario')
        if row:
            context.edificio = row['edificio_id']
            context.destino = row['ubicaciones_fid'][0] if len(row['ubicaciones_fid']) == 1 else None
    building_id = context.edificio
    if not building_id and context.destino:
        place = catalogo.location(conn, context.destino)
        ids = place["edificios_ids"] if place else []
        if len(ids) == 1:
            building_id = ids[0]
        elif len(ids) > 1:
            return Respuesta(texto="¿En cuál de estos edificios quieres consultar ambientes?", contexto=context,
                             acciones=[Accion(tipo="ficha", etiqueta=b["nombre"], ficha=f"e-{b['id']}")
                                       for id in ids if (b := catalogo.building(conn, id))], intencion='inventario')
    building = catalogo.building(conn, building_id) if building_id else None
    if not building:
        context.pendiente = 'edificio_inventario'
        context.consulta_pendiente = plain[:200]
        return Respuesta(texto=('¿De qué edificio quieres conocer los pisos?' if count_floors
                               else '¿De qué edificio quieres consultar los ambientes?'), contexto=context, intencion='inventario')
    ordinals = {"primer": 1, "primero": 1, "segundo": 2, "tercer": 3, "tercero": 3,
                "cuarto": 4, "quinto": 5, "sexto": 6}
    floor_match = re.search(r"(?:piso (\d+)|\b(" + "|".join(ordinals) + r")\b(?: piso|$))", plain)
    floor = int(floor_match.group(1)) if floor_match and floor_match.group(1) else (
        ordinals[floor_match.group(2)] if floor_match else None)
    rows = [row for row in catalogo.rooms(conn, building_id) if floor is None or row["piso"] == floor]
    context.edificio = building_id
    context.herramienta = 'inventario'
    context.pendiente = context.consulta_pendiente = None
    if count_floors:
        floors = catalogo.floors(conn, building_id)
        return Respuesta(texto=f"{building['nombre']} tiene {len(floors)} pisos registrados. La distribución es referencial.",
                         contexto=context, fuentes=source_for(conn, f'e-{building_id}'),
                         acciones=[Accion(tipo='ficha', etiqueta='Consultar ambientes', ficha=f'e-{building_id}')],
                         intencion='inventario')
    summary = f"{building['nombre']} tiene {len(rows)} ambientes registrados"
    if floor is not None:
        summary += f" para el piso {floor}"
    if rows:
        summary += ": " + ", ".join(readable_name(row["nombre"]) for row in rows[:4])
        if len(rows) > 4:
            summary += " y otros"
        if any(row["piso_simulado"] for row in rows):
            summary += ". La distribución por piso requiere validación"
    return Respuesta(texto=summary + ".", contexto=context, fuentes=source_for(conn, f'e-{building_id}'),
                     acciones=[Accion(tipo="ficha", etiqueta="Consultar ambientes", ficha=f"e-{building_id}")],
                     intencion='inventario')


def respond(conn: Connection, request: Consulta, *, interpreter=None) -> Respuesta:
    answer, eligible = hybrid_response(conn, request, allow_local_model=interpreter is None)
    if interpreter and eligible:
        proposal = interpreter(request.mensaje)
        if proposal:
            return apply_interpretation(conn, request, request.contexto.model_copy(), proposal) or answer
    return answer


def hybrid_response(conn: Connection, request: Consulta, *, allow_local_model=False):
    if sensitive_request(normalize(request.mensaje)):
        return Respuesta(texto='Puedo consultar información pública del Campus I. Las credenciales, las operaciones administrativas y los comandos quedan fuera de Mimi.',
                         contexto=Contexto(), intencion='fuera_ambito'), False
    answer = _respond(conn, request, allow_model=allow_local_model)
    if answer.intencion == 'buscar':
        answer.intencion = classify(request)
    needs_origin = (answer.contexto.pendiente == 'origen_itinerario'
                    and answer.contexto.parada and answer.contexto.destino)
    eligible = not needs_origin and not answer.fuentes and not answer.acciones and answer.distancia_m is None and (
        answer.intencion not in ('saludo', 'agradecimiento', 'despedida', 'ayuda')
    )
    return answer, eligible


def _respond(conn: Connection, request: Consulta, *, allow_model=True) -> Respuesta:
    context = request.contexto.model_copy()
    plain = normalize_dialogue(request.mensaje)
    parsed = interpret(plain)
    intent = classify(request)
    if intent in ('saludo', 'ayuda'):
        welcome = '¡Hola! Soy Mimi. ' if intent == 'saludo' else ''
        return Respuesta(texto=welcome + 'Puedo encontrar lugares, aulas, rutas y avisos del Campus I. ¿Qué necesitas?', contexto=context)
    if intent in ('agradecimiento', 'despedida'):
        return Respuesta(texto='¡De nada! Si necesitas orientarte en el campus, aquí estoy.' if intent == 'agradecimiento' else
                         '¡Hasta luego! Que tengas un buen día.', contexto=context)
    if context.pendiente == 'edificio_inventario' and intent in ('buscar', 'ubicacion'):
        row, _ = resolve(conn, plain)
        if row and row['tipo'] != 'ambiente':
            context.edificio = row['edificio_id']
            context.destino = row['ubicaciones_fid'][0] if len(row['ubicaciones_fid']) == 1 else None
            pending = context.consulta_pendiente or 'ambientes'
            return inventory(conn, context, pending)
    if intent == 'inventario' and plain.endswith(' salones'):
        return inventory(conn, context, 'salones de ' + plain.removesuffix(' salones'))
    if intent == 'inventario':
        return inventory(conn, context, plain)
    if (context.edificio or context.destino) and re.fullmatch(
            r'(?:y )?(?:que )?(?:aulas|salones|ambientes)(?: hay)? (?:en |del )(?:el )?(?:primer[oa]?|segundo|tercer[oa]?|cuarto|quinto|sexto)(?: piso)?', plain):
        return inventory(conn, context, plain)
    if not plain:
        return Respuesta(texto="Escribe un lugar o una pregunta sobre el campus.", contexto=context)
    if re.fullmatch(r'(?:cambia de tema(?: hacia otro lugar)?|empecemos de nuevo|olvida (?:lo anterior|el contexto))', plain):
        return Respuesta(texto='¿Qué otro lugar del Campus I quieres consultar?', contexto=Contexto())
    if via := re.fullmatch(r'(?:quiero ir|voy|como llego|necesito llegar) (?:al|a) (.+?) pasando por (.+)', plain):
        return plan_via(conn, context, request, *via.groups())
    if context.pendiente == 'origen_itinerario' and context.parada and context.destino and intent in ('buscar', 'ubicacion', 'origen'):
        first = re.sub(r'^(?:estoy en|desde|salgo de|parto de) ', '', plain)
        middle = catalogo.location(conn, context.parada)
        last = catalogo.location(conn, context.destino)
        if middle and last:
            return itinerary(conn, context, (first, middle['nombre'], last['nombre']))
    trip = measured_trip(plain)
    if trip:
        measure, places = trip
        if places and all(places):
            answer = itinerary(conn, context, places)
            answer.intencion = measure
            return answer
        if places:
            origin, destination = places
            term = origin or destination
            row, options = resolve(conn, term, 'ubicacion')
            if not row:
                return Respuesta(texto='¿A qué lugar del campus te refieres?', contexto=context,
                                 acciones=choices(options, 'Distancia desde ' if origin else 'Distancia hasta '),
                                 intencion=measure)
            if origin:
                context.origen = row['id']
            else:
                context.destino = row['id']
            return described_route(conn, context, request.gps, request.origen_preferido)
        if context.destino:
            if 'me falta' in plain and request.gps:
                return described_route(conn, context.model_copy(update={'origen': None}), request.gps)
            answer = described_route(conn, context, request.gps, request.origen_preferido)
            if 'me falta' in plain and answer.distancia_m is not None:
                answer.texto += ' La cifra corresponde al trayecto consultado.'
            return answer
        return Respuesta(texto='¿A qué lugar quieres llegar?', contexto=context.model_copy(update={'pendiente': 'destino_ruta'}))
    if route := (legs_from_text(plain) or ((combo.groups()) if (combo := compound_origin(plain)) else ())):
        return itinerary(conn, context, route)
    if start := re.fullmatch(r'(?:como (?:llego|llegar)|ruta) desde (?!aqui\b)(?!.+ (?:hasta|hacia|a) )(.+)', plain):
        row, options = resolve(conn, start[1], 'ubicacion')
        if not row:
            return Respuesta(texto='¿Cuál es tu punto de partida?', contexto=context,
                             acciones=choices(options, 'Cómo llego desde '))
        context.origen = row['id']
        return described_route(conn, context)
    if stops := re.search(r'\b(?:lugares|paradas)\b.*\bantes de llegar (?:a|al) (.+)', plain):
        destination, options = resolve(conn, stops[1], 'ubicacion')
        if destination:
            context.destino = destination['id']
            context.origen = context.origen or request.origen_preferido
            return suggest_stops(conn, context)
        return Respuesta(texto='¿A qué lugar del campus quieres llegar?', contexto=context,
                         acciones=choices(options, 'Qué lugares puedo visitar antes de llegar a '))
    room = numbered_room(conn, context, plain)
    if room:
        return room
    if re.search(r'\b(?:el|al) mas cercan[oa]\b', plain) and context.cercano and not re.search(r'\b(?:cerca de|bano|biblioteca|comedor|servicio)\b', plain):
        selected = Contexto(origen=context.origen_cercano, destino=context.cercano, referencia=context.cercano)
        answer = described_route(conn, selected, request.gps)
        answer.contexto = context.model_copy(update={'destino': selected.destino, 'origen': selected.origen,
            'herramienta': selected.herramienta, 'pendiente': selected.pendiente})
        return answer
    if re.fullmatch(r'(?:y )?cuanto (?:camino|tengo que caminar|hay que caminar)', plain) and context.destino:
        return described_route(conn, context, request.gps, request.origen_preferido)
    if re.search(r'\b(?:(?:info|informacion) (?:de|del|sobre)|descripcion (?:de|del)|referencia (?:de|del)|que ofrece)\b', plain):
        return explain(conn, context, plain)
    if joins := re.fullmatch(r'(.+?) y (.+)', plain):
        left, left_options = resolve(conn, joins[1], 'ubicacion')
        right, right_options = resolve(conn, joins[2], 'ubicacion')
        if left and right and not left_options and not right_options and left['id'] != right['id']:
            return Respuesta(texto='¿Quieres consultar una ficha o calcular una ruta? Si quieres caminar, elige el sentido.',
                             contexto=context, acciones=[
                                 Accion(tipo='ficha', etiqueta=left['nombre'], ficha=ficha(left)),
                                 Accion(tipo='ficha', etiqueta=right['nombre'], ficha=ficha(right)),
                                 Accion(tipo='elegir', etiqueta='Ruta en el orden indicado', mensaje=f"Desde {left['nombre']} hasta {right['nombre']}"),
                                 Accion(tipo='elegir', etiqueta='Ruta en sentido inverso', mensaje=f"Desde {right['nombre']} hasta {left['nombre']}"),
                             ])
    if re.search(r'\b(?:cerca|cercan[oa]s?|proxim[oa]s?)\b|\b(?:50|100|200|300) metros\b', plain):
        return nearby(conn, context, gps=request.gps, plain=plain)
    if re.search(r'\b(?:banos?|servicios higienicos|avisos)\b.*\bpor (?:ahi|aca|aqui)\b', plain):
        relative = bool(context.referencia or context.destino) and not request.gps
        query = re.sub(r'\bpor (?:ahi|aca|aqui)\b', 'cerca de ahi' if relative else 'cerca de mi', plain)
        answer = nearby(conn, context, gps=request.gps, plain=query)
        answer.intencion = 'cercania'
        return answer
    if parsed.intent == "avisos":
        ready = conn.execute("SELECT to_regclass('campusia.avisos_vigentes') AS view").fetchone()["view"]
        rows = conn.execute("SELECT titulo FROM campusia.avisos_vigentes ORDER BY publicado DESC LIMIT 4").fetchall() if ready else []
        message = "Avisos institucionales vigentes: " + ", ".join(row["titulo"] for row in rows) if rows else "No hay avisos institucionales vigentes."
        return Respuesta(texto=message, contexto=context, acciones=[Accion(tipo="avisos", etiqueta="Abrir avisos")])
    if re.search(r"\bmi (?:salon|aula)\b", plain):
        return Respuesta(texto="¿Tienes el código o el nombre de tu salón?", contexto=context)

    origin_match = re.fullmatch(r"(?:(?:estoy|toy) (?:en|por)|(?:y )?desde(?! aqui\b)|(?:parto|salgo) de) (.+)", plain)
    target = location_subject(plain)
    origin_term = parsed.origin
    explicit_route = re.fullmatch(r'(?:(?:como (?:llego|llegar)|(?:muestrame )?(?:la )?ruta) )desde (?!aqui\b)(.+?) (?:hasta|hacia|a) (.+)', plain)
    if explicit_route:
        origin_term, target = explicit_route.groups()
    elif origin_term:
        target = re.split(r"\bcomo (?:llego|llegar)\b", plain, maxsplit=1)[1].strip()
    elif origin_match:
        origin_term = origin_match.group(1)
        target = ""
    elif context.pendiente in ("origen_ruta", "origen_cercania") and parsed.intent == "buscar":
        origin_term = plain
        target = ""

    if origin_term:
        previous = context.pendiente
        origin, options = resolve(conn, origin_term, "ubicacion")
        if options:
            return Respuesta(texto="¿Cuál de estos lugares es tu punto de partida?",
                             contexto=context, acciones=choices(options, "Estoy en "))
        if not origin:
            return Respuesta(texto="No encontré ese origen. ¿Desde qué ubicación del campus partes?", contexto=context)
        context.origen = origin["id"]
        if not target:
            if previous == "origen_cercania":
                if context.consulta_pendiente:
                    pending = re.split(r'\bcerca (?:de|del)\b', context.consulta_pendiente, maxsplit=1)[0]
                    return nearby(conn, context, plain=pending)
                return nearby(conn, context)
            if context.destino:
                if context.consulta_pendiente == 'paradas':
                    return suggest_stops(conn, context)
                return described_route(conn, context, request.gps, request.origen_preferido)
            context.pendiente = previous
            return Respuesta(texto=f"Tomaré {origin['nombre']} como origen. ¿A dónde quieres ir?", contexto=context)

    if parsed.intent == "cercania":
        return nearby(conn, context if context.origen or not request.origen_preferido else
                      context.model_copy(update={'origen': request.origen_preferido}))

    needs_route = parsed.intent in ("ruta", "tiempo", "distancia") or context.pendiente == "destino_ruta"
    if parsed.intent in ("tiempo", "distancia"):
        target = re.sub(r"\b(?:cuanto|demoro|tardo|tiempo|caminando|caminar|pie|distancia|metros|falta)\b", "", target).strip()
    if not interpret(target).terms:
        if needs_route:
            return described_route(conn, context, request.gps, request.origen_preferido)
        return Respuesta(texto="¿Qué lugar o ambiente del campus quieres encontrar?", contexto=context)

    interior = room_lookup(conn, context, target)
    row, options = interior if interior is not None else resolve(conn, target)
    if options:
        if needs_route:
            context.pendiente = "destino_ruta"
        return Respuesta(texto="Encontré varias coincidencias. ¿Cuál buscas?",
                         contexto=context, acciones=choices(options))
    if not row:
        if parsed.intent in ('buscar', 'ubicacion') and any(key.startswith('@') for key in features(target)):
            semantic = knowledge.retrieve(conn, target)
            if len(semantic) == 1:
                return explain(conn, context, semantic[0].titulo)
        if interior is not None:
            actions = [Accion(tipo='ficha', etiqueta='Consultar ambientes', ficha=f'e-{context.edificio}')] if context.edificio else []
            return Respuesta(texto='No encontré ese ambiente en el inventario. Puedes indicar el edificio o probar con el código registrado.',
                             contexto=context, acciones=actions, intencion='ambiente')
        proposal = interpret_local(request.mensaje) if allow_model else None
        if proposal and (answer := apply_interpretation(conn, request, context, proposal)):
            return answer
        if target != plain or parsed.intent == 'ubicacion':
            return Respuesta(texto="No encontré una coincidencia en el catálogo. ¿Puedes indicar otro nombre, alias o código?",
                             contexto=context, intencion='ubicacion')
        return Respuesta(texto="No pude identificar qué necesitas consultar. ¿Buscas un lugar, una ruta o información de un edificio?",
                         contexto=context, intencion='no_comprendida')
    fids = row["ubicaciones_fid"]
    detail = Accion(tipo="ficha", etiqueta="Ver ficha", ficha=ficha(row))
    context.destino = fids[0] if len(fids) == 1 else None
    context.edificio = row["edificio_id"]
    context.pendiente = None
    context.referencia = context.destino
    context.herramienta = 'catalogo'
    if len(fids) > 1:
        options = [catalogo.location(conn, fid) for fid in fids]
        return Respuesta(texto=f"{row['nombre']} tiene varios puntos de llegada. ¿Cuál prefieres?",
                         contexto=context, acciones=[detail, *[
                             Accion(tipo="elegir", etiqueta=place["nombre"], mensaje="Cómo llego a " + place["nombre"])
                             for place in options if place and place["nombre"]
                         ]])
    if needs_route and context.destino:
        reply = described_route(conn, context, request.gps, request.origen_preferido)
        if row['tipo'] == 'ambiente':
            for action in reply.acciones:
                if action.tipo == 'ruta':
                    action.ficha = detail.ficha
        reply.acciones.insert(0, detail)
        return reply
    if row["tipo"] == "ambiente":
        text = f"{readable_name(row['nombre'])} figura en {readable_name(row['edificio_nombre'])}."
        if row['piso'] is not None:
            text += f" Piso {row['piso']} del inventario" + (' (referencial).' if row['piso_simulado'] else '.')
    else:
        place = catalogo.location(conn, context.destino) if context.destino else None
        reference = usable_reference(place.get('referencia')) if place else None
        notes = (reference or (place.get('descripcion') or '').strip()) if place else ''
        text = f"{readable_name(row['nombre'])}. {notes}".strip()
        if not reference:
            text += (' La ficha no incluye una referencia física. Puedes verla en el mapa desde la ficha.'
                     if place else ' El catálogo no registra una ubicación en el mapa para este edificio.')
    if context.destino:
        return Respuesta(intencion='ambiente' if row['tipo'] == 'ambiente' else 'buscar', texto=text, contexto=context, fuentes=source_for(conn, detail.ficha), acciones=[detail, route_action(context)])
    return Respuesta(texto=text + " Aún no tiene un punto de llegada registrado.",
                     contexto=context, fuentes=source_for(conn, detail.ficha), acciones=[detail])


def room_lookup(conn, context, target):
    request = normalize_dialogue(target)
    explicit = re.search(r'\b(?:aula|salon|laboratorio|lab|ambiente)\s+(.+)', request)
    term = explicit[1] if explicit else request
    code = re.search(r'\b([a-z]{1,6})\s*0*(\d{1,3})$', term)
    if not explicit and not code:
        return None
    if code:
        compact = code[1] + str(int(code[2]))
        matches = []
        for _, row in candidates(conn, code[1] + '-' + code[2], 'ambiente'):
            suffix = re.search(r'\b([a-z]{1,6})\s*0*(\d{1,3})$', normalize(row['nombre']))
            if suffix and suffix[1] + str(int(suffix[2])) == compact:
                matches.append(row)
        scoped = [row for row in matches if row['edificio_id'] == context.edificio]
        matches = scoped or matches
        if matches:
            return (matches[0], []) if len(matches) == 1 else (None, matches[:4])
    return resolve(conn, term, 'ambiente') if explicit else None


def plan_via(conn, context, request, target, via):
    terms = [re.sub(r'^(?:la|el) ', '', term) for term in (target, via)]
    destination, options = resolve(conn, terms[0], 'ubicacion')
    stop, stop_options = resolve(conn, terms[1], 'ubicacion')
    if not destination or not stop:
        actions = [
            Accion(tipo='elegir', etiqueta=row['nombre'], mensaje=(
                f"Quiero ir a {row['nombre']} pasando por {terms[1]}" if not destination
                else f"Quiero ir a {terms[0]} pasando por {row['nombre']}"))
            for row in (options if not destination else stop_options)
        ]
        return Respuesta(texto='¿Cuál es el destino final?' if not destination else '¿En qué lugar quieres hacer la parada?',
                         contexto=context, acciones=actions, intencion='ruta')
    if origin := context.origen or request.origen_preferido:
        place = catalogo.location(conn, origin)
        if place:
            return itinerary(conn, context, (place['nombre'], stop['nombre'], destination['nombre']))
    if request.gps:
        first = described_route(conn, Contexto(destino=stop['id']), request.gps)
        last = described_route(conn, Contexto(origen=stop['id'], destino=destination['id']))
        if first.distancia_m is not None and last.distancia_m is not None:
            context.destino, context.parada = destination['id'], stop['id']
            context.pendiente = None
            context.herramienta = 'ruta'
            total = round(first.distancia_m + last.distancia_m, 2)
            return Respuesta(texto=f"Tramo 1. {first.texto} Tramo 2. {last.texto} Total sobre la red peatonal: {total:.2f} m.",
                             contexto=context, acciones=first.acciones + last.acciones, distancia_m=total, intencion='ruta')
    context.destino, context.parada = destination['id'], stop['id']
    context.pendiente = 'origen_itinerario'
    return Respuesta(texto=f"Para ir a {destination['nombre']} pasando por {stop['nombre']}, ¿desde qué lugar del campus partes?",
                     contexto=context, intencion='ruta')


def apply_interpretation(conn, request, context, proposal):
    social = {'saludo': 'Hola', 'agradecimiento': 'Gracias', 'despedida': 'Hasta luego', 'ayuda': 'Qué puedes hacer'}
    if proposal.intent in social and not proposal.target:
        message = social[proposal.intent]
    elif proposal.intent in ('ubicacion', 'ambiente', 'descripcion') and proposal.target:
        kind = 'ambiente' if proposal.intent == 'ambiente' else None
        row, options = resolve(conn, proposal.target, kind)
        if not row and not options:
            return None
        message = ('Información de ' if proposal.intent == 'descripcion' else 'Dónde está ') + proposal.target
    elif proposal.intent == 'ruta' and proposal.target and proposal.via:
        if proposal.origin:
            return itinerary(conn, context, (proposal.origin, proposal.via, proposal.target))
        return plan_via(conn, context, request, proposal.target, proposal.via)
    elif proposal.intent in ('ruta', 'tiempo') and proposal.target:
        if proposal.origin:
            answer = itinerary(conn, context, (proposal.origin, proposal.target))
        else:
            row, options = resolve(conn, proposal.target, 'ubicacion')
            if options:
                return Respuesta(texto='¿A cuál de estos lugares quieres llegar?', contexto=context,
                                 acciones=choices(options, 'Cómo llego a '), intencion='ruta')
            if not row:
                return None
            context.destino = row['id']
            answer = described_route(conn, context, request.gps, request.origen_preferido)
        answer.intencion = proposal.intent
        return answer
    elif proposal.intent in ('inventario', 'pisos') and (proposal.target or context.edificio):
        if proposal.target:
            row, options = resolve(conn, proposal.target)
            if not row or options or row['tipo'] == 'ambiente':
                return None
            context.edificio = row['edificio_id']
            context.destino = row['ubicaciones_fid'][0] if len(row['ubicaciones_fid']) == 1 else None
        floor = proposal.floor
        plain = normalize(request.mensaje)
        floor_words = {1: 'primer(?:o)?', 2: 'segundo', 3: 'tercer(?:o)?', 4: 'cuarto', 5: 'quinto', 6: 'sexto'}
        if floor and not re.search(r'\b(?:' + str(floor) + '|' + floor_words.get(floor, str(floor)) + r')\b', plain):
            return None
        query = 'pisos' if proposal.intent == 'pisos' else f'piso {floor}' if floor else 'ambientes'
        answer = inventory(conn, context, query)
        answer.intencion = 'inventario'
        return answer
    else:
        return None
    if normalize(message) == normalize(request.mensaje):
        return None
    answer = _respond(conn, request.model_copy(update={'mensaje': message, 'contexto': context}), allow_model=False)
    if answer.intencion == 'buscar':
        answer.intencion = proposal.intent
    return answer
