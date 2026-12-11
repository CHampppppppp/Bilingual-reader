const $=s=>document.querySelector(s), make=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e};

// Consistent inline icons: no font download or external icon dependency.
const iconPaths={
 clock:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18 M12 7v5l3 2',
 settings:'M4 7h16 M4 17h16 M8 4v6 M16 14v6',
 plus:'M12 5v14 M5 12h14',history:'M3 12a9 9 0 1 0 3-6 M3 3v6h6 M12 7v5l3 2',down:'m6 9 6 6 6-6',
 book:'M3 5c3-1 6-1 9 1 3-2 6-2 9-1v15c-3-1-6-1-9 1-3-2-6-2-9-1Z M12 6v15',
 smaller:'M3 18 8 5l5 13 M5 13h6 M16 12h6',
 larger:'M3 18 8 5l5 13 M5 13h6 M16 12h6 M19 9v6',
 notes:'M6 3h12a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z M8 8h8 M8 12h8 M8 16h5',
 sparkle:'m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5Z M20 2v4 M18 4h4',
 import:'M4 9V5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v4 M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3 M12 7v10 M8 13l4 4 4-4',
 download:'M12 3v12 M8 11l4 4 4-4 M4 16v5h16v-5',
 restore:'M12 16V4 M8 8l4-4 4 4 M4 16v5h16v-5',
 power:'M12 2v10 M6 5a9 9 0 1 0 12 0',
 left:'m14 5-7 7 7 7',right:'m10 5 7 7-7 7',close:'m6 6 12 12 M6 18 18 6',
 send:'m21 3-7 18-4-7-7-4Z M10 14 21 3',stop:'M6 6h12v12H6Z',
 bookmark:'M6 3h12v18l-6-4-6 4Z',
 highlight:'M3 15c1.5-3 3-3 4.5 0s3 3 4.5 0 3-3 4.5 0 3 3 4.5 0',
 edit:'m15 4 5 5 M4 20l5-1L21 7a2 2 0 0 0-5-5L4 14Z',
 check:'m5 12 4 4L19 6',
 trash:'M3 6h18 M9 6V3h6v3 M6 6l1 15h10l1-15 M10 10v7 M14 10v7',
 locate:'M12 3v3 M12 18v3 M3 12h3 M18 12h3 M18 12a6 6 0 1 1-12 0 6 6 0 0 1 12 0 M12 10v4 M10 12h4'
};
function iconButton(button,name,label){
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path');
 svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('fill','none');svg.setAttribute('stroke','currentColor');svg.setAttribute('stroke-width','1.65');svg.setAttribute('stroke-linecap','round');svg.setAttribute('stroke-linejoin','round');svg.setAttribute('aria-hidden','true');svg.setAttribute('focusable','false');path.setAttribute('d',iconPaths[name]);svg.append(path);
 button.replaceChildren(svg);button.classList.add('icon-button');button.title=label;button.setAttribute('aria-label',label);return button;
}
for(const [id,name,label] of [
 ['reading-toggle','clock','阅读统计'],['home','book','返回书库'],['font-down','smaller','缩小字号'],['font-up','larger','放大字号'],['notes-toggle','notes','划线与笔记'],['ai-toggle','sparkle','展开或收起 AI 答疑'],
 ['import','import','导入书籍'],['export','download','导出阅读记录'],['restore','restore','恢复阅读记录'],['quit','power','退出阅读器'],
 ['prev','left','上一章'],['next','right','下一章'],['close-ai','close','收起 AI 答疑'],['explain','send','发送书中疑问'],['stop','stop','停止生成'],['new-chat','plus','开始新对话'],['chat-history','history','查看对话历史'],['close-history','close','关闭历史'],['remove-quote','close','移除引用选段'],['chat-bottom','down','回到最新消息'],
 ['highlight','highlight','划线'],['write-note','edit','写笔记'],['ask-selection','sparkle','解释选段'],['close-notes','close','关闭笔记列表'],
 ['save-note','check','保存笔记'],['ask-note','sparkle','解释这条划线'],['delete-note','trash','删除划线和笔记'],['cancel-note','close','取消编辑']
])iconButton($('#'+id),name,label);
let book=null,chapter=0,state=null,selected=null,editing=null,run=null,lastAnswer='',saveTimer,toastTimer,loading=false;


