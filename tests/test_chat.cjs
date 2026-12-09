const {JSDOM}=require('jsdom'),fs=require('fs'),assert=require('assert');
(async()=>{
 const dom=new JSDOM(fs.readFileSync('web/index.html','utf8'),{url:'http://127.0.0.1:18765',runScripts:'outside-only',pretendToBeVisual:true}),w=dom.window;
 w.HTMLElement.prototype.scrollIntoView=function(){};w.HTMLElement.prototype.scrollTo=function(o){this.scrollTop=o.top};w.HTMLDialogElement.prototype.showModal=function(){this.open=true};w.HTMLDialogElement.prototype.close=function(){this.open=false};w.TextDecoder=TextDecoder;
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
   requests.push(JSON.parse(opt.body));streamNumber++;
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
 w.document.querySelector('#question').value='请举个例子';w.document.querySelector('#explain').click();await wait(180);
 assert.equal(requests[1].history.length,2);assert.equal(requests[1].history[0].text,'什么是运气？');assert.equal(w.document.querySelectorAll('.chat-message').length,4);
 w.document.querySelector('#new-chat').click();await wait(30);assert(!w.document.querySelector('#chat-welcome').hidden);assert.equal(w.document.querySelectorAll('.chat-message').length,0);
 w.document.querySelector('#chat-history').click();assert.equal(w.document.querySelectorAll('.chat-history-item').length,1);w.document.querySelector('.chat-history-item').click();await wait(40);assert.equal(w.document.querySelectorAll('.chat-message').length,4);
 w.document.querySelector('#question').value='继续说明';w.document.querySelector('#explain').click();await wait(80);assert(!w.document.querySelector('#stop').hidden);w.document.querySelector('#stop').click();await wait(220);assert.equal(stored.chats.find(c=>c.id===stored.activeChat).messages.at(-1).status,'interrupted');assert(w.document.querySelector('#stop').hidden);
 w.document.querySelector('#home').click();await wait(60);w.document.querySelector('.book-card').click();await wait(60);assert.equal(w.document.querySelectorAll('.chat-message').length,6);
 assert(!w.document.querySelector('#companion').inert);w.document.querySelector('#close-ai').click();assert(w.document.querySelector('#companion').inert);w.document.querySelector('#ai-toggle').click();assert(!w.document.querySelector('#companion').inert);
 console.log('PASS: free question, mock delta rendering, follow-up history payload, new chat, history restoration, stop/partial persistence, reopen, accessible sidebar toggle');dom.window.close();
})().catch(e=>{console.error(e);process.exit(1)});
