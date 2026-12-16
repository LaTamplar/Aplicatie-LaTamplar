'use strict';
// Small estimate documents normally use Web Storage. Its quota is independent of
// the IndexedDB quota. Keep a durable overflow store without evicting user data.
window.createEstimateStorage=function(){
  const overflow=new Map(),dirty=new Map();
  let db,job,error,ready=false,channel;
  const signal=()=>window.dispatchEvent(new Event('atelier-estimate-storage'));
  function open(){
    if(db)return Promise.resolve(db);
    return new Promise((resolve,reject)=>{
      const req=indexedDB.open('atelier-devize-text',1);
      req.onupgradeneeded=()=>req.result.createObjectStore('overflow');
      req.onerror=()=>reject(req.error);
      req.onsuccess=()=>{
        const connection=req.result;
        const forget=()=>{if(db===connection)db=null;};
        connection.onversionchange=()=>{connection.close();forget();};
        connection.onclose=forget;
        db=connection;
        resolve(connection);
      };
    });
  }
  async function overflowTransaction(mode,run){
    for(let attempt=0;attempt<2;attempt++){
      let database;
      try{
        database=await open();
        return await new Promise((resolve,reject)=>{
          const tx=database.transaction('overflow',mode);
          let result,failure;
          tx.oncomplete=()=>resolve(result);
          tx.onerror=e=>{failure=e.target?.error||tx.error;};
          tx.onabort=()=>reject(failure||tx.error||new DOMException('Salvare întreruptă.','AbortError'));
          try{result=run(tx.objectStore('overflow'));}
          catch(error){try{tx.abort();}catch{}reject(error);}
        });
      }catch(error){
        if(!['InvalidStateError','UnknownError','AbortError'].includes(error?.name))throw error;
        if(db===database){db=null;try{database?.close();}catch{}}
        if(attempt)throw error;
      }
    }
  }
  async function load(){
    const loaded=await overflowTransaction('readonly',os=>{
      const rows=new Map(),cursor=os.openCursor();
      cursor.onsuccess=()=>{const row=cursor.result;if(row){rows.set(row.key,row.value);row.continue();}};
      return rows;
    });
    for(const [k,v] of loaded)if(!dirty.has(k))overflow.set(k,v);
    ready=true;
  }
  const startup=load().catch(e=>{error=e;});
  try{
    channel=new BroadcastChannel('atelier-devize-overflow-v1');
    channel.onmessage=async e=>{
      await startup;
      for(const [k,v] of e.data)if(!dirty.has(k)){
        if(v==null)overflow.delete(k);else overflow.set(k,v);
      }
      window.dispatchEvent(new Event('atelier-estimate-external'));
    };
  }catch{}
  async function write(){
    await startup;
    if(!ready)await load();
    while(dirty.size){
      const batch=await overflowTransaction('readwrite',os=>{
        const entries=[...dirty];
        for(const [k,v] of entries){if(v==null)os.delete(k);else os.put(v,k);}
        return entries;
      });
      for(const [k,v] of batch){
        if(dirty.get(k)!==v)continue;
        dirty.delete(k);
        if(v==null)overflow.delete(k);
      }
      channel?.postMessage(batch);
    }
    error=null;
  }
  function queue(){
    if(!job)job=write().catch(e=>{error=e;}).finally(()=>{job=null;signal();});
    return job;
  }
  async function flush(){
    await startup;
    if(dirty.size||job||error||!ready)await queue();
    if(error)throw error;
    if(dirty.size)await flush();
  }
  function setItem(k,v){
    if(!overflow.has(k)){
      try{localStorage.setItem(k,v);return;}
      catch(e){if(e.name!=='QuotaExceededError')throw e;}
    }
    overflow.set(k,v);dirty.set(k,v);queue();
  }
  function removeItem(k){
    localStorage.removeItem(k);
    if(overflow.has(k)){overflow.set(k,null);dirty.set(k,null);queue();}
  }
  function getItem(k){return overflow.has(k)?overflow.get(k):localStorage.getItem(k);}
  const keys=()=>[...new Set([...Object.keys(localStorage),...overflow.keys()])].filter(k=>overflow.get(k)!==null);
  return {startup,flush,getItem,setItem,removeItem,keys,get ready(){return ready;},
    get writing(){return !!dirty.size;},get error(){return error;}};
};

