"""Autenticación y sesiones opacas de CampusIA."""
import hashlib
import hmac
import re
import secrets
from threading import BoundedSemaphore
from datetime import date, datetime, timedelta, timezone
from typing import Annotated, Literal
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, Header, HTTPException, Path, Query, Request
from psycopg import Connection
from psycopg.types.json import Jsonb
from pydantic import BaseModel, ConfigDict, Field

from .db import connection, writer
from .geografia import route

router = APIRouter(prefix="/api/v1", tags=["Cuentas"])
DB = Annotated[Connection, Depends(writer)]
Role = Literal["miembro", "empleado", "administrador"]
ACCOUNT = "id,nombre,correo,rol,activo,verificado,creado,actualizado,preferencias"
SESSION_TIME = timedelta(days=7)
SESSION_LIMIT = timedelta(days=30)
EMAIL = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")
FAKE_SALT = bytes(16)
PASSWORD_SLOTS = BoundedSemaphore(1)


def digest(text):
    return hashlib.sha256(text.encode()).hexdigest()


def password_hash(password, salt=None):
    salt = secrets.token_bytes(16) if salt is None else salt
    if not PASSWORD_SLOTS.acquire(timeout=2):
        raise HTTPException(503, "Autenticación ocupada. Intenta nuevamente.", headers={"Retry-After": "2"})
    try:
        value = hashlib.scrypt(password.encode(), salt=salt, n=2**17, r=8, p=1, maxmem=192 * 1024 * 1024)
    finally:
        PASSWORD_SLOTS.release()
    return f"scrypt$131072$8$1${salt.hex()}${value.hex()}"


def verify(password, stored):
    salt = bytes.fromhex(stored.split("$")[4]) if stored else FAKE_SALT
    return hmac.compare_digest(password_hash(password, salt), stored or "")


def validate_password(password):
    if len(password) < 12 or password.isspace():
        raise HTTPException(422, "Usa una contraseña de al menos 12 caracteres.")


class Login(BaseModel):
    correo: str = Field(max_length=254)
    clave: str = Field(min_length=1, max_length=128)


class Register(Login):
    nombre: str = Field(min_length=2, max_length=100)


class PasswordChange(BaseModel):
    actual: str = Field(min_length=1, max_length=128)
    nueva: str = Field(min_length=12, max_length=128)


class AccountChange(BaseModel):
    rol: Role
    activo: bool


class HistoryRecord(BaseModel):
    tipo: Literal['consulta', 'vista_previa'] = 'consulta'
    origen: int = Field(gt=0, le=2**63 - 1)
    destino: int = Field(gt=0, le=2**63 - 1)


class CatalogChange(BaseModel):
    descripcion: str | None = Field(default=None, max_length=1000)
    referencia: str | None = Field(default=None, max_length=500)


def credentials_email(value):
    email = value.strip().lower()
    if not EMAIL.fullmatch(email):
        raise HTTPException(422, "Ingresa un correo válido.")
    return email


def throttle(conn, request, operation, email=None):
    address = request.client.host if request.client else "local"
    keys = [digest(operation + ":ip:" + address)]
    if email:
        keys.append(digest(operation + ":correo:" + email))
    attempts = []
    for key in sorted(keys):
        row = conn.execute("""
            INSERT INTO campusia.intentos(clave,inicio,cantidad) VALUES (%s,now(),1)
            ON CONFLICT(clave) DO UPDATE SET
              cantidad=CASE WHEN campusia.intentos.inicio < now()-interval '15 minutes'
                           THEN 1 ELSE campusia.intentos.cantidad+1 END,
              inicio=CASE WHEN campusia.intentos.inicio < now()-interval '15 minutes'
                         THEN now() ELSE campusia.intentos.inicio END RETURNING cantidad
        """, (key,)).fetchone()
        attempts.append(row["cantidad"])
    conn.commit()
    if max(attempts) > (12 if operation == "login" else 6):
        raise HTTPException(429, "Demasiados intentos. Prueba en 15 minutos.", headers={"Retry-After": "900"})


def account(conn, user):
    return conn.execute("SELECT " + ACCOUNT + " FROM campusia.usuarios WHERE id=%s", (user,)).fetchone()


