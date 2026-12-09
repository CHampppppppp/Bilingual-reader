"""Synthetic legacy migration and incremental persistence regression checks."""
import copy,json,pathlib,sqlite3,sys,tempfile
from contextlib import closing
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]))
import server

old=server.DATA
with tempfile.TemporaryDirectory() as temp:
 server.DATA=pathlib.Path(temp)
 initial={'annotations':[{'id':'a','quote':'synthetic','note':'note'}],'position':{'scroll':7},'reading':{'days':{'2026-12-08':1234}},'chats':[{'id':'c','title':'Synthetic','messages':[{'id':f'm{i}','role':'assistant','text':'x'*2000} for i in range(200)]}],'activeChat':'c'}
 with closing(sqlite3.connect(server.DATA/'library.sqlite3')) as c:
  c.execute('CREATE TABLE books(id TEXT PRIMARY KEY,title TEXT,content TEXT,state TEXT)')
  c.execute('INSERT INTO books VALUES(?,?,?,?)',('b','Synthetic',json.dumps({'id':'b','title':'Synthetic','chapters':[]}),json.dumps(initial)))
  c.commit()
 server.init();assert server.getbook('b')['state']==initial
 rollback=server.DATA/'library-before-state-parts.sqlite3';assert rollback.exists()
 with closing(sqlite3.connect(rollback)) as c:assert json.loads(c.execute('SELECT state FROM books').fetchone()[0])==initial
 stamp=rollback.stat().st_mtime_ns;server.init();assert rollback.stat().st_mtime_ns==stamp
 packet={'id':'b','client':'session','seq':1,'fields':{'position':{'scroll':100}}}
 statements=[]
 with server.db() as c:
  c.set_trace_callback(statements.append);server.state_store.patch(c,packet)
 assert not any('state_messages' in sql or sql.startswith('UPDATE books') for sql in statements)
 current=server.getbook('b')['state'];assert current['chats']==initial['chats'] and current['position']['scroll']==100
 server.patch_state({**packet,'fields':{'position':{'scroll':99}}});assert server.getbook('b')['state']==current
 message={'id':'m199','role':'assistant','text':'new answer'}
 server.patch_state({**packet,'seq':2,'fields':{},'messages':[{'chatId':'c','id':'m199','index':199,'data':message}]})
 current=server.getbook('b')['state'];assert current['chats'][0]['messages'][:-1]==initial['chats'][0]['messages'][:-1];assert current['chats'][0]['messages'][-1]==message
 try:server.patch_state({**packet,'seq':3,'fields':{'font':30},'messages':[{'chatId':'missing','id':'m','index':0,'data':{'id':'m','role':'assistant'}}]})
 except ValueError:pass
 else:raise AssertionError('invalid patch accepted')
 assert server.getbook('b')['state']==current,'partial transaction was committed'
 final=copy.deepcopy(current);final['position']['scroll']=200;server.save('b',final,'session')
 server.patch_state({**packet,'seq':99});server.save('b',current,'session');assert server.getbook('b')['state']==final,'late request overwrote native close snapshot'
 server.backup();exported=json.loads((server.DATA/'reading-backup.json').read_text('utf-8'));assert exported=={'version':1,'books':[{'id':'b','title':'Synthetic','state':final}]}
 server.save('b',{'annotations':[]});assert server.getbook('b')['state']=={'annotations':[]}
 server.save('b',exported['books'][0]['state']);assert server.getbook('b')['state']==final
 with server.db() as c:assert json.loads(c.execute('SELECT state FROM books').fetchone()[0])==initial,'legacy rollback source changed'
 server.DATA=old
print('PASS: legacy migration/rollback copy, field-only writes, 200-message preservation, retry idempotency, transactional rollback, close barrier, backup/restore compatibility')
