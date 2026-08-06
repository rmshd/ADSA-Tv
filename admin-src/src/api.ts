import { createClient, Session } from '@supabase/supabase-js';
import { defaultSettings } from './data';

export type ApiUser = { username: string; role: 'admin' | 'usthad'; mustChangePassword?: boolean };

type SupabaseConfig = {
  url: string;
  publishableKey: string;
  bucket?: string;
};

declare global {
  interface Window {
    __ADSA_SUPABASE_CONFIG__?: SupabaseConfig;
  }
}

const COMMON_TOKEN_KEY = 'adsa_auth_token';
const LEGACY_TOKEN_KEYS = ['adsa_admin_auth_token', 'adsa_usthad_auth_token'];
const config = window.__ADSA_SUPABASE_CONFIG__;

if (!config?.url || !config?.publishableKey) {
  throw new Error('ADSA Supabase browser configuration is missing. Rebuild the Firebase package.');
}

const BUCKET = config.bucket || 'adsa-media';
const VERSION = '4.0.0-firebase-supabase';
const supabase = createClient(config.url, config.publishableKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true
  }
});

let writeQueue: Promise<unknown> = Promise.resolve();

function enqueueWrite<T>(operation: () => Promise<T>): Promise<T> {
  const next = writeQueue.then(operation, operation);
  writeQueue = next.then(() => undefined, () => undefined);
  return next;
}

export const getToken = () => {
  const current = localStorage.getItem(COMMON_TOKEN_KEY);
  if (current) return current;
  for (const key of LEGACY_TOKEN_KEYS) {
    const legacy = localStorage.getItem(key);
    if (legacy) {
      localStorage.setItem(COMMON_TOKEN_KEY, legacy);
      LEGACY_TOKEN_KEYS.forEach(oldKey => localStorage.removeItem(oldKey));
      return legacy;
    }
  }
  return '';
};

export const setToken = (token: string) => {
  if (token) localStorage.setItem(COMMON_TOKEN_KEY, token);
  else {
    localStorage.removeItem(COMMON_TOKEN_KEY);
    void supabase.auth.signOut({ scope: 'local' });
  }
  LEGACY_TOKEN_KEYS.forEach(key => localStorage.removeItem(key));
};

supabase.auth.onAuthStateChange((_event, session) => {
  if (session?.access_token) localStorage.setItem(COMMON_TOKEN_KEY, session.access_token);
  else localStorage.removeItem(COMMON_TOKEN_KEY);
});

const nowIso = () => new Date().toISOString();
const randomId = (prefix: string) => {
  const suffix = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  return `${prefix}-${suffix}`;
};

function usernameToEmail(username: string) {
  const value = String(username || '').trim().toLowerCase();
  if (value === 'admin') return 'admin@adsa-updates.example.com';
  if (value === 'usthad') return 'usthad@adsa-updates.example.com';
  if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value)) return value;
  return '';
}

function humanBytes(bytes: number) {
  const units = ['B', 'KB', 'MB', 'GB'];
  let value = Number(bytes || 0);
  let index = 0;
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024;
    index += 1;
  }
  return `${value.toFixed(index ? 1 : 0)} ${units[index]}`;
}

function cleanName(name: string) {
  return String(name || 'file')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 120) || 'file';
}

function mediaType(file: File): 'image' | 'video' | 'poster' | 'background' {
  const mime = String(file.type || '').toLowerCase();
  const name = String(file.name || '').toLowerCase();
  if (mime.startsWith('video/') || /\.(mp4|webm)$/i.test(name)) return 'video';
  if (/poster/i.test(name)) return 'poster';
  if (/background|\bbg\b/i.test(name)) return 'background';
  return 'image';
}

function mediaFolder(type: string) {
  if (type === 'video') return 'videos';
  if (type === 'poster' || type === 'reusable') return 'posters';
  if (type === 'background') return 'backgrounds';
  return 'images';
}

