import pytest
from fastapi.testclient import TestClient

from backend.main import app


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as test_client:
        yield test_client


def ask(client, message, context=None):
    response = client.post("/api/v1/asistente", json={"mensaje": message, "contexto": context or {}})
    assert response.status_code == 200, response.text
    reply = response.json()
    for action in reply["acciones"]:
        if action["tipo"] == "ruta":
            assert isinstance(action["destino"], int)
        if action["tipo"] == "ficha":
            assert action["ficha"].startswith(("u-", "e-"))
    return reply


@pytest.mark.parametrize(('question', 'origin', 'destination', 'intent'), [
    ('Dime la distancia entre sistemas y la segunda puerta.', 10, 30, 'distancia'),
    ('Cuandi demoro caminando de sistemas a la puerta uno.', 10, 2, 'tiempo'),
    ('Calcula la distancia entre la Biblioteca Central y la primera puerta.', 8, 2, 'distancia'),
    ('Cuantp tardo a pie de la segunda puerta hasta la biblioteca.', 30, 8, 'tiempo'),
])
def test_measurement_paraphrases_use_real_routes(client, question, origin, destination, intent):
    official = client.get('/api/v1/rutas', params={'origen': origin, 'destino': destination}).json()
    reply = ask(client, question)
    assert reply['intencion'] == intent
    assert (reply['contexto']['origen'], reply['contexto']['destino']) == (origin, destination)
    assert reply['distancia_m'] == official['distancia_m']


@pytest.mark.parametrize(('question', 'destination'), [
    ('En que zona queda el. Comedor.', 1),
    ('Onta la bibluo.', 8),
    ('Indícame en qué sector se encuentra el comedr.', 1),
    ('Dime dónde queda la biblip.', 8),
])
def test_location_paraphrases_recover_catalog_entities(client, question, destination):
    reply = ask(client, question)
    assert reply['contexto']['destino'] == destination
    assert reply['fuentes'][0]['ficha'] == f'u-{destination}'


def test_missing_information_is_distinguished_from_missing_entities(client):
    destination = ask(client, '¿Cuánto demoro?')
    assert destination['contexto']['pendiente'] == 'destino_ruta'
    origin = ask(client, 'Distancia hasta la Biblioteca Central')
    assert origin['contexto']['destino'] == 8 and origin['contexto']['pendiente'] == 'origen_ruta'
    assert ask(client, '¿Dónde queda el edificio intergaláctico?')['intencion'] == 'ubicacion'
    assert ask(client, 'Dibuja un ajedrez intergaláctico')['intencion'] == 'no_comprendida'


@pytest.mark.parametrize(("query", "destination"), [
    ("Oe donde queda sistemas", 10),
    ("Donde esta episi", 10),
    ("Donde queda ing de sistemas", 10),
    ("Como llego al pol", 13),
    ("Donde esta la biblio", 8),
    ("Donde puedo almorsar", 1),
    ("Tengo hambre", 1),
])
def test_local_language(client, query, destination):
    reply = ask(client, query)
    assert reply["contexto"]["destino"] == destination, reply
    assert any(action["tipo"] == "ruta" and action["destino"] == destination for action in reply["acciones"])


def test_consecutive_trip_and_alternative_origin(client):
    origin = ask(client, "Toy en la puerta uno")
    assert origin["contexto"]["origen"] == 2
    target = ask(client, "Donde queda ing de sistemas", origin["contexto"])
    trip = ask(client, "Y como llego", target["contexto"])
    assert trip["distancia_m"] == 325.31
    assert trip["contexto"]["destino"] == 10
    duration = ask(client, "Cuanto demoro caminando", trip["contexto"])
    assert "4 min" in duration["texto"]
    other = ask(client, "Y desde la puerta dos", duration["contexto"])
    assert other["contexto"]["origen"] == 30
    assert other["contexto"]["destino"] == 10
    assert other["distancia_m"] and other["distancia_m"] != trip["distancia_m"]
    route = client.get("/api/v1/rutas", params={"origen": 2, "destino": 10}).json()
    assert route["distancia_m"] == 325.31 and route["tramos"] == 20


def test_clarification_and_nearby(client):
    reply = ask(client, "Que hay cerca de mi")
    assert reply["contexto"]["pendiente"] == "origen_cercania"
    near = ask(client, "puerta 1", reply["contexto"])
    assert near["acciones"] and all(item["origen"] == 2 for item in near["acciones"])

    bathrooms = ask(client, "Donde hay baños")
    assert len(bathrooms["acciones"]) == 2
    selected = ask(client, bathrooms["acciones"][0]["mensaje"], bathrooms["contexto"])
    assert selected["contexto"]["destino"] in (15, 16)
    assert "código" in ask(client, "Donde queda mi salon")["texto"]
    assert not ask(client, "xdxxxx notfound zzz")["acciones"]


def test_trip_requests_only_missing_information(client):
    pending = ask(client, "Como llego a enfermeria")
    assert pending["contexto"]["destino"] == 17
    assert pending["contexto"]["pendiente"] == "origen_ruta"
    result = ask(client, "puerta uno", pending["contexto"])
    assert result["contexto"]["origen"] == 2 and result["distancia_m"] > 0
    lab = ask(client, "Busco el laboratorio de informatica")
    assert lab["acciones"], lab
    assert all(action["tipo"] in ("elegir", "ruta", "ficha") for action in lab["acciones"])
