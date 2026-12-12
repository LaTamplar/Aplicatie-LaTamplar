(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const panel = byId('workspaceEstimates'), nav = byId('workspaceEstimatesNav');
  const base = new URL('./', document.currentScript.src);
  const otherNavs = ['Projects','Notes','Inventory','Handles','About'].map(k => byId('workspace'+k+'Nav'));
  const templates = {
    'Bucătărie':['PAL','HDF','MDF','Cant ABS','Blat','Balamale','Glisiere','Mânere','Picioare'],
    'Dulap':['PAL','HDF','Cant ABS','Balamale','Mânere','Bară haine','Picioare'],
    'Sufragerie':['PAL','MDF','HDF','Cant ABS','Balamale','Glisiere','Mânere','Picioare'],
    'Masă':['Blat','Picioare','Prinderi'],
    'Birou':['Blat','PAL','Cant ABS','Picioare','Glisiere','Mânere'],
    'Comodă':['PAL','HDF','Cant ABS','Glisiere','Mânere','Picioare'],
    'Altele':[]
  };
  const keywords = {'Picioare':'picior','Mânere':'mâner','Glisiere':'glisier','Balamale':'balama','Cant ABS':'cant'};
  const units = ['buc','placă','m²','m','colac','set','pereche','pachet','kg','l','oră'];
  const paths = {
    add:'M12 5v14M5 12h14', pdf:'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
    remove:'M4 6h16M9 6V3h6v3m-9 0 1 15h10l1-15m-8 4v7m4-7v7',
    search:'M18 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M16 15l5 6',
    close:'M6 6l12 12M6 18 18 6', link:'M8 16 20 4M10 4h10v10M6 6H4v14h14v-2'
  };
  const icon = key => '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+paths[key]+'"/></svg>';
  const escape = s => String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
  const option = (v,label,selected) => '<option value="'+escape(v)+'"'+(selected?' selected':'')+'>'+escape(label)+'</option>';
  const money = n => (n/100).toLocaleString('ro-RO',{minimumFractionDigits:2,maximumFractionDigits:2});
  const date = s => s.split('-').reverse().join('.');
  const normalize = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  const key = 'atelier:deviz:v1:', lastKey = 'atelier:deviz:last';
  const freshId = () => crypto.randomUUID?.() || Array.from(crypto.getRandomValues(new Uint32Array(4))).join("-");
  const line = (name='') => ({name,unit:name==='Cant ABS'||name==='Bară haine'?'m':'buc',qty:'',price:''});
  function create(type,title){
    const rows = templates[type].map(name=>line(name));
    return {id:freshId(),type,title:title.trim()||type,rows:rows.length?rows:[line()]};
  }
  let doc, saved, initialized=false, storageError=false, catalog=[], updating=false, selected, status='';
  const get = name => panel.querySelector('[data-dv="'+name+'"]');
  function loadList(){
    const items=[];
    try {
      for(const k of Object.keys(localStorage).filter(k=>k.startsWith(key))){
        const raw=localStorage.getItem(k);
        try {
          const item=JSON.parse(raw);
          if(item.id && key+item.id===k && Array.isArray(item.rows) && Object.hasOwn(templates,item.type)) items.push({item,raw});
          else storageError=true;
        } catch { storageError=true; }
      }
    } catch { storageError=true; }
    return items.sort((a,b)=>b.item.updated-a.item.updated);
  }
  function select(entry){
    doc=entry.item;
    saved=entry.raw;
    try {localStorage.setItem(lastKey,doc.id);} catch {}
  }
  function save(){
    try {
      const current=localStorage.getItem(key+doc.id);
      if(current!==saved && saved!=null){
        doc.id=freshId();
        doc.title+=' (copie)';
        saved=null;
      }
      doc.updated=Date.now();
      const raw=JSON.stringify(doc);
      localStorage.setItem(key+doc.id,raw);
      saved=raw;
      localStorage.setItem(lastKey,doc.id);
      get('status').textContent=storageError?'Salvat local · verifică lista de devize':'Salvat pe acest dispozitiv';
      get('status').classList.remove('warn');
      return true;
    } catch {
      get('status').textContent='Salvarea locală a eșuat. Păstrează pagina deschisă și exportă PDF.';
      get('status').classList.add('warn');
      return false;
    }
  }
  // Quantities in thousandths, prices and subtotals in bani.
  function decimal(v,places){
    v=v.trim().replace(',','.');
    if(!/^\d{1,6}(?:\.\d*)?$/.test(v))return null;
    const [int,fraction='']=v.split('.');
    return fraction.length>places?null:Number(int+fraction.padEnd(places,'0'));
  }
  function calculate(r){
    const q=decimal(r.qty,3),p=decimal(r.price,2);
    if(!r.qty.trim()&&!r.price.trim())return {skip:true};
    if(!r.name.trim()||!q||p===null)return {bad:true};
    return {sum:Number((BigInt(q)*BigInt(p)+500n)/1000n)};
  }
  function summary(){
    const used=doc.rows.filter(r=>!calculate(r).skip);
    const bad=used.filter(r=>calculate(r).bad).length;
    const total=used.reduce((n,r)=>n+(calculate(r).sum||0),0);
    return {used,bad,total,minimum:used.some(r=>r.source?.minimum)};
  }
  function totals(){
    const {used,bad,total,minimum}=summary();
    get('total').textContent=money(total)+' lei';
    get('label').textContent=bad?'Subtotal':minimum?'Total estimat':'Total materiale';
    get('hint').textContent=bad?'Completează rândurile marcate. Cantitate pozitivă, maximum 3 zecimale. Preț în lei, maximum 2 zecimale.':
      !used.length?'Completează cantitatea și prețul pentru materialele folosite.':minimum?'Include prețuri „de la”. Verifică variantele la furnizor.':used.length===1?'1 material calculat':used.length+' materiale calculate';
    get('hint').classList.toggle('warn',!!bad);
    get('pdf').disabled=!!bad||!used.length;
  }
  function rowState(el,r){
    const result=calculate(r);
    el.querySelector('output').textContent=result.bad?'Incomplet':result.skip?'—':money(result.sum);
    el.classList.toggle('incomplete',!!result.bad);
    const info=el.querySelector('small');
    info.textContent=r.source?r.source.shop+' · '+(r.source.minimum?'de la · ':'')+date(r.source.date):r.price?'Preț manual':'';
  }
  function list(){
    get('list').innerHTML=loadList().map(({item})=>option(item.id,item.title.trim()||item.type,item.id===doc.id)).join('');
    if(!get('list').value||get('list').value!==doc.id)get('list').add(new Option(doc.title||doc.type,doc.id,true,true));
  }
  function render(){
    list();
    get('title').value=doc.title;
    get('type').textContent=doc.type;
    get('rows').innerHTML=doc.rows.map((r,i)=>{
      const label=' · rândul '+(i+1);
      const input=(k,name,placeholder)=>'<input data-field="'+k+'" aria-label="'+name+label+'" placeholder="'+placeholder+'" value="'+escape(r[k])+'" '+(k==='name'?'maxlength="115"':'inputmode="decimal" maxlength="10"')+'>';
      return '<div class="dv-line" data-index="'+i+'"><div class="dv-name">'+input('name','Material','Material sau serviciu')+
        '<button type="button" data-action="pick" aria-label="Alege din catalog'+label+'" title="Alege din catalog">'+icon('search')+'</button><small></small></div>'+
        '<select data-field="unit" aria-label="Unitate'+label+'">'+units.map(u=>option(u,u,r.unit===u)).join('')+'</select>'+
        input('qty','Cantitate','Cant.')+input('price','Preț unitar','Lei / UM')+'<output></output>'+
        '<button type="button" data-action="remove" aria-label="Elimină materialul'+label+'">'+icon('remove')+'</button></div>';
    }).join('');
    Array.from(get('rows').children).forEach((el,i)=>rowState(el,doc.rows[i]));
    totals();
  }
  function mount(){
    panel.innerHTML=`
      <header class="dv-top"><h1>Devize mobilier</h1>
        <select data-dv="list" aria-label="Devize pe acest dispozitiv"></select>
        <button data-dv="new">${icon('add')}Deviz nou</button>
        <button data-dv="pdf" class="dv-primary">${icon('pdf')}Salvează PDF</button>
      </header>
      <div class="dv-sheet">
        <div class="dv-meta"><div><span data-dv="type"></span>
          <input data-dv="title" maxlength="85" aria-label="Denumire deviz" placeholder="Nume deviz"></div>
          <div class="dv-total"><span data-dv="label"></span><strong data-dv="total"></strong></div>
        </div>
        <div class="dv-columns"><span>Material</span><span>U.M.</span><span>Cant.</span><span>Lei / UM</span><span>Total lei</span></div>
        <div data-dv="rows"></div>
        <div class="dv-actions"><button data-dv="add">${icon('add')}Material</button>
        <button data-dv="catalog">${icon('search')}Catalog de prețuri</button><span data-dv="hint"></span></div>
      </div>
      <footer><span data-dv="status" role="status"></span><button data-dv="delete">${icon('remove')}Șterge deviz</button></footer>
      <dialog data-dv="dialog" aria-labelledby="dv-heading">
        <header><h2 id="dv-heading"></h2><button aria-label="Închide" data-dv="close">${icon('close')}</button></header>
        <div data-dv="body"></div>
      </dialog>`;
    const entries=loadList();
    let last;
    try{last=localStorage.getItem(lastKey);}catch{}
    if(entries.length){
      select(entries.find(e=>e.item.id===last)||entries[0]);
      get('status').textContent='Salvat pe acest dispozitiv';
    } else {
      doc=create('Bucătărie','Bucătărie');
      get('status').textContent='Salvare locală pe acest dispozitiv';
    }
    get('new').onclick=newEstimate;
    get('close').onclick=()=>get('dialog').close();
    get('list').onchange=e=>{
      const entry=loadList().find(o=>o.item.id===e.target.value);
      if(entry&&!get('status').classList.contains('warn'))select(entry);
      render();
    };
    get('delete').onclick=()=>{
      if(!confirm('Ștergi devizul „'+(doc.title||doc.type)+'” de pe acest dispozitiv?'))return;
      try {
        if(localStorage.getItem(key+doc.id)!==(saved??null))return alert('Deviz modificat în altă fereastră. Redeschide-l înainte de ștergere.');
        localStorage.removeItem(key+doc.id);
      }catch{return alert('Nu am putut șterge devizul.');}
      const next=loadList()[0];
      if(next)select(next);
      else {doc=create('Bucătărie','Bucătărie');saved=null;}
      get('status').textContent='Salvare locală pe acest dispozitiv';
      get('status').classList.remove('warn');
      render();
    };
    get('title').oninput=e=>{doc.title=e.target.value;save();};
    get('title').onchange=list;
    get('add').onclick=()=>{
      doc.rows.push(line());save();render();
      get('rows').lastElementChild.querySelector('input').focus();
    };
    get('catalog').onclick=()=>picker(-1);
    get('rows').oninput=e=>{
      const el=e.target.closest('.dv-line'),k=e.target.dataset.field;
      if(!el||!k)return;
      const r=doc.rows[el.dataset.index];
      r[k]=e.target.value;
      if(k==='unit'&&r.source){
        r.price='';
        el.querySelector('[data-field=price]').value='';
      }
      if(k!=='qty')delete r.source;
      rowState(el,r);totals();save();
    };
    get('rows').onclick=e=>{
      const b=e.target.closest('button');
      if(!b)return;
      const i=Number(b.closest('.dv-line').dataset.index);
      if(b.dataset.action==='pick')return picker(i);
      if(!calculate(doc.rows[i]).skip&&!confirm('Elimini materialul din deviz?'))return;
      doc.rows.splice(i,1);save();render();
    };
    get('pdf').onclick=download;
    render();
  }
  function openDialog(heading,html){
    byId('dv-heading').textContent=heading;
    get('body').innerHTML=html;
    get('dialog').showModal();
  }
  function newEstimate(){
    if(get('status').classList.contains('warn')&&!save())return;
    openDialog('Deviz nou',`<form><label>Tip mobilier<select data-dv="kind">${Object.keys(templates).map(t=>option(t,t,false)).join('')}</select></label>
      <label>Denumire<input data-dv="custom" maxlength="85" placeholder="Bucătărie"></label>
      <p data-dv="preview"></p><button class="dv-primary">Creează deviz</button></form>`);
    const kind=get('kind'),name=get('custom');
    kind.onchange=()=>{
      name.required=kind.value==='Altele';
      name.placeholder=name.required?'Ex. Dressing mansardă':kind.value;
      get('preview').textContent=templates[kind.value].join(' · ')||'Adaugă materialele de care ai nevoie.';
    };
    kind.onchange();
    kind.form.onsubmit=e=>{
      e.preventDefault();
      if(name.required&&!name.value.trim())return name.focus();
      doc=create(kind.value,name.value);saved=null;save();render();get('dialog').close();
    };
  }
  const cacheKey='atelier:milca:verified:v1';
  async function request(url){
    const c=new AbortController(),timeout=setTimeout(()=>c.abort(),10000);
    try{
      const response=await fetch(url,{signal:c.signal,credentials:'omit',referrerPolicy:'no-referrer',cache:'no-cache'});
      if(!response.ok)throw Error('HTTP '+response.status);
      return await response.text();
    } finally {clearTimeout(timeout);}
  }
  function valid(p,shop){
    const prefix=shop==='Milca'?'https://www.milca.ro/':'https://mathaus.ro/p/';
    return typeof p.name==='string' && p.url.startsWith(prefix) && units.includes(p.unit) &&
      Number.isSafeInteger(p.bani)&&p.bani>0&&p.bani<100000000&&/^\d{4}-\d{2}-\d{2}$/.test(p.date);
  }
  async function refresh(){
    if(updating)return;
    updating=true;
    status='Se verifică prețurile…';showProducts();
    let seen={};
    try{seen=JSON.parse(localStorage.getItem(cacheKey)||'{}')||{};}catch{}
    const now=Date.now();
    const day=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Bucharest'}).format(new Date(now));
    const results=await Promise.allSettled(['Milca','MatHaus'].map(async shop=>{
      const items=JSON.parse(await request(new URL(shop.toLowerCase()+'.json',base)));
      const products=items.filter(p=>valid(p,shop)).map(p=>({...p,shop}));
      if(!products.length)throw Error('Catalog indisponibil');
      if(shop==='Milca')for(const p of products){
        const cached=seen[p.sku];
        if(cached?.url===p.url && cached.date>=p.date && valid({...p,...cached},shop)){
          p.bani=cached.bani;p.date=cached.date;p.minimum=cached.minimum;
        }
      }
      catalog=catalog.filter(p=>p.shop!==shop).concat(products);
      showProducts();
    }));
    const milca=catalog.filter(p=>p.shop==='Milca');
    const fresh=p=>seen[p.sku]?.url===p.url && now-seen[p.sku].time<6*3600000;
    for(const category of new Set(milca.filter(p=>!fresh(p)).map(p=>p.category))){
      if(!navigator.onLine)break;
      try{
        const html=await request('https://www.milca.ro/'+encodeURIComponent(category));
        // Read price data as plain text only. Never insert supplier HTML in the app.
        for(const box of html.split('data-Gomag=\'').slice(1)){
          const end=box.indexOf("'");
          if(end<0||end>1000||!box.slice(0,end).includes('"Lei_final_price"'))continue;
          const sku=box.slice(end,end+200).match(/data-product-id="(\d+)"/)?.[1];
          const product=milca.find(p=>p.category===category&&p.sku===sku);
          if(!product || !box.slice(end,end+1000).includes('href="'+product.url+'"'))continue;
          const value=JSON.parse(box.slice(0,end)).Lei_final_price;
          if(!/^\d{1,6}\.\d{2}$/.test(value)||Number(value)<=0)continue;
          product.bani=Number(value.replace('.',''));
          product.date=day;
          product.minimum=/de\s+la\s+\d/i.test(box.replace(/<[^>]+>/g,' '))||product.minimum;
          seen[sku]={url:product.url,bani:product.bani,date:day,time:now,minimum:product.minimum};
        }
        try{localStorage.setItem(cacheKey,JSON.stringify(seen));}catch{}
      }catch{/* Keep the last confirmed price and date. */}
    }
    const verified=milca.filter(fresh).length;
    status=results.some(r=>r.status==='rejected')?'Catalog indisponibil parțial. Poți introduce prețuri manual.':
      !navigator.onLine?'Offline · ultimele prețuri disponibile':
      'Milca · '+verified+' din '+milca.length+' verificate recent. MatHaus · vezi data produsului.';
    updating=false;showProducts();
  }
  function picker(i){
    selected=i;
    const r=doc.rows[i];
    openDialog('Catalog de prețuri',`<div class="dv-filter">
      <input type="search" data-dv="search" placeholder="Caută material…" aria-label="Caută material">
      <select aria-label="Furnizor" data-dv="supplier"><option value="">Toți furnizorii</option><option>Milca</option><option>MatHaus</option></select></div>
      <p data-dv="check"></p><div data-dv="products"></div>
      <p>Dimensiuni în mm. Verifică varianta și prețul pentru localitatea ta. Alegerea unui produs completează prețul și unitatea în deviz.</p>`);
    get('search').value=r?(keywords[r.name]||r.name):'';
    get('search').oninput=get('supplier').onchange=showProducts;
    get('products').onclick=e=>{
      const b=e.target.closest('button');
      if(!b)return;
      const p=catalog[Number(b.dataset.pos)];
      const current=doc.rows[selected];
      const row={...line(p.name),unit:p.unit,qty:current?.qty||'',price:(p.bani/100).toFixed(2).replace('.',','),
        source:{url:p.url,date:p.date,minimum:p.minimum,shop:p.shop}};
      if(selected<0)doc.rows.push(row);
      else {
        if(current.qty && current.unit!==p.unit && !confirm('Unitatea se schimbă din '+current.unit+' în '+p.unit+'. Păstrezi cantitatea de '+current.qty+' în noua unitate?'))return;
        doc.rows[selected]=row;
      }
      save();render();get('dialog').close();
      if(selected<0)get('rows').lastElementChild.querySelector('[data-field="qty"]').focus();
    };
    showProducts();
    if(!catalog.length)refresh();
  }
  function showProducts(){
    if(!get('dialog')?.open||!get('products'))return;
    const query=normalize(get('search').value.trim()),shop=get('supplier').value;
    get('check').textContent=status;
    get('products').innerHTML=catalog.map((p,i)=>{
      if(shop&&p.shop!==shop||!normalize(p.name).includes(query))return '';
      return '<div><button data-pos="'+i+'"><span>'+escape(p.name)+'<small>'+p.shop+' · '+date(p.date)+'</small></span><b>'+
        (p.minimum?'de la ':'')+money(p.bani)+' lei / '+escape(p.unit)+'</b></button><a href="'+escape(p.url)+'" target="_blank" rel="noopener noreferrer" aria-label="Verifică produsul la '+p.shop+'">'+icon('link')+'</a></div>';
    }).join('') || (updating?'Se încarcă…':'Nu am găsit produse. Schimbă căutarea sau scrie prețul direct în deviz.');
  }

  async function download(){
    const {used,bad,total,minimum}=summary();
    if(!used.length||bad)return;
    const snapshot=JSON.parse(JSON.stringify({title:doc.title.trim()||doc.type,type:doc.type,rows:used}));
    const button=get('pdf');
    button.disabled=true;
    const canvas=document.createElement('canvas');
    try{
      const pdf=await PDFLib.PDFDocument.create();
      pdf.setTitle(snapshot.title);
      canvas.width=1190;canvas.height=1684;
      const ctx=canvas.getContext('2d');
      ctx.scale(2,2);
      function print(text,x,y,size=10,bold=false,right=false,color='#193550',width=520){
        ctx.font=(bold?'bold ':'')+size+'px Arial, sans-serif';
        ctx.fillStyle=color;ctx.textAlign=right?'right':'left';ctx.fillText(text,x,y,width);
      }
      const pages=Math.ceil(snapshot.rows.length/14);
      for(let page=0;page<pages;page++){
        ctx.fillStyle='#fff';ctx.fillRect(0,0,595,842);
        print('LA TÂMPLAR   /   DEVIZ MOBILIER',34,48,11,true);
        print(new Date().toLocaleDateString('ro-RO'),561,48,11,false,true);
        print(snapshot.title,34,87,22,true);
        print(snapshot.type,34,108,11);
        ctx.fillStyle='#eaf2f8';ctx.fillRect(32,126,531,29);
        print('Material',40,145,10,true);
        for(const [text,x] of [['Cant.',344],['U.M.',389],['Lei / UM',469],['Total lei',555]])print(text,x,145,10,true,true);
        let y=176;
        for(const r of snapshot.rows.slice(page*14,page*14+14)){
          const label=r.name.trim(),split=label.length>48?label.lastIndexOf(' ',48):-1;
          const cut=split>16?split:48;
          print(label.slice(0,cut),40,y,10,true,false,'#193550',245);
          if(label.length>cut)print(label.slice(cut),40,y+11,10,true,false,'#193550',245);
          print(r.source?r.source.shop+' · '+date(r.source.date)+(r.source.minimum?' · preț de la':''):'Preț manual',40,y+23,8,false,false,'#526b82');
          for(const [v,x,w] of [[r.qty.replace('.',','),344,55],[r.unit,389,41],[money(decimal(r.price,2)),469,76],[money(calculate(r).sum),555,82]])print(v,x,y+5,10,true,true,'#193550',w);
          ctx.fillStyle='#d3e0eb';ctx.fillRect(34,y+29,527,0.6);y+=41;
        }
        if(page===pages-1)print((minimum?'Total estimat':'Total materiale')+'    '+money(total)+' lei',555,y+18,17,true,true);
        print('Prețuri orientative, în lei. Verifică prețurile și disponibilitatea la furnizor.',34,805,9);
        print((page+1)+' / '+pages,561,805,10,true,true);
        const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
        const png=await pdf.embedPng(await blob.arrayBuffer());
        pdf.addPage([595,842]).drawImage(png,{x:0,y:0,width:595,height:842});
      }
      const link=document.createElement('a');
      link.href=URL.createObjectURL(new Blob([await pdf.save()],{type:'application/pdf'}));
      link.download='Deviz - '+snapshot.title.replace(/[\\/:*?"<>|]/g,'-')+'.pdf';
      document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(link.href),60000);
    }catch(error){console.error(error);alert('Exportul PDF a eșuat. Verifică dacă aplicația s-a încărcat complet.');}
    finally{canvas.width=canvas.height=1;totals();}
  }
  nav.addEventListener('click',()=>{
    for(const el of [document.querySelector('#projectManagerView>.project-manager-content'),...['workspaceNotes','workspaceInventory','workspaceHandles','workspaceAbout'].map(byId)])el.hidden=true;
    otherNavs.forEach(n=>n.removeAttribute('aria-current'));
    nav.setAttribute('aria-current','page');panel.hidden=false;
    window.atelierNotes?.manager?.suspendPreviews?.(true);
    window.dispatchEvent(new CustomEvent('atelier-notes-inactive'));
    if(!initialized){mount();initialized=true;}
    if(matchMedia('(max-width:700px)').matches)panel.scrollIntoView({block:'start'});
    refresh();
  });
  for(const n of [...otherNavs,...['backToProjects','pmNewProject','pmImportProject'].map(byId)])n?.addEventListener('click',()=>{
    panel.hidden=true;nav.removeAttribute('aria-current');
  },{capture:true});
  window.addEventListener('online',()=>{if(!panel.hidden)refresh();});
})();