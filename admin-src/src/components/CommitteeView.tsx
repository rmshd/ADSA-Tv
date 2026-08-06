import { useEffect, useMemo, useState } from 'react';
import {
  CalendarDays,
  CheckCircle2,
  Clock3,
  EyeOff,
  Image as ImageIcon,
  MonitorPlay,
  Save,
  Upload,
  UsersRound
} from 'lucide-react';
import { api } from '../api';
import { CommitteePoster, MediaFile } from '../types';

interface CommitteeViewProps {
  mediaFiles: MediaFile[];
  initial: CommitteePoster;
  onSave: (value: CommitteePoster) => Promise<any>;
  onMediaUploaded: (media: MediaFile) => void;
  addToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

const normalizePoster = (value: Partial<CommitteePoster>): CommitteePoster => ({
  mediaId: value.mediaId || '',
  meetingDate: value.meetingDate || '',
  meetingTime: value.meetingTime || '',
  showOnMainScreen: Boolean(value.showOnMainScreen),
  duration: Math.max(3, Math.min(300, Number(value.duration) || 10)),
  fit: value.fit === 'cover' ? 'cover' : 'contain',
  showDetails: value.showDetails !== false,
  updatedAt: value.updatedAt
});

export default function CommitteeView({
  mediaFiles,
  initial,
  onSave,
  onMediaUploaded,
  addToast
}: CommitteeViewProps) {
  const [poster, setPoster] = useState<CommitteePoster>(() => normalizePoster(initial));
  const [saving, setSaving] = useState(false);
  const posterMedia = useMemo(
    () => mediaFiles.filter(item => item.type === 'poster' || item.type === 'image'),
    [mediaFiles]
  );
  const selected = mediaFiles.find(item => item.id === poster.mediaId) || null;

  useEffect(() => {
    setPoster(normalizePoster(initial));
  }, [initial]);

  const update = <K extends keyof CommitteePoster>(key: K, value: CommitteePoster[K]) => {
    setPoster(current => ({ ...current, [key]: value }));
  };

  const save = async (next: CommitteePoster, successMessage: string) => {
    if (next.showOnMainScreen && !next.mediaId) {
      addToast('Select a Working Committee poster before publishing it to TV.', 'error');
      return;
    }
    setSaving(true);
    try {
      await onSave(normalizePoster(next));
      addToast(successMessage, 'success');
    } catch (error: any) {
      addToast(error?.message || 'Unable to update Working Committee poster.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const uploadPoster = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      const form = new FormData();
      form.append('file', file);
      try {
        addToast(`Uploading "${file.name}"...`, 'info');
        const result: any = await api('/api/media/upload', { method: 'POST', body: form });
        onMediaUploaded(result.media);
        setPoster(current => ({ ...current, mediaId: result.media.id }));
        addToast('Poster uploaded and selected.', 'success');
      } catch (error: any) {
        addToast(error?.message || 'Poster upload failed.', 'error');
      }
    };
    input.click();
  };

  return (
    <div className="space-y-6">
      <section className="rounded-3xl bg-white border border-slate-200 shadow-sm p-6 md:p-8">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-2xl bg-sky-50 text-[#078AF0] grid place-items-center border border-sky-100">
              <UsersRound className="w-7 h-7" />
            </div>
            <div>
              <h1 className="text-2xl font-black text-[#0d1b36]">Working Committee Poster</h1>
              <p className="text-sm font-semibold text-slate-500 mt-1">
                Manage this poster in its own section. It will not appear inside the Screens dashboard.
              </p>
            </div>
          </div>
          <div className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-black border ${
            poster.showOnMainScreen
              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
              : 'bg-slate-50 text-slate-500 border-slate-200'
          }`}>
            {poster.showOnMainScreen ? <CheckCircle2 className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
            {poster.showOnMainScreen ? 'VISIBLE ON TV PLAYLIST' : 'HIDDEN FROM TV'}
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-[380px_1fr] gap-6">
        <section className="rounded-3xl bg-white border border-slate-200 shadow-sm p-6">
          <div className="aspect-[9/16] rounded-2xl overflow-hidden bg-black border border-slate-200 shadow-inner flex items-center justify-center">
            {selected ? (
              <img
                src={selected.url}
                alt={selected.name}
                className={`w-full h-full ${poster.fit === 'cover' ? 'object-cover' : 'object-contain'}`}
              />
            ) : (
              <div className="text-center text-slate-400 px-6">
                <ImageIcon className="w-12 h-12 mx-auto mb-3" />
                <p className="text-sm font-bold">Select or upload a committee poster</p>
              </div>
            )}
          </div>
          <p className="mt-3 text-sm font-black text-[#0d1b36] truncate">{selected?.name || 'No poster selected'}</p>
          <button
            type="button"
            onClick={uploadPoster}
            className="mt-4 w-full rounded-full border-2 border-[#078AF0] bg-sky-50 text-[#078AF0] py-3 text-xs font-black flex items-center justify-center gap-2"
          >
            <Upload className="w-4 h-4" /> UPLOAD NEW POSTER
          </button>
        </section>

        <section className="rounded-3xl bg-white border border-slate-200 shadow-sm p-6 md:p-8 space-y-6">
          <div>
            <h2 className="text-lg font-black text-[#0d1b36]">Poster settings</h2>
            <p className="text-sm text-slate-500 font-semibold mt-1">Choose the poster and control exactly how it appears on TV.</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="space-y-2">
              <span className="text-xs font-black uppercase tracking-wider text-slate-500 flex items-center gap-2"><CalendarDays className="w-4 h-4" /> Meeting date</span>
              <input
                type="date"
                value={poster.meetingDate}
                onChange={event => update('meetingDate', event.target.value)}
                className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-bold text-[#0d1b36] outline-none focus:border-[#078AF0]"
              />
            </label>
            <label className="space-y-2">
              <span className="text-xs font-black uppercase tracking-wider text-slate-500 flex items-center gap-2"><Clock3 className="w-4 h-4" /> Meeting time</span>
              <input
                type="time"
                value={poster.meetingTime}
                onChange={event => update('meetingTime', event.target.value)}
                className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-bold text-[#0d1b36] outline-none focus:border-[#078AF0]"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="space-y-2">
              <span className="text-xs font-black uppercase tracking-wider text-slate-500">Display duration</span>
              <div className="relative">
                <input
                  type="number"
                  min="3"
                  max="300"
                  value={poster.duration}
                  onChange={event => update('duration', Math.max(3, Math.min(300, Number(event.target.value) || 10)))}
                  className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 pr-20 text-sm font-bold text-[#0d1b36] outline-none focus:border-[#078AF0]"
                />
                <span className="absolute right-4 top-1/2 -translate-y-1/2 text-xs font-black text-slate-400">SECONDS</span>
              </div>
            </label>
            <div className="space-y-2">
              <span className="text-xs font-black uppercase tracking-wider text-slate-500">Poster fitting</span>
              <div className="grid grid-cols-2 gap-2">
                {(['contain', 'cover'] as const).map(fit => (
                  <button
                    type="button"
                    key={fit}
                    onClick={() => update('fit', fit)}
                    className={`rounded-2xl py-3 text-xs font-black border ${
                      poster.fit === fit
                        ? 'bg-[#078AF0] text-white border-[#078AF0]'
                        : 'bg-slate-50 text-slate-600 border-slate-200'
                    }`}
                  >
                    {fit === 'contain' ? 'SHOW FULL POSTER' : 'FILL SCREEN'}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <label className="flex items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-4">
            <div>
              <div className="text-sm font-black text-[#0d1b36]">Show meeting date and time on TV</div>
              <div className="text-xs font-semibold text-slate-500 mt-1">Adds a clean information panel over the poster.</div>
            </div>
            <input
              type="checkbox"
              checked={poster.showDetails}
              onChange={event => update('showDetails', event.target.checked)}
              className="w-5 h-5 shrink-0"
            />
          </label>

          <label className="flex items-center justify-between gap-4 rounded-2xl border border-sky-200 bg-sky-50 px-4 py-4">
            <div>
              <div className="text-sm font-black text-[#075fa8] flex items-center gap-2"><MonitorPlay className="w-4 h-4" /> Publish as a separate TV playlist item</div>
              <div className="text-xs font-semibold text-slate-500 mt-1">This does not add the poster card back to the Screens dashboard.</div>
            </div>
            <input
              type="checkbox"
              checked={poster.showOnMainScreen}
              onChange={event => update('showOnMainScreen', event.target.checked)}
              className="w-5 h-5 shrink-0"
            />
          </label>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => save(poster, poster.showOnMainScreen ? 'Working Committee poster saved and published to TV.' : 'Working Committee poster settings saved.')}
              className="rounded-full bg-gradient-to-r from-[#078AF0] to-[#26bde8] text-white py-4 text-xs font-black flex items-center justify-center gap-2 disabled:opacity-60"
            >
              <Save className="w-4 h-4" /> {saving ? 'SAVING...' : 'SAVE & UPDATE'}
            </button>
            <button
              type="button"
              disabled={saving || !poster.showOnMainScreen}
              onClick={() => {
                const next = { ...poster, showOnMainScreen: false };
                setPoster(next);
                save(next, 'Working Committee poster removed from the TV playlist.');
              }}
              className="rounded-full border border-rose-200 bg-rose-50 text-rose-600 py-4 text-xs font-black flex items-center justify-center gap-2 disabled:opacity-40"
            >
              <EyeOff className="w-4 h-4" /> HIDE FROM TV
            </button>
          </div>
        </section>
      </div>

      <section className="rounded-3xl bg-white border border-slate-200 shadow-sm p-6">
        <div className="flex items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-lg font-black text-[#0d1b36]">Choose from Content Library</h2>
            <p className="text-sm text-slate-500 font-semibold mt-1">Only images and posters are shown here.</p>
          </div>
          <span className="text-xs font-black text-slate-400">{posterMedia.length} ITEMS</span>
        </div>
        {posterMedia.length ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
            {posterMedia.map(item => (
              <button
                type="button"
                key={item.id}
                onClick={() => update('mediaId', item.id)}
                className={`rounded-2xl overflow-hidden border-2 text-left transition ${
                  poster.mediaId === item.id ? 'border-[#078AF0] ring-4 ring-sky-100' : 'border-slate-200 hover:border-sky-300'
                }`}
              >
                <div className="aspect-[9/12] bg-black">
                  <img src={item.url} alt={item.name} className="w-full h-full object-contain" />
                </div>
                <div className="px-3 py-2 bg-white text-xs font-black text-[#0d1b36] truncate">{item.name}</div>
              </button>
            ))}
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-10 text-center text-slate-500 font-bold">
            No poster images found. Use “Upload New Poster” above.
          </div>
        )}
      </section>
    </div>
  );
}
