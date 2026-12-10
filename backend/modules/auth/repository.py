"""Consultas de cuentas y sesiones opacas."""


ACCOUNT = "id,nombre,correo,rol,activo,verificado,creado,actualizado,preferencias"


def account(conn, user):
    return conn.execute("SELECT " + ACCOUNT + " FROM campusia.usuarios WHERE id=%s", (user,)).fetchone()


def find_credentials(conn, email):
    return conn.execute("SELECT id,clave,activo FROM campusia.usuarios WHERE correo=%s", (email,)).fetchone()


def lock_current_credentials(conn, user, verified_hash):
    return conn.execute(
        "SELECT id FROM campusia.usuarios WHERE id=%s AND activo AND clave=%s FOR NO KEY UPDATE",
        (user, verified_hash),
    ).fetchone() is not None


def active_session(conn, key):
    return conn.execute("""
        SELECT u.id,u.rol,s.limite,s.hash FROM campusia.sesiones s
        JOIN campusia.usuarios u ON u.id=s.usuario
        WHERE s.hash=%s AND s.vence>now() AND u.activo
    """, (key,)).fetchone()


def revoke_all(conn, user):
    conn.execute("DELETE FROM campusia.sesiones WHERE usuario=%s", (user,))
