import http from 'node:http';
import { networkInterfaces } from 'node:os';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { advance, command, createState } from './engine.mjs';

const port = Number(process.env.PORT ?? 8787);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT должен быть между 1 и 65535.');
const lan = process.argv.includes('--lan');
function privateIP(ip) {
  return /^10\.|^192\.168\.|^172\.(1[6-9]|2[0-9]|3[01])\./.test(ip);
}
const addresses = Object.values(networkInterfaces()).flat().filter(
  item => item && item.family === 'IPv4' && !item.internal && privateIP(item.address)
).map(item => item.address);
const chosen = process.argv.find(arg => arg.startsWith('--ip='))?.slice(5);
const host = lan ? chosen || addresses[0] : '127.0.0.1';
if (lan && !addresses.includes(host)) throw new Error('Для --lan нужен частный IPv4-адрес этого ПК. Проверьте подключение к Wi-Fi или роутеру.');
const origin = 'http://' + host + ':' + port;
const password = randomBytes(12).toString('base64url');
const digest = value => createHash('sha256').update(value).digest();
const expected = digest('Basic ' + Buffer.from('kaplya:' + password).toString('base64'));
const dataDir = new URL('./data/', import.meta.url);
mkdirSync(dataDir, { recursive: true, mode: 0o700 });
const db = new DatabaseSync(fileURLToPath(new URL('station.sqlite', dataDir)));
db.exec('PRAGMA busy_timeout=1000; CREATE TABLE IF NOT EXISTS station(id INTEGER PRIMARY KEY CHECK(id=1), snapshot TEXT NOT NULL)');
db.prepare('INSERT OR IGNORE INTO station VALUES(1,?)').run(JSON.stringify({ state: createState(), ids: [] }));
const read = db.prepare('SELECT snapshot FROM station WHERE id=1');
const write = db.prepare('UPDATE station SET snapshot=? WHERE id=1');
const types = { 'index.html': 'text/html; charset=utf-8', 'style.css': 'text/css; charset=utf-8', 'app.mjs': 'application/javascript', 'app.webmanifest': 'application/manifest+json', 'icon.png': 'image/png', 'leaf.jpg': 'image/jpeg' };
class InputError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
async function bodyOf(req) {
  if (req.headers['content-type']?.split(';')[0] !== 'application/json') throw new InputError(415,'Нужен JSON.');
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 4096) throw new InputError(413,'Слишком большой запрос.');
    chunks.push(chunk);
  }
  let body;
  try { body = JSON.parse(Buffer.concat(chunks).toString()); }
  catch { throw new InputError(400,'Некорректный JSON.'); }
  if (!body || typeof body.id !== 'string' || !/^[a-zA-Z0-9-]{16,80}$/.test(body.id) || !body.action)
    throw new InputError(400,'Некорректная команда.');
  return body;
}
function station(body) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const record = JSON.parse(read.get().snapshot);
    const now = Date.now();
    const previous = record.state.updatedAt;
    const needsClimate = !record.state.climate;
    const fresh = body && !record.ids.includes(body.id);
    try {
      if (fresh) {
        command(record.state, body.action, now);
        record.ids = [...record.ids.slice(-127), body.id];
      } else advance(record.state, now);
    } catch (e) { throw new InputError(409,e.message); }
    if (fresh || needsClimate || now - previous >= 60000) write.run(JSON.stringify(record));
    db.exec('COMMIT');
    return { state: record.state, serverTime: now };
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}
const server = http.createServer(async (req,res) => {
  function send(status, type, body) {
    res.writeHead(status, {'Content-Type': type, 'X-Content-Type-Options':'nosniff', 'Cache-Control':'no-store', 'X-Frame-Options':'DENY', 'Referrer-Policy':'no-referrer'});
    res.end(body);
  }
  try {
    if (!timingSafeEqual(expected, digest(req.headers.authorization || ''))) {
      res.setHeader('WWW-Authenticate','Basic realm="Kaplya"');
      return send(401,'text/plain; charset=utf-8','Введите имя и пароль из окна запуска.');
    }
    const pathname = new URL(req.url, origin).pathname;
    if (req.method === 'POST' && (req.headers['sec-fetch-site'] === 'cross-site' || (req.headers.origin && req.headers.origin !== origin)))
      throw new InputError(403,'Откройте пульт по адресу из окна запуска.');
    if (pathname === '/api/station' && ['GET','POST'].includes(req.method)) {
      const body = req.method === 'POST' ? await bodyOf(req) : null;
      return send(200,'application/json',JSON.stringify(station(body)));
    }
    const asset = ['/', '/pot/', '/pot/index.html'].includes(pathname) ? 'index.html' : pathname.startsWith('/pot/') ? pathname.slice(5) : '';
    if (req.method === 'GET' && Object.hasOwn(types, asset)) {
      return send(200, types[asset], readFileSync(new URL('./public/' + asset, import.meta.url)));
    }
    send(404,'text/plain; charset=utf-8','Страница не найдена.');
  } catch (err) {
    if (!(err instanceof InputError)) console.error('Ошибка чтения или записи локальной станции.');
    send(err.status || 500,'application/json',JSON.stringify({error:err.status ? err.message : 'Локальная станция временно недоступна.'}));
  }
});
server.on('error', e => { console.error(e.code === 'EADDRINUSE' ? 'Порт занят. Закройте предыдущий экземпляр или выберите другой PORT.' : e.message); process.exitCode = 1; });
server.listen(port,host,() => {
  console.log('Капля · локальный симулятор\nАдрес: ' + origin + '\nИмя: kaplya\nПароль: ' + password + '\nОстановка: Ctrl+C.');
  if (lan && addresses.length > 1) console.log('Доступные адреса: ' + addresses.join(', ') + '. При необходимости добавьте --ip=АДРЕС после --lan.');
});
