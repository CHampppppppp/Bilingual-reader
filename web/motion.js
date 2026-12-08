/* Shared, interruptible motion. No text/token animation and no network delays. */
(()=>{
 const running=new WeakMap(),sizes=new WeakMap(),layingOut=new WeakSet();
 const reduced=()=>window.matchMedia?.('(prefers-reduced-motion: reduce)').matches||false;
 function animate(el,frames,options={}){
  if(!el)return Promise.resolve();const old=running.get(el);old?.cancel();
  if(!el.animate||reduced())return Promise.resolve();
  const a=el.animate(frames,{duration:210,easing:'cubic-bezier(.22,.8,.2,1)',...options});running.set(el,a);
  return a.finished.catch(()=>{}).finally(()=>{if(running.get(el)===a)running.delete(el)});
 }
 function reveal(el){if(!el)return;const old=running.get(el),opacity=old?getComputedStyle(el).opacity:0;return animate(el,[{opacity},{opacity:1}])}
 function resize(el,change){
  if(!el||!el.isConnected||layingOut.has(el)){change();return}
  const before=el.getBoundingClientRect().height;const old=sizes.get(el);old?.cancel();layingOut.add(el);try{change()}finally{layingOut.delete(el)}
  const after=el.getBoundingClientRect().height;
  if(!el.animate||reduced()||before<1||after<1||Math.abs(before-after)<2)return;
  const a=el.animate([{height:before+'px'},{height:after+'px'}],{duration:220,easing:'cubic-bezier(.22,.8,.2,1)'});sizes.set(el,a);
  a.finished.catch(()=>{}).finally(()=>{if(sizes.get(el)===a)sizes.delete(el)});
 }
 function change(el,update){const shell=el?.closest('dialog');if(shell?.open)resize(shell,update);else update();reveal(el)}
 function reflow(el,update){const before=el?.getBoundingClientRect();update();if(!el||!before)return;const after=el.getBoundingClientRect();animate(el,[{opacity:.66,transform:`translateX(${Math.max(-40,Math.min(40,before.left-after.left))}px)`},{opacity:1,transform:'translateX(0)'}],{duration:280})}
 function dialogs(){for(const dialog of document.querySelectorAll('dialog')){
  const show=dialog.showModal.bind(dialog),close=dialog.close.bind(dialog);let motion=null,version=0;
  function transition(open){
   const token=++version,visible=dialog.open,style=visible?getComputedStyle(dialog):null;
   const collapsed=`translateY(${dialog.dataset.placement==='below'?'-8':'8'}px) scale(.98)`;
   const from=visible?{opacity:style.opacity,transform:style.transform}:{opacity:0,transform:collapsed};
   motion?.cancel();motion=null;dialog.toggleAttribute('data-closing',!open);
   if(open&&!visible)show();
   if(!dialog.animate||reduced()){if(!open&&visible)close();dialog.removeAttribute('data-closing');return Promise.resolve()}
   if(!open&&!visible)return Promise.resolve();
   motion=dialog.animate([from,open?{opacity:1,transform:'translateY(0) scale(1)'}:{opacity:0,transform:collapsed}],{duration:open?230:150,easing:'cubic-bezier(.22,.8,.2,1)',fill:'both'});
   return motion.finished.then(()=>{if(token!==version)return;if(!open)close();motion?.cancel();motion=null;dialog.removeAttribute('data-closing')}).catch(()=>{});
  }
  dialog.showModal=()=>transition(true);dialog.close=()=>transition(false);dialog.addEventListener('cancel',e=>{e.preventDefault();dialog.close()});
 }}
 async function handoff(from,to,update){
  const switching=from?.open;
  if(switching){from.setAttribute('data-handoff-backdrop','');to.setAttribute('data-handoff-backdrop','')}
  try{if(switching)await from.close();update?.();await to.showModal()}
  finally{from?.removeAttribute('data-handoff-backdrop');to.removeAttribute('data-handoff-backdrop')}
 }
 window.ReaderMotion={reduced,animate,reveal,resize,change,reflow,dialogs,handoff};
})();
