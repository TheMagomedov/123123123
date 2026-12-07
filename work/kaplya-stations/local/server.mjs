import http from "node:http";
import { networkInterfaces } from "node:os";
import { DatabaseSync } from "node:sqlite";
import { mkdirSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { handleStations } from "../lib/stations.mjs";

const project = fileURLToPath(new URL("../", import.meta.url));
const port = Number(process.env.KAPLYA_PORT ?? 8796);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Проверьте KAPLYA_PORT.");
const addresses = Object.values(networkInterfaces()).flat().filter(a => a && a.family === "IPv4" && !a.internal).map(a => a.address);
const localAddresses = addresses.filter(a => /^(?:192\.168\.|10\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(a));
const bind = process.env.KAPLYA_BIND || (process.argv.includes("--loopback") ? "127.0.0.1" : "0.0.0.0");
const allowedHosts = new Set(["127.0.0.1","localhost",...localAddresses, ...(bind === "0.0.0.0" ? [] : [bind])].map(a => a+":"+port));
const data = path.resolve(process.env.KAPLYA_DATA || path.join(project,"data"));
mkdirSync(data,{recursive:true,mode:0o700});
const sqlite = new DatabaseSync(path.join(data,"stations.sqlite"));
sqlite.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
sqlite.exec("BEGIN IMMEDIATE");
try {
  const {user_version:version}=sqlite.prepare("PRAGMA user_version").get();
  if (version===0) {
    sqlite.exec(readFileSync(path.join(project,"local/schema.sql"),"utf8"));
    sqlite.exec("PRAGMA user_version = 1");
  } else if (version!==1) {
    throw new Error("Для этой базы нужна совместимая версия пульта.");
  }
  sqlite.exec("COMMIT");
} catch (error) {sqlite.exec("ROLLBACK"); throw error;}
function statement(sql, values = []) {
  const options = {
    bind(...params) {return statement(sql, params);},
    first(column) {const row=sqlite.prepare(sql).get(...values);return column ? row?.[column]??null : row??null;},
    all() {return {results:sqlite.prepare(sql).all(...values),success:true};},
    run() {const x=sqlite.prepare(sql).run(...values);return {success:true,meta:{changes:Number(x.changes),last_row_id:Number(x.lastInsertRowid)}};}
  };
  return options;
}
const db = {
  prepare:statement,
  batch(statements) {
    sqlite.exec("BEGIN IMMEDIATE");
    try {const results=statements.map(s=>s.run()); sqlite.exec("COMMIT"); return results;}
    catch (error) {sqlite.exec("ROLLBACK"); throw error;}
  }
};
const publicDir=path.join(project,"public");
const files=new Map();
function index(dir) {
  for (const entry of readdirSync(dir,{withFileTypes:true})) {
    const file=path.join(dir,entry.name);
    if(entry.isDirectory()) index(file);
    else if(entry.isFile()) files.set("/"+path.relative(publicDir,file).split(path.sep).join("/"),file);
  }
}
index(publicDir);
const mime={".html":"text/html; charset=utf-8",".js":"text/javascript; charset=utf-8",".css":"text/css; charset=utf-8",".webmanifest":"application/manifest+json",".jpg":"image/jpeg",".png":"image/png",".svg":"image/svg+xml",".txt":"text/plain; charset=utf-8"};
const server=http.createServer(async(req,res)=>{
  res.setHeader("X-Content-Type-Options","nosniff");
  res.setHeader("Referrer-Policy","no-referrer");
  res.setHeader("Cache-Control","no-store");
  try {
    if(!allowedHosts.has(req.headers.host)) {res.writeHead(400).end();return;}
    const url=new URL(req.url,"http://"+req.headers.host);
    if(url.host!==req.headers.host){res.writeHead(400).end();return;}
    if(url.pathname.startsWith("/api/")){
      const chunks=[]; let bytes=0;
      for await(const part of req){bytes+=part.length;if(bytes>16384){res.writeHead(413).end();return;}chunks.push(part);}
      const headers=new Headers();
      for(const field of ["origin","cookie","content-type","sec-fetch-site"]){if(req.headers[field])headers.set(field,req.headers[field]);}
      const request=new Request(url,{method:req.method,headers,body:chunks.length?Buffer.concat(chunks):undefined});
      const response=await handleStations(request,db);
      for(const [key,value] of response.headers)res.setHeader(key,value);
      res.writeHead(response.status);res.end(Buffer.from(await response.arrayBuffer()));return;
    }
    if(req.method!=="GET"&&req.method!=="HEAD"){res.writeHead(405).end();return;}
    const file=files.get(url.pathname==="/" ? "/index.html" : decodeURIComponent(url.pathname));
    if(!file){res.writeHead(404).end();return;}
    res.setHeader("Content-Type",mime[path.extname(file)]||"application/octet-stream");
    res.writeHead(200);res.end(req.method==="HEAD" ? undefined : readFileSync(file));
  } catch(error) {
    console.error("Ошибка обработки запроса:",error.name);
    if(!res.headersSent)res.writeHead(500,{"Content-Type":"application/json; charset=utf-8"});
    res.end(JSON.stringify({error:"temporary_error",message:"Сервис временно недоступен."}));
  }
});
server.on("error",err=>{console.error(err.code==="EADDRINUSE" ? "Порт занят. Закройте второй экземпляр или выберите KAPLYA_PORT." : err.message);process.exit(1);});
server.listen(port,bind,()=>{
  console.log("Капля · Симулятор полива");
  console.log("На компьютере: http://127.0.0.1:"+port+"/");
  if(bind!=="127.0.0.1")for(const a of localAddresses)console.log("С телефона в той же Wi-Fi сети: http://"+a+":"+port+"/");
  console.log("Для остановки нажмите Ctrl+C.");
});