iconButton($('#ai-settings-open'),'settings','AI 接入与模型设置');
const motion=window.ReaderMotion;
const reducedMotion=()=>motion.reduced();
const enterMotion=el=>motion.reveal(el);
motion.dialogs();
const reading=window.ReaderReading.attach({getBook:()=>book,getState:()=>state,persist});

let dictionaryTimer, dictionaryAbort, dictionaryVersion=0, dictionaryKey='';
const dictionaryCache=new Map(), dictionaryPanel=make('div');
dictionaryPanel.id='dictionary-panel';dictionaryPanel.setAttribute('aria-live','polite');
$('#selection-tools').prepend(dictionaryPanel);$('#selection-tools').setAttribute('role','region');$('#selection-tools').setAttribute('aria-label','本地词典与选段操作');
const dictionaryClose=iconButton(make('button'),'close','关闭选词卡片');dictionaryClose.id='dictionary-close';
dictionaryClose.onclick=()=>{hideDictionary();getSelection().removeAllRanges()};$('#selection-tools').append(dictionaryClose);
function hideDictionary(){dictionaryVersion++;clearTimeout(dictionaryTimer);dictionaryAbort?.abort();dictionaryKey='';$('#selection-tools').hidden=true}
function positionDictionary(range){
 const box=range.getBoundingClientRect?.()||{left:20,top:100,bottom:120};const card=$('#selection-tools'),width=Math.min(360,innerWidth-24);
 card.style.width=width+'px';card.style.transform='none';card.style.bottom='auto';card.style.left=Math.max(12,Math.min(box.left,innerWidth-width-12))+'px';
 const height=card.getBoundingClientRect().height||220;
 const below=box.bottom+10;card.style.top=Math.max(12,Math.min(below+height<innerHeight-12?below:box.top-height-10,innerHeight-height-12))+'px';
}
function dictionaryResult(data){return motion.change(dictionaryPanel,()=>{
 dictionaryPanel.replaceChildren();const header=make('div');header.className='dictionary-heading';header.append(make('strong',data.query),make('span',data.direction==='zh-en'?'中 → 英':'英 → 中'));dictionaryPanel.append(header);
 if(data.direction==='zh-en'){
  const terms=data.equivalents||[];
  if(terms.length){const list=make('div');list.className='dictionary-equivalents';for(const term of terms)list.append(make('span',term));dictionaryPanel.append(list)}
  else dictionaryPanel.append(make('p',data.entries.length?'暂无简短对应词':'未找到对应词'));
 }else{
  if(!data.entries.length)dictionaryPanel.append(make('p','未找到对应词'));
  for(const entry of data.entries){const section=make('section');section.className='dictionary-entry';const line=make('div');line.className='dictionary-word';if(entry.match==='inflection'){line.append(make('b',entry.word),make('small','词形还原'))}if(entry.phonetic)line.append(make('span',entry.phonetic));section.append(line,make('p',entry.translation));dictionaryPanel.append(section)}
 }
})}
function showDictionary(range){
 const query=selected.quote.trim();const rect=range.cloneRange();
 if(dictionaryKey===query&&!$('#selection-tools').hidden)return;
 dictionaryKey=query;clearTimeout(dictionaryTimer);dictionaryAbort?.abort();const version=++dictionaryVersion;
 $('#selection-tools').hidden=false;dictionaryPanel.replaceChildren(make('strong',query.length>60?query.slice(0,60)+'…':query));positionDictionary(rect);
 if(query.length>100){dictionaryPanel.append(make('p','本地查词支持100字以内的词语或短语。'));positionDictionary(rect);return}
 if(dictionaryCache.has(query)){dictionaryResult(dictionaryCache.get(query));positionDictionary(rect);return}
 dictionaryPanel.append(make('p','正在查词…'));
 dictionaryTimer=setTimeout(async()=>{const controller=new AbortController();dictionaryAbort=controller;
  try{const response=await fetch('/api/dictionary?q='+encodeURIComponent(query),{signal:controller.signal});const data=await response.json();if(!response.ok)throw Error(data.error||'查词失败');
   if(dictionaryCache.size>=512)dictionaryCache.delete(dictionaryCache.keys().next().value);dictionaryCache.set(query,data);
   if(version!==dictionaryVersion)return;dictionaryResult(data);positionDictionary(rect);
  }catch(e){if(e.name!=='AbortError'&&version===dictionaryVersion){dictionaryPanel.replaceChildren(make('strong',query),make('p','无法查询本地词典：'+e.message));dictionaryKey='';positionDictionary(rect)}}
 },70);
}
document.addEventListener('keydown',e=>{if(e.key==='Escape')hideDictionary()});
document.addEventListener('pointerdown',e=>{if(!e.target.closest('#selection-tools')&&!e.target.closest('#content'))hideDictionary()});
$('#reader').addEventListener('scroll',hideDictionary,{passive:true});window.addEventListener('resize',hideDictionary);