def issue(conn, user, limit=None):
    now = datetime.now(timezone.utc)
    token = secrets.token_urlsafe(32)
    limit = limit or now + SESSION_LIMIT
    expires = min(now + SESSION_TIME, limit)
    conn.execute('DELETE FROM campusia.sesiones WHERE usuario=%s AND vence<=now()', (user,))
    conn.execute("INSERT INTO campusia.sesiones(hash,usuario,vence,limite) VALUES (%s,%s,%s,%s)",
                 (digest(token), user, expires, limit))
    return {"token": token, "vence": expires, "perfil": account(conn, user)}


def session(conn: DB, authorization: Annotated[str | None, Header()] = None):
    if not authorization or not re.fullmatch(r"Bearer [A-Za-z0-9_-]{43}", authorization):
        raise HTTPException(401, "Inicia sesión para continuar.")
    key = digest(authorization[7:])
    record = conn.execute("""
        SELECT u.id,u.rol,s.limite,s.hash FROM campusia.sesiones s
        JOIN campusia.usuarios u ON u.id=s.usuario
        WHERE s.hash=%s AND s.vence>now() AND u.activo
    """, (key,)).fetchone()
    if not record:
        raise HTTPException(401, "La sesión venció o ya no está activa.")
    return record


Session = Annotated[dict, Depends(session)]


def require(session, *roles):
    if session["rol"] not in roles:
        raise HTTPException(403, "Tu cuenta no tiene permiso para esta acción.")


def audit(conn, author, operation, record):
    conn.execute("INSERT INTO campusia.auditoria(id,autor,operacion,objeto) VALUES (%s,%s,%s,%s)",
                 (uuid4(), author, operation, str(record)))


@router.get("/auth/capacidades")
def account_capabilities(request: Request):
    return {"registro_publico": request.app.state.environment == 'development'}


@router.post("/auth/registro", status_code=201)
def register(data: Register, request: Request, conn: DB):
    if request.app.state.environment != 'development':
        raise HTTPException(403, "El registro público estará disponible cuando se habilite la verificación de cuentas.")
    email = credentials_email(data.correo)
    name = data.nombre.strip()
    if len(name) < 2:
        raise HTTPException(422, "Ingresa tu nombre.")
    validate_password(data.clave)
    throttle(conn, request, "registro")
    user = uuid4()
    row = conn.execute("""
        INSERT INTO campusia.usuarios(id,nombre,correo,clave,rol) VALUES (%s,%s,%s,%s,'miembro')
        ON CONFLICT(correo) DO NOTHING RETURNING id
    """, (user, name, email, password_hash(data.clave))).fetchone()
    if not row:
        raise HTTPException(409, "Ya existe una cuenta con ese correo.")
    return issue(conn, user)


@router.post("/auth/login")
def login(data: Login, request: Request, conn: DB):
    email = credentials_email(data.correo)
    throttle(conn, request, "login", email)
    user = conn.execute("SELECT id,clave,activo FROM campusia.usuarios WHERE correo=%s", (email,)).fetchone()
    correct = verify(data.clave, user["clave"] if user else None)
    if not correct or not user["activo"]:
        raise HTTPException(401, "Correo o contraseña incorrectos.")
    return issue(conn, user["id"])


@router.get("/auth/perfil")
def profile(current: Session, conn: DB):
    return account(conn, current["id"])


@router.post("/auth/renovar")
def refresh(current: Session, conn: DB):
    previous = conn.execute("DELETE FROM campusia.sesiones WHERE hash=%s RETURNING hash", (current["hash"],)).fetchone()
    if not previous:
        raise HTTPException(401, "La sesión ya no está activa.")
    return issue(conn, current["id"], current["limite"])


@router.post("/auth/salir", status_code=204)
def logout(current: Session, conn: DB):
    conn.execute("DELETE FROM campusia.sesiones WHERE hash=%s", (current["hash"],))


@router.put("/auth/clave")
def change_password(data: PasswordChange, request: Request, current: Session, conn: DB):
    validate_password(data.nueva)
    throttle(conn, request, "clave", str(current["id"]))
    stored = conn.execute("SELECT clave FROM campusia.usuarios WHERE id=%s FOR UPDATE", (current["id"],)).fetchone()
    if not verify(data.actual, stored["clave"]):
        raise HTTPException(422, "La contraseña actual no coincide.")
    conn.execute("UPDATE campusia.usuarios SET clave=%s,actualizado=now() WHERE id=%s",
                 (password_hash(data.nueva), current["id"]))
    conn.execute("DELETE FROM campusia.sesiones WHERE usuario=%s", (current["id"],))
    return issue(conn, current["id"])


