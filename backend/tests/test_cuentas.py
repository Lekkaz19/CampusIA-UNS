import secrets
from datetime import datetime, timedelta, timezone
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from psycopg import connect
from psycopg.rows import dict_row

from backend.modules.auth.router import digest, password_hash
from backend.infrastructure.postgres import writer
from backend.core.config import Settings
from backend.main import app


def headers(token):
    return {"Authorization": f"Bearer {token}"}


def test_login_does_not_issue_session_using_a_replaced_password(client, monkeypatch):
    from backend.modules.auth import service

    user = uuid4()
    email = f"qa-{user}@campusia.test"
    password = secrets.token_urlsafe(24)
    original = service.password_hash(password)
    replacement = service.password_hash(secrets.token_urlsafe(24))
    client.database.execute(
        "INSERT INTO campusia.usuarios(id,nombre,correo,clave,rol) VALUES (%s,%s,%s,%s,'miembro')",
        (user, "QA de credenciales", email, original),
    )
    verify = service.verify

    def rotate_after_read(value, stored):
        valid = verify(value, stored)
        client.database.execute("UPDATE campusia.usuarios SET clave=%s WHERE id=%s", (replacement, user))
        return valid

    monkeypatch.setattr(service, "verify", rotate_after_read)
    response = client.post("/api/v1/auth/login", json={"correo": email, "clave": password})
    assert response.status_code == 401
    assert response.json() == {"detail": "Correo o contraseña incorrectos."}
    assert client.database.execute(
        "SELECT count(*) AS total FROM campusia.sesiones WHERE usuario=%s", (user,)
    ).fetchone()["total"] == 0


class TransactionWriter:
    def __init__(self, connection):
        self.execute = connection.execute

    def commit(self):
        # Mantiene los intentos visibles durante la prueba sin confirmarlos en PostgreSQL.
        pass


@pytest.fixture
def client():
    settings = Settings.load()
    if settings.environment != 'development' or not settings.writer_conninfo:
        pytest.skip('La suite de escritura requiere el entorno de desarrollo.')
    with connect(settings.writer_conninfo, row_factory=dict_row) as conn:
        if conn.info.dbname != 'uns_campusia_dev':
            pytest.skip('La suite de escritura está limitada a uns_campusia_dev.')
        conn.execute('SELECT 1')

        def isolated_writer():
            # El limitador confirma intentos incluso cuando una credencial es inválida.
            # Conservamos ese comportamiento dentro de la transacción desechable.
            yield TransactionWriter(conn)

        app.dependency_overrides[writer] = isolated_writer
        try:
            with TestClient(app, client=("127.0.0.42", 50000)) as test:
                test.database = conn
                for operation in ('login', 'registro', 'clave'):
                    conn.execute("DELETE FROM campusia.intentos WHERE clave=%s", (digest(operation + ':ip:127.0.0.42'),))
                yield test
        finally:
            app.dependency_overrides.pop(writer, None)
            conn.rollback()


@pytest.fixture
def roles(client):
    tokens = {}
    password = secrets.token_urlsafe(24)
    hashed = password_hash(password)
    for role in ('miembro', 'empleado', 'administrador'):
        email = f"qa-{uuid4()}@campusia.test"
        client.database.execute("INSERT INTO campusia.usuarios(id,nombre,correo,clave,rol) VALUES (%s,%s,%s,%s,%s)",
                                (uuid4(), f"QA {role}", email, hashed, role))
        response = client.post("/api/v1/auth/login", json={"correo": email, "clave": password})
        assert response.status_code == 200
        assert response.json()["perfil"]["rol"] == role
        tokens[role] = response.json()
    yield tokens
    for token in tokens.values():
        client.post("/api/v1/auth/salir", headers=headers(token["token"]))


