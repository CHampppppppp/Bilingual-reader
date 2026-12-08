const $=s=>document.querySelector(s),labels={codex:'Codex',claude:'Claude',api:'API'};
let config=null,pickerProvider='codex',modelVersion=0,formVersion=0,busy=false;
const cache=new Map(),motion=window.ReaderMotion;
const anchors=new Map();
function placePanel(panel){
 const anchor=anchors.get(panel);if(!anchor)return;
 const r=anchor.getBoundingClientRect(),gap=8,edge=12,vw=window.innerWidth,vh=window.innerHeight;
 const width=Math.min(panel.id==='model-picker'?360:410,Math.max(0,vw-edge*2));
 const above=Math.max(0,r.top-gap-edge),below=Math.max(0,vh-r.bottom-gap-edge),up=above>=below;
 const left=Math.max(edge,Math.min(anchor.id==='ai-settings-open'?r.right-width:r.left,vw-width-edge));
 panel.classList.add('anchored-ai-panel');panel.dataset.placement=up?'above':'below';
 Object.assign(panel.style,{width:width+'px',left:left+'px',right:'auto',top:up?'auto':Math.max(edge,r.bottom+gap)+'px',bottom:up?Math.max(edge,vh-r.top+gap)+'px':'auto',maxHeight:Math.max(0,up?above:below)+'px',transformOrigin:`${Math.max(0,Math.min(width,r.left+r.width/2-left))}px ${up?'bottom':'top'}`});
}
function anchorPanel(panel,anchor){anchors.set(panel,anchor);placePanel(panel)}
window.addEventListener('resize',()=>{for(const panel of anchors.keys())if(panel.open)placePanel(panel)});
for(const id of ['model-picker','ai-settings-dialog']){
 const panel=$('#'+id);
 panel.addEventListener('click',e=>{if(e.target!==panel)return;const r=panel.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)panel.close()});
 panel.addEventListener('close',()=>{const anchor=anchors.get(panel),next=[...anchors.keys()].find(other=>other!==panel&&other.open);if(!next||anchors.get(next)!==anchor)anchor?.setAttribute('aria-expanded','false');if(!next)anchor?.focus({preventScroll:true})});
}
for(const [button,panel] of [['ai-model','model-picker'],['ai-settings-open','ai-settings-dialog']]){const b=$('#'+button);b.setAttribute('aria-haspopup','dialog');b.setAttribute('aria-controls',panel);b.setAttribute('aria-expanded','false')}
function replaceModels(...nodes){motion.change($('#model-options'),()=>$('#model-options').replaceChildren(...nodes))}
async function request(path,body){const r=await fetch(path,body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json','X-Reader':'modu'},body:JSON.stringify(body)});const data=await r.json();if(!r.ok)throw Error(data.error||'请求失败');return data}
function note(id,text,error=false){const el=$(id);motion.change(el,()=>{el.textContent=text;el.classList.toggle('error',error)})}
function current(){const provider=config?.provider||'codex';return {provider,model:config?.providers[provider]?.model||'本地默认'}}
window.moduAI={current};
function renderCurrent(){const c=current();motion.change($('#current-model'),()=>$('#current-model').textContent=labels[c.provider]+' · '+c.model);$('#ai-model').title='切换模型 · '+labels[c.provider]+' / '+c.model}
async function reload(){config=await request('/api/ai/settings');renderCurrent()}
function modelButton(item){const b=document.createElement('button');b.type='button';b.className='model-option';const title=document.createElement('span');title.textContent=item.label;const detail=document.createElement('small');detail.textContent=item.id||'使用 CLI 已配置的默认模型';const active=config?.provider===pickerProvider&&config.providers[pickerProvider].model===item.id;b.classList.toggle('selected',active);b.setAttribute('aria-pressed',String(active));b.append(title,detail);b.onclick=async()=>{if(busy)return;busy=true;b.disabled=true;const chosen=pickerProvider;try{config=await request('/api/ai/settings',{provider:chosen,config:{model:item.id}});renderCurrent();$('#model-picker').close()}catch(e){note('#model-list-status',e.message,true)}finally{busy=false;b.disabled=false}};return b}
async function loadPicker(refresh=false){const provider=pickerProvider,version=++modelVersion;replaceModels();$('#provider-tabs').querySelectorAll('button').forEach(b=>{b.classList.toggle('active',b.dataset.provider===provider);b.setAttribute('aria-pressed',String(b.dataset.provider===provider))});
 $('#model-list-status').setAttribute('aria-busy','false');if(provider==='api'&&!config?.providers.api.url){note('#model-list-status','先配置 API 地址、Key 和模型，即可在这里切换。');return}
 $('#model-list-status').setAttribute('aria-busy','true');note('#model-list-status','正在读取模型…');
 try{let data=cache.get(provider);if(refresh||!data){data=await request('/api/ai/models',{provider});cache.set(provider,data)}if(version!==modelVersion)return;replaceModels(...data.models.map(modelButton));note('#model-list-status',data.note||(!data.models.length?'此服务未返回模型列表，可在设置中手动填写。':''))}
 catch(e){if(version!==modelVersion)return;const model=config.providers[provider].model;replaceModels(modelButton({id:model,label:model||'沿用本地默认'}));note('#model-list-status',e.message+' 可使用当前配置或手动填写模型。',true)}
 finally{if(version===modelVersion)$('#model-list-status').setAttribute('aria-busy','false')}
}
async function openPicker(){if(!config){note('#ai-status','正在读取 AI 配置…');try{await reload()}catch(e){note('#ai-status',e.message,true);return}}pickerProvider=config.provider;anchorPanel($('#model-picker'),$('#ai-model'));$('#ai-model').setAttribute('aria-expanded','true');$('#model-picker').showModal();loadPicker()}
function fillFormContent(provider){formVersion++;$('#ai-provider').value=provider;const p=config.providers[provider];$('#ai-api-fields').hidden=provider!=='api';$('#ai-local-note').hidden=provider==='api';$('#ai-model-input').value=p.model||'';$('#ai-model-input').placeholder=provider==='api'?'填写服务商提供的模型 ID':'留空沿用本地默认';$('#ai-model-input').required=provider==='api';$('#ai-url').required=provider==='api';$('#ai-url').value=p.url||'';$('#ai-protocol').value=p.protocol||'openai';$('#ai-key').value='';$('#ai-clear-key').checked=false;$('#ai-key').placeholder=p.hasKey?'已保存；留空保留原 Key':'填写 API Key（本地免鉴权服务可留空）';$('#ai-model-suggestions').replaceChildren();
 const installed=config.available?.[provider];note('#ai-local-note',(installed?'已检测到本机 '+labels[provider]+' CLI。':'未检测到本机 '+labels[provider]+' CLI，请安装并登录。')+' 沿用 CLI 的登录、服务商及本地配置；应用单独的登录态只有在 CLI 共享时才能复用。');note('#ai-settings-status','');note('#ai-key-note','Key 使用 Windows 当前账户加密，不随阅读记录导出。');
}
function fillForm(provider){motion.change($('#ai-settings-form'),()=>fillFormContent(provider))}
async function openSettings(provider){try{if(!config)await reload();const anchor=$('#model-picker').open?$('#ai-model'):$('#ai-settings-open');anchorPanel($('#ai-settings-dialog'),anchor);await motion.handoff($('#model-picker'),$('#ai-settings-dialog'),()=>{fillForm(provider||config.provider);anchor.setAttribute('aria-expanded','true')})}catch(e){note('#ai-status',e.message,true)}}
function formPayload(){return {provider:$('#ai-provider').value,config:{model:$('#ai-model-input').value.trim(),url:$('#ai-url').value.trim(),protocol:$('#ai-protocol').value,key:$('#ai-key').value,clearKey:$('#ai-clear-key').checked}}}
function lockForm(locked){$('#ai-settings-status').setAttribute('aria-busy',String(locked));$('#ai-settings-form').querySelectorAll('input,select,button').forEach(el=>el.disabled=locked)}
async function withForm(task,initial){if(busy)return;busy=true;const version=formVersion;const payload=formPayload();lockForm(true);note('#ai-settings-status',initial);try{await task(payload,version)}catch(e){if(version===formVersion)note('#ai-settings-status',e.message,true)}finally{busy=false;lockForm(false)}}
$('#ai-model').onclick=openPicker;$('#ai-settings-open').onclick=()=>openSettings();$('#model-picker-close').onclick=()=>$('#model-picker').close();$('#ai-settings-close').onclick=()=>$('#ai-settings-dialog').close();
$('#model-picker').addEventListener('close',()=>{modelVersion++});$('#ai-settings-dialog').addEventListener('close',()=>{formVersion++;$('#ai-key').value=''});
$('#provider-tabs').querySelectorAll('button').forEach(b=>b.onclick=()=>{if(busy)return;pickerProvider=b.dataset.provider;loadPicker()});$('#models-refresh').onclick=()=>loadPicker(true);$('#models-configure').onclick=()=>openSettings(pickerProvider);
$('#ai-provider').onchange=()=>fillForm($('#ai-provider').value);
function endpointChanged(){if(config?.providers.api.hasKey&&($('#ai-url').value.trim()!==config.providers.api.url||$('#ai-protocol').value!==config.providers.api.protocol))note('#ai-key-note','地址或协议已改变，需要重新输入 Key；原 Key 不会发送到新地址。');else note('#ai-key-note','Key 使用 Windows 当前账户加密，不随阅读记录导出。')}
$('#ai-url').oninput=endpointChanged;$('#ai-protocol').onchange=endpointChanged;
$('#settings-models').onclick=()=>withForm(async(payload,version)=>{const data=await request('/api/ai/models',payload);if(version!==formVersion)return;const list=$('#ai-model-suggestions');list.replaceChildren();for(const m of data.models){const o=document.createElement('option');o.value=m.id;o.label=m.label;list.append(o)}note('#ai-settings-status',data.models.length?'已读取 '+data.models.length+' 个选项，可在模型输入框中选择或手动输入。':'未返回模型列表，请手动填写模型 ID。')},'正在读取模型列表…');
$('#ai-test').onclick=()=>withForm(async(payload,version)=>{const data=await request('/api/ai/test',payload);if(version===formVersion)note('#ai-settings-status',data.message)},'正在发送简短连接测试，不包含书籍内容…');
$('#ai-settings-form').onsubmit=e=>{e.preventDefault();withForm(async(payload,version)=>{config=await request('/api/ai/settings',payload);cache.delete(payload.provider);renderCurrent();if(version===formVersion){$('#ai-key').value='';$('#ai-settings-dialog').close()}},'正在保存…')};
try{await reload()}catch(e){$('#current-model').textContent='配置 AI';$('#ai-model').title=e.message}