async function api(path,data){const r=await fetch(path,data===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json','X-Reader':'modu'},body:JSON.stringify(data)});const result=await r.json();if(!r.ok)throw Error(result.error||'请求失败');return result}
function toast(t){$('#toast').textContent=t;$('#toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').hidden=true,4500)}
function safe(fn){return async(...args)=>{try{await fn(...args)}catch(e){toast(e.message)}}}
const sync=window.ReaderStateSync.create({send:body=>api('/api/state/patch',body),status(value,error){$('#save-status').textContent=({saving:'保存中…',saved:'已保存到本机',error:'保存失败'})[value];if(error)toast(error.message)}});
const search=window.ReaderSearch.attach({input:$('#search'),results:$('#search-results'),toc:$('#toc'),navigate,motion});
const pendingFields=new Set();
function persist(scope='all'){if(!book)return Promise.resolve();const done=sync.save(scope);done.catch(()=>{});return done}
function scheduleSave(field='position'){pendingFields.add(field);clearTimeout(saveTimer);saveTimer=setTimeout(()=>{const fields=[...pendingFields];pendingFields.clear();persist(fields)},450)}
// An engraved open book, drawn in the current theme’s ink and paper colors.
function openBookDrawing(){
 const ns='http://www.w3.org/2000/svg';
 const svg=document.createElementNS(ns,'svg');
 svg.setAttribute('viewBox','0 0 400 300');
 svg.setAttribute('aria-hidden','true');
 svg.classList.add('shelf-drawing');
 for(let leaf=0;leaf<=28;leaf++){
  const rise=leaf*2.2,spread=leaf*1.35;
  for(const side of [-1,1]){
   const page=document.createElementNS(ns,'path');
   page.setAttribute('d',`M 198 218 Q 147 ${188-rise} ${46+spread} ${201-rise} L ${59+spread} ${100-rise} Q 158 ${85-rise} 211 117 Z`);
   if(side===1)page.setAttribute('transform','matrix(-1 -.16 0 1 396 31.68)');
   svg.append(page);
  }
 }
 return svg;
}
function renderShelf(entries){
 const shelf=$('#books');
 shelf.replaceChildren();
 $('#book-count').textContent=entries.length+' 本';
 if(!entries.length){
  const empty=make('div');
  empty.className='shelf-empty';
  empty.append(openBookDrawing(),make('h2','导入第一本书'),make('p','支持 EPUB、HTML 和 UTF-8 TXT'));
  const trigger=make('button','选择文件');
  trigger.onclick=()=>$('#import').click();empty.append(trigger);shelf.append(empty);
  return;
 }
 const lastId=localStorage.getItem('modu-last-book');
 const featured=entries.find(entry=>entry.id===lastId)||entries[0];
 const hero=make('button');
 hero.className='book-card shelf-feature';
 const info=make('span');info.className='shelf-info';
 const label=make('small',featured.id===lastId?'上次阅读':'最近导入');
 const title=make('strong',featured.title);
 const action=make('span',featured.id===lastId?'继续阅读　→':'开始阅读　→');
 action.className='shelf-action';info.append(label,title,action);
 const art=make('span');art.className='shelf-art';art.append(openBookDrawing());
 hero.append(info,art);hero.onclick=safe(()=>openBook(featured.id));shelf.append(hero);
 if(entries.length===1)return;
 const others=make('div');others.className='shelf-list';
 for(const entry of entries){
  if(entry.id===featured.id)continue;
  const row=make('button');row.className='book-card shelf-row';
  const spine=make('span');spine.className='shelf-spine';spine.setAttribute('aria-hidden','true');
  const arrow=make('span','→');arrow.setAttribute('aria-hidden','true');
  row.append(spine,make('strong',entry.title),arrow);row.onclick=safe(()=>openBook(entry.id));others.append(row);
 }
 shelf.append(make('h2','其他藏书'),others);
}
async function library(){
 reading.stop();await cancel();
 if(book){clearTimeout(saveTimer);await persist()}
 book=null;search.setBook(null);$('#workspace').hidden=true;$('#library').hidden=false;
 $('#selection-tools').hidden=true;$('#book-title').textContent='墨读';
 $('#book-count').textContent='';$('#books').replaceChildren(make('p','正在读取书库…'));
 renderShelf(await api('/api/books'));
}
async function openBook(id){if(book){reading.stop();await cancel();await persist()}book=await api('/api/book/'+id);state=book.state;sync.bind(book.id,state);state.ai??=[];initChats();search.setBook(book);chapter=state.position?.chapter??0;
 if(state.position?.id&&state.position.chapter===undefined){const index=book.chapters.findIndex(c=>c.html.includes('id="'+state.position.id+'"'));if(index>=0)chapter=index}
 chapter=Math.max(0,Math.min(chapter,book.chapters.length-1));$('#library').hidden=true;$('#workspace').hidden=false;$('#book-title').textContent=book.title;$('#chapter-count').textContent=book.chapters.length;document.documentElement.style.setProperty('--font',Math.max(16,Math.min(30,state.font||20))+'px');$('#toc').replaceChildren();book.chapters.forEach((ch,i)=>{const b=make('button',ch.title);b.onclick=()=>navigate(i);$('#toc').append(b)});render(state.position);selected=null;pendingQuote=null;renderQuote();renderChat();renderHistory();localStorage.setItem('modu-last-book',id);reading.start();await persist()}
function rootFor(key){if(key.startsWith('en:')){return [...$('#content').querySelectorAll('details.original')].find(d=>'en:'+d.dataset.sourceFile+':'+d.dataset.sourceId===key)?.querySelector('.english-text')}return document.getElementById(key)}
function nodes(root){const walk=document.createTreeWalker(root,NodeFilter.SHOW_TEXT,{acceptNode:n=>n.parentElement.closest('details.original')&&!root.classList.contains('english-text')?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_ACCEPT});const list=[];while(walk.nextNode())list.push(walk.currentNode);return list}
function text(root){return nodes(root).map(n=>n.data).join('')}
function draw(){for(const m of $('#content').querySelectorAll('mark'))m.replaceWith(...m.childNodes);$('#content').normalize();for(const a of state.annotations){const root=rootFor(a.root);if(!root||text(root).slice(a.start,a.end)!==a.quote)continue;let pos=0;for(const n of nodes(root)){const at=pos;pos+=n.length;const start=Math.max(0,a.start-at),end=Math.min(n.length,a.end-at);if(end<=start)continue;const r=document.createRange();r.setStart(n,start);r.setEnd(n,end);const mark=make('mark');mark.dataset.note=a.id;mark.className=a.note?'has-note':'';r.surroundContents(mark)}}}
function render(position){loading=true;$('#content').innerHTML=book.chapters[chapter].html;for(const original of $('#content').querySelectorAll('details.original')){original.open=true;const label=original.querySelector('summary');if(label)label.textContent='英文原文';}draw();[...$('#toc').children].forEach((b,i)=>b.classList.toggle('active',i===chapter));$('#prev').disabled=chapter===0;$('#next').disabled=chapter===book.chapters.length-1;$('#reader').scrollTop=position?.scroll||0;if(position?.id){const target=document.getElementById(position.id);if(target){target.scrollIntoView({block:'start'});$('#reader').scrollTop+=position.offset||0}}loading=false;reading.refresh();enterMotion($('#content'))}
function navigate(i,anchor){if(i<0||i>=book.chapters.length)return;chapter=i;state.position={chapter,scroll:0};render();if(anchor){const e=rootFor(anchor);e?.closest('details')?.setAttribute('open','');e?.scrollIntoView({block:'center'})}capturePosition();reading.start();persist('position');$('#selection-tools').hidden=true}
function capturePosition(){if(!book||loading)return;state.position={chapter,scroll:$('#reader').scrollTop}}
$('#reader').onscroll=()=>{capturePosition();scheduleSave()};
$('#content').onclick=e=>{const m=e.target.closest('mark');if(m&&getSelection().isCollapsed){edit(state.annotations.find(x=>x.id===m.dataset.note));return}const link=e.target.closest('a');if(link?.getAttribute('href')?.startsWith('#')){e.preventDefault();const id=decodeURIComponent(link.getAttribute('href').slice(1));const ci=book.chapters.findIndex(c=>c.html.includes('id="'+id+'"'));if(ci>=0)navigate(ci,id)}};
function capture(){if(!book||$('#editor').open)return;const s=getSelection();if(!s||s.isCollapsed||!s.toString().trim()){hideDictionary();return}const r=s.getRangeAt(0);const el=r.startContainer.nodeType===1?r.startContainer:r.startContainer.parentElement;const root=el.closest('.english-text')||el.closest('[data-translation-id]')||el.closest('p,h1,h2,h3,li,blockquote,td,pre');if(!root||!$('#content').contains(root)||!root.contains(r.endContainer)){hideDictionary();return}
 const before=r.cloneRange();before.selectNodeContents(root);before.setEnd(r.startContainer,r.startOffset);const start=before.toString().length,end=start+r.toString().length;const d=root.closest('details.original');const key=root.classList.contains('english-text')?'en:'+d.dataset.sourceFile+':'+d.dataset.sourceId:root.id;
 selected={root:key,start,end,quote:r.toString(),chapter};showDictionary(r)}
$('#content').addEventListener('mouseup',()=>setTimeout(capture,20));$('#content').addEventListener('keyup',capture);document.addEventListener('selectionchange',()=>{if(getSelection()?.toString().trim())setTimeout(capture,100)});
$('#selection-tools').onmousedown=e=>e.preventDefault();
function record(){if(!selected)throw Error('请先选择正文或点击划线');const existing=state.annotations.find(a=>a.root===selected.root&&a.start<selected.end&&a.end>selected.start);if(existing)return existing;return {...selected,id:crypto.randomUUID(),note:'',created:new Date().toISOString(),updated:new Date().toISOString()}}
function add(r){if(!state.annotations.some(a=>a.id===r.id))state.annotations.push(r);r.updated=new Date().toISOString();persist('annotations');draw();$('#selection-tools').hidden=true;getSelection().removeAllRanges()}
function edit(r){if(!r)return;editing=r;selected={...r};$('#edit-quote').textContent=r.quote;$('#note-text').value=r.note;$('#delete-note').hidden=!state.annotations.some(a=>a.id===r.id);$('#editor').showModal()}
$('#highlight').onclick=safe(()=>{add(record());toast('划线已保存')});$('#write-note').onclick=safe(()=>edit(record()));$('#save-note').onclick=()=>{editing.note=$('#note-text').value;add(editing);$('#editor').close()};$('#cancel-note').onclick=()=>$('#editor').close();$('#delete-note').onclick=()=>{state.annotations=state.annotations.filter(a=>a.id!==editing.id);persist('annotations');draw();$('#editor').close()};
function notes(){if(!book)return toast('请先打开一本书');$('#notes-list').replaceChildren();if(!state.annotations.length)$('#notes-list').append(make('p','选中正文即可划线或记录想法。'));for(const r of [...state.annotations].reverse()){const el=make('div');el.className='note-item';el.append(make('blockquote',r.quote),make('p',r.note));const go=iconButton(make('button'),'locate','回到原文位置'),editb=iconButton(make('button'),'edit','编辑笔记或询问这段内容');go.onclick=()=>{let ci=r.chapter;if(ci===undefined)ci=book.chapters.findIndex(c=>c.html.includes('id="'+r.root+'"'));if(ci>=0){$('#notes').close();navigate(ci,r.root)}else toast('无法定位此划线')};editb.onclick=()=>{$('#notes').close();edit(r)};el.append(go,editb);$('#notes-list').append(el)}$('#notes').showModal()}

let pendingQuote=null;
function initChats(){
 if(!Array.isArray(state.chats))state.chats=state.ai.map(h=>({id:h.id||crypto.randomUUID(),title:(h.question||h.selection?.quote||'已保存的解读').slice(0,40),created:h.created,messages:[{id:crypto.randomUUID(),role:'user',text:h.question||'解释这段文字',selection:h.selection,created:h.created},{id:crypto.randomUUID(),role:'assistant',text:h.text,status:'completed',created:h.created}]}));
 for(const chat of state.chats)for(const message of chat.messages)if(message.status==='streaming')message.status='interrupted';
 if(!state.chats.some(c=>c.id===state.activeChat))newChat(false);
}
function activeChat(){return state.chats.find(c=>c.id===state.activeChat)}
function newChat(save=true){if(run)return toast('请先停止当前回答');const chat={id:crypto.randomUUID(),title:'新对话',created:new Date().toISOString(),messages:[]};state.chats.push(chat);state.activeChat=chat.id;pendingQuote=null;if(save){renderChat();renderQuote();renderHistory();persist({chatId:chat.id});$('#question').focus()}}
function setAI(open){const update=()=>{document.body.classList.toggle('no-ai',!open);$('#companion').inert=!open;$('#ai-toggle').setAttribute('aria-expanded',String(open))};if(book)motion.reflow($('#content'),update);else update()}
function showAI(){setAI(true)}
function renderQuote(){motion.resize($('.chat-composer-wrap'),()=>{$('#quote-attachment').hidden=!pendingQuote;$('#selected').textContent=pendingQuote?.quote||''})}
function renderRich(el,text){
 // Format a small Markdown subset using DOM text only; model HTML never executes.
 el.replaceChildren();for(const line of text.split('\n')){const p=make('div');p.className='chat-line';let value=line;if(/^#{1,4} /.test(value)){p.classList.add('chat-heading');value=value.replace(/^#{1,4} /,'')}for(const part of value.split(/(\*\*[^*]+\*\*)/g)){p.append(part.startsWith('**')&&part.endsWith('**')?make('strong',part.slice(2,-2)):document.createTextNode(part))}if(!value)p.append(make('br'));el.append(p)}
}
function messageNode(message){
 const item=make('section');item.className='chat-message '+message.role;item.dataset.messageId=message.id;
 const label=make('div',message.role==='user'?'你':message.ai?(({'codex':'Codex','claude':'Claude','api':'API'}[message.ai.provider]||'AI')+' · '+message.ai.model):'墨读');label.className='message-label';item.append(label);
 if(message.selection?.quote){const q=make('blockquote',message.selection.quote);q.className='message-quote';item.append(q)}
 const body=make('div');body.className='message-body';renderRich(body,message.text);item.append(body);
 if(message.role==='assistant'&&message.status!=='completed'){const status=make('small',message.status==='streaming'?'正在思考…':message.status==='failed'?'未完成，可重新发送问题':'已停止');status.className='message-status';item.append(status)}
 return item;
}
function renderChat(){const chat=activeChat();$('#chat-messages').replaceChildren();for(const m of chat.messages)$('#chat-messages').append(messageNode(m));$('#chat-welcome').hidden=!!chat.messages.length;enterMotion(chat.messages.length?$('#chat-messages'):$('#chat-welcome'));$('#ai-status').textContent='';$('#chat-bottom').hidden=true;requestAnimationFrame(()=>{$('#chat-scroll').scrollTop=$('#chat-scroll').scrollHeight})}
function appendTurn(user,reply){
 // Preserve existing nodes, selections and rich text; animate only the new turn.
 const userEl=messageNode(user),replyEl=messageNode(reply);
 $('#answer')?.removeAttribute('id');$('#chat-messages').append(userEl,replyEl);
 $('#chat-welcome').hidden=true;$('#ai-status').textContent='';$('#chat-bottom').hidden=true;
 enterMotion(userEl);enterMotion(replyEl);toBottom();return replyEl;
}
function nearBottom(){const el=$('#chat-scroll');return el.scrollHeight-el.scrollTop-el.clientHeight<90}
function toBottom(smooth=false){const el=$('#chat-scroll');if(el.scrollTo)el.scrollTo({top:el.scrollHeight,behavior:smooth&&!reducedMotion()?'smooth':'instant'});else el.scrollTop=el.scrollHeight}
function contextFor(selection){if(selection){const root=rootFor(selection.root);if(root)return [root.previousElementSibling?.textContent,root.textContent,root.nextElementSibling?.textContent].filter(Boolean).join('\n').slice(0,22000);return selection.quote}return $('#content').textContent.slice(0,18000)}
function historyFor(chat){let count=0;const history=[];for(const m of [...chat.messages].reverse()){if(m.role==='assistant'&&m.status!=='completed')continue;const text=(m.selection?.quote?'引用：'+m.selection.quote+'\n':'')+m.text;if(count+text.length>22000||history.length>=12)break;history.unshift({role:m.role,text});count+=text.length}return history}
async function askSelection(){if(!selected)return toast('请先选择一段文字');pendingQuote={...selected};renderQuote();showAI();return ask()}
async function ask(){
 if(!book)return toast('请先打开一本书');if(run)return toast('回答正在生成');
 const question=$('#question').value.trim()||(pendingQuote?'请解释这段内容的意思和关键逻辑。':'');if(!question)return $('#question').focus();
 const chat=activeChat(),history=historyFor(chat),selection=pendingQuote?{...pendingQuote}:null;
 const previousSelection=[...chat.messages].reverse().find(m=>m.selection)?.selection;
 const source=selection||previousSelection;
 const user={id:crypto.randomUUID(),role:'user',text:question,selection,created:new Date().toISOString()};
 const reply={id:crypto.randomUUID(),role:'assistant',text:'',status:'streaming',ai:window.moduAI?.current(),created:new Date().toISOString()};
 if(!chat.messages.length)chat.title=(selection?.quote||question).slice(0,40);
 chat.messages.push(user,reply);chat.updated=new Date().toISOString();
 showAI();hideDictionary();pendingQuote=null;renderQuote();$('#question').value='';resizeComposer();
 const replyEl=appendTurn(user,reply),body=replyEl.querySelector('.message-body'),status=replyEl.querySelector('.message-status');renderHistory();
 body.id='answer';let textFrame=0;
 function paint(){textFrame=0;const follow=nearBottom();body.textContent=reply.text;if(reply.text)status.textContent='';if(follow)toBottom();else $('#chat-bottom').hidden=false}
 const requestId=crypto.randomUUID();run={requestId};$('#stop').hidden=false;$('#stop').disabled=false;$('#explain').hidden=true;$('#explain').disabled=true;$('#new-chat').disabled=true;
 await persist({chatId:chat.id,messages:[user.id,reply.id]}).catch(()=>{});const checkpoint=setInterval(()=>persist({chatId:chat.id,messages:[reply.id]}).catch(()=>{}),2500);
 try{
  const res=await fetch('/api/explain',{method:'POST',headers:{'Content-Type':'application/json','X-Reader':'modu'},body:JSON.stringify({bookId:book.id,requestId,quote:source?.quote||'',context:contextFor(source),question,history})});
  if(!res.ok)throw Error((await res.json()).error);const reader=res.body.getReader(),decoder=new TextDecoder();let buf='';
  while(true){const {value,done}=await reader.read();if(done)break;buf+=decoder.decode(value,{stream:true});let index;while((index=buf.indexOf('\n'))>=0){const line=buf.slice(0,index);buf=buf.slice(index+1);if(!line.trim())continue;const e=JSON.parse(line);
   if(e.type==='model'){reply.ai={provider:e.provider,model:e.model};replyEl.querySelector('.message-label').textContent=({'codex':'Codex','claude':'Claude','api':'API'}[e.provider]||'AI')+' · '+e.model;}
   else if(e.type==='delta'){reply.text+=e.text;if(!textFrame)textFrame=requestAnimationFrame(paint)}
   else if(e.type==='status'){$('#ai-status').textContent=e.text;status.textContent='正在思考…'}
   else if(e.type==='error')throw Error(e.text);
   else if(e.type==='cancelled')reply.status='interrupted';
   else if(e.type==='done')reply.status='completed';
  }}
  if(reply.status==='streaming')reply.status='interrupted';
 }catch(e){reply.status='failed';reply.error=e.message;$('#ai-status').textContent='未完成：'+e.message}
 finally{
  clearInterval(checkpoint);if(textFrame)cancelAnimationFrame(textFrame);const follow=nearBottom();renderRich(body,reply.text);
  status.textContent=reply.status==='completed'?'':reply.status==='failed'?'未完成，可重新发送问题':'已停止';
  if(reply.status!=='failed')$('#ai-status').textContent=reply.status==='completed'?'':'已停止';
  run=null;$('#stop').hidden=true;$('#stop').disabled=true;$('#explain').hidden=false;$('#explain').disabled=false;$('#new-chat').disabled=false;
  if(follow)toBottom();await persist({chatId:chat.id,messages:[reply.id]}).catch(()=>{});renderHistory();
 }
}
async function cancel(){if(run){await api('/api/cancel',{requestId:run.requestId});while(run)await new Promise(r=>setTimeout(r,100))}}
function renderHistory(){$('#history-list').replaceChildren();const chats=state.chats.filter(c=>c.messages.length);if(!chats.length)$('#history-list').append(make('p','还没有对话'));for(const chat of [...chats].reverse()){const b=make('button');b.className='chat-history-item';b.append(make('strong',chat.title),make('small',new Date(chat.updated||chat.created).toLocaleString()));b.onclick=()=>{if(run)return toast('请先停止当前回答');state.activeChat=chat.id;pendingQuote=null;renderQuote();renderChat();showAI();$('#history-dialog').close();persist('activeChat')};$('#history-list').append(b)}}
function resizeComposer(){motion.resize($('.chat-composer'),()=>{const q=$('#question');q.style.height='auto';q.style.height=Math.min(180,Math.max(80,q.scrollHeight))+'px'})}
$('#question').addEventListener('input',resizeComposer);
$('#question').addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&e.keyCode!==229){e.preventDefault();safe(ask)()}});
$('#chat-scroll').addEventListener('scroll',()=>{$('#chat-bottom').hidden=nearBottom()});$('#chat-bottom').onclick=()=>toBottom(true);
$('#remove-quote').onclick=()=>{pendingQuote=null;renderQuote()};
$('#new-chat').onclick=()=>{if(book)newChat()};$('#chat-history').onclick=()=>{if(book){renderHistory();$('#history-dialog').showModal()}};$('#close-history').onclick=()=>$('#history-dialog').close();
$('#ask-selection').onclick=safe(askSelection);$('#ask-note').onclick=safe(()=>{$('#editor').close();return askSelection()});$('#explain').onclick=safe(ask);$('#stop').onclick=safe(cancel);$('#close-ai').onclick=()=>setAI(false);$('#ai-toggle').onclick=()=>setAI(document.body.classList.contains('no-ai'));
$('#notes-toggle').onclick=notes;$('#close-notes').onclick=()=>$('#notes').close();$('#home').onclick=safe(library);$('#prev').onclick=()=>navigate(chapter-1);$('#next').onclick=()=>navigate(chapter+1);
for(const [id,delta] of [['#font-down',-1],['#font-up',1]])$(id).onclick=()=>{if(!book)return;state.font=Math.max(16,Math.min(30,(state.font||20)+delta));document.documentElement.style.setProperty('--font',state.font+'px');enterMotion($('#content'));reading.invalidate();scheduleSave('font')};
$('#import').onclick=()=>$('#file').click();$('#file').onchange=safe(async()=>{const f=$('#file').files[0];if(!f)return;if(f.size>50*1024*1024)throw Error('请选择50MB以内的书籍');toast('正在导入…');const bytes=new Uint8Array(await f.arrayBuffer());let s='';for(let i=0;i<bytes.length;i+=32768)s+=String.fromCharCode(...bytes.subarray(i,i+32768));try{const b=await api('/api/import',{name:f.name,data:btoa(s)});await openBook(b.id);toast('已加入书库')}finally{$('#file').value=''}});
$('#export').onclick=safe(async()=>{reading.capture();if(book)await persist();const data=await api('/api/export');const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));const a=make('a');a.href=url;a.download='墨读-阅读记录.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)});$('#restore').onclick=()=>$('#restore-file').click();$('#restore-file').onchange=safe(async()=>{const f=$('#restore-file').files[0];if(!f)return;const data=JSON.parse(await f.text());if(data.version!==1||!Array.isArray(data.books))throw Error('请选择墨读导出的阅读记录');if(!confirm('将用备份替换书库中对应书籍的阅读记录，继续吗？'))return;await cancel();reading.stop();if(book)await persist();const resumeId=book?.id;const r=await api('/api/restore',data);if(resumeId){book=null;await openBook(resumeId)}toast('已恢复 '+r.restored+' 本书的记录');$('#restore-file').value=''});
window.addEventListener('pagehide',()=>{if(book){reading.stop();capturePosition();fetch('/api/state',{method:'POST',headers:{'Content-Type':'application/json','X-Reader':'modu'},body:JSON.stringify({id:book.id,state,closeClient:sync.client}),keepalive:true}).catch(()=>{})}if(run)fetch('/api/cancel',{method:'POST',headers:{'Content-Type':'application/json','X-Reader':'modu'},body:JSON.stringify({requestId:run.requestId}),keepalive:true}).catch(()=>{})});
setAI(innerWidth>=1050);
await safe(async()=>{await library();const last=localStorage.getItem('modu-last-book');if(last&&(await api('/api/books')).some(b=>b.id===last))await openBook(last)})();

$('#quit').onclick=safe(async()=>{reading.stop();if(book)await persist();await cancel();await api('/api/shutdown',{});$('#books').replaceChildren(make('p','阅读器已退出。下次双击“启动阅读器.cmd”即可继续。'));toast('已保存记录并关闭本地连接');});

// Native close captures unsaved scroll and annotations synchronously.
window.moduDesktopSnapshot=()=>{if(!book)return null;reading.capture();capturePosition();return JSON.parse(JSON.stringify({id:book.id,state,closeClient:sync.client}));};
