(()=>{
'use strict';
const $=id=>document.getElementById(id);
const viewport=$('tv-viewport'),app=$('app'),stage=$('slide-stage'),specialLayer=$('special-layer'),infoLayer=$('info-layer'),empty=$('empty-state'),offline=$('offline-indicator');
let state=null,index=0,timer=null,lastReloadNonce=null,lastPlaylistFingerprint='',fetching=false,realtimeChannel=null,presenceChannel=null,pollTimer=null,wakeLock=null;
let activeSlideRoot=null,playbackRun=0;
const slideNodeCache=new Map();
const cachedKey='adsa_tv_cached_state_v10_smooth_video';
const dayNames=['sunday','monday','tuesday','wednesday','thursday','friday','saturday'];
const supabaseConfig=window.__ADSA_SUPABASE_CONFIG__||{};
if(!supabaseConfig.url||!supabaseConfig.publishableKey||!window.supabase){
 console.error('ADSA Supabase browser configuration is missing.');
 offline?.classList.remove('hidden');
}
const supabaseClient=window.supabase?.createClient(supabaseConfig.url,supabaseConfig.publishableKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});

function esc(v){return String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function formatTime(t){if(!t)return'';const [h,m]=String(t).split(':').map(Number);if(Number.isNaN(h))return String(t);return `${h%12||12}:${String(m||0).padStart(2,'0')} ${h>=12?'PM':'AM'}`;}
function transitionClass(effect){const e=String(effect||'fade').toLowerCase();if(e.includes('up'))return'transition-slide-up';if(e.includes('down'))return'transition-slide-down';if(e.includes('left'))return'transition-slide-left';if(e.includes('right'))return'transition-slide-right';if(e.includes('zoom'))return'transition-zoom';if(e.includes('none'))return'';return'transition-fade';}
function parseRotation(value){const text=String(value||'');if(text.includes('180'))return 180;if(text.includes('CCW'))return -90;if(text.includes('90'))return 90;return 0;}
function displayDimensions(){return state?.settings?.orientationRatio==='16:9 Landscape'?{width:1920,height:1080}:{width:1080,height:1920};}
function fitDisplayCanvas(){
 const {width:logicalWidth,height:logicalHeight}=displayDimensions();
 const angle=parseRotation(state?.settings?.tvRotation);
 const rotated=Math.abs(angle)%180===90;
 const visualWidth=rotated?logicalHeight:logicalWidth;
 const visualHeight=rotated?logicalWidth:logicalHeight;
 const width=viewport?.clientWidth||document.documentElement.clientWidth||window.innerWidth;
 const height=viewport?.clientHeight||document.documentElement.clientHeight||window.innerHeight;
 const safeScale=state?.settings?.fullscreenMode===false?.92:1;
 const scale=Math.max(.01,Math.min(width/visualWidth,height/visualHeight)*safeScale);
 app.style.width=`${logicalWidth}px`;
 app.style.height=`${logicalHeight}px`;
 app.dataset.orientation=state?.settings?.orientationRatio==='16:9 Landscape'?'landscape':'portrait';
 app.style.transform=`translate(-50%,-50%) scale(${scale}) rotate(${angle}deg)`;
 app.classList.add('is-ready');
}
window.addEventListener('resize',fitDisplayCanvas,{passive:true});
window.addEventListener('orientationchange',()=>setTimeout(fitDisplayCanvas,120),{passive:true});
if('ResizeObserver'in window)new ResizeObserver(fitDisplayCanvas).observe(viewport);

async function updateWakeLock(){
 try{
  if(state?.settings?.keepScreenAwake&&'wakeLock'in navigator&&document.visibilityState==='visible'){
   if(!wakeLock){wakeLock=await navigator.wakeLock.request('screen');wakeLock.addEventListener('release',()=>{wakeLock=null;});}
  }else if(wakeLock){await wakeLock.release();wakeLock=null;}
 }catch{wakeLock=null;}
}
document.addEventListener('visibilitychange',()=>{updateWakeLock();});

function mediaEl(media,fit='cover'){
 if(!media)return '<div class="missing">This media item is no longer available.<br>Select a replacement.</div>';
 const url=esc(media.url);
 if(media.type==='video'){
  return `<video src="${url}" class="fit-${fit}" playsinline webkit-playsinline preload="auto" disablepictureinpicture disableremoteplayback x-webkit-airplay="deny" controlslist="nodownload noplaybackrate nofullscreen" poster="" tabindex="-1" aria-hidden="true"></video>`;
 }
 return `<img src="${url}" class="fit-${fit}" alt="">`;
}
function stopVideos(root){
 if(!root)return;
 root.querySelectorAll('video').forEach(video=>{
  video.onended=null;video.onerror=null;video.onloadedmetadata=null;
  try{video.pause();}catch{}
 });
}
function resetSlideCache(){
 clearTimeout(timer);playbackRun++;
 for(const root of slideNodeCache.values()){stopVideos(root);root.remove();}
 slideNodeCache.clear();activeSlideRoot=null;stage.innerHTML='';
}
function createSlideRoot(slide){
 const layout=slide.layout||{type:'full',zones:[]};
 const root=document.createElement('div');
 root.className=`slide slide-hidden layout-${layout.type||'full'}`;
 root.dataset.slideId=String(slide.id||'');
 if(layout.type==='custom'){
  for(const el of layout.customElements||[]){
   const media=state.mediaMap?.[el.mediaId];const node=document.createElement('div');node.className='element';
   node.style.left=`${(el.x||0)/10.8}%`;node.style.top=`${(el.y||0)/19.2}%`;node.style.width=`${(el.width||100)/10.8}%`;node.style.height=`${(el.height||100)/19.2}%`;node.style.zIndex=String(el.zIndex||1);node.innerHTML=mediaEl(media,el.fit||'contain');root.appendChild(node);
  }
 }else{
  for(const zone of layout.zones||[]){
   const node=document.createElement('div');node.className=`zone ${zone.id}`;
   const scale=Math.max(.25,Math.min(4,Number(zone.scale)||1));const offsetX=Math.max(-100,Math.min(100,Number(zone.offsetX)||0));const offsetY=Math.max(-100,Math.min(100,Number(zone.offsetY)||0));
   node.innerHTML=`<div class="zone-media" style="transform:translate3d(${offsetX}%,${offsetY}%,0) scale(${scale})">${mediaEl(state.mediaMap?.[zone.mediaId],zone.fit||'cover')}</div>`;root.appendChild(node);
  }
 }
 if(slide.kind==='committeePoster'&&slide.committeePoster&&slide.committeePoster.showDetails!==false){const c=slide.committeePoster;const meta=document.createElement('div');meta.className='committee-meta';meta.innerHTML=`<div><span>MEETING DATE</span><b>${esc(c.meetingDate||'To be announced')}</b></div><div><span>MEETING TIME</span><b>${esc(formatTime(c.meetingTime)||'To be announced')}</b></div>`;root.appendChild(meta);}
 root.querySelectorAll('video').forEach(video=>{
  video.controls=false;video.loop=false;video.muted=true;video.volume=1;
  video.setAttribute('x-webkit-airplay','deny');
  try{video.load();}catch{}
 });
 stage.appendChild(root);slideNodeCache.set(String(slide.id),root);return root;
}
function prepareSlideCache(slides){
 for(const slide of slides||[]){if(!slideNodeCache.has(String(slide.id)))createSlideRoot(slide);}
}
function playVideos(videos,run){
 const soundEnabled=!!state?.settings?.videoSoundEnabled;
 videos.forEach(video=>{
  video.controls=false;video.loop=false;video.muted=true;video.volume=1;
  try{if(video.currentTime>0||video.ended)video.currentTime=0;}catch{}
  const start=()=>{
   if(run!==playbackRun)return;
   const promise=video.play();
   if(promise?.then)promise.then(()=>{
    if(run!==playbackRun)return;
    if(soundEnabled){
     video.muted=false;
     window.setTimeout(()=>{
      if(run===playbackRun&&video.paused){video.muted=true;video.play().catch(()=>{});}
     },250);
    }
   }).catch(()=>{video.muted=true;video.play().catch(()=>{});});
  };
  if(video.readyState>=2)start();else video.addEventListener('canplay',start,{once:true});
 });
}
function renderSlide(slide){
 clearTimeout(timer);const run=++playbackRun;
 if(activeSlideRoot){stopVideos(activeSlideRoot);activeSlideRoot.classList.add('slide-hidden');activeSlideRoot.classList.remove('slide-active');}
 let root=slideNodeCache.get(String(slide.id));if(!root)root=createSlideRoot(slide);
 const transitions=['transition-fade','transition-slide-up','transition-slide-down','transition-slide-left','transition-slide-right','transition-zoom'];
 root.classList.remove(...transitions);void root.offsetWidth;const effect=transitionClass(slide.transition?.effect);if(effect)root.classList.add(effect);
 root.classList.remove('slide-hidden');root.classList.add('slide-active');activeSlideRoot=root;empty.classList.add('hidden');
 const videos=[...root.querySelectorAll('video')];
 const playFull=state?.settings?.playFullVideo!==false&&slide.playFullVideo!==false;
 if(playFull&&videos.length){
  let ended=0;const done=()=>{if(run!==playbackRun)return;ended++;if(ended>=videos.length)next();};
  videos.forEach(video=>{video.onended=done;video.onerror=done;});
  playVideos(videos,run);
  const knownDurations=videos.map(video=>Number(video.duration)||0).filter(Boolean);
  const longest=knownDurations.length?Math.max(...knownDurations):0;
  timer=setTimeout(()=>{if(run===playbackRun)next();},longest>0?(longest+30)*1000:4*60*60*1000);
 }else{
  playVideos(videos,run);
  timer=setTimeout(()=>{if(run===playbackRun)next();},Math.max(1000,(slide.duration||parseInt(state.settings?.defaultImageDuration)||10)*1000));
 }
}
function next(){
 const slides=state?.slides||[];if(!slides.length)return showEmpty();
 if(index>=slides.length-1&&state?.settings?.repeatPlaylist===false){clearTimeout(timer);return;}
 index=(index+1)%slides.length;renderSlide(slides[index]);
}
function showEmpty(){clearTimeout(timer);playbackRun++;if(activeSlideRoot){stopVideos(activeSlideRoot);activeSlideRoot.classList.add('slide-hidden');activeSlideRoot.classList.remove('slide-active');activeSlideRoot=null;}empty.classList.remove('hidden');}
function renderSpecial(){
 const m=state?.specialMessage;if(!m?.active||!m.title){specialLayer.innerHTML='';return;}
 const emergency=/emergency|alert|urgent|danger|warning|critical|severe/i.test(`${m.title} ${m.caption}`);
 specialLayer.innerHTML=`<section class="announcement" dir="rtl" lang="ar" aria-label="تنبيه الرسائل"><div class="announcement-topline"><div class="announcement-label"><img class="announcement-logo" src="/assets/logo.png" alt="شعار الدرس"><span>تنبيه الرسائل</span></div><div class="announcement-actions">${emergency?'<span class="alert">⚠ ALERT</span>':''}<span class="announcement-dots">•••</span></div></div><h1 class="announcement-title" dir="rtl">${esc(m.title)}</h1><p class="announcement-caption" dir="rtl">${esc(m.caption)}</p>${m.time?`<div class="announcement-footer" dir="ltr"><span class="time-pill"><span class="clock-icon">◷</span><span class="time-label">${esc(formatTime(m.time))}</span></span></div>`:''}</section>`;
}
function reminderIsActive(r){if(!r?.enabled)return false;const now=new Date();const day=dayNames[now.getDay()];const selected=new Set((r.selectedDays||[]).map(value=>String(value).trim().toLowerCase()));if(!selected.has(day))return false;const toMinutes=value=>{const [hours,minutes]=String(value||'').split(':').map(Number);return Number.isFinite(hours)?hours*60+(Number.isFinite(minutes)?minutes:0):0;};const current=now.getHours()*60+now.getMinutes();const start=toMinutes(r.startTime||'06:00');const end=toMinutes(r.endTime||'23:59');return end>=start?current>=start&&current<=end:current>=start||current<=end;}
function rankBadge(rank){if(rank===1)return '<span class="rank-medal gold">1</span>';if(rank===2)return '<span class="rank-medal silver">2</span>';if(rank===3)return '<span class="rank-medal bronze">3</span>';return `<span class="rank-number">${rank}</span>`;}
function renderInfo(){
 let html='';const r=state?.reminder;if(reminderIsActive(r)){html+=`<section class="reminder" aria-label="Weekly meeting reminder"><span class="reminder-icon">▣</span><div class="reminder-copy"><h2>${esc(r.heading||'ADSA Weekly Meeting')}</h2><p>Today • Meeting reminder</p></div></section>`;}
 const ranking=(state?.ranking||[]).slice(0,10);if(ranking.length){html+=`<section class="ranking" aria-label="Leading wings of ADSA"><div class="ranking-head"><span class="ranking-trophy">🏆</span><h2>Leading Wings of ADSA</h2></div><div class="ranking-list">${ranking.map(x=>`<div class="rank-row">${rankBadge(Number(x.rank))}<span class="rank-name">${esc(x.name)}</span></div>`).join('')}</div></section>`;}
 infoLayer.innerHTML=html;
}
function prefetchMedia(s){if(s?.settings?.downloadBeforePlayback===false||s?.settings?.offlineCache===false)return;const urls=(s.media||[]).map(m=>m.url).filter(Boolean);if(navigator.serviceWorker?.controller)navigator.serviceWorker.controller.postMessage({type:'CACHE_MEDIA',urls,version:s.version});}
function playlistFingerprint(s){return JSON.stringify({slides:s?.slides||[],media:(s?.media||[]).map(m=>({id:m.id,url:m.url,type:m.type,updatedAt:m.updatedAt})),settings:{orientationRatio:s?.settings?.orientationRatio,tvRotation:s?.settings?.tvRotation,fullscreenMode:s?.settings?.fullscreenMode,videoSoundEnabled:s?.settings?.videoSoundEnabled,playFullVideo:s?.settings?.playFullVideo,repeatPlaylist:s?.settings?.repeatPlaylist}});}
function syncIntervalMs(){const value=String(state?.settings?.syncInterval||'30 Seconds');if(value.includes('5 Minute'))return 300000;if(value.includes('1 Minute'))return 60000;if(value.includes('15'))return 15000;return 30000;}
function schedulePolling(){clearTimeout(pollTimer);if(state?.settings?.autoSync===false)return;pollTimer=setTimeout(async()=>{await fetchState();schedulePolling();},syncIntervalMs());}
function applyFreshState(fresh){
 const incomingReloadNonce=fresh?.tvReloadNonce||null;
 if(lastReloadNonce===null)lastReloadNonce=incomingReloadNonce;
 else if(incomingReloadNonce&&incomingReloadNonce!==lastReloadNonce){lastReloadNonce=incomingReloadNonce;location.reload();return;}
 const fingerprint=playlistFingerprint(fresh);const playlistChanged=fingerprint!==lastPlaylistFingerprint;state=fresh;
 if(fresh?.settings?.offlineCache!==false)localStorage.setItem(cachedKey,JSON.stringify(fresh));else localStorage.removeItem(cachedKey);
 offline.classList.add('hidden');prefetchMedia(fresh);fitDisplayCanvas();updateWakeLock();
 if(playlistChanged){lastPlaylistFingerprint=fingerprint;resetSlideCache();prepareSlideCache(fresh.slides||[]);index=0;fresh.slides?.length?renderSlide(fresh.slides[0]):showEmpty();}
 renderSpecial();renderInfo();schedulePolling();
}
async function fetchState(){
 if(fetching||!supabaseClient)return;fetching=true;
 try{
  const {data,error}=await supabaseClient.from('published_state').select('version,state_json,published_at').eq('id',1).single();
  if(error)throw error;
  applyFreshState({...((data&&data.state_json)||{}),version:Number(data?.version||0),publishedAt:data?.published_at});
 }
 catch{
  offline.classList.remove('hidden');
  if(!state){
   try{state=JSON.parse(localStorage.getItem(cachedKey)||'null');}catch{}
   if(state){lastPlaylistFingerprint=playlistFingerprint(state);fitDisplayCanvas();state.slides?.length?renderSlide(state.slides[0]):showEmpty();renderSpecial();renderInfo();}
   else showEmpty();
  }
 }
 finally{fetching=false;}
}
function connectLiveUpdates(){
 if(!supabaseClient)return;
 if(realtimeChannel)supabaseClient.removeChannel(realtimeChannel).catch(()=>{});
 realtimeChannel=supabaseClient.channel('adsa-tv-published-state')
  .on('postgres_changes',{event:'*',schema:'public',table:'published_state',filter:'id=eq.1'},()=>fetchState())
  .subscribe(status=>{if(status==='SUBSCRIBED')offline.classList.add('hidden');});
}
function connectPresence(){
 if(!supabaseClient)return;
 if(presenceChannel)supabaseClient.removeChannel(presenceChannel).catch(()=>{});
 presenceChannel=supabaseClient.channel('adsa-tv-presence',{config:{presence:{key:'tv-main'}}});
 presenceChannel.subscribe(status=>{
  if(status==='SUBSCRIBED')presenceChannel.track({device:'tv-main',seenAt:new Date().toISOString(),version:Number(state?.version||0)}).catch(()=>{});
 });
}
function refreshPresence(){
 if(presenceChannel)presenceChannel.track({device:'tv-main',seenAt:new Date().toISOString(),version:Number(state?.version||0)}).catch(()=>{});
}
async function boot(){
 fitDisplayCanvas();
 if('serviceWorker'in navigator)navigator.serviceWorker.register('/tv/sw.js?v=18-smooth-video-committee',{scope:'/tv/'}).catch(()=>{});
 await fetchState();connectLiveUpdates();connectPresence();setInterval(renderInfo,60000);setInterval(refreshPresence,20000);
}
window.addEventListener('beforeunload',()=>{
 clearTimeout(pollTimer);resetSlideCache();wakeLock?.release?.().catch(()=>{});
 if(realtimeChannel)supabaseClient?.removeChannel(realtimeChannel).catch(()=>{});
 if(presenceChannel)supabaseClient?.removeChannel(presenceChannel).catch(()=>{});
});
boot();
})();