@router.get("/auth/preferencias")
def preferences(current: Session, conn: DB):
    return account(conn, current["id"])["preferencias"]


class Preferences(BaseModel):
    mapa_satelital: bool = False


@router.put("/auth/preferencias")
def update_preferences(data: Preferences, current: Session, conn: DB):
    conn.execute("UPDATE campusia.usuarios SET preferencias=%s,actualizado=now() WHERE id=%s",
                 (Jsonb(data.model_dump()), current["id"]))
    return data


def canonical_ficha(conn, ficha):
    match = re.fullmatch(r"(u|e)-([1-9]\d{0,15})(?:-a-([1-9]\d{0,15}))?", ficha)
    if not match:
        return False
    kind, first, room = match.groups()
    if kind == "u":
        return ficha if not room and conn.execute('SELECT 1 FROM public.ubicaciones_uns WHERE fid=%s', (int(first),)).fetchone() else None
    if room:
        match = conn.execute("""SELECT 1 FROM public.ambientes_uns a JOIN public.pisos_uns p ON p.id=a.piso_id
                               WHERE p.edificio_id=%s AND a.id=%s""", (int(first), int(room))).fetchone()
        return ficha if match else None
    building = conn.execute("SELECT 1 FROM public.edificios_uns WHERE id=%s", (int(first),)).fetchone()
    if not building:
        return None
    linked = conn.execute("""
        SELECT e.ubicacion_id, (SELECT count(*) FROM public.edificios_ubicaciones_uns m
          WHERE m.ubicacion_id=e.ubicacion_id) AS asociados
        FROM public.edificios_ubicaciones_uns e WHERE e.edificio_id=%s
    """, (int(first),)).fetchall()
    return f"u-{linked[0]['ubicacion_id']}" if len(linked) == 1 and linked[0]['asociados'] == 1 else ficha


@router.get("/auth/favoritos")
def favorites(current: Session, conn: DB):
    return conn.execute("SELECT ficha,creado FROM campusia.favoritos WHERE usuario=%s ORDER BY creado DESC",
                        (current["id"],)).fetchall()


@router.put("/auth/favoritos/{ficha}", status_code=204)
def add_favorite(ficha: str, current: Session, conn: DB):
    canonical = canonical_ficha(conn, ficha)
    if not canonical:
        raise HTTPException(404, "Ficha no disponible.")
    conn.execute("INSERT INTO campusia.favoritos(usuario,ficha) VALUES (%s,%s) ON CONFLICT DO NOTHING",
                 (current["id"], canonical))


@router.delete("/auth/favoritos/{ficha}", status_code=204)
def delete_favorite(ficha: str, current: Session, conn: DB):
    conn.execute("DELETE FROM campusia.favoritos WHERE usuario=%s AND ficha=%s", (current["id"], canonical_ficha(conn, ficha) or ficha))


@router.get("/auth/recorridos")
def history(current: Session, conn: DB):
    return conn.execute("""
        SELECT r.origen,r.destino,r.usado,u.nombre,o.nombre AS origen_nombre,r.distancia_m,r.tipo,'manual' AS modo
        FROM campusia.recorridos r JOIN public.ubicaciones_uns u ON u.fid=r.destino
        JOIN public.ubicaciones_uns o ON o.fid=r.origen WHERE r.usuario=%s
        UNION ALL
        SELECT NULL,g.destino,g.usado,u.nombre,NULL,g.distancia_m,'vista_previa','gps'
        FROM campusia.recorridos_gps g JOIN public.ubicaciones_uns u ON u.fid=g.destino WHERE g.usuario=%s
        ORDER BY usado DESC,origen,destino
    """, (current["id"], current["id"])).fetchall()


