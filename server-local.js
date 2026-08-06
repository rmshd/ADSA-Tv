'use strict';

const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const express = require('express');
const multer = require('multer');
require('dotenv').config({ path: path.join(__dirname, '.env') });

const app = express();
const tvEventClients = new Set();
const ROOT = __dirname;
const DATA_DIR = path.join(ROOT, 'data');
const UPLOAD_DIR = path.join(ROOT, 'uploads');
const LOG_DIR = path.join(ROOT, 'logs');
const CACHE_DIR = path.join(ROOT, 'cache');
const PUBLIC_DIR = path.join(ROOT, 'public');
const PORT = Number(process.env.PORT || 6060);
const MAX_UPLOAD_MB = Math.max(1, Number(process.env.MAX_UPLOAD_MB || 500));
const PUBLIC_BASE_URL = process.env.PUBLIC_BASE_URL || `http://localhost:${PORT}`;
const TOKEN_SECRET = process.env.ADMIN_TOKEN_SECRET || 'adsa-local-development-secret-change-me';
const VERSION = '2.5.0';

for (const dir of [DATA_DIR, UPLOAD_DIR, LOG_DIR, CACHE_DIR, PUBLIC_DIR]) fs.mkdirSync(dir, { recursive: true });
for (const dir of ['images', 'videos', 'posters', 'backgrounds', 'thumbnails']) fs.mkdirSync(path.join(UPLOAD_DIR, dir), { recursive: true });

const files = {
  state: path.join(DATA_DIR, 'state.json'),
  media: path.join(DATA_DIR, 'media.json'),
  published: path.join(DATA_DIR, 'published.json'),
  users: path.join(DATA_DIR, 'users.json'),
  activity: path.join(LOG_DIR, 'activity.jsonl')
};

const nowIso = () => new Date().toISOString();
const id = (prefix) => `${prefix}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return structuredClone(fallback); }
}
function writeJson(file, value) {
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2));
  fs.renameSync(tmp, file);
}
function logActivity(action, details = {}, user = 'system') {
  const safe = { at: nowIso(), action, user, details };
  fs.appendFileSync(files.activity, `${JSON.stringify(safe)}\n`);
}
function broadcastTvEvent(event, payload = {}) {
  const message = `event: ${event}\ndata: ${JSON.stringify({ ...payload, at: nowIso() })}\n\n`;
  for (const client of [...tvEventClients]) {
    try { client.write(message); } catch { tvEventClients.delete(client); }
  }
}
function broadcastTvUpdate(reason, version) {
  broadcastTvEvent('state-updated', { reason, version });
}
function directorySize(dir) {
  let total = 0;
  if (!fs.existsSync(dir)) return 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) total += directorySize(full);
    else { try { total += fs.statSync(full).size; } catch {} }
  }
  return total;
}
function humanBytes(bytes) {
  const units = ['B','KB','MB','GB']; let i=0; let n=bytes;
  while(n >= 1024 && i < units.length-1){ n/=1024; i++; }
  return `${n.toFixed(i ? 1 : 0)} ${units[i]}`;
}
function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${hash}`;
}
function verifyPassword(password, stored) {
  try {
    const [salt, expectedHex] = String(stored).split(':');
    const actual = crypto.scryptSync(String(password), salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
  } catch { return false; }
}
function base64url(value) { return Buffer.from(value).toString('base64url'); }
function signToken(user) {
  const payload = base64url(JSON.stringify({ sub: user.username, role: user.role, exp: Date.now() + 12 * 60 * 60 * 1000 }));
  const sig = crypto.createHmac('sha256', TOKEN_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}
function verifyToken(token) {
  try {
    const [payload, sig] = token.split('.');
    const expected = crypto.createHmac('sha256', TOKEN_SECRET).update(payload).digest('base64url');
    if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!data.exp || data.exp < Date.now()) return null;
    return data;
  } catch { return null; }
}
function auth(req, res, next) {
  const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const user = verifyToken(token);
  if (!user) return res.status(401).json({ success: false, message: 'Login required' });
  req.user = user; next();
}
function adminOnly(req, res, next) {
  if (req.user?.role !== 'admin') return res.status(403).json({ success: false, message: 'Admin access required' });
  next();
}
function cleanName(name) {
  return String(name || 'file').replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/-+/g, '-').slice(0, 120);
}
function mediaTypeFrom(file) {
  const mime = file.mimetype || '';
  const name = file.originalname.toLowerCase();
  if (mime.startsWith('video/') || /\.(mp4|webm|mov|m4v)$/i.test(name)) return 'video';
  if (/poster/i.test(name)) return 'poster';
  if (/background|\bbg\b/i.test(name)) return 'background';
  return 'image';
}
function mediaFolder(type) { return type === 'video' ? 'videos' : type === 'poster' ? 'posters' : type === 'background' ? 'backgrounds' : 'images'; }
function safeUploadPathFromMedia(item) {
  const candidates = [];
  if (item?.url && String(item.url).startsWith('/uploads/')) candidates.push(String(item.url).replace(/^\/+/, ''));
  if (item?.fileName) candidates.push(path.join('uploads', mediaFolder(item.type), path.basename(String(item.fileName))));
  const uploadRoot = path.resolve(UPLOAD_DIR);
  for (const relative of candidates) {
    const resolved = path.resolve(ROOT, decodeURIComponent(relative));
    if (resolved === uploadRoot || resolved.startsWith(`${uploadRoot}${path.sep}`)) return resolved;
  }
  return null;
}
function deleteMediaFileFromDisk(item) {
  const target = safeUploadPathFromMedia(item);
  if (!target || !fs.existsSync(target)) return { deleted:false, freedBytes:0 };
  let freedBytes = 0;
  try { freedBytes = fs.statSync(target).size || 0; } catch {}
  fs.rmSync(target, { force:true });
  return { deleted:true, freedBytes };
}

