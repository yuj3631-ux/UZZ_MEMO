const CACHE='memo-v67';
const SHELL=['./','index.html','manifest.webmanifest','purify.min.js','logo-192.png','logo-512.png','logo-96.png','fb.js'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(SHELL.map(u=>new Request(u,{cache:'reload'})))).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{
  const r=e.request;if(r.method!=='GET')return;
  const u=new URL(r.url);
  if(u.origin===location.origin){
    if(u.pathname.endsWith('/push-key.json'))return; // always from the network
    // network first for the page so updates arrive; cache fallback offline
    e.respondWith(fetch(r,{cache:'no-cache'}).then(res=>{const c=res.clone();caches.open(CACHE).then(x=>x.put(r,c));return res}).catch(()=>caches.match(r).then(m=>m||caches.match('index.html'))));
  }else if(u.hostname==='cdn.jsdelivr.net'){
    e.respondWith(caches.match(r).then(m=>m||fetch(r).then(res=>{const c=res.clone();caches.open(CACHE).then(x=>x.put(r,c));return res})));
  }
});
// reminder push from the server (tools/push/send.mjs)
self.addEventListener('push',e=>{
  let d={};try{d=e.data?e.data.json():{}}catch(x){d={title:'UMLOG',body:e.data?e.data.text():''}}
  e.waitUntil(self.registration.showNotification(d.title||'UMLOG 알림',{body:d.body||'',icon:'logo-192.png',badge:'logo-96.png',tag:d.tag||'umlog',renotify:true,data:{id:d.id||''}}));
});
self.addEventListener('notificationclick',e=>{
  e.notification.close();const id=(e.notification.data||{}).id||'';
  e.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(cs=>{
    const c=cs.find(x=>new URL(x.url).origin===location.origin);
    if(c){if(id)c.postMessage({open:id});return c.focus()}
    return self.clients.openWindow('./'+(id?'?n='+encodeURIComponent(id):''));
  }));
});
