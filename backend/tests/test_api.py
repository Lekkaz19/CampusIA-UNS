import pytest
from fastapi.testclient import TestClient
from psycopg import connect

from backend.core.config import Settings
from backend.main import app


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as test_client:
        yield test_client


def get(client, endpoint, **params):
    response = client.get(f"/api/v1/{endpoint}", params=params)
    assert response.status_code == 200, response.text
    return response.json()


def test_health(client):
    assert get(client, "health")["base_de_datos"] == "disponible"


def test_public_geography_compression_preserves_json(client):
    for path in ("/api/v1/mapa", "/api/v1/ubicaciones"):
        plain = client.get(path, headers={"Accept-Encoding": "gzip;q=0, identity"})
        compressed = client.get(path, headers={"Accept-Encoding": "gzip"})
        assert plain.status_code == compressed.status_code == 200
        assert "content-encoding" not in plain.headers
        assert compressed.headers["content-encoding"] == "gzip"
        assert "accept-encoding" in compressed.headers["vary"].lower()
        assert int(compressed.headers["content-length"]) < len(plain.content)
        assert compressed.content == plain.content
    private = client.get("/api/v1/auth/perfil", headers={"Accept-Encoding": "gzip"})
    assert private.status_code == 401
    assert private.headers["cache-control"] == "no-store"
    assert "content-encoding" not in private.headers


def test_locations_and_categories(client):
    locations = get(client, "ubicaciones")
    assert len(locations) == 34
    assert sum(len(location['aliases']) for location in locations) == 8
    location = get(client, "ubicaciones/2")
    assert location["fid"] == 2
    assert location["precision_llegada"] == "aproximada"
    assert location["geometria"]["type"] == "Point"
    lon, lat = location["geometria"]["coordinates"]
    assert -79 < lon < -78 and -10 < lat < -8
    assert len(get(client, "categorias")) == 9


def test_buildings_and_rooms(client):
    buildings = get(client, "edificios")
    assert len(buildings) == 14
    building_without_location = next(
        building for building in buildings if "Antiguo" in building["nombre"]
        and not building["ubicaciones_fid"]
    )
    assert get(client, f"edificios/{building_without_location['id']}/ambientes")["edificio"] == building_without_location
    rooms = [
        room
        for building in buildings
        for room in get(client, f"edificios/{building['id']}/ambientes")["ambientes"]
    ]
    assert len(rooms) == 140
    assert all(room["piso_simulado"] for room in rooms)


def test_search(client):
    results = get(client, "buscar", q="episi")
    assert any(result["tipo"] == "ubicacion" and result["id"] == 10 for result in results)
    assert get(client, "buscar", q="' OR TRUE --") == []
    assert get(client, "buscar", q="%") == []
    for kind, query in (("ubicacion", "EPISI"), ("edificio", "pabell"), ("ambiente", "lab")):
        matches = get(client, "buscar", q=query, tipo=kind, limite=3)
        assert matches and all(item["tipo"] == kind for item in matches)
        if kind == "ambiente":
            assert all(item["edificio_nombre"] and item["piso_simulado"] for item in matches)


@pytest.mark.parametrize(("query", "name"), [
    ("biblioteka", "Biblioteca Central"),
    ("biblitoeca", "Biblioteca Central"),
    ("pol de aulas", "Pool de Aulas"),
    ("sistemas", "EPISI"),
    ("ing sistemas", "EPISI"),
    ("centro d idiomas", "CEIDUNS"),
    ("donde almorzar", "Comedor Universitario"),
    ("donde comer", "Comedor Universitario"),
    ("baños", "Baño"),
    ("servicios higiénicos", "Baño"),
    ("enfermeria", "Escuela Profesional de Enfermería"),
    ("lab", "LABORATORIO"),
    ("SIST 1", "SISTEMAS SIST-1"),
    ("SIST1", "SISTEMAS SIST-1"),
])
def test_flexible_search(client, query, name):
    results = get(client, "buscar", q=query)
    assert any(name in record["nombre"] for record in results[:3]), (query, results[:3])