function publicMediaUrl(storagePath: string) {
  return supabase.storage.from(BUCKET).getPublicUrl(storagePath).data.publicUrl;
}

function dbMediaToClient(row: any) {
  return {
    id: row.id,
    name: row.name,
    type: row.type,
    size: humanBytes(Number(row.size_bytes || 0)),
    sizeBytes: Number(row.size_bytes || 0),
    url: publicMediaUrl(row.storage_path),
    fileName: String(row.storage_path || '').split('/').pop() || '',
    storagePath: row.storage_path,
    bucket: row.bucket || BUCKET,
    mimeType: row.mime_type || '',
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function dbPresetToClient(row: any) {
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

function presetToDb(preset: any, index: number) {
  return {
    id: preset.id,
    type: preset.type || 'custom',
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

function parseBody(options: RequestInit) {
  if (!options.body) return {};
  if (options.body instanceof FormData) return options.body;
  if (typeof options.body === 'string') return JSON.parse(options.body || '{}');
  return options.body as any;
}

async function currentSession(): Promise<Session> {
  const { data, error } = await supabase.auth.getSession();
  if (error || !data.session) {
    setToken('');
    throw new Error('Login required');
  }
  setToken(data.session.access_token);
  return data.session;
}

async function currentProfile() {
  const session = await currentSession();
  const { data, error } = await supabase
    .from('profiles')
    .select('id, username, role')
    .eq('id', session.user.id)
    .single();
  if (error || !data) throw new Error(error?.message || 'User profile not found');
  return { ...data, email: session.user.email || '' } as { id: string; username: string; role: 'admin' | 'usthad'; email: string };
}

async function requireAdmin() {
  const profile = await currentProfile();
  if (profile.role !== 'admin') throw new Error('Admin access required');
  return profile;
}

async function getMediaRows() {
  const { data, error } = await supabase.from('media').select('*').order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return data || [];
}

async function getMedia() {
  return (await getMediaRows()).map(dbMediaToClient);
}

async function getPresets() {
  const { data, error } = await supabase.from('message_presets').select('*').order('sort_order', { ascending: true });
  if (error) throw new Error(error.message);
  return (data || []).map(dbPresetToClient);
}

async function getStateJson() {
  const { data, error } = await supabase.from('app_state').select('state_json').eq('id', 1).single();
  if (error) throw new Error(error.message);
  return { ...(data?.state_json || {}) } as any;
}

async function getPublishedRow() {
  const { data, error } = await supabase
    .from('published_state')
    .select('version, state_json, published_at')
    .eq('id', 1)
    .single();
  if (error) throw new Error(error.message);
  return {
    ...(data?.state_json || {}),
    version: Number(data?.version || 0),
    publishedAt: data?.published_at
  } as any;
}

async function saveStateJson(nextState: any) {
  const { error } = await supabase.rpc('save_app_state', { p_state: nextState });
  if (error) throw new Error(error.message);
  return nextState;
}

async function saveStatePatch(patch: any) {
  const current = await getStateJson();
  const next = { ...current, ...patch, updatedAt: nowIso() };
  await saveStateJson(next);
  return next;
}

async function logActivity(action: string, details: any = {}) {
  try {
    const profile = await currentProfile();
    await supabase.from('activity_logs').insert({
      user_id: profile.id,
      username: profile.username,
      role: profile.role,
      action,
      details,
      created_at: nowIso()
    });
  } catch {
    // Logging must never block core actions.
  }
}

function buildPublished(state: any, media: any[]) {
  const slides = [...(state.slides || [])]
    .filter((slide: any) => slide.active !== false)
    .sort((a: any, b: any) => (a.order || 0) - (b.order || 0));

  if (state.committeePoster?.showOnMainScreen && state.committeePoster.mediaId) {
    slides.push({
      id: 'system-working-committee-poster',
      name: 'Working Committee Poster',
      active: true,
      order: slides.length + 1,
      duration: Math.max(3, Math.min(300, Number(state.committeePoster.duration) || Number.parseInt(state.settings?.defaultImageDuration) || 10)),
      playFullVideo: false,
      transition: { effect: 'Fade', speed: 'Normal' },
      kind: 'committeePoster',
      committeePoster: state.committeePoster,
      layout: {
        type: 'full',
        zones: [{ id: 'zone-1', mediaId: state.committeePoster.mediaId, fit: state.committeePoster.fit === 'cover' ? 'cover' : 'contain' }],
        customElements: []
      }
    });
  }

  const wings = [...(state.wings || [])]
    .filter((wing: any) => wing.status === 'active')
    .sort((a: any, b: any) => (b.marks || 0) - (a.marks || 0));

  return {
    slides,
    media,
    mediaMap: Object.fromEntries(media.map(item => [item.id, item])),
    specialMessage: state.specialMessage,
    committeePoster: state.committeePoster,
    ranking: wings.slice(0, 10).map((wing: any, index: number) => ({ rank: index + 1, id: wing.id, name: wing.name })),
    bestWing: wings[0] ? { id: wings[0].id, name: wings[0].name } : null,
    reminder: { ...(state.reminder || {}), heading: 'Weekly Meeting Day' },
    subWingDisplay: state.subWingDisplay || { showRanking: true },
    settings: state.settings,
    publicBaseUrl: window.location.origin
  };
}

async function writePublishedSelected(state: any, fields: string[], transform?: (published: any, built: any) => any) {
  const profile = await requireAdmin();
  const media = await getMedia();
  const built = buildPublished(state, media);
  const previous = await getPublishedRow();
  const nextVersion = Number(state.publishedVersion || previous.version || 0) + 1;
  const publishedAt = nowIso();
  state.publishedVersion = nextVersion;
  state.settings = { ...(state.settings || {}), lastSyncTime: publishedAt };
  await saveStateJson(state);

  let published: any = {
    ...previous,
    version: nextVersion,
    publishedAt,
    publicBaseUrl: window.location.origin
  };
  for (const field of fields) published[field] = built[field];
  if (transform) published = transform(published, built) || published;

  const stateJson = { ...published };
  delete stateJson.version;
  delete stateJson.publishedAt;

  const { error } = await supabase.from('published_state').upsert({
    id: 1,
    version: nextVersion,
    state_json: stateJson,
    published_at: publishedAt,
    published_by: profile.id
  }, { onConflict: 'id' });
  if (error) throw new Error(error.message);
  return published;
}

async function savePresets(presets: any[]) {
  await requireAdmin();
  const rows = presets.map(presetToDb);
  const { data: existing, error: existingError } = await supabase.from('message_presets').select('id');
  if (existingError) throw new Error(existingError.message);
  const requested = new Set(rows.map(row => row.id));
  const removed = (existing || []).map(row => row.id).filter(id => !requested.has(id));
  if (removed.length) {
    const { error } = await supabase.from('message_presets').delete().in('id', removed);
    if (error) throw new Error(error.message);
  }
  if (rows.length) {
    const { error } = await supabase.from('message_presets').upsert(rows, { onConflict: 'id' });
    if (error) throw new Error(error.message);
  }
  const state = await saveStatePatch({ presets });
  await logActivity('presets.saved', { count: presets.length });
  return state;
}

async function uploadMedia(form: FormData) {
  const profile = await requireAdmin();
  const file = form.get('file');
  if (!(file instanceof File)) throw new Error('Select a media file');
  const allowedMime = /^(image\/(jpeg|png|webp)|video\/(mp4|webm))$/i.test(file.type);
  const allowedExtension = /\.(png|jpe?g|webp|mp4|webm)$/i.test(file.name);
  if (!allowedMime || !allowedExtension) throw new Error('Supported formats: JPG, PNG, WebP, MP4, WebM');
  if (file.size > 50 * 1024 * 1024) throw new Error('Maximum file size is 50 MB');

  const type = mediaType(file);
  const storagePath = `${mediaFolder(type)}/${Date.now()}-${Math.random().toString(16).slice(2, 10)}-${cleanName(file.name)}`;
  const { error: uploadError } = await supabase.storage.from(BUCKET).upload(storagePath, file, {
    contentType: file.type,
    cacheControl: '31536000',
    upsert: false
  });
  if (uploadError) throw new Error(`Cloud upload failed: ${uploadError.message}`);

  const row = {
    id: randomId('media'),
    name: file.name,
    type,
    size_bytes: file.size,
    bucket: BUCKET,
    storage_path: storagePath,
    mime_type: file.type,
    created_at: nowIso(),
    updated_at: nowIso(),
    uploaded_by: profile.id
  };
  const { data, error } = await supabase.from('media').insert(row).select('*').single();
  if (error) {
    await supabase.storage.from(BUCKET).remove([storagePath]);
    throw new Error(error.message);
  }
  await logActivity('media.uploaded', { id: row.id, name: row.name, type });
  return dbMediaToClient(data);
}

async function deleteMedia(id: string) {
  await requireAdmin();
  const { data: row, error: findError } = await supabase.from('media').select('*').eq('id', id).maybeSingle();
  if (findError) throw new Error(findError.message);
  if (!row) throw new Error('Media not found');
  const { error: storageError } = await supabase.storage.from(BUCKET).remove([row.storage_path]);
  if (storageError) throw new Error(storageError.message);
  const { error } = await supabase.from('media').delete().eq('id', id);
  if (error) throw new Error(error.message);
  const state = await getStateJson();
  await writePublishedSelected(state, ['media', 'mediaMap']);
  await logActivity('media.deleted', { id, name: row.name });
  return Number(row.size_bytes || 0);
}

async function deleteAllMedia(confirmText: string) {
  await requireAdmin();
  if (confirmText !== 'DELETE ALL MEDIA') throw new Error('Type DELETE ALL MEDIA to confirm.');
  const rows = await getMediaRows();
  const paths = rows.map(row => row.storage_path);
  if (paths.length) {
    const { error } = await supabase.storage.from(BUCKET).remove(paths);
    if (error) throw new Error(error.message);
  }
  if (rows.length) {
    const { error } = await supabase.from('media').delete().in('id', rows.map(row => row.id));
    if (error) throw new Error(error.message);
  }
  const state = await getStateJson();
  await writePublishedSelected(state, ['media', 'mediaMap']);
  await logActivity('media.all-deleted', { count: rows.length });
  return rows;
}

async function tvPresenceStatus() {
  const channel = supabase.channel(`adsa-tv-presence-check-${Date.now()}`, {
    config: { presence: { key: `admin-check-${Date.now()}` } }
  });
  return new Promise<{ connected: boolean; lastSeen: string | null }>((resolve) => {
    let finished = false;
    const finish = async () => {
      if (finished) return;
      finished = true;
      const state = channel.presenceState() as Record<string, any[]>;
      const entries = Object.values(state).flat();
      const tvEntries = entries.filter((entry: any) => entry?.device === 'tv-main');
      const lastSeen = tvEntries.map((entry: any) => String(entry?.seenAt || '')).sort().pop() || null;
      await supabase.removeChannel(channel);
      resolve({ connected: tvEntries.length > 0, lastSeen });
    };
    const timeout = window.setTimeout(finish, 1400);
    channel.on('presence', { event: 'sync' }, () => {
      window.clearTimeout(timeout);
      window.setTimeout(finish, 200);
    });
    channel.subscribe(status => {
      if (status === 'SUBSCRIBED') void channel.track({ device: 'admin-check', seenAt: nowIso() });
      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        window.clearTimeout(timeout);
        void finish();
      }
    });
  });
}

async function dispatch(path: string, options: RequestInit): Promise<any> {
  const method = String(options.method || 'GET').toUpperCase();
  const pathname = new URL(path, window.location.origin).pathname;
  const body: any = parseBody(options);

  if (pathname === '/api/login' && method === 'POST') {
    const email = usernameToEmail(body.username);
    if (!email) throw new Error('Invalid username');
    const { data, error } = await supabase.auth.signInWithPassword({ email, password: String(body.password || '') });
    if (error || !data.session) throw new Error('Invalid username or password');
    const { data: profile, error: profileError } = await supabase.from('profiles').select('username, role').eq('id', data.user.id).single();
    if (profileError || !profile) throw new Error('User profile not found');
    setToken(data.session.access_token);
    return { token: data.session.access_token, user: { username: profile.username, role: profile.role } };
  }

  if (pathname === '/api/health') {
    return { success: true, version: VERSION, backend: 'firebase-hosting+supabase', timezone: Intl.DateTimeFormat().resolvedOptions().timeZone };
  }

  if (pathname === '/api/tv-state') {
    return { success: true, ...(await getPublishedRow()) };
  }

  if (pathname === '/api/state') {
    const profile = await currentProfile();
    const presets = await getPresets();
    if (profile.role === 'usthad') {
      const { data, error } = await supabase.from('special_message').select('*').eq('id', 1).single();
      if (error) throw new Error(error.message);
      return {
        success: true,
        user: { username: profile.username, role: profile.role },
        presets,
        specialMessage: {
          presetId: data.preset_id || 'Custom Message',
          title: data.title || '',
          caption: data.caption || '',
          time: data.display_time || '',
          active: Boolean(data.active),
          updatedAt: data.updated_at
        },
        tvState: await getPublishedRow()
      };
    }
    const state = await getStateJson();
    const mediaRows = await getMediaRows();
    const mediaFiles = mediaRows.map(dbMediaToClient);
    state.settings = {
      ...defaultSettings,
      ...(state.settings || {}),
      mediaSize: humanBytes(mediaRows.reduce((sum, row) => sum + Number(row.size_bytes || 0), 0)),
      cacheSize: 'Browser cache'
    };
    return {
      success: true,
      user: { username: profile.username, role: profile.role },
      ...state,
      presets,
      mediaFiles,
      system: { version: VERSION, backend: 'firebase-hosting+supabase', publicBaseUrl: window.location.origin, supabaseUrl: config.url }
    };
  }

  if (pathname === '/api/tv-status') {
    await requireAdmin();
    const published = await getPublishedRow();
    const state = await getStateJson();
    const presence = await tvPresenceStatus();
    return {
      success: true,
      ...presence,
      publishedVersion: published.version,
      lastSyncTime: state.settings?.lastSyncTime || published.publishedAt || 'Never',
      mediaSize: state.settings?.mediaSize || '0 B',
      cacheSize: 'Browser cache'
    };
  }

  if (pathname === '/api/system-report') {
    await requireAdmin();
    const [state, mediaRows, published, presence] = await Promise.all([getStateJson(), getMediaRows(), getPublishedRow(), tvPresenceStatus()]);
    return {
      success: true,
      generatedAt: nowIso(),
      serverVersion: VERSION,
      backend: 'firebase-hosting+supabase',
      node: 'Firebase Hosting (static)',
      platform: navigator.platform || 'Browser',
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      publicBaseUrl: window.location.origin,
      supabaseUrl: config.url,
      mediaCount: mediaRows.length,
      mediaSize: humanBytes(mediaRows.reduce((sum, row) => sum + Number(row.size_bytes || 0), 0)),
      cacheSize: 'Browser cache',
      slides: (state.slides || []).length,
      activeSlides: (state.slides || []).filter((slide: any) => slide.active !== false).length,
      publishedVersion: published.version,
      lastSyncTime: state.settings?.lastSyncTime || published.publishedAt || 'Never',
      lastBackupAt: state.settings?.lastBackupAt || null,
      tvConnected: presence.connected,
      tvLastSeen: presence.lastSeen,
      orientationRatio: state.settings?.orientationRatio,
      tvRotation: state.settings?.tvRotation,
      videoSoundEnabled: Boolean(state.settings?.videoSoundEnabled)
    };
  }

  if (pathname === '/api/slides' && method === 'PUT') {
    await requireAdmin();
    const state = await saveStatePatch({ slides: Array.isArray(body.slides) ? body.slides : [] });
    await logActivity('slides.saved');
    return { success: true, slides: state.slides };
  }

  if (pathname === '/api/presets' && method === 'PUT') {
    const presets = Array.isArray(body.presets) ? body.presets : [];
    const state = await savePresets(presets);
    return { success: true, presets: state.presets };
  }

  if (pathname === '/api/wings' && method === 'PUT') {
    await requireAdmin();
    const state = await saveStatePatch({ wings: Array.isArray(body.wings) ? body.wings : [] });
    return { success: true, wings: state.wings, draft: true };
  }

  if (pathname === '/api/settings' && method === 'PUT') {
    await requireAdmin();
    const state = await saveStatePatch({ settings: { ...defaultSettings, ...(body.settings || {}) } });
    await writePublishedSelected(state, ['settings']);
    return { success: true, settings: state.settings };
  }

  if (pathname === '/api/subwing-display' && method === 'PUT') {
    await requireAdmin();
    const subWingDisplay = { showRanking: body.showRanking !== false };
    const state = await saveStatePatch({ subWingDisplay });
    return { success: true, subWingDisplay: state.subWingDisplay, draft: true };
  }

  if (pathname === '/api/reminder' && method === 'PUT') {
    await requireAdmin();
    const reminder = { ...body, heading: 'Weekly Meeting Day', startTime: '06:00', endTime: '23:59', updatedAt: nowIso() };
    const state = await saveStatePatch({ reminder });
    return { success: true, reminder: state.reminder, draft: true };
  }

  if (pathname === '/api/subwings/publish' && method === 'POST') {
    await requireAdmin();
    const current = await getStateJson();
    const wings = Array.isArray(body.wings) ? body.wings : current.wings;
    const reminder = { ...(body.reminder || current.reminder), heading: 'Weekly Meeting Day', startTime: '06:00', endTime: '23:59', updatedAt: nowIso() };
    if (reminder.enabled && (!Array.isArray(reminder.selectedDays) || reminder.selectedDays.length === 0)) throw new Error('Select at least one meeting day.');
    const subWingDisplay = { ...(current.subWingDisplay || { showRanking: true }), ...(body.subWingDisplay || {}) };
    const state = await saveStateJson({ ...current, wings, reminder, subWingDisplay, updatedAt: nowIso() });
    const published = await writePublishedSelected(state, ['ranking', 'bestWing', 'reminder', 'subWingDisplay']);
    await logActivity('subwings.tv-published', { version: published.version });
    return { success: true, message: 'Sub-wings and meeting reminder published successfully.', version: published.version, wings, reminder, subWingDisplay };
  }

  if (pathname === '/api/special-message' && method === 'PUT') {
    const profile = await currentProfile();
    if (!['admin', 'usthad'].includes(profile.role)) throw new Error('Access denied');
    const specialMessage = {
      presetId: body.presetId || 'Custom Message',
      title: String(body.title || '').slice(0, 180),
      caption: String(body.caption || '').slice(0, 1200),
      time: String(body.time || '').slice(0, 10),
      active: Boolean(body.active),
      updatedAt: nowIso()
    };
    const { error } = await supabase.rpc('publish_special_message', {
      p_preset_id: specialMessage.presetId === 'Custom Message' ? '' : specialMessage.presetId,
      p_title: specialMessage.title,
      p_caption: specialMessage.caption,
      p_display_time: specialMessage.time,
      p_active: specialMessage.active
    });
    if (error) throw new Error(error.message);
    await logActivity('special-message.tv-updated');
    return { success: true, specialMessage };
  }

  if (pathname === '/api/committee-poster' && method === 'PUT') {
    await requireAdmin();
    const committeePoster = {
      mediaId: String(body.mediaId || ''),
      meetingDate: String(body.meetingDate || ''),
      meetingTime: String(body.meetingTime || ''),
      showOnMainScreen: Boolean(body.showOnMainScreen),
      duration: Math.max(3, Math.min(300, Number(body.duration) || 10)),
      fit: body.fit === 'cover' ? 'cover' : 'contain',
      showDetails: body.showDetails !== false,
      updatedAt: nowIso()
    };
    const state = await saveStatePatch({ committeePoster });
    await writePublishedSelected(state, ['committeePoster', 'media', 'mediaMap'], (published, built) => {
      const normalSlides = (published.slides || []).filter((slide: any) => slide.id !== 'system-working-committee-poster');
      const committeeSlide = (built.slides || []).find((slide: any) => slide.id === 'system-working-committee-poster');
      published.slides = committeeSlide ? [...normalSlides, committeeSlide] : normalSlides;
      return published;
    });
    return { success: true, committeePoster };
  }

  if (pathname === '/api/media/upload' && method === 'POST') {
    return { success: true, media: await uploadMedia(body as FormData) };
  }

  const mediaMatch = pathname.match(/^\/api\/media\/([^/]+)$/);
  if (mediaMatch && method === 'PATCH') {
    await requireAdmin();
    const name = String(body.name || '').trim().slice(0, 180);
    if (!name) throw new Error('Media name is required');
    const { data, error } = await supabase.from('media').update({ name, updated_at: nowIso() }).eq('id', mediaMatch[1]).select('*').single();
    if (error) throw new Error(error.message);
    await logActivity('media.renamed', { id: mediaMatch[1], name });
    return { success: true, media: dbMediaToClient(data) };
  }
  if (mediaMatch && method === 'DELETE') {
    const freedBytes = await deleteMedia(mediaMatch[1]);
    return { success: true, message: 'Media deleted from the library and Supabase Storage.', freedBytes };
  }

  if (pathname === '/api/media' && method === 'DELETE') {
    const rows = await deleteAllMedia(String(body.confirm || ''));
    return { success: true, message: `Deleted ${rows.length} media item(s) from the library and Supabase Storage.`, deletedCount: rows.length };
  }

  if (pathname === '/api/publish' && method === 'POST') {
    await requireAdmin();
    let state = await getStateJson();
    if (Array.isArray(body.slides)) state = await saveStateJson({ ...state, slides: body.slides, updatedAt: nowIso() });
    const active = (state.slides || []).filter((slide: any) => slide.active !== false);
    if (!active.length) throw new Error('Select at least one active slide before publishing.');
    const published = await writePublishedSelected(state, ['slides', 'media', 'mediaMap']);
    await logActivity('playlist.published', { version: published.version });
    return { success: true, message: 'Playlist saved and published successfully.', version: published.version, publishedAt: published.publishedAt };
  }

  if (pathname === '/api/sync-now' && method === 'POST') {
    await requireAdmin();
    const state = await getStateJson();
    const published = await writePublishedSelected(state, ['slides', 'media', 'mediaMap', 'specialMessage', 'committeePoster', 'ranking', 'bestWing', 'reminder', 'subWingDisplay', 'settings']);
    return { success: true, message: 'Current published TV content synchronized.', version: published.version, publishedAt: published.publishedAt };
  }

  if (pathname === '/api/tv-reload' && method === 'POST') {
    await requireAdmin();
    const state = await getStateJson();
    const previous = await getPublishedRow();
    const profile = await currentProfile();
    const version = Number(previous.version || 0) + 1;
    const stateJson = { ...previous, tvReloadNonce: randomId('reload'), tvReloadRequestedAt: nowIso() };
    delete stateJson.version;
    delete stateJson.publishedAt;
    const { error } = await supabase.from('published_state').upsert({ id: 1, version, state_json: stateJson, published_at: nowIso(), published_by: profile.id }, { onConflict: 'id' });
    if (error) throw new Error(error.message);
    state.publishedVersion = version;
    await saveStateJson(state);
    return { success: true, nonce: stateJson.tvReloadNonce };
  }

  if (pathname === '/api/cache/clear' && method === 'POST') {
    if ('caches' in window) {
      for (const key of await caches.keys()) await caches.delete(key);
    }
    return { success: true, message: 'Browser and TV web caches cleared. Supabase media and data were not deleted.' };
  }

  if (pathname === '/api/backup/export') {
    await requireAdmin();
    const state = await getStateJson();
    const media = await getMedia();
    const exportedAt = nowIso();
    state.settings = { ...(state.settings || {}), lastBackupAt: exportedAt };
    await saveStateJson(state);
    return { format: 'ADSA-UPDATES-BACKUP', version: VERSION, backend: 'firebase-hosting+supabase', exportedAt, state, media };
  }

  if (pathname === '/api/backup/import' && method === 'POST') {
    await requireAdmin();
    if (body?.format !== 'ADSA-UPDATES-BACKUP' || !body.state) throw new Error('Invalid ADSA backup file');
    await saveStateJson(body.state);
    if (Array.isArray(body.state.presets)) await savePresets(body.state.presets);
    return { success: true, message: 'Backup state imported. Existing Supabase media files were preserved. Publish after checking the data.' };
  }

  if (pathname === '/api/reset-settings' && method === 'POST') {
    await requireAdmin();
    const current = await getStateJson();
    const reminder = { enabled: false, selectedDays: ['monday'], heading: 'Weekly Meeting Day', startTime: '06:00', endTime: '23:59', updatedAt: nowIso() };
    const state = await saveStateJson({ ...current, settings: defaultSettings, reminder, updatedAt: nowIso() });
    return { success: true, message: 'Settings reset. Uploaded media, slides, presets, wings and marks were preserved.', settings: state.settings, reminder: state.reminder };
  }

  if (pathname === '/api/activity') {
    await requireAdmin();
    const { data, error } = await supabase.from('activity_logs').select('*').order('created_at', { ascending: false }).limit(200);
    if (error) throw new Error(error.message);
    return { success: true, activity: (data || []).map(row => ({ at: row.created_at, action: row.action, user: row.username || 'system', details: row.details || {} })) };
  }

  if (pathname === '/api/change-password' && method === 'POST') {
    const session = await currentSession();
    const email = session.user.email;
    if (!email) throw new Error('Account email is unavailable');
    if (String(body.newPassword || '').length < 8) throw new Error('New password must be at least 8 characters');
    const { error: verifyError } = await supabase.auth.signInWithPassword({ email, password: String(body.currentPassword || '') });
    if (verifyError) throw new Error('Current password is incorrect');
    const { error } = await supabase.auth.updateUser({ password: String(body.newPassword) });
    if (error) throw new Error(error.message);
    return { success: true, message: 'Password changed successfully.' };
  }

  throw new Error(`Unsupported Firebase operation: ${method} ${pathname}`);
}

export async function api<T = any>(path: string, options: RequestInit = {}): Promise<T> {
  try {
    const method = String(options.method || 'GET').toUpperCase();
    const run = () => dispatch(path, options);
    const payload = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method) ? await enqueueWrite(run) : await run();
    return payload as T;
  } catch (error: any) {
    const message = error?.message || 'Request failed';
    if (/login required|jwt|session/i.test(message)) setToken('');
    throw new Error(message);
  }
}

export const jsonBody = (value: unknown) => JSON.stringify(value);