const defaultState = {
  slides: [
    { id:'slide-welcome', name:'Welcome Screen', active:true, order:1, duration:10, playFullVideo:true, transition:{effect:'Fade',speed:'Normal'}, layout:{type:'full',zones:[{id:'zone-1',fit:'cover'}],customElements:[]} }
  ],
  presets: [
    { id:'preset-assembly', type:'assembly', name:'Morning Assembly', title:'Morning Assembly', caption:'All students are requested to gather.', time:'08:00', icon:'Sun' },
    { id:'preset-khatm', type:'khatm', name:'Khatm Dua', title:'Khatm Dua', caption:'Please gather in the main prayer hall.', time:'13:30', icon:'BookOpen' },
    { id:'preset-dua', type:'dua', name:'Dua Majlis', title:'Dua Majlis', caption:'Collective prayer and spiritual remembrance session.', time:'19:00', icon:'Users' },
    { id:'preset-emergency', type:'emergency', name:'Emergency Announcement', title:'Urgent Announcement', caption:'Please follow the instructions from the management.', time:'', icon:'AlertTriangle' }
  ],
  specialMessage: { presetId:'Custom Message', title:'', caption:'', time:'', active:false, updatedAt:nowIso() },
  committeePoster: { mediaId:'', meetingDate:'', meetingTime:'', showOnMainScreen:false, updatedAt:nowIso() },
  wings: [
    { id:'wing-computer', name:'Computer Lab', status:'active', order:1, marks:25, history:[{id:'mark-1',date:nowIso(),reason:'Weekly activity',points:25}] },
    { id:'wing-media', name:'Media Wing', status:'active', order:2, marks:15, history:[{id:'mark-2',date:nowIso(),reason:'Content preparation',points:15}] },
    { id:'wing-library', name:'Library Wing', status:'active', order:3, marks:10, history:[{id:'mark-3',date:nowIso(),reason:'Library maintenance',points:10}] }
  ],
  reminder: { enabled:false, selectedDays:['monday'], heading:'Weekly Meeting Day', startTime:'06:00', endTime:'23:59', updatedAt:nowIso() },
  subWingDisplay: { showRanking:true },
  settings: {
    serverStatus:'online', tvPlayerConnected:false, lastSyncTime:'Never', orientationRatio:'9:16 Portrait', tvRotation:'0° (No Rotation)', fullscreenMode:true, keepScreenAwake:true,
    defaultImageDuration:'10 Seconds', playFullVideo:true, videoSoundEnabled:false, repeatPlaylist:true, downloadBeforePlayback:true, offlineCache:true,
    autoSync:true, syncInterval:'30 Seconds', mediaSize:'0 MB', cacheSize:'0 MB', compactCards:false,
    adminNotifications:{successMessages:true,uploadCompletion:true,offlineWarning:true,deleteConfirmation:true}
  },
  publishedVersion: 0,
  updatedAt: nowIso()
};
const defaultMedia = [];

