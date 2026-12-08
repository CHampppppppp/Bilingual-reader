"""Reader AI providers. Secrets stay DPAPI-encrypted and outside reading exports."""
import base64, copy, ctypes, json, os, pathlib, queue, re, shutil, socket, threading, time
from urllib.parse import urlsplit, urlunsplit
from urllib.request import Request, build_opener, HTTPRedirectHandler
from urllib.error import HTTPError, URLError
import codex_bridge

LOCK=threading.RLock()
DEFAULT={'version':1,'provider':'codex','providers':{'codex':{'model':'gpt-6-astra'},'claude':{'model':''},'api':{'model':'','url':'','protocol':'openai'}}}
LABELS={'codex':'Codex','claude':'Claude','api':'第三方 API'}
class Blob(ctypes.Structure):
    _fields_=[('size',ctypes.c_ulong),('data',ctypes.POINTER(ctypes.c_ubyte))]

def crypt(raw, decrypt=False):
    if os.name!='nt':raise RuntimeError('当前密钥存储需要 Windows 用户加密。')
    buf=ctypes.create_string_buffer(raw);src=Blob(len(raw),ctypes.cast(buf,ctypes.POINTER(ctypes.c_ubyte)));out=Blob()
    fn=ctypes.windll.crypt32.CryptUnprotectData if decrypt else ctypes.windll.crypt32.CryptProtectData
    fn.argtypes=[ctypes.POINTER(Blob),ctypes.c_void_p,ctypes.c_void_p,ctypes.c_void_p,ctypes.c_void_p,ctypes.c_ulong,ctypes.POINTER(Blob)]
    fn.restype=ctypes.c_int
    if not fn(ctypes.byref(src),None,None,None,None,1,ctypes.byref(out)):raise RuntimeError('无法解密本机 Key，请在当前 Windows 账户下重新填写。' if decrypt else '无法安全保存 Key。')
    try:return ctypes.string_at(out.data,out.size)
    finally:
        ctypes.windll.kernel32.LocalFree.argtypes=[ctypes.c_void_p];ctypes.windll.kernel32.LocalFree(out.data)

def load(data):
    path=data/'ai-settings.json'
    with LOCK:return json.loads(path.read_text('utf-8')) if path.exists() else copy.deepcopy(DEFAULT)

def public(data):
    config=load(data)
    for p in config['providers'].values():p['hasKey']=bool(p.pop('keyProtected',None))
    config['available']={}
    for name,fn in [('codex',codex_bridge.executable),('claude',claude_executable)]:
        try:fn();config['available'][name]=True
        except RuntimeError:config['available'][name]=False
    return config

def checked_model(value):
    if not isinstance(value,str) or len(value)>200 or any(ord(c)<32 for c in value):raise ValueError('模型名称格式不正确。')
    return value.strip()

def normalize_url(value,protocol):
    if not isinstance(value,str) or len(value)>2048:raise ValueError('API 地址格式不正确。')
    p=urlsplit(value.strip())
    if p.scheme not in ('http','https') or not p.hostname or p.username or p.password or p.query or p.fragment:raise ValueError('请填写 http(s) API 地址，不要在地址中放 Key、查询参数或账号密码。')
    path=p.path.rstrip('/')
    for suffix in ('/chat/completions','/messages','/models'):
        if path.endswith(suffix):path=path[:-len(suffix)];break
    if not path:path='/v1'
    return urlunsplit((p.scheme,p.netloc,path,'',''))

def draft(data,body):
    provider=body.get('provider')
    if provider not in LABELS:raise ValueError('请选择有效的 AI 接入。')
    original=load(data)['providers'][provider];p=copy.deepcopy(original)
    update=body.get('config',{})
    if not isinstance(update,dict):raise ValueError('AI 配置格式不正确。')
    if 'model' in update:p['model']=checked_model(update['model'])
    if provider=='api':
        protocol=update.get('protocol',p.get('protocol','openai'))
        if protocol not in ('openai','anthropic'):raise ValueError('不支持此 API 协议。')
        url=update.get('url',p.get('url',''))
        p['url']=normalize_url(url,protocol) if url else '';p['protocol']=protocol
        changed=p['url']!=original.get('url') or protocol!=original.get('protocol')
        key=update.get('key','')
        if not isinstance(key,str) or len(key)>8192 or '\n' in key or '\r' in key:raise ValueError('Key 格式不正确。')
        # A stored credential never follows an edited endpoint without explicit re-entry.
        if changed or update.get('clearKey'):p.pop('keyProtected',None)
        if key.strip():p['keyProtected']=base64.b64encode(crypt(key.strip().encode())).decode()
    return provider,p

def save(data,body):
    with LOCK:
        provider,p=draft(data,body);config=load(data)
        if provider=='api' and (not p.get('url') or not p['model']):raise ValueError('请填写 API 地址和模型名称。')
        config['providers'][provider]=p;config['provider']=provider
        data.mkdir(exist_ok=True,parents=True);tmp=data/'ai-settings.tmp'
        tmp.write_text(json.dumps(config,ensure_ascii=False,indent=2),encoding='utf-8');tmp.replace(data/'ai-settings.json')
    return public(data)

