// Paths belong to this browser only. They are never part of a document or its exports.
(() => {
  'use strict';
  const labels={pending:'În așteptare',accepted:'Se face',declined:'Nu se face'};
  const months=['Ianuarie','Februarie','Martie','Aprilie','Mai','Iunie','Iulie','August','Septembrie','Octombrie','Noiembrie','Decembrie'];
  const decision=value=>value==='accepted'||value==='declined'?value:'pending';
  const validMonth=value=>typeof value==='string'&&/^(?:19|20|21)\d\d-(?:0[1-9]|1[012])$/.test(value);
  const localDate=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Bucharest',year:'numeric',month:'2-digit',day:'2-digit'});
  function monthOf(stamp){
    if(!stamp)return '';
    const d=new Date(stamp);
    if(!Number.isFinite(d.getTime()))return '';
    const m=localDate.format(d).slice(0,7);
    return validMonth(m)?m:'';
  }
  const today=()=>monthOf(Date.now());
  const monthName=m=>validMonth(m)?months[Number(m.slice(5))-1]+' '+m.slice(0,4):'Fără dată';
  const paths={
    folder:'M3 6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 10h18',
    pending:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 7v5l3 2',
    accepted:'m4 12 5 5L20 6',declined:'M6 6l12 12M6 18 18 6',
    edit:'m4 20 4-1L20 7l-4-4L4 15ZM13 6l5 5',copy:'M9 8h11v13H9zM15 5V3H4v13h2',
    date:'M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM8 3v4m8-4v4M3 10h18',
    report:'M3 4v16h18M8 16v-5m5 5V6m5 10V9',arrow:'m9 6 6 6-6 6'
  };
  const icon=k=>'<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+paths[k]+'"/></svg>';
  const escape=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
  function popup(title,body,wide=false){
    const dialog=document.createElement('dialog');
    dialog.className='lt-order-dialog'+(wide?' lt-wide':'');
    dialog.setAttribute('aria-label',title);
    dialog.innerHTML='<header><h2>'+escape(title)+'</h2><button type="button" class="lt-close" aria-label="Închide">'+icon('declined')+'</button></header>'+body;
    dialog.querySelector('.lt-close').onclick=()=>dialog.close();
    dialog.onclose=()=>dialog.remove();
    document.body.append(dialog);dialog.showModal();
    return dialog;
  }
  const locations=new Map();
  let dbTask,channel;
  function database(){
    if(!dbTask)dbTask=new Promise((resolve,reject)=>{
      const req=indexedDB.open('atelier-local-folders',1);
      req.onupgradeneeded=()=>req.result.createObjectStore('folders');
      req.onerror=()=>reject(req.error);
      req.onsuccess=()=>{
        const db=req.result;
        db.onclose=()=>{dbTask=null;};
        db.onversionchange=()=>{dbTask=null;db.close();};
        resolve(db);
      };
    }).catch(e=>{dbTask=null;throw e;});
    return dbTask;
  }
  async function access(mode,fn){
    for(let i=0;i<2;i++){
      const db=await database();
      try{
        return await new Promise((resolve,reject)=>{
          const tx=db.transaction('folders',mode);
          tx.oncomplete=()=>resolve(request.result);
          tx.onabort=()=>reject(tx.error||Error('Salvare anulată'));
          const request=fn(tx.objectStore('folders'));
        });
      }catch(e){if(i||e.name!=='InvalidStateError')throw e;dbTask=null;}
    }
  }
  const windows=/Windows|Win32/i.test(navigator.userAgent+' '+navigator.platform);
  function clean(input){
    const v=input.trim().replace(/^"([^"]+)"$/,'$1');
    if(!v)return '';
    if(v.length<=2048&&/^https:\/\/drive\.google\.com\/(?:drive\/(?:u\/\d+\/)?folders\/|open\?id=)[\w-]+(?:[?&#][^\s]*)?$/i.test(v))return v;
    const path=v.replaceAll('/','\\').replace(/\\+$/,'');
    if(path.length>1024||!/^[a-z]:\\/i.test(path)||path.slice(3).split('\\').some(part=>!part||/[. ]$|[<>:"|?*\x00-\x1f]/.test(part)))return null;
    return path;
  }
  const driveLink=v=>typeof v==='string'&&/^https:/i.test(v)&&clean(v)===v;
  const webLinks=new Map();
  function openDrive(url){
    if(!driveLink(url))return;
    // Open synchronously from the click. A null result with noopener alone
    // would not distinguish a blocked window from a successful navigation.
    let tab;
    try{
      tab=window.open('about:blank','_blank');
      if(tab){tab.opener=null;tab.location.replace(url);return;}
    }catch{try{tab?.close();}catch{}}
    const dialog=popup('Dosar Google Drive','<div class="lt-order-form"><p class="lt-order-title">Browserul a blocat fereastra nouă. Poți deschide dosarul din linkul de mai jos.</p><a target="_blank" rel="noopener noreferrer">Deschide în Google Drive</a></div>');
    dialog.querySelector('a').href=url;
  }
  function openExplorer(path){
    if(!windows||!path||clean(path)!==path||driveLink(path))return;
    const code=btoa(String.fromCharCode(...new TextEncoder().encode(path))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
    location.href='latamplar-folder://open/'+code;
  }
  function linkedDrive(path,extra){
    return path&&extra?.path===path&&driveLink(extra.url)?extra.url:'';
  }
  function remember(key,path,url,button){
    if(path)locations.set(key,path);else locations.delete(key);
    if(url)webLinks.set(key,url);else webLinks.delete(key);
    updateButtons(key,button);
  }
  function openSaved(key){
    const path=locations.get(key);
    const url=webLinks.get(key)||(driveLink(path)?path:'');
    if(url)openDrive(url);
    else manage({key,title:path?.split('\\').pop()||'Dosar',folderOnly:true});
  }
  function updateButtons(key,button){
    const path=locations.get(key);
    for(const b of button?[button]:document.querySelectorAll('[data-lt-folder="'+CSS.escape(key)+'"]')){
      if(b.dataset.ltFolder!==key)continue;
      const card=b.closest('.lt-on-cover');
      b.hidden=!!card&&!path;
      if(!card)b.querySelector('span').textContent=path?'Dosar':'Adaugă dosar';
      b.setAttribute('aria-label',path?'Deschide dosarul':'Adaugă dosar');
      b.title=path?'Deschide dosarul · '+path:'';
    }
  }
  let batch;
  // A gallery render can request many keys. Use one read transaction per turn.
  async function read(key,button){
    const db=await database();
    if(!batch||batch.db!==db){
      batch=db.transaction('folders','readonly');
      queueMicrotask(()=>{batch=null;});
    }
    const [path,extra]=await Promise.all([key,'drive:'+key].map(id=>new Promise((resolve,reject)=>{
      const req=batch.objectStore('folders').get(id);
      req.onsuccess=()=>resolve(req.result);
      req.onerror=()=>reject(req.error);
    })));
    const url=linkedDrive(path,extra);
    remember(key,path,url,button);
    return {path:path||'',url};
  }
  try{
    channel=new BroadcastChannel('atelier-folders-local-v1');
    channel.onmessage=({data})=>{if(typeof data==='string')read(data).catch(()=>{});};
  }catch{}
  // The original path stays a string for backwards compatibility. Store
  // an optional web shortcut beside it in the same local transaction.
  async function write(key,path,original,url,priorUrl){
    let conflict=false;
    await access('readwrite',store=>{
      const req=store.get(key),extra=store.get('drive:'+key);
      extra.onsuccess=()=>{
        if((req.result||'')!==original||linkedDrive(req.result,extra.result)!==priorUrl){conflict=true;return;}
        if(path)store.put(path,key);else store.delete(key);
        if(url)store.put({path,url},'drive:'+key);else store.delete('drive:'+key);
      };
      return req;
    });
    if(conflict){await read(key);throw Error('Dosarul a fost schimbat în altă fereastră. Redeschide setările.');}
    remember(key,path,url);channel?.postMessage(key);
  }
  function tools({key,state,edit,card=false}){
    const bar=document.createElement('div'),status=decision(state);
    bar.className='lt-order-tools'+(card?' lt-on-cover':'');
    const estimate=key.startsWith('estimate:');
    if(estimate)bar.dataset.decision=status;
    bar.innerHTML=(estimate?'<button type="button" class="lt-choice" aria-label="Decizie și dosar · '+labels[status]+'" title="Decizie și dosar">'+icon(status)+'<span>'+labels[status]+'</span>'+icon('edit')+'</button>':'')+
      '<button class="lt-folder" type="button" aria-label="Deschide dosarul" hidden>'+icon('folder')+(card?'':'<span>Dosar</span>')+'</button>';
    const folder=bar.querySelector('.lt-folder');
    folder.dataset.ltFolder=key;
    folder.hidden=card&&!locations.get(key);
    bar.onclick=e=>{
      e.stopPropagation();
      if(e.target.closest('.lt-folder')&&locations.get(key))openSaved(key);
      else if(e.target.closest('button'))edit?.();
    };
    updateButtons(key,folder);
    read(key,folder).catch(()=>{});
    return bar;
  }
  function manage({key,state,title,month,save,legacy=false,autoMonth=false,folderOnly=false}){
    const initial=decision(state),estimate=month!==undefined;
    const dialog=popup(estimate?'Decizie și dosar':folderOnly?'Deschide dosarul':'Dosarul proiectului','<form class="lt-order-form"><p class="lt-order-title">'+escape(title)+'</p>'+
      (estimate?'<fieldset><legend>Decizia clientului</legend><div class="lt-options">'+Object.entries(labels).map(([v,name])=>
        '<label data-pick="'+v+'"><input type="radio" name="choice" value="'+v+'" '+(v===initial?'checked':'')+'>'+icon(v)+name+'</label>').join('')+'</div></fieldset>':'')+
      (estimate?'<div class="lt-month-field"><label>Luna devizului<select name="month" aria-label="Luna devizului">'+months.map((s,i)=>'<option value="'+String(i+1).padStart(2,'0')+'">'+s+'</option>').join('')+'</select></label><label>Anul<input name="year" type="number" inputmode="numeric" min="1900" max="2199" required aria-label="Anul devizului"></label></div><small data-explain></small>':'')+
      '<div class="lt-folder-field"><label for="lt-folder-path">'+icon('folder')+'Dosar pe acest dispozitiv</label>'+
      '<input id="lt-folder-path" name="folder" disabled type="text" maxlength="2048" placeholder="Cale Windows sau link Google Drive" autocomplete="off" spellcheck="false">'+
      '<div class="lt-folder-actions"><button type="button" data-try>'+icon('folder')+'Deschide</button><button type="button" data-copy>'+icon('copy')+'Copiază</button><button type="button" data-unlink>Desprinde</button></div>'+
      '<div class="lt-drive-option" hidden><label for="lt-drive-url">Link Google Drive · opțional</label>'+
      '<input id="lt-drive-url" type="url" name="driveUrl" maxlength="2048" placeholder="https://drive.google.com/drive/folders/…" autocomplete="off" spellcheck="false">'+
      '<small>Lipește linkul dosarului și salvează. La următoarea apăsare pe „Dosar” se deschide Google Drive. Calea Windows rămâne salvată.</small></div>'+
      '<small data-local>Legăturile rămân doar în acest browser.</small>'+
      '<details data-setup hidden><summary>Configurare pentru deschidere în Windows</summary><p>Pe laptop, descarcă arhiva, extrage fișierele într-un loc permanent și deschide LaTamplarDosare.exe. Alege dosarul principal al lucrărilor. Configurarea se face o singură dată.</p><a href="./dosare/LaTamplar-Dosare.zip" download>Descarcă pentru Windows</a></details></div>'+
      '<p role="alert" hidden></p><footer><button type="button" data-cancel>Renunță</button><button class="lt-save" type="submit">Salvează</button></footer></form>');
    const form=dialog.querySelector('form'),controls=form.elements,folder=controls.folder;
    const q=s=>dialog.querySelector(s),warn=msg=>{q('[role=alert]').textContent=msg;q('[role=alert]').hidden=!msg;};
    const drive=controls.driveUrl;
    let previous='',previousUrl='',busy=false,dirtyMonth=false;
    const setMonth=value=>{controls.month.value=value.slice(5);controls.year.value=value.slice(0,4);};
    if(estimate){
      setMonth(month||today());
      controls.month.onchange=controls.year.oninput=()=>{dirtyMonth=true;};
      const explain=()=>{
        const yes=controls.choice.value==='accepted';
        if(autoMonth&&!dirtyMonth)setMonth(yes&&!legacy?today():month||today());
        q('[data-explain]').textContent=(legacy?'Deviz vechi. Verifică luna aleasă. ':'')+(yes?'Intră în bilanț când toate pozițiile sunt complete.':'În bilanț intră doar lucrările marcate „Se face”.');
      };
      form.querySelector('fieldset').onchange=explain;explain();
    }
    const info=q('[data-local]'),test=q('[data-try]'),copy=q('[data-copy]');
    function showActions(){
      const path=clean(folder.value),local=path&&!driveLink(path);
      q('.lt-folder-actions').hidden=!folder.value.trim();
      q('.lt-drive-option').hidden=!local;
      drive.disabled=!local;
      test.hidden=!path||local&&!windows;
      test.innerHTML=icon('folder')+(local?'Explorer':'Google Drive');
      copy.innerHTML=icon('copy')+(local?'Copiază calea':'Copiază');
      q('[data-setup]').hidden=!local||!windows;
      info.textContent=local?'Calea este locală. Pentru Explorer ai nevoie de utilitarul Windows pe acest dispozitiv.':'Legătura rămâne doar în acest browser.';
    }
    showActions();
    folder.oninput=()=>{
      warn('');
      if(clean(folder.value)!==previous)drive.value='';
      showActions();
    };
    drive.oninput=()=>warn('');
    read(key).then(({path,url})=>{
      previous=folder.value=path;previousUrl=drive.value=url;
      folder.disabled=false;showActions();
    }).catch(()=>{
      info.textContent='Dosarul local nu este disponibil.'+(estimate?' Poți salva decizia separat.':' Închide și reîncearcă.');
      if(!estimate)q('.lt-save').disabled=true;
    });
    test.onclick=()=>{
      const path=clean(folder.value);
      if(driveLink(path)){openDrive(path);return;}
      info.textContent='Dacă Explorer nu se deschide, apasă „Copiază calea”, apoi Win + E, Ctrl + L, Ctrl + V și Enter.';
      try{openExplorer(path);}catch{warn('Deschiderea directă nu este disponibilă.');}
    };
    copy.onclick=async()=>{
      const path=clean(folder.value)||folder.value;
      try{
        await navigator.clipboard.writeText(path);
        copy.textContent='Copiat';
        if(!driveLink(path))info.textContent='Deschide Explorer cu Win + E, apoi apasă Ctrl + L, Ctrl + V și Enter.';
      }catch{folder.select();warn('Copiază calea selectată.');}
    };
    q('[data-unlink]').onclick=()=>{folder.value=drive.value='';warn('');showActions();folder.focus();};
    q('[data-cancel]').onclick=()=>dialog.close();
    dialog.oncancel=e=>{if(busy)e.preventDefault();};
    form.onsubmit=async e=>{
      e.preventDefault();if(busy)return;
      const path=folder.disabled?previous:clean(folder.value);
      if(path===null){warn('Introdu o cale completă, de exemplu G:\\Mobila\\Bucătărie, sau un link către un dosar Google Drive.');folder.focus();return;}
      const url=path&&!driveLink(path)?drive.value.trim():'';
      if(url&&!driveLink(url)){warn('Folosește linkul unui dosar din drive.google.com.');drive.focus();return;}
      const next=estimate?controls.choice.value:initial;
      const chosen=estimate?controls.year.value+'-'+controls.month.value:'';
      if(estimate&&!validMonth(chosen)){warn('Alege o lună și un an valid.');return;}
      busy=true;form.inert=true;q('.lt-close').disabled=true;warn('');
      try{
        if(!folder.disabled&&(previous!==path||previousUrl!==url)){await write(key,path,previous,url,previousUrl);previous=path;previousUrl=url;}
        if(estimate&&(next!==initial||chosen!==month||dirtyMonth))await save(next,chosen);
        dialog.close();
      }catch(error){warn(error?.message||'Nu am putut salva. Încearcă din nou.');}
      finally{form.inert=false;q('.lt-close').disabled=false;busy=false;}
    };
  }
  window.atelierOrders={decision,tools,manage,labels,months,monthName,monthOf,today,validMonth,icon,popup};
})();
