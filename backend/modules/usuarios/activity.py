"""Actividad de la cuenta autenticada."""
import re

from psycopg.types.json import Jsonb

from backend.core.application_errors import ApplicationError, Failure
from backend.modules.auth.repository import account
from backend.modules.navegacion.geografia import route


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


def preferences(current, conn):
    return account(conn, current["id"])["preferencias"]


def update_preferences(data, current, conn):
    conn.execute("UPDATE campusia.usuarios SET preferencias=%s,actualizado=now() WHERE id=%s",
                 (Jsonb(data.model_dump()), current["id"]))
    return data


def favorites(current, conn):
    return conn.execute("SELECT ficha,creado FROM campusia.favoritos WHERE usuario=%s ORDER BY creado DESC",
                        (current["id"],)).fetchall()


def add_favorite(ficha, current, conn):
    canonical = canonical_ficha(conn, ficha)
    if not canonical:
        raise ApplicationError(Failure.NOT_FOUND, "Ficha no disponible.")
    conn.execute("INSERT INTO campusia.favoritos(usuario,ficha) VALUES (%s,%s) ON CONFLICT DO NOTHING",
                 (current["id"], canonical))


def delete_favorite(ficha, current, conn):
    conn.execute("DELETE FROM campusia.favoritos WHERE usuario=%s AND ficha=%s", (current["id"], canonical_ficha(conn, ficha) or ficha))


def history(current, conn):
    return conn.execute("""
        SELECT r.origen,r.destino,r.usado,u.nombre,o.nombre AS origen_nombre,r.distancia_m,r.tipo,'manual' AS modo
        FROM campusia.recorridos r JOIN public.ubicaciones_uns u ON u.fid=r.destino
        JOIN public.ubicaciones_uns o ON o.fid=r.origen WHERE r.usuario=%s
        UNION ALL
        SELECT NULL,g.destino,g.usado,u.nombre,NULL,g.distancia_m,'vista_previa','gps'
        FROM campusia.recorridos_gps g JOIN public.ubicaciones_uns u ON u.fid=g.destino WHERE g.usuario=%s
        ORDER BY usado DESC,origen,destino
    """, (current["id"], current["id"])).fetchall()


def add_history(data, current, conn, geo):
    rows = conn.execute("SELECT ubicacion_id FROM public.ubicaciones_red_uns WHERE ubicacion_id IN (%s,%s)",
                        (data.origen, data.destino)).fetchall()
    if {row["ubicacion_id"] for row in rows} != {data.origen, data.destino}:
        raise ApplicationError(Failure.NOT_FOUND, "Recorrido no disponible.")
    distance = None
    if data.tipo == 'vista_previa':
        result = route(geo, data.origen, data.destino)
        if not result['tramos'] or result['distancia_m'] is None:
            raise ApplicationError(Failure.INVALID, 'La vista previa no tiene un trazado disponible.')
        distance = round(result['distancia_m'], 2)
    conn.execute("""
        INSERT INTO campusia.recorridos(usuario,origen,destino,distancia_m,tipo) VALUES (%s,%s,%s,%s,%s)
        ON CONFLICT(usuario,origen,destino) DO UPDATE SET usado=CASE
            WHEN EXCLUDED.tipo='consulta' AND campusia.recorridos.tipo='vista_previa' THEN campusia.recorridos.usado
            ELSE now() END,
          distancia_m=coalesce(EXCLUDED.distancia_m,campusia.recorridos.distancia_m),
          tipo=CASE WHEN EXCLUDED.tipo='vista_previa' THEN EXCLUDED.tipo ELSE campusia.recorridos.tipo END
    """, (current["id"], data.origen, data.destino, distance, data.tipo))


def delete_history(origen, destino, current, conn):
    conn.execute('DELETE FROM campusia.recorridos WHERE usuario=%s AND origen=%s AND destino=%s',
                 (current['id'], origen, destino))


