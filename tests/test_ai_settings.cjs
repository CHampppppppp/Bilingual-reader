const {JSDOM}=require('jsdom'),fs=require('fs'),assert=require('assert');
(async()=>{
 const dom=new JSDOM(fs.readFileSync('web/index.html','utf8'),{url:'http://127.0.0.1:18765',runScripts:'outside-only',pretendToBeVisual:true}),w=dom.window;
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true};w.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new w.Event('close'))};
 let stored={provider:'codex',providers:{codex:{model:'gpt-6-astra'},claude:{model:''},api:{model:'',url:'',protocol:'openai',hasKey:false}},available:{codex:true,claude:true}};
 const requests=[];
 w.fetch=async(path,opts)=>{const b=opts?.body?JSON.parse(opts.body):null;requests.push([path,b]);let result;
 if(path==='/api/ai/settings'&&!b)result=structuredClone(stored);
 else if(path==='/api/ai/settings'){stored.provider=b.provider;Object.assign(stored.providers[b.provider],b.config);if(b.config.key){stored.providers[b.provider].hasKey=true;delete stored.providers[b.provider].key}result=structuredClone(stored)}
 else if(path==='/api/ai/models')result={models:b.provider==='codex'?[{id:'gpt-6-astra',label:'GPT-6 Astra'},{id:'gpt-6.2-sol',label:'GPT-6.2 Sol'}]:[{id:'sonnet',label:'Sonnet'}]};
 else if(path==='/api/ai/test')result={ok:true,message:'连接成功 · test-model'};else throw Error(path);
 return {ok:true,json:async()=>result}};
 w.eval(fs.readFileSync('web/motion.js','utf8'));
 await w.eval('(async()=>{'+fs.readFileSync('web/ai-settings.js','utf8')+'})()');const wait=()=>new Promise(r=>setTimeout(r,20));const $=s=>w.document.querySelector(s);
 Object.defineProperty(w,'innerWidth',{value:1200,writable:true});Object.defineProperty(w,'innerHeight',{value:900,writable:true});$('#ai-model').getBoundingClientRect=()=>({left:1040,right:1170,top:840,bottom:868,width:130});$('#ai-settings-open').getBoundingClientRect=()=>({left:1140,right:1170,top:70,bottom:100,width:30});
 $('#ai-model').click();await wait();assert($('#model-picker').open);assert.equal($('#model-picker').style.left,'828px');assert.equal($('#model-picker').style.bottom,'68px');assert.equal($('#model-picker').dataset.placement,'above');assert.equal($('#ai-model').getAttribute('aria-expanded'),'true');assert.equal(w.document.querySelectorAll('.model-option').length,2);
 w.document.querySelectorAll('.model-option')[1].click();await wait();assert.equal(stored.providers.codex.model,'gpt-6.2-sol');assert($('#current-model').textContent.includes('gpt-6.2-sol'));
 $('#ai-model').click();await wait();$('#models-configure').click();await wait();assert(!$('#model-picker').open);assert($('#ai-settings-dialog').open);assert.equal($('#ai-settings-dialog').style.bottom,'68px');assert.equal($('#ai-settings-dialog').style.left,'778px');$('#ai-settings-close').click();await wait();assert.equal($('#ai-model').getAttribute('aria-expanded'),'false');
 $('#ai-settings-open').click();await wait();assert.equal($('#ai-settings-dialog').dataset.placement,'below');assert.equal($('#ai-settings-dialog').style.top,'108px');w.innerWidth=320;w.dispatchEvent(new w.Event('resize'));assert.equal($('#ai-settings-dialog').style.width,'296px');assert.equal($('#ai-settings-dialog').style.left,'12px');w.innerWidth=1200;w.dispatchEvent(new w.Event('resize'));$('#ai-provider').value='api';$('#ai-provider').dispatchEvent(new w.Event('change'));assert(!$('#ai-api-fields').hidden);
 $('#ai-url').value='https://example.com/v1';$('#ai-key').value='test-key';$('#ai-model-input').value='test-model';$('#ai-test').click();await wait();assert($('#ai-settings-status').textContent.includes('连接成功'));assert.equal(stored.provider,'codex');
 $('#ai-settings-form').dispatchEvent(new w.Event('submit',{cancelable:true}));await wait();assert.equal(stored.provider,'api');assert.equal($('#ai-key').value,'');assert(!$('#ai-settings-dialog').open);assert.equal(w.moduAI.current().model,'test-model');
 $('#ai-settings-open').click();await wait();assert($('#ai-key').placeholder.includes('已保存'));$('#ai-url').value='https://new.example.com/v1';$('#ai-url').dispatchEvent(new w.Event('input'));assert($('#ai-key-note').textContent.includes('重新输入'));
 $('#ai-provider').value='claude';$('#ai-provider').dispatchEvent(new w.Event('change'));assert($('#ai-api-fields').hidden);assert($('#ai-local-note').textContent.includes('已检测到'));
 $('#ai-settings-form').dispatchEvent(new w.Event('submit',{cancelable:true}));await wait();assert.equal(stored.provider,'claude');assert.equal(stored.providers.claude.model,'');
 $('#ai-model').click();await wait();$('#model-picker').dispatchEvent(new w.MouseEvent('click',{clientX:20,clientY:20}));await wait();assert(!$('#model-picker').open);
 console.log('PASS: anchored geometry, settings handoff, viewport bounds, outside dismissal, model picker, provider switch, unsaved connection test, saving settings, clearing secret input, endpoint-change feedback, CLI default');dom.window.close();
})().catch(e=>{console.error(e);process.exit(1)});
