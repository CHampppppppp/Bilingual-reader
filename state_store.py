"""Incremental state storage. Public book/export state stays backward compatible."""
import json

def encode(value):return json.dumps(value,ensure_ascii=False,separators=(',',':'))

def init(c):
    c.execute('CREATE TABLE IF NOT EXISTS state_heads(book_id TEXT PRIMARY KEY)')
    c.execute('CREATE TABLE IF NOT EXISTS state_fields(book_id TEXT, key TEXT, value TEXT, PRIMARY KEY(book_id,key))')
    c.execute('CREATE TABLE IF NOT EXISTS state_chats(book_id TEXT, chat_id TEXT, seq INTEGER, value TEXT, PRIMARY KEY(book_id,chat_id))')
    c.execute('CREATE TABLE IF NOT EXISTS state_messages(book_id TEXT, chat_id TEXT, message_id TEXT, seq INTEGER, value TEXT, PRIMARY KEY(book_id,chat_id,message_id))')
    c.execute('CREATE TABLE IF NOT EXISTS state_clients(book_id TEXT, client TEXT, seq INTEGER, closed INTEGER, PRIMARY KEY(book_id,client))')
    for ident,raw in c.execute('SELECT id,state FROM books WHERE id NOT IN (SELECT book_id FROM state_heads)').fetchall():replace(c,ident,json.loads(raw))

def replace(c,ident,state,close_client=None):
    if not isinstance(state,dict) or not isinstance(state.get('annotations'),list):raise ValueError('阅读记录格式不正确')
    if not c.execute('SELECT 1 FROM books WHERE id=?',(ident,)).fetchone():raise ValueError('书籍不存在')
    for table in ('state_fields','state_chats','state_messages'):c.execute(f'DELETE FROM {table} WHERE book_id=?',(ident,))
    for key,value in state.items():
        if key!='chats':c.execute('INSERT INTO state_fields VALUES(?,?,?)',(ident,key,encode(value)))
    for i,chat in enumerate(state.get('chats',[])):
        meta={k:v for k,v in chat.items() if k!='messages'}
        c.execute('INSERT INTO state_chats VALUES(?,?,?,?)',(ident,chat['id'],i,encode(meta)))
        for j,msg in enumerate(chat.get('messages',[])):c.execute('INSERT INTO state_messages VALUES(?,?,?,?,?)',(ident,chat['id'],msg['id'],j,encode(msg)))
    # Keep absence vs an empty chat list compatible with legacy imports.
    if 'chats' in state:c.execute('INSERT INTO state_fields VALUES(?,?,?)',(ident,'chats','[]'))
    c.execute('INSERT OR IGNORE INTO state_heads VALUES(?)',(ident,))
    if close_client:c.execute('INSERT INTO state_clients VALUES(?,?,0,1) ON CONFLICT(book_id,client) DO UPDATE SET closed=1',(ident,close_client))

def read(c,ident):
    state={k:json.loads(v) for k,v in c.execute('SELECT key,value FROM state_fields WHERE book_id=?',(ident,))}
    if 'chats' in state:
        chats=[];by_id={}
        for chat_id,raw in c.execute('SELECT chat_id,value FROM state_chats WHERE book_id=? ORDER BY seq',(ident,)):
            chat=json.loads(raw);chat['messages']=[];by_id[chat_id]=chat;chats.append(chat)
        for chat_id,raw in c.execute('SELECT chat_id,value FROM state_messages WHERE book_id=? ORDER BY chat_id,seq',(ident,)):
            if chat_id in by_id:by_id[chat_id]['messages'].append(json.loads(raw))
        state['chats']=chats
    return state

def patch(c,body):
    ident=body.get('id');client=body.get('client');seq=body.get('seq')
    if not isinstance(client,str) or not 1<=len(client)<=100 or type(seq) is not int or seq<1:raise ValueError('保存请求标识不正确')
    if not c.execute('SELECT 1 FROM books WHERE id=?',(ident,)).fetchone():raise ValueError('书籍不存在')
    prior=c.execute('SELECT seq,closed FROM state_clients WHERE book_id=? AND client=?',(ident,client)).fetchone()
    if prior and (prior[1] or prior[0]>=seq):return
    fields=body.get('fields',{});chats=body.get('chats',[]);messages=body.get('messages',[])
    if not isinstance(fields,dict) or set(fields)-{'position','font','annotations','reading','activeChat','ai'}:raise ValueError('保存字段不正确')
    if 'annotations' in fields and not isinstance(fields['annotations'],list):raise ValueError('笔记格式不正确')
    if not isinstance(chats,list) or not isinstance(messages,list) or len(chats)>10000 or len(messages)>50000:raise ValueError('对话格式不正确')
    for key,value in fields.items():c.execute('INSERT INTO state_fields VALUES(?,?,?) ON CONFLICT(book_id,key) DO UPDATE SET value=excluded.value',(ident,key,encode(value)))
    for chat in chats:
        cid=chat.get('id');data=chat.get('data');index=chat.get('index')
        if not isinstance(cid,str) or not cid or len(cid)>100 or not isinstance(data,dict) or data.get('id')!=cid or 'messages' in data or type(index) is not int or index<0:raise ValueError('对话元数据不正确')
        c.execute('INSERT INTO state_fields VALUES(?,?,?) ON CONFLICT(book_id,key) DO NOTHING',(ident,'chats','[]'))
        c.execute('INSERT INTO state_chats VALUES(?,?,?,?) ON CONFLICT(book_id,chat_id) DO UPDATE SET seq=excluded.seq,value=excluded.value',(ident,cid,index,encode(data)))
    for msg in messages:
        cid=msg.get('chatId');mid=msg.get('id');data=msg.get('data');index=msg.get('index')
        if not isinstance(mid,str) or not mid or len(mid)>100 or not isinstance(data,dict) or data.get('id')!=mid or data.get('role') not in ('user','assistant') or type(index) is not int or index<0:raise ValueError('消息格式不正确')
        if not c.execute('SELECT 1 FROM state_chats WHERE book_id=? AND chat_id=?',(ident,cid)).fetchone():raise ValueError('对话不存在')
        c.execute('INSERT INTO state_messages VALUES(?,?,?,?,?) ON CONFLICT(book_id,chat_id,message_id) DO UPDATE SET seq=excluded.seq,value=excluded.value',(ident,cid,mid,index,encode(data)))
    c.execute('INSERT INTO state_clients VALUES(?,?,?,0) ON CONFLICT(book_id,client) DO UPDATE SET seq=excluded.seq',(ident,client,seq))
