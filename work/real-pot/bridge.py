"""One serial reader, one owner of the actuator. All volumes originate on the ESP."""
from collections import deque
import json
import math
import re
import secrets
import sqlite3
import threading
import time
import serial
from serial.tools import list_ports

KEY = re.compile(r"[A-Za-z0-9_-]{8,64}")
PORT_SPEED = 115200


class Problem(Exception):
    def __init__(self, code, message):
        super().__init__(message)
        self.code = code


def millis():
    return int(time.time() * 1000)


def number(value):
    return value if type(value) in (float, int) and math.isfinite(value) else None


class Station:
    def __init__(self, db_path, port=None):
        self.lock = threading.RLock()
        self.db = sqlite3.connect(db_path, check_same_thread=False)
        self.db.row_factory = sqlite3.Row
        self.db.executescript("""
          CREATE TABLE IF NOT EXISTS cycles (
            boot TEXT, id TEXT, started INTEGER, target REAL, ended INTEGER,
            reason TEXT, actual REAL, lastReliable REAL, valid INTEGER,
            PRIMARY KEY(boot,id));
          CREATE TABLE IF NOT EXISTS commands (
            id TEXT PRIMARY KEY, signature TEXT, response INTEGER, reason TEXT);
          """)
        self.device = None
        self.port = None
        self.state = {}
        self.last = 0
        self.last_wall = None
        self.session = None
        self.message = "Выберите USB-порт платы."
        self.waiters = {}
        self.samples = deque(maxlen=150)
        self.sample_time = 0
        self.quit = threading.Event()
        self.worker = threading.Thread(target=self._loop, daemon=True)
        self.worker.start()
        if port:
            try:
                self.connect(port, explicit=True)
            except Problem as e:
                self.message = str(e)

    def ports(self):
        return [{"port": p.device, "name": p.description} for p in list_ports.comports()]

    def _clear(self, reason):
        self.session = None
        self.state = {}
        self.last = 0
        self.samples.clear()
        self.message = reason
        for waiter in self.waiters.values():
            waiter.set()

    def connect(self, port, explicit=False):
        if not isinstance(port, str) or not port:
            raise Problem(400, "Выберите USB-порт ESP32.")
        if not explicit and port not in {p["port"] for p in self.ports()}:
            raise Problem(400, "Такого порта нет в списке устройств.")
        with self.lock:
            if self.device and self.state.get("state") in ("running", "settling"):
                raise Problem(409, "Сначала остановите полив и дождитесь итога.")
            if self.device and port == self.port and self._online():
                return
            if self.device:
                self.device.close()
            self.device = None
            self.port = port
            self._clear("Ожидание ответа контроллера.")
            try:
                self.device = serial.Serial(port, PORT_SPEED, timeout=.10, write_timeout=.35)
            except (OSError, serial.SerialException) as e:
                self.message = "Не удалось открыть порт. Закройте монитор Arduino и переподключите плату."
                raise Problem(409, self.message) from e

    def _online(self):
        return bool(self.device and self.session and time.monotonic() - self.last <= 2.5)

    def _write(self, device, message):
        device.write((json.dumps(message, separators=(",", ":"), ensure_ascii=True) + "\n").encode("ascii"))

    def _cycle(self, boot, rid, target):
        if isinstance(rid, str) and KEY.fullmatch(rid):
            self.db.execute("""INSERT OR IGNORE INTO cycles(boot,id,started,target)
                                VALUES(?,?,?,?)""", (boot, rid, millis(), number(target)))

    def _result(self, boot, result):
        if not isinstance(result, dict):
            return
        rid, reason, valid = result.get("runId"), result.get("reason"), result.get("valid")
        if not isinstance(rid, str) or not KEY.fullmatch(rid) or not isinstance(reason, str) or type(valid) is not bool:
            return
        actual = number(result.get("actualG")) if valid else None
        valid = valid and actual is not None
        self.db.execute("INSERT OR IGNORE INTO cycles(boot,id) VALUES(?,?)", (boot,rid))
        self.db.execute("""UPDATE cycles SET ended=?,reason=?,actual=?,lastReliable=?,valid=?
                           WHERE boot=? AND id=? AND ended IS NULL""",
                        (millis(), reason[:80], actual, number(result.get("lastReliableG")), int(valid), boot, rid))

    def _receive(self, data):
        kind, boot = data.get("type"), data.get("boot")
        if not isinstance(boot, str) or not re.fullmatch(r"[a-fA-F0-9]{16}", boot):
            return
        if kind == "status":
            if data.get("protocol") != 1 or data.get("state") not in ("idle", "running", "settling"):
                return
            if self.state.get("boot") != boot or self.session is None:
                self._clear("Контроллер подключён.")
                self.session = secrets.token_hex(16)
            self.state = data
            self.last, self.last_wall = time.monotonic(), millis()
            self.message = "Контроллер на связи."
            with self.db:
                if data.get("state") in ("running","settling"):
                    self._cycle(boot, data.get("runId"), data.get("targetMl"))
                self._result(boot, data.get("lastResult"))
            if self.last - self.sample_time >= .45:
                self.sample_time = self.last
                sample = number(data.get("massG")) if data.get("calibrated") and data.get("scaleOk") else None
                self.samples.append([self.last_wall, sample])
        elif self.state.get("boot") == boot and kind == "result":
            with self.db:
                self._result(boot, data)
        elif self.state.get("boot") == boot and kind == "ack":
            rid = data.get("id")
            if not isinstance(rid,str) or not KEY.fullmatch(rid) or type(data.get("ok")) is not bool:
                return
            ok = data["ok"]
            msg = str(data.get("reason",""))[:80]
            with self.db:
                self.db.execute("UPDATE commands SET response=?,reason=? WHERE id=?", (200 if ok else 409, msg, rid))
                if not ok:
                    self.db.execute("DELETE FROM cycles WHERE boot=? AND id=? AND ended IS NULL", (boot,rid))
            if rid in self.waiters:
                self.waiters[rid].set()

    def _loop(self):
        last_beat = 0
        active = None
        fragment = bytearray()
        dropping = False
        while not self.quit.is_set():
            with self.lock:
                dev = self.device
            if dev is not active:
                fragment.clear()
                dropping = False
                active = dev
                last_beat = 0
            if not dev:
                self.quit.wait(.12)
                continue
            try:
                chunk = dev.read(max(1, min(dev.in_waiting, 4096)))
                with self.lock:
                    if self.device is not dev:
                        continue
                    for ch in chunk:
                        if ch == 10:
                            if fragment and not dropping:
                                try:
                                    data = json.loads(fragment)
                                except (UnicodeError, ValueError):
                                    data = None
                                if isinstance(data, dict):
                                    self._receive(data)
                            fragment.clear()
                            dropping = False
                        elif not dropping:
                            fragment.append(ch)
                            if len(fragment)>2048:
                                fragment.clear()
                                dropping=True
                    if self.session and not self._online():
                        self._clear("Нет свежих показаний платы. Команды заблокированы.")
                    if self.session and time.monotonic()-last_beat >= .8:
                        self._write(dev, {"op":"heartbeat","boot":self.state["boot"]})
                        last_beat=time.monotonic()
            except (OSError, serial.SerialException, TypeError):
                with self.lock:
                    if self.device is dev:
                        self.device = None
                        try:
                            dev.close()
                        finally:
                            self._clear("Связь USB потеряна. Переподключите плату и выберите порт.")

    def act(self, payload):
        if not isinstance(payload,dict):
            raise Problem(400, "Некорректная команда.")
        op = payload.get("op")
        rid = payload.get("id")
        if op not in ("zero","calibrate","start","stop") or not isinstance(rid,str) or not KEY.fullmatch(rid):
            raise Problem(400, "Некорректная команда или идентификатор.")
        cmd = {"op":op,"id":rid}
        if op == "calibrate":
            grams = number(payload.get("grams"))
            if grams is None or not 50 <= grams <= 1000:
                raise Problem(400,"Калибровочный груз должен быть от 50 до 1000 г.")
            cmd["grams"]=grams
        if op == "start":
            ml=payload.get("ml")
            if type(ml) is not int or not 10 <= ml <= 120:
                raise Problem(400,"Введите целое число от 10 до 120 мл.")
            cmd["ml"]=ml
        with self.lock:
            signature=json.dumps([payload.get("session"),cmd],sort_keys=True)
            old=self.db.execute("SELECT * FROM commands WHERE id=?",(rid,)).fetchone()
            if old:
                if signature != old["signature"]:
                    raise Problem(409,"Этот идентификатор уже использован для другой команды.")
                if old["response"]==200:
                    return
                raise Problem(old["response"] or 503,old["reason"] or "Подтверждения нет. Проверьте журнал и состояние платы.")
            if not self._online() or payload.get("session") != self.session:
                raise Problem(409,"Нет текущей сессии платы. Обновите состояние.")
            boot=self.state["boot"]
            cmd["boot"]=boot
            if op=="start":
                cmd["token"]=payload.get("token")
                if not isinstance(cmd["token"],str) or not cmd["token"] or cmd["token"]!=self.state.get("startToken"):
                    raise Problem(409,"Состояние изменилось. Проверьте зону и подтвердите пуск снова.")
            event=threading.Event()
            self.waiters[rid]=event
            with self.db:
                self.db.execute("INSERT INTO commands(id,signature) VALUES(?,?)",(rid,signature))
                if op=="start":
                    self._cycle(boot,rid,cmd["ml"])
            try:
                self._write(self.device,cmd)
            except (OSError, serial.SerialException):
                self.waiters.pop(rid,None)
                raise Problem(503,"Передача прервалась. Проверьте состояние и журнал.")
        event.wait(2.0)
        with self.lock:
            self.waiters.pop(rid,None)
            row=self.db.execute("SELECT response,reason FROM commands WHERE id=?",(rid,)).fetchone()
            if row["response"] != 200:
                raise Problem(row["response"] or 503,row["reason"] or "Плата не подтвердила команду. Проверьте журнал перед новым пуском.")

    def history(self,limit=60):
        with self.lock:
            return [dict(row) for row in self.db.execute(
                "SELECT * FROM cycles ORDER BY COALESCE(started,ended) DESC,rowid DESC LIMIT ?",(limit,))]

    def snapshot(self):
        with self.lock:
            online=self._online()
            return {"online":online,"session":self.session if online else None,"port":self.port,
                    "lastSeen":self.last_wall,"message":self.message,"board":self.state if online else None,
                    "samples":list(self.samples) if online else [],"history":self.history()}

    def close(self):
        self.quit.set()
        self.worker.join(1)
        with self.lock:
            if self.device:
                self.device.close()
            self.db.close()
