"""Editor cartográfico local. Solo publica los recursos explícitos del editor."""

import argparse
import json
import subprocess
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
CARTOGRAPHY = "assets/cartografia/"


def collection(name, ref=None):
    if ref:
        data = subprocess.check_output(["git", "show", f"{ref}:{CARTOGRAPHY}{name}"], cwd=ROOT)
    else:
        data = (ROOT / CARTOGRAPHY / name).read_bytes()
    return json.loads(data)["features"]


def load_data():
    snapshot = json.loads((HERE / "referencias.json").read_bytes())

    def paths(ref=None):
        return [dict(feature, properties={
            **feature.get("properties", {}), "kind": "path", "source": "Inventario UNS CampusIA",
            "pathType": snapshot["pathTypes"].get(feature["id"]),
        }) for feature in collection("caminos-campus.json", ref)]

    def visual(ref=None):
        features = collection("entorno-osm.json", ref)
        if not ref and (ROOT / CARTOGRAPHY / "calles-entorno-recortadas.json").exists():
            features = [f for f in features if f["properties"]["kind"] != "street"]
            features += collection("calles-entorno-recortadas.json")
        return [dict(feature, properties={**feature["properties"], "source": "OpenStreetMap · ODbL 1.0"})
                for feature in features]

    return {
        "version": 1, "referenceCommit": "v1.0.0",
        "original": paths("v1.0.0") + visual("v1.0.0") + snapshot["references"],
        "current": paths() + visual() + snapshot["references"],
        "routes": snapshot["routes"],
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--no-browser", action="store_true")
    args = parser.parse_args()
    assets = {
        "/": ("text/html", HERE / "index.html"),
        "/editor.css": ("text/css", HERE / "editor.css"),
        "/editor.mjs": ("text/javascript", HERE / "editor.mjs"),
        "/model.mjs": ("text/javascript", HERE / "model.mjs"),
        "/data.json": ("application/json", json.dumps(load_data(), ensure_ascii=False).encode("utf-8")),
    }

    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            asset = assets.get(urlsplit(self.path).path)
            if asset is None:
                self.send_error(404)
                return
            content_type, body = asset
            if isinstance(body, Path):
                body = body.read_bytes()
            self.send_response(200)
            self.send_header("Content-Type", content_type + "; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Content-Security-Policy", "default-src 'self'; object-src 'none'; frame-ancestors 'none'")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

    with ThreadingHTTPServer(("127.0.0.1", args.port), Handler) as server:
        url = f"http://127.0.0.1:{server.server_port}/"
        print(f"Editor de UNS CampusIA: {url}", flush=True)
        if not args.no_browser:
            webbrowser.open(url)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
