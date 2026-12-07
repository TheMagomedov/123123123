/** Virtual controllers only. No transport exists in this module for physical equipment. */
const COOKIE = "kaplya_session";
const SESSION_MS = 30 * 24 * 60 * 60 * 1000;
const PAIR_MS = 10 * 60 * 1000;
const HISTORY_SIZE = 20;
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const PROFILES = {
  home: { name: "Домашняя станция", unit: "мл", zones: 1, limits: { min: 10, max: 120, step: 1, default: 50 } },
  greenhouse: { name: "Томатная теплица", unit: "л", zones: 8, limits: { min: 1, max: 2500, step: 1, default: 100 } },
};
const utf8 = new TextEncoder();
const okKind = (kind) => kind === "home" || kind === "greenhouse";
const zoneName = (kind, n) => kind === "home" ? "Томат в горшке" : "Секция " + String(n).padStart(2, "0");
const randomId = () => crypto.randomUUID();

class ApiError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}
function fail(status, code, message) { throw new ApiError(status, code, message); }
function json(value, status = 200, cookie) {
  const headers = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer" };
  if (cookie) headers["Set-Cookie"] = cookie;
  return new Response(JSON.stringify(value), { status, headers });
}
function randomCode(size) {
  return Array.from(crypto.getRandomValues(new Uint8Array(size)), b => ALPHABET[b & 31]).join("");
}
async function hash(scope, content) {
  const digest = await crypto.subtle.digest("SHA-256", utf8.encode("kaplya/v1/" + scope + "/" + content));
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
}
function printable(code) { return code.match(/.{1,4}/g).join("-"); }
function normalizeCode(raw, length) {
  if (typeof raw !== "string" || raw.length > 100) return null;
  const code = raw.toUpperCase().replace(/[\s-]/g, "");
  return code.length === length && /^[0-9A-HJKMNP-TV-Z]+$/.test(code) ? code : null;
}
function makeCookie(raw, secure) {
  return COOKIE + "=" + raw + "; Path=/; HttpOnly; SameSite=Lax; Max-Age=" + SESSION_MS / 1000 + (secure ? "; Secure" : "");
}
function cookieToken(request) {
  const raw = (request.headers.get("Cookie") || "").split(";").map(s => s.trim()).find(s => s.startsWith(COOKIE + "="));
  return raw ? normalizeCode(raw.slice(COOKIE.length + 1), 40) : null;
}
function query(db, sql, ...args) { return db.prepare(sql).bind(...args); }
function requiredInt(value, min, max, message) {
  if (!Number.isSafeInteger(value) || value < min || value > max) fail(400, "invalid_value", message);
}
function commandKey(value) {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]{8,80}$/.test(value)) fail(400, "invalid_command", "Обнови страницу и повтори команду.");
  return value;
}
async function parsePost(request, url) {
  const origin = request.headers.get("Origin");
  if (request.headers.get("Sec-Fetch-Site") === "cross-site" || origin !== url.origin) {
    fail(403, "wrong_origin", "Открой пульт по его обычному адресу.");
  }
  if ((request.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase() !== "application/json") {
    fail(415, "json_required", "Команда должна быть передана в JSON.");
  }
  const cap = 4096;
  if (Number(request.headers.get("Content-Length")) > cap) fail(413, "body_too_large", "Команда слишком большая.");
  if (!request.body) fail(400, "invalid_json", "Отсутствует тело команды.");
  const chunks = [];
  let size = 0;
  const reader = request.body.getReader();
  try {
    for (;;) {
      const result = await reader.read();
      if (result.done) break;
      size += result.value.byteLength;
      if (size > cap) {
        await reader.cancel();
        fail(413, "body_too_large", "Команда слишком большая.");
      }
      chunks.push(result.value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  let data;
  try { data = JSON.parse(new TextDecoder().decode(bytes)); } catch { fail(400, "invalid_json", "Неверный формат JSON."); }
  if (!data || typeof data !== "object" || Array.isArray(data)) fail(400, "invalid_json", "Ожидается объект JSON.");
  return data;
}

async function currentAccount(request, db, external, now) {
  if (external !== undefined) {
    if (typeof external !== "string" || !external.trim() || external.length > 1024) fail(401, "no_identity", "Войди через страницу доступа.");
    const id = (await hash("hosted-account", external)).slice(0, 40);
    const exists = await query(db, "SELECT id,auth FROM irrig_accounts WHERE id=? AND auth='hosted'", id).first();
    return { account: exists, hostedId: id };
  }
  const raw = cookieToken(request);
  if (!raw) return { account: null };
  const secret = await hash("session", raw);
  const account = await query(db, `SELECT a.id,a.auth FROM irrig_sessions t JOIN irrig_accounts a ON a.id=t.owner_id
    WHERE t.token_hash=? AND t.expires_at>? AND a.auth='local'`, secret, now).first();
  return { account };
}
async function initialize(db, id, type, now) {
  // Stable ids make concurrent first requests for the same hosted identity converge.
  const statements = [query(db, "INSERT INTO irrig_accounts(id,created_at,auth) VALUES (?,?,?) ON CONFLICT(id) DO NOTHING", id, now, type)];
  for (const [index, kind] of ["home", "greenhouse"].entries()) {
    const systemId = (await hash("initial-system-" + kind, id)).slice(0, 32);
    statements.push(query(db, `INSERT INTO irrig_systems(id,kind,name,created_by,owner_id,attached_at,created_at)
      VALUES (?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING`, systemId, kind, PROFILES[kind].name, id, id, now + index, now));
  }
  return statements;
}
async function newSession(db, id, now) {
  const token = randomCode(40);
  return { token, statement: query(db, "INSERT INTO irrig_sessions(token_hash,owner_id,expires_at) VALUES (?,?,?)",
    await hash("session", token), id, now + SESSION_MS) };
}
function delivered(row, time) {
  const portion = Math.max(0, Math.min(1, (time - row.started_at) / row.duration_ms));
  // A monotonic synthetic meter with slight start-up variation and a modelled tail.
  const gain = portion - Math.sin(2 * Math.PI * portion) * 0.012;
  const result = row.target * (1 + row.coast_per_mille / 1000) * gain;
  return Math.round(result * 100) / 100;
}
function projectRun(row, now) {
  const naturalEnd = row.started_at + row.duration_ms;
  const end = row.stopped_at ?? naturalEnd;
  const instant = Math.max(row.started_at, Math.min(now, end));
  const finished = now >= end;
  const status = !finished ? "running" : row.stopped_at === null ? "completed" : "stopped";
  const samples = [{ t: row.started_at, value: 0 }];
  const count = Math.min(16, Math.ceil((instant - row.started_at) / 800));
  for (let i = 1; i <= count; i++) {
    const t = row.started_at + Math.round((instant - row.started_at) * i / count);
    samples.push({ t, value: delivered(row, t) });
  }
  return { id: row.run_id, zoneId: row.zone_id, zoneName: zoneName(row.kind, row.zone_id), target: row.target,
    delivered: delivered(row, instant), status, startedAt: row.started_at, endedAt: finished ? end : null, durationMs: row.duration_ms, samples };
}
async function snapshot(db, account, now) {
  const { results } = await query(db, `WITH ranked AS (
    SELECT r.*, row_number() OVER (PARTITION BY r.system_id ORDER BY r.accepted_version DESC) AS position,
           count(*) OVER (PARTITION BY r.system_id) AS run_count
    FROM irrig_runs r JOIN irrig_systems own ON own.id=r.system_id WHERE own.owner_id=?
  )
  SELECT s.id,s.kind,s.name,r.id AS run_id,r.zone_id,r.target,r.started_at,r.duration_ms,r.stopped_at,
         r.coast_per_mille,r.run_count FROM irrig_systems s
    LEFT JOIN ranked r ON r.system_id=s.id AND r.position<=?
    WHERE s.owner_id=? ORDER BY s.attached_at, s.id, r.position`, account.id, HISTORY_SIZE + 1, account.id).all();
  const systems = new Map();
  for (const row of results) {
    let system = systems.get(row.id);
    if (!system) {
      const profile = PROFILES[row.kind];
      system = { id: row.id, kind: row.kind, name: row.name, unit: profile.unit, limits: profile.limits, mode: "simulation",
        version: 2 * (row.run_count || 0), zones: Array.from({ length: profile.zones }, (_, i) => ({ id: i + 1, name: zoneName(row.kind, i + 1) })),
        active: null, history: [] };
      systems.set(system.id, system);
    }
    if (!row.run_id) continue;
    const run = projectRun(row, now);
    if (run.status === "running") {
      system.active = run;
      system.version -= 1;
    } else if (system.history.length < HISTORY_SIZE) system.history.push(run);
  }
  return { account: { id: account.id, auth: account.auth }, serverTime: now, systems: [...systems.values()] };
}
async function issueKit(db, account, data, now) {
  if (!okKind(data.kind)) fail(400, "invalid_kind", "Выбери дом или теплицу.");
  const raw = randomCode(20);
  const id = randomId();
  const expiresAt = now + PAIR_MS;
  const name = PROFILES[data.kind].name + " · " + id.slice(0, 4).toUpperCase();
  // Expired unclaimed passports carry no history and can be removed safely.
  await query(db, "DELETE FROM irrig_systems WHERE created_by=? AND owner_id IS NULL AND pairing_expires<=?", account.id, now).run();
  const inserted = await query(db, `INSERT INTO irrig_systems(id,kind,name,created_by,created_at,pairing_hash,pairing_expires)
    SELECT ?,?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM irrig_systems WHERE created_by=? AND owner_id IS NULL)<8
    RETURNING id`, id, data.kind, name, account.id, now, await hash("pair", raw), expiresAt, account.id).first();
  if (!inserted) fail(429, "kit_limit", "Уже выпущено восемь паспортов. Используй действующий код или дождись его истечения.");
  return { code: printable(raw), expiresAt, kind: data.kind };
}
async function claim(db, account, data, now) {
  const code = normalizeCode(data.code, 20);
  if (!code) fail(400, "invalid_code", "Проверь код из паспорта виртуальной станции.");
  const row = await query(db, `UPDATE irrig_systems SET owner_id=?,attached_at=?,pairing_hash=NULL,pairing_expires=NULL
    WHERE pairing_hash=? AND owner_id IS NULL AND pairing_expires>?
    AND (SELECT COUNT(*) FROM irrig_systems WHERE owner_id=?)<32 RETURNING id`, account.id, now, await hash("pair", code), now, account.id).first();
  if (!row) {
    const count = await query(db, "SELECT count(*) AS n FROM irrig_systems WHERE owner_id=?", account.id).first();
    if (count.n >= 32) fail(409, "system_limit", "В профиле уже 32 виртуальные станции.");
    fail(409, "unavailable_code", "Код уже использован, истёк или введён неверно.");
  }
}
async function start(db, system, data, now) {
  const profile = PROFILES[system.kind];
  requiredInt(data.zoneId, 1, profile.zones, "Выбери существующую зону.");
  requiredInt(data.target, profile.limits.min, profile.limits.max, "Порция выходит за пределы этой системы.");
  requiredInt(data.version, 0, Number.MAX_SAFE_INTEGER, "Обнови состояние системы.");
  const key = commandKey(data.requestId);
  const coast = 1 + crypto.getRandomValues(new Uint8Array(1))[0] % 8;
  const duration = Math.round(12000 + 20000 * Math.sqrt(data.target / profile.limits.max));
  const result = await query(db, `INSERT INTO irrig_runs(id,system_id,start_request,accepted_version,zone_id,target,started_at,duration_ms,coast_per_mille)
   SELECT ?,?,?,?,?,?,?,?,? WHERE (SELECT COUNT(*)*2 FROM irrig_runs WHERE system_id=?)=?
     AND NOT EXISTS (SELECT 1 FROM irrig_runs WHERE system_id=? AND stopped_at IS NULL AND started_at+duration_ms>?)
   ON CONFLICT DO NOTHING RETURNING id`, randomId(), system.id, key, data.version, data.zoneId, data.target, now, duration, coast,
    system.id, data.version, system.id, now).first();
  if (result) return;
  const previous = await query(db, "SELECT target,zone_id,accepted_version FROM irrig_runs WHERE system_id=? AND start_request=?", system.id, key).first();
  if (previous && previous.target === data.target && previous.zone_id === data.zoneId && previous.accepted_version === data.version) return;
  if (previous) fail(409, "command_conflict", "Этот идентификатор уже использован для другой команды.");
  fail(409, "stale_state", "Состояние изменилось. Обнови пульт перед следующим пуском.");
}
async function stop(db, system, data, now) {
  commandKey(data.requestId);
  if (typeof data.runId !== "string" || data.runId.length > 80) fail(400, "invalid_run", "Не указан текущий полив.");
  const row = await query(db, "SELECT id FROM irrig_runs WHERE system_id=? AND id=?", system.id, data.runId).first();
  if (!row) fail(404, "not_found", "В этой системе такой полив отсутствует.");
  // A duplicate or late stop can only address that exact run, never the next one.
  await query(db, `UPDATE irrig_runs SET stopped_at=max(started_at,?)
    WHERE system_id=? AND id=? AND stopped_at IS NULL AND started_at+duration_ms>?`, now, system.id, data.runId, now).run();
}
async function route(request, db, { subject } = {}) {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method;
  if (!["GET", "POST"].includes(method)) fail(405, "method", "Метод не поддерживается.");
  const data = method === "POST" ? await parsePost(request, url) : {};
  const now = Date.now();
  const { account: current, hostedId } = await currentAccount(request, db, subject, now);
  if (method === "POST" && path === "/api/session") {
    if (current) return json(await snapshot(db, current, now));
    const account = { id: hostedId || randomId(), auth: hostedId ? "hosted" : "local" };
    const statements = await initialize(db, account.id, account.auth, now);
    let cookie;
    if (!hostedId) {
      const fresh = await newSession(db, account.id, now);
      statements.push(fresh.statement);
      cookie = makeCookie(fresh.token, url.protocol === "https:");
    }
    await db.batch(statements);
    return json(await snapshot(db, account, Date.now()), 200, cookie);
  }
  if (method === "POST" && path === "/api/login") {
    if (hostedId) fail(403, "hosted_identity", "Здесь входом управляет платформа.");
    const raw = normalizeCode(data.key, 32);
    const account = raw && await query(db, "SELECT id,auth FROM irrig_accounts WHERE auth='local' AND recovery_hash=?", await hash("recovery", raw)).first();
    if (!account) fail(401, "bad_key", "Ключ входа неверен или отозван.");
    const fresh = await newSession(db, account.id, now);
    const old = cookieToken(request);
    const statements = [fresh.statement];
    if (old) statements.push(query(db, "DELETE FROM irrig_sessions WHERE token_hash=?", await hash("session", old)));
    await db.batch(statements);
    return json(await snapshot(db, account, Date.now()), 200, makeCookie(fresh.token, url.protocol === "https:"));
  }
  if (!current) fail(401, "signed_out", "Открой пульт заново или войди по своему ключу.");
  if (method === "GET" && path === "/api/state") return json(await snapshot(db, current, now));
  if (method === "POST" && path === "/api/recovery") {
    if (hostedId) fail(403, "hosted_identity", "Здесь входом управляет платформа.");
    const key = randomCode(32);
    await query(db, "UPDATE irrig_accounts SET recovery_hash=? WHERE id=? AND auth='local'", await hash("recovery", key), current.id).run();
    return json({ key: printable(key) });
  }
  if (method === "POST" && path === "/api/kits") return json(await issueKit(db, current, data, now));
  if (method === "POST" && path === "/api/claim") {
    await claim(db, current, data, now);
    return json(await snapshot(db, current, Date.now()));
  }
  const match = /^\/api\/systems\/([a-zA-Z0-9_-]{8,80})\/(start|stop)$/.exec(path);
  if (method === "POST" && match) {
    const system = await query(db, "SELECT id,kind FROM irrig_systems WHERE id=? AND owner_id=?", match[1], current.id).first();
    if (!system) fail(404, "not_found", "Система недоступна в этом профиле.");
    if (match[2] === "start") await start(db, system, data, now);
    else await stop(db, system, data, now);
    return json(await snapshot(db, current, Date.now()));
  }
  fail(404, "not_found", "Раздел отсутствует.");
}
export async function handleStations(request, db, options) {
  try {
    return await route(request, db, options);
  } catch (error) {
    if (error instanceof ApiError) return json({ code: error.code, error: error.message, message: error.message }, error.status);
    // SQL, credentials and passthrough headers never enter public error payloads.
    console.error("stations API failed:", error?.name ?? "error", String(error?.message ?? "").slice(0, 180));
    return json({ code: "service_error", error: "Не удалось получить данные станции.", message: "Не удалось получить данные станции." }, 500);
  }
}