// Devize · Firebase per account. Keep the existing local document and media stores
// usable offline. Only the small index is live. Files are immutable until publication.
window.createEstimateSync=function({readList,files,storage,light,restoreLight,frameKeys,framesFrom,framePatch,key,editing,view,changed,status,validate}){
  const ownerKey='atelier:estimate-owner:',account=()=>window.atelierEstimateAccount?.()||null;
  const installs=new Set(),waiting=new Set();
  let edits=0;
  const validId=id=>typeof id==='string'&&/^[\w-]{1,125}$/.test(id)&&!Object.hasOwn(Object.prototype,id);
  function own(id){
    const raw=storage.getItem(ownerKey+id);
    if(raw===null)return {};
    let state;
    try{state=JSON.parse(raw);}catch{throw Error('BAD_OWNER');}
    if(!state||typeof state.uid!=='string'||!state.uid||
        (state.remove!==undefined&&typeof state.remove!=='boolean'))throw Error('BAD_OWNER');
    return state;
  }
  const owner=(id,data)=>storage.setItem(ownerKey+id,JSON.stringify(data));
  const rawOf=id=>storage.getItem(key+id);
  const stamp=raw=>raw?JSON.parse(raw).updated||1:0;
  const mediaVersion=card=>card?.revision||(card?.thumb||card?.count?'legacy':'');
  const accountId=()=>account()?.uid||'';
  function allowed(id){
    const uid=accountId(),state=own(id);
    return !state.remove&&(!uid||!state.uid||state.uid===uid);
  }
  function claim(id,uid=accountId()){
    if(!uid)return;
    const state=own(id);
    if(state.uid&&state.uid!==uid)throw Error('Cont schimbat');
    if(!state.uid)owner(id,{...state,uid});
  }
  function localDelete(id){
    claim(id);
    const state=own(id);
    if(state.uid)owner(id,{...state,remove:true});
    mark(id);
  }
  let session=null,timer,running=null,requested=0,retry=3000,unsubscribe=null;
  let message='',busy=false,checked=false,pending=false,progress='',lastSignal='',notice='';
  function draw(){
    const connected=!!accountId(),offline=navigator.onLine===false;
    let text=!connected?'Salvat pe acest dispozitiv':offline?'Salvat local · offline':
      message||progress||(busy?'Se sincronizează…':pending||!checked?'Salvat local · sincronizare în așteptare':
      'Sincronizat');
    if(connected&&!offline&&waiting.size&&!busy&&!message)text='Actualizare disponibilă · revino la lista de devize';
    const issue=storage.error?'Salvarea locală a eșuat. Păstrează aplicația deschisă și verifică spațiul disponibil.':'';
    if(issue)text=issue;
    else if(storage.writing)text='Se salvează pe dispozitiv…';
    else if(session?.streaming&&!busy&&!message&&!pending)text=offline?'Offline · fișierele mari necesită internet':'Devize sincronizate · unele fișiere sunt disponibile online';
    status({text,error:issue||message,notice,connected,busy,pending:pending||storage.writing});
    window.dispatchEvent(new CustomEvent('atelier-estimates-status'));
  }
  function schedule(delay=1600){
    requested++;
    clearTimeout(timer);
    if(accountId()&&navigator.onLine!==false&&!document.hidden)timer=setTimeout(()=>{timer=null;sync();},delay);
  }
  function mark(id){
    edits++;pending=true;message='';schedule(2200);draw();
  }
  function sessionGuard(s){
    if(session!==s||s.uid!==accountId())throw Error('ACCOUNT_CHANGED');
    if(navigator.onLine===false||document.hidden)throw Error('PAUSED');
  }
  function checkWork(s){
    sessionGuard(s);
    if(window.atelierIsWriting?.()||document.getElementById('atelierModels')?.open)throw Error('PAUSED');
  }
  const pointerEqual=(a,b)=>a?.hash===b?.hash;
  const token=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
  const hash=async data=>{
    const bytes=typeof data==='string'?new TextEncoder().encode(data):data;
    const value=await crypto.subtle.digest('SHA-256',bytes);
    return Array.from(new Uint8Array(value),v=>v.toString(16).padStart(2,'0')).join('');
  };
  const b64=blob=>new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(reader.result.split(',')[1]);
    reader.onerror=()=>reject(reader.error);
    reader.readAsDataURL(blob);
  });
  const piece=(s,ref,i)=>s.chunks.doc('dv1-'+ref.token+'-'+i);
  function checkRef(ref){
    if(!ref||!/^[a-f0-9]{32}$/.test(ref.token)||!Number.isInteger(ref.count)||ref.count<1||ref.count>2048||
      !/^[a-f0-9]{64}$/.test(ref.hash))throw Error('INCOMPLETE');
  }
  // Small batches bound transient memory while transferring GLBs on tablets.
  async function put(s,value){
    const binary=value instanceof Blob,length=binary?value.size:value.length;
    const size=binary?330000:440000;
    const ref={token:token(),count:Math.max(1,Math.ceil(length/size))},hashes=[];
    for(let i=0;i<ref.count;){
      checkWork(s);
      const batch=s.db.batch();
      for(let j=0;j<4&&i<ref.count;j++,i++){
        let data=value.slice(i*size,(i+1)*size);
        if(binary)data=await b64(data);
        hashes.push(await hash(data));
        batch.set(piece(s,ref,i),{data,updatedAt:new Date().toISOString()});
      }
      sessionGuard(s);await batch.commit();
    }
    ref.hash=await hash(hashes.join(':'));
    return ref;
  }
  async function get(s,ref,binary=false){
    checkRef(ref);
    const parts=[],hashes=[];
    for(let i=0;i<ref.count;i+=4){
      checkWork(s);
      const chunks=await Promise.all(Array.from({length:Math.min(4,ref.count-i)},(_,k)=>piece(s,ref,i+k).get({source:'server'})));
      for(const chunk of chunks){
        const data=chunk.data()?.data;
        if(!chunk.exists||typeof data!=='string')throw Error('INCOMPLETE');
        hashes.push(await hash(data));
        if(binary){
          const bytes=atob(data),part=new Uint8Array(bytes.length);
          for(let j=0;j<bytes.length;j++)part[j]=bytes.charCodeAt(j);
          parts.push(part);
        }else parts.push(data);
      }
    }
    if(await hash(hashes.join(':'))!==ref.hash)throw Error('INCOMPLETE');
    return binary?new Blob(parts,{type:'image/jpeg'}):parts.join('');
  }
  const putJson=(s,v)=>put(s,new Blob([JSON.stringify(v)]));
  const getJson=async(s,r)=>JSON.parse(await (await get(s,r,true)).text());
  async function putMedia(s,id,version,base){
    const current=await files(id,[...frameKeys,'models']);
    const {frames,active,card}=framesFrom(current),models=current.models||[];
    if(mediaVersion(card)!==version)throw Error('RETRY');
    if((card?.count||0)!==models.length||card?.thumb&&!frames.length)throw Error('INCOMPLETE');
    if(!frames.length&&!models.length)return null;
    const previous=base?await getJson(s,base):null;
    const out={frames:[],models:[],active:active?.id};
    for(const {blob,...info} of frames){
      if(!(blob instanceof Blob)||!blob.size)throw Error('INCOMPLETE');
      const old=previous?.frames.find(f=>f.id===info.id);
      const file=old?.file||await put(s,blob);
      out.frames.push({...info,file});
    }
    for(const {dataUrl,cloudFile,cloudOwner,...info} of models){
      if(!dataUrl&&!cloudFile)throw Error('INCOMPLETE');
      if(cloudFile){checkRef(cloudFile);if(cloudOwner!==s.uid)throw Error('ACCOUNT_CHANGED');}
      const old=previous?.models.find(m=>m.id===info.id);
      const file=old?.file||cloudFile||await put(s,dataUrl);
      out.models.push({...info,file});
    }
    return putJson(s,out);
  }
  function verifyModel(dataUrl){
    if(typeof dataUrl!=='string'||!/^data:[^,]*;base64,/.test(dataUrl))throw Error('INCOMPLETE');
    return dataUrl;
  }
  async function getMedia(s,ref,id,base,version,includePhotos=true){
    const data=ref?await getJson(s,ref):{frames:[],models:[]};
    const frames=[],models=[];
    const reuse=ref&&base&&version===base.media&&base.m&&!light(id);
    const old=reuse?await files(id,[...frameKeys,'models']):null;
    const local=old?framesFrom(old).frames:[];
    for(const {file,...info} of includePhotos?data.frames:[]){
      const blob=local.find(f=>f.id===info.id)?.blob||await get(s,file,true);
      if(!blob.size||!/^data:image\/(jpeg|png|webp);base64,/.test(info.thumb))throw Error('INCOMPLETE');
      frames.push({...info,blob});
    }
    for(const {file,cloudFile,cloudOwner,dataUrl:unused,...info} of data.models){
      checkRef(file);
      const cached=old?.models?.find(m=>m.id===info.id);
      // First sync on iPad transfers the quote, its gallery and model references.
      // Keep geometry that is already available offline. Fetch the rest on open.
      const defer=/iPad|iPhone|iPod/.test(navigator.userAgent)||
        (navigator.maxTouchPoints>1&&/Mac/.test(navigator.platform))||!id;
      if(!cached?.dataUrl&&defer)models.push({...info,cloudFile:file,cloudOwner:s.uid});
      else models.push({...info,dataUrl:verifyModel(cached?.dataUrl||await get(s,file))});
    }
    const patch=framePatch(frames,frames.find(f=>f.id===data.active),{count:models.length,ids:models.map(m=>m.id)});
    patch.card.onlineModels=models.some(m=>m.cloudFile);
    return {...patch,models:models.length?models:null};
  }
  function forUser(uid){
    if(navigator.onLine===false)throw Error('Conectează-te la internet pentru a descărca fișierele din deviz.');
    if(!session||session.uid!==uid||accountId()!==uid)throw Error('Conectează contul Google al devizului pentru a descărca fișierele.');
    return session;
  }
  async function stream(base,photos){
    const s=forUser(base.uid);
    const patch=await getMedia(s,base.m,null,null,null,photos);
    sessionGuard(s);
    return patch;
  }
  async function hydrateModels(id,models){
    if(!models.some(m=>m.cloudFile))return models;
    const full=[];
    for(const {cloudOwner,cloudFile,...model} of models){
      if(cloudFile){
        const s=forUser(cloudOwner);
        model.dataUrl=verifyModel(await get(s,cloudFile));
        sessionGuard(s);
      }
      full.push(model);
    }
    if(!light(id)){
      try{
        await files(id,['card','models'],current=>{
          if(JSON.stringify(current.models?.map(m=>m.id))!==JSON.stringify(full.map(m=>m.id)))return;
          return {models:full,card:{...current.card,onlineModels:false},cacheOnly:true};
        });
      }catch(e){if(e?.name!=='QuotaExceededError')throw e;}
    }
    return full;
  }
  // Publish one pointer only after every part has reached the server. Retries compare
  // the exact base revision, never the clocks on two devices.
  async function commit(s,id,remote,next){
    sessionGuard(s);
    await s.db.runTransaction(async tx=>{
      const snapshot=await tx.get(s.index),entries=snapshot.data()?.entries||{};
      sessionGuard(s);
      if(entries[id]?.rev!==remote?.rev)throw Error('RETRY');
      tx.set(s.index,{version:1,entries:{...entries,[id]:next}});
    });
  }

  function protect(id){
    if(view(id)||installs.has(id)){waiting.add(id);return false;}
    return true;
  }
  // An interrupted download can finish the localStorage write after a restart.
  // Leave the journal in IndexedDB until both halves are durable.
  async function finish(s,id,stage){
    sessionGuard(s);
    const raw=rawOf(id);
    if(raw===stage.before||raw===stage.after){
      if(stage.after===null)storage.removeItem(key+id);
      else storage.setItem(key+id,stage.after);
    }else if(raw!==null&&stage.after!==null){
      // A second tab changed the text mid-install. Keep it as a new local edit.
      const copy=JSON.parse(raw);
      copy.updated=Math.max(Date.now(),stage.base.stamp+1);
      storage.setItem(key+id,JSON.stringify(copy));
    }
    await storage.flush();
    await files(id,['stage'],current=>current.stage?.token===stage.token?{stage:null}:null);
    await storage.flush();changed();waiting.delete(id);
  }
  async function install(s,id,remote,base,raw,version,{text,media}){
    if(!protect(id))return;
    let after=raw,patch={};
    const deleting=remote.deleted;
    if(deleting){
      after=null;patch={gallery:null,view:null,photo:null,models:null,card:null};
    }else{
      if(text){
        const downloaded=await getJson(s,remote.d);
        if(!validate(downloaded,id))throw Error('INCOMPLETE');
        after=JSON.stringify(downloaded);
      }
      if(media&&(!base||!raw||!pointerEqual(remote.m,base.m)||version!==base.media))patch=await getMedia(s,remote.m,id,base,version);
    }
    sessionGuard(s);
    if(!protect(id))return;
    installs.add(id);
    try{
      const receipt={...remote,uid:s.uid,stamp:text?stamp(after):base?.stamp||0,media:media?('card' in patch?mediaVersion(patch.card):version):base?.media||''};
      const stage={token:token(),before:raw,after,base:receipt};
      await files(id,['card','base'],current=>{
        sessionGuard(s);
        if(view(id)||rawOf(id)!==raw||own(id).remove||mediaVersion(current.card)!==version||current.base?.rev!==base?.rev)throw Error('RETRY');
        return {...patch,base:receipt,stage,intent:null};
      });
      await finish(s,id,stage);
      if(!text||!media){edits++;schedule(300);}
    }finally{installs.delete(id);}
  }
  async function preserve(s,id,raw,version,base){
    const copy=JSON.parse(raw);
    const forkId='copy-'+(await hash(JSON.stringify([id,base?.rev||'',raw,version]))).slice(0,32);
    if(rawOf(forkId))return;
    // A second version is for review, not a second order.
    if(copy.clientDecision==='accepted')copy.clientDecision='pending';
    copy.id=forkId;copy.title=(copy.title||'Deviz')+' (copie din conflict)';
    claim(forkId,s.uid);
    await files(id,[...frameKeys,'models'],data=>{
      sessionGuard(s);
      if(rawOf(id)!==raw||mediaVersion(data.card)!==version)throw Error('RETRY');
      return data;
    },forkId);
    sessionGuard(s);
    storage.setItem(key+forkId,JSON.stringify(copy));
    notice='Am păstrat ambele versiuni ale unui deviz modificat pe două dispozitive.';
    await storage.flush();changed();mark(forkId);
  }
  async function accept(s,id,receipt){
    sessionGuard(s);
    await files(id,['intent'],({intent})=>intent?.rev===receipt.rev?{base:receipt,intent:null}:null);
  }
  // Timestamps differ when two devices enter the same values offline.
  // Compare all actual fields, including labor, links and the client offer.
  function content({updated,rows,...quote}){
    // Object field order is irrelevant, but the order of rows, links and
    // descriptions is part of the estimate and must survive a real conflict.
    return JSON.stringify({...quote,rows:rows.map(({priceUpdated,...row})=>row)},(_,value)=>{
      if(!value||typeof value!=='object'||Array.isArray(value))return value;
      return Object.fromEntries(Object.keys(value).sort().map(key=>[key,value[key]]));
    });
  }
  async function reconcile(s,id,remote){
    checkWork(s);
    if(!validId(id))throw Error('INCOMPLETE');
    const ownerInfo=own(id);
    if(ownerInfo.uid&&ownerInfo.uid!==s.uid)return;
    const initial=rawOf(id);
    if(!initial&&remote?.deleted&&!ownerInfo.remove)return;
    claim(id,s.uid);
    await storage.flush();
    let {base,card,intent,stage}=await files(id,['base','card','intent','stage']);
    sessionGuard(s);
    if(base&&base.uid!==s.uid)throw Error('ACCOUNT_CHANGED');
    if(stage){
      if(!protect(id))return;
      await finish(s,id,stage);
    }
    if(intent&&intent.uid===s.uid&&intent.rev===remote?.rev){
      await accept(s,id,intent);base=intent;
    }
    let raw=rawOf(id);
    if(own(id).remove){
      if(!remote||remote.deleted||remote.rev===base?.rev){
        if(remote&&!remote.deleted)await commit(s,id,remote,{rev:token(),deleted:true});
        sessionGuard(s);
        storage.removeItem(key+id);
        await files(id,[],()=>({gallery:null,view:null,photo:null,models:null,card:null,base:null,intent:null,stage:null}));
        storage.removeItem(ownerKey+id);
        changed();return;
      }
      // A version the deleting device never saw wins over a stale delete.
      owner(id,{uid:s.uid});storage.removeItem(key+id);raw=null;
      notice='Un deviz modificat pe alt dispozitiv după ultima sincronizare a fost păstrat.';
    }
    const version=mediaVersion(card);
    if(!raw){
      if(remote&&!remote.deleted)await install(s,id,remote,base,raw,version,{text:true,media:true});
      return;
    }
    const local=JSON.parse(raw);
    if(!validate(local,id))throw Error('INCOMPLETE');
    const dirtyText=!base||base.stamp!==stamp(raw);
    const dirtyMedia=!base||base.media!==version;
    if(remote?.rev!==base?.rev&&remote){
      if(!protect(id))return;
      const text=remote.deleted||!base||!pointerEqual(remote.d,base.d);
      const media=remote.deleted||!base||!pointerEqual(remote.m,base.m);
      const sameText=dirtyText&&text&&!remote.deleted&&content(await getJson(s,remote.d))===content(local);
      const sameMedia=dirtyMedia&&media&&!version&&(!remote.m||!base);
      const conflict=(dirtyText&&text&&!sameText)||(dirtyMedia&&media&&!sameMedia);
      if(conflict)await preserve(s,id,raw,version,base);
      if(conflict||remote.deleted)return install(s,id,remote,base,raw,version,{text:true,media:true});
      // Non-overlapping changes (for example local prices and a new remote
      // image) can advance independently without a conflict copy.
      return install(s,id,remote,base,raw,version,{text:text||!dirtyText,media:media||!dirtyMedia});
    }
    if(remote&&!dirtyText&&!dirtyMedia)return;
    const d=!remote||dirtyText?await putJson(s,local):remote.d;
    const m=!remote||dirtyMedia?await putMedia(s,id,version,remote?.m):remote.m;
    const next={rev:token(),d,m};
    const receipt={...next,uid:s.uid,stamp:stamp(raw),media:version};
    await files(id,['card','base'],current=>{
      sessionGuard(s);
      if(own(id).remove||rawOf(id)!==raw||mediaVersion(current.card)!==version||current.base?.rev!==base?.rev)throw Error('RETRY');
      return {intent:receipt};
    });
    await storage.flush();
    await commit(s,id,remote,next);
    await accept(s,id,receipt);
  }
  function friendly(err){
    if(err?.code==='permission-denied')return 'Acces refuzat la sincronizarea devizelor. Verifică contul.';
    if(err?.name==='QuotaExceededError')return 'Nu pot salva local. Eliberează spațiu pe dispozitiv, apoi reîncearcă din „Cont și sincronizare”.';
    if(err?.message==='BAD_OWNER')return 'Nu pot verifica proprietarul unui deviz local. L-am păstrat separat și continui sincronizarea celorlalte devize.';
    if(err?.message==='INCOMPLETE')return 'Deviz incomplet la transfer. Reîncerc automat.';
    if(err?.code==='resource-exhausted')return 'Limită de transfer atinsă. Sincronizarea va reîncerca.';
    return 'Sincronizare devize întreruptă. Reîncerc automat.';
  }

  async function pass(s){
    checkWork(s);
    await storage.flush();
    const snapshot=await s.index.get({source:'server'});
    checkWork(s);
    const entries=snapshot.data()?.entries||{};
    const local=readList().map(row=>row.item.id);
    const deleted=[],invalid=new Set();
    let error=null,n=0;
    for(const k of storage.keys()){
      if(!k.startsWith(ownerKey))continue;
      const id=k.slice(ownerKey.length);
      try{
        const state=own(id);
        if(state.uid===s.uid&&state.remove)deleted.push(id);
      }catch(err){
        if(err.message!=='BAD_OWNER')throw err;
        // Never reassign or remove a document when its owner cannot be verified.
        invalid.add(id);error=err;
      }
    }
    const ids=new Set([...deleted,...local,...Object.keys(entries)]);
    for(const id of waiting)if(!view(id))waiting.delete(id);
    const targets=[...ids].filter(id=>!invalid.has(id)&&(!entries[id]?.deleted||rawOf(id)||own(id).remove));
    for(const id of targets){
      checkWork(s);
      try{
        if(!checked&&targets.length>1){progress='Se verifică devizele · '+(++n)+' / '+targets.length;draw();}
        await reconcile(s,id,entries[id]);
        if(!view(id))waiting.delete(id);
      }catch(err){
        if(['ACCOUNT_CHANGED','PAUSED'].includes(err.message))throw err;
        if(!error||error.message==='RETRY')error=err;
      }
    }
    await storage.flush();
    if(s.restore){
      s.restore=false;
      for(const id of targets){
        if(!light(id)||!allowed(id)||view(id))continue;
        checkWork(s);
        try{await restoreLight(id);}catch(e){if(e?.name!=='QuotaExceededError')throw e;}
      }
    }
    if(error)throw error;
    s.streaming=targets.some(id=>allowed(id)&&light(id)?.base?.m);
  }
  async function sync(){
    if(!session||!accountId()||document.hidden||navigator.onLine===false){draw();return false;}
    if(running)return running;
    clearTimeout(timer);timer=null;
    const s=session,round=requested,editRound=edits;
    const run=async()=>{
      try{
        busy=true;progress='';draw();
        if(navigator.locks?.request)await navigator.locks.request('atelier:estimates:'+s.uid,()=>pass(s));
        else await pass(s);
        sessionGuard(s);
        checked=true;message='';retry=3000;
        pending=editRound!==edits||waiting.size>0;
        
        return !pending;
      }catch(err){
        if(s!==session)return false;
        pending=true;
        const paused=err.message==='PAUSED',stale=err.message==='RETRY';
        if(!paused&&!stale){message=friendly(err);console.warn('Devize · sincronizare',err.code||err.name);}
        schedule(stale?650:paused?6000:retry);
        if(!paused&&!stale)retry=Math.min(120000,retry*2);
        return false;
      }finally{
        if(s===session){
          busy=false;progress='';running=null;draw();
          if(round!==requested&&!timer)schedule(600);
        }
      }
    };
    running=run();
    return running;
  }
  async function manual(){
    if(!accountId())return false;
    if(running)await running;
    if(session)session.restore=true;
    const completed=await sync();
    if(!completed&&pending&&!message&&!waiting.size&&timer&&retry===3000)return sync();
    return completed;
  }
  function connect(){
    const a=account();
    if(session&&a&&a.uid===session.uid&&a.db===session.db)return;
    unsubscribe?.();unsubscribe=null;
    clearTimeout(timer);timer=null;
    session=null;running=null;waiting.clear();
    checked=busy=false;pending=!!a;message=progress=notice=lastSignal='';
    if(!a){draw();return;}
    const s=session={...a,index:a.root.collection('state').doc('estimatesV1'),chunks:a.root.collection('chunks')};
    try{
      if(storage.ready)for(const {item} of readList())claim(item.id,a.uid);
      changed();
      unsubscribe=s.index.onSnapshot(snapshot=>{
        if(s!==session||snapshot.metadata?.fromCache||snapshot.metadata?.hasPendingWrites)return;
        const signal=JSON.stringify(Object.entries(snapshot.data()?.entries||{}).map(([id,e])=>[id,e.rev]));
        if(signal===lastSignal)return;
        lastSignal=signal;schedule(700);
      },err=>{if(session===s){message=friendly(err);pending=true;schedule(6000);draw();}});
    }catch(err){message=friendly(err);}
    draw();schedule(600);
  }
  window.addEventListener('atelier-estimates-account',connect);
  window.addEventListener('online',()=>schedule(500));
  window.addEventListener('offline',draw);
  window.addEventListener('pageshow',()=>schedule(900));
  window.addEventListener('storage',e=>{
    if(e.key?.startsWith(key)){schedule(1800);changed();}
  });
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)schedule(450);});
  window.addEventListener('atelier-editor-idle',()=>{if(pending)schedule(900);});
  window.addEventListener('atelier-estimate-storage',draw);
  window.addEventListener('atelier-estimate-external',()=>{changed();schedule(500);});
  storage.startup.then(()=>{changed();draw();});
  const api={allowed,claim,stream,hydrateModels,remove:localDelete,mark,blocked:id=>installs.has(id),sync:manual,
    get busy(){return busy;},get waiting(){return waiting.size>0;},get streaming(){return !!session?.streaming;},
    get pending(){return busy||pending||storage.writing;},get error(){return storage.error?friendly(storage.error):message;},
    refresh(){draw();if(waiting.size||!checked)schedule(400);},
    get editing(){return editing();},get count(){return readList().length;}};
  queueMicrotask(connect);
  return api;
};