def navigation_history(current, conn):
    return conn.execute("""
        SELECT n.id,n.destino,u.nombre,n.inicio,n.fin,n.estado,n.segundos_activos,n.distancia_aprox_m,n.recalculos
        FROM campusia.navegaciones n JOIN public.ubicaciones_uns u ON u.fid=n.destino
        WHERE usuario=%s ORDER BY inicio DESC,id
    """, (current['id'],)).fetchall()


def start_navigation(session_id, data, current, conn):
    if not conn.execute('SELECT 1 FROM public.ubicaciones_red_uns WHERE ubicacion_id=%s', (data.destino,)).fetchone():
        raise ApplicationError(Failure.NOT_FOUND, 'Destino sin conexión peatonal.')
    inserted = conn.execute("""
        INSERT INTO campusia.navegaciones(usuario,id,destino) VALUES (%s,%s,%s)
        ON CONFLICT(usuario,id) DO NOTHING RETURNING destino
    """, (current['id'], session_id, data.destino)).fetchone()
    if not inserted:
        existing = conn.execute('SELECT destino FROM campusia.navegaciones WHERE usuario=%s AND id=%s',
                                (current['id'], session_id)).fetchone()
        if existing['destino'] != data.destino:
            raise ApplicationError(Failure.CONFLICT, 'La sesión pertenece a otro destino.')


def end_navigation(session_id, data, current, conn):
    entry = conn.execute("""
        SELECT estado FROM campusia.navegaciones WHERE usuario=%s AND id=%s FOR UPDATE
    """, (current['id'], session_id)).fetchone()
    if not entry:
        raise ApplicationError(Failure.NOT_FOUND, 'Sesión de navegación inexistente.')
    if entry['estado'] != 'iniciada':
        if entry['estado'] != data.estado:
            raise ApplicationError(Failure.CONFLICT, 'La sesión ya fue finalizada.')
        return
    conn.execute("""
        UPDATE campusia.navegaciones SET fin=now(),estado=%s,segundos_activos=%s,distancia_aprox_m=%s,recalculos=%s
        WHERE usuario=%s AND id=%s
    """, (data.estado, data.segundos_activos, data.distancia_aprox_m, data.recalculos, current['id'], session_id))


def add_gps_history(data, current, conn):
    if not conn.execute('SELECT 1 FROM public.ubicaciones_red_uns WHERE ubicacion_id=%s', (data.destino,)).fetchone():
        raise ApplicationError(Failure.NOT_FOUND, 'Destino sin conexión peatonal.')
    conn.execute("""
        INSERT INTO campusia.recorridos_gps(usuario,destino,distancia_m) VALUES (%s,%s,%s)
        ON CONFLICT(usuario,destino) DO UPDATE SET usado=now(),distancia_m=EXCLUDED.distancia_m
    """, (current['id'], data.destino, data.distancia_m))


def delete_gps_history(destino, current, conn):
    conn.execute('DELETE FROM campusia.recorridos_gps WHERE usuario=%s AND destino=%s', (current['id'], destino))


def recent_entries(current, conn):
    return conn.execute('SELECT ficha,consultado FROM campusia.recientes WHERE usuario=%s ORDER BY consultado DESC,ficha',
                        (current['id'],)).fetchall()


def add_recent(ficha, current, conn):
    key = canonical_ficha(conn, ficha)
    if not key:
        raise ApplicationError(Failure.NOT_FOUND, 'Ficha no disponible.')
    conn.execute("""
        INSERT INTO campusia.recientes(usuario,ficha) VALUES (%s,%s)
        ON CONFLICT(usuario,ficha) DO UPDATE SET consultado=now()
    """, (current['id'], key))


def delete_recent(ficha, current, conn):
    key = canonical_ficha(conn, ficha) or ficha
    conn.execute('DELETE FROM campusia.recientes WHERE usuario=%s AND ficha=%s', (current['id'], key))


def clear_recent(current, conn):
    conn.execute('DELETE FROM campusia.recientes WHERE usuario=%s', (current['id'],))
