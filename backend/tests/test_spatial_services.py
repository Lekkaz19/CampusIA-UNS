import ast
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import Mock

import pytest

from backend.modules.navegacion import geografia, gps
from backend.modules.navegacion.errors import SpatialInvalid, SpatialNotFound
from backend.modules.proximidad.service import NearbyRequest, nearby


def test_stale_gps_requires_no_database_query():
    conn = Mock()
    data = gps.Measurement(longitud=-78, latitud=-9, precision_m=5,
                           medido=datetime.now(timezone.utc) - timedelta(seconds=gps.MAX_AGE + 1))
    result = gps.validate_position(conn, data)
    assert result['estado'] == 'desactualizada'
    assert result['navegable'] is False
    conn.execute.assert_not_called()


def test_walking_route_shared_node_does_not_recalculate():
    conn = Mock()
    conn.execute.return_value.fetchall.return_value = [
        {'fid': 28, 'nodo_id': 15}, {'fid': 29, 'nodo_id': 15},
    ]
    result = geografia.walking_route(conn, 28, 29)
    assert (result['estado'], result['distancia_m'], result['tramos']) == ('nodo_compartido', 0, 0)
    conn.execute.assert_called_once()


def test_spatial_errors_are_transport_independent():
    conn = Mock()
    conn.execute.return_value.fetchone.return_value = None
    with pytest.raises(SpatialNotFound, match='Referencia geográfica inexistente'):
        nearby(conn, NearbyRequest(referencia=5))
    with pytest.raises(SpatialInvalid, match='Categoría del campus inexistente'):
        nearby(conn, NearbyRequest(referencia=5, categoria=999))
    data = gps.CoordinateRouteRequest(longitud=-78, latitud=-9, precision_m=5,
                                      medido=datetime.now(timezone.utc), destino=5)
    with pytest.raises(SpatialNotFound, match='Destino inexistente'):
        gps.coordinate_route(conn, data)


@pytest.mark.parametrize('path', [
    'navegacion/geografia.py', 'navegacion/gps.py', 'proximidad/service.py', 'mimi/conversacion.py',
])
def test_application_imports_no_http_adapters(path):
    root = Path(__file__).resolve().parents[1] / 'modules'
    syntax = ast.parse((root / path).read_text(encoding='utf8'))
    for item in ast.walk(syntax):
        if isinstance(item, ast.Import):
            dependencies = [alias.name for alias in item.names]
        elif isinstance(item, ast.ImportFrom):
            dependencies = [item.module or '', *[alias.name for alias in item.names]]
        else:
            continue
        assert not any(name.startswith('fastapi') or name.endswith(('router', 'gps_router')) for name in dependencies)
