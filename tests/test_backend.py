"""Synthetic, isolated checks: no live server, books, credentials or model usage."""
import pathlib,sys,tempfile,json,threading,urllib.request,urllib.error,sqlite3
from datetime import date
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]))
import books,server,dictionary
from lxml import html
payload=b'<html><body><p id="x" onclick="evil()">hello <b>world</b></p><script>evil()</script><iframe src="http://evil"></iframe><a href="javascript:evil()">bad</a></body></html>'
b=books.parse(payload,'test.html');doc=html.fromstring(b['chapters'][0]['html'])
assert not doc.xpath('.//script|.//iframe|.//*[@onclick]') and 'hello world' in doc.text_content()
assert not doc.xpath('.//@href')
old=server.DATA
with tempfile.TemporaryDirectory() as td:
 server.DATA=pathlib.Path(td);server.init();assert not server.library()
 server.putbook(b);state=server.getbook(b['id'])['state'];state['position']={'chapter':0,'scroll':123};state['reading']={'days':{date.today().isoformat():90000}};server.save(b['id'],state);server.backup();assert server.getbook(b['id'])['state']==state
 backup=server.DATA/'reading-backup.json';stamp=backup.stat().st_mtime_ns;server.backup();assert backup.stat().st_mtime_ns==stamp
 http=server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler);server.PORT=http.server_port
 try:
  duplicate=server.ThreadingHTTPServer(('127.0.0.1',server.PORT),server.Handler)
 except OSError:pass
 else:duplicate.server_close();raise AssertionError('occupied port was reused')
 threading.Thread(target=http.serve_forever,daemon=True).start();url=f'http://127.0.0.1:{server.PORT}'
 try:
  for headers in [{'Origin':'https://evil.test','X-Reader':'modu'},{'Origin':url}]:
   try:urllib.request.urlopen(urllib.request.Request(url+'/api/state',data=b'{}',headers=headers));raise AssertionError('untrusted request accepted')
   except urllib.error.HTTPError as e:assert e.code==403
  for asset in ['motion.js','motion.css','ai-settings.js','appearance.js','appearance.css','reading.js','reading.css','state-sync.js','search.js']:
   assert urllib.request.urlopen(url+'/'+asset).status==200
  stats=json.load(urllib.request.urlopen(url+'/api/reading-summary'));assert stats['todayMs']==90000 and stats['books'][0]['id']==b['id']
  data=json.load(urllib.request.urlopen(url+'/api/ai/settings'));assert 'keyProtected' not in json.dumps(data)
  exported=json.load(urllib.request.urlopen(url+'/api/export'));assert 'providers' not in exported and 'ai-settings' not in json.dumps(exported)
  assert exported['books'][0]['state']['reading']==state['reading']
  server.save(b['id'],{'annotations':[]});request=urllib.request.Request(url+'/api/restore',data=json.dumps(exported).encode(),headers={'Content-Type':'application/json','X-Reader':'modu'});assert json.load(urllib.request.urlopen(request))['restored']==1
  assert json.load(urllib.request.urlopen(url+'/api/reading-summary'))['totalMs']==90000
 finally:http.shutdown();http.server_close();server.DATA=old
print('PASS: import sanitization, empty first launch, persistence, backup changes, CSRF, motion assets and secret-free export')
