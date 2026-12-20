import ast
import pytest
from pathlib import Path
from unittest.mock import Mock

from backend.modules.mimi import conversacion, service
from backend.modules.mimi.contracts import CampusTools, Consulta, Contexto
from backend.modules.mimi.nlu import Interpretation


def test_social_turn_does_not_use_campus_services():
    tools = Mock(spec=CampusTools)
    context = Contexto(destino=10)
    answer, eligible = service.hybrid_response(tools, Consulta(mensaje='Nos estamos viendo', contexto=context))
    assert answer.intencion == 'despedida'
    assert answer.contexto == context and answer.contexto is not context
    assert not eligible and tools.mock_calls == []


@pytest.mark.parametrize(('message', 'intent'), [
    ('Hola bot', 'saludo'),
    ('Hola que haces', 'saludo'),
    ('Gracias por la orientación, asistente', 'agradecimiento'),
    ('Chao asistente', 'despedida'),
    ('¿Cómo te llamas, bot?', 'identidad'),
])
def test_social_variations_keep_context_and_do_not_search_catalog(message, intent):
    tools = Mock(spec=CampusTools)
    context = Contexto(destino=10, pendiente='origen_ruta')
    answer, eligible = service.hybrid_response(tools, Consulta(mensaje=message, contexto=context))
    assert answer.intencion == intent and answer.contexto == context
    assert not eligible and not tools.mock_calls


def test_greeting_prefix_does_not_hide_a_real_catalog_question():
    from backend.modules.mimi.dialogo import normalize_dialogue

    assert normalize_dialogue('Buenas tardes, bot, ¿dónde queda el laboratorio de Botánica?') == (
        'donde queda el laboratorio de botanica'
    )


def test_relative_origin_requires_an_explicit_reference():
    tools = Mock(spec=CampusTools)
    answer, _ = service.hybrid_response(tools, Consulta(mensaje='Y desde allí hasta la biblioteca'))
    assert answer.intencion == 'ruta'
    assert '¿A qué lugar te refieres' in answer.texto
    assert not tools.mock_calls


def test_campus_services_come_from_registered_catalog():
    tools = Mock(spec=CampusTools)
    tools.locations.return_value = [
        {'fid': 8, 'nombre': 'Biblioteca Central', 'categoria': 'Servicio'},
        {'fid': 15, 'nombre': 'Primer Baño Público', 'categoria': 'Sanitario'},
        {'fid': 2, 'nombre': 'Puerta 1', 'categoria': 'Acceso'},
    ]
    answer, eligible = service.hybrid_response(tools, Consulta(mensaje='¿Qué servicios tiene el campus?'))
    assert answer.intencion == 'servicios' and not eligible
    assert [action.ficha for action in answer.acciones] == ['u-8', 'u-15']
    assert 'Puerta 1' not in answer.texto and not tools.ranked_search.called


def test_ambiguous_short_prefix_does_not_select_an_unrelated_location():
    tools = Mock(spec=CampusTools)
    tools.ranked_search.return_value = [(53, {'nombre': 'Laboratorio de Botánica'})]
    answer, _ = service.hybrid_response(tools, Consulta(mensaje='Bot'))
    assert answer.intencion == 'no_comprendida'
    assert not answer.acciones


def test_route_interpretation_uses_campus_distance_and_actions():
    tools = Mock(spec=CampusTools)
    places = {2: {'id': 2, 'nombre': 'Puerta 1', 'tipo': 'ubicacion', 'ubicaciones_fid': [2], 'ruta_disponible': True},
              10: {'id': 10, 'nombre': 'EPISI', 'tipo': 'ubicacion', 'ubicaciones_fid': [10], 'ruta_disponible': True}}
    tools.ranked_search.side_effect = lambda name, _: [(100, next(place for place in places.values() if place['nombre'] == name))]
    tools.location.side_effect = places.__getitem__
    tools.route_nodes.return_value = {2: 7, 10: 15}
    tools.route.return_value = {'distancia_m': 325.31}
    answer = service.apply_interpretation(
        tools, Consulta(mensaje='Cuánto camino de Puerta 1 a EPISI'), Contexto(),
        Interpretation(intent='ruta', origin='Puerta 1', target='EPISI'),
    )
    assert answer.distancia_m == 325.31
    assert answer.contexto.herramienta == 'ruta'
    assert (answer.acciones[0].origen, answer.acciones[0].destino) == (2, 10)
    tools.route.assert_called_once_with(2, 10)


@pytest.mark.parametrize('question', [
    '¿Qué distancia hay desde EPISI hasta Agroindustria?',
    '¿Podrías decirme cuál es la distancia entre EPISI y Agroindustria a pie?',
    '¿Qué tan lejos queda Agroindustria desde EPISI?',
])
def test_colloquial_distance_resolves_each_endpoint_and_uses_graph(question):
    tools = Mock(spec=CampusTools)
    origin = {'id': 10, 'nombre': 'EPISI', 'tipo': 'ubicacion', 'ubicaciones_fid': [10], 'ruta_disponible': True}
    target = {'id': 12, 'nombre': 'Ingeniería Agroindustrial', 'tipo': 'ubicacion',
              'ubicaciones_fid': [12], 'ruta_disponible': True}
    tools.ranked_search.side_effect = lambda term, _: [(100, {'episi': origin, 'agroindustria': target}[term])]
    tools.location.side_effect = {10: origin, 12: target}.__getitem__
    tools.route_nodes.return_value = {10: 7, 12: 15}
    tools.route.return_value = {'distancia_m': 120.5}
    reply, eligible = service.hybrid_response(tools, Consulta(mensaje=question))
    assert reply.intencion == 'distancia' and reply.distancia_m == 120.5 and not eligible
    tools.route.assert_called_once_with(10, 12)


