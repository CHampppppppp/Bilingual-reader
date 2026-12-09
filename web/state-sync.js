(()=>{
 function create({send,status=()=>{}}){
  let id,source,client,seq=0,pending=new Map(),ack=new Map(),flight=null,scheduled=false,waiters=[];
  const key=(kind,a,b)=>JSON.stringify([kind,a,b]);
  function put(k,item){const raw=JSON.stringify(item);if(raw===ack.get(k)&&!pending.has(k)&&!flight?.has(k))return;pending.set(k,{item:JSON.parse(raw),raw})}
  function field(name){if(Object.hasOwn(source,name))put(key('field',name),{kind:'field',name,value:source[name]})}
  function chat(c,index,all=false,messageIds=[]){
   const {messages,...data}=c;put(key('chat',c.id),{kind:'chat',id:c.id,index,data});
   const wanted=new Set(messageIds);messages.forEach((msg,i)=>{if(all||wanted.has(msg.id))put(key('message',c.id,msg.id),{kind:'message',chatId:c.id,id:msg.id,index:i,data:msg})});
  }
  function collect(scope='all'){
   if(!source)return;
   if(scope==='all'){for(const name of ['position','font','annotations','reading','activeChat','ai'])field(name);source.chats?.forEach((c,i)=>chat(c,i,true))}
   else if(typeof scope==='string')field(scope);
   else if(Array.isArray(scope))scope.forEach(field);
   else {field('activeChat');const i=source.chats.findIndex(c=>c.id===scope.chatId);if(i>=0)chat(source.chats[i],i,false,scope.messages||[])}
  }
  function packet(batch){const body={id,client,seq:++seq,fields:{},chats:[],messages:[]};for(const {item} of batch.values()){const {kind,...data}=item;if(kind==='field')body.fields[data.name]=data.value;else body[kind==='chat'?'chats':'messages'].push(data)}return body}
  function settle(error){const list=waiters;waiters=[];for(const w of list)error?w.reject(error):w.resolve()}
  async function drain(){
   scheduled=false;if(flight)return;
   if(!pending.size){settle();return}
   flight=pending;pending=new Map();const batch=flight;status('saving');
   try{await send(packet(batch));for(const [k,v] of batch){ack.set(k,v.raw);if(pending.get(k)?.raw===v.raw)pending.delete(k)}flight=null;if(pending.size)queueMicrotask(drain);else{status('saved');settle()}}
   catch(e){flight=null;pending=new Map([...batch,...pending]);status('error',e);settle(e)}
  }
  return {
   bind(bookId,state){if(flight||pending.size)throw Error('上一份阅读记录尚未保存');id=bookId;source=state;client=crypto.randomUUID();seq=0;ack=new Map();collect();for(const [k,v] of pending)ack.set(k,v.raw);pending.clear()},
   save(scope='all'){if(!source)return Promise.resolve();collect(scope);const done=new Promise((resolve,reject)=>waiters.push({resolve,reject}));if(!scheduled&&!flight){scheduled=true;queueMicrotask(drain)}return done},
   collect, get client(){return client},
   async flush(){return this.save([])}
  };
 }
 window.ReaderStateSync={create};
})();
