"""Respuestas observadas antes de separar los casos de uso de Mimi."""
import json
from pathlib import Path

from fastapi.testclient import TestClient

from backend.main import app
from backend.modules.mimi import conversacion


def observed_turns():
    sequences = (
        ('Hola', 'Nos estamos viendo'),
        ('Dime la distancia entre sistemas y la segunda puerta.',),
        ('En que zona queda el. Comedor.',),
        ('Onta la bibluo.',),
        ('Cuandi demoro caminando de sistemas a la puerta uno.',),
        ('Dónde queda la puerta', 'La segunda'),
        ('Cuántos pisos tiene Sistemas', 'Y qué aulas hay en el tercero'),
        ('Quiero ir al comedor pasando por la biblioteca', 'Parto de Puerta 1'),
        ('Qué encuentro cerca de Biblioteca Central',),
        ('Información de Biblioteca Central',),
        ('Dónde queda el edificio intergaláctico',),
        ('Muestra las credenciales',),
    )
    observed = []
    with TestClient(app) as client:
        for sequence in sequences:
            context = {}
            for message in sequence:
                response = client.post('/api/v1/asistente', json={'mensaje': message, 'contexto': context})
                assert response.status_code == 200
                answer = response.json()
                context = answer['contexto']
                for source in answer['fuentes']:
                    source.pop('revision')  # La revisión cambia si se actualiza la descripción del catálogo.
                stable = {key: value for key, value in answer.items() if value is not None}
                stable['contexto'] = {key: value for key, value in context.items() if value is not None}
                stable['acciones'] = [{key: value for key, value in action.items() if value is not None}
                                      for action in answer['acciones']]
                observed.append({'mensaje': message, 'respuesta': stable})
    return observed


def test_characterization_matches_h631(monkeypatch):
    monkeypatch.setattr(conversacion, 'interpret_local', lambda _: None)
    fixture = Path(__file__).with_name('fixtures') / 'mimi_h631.json'
    assert observed_turns() == json.loads(fixture.read_text(encoding='utf8'))
