(()=>{
 const dayKey=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
 function createClock({now=()=>performance.now(),wall=()=>Date.now(),eligible,credit}){
  let last=now(),lastWall=wall(),active=false,activity=last,grace=120000;
  function tick(){
   const n=now(),w=wall(),elapsed=n-last;
   if(active&&eligible()&&elapsed>0&&elapsed<=10000&&Math.abs(w-lastWall-elapsed)<2000){
    const counted=Math.max(0,Math.min(n,activity+grace)-last);
    let from=lastWall,to=lastWall+counted;
    while(from<to){const d=new Date(from),end=new Date(d.getFullYear(),d.getMonth(),d.getDate()+1).getTime(),until=Math.min(to,end);credit(dayKey(d),until-from);from=until}
   }
   last=n;lastWall=w;
  }
  return {tick,start(){tick();active=true;activity=now()},stop(){tick();active=false},setBudget(budget){grace=Math.max(60000,Math.min(180000,budget))},touch(budget=120000){tick();activity=now();grace=Math.max(60000,Math.min(180000,budget))},status(){return !active?'inactive':!eligible()?'paused':now()-activity>=grace?'idle':'reading'}};
 }
 function createBudget(reader,onBudget=()=>{}){
  const weights=new Map(),visible=new Set();let value=120000,timer=null,frame=null,last=-Infinity;
  const observer=window.IntersectionObserver?new IntersectionObserver(entries=>{for(const e of entries){if(!weights.has(e.target))continue;if(e.isIntersecting)visible.add(e.target);else visible.delete(e.target)}schedule()},{root:reader,threshold:[0,.25,.5,.75,1]}):null;
  function sample(){frame=null;last=performance.now();const view=reader.getBoundingClientRect();let units=0;
   for(const el of observer?visible:weights.keys()){const r=el.getBoundingClientRect(),height=Math.max(0,Math.min(r.bottom,view.bottom)-Math.max(r.top,view.top,54));if(height&&r.height)units+=weights.get(el)*Math.min(1,height/r.height)}
   value=Math.max(60000,Math.min(180000,units*1.5+30000));onBudget(value);
  }
  function schedule(){if(timer!==null||frame!==null)return;timer=setTimeout(()=>{timer=null;frame=requestAnimationFrame(sample)},Math.max(0,250-(performance.now()-last)))}
  function refresh(){observer?.disconnect();weights.clear();visible.clear();for(const el of reader.querySelectorAll('p,li,h1,h2,h3,.english-text')){
   if(el.parentElement.closest('p,li,.english-text'))continue;const text=el.textContent;weights.set(el,((text.match(/[\u3400-\u9fff]/g)||[]).length/300+(text.match(/[a-zA-Z]+/g)||[]).length/200)*60000);observer?.observe(el)
  }schedule()}
  reader.addEventListener('toggle',schedule,true);window.addEventListener('resize',schedule);
  return {get:()=>value,schedule,refresh};
 }
 function attach({getBook,getState,persist}){
  const $=s=>document.querySelector(s),reader=$('#reader');let inText=true,dirty=false;
  const eligible=()=>!!getBook()&&!$('#workspace').hidden&&document.visibilityState==='visible'&&document.hasFocus()&&inText&&!document.querySelector('dialog[open]')&&$('#theme-menu').hidden;
  const clock=createClock({eligible,credit(day,ms){const state=getState();state.reading??={days:{}};state.reading.days??={};const old=Number(state.reading.days[day]);state.reading.days[day]=Math.min(86400000,(Number.isFinite(old)&&old>0?old:0)+ms);dirty=true}});
  const sampler=createBudget(reader,budget=>clock.setBudget(budget));
  function budget(){sampler.schedule();return sampler.get()}
  function flush(){clock.tick();if(dirty&&getBook()){dirty=false;Promise.resolve(persist('reading')).catch(()=>{dirty=true})}}
  function touch(){inText=true;clock.touch(budget())}
  for(const event of ['wheel','touchstart','pointerdown','keydown'])reader.addEventListener(event,e=>{if(e.isTrusted)touch()},{passive:true});
  reader.addEventListener('scroll',()=>{if(inText)clock.touch(budget())},{passive:true});
  document.addEventListener('pointerdown',e=>{if(!e.isTrusted)return;clock.tick();if(e.target.closest('#reader,#selection-tools,#toc'))touch();else{inText=false;flush()}});
  document.addEventListener('focusin',e=>{if(e.target.closest('#companion,dialog,header,#search')){clock.tick();inText=false;flush()}});
  window.addEventListener('blur',flush);document.addEventListener('visibilitychange',()=>{flush();if(document.visibilityState==='visible')clock.touch(budget())});window.addEventListener('focus',()=>clock.touch(budget()));
  document.addEventListener('keydown',e=>{if(e.isTrusted&&e.target.closest('#companion')){clock.tick();inText=false}});
  let previousStatus;
  setInterval(()=>{clock.tick();const status=clock.status();if(status===previousStatus)return;previousStatus=status;$('#reading-toggle').title=status==='reading'?'阅读统计 · 正在计时':status==='idle'?'阅读统计 · 静读超时，滚动正文后继续':'阅读统计';},1000);
  setInterval(flush,15000);
  function duration(ms){if(ms<=0)return '0 分钟';if(ms<60000)return '不足 1 分钟';const m=Math.floor(ms/60000);return m<60?m+' 分钟':Math.floor(m/60)+' 小时'+(m%60?' '+m%60+' 分钟':'')}
  function el(tag,text){const node=document.createElement(tag);node.textContent=text;return node}
  $('#reading-toggle').onclick=async()=>{
   clock.tick();inText=false;const dialog=$('#reading-stats'),body=$('#reading-stats-body');body.replaceChildren(el('p','正在读取阅读记录…'));dialog.showModal();
   try{
    if(getBook())await persist();dirty=false;
    const response=await fetch('/api/reading-summary');if(!response.ok)throw Error('无法读取统计');const data=await response.json();
    const summary=el('div','');summary.className='reading-totals';for(const [label,value] of [['今日',duration(data.todayMs)],['本周',duration(data.weekMs)],['累计',duration(data.totalMs)]]){const item=el('div','');item.append(el('small',label),el('strong',value));summary.append(item)}
    const week=el('div','');week.className='reading-week';week.setAttribute('aria-label','近七天阅读时长');const max=Math.max(60000,...data.recent.map(d=>d.ms));
    for(const day of data.recent){const column=el('div',''),bar=el('i',''),date=new Date(day.date+'T12:00:00');column.title=day.date+' · '+duration(day.ms);column.setAttribute('aria-label',column.title);bar.style.height=(day.ms?Math.max(3,day.ms/max*80):2)+'px';bar.classList.toggle('empty',!day.ms);column.append(el('small',day.ms?Math.floor(day.ms/60000)+'分':'—'),bar,el('span',(date.getMonth()+1)+'/'+date.getDate()));week.append(column)}
    const books=el('div','');books.className='reading-books';for(const book of data.books){const row=el('div','');row.append(el('span',book.title),el('strong',duration(book.totalMs)));books.append(row)}
    if(!data.books.length)books.append(el('p','从现在开始，记录每一次阅读。'));
    window.ReaderMotion.change(body,()=>body.replaceChildren(summary,el('p',`已阅读 ${data.readingDays} 天 · 连续 ${data.streak} 天`),week,el('h3','每本书'),books,el('p','仅估算前台阅读时间。切到其他窗口、书库、设置或答疑输入时暂停；静读等待约 1–3 分钟，按当前屏幕文字量调整，滚动或操作正文后继续。统计从本次更新开始。')));
   }catch(e){body.replaceChildren(el('p',e.message))}
  };
  $('#reading-stats-close').onclick=()=>$('#reading-stats').close();
  return {refresh:sampler.refresh,invalidate:sampler.schedule,start(){const state=getState();if(!state.reading||typeof state.reading!=='object'||Array.isArray(state.reading))state.reading={days:{}};if(!state.reading.days||typeof state.reading.days!=='object'||Array.isArray(state.reading.days))state.reading.days={};inText=true;clock.start();clock.touch(budget())},stop(){clock.stop();flush()},capture(){clock.tick()},flush};
 }
 window.ReaderReading={createClock,createBudget,attach,dayKey};
})();
