(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const panel = byId('workspaceEstimates'), nav = byId('workspaceEstimatesNav');

  const otherNavs = ['Projects','Notes','Inventory','Handles','About'].map(k => byId('workspace'+k+'Nav'));
  const templates = {
    'Bucătărie':['PAL','HDF','MDF','Cant ABS','Blat','Panou antistropi','Balamale','Glisiere','Mânere','Picioare'],
    'Dormitor':['PAL','HDF','MDF','Cant ABS','Balamale','Glisiere','Mânere','Cuiere','Bară haine','Picioare'],
    'Dulap':['PAL','HDF','Cant ABS','Balamale','Mânere','Cuiere','Bară haine','Picioare'],
    'Sufragerie':['PAL','MDF','HDF','Cant ABS','Balamale','Glisiere','Mânere','Picioare'],
    'Masă':['Blat','Picioare','Prinderi'],
    'Birou':['Blat','PAL','Cant ABS','Picioare','Glisiere','Mânere'],
    'Comodă':['PAL','HDF','Cant ABS','Glisiere','Mânere','Picioare'],
    'Altele':[]
  };
  const units = ['buc','placă','m²','m','colac','set','pereche','pachet','kg','l','oră','zi','lucrare','m³','rolă','cursă','km'];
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
    return {id:freshId(),type,title:title.trim(),createdAt:Date.now(),rows};
  }
  const storage=window.createEstimateStorage?.()||{
    getItem:k=>localStorage.getItem(k),setItem:(k,v)=>localStorage.setItem(k,v),
    removeItem:k=>localStorage.removeItem(k),keys:()=>Object.keys(localStorage),ready:true
  };
  let doc, saved, initialized=false, storageError=false;
  const get = name => panel.querySelector('[data-dv="'+name+'"]');
  function loadList(){
    const items=[];
    try {
      for(const k of storage.keys().filter(k=>k.startsWith(key))){
        const raw=storage.getItem(k);
        try {
          const item=JSON.parse(raw);
          if(sync&&!sync.allowed(item.id))continue;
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
      const current=storage.getItem(key+doc.id);
      let previous;
      if(current!==saved && saved!=null){
        previous=doc.id;doc.id=freshId();
        doc.title+=' (copie)';
        doc.clientDecision='pending';
        get('title').value=doc.title;
        saved=null;
      }
      // Stamp legacy prices before changing a title or a different line in an older quote.
      for(const row of doc.rows)if(!row.front&&row.price&&row.priceUpdated==null)row.priceUpdated=doc.updated||0;
      sync?.claim(doc.id);
      doc.createdAt=doc.createdAt||doc.updated||Date.now();
      doc.updated=Math.max(Date.now(),Number(doc.updated||0)+1);
      const raw=JSON.stringify(doc);
      storage.setItem(key+doc.id,raw);
      saved=raw;
      if(previous){copyReferences(previous,doc.id);renderOrder();}
      try{localStorage.setItem(lastKey,doc.id);}catch{}
      get('status').textContent=storageError?'Salvat local · verifică lista de devize':'Salvat pe acest dispozitiv';
      get('status').classList.remove('warn');
      sync?.mark(doc.id);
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

    vat.value=prior?String((prior.vat||0)/100).replace('.',','):'21';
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
    'Blat':['edges','buc','Model / decor','pal','thickness','size','cutout'],
    'Panou antistropi':['edges','buc','Model / decor','pal','thickness','size','cutout'],
    'Plintă':['edges','m','Model','height','pal','use'],
    'Profil':['edges','m','Model','length','pal','use'],
    'Glisiere':['hardware','pereche','Marcă și model','length','extension','closing','load'],
    'Balamale':['hardware','buc','Marcă și model','angle','mount','closing','use'],
    'Mânere':['hardware','buc','Model / cod','spacing','length','color','use'],
    'Cuiere':['hardware','buc','Model / cod','color','size'],
    'Picioare':['hardware','buc','Model','height','color','use'],
    // Retain original costs and fields on previously saved drawer sets.
    'Sertare':['hardware','set','Sistem / model','length','height','closing','load'],
    'Bară haine':['hardware','m','Model','length','color','use'],
    'Sistem de ridicare':['hardware','set','Model','power','mount','use'],
    'Uși glisante':['hardware','set','Sistem / model','size','closing','use'],
    'Prinderi':['hardware','buc','Tip / model','use'],
    'Accesorii':['hardware','buc','Denumire / model','size','color','use'],
    'Iluminat LED':['hardware','m','Bandă / profil','power','color','use'],
    'Debitare':['service','m','Operațiune','use'],
    'Aplicare cant':['service','m','Operațiune','edge','use'],
    'Frezare / găurire':['service','buc','Operațiune','use'],
    'Manoperă':['service','oră','Operațiune','use'],
    'Transport':['service','cursă','Deplasare','use'],
    'Montaj':['service','lucrare','Operațiune','use'],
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
  // Common stocked sizes from EGGER and Ostermann, plus 42 mm ABS.
  // Other widths are cut to size. The input also accepts non-standard values.
  const stockedWidths=[16,19,22,23,25,28,30,33,35,40,42,43,54,55,100];
  const cutWidths=Array.from({length:89},(_,i)=>i+12).filter(n=>!stockedWidths.includes(n));
  const widthChoices=()=>'<select data-width-choice aria-label="Toate lățimile de cant ABS" title="Toate lățimile de cant ABS">'+
    '<option value="" disabled selected>Toate</option>'+
    [['Lățimi uzuale',stockedWidths],['Alte lățimi (mm)',cutWidths]].map(([label,widths])=>
      '<optgroup label="'+label+'">'+widths.map(n=>option(n,n+' mm',false)).join('')+'</optgroup>').join('')+'</select>';

  // PVC plinths, H100. Swatches are UI cues, not manufacturer colour codes.
  const plinthFinishes=[
    ['Auriu','#c79a46'],['Crom','#c0cad6'],['Negru','#212326'],['Alb','#ffffff'],
    ['Alb mat','#f6f6f2'],['Alb lucios','#fff'],['Negru mat','#37393a'],['Negru lucios','#15171b'],
    ['Gri','#929594'],['Gri antracit','#424950'],['Argintiu','#bbc2c8'],['Titan','#898580'],
    ['Aluminiu','#b4b8ba'],['Aluminiu mat','#acb0b3'],['Aluminiu periat','#bfc4c6'],['Aluminiu lucios','#d6dbe0'],
    ['Inox','#9c9e9c'],['Inox periat','#a4a4a0'],['Crom lucios','#d5dfe6'],['Crom periat','#abb5bb'],
    ['Auriu deschis','#e1c48b'],['Auriu periat','#bb9346'],['Șampanie periat','#ccb595'],['Cupru periat','#b97753'],
    ['Decor lemn','#a27854']
  ];
  function plinthPalette(){
    const group=items=>'<div class="dv-finish-grid">'+items.map(([name,color])=>
      '<button type="button" data-value="'+escape(name)+'" data-fill="pal"><i aria-hidden="true" style="--finish:'+color+'"></i>'+escape(name)+'</button>').join('')+'</div>';
    return '<div class="dv-finish-picker" role="group" aria-label="Culori de plintă">'+group(plinthFinishes.slice(0,4))+
      '<details><summary>Alte finisaje PVC · 100 mm'+icon('arrow')+'</summary>'+group(plinthFinishes.slice(4))+'</details></div>';
  }
  // These two items already store their free-text finish in "pal". Keep that
  // key for existing quotes, price history and clients using older app versions.
  const freeFinish=type=>type==='Plintă'||type==='Profil';
  function fieldInfo(type,key){
    if(key==='pal'&&freeFinish(type))return ['Culoare',type==='Profil'?'Scrie culoarea':'Ex. Crom periat'];
    if(type==='Cant ABS'&&key==='width')return ['Lățime (mm)','23',['22','23','28','43']];
    if(type==='Iluminat LED'){
      if(key==='power')return ['Putere','Ex. 9,6 W/m'];
      if(key==='color')return ['Culoare lumină','Ex. Alb cald, 3000 K'];
    }
    return fields[key];
  }
  const categories=[
    ['boards','Plăci și fronturi','M3 8l9-5 9 5-9 5zM3 12l9 5 9-5M3 16l9 5 9-5'],
    ['edges','Canturi, blaturi și panouri','M3 6h18v12H3zM3 14h18M7 6v8'],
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
      // Retain dimensions entered in older quotes and their PDF exports.
      if(type==='Prinderi'&&r.size)keys.add('size');
      for(const k of keys){
        const value=(k==='pal'?palCode(r):r[k])?.trim();
        if(!value)continue;
        const [title]=fieldInfo(type,k);
        const label=title.split(' (')[0];
        const unit=title.match(/\((.+)\)/)?.[1];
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
    if(!get('picker').contains(document.activeElement))row.scrollIntoView({block:'nearest'});
  }
  const guide={
    'PAL':'Decor, grosime și formatul plăcii',
    'MDF':'Placă MDF, decor și finisaj',
    'Nett Front':'MDF înfoliat, vopsit sau electrostatic pe m²',
    'HDF':'Spatele corpului · 2,5 sau 3 mm',
    'Placaj':'Esență, format și grosime',
    'Sticlă / oglindă':'Finisaj și dimensiuni pe m²',
    'Cant ABS':'Grosime, lățime și decor',
    'Blat':'Format EGGER sau personalizat, la bucată',
    'Panou antistropi':'Panou de spate EGGER sau personalizat, la bucată',
    'Plintă':'Înălțime, finisaj și lungime',
    'Profil':'Model, lungime și culoare',
    'Glisiere':'Șine pentru sertare, lungime și sarcină',
    'Balamale':'Unghi, montaj și amortizare',
    'Mânere':'Model, interax și finisaj',
    'Cuiere':'Model, finisaj și dimensiuni',
    'Picioare':'Model, înălțime și culoare',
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
    const suggestions=templates[doc.type];
    const groups=categories.filter(([id])=>id!=='extra');
    const concise=['Picioare','Bară haine','Prinderi','Accesorii','Plintă','Profil','Debitare','Aplicare cant','Frezare / găurire','Transport','Montaj','Altele'];
    const choices=[...new Set([...suggestions,...Object.keys(guide)])].map(t=>{
      const key=t==='Nett Front'?'boards':t==='Altele'?'service':specs[t][0];
      const name=t==='Nett Front'?'Uși Nett Front':t==='Altele'?'Poziție personalizată':typeLabel(t);
      return {key,t,name,terms:normalize([t,name,guide[t],t==='Cuiere'?'carlig carlige agatatoare haine hol':t==='Panou antistropi'?'panouri antistropire contrablat splashback':'',...(specs[t]?.slice(3)||[]).map(k=>fieldInfo(t,k)[0])].join(' '))};
    });
    host.innerHTML='<label class="dv-lookup">'+icon('search')+'<input type="search" placeholder="Caută o poziție" aria-label="Caută o poziție"></label><div class="dv-groups"></div>';
    const list=host.lastElementChild;
    function populate(){
      const term=normalize(host.querySelector('input').value.trim());
      list.innerHTML=groups.map(([id,label,path])=>{
        const matches=choices.filter(x=>x.key===id&&term.split(/\s+/).every(word=>x.terms.includes(word)));
        if(!matches.length)return '';
        return '<details '+(term||id==='boards'?'open':'')+' data-choose-group="'+id+'"><summary>'+glyph(path)+(id==='service'?'Lucrări și alte poziții':label)+icon('arrow')+'</summary><div>'+
          matches.map(({t,name})=>'<button type="button" data-item="'+t+'"><span><b>'+name+'</b>'+(concise.includes(t)?'':'<small>'+guide[t]+'</small>')+'</span>'+icon('add')+'</button>').join('')+'</div></details>';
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
  // Primary sales unit comes from specs. A legacy unit remains selectable on its own row.
  const alternatives={
    'PAL':['buc'],'MDF':['buc'],'HDF':['buc'],'Placaj':['buc','m²'],'Sticlă / oglindă':['buc'],
    'Cant ABS':['rolă','colac'],'Plintă':['buc'],'Profil':['buc'],'Bară haine':['buc'],
    'Glisiere':['set','buc'],'Balamale':['set','pereche','pachet'],'Mânere':['set','pereche'],'Cuiere':['set'],'Picioare':['set','pereche'],
    'Sistem de ridicare':['pereche','buc'],'Uși glisante':['buc','m²'],'Prinderi':['pachet','set','kg'],
    'Accesorii':['set','pereche','pachet','m','rolă','kg','l'],'Iluminat LED':['rolă','set','buc'],'Debitare':['placă','buc','m²','lucrare'],
    'Frezare / găurire':['m','oră','lucrare'],'Transport':['km','lucrare'],'Montaj':['oră','m','zi','buc'],
    'Altele':units
  };
  const perUnit=u=>u==='buc'?'bucată':u;
  const unitNames={'buc':'bucăți','placă':'plăci','pereche':'perechi','set':'seturi','colac':'colaci','pachet':'pachete','oră':'ore','zi':'zile','lucrare':'lucrări','rolă':'role','cursă':'curse'};
  const whole=u=>['buc','pereche','set','colac','pachet','rolă','cursă','lucrare'].includes(u);
  function splitItem(r){
    if(!r.countWhole||!whole(r.unit))return false;
    const q=decimal(r.qty,3);
    return q!==null&&q%1000!==0;
  }
  const itemKey=s=>normalize(String(s??'')).trim().replace(/\s+/g,' ');
  // Never reuse quantities, job-specific instructions, notes, or a historical exchange rate.
  function priceHistory(type,keys,allowed){
    // Never auto-match an old size-specific fitting with an unsized one.
    const historyKeys=type==='Prinderi'?[...keys,'size']:keys;
    const identify=r=>JSON.stringify([r.unit,itemKey(r.name),...historyKeys.map(k=>itemKey(r[k]))]);
    const known=new Map();
    for(const {item} of loadList()){
      for(const r of item.rows){
        if(r.front||r.source?.minimum||typeOf(r)!==type||!allowed.includes(r.unit)||!r.name.trim()||calculate(r).sum==null)continue;
        const product={name:r.name,unit:r.unit,price:r.price};
        for(const k of historyKeys)product[k]=String(k==='pal'?palCode(r):r[k]??'');
        const id=identify(product), stamp=Number(r.priceUpdated??item.updated)||0;
        const prior=known.get(id);
        if(!prior||prior.stamp<=stamp)known.set(id,{product,id,stamp});
      }
    }
    const items=[...known.values()].sort((a,b)=>b.stamp-a.stamp);
    return {identify,items,known};
  }
  function historyPanel(host,items,choose){
    if(!items.length)return;
    const hint=items.map(({product:p,stamp},i)=>{
      const desc=detailsOf({...p,itemType:host.dataset.kind});
      const time=stamp?new Date(stamp).toLocaleDateString('ro-RO'):'';
      const text=[desc,time].filter(Boolean).join(' · ');
      return {terms:itemKey([p.name,text,p.unit,perUnit(p.unit)].join(' ')),html:
        '<button type="button" data-reuse="'+i+'"><span><b>'+escape(p.name)+'</b><small>'+escape(text)+'</small></span>'+
        '<span class="dv-old-price">'+money(decimal(p.price,2))+' lei<small>/ '+escape(perUnit(p.unit))+'</small></span>'+icon('add')+'</button>'};
    });
    host.innerHTML='<details><summary>'+glyph('M3 11a9 9 0 1 1 2 7M3 5v6h6M12 7v5l3 2')+
      'Istoric prețuri <span>'+items.length+'</span>'+icon('arrow')+'</summary>'+
      (items.length>3?'<input type="search" placeholder="Caută model, cod sau dimensiuni" aria-label="Caută în istoricul de prețuri">':'')+
      '<div class="dv-recent"></div></details>';
    const drawer=host.querySelector('details'),search=host.querySelector('input'),list=host.querySelector('.dv-recent');
    const show=query=>{
      const terms=itemKey(query).split(' ');
      list.innerHTML=hint.filter(h=>terms.every(t=>h.terms.includes(t))).map(h=>h.html).join('')||'<small>Niciun model găsit</small>';
      list.scrollTop=0;
    };
    drawer.ontoggle=()=>{if(drawer.open&&!list.children.length)show('');};
    if(search){
      search.oninput=()=>show(search.value);
      search.onkeydown=e=>{if(e.key==='Enter')e.preventDefault();};
    }
    list.onclick=e=>{
      const btn=e.target.closest('[data-reuse]');
      if(!btn)return;
      choose(items[Number(btn.dataset.reuse)]);
      drawer.open=false;
    };
  }


  function editItem(type,index=-1,after=-1){
    const row=index<0?line(type):doc.rows[index];
    if(row.front)return frontDialog(index);
    const [,defaultUnit,label,...allFields]=specs[type];
    const keys=allFields.filter(k=>k!=='use'||row.use||['PAL','MDF'].includes(type));
    const panelBack=type==='Panou antistropi',top=type==='Blat'||panelBack;
    const important=['Iluminat LED','PAL','MDF','Glisiere','Uși glisante','Sticlă / oglindă','Altele','Blat','Panou antistropi'].includes(type);
    const board=['PAL','MDF','HDF'].includes(type);
    const fresh=untouched(row)&&!row.entered;
    const plinth=type==='Plintă';
    const saleUnit=top&&fresh?'buc':board&&fresh?'placă':row.unit||defaultUnit;
    const choices=[...new Set([defaultUnit,...(alternatives[type]||[]),saleUnit])];
    const identity=keys.filter(k=>!['use','cutout'].includes(k));
    const canReuse=!row.source&&(fresh||!row.price);
    const history=(canReuse||row.priceFromHistory)?priceHistory(type,identity,choices):null;
    let manual=!!row.price&&!row.priceFromHistory,unitChanged=false;
    const defaultThickness=panelBack?'8':'38';
    const back=type==='HDF'&&fresh;
    // EGGER Romania 26+ worktop brochure, pp. 17, 21, 25, 29, 35, 39 and 59.
    const formats=panelBack?[[640,8,'Panou de spate']]:[[600,38,'Postformat'],[920,38,'Postformat / cant drept'],[650,38,'Cant drept'],[650,20,'Cant drept'],[920,20,'Cant drept'],[650,12,'Compact'],[920,12,'Compact']];
    const sizes=()=>'<div class="dv-field dv-format"><label>Format EGGER (mm)<select data-format>'+
      formats.map(([width,mm,style],i)=>option(i,'4100 × '+width+' × '+mm+' · '+style,false)).join('')+
      '<option value="custom">Dimensiuni proprii</option></select></label>'+
      '<label data-custom-size hidden>Lungime × lățime (mm)<input data-field="size" maxlength="65" value="'+escape(row.size||'')+'" placeholder="Ex. 3600 × 600"></label></div>';
    const input=(key,title,placeholder='',presets=[])=>{
      if(type==='HDF'&&key==='thickness'){
        presets=['2,5','3'];placeholder='3';
      }
      if(panelBack&&key==='cutout')placeholder='Prize, întrerupătoare';
      if(top&&key==='size')return sizes();
      if(type==='Iluminat LED'&&key==='note'){
        return '<label class="dv-light-note">Observații<textarea data-field="note" rows="2" maxlength="240" placeholder="Ex. Senzor la ușă, alimentare 24 V, montaj sub corpuri">'+escape(row.note||'')+'</textarea></label>';
      }
      const widthPicker=type==='Cant ABS'&&key==='width';
      const value=plinth&&fresh&&key==='height'?'100':top&&fresh&&key==='thickness'?defaultThickness:back&&key==='thickness'?'3':key==='pal'?palCode(row):key==='name'&&row.name===type?'':row[key]||'';
      const numbers=['edge','width','height','length','spacing','thickness','angle','load','qty','price'].includes(key);
      if(key==='length'&&['Glisiere','Sertare'].includes(type))presets=['350','400','450','500','550'];
      const control='<input '+(widthPicker?'id="dv-edge-width" ':'')+'data-field="'+key+'" value="'+escape(value)+'" placeholder="'+escape(placeholder)+'" autocomplete="off" '+
        (numbers?'inputmode="decimal" ':'')+'maxlength="'+(key==='name'?115:key==='note'?240:numbers?12:65)+'">';
      return '<div class="dv-field">'+(widthPicker?
        '<label for="dv-edge-width">'+title+'</label><div class="dv-width-pick">'+control+widthChoices()+'</div>':
        '<label>'+title+control+'</label>')+
        (presets.length?'<div class="dv-suggest">'+presets.map(v=>'<button type="button" data-value="'+v+'">'+v+'</button>').join('')+'</div>':'')+'</div>';
    };
    openDialog(typeLabel(type),'<form class="dv-edit">'+
      (canReuse&&history.items.length?'<div class="dv-history" data-kind="'+escape(type)+'"></div>':'')+
      '<div class="dv-main-field">'+input('name',label,type==='Glisiere'?'Ex. Blum Tandem':type==='Cant ABS'?'Ex. Stejar natural':type==='Altele'?'Ex. Consumabile':type)+'</div>'+
      (keys.length?'<div class="dv-specs">'+keys.map(k=>input(k,...fieldInfo(type,k))).join('')+(plinth?plinthPalette():'')+'</div>':'')+
      '<div class="dv-numeric">'+input('qty','Cantitate','0')+
        '<label>Unitate<select data-field="unit" '+(choices.length===1?'disabled':'')+'>'+choices.map(u=>option(u,perUnit(u),u===saleUnit)).join('')+'</select></label>'+
        input('price','Lei / unitate','0,00')+'</div>'+
      '<small class="dv-price-origin" role="status" hidden></small>'+
      (important||row.note?input('note',...fields.note):'')+
      '<div class="dv-edit-total" role="status"><span></span><strong></strong></div>'+
      '<div class="dv-edit-foot"><button type="button" data-dv="remove">'+icon('remove')+'Elimină</button>'+
        '<button type="button" data-dv="duplicate">'+icon('copy')+'Duplică</button>'+
        '<button type="submit" class="dv-primary">Gata</button></div></form>');
    const form=get('body').querySelector('form');
    get('dialog').addEventListener('close',()=>{if(doc&&!inGallery)render();},{once:true});
    function previewItem(){
      const result=calculate(row);
      const unit=field('unit').value;
      field('qty').inputMode=whole(unit)?'numeric':'decimal';
      field('price').parentElement.firstChild.textContent='Lei / '+perUnit(unit);
      const origin=form.querySelector('.dv-price-origin');
      origin.hidden=!(row.priceFromHistory||unitChanged);
      origin.textContent=unitChanged?'Unitate schimbată. Introdu prețul pe '+perUnit(unit)+'.':
        'Preț din istoric'+(row.priceUpdated?' · '+new Date(row.priceUpdated).toLocaleDateString('ro-RO'):'')+' · Poți modifica prețul';
      const problem=get('status').classList.contains('warn');
      const info=form.querySelector('.dv-edit-total span');
      info.textContent=problem?get('status').textContent:splitItem(row)?'Introdu o cantitate întreagă.':result.bad?'Completează cantitatea și prețul.':
        result.skip?'Total poziție':'Salvat local';
      info.classList.toggle('warn',problem||!!result.bad);
      form.querySelector('.dv-edit-total strong').textContent=result.sum!=null?money(result.sum)+' lei':'—';
      get('remove').hidden=index<0||untouched(row);
      get('duplicate').hidden=index<0||untouched(row);
      for(const b of form.querySelectorAll('[data-value]')){
        const value=b.dataset.fill?field(b.dataset.fill).value:b.closest('.dv-field').querySelector('input').value.replace('.',',');
        b.setAttribute('aria-pressed',String(itemKey(value)===itemKey(b.dataset.value)));
      }
    }
    const field=k=>form.querySelector('[data-field="'+k+'"]');
    let restoreFormat=()=>{};
    function startRow(){
      if(index<0){
        index=after<0?doc.rows.length:after+1;
        doc.rows.splice(index,0,row);
      }
      if(!row.entered&&fresh){
        row.unit=saleUnit;
        if(plinth)row.height=field('height').value;
        if(back||top)row.thickness=field('thickness').value;
        if(top)row.size=field('size').value;
      }
      row.itemType=type;
      if(row.pal==null&&isPal(row))row.pal=palCode(row);
      row.entered=true;
    }
    function setPrice(entry){
      row.price=field('price').value=entry?.product.price||'';
      if(entry){
        row.priceUpdated=entry.stamp;
        row.priceFromHistory=true;
        unitChanged=manual=false;
      }else{
        delete row.priceUpdated;
        delete row.priceFromHistory;
      }
    }
    if(canReuse&&history.items.length)historyPanel(form.querySelector('.dv-history'),history.items,entry=>{
      startRow();
      const p=entry.product;
      for(const k of ['name','unit',...identity]){
        row[k]=p[k];
        field(k).value=k==='name'&&p.name===type?'':p[k];
      }
      row.countWhole=true;
      restoreFormat();setPrice(entry);
      save();previewItem();
      field('qty').focus();field('qty').select();
    });
    function change(target){
      const k=target.dataset.field;
      if(!k)return;
      startRow();
      if(k==='unit'&&row.unit!==target.value){
        unitChanged=!!row.price;
        setPrice(null);manual=manual||unitChanged;
      }
      if(['unit','price','name','pal'].includes(k))delete row.source;
      row[k]=k==='name'?target.value.trim()||type:target.value;
      if(fresh||k==='qty'||k==='unit')row.countWhole=true;
      if(k==='price'){
        manual=true;unitChanged=false;
        delete row.priceFromHistory;
        row.priceUpdated=Date.now();
      }else if(k==='name'||identity.includes(k)){
        // A generic category alone is never enough to infer a model or its price.
        if(!manual&&(canReuse||row.priceFromHistory)){
          const exact=history.known.get(history.identify(row));
          const specific=itemKey(row.name)!==itemKey(type)||itemKey(row.pal);
          if(exact&&specific)setPrice(exact);
          else if(row.priceFromHistory)setPrice(null);
        }
        if(row.price&&!row.priceFromHistory)row.priceUpdated=Date.now();
      }
      save();previewItem();
    }
    if(top){
      const size=form.querySelector('[data-field=size]'),thickness=form.querySelector('[data-field=thickness]');
      const menu=form.querySelector('[data-format]'),custom=form.querySelector('[data-custom-size]');
      if(fresh)size.value=panelBack?'4100 × 640':'4100 × 600';
      function syncFormat(){
        const picked=formats.findIndex(([w,mm])=>size.value.replace(/\s+/g,'').replace(/x/i,'×')==='4100×'+w&&thickness.value===String(mm));
        menu.value=picked<0?'custom':String(picked);custom.hidden=picked>=0;
      }
      restoreFormat=syncFormat;
      syncFormat();
      menu.onchange=()=>{
        custom.hidden=menu.value!=='custom';
        if(!custom.hidden){size.focus();size.select();return;}
        const [width,mm]=formats[Number(menu.value)];
        size.value='4100 × '+width;thickness.value=String(mm);
        row.thickness=thickness.value;
        change(size);
      };
      thickness.addEventListener('change',syncFormat);
      size.addEventListener('change',syncFormat);
    }
    const widths=form.querySelector('[data-width-choice]');
    if(widths)widths.onchange=()=>{
      if(!widths.value)return;
      const target=field('width');
      target.value=widths.value;
      widths.selectedIndex=0;
      change(target);
    };
    form.oninput=e=>change(e.target);
    form.onclick=e=>{
      const button=e.target.closest('[data-value]');
      if(!button)return;
      const target=button.dataset.fill?field(button.dataset.fill):button.closest('.dv-field').querySelector('input');
      target.value=button.dataset.value;change(target);
      if(button.dataset.fill){
        const more=form.querySelector('.dv-finish-picker details');
        if(more?.open)more.open=false;
      }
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
    if(!r.name.trim()||!q||p===null||splitItem(r))return {bad:true};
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
    if(countOnly&&!used.length)get('hint').textContent='';
    get('hint').classList.toggle('warn',!!bad||invalid);
    if(!bad&&used.some(r=>r.front&&!r.front.vat))get('hint').textContent+=' · Fronturi fără TVA';
    get('pdf').disabled=get('offer').disabled=invalid||!!bad||!used.length||!!savingPhoto;
  }
  function rowMarkup(r,i){
    const type=typeOf(r),result=calculate(r);
    const empty=result.skip;
    const desc=detailsOf(r);
    const product=rowTitle(r);
    const info=r.front?frontInfo(r):desc;
    const cost=empty?'Completează':result.bad?'Incomplet':money(result.sum)+' lei';
    const unitPrice=r.front?frontBani(r.front,1000):decimal(r.price,2);
    const unit=decimal(r.qty,3)===1000?perUnit(r.unit):unitNames[r.unit]||r.unit;
    const qty=decimal(r.qty,3)?r.qty.replace('.',',')+' '+unit:'Cantitate';
    const rate=(unitPrice==null?'Preț':money(unitPrice)+' lei')+' / '+perUnit(r.unit);
    const reason=splitItem(r)?'Cantitate întreagă':cost;
    return '<div class="dv-entry'+(result.bad?' needs':'')+(empty?' dv-unused':'')+'" data-index="'+i+'">'+
      '<button class="dv-item" data-action="edit"><span class="dv-item-title"><b>'+escape(product)+'</b>'+icon('pen')+
        (info?'<small>'+escape(info)+'</small>':'')+'</span>'+
        '<span class="dv-math"><span>'+escape(qty)+'</span><span>×</span><span>'+escape(rate)+'</span></span>'+
        '<strong>'+reason+'</strong></button>'+
      (type==='Sertare'?'':'<button data-action="another" title="Adaugă încă o poziție" aria-label="Adaugă încă o poziție · '+escape(type)+'">'+icon('add')+'</button>')+'</div>';
  }
  function render(){
    renderOrder();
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
    totals();
  }

  function mount(){
    panel.innerHTML=`
      <section data-dv="gallery">
        <header class="dv-top">
          <h1>Devize mobilier</h1>
          <label class="dv-lookup">${icon('search')}<input data-dv="find" type="search" aria-label="Caută în devize" placeholder="Caută nume sau tip"></label>
          <button data-dv="report" type="button" class="lt-report-open">${orders.icon('report')}Bilanț</button>
          <button data-dv="new" class="dv-primary">${icon('add')}Deviz nou</button>
        </header>
        <div class="dv-cloud"><span data-dv="cloudLabel" role="status"></span></div>
        <div data-dv="saved"></div>
      </section>
      <section data-dv="work" hidden>
        <div class="lt-work-head"><button data-dv="list">${glyph('M20 12H4m7-7-7 7 7 7')}Devizele mele</button><div data-dv="order"></div></div>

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
          <div data-dv="stage" class="dv-stage"><button data-dv="reference" aria-label="Mărește imaginea mobilierului" disabled>
            <img data-dv="photo" alt="Mobilierul din deviz" hidden>
            <span data-dv="placeholder">${glyph(imagePath)}<b>Imagine mobilier</b></span>
            <span class="dv-expand">${glyph('M8 3H3v5M16 3h5v5M3 16v5h5m8 0h5v-5')}</span>
          </button>
          <div class="dv-frame-actions">${pager()}
            <button data-dv="replace" aria-label="Înlocuiește imaginea afișată" title="Înlocuiește imaginea afișată" hidden>${glyph('M3 8h17l-4-4M21 16H4l4 4')}</button>
            <button data-dv="removePhoto" aria-label="Elimină imaginea afișată" title="Elimină imaginea afișată" hidden>${icon('remove')}</button>
          </div></div>
          <div class="dv-file-controls">
            <button data-dv="upload">${glyph(imagePath)}<span data-dv="imageLabel">Adaugă imagini</span></button>
            <button data-dv="models">${glyph(cubePath)}<span data-dv="modelsLabel">Model 3D</span></button>
          </div>
          <div class="dv-links">
            <button data-dv="manageLinks">${glyph('M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-2 2M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l2-2')}Proiecte și notițe ${icon('add')}</button>
            <div data-dv="linked"></div>
            <small data-dv="linkError" role="status" hidden></small>
          </div>
          <small data-dv="mediaStatus" role="status" hidden></small>
          <input data-dv="imageFile" type="file" accept="image/*" multiple hidden>
          <input data-dv="replacement" type="file" accept="image/*" hidden>
        </aside>
        <div class="dv-costs">
        <div class="dv-actions">
          <h2>Adaugă poziție</h2>

        </div>
        <div id="dv-picker" data-dv="picker"></div>
        <section class="dv-ledger" aria-label="Calculul devizului">
        <div class="dv-lines">
          ${glyph('M6 3h12q2 0 2 2v14q0 2-2 2H6q-2 0-2-2V5q0-2 2-2M8 7h8M8 12h.2M12 12h.2M16 12h.2M8 16h.2M12 16h.2M16 16h.2')}
          <h2>Calcul deviz</h2><span data-dv="hint"></span>
        </div>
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
      </section>
      <footer><button data-dv="delete">${icon('remove')}Șterge deviz</button></footer>

        </div></div></section>
      <dialog data-dv="large" aria-label="Imagine mobilier">
        <header>${pager()}<button data-zoom="-50" aria-label="Micșorează">−</button><button data-zoom="50" aria-label="Mărește">+</button>
        <button>Închide</button></header><div><img alt="Mobilier"></div>
      </dialog>
      <dialog data-dv="dialog"  aria-labelledby="dv-heading">
        <header><h2 id="dv-heading"></h2><button aria-label="Închide" data-dv="close">${icon('close')}</button></header>
        <div data-dv="body"></div>
      </dialog>`;
    bindMedia();
    get("manageLinks").onclick=chooseLinks;
    get('percent').oninput=e=>{
      doc.laborPercent=e.target.value;
      totals();save();
    };
    get('new').onclick=newEstimate;
    get('report').onclick=()=>report();
    get('close').onclick=()=>get('dialog').close();
    get('list').onclick=()=>library();
    get('delete').onclick=()=>{
      if(!confirm('Ștergi devizul „'+displayName(doc)+'” și fișierele lui? Ștergerea se va aplica și pe dispozitivele sincronizate.'))return;
      try {
        if(storage.getItem(key+doc.id)!==(saved??null))return alert('Deviz modificat în altă fereastră. Redeschide-l înainte de ștergere.');
        const id=doc.id;
        sync?.remove(id);
        storage.removeItem(key+id);
      }catch{return alert('Nu am putut șterge devizul.');}
      mediaStore(doc.id,[],()=>({models:null,gallery:null,photo:null,view:null,card:null})).catch(reportMedia);
      doc=null;saved=null;
      get('status').classList.remove('warn');
      library();
    };
    get('title').oninput=e=>{doc.title=e.target.value;save();};
    get('title').onchange=()=>{if(doc)get('title').title=displayName(doc);};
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
    body.querySelector('.dv-look-wrap')?.remove();
    const withImage=displayUrl&&body.querySelector('.nf-form,.dv-edit');
    body.classList.toggle('dv-beside',!!withImage);
    if(withImage){
      const look=document.createElement('button');look.type='button';look.className='dv-look';
      look.setAttribute('aria-label','Mărește imaginea mobilierului');
      look.innerHTML='<img alt="Mobilierul din deviz">'+icon('search');
      look.firstChild.src=displayUrl;look.onclick=showLarge;
      const wrap=document.createElement('div');wrap.className='dv-look-wrap dv-stage';
      wrap.innerHTML=pager();wrap.prepend(look);body.append(wrap);
      bindCarousel(wrap,look);updatePagers();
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
    return '<svg viewBox="0 0 24 24" aria-hidden="true" data-furniture="'+escape(type)+'"><path d="'+(furniturePaths[type]||furniturePaths.Altele)+'"/></svg>';
  }
  function displayName(item){
    const name=item.title.trim()||'Deviz fără nume';
    return name&&normalize(name)!==normalize(item.type)?name+' · '+item.type:item.type;
  }
  // Keep the gallery light. Opening a card reads its reference, never its 3D geometry.
  let savingPhoto=false;
  let dbPromise,mediaRevision=0,displayUrl='',inGallery=true;
  const imagePath='M3 4h18v16H3zM3 16l5-5 5 5 3-3 5 5M16 8a1 1 0 1 0 0 .1';
  const cubePath='M12 2 3 7v10l9 5 9-5V7zM3 7l9 5 9-5M12 12v10M8 5l9 5';
  const glyph=path=>'<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+path+'"/></svg>';
  function mediaDb(){
    if(!dbPromise)dbPromise=new Promise((resolve,reject)=>{
      const req=indexedDB.open('atelier-devize-media',1);
      req.onupgradeneeded=()=>req.result.createObjectStore('files');
      req.onerror=()=>reject(req.error);
      req.onsuccess=()=>{
        const db=req.result,connection=dbPromise;
        const forget=()=>{if(dbPromise===connection)dbPromise=null;};
        db.onclose=forget;
        db.onversionchange=()=>{db.close();forget();};
        resolve(db);
      };
    }).catch(err=>{dbPromise=null;throw err;});
    return dbPromise;
  }
  // A full media database must not make an otherwise valid quote disappear.
  // Keep the receipt and journal, never a partial file or an empty replacement.
  const lightKey=id=>'atelier:estimate-stream:'+id;
  function light(id){return JSON.parse(storage.getItem(lightKey(id))||'null');}
  async function saveLight(id,old,patch){
    if(!patch)return;
    const value={...old};
    for(const k of ['base','card','intent','stage']){
      if(k in patch)value[k]=patch[k];
    }
    if(value.card){const {count,ids,revision,active}=value.card;value.card={count,ids,revision,active};}
    if(!value.base)storage.removeItem(lightKey(id));
    else storage.setItem(lightKey(id),JSON.stringify(value));
    await storage.flush();
  }
  async function mediaStore(id,keys,change,target=id){
    await storage.startup;
    const entry=light(id);
    if(entry){
      const full=keys.includes('gallery')||keys.includes('models');
      let state=entry;
      if(full&&entry.base?.m&&(!change||target!==id)){
        const patch=await sync.stream(entry.base,keys.includes('gallery'));
        state={...entry,...patch,card:{...patch.card,...entry.card}};
      }
      if(!change)return state;
      if(target!==id)return dbFiles(target,[],()=>change(Object.fromEntries(keys.map(k=>[k,state[k]]))));
      const patch=change(state);
      if(!patch)return state;
      if('base' in patch||'stage' in patch||'intent' in patch)await saveLight(id,entry,patch);
      else if('gallery' in patch||'models' in patch){
        if(!storage.getItem(key+id)&&!patch.models&&!patch.gallery)return state;
        throw Error('Fișierele sunt online. Eliberează spațiu și sincronizează din „Cont și sincronizare” înainte de a le modifica.');
      }else if(patch.card)await saveLight(id,entry,patch);
      return state;
    }
    let download;
    try{
      return await dbFiles(id,keys,change&&((data)=>{
        const patch=change(data);
        if(patch?.stage&&patch.base&&!patch.base.deleted&&'gallery' in patch)download=patch;
        return patch;
      }),target);
    }catch(e){
      if(!download||e?.name!=='QuotaExceededError'||target!==id)throw e;
      // The failed IndexedDB transaction was aborted in full. Retain the old
      // local files until a complete copy can be written on a subsequent retry.
      if(storage.getItem(key+id)!==download.stage.before||light(id))throw Error('RETRY');
      await saveLight(id,null,download);
    }
  }
  async function restoreLight(id){
    const entry=light(id);
    if(!entry||entry.stage||entry.intent||!entry.base||entry.base.deleted)return;
    const before=storage.getItem(lightKey(id));
    const patch=await sync.stream(entry.base,true);
    patch.card={...patch.card,...entry.card};
    await dbFiles(id,[],()=>{
      if(before!==storage.getItem(lightKey(id)))throw Error('RETRY');
      return {...patch,base:entry.base,stage:null,intent:null};
    });
    if(before===storage.getItem(lightKey(id)))storage.removeItem(lightKey(id));
    await storage.flush();
    if(inGallery&&initialized)await showReference(id);
  }
  async function dbFiles(id,keys,change,target=id){

    const connection=mediaDb(),mode=change?'readwrite':'readonly';
    const db=await connection;
    let tx;
    try{tx=db.transaction('files',mode);}
    catch(error){
      // A suspended tab can resume with a closed connection. Only retry
      // transaction creation, never a write which may already have run.
      if(error.name!=='InvalidStateError')throw error;
      if(dbPromise===connection)dbPromise=null;
      tx=(await mediaDb()).transaction('files',mode);
    }
    return new Promise((resolve,reject)=>{
      const store=tx.objectStore('files');
      const data={};let remaining=keys.length,mediaEdited=false;
      tx.oncomplete=()=>{
        resolve(data);
        if(mediaEdited&&storage.getItem(key+target))sync?.mark(target);
      };
      let failure;
      tx.onerror=e=>{failure=e.target?.error;};
      tx.onabort=()=>reject(failure||tx.error||Error('Salvarea nu a reușit.'));
      function commit(){
        if(!change)return;
        let patch;
        try{patch=change(data);}catch(err){tx.abort();reject(err);return;}
        mediaEdited=!!patch&&!patch.cacheOnly&&('gallery' in patch||'models' in patch)&&!('base' in patch);
        for(const [key,value] of Object.entries(patch||{})){
          if(key==='cacheOnly')continue;
          try{
            if(value==null)store.delete(target+':'+key);
            else store.put(value,target+':'+key);
          }catch(err){tx.abort();reject(err);return;}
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
      await mediaStore(source,[...frameKeys,'models'],data=>data,id);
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
  // One transaction keeps the original photo, 3D views, gallery and cover consistent.
  const frameKeys=['gallery','photo','view','card'];
  let album=null;
  function framesFrom({gallery,photo,view,card}){
    const frames=gallery??[photo&&{...photo,id:'photo'},view&&{...view,id:'view',capture:true}].filter(Boolean);
    const wanted=card?.active||(card?.preferModel?'view':'photo');
    const active=frames.find(f=>f.id===wanted)||frames[0];
    return {frames,active,revision:card?.revision,card};
  }
  function framePatch(frames,active,card){
    const frame=frames.find(f=>f.id===active?.id)||frames[0];
    return {gallery:frames.length?frames:null,photo:null,view:null,
      card:{count:card?.count||0,ids:card?.ids||[],revision:freshId(),active:frame?.id,thumb:frame?.thumb}};
  }
  function appendFrames(id,added,{isNew=false,replaceId,auto=false,modelId}={}){
    return mediaStore(id,frameKeys,data=>{
      if(!isNew&&!storage.getItem(key+id))throw Error('Devizul a fost șters.');
      const {frames,active,card}=framesFrom(data);
      if(modelId&&!card?.ids?.includes(modelId))throw Error('Modelul nu mai este în deviz.');
      if(auto&&frames.some(f=>f.modelId===modelId))return;
      if(replaceId){
        const index=frames.findIndex(f=>f.id===replaceId);
        if(index<0)throw Error('Imaginea a fost deja schimbată. Redeschide devizul.');
        frames.splice(index,1,...added);
      }else{
        // Promote a matching automatic preview instead of showing it twice.
        const preview=modelId&&!auto?frames.findIndex(f=>f.auto&&f.modelId===modelId&&f.thumb===added[0].thumb):-1;
        if(preview>=0)frames.splice(preview,1,...added);
        else frames.push(...added);
      }
      return framePatch(frames,auto&&active?active:added[0],card);
    });
  }
  function pager(){
    return '<div class="dv-pager" hidden><button type="button" data-step="-1" aria-label="Imaginea anterioară">'+
      glyph('M15 5l-7 7 7 7')+'</button><span aria-live="polite"></span>'+
      '<button type="button" data-step="1" aria-label="Imaginea următoare">'+glyph('M9 5l7 7-7 7')+'</button></div>';
  }
  function updatePagers(){
    const total=album?.frames.length||0;
    for(const bar of panel.querySelectorAll('.dv-pager')){
      bar.hidden=total<2;
      bar.querySelector('span').textContent=total>1?(album.frames.indexOf(album.active)+1)+' / '+total:'';
    }
  }
  function releaseReference(){
    mediaRevision++;
    if(displayUrl)URL.revokeObjectURL(displayUrl);
    displayUrl='';album=null;get('photo').removeAttribute('src');get('photo').hidden=true;
    get('body').querySelector('.dv-look-wrap')?.remove();
    get('reference').disabled=true;get('placeholder').hidden=false;
    get('replace').hidden=get('removePhoto').hidden=true;
    get('mediaStatus').hidden=true;
    get('modelsLabel').textContent='Model 3D';
    updatePagers();
  }
  function paintFrame(direction=0){
    const old=displayUrl,active=album?.active;
    displayUrl=active?URL.createObjectURL(active.blob):'';
    const photo=get('photo');
    if(active)photo.src=displayUrl;else photo.removeAttribute('src');
    photo.hidden=get('reference').disabled=get('replace').hidden=get('removePhoto').hidden=!active;
    get('placeholder').hidden=!!active;
    const modal=get('large');
    if(modal.open){
      if(!active)modal.close();
      else resetZoom(modal.querySelector('img'));
    }
    const look=get('body').querySelector('.dv-look img');
    if(look&&active)look.src=displayUrl;
    else if(get('dialog').open)refreshEditorReference();
    updatePagers();
    if(old)URL.revokeObjectURL(old);
    if(direction&&active&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
      const visible=modal.open?modal.querySelector('img'):get('dialog').open?look:photo;
      visible?.animate?.([{transform:'translateX('+direction*12+'px)',opacity:.68},{transform:'translateX(0)',opacity:1}],{duration:160,easing:'ease-out'});
    }
  }
  async function showReference(id){
    if(inGallery||doc?.id!==id){
      if(inGallery)for(const tile of get('saved').querySelectorAll('[data-estimate-id]')){
        if(tile.dataset.estimateId===id)tile.dispatchEvent(new Event('dv-cover-change'));
      }
      return;
    }
    const token=++mediaRevision;
    try{
      const data=await mediaStore(id,frameKeys);
      if(token!==mediaRevision||doc?.id!==id)return;
      album={id,...framesFrom(data)};
      get('mediaStatus').hidden=true;
      if(light(id)?.base?.m){
        get('mediaStatus').textContent='Fișiere online. Pentru acces offline, eliberează spațiu și sincronizează din „Cont și sincronizare”.';
        get('mediaStatus').hidden=false;
      }else if(data.card?.onlineModels){
        get('mediaStatus').textContent='Modelul 3D se descarcă la prima deschidere.';
        get('mediaStatus').hidden=false;
      }
      get('modelsLabel').textContent=data.card?.count?'Modele 3D · '+data.card.count:'Model 3D';
      paintFrame();
    }catch(err){if(token===mediaRevision)reportMedia(err);}
  }
  function stepFrame(delta){
    const state=album;
    if(!state||state.frames.length<2||state.id!==doc?.id||savingPhoto)return;
    const {id,frames,revision}=state;
    const next=frames[(frames.indexOf(state.active)+delta+frames.length)%frames.length];
    state.active=next;paintFrame(delta);
    mediaStore(id,['card'],({card})=>{
      if(!storage.getItem(key+id))return;
      if(card?.revision!==revision)throw Error('Galeria s-a schimbat în altă fereastră. Redeschide devizul.');
      return {card:{...card,active:next.id,thumb:next.thumb}};
    }).catch(err=>{if(state===album)reportMedia(err);});
  }
  function bindCarousel(root,image){
    const bar=root.querySelector('.dv-pager');
    bar.onclick=e=>{
      const btn=e.target.closest('button[data-step]');
      if(btn)stepFrame(Number(btn.dataset.step));
    };
    root.addEventListener('keydown',e=>{
      if(bar.hidden||e.altKey||e.ctrlKey||!['ArrowLeft','ArrowRight'].includes(e.key))return;
      if(root===get('large')&&parseInt(image.style.width)>100)return;
      e.preventDefault();stepFrame(e.key==='ArrowRight'?1:-1);
    });
    let gesture=null,suppress=0;
    image.ondragstart=e=>e.preventDefault();
    image.addEventListener('pointerdown',e=>{
      gesture=null;suppress=0;
      if(!e.isPrimary||e.button!==0||bar.hidden||parseInt(image.style.width)>100)return;
      gesture={id:e.pointerId,x:e.clientX,y:e.clientY};
      image.setPointerCapture?.(e.pointerId);
    });
    image.addEventListener('pointercancel',()=>{gesture=null;});
    image.addEventListener('pointerup',e=>{
      if(gesture?.id!==e.pointerId)return;
      const dx=e.clientX-gesture.x,dy=e.clientY-gesture.y;
      gesture=null;
      const tap=Math.hypot(dx,dy)<=9;
      if(!tap)suppress=performance.now()+500;
      if(tap&&e.pointerType==='touch'&&image.tagName==='BUTTON'){
        suppress=performance.now()+500;
        e.preventDefault();showLarge();
      }
      if(Math.abs(dx)>=32&&Math.abs(dx)>Math.abs(dy)*1.3)stepFrame(dx<0?1:-1);
    });
    image.addEventListener('click',e=>{
      if(e.detail&&performance.now()<suppress){e.preventDefault();e.stopImmediatePropagation();}
    },true);
  }
  function resetZoom(img){
    img.src=displayUrl;img.style.width=img.style.height='100%';
    img.style.touchAction='pan-y pinch-zoom';
    img.parentElement.scrollTop=img.parentElement.scrollLeft=0;
  }

  function showLarge(){
    if(!displayUrl)return;
    const modal=get('large'),img=modal.querySelector('img');
    resetZoom(img);
    modal.showModal();
    const box=img.parentElement;
    box.scrollTop=box.scrollLeft=0;
    modal.onclose=()=>img.removeAttribute('src');
    modal.onclick=e=>{
      const b=e.target.closest('button');
      if(!b)return;
      if(b.dataset.step)return;
      if(!b.dataset.zoom)return modal.close();
      const old=parseInt(img.style.width),next=Math.min(400,Math.max(100,old+Number(b.dataset.zoom)));
      img.style.width=img.style.height=next+'%';
      img.style.touchAction=next===100?'pan-y pinch-zoom':'auto';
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
      const [viewer,initial]=await Promise.all([import('../models/viewer.js?v=1.37.0'),mediaStore(id,['models','card'])]);
      if(doc?.id!==id||inGallery||panel.hidden)return;
      const card=initial.card;
      const records=initial.models||[];
      if(records.some(m=>m.cloudFile))get('modelsLabel').textContent='Se încarcă…';
      const models=sync?await sync.hydrateModels(id,records):records;
      if(doc?.id!==id||inGallery||panel.hidden)return;
      if(records.some(m=>m.cloudFile)&&!light(id)){
        const local=await mediaStore(id,['card']);
        if(doc?.id!==id||inGallery||panel.hidden)return;
        get('mediaStatus').hidden=!local.card?.onlineModels;
        if(local.card?.onlineModels)get('mediaStatus').textContent='Model 3D disponibil online. Nu a încăput pe dispozitiv.';
      }
      let ids=models.map(m=>m.id);
      async function snapshot({blob,model},auto){
        if(!ids.includes(model.id))return;
        const view={...await picture(blob),id:freshId(),modelId:model.id,auto:!!auto,capture:true};
        await appendFrames(id,[view],{auto,modelId:model.id});
        await showReference(id);
      }
      viewer.openModels({models,initialFile,estimate:true,needPreview:!card?.thumb||!card?.count,
        onCapture:snapshot,
        onChange:async next=>{
          const nextIds=next.map(m=>m.id);
          await mediaStore(id,frameKeys,data=>{
            const {frames,active,card}=framesFrom(data);
            if(!storage.getItem(key+id)||JSON.stringify(card?.ids||[])!==JSON.stringify(ids))throw Error('Devizul s-a modificat în altă fereastră. Redeschide-l.');
            const kept=frames.filter(f=>!f.auto||nextIds.includes(f.modelId));
            return {models:next,...framePatch(kept,active,{count:next.length,ids:nextIds})};
          });
          ids=nextIds;await showReference(id);
        }
      });
    }catch(err){if(doc?.id===id)reportMedia(err);}
    finally{
      button.disabled=false;
      if(get('modelsLabel').textContent==='Se încarcă…')get('modelsLabel').textContent=album?.card?.count?'Modele 3D · '+album.card.count:'Model 3D';
    }
  }
  async function attach(files,replaceId){
    if(!files.length||savingPhoto)return;
    const id=doc.id;
    if(files.length===1&&/\.(skp|glb)$/i.test(files[0].name))return open3d(id,files[0]);
    savingPhoto=true;totals();
    for(const k of ['upload','replace','removePhoto','models','list','delete','manageLinks'])get(k).disabled=true;
    get('upload').setAttribute('aria-busy','true');
    try{
      const added=[];
      // Decode only one full-resolution source at a time on tablets.
      for(const file of files){
        get('imageLabel').textContent=files.length===1?'Se încarcă…':(added.length+1)+' / '+files.length;
        added.push({id:freshId(),...await picture(file)});
      }
      await appendFrames(id,added,{replaceId});
      await showReference(id);
    }catch(err){if(doc?.id===id)reportMedia(err);}
    finally{
      savingPhoto=false;if(doc&&!inGallery)totals();
      for(const k of ['upload','replace','removePhoto','models','list','delete','manageLinks'])get(k).disabled=false;
      get('upload').removeAttribute('aria-busy');
      get('imageLabel').textContent='Adaugă imagini';
    }
  }
  function bindMedia(){
    get('upload').onclick=()=>get('imageFile').click();
    get('imageFile').onchange=e=>{const files=Array.from(e.target.files);e.target.value='';attach(files);};
    get('replace').onclick=()=>{
      const target=album?.active?.id;
      if(!target)return;
      const input=get('replacement');
      input.onchange=()=>{const files=Array.from(input.files);input.value='';attach(files,target);};
      input.click();
    };
    get('models').onclick=()=>open3d(doc.id);
    get('reference').onclick=showLarge;
    bindCarousel(get('stage'),get('reference'));
    bindCarousel(get('large'),get('large').querySelector('img'));
    get('removePhoto').onclick=async()=>{
      const state=album;
      if(!state?.active||!confirm('Elimini doar imaginea afișată din deviz?'))return;
      const {id,active}=state;
      try{
        await mediaStore(id,frameKeys,data=>{
          if(!storage.getItem(key+id))return;
          const {frames,card}=framesFrom(data);
          const i=frames.findIndex(f=>f.id===active.id);
          if(i<0)return;
          frames.splice(i,1);
          return framePatch(frames,frames[Math.min(i,frames.length-1)],card);
        });
        await showReference(id);
      }catch(err){if(doc?.id===id)reportMedia(err);}
    };
  }


  // Project snapshots are an independent photograph. A linked model and its view stay intact.
  window.atelierEstimateCapture=({blob,model})=>new Promise(resolve=>{
    const dlg=document.createElement('dialog'),url=URL.createObjectURL(blob);
    dlg.className='dv-send-capture';dlg.setAttribute('aria-label','Salvează captura');
    const list=loadList();
    dlg.innerHTML='<header><h2>Salvează captura</h2><button type="button" aria-label="Închide">×</button></header>'+
      '<img alt="Captură model 3D"><div class="dv-targets">'+
      '<button type="button" data-to-note>În notiță</button><button type="button" data-to-estimate>În deviz</button></div>'+
      '<form hidden><label>Deviz<select name="destination">'+option('','Deviz nou',!list.length)+
      list.map(({item},i)=>option(item.id,displayName(item)+(item.updated?' · '+new Date(item.updated).toLocaleDateString('ro-RO'):''),i===0)).join('')+
      '</select></label><div data-create><label>Nume deviz<input name="title" maxlength="85"></label>'+
      '<label>Tip mobilier<select name="room">'+Object.keys(furniturePaths).map(t=>option(t,t,false)).join('')+
      '</select></label></div><small role="status"></small><button type="submit">Salvează în deviz</button></form>';
    const form=dlg.querySelector('form'),{destination,title,room}=form.elements;
    let saving=false,answer=null;
    const status=form.querySelector('small');
    dlg.querySelector('img').src=url;title.value=model.name.slice(0,85);
    function choose(){
      form.querySelector('[data-create]').hidden=!!destination.value;
      title.required=!destination.value;status.textContent='';
    }
    destination.onchange=choose;choose();
    dlg.querySelector('header button').onclick=()=>dlg.close();
    dlg.querySelector('[data-to-note]').onclick=()=>{answer={note:true};dlg.close();};
    dlg.querySelector('[data-to-estimate]').onclick=()=>{
      form.hidden=false;dlg.querySelector('[data-to-estimate]').setAttribute('aria-pressed','true');
      if(!destination.value)title.focus();
    };
    dlg.oncancel=e=>{if(saving)e.preventDefault();};
    dlg.onclose=()=>{URL.revokeObjectURL(url);dlg.remove();resolve(answer);};
    form.onsubmit=async e=>{
      e.preventDefault();if(saving)return;
      const isNew=!destination.value;
      if(isNew&&!title.value.trim()){title.focus();return;}
      const target=isNew?create(room.value,title.value):loadList().find(o=>o.item.id===destination.value)?.item;
      if(!target){status.textContent='Devizul nu mai există. Reia captura.';return;}
      saving=true;dlg.inert=true;status.textContent='Se salvează…';
      try{
        const photo={...await picture(blob),id:freshId(),capture:true};
        await appendFrames(target.id,[photo],{isNew});
        if(isNew){
          try{target.updated=Date.now();sync?.claim(target.id);storage.setItem(key+target.id,JSON.stringify(target));await storage.flush?.();sync?.mark(target.id);}
          catch(error){await mediaStore(target.id,[],()=>({gallery:null,card:null}));throw error;}
        }
        if(initialized)await showReference(target.id);
        answer={saved:displayName(target)};dlg.close();
      }catch(error){status.textContent='Captura nu a fost salvată. '+(error.name==='QuotaExceededError'?'Verifică spațiul disponibil.':error.message);}
      finally{saving=false;dlg.inert=false;}
    };
    document.body.append(dlg);dlg.showModal();
  });

  // Links are local references. The editors own all project and note content.
  let resumeId=null,linkRevision=0;
  const typeNames={project:'Proiect',note:'Notiță'};
  const linkIcon=type=>type==='project'?icon('library'):glyph('M5 3h10l4 4v14H5zM14 3v5h5M8 12h8M8 16h6');
  const linkKey=r=>r.type+':'+r.id;
  const linkedItems=()=>Array.isArray(doc?.links)?doc.links:[];
  async function linkChoices(type){
    const projects=type==='project';
    if(!projects)await window.atelierNotes.ready;
    const records=projects?await window.atelierProjectSummaries():await window.atelierNotes.manager.store.summaries();
    return records.filter(r=>r.id&&(projects||!r.modelSticky)).map(r=>({
      type,id:r.id,title:String((projects?r.name:r.title)||typeNames[type]),updated:r.updatedAt||r.createdAt
    })).sort((a,b)=>(Date.parse(b.updated)||0)-(Date.parse(a.updated)||0)||a.title.localeCompare(b.title,'ro'));
  }
  function linkMessage(message=''){
    get('linkError').hidden=!message;
    get('linkError').textContent=message;
  }
  function saveLinks(items){
    doc.links=items.map(({type,id,title})=>({type,id,title}));
    const ok=save();
    drawLinks();
    if(!ok)linkMessage('Legăturile nu au fost salvate. Păstrează devizul deschis.');
    return ok;
  }
  function drawLinks(refresh=false){
    const revision=++linkRevision,links=linkedItems(),list=get('linked');
    linkMessage();
    list.replaceChildren();
    for(const entry of links){
      const row=document.createElement('div');
      row.innerHTML='<button data-go="'+escape(entry.type)+'">'+linkIcon(entry.type)+
        '<span><small>'+escape(typeNames[entry.type])+'</small><b></b></span>'+icon('link')+
        '</button><button data-unlink aria-label="Desprinde din deviz" title="Desprinde din deviz">'+icon('close')+'</button>';
      const label=row.querySelector('b');
      label.textContent=label.title=entry.title;
      row.firstChild.onclick=()=>openLink(entry);
      row.lastChild.onclick=()=>{
        if(confirm('Desprinzi „'+label.textContent+'” din deviz? Documentul rămâne în aplicație.'))
          saveLinks(linkedItems().filter(r=>linkKey(r)!==linkKey(entry)));
      };
      list.append(row);
    }
    if(!refresh)return;
    for(const type of new Set(links.map(r=>r.type))){
      linkChoices(type).then(options=>{
        if(revision!==linkRevision||inGallery)return;
        const names=new Map(options.map(r=>[r.id,r.title]));
        links.forEach((entry,i)=>{
          if(type!==entry.type)return;
          const row=list.children[i],label=row.querySelector('b');
          if(names.has(entry.id)){
            label.textContent=label.title=names.get(entry.id);
          }else row.querySelector('small').textContent=typeNames[type]+' · Indisponibil local';
        });
      }).catch(()=>{}); // Keep saved titles if this library is still loading.
    }
  }
  async function openLink(entry){
    if(savingPhoto||panel.inert)return;
    if(get('status').classList.contains('warn')&&!save())return;
    panel.inert=true;linkMessage();
    try{
      const project=entry.type==='project';
      const opened=project?await window.atelierOpenProjectById(entry.id):await window.atelierNotes.manager.openById(entry.id);
      if(!opened){linkMessage('Documentul nu este disponibil pe acest dispozitiv. Verifică sincronizarea.');return;}
      resumeId=doc.id;
      if(project){
        document.querySelector('#projectManagerView>.project-manager-content').hidden=false;
        byId('workspaceProjectsNav').setAttribute('aria-current','page');
      }
      releaseReference();inGallery=true;panel.hidden=true;nav.removeAttribute('aria-current');
    }catch{linkMessage('Nu am putut deschide documentul. Încearcă din nou.');}
    finally{panel.inert=false;}
  }
  function chooseLinks(){
    const chosen=new Map(linkedItems().map(r=>[linkKey(r),r]));
    openDialog('Proiecte și notițe','<div class="dv-link-picker">'+
      '<div class="dv-tabs"><button data-kind="project">'+linkIcon('project')+'Proiecte</button>'+
      '<button data-kind="note">'+linkIcon('note')+'Notițe</button></div>'+
      '<label class="dv-lookup">'+icon('search')+'<input type="search" placeholder="Caută după nume" aria-label="Caută după nume"></label>'+
      '<div class="dv-options"></div><div class="dv-apply"><span></span><button class="dv-primary">Salvează</button></div></div>');
    const host=get('body').firstChild,search=host.querySelector('input'),options=host.querySelector('.dv-options');
    const count=()=>host.querySelector('.dv-apply span').textContent=chosen.size===1?'1 document selectat':chosen.size+' documente selectate';
    let rows=[],revision=0;
    const cache={};
    function draw(){
      const query=normalize(search.value.trim());
      options.replaceChildren();
      for(const row of rows){
        if(!normalize(row.title).includes(query))continue;
        const key=linkKey(row),item=document.createElement('label');
        item.innerHTML='<input type="checkbox"><span><b></b><small></small></span>';
        const box=item.firstChild;
        box.checked=chosen.has(key);
        item.querySelector('b').textContent=row.title;
        item.querySelector('small').textContent=Date.parse(row.updated)?new Date(row.updated).toLocaleDateString('ro-RO'):'';
        box.onchange=()=>{if(box.checked)chosen.set(key,row);else chosen.delete(key);count();};
        options.append(item);
      }
      if(!options.children.length)options.textContent=query?'Niciun rezultat.':'Nu există încă documente în această secțiune.';
      options.scrollTop=0;
    }
    async function tab(type){
      const token=++revision;
      for(const b of host.querySelectorAll('[data-kind]'))b.setAttribute('aria-pressed',String(b.dataset.kind===type));
      options.textContent='Se încarcă…';search.value='';search.disabled=true;
      try{
        const items=cache[type]??=await linkChoices(type);
        if(token!==revision||!host.isConnected)return;
        rows=items;search.disabled=false;
        for(const row of rows)if(chosen.has(linkKey(row)))chosen.set(linkKey(row),row);
        draw();
      }catch{if(token===revision)options.textContent='Nu am putut citi lista. Încearcă din nou.';}
    }
    for(const b of host.querySelectorAll('[data-kind]'))b.onclick=()=>tab(b.dataset.kind);
    search.oninput=draw;count();tab('project');
    host.querySelector('.dv-apply button').onclick=()=>{
      if(saveLinks([...chosen.values()]))get('dialog').close();
      else host.querySelector('.dv-apply span').textContent='Salvarea a eșuat';
    };
  }


  function enterEstimate(){
    inGallery=false;
    get('saved').replaceChildren();
    get('gallery').hidden=true;get('work').hidden=false;
    releaseReference();
    chooseItem();
    render();
    drawLinks(true);
    showReference(doc.id);
    sync?.refresh();
    panel.scrollIntoView({block:'start'});
    getRate();
  }
  // A monthly ledger is derived from the current documents, never a second
  // copy of the user's money or a running balance in another database.
  const orders=window.atelierOrders;
  const quoteMonth=item=>orders.validMonth(item.orderMonth)?item.orderMonth:orders.monthOf(item.createdAt)||orders.monthOf(item.updated);
  const emptyPeriod=()=>({count:0,base:0,labor:0,share:0,total:0,incomplete:0,rows:[]});
  function addToPeriod(period,item,values){
    if(orders.decision(item.clientDecision)!=='accepted')return;
    if(values.bad||values.invalid||!values.used.length||!Number.isSafeInteger(values.total)){
      period.incomplete++;return;
    }
    const labor=values.labor+values.hourly;
    period.count++;
    period.base+=values.base;period.labor+=labor;period.total+=values.total;
    period.rows.push({id:item.id,name:displayName(item),base:values.base,labor,total:values.total});
  }
  function ledger(entries){
    const periods=new Map();
    for(const entry of entries){
      const m=quoteMonth(entry.item);
      if(!periods.has(m))periods.set(m,{...emptyPeriod(),entries:[]});
      const period=periods.get(m),values=summary(entry.item);
      period.entries.push({...entry,values});
      addToPeriod(period,entry.item,values);
    }
    return new Map([...periods].sort(([a],[b])=>b.localeCompare(a)));
  }
  const lei=value=>money(value)+' lei';
  const productionCount=count=>count===1?'1 lucrare':count+' lucrări';
  function report(initialMonth){
    const popup=orders.popup('Bilanț mobilier','<div class="lt-report"></div>',true);
    const root=popup.querySelector('.lt-report');
    let active=initialMonth||'',year=(active||orders.today()).slice(0,4);
    function draw(){
      if(!popup.open)return;
      const periods=ledger(loadList());
      const years=[...new Set([year,orders.today().slice(0,4),...[...periods.keys()].filter(Boolean).map(m=>m.slice(0,4))])].sort().reverse();
      const names=orders.months,annual=emptyPeriod();
      // Split integer bani chronologically, alternating the extra ban.
      // Stable IDs keep each split independent of edits to titles and sorting.
      let extra=1;
      for(const [m,p] of [...periods].reverse()){
        if(!m.startsWith(year+'-'))continue;
        for(const r of [...p.rows].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0)){
          r.share=Math.floor(r.labor/2);
          if(r.labor%2){r.share+=extra;extra=1-extra;}
          p.share+=r.share;
        }
        for(const k of ['count','base','labor','share','total','incomplete'])annual[k]+=p[k];
      }
      const selected=active?(periods.get(active)||emptyPeriod()):annual;
      const amount=(text,k)=>'<div><span>'+text+'</span><strong data-sum="'+k+'">'+lei(selected[k])+'</strong></div>';
      const row=(name,o,m='')=>'<tr><th scope="row">'+(m&&o.count+o.incomplete?'<button type="button" data-period="'+m+'">'+name+orders.icon('arrow')+'</button>':escape(name))+'</th>'+
        (m?'<td>'+o.count+'</td>':'')+['base','labor','share','total'].map(k=>'<td>'+money(o[k])+'</td>').join('')+'</tr>';
      const table=active?selected.rows.map(r=>row(r.name,r)).join(''):names.map((n,i)=>{
        const m=year+'-'+String(i+1).padStart(2,'0');return row(n,periods.get(m)||emptyPeriod(),m);
      }).join('');
      root.innerHTML='<div class="lt-period-nav"><select aria-label="An bilanț" data-year>'+years.map(y=>option(y,y,y===year)).join('')+'</select>'+
        '<select aria-label="Perioada bilanțului" data-range>'+option('','Tot anul',!active)+names.map((n,i)=>{
          const m=year+'-'+String(i+1).padStart(2,'0');return option(m,n,m===active);
        }).join('')+'</select><span>'+productionCount(selected.count)+'</span></div>'+
        '<div class="lt-sums">'+amount('Total devize','total')+amount('Manoperă totală','labor')+amount('Materiale și servicii','base')+'</div>'+
        '<div class="lt-split"><b>Manoperă / 2</b>'+amount('Partea ta','share')+
        '<div><span>Asociat</span><strong data-sum="partner">'+lei(selected.labor-selected.share)+'</strong></div></div>'+
        '<div class="lt-ledger-scroll"><table><thead><tr><th>'+(active?'Lucrare':'Luna')+'</th>'+(active?'':'<th>Nr.</th>')+'<th>Fără manoperă</th><th>Manoperă</th><th>Partea ta</th><th>Total (lei)</th></tr></thead><tbody>'+
        (table||'<tr><td colspan="5">Nicio lucrare confirmată cu deviz complet.</td></tr>')+
        '</tbody><tfoot><tr><th>Total</th>'+(active?'':'<td>'+selected.count+'</td>')+['base','labor','share','total'].map(k=>'<td>'+money(selected[k])+'</td>').join('')+'</tr></tfoot></table></div>'+
        '<small>Doar devizele „Se face”. Manopera include procentul și orele facturate. Banul în plus se împarte alternativ în cursul anului.</small>'+
        (selected.incomplete?'<p class="lt-caution">Devize incomplete excluse din total · '+selected.incomplete+'</p>':'')+
        (storageError?'<p class="lt-caution">Unele devize nu s-au putut citi. Totalul poate fi incomplet.</p>':'');
      root.querySelector('[data-year]').onchange=e=>{year=e.target.value;if(active)active=year+active.slice(4);draw();};
      root.querySelector('[data-range]').onchange=e=>{active=e.target.value;draw();};
      for(const b of root.querySelectorAll('[data-period]'))b.onclick=()=>{active=b.dataset.period;draw();};
    }
    popup.refreshReport=draw;
    draw();
  }
  function estimateTools(item,card=false){
    const id=item.id,folderKey='estimate:'+id;
    const edit=()=>{
      const entry=card?loadList().find(record=>record.item.id===id):{item:doc,raw:saved};
      if(!entry||entry.item?.id!==id||sync?.blocked(id))return;
      const current=entry.item;
      orders.manage({key:folderKey,state:current.clientDecision,title:displayName(current),month:quoteMonth(current),legacy:!current.createdAt&&!current.orderMonth,autoMonth:!current.orderMonth,
        async save(next,month){
          if(sync?.blocked(id)||!sync?.allowed(id)||storage.getItem(key+id)!==entry.raw||(!card&&(doc?.id!==id||inGallery))){
            throw Error('Devizul s-a schimbat între timp. Redeschide-l înainte de a salva.');
          }
          if(card){
            // Preserve even legacy rows and any unrecognized fields byte-for-field in meaning.
            const local=JSON.parse(entry.raw);
            for(const row of local.rows)if(!row.front&&row.price&&row.priceUpdated==null)row.priceUpdated=local.updated||0;
            local.createdAt=local.createdAt||local.updated||Date.now();
            local.updated=Math.max(Date.now(),Number(local.updated||0)+1);
            local.clientDecision=next;local.orderMonth=month;
            sync.claim(id);
            storage.setItem(key+id,JSON.stringify(local));sync.mark(id);
          }else{
            doc.clientDecision=next;doc.orderMonth=month;
            if(!save())throw Error('Nu am putut salva devizul. Verifică spațiul local.');
            renderOrder();
          }
          await storage.flush?.();
          if(card&&inGallery)library(true);
        }
      });
    };
    return orders.tools({key:folderKey,state:item.clientDecision,edit,card});
  }
  function renderOrder(){
    const area=get('order');
    area.replaceChildren(estimateTools(doc));
    const month=document.createElement('span');
    month.className='lt-work-month';month.textContent=orders.monthName(quoteMonth(doc));area.append(month);
  }
  function library(quiet=false){
    if(doc&&get('status').classList.contains('warn')&&!save())return;
    releaseReference();inGallery=true;
    get('work').hidden=true;get('gallery').hidden=false;
    const search=get('find'),results=get('saved'),entries=loadList(),groups=ledger(entries);
    const blocks=[],openIds=[];
    results.replaceChildren();
    for(const [month,period] of groups){
      const block=document.createElement('section');
      block.className='lt-period';block.dataset.month=month;
      block.innerHTML='<div class="lt-period-head"><div class="lt-period-title">'+orders.icon('date')+'<h2>'+orders.monthName(month)+'</h2><span>'+period.entries.length+'</span></div>'+
        (month?'<button type="button" class="lt-period-summary" aria-label="Bilanț '+orders.monthName(month)+'">Bilanț lunar'+orders.icon('arrow')+'</button>':'')+
        '</div><div class="lt-tiles"></div>';
      if(month)block.querySelector('.lt-period-summary').onclick=()=>report(month);
      const grid=block.querySelector('.lt-tiles');
      const tiles=period.entries.map(({item,values})=>{
        const {bad,total,used,invalid}=values;
        const wrap=document.createElement('article');
        wrap.className='lt-tile';wrap.dataset.decision=orders.decision(item.clientDecision);
        const tile=document.createElement('button');
        tile.type='button';tile.dataset.open=openIds.push(item.id)-1;
        tile.innerHTML='<span class="dv-cover">'+furnitureIcon(item.type)+'</span>'+
          '<span class="dv-card-copy"><b>'+escape(item.title.trim()||'Deviz fără nume')+'</b>'+
          '<span>'+escape(item.type)+(item.updated?' · Modificat '+new Date(item.updated).toLocaleDateString('ro-RO'):'')+'</span>'+
          '<strong>'+(bad||invalid?'De completat':used.length?lei(total):'Fără poziții')+icon('arrow')+'</strong></span>';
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
        wrap.append(tile,estimateTools(item,true));grid.append(wrap);loadCover();
        return {wrap,keywords:normalize(displayName(item)+' '+orders.monthName(month)+' '+orders.labels[wrap.dataset.decision])};
      });
      blocks.push({block,tiles});results.append(block);
    }
    const empty=document.createElement('p');
    empty.className='dv-no-results';results.append(empty);
    function show(){
      const words=normalize(search.value.trim()).split(/\s+/);
      for(const {tiles,block} of blocks){
        for(const {wrap,keywords} of tiles)wrap.hidden=!words.every(v=>keywords.includes(v));
        block.hidden=tiles.every(r=>r.wrap.hidden);
      }
      empty.hidden=blocks.some(r=>!r.block.hidden);
      empty.textContent=storageError?'Unele devize locale nu au putut fi citite.':entries.length?'Niciun deviz găsit.':'Creează primul deviz pentru mobilierul tău.';
    }
    search.oninput=show;
    results.onclick=e=>{
      const b=e.target.closest('[data-open]');if(!b)return;
      const id=openIds[b.dataset.open];
      if(sync?.blocked(id))return;
      const entry=loadList().find(record=>record.item.id===id);
      if(!entry)return library();
      select(entry);
      get('status').textContent='Salvat pe acest dispozitiv';
      enterEstimate();
    };
    show();
    document.querySelector('.lt-order-dialog.lt-wide[open]')?.refreshReport?.();
    if(!quiet){sync?.refresh();panel.scrollIntoView({block:'start'});workspaceSettled();}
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
        <input id="dv-attach" data-dv="attachment" type="file" multiple accept="image/*,.skp,.glb">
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
      get('fileLabel').textContent=attachment.files.length>1?attachment.files.length+' imagini':attachment.files[0]?.name||'Imagine sau model 3D';
      get('clearFile').hidden=!attachment.files.length;
    };
    get('clearFile').onclick=()=>{attachment.value='';attachment.onchange();};
    get('cancel').onclick=()=>get('dialog').close();
    form.onsubmit=e=>{
      e.preventDefault();
      if(!name.value.trim()||!room())return;
      const files=Array.from(attachment.files);
      if(files.length>1&&files.some(f=>/\.(skp|glb)$/i.test(f.name))){
        alert('Alege mai multe imagini sau un singur model 3D. Poți adăuga și alte fișiere după creare.');return;
      }
      get('find').value='';doc=create(room(),name.value);saved=null;
      const ok=save();
      get('dialog').close();enterEstimate();
      if(ok&&files.length)attach(files);
      if(!ok&&files.length)reportMedia(Error('Devizul nu este salvat. Încearcă din nou după eliberarea spațiului.'));

    };
    name.focus({preventScroll:true});
  }

  // Geometry measured on the 794 x 1123 Canva sheet. Only client-facing
  // descriptions, prices and the issue date are passed into the renderer.
  const offerLogo=new Image();
  offerLogo.src='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAMgAAADICAYAAACtWK6eAAAAAXNSR0IArs4c6QAAi8FJREFUeNrs1c+LTWEcx/HvuT/O3GOUnZUVC5KJbNQ0NzTGpGTccscUdTdKyaRbNlZPihIdGdmc1UmUenY2k5p0ipqRblbHAokssJjsUC7no8YdJvwBd5r3q76bp+f71FPfT18DAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA0IckBZ1OUs1zH+beh977MMuyiqTAgLVIUpDnPnStVs3MKvavoNXaW5v3cURQsGZ43yzP+ziamZ4eWBGWDdK3kQ/vXky9ff385KePryYkbfnT48LMuYpkBAWrn6Qgy7JKmrpaHLcj7+OlylJXSxK3rnenKn0dv3f39p1zZ8+8PzQ+VuzeOaQd27cV9eE9OjE1+eXWjasL3c+LDTOz2dmZgSxNaz5uR7/edKFZ/wVGskBSuZMkVedcyYDfZEGWupprNkP7v1IvHPtuXr/yZGx0vwYH1xdLnWaFmXV79WP5rNGY0JuXedvM7O+B83E7SpKkan3CS+Xmir8750LvXGhsPnjfLC8Pq6SSpKFnnezUw7n7F54+fnBe3cWDkjYuPJq7dvTIYYVhVWb2PQor3eGtm4rTB3YVF4+NFJeP13Vpsl6MDm0uLCj9ZN9MoJq60jj+XhLCFoxaEXWoQFBBlCWRBFwAkUWLoEVEHKvGClKLYguCCy4pFre61YpWHBWl1VpwV1Z3x1at1PGMnemZGU9tx9Eu4zLqtGNN+P5z7zVxOG2nPZ0uQ4/8z/nO+94NeXlJ7u9+yw0cFuROzbkBIOrC6ZOjD+zetqz+YOVCnpKJ1y3N0TSWZf/fIAGDFoCyOagAegKIAOCUni4pWdNBKbXq0RWHIzs72w6HNeE3r675LYPgfmCPHujq05V0Oh3iYqNQmD/lVq+gQB4dSOvuapsy2IDK3BSqzUvFvmeTUZX5BHZlJeHkzHSqLhxJWo0bhwj+/v62ydmZXwYF9UQnLy/q6OlJw4YOxbnTJxaK17fkaPg9SD+zeLSsrCzVsKihtIMRsGXzhp2jM9K/yEhPxc4dr78JgH8uytb66REVXx0dcJxvPGNJSUmCWq0me8pkY2a1H5tkWQL3Q3y8mrZmD6YdTw/GwjgjFUSEIN/YG8+H98Zzht4oGqBH3fRU9Ojcnl8DCll+eD2VUraqVcr73GcTEYB1kMRUX7HMXfqZBEBxjIHBUigX+/ljRw/XLBo3dswXWm1b2FNEa/ygWADWRImJt7GlVj1a4nA4ulHv/+F3c6MGDABz2QRWWdMiA2nl2FiqmDSEtmQNpjnDI8jXsy0ZfL1oV04yLU6IoFxDLyqMCKVZ/cIwu5+emKGovx754cG0KnkArTMPQlSgNyWG+GFKooEWpQ1AReYQzE42cVjue3t74+1j9SXiXsqWaKWfQbw1vSIvz9UOhvraX/+cM7Ow4EpXHx8Bhpurm62DZwfifkJcHJiiHE0GqVWPlhyrNoDYjIz0JubanJxUTcVp/agmdxheGhxJ86MNtCDWSFvHxNHOyUlUbk5gY30EBLMZDBwOAciDI4NFDw7KdFMIlcSbsOWpeNo6LoHWjxyIkjgTFRiDsYqB4uqksHp29MKpYzXLJabXXrO0kX4aieYAn+AWi9mlWaMhfsWyJeeNxnABhoiMIcG0ubwcIaEh/BxLFr94EYCK+c6NZa0R5BcrPgH4F8jTAIuFT4DvFt+XCAqS1NxnNcdxN1dXkT49HdObqnOHUa4+CPnGEBRGhmIGM546LUqMwII4I/JNIeAgzOgbhpnMZvFjP2565gsTkBSYQhlIISz1CkYBu9Z0Zi8ONCInOlSkW/GxsQDuDZeYTu3d6PFTTEIAsv26sv08csvmsto4Fh1UqgeNBu/HvZtWrVqBS5c/wKo1a8VYYM9AXGg8M1vAu9rSpnWz8xcmAAr+sw6LRbQlHVAocnOHOPM9DOk71Li/zM0xYYanJIlV1KudBypZlCiK0oOlThwCER0EJAIEPfIjQjgIHAw7IHqyw8F98RzH83iEmcGOFhZxsg1BxJ5LeZEheEwjYKSggB54o2LjcQCBjogGQP4x4eBtWrtvqqrcsXv4sBSbi4uLeL9t27azzZlTRFf/9iGuXr2C3QdrER0bx+HFpKzMuwC6P4y0rfpliNcN9fUV7hZLtluzVVELIAhAR/E3rCvDo8m3da14kcr9ow01Fp2vyL+tacbuqHgqHlP1vcTELmBg5JmCefpE4Z09kWsMxvzocEznwDigcBzt0UTAIc45WGF4McaIKcZe6OXZDnMG6DGpT08M1+sQ2tVTTFJ3d3csKim+DMBXYuK79D8WHECl0u4bpuXmOPZrmnSsqzajsAAXzp9Dk/ULunz5EnYfqMb6TVvhrvGwubm5Yce2LXtFdM5Odisry25Nr1q6ACjLWdeFtySbjYXt3VO1Lj8/78roUSPvj/l1xo2dVa+/AaCzxPSNkUSMW1Rl7Ivn/oqXFu9Tq50FIJYUEy1OjESeMYQsDIQF0UYq6m8gc2gA4vy94eakQk54MJv0JgaNgTgAwng04RbJTc98Pc3p34elUybKDAtEJwZBft9QLI41oZhFk1dTo2l39hM0NSGMT9ov27dvj91V2/dLTLxOAKD4kfY3ZMdnV3twd0NAQIBIn8wTzHTnHzfo9q3P8NFHH6C6rgGHTpyCOStbAMTTL7J+PkJiEgtJq1qmAElubGx04mlCs2jhev3TD9NK16w+lJr6pE2r1Yp0RaGQHfk09uzacUBMNnOMCwD5mwAJkiQ1AOWswucvilasUtm0ZnQMzYsyIC8iFMN6+KLvrzphTHAPhHfxpI5iT0OGs0qFQb7eLF0KpReijeC2oJmJsahwTDMGo693J/Brd/Zwx8he3SjGpwuNCNTBzK453RRMByYnU0KITnSMMkaOAJNJRJG3K39QFOE36lgcAHTft2fXyxMnPv2pp2cHOLu4NAUE9sS6daV09/YNOnriBOoOHyGeXum6dRfFeUnJgj8BcGe+iu+VSK1qURJFd3l5OY8WzcHocuH86Vnz5s6+ZDKZHAUmtdF62OKHpzaZC+eSPipG9O+Tkp4AU5yjrfm1VmelAE4FQDMpa8JnzBd7H6vTopAWqIOG+XzMYSqlCrJCAaVSCQU78jEXBkrAY+0Q5+eNFAbTkwF+SOrug36Pd4aP1gNOSqX4O6VCCaWK+wLgh2Nebm6YZOiJafEG4vfs5+eLY0cOzRIt1ddW/6COVrPUKiDvual3XVw53BJNysrCpb/8kW7d+AR3b1+nM++cxf6aOpx4+wyKXigR9+Hvr8O7Z99aJDFVsNqDpaOtu+gtSGJ159Y8jaqt3rs2J+fZm/7dusGx4ebdtattzORcmr+pCpPXV2Pk4jco65Xt1LZDR6tGo8HOym1vii952XT3r9cgAhAFAK15/PjrzEc7dzfKG6gnJyUHQBZQqJ3UfDI7JjaHg4PExp0gywKU/2oK9jxntRoCZFl+OKZm5wr7Nd3Z42MNgVApZKuziys2bXh1m8RUynbWf1BqVfkQEHVDzZ4Tvj6+Irrylu65s2/RzevX8N57F3Ggph4NR45S9eFjiB6UIBaFCeZxXwIIFp9Ta3rVoiRar7wgBCAD1iFl69fWjRo1ytrB09MBhrVnaKgtc7YF+Rv308R1dYiZtpJ6peaScdJiGjJvM/VPnyC+6KyszDsAdMxXfbXwfe8/gLQZP37c38VkZanHr7QakmQeKVTcSEQWFzW6+XtTd2Zq54c77JBlmZwYKC7Oajg7MVPbfWYMruYRg7w6tiOdb2dij4sxcX2Fkr8WdfHQEIs2VuZj7pyiBokpLz3yf/ofEgCyhb8vlpbe+/xmSmnpy/XJSUm3PDw8oG3blpKGDsXhhlr6+NoVqq6rR3X9IRw+fhJrNmzixbnobm2v2CSK86WFEz3EQtKqFiHRnYqJkVTcr6/ZsyExMQFO9p98qFRKa1jf/pQ1fynll9dT+rK9MJgt0Oj6QJJVYtLpokcgduYmDJ+7hpRqtdXfzw8Xz79TJDEdqlyiBST5K4BwEF0nZ5qvMZ+v9E32NIqZuCZiwvxxdmM+2Y4tJ+vx5XRuSyHNyhpKIUF+/N6+JYLIYKkfUuL6YPvCTPrswALca1hE7659lgb36UZ2SEQkESYrbQp2bpk/RwAyfWyC+/f9qTmkB/Ua9298+sHgMaMzYIeZnnnmGfr46ke49687+Oftmzh6/DgO1taj9vAR8Ogxxpwp6qCBAweC7t0RxfmZGpbmtaqlSAAiVnnrvTsjExPjwV0Prdaa8pSZnn+lHNlldZRcvB0BKVPg7Knjj6Obzg8rV66AMdwA2a0d+uesREpxOQUPSrLxx4uL5zmKTafmbV++q2wv0hVFMwt+b5+wTcwYKAIODA3T4c6uIuDkMtCBYqBmAXB0KXD6Zdw/sQzvby/CtoUTUZKbiuyMWIx7coA4Ls1LQ92aqfiEQYG3VhJOLQfqS0A1xcCxpXTr9XxEBT2OB+A7cSCZL1IslG9cXyVSrNIczfcEROYLTLOulebgvqqzfn6O1MpE/2bvPaCqSrZ2UVAMSBZJogSRnEVARDGLCRUVc7bbnEgKqEQTKihmzGIEI0pQETG12W7btm3btrWDbc6RsPf83qzae/N85/x3vHvvOefe/seghnPUirX2kvrWzLOuXL5Ab189xbXrV6mg+BiKT5Sycn4Km3bmopmjs1TOUxLn/iLu5W32JW2tUc7/Rk07O0mViMQWlyUW5uasFNeumrhkPWbtLEXH2I2wD/0aOobmcvJ6erghe/06/PbgVyjKP9LqVStVx/tMRvfkXegZu1R+EUNC2gIVbwb+o7nyblZWPSHGiO1FqcnFtXWkEq6opZqssGhoSD9njgV4UlcVpoKK50tSMEiqClJA3KNkIXBuGYOA6dxSAQamDODCcuD0EgkKRUEKVRWkQlmUxsT3Hl8A5cEEFCf0gxaLcNqCe6i4VZUw9R7an7f6f8dzLcChTnTSfvvsca+VK1ecDu/b553wsdSvr0u9e4fhm/Nn6OGfv4HBIaxWOM7gKGSQRMXPkyCy54jla1fOL5LjCY5bkyz192o5S1Xe2iuXzs10ZGVcOu6S1qFz3BZq2ipM7CM4qBW2b9+GJ4/+xJsXT/HbL3fwx707ePn8Cbw93WDY1BmtxiTCwMZTlavB1pvdu7Ye1zi8gKRaGhGrKGuaoXzu5uyNYiLJIMU6Ku4xsoMHPmydCkVxGkjQMRVAlJI0YElj8KSgkgGjkJQqwcT73EtQaEgNsDSAxynPT8LDtV/Dw96SpGhXRxXu0Zzf+dK5shjNBP1fAodGtHr0c49BA/tXi1axMdH004/fo6riPd69eYGS0lIUl5xkYu5Regrb8w6hrdpzPmzoUKmcV0cZ1LS/V9NEiwJwGTFi6GfJEUIHUs/k3bBtE44GuvXxww836fXzJ/TrnR/x12/38OntSzz6/Vds37IRjo6Oavm/FrX2aUhf9bUjsT982BAFAF8xtkh51Vh6NKbUs6eKZ9nb2UmA1FFNViwYFIzyPdEMhjTJNRSSa6QBJxaISU5KFRhIbFOxBIAGRJIkl2Hw4NgC1T1ijKPJUBTK+/By02QKb+0iJzFbxaotTM8e3x+k0Zn+Z/1EwuKncSwCMM/L3XnLTGXUUE6YMJ6ePPqdXjx9iG8ufCMV82MlpXS8tAyH2YK1MHMVDAwNFeK9d+RsK9R8SIqyaiJ3/25NfgkjIyKk2HMgb/dhETyoa2Ku6BS1mgLHzhcTHxlL0/Hp3St68/wR/fLTTSxISyY7G3s50fQN6mP4QHeczgklXA6jQ2mectLbsOPw2vkSGTF7hPPJ/zGSt6r8Vc9WrQLkJOWvuQTVhrEdUb43VgJEyRNciE2K08vwJD8ZbwvnE75ZLnQTDTAkoTiNoOEUZ5cRWKl/fCiZfts3D59LFhOPQXRqMSoYKB+2TcPMPv4k/Sn1pBefeof1BAAfyeHK/ufMq+ogxFrAA+OL35yazUr+jaCggE/CwsZ5HdQ2JATnz56mX+/dxZHCIilaFZ84iZKy08hh7jF05Fj53m3aBOP9qydDNT6Ymlz0v2fTrv7CAz27qBR1pXefCdQlfisZO/rLgginT5fSpIlfs4PQRALDzFwfiVFB9OBYOOFiKOFEK0zubkqtmuvRiA4WUvmcEx/zJwBTOZmkE02KWfqa9NL+fcMqxWYdCRBtZDNAPubMJJxZQg8Op9CUwR3JzckG1tZmsLWxQLCfM+Wlf02stJOySHISFYltBsHSqAjydrUlq8bmZG5hysaExjS4RxCd3xIj9Bb6mDONFo8MUZmR69VTin76tEl/AWjE23X/Z3Ivbqlqb8n/r7fPH4b16B4q/784jorSUlOEaEVVFR/w5PFDFB0/QcdKTko6frKM8ouOU+a6zeTgqPKcs/P1VwBG4tnSJF7T/p5N7SCsBaDu8swl0rpk0tRZ2S5yLfxHzoOOKmaKmODu0giblnTG2/P9gbMdQXleUOS4oHK3N66mOOHhCg9KGmkvv5CtgwLx+e3TMSouopKvH5Ql1Vc/S2fFskW3VZas2kpxaNP4zqC90fh+Rww1NNbX+D3wZW9sYoDfDyaSUNarilIl4XQ6Tq+fDnUWoew1pNnPiBpAyIvG5kldSe08lCLOru2bzmpxs7W1rS90pP+/FGGIUBKgOspg0/o1vzRooM86TV1lRsZSvH39VIpX58+fY3/HCamUF5cI7nEG2/cewIzYeMlh7Vi8vHS+bLEYh6u4GKMm//zv20Qgokb0+f2Xm1Fenh4qBbbDUNRr4idDNrp0sKXizT1Q9U0v4EQQkOcO7Gfa5wnFLk/Cfl8od/vSoNYNKSbMioa0N1cIrrBt09pzGiecxuQLoEnR4f27R40YWq6jsmRBiy1LudO6E/JiqXj5BGrn54ipQzrShnkjaf/SyZg7oRf8vZohcgSD6OQitfl2Mej4fKlvPDw0Fz1CvKhHG0+kTQ3HlpRRSJ7UG6PYDNwxwAVLowcA+2Npy+RQCXYGCAmP+5CBAz7n7cnZDaCx6rcxAP4H/g5NpMHvv99sVnq8YNW0KZMeNrO3q1KDHC39/PDzTz/g7t07KCg6hhMnpXIuRayjxccpa8N29px3lgAdMnhQJQAfTU6KVk37e7eysuo8aYuZ0yc+ll5uvbrKqNFO+DZX6Be9CCWtodzhDOx1w501Htg8zQ5l6S4kQIJ9vvRhtx/dX+BM15KcKcTHBGKMfn3CqtNH1XFYhuvWrPy2UaNGUOWba8vwkVoMwpNxfen9tmly4ivPZwBXV+I3VszzV0yi5yWLCFeyQGeXgIpV5t5rW6Px7HAicDwNdGI+iO8R19xn8aw4azK9Yf8HLgmfSAYR6y6fds7E5smhQpwjEcqirQ60NDMzZ1/IhtMAxFdc+jX+K2+5hgveuHY+sVWrQHkvF4YAcw668M1Z+vj+NR4z9zhWUsJ0UijmLGadZK/5GWzbsw9zFiyFoZGxQpi3N29ce1KMNXlyhH5NWu1/gyaU9YwMlRz8zbmTKy0tG0NPX6fyYX4IYa8XKrc6o2KPN3DYB1si7XhCq2OieIIfSHYgHOBzRwLp10xX9PQ1orzZznC3q69oYNAQp04c3ap5zm93vp/i4+0F3ixfMqo9zerdEmo9BBcS+9P7HTOgKEqRk/6b7BlooKcrdR5Xxyb0riCVqCBZcg/FycWwtGqEFZHhhAsZKGclHCfm062ds6BnoK5qYmeJp/mJBL6nqigNn3dH0ZYp3UiGozAoFw5pg/QR7WXoewgrzJ/ePIvQKOH/lUPwiyokAQvnJz8Vm3Z29nSsuJA+sBHj6eM/6ez589JqdVyYdFVERaygr8jehkEjxpAAVVBQEN6+eDRSZUXcUZM1+N+laRRFAP7Dh8hccZo3pClhszs+bnYDDrbAx32+sDPXhqGND9qOT0Z9Syf4ONenqv3ehP0tUHkoEL+mu2DBcBs42qj0iKmTJ77RlARdvzLzoFYtHbjYmilerh1LS4e3JRazpOPum3n96cPOmVRZmCKcfzRzeEeI+xvo1pN96RrBXRaBCpNFCAlMzRpi2fS+wMVMBkgShPd8xazBJLmf+p5Nc4dJy5cYsyI3mrZM7SaOk7mJPq4m9MXT9MHU1NywSlfPAEcO7Nmsxa0dx6b9Y5ke0f9650ab3N3bD3EVklempqZKqauZNMS4sWOJfUR048Z3OFpUzHpHKR07cZKE5ar09FnaztxjfuZqODq7ynviYqN/B2AidDGOeq6Ju/rv0oSMLVJnJUfZtflEbZ36sLXWVTzZ4EXvVrpIAHw6HIBmVlrUNKgfOsVmo+Ww2RBSycFEByDPg3AsGKXznGjFcGuUzneXCqmHhzvu/Xh9lhh36eKUc9wh0MVa8SRzGHVwtJJfdAGSC3P7MUAiSfgzBFcYP7AdfQmQA8KCdSadFMwRKksWwdzcFMtmhpMAyGfmFAJUiVP6ymt166vuyZjZT4wlHYkVrN/snt6dtNRRvaODnej9siHUopm5QuwvXZxaohEFv/R5aDhr/sG9+ywtLaHhAnt278Sfv9+XVqsHv/5CRceOSc6hsVyJsJITp8qQtWEbpkTHyfusrZvg3OlTmeroZv0a0+5/r6atUdaBioGhneUXXLkpqhlVrnHH200ehNOtET2A9Qe9xmg7cRHaTVtOuja+CPGuCxzyRtUeb8KRIByYbEP9WzdEWw8j+dVcmDr3OwC15icnlIl9b56U7zOG0rV4dkZytK127dq4OK8fPu6KlE49nuxYwNxBlcehEokubIoCTi2SzsAqVtTNLBoKgAAXl6P8SBLA+snO+WPkPRw+L/vDy8YLnUZau8rzYnEoupcEpLCSfcsc5N3SIWjhYKkCyKJUadES8WLcaQsCIMUrNWcNHf/1OHEthYWFKR/+cR9vOM7qrz8foLSsjH0dJYJ7SNGKOQiD4zTlHjyCpWs2oU37jhLsgyIGkCZBi1OYa3LO/85NmBaLiorqidyNvNVJ+iJQTm2pqQOgflbGou95G0HexsrX2d70PMOFUByIm9le0KmtBZduY9A+cjV5hk+BuO7MMnfCfi9Qvj/KEhxwKcUVU8IakwBZt9AuANBt8fx5O2vp1IW1uZHi/vwIOjWzO+ro6EhL2eWUCAkQZXGqjMd6UpBMrf1d5PmJQzoRziwlJR8Dn68oYRHL3ATLIsOlQ7HyqPCgp+F1URp1CnInXXYEju4fQpWnFgtASacicxAcntVbAsTUWB/fzwnHo/ShaGbdsEqrdh2sXZW5V4ubWFrhy4okt29f67lj++Y9X40b85BramnMxIiPm43yj29x6fJFFBYfEyZdDQdBkRCvzpzF2i07kZCWzvqcvkJYujauW3NSE9Z+K69GvPpbNk29pn/MOxBKqPijaWKCHj24FdXCW+UZP5zgTJ9XuOLjTl9CWRv0bt0AdcydmYNkoP2MFaRj5kQR7QwJh3wI+f70cpMPevkZIWe6A7Vx01do19FD/oEdObeulc2zamwlxzwd1wdX4vsS19slYcW6kBRBDBABAAZCEuFEGn0qTcdf+akc9q6yXikLU/h8Gusgi2DSyBhLhA5yIVOGmchzrKh/PpWOp0dTSSE868dSSRxn8FB5biwOxqjiyxqZGtC9+YNxfk5/UvklbHGurFTGZMmK8lDpIQCMmfs91BReaBcSgu1bN7NI9TNxdiDu/nybCouLSegdGqWcdQ8SYDlceAxL127GgKEjSPqFWgeh4v3zYTVh7X/jls3lPkU1QU3Zz/IPz3ru3Z2z4tK50ngATb+wy2sDsIyNnCqtNf3bmVJFtjueLXcBzoTg+BJX8CXUIiISHSLXkmvPr9kSpUXfZ7kQCgLxentL3JnvhDVjm8LJWqWsc6TrSwCTOoa0rhD70b396ffFQ6EnEprYF3J8dl8GSBQxEKQizhObKVlYtEjGZclgxFSAj3/gbaOGRlgypZcUraSIJQEkQSSiegW3EdcTCpPlmBW5sbRrhiw1RPZWDfF5wwSM7eQl9wcO6EcA/DTxaUKs0ohWr5/cjezZI1SCeunSdIKyHC+ePZS5HjIQUSNaabjH8RISCVEbd+zB/OVr4eDoJN8/Nibqd43n/G6Naffv10TW4PEcKffWAlDvzKniLaGcIGWgb6C0t2+GWTGRrxWfnsnAvbWLJpmI/kzp0SwrSyu2MmlVXV7oSq/TXfA5LxAoCUHLZrVg7BiM9tOzEDJlKbT0G2Nyb1PCIT+gsDUuxTtgahczup7pSTbmOgoTUwv8dOtKes6mdUfr1qsPY736VRsndeNzsgAEdk7rRhVSxEoDT24BBFKyqMUkghaZ1JP/YgY+cH6InoEesuKHAHc3o4pFKYhzmuuYuBeiGslxmCtVsJeeHYVysrZ2s8WWmX0k9xCZf3t3bC/S4ibi0jRmXgC2Ny6fi0tLTbzk6+sjgSTirVZmLcfnj29YtLpEKtFKAoNJOgapmPsiVtAz1m6mCdOjIVOVm1jj/JnjK8S4m9LTDWqU879Xk2m1GkcXAN3cPTsKXV1d5VexgZ5eJScRVfE29e3bB8+f/jHly9z0kcMGVUhzbZ/G9GmVO56ucAPOdcCWWBFSUg+BIxKELoJm7QaRkb4WflvvCRwNoIqdLZA/1RYhXoYU4q5S1qdNnXIbQNjIoYM/qaxNdSvZJEtie9Xo9qjYPZMUgoMUJIHkhOdtsa/mHMS6R/KkMAR4N5c56s7NuQZvsCftSB5BOJ0uoncJhamkAofoUyQ3UgiA7I5EyuBgCUZDfT2RqiveGVMmTfgMIODLgEUATrHRM95YW1sLX4+oDI+xY8bgVOkJPH38B365+xOKjh2nE6XV4CCNeMVhJbQz9wAWr9yAwOC28t0GDoxQAGiprp5SE3f1N2qSc2gsJgCM9u7aedJGVVCgsk3XUMo6UkqRS1fD3NJSTGIlW2gYJL9P0ty/b8+WfF1dfbb86Ch+WeaGl+mOUOwPwMfCtmzy1SYL787oOHMl2nydBq3aRlg42pKQ3wJ0tDUOTbJBabwTDsa5kACjXwtfvHz2eNCLR/f6jRs1nAz19cGlg8Q5zOrjj4od06WjsBoggoOweFUpwtaZULoIkwZ3qI6zqq2udjJ7XHeRRUgV+Umo4uuoUAOsFAmsKgbJx21TMEMdzatTuzZxPWCMGTWi8tPbpyM0tbH8/Pw03KP+wrTE6+pMx0ph0gUqRXagcAii9NQpsMf8C+6hUc5LUHLqDLLYMTgreSG4solCZExuyF57SvpY2tmqDCE17W/RpG/jeE41OCzXrV11yapxY8k5uvQfhNXHL6LH7LUIT9qGmLU7YN5YWp0UIhvuxZPfZ6ju+9i7ZzdVlG/6aBsqz3LD89UewDcdsGSSDfsVjNBmXCo6zFxJVn49ycFam97v8gYdaQXktcSc3hY0JMSMegU0lObUlcvTr6nGhXvx4b2bhgzq904mD7V3p3ebJqBKgEOKVSpdhKN7VZmDJxfyfpJ0/N3cGYcN8YORFT0AZWunQcHncDSJGEDS7EsnxLVqziP0jyOJeLVxAnq1cpYA6dShTdX2jasLNHoHty8Lvlldu3JuytKli+4wB5Hv3dDUFKUlx/CBFfOLly6i4JiMtdJ4zDXcAyLnY39+AS1ZvYnC+g+S4lVgQABev3g2Voyt+lvUrPnxt2hJQqyqroWLZhkZ6T8amzSU4Og7dgJWn7yOzjNXwG9kGnyGzkOHGVn4askGamRpKU2z/cL74tOrv6TVZd2a5Ve5g2NTXeUfy93p6SJnQn4gHjEATAy0YN82Qt7fmoGiVccQWyJtgfyW+Hg4GGdjmuHXZe74upuVHLc7h9QDVT201G3vrs052jr14GlnVvVo9Rh8PjxHTmp2CEoFfNOcIZQ2pTf9tDseFaxrSLBcXkH4IRv4aSPw7Sp5rPJ0BsdnxWLmiE50Y1sMULpYcB851ucDCXiwcgzsrVUgzVq+rED9eKmI4/ObzmtXLS+OjYm8Mnni10/U1RDJyqoxpk+fjuPHivDo4QP8IgIRiwU4TmkcgtUgkTkfp8/Q6o3bkbp0FTW1tVdK7hYT9Zc67F+7xrT7d2j/DA7XJYsX/ca6hvyiDZ0WiZUl19GJwRE8dSWCJ2VQ64kZaDlmITpHr0G/uVmkZ6wKpYiNjXoFwPjN8wdDQ9q0kvevn9AMHzLc8GadO6EkAFP7m5GWfhO0m7SYGCRk7tMNLRzrQLHbi3C8Dd5ubEED/QyxYpQdOvgYKbR0dMHBvAe01O3KuZL4Jk2bom7dWlUXkiPo0+5oYblisUrl/Fs/Z7h4rizxY2JYH8G+9vh6QFuO8O2JeeN7IGZUZ3QJcoGFmSGJ/PYGeg1wL3cucZSvFMuI/SPle2JwfE64/DhYMwc9e+rYQs3zP7x4OHrYkIHinDrStxaJ67iEkYIDEImoklNnn3M4yR90slSKVhp/hyBSkSrfnHM+sCgrGxOmx8hnsd8EZ8tKZM678DUBsjSprIoPoLbYrlHY/w83YZ78IpXWMy0t5ZGmDu6o6HisZnB0iWSdYfoaePadglp16kHf3BZe/Wai9eTlaB+1DiHj50nZW3xJL5wtjRRjpSTF3ecO/q4GymcrPfB8mQtwpAVubfKkOjpa5BE2kdpNXY6gsSnQqquPQ/F2QGEg3u9thd/TnLBunC21cjcmMcaYkcM+A/BWL7/WObRLJzk5s8Z1Un7eziKTioMIPwZeHF8MI8MGCA3tTqvWrEWHTl1g7+hCppZN0IjJppkTQtp3QmpKKsv8+hgUFky4vJIUR5OkBauSxbTPnCyVMChYArwrRwig6mO4pkTonPjYV2LT3c2icspX/grTRoZKGeLSQI9GjRyGSxfPSYfgtevXkF9QSCe+MOkWi56pWO0YzN6+i0276xHUtoNKOVd5zgO/KAj3T3kfbm5udUU1xbt3i+rViF9a//m6ukeOVC+ZbJa+aP7tevXqidDuqilJC2h1yTUpVrWdsQZe4VOhU18Ptq16wtRe5oDA2rcjBU1cRqFztqJBI+sqc5a9jxzMXS5Xg/rh6lwPN5Xla2+0A95luNGHbZ7AyQDq30YP9Rp7UvspS6n99OVk7BJCnXzrkwhwpCOt8eN8V5rHukhJoguM9bWqGls3xbWLpekaZ1xiQqwEXxsve8Xz9ePp00EpZlGV4CKXsih+Qm8yNDal58+fEgBUVpbj8+eP+PzpA5WXfyYAtHnTRhIg+26v1EUYYNKpSJ/yZuFu5miyb2KmynSMi/lLU5H+ysUz6eoyPZWlef0J90fjt5MRlBgTTA0bGYjjMNDXp0mTJlBRcRGXDb0quUXBsePcf+EcFMQcZOGKdRSXuoS5mIH0nLNyXqalatUFrZksmJyYHNXbdVRcv52OiM+qie79D1usNKV8zp46mWZvL7P7KiIXLKHs0uvoGr2KuUQm2s1cjbr6xrAP7svbGxAybRVce3wNbe3aMG3mRV7h06RyKkLTn//+Sx+NXyBy+sRnYrNbgCm9XOFOz5e7Akd9cSrDVSY9tYiYyT6RDPgNjpH7ZYscgUJ/fNrtT1fjHahngAl19TWREzU5MeFPABYyxP508SqbJk0k+Paww7By10wZP6WxZH08swLe7s3g1zKQ3r97C9GICEqlEqIVFRbIwhELowaJGlokLVl8fwUDTLFrBhKHtpVj27Iod+7UsXWa94maOVm+T//eboRLYaja6gQqbAFcCsWjssGInhJEhka6EijmZuaYGRVJIrf8wpUr0kFYdOKE5CInZcbgfqRmrqPwQVIkVAQHt8aH14/Hqp/lVXQ0P41NypfY6fgsqFVgVZvgIOWA/n2fpybPuX71clkKgKYa8bhG7PoPWq00a+Ft3rx5F3+KYOvsWpVReJm6MudoPXEZOkatQQg79+obmcLI2hEthiXDb9g8BE/Ogt/weXzcDJzUQ1LBnD3rJQAzzfjny46saKqeyKVznfCagVGxzQM4FoA23vXIwM6fucgyFrWWoY65K/oG6wP5PlAeDsS1Oc1RmuBES0bZkpxArYN4Ar0Yo/G3fD121Ccp6jS3Vv65bgJ93hsj9QfpTT+RhhelGQhu0ZzMGtvQovSlOHq0EFu25aD/wCECHJgzoTdwaaVU7qWzUIhp+2bhwqLhMFan8I4dNaIcQAvxzJtXv5nt5uos36VsZ0/gqB/+WO+OrPE29OcaR+CAJ+FMZ9wr6o2vR3iz+FZXjiHWFUxbuJDOXbiIcxcuiWqJJAITl6zKRvKy1WRr7yA/ADHRM38BYH6+rHjxkEEDK3l9EHh4epJfy5YIah0ML28f2NjYioxKEtXyJ0+e+Prpw1+nqLkJg6TGHPwfWX87W11F5Pvvr85Re4Ar3TsPRPDETAr6aiHHTq1Cp1kb4T8qEbXr1oeJrSdaDE+G7+A5CJqQgebtB0MTe+Th6Y4jh/L2AdDoNN5fjR32WWyO6mJO71gXebbCFSj2Q26SA0ThxIBhcQiZmgn3sAmopaOFb7MEl2kJxfYWWNLPArP7WtLsiMYKFsexYe2K8wCkXH77xuUVPl4eKkNCF19U8Je//EAcgyRVeNZlX/XNCmycNwLt/F3g7WIDb1cbDOzqh0tbZomgRQkOWe6nOAXKg/F4sn0GWrrZyjE93N3A5tu1WuqWmZ5Sxh2CAqwVVaXdgINeWDpBXouDic153wdVe91BxwVH6Yof8nvTsAh36KjWaoe3jw+tWLUKF6+wblJ8AklLVmL8jFnyWU1tbPDDjSuLd2zKXu3s5CS5eGiPHuVZWcurSk+fpps/3aHzl6/S2QsXqaCoQDEgYkCVqgxpO3x//cJSFUgi6tbU6f3PVinR37l94yXTRo1UFhXPYLQaswABY+dTuxkr0SF2I1qNXwxdEwsYWDowSFLgP3YhcxBznth10KChhQSJQ3MHHD2y/zAA6U8pLti3q6GJCXTqaCkupjjj5VIXKHd6oOKAL9xsa8PcqwtCJi9D28np0Da2w5huJoTClvic64/HS1ywN9IBo0OtiLkb9ezRDQA6qn9vg3WrMs5wLS753FmD2wFH50JxeI6c+MxJuE9SmXkvrQLOcH92GVghlyZdxRGV/4SVcyB/Ht7tj0fXYDc5lrGREbLXrSoFUF+j90ydOPKB2Iwe1UyJEwHAbk/8mu2OVez9f53jKbMnDyY5Yf00ez7nDhJZk9+E0vWD4ejdw6W6enz7Dh0wN20RlmXnICC4nUo5HzSwAkDrhLiYG1ZWliKxSqmu/yVp6oxITsU9hz37D+EIg+uX+/exafNGwXkqBUj+fHAnUlXQoaYU6X9kgf6srGorlsXWzRuumJmbS5CYOXjDf2QKWo5IRtupK9hitZ6tWath2NgBDcxs0LCZN8Rtbj3HoX30ejRq5inv41gtsTxYGQAdpuARwwaq1r7obknvV7jhxSpXgGX35ZOshTedgr9KRZtJS+HSfRwM9LTwINsNKAjA49XulD2qCR2Z5wobi3oKXT0jnDyev12A+Y+fr4XfuHwqn9fzE2PLSifTB4ZQpXAClsxHVX6iDFqUkbtMUIefVMnicClMyeIa4OQCvDw0l02/rqThhJMmTcTTRw82PXpwswcAWxlyviCpQHCxxub1FD9kuAPbPVGV6wUq9BVgkRzEtZke9PV08HwPH9vrCeUBPn7cH0JfObMzDMFBttWV4339A1g51+fKkrrYu3urXEwIeOfC8Vzz9u3evnXd6hV5sbHRD4yMDDmwsy5t27UHhcdLkcc5Izl79oO5CrJWrhAgQdSM6Q/V5Yh0bt26VcNF/hMh7V+k0DZkkHxjaakKM29k7w7fQfEsUs2lNlMyETJzDdpFroe5SyBknnVwb8ld2kzNog4xG2Hp5i/vs7CwwKoVSy8DMN6xbcMR3Qb6MDSorbix0JmeL3WRE+jRTi+YGmqhactuCJ2VjRYDZsgv7fVMJxITDnk+uJnkiIjWJhjZSTokMaB/+MeUxPgXrQL9weVIiU3SMgVXWIHkF7qVG27viidRj1cWZygQoEiSQJEkQ0uSBTAI55fi0saZ5OXcVD1xa4mxZKlRk4YNqQ0rzrxs3McFqUkHnzy8kzdquPR2UxcPY/q41pM+ZLnh5Ro3qsjxkKH7e2fZY1ecA7DfB8pcL1o1xQ7Fyc2BXHcQi41VF3rh0Lou8PGyktHNMp6tTy8A6KLFTVP5/YsqjB7h4eEkNleszaZjpadx8EgRDhUUY+e+g/jh9m1ycXFWtmQ9BUDn6nXls6bVu3atZknof2sTTqkHZdXilnHe3p1lTZrIiVPFda8kSHwGJbBynsEAWSNNvz4RUWg3fRW1nZqFNlOWExO6ztsBKxdfEvcJTrRsyYJSAGO6dGovJ1dCBBdUWO5GL1a7EYp8acE4ocTrQNfah3sD9Otkiqp93lSV4wHkeXGYiiedX+xJo7tYahxzmhpYChMTE4Wm0rufSxOybGggzjEQ9Wj6sM70054EUp5ZRmypkiEnOJ0u80EUZUvwXc5sGj8gRKTokgxptzRGJ197aMrycNJSFYNVodl3cmpOE8Z/Td26cRquNoPE25iORDWnV5kc8pLFtN5NFKMg5SEf+btvrnZVhcZ3bEQo8mNLmwco3ws4EYiqi31pWXxraXwQFU8unitJ0eSW8ASvO4qTsKQRpbR4jbmFOSytrBWHCo9RfuFxOlxwDIcLi4k5CZ27dJVGjBqlMDc3w2/3bs9H5bu2AATVHj/er05N9ff/gLj1xcL9hof27z5t38xegsTYujkDYhZ8BsaxN511hukrIYrFtZ2ygs2+WaxDZAoRjALGJEPfrDHMzPTkfUJE2JSd+WNxQe5TadWx0qVf0t3wdIkz0R5PVOZ5M0hs0NVXF2um27Lu4SNEFsJhX3y/0p2GtTeBbh1Zzxf19Y1lOi1bcTiMPAMb1q+uLhJXlBJBV5PC4WlvUV24Tpf1kyA/F5oQ0YFSJ/dF6pRwTB/aEYHezVFHpTxLjtXJxw4/p/TDpbQBpKW2yK1bk0VbNmXL8qD8bAXrWUpNem4t/g0ajhPqa0wFrCe9yvTAqww3vFrnBvFe5bs9+Dc1x4ONHsB+T9xjfWXR+KZ4vNEVyPWG4lhbtHA2kmMuXpDyndq/oVOUVSTF3Y9vnk7t0qWzSuSbNp0uXPsO+QIkRcdE3SwcOFKIo8dKsDRjOcQYLVr4EdfaItZJZDFwde2u2mU1esm/X9xSZwlqAzA4VrCvRHjI5WS3agav/jHkPWAWm4CXUlsGRpupK6iNGhyBo+fydfXRr3NjenVuAA3sIy0ySl5chxYvTKEO7dqQDECcYMe6iCu93+AG7BLiiSgD5AcSYtVeL9xe7YGxPa1Qrx5PRB0DNPUPhf/gKLQcEk/adXRh2rAhLn9zmvL25kBWCzE1pPsbJlJl1gj8tWAAze/vTw7WMo7sf0Rycvs6WmLzmLZ4lT4QbxcMwM8ZI2Bsog/x6gdyd9LF82Xs9a9FBlbNETx+Edx7jGbR0l84TIm5irrquzaPpY3ufiYoimnOQHHDW9az3jMgcJCBsEelwM8dbi2fuyfBASj2x8UFLpKDWFhY4sTxI5u/rCgJsKo3dZK0/kmOqa2DHmF9UVAilkM4iZ15B7CRTdYHjhbhNJcOSkxKFL+HuCC2knNJFMbGxti6OfusAF1Eq1a6QI2f5N9u/r1xvDpZSpdrVR1ydXODTBgyb0qe4ZEMlFi0nrAEQi/pEJ2NwJFzZL7H170sCAVBRDtcgYuhiJ8RIEHCBaCpY/u2JIb0bK6Hx1keeJnpCmLRo3yTq1R0n2zxxswB1qSnXxd8nbgPrYZHoV9GAYK+WozAsYtgYGknj58uLabHf9wlKysruX9qTj9g13R6s2kCvVs4APeT+mL72HYY3d4NIZ628HdqDH9HK3RmbhHTyxfF07vicWo4vV04gF6u+wrKnClyTRBV/SpbfHjzmPJyd0lAW3u1ZSMCfwTYYdpr4QG49xwtjsvMRh0GmsbipAFKQWRzPF3K+kmGK96sdQNyPenHLGcsZXHy+TYvmSQ2SZV/j2FDIgAgWGNVBNB04cIUaTGzMNNTblsVjuBWTeW1YeEDsHbzDvgHtVGy70nRoXNX7D2Uj+UrV4EjICh3Xx5dvnaFOJq4UohuVeWv+4pBa0St/5BOUqYqHq0DoE5JScE+N3d36ScxMGsCjz7T0WJQAnvW15LfkFj2kehR82b6mBDOOoaoVrLPhye+I3ClO7KXdRT5FILE+oCq6uwT7ejDCnd83OgOUYp0/zxH2DfVE+dk3oarmyu0eduhTS+Ep++ngFEpCBy3GE18pC6DtWtWEgDiyiFinxgE9GbHVELRXHzIjaKXK0fhDU/+9wsj6GlKP/oruS/+SuQEr5RwfGAAvV0UQa9WjaaPedGEg3H0iQES6t9c5fCcFS3Hnjc3Qe67dhmOoPFL2TeUjp5pe8ihTRikwSAiAk1UjlDxXsI6pRHbqIuPEfZNssWjxS54m+lG5ZvciPZ7AXu86N56bxjo61TxmoNsEs87+kUIvX7u7i3njYxZrKxXu+pUbn/gW36HQ+2pV0hj6f3XMzBQcqVJUlsaIXJ1eOUrdoam05XvvsWGbTupkbm5wtGxOW7dvD5BcqaatUT+vQ2AtrCCCKWx5OAq015+fg0kJykpPOjl5SU5iQCJc9cxsPQIkV/77iHmVHW2Ay2PdISnqyG+W+VOOOKDTxuaA6fbomBrNxgY6UFbvT6gq70ePV/nRR83+2JSH+vqdQyFwrltSzbdv3cbYnkFoybN0XdxLos46ZKDuHQZTtIfER0FQIl7d3+AtaqwA4a290RF4VzCsXlQHI7D5/2xeM05Iy9XjcLL5SPwYvlwvFozBu9ypqKCzyuPzgEdjgeOJ2N6eGs197DjUPX7AD6hV88e8pjf4Fh+9kKETF+BsAW5aOToLcxMuHfvDj387Q46qUoesZdbB5amDeDtaFK9DmIbV0PsnshjprupfEAbvREdLjmCMqJ/32oLFgDtspIjuQ5qna8oZwBwsRdeLHWAYr0XEgaqHJgtfLxw7uzJ/aXH8vd4q/4WNGT4cFy4eo125B3E0JGSu9GggREEILCGg/x7mvxrCv3jLpf2yYiM0P1HwGi2TxQf3uTuLsUtXg6tDurqaGNCqAWeb/cj8XVEoR8KF7lQs2b6dHiOA1Dkh/INjsDJNri0rxesmxhr/A2UOtKOAxfNq1ebFcsDPLj3I4DPpPj8Ej48AeTxeZtZvFkFP/bH+AyYKY917NgRys8vCfhABw/kVS8F3YnNvL/mxgOnF4AK54KOxEPJJMAg6UgCKJ+Jt3EyDZ+Pp2Fi/zbVnOtI/kEJjk9vn4DXIyet2nURNG4+AkanoWP0OvRM3gatug0gPN4fWQxTVr5iei/XQWF9QdYOjuhqi5wkL3g7GFbrPH4OerRsYBOK6dGYlXytCrmc2749BQC0VTV8z6T7+7eQ4FiX3pVwcxDeZDniw0ov7J3pTOK4yPcvPX5ULiKKqhf927ZpLX0px0tLWdQ6ihmxcfJ+O3s7kbC1SR1v16AmVutfb9oi5+CCrAoo5WBBze/d/nbUmdLi+MN7t6SWFB+ce+v7q0MAWF06V7JBveITOTQxwl9Z3vRXojOesMyt2O4B5Pvi5iZv5iQGWDS6CVDUAhWbnYCClvilqAd5uZmJe6Ey0dYSabRITZkH0Ccoyl/i/Yvf5CT96quxcuKGTEhGt7k5aDF0LgJGJslJy1UL6dlf96ny/SPia9lysx1cUEGO27ChEWJGdcHNbZGoOpYKnF0ElM0HTqYAZxby9gK8Yu/57tRR5O0mF/eRv2HTpmwBTv73HHd+/Bb1WCw0tHZkXWuZdJiGzstB+8kLVdxqyGACPuLjqz9R/vYvAhQ4sG83jI1UoBjSxRqB7iakw+N28TWFAI/GEWlpYY6l6Wl/AnDV4vbi8W/TunaRXKgqITIY+GEwf1Rc8CbTHd8t8ERjs3oy1Gbt6sy7msryebt35HCHSZMnVpV9c5Fmz0tBfV1dBa+Gxf6nzG8BGPP5OjVrifw7rFbXxtfRlPYBELJz2/oTw4cOrPD18YSlhQUampiCF+1kM6IPT4z+n04d27/n51sXrtrb2UiQBDob4t5CN3owx4keLWGQ5HhKX8D7fd4IDW5Igzs0QqWw6OS4ipwQOrVdKuvC8iJBsn3rRgAKlL97zJPtMT69fgigHOvXrRbjw6PbUPSan0sthyfyl3w+jBo3l8e/OVsKKN/yJP1DTuybNy6jTRspKlUD0N/XGWP7t8P8Sb2wZHofxAzvTH06teD3Mam+zsamKR3N3y/H+MATXgDu4IFcARyp87SZkgX/USnUI2UP/CImyXuWZy4loAIf+bdWvHtMn16L+ypx7sxJEk5GzdhdvRriU7Y/7ZgmuQAFtw7E1QunNgOw0+IGKCK+GjuySpwbM8SbBDgqtnrgxTJXPMr0Qkdf1VjTp0z4JJV5dbt24VSaWJmrWXPHz+MmTFJy9qcYAwmzYp8AcKpeFLWm/WtN7XGtDaDO9cunlw4cEE7qWrXEpNCurV1VR69eJeeIVIp9JojF7BPnzPz0082zXALIhsSxYDcj+nUxgyTBif5a7ELKnV7SMkUFLfB1Hwt4OurRH5s9oTgaQJ38TeVkMTLUx9H8A3KifXrDE+39E1R+eILyN4+IJz5dZFOu1EscvdBnUR4F8iRtNXYxNfEOgbh/w/o1AD7Q5zd/Ed/Pos5rVHx+TTu2b0K7diHEq8dqJqrsNaQpycNeaKQmzSEOK5Gg+MxjMDhJgDMhIV7+RrfQkcxBllKrcQtI6B82fiojwdnTJfI3fuJnVzKwxe/+KEFSzjrCKWpkakLyCx/aGNjsT193kkUuwPWG7wKQExeKN4PHjh4uzLnUvUtzZfm3gyH+314ud2ELnxfF9FFFQof1CMW7V48myUl/aLmxZq3D5UsX3zRTxc5JhykvCPoaQFtNvbKaXJF/Ody9TEcNjtoH83L2eXmqCkjzl13Ro5srbVvRla6x3nDncC98s70LZc5tDV9vS2JnnQTKyOER9MN3Z0gd0o7W7sa4t8gNAiQPUp1laLtyhydwzI/Nt1awtqiP3iHV4hXlH8oDUCW+wjzBnqKSAcIkOQl9eoHnPHGFAl67gSF6JW9FW47Xajk8Bc6dhspJPmniBALKJcfh+3iCP2Jn8iMAH6GsfIM7P1zFvj05WLwwleJiozB54lciAQrrVi9n7/VJfHr3BEA5KVikYpCpx3gIKN+je/fu4hnse5mNVuMWMRfJQM+UHJEYJrgpnrJ4p+T7mOPJ+yS4mYTIBVQK4KusTvV1sHhUcxjUF7qBA767fF6m7z745WY8K+lS5OrYuim9Pd2TwNa/N6vcWTH3RM5kB/m3cHF2wo1r57ZIsSp7tpGoHq9eYUpbgKTk2NH1M2dM/XkJ1woG4K9Zw7Am1OTfYKnSpHSeKSvKcnN1kSZcMwtDyl0XRrjSD3SqNVDcAijwBhX7iMA7qjjRgebP8ELd+nWhWrdvAv1694rS2spS7ge5GalAMscRv8xzwvv1HigXptzDfhjd3aL6S569bi0BlfikBkeVBIiGntDn138B+EhdQ7uSVL6j2N8yczWblOfBu3+kCpCtW5OCgcQijiCqVPVyzAqe8FT5SowhuQPwWYKJe9UxxVtxPfGE1kxy7h9B8fEZXj//A7Y2NqyM6yFwTCrrH6noFLMeXWJXQ/6WTp0ApeRc/DwBjsekATe/i5qTVEgxTLWeSV3Zf/3V2GcALC6fP7kwVLW+o4KJRvWxB4760/u1Lni62B0XE93RyFhHIconbdu8/jyA+pGtmuh+WWFReMjzklTh7QDqMekI0IiSTbdqwt7/5aYtuQc34EMv9eKSiibWRviucCBQ1pGqclw4ecgJySOtMSHMAiumOtDvW72lbgEGzpp492rrU1HBHrp357xw2pF07rkZ0i8LXME6CX6Y5UjPWfS6tcgFto31oF4DhIAKnmDyy68ChxogVUxikn9Wf93nzp2j+pIPnCxTe9mLL5V1nQbGEIlDf/1+FyS/5I9Q8VYCREOCK0iwfGIQMBDExNVscy+VawbSIxLgksASoGSr1LdXvxHvIaOWW49PZ641j7ombKbAEbEQx+PjZqk4F3MsAS7V/QyOd09Iw0342RIko0ePklwiwN8fwIdlJccOrQ4ICJDcgVe4VXbv0V0+a0ofK3xe44UHizwR7G4sxTEW/wSgXMSH7Mbx6hAgbSZpcRR56aK4gx8r42IpCuHvyKtZv/Bfb9lfVCPPXrPijMoTrK0o2NYLKA3BO3bwje3TGHwFvlwU08CwDnLinQisfON4SxrVVyVa+Xh7EPCSblwrJdOGxupynUa4m+aKXxOc8McCN3RvoQr98G/pRx/ePVfpGirZXcNBJPG+AI20IoE+4JBKWaZmQaHsDznEOSrzRYAkh9Z7qDzoJ4uAqtf48PJPMSmZHpHsmZgLaY6pthkskl5J0Ejw8HFiAusSbD37XXIXjmaWYzdr1Z06Rq6htuwg7LMkH07t+sjj+/ftISjf4flfv0puJwHJ4PgCIBKwyk/P8PTx72jc2BqOzR0UXGfsOWcFSsAEtw2hwtIzdPTkaXJRVa1ExsjmiB9gJ993+NBBANBXtVjRxoYiY3DUqHb1I9y06gpARLIpXviphFleiFM1+sa/sV1TZxECCBg4oK9SbA4KdyNcCAN2u2Fcb5XjzayZLzzDJsM7fCacxSKd+lIhpAPz3WRq7O2t3uzZrauuPDKEPr65S5e+KSBjQwN5LNDJAL/zF3HpoKbV3ubz504R6L34WpNanAL31fSZJxZPPtqft5vu3LpO9+/e5HioOsTrscO+TTi09G1Qq6EzJ2hZQyq9SxYRUIVK5gbEExKfnpG6Bz7y9sen3D+Vx3hbkvLjExCT3GZQinsEKT48BlCBcWPl8mfQb+yKWiaO0GrQGI7tB8LQylbqTn/8epvu3r6BE8UFxKKaBKRGB6nQ0DuNPvIRhw/tq9a7uFd0Dg3FiXMXaUNOLtKWr6fZaRloZGEllomQ4GnZwhf3f/purqz/+88+qVqC/t8q+1q1d+xIMhTcBDVVTv49Ebt56vXHf7p5OdrV2Umy+7xVnYBjgTi/TOoisHD0h9+wVJb34+EVHgufiLkMlCho1TGCj2sDlOf5kvB3hHUwq9YrhG/k1o0y+vnHM2RhrjruYWeAJo0ayPPRMVEAKumjSqlWk0a8kiS/5EA5du3YAi7ORsBncnd3l2MZG9XF8D5NaRorvY72huIYK9Oh9OdvP+Nn5ji//HQDv9wW9B1xT7/89J3Yxt0fmW6rz//4HTHJ49zLc5r77nH/K3vm3dxcVb/d2YjixzXDhAhrmBiqPP2+vr4kQLQzZzOKjh4A8J40Cv6XxABRi3kPpd4zdOgQyPUT3T1QyFxj295DWLhiPc2Ys4Cmz0vHuNg0GBipuG/crOiPAJqpAVGHKbjg8L70VVnLC+Jnz7oUExN1ZeWKjPxzZSdiADhLSSBpfINzu9aalNXkpv9rTTgEl0YPl/Lsnh3b1hkbmaCOrk7V7V3tCIU+SJ9sJ3ULt9Dx8OwbA8/ekfAIi4RrtynwDI+DtXdXOVEur/ImFPnQ/LFNSGX6rasu2FYfh/dvoT/vXydNCIi6eAEXU/uNWOyQusKXnKNKkgSKEIfkhNqzcyvYOiMsReTg4MQe49q4ltsZuBpCuN4WLwoDydtZTwY/GhoaooFuA+iqiJg0+18c15X9l9dIaqCHBg3kdcRU7Wzs3t6SKi90JuWlIOBKazq/zo+kB79DBxIgnzRhPO3PzQHwQZql1RxEw0VIzUWIRS2h1+DHm9eoAT9LFKtLmr8YqzblICZlKabGz6eZyZnwbd1J6oEcZ4WN61aeUYHjfceMJQvPhbKhwkIde6UhsTS1nb096zgjKr+9fH45gHqiZpY079Z4zv81gIivjdjevmXdFj09Axga11U83RsMFPoi8WsbGZXrGvo13HpM436yBIdL6BS4946GTYBKDi9cIKqT+GLdVFu5P3yAB/p2d67mJuvXLAObIMW+ICxcOF/lWGP5/wuLzz+RmFhU8ZqdhxvQs2d3nC07puI+YxyA6yFYPMwCHTz1QAU+2L/IVaUbGRvBrIkNGlk35d4W5k3tYNbUFo34GPeC5DFzec5Gcw2Treq+xk3Q0KoJGvFxXX0VQM5m++LdIV8EeRpg3aQmwNlA9G5rDJ16xvTH/dsICQmRXITDXSSn+BLsX3KQSu5Vjs8KREbNVImewW0xf0U2psSlIip1OTqGDZailVyJKn7WHQAuubu3rRHLTdRRFfET+ShVRo1tq6xd3BU2Ts7K2nVltXlBCpGOsD9310kAMri0rKzGQfgvLaWWpAbI7h1b1hobm6BWXe2q79Z4E476IDfNVaWgBvaGR+9ocur8FZy7TIBz1wnw6p8A0+YBzC206N7OQJERiKQR1iSunz/VlXA2lHp2UnnXRQ4If9HkOVEA+/HDe1LOL39XbRIlFUlgkCAxqRSfnhP7Pyh73Uopzqxeu0aCbHWMI+F0IDq1NJYc7vkeHzqR6SHHj5gRh7VnfqAlhReQcfwKlpdco0zueZtWlFyF3C6+LPvMY7zNtKz4Ei0rvkwZxZd4/zLSC85j1flb6PbVDPn+d7f70O0N0hBAX/WwkAD5KtwcWrUMKS93J3O15rR1y0b+rewPYdNwuRokmvdioFdbt6ReVf6SDQ83iDMVqU7dujQpJpEEOPqOmIjarGPJj0DUzD8BTFmQmnzRTlVRX8HXKtw69aUe87Kpb/peGrz8AFIOn6WU3ELqMGgkR/LWFzpkhahpdrzwUK4Wt2iWEGoqnPzvN21N+PPdH7+d4eHmInWQXQkuwH5vvD4YAKdmrDPUNoBr55Hw7BPFYlYU6yKz2IozUBWH1NsWKGoF7PZAWGuVdWpPig+Q44oPea0RHqqKb6qrztqLjo6UYpP0T1RPHAkOJg0neSbPVX18jqtXzmHTxnUwt7CkuPQsaGnXR7sWJlAeaImPuT54ss1D1vkd0tlS5Q8ZM4d6Jm2nbnM3oUfiFulU7ClpG/VI4j5pC6qJz/dI3Izu80TPxMfENd3nbkbY/N0IGB4tx0yf1ExWgby72hXle7zwcV8LuNjVh1GjJpidnAZ9fX1s3bqJbly/CPr/cpEvdBGNKKnxsn/EmDGjVL6U3gMxfGqCFPGk3jE7Gu9f/na1d68eLzimSv5NDBvbUbvJqei/7JD8bWGpOeiVkiP7qJ0nsfbyLxiTskQkbkkw9ezRHUB5L5UTOK+Gi/zvNs1a3gBaDh3UTylDHYLMCHt9gTxvnFnnCxPT+mAssee4GUybMdcwVcU/eXqa0cP8NoSd7vhxiTPqc9afSHD6dUcgyte44GW6E15vDyS3ZkYqS5CeHn6+8yMBFcwdnlb7Jlg2l5NJAxAGjJxof3L4+IljRyg7ey1kFcPIxbDxltG2DMZGOL+An7vCA9PCVbpPQzsvUTACoQkbwAARxJN/8z9T4hamL/b/i+u6MQVPzoSeuR0HKmphyfjmdH+dD11e6kndWkkLHlxC+sGzUwS/dx1s274Zx4ry2Xr36ItIgKcaK1Z1XJlU4t9JCxldvHhOciUzFuksrCW3xYwZM1ByolBpayPD4EWJI6WFW2sEcHh/lznb0CVhE/VI3Mrg2C7B0TttB7/LVpq8IV+CpG3fgRIgRsbG2Ll9y35VjN3kmmWj/5WC1X5+WjIUYe/OrScMDfTlf/DqqfbALm+Z9vrT7gAMD2sK80Z1oddAC26Oepg3yQXPj7QBdrgxeWFoiClkVlwfO+BYEP2Z5ojfkpzpBU9gX0cjdX6FDViUo7OlxXj0222g6p3kJspyVXhHOU8kje7BXnGRKSgmCy1fnknSx9JnIgcpJsOkqeR01XnkEnxmNvAeGI+grxcjdM4mJgGQzUyaCS85haB/AMiW6r6bBjxMXRlkgV8tgueAWOgaW2gW3qn2A5nYusF/9ELY+HeXeS2bt2wUJlw2R38LVLxS+3WeVgODQ1jku1LlW7x8cp+uXzpNXFgPTaxV4BbUuUtnUVWR1NyWw3ZMydhIDy49p8Kzv0htTkd35hrdEpn7JW+v5iC95++QXDLlyEVEr94mdRgmsIXrNoDarZpo6daIWf9C+6I4Q9BXY0dV8ibp6tWlvdGOwFYvUuzwEBUOWVENxrMDbVB+NBjI9wNtcQVyvDAnQmWhMjKuj9v725FyuyfdjG6Oh4ku2DneXnIfTSkeDRmbmKAne+3XZGXgj/sy7wOc98FOu4dygt3/5Rb27tmBslPHadbsWSRLi3YbB5+Bc+AVEY/m7YfAzDmAOZoP7AJ7SnC0GJaEliNS0CVuA0/2rUwSIJpJz8TiU5KKemhIHGPqIc/LYzLOqkP0WvaaJ8FveAp8BsXDLqAHP8sXjRx84dC2Pz8vAX4jUhkg3VSOvcxlVFx8lI4c3kdcV1c6OiUwyl/Kd3v0+x2szlom35lzzxnY1SHv0pollHKOY1OH/Wujfy8XvLkymvp1toK+Q3v4DplHXAMAoeK95Htso57JORouIo+NWZOPtH0nmOM3Ih5XmJOfqItt167JJPwX1yHUlB19/eiXmG6qfIRKNtcqY/s3wa9L3FGV7QFs8QBt9QSYKllpvT7fGYPbmpImY27zfF9Za/fePCfcjHTE78lu6OwhuQebJhuiZ4cWaO3ShBqb6pNOnWrAoKGJMU2bMpF+Z6cb8BlvXvyBwqMHsS9vN85yNOzgIYNVIk2X0QyOOLiFzeAv6mw5Sb0HzYXvsBQSk9h/RKL0rneYuYrDQTYKLiKBIUEiaJ4GBNskSHhbLXKptrvxeSZ5X7tpmWg1NpXEmL5DEwUY+DlJvJ0kn+nRNwo+QxLJrpUq5XbWrFicPHlMgJouXzzLJukXMjflAWdD8rvB1LQ67B21+d3tLIzR3rc5Qtu1gLGRgSZUhz3tJshZ3hXKy+GEoy1oQ6wDaTWwlOVd+b25nBKDLHUn8QeAeqi4CKn0ke3on74Xc3YVklHDRkrpsB0z8rG6iFztmlyQf4Muoske/OHGhcWhXTtpWHVVE3NdxagOFrRoiA2tHGWHOeFWHC5iDH1d1SQXkz17vh9wvj39nuZIN6Mc6X6cC45MdGSPufQYIyNhNOHaSqrMm4k/F/SnU9O7YNHAVmjhYAlt9de0USNTbFy/GjeuX+AQjt1Me1FSUgx/f385hlv38fAaEMcm5kgJEtew6eTGZGLrjroGwqpkygaFRiqqxQYDHe7rmnNvxk5NSXKfSW7L41+e0xyrbcr3m0BL2wTatRtCt6EVRLKUO+fee/aLZYqBR3gMvBigjh1lRXb0CuuFM5z/sTd3p/T8P/vrgShZKquuqCuSINDZGouHtMX52WF4wim/5bujCJezKO7rMJIc2KgB3drfnXAiBJ/WC+7timf7AtHYqh6sA/rBZ/A8/jDEUtc5myQ4GMwM9u3M8QRAtlJ4eh71j18GbbWItWBB2g0tbq04uLEoq2b56H+5PWCQZE2bJv8jn/11Z1z0jCkvHZs30+RQaHqluhKgqC6OVi1McW5DAAm94480Z/wY44wfoh3pz3luNLG9hYp7WJrhYcF8wv4YwoFZVJ4zFc8SeuB9ch96lhZOu79qRwGOVprxZf73seICKiw8TNu3byFdzjmpXU+PTc0zyTM8RgCEgTGTPHiyOncZC1ltxLIB4iZ7UNwUP5o9tTXFTQui2dNa0yzRT2/N1IZmzwiRPRNUfTAf43OabaY4vlZuTwumBD43dZwfcSoxA0aHXHtNEuIdSZCExwpuRm69psjn29rZ4XD+IRQcPYSiwiPUpXMn4uNSlApxb0r7J3WmF4si8D4lHO8zhlPl3mgoDicABYn0/Y7ZVE9VV5gOs952d5kjPm/zpMot7kBRS0oV4e51TMknYjbc+kSSz+AECp27mXowMNTiFnqwDhI2f68mP6ZKrLx18sTRrJrlo//NTaTafmHZsvru6tk5SxclXh85bGB5107t0bKlLyvq0t6u7BJkAWVBCKo2eePXRGfcinLCT7MYJFGO+CnOFZ5NVY628cO6AWcXo2pvJJT7ZwFH4vFuy0Tci+xCv8WE4uW8MDxO7I3U3r4w0NOV93h5e7KCXoyJEyfJfeMmzvCOSGBwzOQveVS1mGXfuq883yHICrjQDlQWAjrbCTjH9E0XPtYV1XSpO/eh4jgTnz/fWR7nfcJ5cUxQZ9nTOXGuM16f64rGlqrUWcdOIyUH8wiPlpzEvW+05CL6Zk3l+WWZyxggh+HQrBlJjsgK9spBQXiWHE4v5oTRrzO7MucYBWV+PCBy4Q/GQ3EgDihdgO7tvOQYkRFNcDDRGefTnYA9nlBuc8OH/FbwdtEjA7tA1omS4dprGr97DLWbvpwBohIXwxbmwXvAdOjUVnHssWNHlwPwrdYxa9q/18PO64XUT0rSqvVFDJA9Kp+FVHx+NjZhdtQLac3hcpyRPa3xZ6oH3ZzphFvRzD2inHFvlgsOf+3ATi+VCFa0ZhrheCIU+2OBA7Oh3BcL5aHZeL92HF7E9xAAoTdJfQiZg+lqQi9ytzWT9zk5OcPCqrEq3dW/p1TOBTDcGCSuPafyZI2HpZsqrbZ9gBkqcr1Rvt0Fil2CnKHY7YJKpqpdzlTFx5S8rZCkvmanM5MTlOJapqqdTsTXCkIlH1fsdqbXe93gYK2n4hKtwiQo3cMESKOJfwfrI3Ng5dVOBSBnF1HcQW63cWmCn5P7EjIG0SvuX6WGQ7F9CnAkAVX7ZkF5MA44FI/K/bOBkhSsiukrzbrezQ1wNtUFY7qbAwe8UCGqL+7yxI11XjBoUAtWPt2lMcKl+xQ4h06CJ4M1aPwSBkck1dXVJ6E7tg1pi/t3b83T4rYjK8mwZvno/0x+uqzPK74+7dq10/mHQspt42ZFvlavNa4Y2dacQeKJHxkc3013xsM57pQS1gRyYls1JFEUAfnxIDEpDs4G8TZKU1F1PAXFsWFI6u6FYQEOaOdkhd7eNujt35y5lK7G0iPNrB7yix0ldA7xBSUmuPPk0DOzgZTfDerD09kALT2MEOhpjEAv0RvxviFauhshwN0QrTxVx/w9BBnyMUEGaMXbgR4G8Hdj4n0+R/5u4j5D+DgbQle3niqi2bGlBIhrjylw6zVd6kCsi/DvmYo69fWhrRap9Dmea2iQMwb42aONsxV6ejXFtF5+KMwYR5+LkwllC1TVVBggCvF/UjgXV9dNlPdyATr6dokr+rcypvmjbWSdsPLN7kCuN+2Pay7TDiw8OoLFLX7+NAiR06H9CGjAERAYgMsXTudocRN1fXNquMd/PttQhKQIsUuUIf3SJJwwO/qZjsp8q+jv3xC/zHWnWzOdOTnKDX19VcppW3cbQvE80KE4KBkcQrT4bWck5o3rimb2lhpnmOjxDyRNn7VraZOhuQ01bzeEXLtPEMqxnKRsSSKnLmOlgs/X/eO9JOmf9zXH/leulznr/Bvl+ide/Gz5/IgEBu0scmNwOHUeSYZmjUU1FI3B4Z9I846Nm5hR+pQwensgAcifU81J3uZGk72Vsbxm0yQ7OhHXjLTZ+HE5zYWU6zzozlwnepzmRhvH21P9ulqo19AWrt3Hk32bAahTr74sBRQc3Aa3vru0DkCtdu20dHjxzxoH4f/BJm25IrXz2rXqurH+DJIndevoSJC0dzHGnXh33EvwgJOVKqx9XGcPQv5sUjBAcDgeLw8mYMaYHkia2Bclq2bi6s5kup63mAo3JFL2wkjETRmGPj07wr6ZrfjDfznJhKKMBiZWMLX3gl1QH5jaucvjZo1M6dCGVLp+OIsu719OVw6voiv5q+lq/mpcFduHV9LF/Zl0o3A1bc1QBQmamprg6Ma5uHYogy7tX0ZXDmbSFb736qGVdOXQCrp6IIPHWkI3j2bR6tRppM2yPZf4hJ1/KGxahsrFS3VFHkot6dSDRiHXMzCCp4cLhkaEITFyNHYsi8XZHWn07d40urEnBYczp9GUoaFYO28koXAeiHUQWbDuQCyF+dio9If2Zvi82gutnfXR2LQursY747c5Lrg6jZ2vc91xPNqdXBrXg1gWu64KHIru3brh9s1v0zR5I2U14Pi/10SesyhFqllkck5c1F/11CAJcjRE/mQXWBipxJJ5YS2AI7MhAXIwTsrclYVyoX/CiTSmBUDpIt7PAC6vJdzaAdzai883cvFjySbkrEnFjMmj0C6kNXjFJTW3kSS4C0SfGTeGcGkFKfKFVWgeUJzElMyUAhxLJrGvPMH75xbgj6MppMOiob1dE3wqW0JC1KPjfK4oiUneo75Xta88Mge4vAbjhvSUz/2iphXqMGCaOzqgd1gXzJ87nYp2rcBvZ3eg6sZe4Mc9wPfbgfNZhNJ0oGQBcGI+90znM1BRkERiqTdiUgqA7JmByM5uJPUXFuueLXDHkclCj6sF64Z1kcs63cNkdzaEuOCvNG9EBFmKQhDCWKKIiBiAN09/n60JKynJW2xUA47/yw2c2vkFSNzTFyQ/MFCHqTQyrIf6akfg2gEBhLwoKBkgdGC25CJK7itZUa06EEcKBkxV3iymWPAa0axU87V7YwBh3SlKBZ1fDXy/A/TTYby4nMt58htp37oUWpY4BVGTh2Pj4pn4fHwRKXNjxHhQMFXtFz2Py2Nzz6CMpR+zJ9H5FV9hwcQeqrB4gwbIjougc8vH4ceNU8W9TPGaMeR98rftjydio8LHsizKTJ5O0yeORGZqFIpzluFOyXZ8uLoXuJVHuLqJcDqTcDQRxO+j4Peo3BONqlx+r31iLM14qneX4DiUIIwWpDycwI7Xr5De11dlwbPRY07MKcpxzsgc0ITN6VqyMPaY4EYoZYB082pYXeRh5IjhlYpPr0aqzLmxBjdYBK5Juf2btCJevej84XQDNUgcVmel3zYylKZduda39K4PDED5xvEgUebzwCypqJOcHPHAwQTiXkwWUvJkYSIcnsPn5jCI4sVKszzJotgKNRNKBg/EPYVJwKl04HwmcGWtXGtQuT+WxxRK739BB8VzZtGOxEE0bXgn+HkJE6y2XNcjsIUTvopoj30LRxOOziW+9ot75ddd08tn4GwmcHkd98tV3ODIXDB45O9jYDPAY/g6oWtpxpgDyN8gKP6/JByQ4ie9WzYU24YHqax3Vrr4PtYV305zwoMEV6wdYgtT/TrqVGXZK0R4SuTM6a8BhMq/Bafa1njL/4btGq+v/kWVDevs1ZnfCo+4dCjyJNwyOJBeLRxIVYdmE/hLrrJkxan7eClmMBGYvpiQkniikSAxwSC2JceZVc1pKnZHgh1uJO6X4GGAaah6LAnI2VAe5eOn0vCAgVdLmGybWuJ9yUKgdD6URYny+eJ6NTFY46t/K/i5/GwBVuJnajgDA3g2MSDUv5cBzv2XYFC9EwNGjlG9DTGehmQ1eR7z2bze2Do8SIpxjpYN6EaMK5vOnXFpSnO8me+FBX2byIxJbVEsXN8AC1KSfgPgp8Xt3K5FJlxboCbW6u/aRCyXsHBp1jVMX5R8TVN7diMD5El8T3q7dTIgqqiziKGZtExyWwMOzaTW7DM41Jzhy+Ni+4tjhzQTW3NMwzniuFeT8L0cmgWUJOL+7lgZletg35hFs1Sg+P9h7zqgs6i29aUqioigXr2CghIgIYAC96GIIGAgCSGEGpp6aQEDoShVEKSDCgIKAlKkiYKKIoqIgti4UpVekhBSCek9pOz9vr1nzjA3rrsUeG+9+9b6/7X2+uef/8zMmZn9nV3P2SKtJirzmnO6Qar7DZWVAB9bJMxvfpcFB7aNe1vBIAARsBGoFBKSP59CyQgepkzuzPO7t7BUrNpV1dlxBBIkbpovv9HjQb791srqqZIaKG8vXXiUmWuZheE8a1/9P/jIAhAGJFGnD45o3MhbVYGJgY9S+vSuHD01BEwqgJgg0XQFhzKmMpY1UhsAsBnFy6ojRtJ8bDP9RzazlWnnZnRlSoBk79sv0BS4ln0bStRb09aRJlMPpdiCOHrjGIL7GXaH6YMbGM6Ib19X/9Nv/e26vkg4BbQbXAYMdp9VGmnfAQ7YHgVQIc+/FMDpqFcyor03aVYAvIFRUxpzzCtNeEKnB8SNreDw9fXhzz/98Etmrobf5cVTJc9dX4BnFZP//I9IEuPZ6tu721XZbOGFlddn96QLY/xQEi3U8mZ9NkkYhCBNCEyjzGNGfDdzlipNdpjUYTL8BkMLKZNhn5I5zi0FzKgduW407Vs8lOeNCKYKUP3EVlo1uS8fWDqMMz8cRyzXMgBxrqn902/01wEmo9+6/ZGC1IBA++iA2QUQPd4GmAID+WiQHHx16zi4b0P4wuiOlIhoe9OHNE2dXvavzcmzmlG/lveop0pjHK2e4KOHflzDzBVkLawdOzwq1f/VR6PoK2FbiOg+iUqrDp3cWlmWvCxLkpYigUQxEt8O71VVPSrLF+9DqTWVIkv7Pk45s7rx2Qg/ikNxzfyNo5h3KINbQLAYUY14bCvjWb9t/X27BQgY0up2LYTHK/e9CMpd/QLlbxxNJeIm/awsUCba4MC3nBfqHf8wG2sLT7FSVx64lzN+fI157wxGG+d6Dsi0Hyrt9DwS/S8CQxcLKBScU8RIB01RkKoN5EgXPV5JVUqQ7DP3AU8eZa8azjGTgvnsqI6awPhWPzXQkU5Smb8d/xgyCmqaFPjS4C6dOercr/P13YQF3XYSkkNWw5T3I8/dvIet9nvypJb8L84u3AFj7/m2D916M+ewirrk+gf467JAhFQN2jwEKdyze1DU6I58YUwnToQ0yV7zAlye45hhwCMVRUdV3jlVCdvqGi4CePLhws1aF4GKUENQZLMvZc3qwSkwamMmBnLK9BDKX/Qs5a+P4GLYI2BaZVh4rhRwDAYHAKBGjaVvXv8Hd2nT2IljPI9KUt8sDrNLrykglFhpvDI0gaELYERnLX6Oc3Dd3Lm9OHNeKKW91o9TlgzktBVhnI1rC2iLcQ4x7gECEuDYRACE3stVuY93h1Psqz34HNL9Y8YFcN6cXrxhUFuk1uhggvohf+WnfGo6sZ7AgMCirNSkf1yHGlUeVGnB+EF3/Lx1q8er9T/1kSmZZs6AiHFQLZAXqD6ogYu8QQ3dZO/zEXJt1446c3R70ybKkCVVsFbWK0GPchwYO+OVrhz3YieOHO3HkS/6E9QMipvZixPnhnLivD6cMDuU4/E7YUYPTpralVOnBEs2rAJib3h7mhfSjIKa1yXfWjUwIasWrYKEujQpiPPAtHnLh3KhuF23vqTgK0aKfc76kbxtlD+tHvQ0tfau7UzwCn0KLtRwf4pe/BziKC8CjBPQHrRtPJj5Jc5bN4KzFw7g7Fe78Sn0d3H35jQnsDF/NugpOgGVMWlSZ04FpU8J5ssTgzh+cleOfaUbx07vwfGzelP8nFCKn92bLwEQ0ZO78IWxnVgyehMnBHImpMZ5ZPiO6dSYKyLIWt5OmbntlopmWi+Nwfx0fOaB7gM1ATUCeQuVedYNQQ3sd1UHpOqX5NBhvV5PRP0mP1q0Pqx5c8nYrfzr4Z9GvTx5/PHQXj0yINpzgzsH5HX297MosGN+54COBV1AQQGy7ZcXFOCXHxToV9Al0K+wS2e/QuzH7075/h3b5/bsHpLW6omWOjLaOVvcADPmZndtxgde9OeEqV0oY3pXMH8QpU4MoLSJ/pyG7N6MqUGcDK/O+Qn+9ONoP1rRpyUPeLweN6xVUxZI0PMYJjcpHj4P3s0zAcADo56hWGQE583vxXnzenLOXBDUu9xXu1DC7BDq0Li2c/z7w9oSL+lLOTOCOWtGCNr3orx5vSElenMqCn2eG+fPu4a24Yh23nRfDU0GdOam/xUlotugWm5E+0b8TmhL3j28A50cF0gJAEwGUvfTAeg0BRCk3KQATsO9pmP+S8zUYN4LVfMlv8Zcq6bGjGQ6Mqgiu/PKat5zDw8Y0K+ok1/79KDAjleDgwLyu3TulI/6IHmB/h2x7V8ghGdd0FkoAPvwrrp3C8lG2eiYDzetXsvMvvp+ARLPQtY3kdpuFm3Y8dm2TU2bNlG9t5wuVn3zpIl+eOnlwQAVQYapq1SpzM3r3su9W9TliX6+/HLHxvxyp8Y0Cd/PAgx+vrXZ6281kGtU2Ryj34aBJr40huOjfqOPtqynGqaKExhXVnVsWuce7tHsIY54qgGPAYUiq7Ztg79R9aq6Oov0RUFV5ZZK1M77bzyydX2e0rERT+7QiCe19+Hn0adOPg/wI5gWW75SRXMfjHWBlUwQ9F/uE6n992L+RytkJIfgeiPbevMUSIfJnZrQFP/GPLYdEjib1QHIa5hpAAqIijgf+mPmpZtvmYx2M8+dZFXIIYMHXs3JvNxX3u2nqxd4iujcSKaumcyfmxUf1KG9VkwqwksrqYg6FlhjifCthH1C2HYIyXsg+9u0B7mP0wQ/AUi5ChbhN5hCGZT++EVrdqy2R9lopwb5nNmvMj505rdfuDAviyLPnaAG9b3kv3+X2eswpN0fkDLlH14fbfS65XEcgCHMrFS58i0A7y3yH1W0zon2f46p0RbHuc/npgrO88LzEyL3M60Ekm+zH/3AbMQq2H8LnrXTthT3WqSlFEYMyxFVzFOG7QYN6oULx6oht3njmtfvgVjHZrEyjqUHK2HbMLi+xHLul2lGPNPeECQQ2rjBgW0lM1IKg/xZKcQVbHBIVd3U5Es0Y/pUNWSDggKpKD+Nli59U34r4yqgQOXL9MkASPpvpFqF34/U6JcyMNr+McMDcIap0f5frqd9AGl/wLQCJrs9SJ+FSxK5n3V51/P6c9JE22CgkvMq4To62NWqXQtTgLfP0nc8b9JdnnjJddYkNEvqoxTZShSh0dog6otHYZjv9+7iH/bu5sED/2EvzlDZDRSQjnL6X9jQQYwVxvkLFMDct+cLXrl8KRmAlDfAMsfYzP7EE0/wvm928a7PP6HdX3zKu7+06YvtSl/t/IT3fv0FaqWvwqqDkj5vAXXqlEmyvhZvWLuS31v9Dq1e9Q7drfX5FJROn7D6Of+0X/q0Def5nNavWSmrF+p5Kla22vh1aI9+7+Yvd3yk1/tm905u1qyZ/tfyv/7O3+/djf597PTn6y+3855dO3jNquX8DI4Vhq5kX69Nm6f0fr7GPWz/aAtqqFTTa7kHE5ABqKp5ixe9zqgezFixXfs69eVJ5lmrXaKr6993n9ZG2bPrM9618xPatXM7vqUvn/HHH27icS+Opnvv1YpdBElnvx8FVok86/nzZn0u73j8+EGexayv5yNzO2TWmQLkrUVr8ELlpRXr8qHvr9dyxsylUtfPGhExOiuzG4Z3MeNOMJG0L76apqucZ6bH898eeMCMstrWSJtKNnN2gX+fuZBLi9JwaAYxZTFTNjODSjKt/ZyPdWyPKECMenL8t4PMcrWSbP2/qCBNyiIYxjLnRzno97RdUWEqy7lLijLY21uj1bKOrbZZsmShNEG/U5lKMvR8KKum/wVr/0pxXDq+Mu0SbjlMxRlMlKNtp02Z7KhwvXv3kjNp/zPSExjVZu37VzvDPDP5rftlQEqMj5Tz2s+tiI8c+tHYSM6zfahOXc5KT9TnSngu+AYVyLPC7yx9hjEXjrOvXRqi4jVJUiLnmTVzmtZTDw/v5THWr9dANwBB/Y3V1QQg5RUgtPG9d4mL07Vi06wZrxiAGCkAwrclxrkqkufOCNPmJ3Ne2iXOk9rmV9MI9TquSR6XBIG+rPtFPWIu0EWqpR5gYWaCkNbRkN+l+SnMYMTTxw9xldur6jFYKJrTk6JQNiFBK0PlpFxU5n92QH/TRyHdhsQQZkWbGKtPYKb+Vm0Ou005jN5fSkkC/H8J54vV67Zv387uX4AAVe+pICNOmJCSY8/KivP6uzg7gYsLM7CQRQsLIL166qJ3VzPjODnuPFevYQBS0W2IG8aHBH2crmYny7lwjVjcUzxnXYlBKQOd1+5IJlSi0vOhKKlWxUq4eJovYNDITo3VVSlzrkQrYD6FFLIBaVS0ErnH2TOn7dYgY0T/ap6aITcMkEWr3RJk84Y1JHXHmbNozkwHII5+rNLDHgl9MHprXT4wdnHuZWE0HeWmT9OagmJQGhXD6P72SozVqVnz5uzt4wMw+VNWSiwX5yQBlJk8cdxYrlfPi1v8vYWO+oZZ/Dt1EkbXKlI5aTZAOAcJfIuuAcSK4POGdatkdNb+5IPJZXvh6/PkP1t1uZ9SEi5olSkATokLUwGQ9paE6xyoo3QRgJB5JYabN29B1ardSaNGjZBaJeacYMDp2r5PaG/0HZIqJ5FTE6MYNdJtta+SWy11ABwePoy0fwBHsZa8jlNAdusWrJIAswVNPRVOwfmKshK13Fu37iEkUrKeV33au0cBLn1Em0iW5X4cqa0SpBycGjP2WCpW8B0egFxncFAKPsr2sqUL19xxhwCk3DWAUKYCZO6s6WQxX2Xb+6PqkqPH9+vXh1Qlyk3i07/9ky5fOqNMi6pLchzpiFZejjHHCqmO7Bi2D4EJ0pNjMConClNiNO6u+41L1ahNE7A6PICrZdW2b3sfrt4TIiVo/7dfGH0fbX8PkML0OFXjIDGurYWLtatE0smIX+QAJE0Aom10hXTK0T5lJF+khx/WkV1tqEMHvlMwQfVCkaD3jQRR8JagPWoWUvUadzsjutuxUcECO2yiFSQSrjAjgU8cPUB5aTEqUWfOeEWfm1EDH6xTRwGCfmhZ6g6WhFMK6dpFB6MCkX6Q4LDrTB9tFUvqscz6RiVIeNuq0z0A+fOfJZjwNN2WIEihflcrKpV3JIjFiJwNCTKNsU9GZgMQ0DVbYsmiBQRAaM2PubNn0tkTBwnMCJXkN65xtybgqRfK8Xg5ujjcpdZoD2lRD6O0ACSJZZTs16eXPUGoiqgkxrCnzesFuNkASApqo4fRr4e+B1Om8ZX4C1p7xDXy0oZ1K8kwT2FmPDFG/bioU3zf/feb8mYEABH+E/UFQEkgW4LYC9gFoC+WBEm/fJHQRzKOABjiooKSjN7f7t6h1+3Vs4dKkGIBiEqQmi6AOLabI0WPHfyBBLTpiRfotflzqRB9wG84DD6xJG/lSrYEEYBECogJ6KNn/Do4AGndurX2MTf1og4sSO8hBYilDuu7nPHqtD2WiuXvWQLoeiWIUbHeWvLG6qoASDlHxVpLTAoQVoA4EsTl7rVjDt/t2clclKb6N0ZleI226shaCsA8+eST9gur5PbkWCBzGawPP1xX5lXbEiQH6kpPc01tB8kmkgGA+BFMnKLlEZo2bco7PpEqsxnK2P7+avNIOTUjQQhIwnmj+MAPe7lYJAQM9bZt2+j/n2zbrBLmxK//pBQArATqHRkVSwFiJAgAknxRQGwcBfBkfar2GQiet+0GICpBinMsgFS3AKK2mpG65n6lZFpqQiSeWQrHRp5glFbD7wv6HC/C4DbgMiqWAsSWIB07+pn/dBvAUHUPYEXfnzZ2n1GxoAKqiqU2iCSh/sXzuV6AGBULEuQaQCwJQgDIrOnXAFKGseVFxkefIi64orXFUeiGly19Q4ClIBkdMdJIH3cMxZAT33gYC65lulSsvjZAoMa5QPQwQdXRa6WCYW5Hf5e9tci2lXJ4+lR1kToeLzgaBACUCwP9nWVLKTM5mgUwE8aN0f8jzxzT477GquxJUAtLYQeUAiDt2rcrI0FUxRIQ6/6acClfAhOjvfb1g83rSAHSu6fYT8YGKQsQtwsanrL2OqAI2I/+sp/vgG0Tefqo3Js6ClA/ncoAxDwbPdb8t3jhAqs2YkacSGDyql/fSC0FSDmosAvmz/3WI0Fu0gZ5a7ECxK1iqQRRG2S2AYgyuZDbE6MVleTFRp/9VfeNe2k0ARyi82sBTqNiuT1gSmZENQARFSvHkiChvXsYUCqpTdA5kAxTnTx2QPeNDB9OwuRcnIZYwlajYrkAkisGsAL11K8H1A27fu1KeMO8cK0rIo3ojdfnUyIAQjDWjQQxNogCBJIn68olkjWDGzRsyGtQ8QqSgrKviIOgAPc7liwjPdQ20pNgg0Q7RrqJTZRz2UfjYUvhHDoIbduyXvftE0l8NVX3hb8wzA0QUoDgvGIjQdrz8LDB8DSu5oLsZAGH3ucP+7/V9mYgwmCnawO8Nm/OV/KO508Mu9NjpN8gQN5esghuXkfFQlHK1U5cYu7sV40U0AfvftFYA1btFGHa777ZZeIH6m2hvCSUVD5qgnPy4gjkDhq6pYNbggAgjool7k6S7ZcnjSdcS93PCCzaXq2OIkEIzK0ArVa9ujCjCyA54nLmHt27YTbeVhKAHPxpL4eFDRUQE+qXw0U8gJLjLhCcDFRqGensNtLBgCpFctPjqDAHUgaqDKSSqmtJidHiYLDjILaRnmPbIHc5ANF7dQ8sm9evFseG3qvxgr274i1isiTvutXvuFSsOioxtf4h7KVSq/CQPnc4FkSV5eSESGrZsiU5Brr1DIoRQIWEW79SI+nLJ92FGYieOMgNAeStN+DmdatYaxyAzJ8zo6yKZUZ1Wgb3KvRwZcQ3F863aor7+lJuWizBuNW6g81bNHcb6g5A3CpWXdggGQqQJL2msUFgbBoDHV6rLQxw6LXeWDBH9zWoX58yLkcLc0tpMy32aXKwNqoXK0dH5ADYJwiYEbiak2LOwAu1X4Cm+n8r2ElQoZSxSQHSzgUQUV/UiGcqVYa2g3X5nHr5IqP6rLke91QbJNsGSPS1OIiRnC5b6viRn8SpoSoZvF9GGkpMR6Xx4QP7EMysYlaOV5VN3dESK8pK1ApW+QCunCM26qRIYHKpVvKtAGkFr1Z6ctxzZv66J9XkOlNN3BLkDhModBvpoHkqQdyBQpDtfkU5NUctWPTGfPL1bYwIeZDo9KTSgHMgZZ53He+KqrttkDIAMSoWvFzKVJBChGU1lXlwLQBkLjVp2oT8/f1LE2POEtQaVQcHQ6IZht1gAIJRvaNfBw4J6UrMhSReravSnrJErcEIXZfys5JUlQJAyhrpYMp4sa/U+fDBprW8euXbPGbUCK794IO2ZL3VBkh3W4IkgaGjy3qxythSMQR1EkyfgqzbQdTI15dHj4oQTxvBKSBBQKiBj2h7CRymJkWpigUAoh76cxQe/oJKafRN68k3a/aY26UsVKoVh2dNP8/Md2K78lbPskDXm2riliAACOIg5SyA0CZbgoBgpE9zGNxtoN+HQJtEeEmCXBmxVJyXrDo46oUT1BIqUN04R1UHd6qKE1Wv6JYgULEuX3PzYj6K7ea91WaqRzg3LU5HZ1V5IJkQmRSjmhB5x7VirWutXOYAZOO6d9XNCwkHaeDPj9R7hIpzr6gah+i4SoE3Aeq7atxNV7EfACFyq1guN68wtDC2KYbjTqI0alOPHt2dQGFZgLjjM12CgkgkR6H0W+sXplrer3yp1Rgn+1WyhHQNdu491RUHear1k/pcEi+dl316H68vmCd90wBiRbuUdNfgLowTdZP3u2f93JqePKybAMgyxEEUIGVVLOj3xgapDJEvL7uy/aLbPNWaWMoeZ1oMS2qYgyhL9fQC6OwwnqHO7EU0HcdA9FsGq6NikdsGyXABpE/vHiT77TLI3C2kq55bRv8iAFL7Vqw5UriWADJe3ZxH/rnfKacMI1ZAo/sxkUj3RZ87LqO0ppYwF0BS9aI777qLtDJtVjwRmNWtYoEhsd+KpHt5eRkngDK7CYCaKH9PCyBk2yDwdt1jVCoNDhpJM2XyBAJTawS9RPPEsjWIKd8l0jc7Qg+V0ADEeLEUgMbN+/6mdXpsaf5lPnX8F7rt9qpkZ2GXVIcttn/f7s1aAmHRmPt/XjjWIz1uzkgXG0QA4pIgpRZAZs+0IrtmViDSt0m+I0aGExhQU0wux56j9xFc3PTeKl737jL6dvfnUCEuE2IPlJMaSzJ6O1H1Cr83WuvWrUMSjLsGkJ7kdtnOmjFNg3pQKSgh+pRm8W5Ys4LXrlqGdIudVALQgIFIVJP6DerbhvAaAQiJkR5qnY+2fbDJil4D1AWZSZrOAtc0jO9kBQIB8MbNC4CQBZBEUYmMymMkgusebjEAIUgCUfcoFZF0KcVsVoeXb5Pev23LBnm20mc6fvhHWrl8CW1Yu4JWr1hKvx3+iSxVKgMZu1YmgsRMkBIjdpAGCgEQI7FU8uSnXyI4DAxwCGqpqldjx4yMZOa7goLuv82z6uINAsSJpC8WCVLGSOdcYTp4h44h1Xs7f/PVDtXZP/tkK4nhvFbcnZStI/QuK62EDRM0bdKEUM4ZjBirNkNv45UCM7ldvU7gDIZo+uVoy81b6hjpJtKOgOAHYlSrFPnow40WYO1kyRZwApTkpYiax2AUZVTs15R448Xq1zdU2yKNnwUghFH33MnDdjLgg1zgtkFUgpg4CAKFRsWyAKKgdruq8dsECl12QYKm/SPiLozOP3+/BwPKC9qvM0i+pLxklRLhw4faqqTeJ0Wo2zpXYiwaa7m9alXNinarWCaSfjck1KXIE/LM9D6Xv72EXZnKJa2ffBK21pVeVg3KN6v/xfO54VQTVbHcANkAF6mMYvD1SxxBt6nI8iClp8TzPff+lX/e/7Xo2woQ8WaZEV/EfI2a9yiwCjIuKUAQbHTsEDdzOTaIjpKRmjelI76Vi6XtbsU5z508JLaHAgSTpdgtXe5/4AFKvHgaKkuM/I9rvUoqBXEPAJW4QQG4XtrWz+8ZDcTBsWBiNLj2w2oU43i6ClXr6XYajZa0DQ3moU/aN5OLhT67XdXGo6euZC6ECzglRo+hojS9frHYGEy8YN5MkVb4LwGC6pKqpQj66XO57fbb7f75AbySoRvFJbnJ1Oyxx/As7+YrCedFvdTzt+/g5GLpXBlcA7tjoT4itcdE4FH9SzIj1q5ZsUXf9fSIap5U9xuRINMBEGOkuwDywQebWT7Fxfm2zz2fiWS7hC9fjpWkOEpLS2RwEIglrmBiJU4a/Hf79hDbn59/+k72ueMgbglCUrosLzfdnA+xib6GCSSLlmH5U2mpXJ9lMQNzLYJTQbOKfz12iJ1r/fy9/r9li3UP7mMekrymlMu6b/KkiU4KfUlxnn2fpWBaLcAp3jhppn3Ky8ukel5eBiDu3CqRiq75IDhDaYF9H/lKxRq3YMmJQiZuN2L9FOKcGapaGhe66Ys8B6ICbTVyZDhLBjHammejIDLPpnv3ENlFRUU59n32N1JEz4uAY6KoWdiu5FGzrvMjeTkRdlXb5csWrapmzYArNqkQsDF46NBBmC04xKKwIXjgYcpsMBwJv/X/ESNeMJOjAI5KStgmyZYdif+GDxvKA/r3k3gGjEj3zDon9V1n34mLdljYYJZj6tspEyZvKSJiBA8ZMpDDRwyXZEOT0i2k24GBAdqP4cPD+Nln+6sEaS/3EBHO4YgveFlz1kkcDKF9evOYMaO4vpeXMlG1O+8k3B+FDRuixz9QqxaZ6+Kc0if0baBMcCInMu6aTmzfr9ooaI9nNVielSH0exCPGjVS4kH86KOP8ujREbr/+eefFYNfJa41zVmnzSqTD0NfkFbPrVo9oeAZNHigHKPnr1WrlrOai7yzgQOfx3+DFUxPtHrceBz1GWDGpMR+WunCDbISv+dzfQCZHhZ2m2xjCumK6tXv1HR3vCQx1v9wDrT7t4mKG6bFtrsNOdJD28i3tjFkgGLIxA2UsE2/u1aZ48vOiS/vugfXnG3CdQn3aM5jru0qwebaDwCUuS7JfheZfpj2f/TMyj43+/r2eSpoX8oeo//92/t3tbcdArLfzNUpalC/Hp85eay/erM8gcLrX0t3w+tW6YIf9n71knfDhvpQy1lzQjz0n0NUBmylrv9KXNtFZhuxGtku7RocJGpeG6viLQDi+VxfzUEDEGauuuqdxV+2adNKZ/A18vFhH29vUEMl3fbxRhpJI5AvNwZhHrjs132NQfjGPtPOvc+HvXEO30bOPmwL+UhbPcbXtd9sy38+jfC/j5JzbOPGjUzf0KYhe+M/nEv6hW89zpC00fY4VgnnKfO/t/QPbXxB5r703qWt7jOE/ebeTFv9jXszfXNf3+xz36fpv54Lz9gcg9+6bcjuh7feH9JwyMurHnnVq6fu8nr49sGxct/4tvtgqKHsI2xTSNcgmdg1Rd7vwrFjq6yT+veez/WXLdCVwlET3a6H/nTsxXN9kKPUJ+rk4X7nQVEnf+l3/vgv/aNOHRwQefpI95hzxzpfPHc0MPLEwe6x54/3jz5zJDgu8mhg1LnDnS+cPRJ6Hu0vnPzFPyXpYrtL544/c/zYz92izh4bcPHs4RA5LibqeOeo04c7n/ztx+Dos0eevXDqYKjsjz5zMPj8yUM94yJPBVw6c6RL1JnD/WPOHOsfdfbIAOnLORwTF3k88NKFI8FY1rTfRaHTR/te/O/2zgQoqivr4+T74ghiKlESFyIIopkZy9E4ohIjgkQFwTVKxOiQmIqYuEQFRFyCCigIIqKgLMoiyCYQAmIEURR3Ntl7oZuGBmRTQBABafrN+Tf9ZqyUk8xUqsbU1P1Vdb3Xp+99973X77y7nHPPpS3y4RhSyoe0NVQenw/HqqMyqyvuL0c+1TErCtfXUNn1oqIvRMX37KoFxZatrbL52AqL762RCQo3iEsefC6qyLdub62zkFcVWyFdLaWXVTxcgfPAfZCU3bMT031BubgHYtrKxEWfq8ouy1taQ/dEXHZ3KcrEuYrLHiyRCYsW4z5WVRTYyoQli6VlhUvFJfdXI21NZfGSOlmpdVlx7hJB6d11jdXFaySCwoJbN65wN6791Hv7RiYnqihMrJMWr6qqzLfHceka1+F/wkdSXrS2Wli2pqWxHiMGf9UgENop87wTWw76t8THyqRVojCi9UtB5rDtaBYbyegBrpMJF/c9aZwCWVdX01QZfZdXCa0ahAXvDqbv+qS8+LZjS73IjvK+A1nn45rJUlGpTW2tdGFHR/Mikuup8jdJR9dIK20aaqWmyu66cVXCcqvGRpk5/f7mS+VrkvFtYSU9QA21wrn8+fDbbsonkYisWx5Vm0HRIQM4Rp1MML+CHvTWxqr5+P6Kaxva/kjyqaAsz7m3swHDQsP4Y5PLx6LiojvOjx+JV6OWhby5rnqaRDh4DziuYyRkKFcqqrRpbhB+zMc3bqdrEAjKlnZ2NphCJpfLtRrrJBZNtVXL6PfRT5/W61RXlS9rqpd99LxNqi8RVVjX10g+aagV496Y8OcaHxOahWATK1as7CVbCncvN2Mj/7/9WiDrwAObhyMgua0t8+L9rbyByTRY4gBRwW9TqMpU+mANQqyamhji/TYSZaQnR8wlX6AZFDvqXEjQXazJHRTgK/qARolWLKeg1NXlG7Ozfgyypogm7+uOVUB+yM21ldIZngsNTDOhhe5pUk8/Desqv3H4iqPaxba5TmS/moYrNzlsrOK4fncc33H71g7k0VBDljfLjTQahBWWXFycMSZrpH5ItLCl+FkeMIw5Oe3EWPFYEvEKNPO7bVsQWwpRBjniI8jFYvFQpIEjX9iZE3eMydlv3Pu6/bOMZ5DB7UQxlDomOizJYr4ZVtftn0LNHe/DHmKST/T1OvgQzRm4vxQ+yHUkmcF2GqWaYGiI6cf19F0L0QydHXe80NXVpfhczi/UwcCnf7dts3Lux3O4O7k/nepsb/qavIG5vXtcK9seSX0safiW7ouCjKYD1taWFAsrNn3wGjqsHHdsozBCIzD3pAuBqiG/ezdR6/Lly0PxfyFq4u3Us2/hg3147iJqJgtcDf4LNQxfu0RFhIYNUxvo1q+1wzp5cym8T4faeXGA5lWcWbHUph3fd27fKp1lbPz4LbIG51y7ciLwhG8i5PTnt9CwbwP2HXduyyHfqG/0xulypvPmCRQvnn+vTSF+bBZbPuaXGQP3bmXvhscv7faYzJ5Jxsqm5ZAHqCPSpyRGucEavXz5sibVuL8akeDhl+hL0O5zbCuK87+BHA8WtrXVInu092kEr8dt/x7R2NGjeigaobL3WdOpeaZzujBi5OLiJJky+c8dMMJJhSUBjt99e1tt/YZCxCn6Otag7Q+Zi/N2uQZRUVrw2fTpH0LW8zEpxJNmuRWUhubKQAYLuphceQ/hXq5da1fxpFHq/jYN2ZqYzO7c4+ok09Qc2j9vHirKnkVF+XdWo1+CTvhHFAy8v/epNcrAmiCqWo5jI1OvFdQsvIJERoSde/vtd7gxo0cPzDSe0dPd9ihk0kQjzpBcRXTH6iprq8ouGhmN75o9y5gj5gQFnozDQ+br7ZGREBuZiqHXkJDgFPrNTUdHh7Ozs80j9xBHPT1d+ECJ+vqeHqLppxxFM2/jm2AgMMAvmUKjwsO2B7UIagzIeTtOalK0m7a2NvknrURtNRIyEBcbGUSThuAZ24P8MZFnIyGnJscfsL2Zc9WVgl9zNFsQvh9T3fbvrSMnTK62WnhdX0/3hampKUcYnzrhe5UMgph0lebq4phP9gfcA3rQvxbfy81KQRm4NqedW2s1iMT4KF99fT3O1HRuL9VAXEpK/AG8+cl9hZ/H0ievLivQHj6MosKsFVLII0+6H7B1oPaatGbN6kdjqNaTV1c4x0WHB4yic7e1XdWrpzcOUSI9+FWGUUOwWuK1wtcggwtFRoWfi4Cr9cIFC/r19PRo2mfIc/rTlGR9xhTTAZmoNMlogn7PrJkzOGKKh8ehCIzJ+3kfSr9wPgRNBspr0U1v5/Y/klMhORqGo4k10ciQQnfOEw70dx+C0ZCWXYDpWF/dTHqLHkQ53rYx58P70DIKDPDHPGswZLAGiXbT0tLiFeRdyMBBt70F8BtLjI/ug++W626nSnXbXvVQZV+5tE9HZyRnteiTRpKPqSwtsKmvFSyjGXz7DQ30udmzTfrwYJOrTCp8nNKSYzP2umynB/stBH9Q0LUM0ISyXhoiHxg/Xp9z+HqDDH0Y8sTNHa6tDff7PrjEfL93dwYU8COTWUo0BemlMnDMx1tBioV4WkKa9HVkpM4IMnKuL0QTcdWnK2QjRrzDNdRU+Lns3JYN5Y4ID+vFNVCQv580BmGK8TsAI11QEM1BY1NEuMple9+ePn1SEJqboJw501hJriaIJqKUS0uTJxoZ8Aoy3ePQwaghUJCj7mnnI4JVCkI1T/+H06YpJhgakGdrdExbs+QLowkG3DwzM1KQrkN4Oy8dVJCJagUxMZtnqpz8pz8pWxokT+FjtPHrLxpeVoQktYKsXKlSkLHqfIarV61sf/e9d7lnHY1NBgbjBxZYmKM/MJnPdz3r0r6R1LZfbLmgGfnQYYf8caNkwx8nTUDwhF4sXHPY/UAarN5pKRcu7XXZkQdD3R5XV/SlBqhZpPx05XIFnB6/tF8vxPFXrlz+BDVIa5O8Y5j2MPLT+rSa5IumTZ3SS35hyl3OjgoaSlaMHj2KmlifiZ60VB8ZQedhb2//EC8GciGhF4IW5ZfGL7ZaKIeVvq2l5hleEhs22D/iBz7Ykga/Awar8UGL+wXyg1e5bCdG9y1auEBlgXZy2jGwZ/cu1VIAtdLylEkTJ3TPnm3MEVOPenmGwyP32FH3FIpTlQJLr4+3Rxr9tgXOf9TOpge9yxPNEHMLCyH5gLvBJ2zZ0sVtfA1SLRE4wPVk+HDtfstFqjIHMEOQ73CDHy5e+J7mjmDa6z9qEOrwW9LDCyu7wtJyoYIUSAF7Aw35rv+HgmRf2TdSR4dqEJWCfHDcz0e87nM7RY2kJEdv3FiELRpADXL0yMFUHP/H5Ji0/budHuDwVzMv9VKtMYB7EBDgr0CT6Msv1pVQ+s+MKWIk3M6pXCXS0ksEirn7w79M6ba2XPhUUFFQQi4uaG7BVUT0hGoQUlTsq2oQO7vP6rW0NDlB2YOqSZMm9MKrlxRFibIWfPLPa2cOiL8DDpCNhF8m4TxVA7ThEuLPl1MnXI79mKiQJscdW1qo6YX4UaGmc+e0o9lSJSw5t3WLw0O4YCQlxMREnQ2+iPSuu50fFOblRiJ4s7m5WTMUZMzo9zgzc/PKFy969yPWr8V8806KyeuTl5e7OSMt5Sb8kahv8Iyc7+qo/d5DtQFXVlKw4+UaBE2gJTY2T+VyiWd2ZsaWu7lZqfRWxjz155s3bZQjP7xm039MCubzyavKt0w0mkAGtg86W5uqIz6eY9JDfSzMv0iePm1KN/o7cpkwGDUDruP+zaxoF8dtqk56SeH9O9TEatGkcnOyM57j7b7xq78V0FCuHyYsGRvP7KR55nIaBOjD99ammijquD8m93wMQDiTskO54GNWSROijgwnJbC3X1/T9rjB78NpU3voRaPMv3/tGazltMpt99bN3zYYGBr0jKeaqqqydOtg/zCHRSl53cDiDkss9hPiYmgUS5uLiAjPjDwXcg1vX0F5fgJ535YaGBjCFf7bs6FBGXiwqPmg0CSPW+pccoTNSb+jacg7cuQIBXWMFWQd5iLOhUbSlNlvydqMCT/i/v4edwpSAB8jxXvvjVI561HHWQH/oisZacloUvgc9RRAGeIunE/QUHMxIfoIOfFhdl+/ru44bsrkyZhLr8BDfTb09B3VucdGZCIfRTEsRD+Eb4Z5HPy+hZqH5MI/agDNtH17dz2Gke30Sb+HmBU4dswYBZR/DbnME0t3bN50V5PSl5QUnHVx3pmHUSpRRdFtdOLd9jq3ZGemClBuWHDgVZRDtWcFFYUZfvUUNvQZKb8Szc8zQX73Id+0aZOgsU587P33x9ESc5oKKm8AfRNy1y+KjgoTIHhD0sU4DGxo73HdVYNrSE1OSNIY5P9Rw7Om1msmIiJCE9vS4vtf+fsfu553N2eXmCy9kedOZ3H9jRbJ9ICGBQddkUuFMzGKlHnphzOeB/dlBwf5p3c9qV+DvLdyMvf4H/PJoIALcT5enhfv3bp6GOsi1gkemoeHBl5NjI/woznj1mfOBP7g4+MVf/iwe0xoSGB0cmJc7OlTJzPEZXmrNIg7Ny87Bxz3zc69cdldQ01Z8e1Vp08HZPj6esV6e7nHBJzwjaUlGeJPBfhdLs679RXSFObl2J0M8M1KT088A8PjS4ZC44TY8DhvT7ebtE3C0LVa/sHl9JRgL49918NCA3/s7W1dBjmtFeJ5wt/3BjwD8m5l7biSkXK+rUGwzu/Y0Us3r11KefjgWpz/cZ8MYWneelW5+Tccvb0904vyb8UlxkfG02JF8RiKbqwXLwk85XctPT3Zr50MkacD/dPouuO8vDzjac2U42hqURjSAydPHLsulZaprj33+uV9/se9s+/fueaJ7xg8wbQF1tR6vfAd9f972bL+M2u2ujnGvXLY8VUywP0Hbz+k+/nb8rfmU8v+bfkB7tfvAc8vyzX4vL8An+bVx0ok6zhWJsbENw3G6wcPWQgtmWBrOxlLRqsWrsd+AclCHByGwLYAWUFBwRAY8GbQEOwMWj0X7WQ8EIgsju/4WFlNHIo0ePNBjuM40DHUbeo3sYQxFhd1oLSQm5EMSormHvIgzc8VljaQq8owM6Pf6RiQIT1+h9Uf33/udgG3EJSBYVP8xr+Nkd7M7IDqfBwcZgxBmCQcB+dhpmH2JkfpsI882EeZlJfPT2Xi/GBzGfzOvzyQnldayPky+WuGDPcEMv6e4Vzwwf0nZ8Q/8DUHlIO5sP++eAOfX37b/Xr+//E/9Y3fmvdVtRQUCkqHNMxAyGAwGAwGg8FgMBgMBoPBYDAYDAaDwWAwGAwGg8FgMBgMBoPBYDAYDAaDwWAwGAwGg8FgMBgMBoPBYDAYDAaDwWAwGAwGg8FgMBgMBoPBYDAYDAaDwWAwGAwGg8FgMBgMBoPBYDAYDAaDwWAwGAwG41/yd42q7egBs5scAAAAAElFTkSuQmCC';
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

  // Local style recognition, trained on synthetic elevations with perspective,
  // contrast and texture variation. The network predicts line layout only.
  // Never infer quantities, dimensions, materials or fittings from pixels.
  function visualStyle(image){
    const sample=document.createElement('canvas');
    sample.width=sample.height=48;
    const c=sample.getContext('2d',{willReadFrequently:true});
    c.drawImage(image,0,0,48,48);
    const pixels=c.getImageData(0,0,48,48).data;
    sample.width=sample.height=1;
    const gray=[],points=[],features=new Float32Array(72);
    const rgb=i=>[pixels[4*i],pixels[4*i+1],pixels[4*i+2]];
    const d2=(a,b)=>(a[0]-b[0])**2+(a[1]-b[1])**2+(a[2]-b[2])**2;
    const corners=[0,47,2256,2303].map(rgb);
    const uniform=corners.every(x=>d2(x,corners[0])<800);
    for(let i=0;i<2304;i++){
      const p=rgb(i),x=i%48,y=Math.floor(i/48),bin=Math.floor(y/8)*6+Math.floor(x/8);
      gray[i]=p[0]*.299+p[1]*.587+p[2]*.114;
      if(x)features[bin]+=Math.min(120,Math.max(0,Math.abs(gray[i]-gray[i-1])-12))/64;
      if(y)features[36+bin]+=Math.min(120,Math.max(0,Math.abs(gray[i]-gray[i-48])-12))/64;
      if(x>4&&x<43&&y>4&&y<43&&(!uniform||d2(p,corners[0])>460))points.push(p);
    }
    const mean=features.reduce((sum,n)=>sum+n,0)/72;
    const [a,b,u,v]=[[-0.1119,0.1023,0.757,0.1587,-0.1826,-0.1546,-0.0004,-0.14,-0.0006,0.3004,-0.1135,0.3559,-0.0646,0.2896,0.0903,0.5404,0.1756,0.1383,0.4962,-0.221,-0.1117,-0.2223,-0.2204,0.2266,-0.0847,0.28,0.6675,0.3095,-0.0742,0.2335,-0.2888,0.1244,0.1416,-0.0981,0.1469,-0.1979,-0.0042,0.1146,-0.0427,0.1564,0.0997,-0.1351,0.2424,0.1798,-0.3524,-0.1902,-0.149,0.2566,-0.0907,0.0541,0.6141,-0.0788,0.099,0.0619,-0.3093,0.1068,-0.3853,0.2322,0.0423,-0.5519,-0.0171,-0.2002,0.1281,0.2901,0.9308,0.0523,0.2368,-0.0006,0.2672,0.0794,0.0277,0.4521,-0.096,0.2812,0.6543,0.0432,-0.1392,-0.0112,-0.269,0.2748,-0.2172,0.0446,-0.119,-0.2423,0.2588,-0.1337,-0.0182,0.0544,0.569,-0.1033,-0.1954,0.1373,-0.2251,-0.1961,-0.179,0.5352,-0.0387,0.1683,0.419,0.128,-0.3534,0.2554,0.0471,-0.0406,0.148,-0.1616,-0.4229,-0.1597,0.2295,-0.3206,0.1769,0.0551,0.0089,-0.1925,-0.2483,0.0335,0.0742,0.206,0.0162,0.4893,0.1538,0.0357,0.5527,0.2624,-0.2715,-0.3165,-0.0316,0.1534,0.0254,0.1549,0.0656,0.2081,-0.0274,-0.1492,0.1072,0.1057,0.1237,0.1116,0.2852,0.1438,0.1257,-0.0684,-0.3197,0.2328,-0.2359,-0.0646,-0.1212,-0.0572,0.0414,-0.1859,0.1144,0.4486,-0.5625,0.4378,-0.1024,0.0502,-0.0188,-0.1392,0.1543,0.0949,-0.0792,-0.0264,0.5031,0.1669,-0.0517,0.1083,0.285,0.3743,0.1669,-0.174,-0.1003,-0.2191,0.3198,0.1116,0.0755,0.4127,-0.5252,0.4858,-0.1802,-0.2007,0.0783,0.4612,0.158,-1.1528,-0.1348,-0.1938,0.4177,0.021,0.0345,0.1813,0.1879,0.0475,-0.6701,-0.4935,-0.3459,-0.1269,0.6569,0.1994,0.2416,0.1445,-0.407,1.338,-0.0713,-0.9457,0.4026,0.3814,0.2569,0.0764,0.1284,0.0984,-0.0789,-0.0422,-0.3766,0.2552,0.0968,0.4042,-0.795,-0.2606,-0.4792,-0.2662,0.7919,0.1635,0.3621,0.453,-0.401,0.3452,-0.1331,-0.849,0.3014,0.5839,0.5547,-0.2238,0.1159,0.0291,0.3547,0.1437,-0.0469,0.0543,0.2643,-0.0141,-0.4161,-0.6626,-0.3712,-0.1764,0.3657,0.0791,0.1949,0.0424,0.0912,-0.2253,-0.7135,-0.3971,0.0498,0.4148,0.8198,-0.3298,-0.3811,-0.1194,0.3559,0.049,-0.0751,-0.0193,0.173,0.3188,-0.1901,-0.4896,-0.1004,-0.0216,-0.0241,-0.1882,0.0956,0.2901,-0.4873,0.0915,-0.5946,0.3229,-0.0811,0.0616,1.0746,-0.0743,-0.3277,-0.1295,0.4674,0.2857,-0.0767,-0.3,0.3115,0.3994,0.1865,-0.3441,-0.2345,0.2502,-0.155,-0.1906,0.0843,-0.0215,0.5464,-0.1889,0.287,-0.0647,-0.0316,-0.6806,-0.056,-0.7091,-0.1806,-0.1234,-0.1653,0.0168,-0.1452,0.1797,0.0425,0.2109,0.2531,-0.385,-0.3195,-0.0164,0.4127,-0.0048,0.0901,-0.5859,0.1978,-0.1267,0.3998,-0.1733,0.2808,0.019,-0.2116,-0.2128,0.1458,-0.0306,0.1728,-0.1397,-0.2166,-0.0835,0.2675,0.1555,-1.2964,-0.0276,-0.5848,0.2658,1.1529,-0.2494,1.2199,-0.6847,-0.4274,0.4924,0.3606,-1.0484,-0.2382,0.0627,-0.0531,-0.3163,0.2144,0.5685,-0.167,-0.8602,-0.0552,-0.4629,0.4942,0.175,-0.8152,0.2567,-0.5818,0.0156,1.0333,-0.2307,1.1722,-0.7106,0.3449,0.2541,0.1753,-0.6178,-0.097,-0.4331,-0.1565,-0.214,0.2546,0.3716,-0.1492,-1.1878,0.0843,-0.2807,0.4389,-0.0722,0.225,-0.0572,-0.4068,0.4573,0.1868,-0.3475,-0.228,-0.7324,0.0838,-0.2901,-0.0775,-0.2017,0.0221,-0.4073,-0.2765,-0.1363,-0.1101,0.1383,-0.0051,-1.1739,0.1836,-0.4213,0.3042,0.1377,0.143,0.0623,-0.4512,0.4874,0.2144,-0.472,0.0568,-0.4922,-0.0025,-0.3833,0.0717,-0.0311,-0.2223,-0.2096,-0.1217,0.1928,0.0989,0.171,0.2592,-0.9211,0.3524,-0.3648,0.5072,-0.0376,0.4297,0.2414,-0.2624,-0.0727,0.0165,-0.3385,-0.0722,-0.2275,0.2432,-0.1864,0.1348,-0.0626,0.1025,-0.2668,-0.394,-0.1243,0.2037,-0.1021,-0.0921,0.2351,-0.3166,-0.009,-0.0396,0.2034,0.0451,-0.0633,-0.272,0.0223,-0.0712,-0.1403,-0.0593,-0.2496,0.1466,-0.1605,0.1848,-0.0274,-0.0023,-0.3258,-0.1702,0.2507,0.1093,0.2221,0.2818,0.019,-0.088,-0.4736,0.1572,0.2964,-0.4149,1.3908,-0.1016,0.2046,0.6475,-0.1888,0.7328,-0.0575,-0.452,0.0329,0.2584,-0.4517,0.4742,-0.0196,-0.2402,0.1444,0.6398,-0.1491,-0.2702,0.1332,-0.6264,-0.3181,-0.2641,-0.0143,-0.7308,1.4863,-0.0166,-0.2621,0.8769,-0.3284,0.7475,-0.4688,0.365,0.0402,0.2106,-0.6845,0.7611,0.1383,-0.1438,0.2635,1.1023,0.3419,-0.145,0.2083,-0.4953,-0.3897,-0.8058,0.2038,0.2171,0.8504,0.0635,0.441,0.2696,-0.1546,0.0189,-0.3847,0.116,0.0361,0.0693,-0.1927,0.5749,-0.4704,-0.2837,-0.0517,0.5102,0.3852,0.2134,0.18,-0.219,-0.1511,-0.6844,0.1438,0.0701,1.0932,0.0766,0.7085,-0.4497,-0.5891,-0.1856,-0.2943,-0.0272,-0.0215,0.3177,0.0732,0.4924,-0.4048,-0.2045,0.1206,0.3451,0.1724,0.2406,0.0232,-0.0201,-0.3409,-0.8703,0.1536,0.2188,0.158,0.0242,-0.433,0.1537,-0.0547,-0.1073,0.2646,-0.4686,-0.0999,-0.2484,0.0158,-0.0334,0.3612,0.2139,0.2253,-0.166,-0.1786,0.4398,0.0241,-0.1154,-0.015,0.026,0.166,0.0477,0.0201,0.1149,-0.2029,0.1022,0.0454,0.0036,0.2818,-0.7804,0.0565,-0.2669,-0.1812,0.045,-0.0754,-0.0328,0.2347,-0.1396,0.202,0.7114,0.206,0.0425,0.1463,0.1651,0.1306,-0.6639,0.2368,-0.1282,-0.76,0.949,0.1714,0.9635,0.5311,-0.5967,0.2669,-0.0936,-0.7496,0.1032,0.2116,0.0823,0.2282,0.6244,-0.5539,0.1184,0.6148,-0.2678,0.1327,0.1375,0.2668,-0.9712,0.0474,-0.1455,-0.7623,0.7885,0.2081,1.0694,0.3791,-0.3934,0.1628,-0.3499,-0.566,0.1459,0.4681,0.0266,0.1723,0.5317,-0.2125,-0.1433,0.33,-0.1241,0.3079,0.23,0.2394,0.0166,-0.0546,-0.1561,-0.0902,0.2028,-0.0883,0.074,0.3662,0.0535,-0.0896,-0.5886,-0.2399,0.1381,0.317,-0.1423,-0.0697,-0.2126,-0.4044,0.2782,0.514,-0.1766,-0.0752,0.1798,0.306,-0.3524,-0.208,0.1543,-0.1052,-0.2529,-0.1631,0.2923,0.248,0.1657,0.1936,-0.384,0.0537,0.1148,0.4412,-0.2231,-0.1022,-0.177,-0.7781,0.3455,0.3634,-0.2506,-0.1469,0.1969,0.4329,0.2104,-0.0493,-0.0742,0.3035,-0.4432,-0.3544,-0.1265,0.1269,-0.3517,0.0134,0.0056,0.4964,-0.0963,0.4326,0.1086,-0.1033,-0.7971,0.1989,-0.2303,0.1178,0.3381,-0.377,0.2711,0.1892,-0.1374,-0.0539,-0.5984,-0.0129,-0.1016,-0.161,-0.3597,-0.1407,-0.5227,0.0259,-0.2099,0.058,-0.3716,-0.1137,0.0809,-0.2021,-0.2799,0.1504,0.2956,-0.3722,0.2746,0.0946,0.0818,-0.1313,-0.5301,-0.1797,-0.4494,-0.0246,0.1332,0.3529,0.1508,-0.1083,0.0931,-0.3202,0.1828,0.1637,-0.3683,0.2116,0.0406,0.0933,-0.2225,-0.2044,-0.1377,-0.4607,0.2101,0.1252,0.1643,0.1034,-0.6755,-0.0269,-0.2893,-0.3326,0.6149,-0.0006,0.4206,0.1457,-0.0805,-0.036,0.2987,0.0805,-0.359,0.0523,-0.2215,0.2048,-0.1842,0.2994,-0.0378,-0.3065,0.1919,-0.0947,0.0919,-0.1889,-0.0408,-0.0689,-0.528,0.0818,0.0929,0.1628,-0.2973,-0.0972,0.3508,-0.0279,-0.0231,0.0781,-0.3044,-0.1673,0.1418,0.0181,-0.6385,0.0156,-0.0032,0.0592,0.1402,0.0258,0.2116,-0.0379,-0.0738,-0.1899,-0.1978,-0.1043,-0.353,-0.17,-0.114,0.2106,0.5718,0.0315,-0.0619,0.2245,-0.1153,0.1148,0.0945,-0.2687,-0.7252,-0.3587,-0.0371,-0.2294,0.0981,-0.1412,0.2643,-0.1188,0.017,-0.1685,0.4407,0.0439,-0.2004,-0.0717,0.0672,0.0541,0.0199,0.5917,-0.5088,0.6824,0.0497,-0.1178,0.1231,0.6103,0.0019,0.2301,0.0708,0.1861,-0.53,-0.2702,0.4249,-0.3082,0.1167,-0.0798,0.2219,0.3269,0.1866,0.1276,0.0882,0.0983,-0.3512,0.8011,0.266,0.2431,-0.1107,-0.5754,-0.1658,-0.624,0.0189,-0.3724,0.75,-0.0634,-0.2315,-0.1798,-0.0534,-0.3131,-0.057,0.277,-0.0805,-0.0286,-0.0646,-0.3682,0.1141,0.1439,-0.0193,0.1005,0.1682,0.0664,-0.0563,-0.165,-0.2391,-0.4773,0.0566,0.2204,0.0871,-0.111,0.0927,-0.1557,-0.1299,-0.5778,0.0602,0.0158,0.1223,0.3243,-0.0486,-0.3096,-0.0307,-0.1255,0.1883,-0.346,0.1287,0.1749,0.062,0.4565,0.1395,-0.0218,-0.03,0.0354,-0.4109,0.015,-0.1473,-0.0433,-0.0203,-0.3659,0.2199,-0.0281,0.0983,0.2594,-0.0879,-0.4535,-0.2889,-0.3989,0.0049,-0.2183,-0.442,0.1529,0.1054,-0.1056,0.5564,0.38,-0.09,0.2015,-0.3688,-0.1629,-0.2525,-0.06,-0.3834,-0.3718,-0.1148,-0.177,-0.0142,-0.0161,-0.0904,-0.6659,0.155,-0.0591,-0.0509,-0.1375,0.0298,-0.0504,0.0531,-0.3686,0.1766,0.0401,0.1167,0.1975,0.104,0.2107,-0.0553,0.1015,-0.0739,-0.1531,0.1584,0.0701,-0.0575,0.23,-0.1393,-0.3861,0.1912,-0.0162,-0.456,0.319,0.2137,0.1734,-0.0489,-0.3911,-0.0625,-0.0884,-0.0073,-0.118,0.501,-0.2046,-0.0758,-0.3275,-0.0493,0.0415,0.1412,-0.1589,0.2266,0.428,-0.2063,0.1061,-0.013,0.0862,-0.3979,0.1976,0.0503,0.4551,0.032,-0.227,-0.0727,-1.47,0.0199,0.1466,0.1315,-0.0469,-0.1954,0.1959,-0.0653,-0.2426,-0.016,-0.2606,0.293,-0.1387,-0.1852,0.1962,-0.0826,-0.1751,0.1378,0.4846,0.1798,0.4699,-0.1546,-0.2368,-0.3023,0.105,-0.0604,0.1322,-0.0686,-0.0015,0.1795,0.3866,-0.1271,-0.1943,0.0076,0.2244,0.2341,-0.0848,0.0044,0.1198,-0.0879,0.1112,0.1291,0.1163,0.2403,0.2462,-0.2411,-0.1483,0.243,0.2083,0.1598,-0.0563,-0.1117,-0.1805,0.0818,0.264,-0.1457,-0.1964,0.0919,0.136,0.271,0.219,-0.1596,0.2605,-0.1873,-0.184,0.3701,-0.296,-0.5523,0.4749,0.2246,-0.0445,0.9983,0.3205,0.0697,0.3515,-0.0428,-0.119,-0.1593,0.1739,0.0295,-0.1379,0.0634,0.0227,-0.2528,0.0362,-0.107,0.2403,-0.0083,-0.0237,-0.2298,-0.0856,-0.1634,0.0146,0.3366,0.1097,-0.2213,0.0343,-0.0489,0.5581,-0.1473,-0.0139,-0.1616,0.1334,0.0275,0.0315,0.3579,-0.0861,-0.1386,0.4484,-0.1239,0.0621,0.0597,-0.2297,-0.3018,0.5517,-0.164,0.1147,0.1621,-0.5219,-0.0789,-0.2863,0.2136,-0.0483,-0.2846,-0.1566,0.0092,-0.3863,-0.1933,-0.3258,0.2134,0.1528,0.2941,-0.0484,-0.1643,0.499,-0.0339,-0.517,-0.2908,-0.1485,0.3168,0.2481,-0.8671,-1.2152,0.0763,-0.3697,0.195,-0.2542,-0.2395,-0.0143,0.6129,0.5345,-0.4625,-0.4124,-0.2191,-0.0673,-0.0052,-0.3034,-0.0588,0.4424,-0.1504,0.4975,0.0326,-0.0327,0.0217,0.1211,-0.8376,-0.2582,0.3178,0.0118,-0.2219,-0.554,-0.357,0.276,0.4942,0.7271,-0.2242,-0.5506,0.1221,-0.2153,0.1604,-0.4542,-0.2403,0.248,-0.2945,0.2472,0.3093,-0.0644,-0.0213,0.2715,-0.9055,-0.1452,0.1649,-0.2516,-0.1454,0.2152,-0.0425,0.3241,0.5604,0.435,0.0381,-0.3764,-0.0124,0.0043,0.3028,0.083,-0.1067,0.6862,-0.2239,0.1062,0.3806,0.226,-0.3454,0.1846,-0.615,-0.4753,0.574,0.273,-0.041,-0.0196,0.1266,0.113,0.5927,0.6624,-0.3889,-0.5895,0.0908,0.0701,-0.0197,-0.3025,-0.3344,0.7009,0.204,0.181,-0.1908,-0.1743,0.2134,0.0035,-0.1729,-0.0455,0.1094,0.0987,-0.1988,0.0045,-0.3573,0.1305,0.0322,0.5861,-0.0737,-0.205,0.0824,0.0851,-0.0395,0.3493,-0.2403,-0.0146,0.2014,-0.0907,0.1409,0.4494,0.0354,-0.0673,-0.2652,-0.1948,-0.1766,-0.0485,-0.0668,-0.161,-0.0426,0.2122,0.5923,-0.4469,-0.0574,-0.0328,0.0299,-0.066,0.1616,-0.2096,-0.3234,0.2789,0.0794,-0.2912,-0.5011,0.0246,-0.1731,0.1057,-0.5529,-0.1642,-0.0303,-0.2343,-0.3235,-0.0891,-0.1949,-0.2504,0.8282,0.5607,-0.5873,-0.4645,-0.0422,-0.1102,0.0544,-0.2756,-0.1506,0.6356,-0.1222,0.5052,0.0898,-0.3516,0.3695,0.0202,-0.5135,-0.1833,0.118,-0.0307,-0.0567,-0.6251,0.1172,-0.0015,1.0926,0.9203,-0.0731,-0.2796,0.1842,-0.2439,0.288,0.0105,-0.1349,0.533,-0.0108,-0.396,0.2494,-0.0781,-0.0214,0.3976,-0.4183,0.0893,0.1675,0.2991,-0.0936,-0.7292,-0.1942,0.035,0.8325,0.8658,-0.448,-0.1926,0.1614,-0.2845,0.2789,-0.0464,-0.5466,1.0359,-0.0191,-0.1886,0.2359,-0.1523,-0.0816,0.1242,-0.605,0.0118,0.2268,0.1648,-0.2793,-0.3615,0.0031,-0.0242,0.8714,1.048,-0.2091,-0.3808,-0.0546,0.1966,0.1942,-0.1554,0.0769,0.6063,0.1347,-0.0517,-0.0174,-0.0565,0.2706,0.0009,-0.0942,0.0985,0.2089,-0.1275,-0.105,0.1772,-0.2251,-0.0312,0.1245,0.2713,-0.3114,-0.093,0.0833,-0.102,-0.1954,0.3155,-0.1285,-0.2383,-0.3675,0.1404,0.078,-0.1541,-0.2555,-0.0687,0.4021,0.3507,0.1193,0.4852,-0.3752,-0.0869,0.0642,0.0309,-0.0593,-0.2064,-0.1054,-0.1204,0.1614,0.1543,0.12,-0.22,-0.0433,0.243,0.0699,-0.2092,0.0831,0.112,-0.1229,0.0511,-0.1509,0.0076,-0.015,-0.2802,0.1364,0.018,0.0634,-0.046,0.1569,0.163,-0.6603,-0.0966,0.0748,0.3723,-0.1364,-0.1738,-0.1915,-0.0555,-0.3998,0.0783,0.0475,-0.2981,-0.2773,-0.054,-0.1017,0.213,-0.0643,-0.1741,-0.1656,-0.1483,0.0245,-0.1458,0.2478,0.3165,-0.2233,-0.3487,0.1475,-0.0452,0.0404,-0.1046,0.0414,0.5411,-0.2625,-0.1882,0.0125,0.0924,-0.4699,0.1168,-0.0532,-0.0977,-0.0056,0.0521,0.0092,0.4249,-0.0942,-0.1828,0.1288,0.2573,-0.1438,-0.0482,0.0543,-0.0445,0.1839,0.2158,0.1698,0.0987,-0.6078,-0.2019,0.132,-0.2455,-0.3192,-0.1437,-0.0007,0.4631,-0.1284,-0.1374,0.079,-0.7559,-0.0993,0.0509,0.1626,0.2559,-0.2452,-0.2542,-0.0856,-0.0383,-0.0996,-0.0308,0.1013,0.434,0.0407,-0.0077,0.112,0.1241,0.2021,-0.2484,0.0015,0.2957,-0.2807,-0.1305,-0.1209,-0.6431,-0.0848,-0.086,-0.0273,-0.0145,-0.0897,-0.1865,-0.0932,-0.0251,-0.1265,-0.4134,0.1403,0.0262,-0.3928,0.1692,0.1144,-0.1807,0.0816,-0.139,0.0008,0.2388,0.0716,0.2263,-0.1513,0.4116,-0.198,0.0471,-0.2189,-0.0699,-0.1518,0.0642,0.1941,-0.0271,0.2456,-0.249,0.2996,-0.1414,-0.3008,-0.2603,-0.3327,0.0146,-0.1899,0.0541,0.0266,0.0793,-0.0515,-0.1393,-0.0128,0.0571,0.1186,0.0608,-0.0833,-0.1014,-0.0893,-0.1201,0.103,0.1013,-0.0529,-0.1521,0.1382,0.0627,0.1175,0.0453,-0.2373,-0.1576,0.2281,0.091,-0.0061,-0.0318,-0.0839,-0.111,0.0958,0.0042,-0.2364,-0.0597,0.1893,0.0786,0.1329,-0.1279,0.202,0.1005,0.0604,-0.153,-0.0333,0.0262,-0.1164,0.0919,0.245,0.305,-0.0651,0.0443,-0.0772,-0.0641,0.0194,-0.143,-0.2438,0.3347,0.0032,0.0263,-0.0384,0.1517,0.1359,0.1007,0.1104,-0.091,0.283,0.5193,-0.0858,0.1376,0.1378,-0.1048,0.2425,0.1989,-0.1548,0.1189,0.0617,0.0136,0.0512,-0.077,-0.1052,-0.2315,-0.0226,-0.1162,0.1388,0.1274,0.0587,0.0029,-0.1195,0.0203,-0.2363,-0.0264,-0.0418,0.0752,0.1749,0.0516,-0.2047,-0.27,0.286,-0.1142,-0.1416,-0.1988,-0.3081,0.0882,-0.1179,-0.2021,-0.0008,0.1558,0.0655,-0.1106,-0.1574,-0.0739],[-0.5969,0.1482,-1.1605,0.6264,0.7574,0.6469,0.1693,0.6896,0.7193,-0.7054,0.9503,-0.8515,-0.5208,0.5522,-0.8625,0.9801,0.356,0.7677,-1.0363,-0.5609,0.5916,0.6933,-0.7731,-0.8195],[-0.334,1.3283,0.2064,-0.5637,-0.4009,0.6417,-0.0443,1.3814,-1.6836,-0.1354,-0.7156,1.0083,0.1272,0.4664,-1.2015,0.6467,0.5284,-0.4232,-1.2608,0.9143,0.234,-1.2994,-0.0506,0.2851,0.7001,-1.1308,0.4469,-0.4084,0.803,1.1446,0.1397,-1.1781,0.4712,0.4946,0.0835,-0.9001,-0.5449,-0.7375,0.9508,0.8959,-0.5638,0.4544,-0.6516,-0.9861,1.073,0.5208,-0.6567,0.5217,0.8339,-1.0618,0.5274,-0.4803,-0.7621,-0.9533,1.5213,-0.136,1.0297,-0.1125,-0.223,-1.1043,1.5305,-0.2877,-0.4033,0.3702,-0.6102,0.4182,-0.75,-0.8254,0.2938,0.7004,-0.519,0.7029,0.8265,0.5409,-1.1266,-0.8095,-0.2486,-0.7303,0.0921,1.3496,0.5926,-1.0103,0.3202,-0.3868,0.6748,1.053,-0.5454,-0.8982,-0.8752,0.9636,0.5078,-0.0857,-0.2001,0.9114,-0.9508,-0.4969,-0.3973,-0.7935,1.7964,-0.3113,-1.5209,0.2745,0.3297,-0.1945,0.8536,-1.2631,0.0404,-0.3285,0.4451,0.7701,0.8698,-0.2433,-0.138,1.2758,-0.9878,1.0004,-0.2336,0.2554,0.4796,-1.2218],[-0.1897,-0.3534,-0.8461,0.1974,0.9845]];
    function layer(input,w,bias,activation){
      return bias.map((biasValue,k)=>activation(input.reduce((s,n,i)=>s+n*w[i*bias.length+k],biasValue)));
    }
    const hidden=layer(features.map(n=>n/(1+mean)),a,b,Math.tanh);
    const scores=layer(hidden,u,v,Math.exp),best=Math.max(...scores);
    const confidence=best/scores.reduce((m,n)=>m+n,0);
    const layout=confidence>.84&&mean>1.5?scores.indexOf(best):4;
    // K-means on the centre of the reference. Ignore flat borders and minority highlights.
    if(points.length<70)return {layout:4,tones:[]};
    points.sort((p,q)=>p[0]+p[1]+p[2]-q[0]-q[1]-q[2]);
    let centers=[.12,.45,.82].map(k=>points[Math.floor(k*points.length)]),groups;
    for(let iter=0;iter<7;iter++){
      groups=centers.map(()=>[0,0,0,0]);
      for(const p of points){
        const dist=centers.map(g=>d2(g,p)),sum=groups[dist.indexOf(Math.min(...dist))];
        for(let k=0;k<3;k++)sum[k]+=p[k];
        sum[3]++;
      }
      centers=groups.map((s,i)=>s[3]?s.slice(0,3).map(n=>n/s[3]):centers[i]);
    }
    function tone([r,g,b]){
      const light=(r+g+b)/3;
      if(light<60)return 'închise';
      if(r-b>23&&r>=g&&g>=b-4)return light>165?'bej':'brune';
      if(g>r+12&&g>b+6)return 'verzi';
      if(b>r+19)return 'albastre';
      if(r>g+36)return 'roșiatice';
      return light>204?'deschise':light>120?'de gri deschis':'de gri închis';
    }
    const ranked=centers.map((p,i)=>({p,n:groups[i][3]})).sort((a,b)=>b.n-a.n);
    const tones=[tone(ranked[0].p)];
    for(const entry of ranked.slice(1)){
      if(entry.n>points.length*.19&&d2(entry.p,ranked[0].p)>4200&&tone(entry.p)!==tones[0]){
        tones.push(tone(entry.p));break;
      }
    }
    return {layout,tones};
  }

  // Keep the text sent to the client independent of light, shadows and
  // perspective in the reference image. Only the editor gets a visual hint.
  function offerImageHint(image){
    if(image){
      try{
        const {layout,tones}=visualStyle(image);
        const tonesText={deschise:'tonuri deschise',închise:'tonuri închise',bej:'bej',brune:'tonuri de maro',
          verzi:'tonuri de verde',albastre:'tonuri de albastru',roșiatice:'tonuri de roșu',
          'de gri deschis':'gri deschis','de gri închis':'gri închis'};
        if(tones.length===1&&tonesText[tones[0]])return 'Reper din imagine · '+tonesText[tones[0]]+'. Verifică decorul.';
        if(layout===0||layout===1)return 'În imagine predomină liniile '+(layout?'orizontale.':'verticale.');
      }catch{ /* The image may not allow pixel access. The quote remains usable. */ }
    }
    return 'Poți edita textul înainte de export.';
  }

  function offerDraft(type,rows){
    const clean=value=>String(value??'').normalize('NFC').replace(/\s+/g,' ').replace(/^[\s·,:;–—]+|[\s·,:;.–—]+$/g,'');
    const key=value=>itemKey(clean(value)).replace(/[^a-z0-9]+/g,' ').trim();
    const has=(text,value)=>{
      const part=key(value);
      if(!part)return false;
      const whole=' '+key(text)+' ';
      return whole.includes(' '+part+' ')||(/\d/.test(part)&&whole.includes(' '+part.replace(/ /g,'')+' '));
    };
    const lower=s=>s.replace(/^[A-ZĂÂÎȘȚ](?=[a-zăâîșț])/,c=>c.toLowerCase());
    const unique=list=>[...new Map(list.filter(v=>key(v)).map(v=>[key(v),v])).values()];
    const join=items=>{
      const list=unique(items);
      return list.length<2?list.join(''):list.slice(0,-1).join(', ')+' și '+list.at(-1);
    };
    const grouped=new Map();
    for(const row of rows){
      const t=typeOf(row);
      if(!grouped.has(t))grouped.set(t,[]);
      grouped.get(t).push(row);
    }
    const of=t=>grouped.get(t)||[];
    const aliases={
      'Mânere':['mâner'],'Glisiere':['glisieră'],'Balamale':['balama'],'Cuiere':['cuier'],
      'Picioare':['picior'],'Sertare':['sertar'],'Uși glisante':['ușă glisantă'],
      'Bară haine':['bară pentru haine'],'Iluminat LED':['LED'],'Blat':['blat de lucru']
    };
    function model(r,t){
      let text=clean(r.name);
      for(const label of [...(aliases[t]||[]),t]){
        const a=itemKey(label),b=itemKey(text);
        if(b===a)return '';
        if(b.startsWith(a)&&/^[\s,.:;·–—-]/.test(b.slice(a.length))){
          text=clean(text.slice(label.length).replace(/^[\s:·–—-]+/,''));
        }
      }
      if([t,...(aliases[t]||[])].some(label=>key(label)===key(text)))return '';
      return text.replace(/\bhafele\b/gi,'Häfele').replace(/\bblum\b/gi,'Blum').replace(/\bhettich\b/gi,'Hettich');
    }
    const dimension=value=>{
      const s=clean(value);
      return /^\d+(?:[.,]\d+)?\s*mm$/i.test(s)||/^\d+(?:[.,]\d+)?$/.test(s)?
        s.replace(/\s*mm$/i,'').replace('.',',')+' mm':s;
    };
    function decor(r,t){
      const label=model(r,t).replace(/^decor[\s:]+/i,''),code=clean(palCode(r));
      if(!code)return label;
      if(key(label).replace(/ /g,'')===key(code).replace(/ /g,''))return code;
      if(has(label,code))return label;
      if(!label||has(code,label))return code;
      return label+' ('+code+')';
    }
    const boardNames=[['PAL','PAL'],['MDF','MDF'],['Placaj','placaj']].filter(([t])=>of(t).length);
    function material([t,label]){
      const items=of(t);
      const thicknesses=new Set(items.map(r=>dimension(r.thickness)));
      const common=thicknesses.size===1?dimension(items[0].thickness):'';
      const specs=unique(items.map(r=>{
        const finish=decor(r,t),mm=dimension(r.thickness);
        return !common&&mm&&!has(finish,mm)?[finish,mm].filter(Boolean).join(' '):finish;
      }));
      const thick=common&&!specs.some(s=>has(s,common))?' de '+common:'';
      const base=label+thick;
      if(!specs.length)return base;
      const thicknessOnly=items.every(r=>!model(r,t)&&!palCode(r));
      if(boardNames.length===1&&!thicknessOnly&&t==='PAL'&&thicknesses.size===1&&items.every(r=>palCode(r)||!/^melaminat\b/i.test(model(r,t)))){
        return base+(specs.length>1?', în decorurile ':', decor ')+join(specs);
      }
      return base+' ('+join(specs.map(s=>s.replace(/[()]/g,'')))+')';
    }
    const names={'Bucătărie':'Mobilier de bucătărie','Dormitor':'Mobilier pentru dormitor',
      'Sufragerie':'Mobilier pentru sufragerie','Altele':'Mobilier'};
    const plates=join(boardNames.map(material));
    const intro=(names[type]||clean(type)||'Mobilier')+' la comandă'+(plates?' din '+plates:'');
    const lines=[intro];
    function fronts(row){
      const [code,process,finish,...shade]=clean(row.name).replace(/^MDF\s+Nett Front\s*/i,'').split(/\s*·\s*/);
      const treatment={'vopsit':'vopsit','infoliat':'înfoliat','electrostatic':'vopsit electrostatic'}[key(process)]||process;
      return ['Nett Front din MDF'+(treatment?' '+treatment:''),code?'model '+code:'',finish?'finisaj '+finish:'',...shade].filter(Boolean).join(', ');
    }
    for(const front of unique(of('Nett Front').map(fronts)))lines.push('Fronturi '+front);
    for(const t of ['Blat','Panou antistropi']){
      const descriptions=of(t).map(r=>{
        const title=t==='Blat'?(type==='Masă'?'Blat':'Blat de lucru'):t;
        const finish=decor(r,t),mm=dimension(r.thickness);
        const openings=clean(r.cutout).replace(/^decupaj(?:e)?\s+(?:pentru\s+)?/i,'');
        const cuts=/^(?:nu|fara|fara decupaje|0|-)$/.test(itemKey(openings))?'':join(openings.split(/[,;]+/).map(s=>lower(clean(s))));
        return title+(mm&&!has(finish,mm)?' de '+mm:'')+(finish?', decor '+finish:'')+(cuts?', cu decupaje pentru '+cuts:'');
      });
      lines.push(...unique(descriptions));
    }
    function fitting(r,t){
      let label=model(r,t);
      const color=clean(r.color),ext=clean(r.extension);
      let close=clean(r.closing);
      // Older items sometimes include the mechanism in the model as well.
      const suffix=label.match(/(?:^|\s)(?:cu\s+)?(amortizare|soft[- ]close|push(?:[- ]to[- ]open)?)$/i);
      if(suffix&&['Glisiere','Balamale','Sertare','Uși glisante'].includes(t)){
        close=close||suffix[1];
        const same=(a,b)=>a===b||[['amortizare','soft close','inchidere amortizata'],['push','push to open']].some(group=>group.includes(a)&&group.includes(b));
        if(same(key(close.replace(/^cu\s+/i,'')),key(suffix[1])))label=label.slice(0,suffix.index).trim();
      }
      const features=[];
      if(ext&&!has(label,ext)){
        const travel={totala:'extragere totală',partiala:'extragere parțială'}[key(ext)];
        features.push(travel||ext.replace(/^cu\s+/i,''));
      }
      const closing=key(close.replace(/^cu\s+/i,''));
      const action={amortizare:'amortizare','inchidere amortizata':'amortizare','soft close':'amortizare',
        push:'deschidere prin apăsare','push to open':'deschidere prin apăsare',standard:'închidere standard'}[closing];
      if(close&&!has(label,close)&&!has(label,action)){
        features.push(action||close.replace(/^cu\s+/i,''));
      }
      if(t==='Picioare')label=({metal:'metalice',lemn:'din lemn',plastic:'din plastic',aluminiu:'din aluminiu'})[key(label)]||label;
      if(color){
        const shade=key(color).split(' ')[0];
        const sameShade={negre:'negru',albe:'alb',aurii:'auriu',argintii:'argintiu',cromate:'crom'};
        const last=key(label).split(' ').at(-1);
        if(sameShade[last]===shade||last===shade&&/^(alb|negru|gri|auriu|argintiu|crom|bronz)$/.test(last)&&key(color)!==shade)label=label.replace(/(?:^|\s)\S+$/,'');
      }
      if(color&&!has(label,color)){
        const shade=lower(color);
        features.push(/^finisaj\b/i.test(shade)?shade:'finisaj '+shade);
      }
      if(t==='Sticlă / oglindă')label=lower(label);
      if(features.length&&/^cu\s+/i.test(label))return label+' și '+join(features);
      return [label,features.length?'cu '+join(features):''].filter(Boolean).join(' ');
    }
    const parts=[];
    for(const t of ['Mânere','Balamale','Glisiere','Sertare','Uși glisante','Sistem de ridicare','Bară haine','Cuiere','Picioare','Sticlă / oglindă']){
      const group=of(t);if(!group.length)continue;
      const label=t==='Bară haine'?'bară pentru haine':t.toLowerCase();
      const specs=unique(group.map(r=>fitting(r,t)));
      if(t==='Picioare'&&!specs.length&&type!=='Masă')continue;
      if(t==='Sticlă / oglindă'&&specs.length&&specs.every(s=>/^(sticla|oglinda)\b/.test(key(s))))parts.push(join(specs));
      else if(specs.length>1)parts.push(label+' ('+join(specs)+')');
      else parts.push([label,...specs].join(' '));
    }
    if(parts.length){
      const combined=join(parts);
      if(combined.length<=105&&parts.every(p=>!p.includes(' și ')||parts.length===1))lines.push('Include '+combined);
      else lines.push(...parts.map(s=>s[0].toLocaleUpperCase('ro')+s.slice(1)));
    }
    for(const led of unique(of('Iluminat LED').map(r=>{
      const name=model(r,'Iluminat LED'),color=clean(r.color);
      return 'Iluminat LED'+(name?' '+name:'')+(color&&!has(name,color)?' ('+color+')':'');
    })))lines.push(led);
    return lines.map(line=>clean(line)+'.').join('\n');
  }

  async function offerDialog(){
    const id=doc.id;
    let image=null;
    const data=summary();
    if(data.bad||data.invalid||!data.used.length||get('offer').disabled)return;
    const button=get('offer'),photo=get('photo');
    if(!photo.hidden&&photo.complete&&photo.naturalWidth)image=photo;
    else{
      button.disabled=true;
      try{image=await referenceImage(id);}catch{}
      finally{if(doc?.id===id&&!inGallery)totals();}
    }
    if(doc?.id!==id||inGallery||get('dialog').open)return;
    const {used,bad,total,invalid}=summary();
    if(invalid||bad||!used.length)return;
    const proposal=offerDraft(doc.type,used);
    const entries=doc.offerRows?.length?doc.offerRows.map(r=>({...r})):[{description:'',amount:''}];
    const auto=!!image&&entries.length===1&&!entries[0].description.trim()&&!doc.offerRows?.length;
    if(auto)entries[0].description=proposal;
    openDialog('Ofertă de preț',`<div class="dv-offer">
      <div class="dv-brief">
        <div class="dv-offer-sum"><span>Total cu manoperă<strong>${money(total)} lei</strong></span>
          <span>Data emiterii<b data-dv="stamp"></b></span></div>
        <div class="dv-assist">
          <div><b data-dv="suggestion"></b><small data-dv="aiHelp"></small></div>
          <button type="button" data-dv="suggest">Completează</button>
        </div>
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
    const suggestion=get('suggestion'),suggest=get('suggest');
    suggestion.textContent='Descriere din deviz';
    get('aiHelp').textContent=offerImageHint(image);
    if(image){
      const look=document.createElement('button');look.className='dv-mini';look.type='button';
      look.setAttribute('aria-label','Mărește imaginea');look.onclick=showLarge;
      look.innerHTML='<img alt="Mobilier">';look.firstChild.src=displayUrl;
      suggestion.parentNode.before(look);
    }
    suggest.textContent=entries[0].description?'Refă descrierea':'Completează';
    suggest.onclick=()=>{
      if(busy)return;
      if(entries[0].description.trim()&&!confirm('Înlocuiești prima descriere cu propunerea pentru întregul deviz?'))return;
      entries[0].description=proposal;
      host.querySelector('textarea').value=proposal;
      suggest.textContent='Refă descrierea';page=0;persist();refresh();
    };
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
      suggest.parentElement.hidden=entries.length!==1;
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
      cancelAnimationFrame(frame);
      if(e.target.tagName==='TEXTAREA')frame=requestAnimationFrame(refresh);
      else refresh();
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
      if(!doc.offerRows?.length)persist();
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

  async function referenceImage(id){
    const shown=album?.id===id?album.active:framesFrom(await mediaStore(id,frameKeys)).active;
    if(!shown)return null;
    const url=URL.createObjectURL(shown.blob);
    try{
      const image=new Image();image.src=url;await image.decode();
      return image;
    }finally{URL.revokeObjectURL(url);}
  }
  async function download(){
    const {used,bad,total,minimum,base,hourly,percent,labor,invalid}=summary();
    if(!used.length||bad||invalid)return;
    const snapshot=JSON.parse(JSON.stringify({title:doc.title.trim()||'Deviz fără nume',type:doc.type,rows:used}));
    const button=get('pdf'),id=doc.id;
    button.disabled=true;
    const canvas=document.createElement('canvas');
    try{
      const pdf=await PDFLib.PDFDocument.create();
      pdf.setTitle(displayName(snapshot));
      let ref;
      try{ref=await referenceImage(id);}
      catch{if(!confirm('Nu am putut citi fotografia. Continui exportul fără ea?'))return;}
      const pictureHeight=ref?Math.min(216,Math.max(124,Math.round(527*ref.naturalHeight/ref.naturalWidth))):0;
      const gap=ref?pictureHeight+14:0;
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
      let space=capacity-gap;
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
        const offset=page?0:gap;
        if(offset){
          const k=Math.min(527/ref.naturalWidth,pictureHeight/ref.naturalHeight);
          const w=ref.naturalWidth*k,h=ref.naturalHeight*k;
          ctx.fillStyle='#f3f6f9';ctx.fillRect(34,119,527,pictureHeight);
          ctx.drawImage(ref,34+(527-w)/2,119+(pictureHeight-h)/2,w,h);
        }
        ctx.save();ctx.translate(0,offset);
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
            for(const [v,x,w] of [[r.qty.replace('.',','),344,55],[r.unit,389,41],[money(r.front?frontBani(r.front,1000):decimal(r.price,2)),469,76],[money(calculate(r).sum),552,80]])print(v,x,y+height/2+4,10,x===552,true,'#193550',w);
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
        ctx.restore();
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
  let syncRefreshTimer;
  const localWorkPending=()=>Boolean(savingPhoto||storage.writing||initialized&&get('status').classList.contains('warn'));
  function workspaceSettled(){
    if(!localWorkPending())requestAnimationFrame(()=>window.dispatchEvent(new Event('atelier-workspace-settled')));
  }
  window.addEventListener('atelier-estimate-storage',workspaceSettled);
  window.addEventListener('beforeunload',event=>{
    if(localWorkPending()){
      storage.flush?.().catch(()=>{});
      event.preventDefault();event.returnValue='';
    }
  });
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden&&storage.writing)storage.flush().catch(()=>{});
  });
  const sync=window.atelierEstimates=window.createEstimateSync?.({
    readList:loadList,files:mediaStore,storage,light,restoreLight,frameKeys,framesFrom,framePatch,key,
    editing:()=>localWorkPending()||!panel.hidden&&!inGallery,
    view:id=>!!(doc?.id===id&&!inGallery&&!panel.hidden),
    changed(){
      clearTimeout(syncRefreshTimer);
      syncRefreshTimer=setTimeout(()=>{
        if(initialized&&inGallery&&!panel.hidden)library(true);
      },120);
    },
    validate(item,id){
      if(!item||item.id!==id||typeof item.title!=='string'||!Object.hasOwn(templates,item.type)||!Array.isArray(item.rows))return false;
      if(item.links&&(!Array.isArray(item.links)||item.links.some(l=>!l?.id||!['note','project'].includes(l.type))))return false;
      try{summary(item);return true;}catch{return false;}
    },
    status({text,error,notice,connected,busy,pending}){
      if(!initialized)return;
      const label=get('cloudLabel');
      label.textContent=notice&&!error&&!pending?notice:text;
      label.dataset.state=error?'error':connected&&!pending&&!busy&&navigator.onLine!==false?'ok':'local';
      if(!get('status').classList.contains('warn'))get('status').textContent=text;
    }
  });


  // A different signed-in account must not inherit the open estimate or its dialogs.
  window.addEventListener('atelier-estimates-account',()=>{
    if(!initialized||!sync||!window.atelierEstimateAccount?.()?.uid)return;
    let available=false;
    try{available=!doc||sync.allowed(doc.id);}catch{storageError=true;}
    if(!available){
      resumeId=null;linkRevision++;
      if(!inGallery){
        if(get('large').open)get('large').close();
        if(get('dialog').open)get('dialog').close();
        document.querySelector('#atelierModels[open] [data-close]')?.click();
        releaseReference();inGallery=true;
        get('work').hidden=true;get('gallery').hidden=false;
        get('status').classList.remove('warn');
      }
      doc=null;saved=null;
    }
    if(inGallery&&!panel.hidden)library(true);
  });

  nav.addEventListener('click',()=>{
    for(const el of [document.querySelector('#projectManagerView>.project-manager-content'),...['workspaceNotes','workspaceInventory','workspaceHandles','workspaceAbout'].map(byId)])el.hidden=true;
    otherNavs.forEach(n=>n.removeAttribute('aria-current'));
    nav.setAttribute('aria-current','page');panel.hidden=false;
    document.title='Devizele mele | La-Tâmplar';
    window.atelierNotes?.manager?.suspendPreviews?.(true);
    window.dispatchEvent(new CustomEvent('atelier-notes-inactive'));
    if(!initialized){mount();initialized=true;}
    if(!storage.ready&&storage.startup){
      get('saved').textContent='Se încarcă devizele…';
      get('new').disabled=true;
      storage.startup.then(()=>{
        get('new').disabled=false;
        if(!panel.hidden&&inGallery)library();
      });
      return;
    }
    if(resumeId){
      const previous=loadList().find(record=>record.item.id===resumeId);
      resumeId=null;
      if(previous){
        select(previous);get('status').textContent='Salvat pe acest dispozitiv';
        enterEstimate();return;
      }
    }
    library();
  });
  for(const n of [...otherNavs,...['backToProjects','pmNewProject','pmImportProject'].map(byId)])n?.addEventListener('click',()=>{
    if(initialized&&!panel.hidden){
      releaseReference();get('saved').replaceChildren();inGallery=true;
      sync?.refresh();
    }
    const wasVisible=!panel.hidden;panel.hidden=true;nav.removeAttribute('aria-current');if(wasVisible)workspaceSettled();
  },{capture:true});

})();