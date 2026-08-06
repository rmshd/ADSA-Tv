import { useEffect, useMemo, useState } from 'react';
import {
  Cpu, Lock, Tv, Server, Monitor, RefreshCw, HardDrive, Copy, Check,
  Volume2, LogOut, RotateCcw, ChevronDown, Terminal, Download, Upload,
  Trash2, Wifi, Database, ShieldCheck
} from 'lucide-react';
import { SystemSettings } from '../types';
import { api, ApiUser, getToken } from '../api';

interface SettingsViewProps {
  settings: SystemSettings;
  setSettings: (settings: SystemSettings) => void;
  addToast: (message: string, type?: 'success' | 'error' | 'info') => void;
  resetAllData: () => void;
  user: ApiUser;
  onLogout: () => void;
  onReload: () => Promise<void>;
}

type RuntimeStatus = {
  serverOnline: boolean;
  serverVersion: string;
  tvConnected: boolean;
  tvLastSeen: string | null;
  lastSyncTime: string;
  publishedVersion: number;
  mediaSize: string;
  cacheSize: string;
  timezone: string;
  node: string;
  platform: string;
  mediaCount: number;
  activeSlides: number;
  lastBackupAt: string | null;
};

const initialStatus: RuntimeStatus = {
  serverOnline: false,
  serverVersion: 'Unknown',
  tvConnected: false,
  tvLastSeen: null,
  lastSyncTime: 'Never',
  publishedVersion: 0,
  mediaSize: '0 B',
  cacheSize: '0 B',
  timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  node: 'Unknown',
  platform: 'Unknown',
  mediaCount: 0,
  activeSlides: 0,
  lastBackupAt: null
};

