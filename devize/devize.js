(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const panel = byId('workspaceEstimates'), nav = byId('workspaceEstimatesNav');

  const otherNavs = ['Projects','Notes','Inventory','Handles','About'].map(k => byId('workspace'+k+'Nav'));
  const templates = {
    'Bucătărie':['PAL','HDF','MDF','Cant ABS','Blat','Balamale','Glisiere','Mânere','Picioare'],
    'Dormitor':['PAL','HDF','MDF','Cant ABS','Balamale','Glisiere','Mânere','Bară haine','Picioare'],
    'Dulap':['PAL','HDF','Cant ABS','Balamale','Mânere','Bară haine','Picioare'],
    'Sufragerie':['PAL','MDF','HDF','Cant ABS','Balamale','Glisiere','Mânere','Picioare'],
    'Masă':['Blat','Picioare','Prinderi'],
    'Birou':['Blat','PAL','Cant ABS','Picioare','Glisiere','Mânere'],
    'Comodă':['PAL','HDF','Cant ABS','Glisiere','Mânere','Picioare'],
    'Altele':[]
  };
  const units = ['buc','placă','m²','m','colac','set','pereche','pachet','kg','l','oră','zi','lucrare','m³','rolă'];
  const paths = {
    library:'M3 5h6l2 2h10v13H3zM3 10h18',
    arrow:'m6 9 6 6 6-6',more:'M5 12h.2M12 12h.2M19 12h.2',
    copy:'M9 8h11v13H9zM15 5V3H4v13h2',pen:'M4 16 16 4l4 4L8 20H4zM14 6l4 4',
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
  function create(type,title){
    const rows = [];
    return {id:freshId(),type,title:title.trim(),rows};
  }
  let doc, saved, initialized=false, storageError=false;
  const get = name => panel.querySelector('[data-dv="'+name+'"]');
  function loadList(){
    const items=[];
    try {
      for(const k of Object.keys(localStorage).filter(k=>k.startsWith(key))){
        const raw=localStorage.getItem(k);
        try {
          const item=JSON.parse(raw);
          item.title=String(item.title??'');
          for(const row of item.rows){
            for(const field of ['name','qty','price'])row[field]=String(row[field]??'');
          }
          if(item.rows.some(row=>row.front))summary(item);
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
      let previous;
      if(current!==saved && saved!=null){
        previous=doc.id;doc.id=freshId();
        doc.title+=' (copie)';
        get('title').value=doc.title;
        saved=null;
      }
      doc.updated=Date.now();
      const raw=JSON.stringify(doc);
      localStorage.setItem(key+doc.id,raw);
      saved=raw;
      if(previous)copyReferences(previous,doc.id);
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
  // Nett Front · grila pentru uși MDF, 06.04.2026. Grosime și 16 tarife EUR/m² fără TVA.
  const matrix = [
    ["CANT_R2 CANT_R3 CANT_R6 CANT_R12 CANT_S",18,70,72,74,76,84,null,91,95,85,93,107,102,105,119,109,129],
    ["CANT_P CANT_T CANT_D CANT_L CANT_I A50/SR3 A333/R3T4 A343/R2T7",18,70,72,74,76,84,null,91,95,85,93,107,null,null,null,109,129],
    ["A1/P A3/P A11/P A29/S A31/P A32/P A40/T A41/T A42/T A43/T A44/R3 A45/R3 A140/L A143/L A144/L",18,70,72,74,76,84,null,97,124,114,114,134,null,null,null,119,139],
    ["A2/P A5/P A7/P A8/P A12/R6 A23/R6 A30/R6 A46/R3 A47/R3 A48/R3 A49/SR3 A57/R6 A58/R6 A101/R6 A102/R6 A103/R6",18,70,72,74,76,84,null,97,124,114,114,134,null,null,null,null,null],
    ["A34/R3 A35/R3 A36/S A37/S A330/R3T4 A340/R2T7",18,70,72,74,76,84,null,97,null,null,null,null,null,null,null,119,139],
    ["A38/R3",18,null,null,null,null,null,null,null,null,102,102,102,125,125,125,119,139],
    ["A61/P A80/P A81/P A82/P A83/P A84/P A85/P A86/P A87/P A88/P A89/P A90/P A91/P",18,84,86,88,90,98,null,112,124,114,114,134,null,null,null,null,null],
    ["A62/P A63/P A70/P A72/P A73/P A74/P A75/P A77/P A78/P A79/P A120/R A129/D A130/D A131/D A132/D",18,84,86,88,90,98,null,112,124,114,114,134,null,null,null,119,139],
    ["A71/P A76/P",18,84,86,88,90,98,null,112,null,null,null,null,null,null,null,119,139],
    ["A150/R3 A151/R3 A157/R6 A158/R6 A159/R6 A160/P A161/P A170/T A175/T A176/T A178/T A179/T A180/T A181/T A400/R3 A410/R3 A430/I A440/I",22,98,100,102,104,112,null,130,148,138,138,162,null,null,null,null,null],
    ["A201/R3",22,98,100,102,104,112,null,130,null,null,null,null,null,null,null,119,139],
    ["A202/R3 A203/R3 A204/R3 A205/R3 A206/R3 A207/R3 A208/R3",19,null,null,null,null,null,null,null,null,null,null,null,null,null,null,119,139],
    ["A251/R3 A257/R6 A270/T",18,120,122,124,126,134,null,152,175,165,165,189,null,null,null,null,null],
    ["A331/R3T4 A334/R3T4 A341/R2T7 A344/R2T7 A354/R3 A355/R3 A358/R3",18,98,100,102,104,112,null,130,null,null,null,null,null,null,null,null,null],
    ["A332/R3T4 A342/R2T7 A356/R3",18,98,100,102,104,112,null,130,148,138,138,162,null,null,null,null,null],
    ["A345/R2T7",18,98,100,102,104,112,null,130,null,null,null,null,null,null,null,139,159],
    ["A351/R3",18,98,100,102,104,112,112,130,null,null,null,null,null,null,null,null,null],
    ["A352/R3 A360/R3 A362/R3 A363/R3",18,98,100,102,104,112,112,130,148,138,138,162,null,null,null,null,null],
    ["A357/R3",18,98,100,102,104,112,null,130,148,138,138,162,null,null,null,139,159],
    ["A366/R3",18,98,100,102,104,112,112,130,148,138,138,162,null,null,null,139,159],
    ["A420/P A450/I A500/T A510/T A520/T A530/P",22,98,100,102,104,112,112,130,148,138,138,162,null,null,null,null,null],
    ["A421/P A422/P A423/P A424/P A425/P A451/I A452/I A453/I A454/I A455/I A511/T A521/T A522/T A523/T A524/T A525/T A531/P A532/P A533/P A534/P A535/P",22,120,122,124,126,134,134,152,170,160,160,184,null,null,null,null,null],
    ["AGORA",24,120,122,124,126,134,134,152,170,160,160,184,null,null,null,null,null]
  ];
  const profiles = Object.fromEntries(matrix.flatMap(([codes,mm,...rates])=>codes.split(" ").map(code=>[code.replace("_"," "),{mm,rates}])));

  // Columns match the price matrix in the supplier list (not the order in its color chart).
  const foil = [
    'Alb Mătase|Alb Titan|Bej Fildeș|Bej Nisip|Gri Cenușă|Gri Piatră|Kashmir|Porțelan|Uni Bej',
    'Alb Cretă Fibros|Alb Fibros|Alb Structo|Albastru Parisian Fibros|Dakar Fibros|Grafit Fibros|Gri Deschis Fibros|Gri Piatră Fibros|Indigo Fibros|Kashmir Fibros|Magnolia Structo|Negru Structo|Verde Forest Fibros|Verde Stuf Fibros',
    'Fag Albit|Fag Walhalla|Larice Alb|Nuc Columbia|Stejar Artisan|Stejar Bardolino Natur|Stejar Catania Ambră|Stejar Kitami Maro|Stejar Nordic|Stejar Riviera Montan|Stejar Rustic Natur|Stejar Rustic Ribbeck|Stejar Santana Natur|Stejar Wotan Natur|Ulm Albit',
    'Alb Argintiu Perlat|Alb Briliant|Alb Ceramic|Albastru Astral|Aur Spectral|Bronz Metalic|Ceramică Salazar|Gri Ceramic Deschis|Gri Ceramic Închis|Gri Diamant|Marmură Albă Șlefuită|Negru Briliant|Negru Ceramic|Negru Galaxy|Satin Alb|Satin Gri',
    'Alb Alpin UM|Alb Clasic UMP|Alb UM|Albastru Amurg SM|Albastru Parisian UM|Albastru Parisian UMP|Antracit SM|Bej Latte SM|Bej Nisip UM|Bej Nisip UMP|Denim UM|Grafit UM|Gri Alb UM|Gri Aloe SM|Gri Arctic UM|Gri Deschis UM|Gri Fjord SM|Gri Marin SM|Gri Metal UM|Gri Onix UM|Gri Piatră UM|Indigo UM|Kashmir UM|Magnolia UM|Negru Clasic UMP|Negru UM|Roșu Mahon SM|Roz Bujor SM|Trandafir Antic UMP|Verde Forest UMP|Verde Labrador UMP|Verde Pin SM|Verde Stuf UM|Vernil UM',
    'Alb Antique Gold|Crem Antique Gold|Negru Fum Antique Silver',
    'Alb Cristal HG3D|Bej Safari HG3D|Bordo HG3D|Cappuccino HG3D|Crem Fildeș HG3D|Crem HG3D|Negru HG3D|Roșu Ferrari HG3D'
  ].map(s=>s.split('|'));
  const bond='0100 Alb Alpin|0200 Bej Crem|8400 Gri Deschis|8401 Gri Praf|8402 Negru Grafit|8500 Gri Kashmir|8501 Gri Piatră'.split('|').map(s=>'NETT '+s);
  const colors='1300 Magnolia|1301 Alb Pudră|1700 Mellow Yellow|1701 Cantaloupe|1702 Galben Primula|1800 Galben de Lămâie|1801 Muștar|2200 Bej Clasic|2800 Portocaliu|3300 Roz Champagne|3700 Cassis|3800 Roșu Intens|3900 Roșu Rouge|4500 Gri Olive|4700 Verde Fistic|4701 Neo Mint|4800 Grapefruit|4801 Verde Vivid|4802 Verde Acvatic|4900 Verde Smarald|5700 Turcoaz Lagună|5701 Celest|5702 Purist Blue|5900 Albastru Regal|5901 Albastru Oxford|6800 Liliac|7200 Bej Prăfuit|7201 Bej Chinezesc|7202 Bej Mousse|7800 Bej Sahara|8502 Gri Taupe|9900 Negru'.split('|').map(s=>'NETT '+s);
  const powder=colors.filter(s=>/^NETT (3300|5702|5901|9900)/.test(s)).concat('RAL 9001 Alb Crem','RAL 6021 Verde Palid','RAL 6028 Verde Pin');
  const palettes=[...foil,bond,bond,colors,['RAL','NCS'],bond,colors,['RAL','NCS'],bond,powder];
  const finishes=[
    ['Înfoliat · Mat',0,1,2,3],['Înfoliat · SM / UM / UMP',4],['Înfoliat · Antique',5],['Înfoliat · HG3D',6],
    ['Vopsit · Super Mat',7],['Vopsit · Ultra Mat',8,9,10],['Vopsit · High Gloss',11,12,13],
    ['Electrostatic · UM Perlat',14,15]
  ];
  const groups=['Uni','Structo','Lemn','Textură','Super Mat / Ultra Mat / Perlat','Antique','HG3D','Nett Bond','Nett Bond','Nett Colors','RAL / NCS','Nett Bond','Nett Colors','RAL / NCS','Nett Bond','Nett Colors / RAL'];
  const codes=Object.keys(profiles).sort((a,b)=>Number(b.startsWith('CANT'))-Number(a.startsWith('CANT'))||a.localeCompare(b,'ro',{numeric:true}));

  // Keep all factors until the final rounding to bani, including fractional m² and a four-decimal exchange rate.
  function frontBani(f,q){
    const numerator=BigInt(f.euro)*BigInt(q)*BigInt(f.rate)*BigInt(10000+f.vat);
    return Number((numerator+500000000n)/1000000000n);
  }
  // Keep the publication date and four-decimal rate with each quoted line.
  const fxKey='atelier:deviz:bnr-eur:1';
  const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Bucharest'}).format(new Date());
  let pendingRate, checkedAt=0, latest;
  function readRate(data){
    const stamp=data?.date, euro=String(data?.rates?.EUR??'');
    if(!/^\d{4}-\d{2}-\d{2}$/.test(stamp)||stamp>today()||!/^\d{1,2}(\.\d{1,4})?$/.test(euro))return null;
    const d=new Date(stamp+'T00:00:00Z');
    if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==stamp)return null;
    const value=decimal(euro,4);
    return value>=10000&&value<=200000?{date:stamp,value}:null;
  }
  try{latest=readRate(JSON.parse(localStorage.getItem(fxKey)));}catch{}
  async function getRate(){
    if(navigator.onLine===false)return null;
    if(latest&&Date.now()-checkedAt<300000&&checkedAt>0)return latest;
    if(pendingRate)return pendingRate;
    pendingRate=(async()=>{
      for(const url of ['https://www.cursbnr.ro/api/v1/rates','https://goingstellar.ro/api/v1/bnr/latest.json']){
        const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),4500);
        try{
          const res=await fetch(url,{cache:'no-store',signal:controller.signal,credentials:'omit',referrerPolicy:'no-referrer'});
          if(!res.ok)continue;
          const data=await res.json();
          if(data.quote!=='RON'&&data.multipliers?.EUR!==1)continue;
          const quote=readRate(data);
          if(!quote||latest&&quote.date<latest.date)continue;
          latest=quote;
          checkedAt=Date.now();
          try{localStorage.setItem(fxKey,JSON.stringify({date:quote.date,rates:{EUR:data.rates.EUR}}));}catch{}
          return latest;
        }catch{}finally{clearTimeout(timeout);}
      }
      return null;
    })();
    try{return await pendingRate;}finally{pendingRate=null;}
  }
  function bindRate(form,prior,preview){
    const rate=form.elements.rate,info=form.querySelector('.nf-fx'),reset=form.querySelector('[data-rate-reset]');
    const settings=form.querySelector('.nf-settings');
    let fixed=!!prior;
    function write(value,stamp,notice){
      rate.value=value?(value/10000).toFixed(4).replace('.',','):'';
      rate.dataset.date=stamp||'';
      info.textContent=value?
        (stamp?'BNR · '+date(stamp):'Curs salvat')+' · '+rate.value+' lei/€'+notice:notice;
      preview();
    }
    if(prior)write(prior.rate,prior.rateDate,'');
    rate.oninput=()=>{
      fixed=true;rate.dataset.date='';
      info.textContent='Curs manual';
    };
    async function update(){
      if(fixed||!form.isConnected)return;
      info.textContent='Se verifică cursul BNR…';
      rate.value='';rate.dataset.date='';preview();
      const quote=await getRate();
      if(fixed||!form.isConnected)return;
      const best=quote||latest;
      if(best){
        write(best.value,best.date,quote?'':' · memorat');
      }else{
        settings.open=true;
        write(0,'','BNR indisponibil. Introdu cursul sau reîncearcă.');
      }
    }
    reset.onclick=()=>{checkedAt=0;fixed=false;update();};
    const wake=()=>{if(!document.hidden&&!fixed&&Date.now()-checkedAt>=300000)update();};
    window.addEventListener('online',wake);
    document.addEventListener('visibilitychange',wake);
    const timer=setInterval(wake,300000);
    get('dialog').addEventListener('close',()=>{
      clearInterval(timer);window.removeEventListener('online',wake);
      document.removeEventListener('visibilitychange',wake);
    },{once:true});
    update();
  }

  function frontInfo(r){
    const f=r.front;
    return f.mm+' mm · '+(f.both?'2 fețe':'1 față')+' · '+f.euro+' €/m² · '+(f.rateDate?'BNR '+date(f.rateDate)+' · ':'curs ')+(f.rate/10000).toFixed(4).replace('.',',')+
      (f.vat?' · TVA '+String(f.vat/100).replace('.',',')+'%':' · fără TVA')+(r.note?' · '+r.note:'');
  }
  function frontDialog(i,range=''){
    const current=doc.rows[i], prior=current?.front;
    const previous=prior||doc.rows.findLast(r=>r.front)?.front;
    const labels={wrap:'Înfoliat',paint:'Vopsit',powder:'Electrostatic'};
    const permitted=n=>!range||(range==='wrap'?n<4:range==='paint'?n>=4&&n<7:n===7);
    function rateLabel(values){
      const amounts=values.filter(Boolean);
      return (Math.min(...amounts)===Math.max(...amounts)?'':'de la ')+Math.min(...amounts)+' €/m²';
    }
    openDialog('MDF Nett Front',`<form class="nf-form">
      <div class="nf-range" role="radiogroup" aria-label="Filtrează finisajele">
        ${Object.entries({'':'Toate',...labels}).map(([key,text])=>
          '<label><input type="radio" name="family" value="'+key+'" '+(range===key?'checked':'')+'><span>'+text+'</span></label>'
        ).join('')}
      </div>
      <div class="nf-pair">
        <label>Caută frezarea<input type="search" name="query" placeholder="Ex. A400" autocomplete="off"></label>
        <label>Frezare<select name="model" required></select></label>
      </div>
      <label>Finisaj<select name="finish" required aria-describedby="nf-availability"></select>
        <small id="nf-availability" role="status" hidden></small></label>
      <label>Culoare și cod<select name="shade" required></select></label>
      <label class="nf-custom" hidden>Cod culoare<input name="code" maxlength="24" placeholder="Ex. 9010 sau S 0500-N"></label>
      <div class="nf-pair">
        <label>Suprafață (m²)<input name="area" inputmode="decimal" maxlength="10" placeholder="Ex. 2,5" required></label>
        <label>Fețe finisate<select name="sides"><option value="1">O față</option><option value="2">Două fețe (+30 €/m²)</option></select></label>
      </div>
      <label>Cote și observații (opțional)<input name="frontNote" maxlength="160" placeholder="Ex. 2 uși de 720 × 450 mm · corp suspendat"></label>
      <details class="nf-settings">
        <summary><span class="nf-fx"></span><span class="nf-tax"></span></summary>
        <div class="nf-pair">
          <label>Curs lei / €<input name="rate" inputmode="decimal" maxlength="8" placeholder="Curs manual" required></label>
          <label>TVA (%)<input name="vat" inputmode="decimal" maxlength="5" placeholder="Fără TVA"></label>
        </div>
        <button type="button" data-rate-reset>Preia cursul BNR</button>
        <small>Estimare la cursul BNR. Proforma Nett Front poate folosi cursul de vânzare BT.</small>
      </details>
      <div class="nf-quote" role="status"><span data-dv="formula"></span><strong data-dv="amount"></strong></div>
      <div class="dv-edit-foot">
        ${prior?'<button type="button" data-dv="remove">'+icon('remove')+'Elimină</button><button type="button" data-dv="duplicate">'+icon('copy')+'Duplică</button>':''}
        <button class="dv-primary" type="submit">${prior?'Actualizează':'Adaugă în deviz'}</button>
      </div>
    </form>`);
    const form=get('body').querySelector('form');
    const {query,model,finish,shade,code,area,sides,rate,vat}=form.elements;
    const submit=form.querySelector('[type=submit]');
    if(prior){
      get('remove').onclick=()=>removeRow(i);
      get('duplicate').onclick=()=>duplicateRow(i);
    }
    area.value=prior||current?.unit==='m²'?current.qty:'';

    vat.value=previous?.vat?String(previous.vat/100).replace('.',','):'';
    code.value=prior?.custom||'';
    form.elements.frontNote.value=current?.note||'';
    const availability=form.querySelector('#nf-availability');
    const hasRate=(profile,n)=>finishes[n].slice(1).some(col=>profile.rates[col]);
    function populateModels(wanted){
      const lastModel=model.value, lastFinish=finish.value;
      const value=query.value.trim().toUpperCase().replace(/\s/g,'');
      const found=codes.filter(k=>k.replace(/\s/g,'').includes(value)&&finishes.some(([, ...cols],n)=>permitted(n)&&cols.some(c=>profiles[k].rates[c])));
      model.innerHTML=option('',found.length?'Alege frezarea':'Fără rezultate',false)+found.map(k=>option(k,k+' · '+rateLabel(finishes.flatMap(([, ...cols],n)=>permitted(n)?cols.map(c=>profiles[k].rates[c]):[])),false)).join('');
      model.value=found.includes(wanted)?wanted:found.length===1?found[0]:'';
      if(lastModel && model.value===lastModel && lastFinish && permitted(Number(lastFinish))){
        populateFinishes(true);
      }else populateFinishes();
    }
    function populateFinishes(keep=false){
      const profile=profiles[model.value];
      const oldFinish=finish.value;
      const valid=finishes.map(([text,...indices],n)=>profile&&permitted(n)&&hasRate(profile,n)?option(n,text+' · '+rateLabel(indices.map(k=>profile.rates[k])),false):'').filter(Boolean);
      finish.innerHTML=option('','Alege finisajul',false)+valid.join('');
      finish.disabled=!profile;
      let note='';
      if(profile){
        const all=finishes.filter((_,n)=>hasRate(profile,n));
        if(all.length===1)note='Pentru '+model.value+', Nett Front are tarif doar pentru '+all[0][0]+'.';
        else if(valid.length<all.length)note='Alege „Toate” pentru a vedea toate cele '+all.length+' finisaje ale frezării '+model.value+'.';
      }else if(model.options.length===1){
        const term=query.value.trim().toUpperCase().replace(/\s/g,'');
        note=range&&codes.some(k=>k.replace(/\s/g,'').includes(term))?
          'Fără tarif pentru acest filtru. Alege „Toate” pentru a vedea variantele disponibile.':'Verifică denumirea frezării.';
      }
      availability.textContent=note;
      availability.hidden=!note;
      if(keep===true){
        finish.value=oldFinish;
        if(finish.value){preview();return;}
      }
      if(valid.length===1)finish.selectedIndex=1;
      populateShades();
    }
    function populateShades(){
      const rates=profiles[model.value]?.rates;
      const indices=finish.value===''?[]:finishes[finish.value].slice(1).filter(k=>rates[k]);
      shade.disabled=!indices.length;
      shade.innerHTML=option('','Alege culoarea',false)+indices.map(k=>'<optgroup label="'+groups[k]+'">'+
        palettes[k].map((s,j)=>option(k+':'+j,s+' · '+rates[k]+' €/m²',false)).join('')+'</optgroup>').join('');
      const electro=finish.value==='7';
      sides.disabled=electro;
      sides.options[1].textContent=electro?'Două fețe incluse':'Două fețe (+30 €/m²)';
      sides.value=electro?'2':'1';
      preview();
    }
    function preview(){
      form.querySelector('.nf-tax').textContent=vat.value?'TVA '+vat.value+'%':'Fără TVA';
      const [column,index]=shade.value.split(':').map(Number);
      const custom=column===10||column===13;
      code.parentElement.hidden=!custom;
      code.required=custom;
      submit.disabled=true;
      const formula=get('formula'),amount=get('amount');
      amount.textContent='';
      if(!shade.value){
        formula.textContent='Alege frezarea, finisajul și culoarea pentru tarif.';
        return;
      }
      const p=profiles[model.value],both=sides.value==='2';
      const euro=p.rates[column]+(both&&column<14?30:0);
      const mm=column>=14?19:p.mm;
      const q=decimal(area.value,3),fx=decimal(rate.value,4),tax=vat.value.trim()?decimal(vat.value,2):0;
      const f={model:model.value,finish:finish.value,shade:shade.value,custom:custom?code.value.trim():'',mm,both,euro,rate:fx,rateDate:rate.dataset.date||'',vat:tax};
      formula.textContent=mm+' mm · '+euro+' €/m²'+(q?' × '+area.value+' m² = '+(euro*q/1000).toLocaleString('ro-RO',{maximumFractionDigits:3})+' € fără TVA':'');
      if(custom&&!/\d/.test(f.custom)){amount.textContent='Introdu codul culorii.';return;}
      if(!q){amount.textContent='Introdu m² (max. 3 zecimale).';return;}
      if(!fx||fx>=1000000){amount.textContent='Verifică cursul (max. 4 zecimale).';return;}
      if(tax==null||tax>10000){amount.textContent='TVA între 0 și 100%.';return;}
      amount.textContent=money(frontBani(f,q))+' lei '+(tax?'cu TVA':'fără TVA');
      submit.disabled=false;
      const color=palettes[column][index]+(custom?' '+f.custom:'');
      const title='MDF Nett Front '+model.value+' · '+finishes[finish.value][0]+' · '+color;
      return {name:title,front:f,note:form.elements.frontNote.value.trim(),qty:area.value,unit:'m²',price:(frontBani(f,1000)/100).toFixed(2).replace('.',',')};
    }
    for(const input of form.elements.family)input.onchange=()=>{
      if(!input.checked)return;
      range=input.value;
      populateModels(model.value);
    };
    query.oninput=()=>populateModels(model.value);
    model.onchange=()=>populateFinishes();
    finish.onchange=populateShades;
    form.oninput=preview;
    form.onchange=preview;
    bindRate(form,prior,preview);
    populateModels(prior?.model);
    if(prior){
      finish.value=prior.finish;populateShades();
      shade.value=prior.shade;sides.value=prior.both?'2':'1';preview();
    }
    form.onsubmit=e=>{
      e.preventDefault();
      const row=preview();
      if(!row)return;
      if(i<0)doc.rows.push(row);
      else doc.rows[i]=row;
      save();render();get('dialog').close();
      focusRow(i<0?doc.rows.length-1:i);
    };
  }

  // A line keeps its type even when the maker changes the model name.
  const specs={
    'PAL':['boards','placă','Decor / model','pal','thickness','size','use'],
    'MDF':['boards','placă','Model / finisaj','pal','thickness','size','use'],
    'HDF':['boards','placă','Model','pal','thickness','size','use'],
    'Placaj':['boards','placă','Esență / model','thickness','size','use'],
    'Sticlă / oglindă':['boards','m²','Tip / finisaj','thickness','size','use'],
    'Cant ABS':['edges','m','Model / decor','edge','width','pal','use'],
    'Blat':['edges','m','Model / decor','pal','thickness','size','cutout'],
    'Plintă':['edges','m','Model / finisaj','height','pal','use'],
    'Profil':['edges','m','Model / finisaj','length','pal','use'],
    'Glisiere':['hardware','pereche','Marcă și model','length','extension','closing','load'],
    'Balamale':['hardware','buc','Marcă și model','angle','mount','closing','use'],
    'Mânere':['hardware','buc','Model / cod','spacing','length','color','use'],
    'Picioare':['hardware','buc','Model','height','color','use'],
    'Sertare':['hardware','set','Sistem / model','length','height','closing','load'],
    'Bară haine':['hardware','m','Model','length','color','use'],
    'Sistem de ridicare':['hardware','set','Model','power','mount','use'],
    'Uși glisante':['hardware','set','Sistem / model','size','closing','use'],
    'Prinderi':['hardware','buc','Tip / model','size','use'],
    'Accesorii':['hardware','buc','Denumire / model','size','color','use'],
    'Iluminat LED':['hardware','m','Bandă / profil','power','color','use'],
    'Debitare':['service','m','Operațiune','use'],
    'Aplicare cant':['service','m','Operațiune','edge','use'],
    'Frezare / găurire':['service','buc','Operațiune','use'],
    'Manoperă':['service','oră','Operațiune','use'],
    'Transport':['service','buc','Deplasare','use'],
    'Montaj':['service','buc','Operațiune','use'],
    'Altele':['extra','buc','Denumire','size','use']
  };
  const fields={
    pal:['Cod culoare','U702 ST9'],use:['Utilizare','Corpuri inferioare'],size:['Dimensiuni (mm)','2800 × 2070'],
    thickness:['Grosime (mm)','18'],edge:['Grosime (mm)','0,8',['0,4','0,8','1','2']],width:['Lățime (mm)','23'],
    length:['Lungime (mm)','450'],height:['Înălțime (mm)','100'],closing:['Închidere','Cu amortizare',['Amortizare','Push','Standard']],
    extension:['Extragere','Totală',['Totală','Parțială']],load:['Sarcină (kg)','30'],cutout:['Decupaje','Chiuvetă, plită'],
    angle:['Unghi (°)','110'],mount:['Montaj','Aplicat'],spacing:['Interax (mm)','128'],color:['Culoare / finisaj','Negru mat'],
    power:['Forță / putere','Ex. 100 N'],note:['Observații','Loc de montaj, cod produs sau alte detalii']
  };
  const categories=[
    ['boards','Plăci și fronturi','M3 8l9-5 9 5-9 5zM3 12l9 5 9-5M3 16l9 5 9-5'],
    ['edges','Canturi și blaturi','M3 6h18v12H3zM3 14h18M7 6v8'],
    ['hardware','Feronerie și accesorii','M4 9h16v4H4zM6 13v4m12-4v4M3 17h18'],
    ['service','Lucrări și servicii','M4 5h16M4 12h16M4 19h16'],
    ['extra','Alte poziții','M4 12h16m-8-8v16']
  ];
  function typeOf(r){
    if(r.front)return 'Nett Front';
    if(Object.hasOwn(specs,r.itemType))return r.itemType;
    const n=normalize(r.name.trim());
    if(r.kind==='pal'||/^pal\b/.test(n))return 'PAL';
    if(r.kind==='mdf'||/^mdf\b/.test(n))return 'MDF';
    if(n.startsWith('cant'))return 'Cant ABS';
    for(const t in specs)if(n.startsWith(normalize(t)))return t;
    if(/^glisier/.test(n))return 'Glisiere';
    if(/^balama/.test(n))return 'Balamale';
    if(/^maner/.test(n))return 'Mânere';
    if(/^picior/.test(n))return 'Picioare';
    return r.kind==='hardware'?'Accesorii':'Altele';
  }
  const typeLabel=t=>t==='HDF'?'PFL spate (HDF)':t==='Manoperă'?'Manoperă la oră':t;
  function line(type){
    return {itemType:type,name:type,unit:specs[type][1],qty:'',price:''};
  }
  function category(r){return r.front?'boards':specs[typeOf(r)][0];}
  function isPal(r){return typeOf(r)==='PAL';}
  function detailsOf(r){
    const type=typeOf(r);
    const parts=[];
    if(!r.front){
      const keys=new Set([...specs[type].slice(3),'pal','use']);
      for(const k of keys){
        const value=(k==='pal'?palCode(r):r[k])?.trim();
        if(!value)continue;
        const label=fields[k][0].split(' (')[0];
        const unit=fields[k][0].match(/\((.+)\)/)?.[1];
        parts.push((['use','closing','extension'].includes(k)?'':label+' ')+value+(unit&&!value.toLowerCase().endsWith(unit)?' '+unit:''));
      }
    }
    if(r.note?.trim())parts.push(r.note.trim());
    return parts.join(' · ');
  }
  function rowTitle(r){
    const type=typeOf(r),name=r.name.trim();
    if(type==='HDF')return typeLabel(type)+(name&&name!==type?' · '+name:'');
    if(r.front||name===type||!name||type==='Altele'||normalize(name).startsWith(normalize(type)+' '))return name||type;
    return type+' · '+name;
  }

  function sections(rows){
    return categories.map(([id,name,path])=>{
      const entries=[];
      let sum=0,bad=0;
      rows.forEach((r,i)=>{
        if(category(r)!==id)return;
        entries.push(i);
        const value=calculate(r);
        sum+=value.sum||0;
        if(value.bad)bad++;
      });
      return {id,name,path,entries,sum,bad};
    }).filter(g=>g.entries.length);
  }
  function focusRow(index){
    const row=get('rows').querySelector('[data-index="'+index+'"]');
    if(!row)return;
    row.closest('details').open=true;
    row.scrollIntoView({block:'nearest'});
  }
  const guide={
    'PAL':'Decor, grosime și formatul plăcii',
    'MDF':'Placă MDF, decor și finisaj',
    'Nett Front':'MDF înfoliat, vopsit sau electrostatic pe m²',
    'HDF':'Spatele corpului · 2,5 sau 3 mm',
    'Placaj':'Esență, format și grosime',
    'Sticlă / oglindă':'Finisaj și dimensiuni pe m²',
    'Cant ABS':'Material pe metru, grosime și decor',
    'Blat':'Decor, lungime și decupaje',
    'Plintă':'Înălțime, finisaj și lungime',
    'Profil':'Model, decor și lungime',
    'Glisiere':'Pereche de șine, lungime și sarcină',
    'Balamale':'Unghi, montaj și amortizare',
    'Mânere':'Model, interax și finisaj',
    'Picioare':'Model, înălțime și culoare',
    'Sertare':'Set complet, înălțime și sarcină',
    'Bară haine':'Lungime și finisaj',
    'Sistem de ridicare':'Model, forță și montaj',
    'Uși glisante':'Sistem de culisare și cote',
    'Prinderi':'Șuruburi, dibluri și conectori',
    'Accesorii':'Alte piese de feronerie',
    'Iluminat LED':'Bandă, profil, putere și culoare',
    'Debitare':'Tăierea plăcilor la dimensiune',
    'Aplicare cant':'Serviciul de căntuire pe metru',
    'Frezare / găurire':'Prelucrare pe bucată',
    'Manoperă':'Ore de lucru la tarif fix',
    'Transport':'Livrare și deplasări',
    'Montaj':'Asamblare și instalare',
    'Altele':'Poziție cu denumire proprie'
  };
  function chooseItem(){
    const host=get('picker');
    host.hidden=false;
    const suggestions=templates[doc.type];
    const priority=specs[suggestions[0]]?.[0]||'boards';
    const groups=categories.filter(([id])=>id!=='extra').sort(([a],[b])=>Number(b===priority)-Number(a===priority));
    const choices=[...new Set([...suggestions,...Object.keys(guide)])].map(t=>{
      const key=t==='Nett Front'?'boards':t==='Altele'?'service':specs[t][0];
      const name=t==='Nett Front'?'Uși Nett Front':t==='Altele'?'Poziție personalizată':typeLabel(t);
      return {key,t,name,terms:normalize([t,name,guide[t],...(specs[t]?.slice(3)||[]).map(k=>fields[k][0])].join(' '))};
    });
    host.innerHTML='<label class="dv-lookup">'+icon('search')+'<input type="search" placeholder="Caută o poziție" aria-label="Caută o poziție"></label><div class="dv-groups"></div>';
    const list=host.lastElementChild;
    function populate(){
      const term=normalize(host.querySelector('input').value.trim());
      list.innerHTML=groups.map(([id,label,path])=>{
        const matches=choices.filter(x=>x.key===id&&term.split(/\s+/).every(word=>x.terms.includes(word)));
        if(!matches.length)return '';
        return '<details '+(term||id===priority?'open':'')+' data-choose-group="'+id+'"><summary>'+glyph(path)+(id==='service'?'Lucrări și alte poziții':label)+icon('arrow')+'</summary><div>'+
          matches.map(({t,name})=>'<button type="button" data-item="'+t+'"><span><b>'+name+'</b><small>'+guide[t]+'</small></span>'+icon('add')+'</button>').join('')+'</div></details>';
      }).join('')||'<p>Nu am găsit poziția. Încearcă alt termen.</p>';
      if(!term)for(const d of list.children)d.ontoggle=()=>{
        if(!d.open||!d.isConnected)return;
        for(const other of list.children)if(other!==d)other.open=false;
      };
    }
    host.querySelector('input').oninput=populate;populate();
    host.onclick=e=>{
      const type=e.target.closest('[data-item]')?.dataset.item;
      if(!type)return;
      const id=doc.id,before=doc.rows.filter(r=>!untouched(r)).length;
      get('dialog').addEventListener('close',()=>{
        if(doc?.id===id&&!inGallery&&doc.rows.filter(r=>!untouched(r)).length>before){
          host.hidden=true;
          if(type==='Nett Front')render();
        }
      },{once:true});
      if(type==='Nett Front')return frontDialog(-1);
      const blank=doc.rows.findIndex(r=>typeOf(r)===type&&untouched(r));
      editItem(type,blank);
    };
  }

  function untouched(r){
    return !r.front&&!r.source&&r.name===typeOf(r)&&!r.price&&!r.qty&&!detailsOf(r);
  }
  function removeRow(i){
    if(!confirm('Elimini „'+rowTitle(doc.rows[i])+'” din deviz?'))return;
    doc.rows.splice(i,1);
    save();render();get('dialog').close();
  }
  function duplicateRow(i){
    const copy=JSON.parse(JSON.stringify(doc.rows[i]));
    doc.rows.splice(i+1,0,copy);
    save();render();get('dialog').close();focusRow(i+1);
  }
  function editItem(type,index=-1,after=-1){
    const row=index<0?line(type):doc.rows[index];
    if(row.front)return frontDialog(index);
    const [,defaultUnit,label,...keys]=specs[type];
    const board=['PAL','MDF','HDF'].includes(type);
    const fresh=untouched(row)&&!row.entered;
    const saleUnit=board&&fresh?'placă':row.unit||defaultUnit;
    const choices=board?[...new Set(['placă','buc',saleUnit])]:units;
    const unitLabel=u=>u==='buc'?'bucată':u;
    const back=type==='HDF'&&fresh;
    const input=(key,title,placeholder='',presets=[])=>{
      if(type==='HDF'&&key==='thickness'){
        presets=['2,5','3'];placeholder='3';
      }
      const value=back&&key==='thickness'?'3':key==='pal'?palCode(row):key==='name'&&row.name===type?'':row[key]||'';
      const numbers=['edge','width','height','length','spacing','thickness','angle','load','qty','price'].includes(key);
      if(key==='length'&&['Glisiere','Sertare'].includes(type))presets=['350','400','450','500','550'];
      return '<div class="dv-field"><label>'+title+
        '<input data-field="'+key+'" value="'+escape(value)+'" placeholder="'+escape(placeholder)+'" autocomplete="off" '+
        (numbers?'inputmode="decimal" ':'')+'maxlength="'+(key==='name'?115:key==='note'?240:numbers?12:65)+'"></label>'+
        (presets.length?'<div class="dv-suggest">'+presets.map(v=>'<button type="button" data-value="'+v+'">'+v+'</button>').join('')+'</div>':'')+'</div>';
    };
    openDialog(typeLabel(type),'<form class="dv-edit">'+
      '<div class="dv-main-field">'+input('name',label,type==='Glisiere'?'Ex. Blum Tandem':type==='Cant ABS'?'Ex. Stejar natural':type==='Altele'?'Ex. Consumabile':type)+'</div>'+
      '<div class="dv-specs">'+keys.map(k=>input(k,...fields[k])).join('')+'</div>'+
      '<div class="dv-numeric">'+input('qty','Cantitate','0')+
        '<label>Unitate<select data-field="unit">'+choices.map(u=>option(u,board?unitLabel(u):u,u===saleUnit)).join('')+'</select></label>'+
        input('price','Lei / unitate','0,00')+'</div>'+
      input('note',...fields.note)+
      '<div class="dv-edit-total" role="status"><span></span><strong></strong></div>'+
      '<div class="dv-edit-foot"><button type="button" data-dv="remove">'+icon('remove')+'Elimină</button>'+
        '<button type="button" data-dv="duplicate">'+icon('copy')+'Duplică</button>'+
        '<button type="submit" class="dv-primary">Gata</button></div></form>');
    const form=get('body').querySelector('form');
    get('dialog').addEventListener('close',()=>{if(doc&&!inGallery)render();},{once:true});
    function previewItem(){
      const result=calculate(row);
      if(board)form.querySelector('[data-field=price]').parentElement.firstChild.textContent=
        'Lei / '+unitLabel(form.querySelector('[data-field=unit]').value);
      const problem=get('status').classList.contains('warn');
      const info=form.querySelector('.dv-edit-total span');
      info.textContent=problem?get('status').textContent:result.bad?'Completează cantitatea și prețul.':
        result.skip?'Total poziție':'Salvat local';
      info.classList.toggle('warn',problem||!!result.bad);
      form.querySelector('strong').textContent=result.sum!=null?money(result.sum)+' lei':'—';
      get('remove').hidden=index<0||untouched(row);
      get('duplicate').hidden=index<0||untouched(row);
      for(const b of form.querySelectorAll('[data-value]')){
        const value=b.closest('.dv-field').querySelector('input').value.replace('.',',');
        b.setAttribute('aria-pressed',String(value===b.dataset.value));
      }
    }
    function change(target){
      const k=target.dataset.field;
      if(!k)return;
      if(index<0){
        index=after<0?doc.rows.length:after+1;
        doc.rows.splice(index,0,row);
      }
      if(!row.entered&&fresh){
        row.unit=saleUnit;
        if(back)row.thickness='3';
      }
      row.itemType=type;
      if(row.pal==null&&isPal(row))row.pal=palCode(row);
      if(k==='unit'&&row.source&&row.unit!==target.value){
        row.price='';form.querySelector('[data-field=price]').value='';
      }
      if(['unit','price','name','pal'].includes(k))delete row.source;
      row[k]=k==='name'?target.value.trim()||type:target.value;
      row.entered=true;
      save();previewItem();
    }
    form.oninput=e=>change(e.target);
    form.onclick=e=>{
      const button=e.target.closest('[data-value]');
      if(!button)return;
      const field=button.closest('.dv-field').querySelector('input');
      field.value=button.dataset.value;change(field);
    };
    get('remove').onclick=()=>removeRow(index);
    get('duplicate').onclick=()=>duplicateRow(index);
    form.onsubmit=e=>{
      e.preventDefault();
      if(get('status').classList.contains('warn')&&!save())return;
      render();get('dialog').close();focusRow(index);
    };
    previewItem();
  }

  function palCode(r){
    if(r.pal!=null)return r.pal;
    const url=r.source?.url||r.url||'';
    const match=url.match(/-(d152-ps14|k080-pw|k001-pw|h1176-st37|d005)-/i);
    return match?match[1].replace('-',' ').toUpperCase():'';
  }
  function calculate(r){
    const q=decimal(r.qty,3),p=decimal(r.price,2);
    if(r.front)return q?{sum:frontBani(r.front,q)}:{bad:true};
    if(r.source?.manualRequired&&!r.price.trim())return {bad:true};
    if(!r.qty.trim()&&!r.price.trim())return detailsOf(r)||r.entered&&r.name!==typeOf(r)?{bad:true}:{skip:true};
    if(!r.name.trim()||!q||p===null)return {bad:true};
    return {sum:Number((BigInt(q)*BigInt(p)+500n)/1000n)};
  }
  function summary(item=doc){
    const rows=item.rows;
    const used=[];
    let bad=0,base=0,hourly=0;
    for(const row of rows){
      const result=calculate(row);
      if(result.skip)continue;
      used.push(row);
      if(result.bad)bad++;
      else if(typeOf(row)==='Manoperă')hourly+=result.sum;
      else base+=result.sum;
    }
    const input=String(item.laborPercent??'').trim();
    const percent=input?decimal(input.replace(/%$/,'').trim(),2):0;
    const invalid=percent===null;
    // Basis points times bani, rounded only once to the nearest ban.
    const labor=invalid?0:Number((BigInt(base)*BigInt(percent)+5000n)/10000n);
    return {used,bad,base,hourly,percent,invalid,labor,total:base+hourly+labor,minimum:used.some(r=>r.source?.minimum)};
  }
  function totals(){
    const {used,bad,total,minimum,base,hourly,invalid,labor}=summary();
    get('base').textContent=money(base)+' lei';
    get('hourly').parentElement.hidden=!hourly;
    get('hourly').textContent=money(hourly)+' lei';
    get('labor').textContent=invalid?'—':'+ '+money(labor)+' lei';
    get('percent').setAttribute('aria-invalid',String(invalid));
    get('laborError').hidden=!invalid;
    get('final').textContent=invalid?'—':money(total)+' lei';
    get('finalLabel').textContent=bad?'Total parțial':minimum?'Total estimat':'Total deviz';
    get('total').textContent=money(total)+' lei';
    get('label').textContent=bad||invalid?'Subtotal':minimum?'Total estimat':'Total deviz';
    get('hint').textContent=invalid?'Verifică procentul de manoperă':bad?(bad===1?'O poziție de completat':bad+' poziții de completat'):
      minimum?'Include prețuri orientative':used.length===1?'1 poziție':used.length+' poziții';
    const countOnly=!bad&&!invalid&&!minimum&&!used.some(r=>r.front&&!r.front.vat);
    get('hint').classList.toggle('dv-count',countOnly);
    if(countOnly)get('hint').textContent=used.length||'';
    get('hint').classList.toggle('warn',!!bad||invalid);
    if(!bad&&used.some(r=>r.front&&!r.front.vat))get('hint').textContent+=' · Fronturi fără TVA';
    get('pdf').disabled=get('offer').disabled=invalid||!!bad||!used.length;
  }
  function rowMarkup(r,i){
    const type=typeOf(r),result=calculate(r);
    const empty=result.skip;
    const desc=detailsOf(r);
    const product=rowTitle(r);
    const info=r.front?frontInfo(r):desc;
    const cost=empty?'Completează':result.bad?'Incomplet':money(result.sum)+' lei';
    const unitPrice=decimal(r.price,2);
    const plural={'placă':'plăci','pereche':'perechi','set':'seturi','colac':'colaci','pachet':'pachete','oră':'ore','zi':'zile','lucrare':'lucrări','rolă':'role'};
    const unit=decimal(r.qty,3)===1000?r.unit:plural[r.unit]||r.unit;
    const priceText=!empty&&!result.bad?r.qty.replace('.',',')+' '+unit+' × '+(r.front?r.front.euro+' €':money(unitPrice)+' lei'):'';
    return '<div class="dv-entry'+(result.bad?' needs':'')+(empty?' dv-unused':'')+'" data-index="'+i+'">'+
      '<button class="dv-item" data-action="edit"><span class="dv-item-title"><b>'+escape(product)+'</b>'+
        (info?'<small>'+escape(info)+'</small>':'')+'</span>'+
        (priceText?'<span class="dv-math">'+escape(priceText)+'</span>':'')+
        '<strong>'+cost+'</strong>'+icon('pen')+'</button>'+
      '<button data-action="another" title="Adaugă încă o poziție" aria-label="Adaugă încă o poziție · '+escape(type)+'">'+icon('add')+'</button></div>';
  }
  function render(){
    get('title').value=doc.title;
    get('percent').value=doc.laborPercent??'';
    get('type').innerHTML=furnitureIcon(doc.type)+escape(doc.type);
    get('title').title=displayName(doc);
    const container=get('rows');
    const closed=new Set(Array.from(container.querySelectorAll('details:not([open])'),el=>el.dataset.group));
    if(container.dataset.doc!==doc.id)closed.clear();
    container.dataset.doc=doc.id;
    container.innerHTML=sections(doc.rows).map(g=>{
      const active=g.entries.filter(i=>!untouched(doc.rows[i]));
      const count=active.length;
      if(!count)return '';
      return '<details class="dv-group" data-group="'+g.id+'" '+(closed.has(g.id)?'':'open')+'>'+
        '<summary><svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+g.path+'"/></svg>'+g.name+
        '<span class="dv-sub">'+(count?money(g.sum)+' lei':'')+'</span>'+icon('arrow')+'</summary>'+
        active.map(i=>rowMarkup(doc.rows[i],i)).join('')+
        '</details>';
    }).join('');
    const empty=!container.children.length;
    if(empty&&get('picker').hidden)chooseItem();
    get('add').hidden=empty;
    get('heading').textContent=empty?'Adaugă poziție':'Poziții';
    get('add').setAttribute('aria-expanded',String(!get('picker').hidden));
    get('add').innerHTML=get('picker').hidden?icon('add')+'Adaugă poziție':icon('close')+'Închide';
    totals();
  }

  function mount(){
    panel.innerHTML=`
      <section data-dv="gallery">
        <header class="dv-top">
          <h1>Devize mobilier</h1>
          <label class="dv-lookup">${icon('search')}<input data-dv="find" type="search" aria-label="Caută în devize" placeholder="Caută nume sau tip"></label>
          <button data-dv="new" class="dv-primary">${icon('add')}Deviz nou</button>
        </header>
        <div data-dv="saved"></div>
      </section>
      <section data-dv="work" hidden>
        <button data-dv="list">${glyph('M20 12H4m7-7-7 7 7 7')}Devizele mele</button>

      <div class="dv-sheet">
        <div class="dv-meta">
          <div class="dv-identity">
            <label><input data-dv="title" maxlength="85" aria-label="Nume deviz" placeholder="Deviz fără nume">${icon('pen')}</label>
            <div class="dv-secondary"><span data-dv="type"></span><span data-dv="status" role="status"></span></div>
          </div>
          <div class="dv-total"><span data-dv="label"></span><strong data-dv="total"></strong></div>
          <div class="dv-exports"><button data-dv="pdf">${icon('pdf')}Salvează PDF</button><button data-dv="offer">${icon('pdf')}Salvează oferta de preț</button></div>
        </div>
      </div>
      <div class="dv-layout">
        <aside data-dv="side">
          <button data-dv="reference" aria-label="Mărește imaginea mobilierului" disabled>
            <img data-dv="photo" alt="Mobilierul din deviz" hidden>
            <span data-dv="placeholder">${glyph(imagePath)}<b>Imagine mobilier</b></span>
            <span class="dv-expand">${glyph('M8 3H3v5M16 3h5v5M3 16v5h5m8 0h5v-5')}</span>
          </button>
          <div class="dv-file-controls">
            <button data-dv="upload">${glyph(imagePath)}<span data-dv="imageLabel">Imagine</span></button>
            <button data-dv="models">${glyph(cubePath)}<span data-dv="modelsLabel">Model 3D</span></button>
            <button data-dv="removePhoto" aria-label="Elimină fotografia" hidden>${icon('remove')}</button>
          </div>
          <button data-dv="switchRef" hidden></button>
          <small data-dv="mediaStatus" role="status" hidden></small>
          <input data-dv="imageFile" type="file" accept="image/*" hidden>
        </aside>
        <div class="dv-costs">
        <div class="dv-actions">
          <h2 data-dv="heading">Poziții</h2><span data-dv="hint"></span>
          <button data-dv="add" class="dv-primary" aria-controls="dv-picker">${icon('add')}Adaugă poziție</button>
        </div>
        <div id="dv-picker" data-dv="picker" hidden></div>
        <div data-dv="rows"></div>

      <section class="dv-bill" aria-label="Calcul manoperă și total">
        <div><span>Subtotal fără manoperă</span><strong data-dv="base"></strong></div>
        <div hidden><span>Manoperă la oră</span><strong data-dv="hourly"></strong></div>
        <div class="dv-labor">
          <label for="dv-labor-rate">Manoperă</label>
          <label class="dv-percent"><input id="dv-labor-rate" data-dv="percent" inputmode="decimal" autocomplete="off" maxlength="10" placeholder="0" aria-label="Procent manoperă" aria-describedby="dv-labor-error"><span>%</span></label>
          <strong data-dv="labor" aria-live="polite"></strong>
        </div>
        <small id="dv-labor-error" data-dv="laborError" class="warn" hidden>Introdu un procent pozitiv sau zero, cu cel mult două zecimale.</small>
        <div class="dv-final"><span data-dv="finalLabel"></span><strong data-dv="final"></strong></div>
      </section>
      <footer><button data-dv="delete">${icon('remove')}Șterge deviz</button></footer>

        </div></div></section>
      <dialog data-dv="large" aria-label="Imagine mobilier">
        <header><button data-zoom="-50" aria-label="Micșorează">−</button><button data-zoom="50" aria-label="Mărește">+</button>
        <button>Închide</button></header><div><img alt="Mobilier"></div>
      </dialog>
      <dialog data-dv="dialog"  aria-labelledby="dv-heading">
        <header><h2 id="dv-heading"></h2><button aria-label="Închide" data-dv="close">${icon('close')}</button></header>
        <div data-dv="body"></div>
      </dialog>`;
    bindMedia();
    get('percent').oninput=e=>{
      doc.laborPercent=e.target.value;
      totals();save();
    };
    get('new').onclick=newEstimate;
    get('close').onclick=()=>get('dialog').close();
    get('list').onclick=library;
    get('delete').onclick=()=>{
      if(!confirm('Ștergi devizul „'+displayName(doc)+'” de pe acest dispozitiv?'))return;
      try {
        if(localStorage.getItem(key+doc.id)!==(saved??null))return alert('Deviz modificat în altă fereastră. Redeschide-l înainte de ștergere.');
        localStorage.removeItem(key+doc.id);
      }catch{return alert('Nu am putut șterge devizul.');}
      mediaStore(doc.id,[],()=>({models:null,photo:null,view:null,card:null})).catch(reportMedia);
      doc=null;saved=null;
      get('status').classList.remove('warn');
      library();
    };
    get('title').oninput=e=>{doc.title=e.target.value;save();};
    get('title').onchange=()=>{get('title').title=displayName(doc);};
    get('add').onclick=()=>{
      if(get('picker').hidden)chooseItem();
      else get('picker').hidden=true;
      render();
    };
    get('rows').onclick=e=>{
      const b=e.target.closest('button');
      if(!b)return;
      const i=Number(b.closest('[data-index]').dataset.index),type=typeOf(doc.rows[i]);
      if(b.dataset.action==='another'){
        if(type==='Nett Front')return frontDialog(-1);
        return editItem(type,-1,i);
      }
      editItem(type,i);
    };
    get('pdf').onclick=download;
    get('offer').onclick=offerDialog;
  }
  function openDialog(heading,html){
    byId('dv-heading').textContent=heading;
    const body=get('body');
    body.innerHTML=html;
    refreshEditorReference();
    if(!get('dialog').open)get('dialog').showModal();
    get('dialog').scrollTop=0;
  }
  function refreshEditorReference(){
    const body=get('body');
    body.querySelector('.dv-look')?.remove();
    const withImage=displayUrl&&body.querySelector('.nf-form,.dv-edit');
    body.classList.toggle('dv-beside',!!withImage);
    if(withImage){
      const look=document.createElement('button');look.type='button';look.className='dv-look';
      look.setAttribute('aria-label','Mărește imaginea mobilierului');
      look.innerHTML='<img alt="Mobilierul din deviz">'+icon('search');
      look.firstChild.src=displayUrl;look.onclick=showLarge;body.append(look);
    }
  }
  const furniturePaths={
    'Bucătărie':'M2 4h20v6H2zM9 4v6m6-6v6M2 14h20v7H2zM9 14v7m6-7v7M2 17h7m6 0h7M12 14v-2h1',
    'Sufragerie':'M5 12V8a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v4M2 17v-5a2 2 0 0 1 4 0v2h12v-2a2 2 0 0 1 4 0v5a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2zm3 2v2m14-2v2m-7-16v9',
    'Dormitor':'M2 20v-7h20v7m0-3H2M4 13V6a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v7M6 13V9h5v4m2 0V9h5v4',
    'Dulap':'M4 3h16v17H4zM12 3v17M9 10v3m6-3v3M6 20v1m12-1v1',
    'Masă':'M2 7h20v3H2zM5 10 4 20m15-10 1 10M5 13h14',
    'Birou':'M2 9h20v3H2zM4 12v8m10-8v7h6v-7m-6 3.5h6M6 9V4h7v5',
    'Comodă':'M3 6h18v13H3zM3 12.5h18M10 9h4m-4 7h4M5 19v2m14-2v2',
    'Altele':'M4 4h6v6H4zm10 0h6v6h-6zM4 14h6v6H4zm13 0v6m-3-3h6'
  };
  function furnitureIcon(type){
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+(furniturePaths[type]||furniturePaths.Altele)+'"/></svg>';
  }
  function displayName(item){
    const name=item.title.trim()||'Deviz fără nume';
    return name&&normalize(name)!==normalize(item.type)?name+' · '+item.type:item.type;
  }
  // Keep the gallery light. Opening a card reads its reference, never its 3D geometry.
  let dbPromise,mediaRevision=0,displayUrl='',inGallery=true;
  const imagePath='M3 4h18v16H3zM3 16l5-5 5 5 3-3 5 5M16 8a1 1 0 1 0 0 .1';
  const cubePath='M12 2 3 7v10l9 5 9-5V7zM3 7l9 5 9-5M12 12v10M8 5l9 5';
  const glyph=path=>'<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+path+'"/></svg>';
  function mediaDb(){
    if(!dbPromise)dbPromise=new Promise((resolve,reject)=>{
      const req=indexedDB.open('atelier-devize-media',1);
      req.onupgradeneeded=()=>req.result.createObjectStore('files');
      req.onerror=()=>reject(req.error);
      req.onsuccess=()=>{req.result.onversionchange=()=>{req.result.close();dbPromise=null;};resolve(req.result);};
    }).catch(err=>{dbPromise=null;throw err;});
    return dbPromise;
  }
  async function mediaStore(id,keys,change,target=id){
    const db=await mediaDb();
    return new Promise((resolve,reject)=>{
      const tx=db.transaction('files',change?'readwrite':'readonly'),store=tx.objectStore('files');
      const data={};let remaining=keys.length;
      tx.oncomplete=()=>resolve(data);
      tx.onabort=()=>reject(tx.error||Error('Salvarea nu a reușit.'));
      function commit(){
        if(!change)return;
        let patch;
        try{patch=change(data);}catch(err){tx.abort();reject(err);return;}
        for(const [key,value] of Object.entries(patch||{})){
          if(value==null)store.delete(target+':'+key);
          else store.put(value,target+':'+key);
        }
      }
      if(!remaining)commit();
      for(const key of keys){
        const req=store.get(id+':'+key);
        req.onsuccess=()=>{data[key]=req.result;if(!--remaining)commit();};
      }
    });
  }
  async function copyReferences(source,id){
    try{
      await mediaStore(source,['photo','view','models','card'],data=>data,id);
      await showReference(id);
    }catch(err){
      if(doc?.id===id)reportMedia(Error('Fotografia sau modelul nu au putut fi copiate. Verifică devizul inițial.'));
    }
  }
  function reportMedia(err){
    const text=err.name==='QuotaExceededError'?'Nu mai este spațiu local pentru fișier.':err.message||'Nu pot accesa fișierele locale.';
    get('mediaStatus').textContent=text;
    get('mediaStatus').hidden=false;
  }
  async function picture(file){
    const url=URL.createObjectURL(file),img=new Image(),canvas=document.createElement('canvas');
    try{
      img.src=url;await img.decode();
      const draw=(limit)=>{
        const k=Math.min(1,limit/Math.max(img.naturalWidth,img.naturalHeight));
        canvas.width=Math.max(1,Math.round(img.naturalWidth*k));canvas.height=Math.max(1,Math.round(img.naturalHeight*k));
        const ctx=canvas.getContext('2d',{alpha:false});
        ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
        ctx.drawImage(img,0,0,canvas.width,canvas.height);
      };
      draw(2200);
      const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.94));
      if(!blob)throw Error();
      draw(520);
      return {blob,thumb:canvas.toDataURL('image/jpeg',.84)};
    }catch{throw Error('Nu am putut citi imaginea. Încearcă un fișier JPG, PNG sau WebP.');}
    finally{canvas.width=canvas.height=1;URL.revokeObjectURL(url);}
  }
  function releaseReference(){
    mediaRevision++;
    if(displayUrl)URL.revokeObjectURL(displayUrl);
    displayUrl='';get('photo').removeAttribute('src');get('photo').hidden=true;
    get('body').querySelector('.dv-look')?.remove();
    get('reference').disabled=true;get('placeholder').hidden=false;
    get('switchRef').hidden=get('removePhoto').hidden=true;
    get('mediaStatus').hidden=true;
    get('modelsLabel').textContent='Model 3D';
    get('imageLabel').textContent='Imagine';
  }
  async function showReference(id){
    if(inGallery||doc?.id!==id){
      if(inGallery)for(const tile of get('saved').children){
        if(tile.dataset.estimateId===id)tile.dispatchEvent(new Event('dv-cover-change'));
      }
      return;
    }
    const token=++mediaRevision;
    try{
      const {photo,view,card}=await mediaStore(id,['photo','view','card']);
      if(token!==mediaRevision||doc?.id!==id)return;
      const isModel=!!view&&(!photo||card?.preferModel);
      const shown=isModel?view:photo;
      releaseReference();
      get('modelsLabel').textContent=card?.count?'Modele 3D · '+card.count:'Model 3D';
      get('imageLabel').textContent=photo?'Schimbă poza':'Imagine';
      get('removePhoto').hidden=!photo;
      get('switchRef').hidden=!photo||!view;
      get('switchRef').textContent=isModel?'Vezi fotografia':'Vezi captura 3D';
      if(!shown){if(get('dialog').open)refreshEditorReference();return;}
      displayUrl=URL.createObjectURL(shown.blob);
      get('photo').src=displayUrl;get('photo').hidden=false;
      get('reference').disabled=false;get('placeholder').hidden=true;
      if(get('dialog').open)refreshEditorReference();
    }catch(err){if(token===mediaRevision)reportMedia(err);}
  }
  function makeCard(photo,view,count,preferModel,ids=[]){
    return {count,ids,preferModel,thumb:((preferModel&&view)||photo||view)?.thumb};
  }
  async function setPhoto(id,file){
    const photo=file?await picture(file):null;
    if(!localStorage.getItem(key+id))return;
    await mediaStore(id,['view','card'],({view,card})=>({photo,card:makeCard(photo,view,card?.count||0,!photo,card?.ids)}));
    await showReference(id);
  }
  function showLarge(){
    if(!displayUrl)return;
    const modal=get('large'),img=modal.querySelector('img');
    img.src=displayUrl;img.style.width=img.style.height='100%';
    modal.showModal();
    const box=img.parentElement;
    box.scrollTop=box.scrollLeft=0;
    modal.onclose=()=>img.removeAttribute('src');
    modal.onclick=e=>{
      const b=e.target.closest('button');
      if(!b)return;
      if(!b.dataset.zoom)return modal.close();
      const old=parseInt(img.style.width),next=Math.min(400,Math.max(100,old+Number(b.dataset.zoom)));
      img.style.width=img.style.height=next+'%';
      box.scrollLeft=(box.scrollLeft+box.clientWidth/2)*next/old-box.clientWidth/2;
      box.scrollTop=(box.scrollTop+box.clientHeight/2)*next/old-box.clientHeight/2;
    };
  }
  async function open3d(id,initialFile){
    const button=get('models');
    if(button.disabled)return;
    button.disabled=true;
    try{
      window.dispatchEvent(new CustomEvent('atelier-heavy-view-open'));
      const [viewer,{models=[],card}]=await Promise.all([import('../models/viewer.js?v=1.36.0'),mediaStore(id,['models','card'])]);
      if(doc?.id!==id||inGallery||panel.hidden)return;
      let ids=models.map(m=>m.id);
      async function snapshot({blob,model},auto){
        if(!ids.includes(model.id))return;
        const view={...await picture(blob),modelId:model.id};
        await mediaStore(id,['card','photo','view'],({photo,card,view:existing})=>{
          if(!ids.includes(model.id)||!card?.count||auto&&existing||!localStorage.getItem(key+id))return;
          return {view,card:makeCard(photo,view,card.count,!auto||!photo,card.ids)};
        });
        await showReference(id);
      }
      viewer.openModels({models,initialFile,estimate:true,needPreview:!card?.thumb||!card?.count,
        onCapture:snapshot,
        onChange:async next=>{
          const nextIds=next.map(m=>m.id);
          await mediaStore(id,['card','photo','view'],({photo,view,card})=>{
            if(!localStorage.getItem(key+id)||JSON.stringify(card?.ids||[])!==JSON.stringify(ids))throw Error('Devizul s-a modificat în altă fereastră. Redeschide-l.');
            const kept=nextIds.includes(view?.modelId)?view:null;
            return {models:next,view:kept,card:{...makeCard(photo,kept,next.length,card?.preferModel),ids:nextIds}};
          });
          ids=nextIds;await showReference(id);
        }
      });
    }catch(err){if(doc?.id===id)reportMedia(err);}
    finally{button.disabled=false;}
  }
  async function attach(file){
    if(!file)return;
    const id=doc.id;
    if(/\.(skp|glb)$/i.test(file.name))return open3d(id,file);
    get('upload').disabled=true;
    get('upload').setAttribute('aria-busy','true');
    get('removePhoto').disabled=true;
    get('imageLabel').textContent='Se încarcă…';
    try{await setPhoto(id,file);}catch(err){if(doc?.id===id)reportMedia(err);}
    finally{
      get('upload').disabled=get('removePhoto').disabled=false;
      get('upload').removeAttribute('aria-busy');
      get('imageLabel').textContent=get('removePhoto').hidden?'Imagine':'Schimbă poza';
    }
  }
  function bindMedia(){
    get('upload').onclick=()=>get('imageFile').click();
    get('imageFile').onchange=e=>{const file=e.target.files[0];e.target.value='';attach(file);};
    get('models').onclick=()=>open3d(doc.id);
    get('reference').onclick=showLarge;
    get('switchRef').onclick=async()=>{
      const id=doc.id;
      try{
        await mediaStore(id,['photo','view','card'],({photo,view,card})=>({card:makeCard(photo,view,card.count,!card.preferModel,card.ids)}));
        await showReference(id);
      }catch(err){reportMedia(err);}
    };
    get('removePhoto').onclick=()=>{
      if(confirm('Elimini fotografia din acest deviz?'))setPhoto(doc.id,null).catch(reportMedia);
    };
  }

  function enterEstimate(){
    inGallery=false;
    get('saved').replaceChildren();
    get('gallery').hidden=true;get('work').hidden=false;
    releaseReference();
    get('picker').hidden=true;
    render();
    showReference(doc.id);
    panel.scrollIntoView({block:'start'});
    getRate();
  }
  function library(){
    if(doc&&get('status').classList.contains('warn')&&!save())return;
    releaseReference();inGallery=true;
    get('work').hidden=true;get('gallery').hidden=false;
    const search=get('find'),results=get('saved'),entries=loadList();
    const tiles=entries.map(({item},i)=>{
      const {bad,total,used,invalid}=summary(item);
      const stamp=item.updated?new Date(item.updated).toLocaleDateString('ro-RO'):'';
      const tile=document.createElement('button');
      tile.type='button';tile.dataset.open=i;
      tile.innerHTML='<span class="dv-cover">'+furnitureIcon(item.type)+'</span>'+
        '<span class="dv-card-copy"><b>'+escape(item.title.trim()||'Deviz fără nume')+'</b>'+
        '<span>'+escape(item.type)+' · '+stamp+'</span>'+
        '<strong>'+(bad||invalid?'De completat':used.length?money(total)+' lei':'Fără poziții')+icon('arrow')+'</strong></span>';
      const cover=tile.querySelector('.dv-cover');
      function loadCover(){
        mediaStore(item.id,['card']).then(({card})=>{
        if(!tile.isConnected||!card)return;
        cover.innerHTML=furnitureIcon(item.type);
        if(card.thumb){
          const image=new Image();image.loading='lazy';image.alt='';image.src=card.thumb;
          cover.replaceChildren(image);
        }
        if(card.count){
          const tag=document.createElement('span');
          tag.innerHTML=glyph(cubePath)+'3D';cover.append(tag);
        }
        }).catch(()=>{});
      }
      tile.dataset.estimateId=item.id;
      tile.addEventListener('dv-cover-change',loadCover);
      loadCover();
      return {tile,keywords:normalize(displayName(item))};
    });
    const empty=document.createElement('p');
    empty.className='dv-no-results';
    results.replaceChildren(...tiles.map(r=>r.tile),empty);
    function show(){
      const words=normalize(search.value.trim()).split(/\s+/);
      for(const {tile,keywords} of tiles)tile.hidden=!words.every(v=>keywords.includes(v));
      empty.hidden=tiles.some(r=>!r.tile.hidden);
      empty.textContent=storageError?'Unele devize locale nu au putut fi citite.':entries.length?'Niciun deviz găsit.':'Creează primul deviz pentru mobilierul tău.';
    }
    search.oninput=show;
    results.onclick=e=>{
      const b=e.target.closest('[data-open]');if(!b)return;
      const id=entries[b.dataset.open].item.id;
      const entry=loadList().find(record=>record.item.id===id);
      if(!entry)return library();
      select(entry);
      get('status').textContent='Salvat pe acest dispozitiv';
      enterEstimate();
    };
    show();
    panel.scrollIntoView({block:'start'});
  }

  function newEstimate(){
    if(get('status').classList.contains('warn')&&!save())return;
    openDialog('Deviz nou',`<form class="dv-create">
      <label>Nume deviz<input data-dv="custom" required maxlength="85" autocomplete="off" placeholder="Ex. Apartament Timișoara" autofocus></label>
      <fieldset><legend>Tip mobilier</legend>
        <div class="dv-room-grid">${Object.keys(furniturePaths).map(t=>
          '<label><input type="radio" name="room" required value="'+t+'"><span>'+furnitureIcon(t)+t+'</span></label>'
        ).join('')}</div>
      </fieldset>
      <div data-dv="preview" aria-live="polite"></div>
      <div class="dv-link-file">
        <label for="dv-attach">${glyph(imagePath)}<span data-dv="fileLabel">Imagine sau model 3D</span><small>Opțional</small></label>
        <input id="dv-attach" data-dv="attachment" type="file" accept="image/*,.skp,.glb">
        <button type="button" data-dv="clearFile" hidden aria-label="Renunță la fișier">${icon('close')}</button>
      </div>
      <div class="dv-create-footer"><button type="button" data-dv="cancel">Renunță</button>
        <button type="submit" class="dv-primary" disabled>${icon('add')}Creează deviz</button></div>
    </form>`);
    const name=get('custom'),form=name.form,submit=form.querySelector('button[type=submit]');
    const room=()=>form.elements.room.value;
    function update(){
      const type=room(),title=name.value.trim();
      submit.disabled=!title||!type;
      get('preview').textContent=type?templates[type].length?'Sugestii pentru '+type.toLocaleLowerCase('ro')+' · '+templates[type].map(typeLabel).join(', '):'Deviz liber, cu materiale la alegere.':'';
    }
    form.oninput=update;
    form.onchange=update;
    const attachment=get('attachment');
    attachment.onchange=()=>{
      get('fileLabel').textContent=attachment.files[0]?.name||'Imagine sau model 3D';
      get('clearFile').hidden=!attachment.files.length;
    };
    get('clearFile').onclick=()=>{attachment.value='';attachment.onchange();};
    get('cancel').onclick=()=>get('dialog').close();
    form.onsubmit=e=>{
      e.preventDefault();
      if(!name.value.trim()||!room())return;
      const file=attachment.files[0];
      get('find').value='';doc=create(room(),name.value);saved=null;
      const ok=save();
      get('dialog').close();enterEstimate();
      if(ok&&file)attach(file);
      if(!ok&&file)reportMedia(Error('Devizul nu este salvat. Încearcă din nou după eliberarea spațiului.'));

    };
    name.focus({preventScroll:true});
  }

  // Geometry measured on the 794 x 1123 Canva sheet. Only client-facing
  // descriptions, prices and the issue date are passed into the renderer.
  const offerLogo=new Image();
  offerLogo.src='data:image/png;base64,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';
  const offerMoney=n=>n==null?'—':(n%100?money(n):(n/100).toLocaleString('ro-RO'));
  function offerLines(ctx,text,center){
    const limit=center?496:479;
    ctx.font='16px Arial, sans-serif';
    const result=[];
    for(const paragraph of text.split(/\r?\n/)){
      let line='';
      for(const word of paragraph.trim().split(/\s+/)){
        if(line&&ctx.measureText(line+' '+word).width>limit){
          result.push(line);line='';
        }
        if(line)line+=' ';
        if(ctx.measureText(word).width<=526){line+=word;continue;}
        for(const letter of word){
          if(ctx.measureText(line+letter).width>limit){result.push(line);line='';}
          line+=letter;
        }
      }
      result.push(line);
    }
    return result;
  }
  function offerPages(ctx,rows){
    const pages=[[]],capacity=545;
    let space=capacity;
    for(const [index,row] of rows.entries()){
      const lines=offerLines(ctx,row.description.trim()||'…',rows.length>1);
      const height=n=>28.8+22.4*n;
      for(let start=0;start<lines.length;){
        if(space<height(1)||(height(lines.length-start)<=capacity&&height(lines.length-start)>space)){
          pages.push([]);space=capacity;
        }
        const count=Math.min(lines.length-start,Math.floor((space-28.8)/22.4));
        pages.at(-1).push({number:index+1,lines:lines.slice(start,start+count),height:height(count),
          price:start+count===lines.length?offerMoney(row.price):''});
        space-=height(count);
        start+=count;
      }
    }
    return pages;
  }
  function drawOffer(ctx,model,page){
    const {pages,stamp,total,center}=model;
    const red='#ff3131',left=28.68,first=79.5,second=632.2,right=765.02;
    ctx.fillStyle='white';ctx.fillRect(0,0,794,1123);
    ctx.textBaseline='middle';
    function text(value,x,y,size=16,bold=false,align='left',color='#000',width=0){
      ctx.font=(bold?'bold ':'')+size+'px Arial, sans-serif';
      ctx.fillStyle=color;ctx.textAlign=align;
      ctx.save();ctx.translate(x,y);
      if(width&&value)ctx.scale(width/ctx.measureText(value).width,1);
      ctx.fillText(value,0,0);ctx.restore();
    }
    function centerText(value,x,y,width,bold=false,color='#000'){
      ctx.font=(bold?'bold ':'')+'16px Arial, sans-serif';
      text(value,x,y,16,bold,'center',color,Math.min(width,ctx.measureText(value).width*1.04));
    }
    text('LUCACIU TRAIAN "TRAIE" PFA',26.59,70,18.67,true,'left','#000',275);
    text('COM SAGU JUD ARAD NR 188/A',26.3,88.8,13.33,false,'left','#000',204.5);
    text('COD FISCAL 20821540',26.3,104.1,13.33,false,'left','#000',146.25);
    text('REGISTRUL COMERTULUI F02/1360/2006',21.25,119.44,13.33,false,'left','#000',279);
    if(offerLogo.naturalWidth)ctx.drawImage(offerLogo,625.73,18.12,156.63,156.63);
    text('Ofertă de preț',397,233,42.67,true,'center','#000',296);
    text('Prețul total include materialele, manopera și montajul.',left,314.5,16,true,'left',red,426.34);
    let y=337.87;
    ctx.fillStyle='#d9d9d9';const head=center?74:53;ctx.fillRect(left,y,right-left,head);
    ctx.lineWidth=2;ctx.strokeStyle='#000';ctx.beginPath();
    function rule(a,b,c,d){ctx.moveTo(a,b);ctx.lineTo(c,d);}
    rule(left,y,right,y);
    centerText('Nr.',54,y+head/2,37,true);
    centerText('Denumire produs',356,y+head/2,520,true);
    centerText('Preț/RON',699,y+head/2,113,true);
    y+=head;rule(left,y,right,y);
    for(const r of pages[page]){
      const mid=y+r.height/2;
      centerText(String(r.number),54,mid,41);
      r.lines.forEach((v,i)=>text(v,center?356:92,mid+(i-(r.lines.length-1)/2)*22.4,16,false,center?'center':'left','#000',
        v?Math.min(528,ctx.measureText(v).width*1.07):0));
      centerText(r.price,699,mid,114);
      y+=r.height;rule(left,y,right,y);
    }
    if(page===pages.length-1){
      centerText('TOTAL',356,y+26,490,true);
      centerText(offerMoney(total),699,y+26,116,true,red);
      y+=51.2;rule(left,y,right,y);
    }
    for(const x of [left,first,second,right])rule(x,337.87,x,y);
    ctx.stroke();
    if(pages.length>1)text((page+1)+' / '+pages.length,397,1009,13,false,'center');
    text('Data emiterii ofertei:',18.51,1009,17.33,false,'left','#000',172.4);
    text(stamp,199.8,1009,16,true,'left','#000',87);
    text('Telefon: 0754 296 236',580.64,1009,16,false,'left','#000',168.69);
    text('*Oferta de preț este valabilă timp de 7 zile calendaristice de la data emiterii.',18.51,1067.55,13.33,false,'left','#000',484.08);
    text('*Societatea nu este înregistrată în scopuri de TVA, conform art. 310 din Codul Fiscal. Prețurile afișate nu includ TVA.',18.51,1082.88,13.33,false,'left','#000',739.71);
  }
  async function exportOffer(model,title){
    await offerLogo.decode();
    const pdf=await PDFLib.PDFDocument.create();
    pdf.setTitle('Ofertă de preț');
    const canvas=document.createElement('canvas');
    try{
      canvas.width=1985;canvas.height=2808;
      const ctx=canvas.getContext('2d',{alpha:false});
      ctx.scale(canvas.width/794,canvas.height/1123);
      for(let n=0;n<model.pages.length;n++){
        drawOffer(ctx,model,n);
        const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
        const png=await pdf.embedPng(await blob.arrayBuffer());
        pdf.addPage([595.28,841.89]).drawImage(png,{x:0,y:0,width:595.28,height:841.89});
      }
      savePdf(await pdf.save(),'Ofertă de preț - '+title+' - '+model.stamp);
    }finally{canvas.width=canvas.height=1;}
  }
  function savePdf(bytes,name){
    const link=document.createElement('a');
    link.href=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));
    link.download=name.replace(/[\\/:*?"<>|]/g,'-')+'.pdf';
    document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(link.href),60000);
  }

  function offerDialog(){
    const {used,bad,total,invalid}=summary();
    if(invalid||bad||!used.length)return;
    const entries=doc.offerRows?.length?doc.offerRows.map(r=>({...r})):[{description:'',amount:''}];
    openDialog('Ofertă de preț',`<div class="dv-offer">
      <div class="dv-brief">
        <div class="dv-offer-sum"><span>Total cu manoperă<strong>${money(total)} lei</strong></span>
          <span>Data emiterii<b data-dv="stamp"></b></span></div>
        <div data-dv="descriptions"></div>
        <button type="button" data-dv="append">${icon('add')}Adaugă descriere</button>
        <small data-dv="split">Ultimul preț se calculează automat din suma rămasă.</small>
        <small data-dv="feedback" role="status"></small>
        <button class="dv-primary" data-dv="sendPdf">${icon('pdf')}Descarcă oferta PDF</button>
      </div>
      <div class="dv-proof"><canvas width="794" height="1123" aria-label="Previzualizare ofertă A4"></canvas>
        <div data-dv="pageBar" hidden><button data-dv="prev" aria-label="Pagina anterioară">‹</button><span data-dv="page"></span><button data-dv="next" aria-label="Pagina următoare">›</button></div>
      </div></div>`);
    const host=get('descriptions'),editor=get('body').firstElementChild;
    const ctx=editor.querySelector('canvas').getContext('2d',{alpha:false});
    const feedback=get('feedback'),send=get('sendPdf');
    let page=0,model,busy=false,frame=0;
    get('dialog').addEventListener('close',()=>{cancelAnimationFrame(frame);ctx.canvas.width=ctx.canvas.height=1;},{once:true});
    function fields(){
      host.innerHTML=entries.map((row,i)=>{
        const auto=i===entries.length-1;
        return '<section data-pos="'+i+'"><div class="dv-offer-caption"><label for="of-'+i+'">Descriere '+(i+1)+'</label>'+
        (entries.length>1?'<button type="button" data-drop aria-label="Elimină descrierea '+(i+1)+'">'+icon('remove')+'</button>':'')+
        '</div><textarea rows="3" id="of-'+i+'" placeholder="Descrie mobilierul pentru client…">'+escape(row.description)+'</textarea>'+
        (entries.length===1?'':'<label class="dv-offer-price">'+(auto?'Diferență (lei)':'Preț (lei)')+
        '<input inputmode="decimal" autocomplete="off" placeholder="0,00" maxlength="16" '+(auto?'readonly':'value="'+escape(row.amount)+'"')+'></label>')+'</section>';
      }).join('');
      get('split').hidden=entries.length===1;
    }
    function refresh(){
      if(!editor.isConnected||!get('dialog').open)return;
      let rest=total,problem='';
      const rows=entries.map(({description,amount},i)=>{
        let price=rest;
        if(i!==entries.length-1){
          const value=amount.trim().replace(/^(\d{1,3}(?:\.\d{3})+)(?=,|$)/,m=>m.replaceAll('.','')).replace(',','.');
          const parts=value.split('.');
          price=/^\d{1,12}(?:\.\d{0,2})?$/.test(value)?Number(parts[0])*100+Number((parts[1]||'').padEnd(2,'0')):null;
          if(price===null)problem='Introdu prețul pentru rândul '+(i+1)+'.';
          else rest-=price;
        }
        return {description,price:price<0?null:price};
      });
      if(rest<0)problem='Prețurile depășesc totalul devizului cu '+money(-rest)+' lei.';
      const residual=host.querySelector('[readonly]');
      if(residual)residual.value=problem?'—':money(rest);
      if(problem)rows.at(-1).price=null;
      const blank=rows.findIndex(r=>!r.description.trim());
      const stamp=date(today());
      get('stamp').textContent=stamp;
      model={pages:offerPages(ctx,rows),stamp,total,center:rows.length>1};
      page=Math.min(page,model.pages.length-1);
      const storageWarning=get('status').classList.contains('warn');
      feedback.textContent=problem||(storageWarning?get('status').textContent:blank>=0?'Completează descrierea '+(blank+1)+'.':'');
      feedback.classList.toggle('warn',!!problem||storageWarning);
      send.disabled=busy||!!problem||blank>=0;
      showPage();
    }
    function showPage(){
      drawOffer(ctx,model,page);
      get('pageBar').hidden=model.pages.length===1;
      get('prev').disabled=!page;
      get('next').disabled=page===model.pages.length-1;
      get('page').textContent=(page+1)+' / '+model.pages.length;
    }
    function persist(){
      doc.offerRows=entries;
      save();
    }
    host.oninput=e=>{
      const section=e.target.closest('section');
      const row=entries[section.dataset.pos];
      if(e.target.tagName==='TEXTAREA')row.description=e.target.value;
      else if(!e.target.readOnly)row.amount=e.target.value;
      persist();
      send.disabled=true;
      cancelAnimationFrame(frame);frame=requestAnimationFrame(refresh);
    };
    host.onclick=e=>{
      const b=e.target.closest('[data-drop]');
      if(!b||busy)return;
      const i=Number(b.closest('section').dataset.pos);
      if(entries[i].description.trim()&&!confirm('Elimini descrierea '+(i+1)+' din ofertă?'))return;
      entries.splice(i,1);
      entries.at(-1).amount='';
      persist();fields();refresh();
    };
    get('append').onclick=()=>{
      if(busy)return;
      entries.push({description:'',amount:''});
      persist();fields();refresh();
      page=model.pages.length-1;showPage();
      const last=host.lastElementChild.querySelector('textarea');
      last.focus({preventScroll:true});last.scrollIntoView({block:'nearest'});
    };
    get('prev').onclick=()=>{if(page){page--;showPage();}};
    get('next').onclick=()=>{if(page<model.pages.length-1){page++;showPage();}};
    send.onclick=async()=>{
      refresh();if(send.disabled)return;
      busy=true;send.disabled=true;
      editor.inert=true;
      try{
        await exportOffer(model,doc.type);
        if(editor.isConnected&&get('dialog').open)get('dialog').close();
      }catch(error){
        console.error(error);
        feedback.textContent='Exportul ofertei a eșuat. Încearcă din nou.';
        feedback.classList.add('warn');
      }finally{busy=false;editor.inert=false;send.disabled=false;}
    };
    fields();refresh();
    if(!offerLogo.complete)offerLogo.addEventListener('load',refresh,{once:true});
  }

  async function download(){
    const {used,bad,total,minimum,base,hourly,percent,labor,invalid}=summary();
    if(!used.length||bad||invalid)return;
    const snapshot=JSON.parse(JSON.stringify({title:doc.title.trim()||'Deviz fără nume',type:doc.type,rows:used}));
    const button=get('pdf');
    button.disabled=true;
    const canvas=document.createElement('canvas');
    try{
      const pdf=await PDFLib.PDFDocument.create();
      pdf.setTitle(displayName(snapshot));
      canvas.width=1190;canvas.height=1684;
      const ctx=canvas.getContext('2d');
      ctx.scale(2,2);
      function print(text,x,y,size=10,bold=false,right=false,color='#193550',width=520){
        ctx.font=(bold?'bold ':'')+size+'px Arial, sans-serif';
        ctx.fillStyle=color;ctx.textAlign=right?'right':'left';ctx.fillText(text,x,y,width);
      }
      function wrap(value,size,bold,width){
        ctx.font=(bold?'bold ':'')+size+'px Arial, sans-serif';
        const lines=[];
        let part='';
        for(const word of value.trim().split(/\s+/)){
          if(part&&ctx.measureText(part+' '+word).width>width){lines.push(part);part='';}
          if(part)part+=' ';
          for(const c of word){
            if(ctx.measureText(part+c).width>width){lines.push(part);part='';}
            part+=c;
          }
        }
        if(part)lines.push(part);
        return lines;
      }
      const sheets=[[]];
      const capacity=percent?(hourly?480:504):556;
      let space=capacity;
      for(const group of sections(snapshot.rows)){
        let chunk;
        for(const i of group.entries){
          const r=snapshot.rows[i];
          const title=wrap(rowTitle(r),10,true,242);
          const desc=wrap(r.front?frontInfo(r):detailsOf(r),9,false,242);
          const height=Math.max(34,14+12*(title.length+desc.length));
          if(space<height+(chunk?0:30)){
            sheets.push([]);space=capacity;chunk=null;
          }
          if(!chunk){
            chunk={name:group.name+(i!==group.entries[0]?' (continuare)':''),sum:null,rows:[]};
            sheets.at(-1).push(chunk);space-=30;
          }
          chunk.rows.push({r,title,desc,height});space-=height;
        }
        chunk.sum=group.sum;
      }

      const pages=sheets.length;
      const stamp=new Date().toLocaleDateString('ro-RO');
      for(let page=0;page<pages;page++){
        ctx.fillStyle='#fff';ctx.fillRect(0,0,595,842);
        ctx.fillStyle='#183550';ctx.fillRect(0,0,595,6);
        print('LA TÂMPLAR',34,42,12,true);
        print('DEVIZ MOBILIER    /    '+stamp,561,42,10,true,true,'#526b82');
        ctx.font='bold 22px Arial, sans-serif';
        if(ctx.measureText(snapshot.title).width>520){
          const half=Math.floor(snapshot.title.length/2);
          const gap=snapshot.title.lastIndexOf(' ',half+8);
          const cut=gap>half-9?gap:half;
          print(snapshot.title.slice(0,cut),34,66,16,true);
          print(snapshot.title.slice(cut).trim(),34,85,16,true);
        }else print(snapshot.title,34,81,22,true);
        print(snapshot.type+'   ·   '+snapshot.rows.length+(snapshot.rows.length===1?' poziție':' poziții'),34,103,10,false,false,'#526b82');
        ctx.fillStyle='#203f5b';ctx.fillRect(34,119,527,29);
        print('Material',43,138,10,true,false,'#fff');
        for(const [text,x] of [['Cant.',344],['U.M.',389],['Lei / UM',469],['Total lei',552]])print(text,x,138,10,true,true,'#fff');
        let y=148;
        for(const group of sheets[page]){
          ctx.fillStyle='#eaf2f8';ctx.fillRect(34,y,527,30);
          print(group.name,43,y+19,11,true);
          if(group.sum!==null)print(money(group.sum)+' lei',552,y+19,11,true,true);
          y+=30;
          for(const {r,title,desc,height} of group.rows){
            const start=y+(height-12*(title.length+desc.length))/2+10;
            title.forEach((v,n)=>print(v,43,start+n*12,10,true,false,'#193550',242));
            desc.forEach((v,n)=>print(v,43,start+(title.length+n)*12,9,false,false,'#466582',242));
            for(const [v,x,w] of [[r.qty.replace('.',','),344,55],[r.unit,389,41],[money(decimal(r.price,2)),469,76],[money(calculate(r).sum),552,80]])print(v,x,y+height/2+4,10,x===552,true,'#193550',w);
            y+=height;ctx.fillStyle='#d3e0eb';ctx.fillRect(34,y-1,527,0.6);
          }
        }

        if(page===pages-1){
          if(percent){
            const billLine=(label,value)=>{
              print(label,45,y+18,11,true);
              print(money(value)+' lei',549,y+18,11,true,true);
              y+=24;
            };
            billLine('Subtotal fără manoperă',base);
            if(hourly)billLine('Manoperă la oră',hourly);
            billLine('Manoperă · '+(percent/100).toLocaleString('ro-RO',{maximumFractionDigits:2})+'%',labor);
          }
          ctx.fillStyle='#193550';ctx.fillRect(34,y+10,527,42);
          print(minimum?'Total estimat':'Total deviz',45,y+37,12,true,false,'white');
          print(money(total)+' lei',549,y+38,18,true,true,'white',330);
        }
        if(snapshot.rows.some(r=>r.front))print('Nett Front · lista 06.04.2026 · TVA conform fiecărei poziții. Totalul se calculează înainte de rotunjirea prețului unitar.',34,789,9);
        print('Prețuri orientative, în lei. Verifică tarifele înainte de comandă.',34,805,9);
        print((page+1)+' / '+pages,561,805,10,true,true);

        const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
        const png=await pdf.embedPng(await blob.arrayBuffer());
        pdf.addPage([595,842]).drawImage(png,{x:0,y:0,width:595,height:842});
      }
      savePdf(await pdf.save(),'Deviz - '+displayName(snapshot));
    }catch(error){console.error(error);alert('Exportul PDF a eșuat. Verifică dacă aplicația s-a încărcat complet.');}
    finally{canvas.width=canvas.height=1;if(doc&&!inGallery)totals();}
  }
  nav.addEventListener('click',()=>{
    for(const el of [document.querySelector('#projectManagerView>.project-manager-content'),...['workspaceNotes','workspaceInventory','workspaceHandles','workspaceAbout'].map(byId)])el.hidden=true;
    otherNavs.forEach(n=>n.removeAttribute('aria-current'));
    nav.setAttribute('aria-current','page');panel.hidden=false;
    window.atelierNotes?.manager?.suspendPreviews?.(true);
    window.dispatchEvent(new CustomEvent('atelier-notes-inactive'));
    if(!initialized){mount();initialized=true;}
    library();
  });
  for(const n of [...otherNavs,...['backToProjects','pmNewProject','pmImportProject'].map(byId)])n?.addEventListener('click',()=>{
    if(initialized){releaseReference();get('saved').replaceChildren();inGallery=true;}
    panel.hidden=true;nav.removeAttribute('aria-current');
  },{capture:true});

})();