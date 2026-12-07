"""Проверка фактического текста DropBench.st. Только стандартная библиотека Python 3."""
import argparse
import ast
import hashlib
from pathlib import Path
import re
import sys


class LogicError(ValueError):
    """Форма ST не входит в подмножество этого проверочного инструмента."""


def expression(text, symbols):
    if not re.fullmatch(r"[A-Za-z0-9_(). =>\t]+", text):
        raise LogicError("Неподдерживаемые символы выражения: " + text)
    replacements = {"AND": "and", "OR": "or", "NOT": "not", "TRUE": "True", "FALSE": "False"}
    form = re.sub(r"\b(AND|OR|NOT|TRUE|FALSE)\b", lambda m: replacements[m[0]], text)
    form = re.sub(r"\b(\w+)\.Q\b", lambda m: timer_q(m[1], symbols), form).replace("=", "==")
    allowed = (ast.Expression, ast.BoolOp, ast.And, ast.Or, ast.UnaryOp, ast.Not,
               ast.Compare, ast.Eq, ast.Gt, ast.Constant, ast.Name, ast.Load)
    for node in ast.walk(ast.parse(form, mode="eval")):
        if not isinstance(node, allowed):
            raise LogicError("Неподдерживаемое выражение: " + text)
        if isinstance(node, ast.Name) and node.id not in symbols:
            raise LogicError("Неизвестная переменная: " + node.id)
        if isinstance(node, ast.Constant) and type(node.value) not in (int, bool):
            raise LogicError("Неподдерживаемая константа: " + text)
    return form


def timer_q(name, symbols):
    if symbols.get(name) != "SYS.TON":
        raise LogicError("Неизвестный таймер: " + name)
    return name + "_Q"


class Program:
    def __init__(self, source):
        symbols, self.initial, groups = {}, {}, {}
        body = []
        group = None
        lines = [line.strip() for line in source.splitlines() if line.strip()]
        if lines[0] != "FUNCTION_BLOCK DropBench" or lines[-1] != "END_FUNCTION_BLOCK":
            raise LogicError("Ожидался полный блок DropBench")
        for line in lines[1:-1]:
            if line in {"VAR_INPUT", "VAR_OUTPUT", "VAR"} and not group:
                group = line
            elif line == "END_VAR" and group:
                group = None
            elif group:
                m = re.fullmatch(r"(\w+)\s*:\s*(UDINT|BOOL|SYS\.TON)(?:\s*:=\s*(\d+|TRUE|FALSE))?;", line)
                if not m:
                    raise LogicError("Неизвестное объявление: " + line)
                name, kind, value = m.groups()
                if not name.isidentifier() or name in symbols:
                    raise LogicError("Недопустимое имя: " + name)
                symbols[name], groups[name] = kind, group
                if kind == "SYS.TON":
                    if value is not None or group != "VAR":
                        raise LogicError("Недопустимое объявление таймера")
                    symbols[name + "_Q"] = "BOOL"
                    self.initial[name + "_Q"] = False
                elif kind == "BOOL" and value in (None, "TRUE", "FALSE"):
                    self.initial[name] = value == "TRUE"
                elif kind == "UDINT":
                    self.initial[name] = int(value or 0)
                else:
                    raise LogicError("Неверное начальное значение: " + line)
            else:
                body.append(line)
        if group:
            raise LogicError("Ожидался END_VAR")
        result, nesting = [], []
        for line in body:
            indent = len(nesting)
            if line == "END_IF;":
                if not nesting:
                    raise LogicError(line)
                nesting.pop()
                continue
            condition = re.fullmatch(r"(IF|ELSIF) (.+) THEN", line)
            if condition:
                token, formula = condition.groups()
                if token == "IF":
                    nesting.append(False)
                else:
                    if not nesting or nesting[-1]:
                        raise LogicError(line)
                    indent -= 1
                op = ("if " if token == "IF" else "elif ") + expression(formula, symbols) + ":"
            elif line == "ELSE":
                if not nesting or nesting[-1]:
                    raise LogicError(line)
                nesting[-1] = True
                indent -= 1
                op = "else:"
            else:
                timer = re.fullmatch(r"(\w+)\(I := (.+), T := T#(\d+)s\);", line)
                assign = re.fullmatch(r"(\w+) := (.+);", line)
                if timer:
                    name, signal, seconds = timer.groups()
                    output = timer_q(name, symbols)
                    op = f"{output} = tick('{name}', {expression(signal, symbols)}, {1000 * int(seconds)})"
                elif assign:
                    name, rhs = assign.groups()
                    if groups.get(name) not in {"VAR_OUTPUT", "VAR"} or symbols[name] == "SYS.TON":
                        raise LogicError("Недопустимая запись: " + name)
                    op = name + " = " + expression(rhs, symbols)
                else:
                    raise LogicError("Неподдерживаемая строка ST: " + line)
            result.append("    " * indent + op)
        if nesting:
            raise LogicError("Нет END_IF")
        self.scanner = compile("\n".join(result), "<перевод DropBench.st>", "exec")


