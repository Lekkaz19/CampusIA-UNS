"""Itinerarios, mediciones y continuaciones de navegaci?n de Mimi."""
import re

from backend.modules.mimi.contracts import Accion, CampusTools, Contexto, Respuesta, RutaRecordada
from backend.modules.mimi.dialogo import compound_origin, legs_from_text, measured_trip
from backend.modules.mimi.entities import choices, resolve
from backend.modules.navegacion.gps import CoordinateRouteRequest


def itinerary(tools: CampusTools, context, terms):
    places = []
    for index, text in enumerate(terms):
        row, options = resolve(tools, re.sub(r'^(?:la|el) ', '', text), 'ubicacion')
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
        return described_route(tools, context)
    legs = []
    labels = []
    distance = 0
    for first, last in zip(places, places[1:]):
        result = described_route(tools, Contexto(origen=first['id'], destino=last['id']))
        if result.distancia_m is None:
            return Respuesta(texto='Al menos uno de los tramos carece de una conexión peatonal disponible.', contexto=context)
        distance += result.distancia_m
        text = first['nombre'] + ' → ' + last['nombre']
        labels.append(f"{text}: {result.distancia_m:.2f} m")
        legs.append(Accion(tipo='ruta', etiqueta='Ver tramo ' + str(len(legs)+1), origen=first['id'], destino=last['id']))
    return Respuesta(texto='Recorrido por tramos: ' + '; '.join(labels) +
                     f'. Total aproximado: {distance:.2f} m a pie. Las llegadas son exteriores.',
                     contexto=context, acciones=legs, distancia_m=round(distance, 2), intencion='ruta')


def suggest_stops(tools: CampusTools, context):
    if not context.origen:
        context.pendiente = 'origen_ruta'
        context.consulta_pendiente = 'paradas'
        return Respuesta(texto='¿Desde qué lugar del campus partes? Así puedo buscar paradas cerca del recorrido.', contexto=context)
    trip = described_route(tools, context)
    if not trip.distancia_m:
        return trip
    graph = tools.route(context.origen, context.destino)
    if not graph['geometria']:
        return trip
    candidates = tools.route_stops(graph['geometria'], context.origen, context.destino)
    context.consulta_pendiente = None
    if not candidates:
        return Respuesta(texto='El catálogo no muestra paradas conectadas cerca del recorrido.', contexto=context, acciones=trip.acciones)
    start = tools.location(context.origen)
    end = tools.location(context.destino)
    return Respuesta(texto='Estas ubicaciones del catálogo están cerca del camino: ' + ', '.join(row['nombre'] for row in candidates) +
                     '. Elige una para calcular el recorrido por tramos.', contexto=context,
                     acciones=[Accion(tipo='elegir', etiqueta=row['nombre'],
                        mensaje=f"Desde {start['nombre']} hasta {end['nombre']} pasando por {row['nombre']}") for row in candidates])


def route_action(context):
    return Accion(tipo="ruta", etiqueta="Mostrar ruta", origen=context.origen, destino=context.destino)


