const {JSDOM}=require('jsdom'),fs=require('fs'),assert=require('assert');
(async()=>{
 const d=new JSDOM(fs.readFileSync('web/index.html','utf8'),{url:'http://127.0.0.1:18765',runScripts:'outside-only',pretendToBeVisual:true}),w=d.window;
 w.HTMLElement.prototype.scrollIntoView=function(){};w.HTMLDialogElement.prototype.showModal=function(){this.open=true};w.HTMLDialogElement.prototype.close=function(){this.open=false};
 const calls=[],book={id:'test',title:'测试',chapters:[{title:'第一章',html:'<p id="zh">机会</p><details class="original" data-source-file="test" data-source-id="en"><summary>原文</summary><div class="english-text">opportunity</div></details><p id="miss">xyznotaword</p>'}],state:{annotations:[],ai:[],font:20,position:null}};
 w.fetch=async(path)=>{calls.push(path);if(path==='/api/state/patch')return {ok:true,json:async()=>({saved:true})};if(path==='/api/books')return {ok:true,json:async()=>[{id:'test',title:'测试'}]};if(path==='/api/book/test')return {ok:true,json:async()=>structuredClone(book)};if(path.startsWith('/api/dictionary')){const query=new URL(path,'http://localhost').searchParams.get('q');await new Promise(r=>setTimeout(r,query==='opportunity'?180:10));return {ok:true,json:async()=>({query,direction:query==='机会'?'zh-en':'en-zh',source:query==='机会'?'CC-CEDICT':'ECDICT',equivalents:query==='机会'?['opportunity','chance']:[],entries:query==='xyznotaword'?[]:[{word:query,translation:query==='机会'?'opportunity; chance':'机会',match:'exact'}]})}}throw Error('Unexpected call '+path)};
 w.eval(fs.readFileSync('web/motion.js','utf8'));
 w.eval(fs.readFileSync('web/reading.js','utf8'));
 for(const file of ['state-sync','search'])w.eval(fs.readFileSync('web/'+file+'.js','utf8'));
 await w.eval('(async()=>{'+fs.readFileSync('web/app.js','utf8')+'})()');
 const wait=ms=>new Promise(r=>setTimeout(r,ms));w.document.querySelector('.book-card').click();await wait(20);
 assert(w.document.querySelector('details').open);
 function select(selector){const p=w.document.querySelector(selector),r=w.document.createRange();r.selectNodeContents(p);w.getSelection().removeAllRanges();w.getSelection().addRange(r);w.document.querySelector('#content').dispatchEvent(new w.MouseEvent('mouseup',{bubbles:true}))}
 select('.english-text');await wait(120);select('#zh');await wait(350);assert(w.document.querySelector('#dictionary-panel').textContent.includes('opportunity'));assert(!w.document.querySelector('#dictionary-panel').textContent.includes('CC-CEDICT'));assert(!w.document.querySelector('#dictionary-panel').textContent.includes('本地词典'));assert(!w.document.querySelector('#dictionary-panel').textContent.includes('常见释义'));assert(w.document.querySelector('.dictionary-heading strong').textContent==='机会','stale English result replaced Chinese');
 select('.english-text');await wait(120);assert(w.document.querySelector('#dictionary-panel').textContent.includes('机会'));
 select('#miss');await wait(200);assert(w.document.querySelector('#dictionary-panel').textContent.includes('未找到'));
 w.document.querySelector('#dictionary-close').click();assert(w.document.querySelector('#selection-tools').hidden);
 assert(!calls.some(p=>p.includes('explain')),'dictionary triggered AI');assert(!calls.some(p=>p.startsWith('http')),'dictionary used remote host');
 console.log('PASS: default bilingual display, EN/ZH selection card, stale-response protection, cache, missing word, close, no AI/network translation');d.window.close();
})().catch(e=>{console.error(e);process.exit(1)});
