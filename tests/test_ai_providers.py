import pathlib,sys,tempfile,threading,json,time
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]))
import ai_providers as ai
seen=[]
class H(BaseHTTPRequestHandler):
 def log_message(self,*a):pass
 def do_GET(self):
  seen.append((self.path,self.headers.get('Authorization'),self.headers.get('x-api-key'),None))
  raw=json.dumps({'data':[{'id':'mock-model','display_name':'Mock Model'}]}).encode();self.send_response(200);self.end_headers();self.wfile.write(raw)
 def do_POST(self):
  b=json.loads(self.rfile.read(int(self.headers['Content-Length'])));seen.append((self.path,self.headers.get('Authorization'),self.headers.get('x-api-key'),b))
  if b['model']=='bad-key':
   self.send_response(401);self.end_headers();self.wfile.write(b'secret-test-key');return
  if b['model']=='redirect':
   self.send_response(302);self.send_header('Location','/leak');self.end_headers();return
  self.send_response(200);self.send_header('Content-Type','text/event-stream');self.end_headers()
  if self.path.endswith('messages'):
   events=[{'type':'message_start','message':{'model':'mock-actual'}},{'type':'content_block_delta','delta':{'type':'text_delta','text':'中文测试'}},{'type':'message_delta','delta':{'stop_reason':'end_turn'}},{'type':'message_stop'}]
  else:events=[{'model':'mock-actual','choices':[{'delta':{'content':'中文'}}]},{'choices':[{'delta':{'content':'测试'},'finish_reason':'stop'}]}]
  try:
   if b['model']=='slow':
    self.wfile.write(b'data: {"choices":[{"delta":{"content":"start"}}]}\n\n');self.wfile.flush();time.sleep(2)
   for e in events:
    raw=('data: '+json.dumps(e,ensure_ascii=False)+'\n\n').encode();mid=len(raw)//2;self.wfile.write(raw[:mid]);self.wfile.flush();time.sleep(.01);self.wfile.write(raw[mid:]);self.wfile.flush()
  except (OSError,ConnectionError):pass
server=ThreadingHTTPServer(('127.0.0.1',0),H);threading.Thread(target=server.serve_forever,daemon=True).start();url=f'http://127.0.0.1:{server.server_port}/v1'
try:
 with tempfile.TemporaryDirectory() as td:
  root=pathlib.Path(td)
  for protocol,suffix,headerindex in [('openai','/chat/completions',1),('anthropic','/messages',2)]:
   result=ai.save(root,{'provider':'api','config':{'protocol':protocol,'url':url+suffix,'key':'secret-test-key','model':'mock-model'}})
   assert result['providers']['api']['hasKey'] and 'keyProtected' not in json.dumps(result)
   assert 'secret-test-key' not in (root/'ai-settings.json').read_text()
   assert ai.models(root,{'provider':'api'},root)['models'][0]['id']=='mock-model'
   provider,p=ai.resolve(root);events=list(ai.explain('reader-test',threading.Event(),root,provider,p))
   assert ''.join(e['text'] for e in events if e['type']=='delta')=='中文测试'
   assert events[-1]['type']=='done' and any(e.get('model')=='mock-actual' for e in events)
   request=seen[-1];assert request[0].endswith(suffix) and 'secret-test-key' in request[headerindex]
   assert request[3]['model']=='mock-model' and request[3]['stream']
   instructions=request[3]['system'] if protocol=='anthropic' else request[3]['messages'][0]['content']
   assert instructions==ai.codex_bridge.INSTRUCTIONS and '书中答疑助手' in instructions
  _,p=ai.draft(root,{'provider':'api','config':{'url':url+'/changed'}});assert not p.get('keyProtected')
  _,p=ai.draft(root,{'provider':'api','config':{'protocol':'openai'}});assert not p.get('keyProtected')
  ai.save(root,{'provider':'api','config':{'protocol':'openai','model':'slow','key':'secret-test-key'}})
  name,p=ai.resolve(root);stop=threading.Event();stream=ai.explain('x',stop,root,name,p)
  for e in stream:
   if e['type']=='delta':break
  start=time.monotonic();stop.set();list(stream);assert time.monotonic()-start<1
  for model in ['bad-key','redirect']:
   _,p=ai.draft(root,{'provider':'api','config':{'model':model}})
   try:list(ai.explain('x',threading.Event(),root,'api',p));raise AssertionError('must fail')
   except RuntimeError as e:assert 'secret-test-key' not in str(e)
  assert not any(r[0]=='/leak' for r in seen)
  ai.save(root,{'provider':'api','config':{'clearKey':True}});assert not ai.public(root)['providers']['api']['hasKey']
 print('PASS: DPAPI secret storage/redaction, endpoint scoping, OpenAI and Anthropic SSE, real model metadata, cancellation, auth errors and redirect rejection')
finally:server.shutdown();server.server_close()
