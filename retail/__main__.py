"""Run with python -m retail. Loopback only, no remote API, never starts the existing bot."""
import argparse
from http.cookies import SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import mimetypes
import re
from pathlib import Path
import threading
from urllib.parse import urlsplit
import webbrowser
from .demo import Demo
from .providers import Problem, require
from .simulator import DEMO_ADMIN

ROOT = Path(__file__).resolve().parent.parent
GETS = ("/test/catalog", "/test/orders", "/test/admin")
ASSETS = {".css", ".woff", ".woff2", ".svg", ".png", ".jpg", ".webp", ".js", ".html"}


def render():
    page = (ROOT / "index.html").read_text("utf-8")
    page = re.sub(r"<!-- s27:preview-(head|store|body):start -->.*?<!-- s27:preview-\1:end -->","",page,flags=re.S)
    slots = {
        '<script src="https://telegram.org/js/telegram-web-app.js"></script>': "",
        'const API_BASE = "https://starsshopbot27.onrender.com";': 'const API_BASE = "/blocked";',
        "<!-- s27:extensions-head -->": '<link rel="stylesheet" href="/retail/web/catalog.css">',
        "<!-- s27:catalog -->": '<div class="s27" id="s27Store"></div>',
        "<!-- s27:orders -->": '<div class="s27" id="s27Orders"></div>',
        "<!-- s27:extensions-body -->": '<script src="/retail/web/catalog.js"></script>'
    }
    for marker, extension in slots.items():
        if page.count(marker) != 1:
            raise RuntimeError("Проверьте совместимость index.html с локальным режимом.")
        page = page.replace(marker, extension)
    return page.encode()


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass  # No paths, fields, headers, customer data or API responses in logs.

    def reply(self, body, typ="application/json", status=200):
        data = body if type(body) is bytes else json.dumps(body, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", typ + ("; charset=utf-8" if typ.startswith("text") else ""))
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Security-Policy", "default-src 'self'; connect-src 'self'; "
                         "img-src 'self' data: blob:; script-src 'self' 'unsafe-inline'; "
                         "style-src 'self' 'unsafe-inline'; media-src 'self' blob:; "
                         "frame-ancestors 'self'; base-uri 'none'; form-action 'none'; object-src 'none'")
        for name, val in self.cookies.items():
            self.send_header("Set-Cookie", f"{name}={val}; SameSite=Strict; HttpOnly; Path=/; Max-Age=604800")
        self.end_headers()
        self.wfile.write(data)

    def route(self):
        origin = self.server.origin
        require(self.headers.get("Host") == origin[7:])
        path = urlsplit(self.path).path
        demo = self.server.demo
        if self.command == "GET" and path not in GETS:
            if path in ("/", "/index.html"):
                return self.reply(self.server.page, "text/html")
            p = (ROOT / path.lstrip("/")).resolve()
            require((path == "/shop-display.js" or path == "/winter-tree-pixabay.png" or
                     path in ("/gifts/market.css", "/gifts/market-open.js", "/gifts/catalog.json") or path.startswith(("/design/amber/", "/game/", "/game2/", "/retail/web/")))
                    and p.is_relative_to(ROOT) and ".." not in path and "\\" not in path
                    and (p.suffix in ASSETS or path == "/gifts/catalog.json") and p.is_file(), "Файл не найден.", 404)
            typ = {".js":"application/javascript", ".svg":"image/svg+xml", ".webp":"image/webp",
                   ".woff":"font/woff", ".css":"text/css"}.get(p.suffix, mimetypes.guess_type(str(p))[0])
            return self.reply(p.read_bytes(), typ or "application/octet-stream")
        body = {}
        if self.command == "POST":
            require(self.headers.get_content_type() == "application/json", "Нужен JSON.", 415)
            size = int(self.headers.get("Content-Length", 0))
            require(0 < size <= 65536 and "Transfer-Encoding" not in self.headers, "Размер запроса.", 413)
            raw = self.rfile.read(size)
            if path == "/hooks/telegram":
                return self.reply(demo.shop.telegram(self.headers, raw))
            if path == "/hooks/yupay":
                return self.reply(demo.shop.yupay(self.headers, raw))
            require(path not in GETS and self.headers.get("Origin") == origin)
            body = json.loads(raw)
            require(type(body) is dict, "Нужен объект.", 400)
        require(self.headers.get("X-S27") == "local")
        cookies = SimpleCookie(self.headers.get("Cookie", ""))
        guest = cookies["s27"].value if "s27" in cookies else ""
        authority = cookies["s27_admin"].value if "s27_admin" in cookies else ""
        uid, sid, fresh = demo.authenticate(guest)
        if fresh:
            self.cookies["s27"] = sid
        if path == "/test/login":
            self.cookies["s27_admin"] = demo.elevate(body["code"])
            return self.reply(True)
        if path == "/test/logout":
            demo.logout(authority)
            self.cookies["s27_admin"] = ""
            return self.reply(True)
        is_admin = demo.authenticate(authority)[0] == DEMO_ADMIN
        if path in ("/test/admin", "/test/decision", "/test/mode"):
            require(is_admin)
            uid = DEMO_ADMIN
        result = demo.action(uid, path, body)
        if path == "/test/catalog":
            result["admin"] = is_admin
        self.reply(result)

    def do_GET(self):
        self.cookies = {}
        try:
            self.route()
        except Problem as e:
            self.reply({"error": str(e)}, status=e.code)
        except (ValueError, TypeError, KeyError, RecursionError):
            self.reply({"error": "Неверные параметры."}, status=400)
        except Exception:
            self.reply({"error": "Сервис временно недоступен. Проверьте заказы."}, status=503)

    do_POST = do_GET


class LocalServer(ThreadingHTTPServer):
    def handle_error(self, request, client_address):
        pass


def build(path, port=0):
    srv = LocalServer(("127.0.0.1", port), Handler)
    srv.demo = Demo(path)
    srv.origin = "http://127.0.0.1:" + str(srv.server_port)
    srv.page = render()
    return srv


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--open", action="store_true")
    args = parser.parse_args()
    folder = Path.home() / ".stars-shop-27-test"
    folder.mkdir(mode=0o700, exist_ok=True)
    srv = build(folder / "orders.sqlite", 8277)
    stop = threading.Event()

    def worker():
        while not stop.wait(1):
            try:
                srv.demo.tick()
            except Exception:
                print("Сверка временно недоступна. Повтор через секунду.", flush=True)

    task = threading.Thread(target=worker, daemon=True)
    task.start()
    print("\nStars Shop 27 | TEST | " + srv.origin, flush=True)
    print("Код для раздела «Профиль → Администратор» (только локальный тест)", flush=True)
    print(srv.demo._code, flush=True)
    print("Оставьте окно открытым. Для остановки нажмите Ctrl+C.", flush=True)
    if args.open:
        webbrowser.open(srv.origin)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        stop.set()
        task.join(timeout=4)
        srv.server_close()


if __name__ == "__main__":
    main()
