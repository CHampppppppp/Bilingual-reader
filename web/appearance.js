/* Run in <head> so a saved dark theme is applied before the first paint. */
(()=>{
 const root=document.documentElement,key='modu-theme',names={light:'浅色',dark:'深色',warm:'护眼 · 暖色'};
 let current='light',timer;
 try{const saved=localStorage.getItem(key);if(names[saved])current=saved}catch{}
 root.dataset.theme=current;
 document.addEventListener('DOMContentLoaded',()=>{
  const trigger=document.querySelector('#theme-toggle'),panel=document.querySelector('#theme-menu');
  const paths={light:'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8 M12 2v2 M12 20v2 M2 12h2 M20 12h2 M5 5l1.5 1.5 M17.5 17.5 19 19 M5 19l1.5-1.5 M17.5 6.5 19 5',dark:'M20 15.5A9 9 0 0 1 8.5 4 9 9 0 1 0 20 15.5Z',warm:'M4 19h16 M5 15a7 7 0 0 1 14 0 M12 2v3 M3 6l2 2 M19 8l2-2 M2 15h2 M20 15h2'};
  function render(){
   trigger.querySelector('path').setAttribute('d',paths[current]);trigger.title='阅读主题 · '+names[current];trigger.setAttribute('aria-label',trigger.title);
   for(const b of panel.querySelectorAll('[data-theme-choice]'))b.setAttribute('aria-pressed',String(b.dataset.themeChoice===current));
  }
  function close(focus=false){panel.hidden=true;trigger.setAttribute('aria-expanded','false');if(focus)trigger.focus()}
  function place(){const r=trigger.getBoundingClientRect();panel.style.left=Math.max(12,Math.min(r.right-210,innerWidth-222))+'px';panel.style.top=(r.bottom+8)+'px'}
  trigger.onclick=()=>{if(!panel.hidden){close();return}place();panel.hidden=false;trigger.setAttribute('aria-expanded','true');panel.querySelector('[aria-pressed="true"]').focus()};
  for(const b of panel.querySelectorAll('[data-theme-choice]'))b.onclick=()=>{
   const next=b.dataset.themeChoice;
   if(next!==current){clearTimeout(timer);root.classList.add('theme-changing');current=next;root.dataset.theme=current;try{localStorage.setItem(key,current)}catch{}timer=setTimeout(()=>root.classList.remove('theme-changing'),260);render()}
   close(true);
  };
  document.addEventListener('pointerdown',e=>{if(!panel.contains(e.target)&&!trigger.contains(e.target))close()});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!panel.hidden){e.preventDefault();close(true)}});
  document.addEventListener('focusin',e=>{if(!panel.hidden&&!panel.contains(e.target)&&e.target!==trigger)close()});
  panel.addEventListener('keydown',e=>{if(!['ArrowDown','ArrowUp','Home','End'].includes(e.key))return;e.preventDefault();const buttons=[...panel.querySelectorAll('button')],i=buttons.indexOf(document.activeElement);buttons[e.key==='Home'?0:e.key==='End'?buttons.length-1:(i+(e.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length].focus()});
  window.addEventListener('resize',()=>{if(!panel.hidden)place()});render();
 });
})();