def resolve(data):
    config=load(data);provider=config['provider'];p=copy.deepcopy(config['providers'][provider])
    if provider=='api' and (not p.get('url') or not p['model']):raise ValueError('请先配置第三方 API 地址和模型。')
    return provider,p

def claude_executable():
    custom=os.environ.get('READER_CLAUDE')
    if custom and pathlib.Path(custom).is_file():return custom
    found=shutil.which('claude.exe') or shutil.which('claude')
    if found and pathlib.Path(found).suffix.lower() not in ('.cmd','.ps1','.bat'):return found
    local=pathlib.Path.home()/'.local/bin/claude.exe'
    if local.exists():return str(local)
    raise RuntimeError('未检测到 Claude CLI。请安装并登录 Claude Code，然后重新打开阅读器。')

def claude_events(prompt,stopped,root,model):
    args=[claude_executable(),'-p','--output-format','stream-json','--verbose','--include-partial-messages','--no-session-persistence',
        '--tools','','--strict-mcp-config','--mcp-config','{"mcpServers":{}}','--disable-slash-commands','--no-chrome',
        '--setting-sources','user','--settings','{"disableAllHooks":true}','--permission-mode','dontAsk','--system-prompt',codex_bridge.INSTRUCTIONS]
    if model:args+=['--model',model]
    p=codex_bridge.spawn(args,root);q=queue.Queue();deadline=time.monotonic()+240;got_text=False
    def read():
        try:
            for line in p.stdout:
                try:q.put(json.loads(line))
                except ValueError:pass
        finally:q.put(None)
    def drain():
        for _ in p.stderr:pass
    threading.Thread(target=read,daemon=True).start();threading.Thread(target=drain,daemon=True).start()
    try:
        p.stdin.write(prompt);p.stdin.close()
        yield {'type':'status','text':'正在连接本机 Claude · '+(model or '本地默认')}
        while not stopped.is_set():
            if time.monotonic()>deadline:raise TimeoutError('Claude 回答超时。')
            try:event=q.get(timeout=.2)
            except queue.Empty:continue
            if event is None:raise RuntimeError('Claude 未完成回答，请检查本机 CLI 的登录状态和所选模型权限。')
            kind=event.get('type')
            if kind=='system' and event.get('subtype')=='init':yield {'type':'model','provider':'claude','model':event.get('model') or model or '本地默认'}
            elif kind=='stream_event':
                e=event.get('event',{});delta=e.get('delta',{})
                if e.get('type')=='content_block_delta' and delta.get('type')=='text_delta':
                    got_text=True;yield {'type':'delta','text':delta.get('text','')}
            elif kind=='result':
                if event.get('is_error'):raise RuntimeError('Claude 请求失败：'+str(event.get('result') or '; '.join(event.get('errors',[])))[:600])
                if not got_text and event.get('result'):yield {'type':'delta','text':event['result']}
                yield {'type':'done'};return
    finally:codex_bridge.stop_process(p)

class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs):return None

def api_key(p):
    value=p.get('keyProtected')
    return crypt(base64.b64decode(value),True).decode() if value else ''

def api_request(p,path,payload=None):
    key=api_key(p);headers={'Content-Type':'application/json','Accept':'text/event-stream' if payload else 'application/json'}
    if p['protocol']=='anthropic':
        headers['anthropic-version']='2023-06-01'
        if key:headers['x-api-key']=key
    elif key:headers['Authorization']='Bearer '+key
    req=Request(p['url']+path,data=json.dumps(payload,ensure_ascii=False).encode() if payload is not None else None,headers=headers)
    try:return build_opener(NoRedirect).open(req,timeout=30)
    except HTTPError as e:
        # Never echo remote response bodies: some gateways include request headers/keys.
        hints={401:'Key 无效或已失效',403:'没有访问此模型的权限',404:'请检查地址、协议和模型名称',429:'请求频率或额度受限'}
        raise RuntimeError('API 返回 HTTP '+str(e.code)+'：'+hints.get(e.code,'连接失败，请检查服务端状态')) from None
    except URLError:raise RuntimeError('无法连接 API，请检查地址、网络和证书。') from None

def parse_sse(response):
    lines=[]
    for raw in response:
        line=raw.decode('utf-8-sig').rstrip('\r\n')
        if not line:
            if lines:yield '\n'.join(lines);lines=[]
        elif line.startswith('data:'):lines.append(line[5:].lstrip(' '))
    if lines:yield '\n'.join(lines)