function initialize() {
  if (!fs.existsSync(files.state)) writeJson(files.state, defaultState);
  if (!fs.existsSync(files.media)) writeJson(files.media, defaultMedia);
  const migratedState=normalizeState(readJson(files.state,defaultState));
  writeJson(files.state,migratedState);
  if (!fs.existsSync(files.published)) writeJson(files.published, buildPublished(migratedState, readJson(files.media, defaultMedia)));
  else {
    const published=readJson(files.published,buildPublished(migratedState,readJson(files.media,defaultMedia)));
    published.settings={...migratedState.settings,...(published.settings||{})};
    if (!['9:16 Portrait','16:9 Landscape'].includes(published.settings.orientationRatio)) published.settings.orientationRatio='9:16 Portrait';
    if (['90° CW (Portrait)','90° CCW (Portrait)','0° (Landscape)'].includes(published.settings.tvRotation)) published.settings.tvRotation='0° (No Rotation)';
    if (typeof published.settings.videoSoundEnabled!=='boolean') published.settings.videoSoundEnabled=false;
    published.subWingDisplay={...migratedState.subWingDisplay,...(published.subWingDisplay||{})};
    if (published.reminder) published.reminder={...published.reminder,heading:'Weekly Meeting Day'};
    writeJson(files.published,published);
  }
  if (!fs.existsSync(files.users)) {
    const adminUser = process.env.ADMIN_USERNAME || 'admin';
    const adminPass = process.env.ADMIN_INITIAL_PASSWORD || 'admin123';
    const usthadUser = process.env.USTHAD_USERNAME || 'usthad';
    const usthadPass = process.env.USTHAD_INITIAL_PASSWORD || 'usthad123';
    writeJson(files.users, [
      { username: adminUser, role:'admin', passwordHash:hashPassword(adminPass), mustChangePassword:true },
      { username: usthadUser, role:'usthad', passwordHash:hashPassword(usthadPass), mustChangePassword:true }
    ]);
  }
}
function normalizeState(input) {
  const base = readJson(files.state, defaultState);
  const normalized = {
    ...base,
    ...input,
    slides: Array.isArray(input.slides) ? input.slides : base.slides,
    presets: Array.isArray(input.presets) ? input.presets : base.presets,
    wings: Array.isArray(input.wings) ? input.wings : base.wings,
    settings: { ...base.settings, orientationRatio:'9:16 Portrait', videoSoundEnabled:false, ...(input.settings || {}), adminNotifications:{...base.settings.adminNotifications,...(input.settings?.adminNotifications||{})} },
    reminder: { ...base.reminder, ...(input.reminder || {}), heading:'Weekly Meeting Day', startTime:'06:00', endTime:'23:59' },
    subWingDisplay: { ...base.subWingDisplay, ...(input.subWingDisplay || {}) },
    specialMessage: { ...base.specialMessage, ...(input.specialMessage || {}) },
    committeePoster: { ...base.committeePoster, ...(input.committeePoster || {}) },
    updatedAt: nowIso()
  };
  if (!['9:16 Portrait','16:9 Landscape'].includes(normalized.settings.orientationRatio)) normalized.settings.orientationRatio='9:16 Portrait';
  if (['90° CW (Portrait)','90° CCW (Portrait)','0° (Landscape)'].includes(normalized.settings.tvRotation)) normalized.settings.tvRotation='0° (No Rotation)';
  return normalized;
}
function buildPublished(state, media) {
  const slides = [...(state.slides || [])].filter(s => s.active !== false).sort((a,b)=>(a.order||0)-(b.order||0));
  if (state.committeePoster?.showOnMainScreen && state.committeePoster.mediaId) {
    slides.push({
      id: 'system-working-committee-poster', name: 'Working Committee Poster', active: true, order: slides.length + 1,
      duration: Number.parseInt(state.settings?.defaultImageDuration) || 10, playFullVideo: false,
      transition: { effect: 'Fade', speed: 'Normal' }, kind: 'committeePoster', committeePoster: state.committeePoster,
      layout: { type: 'full', zones: [{ id: 'zone-1', mediaId: state.committeePoster.mediaId, fit: 'cover' }], customElements: [] }
    });
  }
  const wings = [...(state.wings || [])].filter(w => w.status === 'active').sort((a,b)=>(b.marks||0)-(a.marks||0));
  const mediaMap = Object.fromEntries((media || []).map(m => [m.id, m]));
  return {
    version: state.publishedVersion || 0,
    publishedAt: nowIso(),
    slides,
    media,
    mediaMap,
    specialMessage: state.specialMessage,
    committeePoster: state.committeePoster,
    ranking: wings.slice(0,10).map((w,index)=>({rank:index+1,id:w.id,name:w.name})),
    bestWing: wings[0] ? { id:wings[0].id, name:wings[0].name } : null,
    reminder: { ...state.reminder, heading:'Weekly Meeting Day' },
    subWingDisplay: state.subWingDisplay || { showRanking:true },
    settings: state.settings,
    publicBaseUrl: PUBLIC_BASE_URL
  };
}
function saveState(patch, action, user) {
  const state = normalizeState({ ...readJson(files.state, defaultState), ...patch });
  state.settings.mediaSize = humanBytes(directorySize(UPLOAD_DIR));
  state.settings.cacheSize = humanBytes(directorySize(CACHE_DIR));
  writeJson(files.state, state);
  logActivity(action, {}, user);
  return state;
}
function publishSelectedState(state, fields, action, user, transform) {
  const media = readJson(files.media, []);
  const built = buildPublished(state, media);
  const previous = readJson(files.published, built);
  state.publishedVersion = (state.publishedVersion || 0) + 1;
  state.settings.lastSyncTime = nowIso();
  writeJson(files.state, state);

  let published = {
    ...previous,
    version: state.publishedVersion,
    publishedAt: nowIso(),
    publicBaseUrl: PUBLIC_BASE_URL
  };
  for (const field of fields) published[field] = built[field];
  if (typeof transform === 'function') published = transform(published, built) || published;

  writeJson(files.published, published);
  logActivity(action, { version: published.version, fields }, user);
  broadcastTvUpdate(action, published.version);
  return published;
}
function publishCommitteeState(state, action, user) {
  return publishSelectedState(
    state,
    ['committeePoster', 'media', 'mediaMap'],
    action,
    user,
    (published, built) => {
      const normalSlides = (published.slides || []).filter(slide => slide.id !== 'system-working-committee-poster');
      const committeeSlide = (built.slides || []).find(slide => slide.id === 'system-working-committee-poster');
      published.slides = committeeSlide ? [...normalSlides, committeeSlide] : normalSlides;
      return published;
    }
  );
}

