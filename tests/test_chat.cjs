const {JSDOM}=require('jsdom'),fs=require('fs'),assert=require('assert');
(async()=>{
 for(const reduced of [false,true]){
 const dom=new JSDOM(fs.readFileSync('web/index.html','utf8'),{url:'http://127.0.0.1:18765',runScripts:'outside-only',pretendToBeVisual:true}),w=dom.window;
 w.HTMLElement.prototype.scrollIntoView=function(){};w.HTMLElement.prototype.scrollTo=function(o){this.scrollTop=o.top};w.HTMLDialogElement.prototype.showModal=function(){this.open=true};w.HTMLDialogElement.prototype.close=function(){this.open=false};w.TextDecoder=TextDecoder;w.matchMedia=()=>({matches:reduced});
 const animated=[];w.HTMLElement.prototype.animate=function(){animated.push(this);return {finished:Promise.resolve(),cancel(){}}};
 const requests=[];let stored={annotations:[],ai:[],font:20,position:null},streamNumber=0,activeStream;
 const book={id:'chat-test',title:'测试书籍',chapters:[{title:'正文',html:'<p id="p1">运气与机会并不完全相同。</p>'}]};
 w.fetch=async(path,opt)=>{
  if(path==='/api/books')return {ok:true,json:async()=>[{id:book.id,title:book.title}]};
  if(path==='/api/book/'+book.id)return {ok:true,json:async()=>({...book,state:structuredClone(stored)})};
  if(path==='/api/state/patch'){
   const p=JSON.parse(opt.body);Object.assign(stored,p.fields);stored.chats??=[];
   for(const c of p.chats){let target=stored.chats.find(x=>x.id===c.id);if(!target){target={messages:[]};stored.chats.splice(c.index,0,target)}Object.assign(target,c.data)}
   for(const m of p.messages){const chat=stored.chats.find(x=>x.id===m.chatId);const i=chat.messages.findIndex(x=>x.id===m.id);if(i<0)chat.messages.splice(m.index,0,m.data);else chat.messages[i]=m.data}
   return {ok:true,json:async()=>({saved:true})};
  }
  if(path==='/api/state'){stored=JSON.parse(opt.body).state;return {ok:true,json:async()=>({saved:true})}}
  if(path==='/api/cancel'){activeStream.enqueue(new TextEncoder().encode(JSON.stringify({type:'cancelled'})+'\n'));activeStream.close();return {ok:true,json:async()=>({cancelled:true})}}
  if(path==='/api/explain'){
   requests.push(JSON.parse(opt.body));streamNumber++;if(streamNumber===4)return {ok:false,json:async()=>({error:'Synthetic failure'})};
   return new Response(new ReadableStream({start(c){activeStream=c;c.enqueue(new TextEncoder().encode(JSON.stringify({type:'delta',text:'这是第'+streamNumber+'次回答。'})+'\n'));if(streamNumber<3){c.enqueue(new TextEncoder().encode(JSON.stringify({type:'done'})+'\n'));c.close()}}}));
  }throw Error('Unexpected '+path)
 };
 w.eval(fs.readFileSync('web/motion.js','utf8'));
 w.eval(fs.readFileSync('web/reading.js','utf8'));
 for(const file of ['state-sync','search'])w.eval(fs.readFileSync('web/'+file+'.js','utf8'));
 await w.eval('(async()=>{'+fs.readFileSync('web/app.js','utf8')+'})()');const wait=ms=>new Promise(r=>setTimeout(r,ms));
 w.document.querySelector('.book-card').click();await wait(40);assert(!w.document.querySelector('#chat-welcome').hidden);
 w.document.querySelector('#question').value='什么是运气？';w.document.querySelector('#explain').click();await wait(180);
 assert.equal(w.document.querySelectorAll('.chat-message').length,2);assert(w.document.querySelector('#answer').textContent.includes('第1次'));assert.equal(stored.chats[0].messages.length,2);
 const firstNodes=[...w.document.querySelectorAll('.chat-message,.chat-message *')];animated.length=0;
 w.document.querySelector('#question').value='请举个例子';w.document.querySelector('#explain').click();await wait(180);
 assert(firstNodes.every(n=>n.isConnected),'sending replaced historical nodes');assert.equal(w.document.querySelectorAll('#answer').length,1);
 assert(!animated.includes(w.document.querySelector('#chat-messages')),'entire chat animated again');assert.equal(animated.filter(n=>n.matches('.chat-message')).length,reduced?0:2);
 assert.equal(requests[1].history.length,2);assert.equal(requests[1].history[0].text,'什么是运气？');assert.equal(w.document.querySelectorAll('.chat-message').length,4);
 w.document.querySelector('#new-chat').click();await wait(30);assert(!w.document.querySelector('#chat-welcome').hidden);assert.equal(w.document.querySelectorAll('.chat-message').length,0);
 w.document.querySelector('#chat-history').click();assert.equal(w.document.querySelectorAll('.chat-history-item').length,1);w.document.querySelector('.chat-history-item').click();await wait(40);assert.equal(w.document.querySelectorAll('.chat-message').length,4);
 w.document.querySelector('#question').value='继续说明';w.document.querySelector('#explain').click();await wait(80);assert(!w.document.querySelector('#stop').hidden);
 const scroller=w.document.querySelector('#chat-scroll');Object.defineProperty(scroller,'scrollHeight',{value:2000,configurable:true});Object.defineProperty(scroller,'clientHeight',{value:500,configurable:true});scroller.scrollTop=0;
 const liveNodes=[...w.document.querySelectorAll('.chat-message')];activeStream.enqueue(new TextEncoder().encode(JSON.stringify({type:'delta',text:'追加内容'})+'\n'));await wait(40);assert.equal(scroller.scrollTop,0);assert(!w.document.querySelector('#chat-bottom').hidden);assert(liveNodes.every(n=>n.isConnected));
 w.document.querySelector('#explain').click();assert.equal(requests.length,3,'rapid send started duplicate request');w.document.querySelector('#stop').click();await wait(220);assert.equal(stored.chats.find(c=>c.id===stored.activeChat).messages.at(-1).status,'interrupted');assert(w.document.querySelector('#stop').hidden);assert.equal(scroller.scrollTop,0,'stop forced scroll to bottom');
 w.document.querySelector('#home').click();await wait(60);w.document.querySelector('.book-card').click();await wait(60);assert.equal(w.document.querySelectorAll('.chat-message').length,6);
 assert(!w.document.querySelector('#companion').inert);w.document.querySelector('#close-ai').click();assert(w.document.querySelector('#companion').inert);w.document.querySelector('#ai-toggle').click();assert(!w.document.querySelector('#companion').inert);
 w.document.querySelector('#home').click();await wait(60);
 const savedChat=stored.chats.find(c=>c.id===stored.activeChat);for(let i=0;i<200;i++)savedChat.messages.push({id:'history-'+i,role:i%2?'assistant':'user',text:'Synthetic history '+i,status:'completed'});
 w.document.querySelector('.book-card').click();await wait(80);
 const list=w.document.querySelector('#chat-messages'),oldNodes=[...list.children],oldDescendants=[...list.querySelectorAll('*')],changes=[];
 const observer=new w.MutationObserver(records=>changes.push(...records));observer.observe(list,{childList:true});
 w.document.querySelector('#question').value='失败请求测试';w.document.querySelector('#explain').click();await wait(150);observer.disconnect();
 assert.equal(list.children.length,208);assert(oldNodes.every((n,i)=>list.children[i]===n));assert(oldDescendants.every(n=>n.isConnected));
 assert.equal(changes.reduce((n,r)=>n+r.addedNodes.length,0),2);assert.equal(changes.reduce((n,r)=>n+r.removedNodes.length,0),0);
 assert.equal(list.lastElementChild.querySelector('.message-status').textContent,'未完成，可重新发送问题');assert.equal(stored.chats.find(c=>c.id===stored.activeChat).messages.at(-1).status,'failed');
 console.log(`PASS: ${reduced?'reduced':'normal'} motion; 206 historical messages preserved, only 2 appended; new-turn motion, streaming scroll, rapid send and error handling`);
 console.log('PASS: free question, mock delta rendering, follow-up history payload, new chat, history restoration, stop/partial persistence, reopen, accessible sidebar toggle');dom.window.close();
 }
})().catch(e=>{console.error(e);process.exit(1)});
