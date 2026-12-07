"use strict";

const $ = id => document.getElementById(id);
const fmt = new Intl.NumberFormat("ru-RU", {maximumFractionDigits: 2});
const timeFmt = new Intl.DateTimeFormat("ru-RU", {hour:"2-digit",minute:"2-digit"});
const dateFmt = new Intl.DateTimeFormat("ru-RU", {day:"numeric",month:"short"});
const ns = "http://www.w3.org/2000/svg";
const routes = [["overview","Обзор","board"],["history","Журнал","history"],["systems","Системы","systems"]];
const modeMain = {overview:$("overview"),history:$("history-page"),systems:$("systems-page")};
const state = {
  account:null, systems:[], page:"overview", selected:null, selectedZone:new Map(), doses:new Map(),
  filter:"all", online:false, pollId:0, serial:0, busy:false, renderedSystems:"",
  formSystem:"", historyKey:"", chartKey:"", pendingStart:null, pendingStop:null, modalAction:false
};
let pairFromLink = ""; let toastTimer;
function icon(name) {
  const svg=document.createElementNS(ns,"svg"); svg.setAttribute("aria-hidden","true");
  const use=document.createElementNS(ns,"use"); use.setAttribute("href","#i-"+name); svg.append(use); return svg;
}
function el(tag,cls,text) {
  const node=document.createElement(tag); if(cls) node.className=cls;
  if(text!==undefined) node.textContent=String(text); return node;
}
function button(label,cls,fn,id) {
  const node=el("button",cls,label);node.type="button"; if(id) node.id=id;
  node.addEventListener("click",fn); return node;
}
function notify(text,bad=false) {
  const node=$("toast"); node.textContent=text;node.classList.toggle("bad",bad);node.hidden=false;
  clearTimeout(toastTimer);toastTimer=setTimeout(()=>{node.hidden=true;},4200);
}
function getPair() {
  const fragment=location.hash.slice(1);
  if(!fragment.startsWith("pair=")) return "";
  const code=(new URLSearchParams(fragment).get("pair")||"").trim().slice(0,128);
  history.replaceState(null,"",location.pathname+location.search);return code;
}
function uuid() {
  if(typeof crypto.randomUUID==="function")return crypto.randomUUID();
  const bytes=crypto.getRandomValues(new Uint8Array(16));
  bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;
  const h=Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("");
  return [h.slice(0,8),h.slice(8,12),h.slice(12,16),h.slice(16,20),h.slice(20)].join("-");
}
async function request(path,body) {
  const options={method:body===undefined?"GET":"POST",credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}};
  if(body!==undefined){options.headers["Content-Type"]="application/json";options.body=JSON.stringify(body);}
  const abort=new AbortController();options.signal=abort.signal;const timeout=setTimeout(()=>abort.abort(),9500);
  try{
    const response=await fetch(path,options);
    let data;try{data=await response.json();}catch{
      throw Object.assign(new Error("Сервер не вернул данные пульта. Открой приложение снова и проверь вход."),{status:response.status});
    }
    if(!response.ok)throw Object.assign(new Error(data.error||data.message||"Запрос не выполнен."),{status:response.status,code:data.code});
    return data;
  }catch(err){
    if(err.name==="AbortError"||err instanceof TypeError)throw new Error("Связь с сервером прервалась. Проверь подключение.");
    throw err;
  }finally{clearTimeout(timeout);}
}
function current(){return state.systems.find(s=>s.id===state.selected)||null;}
function choose(id){
  if(!state.systems.some(s=>s.id===id))return;
  state.selected=id;state.formSystem="";state.chartKey="";state.historyKey="";
  try{sessionStorage.setItem("kaplya-view-"+state.account.id,id);}catch{}
  render();
}
function tabs(){
  for(const node of document.querySelectorAll(".tabs"))for(const [key,name,symbol] of routes){
    const b=button("", "",()=>navigate(key));b.dataset.page=key;b.append(icon(symbol),el("span","",name));node.append(b);
  }
  for(const btn of document.querySelectorAll(".text-btn[data-page]"))btn.addEventListener("click",()=>navigate(btn.dataset.page));
}
function navigate(key){
  if(!modeMain[key])key="overview";state.page=key;
  for(const [name,node] of Object.entries(modeMain))node.hidden=name!==key;
  for(const b of document.querySelectorAll(".tabs [data-page]")){
    const picked=b.dataset.page===key;b.classList.toggle("active",picked);if(picked)b.setAttribute("aria-current","page");else b.removeAttribute("aria-current");
  }
  $("page-title").textContent={overview:"Обзор полива",history:"Журнал поливов",systems:"Мои системы"}[key];
  $("pair-top").hidden=key==="history";
  if(location.hash!=="#"+key)history.replaceState(null,"",location.pathname+location.search+"#"+key);
  window.scrollTo(0,0);if(state.account)render();
}
function setConnection(online,message){
  state.online=online;document.body.classList.toggle("offline",!online);
  const net=$("net-status");net.hidden=online||!state.account;net.textContent=message||"Связь прервана. На экране последние полученные данные. Ожидаем подключения…";
  updateButtons();
}
function accept(snapshot){
  if(!snapshot||!snapshot.account||!Array.isArray(snapshot.systems))throw new Error("Сервер не вернул список систем.");
  const newAccount=state.account?.id!==snapshot.account.id;state.account=snapshot.account;state.systems=snapshot.systems;
  if(newAccount){
    let stored="";try{stored=sessionStorage.getItem("kaplya-view-"+state.account.id)||"";}catch{}
    state.selected=state.systems.find(s=>s.id===stored)?.id||state.systems[0]?.id||null;
    state.selectedZone.clear();state.doses.clear();state.filter="all";state.formSystem="";state.historyKey="";state.chartKey="";
    state.pendingStart=null;state.pendingStop=null;state.renderedSystems="";
  }
  if(!current())state.selected=state.systems[0]?.id||null;
  $("initial").hidden=true;$("workspace").hidden=false;
  setConnection(true);render();
}
async function poll(){
  clearTimeout(state.pollId);
  if(!state.busy&&!document.hidden&&state.account){
    const serial=++state.serial;
    try{const response=await request("/api/state");if(state.serial===serial)accept(response);}
    catch(err){if(state.serial===serial)setConnection(false,err.status===401?"Сеанс завершён. Открой пульт заново, чтобы войти.":undefined);}
  }
  state.pollId=setTimeout(poll,document.hidden?6000:state.systems.some(s=>s.active)?850:2600);
}
let starting=false;
async function boot(){
  if(starting)return;starting=true;$("retry").hidden=true;
  try{
    accept(await request("/api/session",{}));
    const supplied=getPair();if(supplied)pairFromLink=supplied;
    navigate(pairFromLink?"systems":location.hash.slice(1));
    if(pairFromLink){claimModal(pairFromLink);pairFromLink="";}
    poll();
  }catch(err){$("initial").querySelector("h1").textContent="Пульт недоступен";$("initial").querySelector("p").textContent=err.message;$("initial").querySelector(".loader").hidden=true;$("retry").hidden=false;}
  finally{starting=false;}
}
function pluralZones(n){return n===1?"1 зона":n>=2&&n<=4?n+" зоны":n+" зон";}
function systemImage(sys){
  const img=el("img");img.src=sys.kind==="home"?"/assets/home.jpg":"/assets/greenhouse.jpg";img.alt="";img.width=102;img.height=74;return img;
}
function systems(){
  const key=JSON.stringify(state.systems.map(s=>[s.id,s.kind,s.name,s.zones.length]));
  if(key!==state.renderedSystems){
    state.renderedSystems=key;
    const strip=$("systems-short"),list=$("owned-list");strip.replaceChildren();list.replaceChildren();
    const filter=$("history-filter");filter.replaceChildren(new Option("Все системы","all"));
    for(const s of state.systems){
      const choice=button("","system-choice",()=>choose(s.id));choice.dataset.id=s.id;
      const check=el("span","choice-mark");check.append(icon("check"));
      const content=el("span","system-copy");
      content.append(el("strong","",s.name),el("small","",pluralZones(s.zones.length)));
      choice.append(systemImage(s),content,check);strip.append(choice);
      const row=el("div","owned-row");const txt=el("div","owned-copy");
      txt.append(el("strong","",s.name),el("small","","Владелец · "+pluralZones(s.zones.length)));
      const open=button("Открыть","text-btn",()=>{choose(s.id);navigate("overview");});open.setAttribute("aria-label","Открыть "+s.name);
      row.append(systemImage(s),txt,open);list.append(row);filter.append(new Option(s.name,s.id));
    }
    if(!state.systems.length){list.append(empty("systems","Здесь появятся твои системы после подключения по QR."));}
    if(!state.systems.some(s=>s.id===state.filter))state.filter="all";filter.value=state.filter;
  }
  for(const choice of $("systems-short").children)choice.setAttribute("aria-pressed",String(choice.dataset.id===state.selected));
}
function initControls(sys){
  $("controller-empty").hidden=!!sys;$("water-form").hidden=!sys;
  if(!sys)return;
  const active=sys.active;
  const controlsKey=sys.id+"|"+(active?.id||"idle");
  if(controlsKey!==state.formSystem){
    state.formSystem=controlsKey;
    let zone=state.selectedZone.get(sys.id)||sys.zones[0]?.id,dose=state.doses.get(sys.id)??String(sys.limits.default);
    if(active){zone=active.zoneId;dose=String(active.target);}
    $("zone").replaceChildren(...sys.zones.map(z=>new Option(z.name,String(z.id))));
    $("zone").value=String(zone);const input=$("dose");input.min=sys.limits.min;input.max=sys.limits.max;input.step=sys.limits.step;input.value=dose;
    $("dose-unit").textContent=sys.unit;
    $("dose-range").textContent=fmt.format(sys.limits.min)+"–"+fmt.format(sys.limits.max)+" "+sys.unit;
    $("presets").replaceChildren();
    const values=sys.kind==="home"?[25,50,100]:[50,100,250];
    for(const v of values.filter(v=>v>=sys.limits.min&&v<=sys.limits.max)){
      const b=button(fmt.format(v)+" "+sys.unit,"",()=>{input.value=v;state.doses.set(sys.id,String(v));paintPresets();});
      b.dataset.value=String(v);$("presets").appendChild(b);
    }
    paintPresets();
  }
  updateButtons();
}
function paintPresets(){for(const b of $("presets").children)b.setAttribute("aria-pressed",String(Number(b.dataset.value)===Number($("dose").value)));}
function updateButtons(){
  const s=current(),can=!!s&&state.online&&!state.busy,active=!!s?.active;
  $("start").hidden=active;$("stop").hidden=!active;$("start").disabled=!can||active;$("stop").disabled=!can||!active;
  $("zone").disabled=!can||active;$("dose").disabled=!can||active;for(const b of $("presets").children)b.disabled=!can||active;
}
function svgTag(type,attrs={},text){
  const n=document.createElementNS(ns,type);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));if(text!==undefined)n.textContent=text;return n;
}
function chart(sys,run){
  const node=$("chart"),unit=sys?.unit||"мл",delivered=run?.delivered||0;
  const key=[sys?.id,run?.id||"",run?.status,delivered,run?.samples?.length,node.clientWidth].join("|");if(state.chartKey===key)return;state.chartKey=key;
  const width=Math.max(220,node.clientWidth||480),height=matchMedia("(max-width:640px)").matches?78:130;
  const pad={left:34,right:12,top:9,bottom:18},cw=width-pad.left-pad.right,ch=height-pad.top-pad.bottom;
  const chartSvg=svgTag("svg",{viewBox:"0 0 "+width+" "+height,preserveAspectRatio:"none",role:"img","aria-label":run?"Модель накопленного объёма за цикл":"График без данных"});
  const maxY=Math.max(1,run?.target||0,delivered),duration=Math.max(1000,run?.durationMs||20000,run?.endedAt?run.endedAt-run.startedAt:0);
  for(const fraction of [0,.5,1]){
    const y=pad.top+ch*(1-fraction);
    chartSvg.append(svgTag("line",{x1:pad.left,x2:width-pad.right,y1:y,y2:y,stroke:"#88a798","stroke-opacity":.28,"stroke-dasharray":fraction===0?"0":"3 5"}));
    if(run)chartSvg.append(svgTag("text",{x:pad.left-6,y:y+3,"text-anchor":"end"},fmt.format(Math.round(fraction*maxY))));
  }
  if(run){
    const x=t=>pad.left+Math.max(0,Math.min(1,(t-run.startedAt)/duration))*cw,y=v=>pad.top+(1-Math.max(0,Math.min(v,maxY)/maxY))*ch;
    const points=[{t:run.startedAt,value:0},...(run.samples||[])].filter(s=>Number.isFinite(s.t)&&Number.isFinite(s.value)).sort((a,b)=>a.t-b.t);
    const line=points.map((p,i)=>(i?"L ":"M ")+x(p.t).toFixed(2)+" "+y(p.value).toFixed(2)).join(" ");
    const last=points[points.length-1],bottom=pad.top+ch;
    chartSvg.append(svgTag("path",{d:line+" L "+x(last.t)+" "+bottom+" L "+pad.left+" "+bottom+" Z",fill:"#bfd887","fill-opacity":.15,stroke:"none"}));
    chartSvg.append(svgTag("path",{d:line,stroke:"#d8ef95","stroke-width":2.4,fill:"none"}));
    chartSvg.append(svgTag("circle",{cx:x(last.t),cy:y(last.value),r:3.1,fill:"#ddf3a5",stroke:"none"}));
    for(const f of [0,.5,1])chartSvg.append(svgTag("text",{x:pad.left+cw*f,y:height-3,"text-anchor":f===0?"start":f===1?"end":"middle"},Math.round(duration*f/1000)+" с"));
  }
  node.replaceChildren(chartSvg);if(!run){const emptyNode=el("div","chart-empty");emptyNode.append(el("span","","График появится после запуска"));node.append(emptyNode);}
  $("chart-range").textContent=run?unit+" · секунды":"Время цикла";
}
function empty(symbol,msg){const n=el("p","empty");n.append(icon(symbol),el("span","",msg));return n;}
function drawList(node,rows){
  node.replaceChildren();
  if(!rows.length){node.append(empty("history","Завершённые циклы появятся здесь после первого полива."));return;}
  for(const {sys,run} of rows){
    const row=el("div","event-row"),picture=el("span","event-icon");picture.append(icon(run.status==="stopped"?"stop":"drop"));
    const copy=el("div","event-copy");const zone=run.zoneName||sys.zones.find(z=>z.id===run.zoneId)?.name||"Зона";
    copy.append(el("b","",sys.name+" · "+zone),el("small","",dateFmt.format(run.startedAt)+", "+timeFmt.format(run.startedAt)));
    const total=el("div","event-total");total.append(el("b","",fmt.format(run.delivered)+" "+sys.unit),el("small","",run.status==="stopped"?"Остановлен":"Завершён"));
    row.append(picture,copy,total);node.append(row);
  }
}
function historyView(){
  const all=state.systems.flatMap(sys=>(sys.history||[]).map(run=>({sys,run}))).sort((a,b)=>b.run.startedAt-a.run.startedAt);
  const key=JSON.stringify([state.selected,state.filter,all.map(x=>[x.run.id,x.run.status,x.run.delivered])]);if(key===state.historyKey)return;state.historyKey=key;
  drawList($("recent-events"),all.filter(x=>x.sys.id===state.selected).slice(0,3));
  drawList($("all-events"),all.filter(x=>state.filter==="all"||x.sys.id===state.filter));
}
function render(){
  systems();const sys=current(),run=sys?.active||sys?.history?.[0]||null;
  initControls(sys);
  $("metric-title").textContent=sys?.active?"Подано за текущий цикл":run?"Последняя порция":"Объём за цикл";
  $("metric-value").textContent=fmt.format(run?.delivered||0);$("metric-unit").textContent=sys?.unit||"мл";
  $("metric-target").textContent=run?fmt.format(run.target)+" "+sys.unit:"—";
  $("run-state").textContent=sys?.active?"Идёт полив":run?.status==="stopped"?"Остановлен":run?"Завершён":"Ожидание";
  $("run-state").classList.toggle("running",!!sys?.active);
  if(state.page==="overview")chart(sys,run);
  historyView();
}
function operationKey(cacheKey,signature){const old=state[cacheKey];return old?.signature===signature?old.id:(state[cacheKey]={signature,id:uuid()}).id;}
async function water(stop=false){
  const sys=current();if(!sys||!state.online||state.busy||(stop?!sys.active:!!sys.active))return;
  const body=stop?{runId:sys.active.id}:{zoneId:Number($("zone").value),target:Number($("dose").value),version:sys.version};
  const key=stop?"pendingStop":"pendingStart";body.requestId=operationKey(key,JSON.stringify([sys.id,body]));
  state.busy=true;++state.serial;clearTimeout(state.pollId);updateButtons();
  try{
    const snap=await request("/api/systems/"+encodeURIComponent(sys.id)+(stop?"/stop":"/start"),body);
    accept(snap);state[key]=null;notify(stop?"Виртуальный полив остановлен.":"Виртуальный полив запущен.");
  }catch(err){if(err.status)state[key]=null;else setConnection(false);notify(err.message,true);}
  finally{state.busy=false;updateButtons();poll();}
}
function modal(title){
  const dlg=$("modal");$("modal-title").textContent=title;$("modal-content").replaceChildren();dialogMessage("");
  if(!dlg.open){if(typeof dlg.showModal==="function")dlg.showModal();else dlg.setAttribute("open","");}
  return $("modal-content");
}
function closeModal(){if(state.modalAction)return;const d=$("modal");if(d.open){if(typeof d.close==="function")d.close();else d.removeAttribute("open");}$("modal-content").replaceChildren();dialogMessage("");}
function dialogMessage(msg){const n=$("dialog-message");n.hidden=!msg;n.textContent=msg;}
function actions(...items){const a=el("div","dialog-actions");a.append(...items);return a;}
function formInput(form,labelText,id,options={}){
  const label=el("label","",labelText);label.htmlFor=id;const input=el("input");
  input.id=id;input.name=id;input.type=options.type||"text";input.autocomplete="off";input.spellcheck=false;input.required=true;
  input.autocapitalize="off";input.maxLength=options.max||128;input.value=options.value||"";form.append(label,input);return input;
}
function submitButton(label,id){const n=el("button","primary",label);n.type="submit";if(id)n.id=id;return n;}
async function modalTask(control,fn){
  if(state.modalAction)return;state.modalAction=true;control.disabled=true;$("modal-close").disabled=true;dialogMessage("");
  try{await fn();}catch(err){dialogMessage(err.message||"Не удалось выполнить действие.");}
  finally{state.modalAction=false;if(control.isConnected)control.disabled=false;$("modal-close").disabled=false;}
}
async function clipboard(value){
  if(window.isSecureContext&&navigator.clipboard?.writeText){
    try{await navigator.clipboard.writeText(value);return true;}catch{}
  }
  const input=el("textarea");input.style.cssText="position:fixed;left:0;top:0;width:1px;height:1px;opacity:.01";input.value=value;
  const host=$("modal").open?$("modal-content"):document.body;host.append(input);input.focus();input.select();input.setSelectionRange(0,input.value.length);
  let ok=false;try{ok=document.execCommand("copy");}catch{}input.remove();return ok;
}
async function copy(value){const ok=await clipboard(value);if($("modal").open)dialogMessage(ok?"Скопировано.":"Выдели код и скопируй вручную.");else notify(ok?"Скопировано.":"Выдели код вручную.",!ok);}
function chooseConnection(){
  const view=modal("Подключить систему");
  view.append(el("p","","Чтобы привязать контроллер, открой QR-код камерой телефона или введи код из паспорта."));
  const claim=button("Ввести код","primary",()=>claimModal()),kit=button("Создать демопаспорт","outline",()=>kitModal());
  view.append(actions(claim,kit));
}
function claimModal(initial=""){
  const view=modal("Привязать систему");
  view.append(el("p","","Одноразовый код добавит виртуальный контроллер в текущий аккаунт."));
  const form=el("form");const field=formInput(form,"Код из паспорта","pair-code",{value:initial,max:128});
  const submit=submitButton("Подключить систему","claim-submit");form.append(actions(submit));view.append(form);
  form.addEventListener("submit",event=>{event.preventDefault();const code=field.value.trim();if(!code)return;
    const previous=new Set(state.systems.map(s=>s.id));
    modalTask(submit,async()=>{
      ++state.serial;
      const snap=await request("/api/claim",{code});
      ++state.serial;accept(snap);const added=snap.systems.find(s=>!previous.has(s.id));if(added)choose(added.id);
      const confirmation=modal("Система подключена");confirmation.append(el("p","",added?added.name+" доступна в твоём пульте.":"Список систем обновлён."));
      confirmation.append(actions(button("Открыть пульт","primary",()=>{closeModal();navigate("overview");})));
    });
  });
}
function kitModal(){
  const view=modal("Демопаспорт");view.append(el("p","","Создай виртуальный контроллер. Его сможет привязать первый аккаунт, который подтвердит одноразовый код."));
  const form=el("form"),label=el("label","","Тип системы");label.htmlFor="kit-kind";const select=el("select");select.id="kit-kind";
  select.append(new Option("Дом · 1 зона","home"),new Option("Теплица · 8 зон","greenhouse"));const submit=submitButton("Выпустить паспорт","kit-submit");
  form.append(label,select,actions(submit));view.append(form);form.addEventListener("submit",event=>{event.preventDefault();modalTask(submit,async()=>{
    showPassport(await request("/api/kits",{kind:select.value}));
  });});
}
function showPassport(kit){
  const view=modal("Паспорт контроллера"),code=kit.code;
  const url=new URL(location.href);url.hash="pair="+encodeURIComponent(code);url.search="";
  const urlText=url.toString();const kind=kit.kind==="home"?"Дом":"Теплица";
  view.append(el("p","",kind+" · Код действует до "+timeFmt.format(kit.expiresAt)+". Открой QR штатной камерой второго телефона."));
  const loopback=["localhost","127.0.0.1","[::1]"].includes(location.hostname);
  if(loopback)view.append(el("p","note","Пульт открыт на адресе этого компьютера. Для QR на другом телефоне сначала открой пульт по адресу Wi‑Fi из окна запуска. Этот код можно ввести вручную на телефоне в той же сети."));
  if(typeof window.qrcode==="function"){
    const q=window.qrcode(0,"M");q.addData(urlText);q.make();
    const box=el("div","qr");box.setAttribute("aria-label","QR-код привязки контроллера");
    const svg=new DOMParser().parseFromString(q.createSvgTag({cellSize:4,scalable:true}),"image/svg+xml").documentElement;
    if(svg.localName==="svg"){svg.setAttribute("role","img");box.append(document.importNode(svg,true));view.append(box);}
  }
  const secret=el("code","secret",code);secret.id="passport-code";view.append(secret);
  view.append(actions(button("Привязать к моему аккаунту","primary",()=>claimModal(code)),button("Скопировать код","outline",()=>copy(code)),button("Скопировать ссылку с QR","outline",()=>copy(urlText))));
}
function accountModal(){
  if(!state.account){notify("Подключение к аккаунту ещё не завершено.",true);return;}
  const hosted=state.account.auth==="hosted",view=modal("Мой аккаунт");
  const block=el("div","settings-item");block.append(icon("lock"));const details=el("div");
  details.append(el("strong","","Личный пульт"),el("p","","Подключено систем: "+state.systems.length+". Доступ к управлению проверяется для этого аккаунта."));block.append(details);view.append(block);
  if(hosted){view.append(el("p","","На другом телефоне войди в этот же аккаунт платформы и открой пульт. Для нового контроллера используй его QR-код."));return;}
  view.append(el("p","","В этом браузере уже открыт твой аккаунт. Ключ входа позволяет открыть те же системы на другом телефоне."));
  view.append(actions(button("Создать ключ входа","outline",()=>recoveryModal()),button("Войти по ключу","outline",()=>loginModal())));
}
function recoveryModal(){
  const view=modal("Новый ключ входа");
  view.append(el("p","","Новый ключ открывает весь аккаунт на другом устройстве. После выпуска прежний ключ перестанет действовать. Сохрани новый в менеджере паролей."));
  const go=button("Выпустить новый ключ","primary",()=>modalTask(go,async()=>{
    const {key}=await request("/api/recovery",{});const out=modal("Ключ входа");
    out.append(el("p","","Сохрани ключ сейчас. С ним можно управлять всеми системами этого аккаунта."));const field=el("code","secret account-key",key);field.id="account-key";out.append(field);
    out.append(actions(button("Скопировать ключ","primary",()=>copy(key)),button("Готово","outline",closeModal)));
  }));view.append(actions(go,button("Назад","outline",accountModal)));
}
function loginModal(){
  const view=modal("Войти по ключу");view.append(el("p","","На этом устройстве откроется аккаунт, которому принадлежит ключ. Для возврата в текущий аккаунт заранее сохрани его ключ."));
  const form=el("form");const input=formInput(form,"Ключ аккаунта","login-key",{type:"password",max:200});const submit=submitButton("Войти","login-submit");
  form.append(actions(submit));view.append(form);
  form.addEventListener("submit",event=>{event.preventDefault();modalTask(submit,async()=>{
    ++state.serial;const snap=await request("/api/login",{key:input.value.trim()});++state.serial;accept(snap);
    const out=modal("Вход выполнен");out.append(el("p","","Твои системы доступны в пульте."),actions(button("Открыть пульт","primary",()=>{closeModal();navigate("overview");})));
  });});
}
$("date-label").textContent=new Intl.DateTimeFormat("ru-RU",{weekday:"long",day:"numeric",month:"long"}).format(new Date());
tabs();pairFromLink=getPair();
$("retry").addEventListener("click",boot);
$("zone").addEventListener("change",()=>{const sys=current();if(sys)state.selectedZone.set(sys.id,Number($("zone").value));});
$("dose").addEventListener("input",()=>{const sys=current();if(sys)state.doses.set(sys.id,$("dose").value);paintPresets();});
$("water-form").addEventListener("submit",event=>{event.preventDefault();water();});$("stop").addEventListener("click",()=>water(true));
$("history-filter").addEventListener("change",()=>{state.filter=$("history-filter").value;historyView();});
$("pair-top").addEventListener("click",chooseConnection);$("account-open").addEventListener("click",accountModal);
$("open-claim").addEventListener("click",()=>claimModal());$("open-kit").addEventListener("click",kitModal);
$("modal-close").addEventListener("click",closeModal);
$("modal").addEventListener("cancel",e=>{if(state.modalAction)e.preventDefault();});
$("modal").addEventListener("close",()=>{$("modal-content").replaceChildren();});
window.addEventListener("hashchange",()=>{const code=getPair();if(code){if(state.account){navigate("systems");claimModal(code);}else pairFromLink=code;}else if(state.account)navigate(location.hash.slice(1));});
document.addEventListener("visibilitychange",()=>{if(!document.hidden){clearTimeout(state.pollId);poll();}});
window.addEventListener("online",()=>{if(state.account)poll();else boot();});
window.addEventListener("offline",()=>setConnection(false));
window.addEventListener("resize",()=>{state.chartKey="";const sys=current();if(state.page==="overview"&&state.account)chart(sys,sys?.active||sys?.history?.[0]);});
if(window.isSecureContext&&"serviceWorker" in navigator)navigator.serviceWorker.register("/sw.js").catch(()=>{});
boot();