initialize();

app.disable('x-powered-by');
app.use(express.json({ limit: '25mb' }));
app.use(express.urlencoded({ extended: false }));
app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '7d', etag: true }));
app.use('/assets', express.static(path.join(PUBLIC_DIR, 'assets'), { maxAge: '7d', etag: true }));

app.get('/api/health', (req,res) => {
  const state = readJson(files.state, defaultState);
  res.json({ success:true, status:'online', version:VERSION, port:PORT, time:nowIso(), publishedVersion:state.publishedVersion || 0, timezone:Intl.DateTimeFormat().resolvedOptions().timeZone });
});
app.get('/api/tv-status', auth, adminOnly, (req,res)=>{
  const state=readJson(files.state,defaultState);
  const lastSeen=state.settings?.tvLastSeen || null;
  const connected=!!lastSeen && (Date.now()-new Date(lastSeen).getTime()) < 45000;
  res.json({success:true,connected,lastSeen,lastSyncTime:state.settings?.lastSyncTime||'Never',publishedVersion:state.publishedVersion||0,mediaSize:humanBytes(directorySize(UPLOAD_DIR)),cacheSize:humanBytes(directorySize(CACHE_DIR)),orientationRatio:state.settings?.orientationRatio||'9:16 Portrait',tvRotation:state.settings?.tvRotation||'0° (No Rotation)'});
});
function handleLogin(req, res, requiredRole = null) {
  const { username, password } = req.body || {};
  const users = readJson(files.users, []);
  const user = users.find(u => u.username === String(username || '').trim());
  if (!user || !verifyPassword(password, user.passwordHash) || (requiredRole && user.role !== requiredRole)) {
    logActivity('login.failed', { username:String(username || ''), requestedRole:requiredRole || 'any' });
    return res.status(401).json({ success:false, message:'Invalid username or password for this app' });
  }
  const token = signToken(user);
  logActivity('login.success', { role:user.role, app:requiredRole || 'common' }, user.username);
  res.json({ success:true, token, user:{ username:user.username, role:user.role, mustChangePassword:!!user.mustChangePassword } });
}
app.post('/api/login', (req,res) => handleLogin(req,res));
app.post('/api/login/admin', (req,res) => handleLogin(req,res,'admin'));
app.post('/api/login/usthad', (req,res) => handleLogin(req,res,'usthad'));
app.get('/api/me', auth, (req,res)=>res.json({success:true,user:req.user}));
app.post('/api/change-password', auth, (req,res)=>{
  const { currentPassword, newPassword } = req.body || {};
  if (String(newPassword || '').length < 8) return res.status(400).json({success:false,message:'New password must be at least 8 characters'});
  const users = readJson(files.users, []);
  const index = users.findIndex(u=>u.username===req.user.sub);
  if(index<0 || !verifyPassword(currentPassword, users[index].passwordHash)) return res.status(400).json({success:false,message:'Current password is incorrect'});
  users[index].passwordHash = hashPassword(newPassword);
  users[index].mustChangePassword = false;
  writeJson(files.users, users);
  logActivity('password.changed', {}, req.user.sub);
  res.json({success:true,message:'Password changed successfully'});
});
app.get('/api/state', auth, (req,res)=>{
  const state = readJson(files.state, defaultState);
  const media = readJson(files.media, defaultMedia);
  if(req.user.role === 'usthad') return res.json({success:true,user:req.user,specialMessage:state.specialMessage,presets:state.presets,tvState:readJson(files.published,{})});
  res.json({success:true,user:req.user,...state,mediaFiles:media,system:{version:VERSION,localUrl:`http://localhost:${PORT}`,publicBaseUrl:PUBLIC_BASE_URL}});
});
app.put('/api/slides', auth, adminOnly, (req,res)=>res.json({success:true,slides:saveState({slides:req.body.slides||[]},'slides.saved',req.user.sub).slides}));
app.put('/api/presets', auth, adminOnly, (req,res)=>res.json({success:true,presets:saveState({presets:req.body.presets||[]},'presets.saved',req.user.sub).presets}));
app.put('/api/wings', auth, adminOnly, (req,res)=>{
  const state = saveState({wings:req.body.wings||[]},'wings.draft-saved',req.user.sub);
  res.json({success:true,wings:state.wings,draft:true});
});
app.put('/api/settings', auth, adminOnly, (req,res)=>{
  const state = saveState({settings:req.body.settings||{}},'settings.saved',req.user.sub);
  publishSelectedState(state, ['settings'], 'settings.tv-updated', req.user.sub);
  res.json({success:true,settings:state.settings});
});
app.put('/api/subwing-display', auth, adminOnly, (req,res)=>{
  const subWingDisplay = { showRanking:req.body?.showRanking !== false };
  const state = saveState({subWingDisplay},'subwings.display-draft-saved',req.user.sub);
  res.json({success:true,subWingDisplay:state.subWingDisplay,draft:true});
});
app.put('/api/reminder', auth, adminOnly, (req,res)=>{
  const reminder = {...req.body, heading:'Weekly Meeting Day', startTime:'06:00', endTime:'23:59', updatedAt:nowIso()};
  const state = saveState({reminder},'reminder.draft-saved',req.user.sub);
  res.json({success:true,reminder:state.reminder,draft:true});
});
app.post('/api/subwings/publish', auth, adminOnly, (req,res)=>{
  const current = readJson(files.state,defaultState);
  const wings = Array.isArray(req.body?.wings) ? req.body.wings : current.wings;
  const reminder = {
    ...(req.body?.reminder || current.reminder),
    heading:'Weekly Meeting Day',
    startTime:'06:00',
    endTime:'23:59',
    updatedAt:nowIso()
  };
  if(reminder.enabled && (!Array.isArray(reminder.selectedDays) || reminder.selectedDays.length===0)) {
    return res.status(400).json({success:false,message:'Select at least one meeting day.'});
  }
  const subWingDisplay = { ...(current.subWingDisplay || {showRanking:true}), ...(req.body?.subWingDisplay || {}) };
  const state = saveState({wings,reminder,subWingDisplay},'subwings.saved-before-publish',req.user.sub);
  const published = publishSelectedState(state, ['ranking','bestWing','reminder','subWingDisplay'], 'subwings.tv-published', req.user.sub);
  res.json({
    success:true,
    message:'Sub-wings and meeting reminder published successfully.',
    version:published.version,
    reminder:state.reminder,
    subWingDisplay:state.subWingDisplay,
    wings:state.wings
  });
});
app.put('/api/special-message', auth, (req,res)=>{
  const specialMessage = { presetId:req.body.presetId || 'Custom Message', title:String(req.body.title||'').slice(0,180), caption:String(req.body.caption||'').slice(0,1200), time:String(req.body.time||'').slice(0,10), active:!!req.body.active, updatedAt:nowIso() };
  const state = saveState({specialMessage},'special-message.saved',req.user.sub);
  publishSelectedState(state, ['specialMessage'], 'special-message.tv-updated', req.user.sub);
  res.json({success:true,specialMessage});
});
app.put('/api/committee-poster', auth, adminOnly, (req,res)=>{
  const committeePoster = { mediaId:String(req.body.mediaId||''), meetingDate:String(req.body.meetingDate||''), meetingTime:String(req.body.meetingTime||''), showOnMainScreen:!!req.body.showOnMainScreen, updatedAt:nowIso() };
  const state = saveState({committeePoster},'committee-poster.saved',req.user.sub);
  publishCommitteeState(state, 'committee-poster.tv-updated', req.user.sub);
  res.json({success:true,committeePoster:state.committeePoster});
});

