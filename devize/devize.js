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
    const rows = templates[type].map(name=>line(name));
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
        get('title').value=doc.title;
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
    'MDF':['boards','m²','Model / finisaj','pal','thickness','size','use'],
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
  function chooseItem(){
    openDialog('Adaugă poziție','<div class="dv-choose">'+categories.map(([id,label])=>
      '<section><h3>'+label+'</h3><div>'+Object.keys(specs).filter(t=>specs[t][0]===id).map(t=>
        '<button type="button" data-item="'+t+'">'+t+'</button>').join('')+
        (id==='boards'?'<button type="button" data-item="Nett Front">Uși Nett Front</button>':'')+'</div></section>'
    ).join('')+'</div>');
    get('body').firstElementChild.onclick=e=>{
      const type=e.target.closest('button')?.dataset.item;
      if(!type)return;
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
    const input=(key,title,placeholder='',presets=[])=>{
      const value=key==='pal'?palCode(row):key==='name'&&row.name===type?'':row[key]||'';
      const numbers=['edge','width','height','length','spacing','thickness','angle','load','qty','price'].includes(key);
      if(key==='length'&&['Glisiere','Sertare'].includes(type))presets=['350','400','450','500','550'];
      return '<div class="dv-field"><label>'+title+
        '<input data-field="'+key+'" value="'+escape(value)+'" placeholder="'+escape(placeholder)+'" autocomplete="off" '+
        (numbers?'inputmode="decimal" ':'')+'maxlength="'+(key==='name'?115:key==='note'?240:numbers?12:65)+'"></label>'+
        (presets.length?'<div class="dv-suggest">'+presets.map(v=>'<button type="button" data-value="'+v+'">'+v+'</button>').join('')+'</div>':'')+'</div>';
    };
    openDialog(type,'<form class="dv-edit">'+
      '<div class="dv-main-field">'+input('name',label,type==='Glisiere'?'Ex. Blum Tandem':type==='Cant ABS'?'Ex. Stejar natural':type==='Altele'?'Ex. Consumabile':type)+'</div>'+
      '<div class="dv-specs">'+keys.map(k=>input(k,...fields[k])).join('')+'</div>'+
      '<div class="dv-numeric">'+input('qty','Cantitate','0')+
        '<label>Unitate<select data-field="unit">'+units.map(u=>option(u,u,u===(row.unit||defaultUnit))).join('')+'</select></label>'+
        input('price','Lei / unitate','0,00')+'</div>'+
      input('note',...fields.note)+
      '<div class="dv-edit-total" role="status"><span></span><strong></strong></div>'+
      '<div class="dv-edit-foot"><button type="button" data-dv="remove">'+icon('remove')+'Elimină</button>'+
        '<button type="button" data-dv="duplicate">'+icon('copy')+'Duplică</button>'+
        '<button type="submit" class="dv-primary">Gata</button></div></form>');
    const form=get('body').querySelector('form');
    get('dialog').addEventListener('close',render,{once:true});
    if(type==='MDF'&&untouched(row)){
      const choice=document.createElement('button');
      choice.type='button';choice.textContent='Configurează uși Nett Front';
      choice.onclick=()=>frontDialog(index);
      form.prepend(choice);
      form.addEventListener('input',()=>{choice.hidden=true;},{once:true});
    }
    function previewItem(){
      const result=calculate(row);
      const problem=get('status').classList.contains('warn');
      const info=form.querySelector('.dv-edit-total span');
      info.textContent=problem?get('status').textContent:result.bad?'Completează cantitatea și prețul.':
        result.skip?'Total poziție':'Salvat local';
      info.classList.toggle('warn',problem||!!result.bad);
      form.querySelector('strong').textContent=result.sum!=null?money(result.sum)+' lei':'—';
      get('remove').hidden=index<0;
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
  function summary(rows=doc.rows){
    const used=[];
    let bad=0,total=0;
    for(const row of rows){
      const result=calculate(row);
      if(result.skip)continue;
      used.push(row);
      if(result.bad)bad++;
      else total+=result.sum;
    }
    return {used,bad,total,minimum:used.some(r=>r.source?.minimum)};
  }
  function totals(){
    const {used,bad,total,minimum}=summary();
    get('total').textContent=money(total)+' lei';
    get('label').textContent=bad?'Subtotal':minimum?'Total estimat':'Total deviz';
    get('hint').textContent=bad?(bad===1?'O poziție de completat':bad+' poziții de completat'):
      minimum?'Include prețuri orientative':used.length===1?'1 poziție':used.length+' poziții';
    get('hint').classList.toggle('warn',!!bad);
    if(!bad&&used.some(r=>r.front&&!r.front.vat))get('hint').textContent+=' · Fronturi fără TVA';
    get('pdf').disabled=!!bad||!used.length;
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
    get('type').innerHTML=furnitureIcon(doc.type)+escape(doc.type);
    get('title').title=displayName(doc);
    const container=get('rows');
    const closed=new Set(Array.from(container.querySelectorAll('details:not([open])'),el=>el.dataset.group));
    if(container.dataset.doc!==doc.id)closed.clear();
    container.dataset.doc=doc.id;
    container.innerHTML=sections(doc.rows).map(g=>{
      const active=g.entries.filter(i=>!untouched(doc.rows[i]));
      const blanks=g.entries.filter(i=>untouched(doc.rows[i]));
      const count=active.length;
      const shortcuts=blanks.map(i=>'<div class="dv-entry dv-quick" data-index="'+i+'"><button data-action="edit">'+icon('add')+escape(typeOf(doc.rows[i]))+'</button></div>').join('');
      return '<details class="dv-group" data-group="'+g.id+'" '+(closed.has(g.id)?'':'open')+'>'+
        '<summary><svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+g.path+'"/></svg>'+g.name+
        '<span class="dv-sub">'+(count?money(g.sum)+' lei':'')+'</span>'+icon('arrow')+'</summary>'+
        active.map(i=>rowMarkup(doc.rows[i],i)).join('')+
        (shortcuts?'<div class="dv-shortcuts">'+shortcuts+'</div>':'')+'</details>';
    }).join('')||'<p class="dv-empty">Adaugă materiale sau servicii în deviz.</p>';
    totals();
  }

  function mount(){
    panel.innerHTML=`
      <header class="dv-top">
        <h1>Devize mobilier</h1>
        <button data-dv="list">${icon('library')}Devizele mele</button>
        <button data-dv="new" class="dv-primary">${icon('add')}Deviz nou</button>
      </header>
      <div class="dv-sheet">
        <div class="dv-meta">
          <div class="dv-identity">
            <label><input data-dv="title" maxlength="85" aria-label="Nume deviz" placeholder="Deviz fără nume">${icon('pen')}</label>
            <div class="dv-secondary"><span data-dv="type"></span><span data-dv="status" role="status"></span></div>
          </div>
          <div class="dv-total"><span data-dv="label"></span><strong data-dv="total"></strong></div>
          <button data-dv="pdf">${icon('pdf')}Salvează PDF</button>
        </div>
        <div class="dv-actions">
          <button data-dv="add" class="dv-primary">${icon('add')}Adaugă poziție</button>
          <button data-dv="front">${icon('add')}Uși Nett Front</button>
          <span data-dv="hint"></span>
        </div>
      </div>

      <div data-dv="rows"></div>
      <footer><button data-dv="delete">${icon('remove')}Șterge deviz</button></footer>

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
      doc=create('Bucătărie','');
      get('status').textContent='Salvare locală pe acest dispozitiv';
    }
    get('new').onclick=newEstimate;
    get('close').onclick=()=>get('dialog').close();
    get('list').onclick=library;
    get('delete').onclick=()=>{
      if(!confirm('Ștergi devizul „'+displayName(doc)+'” de pe acest dispozitiv?'))return;
      try {
        if(localStorage.getItem(key+doc.id)!==(saved??null))return alert('Deviz modificat în altă fereastră. Redeschide-l înainte de ștergere.');
        localStorage.removeItem(key+doc.id);
      }catch{return alert('Nu am putut șterge devizul.');}
      const next=loadList()[0];
      if(next)select(next);
      else {doc=create('Bucătărie','');saved=null;}
      get('status').textContent='Salvare locală pe acest dispozitiv';
      get('status').classList.remove('warn');
      render();
    };
    get('title').oninput=e=>{doc.title=e.target.value;save();};
    get('title').onchange=()=>{get('title').title=displayName(doc);};
    get('add').onclick=chooseItem;
    get('front').onclick=()=>frontDialog(-1);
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
    render();
  }
  function openDialog(heading,html){
    byId('dv-heading').textContent=heading;
    get('body').innerHTML=html;
    if(!get('dialog').open)get('dialog').showModal();
    get('dialog').scrollTop=0;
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
  function library(){
    if(get('status').classList.contains('warn')&&!save())return;
    openDialog('Devizele mele',`<div class="dv-library">
      <label>${icon('search')}<input data-dv="find" type="search" aria-label="Caută în devize" placeholder="Caută nume sau tip"></label>
      <div data-dv="saved"></div></div>`);
    const entries=loadList();
    const search=get('find'),results=get('saved');
    const items=entries.map(({item},i)=>{
      const {bad,total,used}=summary(item.rows);
      const stamp=item.updated?new Date(item.updated).toLocaleDateString('ro-RO'):'';
      const amount=bad?'Incomplet':used.length?money(total)+' lei':'Fără materiale';
      return {i,stamp,amount,item,keywords:normalize(displayName(item))};
    });
    function show(){
      const term=normalize(search.value.trim());
      results.innerHTML=items.map(({item,i,stamp,amount,keywords})=>{
        if(!term.split(/\s+/).every(word=>keywords.includes(word)))return '';
        return '<button type="button" data-open="'+i+'" aria-current="'+(doc.id===item.id)+'">'+
          '<span class="dv-room-icon">'+furnitureIcon(item.type)+'</span><span class="dv-saved-title"><b>'+escape(item.title.trim()||'Deviz fără nume')+'</b>'+
          '<small>'+escape(item.type)+(stamp?' · '+stamp:'')+'</small></span><strong>'+amount+'</strong>'+icon('arrow')+'</button>';
      }).join('')||'<p>'+(term?'Nu am găsit devize pentru această căutare.':'Nu ai devize salvate pe acest dispozitiv.')+'</p>';
    }
    search.oninput=show;
    results.onclick=e=>{
      const button=e.target.closest('button');
      if(!button)return;
      const id=entries[Number(button.dataset.open)].item.id;
      const entry=loadList().find(record=>record.item.id===id);
      if(!entry){get('dialog').close();return library();}
      select(entry);get('dialog').close();render();
      get('status').textContent='Salvat pe acest dispozitiv';
    };
    show();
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
      <div class="dv-create-footer"><button type="button" data-dv="cancel">Renunță</button>
        <button type="submit" class="dv-primary" disabled>${icon('add')}Creează deviz</button></div>
    </form>`);
    const name=get('custom'),form=name.form,submit=form.querySelector('button[type=submit]');
    const room=()=>form.elements.room.value;
    function update(){
      const type=room(),title=name.value.trim();
      submit.disabled=!title||!type;
      get('preview').textContent=type?templates[type].join(' · ')||'Deviz liber, cu materiale la alegere.':'';
    }
    form.oninput=update;
    form.onchange=update;
    get('cancel').onclick=()=>get('dialog').close();
    form.onsubmit=e=>{
      e.preventDefault();
      if(!name.value.trim()||!room())return;
      doc=create(room(),name.value);saved=null;save();render();get('dialog').close();
      panel.scrollIntoView({block:'start'});
    };
    name.focus({preventScroll:true});
  }

  async function download(){
    const {used,bad,total,minimum}=summary();
    if(!used.length||bad)return;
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
      let space=556;
      for(const group of sections(snapshot.rows)){
        let chunk;
        for(const i of group.entries){
          const r=snapshot.rows[i];
          const title=wrap(rowTitle(r),10,true,242);
          const desc=wrap(r.front?frontInfo(r):detailsOf(r),9,false,242);
          const height=Math.max(34,14+12*(title.length+desc.length));
          if(space<height+(chunk?0:30)){
            sheets.push([]);space=556;chunk=null;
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
      const link=document.createElement('a');
      link.href=URL.createObjectURL(new Blob([await pdf.save()],{type:'application/pdf'}));
      link.download='Deviz - '+displayName(snapshot).replace(/[\\/:*?"<>|]/g,'-')+'.pdf';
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
    getRate();
  });
  for(const n of [...otherNavs,...['backToProjects','pmNewProject','pmImportProject'].map(byId)])n?.addEventListener('click',()=>{
    panel.hidden=true;nav.removeAttribute('aria-current');
  },{capture:true});

})();