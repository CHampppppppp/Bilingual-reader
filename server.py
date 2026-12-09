import base64, json, pathlib, sqlite3, threading, time, uuid, webbrowser, os, socket
from contextlib import contextmanager,closing
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer as _ThreadingHTTPServer
from urllib.parse import urlsplit,parse_qs
from books import parse
from codex_bridge import MODEL
import ai_providers
from dictionary import lookup
from reading_stats import summarize
import state_store

ROOT=pathlib.Path(__file__).resolve().parent
DATA=pathlib.Path(os.environ.get('MODU_DATA',str(ROOT/'data')));DATA.mkdir(exist_ok=True)
PORT=18765
LOCK=threading.RLock();RUNS={};AI_LOCK=threading.Lock()
class ThreadingHTTPServer(_ThreadingHTTPServer):
    # Windows must not share an occupied listener with another portable install.
    allow_reuse_address=False
    def server_bind(self):
        if os.name=='nt' and hasattr(socket,'SO_EXCLUSIVEADDRUSE'):
            self.socket.setsockopt(socket.SOL_SOCKET,socket.SO_EXCLUSIVEADDRUSE,1)
        super().server_bind()

@contextmanager
def db():
    c=sqlite3.connect(DATA/'library.sqlite3',timeout=20)
    try:
        c.execute('PRAGMA journal_mode=WAL')
        with c:
            c.execute('BEGIN')
            yield c
    finally:c.close()
def init():
    with db() as c:
        c.execute('CREATE TABLE IF NOT EXISTS books(id TEXT PRIMARY KEY, title TEXT, content TEXT, state TEXT)')
        migrate=not c.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='state_heads'").fetchone() and bool(c.execute('SELECT 1 FROM books LIMIT 1').fetchone())
    if migrate and not (DATA/'library-before-state-parts.sqlite3').exists():
        with closing(sqlite3.connect(DATA/'library.sqlite3')) as source,closing(sqlite3.connect(DATA/'library-before-state-parts.sqlite3')) as target:source.backup(target)
    with db() as c:state_store.init(c)

def library():
    with db() as c:return [{'id':r[0],'title':r[1]} for r in c.execute('SELECT id,title FROM books ORDER BY rowid DESC')]
def putbook(book,state=None):
    initial=state or {'annotations':[],'ai':[],'position':None,'font':20}
    with LOCK:
        with db() as c:
            inserted=c.execute('INSERT OR IGNORE INTO books VALUES(?,?,?,?)',(book['id'],book['title'],json.dumps(book,ensure_ascii=False),json.dumps(initial,ensure_ascii=False))).rowcount
            if inserted:state_store.replace(c,book['id'],initial)
    return book['id']

def getbook(ident):
    with db() as c:
        r=c.execute('SELECT content FROM books WHERE id=?',(ident,)).fetchone()
        if not r:raise ValueError('找不到这本书')
        b=json.loads(r[0]);b['state']=state_store.read(c,ident);return b

def save(ident,state,close_client=None):
    with LOCK:
        with db() as c:
            if close_client:
                if not isinstance(close_client,str) or len(close_client)>100:raise ValueError('保存请求标识不正确')
                prior=c.execute('SELECT closed FROM state_clients WHERE book_id=? AND client=?',(ident,close_client)).fetchone()
                if prior and prior[0]:return
            state_store.replace(c,ident,state,close_client)

def patch_state(body):
    with LOCK:
        with db() as c:state_store.patch(c,body)

def backup():
    with LOCK:
        with db() as c:items=[{'id':r[0],'title':r[1],'state':state_store.read(c,r[0])} for r in c.execute('SELECT id,title FROM books').fetchall()]
        payload=json.dumps({'version':1,'books':items},ensure_ascii=False,indent=2)
        path=DATA/'reading-backup.json'
        if not path.exists() or path.read_text('utf-8')!=payload:
            tmp=path.with_suffix('.tmp');tmp.write_text(payload,encoding='utf-8');tmp.replace(path)
def ticker():
    while True:
        time.sleep(300)
        try:backup()
        except Exception:pass

