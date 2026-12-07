import { env } from "cloudflare:workers";
import { createState, advance, command } from "../../../lib/pot-engine.mjs";

export const dynamic = "force-dynamic";
type Snapshot = { state: ReturnType<typeof createState>, ids: string[] };
type Saved = { revision: number, snapshot: string };
const reply = (value: unknown, status = 200) =>
  Response.json(value, { status, headers: { "Cache-Control": "private, no-store" } });

async function station(req: Request) {
  const owner = req.headers.get("oai-authenticated-user-id");
  if (!owner) return reply({ error: "Войдите в аккаунт владельца." }, 401);
  const db = env.DB;
  if (!db) return reply({ error: "Хранилище временно недоступно." }, 503);
  let actionId = "";
  let action = null;
  if (req.method === "POST") {
    if (!req.headers.get("content-type")?.startsWith("application/json") ||
        req.headers.get("sec-fetch-site") === "cross-site")
      return reply({ error: "Откройте пульт для отправки команды." }, 403);
    const body = await req.json().catch(() => null);
    if (!body || !/^[a-zA-Z0-9-]{16,80}$/.test(body.id) || !body.action)
      return reply({ error: "Некорректная команда." }, 400);
    actionId = body.id;
    action = body.action;
  }
  for (let attempt = 0; attempt < 5; attempt++) {
    const row = await db.prepare("SELECT revision, snapshot FROM pot_stations WHERE owner = ?").bind(owner).first<Saved>();
    const now = Date.now();
    const record: Snapshot = row ? JSON.parse(row.snapshot) : { state: createState(now), ids: [] };
    const snapshotAge = now - record.state.updatedAt;
    const repeated = actionId && record.ids.includes(actionId);
    try {
      if (action && !repeated) {
        command(record.state, action, now);
        record.ids = [...record.ids.slice(-127), actionId];
      } else {
        advance(record.state, now);
      }
    } catch (e) {
      return reply({ error: e instanceof Error ? e.message : "Команда отклонена." }, 409);
    }
    const payload = { state: record.state, serverTime: now };
    if (row && (repeated || (!action && snapshotAge < 60000))) return reply(payload);
    const saved = row
      ? await db.prepare("UPDATE pot_stations SET revision = revision + 1, snapshot = ? WHERE owner = ? AND revision = ?")
          .bind(JSON.stringify(record), owner, row.revision).run()
      : await db.prepare("INSERT OR IGNORE INTO pot_stations(owner,revision,snapshot) VALUES(?,1,?)")
          .bind(owner, JSON.stringify(record)).run();
    if (saved.meta.changes === 1) return reply(payload);
  }
  return reply({ error: "Состояние изменилось на другом устройстве. Повторите команду." }, 409);
}
export const GET = station;
export const POST = station;