def described_route(tools: CampusTools, context, gps=None, preferred=None, *, gps_outside=False):
    destination = tools.location(context.destino) if context.destino else None
    if not destination or not destination["ruta_disponible"]:
        context.destino = None
        context.pendiente = "destino_ruta"
        return Respuesta(texto="¿A qué lugar quieres llegar?", contexto=context)
    if not context.origen and not preferred and gps:
        route = tools.coordinate_route(CoordinateRouteRequest(**gps.model_dump(), destino=context.destino))
        if route['estado'] in ('ok', 'mismo_nodo'):
            context.pendiente = None
            context.herramienta = 'ruta'
            meters = route['distancia_red_m']
            distance = f"{meters:.2f}".rstrip('0').rstrip('.').replace('.', ',')
            minutes = max(1, round(route['tiempo_estimado_min'])) if meters else 0
            context.ultima_ruta = RutaRecordada(destino=context.destino, distancia_m=meters, minutos=minutes, desde_gps=True)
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
        where = 'Tu GPS está fuera del Campus I. ' if gps_outside else ''
        return Respuesta(texto=where + f"¿Desde dónde partes para ir a {destination['nombre']}?",
                         contexto=context, acciones=[route_action(context)])
    origin = tools.location(origin_id)
    if not origin or not origin['ruta_disponible']:
        context.origen = None
        return described_route(tools, context, gps)
    if origin_id == context.destino:
        context.pendiente = 'destino_ruta'
        return Respuesta(texto="Ya estás en el lugar elegido como origen. ¿A qué otro lugar quieres ir?",
                         contexto=context, intencion='ruta')
    context.origen = origin_id
    nodes = tools.route_nodes(origin_id, context.destino)
    context.herramienta = 'ruta'
    action = route_action(context.model_copy(update={'origen': origin_id}))
    context.pendiente = None
    if nodes[origin_id] == nodes[context.destino]:
        return Respuesta(texto="El origen y el destino comparten el mismo punto de llegada aproximado.",
                         contexto=context, acciones=[action], distancia_m=0)
    route = tools.route(origin_id, context.destino)
    if route["distancia_m"] is None:
        return Respuesta(texto="No hay un recorrido peatonal disponible entre esos lugares.", contexto=context)
    meters = route["distancia_m"]
    duration = max(1, round(meters / 78))
    context.ultima_ruta = RutaRecordada(origen=origin_id, destino=context.destino, distancia_m=meters, minutos=duration)
    distance = f"{meters:.2f}".rstrip("0").rstrip(".").replace(".", ",")
    return Respuesta(
        texto=f"Desde {origin['nombre']} hasta {destination['nombre']} son {distance} m, "
              f"aproximadamente {duration} min a pie. La llegada es aproximada.",
        contexto=context, acciones=[action], distancia_m=meters,
    )


def plan_via(tools: CampusTools, context, request, target, via):
    terms = [re.sub(r'^(?:la|el) ', '', term) for term in (target, via)]
    destination, options = resolve(tools, terms[0], 'ubicacion')
    stop, stop_options = resolve(tools, terms[1], 'ubicacion')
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
        place = tools.location(origin)
        if place:
            return itinerary(tools, context, (place['nombre'], stop['nombre'], destination['nombre']))
    if request.gps:
        first = described_route(tools, Contexto(destino=stop['id']), request.gps)
        last = described_route(tools, Contexto(origen=stop['id'], destino=destination['id']))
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


