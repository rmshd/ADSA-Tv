const SHELL='adsa-tv-shell-v18-smooth-video-committee';
self.addEventListener('install',event=>event.waitUntil(
  caches.open(SHELL)
    .then(c=>c.addAll(['/tv/','/tv/index.html','/tv/tv.css?v=18-smooth-video-committee','/tv/tv.js?v=18-smooth-video-committee','/assets/logo.png','/assets/adsa-config.js','/assets/supabase.js']))
    .then(()=>self.skipWaiting())
));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const key of await caches.keys()){
    if(key.startsWith('adsa-tv-shell-')&&key!==SHELL)await caches.delete(key);
  }
  await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
  const url=new URL(event.request.url);
  if(event.request.method!=='GET')return;
  if(url.pathname.startsWith('/uploads/')){
    event.respondWith(caches.open('adsa-tv-media').then(async cache=>{
      const cached=await cache.match(event.request);
      if(cached)return cached;
      try{const fresh=await fetch(event.request);if(fresh.ok)cache.put(event.request,fresh.clone());return fresh;}catch{return cached||Response.error();}
    }));
    return;
  }
  if(url.pathname.startsWith('/tv/')){
    event.respondWith((async()=>{
      const cache=await caches.open(SHELL);
      try{const fresh=await fetch(event.request,{cache:'no-store'});if(fresh.ok)await cache.put(event.request,fresh.clone());return fresh;}catch{return(await cache.match(event.request))||(await caches.match(event.request))||Response.error();}
    })());
  }
});
self.addEventListener('message',event=>{
  if(event.data?.type!=='CACHE_MEDIA')return;
  const urls=event.data.urls||[];
  event.waitUntil(caches.open('adsa-tv-media').then(async cache=>{
    for(const url of urls){try{const hit=await cache.match(url);if(!hit){const r=await fetch(url);if(r.ok)await cache.put(url,r);}}catch{}}
  }));
});
