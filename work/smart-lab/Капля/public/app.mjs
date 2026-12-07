const $ = id => document.getElementById(id);
let state = null;
let dose = 50;
let revision = 0;
let writing = false;
let online = false;
let dirtyPlan = false;
let messageTimer = null;
const myZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "Europe/Moscow";
const zones = new Set([myZone, "Europe/Kaliningrad", "Europe/Moscow", "Asia/Yekaterinburg", "Asia/Novosibirsk", "Asia/Irkutsk", "Asia/Vladivostok", "UTC"]);
const fmt = new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
function addZone(zone) {
  if ([...$("zone").options].some(opt => opt.value === zone)) return;
  const opt = document.createElement("option");
  opt.textContent = zone;
  opt.value = zone;
  $("zone").append(opt);
}
zones.forEach(addZone);
function inform(text, error = false) {
  clearTimeout(messageTimer);
  const box = $("message");
  box.className = error ? "alert" : "notice";
  box.textContent = text;
  box.hidden = false;
  messageTimer = setTimeout(() => { box.hidden = true; }, error ? 12000 : 4500);
}
function render() {
  const r = state?.run;
  const disable = !state || !online || writing;
  $("water").disabled = disable || (!r && state.tankMl < dose);
  $("empty").disabled = disable || !state.tankMl;
  $("refill").disabled = disable || state.tankMl >= state.capacityMl;
  $("savePlan").disabled = disable;
  const air = state?.climate;
  $("airSensorToggle").disabled = disable;
  for (const button of document.querySelectorAll("[data-air]")) {
    button.disabled = disable || !air?.sensorOnline;
    button.setAttribute("aria-pressed", String(!!air?.sensorOnline && Number(button.dataset.air) === air.temperatureC));
  }
  $("minus").disabled = dose <= 10 || !!r;
  $("plus").disabled = dose >= 150 || !!r;
  for (const button of document.querySelectorAll("[data-dose]")) {
    button.classList.toggle("active", Number(button.dataset.dose) === dose);
    button.setAttribute("aria-pressed", String(Number(button.dataset.dose) === dose));
    button.disabled = !!r;
  }
  $("dose").textContent = r ? r.doseMl : dose;
  $("sync").textContent = online ? "Станция синхронизирована" : "Связь со станцией отсутствует";
  if (!state) return;
  $("airTemperature").textContent = online && air.sensorOnline ? air.temperatureC.toLocaleString("ru-RU") : "—";
  $("airStatus").textContent = !online ? "Нет связи со станцией" : air.sensorOnline ? "Датчик на связи" : "Обрыв датчика";
  $("airStatus").dataset.alarm = String(!online || !air.sensorOnline);
  $("fanState").textContent = !online ? "Нет связи" : air.fanOn ? "Включён" : "Выключен";
  $("fanState").dataset.active = String(online && air.fanOn);
  $("fanReason").textContent = !online ? "Ожидаем связь со станцией" : !air.sensorOnline ? "Защита домашнего стенда" : "Автоматическое управление";
  $("airSensorToggle").textContent = air.sensorOnline ? "Отключить датчик" : "Восстановить датчик";
  $("water").className = r ? "danger" : "primary";
  $("water").textContent = r ? "Остановить полив" : state.tankMl < dose ? "Недостаточно воды" : "Запустить полив";
  $("pumpStatus").textContent = !online ? "Нет связи" : r ? "Идёт полив" : !state.tankMl ? "Бак пуст" : "Готов к поливу";
  $("pumpStatus").dataset.status = online && state.tankMl ? "ok" : "no";
  $("moisture").textContent = state.moisturePct;
  $("soilBar").style.width = state.moisturePct + "%";
  $("tank").textContent = state.tankMl.toLocaleString("ru-RU");
  $("tankBar").style.width = state.tankMl / state.capacityMl * 100 + "%";
  $("progressWrap").hidden = !r;
  if (r) {
    $("progress").style.width = r.deliveredMl / r.doseMl * 100 + "%";
    $("runDetail").textContent = "Подано " + r.deliveredMl + " из " + r.doseMl + " мл";
  }
  const p = state.schedule;
  if (!dirtyPlan) {
    addZone(p.timeZone);
    $("zone").value = p.timeZone; $("enabled").checked = p.enabled;
    $("time").value = p.time; $("planDose").value = p.doseMl;
  }
  $("planSummary").textContent = p.enabled ? "Действующее расписание: каждый день в " + p.time + " · " + p.doseMl + " мл · " + p.timeZone : "Сейчас автоматический полив выключен.";
  const list = $("list");
  list.replaceChildren(...state.log.map(event => {
    const li = document.createElement("li"), time = document.createElement("time"), note = document.createElement("span");
    time.dateTime = new Date(event.at).toISOString();
    time.className = "record-time"; time.textContent = fmt.format(event.at);
    note.className = "record"; note.textContent = event.text;
    li.append(time, note); return li;
  }));
}
async function request(action) {
  const options = { method: action ? "POST" : "GET", cache: "no-store", signal: AbortSignal.timeout(10000) };
  if (action) {
    options.headers = { "Content-Type": "application/json" };
    options.body = JSON.stringify({ id: Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, "0")).join(""), action });
  }
  const response = await fetch("/api/station", options);
  const data = await response.json();
  if (!response.ok || !data.state) {
    const e = new Error(data.error || "Демостанция временно недоступна.");
    e.status = response.status;
    throw e;
  }
  return data.state;
}
async function refresh(action, successText = "") {
  if (writing) return;
  const token = ++revision;
  if (action) { writing = true; render(); }
  try {
    const data = await request(action);
    if (token !== revision) return;
    online = true; state = data;
    if (action?.type === "schedule") dirtyPlan = false;
    if (successText) inform(successText);
  } catch (e) {
    if (token !== revision) return;
    if (e.status !== 409) online = false;
    if (action || !state) inform(e.status ? e.message : "Нет ответа от станции. Проверьте подключение.", true);
  } finally {
    if (token === revision) { writing = false; render(); }
  }
}
function selectView() {
  const page = ["overview", "climate", "plan", "history"].includes(location.hash.slice(1)) ? location.hash.slice(1) : "overview";
  for(const node of document.querySelectorAll(".view")) node.hidden = node.id !== page;
  for(const b of document.querySelectorAll("[data-tab]")) {
    b.classList.toggle("active", b.dataset.tab === page);
    if (b.dataset.tab === page) b.setAttribute("aria-current","page");
    else b.removeAttribute("aria-current");
  }
}
for(const b of document.querySelectorAll("[data-tab]")) b.onclick = () => { location.hash = b.dataset.tab; };
window.addEventListener("hashchange", selectView); selectView();
for(const b of document.querySelectorAll("[data-dose]")) b.onclick = () => { dose = Number(b.dataset.dose); render(); };
$("plus").onclick = () => { dose = Math.min(150, dose + 5); render(); };
$("minus").onclick = () => { dose = Math.max(10, dose - 5); render(); };
$("water").onclick = () => refresh(state?.run ? { type: "stop" } : { type: "start", doseMl: dose });
$("empty").onclick = () => refresh({ type: "empty" }, "Датчик сообщает о пустом баке.");
$("refill").onclick = () => refresh({ type: "refill" }, "Виртуальный бак наполнен.");
for (const button of document.querySelectorAll("[data-air]")) {
  button.onclick = () => refresh({ type: "airTemperature", celsius: Number(button.dataset.air) });
}
$("airSensorToggle").onclick = () => refresh({ type: "airSensor", online: !state.climate.sensorOnline });
$("planForm").addEventListener("input", () => { dirtyPlan = true; });
$("planForm").onsubmit = e => {
  e.preventDefault();
  refresh({ type: "schedule", enabled: $("enabled").checked, time: $("time").value, doseMl: Number($("planDose").value), timeZone: $("zone").value }, "Расписание сохранено.");
};
document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
let polling = false;
async function poll() {
  if (!polling && !document.hidden && !writing) {
    polling = true;
    try { await refresh(); } finally { polling = false; }
  }
  setTimeout(poll, state?.run ? 1100 : 3500);
}
poll();
