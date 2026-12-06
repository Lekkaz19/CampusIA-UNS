"""Captura las rutas registradas y los contratos de FastAPI sin arrancar pools."""
import argparse
from hashlib import sha256
import json
from pathlib import Path


def contract(app):
    def dependencies(dependant):
        return [{'parametro': d.name, 'funcion': getattr(d.call, '__name__', None),
                 'dependencias': dependencies(d)} for d in dependant.dependencies]

    def schema(field):
        if field is None:
            return None
        return field._type_adapter.json_schema()

    routes = []
    for mounted in app.routes:
        if not hasattr(mounted, 'effective_route_contexts'):
            continue
        for route in mounted.effective_route_contexts():
            routes.append({
                'ruta': route.path, 'metodos': sorted(route.methods), 'nombre': route.name,
                'estado': route.status_code, 'visible': route.include_in_schema,
                'dependencias': dependencies(route.dependant),
                'entrada': schema(route.body_field), 'salida': schema(route.response_field),
            })
    openapi = json.dumps(app.openapi(), ensure_ascii=False, sort_keys=True, separators=(',', ':'))
    return {'rutas': routes, 'openapi_sha256': sha256(openapi.encode()).hexdigest()}


def main():
    from backend.main import app

    parser = argparse.ArgumentParser()
    parser.add_argument('--compare', type=Path)
    parser.add_argument('--output', type=Path)
    args = parser.parse_args()
    snapshot = contract(app)
    if args.compare and snapshot != json.loads(args.compare.read_text(encoding='utf8')):
        parser.exit(1, 'El contrato HTTP difiere de la referencia.\n')
    if args.output:
        args.output.write_text(json.dumps(snapshot, ensure_ascii=False, indent=2)+'\n', encoding='utf8')
    print(f"{len(snapshot['rutas'])} rutas efectivas. SHA-256 OpenAPI: {snapshot['openapi_sha256']}")


if __name__ == '__main__':
    main()
