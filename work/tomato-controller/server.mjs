import http from 'node:http';
import { networkInterfaces } from 'node:os';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import { extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { advance, command, createState, recover, view } from './engine.mjs';
import { setupTelemetry } from './telemetry.mjs';

const port=Number(process.env.PORT??8787);
if (!Number.isInteger(port)||port<1||port>65535) throw new Error('Порт должен быть между 1 и 65535.');
const lan=process.argv.includes('--lan');
const addresses=Object.values(networkInterfaces()).flat().filter(item=>
  item && item.family==='IPv4' && !item.internal && /^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)/.test(item.address)
).map(item=>item.address);
const chosen=process.argv.find(a=>a.startsWith('--ip='))?.slice(5);
const host=lan?(chosen||addresses[0]):'127.0.0.1';
if (lan && !addresses.includes(host)) throw new Error('Для --lan нужен частный IPv4-адрес этого ПК. Проверьте подключение к роутеру.');
const origin='http://'+host+':'+port;
const password=randomBytes(12).toString('base64url');
const digest=value=>createHash('sha256').update(value).digest();
const expected=digest('Basic '+Buffer.from('kaplya:'+password).toString('base64'));
class InputError extends Error {
  constructor(status,message) { super(message); this.status=status; }
}
async function bodyOf(req) {
  if (req.headers['content-type']?.split(';')[0]!=='application/json') throw new InputError(415,'Нужен JSON.');
  const chunks=[];
  let size=0;
  for await (const chunk of req) {
    size+=chunk.length;
    if (size>4096) throw new InputError(413,'Слишком большой запрос.');
    chunks.push(chunk);
  }
  let body;
  try {body=JSON.parse(Buffer.concat(chunks).toString());} catch {throw new InputError(400,'Некорректный JSON.');}
  if (!body || typeof body.id!=='string' || !/^[a-zA-Z0-9-]{16,80}$/.test(body.id) ||
      !body.action || typeof body.action!=='object' || Array.isArray(body.action))
    throw new InputError(400,'Некорректная команда.');
  return body;
}

let db,readState,writeState,readCommand,saveCommand,timer,telemetry;
function openStation() {
  const dir=new URL('./data/',import.meta.url);
  mkdirSync(dir,{recursive:true,mode:0o700});
  db=new DatabaseSync(fileURLToPath(new URL('irrigation.sqlite',dir)));
  db.exec('PRAGMA busy_timeout=2000; CREATE TABLE IF NOT EXISTS station(id INTEGER PRIMARY KEY CHECK(id=1), snapshot TEXT NOT NULL); CREATE TABLE IF NOT EXISTS commands(id TEXT PRIMARY KEY, action TEXT NOT NULL, error TEXT)');
  telemetry=setupTelemetry(db);
  readState=db.prepare('SELECT snapshot FROM station WHERE id=1');
  writeState=db.prepare('INSERT OR REPLACE INTO station VALUES(1,?)');
  readCommand=db.prepare('SELECT action,error FROM commands WHERE id=?');
  saveCommand=db.prepare('INSERT INTO commands(id,action,error) VALUES(?,?,?)');
  db.exec('BEGIN IMMEDIATE');
  try {
    const previous=readState.get();
    const state=previous?JSON.parse(previous.snapshot):createState();
    if (previous) recover(state);
    telemetry.record(state,state.updatedAt);
    writeState.run(JSON.stringify(state));
    db.exec('COMMIT');
  } catch(e) { db.exec('ROLLBACK');throw e; }
}
function station(body,render=true) {
  db.exec('BEGIN IMMEDIATE');
  let error,state,now;
  try {
    state=JSON.parse(readState.get().snapshot);
    now=Date.now();
    const previousTime=state.updatedAt;
    const previousMinute=state.lastMinute;
    const wasRunning=!!state.run;
    advance(state,now);
    if (body) {
      const signature=JSON.stringify(body.action);
      const seen=readCommand.get(body.id);
      if (seen) {
        error=seen.action===signature?seen.error:'Идентификатор уже использован для другой команды.';
      } else {
        try { command(state,body.action,now); } catch(e) { error=e.message; }
        saveCommand.run(body.id,signature,error??null);
      }
    }
    if (body || wasRunning || state.run || previousMinute!==state.lastMinute || previousTime>now)
      writeState.run(JSON.stringify(state));
    telemetry.record(state,now);
    db.exec('COMMIT');
  } catch(e) { db.exec('ROLLBACK');throw e; }
  if (error) throw new InputError(409,error);
  if (render) return {state:view(state,now),serverTime:now};
}
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.mjs':'application/javascript',
  '.js':'application/javascript','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.svg':'image/svg+xml',
  '.ico':'image/x-icon','.woff2':'font/woff2','.webmanifest':'application/manifest+json'};
