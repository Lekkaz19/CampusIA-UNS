"""Administración de cuentas, auditoría y edición textual del catálogo."""
from backend.core.application_errors import ApplicationError, Failure
from backend.infrastructure.audit import audit
from backend.modules.auth.policies import allows, require
from backend.modules.auth.repository import ACCOUNT, account, revoke_all
from backend.modules.avisos.policies import ACTIVE


def users(current, conn):
    require(current, "administrador")
    return conn.execute("SELECT " + ACCOUNT + " FROM campusia.usuarios ORDER BY creado DESC LIMIT 200").fetchall()


def admin_summary(current, conn):
    require(current, "administrador")
    counts = conn.execute("""
        SELECT count(*) FILTER (WHERE activo) AS activos,
          count(*) FILTER (WHERE rol='miembro') AS miembros,
          count(*) FILTER (WHERE rol='empleado') AS empleados,
          count(*) FILTER (WHERE rol='administrador') AS administradores
        FROM campusia.usuarios WHERE correo !~ '^qa-'
    """).fetchone()
    notices = conn.execute(f"""
        SELECT count(*) FILTER (WHERE estado='publicado' AND {ACTIVE}) AS publicados,
          count(*) FILTER (WHERE estado='publicado' AND inicio>now()) AS programados,
          count(*) FILTER (WHERE estado='borrador') AS borradores FROM campusia.avisos
    """).fetchone()
    return {"usuarios": counts, "avisos": notices, "actividad": audit_trail(current, conn, limite=5)}


def users_page(current, conn, q, rol, estado, pruebas, orden, limite, offset):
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


def change_account(user, data, current, conn):
    require(current, "administrador")
    conn.execute('SELECT pg_advisory_xact_lock(294012)')
    actor = account(conn, current['id'])
    if not actor or not actor['activo'] or not allows(actor, 'administrador'):
        raise ApplicationError(Failure.FORBIDDEN, 'La cuenta ya no tiene permiso de administración.')
    if user == current["id"]:
        raise ApplicationError(Failure.CONFLICT, "Gestiona tu propia cuenta desde Perfil.")
    target = account(conn, user)
    if not target:
        raise ApplicationError(Failure.NOT_FOUND, "Usuario no encontrado.")
    if target['rol'] == 'administrador' and target['activo'] and (not data.activo or data.rol != 'administrador'):
        remaining = conn.execute(
            "SELECT count(*) AS total FROM campusia.usuarios WHERE activo AND rol='administrador' AND id<>%s",
            (user,)).fetchone()['total']
        if not remaining:
            raise ApplicationError(Failure.CONFLICT, "Debe quedar al menos un administrador activo.")
    if not conn.execute("UPDATE campusia.usuarios SET rol=%s,activo=%s,actualizado=now() WHERE id=%s RETURNING id",
                        (data.rol, data.activo, user)).fetchone():
        raise ApplicationError(Failure.NOT_FOUND, "Usuario no encontrado.")
    revoke_all(conn, user)
    audit(conn, current["id"], "cuenta.actualizar", user)
    return account(conn, user)


def audit_trail(current, conn, tipo="", usuario="", desde=None, hasta=None, limite=40, offset=0):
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


def update_location(fid, data, current, conn):
    require(current, "administrador")
    fields = data.model_fields_set
    if not fields:
        raise ApplicationError(Failure.INVALID, "Indica al menos un campo.")
    row = conn.execute("""
        UPDATE public.ubicaciones_uns SET descripcion=CASE WHEN %s THEN %s ELSE descripcion END,
          referencia=CASE WHEN %s THEN %s ELSE referencia END WHERE fid=%s RETURNING fid,descripcion,referencia
    """, ("descripcion" in fields, data.descripcion, "referencia" in fields, data.referencia, fid)).fetchone()
    if not row:
        raise ApplicationError(Failure.NOT_FOUND, "Ubicación no encontrada.")
    audit(conn, current["id"], "ubicacion.texto", fid)
    return row