@pytest.mark.parametrize('question', [
    'Hazme el recorrido desde EPISI hasta Agroindustria',
    'Quiero trazar una ruta desde EPISI hasta la puerta dos',
    'Organízame un trayecto de puerta dos hacia Agroindustria',
])
def test_route_framing_is_compositional(question):
    from backend.modules.mimi.dialogo import legs_from_text, normalize_dialogue
    assert len(legs_from_text(normalize_dialogue(question))) == 2


def test_relative_location_uses_last_destination_in_route_action():
    tools = Mock(spec=CampusTools)
    def place(fid, name):
        return {'id': fid, 'nombre': name, 'tipo': 'ubicacion',
                'ubicaciones_fid': [fid], 'ruta_disponible': True}

    old, last, target = place(10, 'EPISI'), place(26, 'IITA'), place(8, 'Biblioteca Central')
    tools.location.side_effect = {10: old, 26: last, 8: target}.__getitem__
    tools.ranked_search.side_effect = lambda term, _: [(103, last if term == 'IITA' else target)]
    tools.route_nodes.return_value = {26: 19, 8: 12}
    tools.route.return_value = {'distancia_m': 70.0}
    query = Consulta(mensaje='Y desde ahí dónde está la biblioteca',
                     contexto=Contexto(origen=10, destino=26, referencia=10))
    answer, eligible = service.hybrid_response(tools, query)
    assert not eligible and answer.intencion == 'ruta'
    assert (answer.acciones[0].origen, answer.acciones[0].destino) == (26, 8)
    tools.route.assert_called_once_with(26, 8)


def test_natural_conversation_preserves_route_roles_and_last_measurement():
    from backend.modules.mimi.contracts import Contexto

    tools = Mock(spec=CampusTools)
    places = {
        10: {'id': 10, 'nombre': 'EPISI', 'ruta_disponible': True},
        25: {'id': 25, 'nombre': 'Agroindustria', 'ruta_disponible': True},
        8: {'id': 8, 'nombre': 'Biblioteca Central', 'ruta_disponible': True},
    }
    terms = {'episi': 10, 'agroindustria': 25, 'biblioteca': 8}
    def search(term, _):
        fid = terms.get(term.casefold().removeprefix('la '))
        return [(100, {**places[fid], 'tipo': 'ubicacion', 'ubicaciones_fid': [fid],
                       'edificio_id': None})] if fid else []

    tools.location.side_effect = places.get
    tools.ranked_search.side_effect = search
    tools.retrieve.return_value = []
    tools.route_nodes.side_effect = lambda a, b: {a: a, b: b}
    tools.route.return_value = {'distancia_m': 150}
    context = Contexto()
    for question, expected in [
        ('Pon mi origen como EPISI', (10, None)),
        ('A Agroindustria', (10, 25)),
        ('Y desde ahí hasta la biblioteca', (25, 8)),
        ('Cuánto demoro en llegar', (25, 8)),
    ]:
        answer, eligible = service.hybrid_response(tools, Consulta(mensaje=question, contexto=context))
        context = answer.contexto
        assert (context.origen, context.destino) == expected
        assert not eligible
        if expected[1]:
            action = next(a for a in answer.acciones if a.tipo == 'ruta')
            assert (action.origen, action.destino) == expected
    assert context.ultima_ruta.minutos == 2
    assert tools.route.call_count == 2
    answer, _ = service.hybrid_response(tools, Consulta(mensaje='Empecemos de nuevo', contexto=context))
    assert answer.contexto == Contexto()


def test_missing_external_entity_keeps_hybrid_answer(monkeypatch):
    tools = Mock(spec=CampusTools)
    tools.ranked_search.return_value = []
    interpreter = Mock(return_value=Interpretation(intent='ubicacion', target='observatorio'))
    request = Consulta(mensaje='Muéstrame el observatorio')
    expected, eligible = service.hybrid_response(tools, request)
    assert eligible
    monkeypatch.setattr(conversacion, 'PostgresCampusTools', lambda _: tools)
    assert conversacion.respond(None, request, interpreter=interpreter) == expected
    interpreter.assert_called_once_with(request.mensaje)
    tools.route.assert_not_called()


def test_application_modules_have_no_router_sql_or_transport_imports():
    root = Path(service.__file__).parent
    forbidden = {'fastapi', 'psycopg', 'urllib', 'httpx', 'requests'}
    for name in ('service.py', 'use_cases.py', 'entities.py', 'route_cases.py', 'contracts.py'):
        syntax = ast.parse((root / name).read_text(encoding='utf8'))
        for node in ast.walk(syntax):
            if isinstance(node, ast.Import):
                paths = [alias.name for alias in node.names]
            elif isinstance(node, ast.ImportFrom):
                paths = [node.module or '', *[alias.name for alias in node.names]]
            else:
                continue
            assert all(path.split('.')[0] not in forbidden and
                       not path.endswith(('router', '.tools', '.hosted', '.openrouter', '.conversacion'))
                       for path in paths)
