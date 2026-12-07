const RATE_ML_PER_SECOND = 3;
const MAX_EVENTS = 60;
// At this scale one millisecond of drying is exactly one unit (0.3% per hour).
const MOISTURE_SCALE = 12000000;
const DAY = 86400000;
const formatters = new Map();
const calendar = new Map();
const AIR_ON_C = 28;
const AIR_OFF_C = 25;

function initialClimate() {
  return { temperatureC: 26, sensorOnline: true, fanOn: false };
}

function updateFan(state, now) {
  const air = state.climate;
  let on = air.fanOn;
  if (!air.sensorOnline || air.temperatureC <= AIR_OFF_C) on = false;
  else if (air.temperatureC >= AIR_ON_C) on = true;
  if (on === air.fanOn) return;
  air.fanOn = on;
  const reason = air.sensorOnline ? air.temperatureC + " °C" : "обрыв датчика";
  logEvent(state, now, "fan", "Вентилятор " + (on ? "включён" : "выключен") + " · " + reason);
}

function logEvent(state, at, type, text, ml) {
  const record = { at, type, text };
  if (ml !== undefined) record.ml = ml;
  state.log.unshift(record);
  state.log.length = Math.min(state.log.length, MAX_EVENTS);
}

function validDose(value) {
  return Number.isInteger(value) && value >= 10 && value <= 150;
}

function clockAt(timeZone, timestamp) {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-GB", {
      timeZone, year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", hourCycle: "h23"
    });
    if (formatters.size >= 24) formatters.clear();
    formatters.set(timeZone, formatter);
  }
  const parts = Object.fromEntries(formatter.formatToParts(timestamp).map(({ type, value }) => [type, value]));
  return { date: parts.year + "-" + parts.month + "-" + parts.day, time: parts.hour + ":" + parts.minute };
}

export function createState(now = Date.now()) {
  return {
    capacityMl: 1000, tankMl: 700, moisturePct: 42, run: null, lastWateredAt: null,
    schedule: { enabled: false, time: "08:00", timeZone: "Europe/Moscow", doseMl: 50 },
    log: [{ at: now, type: "ready", text: "Демостанция готова" }], climate: initialClimate(),
    updatedAt: now, moistureExact: 42, scheduleChangedAt: now, lastScheduleDate: "", lastScheduleRunAt: null
  };
}

function finish(state, now, type, text) {
  const ml = state.run.deliveredMl;
  if (ml > 0) state.lastWateredAt = now;
  logEvent(state, now, type, text + " · " + ml + " мл", ml);
  state.run = null;
}

function updatePump(state, now) {
  const run = state.run;
  let dryFrom = state.updatedAt;
  let moisture = Math.round(state.moistureExact * MOISTURE_SCALE);
  if (run) {
    const end = run.startedAt + Math.ceil(run.doseMl * 1000 / RATE_ML_PER_SECOND);
    const through = Math.min(now, end);
    const dispensed = Math.min(run.doseMl, Math.floor((through - run.startedAt) * RATE_ML_PER_SECOND / 1000));
    const increment = Math.min(state.tankMl, Math.max(0, dispensed - run.deliveredMl));
    moisture = Math.min(100 * MOISTURE_SCALE, moisture + increment * 1320000);
    run.deliveredMl += increment;
    state.tankMl -= increment;
    dryFrom = Math.max(dryFrom, through);
    if (run.deliveredMl === run.doseMl) finish(state, end, "completed", "Полив завершён");
    else if (state.tankMl === 0) finish(state, through, "alarm", "Защита остановила помпу");
  }
  state.moistureExact = Math.max(0, moisture - (now - dryFrom)) / MOISTURE_SCALE;
  state.moisturePct = Math.round(state.moistureExact);
  state.updatedAt = now;
}

function start(state, doseMl, source, now) {
  if (!validDose(doseMl)) throw new Error("Выберите дозу от 10 до 150 мл целым числом.");
  if (state.run) throw new Error("Полив уже идёт.");
  if (state.tankMl < doseMl) throw new Error("В баке недостаточно воды для выбранной дозы.");
  state.run = { startedAt: now, doseMl, deliveredMl: 0, source };
  const title = source === "schedule" ? "Запуск по расписанию" : "Ручной запуск";
  logEvent(state, now, "started", title + " · " + doseMl + " мл", doseMl);
}

function minuteOnClock(zone, instant) {
  const { date, time } = clockAt(zone, instant);
  return Date.parse(date + "T" + time + ":00Z");
}

function dailyOccurrence(plan, date) {
  const key = plan.timeZone + "/" + date + "/" + plan.time;
  if (calendar.has(key)) return calendar.get(key);
  const desired = Date.parse(date + "T" + plan.time + ":00Z");
  const offsets = [desired - 2 * DAY, desired, desired + 2 * DAY].map(
    instant => minuteOnClock(plan.timeZone, instant) - instant
  );
  const instants = [...new Set(offsets.map(offset => desired - offset))].sort((a, b) => a - b);
  const match = instants.find(instant => minuteOnClock(plan.timeZone, instant) === desired);
  let result;
  if (match !== undefined) {
    // At an autumn clock change the first occurrence consumes that day's slot.
    result = { at: match, missing: false };
  } else {
    // At a forward clock change record a skip when the clock jumps past the slot.
    let lo = instants[0], hi = instants[instants.length - 1];
    while (hi - lo > 60000) {
      const mid = Math.floor((hi + lo) / 120000) * 60000;
      if (minuteOnClock(plan.timeZone, mid) < desired) lo = mid;
      else hi = mid;
    }
    result = { at: hi, missing: true };
  }
  if (calendar.size >= 512) calendar.clear();
  calendar.set(key, result);
  return result;
}