def test_guest_and_revoked_role_tokens_cannot_use_private_resources(client, roles):
    protected = [('GET', '/admin/usuarios'), ('GET', '/admin/auditoria'),
                 ('PATCH', '/admin/ubicaciones/10'), ('POST', '/gestion/avisos'),
                 ('GET', '/auth/favoritos'), ('GET', '/auth/recientes'),
                 ('GET', '/auth/recorridos'), ('GET', '/auth/navegaciones'), ('GET', '/auth/preferencias')]
    for method, path in protected:
        kwargs = {'json': {'descripcion': 'QA', 'titulo': 'QA', 'categoria': 'comunicado'}} if method != 'GET' else {}
        assert client.request(method, '/api/v1' + path, **kwargs).status_code == 401
    for role, value in roles.items():
        previous = headers(value['token'])
        renewed = client.post('/api/v1/auth/renovar', headers=previous)
        assert renewed.status_code == 200 and renewed.json()['perfil']['rol'] == role
        assert client.get('/api/v1/auth/perfil', headers=previous).status_code == 401
        new = headers(renewed.json()['token'])
        assert client.get('/api/v1/admin/usuarios', headers=new).status_code == (200 if role == 'administrador' else 403)
        assert client.get('/api/v1/gestion/avisos', headers=new).status_code == (403 if role == 'miembro' else 200)
        assert client.post('/api/v1/auth/salir', headers=new).status_code == 204
        assert client.post('/api/v1/auth/renovar', headers=new).status_code == 401


def test_expired_session_and_inactive_account(client, roles):
    member = roles["miembro"]
    employee = roles["empleado"]
    client.database.execute(
        "UPDATE campusia.sesiones SET vence=now()-interval '1 second' WHERE hash=%s",
        (digest(member["token"]),),
    )
    client.database.execute(
        "UPDATE campusia.usuarios SET activo=false WHERE id=%s", (employee["perfil"]["id"],)
    )
    for account in (member, employee):
        auth = headers(account["token"])
        for response in (
            client.get("/api/v1/auth/perfil", headers=auth),
            client.get("/api/v1/auth/favoritos", headers=auth),
            client.post("/api/v1/auth/renovar", headers=auth),
        ):
            assert response.status_code == 401
            assert response.json() == {"detail": "La sesión venció o ya no está activa."}


def test_login_inactive_only_discloses_status_after_password_verification(client):
    uid = uuid4()
    email = f"qa-{uid}@campusia.test"
    password = secrets.token_urlsafe(24)
    client.database.execute(
        "INSERT INTO campusia.usuarios(id,nombre,correo,clave,rol,activo) VALUES (%s,%s,%s,%s,'miembro',false)",
        (uid, "QA inactiva", email, password_hash(password)),
    )
    invalid = client.post("/api/v1/auth/login", json={"correo": email, "clave": secrets.token_urlsafe(24)})
    assert (invalid.status_code, invalid.json()["detail"]) == (401, "Correo o contraseña incorrectos.")
    inactive = client.post("/api/v1/auth/login", json={"correo": email, "clave": password})
    assert (inactive.status_code, inactive.json()["detail"]) == (403, "Tu cuenta está inactiva.")
    assert client.database.execute("SELECT count(*) AS total FROM campusia.sesiones WHERE usuario=%s", (uid,)).fetchone()["total"] == 0


def test_session_and_password_changes_roll_back_if_issuance_fails(client, roles, monkeypatch):
    from backend.modules.auth import service
    from backend.modules.auth.contracts import PasswordChange

    conn = client.database
    auth = headers(roles["miembro"]["token"])
    current = service.resolve_session(conn, auth["Authorization"])
    password = secrets.token_urlsafe(24)
    original = password_hash(password)
    conn.execute("UPDATE campusia.usuarios SET clave=%s WHERE id=%s", (original, current["id"]))

    def issuance_failure(*_args):
        raise RuntimeError("Fallo de emisión QA")

    monkeypatch.setattr(service, "issue", issuance_failure)
    with pytest.raises(RuntimeError, match="Fallo de emisión QA"), conn.transaction():
        service.refresh(current, conn)
    assert service.resolve_session(conn, auth["Authorization"]) == current

    data = PasswordChange(actual=password, nueva=secrets.token_urlsafe(24))
    with pytest.raises(RuntimeError, match="Fallo de emisión QA"), conn.transaction():
        service.change_password(data, current, TransactionWriter(conn), address="127.0.0.42")
    assert service.resolve_session(conn, auth["Authorization"]) == current
    stored = conn.execute("SELECT clave FROM campusia.usuarios WHERE id=%s", (current["id"],)).fetchone()
    assert service.verify(password, stored["clave"])


