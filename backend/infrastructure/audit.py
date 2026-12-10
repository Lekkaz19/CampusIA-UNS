from uuid import uuid4


def audit(conn, author, operation, record):
    conn.execute("INSERT INTO campusia.auditoria(id,autor,operacion,objeto) VALUES (%s,%s,%s,%s)",
                 (uuid4(), author, operation, str(record)))