def remote_events(prompt,stopped,p):
    anthropic=p['protocol']=='anthropic'
    payload={'model':p['model'],'stream':True,'messages':[{'role':'user','content':prompt}]}
    if anthropic:payload.update(system=codex_bridge.INSTRUCTIONS,max_tokens=4096)
    else:payload['messages'].insert(0,{'role':'system','content':codex_bridge.INSTRUCTIONS})
    q=queue.Queue();handle=[];reader_stop=threading.Event()
    def worker():
        try:
            with api_request(p,'/messages' if anthropic else '/chat/completions',payload) as response:
                handle.append(response)
                if stopped.is_set() or reader_stop.is_set():return
                for line in parse_sse(response):
                    if stopped.is_set() or reader_stop.is_set():return
                    if line=='[DONE]':q.put({'type':'done'});return
                    event=json.loads(line)
                    if event.get('error') or event.get('type')=='error':raise RuntimeError('API 在流式回答中返回错误，请检查模型权限、额度及服务端状态。')
                    if event.get('model'):q.put({'type':'model','provider':'api','model':event['model']})
                    if anthropic:
                        if event.get('type')=='message_start':q.put({'type':'model','provider':'api','model':event.get('message',{}).get('model',p['model'])})
                        if event.get('type')=='content_block_delta' and event.get('delta',{}).get('type')=='text_delta':q.put({'type':'delta','text':event['delta']['text']})
                        if event.get('type')=='message_delta' and event.get('delta',{}).get('stop_reason') not in (None,'end_turn','stop_sequence'):raise RuntimeError('回答提前结束，已保留内容，可继续追问。')
                        if event.get('type')=='message_stop':q.put({'type':'done'});return
                    else:
                        for choice in event.get('choices',[])[:1]:
                            text=choice.get('delta',{}).get('content')
                            if isinstance(text,str) and text:q.put({'type':'delta','text':text})
                            if choice.get('finish_reason') is not None:
                                if choice['finish_reason'] not in ('stop',):raise RuntimeError('回答提前结束（长度限制、内容过滤或不支持的工具调用），可继续追问。')
                                q.put({'type':'done'});return
                raise RuntimeError('API 连接提前结束，已保留收到的内容。')
        except Exception as e:q.put({'type':'error','text':str(e) if isinstance(e,RuntimeError) else 'API 响应格式异常或连接中断。'})
        finally:q.put(None)
    threading.Thread(target=worker,daemon=True).start();deadline=time.monotonic()+240
    try:
        yield {'type':'status','text':'正在连接第三方 API · '+p['model']}
        while not stopped.is_set():
            if time.monotonic()>deadline:raise TimeoutError('API 回答超时，已保留收到的内容。')
            try:e=q.get(timeout=.2)
            except queue.Empty:continue
            if e is None:raise RuntimeError('API 未返回完整回答。')
            if e['type']=='error':raise RuntimeError(e['text'])
            yield e
            if e['type']=='done':return
    finally:
        reader_stop.set()
        if handle:
            try:handle[0].fp.raw._sock.shutdown(socket.SHUT_RDWR)
            except Exception:pass

def models(data,body,root):
    provider,p=draft(data,body)
    if provider=='codex':items=[{'id':'','label':'沿用本地默认'}]+codex_bridge.models(root)
    elif provider=='claude':
        claude_executable();items=[{'id':'','label':'沿用本地默认'},{'id':'sonnet','label':'Sonnet · CLI 别名'},{'id':'opus','label':'Opus · CLI 别名'},{'id':'haiku','label':'Haiku · CLI 别名'}]
    else:
        if not p.get('url'):raise ValueError('请先填写 API 地址。')
        with api_request(p,'/models') as response:
            result=json.loads(response.read(2*1024*1024))
        items=[{'id':m['id'],'label':m.get('display_name') or m['id']} for m in result.get('data',[]) if isinstance(m,dict) and isinstance(m.get('id'),str)][:1000]
    if p['model'] and not any(m['id']==p['model'] for m in items):items.insert(0,{'id':p['model'],'label':p['model']+' · 当前配置'})
    return {'models':items,'note':'Claude 提供 CLI 别名；实际可用性以登录账号和连接测试为准。' if provider=='claude' else ''}

def explain(prompt,stopped,root,provider,p):
    yield {'type':'model','provider':provider,'model':p['model'] or '本地默认'}
    if provider=='codex':yield from codex_bridge.explain(prompt,stopped,root,p['model'])
    elif provider=='claude':yield from claude_events(prompt,stopped,root,p['model'])
    else:yield from remote_events(prompt,stopped,p)

def test(data,body,root):
    provider,p=draft(data,body)
    if provider=='api' and (not p.get('url') or not p['model']):raise ValueError('请先填写 API 地址和模型。')
    stopped=threading.Event();timer=threading.Timer(45,stopped.set);timer.start();text='';actual=p['model'];done=False
    try:
        for e in explain('连接测试：只回复 OK，不要做任何其他事情。',stopped,root,provider,p):
            if e['type']=='delta':text+=e['text']
            if e['type']=='model':actual=e['model']
            if e['type']=='done':done=True
        if not done:raise TimeoutError('连接测试超时。')
        if not text.strip():raise RuntimeError('连接成功，但没有返回文本。')
        return {'ok':True,'model':actual,'message':'连接成功 · '+str(actual)}
    finally:timer.cancel();stopped.set()