def test_account_and_notice_changes_roll_back_if_audit_fails(client, roles, monkeypatch):
    from backend.modules.auth.service import resolve_session
    from backend.modules.avisos import service
    from backend.modules.avisos.contracts import Notice, StatusChange
    from backend.modules.usuarios import administration
    from backend.modules.usuarios.contracts import AccountChange

    conn = client.database
    admin = resolve_session(conn, headers(roles["administrador"]["token"])["Authorization"])
    employee_auth = headers(roles["empleado"]["token"])["Authorization"]
    employee = resolve_session(conn, employee_auth)
    notice = service.create(Notice(titulo="QA de auditoría", descripcion="Prueba transaccional",
                                   categoria="comunicado"), employee, conn, sample=True)

    def audit_failure(*_args):
        raise RuntimeError("Fallo de auditoría QA")

    monkeypatch.setattr(administration, "audit", audit_failure)
    with pytest.raises(RuntimeError, match="Fallo de auditoría QA"), conn.transaction():
        administration.change_account(employee["id"], AccountChange(rol="miembro", activo=False), admin, conn)
    assert resolve_session(conn, employee_auth) == employee

    monkeypatch.setattr(service, "audit", audit_failure)
    with pytest.raises(RuntimeError, match="Fallo de auditoría QA"), conn.transaction():
        service.status(notice["id"], StatusChange(estado="publicado"), employee, conn)
    restored = service.manage_detail(notice["id"], employee, conn)
    assert restored["estado"] == "borrador" and restored["publicado"] is None


def test_navigation_history_isolated_and_without_coordinates(client, roles):
    member = headers(roles['miembro']['token'])
    staff = headers(roles['empleado']['token'])
    base = '/api/v1/auth/navegaciones'
    url = f'{base}/{uuid4()}'
    payload = {'estado': 'finalizada', 'segundos_activos': 47, 'distancia_aprox_m': 50, 'recalculos': 1}
    assert client.get(base).status_code == 401
    assert client.put(url, headers=member, json={'destino': 10, 'latitud': 1}).status_code == 422
    assert client.put(url, headers=member, json={'destino': 9223372036854775807}).status_code == 404
    for _ in range(2):
        assert client.put(url, headers=member, json={'destino': 10}).status_code == 204
    assert client.put(url, headers=member, json={'destino': 2}).status_code == 409
    assert client.get(base, headers=staff).json() == []
    assert client.put(url + '/fin', headers=staff, json=payload).status_code == 404
    assert client.put(url + '/fin', headers=member, json={**payload, 'distancia_aprox_m': 53}).status_code == 422
    assert client.put(url + '/fin', headers=member, json={**payload, 'longitud': 1}).status_code == 422
    for _ in range(2):
        assert client.put(url + '/fin', headers=member, json=payload).status_code == 204
    assert client.put(url + '/fin', headers=member, json={**payload, 'estado': 'llegada_aproximada'}).status_code == 409
    for status in ('llegada_aproximada', 'cancelada'):
        second = f'{base}/{uuid4()}'
        assert client.put(second, headers=member, json={'destino': 10}).status_code == 204
        assert client.put(second + '/fin', headers=member, json={**payload, 'estado': status}).status_code == 204
    entries = client.get(base, headers=member).json()
    assert {entry['estado'] for entry in entries} == {'finalizada', 'llegada_aproximada', 'cancelada'}
    assert all(set(entry) == {'id', 'destino', 'nombre', 'inicio', 'fin', 'estado', 'segundos_activos',
                              'distancia_aprox_m', 'recalculos'} for entry in entries)