@router.put("/auth/recorridos", status_code=204)
def add_history(data: HistoryRecord, current: Session, conn: DB, geo: Annotated[Connection, Depends(connection)]):
    rows = conn.execute("SELECT ubicacion_id FROM public.ubicaciones_red_uns WHERE ubicacion_id IN (%s,%s)",
                        (data.origen, data.destino)).fetchall()
    if {row["ubicacion_id"] for row in rows} != {data.origen, data.destino}:
        raise HTTPException(404, "Recorrido no disponible.")
    distance = None
    if data.tipo == 'vista_previa':
        result = route(geo, data.origen, data.destino)
        if not result['tramos'] or result['distancia_m'] is None:
            raise HTTPException(422, 'La vista previa no tiene un trazado disponible.')
        distance = round(result['distancia_m'], 2)
    conn.execute("""
        INSERT INTO campusia.recorridos(usuario,origen,destino,distancia_m,tipo) VALUES (%s,%s,%s,%s,%s)
        ON CONFLICT(usuario,origen,destino) DO UPDATE SET usado=CASE
            WHEN EXCLUDED.tipo='consulta' AND campusia.recorridos.tipo='vista_previa' THEN campusia.recorridos.usado
            ELSE now() END,
          distancia_m=coalesce(EXCLUDED.distancia_m,campusia.recorridos.distancia_m),
          tipo=CASE WHEN EXCLUDED.tipo='vista_previa' THEN EXCLUDED.tipo ELSE campusia.recorridos.tipo END
    """, (current["id"], data.origen, data.destino, distance, data.tipo))


@router.delete('/auth/recorridos/{origen}/{destino}', status_code=204)
def delete_history(origen: Annotated[int, Path(gt=0, le=2**63-1)], destino: Annotated[int, Path(gt=0, le=2**63-1)], current: Session, conn: DB):
    conn.execute('DELETE FROM campusia.recorridos WHERE usuario=%s AND origen=%s AND destino=%s',
                 (current['id'], origen, destino))


class NavigationStart(BaseModel):
    model_config = ConfigDict(extra='forbid')
    destino: int = Field(gt=0, le=2**63-1)


class NavigationEnd(BaseModel):
    model_config = ConfigDict(extra='forbid')
    estado: Literal['llegada_aproximada','finalizada','cancelada']
    segundos_activos: int = Field(ge=0, le=43200)
    distancia_aprox_m: int | None = Field(default=None, ge=0, le=60000, multiple_of=10)
    recalculos: int = Field(default=0, ge=0, le=3600)


@router.get('/auth/navegaciones')
def navigation_history(current: Session, conn: DB):
    return conn.execute("""
        SELECT n.id,n.destino,u.nombre,n.inicio,n.fin,n.estado,n.segundos_activos,n.distancia_aprox_m,n.recalculos
        FROM campusia.navegaciones n JOIN public.ubicaciones_uns u ON u.fid=n.destino
        WHERE usuario=%s ORDER BY inicio DESC,id
    """, (current['id'],)).fetchall()


@router.put('/auth/navegaciones/{session_id}', status_code=204)
def start_navigation(session_id: UUID, data: NavigationStart, current: Session, conn: DB):
    if not conn.execute('SELECT 1 FROM public.ubicaciones_red_uns WHERE ubicacion_id=%s', (data.destino,)).fetchone():
        raise HTTPException(404, 'Destino sin conexión peatonal.')
    inserted = conn.execute("""
        INSERT INTO campusia.navegaciones(usuario,id,destino) VALUES (%s,%s,%s)
        ON CONFLICT(usuario,id) DO NOTHING RETURNING destino
    """, (current['id'], session_id, data.destino)).fetchone()
    if not inserted:
        existing = conn.execute('SELECT destino FROM campusia.navegaciones WHERE usuario=%s AND id=%s',
                                (current['id'], session_id)).fetchone()
        if existing['destino'] != data.destino:
            raise HTTPException(409, 'La sesión pertenece a otro destino.')


@router.put('/auth/navegaciones/{session_id}/fin', status_code=204)
def end_navigation(session_id: UUID, data: NavigationEnd, current: Session, conn: DB):
    entry = conn.execute("""
        SELECT estado FROM campusia.navegaciones WHERE usuario=%s AND id=%s FOR UPDATE
    """, (current['id'], session_id)).fetchone()
    if not entry:
        raise HTTPException(404, 'Sesión de navegación inexistente.')
    if entry['estado'] != 'iniciada':
        if entry['estado'] != data.estado:
            raise HTTPException(409, 'La sesión ya fue finalizada.')
        return
    conn.execute("""
        UPDATE campusia.navegaciones SET fin=now(),estado=%s,segundos_activos=%s,distancia_aprox_m=%s,recalculos=%s
        WHERE usuario=%s AND id=%s
    """, (data.estado, data.segundos_activos, data.distancia_aprox_m, data.recalculos, current['id'], session_id))


class GPSHistoryRecord(BaseModel):
    destino: int = Field(gt=0, le=2**63-1)
    distancia_m: int = Field(ge=0, le=20000, multiple_of=10)