const storage = multer.diskStorage({
  destination(req,file,cb){ const type=mediaTypeFrom(file); cb(null,path.join(UPLOAD_DIR,mediaFolder(type))); },
  filename(req,file,cb){ cb(null,`${Date.now()}-${crypto.randomBytes(4).toString('hex')}-${cleanName(file.originalname)}`); }
});
const upload = multer({ storage, limits:{fileSize:MAX_UPLOAD_MB*1024*1024}, fileFilter(req,file,cb){
  const ok = /^(image|video)\//.test(file.mimetype) || /\.(png|jpe?g|webp|gif|svg|mp4|webm|mov|m4v)$/i.test(file.originalname);
  cb(ok ? null : new Error('Unsupported media type'), ok);
}});
app.post('/api/media/upload', auth, adminOnly, upload.single('file'), (req,res)=>{
  if(!req.file) return res.status(400).json({success:false,message:'Select a media file'});
  const type = mediaTypeFrom(req.file);
  const folder = mediaFolder(type);
  const item = { id:id('media'), name:req.file.originalname, type, size:humanBytes(req.file.size), sizeBytes:req.file.size, url:`/uploads/${folder}/${req.file.filename}`, fileName:req.file.filename, createdAt:nowIso(), updatedAt:nowIso() };
  const media = readJson(files.media, []); media.unshift(item); writeJson(files.media, media);
  saveState({},'media.uploaded',req.user.sub); logActivity('media.uploaded',{id:item.id,name:item.name,type},req.user.sub);
  res.json({success:true,media:item});
});
app.patch('/api/media/:id', auth, adminOnly, (req,res)=>{
  const media=readJson(files.media,[]); const item=media.find(m=>m.id===req.params.id);
  if(!item) return res.status(404).json({success:false,message:'Media not found'});
  if(req.body.name) item.name=String(req.body.name).trim().slice(0,180); item.updatedAt=nowIso(); writeJson(files.media,media);
  logActivity('media.renamed',{id:item.id,name:item.name},req.user.sub); res.json({success:true,media:item});
});
app.delete('/api/media', auth, adminOnly, (req,res)=>{
  if(String(req.body?.confirm||'')!=='DELETE ALL MEDIA') return res.status(400).json({success:false,message:'Type DELETE ALL MEDIA to confirm.'});
  const media=readJson(files.media,[]);
  const freedBytes=directorySize(UPLOAD_DIR);
  let deletedFiles=0;
  for(const folder of ['images','videos','posters','backgrounds','thumbnails']){
    const dir=path.join(UPLOAD_DIR,folder);
    for(const name of fs.readdirSync(dir)){
      if(name==='.gitkeep') continue;
      try { fs.rmSync(path.join(dir,name),{recursive:true,force:true}); deletedFiles++; } catch (error) {
        return res.status(500).json({success:false,message:`Unable to delete all media from server storage: ${error.message}`});
      }
    }
  }
  writeJson(files.media,[]);
  const state=saveState({},'media.all-deleted',req.user.sub);
  publishSelectedState(state,['media','mediaMap'],'media-all-delete.tv-updated',req.user.sub);
  logActivity('media.all-deleted',{count:media.length,deletedFiles,freedBytes},req.user.sub);
  res.json({success:true,message:`Deleted ${media.length} media item(s) from the library and server storage.`,deletedCount:media.length,deletedFiles,freedBytes});
});
app.delete('/api/media/:id', auth, adminOnly, (req,res)=>{
  const media=readJson(files.media,[]); const index=media.findIndex(m=>m.id===req.params.id);
  if(index<0) return res.status(404).json({success:false,message:'Media not found'});
  const item=media[index];
  let diskResult;
  try { diskResult = deleteMediaFileFromDisk(item); }
  catch (error) { return res.status(500).json({success:false,message:`Unable to delete media file from server storage: ${error.message}`}); }
  media.splice(index,1); writeJson(files.media,media);
  const state = saveState({},'media.deleted',req.user.sub);
  publishSelectedState(state, ['media','mediaMap'], 'media-delete.tv-updated', req.user.sub);
  logActivity('media.deleted',{id:item.id,name:item.name,fileDeleted:diskResult.deleted,freedBytes:diskResult.freedBytes},req.user.sub);
  res.json({success:true,message:diskResult.deleted?'Media deleted from the library and server storage.':'Media record deleted. The physical file was already missing.',freedBytes:diskResult.freedBytes});
});
app.post('/api/publish', auth, adminOnly, (req,res)=>{
  let state=readJson(files.state,defaultState);
  if(Array.isArray(req.body?.slides)) state=saveState({slides:req.body.slides},'slides.saved-before-publish',req.user.sub);
  const active=(state.slides||[]).filter(s=>s.active!==false);
  if(active.length===0) return res.status(400).json({success:false,message:'Select at least one active slide before publishing.'});
  const published=publishSelectedState(state, ['slides','media','mediaMap'], 'playlist.published', req.user.sub);
  fs.writeFileSync(path.join(CACHE_DIR,'media-manifest.json'),JSON.stringify({version:published.version,urls:(published.media||[]).map(m=>m.url)},null,2));
  res.json({success:true,message:'Playlist saved and published successfully.',version:published.version,publishedAt:published.publishedAt});
});
app.post('/api/sync-now', auth, adminOnly, (req,res)=>{
  const state=readJson(files.state,defaultState);
  const published=readJson(files.published,buildPublished(state,readJson(files.media,[])));
  state.publishedVersion=(state.publishedVersion||0)+1;
  state.settings.lastSyncTime=nowIso();
  writeJson(files.state,state);
  published.version=state.publishedVersion;
  published.publishedAt=nowIso();
  writeJson(files.published,published);
  logActivity('tv.sync-now',{version:published.version},req.user.sub);
  broadcastTvUpdate('tv.sync-now',published.version);
  res.json({success:true,message:'Current published TV content synchronized.',version:published.version,publishedAt:published.publishedAt});
});
app.get('/api/tv-events', (req,res)=>{
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();
  res.write('retry: 3000\n');
  res.write(`event: connected\ndata: ${JSON.stringify({ connected:true, at:nowIso() })}\n\n`);
  tvEventClients.add(res);
  const keepAlive = setInterval(()=>{
    try { res.write(`: keepalive ${Date.now()}\n\n`); } catch {}
  }, 25000);
  req.on('close', ()=>{
    clearInterval(keepAlive);
    tvEventClients.delete(res);
  });
});
app.get('/api/tv-state', (req,res)=>{
  const published=readJson(files.published,buildPublished(readJson(files.state,defaultState),readJson(files.media,[])));
  res.set('Cache-Control','no-store'); res.json({success:true,...published});
});
app.post('/api/tv-heartbeat', (req,res)=>{
  const state=readJson(files.state,defaultState); state.settings.tvPlayerConnected=true; state.settings.tvLastSeen=nowIso(); writeJson(files.state,state); res.json({success:true,lastSeen:state.settings.tvLastSeen});
});
app.post('/api/tv-reload', auth, adminOnly, (req,res)=>{
  const marker={requestedAt:nowIso(),requestedBy:req.user.sub,nonce:id('reload')};
  writeJson(path.join(CACHE_DIR,'tv-reload.json'),marker);
  logActivity('tv.reload-requested',marker,req.user.sub);
  broadcastTvEvent('reload', marker);
  res.json({success:true,...marker});
});
app.get('/api/tv-reload', (req,res)=>res.json(readJson(path.join(CACHE_DIR,'tv-reload.json'),{requestedAt:null,nonce:null})));
app.get('/api/backup/export', auth, adminOnly, (req,res)=>{
  const state=readJson(files.state,defaultState); const media=readJson(files.media,[]);
  state.settings.lastBackupAt=nowIso(); writeJson(files.state,state);
  const backup={format:'ADSA-UPDATES-BACKUP',version:VERSION,exportedAt:state.settings.lastBackupAt,state,media};
  logActivity('backup.exported',{mediaCount:media.length},req.user.sub);
  res.setHeader('Content-Disposition',`attachment; filename="adsa-updates-backup-${new Date().toISOString().slice(0,10)}.json"`); res.json(backup);
});
app.post('/api/backup/import', auth, adminOnly, (req,res)=>{
  const backup=req.body;
  if(backup?.format!=='ADSA-UPDATES-BACKUP'||!backup.state) return res.status(400).json({success:false,message:'Invalid ADSA backup file'});
  const pre=path.join(DATA_DIR,`pre-import-${Date.now()}.json`); writeJson(pre,{state:readJson(files.state,defaultState),media:readJson(files.media,[])});
  writeJson(files.state,normalizeState(backup.state)); if(Array.isArray(backup.media)) writeJson(files.media,backup.media);
  logActivity('backup.imported',{preImportBackup:path.basename(pre)},req.user.sub); res.json({success:true,message:'Backup imported. Publish the playlist after checking the data.'});
});
app.post('/api/reset-settings', auth, adminOnly, (req,res)=>{
  const current = readJson(files.state, defaultState);
  const state = saveState({ settings: defaultState.settings, reminder: defaultState.reminder }, 'settings.reset', req.user.sub);
  state.slides = current.slides; state.presets = current.presets; state.wings = current.wings; state.specialMessage = current.specialMessage; state.committeePoster = current.committeePoster;
  writeJson(files.state, state);
  res.json({success:true,message:'Settings reset. Uploaded media, slides, presets, wings and marks were preserved.',settings:state.settings,reminder:state.reminder});
});
app.post('/api/cache/clear', auth, adminOnly, (req,res)=>{
  for(const name of fs.readdirSync(CACHE_DIR)){ try{fs.rmSync(path.join(CACHE_DIR,name),{recursive:true,force:true});}catch{} }
  saveState({},'cache.cleared',req.user.sub); res.json({success:true,message:'Server cache cleared. Uploaded media and data were not deleted.'});
});
app.get('/api/activity', auth, adminOnly, (req,res)=>{
  let rows=[]; try{rows=fs.readFileSync(files.activity,'utf8').trim().split('\n').filter(Boolean).slice(-200).reverse().map(line=>JSON.parse(line));}catch{}
  res.json({success:true,activity:rows});
});
app.get('/api/system-report', auth, adminOnly, (req,res)=>{
  const state=readJson(files.state,defaultState); const media=readJson(files.media,[]);
  const lastSeen=state.settings?.tvLastSeen||null; const tvConnected=!!lastSeen&&(Date.now()-new Date(lastSeen).getTime())<45000;
  res.json({success:true,generatedAt:nowIso(),serverVersion:VERSION,node:process.version,platform:process.platform,timezone:Intl.DateTimeFormat().resolvedOptions().timeZone,port:PORT,publicBaseUrl:PUBLIC_BASE_URL,mediaCount:media.length,mediaSize:humanBytes(directorySize(UPLOAD_DIR)),cacheSize:humanBytes(directorySize(CACHE_DIR)),slides:(state.slides||[]).length,activeSlides:(state.slides||[]).filter(s=>s.active!==false).length,publishedVersion:state.publishedVersion||0,lastSyncTime:state.settings?.lastSyncTime||'Never',lastBackupAt:state.settings?.lastBackupAt||null,tvConnected,tvLastSeen:lastSeen,orientationRatio:state.settings?.orientationRatio||'9:16 Portrait',tvRotation:state.settings?.tvRotation||'0° (No Rotation)',videoSoundEnabled:!!state.settings?.videoSoundEnabled});
});