@pytest.mark.parametrize(("environment", "setting"), [
    ("validation", None), ("validation", "0"), ("production", "1"),
])
def test_registration_closed_in_capabilities_and_post(client, monkeypatch, environment, setting):
    monkeypatch.setattr(app.state, "environment", environment)
    monkeypatch.setattr(app.state, "registration_setting", setting)
    assert client.get("/api/v1/auth/capacidades").json() == {"registro_publico": False}
    response = client.post("/api/v1/auth/registro", json={
        "nombre": "Registro cerrado", "correo": f"qa-{uuid4()}@campusia.test",
        "clave": secrets.token_urlsafe(24),
    })
    assert response.status_code == 403


@pytest.mark.parametrize("email", [
    "alumno@example.org", "alumno@sub.uns.edu.pe", "alumno@uns.edu.pe.example.org",
    "alumno@fake-uns.edu.pe", "alumno@uns.edu.pe.", "alumno@uns.edu.pe@uns.edu.pe",
    "alumno@unſ.edu.pe",
])
def test_register_rejects_noninstitutional_domain(client, email):
    response = client.post("/api/v1/auth/registro", json={
        "nombre": "Registro QA", "correo": email, "clave": secrets.token_urlsafe(24),
    })
    assert response.status_code == 422
    assert response.json() == {
        "detail": "Para registrarte, utiliza tu correo institucional @uns.edu.pe",
    }


@pytest.mark.parametrize(("environment", "setting"), [("development", None), ("validation", "1")])
def test_register_never_grants_role_and_password_change(client, monkeypatch, environment, setting):
    monkeypatch.setattr(app.state, "environment", environment)
    monkeypatch.setattr(app.state, "registration_setting", setting)
    assert client.get("/api/v1/auth/capacidades").json() == {"registro_publico": True}
    email = f"qa-{uuid4()}@uns.edu.pe"
    original, replacement = secrets.token_urlsafe(24), secrets.token_urlsafe(24)
    response = client.post("/api/v1/auth/registro", json={"nombre": "Prueba automatizada", "correo": email.replace("@uns.edu.pe", "@UnS.EDU.Pe"),
                                                        "clave": original, "rol": "administrador"})
    assert response.status_code == 201
    user = response.json()
    try:
        assert user["perfil"]["rol"] == "miembro" and user["perfil"]["verificado"] is False
        assert client.get("/api/v1/auth/perfil", headers=headers(user["token"])).json()["correo"] == email
        assert client.post("/api/v1/auth/registro", json={"nombre": "Duplicada", "correo": email,
                                                          "clave": original}).status_code == 409
        changed = client.put("/api/v1/auth/clave", headers=headers(user["token"]),
                             json={"actual": original, "nueva": replacement})
        assert changed.status_code == 200
        assert client.get("/api/v1/auth/perfil", headers=headers(user["token"])).status_code == 401
        stored = client.database.execute("SELECT clave FROM campusia.usuarios WHERE correo=%s", (email,)).fetchone()["clave"]
        assert stored.startswith("scrypt$") and replacement not in stored
        client.database.execute("UPDATE campusia.sesiones SET vence=now()-interval '1 second' WHERE usuario=%s",
                                (user["perfil"]["id"],))
        assert client.get("/api/v1/auth/perfil", headers=headers(changed.json()["token"])).status_code == 401
    finally:
        client.database.execute("UPDATE campusia.usuarios SET activo=false WHERE correo=%s", (email,))


def test_favorites_history_and_role_permissions(client, roles):
    member = headers(roles["miembro"]["token"])
    staff = headers(roles["empleado"]["token"])
    admin = headers(roles["administrador"]["token"])
    assert client.get("/api/v1/auth/perfil").status_code == 401
    assert client.get("/api/v1/admin/usuarios", headers=member).status_code == 403
    assert client.put("/api/v1/admin/usuarios/" + roles["empleado"]["perfil"]["id"], headers=staff,
                      json={"rol": "administrador", "activo": True}).status_code == 403
    assert client.get("/api/v1/admin/auditoria", headers=admin).status_code == 200
    saved = {r["ficha"] for r in client.get("/api/v1/auth/favoritos", headers=member).json()}
    assert client.put("/api/v1/auth/favoritos/u-10", headers=member).status_code == 204
    assert client.put("/api/v1/auth/recorridos", headers=member, json={"origen": 2, "destino": 10}).status_code == 204
    assert any(row["destino"] == 10 for row in client.get("/api/v1/auth/recorridos", headers=member).json())
    assert any(row["ficha"] == "u-10" for row in client.get("/api/v1/auth/favoritos", headers=member).json())
    if "u-10" not in saved:
        assert client.delete("/api/v1/auth/favoritos/u-10", headers=member).status_code == 204


