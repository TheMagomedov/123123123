const clock = new Intl.DateTimeFormat('ru-RU', {timeZone:'Europe/Moscow',hour:'2-digit',minute:'2-digit',second:'2-digit'});
const num = new Intl.NumberFormat('ru-RU', {maximumFractionDigits:2});
const choices = {flowLpm:'Расход',moisturePct:'Влажность'};
const units = {flowLpm:'л/мин',moisturePct:'%'};
const namespace = 'http://www.w3.org/2000/svg';
function svgNode(parent, tag, attrs, value) {
  const node=document.createElementNS(namespace,tag);
  for (const [key,x] of Object.entries(attrs)) node.setAttribute(key,x);
  if (value !== undefined) node.textContent=value;
  parent.append(node);
  return node;
}

class StationTrends extends HTMLElement {
  static observedAttributes=['zone'];
  connectedCallback() {
    if (!this.content) {
      this.hours=1;
      this.metric='flowLpm';
      this.content=this.attachShadow({mode:'open'});
      this.content.innerHTML=[
        '<link rel="stylesheet" href="/trends.css">',
        '<section><header><div><h2>Показания во времени</h2><p id="zoneLabel"></p></div>',
        '<label>Период<select id="interval"><option value="1">За час</option><option value="6">За 6 часов</option><option value="24">За сутки</option></select></label></header>',
        '<div class="metrics" role="group" aria-label="Что показать"><button data-metric="flowLpm">Расход</button><button data-metric="moisturePct">Влажность</button></div>',
        '<div id="reading" class="reading"></div><svg id="plot" viewBox="0 0 540 150" role="img"></svg>',
        '<div class="axis"><span id="left"></span><span id="right"></span></div>',
        '<label class="picker">Момент измерения<input id="picker" type="range" min="0" max="0" step="1" value="0"></label>',
        '<p id="status" role="status"></p></section>'
      ].join('');
      this.content.querySelectorAll('button[data-metric]').forEach(button=>button.onclick=()=>{
        this.metric=button.dataset.metric;
        this.draw();
      });
      this.find('interval').onchange=e=>{
        this.hours=Number(e.target.value);
        this.reset();
      };
      this.find('picker').oninput=e=>{
        const row=this.samples?.[Number(e.target.value)];
        this.chosenAt=Number(e.target.value)===this.samples.length-1 ? null : row?.at;
        this.draw();
      };
    }
    this.observer=new IntersectionObserver(entries=>{
      this.showing=entries.some(e=>e.isIntersecting);
      if (this.showing) this.refresh();
    });
    this.observer.observe(this);
    this.timer=setInterval(()=>{if (this.showing && !document.hidden) this.refresh();},2500);
    this.reset();
  }
  disconnectedCallback() {
    clearInterval(this.timer);
    this.observer?.disconnect();
    this.controller?.abort();
  }
  attributeChangedCallback(name,oldValue,value) {
    if (value!==oldValue && this.content) this.reset();
  }
  find(id) { return this.content.getElementById(id); }
  reset() {
    this.controller?.abort();
    this.controller=null;
    this.samples=[];
    this.chosenAt=null;
    this.now=Date.now();
    this.find('status').textContent='Загружаем измерения…';
    this.draw();
    if (this.showing) this.refresh();
  }
  async refresh() {
    if (this.controller) return;
    const request=new AbortController();
    this.controller=request;
    const timeout=setTimeout(()=>request.abort(),6000);
    try {
      const zone=Number(this.getAttribute('zone'))||1;
      const response=await fetch('/api/telemetry?zone='+zone+'&hours='+this.hours,{cache:'no-store',signal:request.signal});
      if (!response.ok) throw Error();
      const data=await response.json();
      if (this.controller!==request) return;
      this.samples=data.samples;
      this.now=data.serverTime;
      this.draw();
      this.find('status').textContent=this.samples.length
        ? 'Станция сохраняет изменения и контрольную точку раз в минуту. Разрывы показывают отсутствие данных.'
        : 'Станция ещё не записала измерений за этот период.';
    } catch {
      if (this.controller===request) this.find('status').textContent='Нет связи. Показаны последние полученные измерения.';
    } finally {
      clearTimeout(timeout);
      if (this.controller===request) this.controller=null;
    }
  }
  draw() {
    const rows=this.samples||[], metric=this.metric, zone=Number(this.getAttribute('zone'))||1;
    const plot=this.find('plot');
    this.find('zoneLabel').textContent='Зона '+zone+' · показания симулятора · МСК';
    for (const b of this.content.querySelectorAll('[data-metric]')) b.setAttribute('aria-pressed',String(b.dataset.metric===metric));
    plot.setAttribute('aria-label',choices[metric]+' за выбранный период, '+units[metric]);
    plot.replaceChildren();
    for(const id of ['left','right','reading']) this.find(id).textContent='';
    const picker=this.find('picker');
    picker.disabled=rows.length<2;
    if (!rows.length) return;
    const end=this.now;
    const start=Math.min(end-1000,Math.max(end-this.hours*3600000,rows[0].at));
    const ceiling=metric==='moisturePct'?100:rows.reduce((max,row)=>Math.max(max,row[metric]??0),1);
    const x=t=>42+Math.max(0,Math.min(1,(t-start)/(end-start)))*489;
    const y=v=>134-v/ceiling*121;
    for (const v of [0,ceiling/2,ceiling]) {
      svgNode(plot,'path',{d:'M42 '+y(v)+' H531',stroke:'#dce4df','stroke-width':1});
      svgNode(plot,'text',{x:35,y:y(v)+4,'text-anchor':'end',fill:'#50665c','font-size':12},num.format(v));
    }
    let path='',prev=null;
    for (const row of rows) {
      const v=row[metric];
      if (!Number.isFinite(v)) {prev=null;continue;}
      const gap=!prev || row.at-prev.at>90000;
      if (gap) {
        path+='M'+x(row.at)+' '+y(v);
        svgNode(plot,'circle',{cx:x(row.at),cy:y(v),r:2.1,fill:'#23735a'});
      } else path+='H'+x(row.at)+'V'+y(v);
      prev=row;
    }
    if (path) svgNode(plot,'path',{d:path,stroke:'#23735a','stroke-width':2.8,fill:'none','stroke-linejoin':'round'});
    let i=this.chosenAt==null ? rows.length-1 : rows.findIndex(row=>row.at>=this.chosenAt);
    if (i<0) i=rows.length-1;
    const point=rows[i], val=point[metric], description=Number.isFinite(val)?num.format(val)+' '+units[metric]:'Нет показания';
    svgNode(plot,'path',{d:'M'+x(point.at)+' 10V134',stroke:'#9baea0','stroke-width':1,'stroke-dasharray':'3 4'});
    if (Number.isFinite(val)) svgNode(plot,'circle',{cx:x(point.at),cy:y(val),r:3.8,fill:'#133f32'});
    picker.max=String(rows.length-1);
    picker.value=String(i);
    picker.setAttribute('aria-valuetext',clock.format(point.at)+', '+description);
    this.find('reading').textContent=description+'  ·  '+clock.format(point.at);
    this.find('left').textContent=clock.format(start);
    this.find('right').textContent=clock.format(end);
  }
}
customElements.define('kaplya-trends',StationTrends);
