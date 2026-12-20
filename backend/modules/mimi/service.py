"""Ordena los casos de uso y valida las interpretaciones antes de aplicarlas."""
import re
from collections.abc import Callable

from backend.modules.catalogo.lenguaje import interpret, normalize
from backend.modules.mimi.contracts import CampusTools, Consulta, Contexto, Respuesta
from backend.modules.mimi.dialogo import normalize_dialogue, sensitive_request
from backend.modules.mimi.nlu import Interpretation
from backend.modules.mimi.entities import choices, resolve
from backend.modules.mimi.route_cases import context_route_reply, described_route, itinerary, itinerary_reply, plan_via
from backend.modules.mimi.use_cases import (
    classify, inventory, inventory_reply, knowledge_reply, lookup_reply,
    nearby_or_notice_reply, numbered_room, social_reply,
)

Interpreter = Callable[[str], Interpretation | None]


def hybrid_response(tools: CampusTools, request: Consulta, *,
                    local_interpreter: Interpreter | None = None) -> tuple[Respuesta, bool]:
    if sensitive_request(normalize(request.mensaje)):
        return Respuesta(texto='Puedo consultar información pública del Campus I. Las credenciales, las operaciones administrativas y los comandos quedan fuera de Mimi.',
                         contexto=Contexto(), intencion='fuera_ambito'), False
    answer = dispatch(tools, request, local_interpreter=local_interpreter)
    if answer.intencion == 'buscar':
        answer.intencion = classify(request)
    needs_origin = (answer.contexto.pendiente == 'origen_itinerario'
                    and answer.contexto.parada and answer.contexto.destino)
    eligible = not needs_origin and not answer.fuentes and not answer.acciones and answer.distancia_m is None and (
        answer.intencion not in ('saludo', 'agradecimiento', 'despedida', 'ayuda', 'identidad', 'origen')
    )
    return answer, eligible


def dispatch(tools: CampusTools, request: Consulta, *, local_interpreter: Interpreter | None = None) -> Respuesta:
    context = request.contexto.model_copy()
    plain = normalize_dialogue(request.mensaje)
    plain = re.sub(r'^(?:y )?(?:ahora|mejor) (?=(?:quiero|necesito|como|llevame)\b)', '', plain)
    parsed = interpret(plain)
    intent = classify(request)
    if reply := social_reply(intent, context):
        return reply
    if reply := inventory_reply(tools, context, plain, intent):
        return reply
    if not plain:
        return Respuesta(texto="Escribe un lugar o una pregunta sobre el campus.", contexto=context)
    if re.fullmatch(r'(?:cambia de tema(?: hacia otro lugar)?|empecemos de nuevo|olvida (?:lo anterior|el contexto))', plain):
        return Respuesta(texto='¿Qué otro lugar del Campus I quieres consultar?', contexto=Contexto())
    if relative := re.fullmatch(r'(?:y )?desde (?:ahi|alli|alla) (?:hasta|hacia|a|al|donde (?:esta|queda|se encuentra)|como (?:llego|llegar) (?:a|al)) (.+)', plain):
        fid = context.destino or context.referencia
        reference = tools.location(fid) if fid else None
        if reference:
            answer = itinerary(tools, context, (reference['nombre'], relative[1]))
            answer.intencion = 'ruta'
            return answer
        return Respuesta(texto='¿A qué lugar te refieres con «ahí»? Indica desde dónde quieres salir.',
                         contexto=context, intencion='ruta')
    if origin := re.fullmatch(r'(?:pon(?:me)?|fija|establece|usa|toma|cambia) (?:mi |el )?(?:origen|punto de partida) (?:como|en|a) (.+)', plain):
        place, options = resolve(tools, re.sub(r'^(?:el|la) ', '', origin[1]), 'ubicacion')
        location = tools.location(place['id']) if place else None
        if not location or not location['ruta_disponible']:
            return Respuesta(texto='¿Cuál es tu punto de partida en el campus?', contexto=context,
                             acciones=choices(options, 'Pon mi origen como '), intencion='origen')
        context.origen = place['id']
        context.destino = None
        context.pendiente = 'destino_ruta'
        context.consulta_pendiente = None
        context.parada = None
        return Respuesta(texto=f"Tomaré {place['nombre']} como punto de partida. ¿A dónde quieres ir?",
                         contexto=context, intencion='origen')
    if reply := itinerary_reply(tools, request, context, plain, intent):
        return reply
    if reply := numbered_room(tools, context, plain):
        return reply
    if reply := context_route_reply(tools, request, context, plain):
        return reply
    if reply := knowledge_reply(tools, context, plain):
        return reply
    if reply := nearby_or_notice_reply(tools, request, context, plain, parsed):
        return reply

    def interpret_unresolved(current_context: Contexto):
        if local_interpreter and (proposal := local_interpreter(request.mensaje)):
            return apply_interpretation(tools, request, current_context, proposal)
        return None

    return lookup_reply(tools, request, context, plain, parsed, interpret_unresolved)