@router.put('/auth/recorridos-gps', status_code=204)
def add_gps_history(data: GPSHistoryRecord, current: Session, conn: DB):
    if not conn.execute('SELECT 1 FROM public.ubicaciones_red_uns WHERE ubicacion_id=%s', (data.destino,)).fetchone():
        raise HTTPException(404, 'Destino sin conexión peatonal.')
    conn.execute("""
        INSERT INTO campusia.recorridos_gps(usuario,destino,distancia_m) VALUES (%s,%s,%s)
        ON CONFLICT(usuario,destino) DO UPDATE SET usado=now(),distancia_m=EXCLUDED.distancia_m
    """, (current['id'], data.destino, data.distancia_m))


@router.delete('/auth/recorridos-gps/{destino}', status_code=204)
def delete_gps_history(destino: Annotated[int, Path(gt=0, le=2**63-1)], current: Session, conn: DB):
    conn.execute('DELETE FROM campusia.recorridos_gps WHERE usuario=%s AND destino=%s', (current['id'], destino))


@router.get('/auth/recientes')
def recent_entries(current: Session, conn: DB):
    return conn.execute('SELECT ficha,consultado FROM campusia.recientes WHERE usuario=%s ORDER BY consultado DESC,ficha',
                        (current['id'],)).fetchall()


@router.put('/auth/recientes/{ficha}', status_code=204)
def add_recent(ficha: str, current: Session, conn: DB):
    key = canonical_ficha(conn, ficha)
    if not key:
        raise HTTPException(404, 'Ficha no disponible.')
    conn.execute("""
        INSERT INTO campusia.recientes(usuario,ficha) VALUES (%s,%s)
        ON CONFLICT(usuario,ficha) DO UPDATE SET consultado=now()
    """, (current['id'], key))


@router.delete('/auth/recientes/{ficha}', status_code=204)
def delete_recent(ficha: str, current: Session, conn: DB):
    key = canonical_ficha(conn, ficha) or ficha
    conn.execute('DELETE FROM campusia.recientes WHERE usuario=%s AND ficha=%s', (current['id'], key))


@router.delete('/auth/recientes', status_code=204)
def clear_recent(current: Session, conn: DB):
    conn.execute('DELETE FROM campusia.recientes WHERE usuario=%s', (current['id'],))


@router.get("/admin/usuarios")
def users(current: Session, conn: DB):
    require(current, "administrador")
    return conn.execute("SELECT " + ACCOUNT + " FROM campusia.usuarios ORDER BY creado DESC LIMIT 200").fetchall()


@router.get("/admin/resumen")
def admin_summary(current: Session, conn: DB):
    require(current, "administrador")
    counts = conn.execute("""
        SELECT count(*) FILTER (WHERE activo) AS activos,
          count(*) FILTER (WHERE rol='miembro') AS miembros,
          count(*) FILTER (WHERE rol='empleado') AS empleados,
          count(*) FILTER (WHERE rol='administrador') AS administradores
        FROM campusia.usuarios WHERE correo !~ '^qa-'
    """).fetchone()
    notices = conn.execute("""
        SELECT count(*) FILTER (WHERE estado='publicado' AND inicio<=now()
          AND (vence IS NULL OR vence>now())) AS publicados,
          count(*) FILTER (WHERE estado='publicado' AND inicio>now()) AS programados,
          count(*) FILTER (WHERE estado='borrador') AS borradores FROM campusia.avisos
    """).fetchone()
    return {"usuarios": counts, "avisos": notices, "actividad": audit_trail(current, conn, limite=5)}


@router.get("/admin/usuarios/pagina")
def users_page(current: Session, conn: DB, q: str = Query("", max_length=120),
               rol: Role | None = None, estado: Literal["todos", "activo", "inactivo"] = "todos",
               pruebas: bool = False, orden: Literal["reciente", "nombre"] = "reciente",
               limite: int = Query(12, ge=1, le=50), offset: int = Query(0, ge=0)):
    require(current, "administrador")
    filters = """ FROM campusia.usuarios WHERE (%s::text IS NULL OR rol=%s)
      AND (%s='todos' OR activo=(%s='activo'))
      AND (%s OR correo !~ '^qa-')
      AND (strpos(lower(nombre), %s)>0 OR strpos(lower(correo), %s)>0)"""
    term = q.strip().lower()
    params = (rol, rol, estado, estado, pruebas, term, term)
    total = conn.execute("SELECT count(*) AS total" + filters, params).fetchone()["total"]
    ordering = "lower(nombre),id" if orden == "nombre" else "creado DESC,id"
    items = conn.execute("SELECT " + ACCOUNT + ", correo ~ '^qa-' AS prueba" + filters +
                         " ORDER BY " + ordering + " LIMIT %s OFFSET %s", (*params, limite, offset)).fetchall()
    return {"total": total, "items": items}


