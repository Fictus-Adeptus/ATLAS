"""Serve the local French ATLAS interface and retrieval API."""

import json
import socket
import threading
import webbrowser
from argparse import ArgumentParser
from collections import Counter
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from src.search import SearchEngine

BASE = Path(__file__).resolve().parent
DEFAULT_PORT = 8766


class AtlasServer(ThreadingHTTPServer):
    allow_reuse_address = False

    def server_bind(self):
        if hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()


def create_local_server(engine, port):
    handler = make_handler(engine)
    try:
        return AtlasServer(("127.0.0.1", port), handler)
    except OSError:
        if port == 0:
            raise
        print(f"Le port {port} est indisponible. ATLAS utilise un port libre.", flush=True)
        return AtlasServer(("127.0.0.1", 0), handler)


def make_handler(engine):
    class Handler(BaseHTTPRequestHandler):
        def send_bytes(self, content, content_type, status=200):
            self.send_response(status)
            self.send_header("Content-Type", content_type)
            self.send_header("Content-Length", str(len(content)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(content)

        def send_json(self, data, status=200):
            self.send_bytes(
                json.dumps(data, ensure_ascii=False).encode("utf-8"),
                "application/json; charset=utf-8",
                status,
            )

        def do_GET(self):
            target = urlsplit(self.path)
            if target.path == "/":
                self.send_bytes(
                    (BASE / "web" / "index.html").read_bytes(), "text/html; charset=utf-8"
                )
            elif target.path in ("/scene.svg", "/icon.svg"):
                self.send_bytes((BASE / "web" / target.path[1:]).read_bytes(), "image/svg+xml")
            elif target.path in ("/fonts/red-hat-text.woff2", "/fonts/red-hat-display.woff2"):
                self.send_bytes((BASE / "web" / target.path.lstrip("/")).read_bytes(), "font/woff2")
            elif target.path in ("/app.css", "/app.js", "/scene.js"):
                mime = "text/css" if target.path.endswith(".css") else "text/javascript"
                self.send_bytes(
                    (BASE / "web" / target.path.lstrip("/")).read_bytes(), mime + "; charset=utf-8"
                )
            elif target.path == "/api/info":
                categories = dict(Counter(e["category_name"] for e in engine.entities))
                self.send_json(
                    {
                        "app": "ATLAS",
                        "total": len(engine.entities),
                        "categories": categories,
                        "model": "all-MiniLM-L6-v2",
                    }
                )
            elif target.path == "/api/suggest":
                query = parse_qs(target.query).get("q", [""])[0]
                self.send_json({"suggestions": engine.suggest(query[:500])})
            elif target.path == "/api/evaluation":
                result = BASE / "data" / "evaluation.json"
                if result.exists():
                    self.send_json(json.loads(result.read_text(encoding="utf-8")))
                else:
                    self.send_json({"error": "Exécutez evaluate.py pour générer les mesures."}, 404)
            elif target.path == "/api/search":
                params = parse_qs(target.query)
                query = params.get("q", [""])[0].strip()
                method = params.get("method", ["hybrid"])[0]
                category = params.get("category", [None])[0]
                if not query or len(query) > 500:
                    self.send_json(
                        {"error": "Saisissez une description de 1 à 500 caractères."}, 400
                    )
                    return
                if method not in ("bm25", "dense", "hybrid"):
                    self.send_json({"error": "Méthode inconnue."}, 400)
                    return
                try:
                    weight = float(params.get("weight", ["0.5"])[0])
                    limit = int(params.get("limit", ["10"])[0])
                    if not 0 <= weight <= 1 or limit not in (5, 10, 20):
                        raise ValueError
                except ValueError:
                    self.send_json(
                        {
                            "error": "Le poids doit être compris entre 0 et 1 ; la limite doit être 5, 10 ou 20."
                        },
                        400,
                    )
                    return
                try:
                    with lock:
                        results = engine.search(
                            query, method, category, limit=limit, semantic_weight=weight
                        )
                        elapsed = engine.last_ms
                    self.send_json(
                        {
                            "results": results,
                            "elapsed_ms": elapsed,
                            "method": method,
                            "semantic_weight": weight,
                            "diagnostics": engine.diagnostics(query, category),
                        }
                    )
                except (RuntimeError, ValueError, OSError) as error:
                    self.log_error("Search failed: %s", error)
                    self.send_json({"error": "La recherche a échoué. Consultez le terminal."}, 500)
            else:
                self.send_json({"error": "Page inconnue."}, 404)

    lock = threading.Lock()
    return Handler


if __name__ == "__main__":
    parser = ArgumentParser()
    parser.add_argument("--port", type=int, default=DEFAULT_PORT)
    parser.add_argument("--no-browser", action="store_true")
    args = parser.parse_args()
    if not 0 <= args.port <= 65535:
        parser.error("Port invalide.")
    print("Chargement du moteur ATLAS…", flush=True)
    engine = SearchEngine()
    server = create_local_server(engine, args.port)
    url = f"http://127.0.0.1:{server.server_port}"
    print(f"ATLAS : {url}", flush=True)
    if not args.no_browser:
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