class Bench:
    step = 10

    def __init__(self, program):
        self.program = program
        self.now = -self.step
        self.timers = {}
        self.values = dict(program.initial, StopOK=True)
        self.values["tick"] = self.tick

    def tick(self, name, signal, duration):
        if not signal:
            self.timers.pop(name, None)
            return False
        start = self.timers.setdefault(name, self.now)
        return self.now - start >= duration

    def scan(self, **inputs):
        self.values.update(inputs)
        self.now += self.step
        exec(self.program.scanner, {"__builtins__": {}}, self.values)

    def advance(self, ms):
        if ms % self.step:
            raise ValueError("Время должно быть кратно периоду")
        for _ in range(ms // self.step):
            self.scan()

    def expect(self, code, valve):
        state = self.values["StateCode"], self.values["ValveOn"]
        if state != (code, valve):
            raise AssertionError(f"t={self.now} мс: ожидалось {(code, valve)}, получено {state}")

    def arm(self):
        self.scan(CommandWord=0, ArmButton=False)
        self.scan(ArmButton=True)
        self.expect(4, False)
        self.scan(ArmButton=False)

    def start(self):
        self.arm()
        self.scan(CommandWord=1)
        self.expect(1, True)


def boot(b):
    b.scan()
    b.expect(0, False)


def held_button(b):
    b.scan(ArmButton=True)
    b.advance(1000)
    b.expect(0, False)
    b.scan(ArmButton=False)
    b.scan(ArmButton=True)
    b.expect(4, False)


def unarmed(b):
    b.scan(CommandWord=1)
    b.expect(3, False)
    b.scan(ArmButton=True)
    b.expect(3, False)
    b.scan(CommandWord=0)
    b.expect(0, False)


def arm_only(b):
    b.arm()
    b.advance(119000)
    b.expect(4, False)


def expiry(b):
    b.arm()
    b.advance(120000)
    b.expect(0, False)
    b.scan(CommandWord=1)
    b.expect(3, False)


def timeout(b):
    b.start()
    start = b.now
    b.advance(59990)
    b.expect(1, True)
    while b.values["ValveOn"] and b.now - start < 60030:
        b.scan()
    b.expect(2, False)
    elapsed = b.now - start
    if not 60000 <= elapsed <= 60020:
        raise AssertionError(f"Длительность {elapsed} мс")
    return f"в модели {elapsed} мс от включения до отключения"


def repeats(b):
    b.start()
    b.advance(30000)
    b.scan(CommandWord=1)
    b.advance(30010)
    b.expect(2, False)
    b.scan(CommandWord=1, ArmButton=True)
    b.advance(61000)
    b.expect(2, False)


def cmd_stop(b):
    b.start()
    b.advance(1000)
    b.scan(CommandWord=0)
    b.expect(0, False)
    b.scan(CommandWord=1)
    b.expect(3, False)


def physical_stop(b):
    b.start()
    b.scan(StopOK=False)
    b.expect(3, False)
    b.scan(StopOK=True)
    b.expect(3, False)
    b.scan(CommandWord=0)
    b.expect(0, False)


def invalid(b):
    b.start()
    b.scan(CommandWord=65535)
    b.expect(3, False)
    b.scan(CommandWord=1)
    b.expect(3, False)


def power_loss(b):
    b.start()
    fresh = Bench(b.program)
    fresh.scan(CommandWord=1, ArmButton=True)
    fresh.expect(3, False)
    fresh.scan(CommandWord=0)
    fresh.expect(0, False)
    fresh.scan(CommandWord=1)
    fresh.expect(3, False)


def again(b):
    b.start()
    b.advance(60020)
    b.expect(2, False)
    b.arm()
    b.scan(CommandWord=1)
    b.expect(1, True)


def delayed(b):
    b.arm()
    b.advance(1500)
    b.scan(CommandWord=1)
    b.expect(1, True)
    return "подтверждено ограничение: происхождение записи 1 в открытом окне неразличимо"


SCENARIOS = [
    ("После подачи питания выход выключен", boot),
    ("Удержанная при включении кнопка не имитирует новый фронт", held_button),
    ("Пуск без местного разрешения отклонён", unarmed),
    ("Местное разрешение само не включает клапан", arm_only),
    ("Окно 120 с истекло, запоздалый пуск отклонён", expiry),
    ("Тишина сети после пуска: выход отключается локально", timeout),
    ("Повтор записи 1 не продлевает цикл и не запускает второй", repeats),
    ("CMD=0 останавливает цикл и снимает разрешение", cmd_stop),
    ("Стоп по DI1 прерывает цикл и отпускание не включает выход", physical_stop),
    ("Недопустимое значение команды во время полива отключает выход", invalid),
    ("После перезапуска старая команда/удержанная кнопка не запускают полив", power_loss),
    ("Осознанный сброс, новое нажатие и новая команда разрешают следующий цикл", again),
    ("Проверка границы защиты от отложенных команд", delayed),
]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, help="Путь к исходнику DropBench.st")
    data = parser.parse_args().source.read_bytes()
    print("Исходник DropBench.st, SHA-256", hashlib.sha256(data).hexdigest())
    print("Модель ST с дискретным временем. Период одного вызова ФБ — 10 мс.")
    program = Program(data.decode("utf-8-sig"))
    failures = 0
    for name, run in SCENARIOS:
        try:
            note = run(Bench(program))
        except (AssertionError, KeyError) as error:
            print("ОШИБКА |", name, "|", error)
            failures += 1
        else:
            print("ПРОЙДЕНО |", name + (" | " + note if note else ""))
    print(f"Пройдено {len(SCENARIOS) - failures} из {len(SCENARIOS)}.")
    print("Проверены ветвления исходника и модель SYS.TON. Родную компиляцию, фактическое время цикла ПР, проводку, сетевой обмен и гидравлику проверяют отдельно.")
    return int(bool(failures))


if __name__ == "__main__":
    sys.exit(main())
