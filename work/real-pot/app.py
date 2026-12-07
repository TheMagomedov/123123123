import argparse
import base64
import csv
import hashlib
import hmac
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import io
import ipaddress
import json
from pathlib import Path
import secrets
import socket
import sys
from bridge import Station, Problem

ROOT = Path(__file__).resolve().parent
FILES = {"/":("index.html","text/html; charset=utf-8"), "/app.js":("app.js","application/javascript; charset=utf-8"),
         "/style.css":("style.css","text/css; charset=utf-8")}

def network_address():
    addresses = []
    try:
        with socket.socket(socket.AF_INET,socket.SOCK_DGRAM) as probe:
            probe.connect(("192.0.2.1",9))
            addresses.append(probe.getsockname()[0])
    except OSError:
        pass
    try:
        addresses.extend(socket.gethostbyname_ex(socket.gethostname())[2])
    except OSError:
        pass
    for addr in addresses:
        if allowed_address(addr) and not ipaddress.ip_address(addr).is_loopback:
            return addr
    raise SystemExit("Домашний IPv4-адрес не найден. Подключитесь к роутеру или запустите без --lan.")

def allowed_address(s):
    try:
        addr=ipaddress.ip_address(s)
        return any(addr in ipaddress.ip_network(n) for n in ("127.0.0.0/8","10.0.0.0/8","172.16.0.0/12","192.168.0.0/16"))
    except ValueError:
        return False

def run():
    parser=argparse.ArgumentParser(description="Капля · пульт физического стенда")
    parser.add_argument("--lan",action="store_true")
    parser.add_argument("--host",help="Частный IPv4-адрес интерфейса")
    parser.add_argument("--port",default=8790,type=int)
    parser.add_argument("--usb",help="Порт ESP32 (можно выбрать в пульте)")
    opts=parser.parse_args()
    host=opts.host or (network_address() if opts.lan else "127.0.0.1")
    if not allowed_address(host) or not 1<=opts.port<=65535:
        parser.error("Нужен локальный IPv4 и порт 1–65535.")
    origin=f"http://{host}:{opts.port}"
    pw=secrets.token_urlsafe(11)
    basic="Basic "+base64.b64encode(("kaplya:"+pw).encode()).decode()
    expected=hashlib.sha256(basic.encode()).digest()

    class Handler(BaseHTTPRequestHandler):
        def log_message(self,*args): pass
        def respond(self,code,ctype,body,extra=None):
            self.send_response(code)
            self.send_header("Content-Type",ctype)
            self.send_header("Content-Length",str(len(body)))
            self.send_header("Cache-Control","no-store")
            self.send_header("X-Content-Type-Options","nosniff")
            self.send_header("Content-Security-Policy","default-src 'self'; style-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'")
            for k,v in (extra or {}).items(): self.send_header(k,v)
            self.end_headers(); self.wfile.write(body)
        def json(self,code,obj):
            self.respond(code,"application/json; charset=utf-8",json.dumps(obj,ensure_ascii=False,allow_nan=False).encode())
        def check(self,write=False):
            if self.headers.get("Host")!=f"{host}:{opts.port}":
                raise Problem(403,"Откройте пульт по адресу из окна запуска.")
            token=self.headers.get("Authorization","").encode()
            if not hmac.compare_digest(hashlib.sha256(token).digest(),expected):
                self.respond(401,"text/plain; charset=utf-8","Введите имя и пароль из окна запуска.".encode(),
                            {"WWW-Authenticate":'Basic realm="Kaplya USB"'})
                return False
            if write and (self.headers.get("Origin")!=origin or self.headers.get("Sec-Fetch-Site")=="cross-site"):
                raise Problem(403,"Недопустимый источник команды.")
            return True
        def do_GET(self):
            try:
                if not self.check(): return
                if self.path in FILES:
                    name,ctype=FILES[self.path]
                    self.respond(200,ctype,(ROOT/"public"/name).read_bytes())
                elif self.path=="/api/state": self.json(200,station.snapshot())
                elif self.path=="/api/ports": self.json(200,station.ports())
                elif self.path=="/api/history.csv":
                    buf=io.StringIO(newline="")
                    w=csv.writer(buf,delimiter=";")
                    w.writerow(["Начало (Unix мс)","Получен итог (Unix мс)","Задано, мл","Итог, г","Последняя оценка, г","Достоверно","Причина"])
                    for row in station.history(10000):
                        w.writerow([row[k] for k in ("started","ended","target","actual","lastReliable","valid","reason")])
                    self.respond(200,"text/csv; charset=utf-8",buf.getvalue().encode("utf-8-sig"),{"Content-Disposition":'attachment; filename="kaplya-water.csv"'})
                else: raise Problem(404,"Страница не найдена.")
            except Problem as e: self.json(e.code,{"error":str(e)})
        def do_POST(self):
            try:
                if not self.check(True): return
                if self.headers.get_content_type()!="application/json": raise Problem(415,"Нужен JSON.")
                try: size=int(self.headers.get("Content-Length",""))
                except ValueError: size=-1
                if not 0<size<=2048: raise Problem(400,"Некорректный размер запроса.")
                try: data=json.loads(self.rfile.read(size))
                except (ValueError, UnicodeError): raise Problem(400,"Некорректный JSON.")
                if not isinstance(data,dict): raise Problem(400,"Нужен объект.")
                if self.path=="/api/connect": station.connect(data.get("port"))
                elif self.path=="/api/action": station.act(data)
                else: raise Problem(404,"Страница не найдена.")
                self.json(200,{"ok":True})
            except Problem as e: self.json(e.code,{"error":str(e)})

    server=ThreadingHTTPServer((host,opts.port),Handler)
    data_dir=ROOT/"data"
    data_dir.mkdir(mode=0o700,exist_ok=True)
    station=Station(data_dir/"water.sqlite",opts.usb)
    print(f"Капля · физический стенд\nАдрес: {origin}\nИмя: kaplya\nПароль: {pw}\nОстановка: Ctrl+C.",flush=True)
    try: server.serve_forever()
    except KeyboardInterrupt: pass
    finally:
        server.server_close()
        station.close()

if __name__=="__main__":
    try: run()
    except OSError as e: sys.exit(f"Пульт не запущен. Проверьте адрес и порт: {e}")