def test_notice_lifecycle(client, roles):
    member = headers(roles["miembro"]["token"])
    staff = headers(roles["empleado"]["token"])
    admin = headers(roles["administrador"]["token"])
    draft = {"titulo": "Aviso de QA " + uuid4().hex, "descripcion": "Registro automatizado",
             "categoria": "evento", "fid": 10, "importancia": 0,
             "inicio": (datetime.now(timezone.utc) - timedelta(minutes=1)).isoformat()}
    assert client.post("/api/v1/gestion/avisos", headers=member, json=draft).status_code == 403
    response = client.post("/api/v1/gestion/avisos", headers=staff, json=draft)
    assert response.status_code == 201
    notice = response.json()
    path = "/api/v1/gestion/avisos/" + notice["id"]
    try:
        assert notice["prueba"] and notice["estado"] == "borrador"
        assert client.put(path, headers=staff, json={**draft, "descripcion": "Actualizado"}).status_code == 200
        assert client.put(path + "/estado", headers=staff, json={"estado": "publicado"}).status_code == 200
        assert any(row["id"] == notice["id"] for row in client.get("/api/v1/avisos").json())
        assert any(row["id"] == notice["id"] for row in client.get("/api/v1/gestion/avisos", headers=staff).json())
    finally:
        assert client.put(path + "/estado", headers=admin, json={"estado": "retirado"}).status_code == 200
    assert not any(row["id"] == notice["id"] for row in client.get("/api/v1/avisos").json())


def test_rate_limit_and_renew(client, roles):
    email = f"qa-limite-{uuid4()}@campusia.test"
    client.database.execute("INSERT INTO campusia.intentos(clave,inicio,cantidad) VALUES (%s,now(),12)",
                            (digest("login:correo:" + email),))
    assert client.post("/api/v1/auth/login", json={"correo": email, "clave": "intento-limitado"}).status_code == 429
    member = roles["miembro"]["token"]
    renewed = client.post("/api/v1/auth/renovar", headers=headers(member))
    assert renewed.status_code == 200
    assert client.get("/api/v1/auth/perfil", headers=headers(member)).status_code == 401
    assert client.post("/api/v1/auth/salir", headers=headers(renewed.json()["token"])).status_code == 204


def test_admin_filters_permissions_and_catalog(client, roles):
    admin = roles["administrador"]
    staff = roles["empleado"]
    auth = headers(admin["token"])
    users = "/api/v1/admin/usuarios"
    assert client.get("/api/v1/admin/resumen", headers=auth).status_code == 200
    assert client.get(users + "/pagina", headers=headers(staff["token"])).status_code == 403
    result = client.get(users + "/pagina", headers=auth, params={
        "q": staff["perfil"]["correo"], "pruebas": True, "rol": "empleado", "estado": "activo", "limite": 1,
    }).json()
    assert result["total"] == 1 and result["items"][0]["id"] == staff["perfil"]["id"]
    assert client.put(users + "/" + admin["perfil"]["id"], headers=auth,
                      json={"rol": "miembro", "activo": False}).status_code == 409
    assert client.put(users + "/" + staff["perfil"]["id"], headers=auth,
                      json={"rol": "administrador", "activo": True}).json()["rol"] == "administrador"
    assert client.get("/api/v1/auth/perfil", headers=headers(staff["token"])).status_code == 401
    catalog = "/api/v1/admin/ubicaciones/10"
    edit = {"descripcion": "Texto QA aislado", "referencia": "Referencia QA aislada"}
    assert client.patch(catalog, headers=headers(roles["miembro"]["token"]), json=edit).status_code == 403
    assert client.patch(catalog, headers=auth, json=edit).json()["descripcion"] == edit["descripcion"]
    assert client.database.execute("SELECT descripcion, referencia FROM public.ubicaciones_uns WHERE fid=10").fetchone() == {
        "descripcion": edit["descripcion"], "referencia": edit["referencia"],
    }
    today = client.database.execute("SELECT (now() AT TIME ZONE 'America/Lima')::date AS hoy").fetchone()["hoy"]
    trail = client.get("/api/v1/admin/auditoria", headers=auth, params={
        "tipo": "ubicacion.", "usuario": admin["perfil"]["correo"], "desde": today, "hasta": today,
    }).json()
    assert len(trail) == 1 and trail[0]["resultado"] == "Completada"
    assert trail[0]["operacion"] == "ubicacion.texto" and trail[0]["entidad"]


