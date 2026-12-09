const {JSDOM}=require('jsdom'),assert=require('assert'),fs=require('fs');
const until=async fn=>{for(let i=0;i<200;i++){if(fn())return;await new Promise(r=>setTimeout(r,10))}assert.fail('timed out waiting for search')};
const wait=ms=>new Promise(r=>setTimeout(r,ms)),plain=x=>JSON.parse(JSON.stringify(x));
(async()=>{
 const dom=new JSDOM('<input><div id="results"></div><nav></nav><article></article>',{url:'http://localhost',runScripts:'outside-only',pretendToBeVisual:true}),w=dom.window,d=w.document;
 for(const file of ['state-sync','search','reading'])w.eval(fs.readFileSync('web/'+file+'.js','utf8'));
 const requests=[],replies=[];const state={annotations:[],position:{scroll:0},chats:[{id:'c',title:'Synthetic',messages:Array.from({length:200},(_,i)=>({id:'m'+i,role:i%2?'assistant':'user',text:'x'.repeat(2000)}))}]};
 const sync=w.ReaderStateSync.create({send:body=>{requests.push(plain(body));return new Promise((resolve,reject)=>replies.push({resolve,reject}))}});sync.bind('b',state);
 await sync.save();assert.equal(requests.length,0,'unchanged data must not write');
 state.position.scroll=1;const first=sync.save('position');await wait(0);
 const pending=[];for(let i=2;i<=100;i++){state.position.scroll=i;pending.push(sync.save('position'))}
 replies[0].resolve();await wait(0);assert.equal(requests.length,2);assert.equal(requests[1].fields.position.scroll,100);assert.equal(requests[1].messages.length,0);replies[1].resolve();await Promise.all([first,...pending]);
 // Reverting to the acknowledged value while a different value is in flight must still save.
 state.position.scroll=101;const a=sync.save('position');await wait(0);state.position.scroll=100;const b=sync.save('position');replies[2].resolve();await wait(0);assert.equal(requests[3].fields.position.scroll,100);replies[3].resolve();await Promise.all([a,b]);
 state.position.scroll=102;const failed=sync.save('position').then(()=>assert.fail('expected failure'),()=>{});await wait(0);replies[4].reject(Error('offline'));await failed;
 assert.throws(()=>sync.bind('other',{}),/尚未保存/);state.position.scroll=103;const retry=sync.save('position');await wait(0);assert.equal(requests[5].fields.position.scroll,103);replies[5].resolve();await retry;
 state.chats[0].messages[199].text+=' new';const checkpoint=sync.save({chatId:'c',messages:['m199']});await wait(0);const messagePacket=requests[6];assert.equal(messagePacket.messages.length,1);assert.equal(messagePacket.messages[0].id,'m199');assert.equal(messagePacket.chats.length,0);replies[6].resolve();await checkpoint;
 const oldBytes=Buffer.byteLength(JSON.stringify({id:'b',state})),newBytes=Buffer.byteLength(JSON.stringify(messagePacket));assert(newBytes<oldBytes/100);
 sync.bind('other',{annotations:[],position:null});await sync.save();assert.equal(requests.length,7);
 console.log(`PASS: coalesced 100 position changes into 2 requests; retries, reverts, book barrier; 200-message checkpoint ${oldBytes} -> ${newBytes} bytes`);
 let parses=0;const chapters=Array.from({length:12},(_,i)=>({title:'Chapter '+i,html:`<p id="p${i}">Luck opportunity ${i}</p><details class="original" data-source-file="ch${i}" data-source-id="en"><div class="english-text">Serendipity</div></details>`}));
 const index=w.ReaderSearch.createIndex(chapters,{parse:html=>{parses++;return new w.DOMParser().parseFromString(html,'text/html')},yieldTask:()=>Promise.resolve()});
 for(const q of ['luck','opportunity','serendipity','absent']){const rows=await index.search(q);assert.equal(rows.length,q==='absent'?0:12);if(q==='serendipity')assert.equal(rows[0].anchor,'en:ch0:en')}
 assert.equal(parses,12);let cancelled=false;const cancelIndex=w.ReaderSearch.createIndex(chapters,{yieldTask:async()=>{cancelled=true}});assert.equal(await cancelIndex.search('luck',()=>cancelled),null);
 const many=w.ReaderSearch.createIndex([{html:'<p>match</p>'.repeat(100)}]);assert.equal((await many.search('match')).length,60);
 const input=d.querySelector('input'),results=d.querySelector('#results');const search=w.ReaderSearch.attach({input,results,toc:d.querySelector('nav'),navigate:()=>{},motion:{reveal:()=>{}}});search.setBook({chapters});
 input.dispatchEvent(new w.Event('compositionstart'));input.value='luck';input.dispatchEvent(new w.Event('input'));await wait(170);assert.equal(results.children.length,0);input.dispatchEvent(new w.Event('compositionend'));await until(()=>results.children.length===12);assert.equal(results.children.length,12);
 input.value='luck';input.dispatchEvent(new w.Event('input'));input.value='absent';input.dispatchEvent(new w.Event('input'));await until(()=>results.textContent.includes('没有找到'));assert(results.textContent.includes('没有找到'));search.setBook(null);assert.equal(results.children.length,0);
 console.log('PASS: 4 searches of 12 chapters parse 12 documents (previously 48); cancellation, IME, English anchors, result limit, book cache reset');
 const reader=d.querySelector('article');reader.innerHTML='<p>阅读 test</p>'.repeat(1000);let observed=[],observerCallback,rects=0,textReads=0,samples=0;
 w.IntersectionObserver=class{constructor(cb){observerCallback=cb}observe(el){observed.push(el)}disconnect(){observed=[]}};
 reader.getBoundingClientRect=()=>({top:0,bottom:600});for(const p of reader.children){Object.defineProperty(p,'textContent',{get(){textReads++;return '阅读 test'}});p.getBoundingClientRect=()=>{rects++;return {top:100,bottom:200,height:100}}}
 const budget=w.ReaderReading.createBudget(reader,()=>samples++);budget.refresh();assert.equal(textReads,1000);observerCallback(observed.slice(0,5).map(target=>({target,isIntersecting:true})));
 for(let i=0;i<100;i++)budget.schedule();await wait(70);assert.equal(samples,1);assert.equal(rects,5);assert.equal(textReads,1000,'scroll must not rescan text');
 console.log('PASS: 100 scroll notifications / 1,000 paragraphs coalesce to 1 sample of 5 visible rectangles, no repeated text scans');dom.window.close();
})().catch(e=>{console.error(e);process.exit(1)});
