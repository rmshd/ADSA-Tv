'use strict';

const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const express = require('express');
const multer = require('multer');
const dotenv = require('dotenv');
const { createClient } = require('@supabase/supabase-js');

dotenv.config({ path: path.join(__dirname, '.env.supabase.local'), override: true });
dotenv.config({ path: path.join(__dirname, '.env'), override: false });

const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');
const CACHE_DIR = path.join(ROOT, 'cache');
const LOG_DIR = path.join(ROOT, 'logs');
const PORT = Number(process.env.PORT || 6060);
const MAX_UPLOAD_MB = Math.min(50, Math.max(1, Number(process.env.MAX_UPLOAD_MB || 50)));
const PUBLIC_BASE_URL = process.env.PUBLIC_BASE_URL || process.env.RENDER_EXTERNAL_URL || `http://localhost:${PORT}`;
const SUPABASE_URL = String(process.env.SUPABASE_URL || '').trim();
const PUBLISHABLE_KEY = String(process.env.SUPABASE_PUBLISHABLE_KEY || '').trim();
const SECRET_KEY = String(process.env.SUPABASE_SECRET_KEY || '').trim();
const BUCKET = String(process.env.SUPABASE_MEDIA_BUCKET || 'adsa-media').trim();
const VERSION = '3.0.0-supabase-runtime';

if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(SUPABASE_URL)) {
  throw new Error('SUPABASE_URL is missing or invalid in server/.env.supabase.local');
}
if (!PUBLISHABLE_KEY.startsWith('sb_publishable_')) {
  throw new Error('SUPABASE_PUBLISHABLE_KEY is missing or invalid');
}
if (!SECRET_KEY.startsWith('sb_secret_')) {
  throw new Error('SUPABASE_SECRET_KEY is missing or invalid');
}
if (BUCKET !== 'adsa-media') {
  throw new Error('SUPABASE_MEDIA_BUCKET must be adsa-media');
}

for (const dir of [PUBLIC_DIR, CACHE_DIR, LOG_DIR]) fs.mkdirSync(dir, { recursive: true });

const adminClient = createClient(SUPABASE_URL, SECRET_KEY, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
});

const app = express();
const tvEventClients = new Set();
let tvLastSeen = null;
let tvReloadMarker = { requestedAt: null, requestedBy: null, nonce: null };

