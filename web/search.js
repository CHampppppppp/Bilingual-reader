(()=>{
 const pause=()=>new Promise(resolve=>setTimeout(resolve,0));
 function createIndex(chapters,{parse=html=>new DOMParser().parseFromString(html,'text/html'),yieldTask=pause}={}){
  const cache=new Map();
  function chapterRows(i){
   if(cache.has(i))return cache.get(i);const doc=parse(chapters[i].html),rows=[];
   for(const p of doc.querySelectorAll('p,h1,h2,h3,li,.english-text')){
    if(p.matches('.english-text')&&p.querySelector('p,h1,h2,h3,li'))continue;
    const text=p.textContent,original=p.closest('details.original');
    rows.push({chapter:i,anchor:p.id||(original?`en:${original.dataset.sourceFile}:${original.dataset.sourceId}`:p.closest('[id]')?.id),text,lower:text.toLowerCase()});
   }
   cache.set(i,rows);return rows;
  }
  return {async search(query,cancelled=()=>false){
   const q=query.trim().toLowerCase(),found=[];if(!q)return found;
   for(let i=0;i<chapters.length;i++){
    if(cancelled())return null;const rows=chapterRows(i);
    for(let j=0;j<rows.length;j++){
     const row=rows[j],at=row.lower.indexOf(q);if(at>=0){found.push({...row,preview:row.text.slice(Math.max(0,at-15),Math.max(0,at-15)+90)});if(found.length>=60)return cancelled()?null:found}
     if(j&&j%500===0){await yieldTask();if(cancelled())return null}
    }
    await yieldTask();
   }
   return cancelled()?null:found;
  }};
 }
 function attach({input,results,toc,navigate,motion}){
  let index,book,version=0,timer,composing=false;
  function cancel(){clearTimeout(timer);version++}
  function run(){cancel();const q=input.value.trim();toc.hidden=!!q;results.replaceChildren();if(!q||!index)return;
   const token=version,current=book;timer=setTimeout(async()=>{
    const waiting=document.createElement('p');waiting.textContent='正在搜索…';results.replaceChildren(waiting);
    const rows=await index.search(q,()=>version!==token);if(!rows||version!==token)return;
    const fragment=document.createDocumentFragment();for(const row of rows){const b=document.createElement('button');b.textContent=current.chapters[row.chapter].title+' · '+row.preview;b.onclick=()=>navigate(row.chapter,row.anchor);fragment.append(b)}
    if(!rows.length){const p=document.createElement('p');p.textContent='没有找到相关内容';fragment.append(p)}results.replaceChildren(fragment);motion.reveal(results);
   },140);
  }
  input.addEventListener('compositionstart',()=>{composing=true;cancel()});input.addEventListener('compositionend',()=>{composing=false;run()});input.addEventListener('input',()=>{if(!composing)run()});
  return {setBook(value){cancel();book=value;index=value?createIndex(value.chapters):null;input.value='';toc.hidden=false;results.replaceChildren()}};
 }
 window.ReaderSearch={createIndex,attach};
})();