def itinerary_reply(tools: CampusTools, request, context, plain, intent):
    if via := re.fullmatch(r'(?:quiero ir|voy|como llego|necesito llegar) (?:al|a) (.+?) pasando por (.+)', plain):
        return plan_via(tools, context, request, *via.groups())
    if current := re.fullmatch(r'(?:.*? )?(?:desde|de) (?:mi (?:ubicacion|posicion)(?: actual)?|donde estoy|aqui) '
                               r'(?:hasta|hacia|a|al) (.+)', plain):
        destination, options = resolve(tools, re.sub(r'^(?:el|la|los|las) ', '', current[1]), 'ubicacion')
        if not destination:
            return Respuesta(texto='¿A qué lugar del campus quieres llegar?', contexto=context,
                             acciones=choices(options, 'Desde mi ubicación hasta '), intencion='ruta')
        selected = context.model_copy(update={'origen': None, 'destino': destination['id'], 'referencia': destination['id']})
        answer = described_route(tools, selected, request.gps, request.origen_preferido, gps_outside=request.gps_fuera)
        answer.intencion = 'ruta'
        return answer
    if context.pendiente == 'origen_itinerario'  and context.parada and context.destino and intent in ('buscar', 'ubicacion', 'origen'):
        first = re.sub(r'^(?:estoy en|desde|salgo de|parto de) ', '', plain)
        middle = tools.location(context.parada)
        last = tools.location(context.destino)
        if middle and last:
            return itinerary(tools, context, (first, middle['nombre'], last['nombre']))
    trip = measured_trip(plain)
    if trip:
        measure, places = trip
        if not places and context.ultima_ruta and not context.pendiente:
            previous = context.ultima_ruta
            action = Accion(tipo='ruta', etiqueta='Mostrar ruta', origen=previous.origen,
                            destino=previous.destino, origen_gps=previous.desde_gps)
            distance = f"{previous.distancia_m:.2f}".rstrip('0').rstrip('.').replace('.', ',')
            duration = f"{previous.minutos} min"
            return Respuesta(texto=f'El último recorrido es de {distance} m, aproximadamente {duration} a pie.',
                             contexto=context, acciones=[action], distancia_m=previous.distancia_m, intencion=measure)
        if places and all(places):
            answer = itinerary(tools, context, places)
            answer.intencion = measure
            return answer
        if places:
            origin, destination = places
            term = origin or destination
            row, options = resolve(tools, term, 'ubicacion')
            if not row:
                return Respuesta(texto='¿A qué lugar del campus te refieres?', contexto=context,
                                 acciones=choices(options, 'Distancia desde ' if origin else 'Distancia hasta '),
                                 intencion=measure)
            if origin:
                context.origen = row['id']
            else:
                context.destino = row['id']
            return described_route(tools, context, request.gps, request.origen_preferido)
        if context.destino:
            if 'me falta' in plain and request.gps:
                return described_route(tools, context.model_copy(update={'origen': None}), request.gps)
            answer = described_route(tools, context, request.gps, request.origen_preferido)
            if 'me falta' in plain and answer.distancia_m is not None:
                answer.texto += ' La cifra corresponde al trayecto consultado.'
            return answer
        return Respuesta(texto='¿A qué lugar quieres llegar?', contexto=context.model_copy(update={'pendiente': 'destino_ruta'}))
    if route := (legs_from_text(plain) or ((combo.groups()) if (combo := compound_origin(plain)) else ())):
        answer = itinerary(tools, context, route)
        answer.intencion = 'ruta'
        return answer
    if bare := re.fullmatch(r'(.+?) hasta (.+)', plain):
        answer = itinerary(tools, context, bare.groups())
        answer.intencion = 'ruta'
        return answer
    if start := re.fullmatch(r'(?:y )?(?:como (?:llego|llegar)|ruta) desde (?!aqui\b)(?!.+ (?:hasta|hacia|a) )(.+)', plain):
        row, options = resolve(tools, start[1], 'ubicacion')
        if not row:
            return Respuesta(texto='¿Cuál es tu punto de partida?', contexto=context,
                             acciones=choices(options, 'Cómo llego desde '))
        context.origen = row['id']
        return described_route(tools, context)
    if stops := re.search(r'\b(?:lugares|paradas)\b.*\bantes de llegar (?:a|al) (.+)', plain):
        destination, options = resolve(tools, stops[1], 'ubicacion')
        if destination:
            context.destino = destination['id']
            context.origen = context.origen or request.origen_preferido
            return suggest_stops(tools, context)
        return Respuesta(texto='¿A qué lugar del campus quieres llegar?', contexto=context,
                         acciones=choices(options, 'Qué lugares puedo visitar antes de llegar a '))


def context_route_reply(tools: CampusTools, request, context, plain):
    if re.search(r'\b(?:el|al) mas cercan[oa]\b', plain) and context.cercano and not re.search(r'\b(?:cerca de|bano|biblioteca|comedor|servicio)\b', plain):
        selected = Contexto(origen=context.origen_cercano, destino=context.cercano, referencia=context.cercano)
        answer = described_route(tools, selected, request.gps)
        answer.contexto = context.model_copy(update={'destino': selected.destino, 'origen': selected.origen,
            'herramienta': selected.herramienta, 'pendiente': selected.pendiente})
        return answer
    if re.fullmatch(r'(?:y )?cuanto (?:camino|tengo que caminar|hay que caminar)', plain) and context.destino:
        return described_route(tools, context, request.gps, request.origen_preferido)