const nowIso = () => new Date().toISOString();
const makeId = (prefix) => `${prefix}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
const asyncRoute = (handler) => (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);

function humanBytes(bytes) {
  const units = ['B', 'KB', 'MB', 'GB'];
  let value = Number(bytes || 0);
  let index = 0;
  while (value >= 1024 && index < units.length - 1) { value /= 1024; index += 1; }
  return `${value.toFixed(index ? 1 : 0)} ${units[index]}`;
}
function cleanName(name) {
  return String(name || 'file')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 120) || 'file';
}
function mediaTypeFrom(file) {
  const mime = String(file?.mimetype || '').toLowerCase();
  const name = String(file?.originalname || '').toLowerCase();
  if (mime.startsWith('video/') || /\.(mp4|webm)$/i.test(name)) return 'video';
  if (/poster/i.test(name)) return 'poster';
  if (/background|\bbg\b/i.test(name)) return 'background';
  return 'image';
}
function mediaFolder(type) {
  if (type === 'video') return 'videos';
  if (type === 'poster' || type === 'reusable') return 'posters';
  if (type === 'background') return 'backgrounds';
  return 'images';
}
function mediaPublicUrl(storagePath) {
  return adminClient.storage.from(BUCKET).getPublicUrl(storagePath).data.publicUrl;
}
function dbMediaToClient(row) {
  return {
    id: row.id,
    name: row.name,
    type: row.type,
    size: humanBytes(row.size_bytes),
    sizeBytes: Number(row.size_bytes || 0),
    url: mediaPublicUrl(row.storage_path),
    fileName: path.posix.basename(row.storage_path),
    storagePath: row.storage_path,
    bucket: row.bucket || BUCKET,
    mimeType: row.mime_type || '',
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}
function presetToDb(preset, index) {
  return {
    id: preset.id,
    type: preset.type || 'message',
    name: preset.name || '',
    title: preset.title || '',
    caption: preset.caption || '',
    display_time: preset.time || '',
    icon: preset.icon || '',
    sort_order: index,
    active: preset.active !== false,
    updated_at: nowIso()
  };
}
function dbPresetToClient(row) {
  return {
    id: row.id,
    type: row.type,
    name: row.name,
    title: row.title,
    caption: row.caption,
    time: row.display_time,
    icon: row.icon,
    active: row.active
  };
}
function usernameToEmail(username) {
  const value = String(username || '').trim().toLowerCase();
  if (value === 'admin') return 'admin@adsa-updates.example.com';
  if (value === 'usthad') return 'usthad@adsa-updates.example.com';
  if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value)) return value;
  return '';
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
function broadcastTvEvent(event, payload = {}) {
  const message = `event: ${event}\ndata: ${JSON.stringify({ ...payload, at: nowIso() })}\n\n`;
  for (const client of [...tvEventClients]) {
    try { client.write(message); } catch { tvEventClients.delete(client); }
  }
}
function broadcastTvUpdate(reason, version) {
  broadcastTvEvent('state-updated', { reason, version });
}

const defaultState = {
  slides: [],
  presets: [],
  specialMessage: { presetId: 'Custom Message', title: '', caption: '', time: '', active: false, updatedAt: nowIso() },
  committeePoster: { mediaId: '', meetingDate: '', meetingTime: '', showOnMainScreen: false, updatedAt: nowIso() },
  wings: [],
  reminder: { enabled: false, selectedDays: ['monday'], heading: 'Weekly Meeting Day', startTime: '06:00', endTime: '23:59', updatedAt: nowIso() },
  subWingDisplay: { showRanking: true },
  settings: {
    serverStatus: 'online', tvPlayerConnected: false, lastSyncTime: 'Never',
    orientationRatio: '9:16 Portrait', tvRotation: '0° (No Rotation)', fullscreenMode: true,
    keepScreenAwake: true, defaultImageDuration: '10 Seconds', playFullVideo: true,
    videoSoundEnabled: false, repeatPlaylist: true, downloadBeforePlayback: true,
    offlineCache: true, autoSync: true, syncInterval: '30 Seconds', mediaSize: '0 B',
    cacheSize: '0 B', compactCards: false,
    adminNotifications: { successMessages: true, uploadCompletion: true, offlineWarning: true, deleteConfirmation: true }
  },
  publishedVersion: 0,
  updatedAt: nowIso()
};

function normalizeState(input = {}) {
  const state = {
    ...defaultState,
    ...input,
    slides: Array.isArray(input.slides) ? input.slides : [],
    presets: Array.isArray(input.presets) ? input.presets : [],
    wings: Array.isArray(input.wings) ? input.wings : [],
    settings: {
      ...defaultState.settings,
      ...(input.settings || {}),
      adminNotifications: {
        ...defaultState.settings.adminNotifications,
        ...(input.settings?.adminNotifications || {})
      }
    },
    reminder: {
      ...defaultState.reminder,
      ...(input.reminder || {}),
      heading: 'Weekly Meeting Day', startTime: '06:00', endTime: '23:59'
    },
    subWingDisplay: { ...defaultState.subWingDisplay, ...(input.subWingDisplay || {}) },
    specialMessage: { ...defaultState.specialMessage, ...(input.specialMessage || {}) },
    committeePoster: { ...defaultState.committeePoster, ...(input.committeePoster || {}) },
    updatedAt: nowIso()
  };
  if (!['9:16 Portrait', '16:9 Landscape'].includes(state.settings.orientationRatio)) {
    state.settings.orientationRatio = '9:16 Portrait';
  }
  if (['90° CW (Portrait)', '90° CCW (Portrait)', '0° (Landscape)'].includes(state.settings.tvRotation)) {
    state.settings.tvRotation = '0° (No Rotation)';
  }
  if (typeof state.settings.videoSoundEnabled !== 'boolean') state.settings.videoSoundEnabled = false;
  return state;
}

async function getProfile(userId) {
  const { data, error } = await adminClient.from('profiles').select('id, username, role').eq('id', userId).single();
  if (error) throw new Error(`Unable to read user profile: ${error.message}`);
  return data;
}
async function getMediaRows() {
  const { data, error } = await adminClient.from('media').select('*').order('created_at', { ascending: false });
  if (error) throw new Error(`Unable to read media: ${error.message}`);
  return data || [];
}
async function getMedia() {
  return (await getMediaRows()).map(dbMediaToClient);
}
async function getPresets() {
  const { data, error } = await adminClient.from('message_presets').select('*').order('sort_order', { ascending: true });
  if (error) throw new Error(`Unable to read presets: ${error.message}`);
  return (data || []).map(dbPresetToClient);
}
async function getState() {
  const { data, error } = await adminClient.from('app_state').select('state_json').eq('id', 1).single();
  if (error) throw new Error(`Unable to read app state: ${error.message}`);
  const state = normalizeState(data?.state_json || {});
  state.presets = await getPresets();
  const mediaRows = await getMediaRows();
  state.settings.mediaSize = humanBytes(mediaRows.reduce((sum, row) => sum + Number(row.size_bytes || 0), 0));
  state.settings.cacheSize = humanBytes(directorySize(CACHE_DIR));
  return state;
}
async function writeState(state, updatedBy = null) {
  const normalized = normalizeState(state);
  const { error } = await adminClient.from('app_state').upsert({
    id: 1, state_json: normalized, updated_at: nowIso(), updated_by: updatedBy
  }, { onConflict: 'id' });
  if (error) throw new Error(`Unable to save app state: ${error.message}`);
  return normalized;
}
async function getPublished() {
  const { data, error } = await adminClient.from('published_state').select('version, state_json, published_at').eq('id', 1).single();
  if (error) throw new Error(`Unable to read published state: ${error.message}`);
  return { ...(data?.state_json || {}), version: Number(data?.version || 0), publishedAt: data?.published_at };
}
async function writePublished(published, userId = null) {
  const { error } = await adminClient.from('published_state').upsert({
    id: 1,
    version: Number(published.version || 0),
    state_json: published,
    published_at: published.publishedAt || nowIso(),
    published_by: userId
  }, { onConflict: 'id' });
  if (error) throw new Error(`Unable to save published state: ${error.message}`);
}
async function logActivity(action, details = {}, user = null) {
  try {
    await adminClient.from('activity_logs').insert({
      user_id: user?.id || null,
      username: user?.username || user?.sub || 'system',
      role: user?.role || null,
      action,
      details,
      created_at: nowIso()
    });
  } catch (error) {
    console.error('Activity log failed:', error.message || error);
  }
}
function buildPublished(state, media) {
  const slides = [...(state.slides || [])]
    .filter((slide) => slide.active !== false)
    .sort((a, b) => (a.order || 0) - (b.order || 0));
  if (state.committeePoster?.showOnMainScreen && state.committeePoster.mediaId) {
    slides.push({
      id: 'system-working-committee-poster', name: 'Working Committee Poster', active: true,
      order: slides.length + 1, duration: Number.parseInt(state.settings?.defaultImageDuration) || 10,
      playFullVideo: false, transition: { effect: 'Fade', speed: 'Normal' }, kind: 'committeePoster',
      committeePoster: state.committeePoster,
      layout: { type: 'full', zones: [{ id: 'zone-1', mediaId: state.committeePoster.mediaId, fit: 'cover' }], customElements: [] }
    });
  }
  const wings = [...(state.wings || [])]
    .filter((wing) => wing.status === 'active')
    .sort((a, b) => (b.marks || 0) - (a.marks || 0));
  const mediaMap = Object.fromEntries(media.map((item) => [item.id, item]));
  return {
    version: Number(state.publishedVersion || 0),
    publishedAt: nowIso(), slides, media, mediaMap,
    specialMessage: state.specialMessage,
    committeePoster: state.committeePoster,
    ranking: wings.slice(0, 10).map((wing, index) => ({ rank: index + 1, id: wing.id, name: wing.name })),
    bestWing: wings[0] ? { id: wings[0].id, name: wings[0].name } : null,
    reminder: { ...state.reminder, heading: 'Weekly Meeting Day' },
    subWingDisplay: state.subWingDisplay || { showRanking: true },
    settings: state.settings,
    publicBaseUrl: PUBLIC_BASE_URL
  };
}
async function saveState(patch, action, user) {
  const current = await getState();
  const state = await writeState({ ...current, ...patch }, user?.id || null);
  await logActivity(action, {}, user);
  return state;
}
async function publishSelectedState(state, fields, action, user, transform) {
  const media = await getMedia();
  const built = buildPublished(state, media);
  const previous = await getPublished();
  state.publishedVersion = Number(state.publishedVersion || previous.version || 0) + 1;
  state.settings.lastSyncTime = nowIso();
  await writeState(state, user?.id || null);
  let published = { ...previous, version: state.publishedVersion, publishedAt: nowIso(), publicBaseUrl: PUBLIC_BASE_URL };
  for (const field of fields) published[field] = built[field];
  if (typeof transform === 'function') published = transform(published, built) || published;
  await writePublished(published, user?.id || null);
  await logActivity(action, { version: published.version, fields }, user);
  broadcastTvUpdate(action, published.version);
  return published;
}
async function publishCommitteeState(state, action, user) {
  return publishSelectedState(state, ['committeePoster', 'media', 'mediaMap'], action, user, (published, built) => {
    const normalSlides = (published.slides || []).filter((slide) => slide.id !== 'system-working-committee-poster');
    const committeeSlide = (built.slides || []).find((slide) => slide.id === 'system-working-committee-poster');
    published.slides = committeeSlide ? [...normalSlides, committeeSlide] : normalSlides;
    return published;
  });
}
async function savePresetRows(presets) {
  const rows = presets.map(presetToDb);
  const { data: existing, error: existingError } = await adminClient.from('message_presets').select('id');
  if (existingError) throw new Error(`Unable to list presets: ${existingError.message}`);
  const requested = new Set(rows.map((row) => row.id));
  const removed = (existing || []).map((row) => row.id).filter((id) => !requested.has(id));
  if (removed.length) {
    const { error } = await adminClient.from('message_presets').delete().in('id', removed);
    if (error) throw new Error(`Unable to delete presets: ${error.message}`);
  }
  if (rows.length) {
    const { error } = await adminClient.from('message_presets').upsert(rows, { onConflict: 'id' });
    if (error) throw new Error(`Unable to save presets: ${error.message}`);
  }
}

async function auth(req, res, next) {
  const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!token) return res.status(401).json({ success: false, message: 'Login required' });
  const { data, error } = await adminClient.auth.getUser(token);
  if (error || !data?.user) return res.status(401).json({ success: false, message: 'Login expired' });
  try {
    const profile = await getProfile(data.user.id);
    req.user = { id: data.user.id, sub: profile.username, username: profile.username, role: profile.role, email: data.user.email };
    req.accessToken = token;
    next();
  } catch (profileError) {
    next(profileError);
  }
}
function adminOnly(req, res, next) {
  if (req.user?.role !== 'admin') return res.status(403).json({ success: false, message: 'Admin access required' });
  next();
}

app.disable('x-powered-by');
app.use(express.json({ limit: '25mb' }));
app.use(express.urlencoded({ extended: false }));
app.use('/assets', express.static(path.join(PUBLIC_DIR, 'assets'), { maxAge: '7d', etag: true }));

app.get('/api/health', asyncRoute(async (req, res) => {
  const state = await getState();
  res.json({ success: true, status: 'online', backend: 'supabase', version: VERSION, port: PORT, time: nowIso(), publishedVersion: state.publishedVersion || 0, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone });
}));
app.get('/api/tv-status', auth, adminOnly, asyncRoute(async (req, res) => {
  const state = await getState();
  const connected = Boolean(tvLastSeen) && Date.now() - new Date(tvLastSeen).getTime() < 45000;
  res.json({ success: true, connected, lastSeen: tvLastSeen, lastSyncTime: state.settings?.lastSyncTime || 'Never', publishedVersion: state.publishedVersion || 0, mediaSize: state.settings.mediaSize, cacheSize: state.settings.cacheSize, orientationRatio: state.settings.orientationRatio, tvRotation: state.settings.tvRotation });
}));

async function handleLogin(req, res, requiredRole = null) {
  const email = usernameToEmail(req.body?.username);
  const password = String(req.body?.password || '');
  if (!email || !password) return res.status(401).json({ success: false, message: 'Invalid username or password for this app' });
  const authClient = createClient(SUPABASE_URL, PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
  });
  const { data, error } = await authClient.auth.signInWithPassword({ email, password });
  if (error || !data?.session || !data.user) {
    await logActivity('login.failed', { username: String(req.body?.username || ''), requestedRole: requiredRole || 'any' });
    return res.status(401).json({ success: false, message: 'Invalid username or password for this app' });
  }
  const profile = await getProfile(data.user.id);
  if (requiredRole && profile.role !== requiredRole) {
    return res.status(401).json({ success: false, message: 'Invalid username or password for this app' });
  }
  const apiUser = { id: data.user.id, username: profile.username, role: profile.role };
  await logActivity('login.success', { role: profile.role, app: requiredRole || 'common' }, apiUser);
  res.json({ success: true, token: data.session.access_token, user: { username: profile.username, role: profile.role, mustChangePassword: false } });
}
app.post('/api/login', asyncRoute((req, res) => handleLogin(req, res)));
app.post('/api/login/admin', asyncRoute((req, res) => handleLogin(req, res, 'admin')));
app.post('/api/login/usthad', asyncRoute((req, res) => handleLogin(req, res, 'usthad')));
app.get('/api/me', auth, (req, res) => res.json({ success: true, user: req.user }));
app.post('/api/change-password', auth, asyncRoute(async (req, res) => {
  const currentPassword = String(req.body?.currentPassword || '');
  const newPassword = String(req.body?.newPassword || '');
  if (newPassword.length < 8) return res.status(400).json({ success: false, message: 'New password must be at least 8 characters' });
  const verifyClient = createClient(SUPABASE_URL, PUBLISHABLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error: verifyError } = await verifyClient.auth.signInWithPassword({ email: req.user.email, password: currentPassword });
  if (verifyError) return res.status(400).json({ success: false, message: 'Current password is incorrect' });
  const { error } = await adminClient.auth.admin.updateUserById(req.user.id, { password: newPassword });
  if (error) throw new Error(`Unable to change password: ${error.message}`);
  await logActivity('password.changed', {}, req.user);
  res.json({ success: true, message: 'Password changed successfully' });
}));

app.get('/api/state', auth, asyncRoute(async (req, res) => {
  const state = await getState();
  const media = await getMedia();
  if (req.user.role === 'usthad') {
    return res.json({ success: true, user: req.user, specialMessage: state.specialMessage, presets: state.presets, tvState: await getPublished() });
  }
  res.json({ success: true, user: req.user, ...state, mediaFiles: media, system: { version: VERSION, backend: 'supabase', localUrl: `http://localhost:${PORT}`, publicBaseUrl: PUBLIC_BASE_URL, supabaseUrl: SUPABASE_URL } });
}));
app.put('/api/slides', auth, adminOnly, asyncRoute(async (req, res) => res.json({ success: true, slides: (await saveState({ slides: req.body.slides || [] }, 'slides.saved', req.user)).slides })));
app.put('/api/presets', auth, adminOnly, asyncRoute(async (req, res) => {
  const presets = Array.isArray(req.body?.presets) ? req.body.presets : [];
  await savePresetRows(presets);
  const state = await saveState({ presets }, 'presets.saved', req.user);
  res.json({ success: true, presets: state.presets });
}));
app.put('/api/wings', auth, adminOnly, asyncRoute(async (req, res) => {
  const state = await saveState({ wings: req.body.wings || [] }, 'wings.draft-saved', req.user);
  res.json({ success: true, wings: state.wings, draft: true });
}));
app.put('/api/settings', auth, adminOnly, asyncRoute(async (req, res) => {
  const state = await saveState({ settings: req.body.settings || {} }, 'settings.saved', req.user);
  await publishSelectedState(state, ['settings'], 'settings.tv-updated', req.user);
  res.json({ success: true, settings: state.settings });
}));
app.put('/api/subwing-display', auth, adminOnly, asyncRoute(async (req, res) => {
  const subWingDisplay = { showRanking: req.body?.showRanking !== false };
  const state = await saveState({ subWingDisplay }, 'subwings.display-draft-saved', req.user);
  res.json({ success: true, subWingDisplay: state.subWingDisplay, draft: true });
}));
app.put('/api/reminder', auth, adminOnly, asyncRoute(async (req, res) => {
  const reminder = { ...req.body, heading: 'Weekly Meeting Day', startTime: '06:00', endTime: '23:59', updatedAt: nowIso() };
  const state = await saveState({ reminder }, 'reminder.draft-saved', req.user);
  res.json({ success: true, reminder: state.reminder, draft: true });
}));
app.post('/api/subwings/publish', auth, adminOnly, asyncRoute(async (req, res) => {
  const current = await getState();
  const wings = Array.isArray(req.body?.wings) ? req.body.wings : current.wings;
  const reminder = { ...(req.body?.reminder || current.reminder), heading: 'Weekly Meeting Day', startTime: '06:00', endTime: '23:59', updatedAt: nowIso() };
  if (reminder.enabled && (!Array.isArray(reminder.selectedDays) || reminder.selectedDays.length === 0)) {
    return res.status(400).json({ success: false, message: 'Select at least one meeting day.' });
  }
  const subWingDisplay = { ...(current.subWingDisplay || { showRanking: true }), ...(req.body?.subWingDisplay || {}) };
  const state = await saveState({ wings, reminder, subWingDisplay }, 'subwings.saved-before-publish', req.user);
  const published = await publishSelectedState(state, ['ranking', 'bestWing', 'reminder', 'subWingDisplay'], 'subwings.tv-published', req.user);
  res.json({ success: true, message: 'Sub-wings and meeting reminder published successfully.', version: published.version, reminder: state.reminder, subWingDisplay: state.subWingDisplay, wings: state.wings });
}));
app.put('/api/special-message', auth, asyncRoute(async (req, res) => {
  if (!['admin', 'usthad'].includes(req.user.role)) return res.status(403).json({ success: false, message: 'Access denied' });
  const specialMessage = { presetId: req.body.presetId || 'Custom Message', title: String(req.body.title || '').slice(0, 180), caption: String(req.body.caption || '').slice(0, 1200), time: String(req.body.time || '').slice(0, 10), active: Boolean(req.body.active), updatedAt: nowIso() };
  const state = await saveState({ specialMessage }, 'special-message.saved', req.user);
  const { error } = await adminClient.from('special_message').upsert({
    id: 1,
    preset_id: specialMessage.presetId === 'Custom Message' ? null : specialMessage.presetId,
    title: specialMessage.title, caption: specialMessage.caption,
    display_time: specialMessage.time, active: specialMessage.active,
    updated_at: specialMessage.updatedAt, updated_by: req.user.id
  }, { onConflict: 'id' });
  if (error) throw new Error(`Unable to save special message: ${error.message}`);
  await publishSelectedState(state, ['specialMessage'], 'special-message.tv-updated', req.user);
  res.json({ success: true, specialMessage });
}));
app.put('/api/committee-poster', auth, adminOnly, asyncRoute(async (req, res) => {
  const committeePoster = { mediaId: String(req.body.mediaId || ''), meetingDate: String(req.body.meetingDate || ''), meetingTime: String(req.body.meetingTime || ''), showOnMainScreen: Boolean(req.body.showOnMainScreen), updatedAt: nowIso() };
  const state = await saveState({ committeePoster }, 'committee-poster.saved', req.user);
  await publishCommitteeState(state, 'committee-poster.tv-updated', req.user);
  res.json({ success: true, committeePoster: state.committeePoster });
}));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_MB * 1024 * 1024 },
  fileFilter(req, file, callback) {
    const allowed = /^(image\/(jpeg|png|webp)|video\/(mp4|webm))$/i.test(file.mimetype) && /\.(png|jpe?g|webp|mp4|webm)$/i.test(file.originalname);
    callback(allowed ? null : new Error('Supported formats: JPG, PNG, WebP, MP4, WebM'), allowed);
  }
});
app.post('/api/media/upload', auth, adminOnly, upload.single('file'), asyncRoute(async (req, res) => {
  if (!req.file) return res.status(400).json({ success: false, message: 'Select a media file' });
  const type = mediaTypeFrom(req.file);
  const folder = mediaFolder(type);
  const fileName = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}-${cleanName(req.file.originalname)}`;
  const storagePath = `${folder}/${fileName}`;
  const { error: uploadError } = await adminClient.storage.from(BUCKET).upload(storagePath, req.file.buffer, {
    contentType: req.file.mimetype, cacheControl: '31536000', upsert: false
  });
  if (uploadError) throw new Error(`Cloud upload failed: ${uploadError.message}`);
  const row = {
    id: makeId('media'), name: req.file.originalname, type,
    size_bytes: req.file.size, bucket: BUCKET, storage_path: storagePath,
    mime_type: req.file.mimetype, created_at: nowIso(), updated_at: nowIso(), uploaded_by: req.user.id
  };
  const { data, error } = await adminClient.from('media').insert(row).select('*').single();
  if (error) {
    await adminClient.storage.from(BUCKET).remove([storagePath]);
    throw new Error(`Unable to save media record: ${error.message}`);
  }
  const item = dbMediaToClient(data);
  await saveState({}, 'media.uploaded', req.user);
  await logActivity('media.uploaded', { id: item.id, name: item.name, type }, req.user);
  res.json({ success: true, media: item });
}));
app.patch('/api/media/:id', auth, adminOnly, asyncRoute(async (req, res) => {
  const name = String(req.body?.name || '').trim().slice(0, 180);
  if (!name) return res.status(400).json({ success: false, message: 'Media name is required' });
  const { data, error } = await adminClient.from('media').update({ name, updated_at: nowIso() }).eq('id', req.params.id).select('*').maybeSingle();
  if (error) throw new Error(`Unable to rename media: ${error.message}`);
  if (!data) return res.status(404).json({ success: false, message: 'Media not found' });
  await logActivity('media.renamed', { id: data.id, name }, req.user);
  res.json({ success: true, media: dbMediaToClient(data) });
}));
app.delete('/api/media', auth, adminOnly, asyncRoute(async (req, res) => {
  if (String(req.body?.confirm || '') !== 'DELETE ALL MEDIA') return res.status(400).json({ success: false, message: 'Type DELETE ALL MEDIA to confirm.' });
  const rows = await getMediaRows();
  const paths = rows.map((row) => row.storage_path);
  if (paths.length) {
    const { error } = await adminClient.storage.from(BUCKET).remove(paths);
    if (error) throw new Error(`Unable to delete cloud media files: ${error.message}`);
  }
  const { error } = await adminClient.from('media').delete().neq('id', '__never__');
  if (error) throw new Error(`Unable to delete media records: ${error.message}`);
  const state = await saveState({}, 'media.all-deleted', req.user);
  await publishSelectedState(state, ['media', 'mediaMap'], 'media-all-delete.tv-updated', req.user);
  const freedBytes = rows.reduce((sum, row) => sum + Number(row.size_bytes || 0), 0);
  res.json({ success: true, message: `Deleted ${rows.length} media item(s) from the library and Supabase Storage.`, deletedCount: rows.length, deletedFiles: paths.length, freedBytes });
}));
app.delete('/api/media/:id', auth, adminOnly, asyncRoute(async (req, res) => {
  const { data: row, error: findError } = await adminClient.from('media').select('*').eq('id', req.params.id).maybeSingle();
  if (findError) throw new Error(`Unable to find media: ${findError.message}`);
  if (!row) return res.status(404).json({ success: false, message: 'Media not found' });
  const { error: storageError } = await adminClient.storage.from(BUCKET).remove([row.storage_path]);
  if (storageError) throw new Error(`Unable to delete cloud media file: ${storageError.message}`);
  const { error } = await adminClient.from('media').delete().eq('id', row.id);
  if (error) throw new Error(`Unable to delete media record: ${error.message}`);
  const state = await saveState({}, 'media.deleted', req.user);
  await publishSelectedState(state, ['media', 'mediaMap'], 'media-delete.tv-updated', req.user);
  await logActivity('media.deleted', { id: row.id, name: row.name, storagePath: row.storage_path, freedBytes: Number(row.size_bytes || 0) }, req.user);
  res.json({ success: true, message: 'Media deleted from the library and Supabase Storage.', freedBytes: Number(row.size_bytes || 0) });
}));

app.post('/api/publish', auth, adminOnly, asyncRoute(async (req, res) => {
  let state = await getState();
  if (Array.isArray(req.body?.slides)) state = await saveState({ slides: req.body.slides }, 'slides.saved-before-publish', req.user);
  const active = (state.slides || []).filter((slide) => slide.active !== false);
  if (!active.length) return res.status(400).json({ success: false, message: 'Select at least one active slide before publishing.' });
  const published = await publishSelectedState(state, ['slides', 'media', 'mediaMap'], 'playlist.published', req.user);
  fs.writeFileSync(path.join(CACHE_DIR, 'media-manifest.json'), JSON.stringify({ version: published.version, urls: (published.media || []).map((item) => item.url) }, null, 2));
  res.json({ success: true, message: 'Playlist saved and published successfully.', version: published.version, publishedAt: published.publishedAt });
}));
app.post('/api/sync-now', auth, adminOnly, asyncRoute(async (req, res) => {
  const state = await getState();
  const published = await getPublished();
  state.publishedVersion = Number(state.publishedVersion || published.version || 0) + 1;
  state.settings.lastSyncTime = nowIso();
  published.version = state.publishedVersion;
  published.publishedAt = nowIso();
  await writeState(state, req.user.id);
  await writePublished(published, req.user.id);
  await logActivity('tv.sync-now', { version: published.version }, req.user);
  broadcastTvUpdate('tv.sync-now', published.version);
  res.json({ success: true, message: 'Current published TV content synchronized.', version: published.version, publishedAt: published.publishedAt });
}));
app.get('/api/tv-events', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();
  res.write('retry: 3000\n');
  res.write(`event: connected\ndata: ${JSON.stringify({ connected: true, at: nowIso() })}\n\n`);
  tvEventClients.add(res);
  const keepAlive = setInterval(() => { try { res.write(`: keepalive ${Date.now()}\n\n`); } catch {} }, 25000);
  req.on('close', () => { clearInterval(keepAlive); tvEventClients.delete(res); });
});
app.get('/api/tv-state', asyncRoute(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ success: true, ...(await getPublished()) });
}));
app.post('/api/tv-heartbeat', (req, res) => { tvLastSeen = nowIso(); res.json({ success: true, lastSeen: tvLastSeen }); });
app.post('/api/tv-reload', auth, adminOnly, asyncRoute(async (req, res) => {
  tvReloadMarker = { requestedAt: nowIso(), requestedBy: req.user.sub, nonce: makeId('reload') };
  await logActivity('tv.reload-requested', tvReloadMarker, req.user);
  broadcastTvEvent('reload', tvReloadMarker);
  res.json({ success: true, ...tvReloadMarker });
}));
app.get('/api/tv-reload', (req, res) => res.json(tvReloadMarker));

app.get('/api/backup/export', auth, adminOnly, asyncRoute(async (req, res) => {
  const state = await getState();
  const media = await getMedia();
  state.settings.lastBackupAt = nowIso();
  await writeState(state, req.user.id);
  const backup = { format: 'ADSA-UPDATES-BACKUP', version: VERSION, backend: 'supabase', exportedAt: state.settings.lastBackupAt, state, media };
  await logActivity('backup.exported', { mediaCount: media.length }, req.user);
  res.setHeader('Content-Disposition', `attachment; filename="adsa-updates-supabase-backup-${new Date().toISOString().slice(0, 10)}.json"`);
  res.json(backup);
}));
app.post('/api/backup/import', auth, adminOnly, asyncRoute(async (req, res) => {
  const backup = req.body;
  if (backup?.format !== 'ADSA-UPDATES-BACKUP' || !backup.state) return res.status(400).json({ success: false, message: 'Invalid ADSA backup file' });
  await writeState(normalizeState(backup.state), req.user.id);
  if (Array.isArray(backup.state.presets)) await savePresetRows(backup.state.presets);
  await logActivity('backup.imported', { mediaMetadataIgnored: true }, req.user);
  res.json({ success: true, message: 'Backup state imported. Existing Supabase media files were preserved. Publish after checking the data.' });
}));
app.post('/api/reset-settings', auth, adminOnly, asyncRoute(async (req, res) => {
  const current = await getState();
  const state = await saveState({ settings: defaultState.settings, reminder: defaultState.reminder }, 'settings.reset', req.user);
  state.slides = current.slides; state.presets = current.presets; state.wings = current.wings;
  state.specialMessage = current.specialMessage; state.committeePoster = current.committeePoster;
  await writeState(state, req.user.id);
  res.json({ success: true, message: 'Settings reset. Uploaded media, slides, presets, wings and marks were preserved.', settings: state.settings, reminder: state.reminder });
}));
app.post('/api/cache/clear', auth, adminOnly, asyncRoute(async (req, res) => {
  for (const name of fs.readdirSync(CACHE_DIR)) { try { fs.rmSync(path.join(CACHE_DIR, name), { recursive: true, force: true }); } catch {} }
  await logActivity('cache.cleared', {}, req.user);
  res.json({ success: true, message: 'Local preview cache cleared. Supabase media and data were not deleted.' });
}));
app.get('/api/activity', auth, adminOnly, asyncRoute(async (req, res) => {
  const { data, error } = await adminClient.from('activity_logs').select('*').order('created_at', { ascending: false }).limit(200);
  if (error) throw new Error(`Unable to read activity log: ${error.message}`);
  const activity = (data || []).map((row) => ({ at: row.created_at, action: row.action, user: row.username || 'system', details: row.details || {} }));
  res.json({ success: true, activity });
}));
app.get('/api/system-report', auth, adminOnly, asyncRoute(async (req, res) => {
  const state = await getState();
  const mediaRows = await getMediaRows();
  const connected = Boolean(tvLastSeen) && Date.now() - new Date(tvLastSeen).getTime() < 45000;
  res.json({ success: true, generatedAt: nowIso(), serverVersion: VERSION, backend: 'supabase', node: process.version, platform: process.platform, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, port: PORT, publicBaseUrl: PUBLIC_BASE_URL, supabaseUrl: SUPABASE_URL, mediaCount: mediaRows.length, mediaSize: humanBytes(mediaRows.reduce((sum, row) => sum + Number(row.size_bytes || 0), 0)), cacheSize: humanBytes(directorySize(CACHE_DIR)), slides: (state.slides || []).length, activeSlides: (state.slides || []).filter((slide) => slide.active !== false).length, publishedVersion: state.publishedVersion || 0, lastSyncTime: state.settings?.lastSyncTime || 'Never', lastBackupAt: state.settings?.lastBackupAt || null, tvConnected: connected, tvLastSeen, orientationRatio: state.settings.orientationRatio, tvRotation: state.settings.tvRotation, videoSoundEnabled: Boolean(state.settings.videoSoundEnabled) });
}));

app.use('/tv', express.static(path.join(PUBLIC_DIR, 'tv'), { index: 'index.html', maxAge: '5m' }));
app.use('/admin', express.static(path.join(PUBLIC_DIR, 'admin'), { index: 'index.html', maxAge: '5m' }));
app.get('/usthad', (req, res) => res.redirect('/admin'));
app.get('/', (req, res) => res.redirect('/admin'));
app.get('/admin/*', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'admin', 'index.html')));
app.get('/usthad/*', (req, res) => res.redirect('/admin'));
app.get('/tv/*', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'tv', 'index.html')));
app.use((error, req, res, next) => {
  console.error(error);
  logActivity('server.error', { message: error.message, path: req.path }).catch(() => {});
  const status = error instanceof multer.MulterError ? 400 : 500;
  res.status(status).json({ success: false, message: error.message || 'Server error' });
});
app.use((req, res) => res.status(404).json({ success: false, message: 'Route not found', path: req.path }));

app.listen(PORT, '0.0.0.0', () => {
  console.log(`ADSA Updates Supabase runtime v${VERSION}`);
  console.log(`Admin: http://localhost:${PORT}/admin`);
  console.log(`TV:    http://localhost:${PORT}/tv`);
});