def test_scheduled_and_expired_notice(client, roles):
    auth = headers(roles["administrador"]["token"])
    staff = headers(roles["empleado"]["token"])
    path = "/api/v1/gestion/avisos"
    now = datetime.now(timezone.utc)
    start, end = now + timedelta(minutes=2), now + timedelta(hours=2)
    notice = {"titulo": "QA futuro", "descripcion": "Con fecha de Lima", "categoria": "evento", "fid": 10,
              "inicio": start.isoformat(), "vence": end.isoformat()}
    assert client.post(path, headers=auth, json={**notice, "vence": start.isoformat()}).status_code == 422
    response = client.post(path, headers=auth, json=notice)
    assert response.status_code == 201
    record = response.json()["id"]
    assert client.get(path + "/" + record, headers=staff).status_code == 403
    assert client.get(path + "/" + record, headers=auth).json()["id"] == record
    confirm = lambda: client.put(path + "/" + record + "/estado", headers=auth, json={"estado": "publicado"})
    publication = confirm()
    assert publication.status_code == 200
    assert datetime.fromisoformat(publication.json()["publicado"]) == start
    assert confirm().status_code == 409
    assert client.get(path, headers=auth, params={"q": "Fecha de Lima", "estado": "programado"}).json()[0]["id"] == record
    assert not any(row["id"] == record for row in client.get("/api/v1/avisos").json())

    # Simulate crossing the boundary without sleeping for two minutes.
    client.database.execute(
        "UPDATE campusia.avisos SET inicio=now(), publicado=now() WHERE id=%s", (record,))
    assert client.get('/api/v1/avisos/' + record).json()['id'] == record
    assert client.get(path, headers=auth, params={'q': 'Fecha de Lima', 'estado': 'publicado'}).json()[0]['id'] == record
    for role in ('administrador', 'miembro'):
        assert client.get('/api/v1/avisos/' + record, headers=headers(roles[role]['token'])).json()['id'] == record

    client.database.execute("UPDATE campusia.avisos SET inicio=now()-interval '2 hours',vence=now()-interval '1 hour' WHERE id=%s",
                            (record,))
    assert client.get(path, headers=auth, params={"q": notice["titulo"], "estado": "vencido"}).json()[0]["id"] == record
    assert not any(row["id"] == record for row in client.get("/api/v1/avisos").json())


def test_draft_duration_uses_actual_publication_time(client, roles):
    auth = headers(roles['empleado']['token'])
    path = '/api/v1/gestion/avisos'
    original = datetime.now(timezone.utc) - timedelta(days=3)
    draft = {'titulo': 'Prueba duración', 'descripcion': 'Borrador con inicio al publicar.', 'categoria': 'comunicado',
             'inicio': original.isoformat(), 'vence': (original + timedelta(hours=1)).isoformat(),
             'inicio_al_publicar': True, 'duracion': 'hour'}
    response = client.post(path, headers=auth, json=draft)
    assert response.status_code == 201
    notice = response.json()
    published = client.put(path + '/' + notice['id'] + '/estado', headers=auth, json={'estado': 'publicado'})
    assert published.status_code == 200
    item = published.json()
    start, end = [datetime.fromisoformat(item[field]) for field in ('inicio', 'vence')]
    assert start > original and end - start == timedelta(hours=1)