class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args):pass
    def respond(self,data,status=200,ctype='application/json; charset=utf-8'):
        raw=data if isinstance(data,bytes) else json.dumps(data,ensure_ascii=False).encode()
        self.send_response(status);self.send_header('Content-Type',ctype);self.send_header('Content-Length',str(len(raw)));self.send_header('Cache-Control','no-store');self.send_header('X-Content-Type-Options','nosniff');self.send_header('Content-Security-Policy',"default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'");self.end_headers();self.wfile.write(raw)
    def allowed(self):
        host=self.headers.get('Host','')
        return host in (f'127.0.0.1:{PORT}',f'localhost:{PORT}') and self.headers.get('Origin',f'http://{host}')==f'http://{host}'
    def do_GET(self):
        if not self.allowed():return self.respond({'error':'来源不允许'},403)
        path=urlsplit(self.path).path
        try:
            if path=='/api/books':return self.respond(library())
            if path=='/api/reading-summary':
                with db() as c:rows=[(r[0],r[1],{'reading':json.loads(r[2] or '{}')}) for r in c.execute("SELECT b.id,b.title,s.value FROM books b LEFT JOIN state_fields s ON b.id=s.book_id AND s.key='reading'")]
                return self.respond(summarize(rows))
            if path=='/api/ai/settings':return self.respond(ai_providers.public(DATA))
            if path=='/api/dictionary':return self.respond(lookup(parse_qs(urlsplit(self.path).query).get('q',[''])[0]))
            if path.startswith('/api/book/'):return self.respond(getbook(path.split('/')[-1]))
            if path=='/api/health':return self.respond({'app':'modu','model':ai_providers.resolve(DATA)[1]['model'] or 'local-default','busy':AI_LOCK.locked()})
            if path=='/api/export':
                backup();return self.respond((DATA/'reading-backup.json').read_bytes())
            files={'/state-sync.js':'state-sync.js','/search.js':'search.js','/reading.js':'reading.js','/reading.css':'reading.css','/appearance.js':'appearance.js','/appearance.css':'appearance.css','/':'index.html','/app.js':'app.js','/style.css':'style.css','/theme.css':'theme.css','/chat.css':'chat.css','/ai-settings.js':'ai-settings.js','/ai-settings.css':'ai-settings.css','/motion.js':'motion.js','/motion.css':'motion.css'}
            if path in files:
                mime={'/state-sync.js':'text/javascript; charset=utf-8','/search.js':'text/javascript; charset=utf-8','/reading.js':'text/javascript; charset=utf-8','/reading.css':'text/css; charset=utf-8','/appearance.js':'text/javascript; charset=utf-8','/appearance.css':'text/css; charset=utf-8','/':'text/html; charset=utf-8','/app.js':'text/javascript; charset=utf-8','/style.css':'text/css; charset=utf-8','/theme.css':'text/css; charset=utf-8','/chat.css':'text/css; charset=utf-8','/ai-settings.js':'text/javascript; charset=utf-8','/ai-settings.css':'text/css; charset=utf-8','/motion.js':'text/javascript; charset=utf-8','/motion.css':'text/css; charset=utf-8'}[path]
                return self.respond((ROOT/'web'/files[path]).read_bytes(),ctype=mime)
            self.respond({'error':'不存在'},404)
        except Exception as e:self.respond({'error':str(e)},400)
    def do_POST(self):
        if not self.allowed() or self.headers.get('X-Reader')!='modu':return self.respond({'error':'来源不允许'},403)
        try:
            length=int(self.headers.get('Content-Length',0))
            if not 0<length<75*1024*1024:raise ValueError('文件过大（上限50MB）')
            b=json.loads(self.rfile.read(length))
            if self.path=='/api/ai/settings':return self.respond(ai_providers.save(DATA,b))
            if self.path in ('/api/ai/models','/api/ai/test'):
                root=DATA/'sandbox';root.mkdir(exist_ok=True)
                if self.path=='/api/ai/models':return self.respond(ai_providers.models(DATA,b,root))
                if not AI_LOCK.acquire(blocking=False):return self.respond({'error':'请等待当前回答结束，再测试连接。'},409)
                try:return self.respond(ai_providers.test(DATA,b,root))
                finally:AI_LOCK.release()
            if self.path=='/api/import':
                raw=base64.b64decode(b['data'],validate=True)
                if len(raw)>50*1024*1024:raise ValueError('文件过大')
                book=parse(raw,b['name']);ident=putbook(book)
                originals=DATA/'originals';originals.mkdir(exist_ok=True)
                suffix=pathlib.Path(b['name']).suffix.lower();(originals/(ident+suffix)).write_bytes(raw)
                return self.respond({'id':ident})
            if self.path=='/api/state/patch':patch_state(b);return self.respond({'saved':True})
            if self.path=='/api/state':save(b['id'],b['state'],b.get('closeClient'));return self.respond({'saved':True})
            if self.path=='/api/restore':
                count=0
                for item in b.get('books',[]):
                    if any(x['id']==item['id'] for x in library()):save(item['id'],item['state']);count+=1
                backup();return self.respond({'restored':count})
            if self.path=='/api/cancel':
                event=RUNS.get(b['requestId'])
                if event:event.set()
                return self.respond({'cancelled':True})
            if self.path=='/api/shutdown':
                for event in list(RUNS.values()):event.set()
                backup();self.respond({'stopped':True})
                threading.Thread(target=self.server.shutdown,daemon=True).start();return
            if self.path=='/api/explain':return self.stream(b)
            self.respond({'error':'不存在'},404)
        except Exception as e:self.respond({'error':str(e)},400)
    def stream(self,b):
        quote=b.get('quote','');context=b.get('context','');question=b.get('question','')
        if not isinstance(quote,str) or len(quote)>12000:raise ValueError('选段不得超过12000字')
        if not isinstance(context,str) or not isinstance(question,str) or len(context)>22000 or len(question)>2000:raise ValueError('上下文或问题过长')
        if not quote.strip() and not question.strip():raise ValueError('请输入问题或选择一段文字')
        history=b.get('history',[])
        if not isinstance(history,list) or len(history)>12:raise ValueError('对话上下文过长')
        for message in history:
            if not isinstance(message,dict) or message.get('role') not in ('user','assistant') or not isinstance(message.get('text'),str):raise ValueError('对话格式不正确')
        if sum(len(m['text']) for m in history)>24000:raise ValueError('对话上下文过长')
        provider,provider_config=ai_providers.resolve(DATA)
        book=getbook(b['bookId']);rid=b.get('requestId')
        if not isinstance(rid,str) or len(rid)>100:raise ValueError('请求标识不正确')
        if not AI_LOCK.acquire(blocking=False):return self.respond({'error':'已有解读正在生成，请停止或等待完成'},409)
        stopped=threading.Event();RUNS[rid]=stopped
        self.send_response(200);self.send_header('Content-Type','application/x-ndjson; charset=utf-8');self.send_header('Cache-Control','no-store');self.end_headers()
        def emit(event):self.wfile.write((json.dumps(event,ensure_ascii=False)+'\n').encode());self.wfile.flush()
        try:
            prompt=json.dumps({'书名':book['title'],'此前对话':history,'选段':quote,'附近上下文':context,'读者问题':question or '请解释这段内容的意思和关键逻辑。'},ensure_ascii=False)
            sandbox=DATA/'sandbox';sandbox.mkdir(exist_ok=True)
            for event in ai_providers.explain(prompt,stopped,sandbox,provider,provider_config):emit(event)
            if stopped.is_set():emit({'type':'cancelled'})
        except (BrokenPipeError,ConnectionResetError):stopped.set()
        except Exception as e:
            try:emit({'type':'error','text':str(e)})
            except OSError:pass
        finally:RUNS.pop(rid,None);AI_LOCK.release()

if __name__=='__main__':
    import sys
    init();backup()
    try:server=ThreadingHTTPServer(('127.0.0.1',PORT),Handler)
    except OSError:
        from urllib.request import urlopen
        try:
            if json.load(urlopen(f'http://127.0.0.1:{PORT}/api/health'))['app']=='modu':webbrowser.open(f'http://127.0.0.1:{PORT}');sys.exit(0)
        except Exception:pass
        raise
    threading.Thread(target=ticker,daemon=True).start()
    if '--no-browser' not in sys.argv:webbrowser.open(f'http://127.0.0.1:{PORT}')
    print(f'墨读已启动 http://127.0.0.1:{PORT}，关闭此窗口即可退出。',flush=True)
    try:server.serve_forever()
    except KeyboardInterrupt:pass
    finally:
        for event in RUNS.values():event.set()
        backup();server.server_close()