app.use('/tv', express.static(path.join(PUBLIC_DIR,'tv'), { index:'index.html', maxAge:'5m' }));
app.use('/admin', express.static(path.join(PUBLIC_DIR,'admin'), { index:'index.html', maxAge:'5m' }));
app.get('/usthad', (req,res)=>res.redirect('/admin'));
app.get('/', (req,res)=>res.redirect('/admin'));
app.get('/admin/*', (req,res)=>res.sendFile(path.join(PUBLIC_DIR,'admin','index.html')));
app.get('/usthad/*', (req,res)=>res.redirect('/admin'));
app.get('/tv/*', (req,res)=>res.sendFile(path.join(PUBLIC_DIR,'tv','index.html')));
app.use((err,req,res,next)=>{
  console.error(err); logActivity('server.error',{message:err.message,path:req.path});
  res.status(err instanceof multer.MulterError ? 400 : 500).json({success:false,message:err.message||'Server error'});
});
app.use((req,res)=>res.status(404).json({success:false,message:'Route not found',path:req.path}));

app.listen(PORT,'0.0.0.0',()=>{
  console.log(`ADSA Updates server v${VERSION}`);
  console.log(`Login:  http://localhost:${PORT}/admin`);
  console.log(`TV:     http://localhost:${PORT}/tv`);
});
