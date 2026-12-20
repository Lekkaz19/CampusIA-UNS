"""Casos de uso y respuestas fundamentadas, independientes de HTTP y SQL."""
import re

from backend.modules.catalogo.lenguaje import interpret, normalize
from backend.modules.mimi.contracts import Accion, CampusTools, Consulta, Respuesta
from backend.modules.mimi.dialogo import compound_origin, legs_from_text, location_subject, measured_trip, normalize_dialogue, social_intent
from backend.modules.mimi.recuperacion import features
from backend.modules.proximidad.service import NearbyNotices
from backend.modules.mimi.entities import candidates, choices, ficha, readable_name, resolve, source_for, usable_reference
from backend.modules.mimi.route_cases import described_route, route_action, suggest_stops


def explain(tools: CampusTools, context, plain):
    term = re.sub(r'\b(?:que|cual|dime|dame|info|informacion|descripcion|referencia|sobre|del|de|el|la|es|ofrece|tiene)\b', ' ', plain)
    term = ' '.join(term.split())
    row, options = resolve(tools, term, 'ubicacion') if term else (None, [])
    if options:
        return Respuesta(texto='¿De cuál de estos lugares quieres información?', contexto=context,
                         acciones=choices(options, 'Información de '))
    key = ficha(row) if row else ('u-' + str(context.destino) if not term and context.destino else None)
    fragments = tools.retrieve(term, ficha=key)
    if not fragments:
        return Respuesta(texto='No encontré información verificable sobre ese lugar en el catálogo.', contexto=context)
    fragment = fragments[0]
    if not key and len(fragments) > 1:
        public = set().union(*(features(doc.titulo).keys() for doc in fragments))
        terms = sorted(set(features(term)).intersection(public))
        selected = tools.choose_public_fragment(terms, fragments)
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


