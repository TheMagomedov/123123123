const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
export const MAX_SAMPLE_GAP = 90_000;

// Keep state changes and a heartbeat. A stopped server produces a visible gap.
export function setupTelemetry(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS telemetry (
      zone INTEGER NOT NULL,
      at INTEGER NOT NULL,
      flow REAL NOT NULL,
      moisture REAL,
      PRIMARY KEY(zone, at)
    ) WITHOUT ROWID;
    CREATE INDEX IF NOT EXISTS telemetry_time ON telemetry(at);
  `);
  const previous = db.prepare('SELECT at, flow, moisture FROM telemetry WHERE zone=? ORDER BY at DESC LIMIT 1');
  const save = db.prepare('INSERT OR REPLACE INTO telemetry(zone,at,flow,moisture) VALUES(?,?,?,?)');
  const expire = db.prepare('DELETE FROM telemetry WHERE at<?');
  const select = db.prepare('SELECT at, flow AS flowLpm, moisture AS moisturePct FROM telemetry WHERE zone=? AND at BETWEEN ? AND ? ORDER BY at');
  const before = db.prepare('SELECT at, flow AS flowLpm, moisture AS moisturePct FROM telemetry WHERE zone=? AND at<? ORDER BY at DESC LIMIT 1');
  let lastExpiry = 0;
  return {
    record(state, now) {
      for (const zone of state.zones) {
        const flow = state.run?.zoneId === zone.id ? state.run.flowLpm : 0;
        const moisture = zone.moisture.readingPct;
        const last = previous.get(zone.id);
        if (!last || flow !== last.flow || moisture !== last.moisture || now - last.at >= MINUTE || now < last.at) {
          save.run(zone.id, now, flow, moisture);
        }
      }
      if (now - lastExpiry >= HOUR || now < lastExpiry) {
        expire.run(now - 26 * HOUR);
        lastExpiry = now;
      }
    },
    read(zone, hours, now = Date.now()) {
      if (!Number.isInteger(zone) || zone < 1 || zone > 8 || ![1, 6, 24].includes(hours)) {
        throw new RangeError('Выберите зону от 1 до 8 и интервал 1, 6 или 24 часа.');
      }
      const start = now - hours * HOUR;
      const samples = select.all(zone, start, now);
      const prior = before.get(zone, start);
      if (prior && prior.at >= start - MAX_SAMPLE_GAP) samples.unshift(prior);
      return samples;
    }
  };
}