@router.put("/admin/usuarios/{user}")
def change_account(user: UUID, data: AccountChange, current: Session, conn: DB):
    require(current, "administrador")
    conn.execute('SELECT pg_advisory_xact_lock(294012)')
    actor = account(conn, current['id'])
    if not actor or not actor['activo'] or actor['rol'] != 'administrador':
        raise HTTPException(403, 'La cuenta ya no tiene permiso de administración.')
    if user == current["id"]:
        raise HTTPException(409, "Gestiona tu propia cuenta desde Perfil.")
    target = account(conn, user)
    if not target:
        raise HTTPException(404, "Usuario no encontrado.")
    if target['rol'] == 'administrador' and target['activo'] and (not data.activo or data.rol != 'administrador'):
        remaining = conn.execute(
            "SELECT count(*) AS total FROM campusia.usuarios WHERE activo AND rol='administrador' AND id<>%s",
            (user,)).fetchone()['total']
        if not remaining:
            raise HTTPException(409, "Debe quedar al menos un administrador activo.")
    if not conn.execute("UPDATE campusia.usuarios SET rol=%s,activo=%s,actualizado=now() WHERE id=%s RETURNING id",
                        (data.rol, data.activo, user)).fetchone():
        raise HTTPException(404, "Usuario no encontrado.")
    conn.execute("DELETE FROM campusia.sesiones WHERE usuario=%s", (user,))
    audit(conn, current["id"], "cuenta.actualizar", user)
    return account(conn, user)


@router.get("/admin/auditoria")
def audit_trail(current: Session, conn: DB, tipo: str = "", usuario: str = "",
                desde: date | None = None, hasta: date | None = None,
                limite: Annotated[int, Query(ge=1, le=100)] = 40,
                offset: Annotated[int, Query(ge=0)] = 0):
    require(current, "administrador")
    return conn.execute("""
        SELECT a.id,a.operacion,a.fecha,u.nombre AS responsable,
          coalesce(obj.nombre,n.titulo,g.nombre,'Registro no disponible') AS entidad,
          'Completada' AS resultado
        FROM campusia.auditoria a JOIN campusia.usuarios u ON u.id=a.autor
        LEFT JOIN campusia.usuarios obj ON strpos(a.operacion,'cuenta.')=1 AND obj.id::text=a.objeto
        LEFT JOIN campusia.avisos n ON strpos(a.operacion,'aviso.')=1 AND n.id::text=a.objeto
        LEFT JOIN public.ubicaciones_uns g ON strpos(a.operacion,'ubicacion.')=1 AND g.fid::text=a.objeto
        WHERE strpos(a.operacion,%s)=1 AND strpos(lower(u.nombre || ' ' || u.correo),%s)>0
          AND (%s::date IS NULL OR (a.fecha AT TIME ZONE 'America/Lima')::date >= %s)
          AND (%s::date IS NULL OR (a.fecha AT TIME ZONE 'America/Lima')::date <= %s)
        ORDER BY a.fecha DESC,a.id LIMIT %s OFFSET %s
    """, (tipo, usuario.lower().strip(), desde, desde, hasta, hasta, limite, offset)).fetchall()


@router.patch("/admin/ubicaciones/{fid}")
def update_location(fid: int, data: CatalogChange, current: Session, conn: DB):
    require(current, "administrador")
    fields = data.model_fields_set
    if not fields:
        raise HTTPException(422, "Indica al menos un campo.")
    row = conn.execute("""
        UPDATE public.ubicaciones_uns SET descripcion=CASE WHEN %s THEN %s ELSE descripcion END,
          referencia=CASE WHEN %s THEN %s ELSE referencia END WHERE fid=%s RETURNING fid,descripcion,referencia
    """, ("descripcion" in fields, data.descripcion, "referencia" in fields, data.referencia, fid)).fetchone()
    if not row:
        raise HTTPException(404, "Ubicación no encontrada.")
    audit(conn, current["id"], "ubicacion.texto", fid)
    return row