function scheduledStart(state, occurrence) {
  const { at, missing } = occurrence;
  if (missing) {
    logEvent(state, at, "skipped", "Полив пропущен · перевод часов");
    return;
  }
  const plan = state.schedule;
  if (state.run || state.tankMl < plan.doseMl) {
    const reason = state.run ? "уже идёт другой полив" : "мало воды в баке";
    logEvent(state, at, "skipped", "Полив пропущен · " + reason);
    return;
  }
  start(state, plan.doseMl, "schedule", at);
  state.lastScheduleRunAt = at;
}

function replaySchedule(state, now) {
  const plan = state.schedule;
  if (!plan.enabled) return;
  const first = Math.max(state.updatedAt, state.scheduleChangedAt);
  const from = Date.parse(clockAt(plan.timeZone, first).date + "T00:00:00Z");
  const until = Date.parse(clockAt(plan.timeZone, now).date + "T00:00:00Z");
  for (let day = from; day <= until; day += DAY) {
    // Once there is too little water every later slot can only add a skip.
    // We only retain 60 journal entries, so jump over obsolete records.
    if (!state.run && state.tankMl < plan.doseMl && until - day > MAX_EVENTS * DAY)
      day = until - MAX_EVENTS * DAY;
    const date = new Date(day).toISOString().slice(0, 10);
    if (date <= state.lastScheduleDate) continue;
    const occurrence = dailyOccurrence(plan, date);
    if (occurrence.at < first || occurrence.at > now) continue;
    updatePump(state, occurrence.at);
    state.lastScheduleDate = date;
    scheduledStart(state, occurrence);
  }
}

export function advance(state, now = Date.now()) {
  if (!Number.isFinite(now)) throw new Error("Не удалось определить время.");
  if (!state.climate) state.climate = initialClimate();
  now = Math.max(Math.floor(now), state.updatedAt);
  replaySchedule(state, now);
  updatePump(state, now);
  return state;
}

export function command(state, action, now = Date.now()) {
  if (!action || typeof action !== "object") throw new Error("Некорректная команда.");
  advance(state, now);
  now = state.updatedAt;
  switch (action.type) {
    case "airTemperature":
      if (!Number.isFinite(action.celsius) || action.celsius < -10 || action.celsius > 60)
        throw new Error("Температура модели должна быть в пределах от −10 до 60 °C.");
      if (!state.climate.sensorOnline) throw new Error("Сначала восстановите виртуальный датчик.");
      state.climate.temperatureC = Math.round(action.celsius * 10) / 10;
      updateFan(state, now);
      break;
    case "airSensor": {
      if (typeof action.online !== "boolean") throw new Error("Проверьте состояние датчика.");
      if (state.climate.sensorOnline === action.online) break;
      state.climate.sensorOnline = action.online;
      logEvent(state, now, action.online ? "recovery" : "alarm",
        action.online ? "Связь с датчиком воздуха восстановлена" : "Авария · обрыв датчика воздуха");
      updateFan(state, now);
      break;
    }
    case "start":
      start(state, action.doseMl, "manual", now);
      break;
    case "stop":
      if (state.run) finish(state, now, "stopped", "Полив остановлен");
      break;
    case "empty":
      if (state.run) finish(state, now, "alarm", "Защита остановила помпу");
      if (state.tankMl > 0) logEvent(state, now, "empty", "Проверка защиты · бак пуст");
      state.tankMl = 0;
      break;
    case "refill":
      if (state.tankMl < state.capacityMl) logEvent(state, now, "refilled", "Бак наполнен");
      state.tankMl = state.capacityMl;
      break;
    case "schedule": {
      if (typeof action.enabled !== "boolean" || typeof action.time !== "string" ||
          !/^([01]\d|2[0-3]):[0-5]\d$/.test(action.time) || !validDose(action.doseMl))
        throw new Error("Проверьте время и дозу расписания.");
      if (typeof action.timeZone !== "string" || !action.timeZone || action.timeZone.length > 100)
        throw new Error("Укажите часовой пояс.");
      try { clockAt(action.timeZone, now); } catch { throw new Error("Неизвестный часовой пояс."); }
      const { enabled, time, timeZone, doseMl } = action;
      const prior = state.schedule;
      if (prior.enabled === enabled && prior.time === time && prior.timeZone === timeZone && prior.doseMl === doseMl) break;
      state.schedule = { enabled, time, timeZone, doseMl };
      state.scheduleChangedAt = now;
      state.lastScheduleDate = state.lastScheduleRunAt == null
        ? "" : clockAt(timeZone, state.lastScheduleRunAt).date;
      logEvent(state, now, "schedule", enabled ? "Расписание сохранено · " + time : "Расписание отключено");
      break;
    }
    default:
      throw new Error("Неизвестная команда.");
  }
  return state;
}
