(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const panel = byId('workspaceEstimates'), nav = byId('workspaceEstimatesNav');
  const base = new URL('./', document.currentScript.src);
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
  const keywords = {'Picioare':'picior','Mânere':'mâner','Glisiere':'glisier','Balamale':'balama','Cant ABS':'cant'};
  const units = ['buc','placă','m²','m','colac','set','pereche','pachet','kg','l','oră'];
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
  const line = (name='') => ({name,unit:name==='Cant ABS'||name==='Bară haine'?'m':'buc',qty:'',price:''});
  function create(type,title){
    const rows = templates[type].map(name=>line(name));
    return {id:freshId(),type,title:title.trim(),rows:rows.length?rows:[line()]};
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

  // Keep all factors until the final rounding to bani, including fractional m² and a four-decimal BT rate.
  function frontBani(f,q){
    const numerator=BigInt(f.euro)*BigInt(q)*BigInt(f.rate)*BigInt(10000+f.vat);
    return Number((numerator+500000000n)/1000000000n);
  }
  function frontInfo(f){
    return f.mm+' mm · '+(f.both?'2 fețe':'1 față')+' · '+f.euro+' €/m² · curs '+(f.rate/10000).toFixed(4).replace('.',',')+
      (f.vat?' · TVA '+String(f.vat/100).replace('.',',')+'%':' · fără TVA');
  }
  function frontDialog(i,range=''){
    const current=doc.rows[i], prior=range?null:current?.front;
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
        <label>Curs BT (lei / €)<input name="rate" inputmode="decimal" maxlength="8" placeholder="Curs vânzare" required></label>
        <label>TVA (%)<input name="vat" inputmode="decimal" maxlength="5" placeholder="Fără TVA"></label>
      </div>
      <div class="nf-quote" role="status"><span data-dv="formula"></span><strong data-dv="amount"></strong></div>
      <small>Lista din 06.04.2026 · uși standard, fără transport sau prelucrări speciale. Introdu cursul de vânzare BT din ziua proformei. Tarifele sunt fără TVA.</small>
      <button class="dv-primary" type="submit">${prior?'Actualizează':'Adaugă în deviz'}</button>
    </form>`);
    const form=get('body').querySelector('form');
    const {query,model,finish,shade,code,area,sides,rate,vat}=form.elements;
    const submit=form.querySelector('button');
    area.value=prior||current?.unit==='m²'?current.qty:'';
    rate.value=previous?String(previous.rate/10000).replace('.',','):'';
    vat.value=previous?.vat?String(previous.vat/100).replace('.',','):'';
    code.value=prior?.custom||'';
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
      const f={model:model.value,finish:finish.value,shade:shade.value,custom:custom?code.value.trim():'',mm,both,euro,rate:fx,vat:tax};
      formula.textContent=mm+' mm · '+euro+' €/m²'+(q?' × '+area.value+' m² = '+(euro*q/1000).toLocaleString('ro-RO',{maximumFractionDigits:3})+' € fără TVA':'');
      if(custom&&!/\d/.test(f.custom)){amount.textContent='Introdu codul culorii.';return;}
      if(!q){amount.textContent='Introdu m² (max. 3 zecimale).';return;}
      if(!fx||fx>=1000000){amount.textContent='Introdu cursul BT (max. 4 zecimale).';return;}
      if(tax==null||tax>10000){amount.textContent='TVA între 0 și 100%.';return;}
      amount.textContent=money(frontBani(f,q))+' lei '+(tax?'cu TVA':'fără TVA');
      submit.disabled=false;
      const color=palettes[column][index]+(custom?' '+f.custom:'');
      const title='MDF Nett Front '+model.value+' · '+finishes[finish.value][0]+' · '+color;
      return {...line(title),front:f,qty:area.value,unit:'m²',price:(frontBani(f,1000)/100).toFixed(2).replace('.',',')};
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

  const categories=[
    ['pal','PAL','M3 8l9-5 9 5-9 5zM3 12l9 5 9-5M3 16l9 5 9-5'],
    ['mdf','MDF și fronturi','M4 3h16v18H4zM12 3v18M9 10v4m6-4v4'],
    ['sheet','Plăci, cant și blaturi','M3 6h18v12H3zM3 14h18'],
    ['hardware','Feronerie și accesorii','M4 9h16v4H4zM6 13v4m12-4v4'],
    ['other','Alte materiale și servicii','M4 5h16M4 12h16M4 19h16']
  ];
  function category(r){
    if(r.front)return 'mdf';
    if(r.kind&&categories.some(([id])=>id===r.kind))return r.kind;
    if(/^pal\b/i.test(r.name.trim()))return 'pal';
    if(/^mdf\b/i.test(r.name.trim()))return 'mdf';
    if(/^(hdf|cant|blat|plac[ăa])\b/i.test(r.name.trim()))return 'sheet';
    if(/^(picior|picioare|mâner|maner|balama|glisier|sertar|bară|prinderi)/i.test(r.name.trim()))return 'hardware';
    return 'other';
  }
  function isPal(r){return category(r)==='pal';}
  function isMdf(r){return category(r)==='mdf';}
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
  function focusRow(index,field=''){
    const row=get('rows').querySelector('[data-index="'+index+'"]');
    row.closest('details').open=true;
    row.scrollIntoView({block:'nearest'});
    const target=row.querySelector('[data-field="'+field+'"]');
    if(target){target.focus({preventScroll:true});target.select?.();}
  }
  function addLine(name){
    const row=line(name);
    if(name)row.kind=category(row);
    if(row.kind==='pal')row.unit='placă';
    doc.rows.push(row);
    save();render();focusRow(doc.rows.length-1,'name');
  }
  function rowActions(i){
    const r=doc.rows[i];
    openDialog('Opțiuni material','<div class="dv-options"><p>'+escape(r.name||'Material')+
      (isPal(r)&&palCode(r)?' · '+escape(palCode(r)):'')+'</p>'+
      '<button data-dv="duplicate">'+icon('copy')+'Duplică poziția</button>'+
      '<button data-dv="remove">'+icon('remove')+'Elimină poziția</button></div>');
    get('duplicate').onclick=()=>{
      const copy=JSON.parse(JSON.stringify(r));
      doc.rows.splice(i+1,0,copy);
      get('dialog').close();save();render();focusRow(i+1,'qty');
    };
    get('remove').onclick=()=>{
      if(!confirm('Elimini această poziție din deviz?'))return;
      doc.rows.splice(i,1);get('dialog').close();save();render();
    };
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
    if(!r.qty.trim()&&!r.price.trim())return isPal(r)&&(palCode(r).trim()||r.use?.trim())?{bad:true}:{skip:true};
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
    get('label').textContent=bad?'Subtotal':minimum?'Total estimat':'Total materiale';
    get('hint').textContent=bad?'Completează pozițiile marcate înainte de export.':
      !used.length?'Completează doar materialele folosite.':minimum?'Include prețuri „de la”. Verifică variantele la furnizor.':used.length===1?'1 material calculat':used.length+' materiale calculate';
    get('hint').classList.toggle('warn',!!bad);

    if(!bad&&used.some(r=>r.front&&!r.front.vat))get('hint').textContent+=' Ușile fără TVA sunt incluse la prețul net.';
    for(const g of sections(doc.rows)){
      const el=get('rows').querySelector('[data-group="'+g.id+'"] .dv-sub');
      if(!el)continue;
      el.textContent=(g.bad?g.bad+' de completat · ':'')+money(g.sum)+' lei';
      el.classList.toggle('warn',!!g.bad);
    }
    get('pdf').disabled=!!bad||!used.length;
  }
  function rowState(el,r){
    const result=calculate(r);
    el.querySelector('output').textContent=result.bad?'Incomplet':result.skip?'—':money(result.sum);
    el.classList.toggle('incomplete',!!result.bad);
    for(const k of ['name','qty','price']){
      const input=el.querySelector('[data-field="'+k+'"]');
      if(input)input.setAttribute('aria-invalid',String(!!result.bad&&(k==='name'?!r.name.trim():k==='qty'?!decimal(r.qty,3):decimal(r.price,2)===null)));
    }
    const info=el.querySelector('small');
    el.querySelector('.dv-pal').hidden=!isPal(r);
    el.querySelector('.dv-mdf').hidden=!isMdf(r)||!!r.front;
    info.textContent=r.front?frontInfo(r.front):r.source?r.source.shop+' · '+(r.source.minimum?'de la · ':'')+availability(r.source):r.price?'Preț manual':'';
  }
  function rowMarkup(r,i){
    const label=' · rândul '+(i+1);
    const input=(k,name,placeholder,attrs='')=>'<input data-field="'+k+'" aria-label="'+name+label+'" placeholder="'+placeholder+'" value="'+escape(r[k]||'')+'" '+attrs+'>';
    const numeric='inputmode="decimal" maxlength="10"';
    return '<div class="dv-line" data-index="'+i+'"><div class="dv-name">'+(r.front?
      '<button type="button" class="nf-edit" data-action="front">'+escape(r.name)+'</button>':
      '<textarea rows="1" data-field="name" aria-label="Material'+label+'" maxlength="115" placeholder="Denumire material">'+escape(r.name)+'</textarea>')+
      '<button type="button" data-action="pick" aria-label="Alege din catalog'+label+'" title="Alege din catalog">'+icon('search')+'</button>'+
      '<div class="dv-pal" hidden><label>Cod culoare<input data-field="pal" maxlength="40" placeholder="Ex. U222 ST9" value="'+escape(palCode(r))+'"></label>'+
      '<label>Utilizare'+input('use','Utilizare','Ex. carcase','maxlength="55"')+'</label></div>'+
      '<div class="dv-mdf" hidden><button type="button" data-action="board">MDF PAL</button><button type="button" data-action="front">MDF Nett Front</button></div>'+
      '<small></small></div>'+
      '<label class="dv-num"><span>Unitate</span><select data-field="unit" '+(r.front?'disabled ':'')+'aria-label="Unitate'+label+'">'+units.map(u=>option(u,u,r.unit===u)).join('')+'</select></label>'+
      '<label class="dv-num"><span>Cantitate</span>'+input('qty','Cantitate','—',numeric)+'</label>'+
      '<label class="dv-num"><span>Lei / UM</span>'+input('price','Preț unitar','—',numeric+(r.front?' readonly':''))+'</label>'+
      '<output></output><button type="button" data-action="options" aria-label="Opțiuni material'+label+'" title="Duplică sau elimină">'+icon('more')+'</button></div>';
  }
  function render(){
    get('title').value=doc.title;
    get('type').innerHTML=furnitureIcon(doc.type)+escape(doc.type);
    get('title').title=displayName(doc);
    const container=get('rows');
    const closed=new Set(Array.from(container.querySelectorAll('details:not([open])'),el=>el.dataset.group));
    if(container.dataset.doc!==doc.id)closed.clear();
    container.dataset.doc=doc.id;
    container.innerHTML=sections(doc.rows).map(g=>
      '<details class="dv-group" data-group="'+g.id+'" '+(closed.has(g.id)?'':'open')+'>'+
      '<summary><svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+g.path+'"/></svg>'+g.name+
      '<span class="dv-count">'+g.entries.length+'</span><span class="dv-sub"></span>'+icon('arrow')+'</summary>'+
      '<div class="dv-columns"><span>Material</span><span>U.M.</span><span>Cantitate</span><span>Lei / UM</span><span>Total lei</span></div>'+
      g.entries.map(i=>rowMarkup(doc.rows[i],i)).join('')+'</details>'
    ).join('')||'<p class="dv-empty">Adaugă primul material din bara de mai sus.</p>';
    container.querySelectorAll('.dv-line').forEach(el=>rowState(el,doc.rows[el.dataset.index]));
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
          <button data-dv="pal" aria-label="Adaugă model PAL">${icon('add')}PAL</button>
          <button data-dv="mdf" aria-label="Adaugă MDF">${icon('add')}MDF</button>
          <button data-dv="front">${icon('add')}Uși Nett Front</button>
          <button data-dv="add">${icon('add')}Material</button>
          <button data-dv="catalog">${icon('search')}Catalog de prețuri</button>
        </div>
        <div class="dv-info"><span data-dv="hint"></span></div>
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
    get('pal').onclick=()=>addLine('PAL');
    get('mdf').onclick=()=>addLine('MDF');
    get('add').onclick=()=>addLine('');
    get('catalog').onclick=()=>picker(-1);
    get('front').onclick=()=>frontDialog(-1);
    get('rows').onkeydown=e=>{
      if(e.key==='Enter'&&e.target.dataset.field==='name'&&!e.isComposing){
        e.preventDefault();e.target.closest('.dv-line').querySelector('[data-field=qty]').focus();
      }
    };
    get('rows').oninput=e=>{
      const el=e.target.closest('.dv-line'),k=e.target.dataset.field;
      if(!el||!k)return;
      const r=doc.rows[el.dataset.index];
      if(k==='price'&&r.front)return;
      if(k==='name'&&!r.kind&&category(r)!=='other')r.kind=category(r);
      if(k==='name'&&isPal(r)&&r.pal==null)r.pal=palCode(r);
      if(k==='name')e.target.value=e.target.value.replace(/[\r\n]+/g,' ');
      r[k]=e.target.value;
      if(k==='unit'&&r.source){
        r.price='';
        el.querySelector('[data-field=price]').value='';
      }
      if(k!=='qty'&&k!=='use'&&(k!=='pal'||r.pal!==palCode({name:r.name,source:r.source}))){
        if(r.source&&isPal(r)&&r.pal==null)r.pal=palCode(r);
        delete r.source;
      }
      if(k==='name'&&category(r)!==el.closest('details').dataset.group){
        const pos=e.target.selectionStart;
        const index=el.dataset.index;
        save();render();focusRow(index,'name');
        get('rows').querySelector('[data-index="'+index+'"] [data-field=name]').setSelectionRange(pos,pos);
        return;
      }
      rowState(el,r);totals();save();
    };
    get('rows').onclick=e=>{
      const b=e.target.closest('button');
      if(!b)return;
      const i=Number(b.closest('.dv-line').dataset.index);
      if(b.dataset.action==='front')return frontDialog(i);
      if(b.dataset.action==='board')return picker(i,'MDF');
      if(b.dataset.action==='pick')return picker(i);
      if(b.dataset.action==='options')rowActions(i);
    };
    get('pdf').onclick=download;
    render();
  }
  function openDialog(heading,html){
    byId('dv-heading').textContent=heading;
    get('body').innerHTML=html;
    get('dialog').showModal();get('dialog').scrollTop=0;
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
    loadMoreMilca();
    const boardsReady=loadBoards();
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
        readSection(category,html);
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
      'Milca · '+verified+' din '+milca.length+' articole de bază verificate recent. MatHaus · prețuri orientative.';
    await boardsReady;updating=false;showProducts();
  }
  // Milca's public category pages are read only when requested. Store small numeric records, never HTML.
  const milcaSections={
    'manere':'Mânere','picioare-si-nivelatoare':'Picioare','balamale-mobila':'Balamale','sertare-si-glisiere':'Sertare și glisiere',
    'blum-64':'Blum','butoni-mobila':'Butoni','cosuri-jolly':'Coșuri Jolly','cosuri-gunoi':'Coșuri de gunoi',
    'scurgatoare-si-picuratoare':'Scurgătoare','accesorii-bucatarie':'Accesorii bucătărie','plinta-si-inaltator-blat':'Plinte și înălțătoare',
    'accesorii-dressing':'Dressing','iale-si-inchideri':'Închideri','extensie-masa':'Extensii masă',
    'sisteme-suspendare-corpuri-placi':'Suspendare','suruburi-si-holsuruburi':'Șuruburi','rotile':'Rotile',
    'agatatori-cuier':'Cuiere','birotica':'Birotică','grila-aerisire':'Grile de aerisire'
  };
  const milcaPending=new Set(),milcaDone=new Set();
  let extra=[],boardItems=[],boardError=false,productLimit=36;
  const cachedSection='atelier:catalog-milca:';
  function loadMoreMilca(){
    if(extra.length)return;
    for(const category of Object.keys(milcaSections)){
      try{
        const list=JSON.parse(localStorage.getItem(cachedSection+category)||'[]');
        extra.push(...list.filter(p=>p.category===category&&p.shop==='Milca'&&valid(p,'Milca')));
      }catch{}
    }
  }
  async function fetchSection(category){
    if(!Object.hasOwn(milcaSections,category)||milcaPending.has(category)||milcaDone.has(category)||!navigator.onLine)return;
    milcaPending.add(category);showProducts();
    try{
      const html=await request('https://www.milca.ro/'+category);
      readSection(category,html);
    }catch{/* Leave any previously confirmed prices in place. */}
    finally{milcaPending.delete(category);showProducts();}
  }
  async function loadBoards(){
    try{
      const {asOf,sources,boards}=JSON.parse(await request(new URL('panouri.json',base)));
      const products=[];
      for(const [kind,brand,dims,body,code,type,bani,page,age,verified] of boards){
        const url=sources[page];
        if(!['PAL','MDF'].includes(kind)||!url?.startsWith('https://mathaus.ro/c/')||
          !(bani===null||Number.isSafeInteger(bani)&&bani>0&&bani<100000000))continue;
        const name=[kind,brand,body].filter(Boolean).join(' ')+' · '+dims;
        products.push({kind,brand,dims,code,type,name,bani,unit:'buc',url,shop:'MatHaus',date:verified||asOf,age,listing:true});
      }
      boardItems=products;boardError=!products.length;
    }catch{boardError=!boardItems.length;}
    showProducts();
  }
  function baseBoard(p){
    if(p.shop!=='MatHaus'||!/^PAL |^MDF /.test(p.name))return p;
    const kind=p.name.slice(0,3),dims=p.name.split(' · ').at(-1);
    const brand=['egger','kastamonu','kronospan','yildiz'].find(b=>p.url.includes(b));
    return {...p,kind,brand:brand?brand[0].toUpperCase()+brand.slice(1):"SM'art",dims,code:palCode(p),type:kind==='MDF'?'Simplu':'Melaminat'};
  }
  function allProducts(){
    const items=catalog.map(baseBoard);
    const bySku=new Map(items.filter(p=>p.sku).map(p=>[p.sku,p]));
    for(const p of extra){
      const base=bySku.get(p.sku);
      if(!base){items.push(p);bySku.set(p.sku,p);}
      else if(p.date>base.date&&base.url===p.url)Object.assign(base,{bani:p.bani,date:p.date,minimum:p.minimum});
    }
    return items.concat(boardItems);
  }
  function availability(p){
    if(p.bani===null||p.manualRequired)return 'Preț manual';
    if(p.listing)return p.age>30?'Preț mai vechi · verifică':'Preț orientativ · '+date(p.date);
    return date(p.date);
  }

  function readSection(category,html){
      const result=[];
      for(const block of html.split('data-Gomag=\'').slice(1)){
        const end=block.indexOf("'");
        if(end<0||end>1000||!block.slice(0,end).includes('"Lei_final_price"'))continue;
        const sku=block.slice(end,end+200).match(/data-product-id="(\d+)"/)?.[1];
        const link=block.slice(end,end+1500).match(/href="(https:\/\/www\.milca\.ro\/[^"]+)"[^>]*aria-label="([^"]+)"/);
        const price=JSON.parse(block.slice(0,end)).Lei_final_price;
        if(!sku||!link||!/^\d{1,6}\.\d{2}$/.test(price))continue;
        const name=link[2].replace(/&amp;/g,'&').replace(/&quot;/g,'"').slice(0,115);
        const row={shop:'Milca',sku,url:link[1],category,name,unit:/\bset\b/i.test(name)?'set':'buc',
          minimum:/de\s+la\s+\d/i.test(block.replace(/<[^>]+>/g,' ')),bani:Number(price.replace('.','')),
          date:new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Bucharest'}).format(new Date())};
        if(valid(row,'Milca'))result.push(row);
      }
      if(result.length){
        extra=extra.filter(p=>p.category!==category).concat(result);
        milcaDone.add(category);
        try{localStorage.setItem(cachedSection+category,JSON.stringify(result));}catch{}
      }
  }

  let listed=[];
  function picker(i,filter){
    selected=i;
    const r=doc.rows[i];
    const tab=filter||(r&&isMdf(r)?'MDF':r&&isPal(r)?'PAL':r&&category(r)==='hardware'?'Milca':'');
    openDialog('Catalog de prețuri',`<div class="dv-catalog">
      <div class="dv-tabs">${['','PAL','MDF','Milca'].map(t=>'<button data-tab="'+t+'">'+(t||'Toate')+'</button>').join('')}</div>
      <div data-dv="doors" hidden><span>Uși Nett Front · €/m²</span>
        <button data-range="wrap">Înfoliat</button><button data-range="paint">Vopsit</button><button data-range="powder">Electrostatic</button></div>
      <div class="dv-filter">
        <input type="search" data-dv="search" placeholder="Cod, culoare sau material…" aria-label="Caută material">
        <select aria-label="Furnizor" data-dv="supplier"><option value="">Toți furnizorii</option><option>Milca</option><option>MatHaus</option></select>
        <select aria-label="Categorie Milca" data-dv="section" hidden>${option('','Toate încărcate',true)+Object.entries(milcaSections).map(([v,n])=>option(v,n,false)).join('')}</select>
      </div>
      <div class="dv-criteria" data-dv="facets" hidden>
        <select data-dv="brand" aria-label="Producător"></select><select data-dv="typeFilter" aria-label="Tip placă"></select><select data-dv="size" aria-label="Grosime"></select>
      </div>
      <p data-dv="check"></p><div data-dv="products"></div>
      <small data-dv="notice"></small>
    </div>`);
    const search=get('search'),supplier=get('supplier'),section=get('section');
    loadMoreMilca();
    function reset(){
      productLimit=36;get('products').scrollTop=0;showProducts();
    }
    function openTab(t){
      for(const b of panel.querySelectorAll('[data-tab]'))b.setAttribute('aria-pressed',String(b.dataset.tab===t));
      get('doors').hidden=t!=='MDF';
      supplier.hidden=!!t;
      supplier.value=t==='Milca'?'Milca':t?'MatHaus':'';
      section.hidden=t!=='Milca';
      section.value='';
      get('facets').hidden=t!=='PAL'&&t!=='MDF';
      for(const k of ['brand','typeFilter','size'])get(k).innerHTML='';
      search.value='';
      reset();
    }
    for(const b of panel.querySelectorAll('[data-tab]'))b.onclick=()=>openTab(b.dataset.tab);
    for(const b of panel.querySelectorAll('[data-range]'))b.onclick=()=>{
      get('dialog').close();
      frontDialog(i,b.dataset.range);
    };
    search.oninput=reset;
    supplier.onchange=()=>{
      section.hidden=supplier.value!=='Milca';section.value='';reset();
    };
    section.onchange=()=>{
      search.value='';reset();fetchSection(section.value);
    };
    for(const k of ['brand','typeFilter','size'])get(k).onchange=reset;
    get('products').onclick=e=>{
      const b=e.target.closest('button');
      if(!b)return;
      if(b.hasAttribute('data-next')){productLimit+=36;showProducts();return;}
      const p=listed[Number(b.dataset.pos)];
      if(!p)return;
      const current=doc.rows[selected];
      const row={...line(p.name),unit:p.unit,qty:current?.qty||'',price:p.bani===null?'':(p.bani/100).toFixed(2).replace('.',','),
        source:{url:p.url,date:p.date,minimum:p.minimum,shop:p.shop,listing:p.listing,age:p.age,category:p.category,manualRequired:p.bani===null}};
      if(p.kind==='PAL')row.pal=p.code||'';
      if(p.shop==='Milca')row.kind='hardware';
      if(isPal(row)&&current&&isPal(current))row.use=current.use||'';
      if(selected<0)doc.rows.push(row);
      else {
        if(current.qty && current.unit!==p.unit && !(isPal(row)&&current.unit==='placă'&&p.unit==='buc') && !confirm('Unitatea se schimbă din '+current.unit+' în '+p.unit+'. Păstrezi cantitatea de '+current.qty+' în noua unitate?'))return;
        doc.rows[selected]=row;
      }
      save();render();get('dialog').close();
      focusRow(selected<0?doc.rows.length-1:selected,p.bani===null?'price':'qty');
    };
    openTab(tab);
    if(!['PAL','MDF'].includes(tab)&&r){
      const sectionId=r.source?.category||{'Mânere':'manere','Balamale':'balamale-mobila','Glisiere':'sertare-si-glisiere','Picioare':'picioare-si-nivelatoare','Bară haine':'accesorii-dressing'}[r.name];
      if(sectionId){section.value=sectionId;fetchSection(sectionId);}
      else search.value=keywords[r.name]||r.name;
      reset();
    }
    if(!catalog.length||!boardItems.length)refresh();
  }
  function showProducts(){
    if(!get('dialog')?.open||!get('products'))return;
    const tab=panel.querySelector('[data-tab][aria-pressed=true]')?.dataset.tab;
    const shop=get('supplier').value,section=get('section').value;
    const boards=tab==='PAL'||tab==='MDF';
    let products=allProducts().filter(p=>(!shop||p.shop===shop)&&(!section||p.category===section)&&(!boards||p.kind===tab));
    const query=normalize(get('search').value).trim().split(/\s+/).filter(Boolean);
    if(boards){
      for(const [key,label,property] of [['brand','Producător',p=>p.brand],['typeFilter','Tip placă',p=>p.type],['size','Grosime',p=>p.dims.split('×').at(-1)+' mm']]){
        const el=get(key),current=el.value;
        const values=[...new Set(products.map(property).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ro',{numeric:true}));
        const list=option('',label,false)+values.map(v=>option(v,v,false)).join('');
        if(el.dataset.choices!==list||!el.options.length){
          el.innerHTML=list;el.dataset.choices=list;
          if(values.includes(current))el.value=current;
        }
        if(el.value)products=products.filter(p=>property(p)===el.value);
      }
    }
    if(query.length)products=products.filter(p=>{
      const data=normalize([p.name,p.brand,p.type,p.code,p.shop,palCode(p),p.sku].join(' ')).replace(/×/g,'x');
      return query.every(q=>data.includes(q)||data.replace(/\s/g,'').includes(q));
    });
    const check=get('check'),notice=get('notice');
    const fetching=milcaPending.has(section);
    if(boards){
      check.textContent=products.length+' plăci · MatHaus'+(boardError?' · catalog parțial':'');
      notice.textContent='Dimensiuni în mm. Prețurile din listări sunt orientative și pot varia local. Săgeata deschide sursa. Poți modifica prețul în deviz.';
    }else if(section){
      check.textContent=products.length+' produse'+(fetching?' · se verifică…':!milcaDone.has(section)?' · date locale':' · Milca');
      notice.textContent='Prețurile „de la” depind de variantă. Verifică unitatea și prețul în pagina produsului.';
    }else{
      check.textContent=products.length+' produse · '+(shop==='Milca'?'Alege o categorie pentru lista furnizorului.':status);
      notice.textContent='Prețuri orientative. Verifică la furnizor varianta, unitatea și disponibilitatea.';
    }
    listed=products.slice(0,productLimit);
    const scroll=get('products').scrollTop;
    get('products').innerHTML=listed.map((p,i)=>{
      const meta=[p.kind?p.brand:p.shop,p.type,p.code?'Cod '+p.code:'',availability(p)].filter(Boolean).join(' · ');
      const cost=p.bani===null?'Preț manual':(p.minimum?'de la ':'')+money(p.bani)+' lei / '+p.unit;
      return '<div><button data-pos="'+i+'"><span>'+escape(p.name)+'<small>'+escape(meta)+'</small></span><b>'+escape(cost)+'</b></button><a href="'+escape(p.url)+'" target="_blank" rel="noopener noreferrer" aria-label="Verifică la '+p.shop+'">'+icon('link')+'</a></div>';
    }).join('')+(products.length>productLimit?'<button data-next>Mai multe rezultate ('+(products.length-productLimit)+')</button>':'') || (updating||fetching?'Se încarcă…':'Nu am găsit produse. Schimbă filtrele sau scrie prețul direct în deviz.');
    get('products').scrollTop=scroll;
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
      const sheets=[[]];
      let space=556;
      for(const group of sections(snapshot.rows)){
        let at=0;
        while(at<group.entries.length){
          if(space<76){sheets.push([]);space=556;}
          const size=Math.min(group.entries.length-at,Math.floor((space-30)/46));
          const end=at+size;
          sheets.at(-1).push({name:group.name+(at?' (continuare)':''),sum:end===group.entries.length?group.sum:null,
            rows:group.entries.slice(at,end).map(i=>snapshot.rows[i])});
          space-=30+size*46;
          at=end;
        }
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
          for(const r of group.rows){
            const name=r.name.trim(),split=name.length>46?name.lastIndexOf(' ',46):-1;
            const cut=split>16?split:46;
            const detail=isPal(r)?[palCode(r)?'Cod '+palCode(r):'',r.use].filter(Boolean).join('   ·   '):'';
            const source=r.front?frontInfo(r.front):r.source?r.source.shop+' · '+availability(r.source)+(r.source.minimum?' · preț de la':''):'Preț manual';
            const lines=detail?[name,detail]:[name.slice(0,cut),name.slice(cut).trim()].filter(Boolean);
            const first=y+(lines.length===2?13:19);
            lines.forEach((v,n)=>print(v,43,first+n*12,10,true,false,n&&detail?'#275e85':'#193550',242));
            print(source,43,first+lines.length*12,8,false,false,'#526b82',242);
            for(const [v,x,w] of [[r.qty.replace('.',','),344,55],[r.unit,389,41],[money(decimal(r.price,2)),469,76],[money(calculate(r).sum),552,80]])print(v,x,y+26,10,x===552,true,'#193550',w);
            y+=46;ctx.fillStyle='#d3e0eb';ctx.fillRect(34,y-1,527,0.6);
          }
        }
        if(page===pages-1){
          ctx.fillStyle='#193550';ctx.fillRect(34,y+10,527,42);
          print(minimum?'Total estimat':'Total materiale',45,y+37,12,true,false,'white');
          print(money(total)+' lei',549,y+38,18,true,true,'white',330);
        }
        if(snapshot.rows.some(r=>r.front))print('Nett Front · lista 06.04.2026 · TVA conform fiecărei poziții. Calcul la cursul introdus, înainte de rotunjire.',34,789,9);
        print('Prețuri orientative, în lei. Verifică prețurile și disponibilitatea la furnizor.',34,805,9);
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
    refresh();
  });
  for(const n of [...otherNavs,...['backToProjects','pmNewProject','pmImportProject'].map(byId)])n?.addEventListener('click',()=>{
    panel.hidden=true;nav.removeAttribute('aria-current');
  },{capture:true});
  window.addEventListener('online',()=>{if(!panel.hidden)refresh();});
})();