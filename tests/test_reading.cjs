const {JSDOM}=require('jsdom'),assert=require('assert'),fs=require('fs');
const dom=new JSDOM('',{runScripts:'outside-only'}),w=dom.window;w.eval(fs.readFileSync('web/reading.js','utf8'));
let n=0,date=new Date(2026,11,8,23,59,58).getTime(),enabled=true;const days={};
const clock=w.ReaderReading.createClock({now:()=>n,wall:()=>date,eligible:()=>enabled,credit:(d,ms)=>days[d]=(days[d]||0)+ms});
function advance(ms){n+=ms;date+=ms;clock.tick()}
const sum=()=>Object.values(days).reduce((a,b)=>a+b,0);
clock.start();advance(4000);assert.equal(days['2026-12-08'],2000);assert.equal(days['2026-12-09'],2000);
enabled=false;advance(5000);assert.equal(sum(),4000);enabled=true;clock.touch(60000);
for(let i=0;i<65;i++)advance(1000);assert.equal(sum(),64000);assert.equal(clock.status(),'idle');
clock.touch();advance(1000);assert.equal(sum(),65000);advance(300000);assert.equal(sum(),65000,'sleep was counted');
clock.touch();date+=3600000;advance(1000);assert.equal(sum(),65000,'clock jump was counted');
clock.touch();advance(1000);clock.stop();advance(5000);assert.equal(sum(),66000);assert.equal(clock.status(),'inactive');
clock.start();advance(1000);assert.equal(sum(),67000);dom.window.close();
console.log('PASS: midnight split, background pause, idle limit/resume, sleep and clock jump exclusion, stop/restart');

(async()=>{
 const d=new JSDOM(fs.readFileSync('web/index.html','utf8'),{url:'http://localhost',runScripts:'outside-only',pretendToBeVisual:true}),v=d.window,$=s=>v.document.querySelector(s);let time=0,focused=true,saved=0,state={annotations:[]},book={id:'test'};
 v.performance.now=()=>time;v.Date.now=()=>1700000000000+time;v.document.hasFocus=()=>focused;
 v.HTMLDialogElement.prototype.showModal=function(){this.open=true};v.HTMLDialogElement.prototype.close=function(){this.open=false};
 v.eval(fs.readFileSync('web/motion.js','utf8'));v.ReaderMotion.dialogs();v.eval(fs.readFileSync('web/reading.js','utf8'));$('#workspace').hidden=false;
 const tracker=v.ReaderReading.attach({getBook:()=>book,getState:()=>state,persist:()=>{saved++;return Promise.resolve()}});
 tracker.start();time+=1000;tracker.capture();assert.equal(Object.values(state.reading.days)[0],1000);
 focused=false;time+=1000;tracker.flush();assert(saved>0);assert.equal(Object.values(state.reading.days)[0],1000);
 focused=true;time+=1000;$('#reading-stats').showModal();tracker.capture();assert.equal(Object.values(state.reading.days)[0],1000);$('#reading-stats').close();
 tracker.stop();book=null;time+=1000;tracker.capture();assert.equal(Object.values(state.reading.days)[0],1000);
 v.fetch=async()=>({ok:true,json:async()=>({todayMs:1000,weekMs:1000,totalMs:1000,streak:1,readingDays:1,recent:[{date:'2026-12-08',ms:1000}],books:[{title:'<script>合成书</script>',totalMs:1000}]})});await $('#reading-toggle').onclick();assert($('#reading-stats').open);assert($('#reading-stats-body').textContent.includes('不足 1 分钟'));assert(!$('#reading-stats-body script'));d.window.close();
 console.log('PASS: book state accrual, persisted checkpoints, window focus, open dialogs and library exclusion');
})().catch(e=>{console.error(e);process.exitCode=1});