def numbered_room(tools: CampusTools, context, plain):
    code = re.search(r'\b(?:aula|salon) (sistemas|sist) (\d{1,2})\b', plain)
    if not code:
        return None
    place, _ = resolve(tools, code[1], 'ubicacion')
    if not place:
        return None
    location = tools.location(place['id'])
    matches = [(building, room) for building in location['edificios_ids']
               for room in tools.rooms(building)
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
    return Respuesta(texto=text + ' La ruta llega al exterior del edificio.', contexto=context, fuentes=source_for(tools, key),
                     acciones=[Accion(tipo='ficha', etiqueta='Ver ambiente', ficha=key),
                              Accion(tipo='ruta', etiqueta='Mostrar ruta', destino=place['id'], origen=context.origen, ficha=key)])


def nearby(tools: CampusTools, context, *, gps=None, plain='', gps_outside=False):
    reference = context.origen
    term = re.search(r'\bcerca (?:de|del) (.+)$', plain)
    if term and term[1] in ('ahi', 'alli', 'ese lugar', 'esa ubicacion'):
        reference, gps = context.referencia or context.destino or context.origen, None
    elif term and term[1] not in ('mi', 'aqui', 'mi ubicacion'):
        name = re.sub(r'^(?:la|el) ', '', term[1])
        row, alternatives = resolve(tools, re.sub(r'\s+(?:a|en|dentro de) (?:50|100|200|300) (?:m|metros)$', '', name), 'ubicacion')
        if not row:
            return Respuesta(texto='Elige una referencia del campus para consultar proximidad.', contexto=context,
                             acciones=choices(alternatives, 'Qué hay cerca de ') or [Accion(tipo='cercanos', etiqueta='Cerca de mí')])
        reference, gps = row['id'], None
    screen = Accion(tipo='cercanos', etiqueta='Ver lugares cercanos', origen=reference)
    if not gps and (not reference or not tools.location(reference)):
        context.pendiente = "origen_cercania"
        context.consulta_pendiente = plain[:200] or None
        return Respuesta(texto=("Tu GPS está fuera del Campus I. " if gps_outside else "") +
                         "¿Desde qué lugar del campus quieres buscar cerca?", contexto=context)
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
    response = tools.nearby(payload, notices=reports)
    if response['estado'] != 'ok':
        context.pendiente = 'origen_cercania'
        return Respuesta(texto='No tengo una posición válida para buscar cerca. Elige una referencia del campus.',
                         contexto=context, acciones=[screen])
    rows = response['resultados'] if reports else sorted(response['resultados'], key=lambda row: row['distancia_m'])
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
    actions = [Accion(tipo='ruta' if row['ruta_disponible'] and (gps or row['fid'] != reference) else 'ficha', etiqueta=row['nombre'] or 'Ver lugar',
        origen=None if gps else reference, origen_gps=bool(gps), destino=row['fid'], ficha=f"u-{row['fid']}") for row in rows]
    if re.search(r'\b(?:llevame|como llego|quiero ir)\b', plain) and re.search(r'\bmas cercan[oa]\b', plain):
        if candidate := next((row for row in rows if row['ruta_disponible'] and (gps or row['fid'] != reference)), None):
            context.destino = candidate['fid']
            context.origen = None if gps else reference
            return described_route(tools, context, gps)
    place = tools.location(reference) if reference and not gps else None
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


def inventory(tools: CampusTools, context, plain):
    count_floors = asks_floor_count(plain)
    building_term = re.search(r'\b(?:salones|aulas|ambientes|pisos) (?:hay en |tiene |de |del |en )?(.+)$', plain)
    if building_term and not re.match(r'^(?:tiene$|en |hay |tiene en )', building_term[1]):
        row, options = resolve(tools, building_term[1])
        if options:
            return Respuesta(texto='¿De qué edificio quieres consultar el inventario?',
                             contexto=context, acciones=choices(options, 'Ambientes de '), intencion='inventario')
        if row:
            context.edificio = row['edificio_id']
            context.destino = row['ubicaciones_fid'][0] if len(row['ubicaciones_fid']) == 1 else None
    building_id = context.edificio
    if not building_id and context.destino:
        place = tools.location(context.destino)
        ids = place["edificios_ids"] if place else []
        if len(ids) == 1:
            building_id = ids[0]
        elif len(ids) > 1:
            return Respuesta(texto="¿En cuál de estos edificios quieres consultar ambientes?", contexto=context,
                             acciones=[Accion(tipo="ficha", etiqueta=b["nombre"], ficha=f"e-{b['id']}")
                                       for id in ids if (b := tools.building(id))], intencion='inventario')
    building = tools.building(building_id) if building_id else None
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
    rows = [row for row in tools.rooms(building_id) if floor is None or row["piso"] == floor]
    context.edificio = building_id
    context.herramienta = 'inventario'
    context.pendiente = context.consulta_pendiente = None
    if count_floors:
        floors = tools.floors(building_id)
        return Respuesta(texto=f"{building['nombre']} tiene {len(floors)} pisos registrados. La distribución es referencial.",
                         contexto=context, fuentes=source_for(tools, f'e-{building_id}'),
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
    return Respuesta(texto=summary + ".", contexto=context, fuentes=source_for(tools, f'e-{building_id}'),
                     acciones=[Accion(tipo="ficha", etiqueta="Consultar ambientes", ficha=f"e-{building_id}")],
                     intencion='inventario')


def room_lookup(tools: CampusTools, context, target):
    request = normalize_dialogue(target)
    explicit = re.search(r'\b(?:aula|salon|laboratorio|lab|ambiente)\s+(.+)', request)
    term = explicit[1] if explicit else request
    code = re.search(r'\b([a-z]{1,6})\s*0*(\d{1,3})$', term)
    if not explicit and not code:
        return None
    if code:
        compact = code[1] + str(int(code[2]))
        matches = []
        for _, row in candidates(tools, code[1] + '-' + code[2], 'ambiente'):
            suffix = re.search(r'\b([a-z]{1,6})\s*0*(\d{1,3})$', normalize(row['nombre']))
            if suffix and suffix[1] + str(int(suffix[2])) == compact:
                matches.append(row)
        scoped = [row for row in matches if row['edificio_id'] == context.edificio]
        matches = scoped or matches
        if matches:
            return (matches[0], []) if len(matches) == 1 else (None, matches[:4])
    return resolve(tools, term, 'ambiente') if explicit else None


def social_reply(intent, context):
    if intent == 'identidad':
        return Respuesta(texto='Soy Mimi, el asistente de CampusIA. Puedo orientarte en el Campus I.',
                         contexto=context, intencion=intent)
    if intent in ('saludo', 'ayuda'):
        welcome = '¡Hola! Soy Mimi. ' if intent == 'saludo' else ''
        return Respuesta(texto=welcome + 'Puedo encontrar lugares, aulas, rutas y avisos del Campus I. ¿Qué necesitas?', contexto=context)
    if intent in ('agradecimiento', 'despedida'):
        return Respuesta(texto='¡De nada! Si necesitas orientarte en el campus, aquí estoy.' if intent == 'agradecimiento' else
                         '¡Hasta luego! Que tengas un buen día.', contexto=context)


def inventory_reply(tools: CampusTools, context, plain, intent):
    if context.pendiente == 'edificio_inventario' and intent in ('buscar', 'ubicacion'):
        row, _ = resolve(tools, plain)
        if row and row['tipo'] != 'ambiente':
            context.edificio = row['edificio_id']
            context.destino = row['ubicaciones_fid'][0] if len(row['ubicaciones_fid']) == 1 else None
            pending = context.consulta_pendiente or 'ambientes'
            return inventory(tools, context, pending)
    if intent == 'inventario' and plain.endswith(' salones'):
        return inventory(tools, context, 'salones de ' + plain.removesuffix(' salones'))
    if intent == 'inventario':
        return inventory(tools, context, plain)
    if (context.edificio or context.destino) and re.fullmatch(
            r'(?:y )?(?:que )?(?:aulas|salones|ambientes)(?: hay)? (?:en |del )(?:el )?(?:primer[oa]?|segundo|tercer[oa]?|cuarto|quinto|sexto)(?: piso)?', plain):
        return inventory(tools, context, plain)


def knowledge_reply(tools: CampusTools, context, plain):
    if re.fullmatch(
        r'(?:que servicios (?:tiene(?: el campus(?: i)?)?|hay(?: en el campus(?: i)?)?|ofrece(?: el campus(?: i)?)?)'
        r'|(?:servicios|lista de servicios) (?:del|en el) campus(?: i)?)', plain,
    ):
        places = [row for row in tools.locations() if row.get('nombre') and
                  normalize(row.get('categoria') or '') in ('servicio', 'sanitario')]
        if not places:
            return Respuesta(texto='El catálogo del Campus I no tiene servicios registrados para mostrar.',
                             contexto=context, intencion='servicios')
        names = '; '.join(readable_name(row['nombre']) for row in places)
        return Respuesta(texto=f'En el Campus I, el catálogo registra estos servicios: {names}.',
                         contexto=context, intencion='servicios', acciones=[
                             Accion(tipo='ficha', etiqueta=readable_name(row['nombre']), ficha=f'u-{row["fid"]}')
                             for row in places[:6]
                         ])
    if re.search(r'\b(?:(?:info|informacion) (?:de|del|sobre)|descripcion (?:de|del)|referencia (?:de|del)|que ofrece)\b', plain):
        return explain(tools, context, plain)
    if joins := re.fullmatch(r'(.+?) y (.+)', plain):
        left, left_options = resolve(tools, joins[1], 'ubicacion')
        right, right_options = resolve(tools, joins[2], 'ubicacion')
        if left and right and not left_options and not right_options and left['id'] != right['id']:
            return Respuesta(texto='¿Quieres consultar una ficha o calcular una ruta? Si quieres caminar, elige el sentido.',
                             contexto=context, acciones=[
                                 Accion(tipo='ficha', etiqueta=left['nombre'], ficha=ficha(left)),
                                 Accion(tipo='ficha', etiqueta=right['nombre'], ficha=ficha(right)),
                                 Accion(tipo='elegir', etiqueta='Ruta en el orden indicado', mensaje=f"Desde {left['nombre']} hasta {right['nombre']}"),
                                 Accion(tipo='elegir', etiqueta='Ruta en sentido inverso', mensaje=f"Desde {right['nombre']} hasta {left['nombre']}"),
                             ])


def nearby_or_notice_reply(tools: CampusTools, request, context, plain, parsed):
    if re.search(r'\b(?:cerca|cercan[oa]s?|proxim[oa]s?)\b|\b(?:50|100|200|300) metros\b', plain):
        return nearby(tools, context.model_copy(update={'origen': context.origen or request.origen_preferido}),
                      gps=None if context.origen or request.origen_preferido else request.gps,
                      plain=plain, gps_outside=request.gps_fuera)
    if re.search(r'\b(?:banos?|servicios higienicos|avisos)\b.*\bpor (?:ahi|aca|aqui)\b', plain):
        relative = bool(context.referencia or context.destino) and not request.gps
        query = re.sub(r'\bpor (?:ahi|aca|aqui)\b', 'cerca de ahi' if relative else 'cerca de mi', plain)
        answer = nearby(tools, context, gps=request.gps, plain=query)
        answer.intencion = 'cercania'
        return answer
    if parsed.intent == "avisos":
        rows = tools.current_notices()
        message = "Avisos institucionales vigentes: " + ", ".join(row["titulo"] for row in rows) if rows else "No hay avisos institucionales vigentes."
        return Respuesta(texto=message, contexto=context, acciones=[Accion(tipo="avisos", etiqueta="Abrir avisos")])
    if re.search(r"\bmi (?:salon|aula)\b", plain):
        return Respuesta(texto="¿Tienes el código o el nombre de tu salón?", contexto=context)


def lookup_reply(tools: CampusTools, request, context, plain, parsed, on_unresolved):
    origin_match = re.fullmatch(r"(?:(?:estoy|toy) (?:en|por)|(?:y )?desde(?! aqui\b)|(?:parto|salgo) de) (.+)", plain)
    target = location_subject(plain)
    if context.pendiente == "destino_ruta":
        target = re.sub(r"^(?:a (?:la |el )?|al |hacia (?:la |el )?|hasta (?:la |el )?)", "", target)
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
        origin, options = resolve(tools, origin_term, "ubicacion")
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
                    return nearby(tools, context, plain=pending)
                return nearby(tools, context)
            if context.destino:
                if context.consulta_pendiente == 'paradas':
                    return suggest_stops(tools, context)
                return described_route(tools, context, request.gps, request.origen_preferido, gps_outside=request.gps_fuera)
            context.pendiente = previous
            return Respuesta(texto=f"Tomaré {origin['nombre']} como origen. ¿A dónde quieres ir?", contexto=context)

    if parsed.intent == "cercania":
        return nearby(tools, context if context.origen or not request.origen_preferido else
                      context.model_copy(update={'origen': request.origen_preferido}))

    needs_route = parsed.intent in ("ruta", "tiempo", "distancia") or context.pendiente == "destino_ruta"
    if parsed.intent in ("tiempo", "distancia"):
        target = re.sub(r"\b(?:cuanto|demoro|tardo|tiempo|caminando|caminar|pie|distancia|metros|falta)\b", "", target).strip()
    if not interpret(target).terms:
        if needs_route:
            return described_route(tools, context, request.gps, request.origen_preferido, gps_outside=request.gps_fuera)
        return Respuesta(texto="¿Qué lugar o ambiente del campus quieres encontrar?", contexto=context)

    interior = room_lookup(tools, context, target)
    if interior is not None:
        row, options = interior
    else:
        row, options = resolve(tools, target, 'ubicacion') if needs_route else (None, [])
        if not row and not options:
            row, options = resolve(tools, target)
    if options:
        if needs_route:
            context.pendiente = "destino_ruta"
        return Respuesta(texto="Encontré varias coincidencias. ¿Cuál buscas?",
                         contexto=context, acciones=choices(options))
    if not row:
        if parsed.intent in ('buscar', 'ubicacion') and any(key.startswith('@') for key in features(target)):
            semantic = tools.retrieve(target)
            if len(semantic) == 1:
                return explain(tools, context, semantic[0].titulo)
        if interior is not None:
            actions = [Accion(tipo='ficha', etiqueta='Consultar ambientes', ficha=f'e-{context.edificio}')] if context.edificio else []
            return Respuesta(texto='No encontré ese ambiente en el inventario. Puedes indicar el edificio o probar con el código registrado.',
                             contexto=context, acciones=actions, intencion='ambiente')
        if on_unresolved and (answer := on_unresolved(context)):
            return answer
        if target != plain or parsed.intent == 'ubicacion':
            return Respuesta(texto="No encontré una coincidencia en el catálogo. ¿Puedes indicar otro nombre, alias o código?",
                             contexto=context, intencion='ubicacion')
        return Respuesta(texto="No pude identificar qué necesitas consultar. ¿Buscas un lugar, una ruta o información de un edificio?",
                         contexto=context, intencion='no_comprendida')
    return present_place(tools, request, context, row, needs_route)


def present_place(tools: CampusTools, request, context, row, needs_route):
    fids = row["ubicaciones_fid"]
    detail = Accion(tipo="ficha", etiqueta="Ver ficha", ficha=ficha(row))
    context.destino = fids[0] if len(fids) == 1 else None
    context.edificio = row["edificio_id"]
    context.pendiente = None
    context.referencia = context.destino
    context.herramienta = 'catalogo'
    if len(fids) > 1:
        options = [tools.location(fid) for fid in fids]
        return Respuesta(texto=f"{row['nombre']} tiene varios puntos de llegada. ¿Cuál prefieres?",
                         contexto=context, acciones=[detail, *[
                             Accion(tipo="elegir", etiqueta=place["nombre"], mensaje="Cómo llego a " + place["nombre"])
                             for place in options if place and place["nombre"]
                         ]])
    if needs_route and context.destino:
        reply = described_route(tools, context, request.gps, request.origen_preferido, gps_outside=request.gps_fuera)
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
        place = tools.location(context.destino) if context.destino else None
        reference = usable_reference(place.get('referencia')) if place else None
        notes = (reference or (place.get('descripcion') or '').strip()) if place else ''
        text = f"{readable_name(row['nombre'])}. {notes}".strip()
        if not reference:
            text += (' La ficha no incluye una referencia física. Puedes verla en el mapa desde la ficha.'
                     if place else ' El catálogo no registra una ubicación en el mapa para este edificio.')
    if context.destino:
        return Respuesta(intencion='ambiente' if row['tipo'] == 'ambiente' else 'buscar', texto=text, contexto=context, fuentes=source_for(tools, detail.ficha), acciones=[detail, route_action(context)])
    return Respuesta(texto=text + " Aún no tiene un punto de llegada registrado.",
                     contexto=context, fuentes=source_for(tools, detail.ficha), acciones=[detail])