function formatDate(value?: string | null) {
  if (!value || value === 'Never') return 'Never';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

function Toggle({ checked, onChange }: { checked: boolean; onChange: () => void }) {
  return (
    <label className="relative inline-flex items-center cursor-pointer select-none">
      <input type="checkbox" checked={checked} onChange={onChange} className="sr-only peer" />
      <div className="w-11 h-6 bg-slate-300 rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#078AF0]" />
    </label>
  );
}

export default function SettingsView({ settings, setSettings, addToast, resetAllData, user, onLogout, onReload }: SettingsViewProps) {
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [status, setStatus] = useState<RuntimeStatus>(initialStatus);

  const origin = window.location.origin;
  const localServerUrl = origin.includes('localhost') || origin.includes('127.0.0.1') ? origin : 'http://localhost:6060';
  const tvUrl = `${origin}/tv`;
  const adminUrl = `${origin}/admin`;

  const updateSetting = <K extends keyof SystemSettings>(key: K, value: SystemSettings[K]) => {
    setSettings({ ...settings, [key]: value });
  };

  const toggleSetting = (key: keyof SystemSettings) => updateSetting(key, !settings[key] as never);

  const toggleNotification = (key: keyof SystemSettings['adminNotifications']) => {
    setSettings({
      ...settings,
      adminNotifications: { ...settings.adminNotifications, [key]: !settings.adminNotifications[key] }
    });
  };

  const handleCopy = async (fieldId: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(fieldId);
      addToast('Copied to clipboard', 'success');
      window.setTimeout(() => setCopiedField(null), 1800);
    } catch { addToast('Copy failed', 'error'); }
  };

  const refreshStatus = async (showToast = true) => {
    setIsRefreshing(true);
    try {
      const [health, tv, report]: any[] = await Promise.all([
        api('/api/health'), api('/api/tv-status'), api('/api/system-report')
      ]);
      setStatus({
        serverOnline: true,
        serverVersion: health.version || report.serverVersion || 'Unknown',
        tvConnected: !!tv.connected,
        tvLastSeen: tv.lastSeen || null,
        lastSyncTime: tv.lastSyncTime || report.lastSyncTime || 'Never',
        publishedVersion: Number(tv.publishedVersion || report.publishedVersion || 0),
        mediaSize: report.mediaSize || tv.mediaSize || '0 B',
        cacheSize: report.cacheSize || tv.cacheSize || '0 B',
        timezone: report.timezone || health.timezone || initialStatus.timezone,
        node: report.node || 'Unknown',
        platform: report.platform || 'Unknown',
        mediaCount: Number(report.mediaCount || 0),
        activeSlides: Number(report.activeSlides || 0),
        lastBackupAt: report.lastBackupAt || settings.lastBackupAt || null
      });
      if (showToast) addToast(`Server online • v${health.version}`, 'success');
    } catch (error: any) {
      setStatus(prev => ({ ...prev, serverOnline: false, tvConnected: false }));
      if (showToast) addToast(error?.message || 'Server is offline', 'error');
    } finally { setIsRefreshing(false); }
  };

  useEffect(() => { refreshStatus(false); }, []);

  const testTvConnection = async () => {
    try {
      const response = await fetch(`/api/tv-state?_=${Date.now()}`, { cache: 'no-store' });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.message || 'TV state unavailable');
      const tv: any = await api('/api/tv-status');
      addToast(tv.connected ? 'TV Player is connected and responding.' : 'TV page is reachable, but no recent TV heartbeat was received.', tv.connected ? 'success' : 'info');
      await refreshStatus(false);
    } catch (error: any) { addToast(error?.message || 'TV connection test failed', 'error'); }
  };

  const checkApiHealth = async () => {
    try {
      const health: any = await api('/api/health');
      addToast(`API healthy • v${health.version} • ${health.timezone}`, 'success');
      await refreshStatus(false);
    } catch (error: any) { addToast(error?.message || 'API health check failed', 'error'); }
  };

  const reloadTv = async () => {
    if (!confirm('Reload the TV Player now? Current playback will restart.')) return;
    try {
      await api('/api/tv-reload', { method: 'POST' });
      addToast('TV reload signal sent.', 'success');
    } catch (error: any) { addToast(error?.message || 'Unable to reload TV', 'error'); }
  };

  const handleSyncNow = async () => {
    setIsSyncing(true);
    try {
      const result: any = await api('/api/sync-now', { method: 'POST' });
      addToast(result.message || 'TV synchronized.', 'success');
      await refreshStatus(false);
    } catch (error: any) { addToast(error?.message || 'Sync failed', 'error'); }
    finally { setIsSyncing(false); }
  };

  const handleClearCache = async (type: 'admin' | 'server') => {
    try {
      if (type === 'admin') {
        if ('caches' in window) for (const key of await caches.keys()) await caches.delete(key);
        localStorage.removeItem('adsa_admin_preview_cache');
        addToast('Admin preview cache cleared.', 'success');
      } else {
        const result: any = await api('/api/cache/clear', { method: 'POST' });
        addToast(result.message, 'success');
      }
      await refreshStatus(false);
    } catch (error: any) { addToast(error?.message || 'Cache clear failed', 'error'); }
  };

  const exportBackup = async () => {
    try {
      const response = await fetch('/api/backup/export', { headers: { Authorization: `Bearer ${getToken()}` } });
      if (!response.ok) throw new Error('Backup export failed');
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `adsa-updates-backup-${new Date().toISOString().slice(0, 10)}.json`;
      anchor.click();
      URL.revokeObjectURL(url);
      addToast('Backup exported successfully.', 'success');
      await onReload();
      await refreshStatus(false);
    } catch (error: any) { addToast(error?.message || 'Backup export failed', 'error'); }
  };

  const importBackup = () => {
    const input = document.createElement('input');
    input.type = 'file'; input.accept = '.json,application/json';
    input.onchange = async () => {
      const file = input.files?.[0]; if (!file) return;
      if (!confirm(`Import backup "${file.name}"? A pre-import backup will be created automatically.`)) return;
      try {
        const data = JSON.parse(await file.text());
        const result: any = await api('/api/backup/import', { method: 'POST', body: JSON.stringify(data) });
        addToast(result.message, 'success');
        await onReload(); await refreshStatus(false);
      } catch (error: any) { addToast(error?.message || 'Import failed', 'error'); }
    };
    input.click();
  };

  const downloadSystemReport = async () => {
    try {
      const report: any = await api('/api/system-report');
      const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url; anchor.download = `adsa-system-report-${new Date().toISOString().slice(0, 10)}.json`; anchor.click();
      URL.revokeObjectURL(url); addToast('System report downloaded.', 'success');
    } catch (error: any) { addToast(error?.message || 'Unable to download report', 'error'); }
  };

  const downloadActivityLog = async () => {
    try {
      const result: any = await api('/api/activity');
      const blob = new Blob([JSON.stringify(result.activity || [], null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url; anchor.download = `adsa-activity-log-${new Date().toISOString().slice(0, 10)}.json`; anchor.click();
      URL.revokeObjectURL(url); addToast('Activity log downloaded.', 'success');
    } catch (error: any) { addToast(error?.message || 'Unable to download activity log', 'error'); }
  };

  const changePassword = async () => {
    const currentPassword = prompt('Enter current password'); if (!currentPassword) return;
    const newPassword = prompt('Enter a new password (minimum 8 characters)'); if (!newPassword) return;
    const confirmPassword = prompt('Confirm the new password'); if (confirmPassword !== newPassword) return addToast('Passwords do not match.', 'error');
    try {
      const result: any = await api('/api/change-password', { method: 'POST', body: JSON.stringify({ currentPassword, newPassword }) });
      addToast(result.message, 'success');
    } catch (error: any) { addToast(error?.message || 'Password change failed', 'error'); }
  };

  const diagnosticsText = useMemo(() => [
    'ADSA Updates Diagnostics',
    `Server: ${status.serverOnline ? 'Online' : 'Offline'} v${status.serverVersion}`,
    `TV: ${status.tvConnected ? 'Connected' : 'Offline/Unknown'}`,
    `Published version: ${status.publishedVersion}`,
    `Node: ${status.node}`,
    `Platform: ${status.platform}`,
    `Browser: ${navigator.userAgent}`,
    `Timezone: ${status.timezone}`,
    `Orientation: ${settings.orientationRatio}`,
    `Rotation: ${settings.tvRotation}`,
    `Video sound: ${settings.videoSoundEnabled ? 'Enabled' : 'Disabled'}`
  ].join('\n'), [status, settings]);

  const section = 'bg-white rounded-[24px] border border-[#e1e8ff] p-6 shadow-sm flex flex-col gap-4';
  const action = 'bg-slate-50 hover:bg-slate-100 text-[#078AF0] font-black rounded-full py-3 text-xs tracking-wider uppercase cursor-pointer border border-slate-200';

  return (
    <div className="space-y-6 max-w-2xl mx-auto pb-12">
      <div className="flex items-center justify-between gap-4 mb-2">
        <div><h2 className="text-2xl md:text-3xl font-black text-on-surface">Settings</h2><p className="text-xs font-bold text-slate-400 uppercase tracking-widest mt-0.5">Control Center Configuration</p></div>
        <img src="/assets/logo.png" alt="Dars Logo" className="w-12 h-12 rounded-full object-contain bg-white p-1 border border-primary/20" />
      </div>

      <section className={section}>
        <h3 className="text-on-surface font-black text-lg border-b border-[#e1e8ff] pb-3 flex items-center gap-2"><Cpu className="w-5 h-5 text-primary" /> System Status</h3>
        <div className="flex justify-between text-sm"><span className="font-semibold text-slate-500">Server</span><b className={status.serverOnline ? 'text-sky-600' : 'text-rose-600'}>{status.serverOnline ? `Online • v${status.serverVersion}` : 'Offline'}</b></div>
        <div className="flex justify-between text-sm"><span className="font-semibold text-slate-500">TV Player</span><b className={status.tvConnected ? 'text-sky-600' : 'text-amber-600'}>{status.tvConnected ? 'Connected' : 'Offline / Unknown'}</b></div>
        <div className="flex justify-between text-sm"><span className="font-semibold text-slate-500">Last TV Seen</span><b className="text-[#0d1b36] text-right">{formatDate(status.tvLastSeen)}</b></div>
        <div className="flex justify-between text-sm"><span className="font-semibold text-slate-500">Last Sync</span><b className="text-[#0d1b36] text-right">{formatDate(status.lastSyncTime)}</b></div>
        <button onClick={() => refreshStatus()} disabled={isRefreshing} className={action}><RefreshCw className={`inline w-4 h-4 mr-2 ${isRefreshing ? 'animate-spin' : ''}`} />Refresh Status</button>
      </section>

      <section className={section}>
        <h3 className="text-on-surface font-black text-lg border-b border-[#e1e8ff] pb-3 flex items-center gap-2"><Lock className="w-5 h-5 text-primary" /> Account & Login</h3>
        <div className="flex justify-between text-sm"><span className="font-semibold text-slate-500">Username</span><b>{user.username}</b></div>
        <div className="flex justify-between text-sm"><span className="font-semibold text-slate-500">Role</span><b className="text-primary">{user.role === 'admin' ? 'Full Admin' : 'Usthad'}</b></div>
        <button onClick={changePassword} className={action}>Change Password</button>
        <button onClick={onLogout} className="border-2 border-rose-500 hover:bg-rose-50 text-rose-500 font-black rounded-full py-3 text-xs tracking-wider uppercase"><LogOut className="inline w-4 h-4 mr-2" />Logout</button>
      </section>

      <section className={section}>
        <h3 className="text-on-surface font-black text-lg border-b border-[#e1e8ff] pb-3 flex items-center gap-2"><Tv className="w-5 h-5 text-primary" /> TV Connection</h3>
        <div className="flex justify-between text-sm"><span className="font-semibold text-slate-500">Device</span><b>ADSA TV Player</b></div>
        <div className="relative"><input readOnly value={tvUrl} className="w-full bg-slate-50 border border-slate-200 rounded-full px-5 py-3 text-xs font-semibold pr-12" /><button onClick={() => handleCopy('tv', tvUrl)} className="absolute right-3 top-1/2 -translate-y-1/2 text-primary">{copiedField === 'tv' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}</button></div>
        <button onClick={testTvConnection} className={action}><Wifi className="inline w-4 h-4 mr-2" />Test TV Connection</button>
        <button onClick={reloadTv} className="gradient-btn text-white font-black rounded-full py-3.5 text-xs tracking-wider uppercase">Reload TV Player</button>
      </section>

      <section className={section}>
        <h3 className="text-on-surface font-black text-lg border-b border-[#e1e8ff] pb-3 flex items-center gap-2"><Server className="w-5 h-5 text-primary" /> Server Connection</h3>
        <div className="relative"><input readOnly value={localServerUrl} className="w-full bg-slate-50 border border-slate-200 rounded-full px-5 py-3 text-xs font-semibold pr-12" /><button onClick={() => handleCopy('server', localServerUrl)} className="absolute right-3 top-1/2 -translate-y-1/2 text-primary">{copiedField === 'server' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}</button></div>
        <div className="grid grid-cols-2 gap-3 text-sm"><div className="bg-slate-50 rounded-2xl p-3 text-center"><span className="block text-slate-400 text-xs">HTTP Port</span><b>6060</b></div><div className="bg-slate-50 rounded-2xl p-3 text-center"><span className="block text-slate-400 text-xs">HTTPS Port</span><b>8443</b></div></div>
        <button onClick={checkApiHealth} className={action}><ShieldCheck className="inline w-4 h-4 mr-2" />Check API Health</button>
      </section>

      <section className={section}>
        <h3 className="text-on-surface font-black text-lg border-b border-[#e1e8ff] pb-3 flex items-center gap-2"><Monitor className="w-5 h-5 text-primary" /> Display Settings</h3>
        <label className="text-xs font-black text-slate-500 uppercase">Orientation / Ratio</label>
        <select value={settings.orientationRatio || '9:16 Portrait'} onChange={e => updateSetting('orientationRatio', e.target.value as SystemSettings['orientationRatio'])} className="w-full bg-slate-50 border border-[#a3c9ff] rounded-full px-5 py-3 text-xs font-bold outline-none"><option>9:16 Portrait</option><option>16:9 Landscape</option></select>
        <label className="text-xs font-black text-slate-500 uppercase">TV Rotation</label>
        <select value={settings.tvRotation} onChange={e => updateSetting('tvRotation', e.target.value)} className="w-full bg-slate-50 border border-[#a3c9ff] rounded-full px-5 py-3 text-xs font-bold outline-none"><option>0° (No Rotation)</option><option>90° CW</option><option>90° CCW</option><option>180°</option></select>
        <div className="flex justify-between text-sm"><span className="font-semibold text-slate-500">Fullscreen Mode</span><Toggle checked={settings.fullscreenMode} onChange={() => toggleSetting('fullscreenMode')} /></div>
        <div className="flex justify-between text-sm"><span className="font-semibold text-slate-500">Keep Screen Awake</span><Toggle checked={settings.keepScreenAwake} onChange={() => toggleSetting('keepScreenAwake')} /></div>
        <p className="text-[11px] text-slate-400 font-semibold">Changes are saved and sent to the TV automatically.</p>
      </section>

      <section className={section}>
        <h3 className="text-on-surface font-black text-lg border-b border-[#e1e8ff] pb-3 flex items-center gap-2"><Volume2 className="w-5 h-5 text-primary" /> Playback Settings</h3>
        <label className="text-xs font-black text-slate-500 uppercase">Default Image Duration</label>
        <select value={settings.defaultImageDuration} onChange={e => updateSetting('defaultImageDuration', e.target.value)} className="w-full bg-slate-50 border border-[#a3c9ff] rounded-full px-5 py-3 text-xs font-bold outline-none"><option>5 Seconds</option><option>10 Seconds</option><option>15 Seconds</option><option>30 Seconds</option></select>
        <div className="flex justify-between text-sm"><span className="font-semibold text-slate-500">Play Full Video</span><Toggle checked={settings.playFullVideo} onChange={() => toggleSetting('playFullVideo')} /></div>
        <div className="flex justify-between text-sm"><span className="font-semibold text-slate-500">Enable Video Sound</span><Toggle checked={!!settings.videoSoundEnabled} onChange={() => toggleSetting('videoSoundEnabled')} /></div>
        <div className="flex justify-between text-sm"><span className="font-semibold text-slate-500">Repeat Playlist</span><Toggle checked={settings.repeatPlaylist} onChange={() => toggleSetting('repeatPlaylist')} /></div>
        <div className="flex justify-between text-sm"><span className="font-semibold text-slate-500">Download Before Playback</span><Toggle checked={settings.downloadBeforePlayback} onChange={() => toggleSetting('downloadBeforePlayback')} /></div>
        <div className="flex justify-between text-sm"><span className="font-semibold text-slate-500">Offline Cache</span><Toggle checked={settings.offlineCache} onChange={() => toggleSetting('offlineCache')} /></div>
        <p className="text-[11px] text-slate-400 font-semibold">Desktop browsers may require one click before autoplay with sound. Android TV Player permits automatic media sound.</p>
      </section>

      <section className={section}>
        <h3 className="text-on-surface font-black text-lg border-b border-[#e1e8ff] pb-3 flex items-center gap-2"><RefreshCw className={`w-5 h-5 text-primary ${isSyncing ? 'animate-spin' : ''}`} /> Sync Settings</h3>
        <div className="flex justify-between text-sm"><span className="font-semibold text-slate-500">Auto Sync</span><Toggle checked={settings.autoSync} onChange={() => toggleSetting('autoSync')} /></div>
        <select value={settings.syncInterval} onChange={e => updateSetting('syncInterval', e.target.value)} disabled={!settings.autoSync} className="w-full bg-slate-50 border border-[#a3c9ff] rounded-full px-5 py-3 text-xs font-bold outline-none disabled:opacity-50"><option>15 Seconds</option><option>30 Seconds</option><option>1 Minute</option><option>5 Minutes</option></select>
        <div className="flex justify-between text-sm"><span className="font-semibold text-slate-500">Published Version</span><b>{status.publishedVersion}</b></div>
        <button onClick={handleSyncNow} disabled={isSyncing} className="gradient-btn text-white font-black rounded-full py-3.5 text-xs tracking-wider uppercase disabled:opacity-50"><RefreshCw className={`inline w-4 h-4 mr-2 ${isSyncing ? 'animate-spin' : ''}`} />{isSyncing ? 'Syncing...' : 'Sync Now'}</button>
      </section>

      <section className={section}>
        <h3 className="text-on-surface font-black text-lg border-b border-[#e1e8ff] pb-3 flex items-center gap-2"><HardDrive className="w-5 h-5 text-primary" /> Storage & Cache</h3>
        <div className="flex justify-between text-sm"><span className="font-semibold text-slate-500">Uploaded Media</span><b>{status.mediaSize}</b></div>
        <div className="flex justify-between text-sm"><span className="font-semibold text-slate-500">Server Cache</span><b>{status.cacheSize}</b></div>
        <div className="flex justify-between text-sm"><span className="font-semibold text-slate-500">Media Items</span><b>{status.mediaCount}</b></div>
        <button onClick={() => handleClearCache('admin')} className={action}>Clear Admin Preview Cache</button>
        <button onClick={() => handleClearCache('server')} className={action}>Clear Server Cache</button>
      </section>

      <section className={section}>
        <h3 className="text-on-surface font-black text-lg border-b border-[#e1e8ff] pb-3 flex items-center gap-2"><Database className="w-5 h-5 text-primary" /> Backup & Data Management</h3>
        <div className="flex justify-between text-sm"><span className="font-semibold text-slate-500">Last Backup</span><b className="text-right">{formatDate(status.lastBackupAt)}</b></div>
        <button onClick={exportBackup} className={action}><Download className="inline w-4 h-4 mr-2" />Export Backup</button>
        <button onClick={importBackup} className={action}><Upload className="inline w-4 h-4 mr-2" />Import Backup</button>
        <button onClick={downloadSystemReport} className={action}>Download System Report</button>
        <button onClick={downloadActivityLog} className={action}>Download Activity Log</button>
      </section>

      <section className={section}>
        <h3 className="text-on-surface font-black text-lg border-b border-[#e1e8ff] pb-3 flex items-center gap-2"><Volume2 className="w-5 h-5 text-primary" /> Admin Notifications</h3>
        {Object.entries(settings.adminNotifications).map(([key, value]) => <div className="flex justify-between text-sm" key={key}><span className="font-semibold text-slate-500">{key.replace(/([A-Z])/g, ' $1').replace(/^./, c => c.toUpperCase())}</span><Toggle checked={!!value} onChange={() => toggleNotification(key as keyof SystemSettings['adminNotifications'])} /></div>)}
      </section>

      <section className="bg-white rounded-[24px] border border-[#e1e8ff] p-5 shadow-sm">
        <details className="group">
          <summary className="font-black text-lg list-none flex justify-between items-center cursor-pointer"><span className="flex gap-2 items-center"><Terminal className="w-5 h-5 text-primary" />Diagnostics</span><ChevronDown className="w-5 h-5 text-slate-400 group-open:rotate-180" /></summary>
          <div className="mt-4 pt-4 border-t text-xs space-y-3"><div className="flex justify-between"><span>Node</span><b>{status.node}</b></div><div className="flex justify-between"><span>Platform</span><b>{status.platform}</b></div><div className="flex justify-between"><span>Timezone</span><b>{status.timezone}</b></div><div className="flex justify-between"><span>Active Slides</span><b>{status.activeSlides}</b></div><button onClick={() => handleCopy('diag', diagnosticsText)} className={`${action} w-full`}>Copy Diagnostic Info</button></div>
        </details>
      </section>

      <section className="bg-white rounded-[24px] border border-[#e1e8ff] p-6 shadow-sm text-center"><img src="/assets/logo.png" alt="Dars Logo" className="w-16 h-16 mx-auto rounded-2xl object-contain bg-white p-1.5 border border-slate-200 shadow-sm mb-2" /><h3 className="font-black text-lg">ADSA Updates</h3><p className="text-xs text-slate-500">Alathurpadi Dars Students Association</p><p className="text-[10px] uppercase tracking-widest text-slate-400 mt-2">Server Version {status.serverVersion}</p></section>

      <button onClick={resetAllData} className="w-full border-2 border-rose-500 hover:bg-rose-50 text-rose-500 font-black rounded-full py-4 text-sm tracking-wider uppercase"><RotateCcw className="inline w-5 h-5 mr-2" />Reset System Settings to Defaults</button>
    </div>
  );
}
