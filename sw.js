const CACHE_NAME = 'fisa-atelier-v407';
const AUTH_SCRIPTS=['firebase-app-compat.js','firebase-auth-compat.js','firebase-firestore-compat.js'].map(name=>'https://www.gstatic.com/firebasejs/10.14.1/'+name);
const APP_FILES = [
  './',
  './index.html',
  './work-orders.js?v=1.42.1',
  './work-orders.css?v=1.42.1',
  './app-safe-area.css?v=1.26.7',
  './workspace-polish.css?v=1.26.7',
  './project-editor.css?v=1.29.11',
  './library-controls.css?v=1.29.21',
  './handles/handles.css?v=1.29.0',
  './handles/handles.js?v=1.30.0',
  './handles/catalog.json?v=1.28.0',
  './handles/legs.json?v=1.29.0',
  './sw.js?v=1.42.1',
  './atelier-theme.css?v=1.41.1',
  './devize/devize.css?v=1.40.3',
  './devize/sync.js?v=1.42.0',
  './devize/devize.js?v=1.42.1',
  './atelier-ui.css?v=1.29.22',
  './notes/notes-editor.css?v=1.26.13',
  './notes/toolbar-layout.css?v=1.29.21',
  './notes/text-selection.css?v=1.29.7',
  './fullscreen-editor.css?v=1.29.20',
  './notes/notes-editor.js?v=1.41.1',
  './inventory/inventory.css?v=1.24.10',
  './inventory/inventory.js?v=1.41.2',
  './models/viewer.css?v=1.27.0',
  './models/viewer.js?v=1.37.0',
  './models/sticky.js?v=1.29.13',
  './models/geometry.js?v=1.26.7',
  './models/vendor/skp-worker.js?v=1.26.7',
  './models/vendor/three.module.js',
  './models/vendor/three.core.min.js',
  './models/vendor/OrbitControls.js?v=1.26.7',
  './models/vendor/GLTFLoader.js',
  './models/vendor/BufferGeometryUtils.js',
  './pdfjs-6.3.289.min.mjs',
  './pdfjs-worker-6.3.289.min.mjs',
  './notes/pdf-lib.min.js',
  './manifest.webmanifest?v=1.23.0',
  './icon-180.png?v=1.23.0',
  './icon-192.png?v=1.23.0',
  './icon-512.png?v=1.23.0',...AUTH_SCRIPTS
];

async function previousKeys(){
  return (await caches.keys()).filter(key=>/^fisa-atelier-v\d+$/.test(key)&&key!==CACHE_NAME)
    .sort((a,b)=>Number(b.split('-v').pop())-Number(a.split('-v').pop()));
}

async function fromPrevious(request){
  for(const name of await previousKeys()){
    const response=await (await caches.open(name)).match(request);
    if(response)return response;
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache=await caches.open(CACHE_NAME);
    let entrySaved=false;
    const upgrading=Boolean(self.registration?.active);
    const save=async file=>{
      const entry=file==='./'||file==='./index.html';
      const asset=/\.(?:js|css|json)(?:\?|$)/.test(file)&&file.startsWith('./')&&!file.startsWith('./sw.js?');
      const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),8000);
      try{
        const response=await fetch(file,{cache:'reload',signal:controller.signal});
        if(response.ok&&!(asset&&response.headers.get('Content-Type')?.includes('text/html'))){
          await cache.put(file,response);
          if(entry)entrySaved=true;
          return;
        }
      }catch{}finally{clearTimeout(timer);}
      if(!asset)return;
      // Only a matching version can stand in for a failed download.
      try{
        const prior=await fromPrevious(file);
        if(prior){await cache.put(file,prior);return;}
      }catch{}
      if(upgrading)throw Error('Actualizare incompletă: '+file);
    };
    for(let i=0;i<APP_FILES.length;i+=2){
      await Promise.all(APP_FILES.slice(i,i+2).map(save));
      if(i===0&&upgrading&&!entrySaved)throw Error('Pagina aplicației nu s-a putut salva.');
    }
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const previous=await previousKeys();
    await Promise.all(previous.slice(1).map(key=>caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin && !AUTH_SCRIPTS.includes(url.href)) return;

  event.respondWith((async () => {
    const navigation=event.request.mode==='navigate';
    const asset=!navigation&&['script','style','font','image','worker'].includes(event.request.destination);
    const catalog=!navigation&&/\/handles\/(?:catalog|legs)\.json$/.test(url.pathname);
    let cache,cached;
    try{
      cache=await caches.open(CACHE_NAME);
      cached=await cache.match(event.request);
      if(!cached&&(asset||catalog))cached=await fromPrevious(event.request);
    }catch{}
    if((asset||AUTH_SCRIPTS.includes(url.href))&&cached)return cached;
    let response;
    try{response=await fetch(event.request);}catch{}
    if(response?.ok){
      // Keep the installed HTML paired with its scripts. A live navigation
      // can already be serving the next release before its installation.
      if(!navigation){try{await cache?.put(event.request,response.clone());}catch{}}
      return response;
    }
    if(cached)return cached;
    if(navigation&&(!response||response.status>=500||response.status===408)){
      const entry=async store=>{
        for(const path of ['./index.html','./']){
          try{const page=await store?.match(path);if(page)return page;}catch{}
        }
      };
      const current=await entry(cache);
      if(current)return current;
      try{
        for(const key of await previousKeys()){
          const page=await entry(await caches.open(key));
          if(page)return page;
        }
      }catch{}
      if(!response)return new Response('<h1>Offline</h1>',{headers:{'Content-Type':'text/html; charset=utf-8'},status:503});
    }
    return response||Response.error();
  })());
});
