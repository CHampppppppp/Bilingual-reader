const {JSDOM}=require('jsdom'),assert=require('assert'),fs=require('fs');
const html=fs.readFileSync('web/index.html','utf8'),js=fs.readFileSync('web/appearance.js','utf8');
async function setup(saved,blocked=false){
 const dom=new JSDOM(html,{url:'http://localhost',runScripts:'outside-only',pretendToBeVisual:true}),w=dom.window;
 if(saved)w.localStorage.setItem('modu-theme',saved);
 if(blocked)Object.defineProperty(w,'localStorage',{get(){throw Error('storage unavailable')}});
 w.eval(js);await new Promise(r=>w.document.addEventListener('DOMContentLoaded',r,{once:true}));return dom;
}
(async()=>{
 const dom=await setup('dark'),w=dom.window,$=s=>w.document.querySelector(s),root=w.document.documentElement;
 assert.equal(root.dataset.theme,'dark');assert.equal($('#theme-menu').hidden,true);
 $('#theme-toggle').getBoundingClientRect=()=>({right:900,bottom:50});$('#theme-toggle').click();assert(!$('#theme-menu').hidden);assert.equal(w.document.activeElement.dataset.themeChoice,'dark');
 $('#theme-menu').dispatchEvent(new w.KeyboardEvent('keydown',{key:'End',bubbles:true}));assert.equal(w.document.activeElement.dataset.themeChoice,'warm');w.document.activeElement.click();
 assert.equal(root.dataset.theme,'warm');assert.equal(w.localStorage.getItem('modu-theme'),'warm');assert($('#theme-menu').hidden);assert.equal(w.document.activeElement,$('#theme-toggle'));
 $('#theme-toggle').click();w.document.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));assert($('#theme-menu').hidden);
 $('#theme-toggle').click();w.document.body.dispatchEvent(new w.Event('pointerdown',{bubbles:true}));assert($('#theme-menu').hidden);
 for(const theme of ['dark','light','warm']){ $('#theme-toggle').click();$(`[data-theme-choice=${theme}]`).click();assert.equal(root.dataset.theme,theme) }
 dom.window.close();const restored=await setup('warm');assert.equal(restored.window.document.documentElement.dataset.theme,'warm');restored.window.close();
 for(const [value,blocked] of [['invalid',false],['',true]]){const d=await setup(value,blocked);assert.equal(d.window.document.documentElement.dataset.theme,'light');d.window.document.querySelector('[data-theme-choice=dark]').click();assert.equal(d.window.document.documentElement.dataset.theme,'dark');d.window.close()}
 // Read the actual palette: normal text and secondary text must remain readable on paper.
 const css=fs.readFileSync('web/appearance.css','utf8');
 const lum=hex=>{const a=hex.match(/\w\w/g).map(h=>parseInt(h,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return .2126*a[0]+.7152*a[1]+.0722*a[2]};
 for(const name of ['light','dark','warm']){const block=css.match(new RegExp('\\[data-theme='+name+'\\]\\{([^}]+)'))[1],color=k=>block.match(new RegExp('--'+k+':#([0-9a-f]{6})(?:;|})'))?.[1];for(const key of ['ink','secondary']){const a=lum(color(key)),b=lum(color('paper'));assert((Math.max(a,b)+.05)/(Math.min(a,b)+.05)>=4.5,`${name} ${key} contrast`)}}
 console.log('PASS: theme restore, persistence, keyboard/outside dismissal, rapid switching, unavailable storage, three-palette reading contrast');
})().catch(e=>{console.error(e);process.exit(1)});