def test_gps_history_isolated_and_contains_no_coordinates(client, roles):
    member = headers(roles['miembro']['token'])
    staff = headers(roles['empleado']['token'])
    endpoint = '/api/v1/auth/recorridos-gps'
    opposite = '/api/v1/auth/recorridos'
    assert client.put(endpoint, headers=member, json={'destino': 10, 'distancia_m': 321}).status_code == 422
    assert client.put(endpoint, headers=member, json={'destino': 10, 'distancia_m': 320}).status_code == 204
    assert client.put(endpoint, headers=member, json={'destino': 10, 'distancia_m': 330}).status_code == 204
    routes = client.get(opposite, headers=member).json()
    assert len(routes) == 1
    assert routes[0]['modo'] == 'gps' and routes[0]['origen'] is None and routes[0]['distancia_m'] == 330
    assert 'latitud' not in routes[0] and 'longitud' not in routes[0]
    assert client.get(opposite, headers=staff).json() == []
    assert client.delete(endpoint + '/10', headers=staff).status_code == 204
    assert len(client.get(opposite, headers=member).json()) == 1
    assert client.delete(endpoint + '/10', headers=member).status_code == 204
    assert client.get(opposite, headers=member).json() == []


def test_map_notices_share_public_policy_and_follow_transitions(client, roles):
    staff = headers(roles['empleado']['token'])
    path = '/api/v1/gestion/avisos'
    public = '/api/v1/avisos'
    place = next(item for item in client.get('/api/v1/ubicaciones').json() if 'CEIDUNS' in (item['nombre'] or ''))
    fid = place['fid']
    moment = datetime.now(timezone.utc)
    base = {'titulo': 'QA CEIDUNS', 'descripcion': 'Detalle ' * 180,
            'categoria': 'mantenimiento', 'fid': fid, 'inicio': (moment - timedelta(hours=1)).isoformat()}
    first = client.post(path, headers=staff, json=base).json()['id']
    high = client.post(path, headers=staff, json={**base, 'titulo': 'QA prioridad alta', 'importancia': 2,
                      'inicio': (moment + timedelta(hours=1)).isoformat()}).json()['id']
    assert client.get(public + '/' + first).status_code == 404
    assert client.put(path + '/' + first + '/estado', headers=staff, json={'estado': 'publicado'}).status_code == 200
    assert client.put(path + '/' + high + '/estado', headers=staff, json={'estado': 'publicado'}).status_code == 200
    assert client.get(public + '/' + high).status_code == 404
    map_response = client.get(public + '/mapa')
    assert map_response.headers['cache-control'] == 'no-store'
    result = map_response.json()
    group = result['ubicaciones'][str(fid)]
    assert group['total'] >= 1 and result['proximo_cambio']
    ids = {item['id'] for item in client.get(public, params={'fid': fid}).json()}
    assert first in ids and high not in ids
    detail = client.get(public + '/' + first).json()
    assert detail['prueba'] and detail['lugar_nombre'] and len(detail['descripcion']) > 1000

    client.database.execute("UPDATE campusia.avisos SET inicio=now()-interval '1 hour', vence=now()+interval '1 hour' WHERE id=%s",
                            (high,))
    result = client.get(public + '/mapa').json()['ubicaciones'][str(fid)]
    assert result['alta'] and result['total'] >= 2 and result['pruebas'] >= 2
    assert high in {notice['id'] for notice in result['destacados']}
    assert client.get(public + '/' + high).status_code == 200

    environment = app.state.environment
    try:
        app.state.environment = 'production'
        assert client.get(public + '/' + high).status_code == 404
        production = client.get(public + '/mapa').json()['ubicaciones'].get(str(fid), {})
        assert production.get('pruebas', 0) == 0
    finally:
        app.state.environment = environment

    client.database.execute("UPDATE campusia.avisos SET inicio=now()-interval '2 hours', vence=now()-interval '1 hour' WHERE id=%s",
                            (high,))
    assert client.get(public + '/' + high).status_code == 404
    assert client.put(path + '/' + first + '/estado', headers=staff, json={'estado': 'retirado'}).status_code == 200
    remaining = client.get(public + '/mapa').json()['ubicaciones'].get(str(fid), {})
    assert {first, high}.isdisjoint({notice['id'] for notice in remaining.get('destacados', [])})