const server=http.createServer(async(req,res)=>{
  const send=(status,type,body)=>{
    res.writeHead(status,{'Content-Type':type,'X-Content-Type-Options':'nosniff','Cache-Control':'no-store','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer'});
    res.end(body);
  };
  try {
    if (!timingSafeEqual(expected,digest(req.headers.authorization||''))) {
      res.setHeader('WWW-Authenticate','Basic realm="Kaplya"');
      return send(401,'text/plain; charset=utf-8','Введите имя и пароль из окна запуска.');
    }
    const url=new URL(req.url,origin);
    const pathname=url.pathname;
    if (req.method==='POST' && (req.headers['sec-fetch-site']==='cross-site' || (req.headers.origin && req.headers.origin!==origin)))
      throw new InputError(403,'Откройте пульт по адресу из окна запуска.');
    if (pathname==='/api/station' && ['GET','POST'].includes(req.method)) {
      const body=req.method==='POST'?await bodyOf(req):null;
      return send(200,'application/json',JSON.stringify(station(body)));
    }
    if (pathname==='/api/telemetry' && req.method==='GET') {
      const zone=Number(url.searchParams.get('zone')),hours=Number(url.searchParams.get('hours'));
      if (!Number.isInteger(zone) || zone<1 || zone>8 || ![1,6,24].includes(hours))
        throw new InputError(400,'Выберите зону от 1 до 8 и интервал 1, 6 или 24 часа.');
      return send(200,'application/json',JSON.stringify({samples:telemetry.read(zone,hours),serverTime:Date.now()}));
    }
    const asset=pathname==='/'?'index.html':pathname.slice(1);
    if (req.method==='GET' && /^[a-zA-Z0-9_-]+\.[a-z0-9]+$/.test(asset) && Object.hasOwn(types,extname(asset))) {
      let bytes;
      try { bytes=readFileSync(new URL('./public/'+asset,import.meta.url)); }
      catch(e) { if (e.code!=='ENOENT') throw e; }
      if (bytes) return send(200,types[extname(asset)],bytes);
    }
    send(404,'text/plain; charset=utf-8','Страница не найдена.');
  } catch(e) {
    if (!(e instanceof InputError)) console.error('Ошибка чтения или записи локальной станции.');
    send(e.status||500,'application/json',JSON.stringify({error:e.status?e.message:'Станция временно недоступна.'}));
  }
});
server.on('error',e=>{
  console.error(e.code==='EADDRINUSE'?'Порт занят. Закройте предыдущий пульт или выберите другой PORT.':e.message);
  process.exitCode=1;
});
server.listen(port,host,()=>{
  openStation();
  timer=setInterval(()=>{
    try { station(null,false); } catch(e) {console.error('Не удалось записать состояние симулятора:',e.message);}
  },1000);
  timer.unref();
  console.log('Капля · симулятор полива томатов\nАдрес: '+origin+'\nИмя: kaplya\nПароль: '+password+'\nОстановка: Ctrl+C.');
  if (lan && addresses.length>1) console.log('При необходимости укажите --ip=АДРЕС после --lan. Доступны '+addresses.join(', ')+'.');
});