def test_search_categories_and_minimal_map(client):
    labs = get(client, "buscar", grupo="laboratorios", limite=6)
    assert len(labs) == 6 and all(item["tipo"] == "ambiente" for item in labs)
    features = get(client, "mapa", caminos="false")["features"]
    assert len(features) == 34 and all(item["geometry"]["type"] == "Point" for item in features)


def test_geojson(client):
    data = get(client, "mapa")
    assert data["type"] == "FeatureCollection"
    features = data["features"]
    assert len(features) == 141
    assert len({feature["id"] for feature in features}) == 141
    assert sum(feature["geometry"]["type"] == "Point" for feature in features) == 34
    assert sum(feature["geometry"]["type"] == "LineString" for feature in features) == 107


def test_route_order_and_total(client):
    forward = get(client, "rutas", origen=2, destino=10)
    backward = get(client, "rutas", origen=10, destino=2)
    assert forward["estado"] == backward["estado"] == "ok"
    assert forward["precision_llegada"] == "aproximada"
    assert forward["distancia_m"] == backward["distancia_m"] == pytest.approx(325.31)
    assert forward["tramos"] == backward["tramos"] == 20
    assert len(forward["tramos_detalle"]) == 20
    assert sum(tramo["distancia_m"] for tramo in forward["tramos_detalle"]) == pytest.approx(325.31)
    coordinates = forward["geometria"]["coordinates"]
    assert coordinates == backward["geometria"]["coordinates"][::-1]

    with connect(Settings.load().conninfo) as conn:
        endpoints = conn.execute("""
            SELECT ST_AsGeoJSON(ST_Transform(n.geom, 4326))::json
            FROM public.ubicaciones_red_uns u JOIN public.red_nodos_uns n ON n.id = u.nodo_id
            WHERE u.ubicacion_id IN (%s, %s) ORDER BY u.ubicacion_id
        """, (2, 10)).fetchall()
    assert coordinates[0] == endpoints[0][0]["coordinates"]
    assert coordinates[-1] == endpoints[1][0]["coordinates"]


@pytest.mark.parametrize("origin,destination,status", [(28, 29, "nodo_compartido"), (2, 2, "mismo_destino")])
def test_zero_length_route(client, origin, destination, status):
    route = get(client, "rutas", origen=origin, destino=destination)
    assert (route["estado"], route["distancia_m"], route["tramos"], route["geometria"]) == (status, 0, 0, None)


@pytest.mark.parametrize("url,status", [
    ("ubicaciones/999999", 404),
    ("edificios/999999/ambientes", 404),
    ("rutas?origen=2&destino=999999", 404),
    ("rutas?origen=0&destino=10", 422),
    ("rutas?origen=2&destino=9223372036854775808", 422),
    ("buscar?q=%20%20", 422),
    ("buscar?q=a%00b", 422),
    ("buscar?q=a&limite=101", 422),
])
def test_validation(client, url, status):
    assert client.get(f"/api/v1/{url}").status_code == status


def test_openapi(client):
    assert client.get("/docs").status_code == 200
    paths = client.get('/openapi.json').json()['paths']
    assert '/api/v1/asistente' in paths and '/api/v1/auth/login' in paths


def test_permissions():
    with connect(Settings.load().conninfo) as conn:
        assert conn.execute("""
            SELECT current_user = 'uns_campusia_api',
                   has_table_privilege(current_user, 'public.ubicaciones_uns', 'SELECT'),
                   has_table_privilege(current_user, 'public.ubicaciones_uns', 'INSERT'),
                   has_table_privilege(current_user, 'public.ubicaciones_uns', 'UPDATE'),
                   has_table_privilege(current_user, 'public.ubicaciones_uns', 'DELETE'),
                   has_table_privilege(current_user, 'public.accesos_uns', 'SELECT'),
                   has_schema_privilege(current_user, 'public', 'CREATE')
        """).fetchone() == (True, True, False, False, False, False, False)