def apply_interpretation(tools: CampusTools, request: Consulta, context: Contexto,
                         proposal: Interpretation) -> Respuesta | None:
    social = {'saludo': 'Hola', 'agradecimiento': 'Gracias', 'despedida': 'Hasta luego', 'ayuda': 'Qué puedes hacer'}
    if proposal.intent in social and not proposal.target:
        message = social[proposal.intent]
    elif proposal.intent in ('ubicacion', 'ambiente', 'descripcion') and proposal.target:
        kind = 'ambiente' if proposal.intent == 'ambiente' else None
        target = proposal.target
        row, options = resolve(tools, target, kind)
        if not row and not options:
            short = re.sub(r'\s+de la (?:uns|universidad nacional del santa)$', '', normalize(target))
            short = re.sub(r'^(?:el|la|los|las)\s+', '', short)
            if short and short != normalize(target):
                row, options = resolve(tools, short, kind)
                target = short
        if not row and not options:
            return None
        message = ('Información de ' if proposal.intent == 'descripcion' else 'Dónde está ') + target
    elif proposal.intent == 'ruta' and proposal.target and proposal.via:
        if proposal.origin:
            return itinerary(tools, context, (proposal.origin, proposal.via, proposal.target))
        return plan_via(tools, context, request, proposal.target, proposal.via)
    elif proposal.intent == 'servicios':
        message = 'Qué servicios tiene el campus'
    elif proposal.intent in ('ruta', 'tiempo') and (proposal.target or (proposal.origin and context.destino)):
        target = proposal.target
        if not target:
            place = tools.location(context.destino)
            if not place:
                return None
            target = place['nombre']
        if proposal.target and not proposal.origin and context.destino and re.match(
                r'^(?:y )?(?:luego|despues|desde ahi)\b', normalize(request.mensaje)):
            context.origen = context.destino
        if proposal.origin:
            answer = itinerary(tools, context, (proposal.origin, target))
        else:
            row, options = resolve(tools, target, 'ubicacion')
            if options:
                return Respuesta(texto='¿A cuál de estos lugares quieres llegar?', contexto=context,
                                 acciones=choices(options, 'Cómo llego a '), intencion='ruta')
            if not row:
                return None
            context.destino = row['id']
            answer = described_route(tools, context, request.gps, request.origen_preferido)
        answer.intencion = proposal.intent
        return answer
    elif proposal.intent in ('inventario', 'pisos') and (proposal.target or context.edificio):
        if proposal.target:
            row, options = resolve(tools, proposal.target)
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
        answer = inventory(tools, context, query)
        answer.intencion = 'inventario'
        return answer
    else:
        return None
    if normalize(message) == normalize(request.mensaje):
        return None
    answer = dispatch(tools, request.model_copy(update={'mensaje': message, 'contexto': context}))
    if answer.intencion == 'buscar':
        answer.intencion = proposal.intent
    return answer
