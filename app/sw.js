const CACHE_NAME = "routebook-shell-v1";
const APP_SHELL = [
  "./",
  "./index.html",
  "./styles.css",
  "./app.js",
  "./sync.js",
  "./auth.js",
  "./itinerary-model.js",
  "./checklist-model.js",
  "./data/wayfinding.js",
  "./data/border-guide.js",
  "./data/recommendations.js",
  "./data/store-hours.js",
  "./data/guide-catalog.js",
  "./nearby.js",
  "./data/itinerary.js",
  "./data/place-details.js",
  "./manifest.webmanifest",
  "./icons/app-icon.svg",
  "./icons/app-icon-180.png",
  "./icons/app-icon-192.png",
  "./icons/app-icon-512.png",
];

async function downloadShell() {
  const responses = await Promise.all(APP_SHELL.map(async path => {
    const response = await fetch(new URL(path, self.location.href), {credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(15000)});
    if (!response.ok) throw Error('離線資料下載失敗，請確認網路與登入狀態');
    if (response.headers.get('Content-Type')?.includes('text/html') && response.headers.get('X-Routebook-App')!=='1' && !['localhost','127.0.0.1'].includes(self.location.hostname)) throw Error('請重新登入後下載離線行程');
    return [path,response];
  }));
  const cache = await caches.open(CACHE_NAME);
  await Promise.all(responses.map(([path,response])=>cache.put(new URL(path,self.location.href),response)));
}
async function shellReady() {
  const cache=await caches.open(CACHE_NAME);
  const results=await Promise.all(APP_SHELL.map(path=>cache.match(new URL(path,self.location.href).href)));
  return results.every(Boolean);
}
async function pruneOldCaches() {
  if(!await shellReady())return;
  const keys=await caches.keys();
  await Promise.all(keys.filter(key=>(key.startsWith('routebook-shell-') || key.startsWith('tokyo-planner-shell-')) && key!==CACHE_NAME).map(key=>caches.delete(key)));
}
self.addEventListener("install", (event) => {
  // A failed pre-download must not strand the device on an older worker.
  event.waitUntil(downloadShell().catch(async()=>{
    const clients=await self.clients.matchAll({includeUncontrolled:true});
    for(const client of clients)client.postMessage({type:'OFFLINE_PREPARE_ERROR'});
  }));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async()=>{
    await pruneOldCaches();
    await self.clients.claim();
  })());
});

self.addEventListener('message',event=>{
  if(!['CHECK_OFFLINE','DOWNLOAD_OFFLINE'].includes(event.data?.type))return;
  event.waitUntil((async()=>{
    if(event.data.type==='DOWNLOAD_OFFLINE') {
      try { await downloadShell(); await pruneOldCaches(); }
      catch(error) { event.ports[0]?.postMessage({ready:false,error:error.message}); return; }
    }
    event.ports[0]?.postMessage({ready:await shellReady(),version:CACHE_NAME});
  })());
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET" || new URL(event.request.url).origin !== self.location.origin) return;
  if (new URL(event.request.url).pathname.startsWith('/api/')) return;
  event.respondWith(
    fetch(event.request,{signal:AbortSignal.timeout(5000)}).then((response) => {
      if (response.ok && (response.headers.get('X-Routebook-App') === '1' || ['localhost','127.0.0.1'].includes(self.location.hostname))) {
        const copy = response.clone();
        event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.put(event.request, copy)));
      }
      return response;
    }).catch(async () => {
      const cached=await caches.match(event.request);
      if(cached)return cached;
      if(event.request.mode==='navigate')return (await caches.match('./index.html')) || new Response('<html lang="zh-Hant"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><h1>離線資料尚未備妥</h1><p>請連上網路後開啟 App，在「更多」下載離線行程。</p></html>',{status:503,headers:{'Content-Type':'text/html; charset=utf-8'}});
      return new Response('離線資料尚未備妥',{status:503});
    })
  );
});
