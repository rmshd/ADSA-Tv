import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, ChevronDown, Clock, LogOut, Megaphone, Monitor, Trash2 } from 'lucide-react';
import { api } from '../api';
import { SavedPreset } from '../types';

type Special = { presetId:string; title:string; caption:string; time:string; active:boolean };
type Feedback = 'success' | 'error' | '';

const CUSTOM_PRESET = 'Custom Message';

const localizeKnownMessage = (value: Special): Special => {
  const title = value.title.trim().toLowerCase();
  if (title === 'morning assembly') {
    return {
      ...value,
      title: 'الطابور الصباحي',
      caption: 'يُرجى من جميع الطلاب الحضور إلى الطابور الصباحي في الوقت المحدد.'
    };
  }
  return value;
};

const presetArabicLabel = (preset: SavedPreset) => {
  const key = `${preset.type || ''} ${preset.name || ''}`.toLowerCase();
  if (key.includes('assembly')) return 'الطابور الصباحي';
  if (key.includes('khatm')) return 'مجلس دعاء ختم القرآن';
  if (key.includes('dua')) return 'مجلس الدعاء';
  return preset.name;
};

const isSupportedPreset = (preset: SavedPreset) => {
  const key = `${preset.type || ''} ${preset.name || ''}`.toLowerCase();
  return key.includes('assembly') || key.includes('khatm') || key.includes('dua');
};

export default function UsthadView({ initial, presets, onLogout }: { initial:Special; presets:SavedPreset[]; onLogout:()=>void }) {
  const [message,setMessage]=useState(()=>localizeKnownMessage(initial));
  const [feedback,setFeedback]=useState<Feedback>('');
  const [busy,setBusy]=useState(false);
  const [titleError,setTitleError]=useState(false);

  useEffect(()=>setMessage(localizeKnownMessage(initial)),[initial]);

  const availablePresets = useMemo(
    () => presets.filter(isSupportedPreset),
    [presets]
  );
  const availableIds = useMemo(
    () => new Set(availablePresets.map(p => p.id)),
    [availablePresets]
  );
  const selectedValue = message.presetId === CUSTOM_PRESET || availableIds.has(message.presetId)
    ? message.presetId
    : CUSTOM_PRESET;

  const showFeedback = (next: Feedback) => {
    setFeedback(next);
    window.setTimeout(() => setFeedback(''), 2200);
  };

  const selectPreset=(value:string)=>{
    setTitleError(false);
    if(value===CUSTOM_PRESET) {
      setMessage({...message,presetId:value,title:'',caption:'',time:''});
      return;
    }
    const p=presets.find(x=>x.id===value);
    if(!p) return;
    const key = `${p.type || ''} ${p.name || ''}`.toLowerCase();
    if(key.includes('assembly')) {
      setMessage({
        ...message,
        presetId:p.id,
        title:'الطابور الصباحي',
        caption:'يُرجى من جميع الطلاب الحضور إلى الطابور الصباحي في الوقت المحدد.',
        time:p.time || '08:00'
      });
      return;
    }
    setMessage({
      ...message,
      presetId:p.id,
      title:presetArabicLabel(p),
      caption:'',
      time:p.time || ''
    });
  };

  const save=async()=>{
    if(message.active && !message.title.trim()) {
      setTitleError(true);
      showFeedback('error');
      return;
    }
    try{
      setBusy(true);
      setTitleError(false);
      const result:any=await api('/api/special-message',{method:'PUT',body:JSON.stringify(message)});
      setMessage(result.specialMessage || message);
      showFeedback('success');
    }catch{
      showFeedback('error');
    } finally {
      setBusy(false);
    }
  };

  const remove=async()=>{
    const cleared:Special={presetId:CUSTOM_PRESET,title:'',caption:'',time:'',active:false};
    try{
      setBusy(true);
      setTitleError(false);
      const result:any=await api('/api/special-message',{method:'PUT',body:JSON.stringify(cleared)});
      setMessage(result.specialMessage || cleared);
      showFeedback('success');
    }catch{
      showFeedback('error');
    } finally {
      setBusy(false);
    }
  };

  return <div dir="rtl" lang="ar" className="rtl-app min-h-screen px-4 py-5 md:px-8 md:py-8 overflow-x-hidden">
    <div className="max-w-5xl mx-auto space-y-6 min-w-0">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between px-1 sm:px-2 min-w-0">
        <div className="flex items-center gap-3 min-w-0">
          <img src="/assets/logo.png" alt="شعار الدرس" className="w-12 h-12 md:w-14 md:h-14 shrink-0 rounded-2xl object-contain bg-white p-1.5 border border-slate-200 shadow-sm" />
          <div className="min-w-0">
            <h1 className="text-2xl md:text-3xl font-black text-[#0d1b36] break-words">ADSA Updates</h1>
            <p className="text-sm font-bold text-slate-500 mt-1">إدارة آمنة</p>
          </div>
        </div>
        <button onClick={onLogout} className="self-start sm:self-auto bg-white border border-rose-200 text-rose-600 rounded-full px-4 py-2.5 font-black text-sm flex gap-2 items-center justify-center shadow-sm whitespace-nowrap">
          <LogOut className="w-4 h-4 shrink-0"/> تسجيل الخروج
        </button>
      </header>

      <section className="frosted-glass rounded-[28px] p-4 sm:p-5 md:p-6 shadow-md border border-white/60 min-w-0 overflow-hidden">
        <div className="flex items-center justify-between mb-5 gap-3 min-w-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 shrink-0 bg-amber-600/10 flex items-center justify-center rounded-xl"><Megaphone className="w-5 h-5 text-amber-600" /></div>
            <h2 className="text-xl font-black text-[#0d1b36] break-words min-w-0">رسالة خاصة</h2>
          </div>
          <div aria-live="polite" className="w-9 h-9 shrink-0 flex items-center justify-center">
            {feedback==='success'&&<CheckCircle2 className="w-6 h-6 text-sky-600"/>}
            {feedback==='error'&&<AlertCircle className="w-6 h-6 text-rose-600"/>}
          </div>
        </div>

        <div className="space-y-4 min-w-0">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between bg-white border border-slate-200/70 p-4 rounded-2xl shadow-sm min-w-0">
            <div className="font-black text-sm text-[#0d1b36] flex items-center gap-2 min-w-0">
              <span className={`w-2.5 h-2.5 shrink-0 rounded-full ${message.active?'bg-sky-500':'bg-slate-300'}`}/>
              <span className="break-words">مزامنة مع الشاشة</span>
            </div>
            <label className="relative inline-flex items-center cursor-pointer select-none shrink-0 self-end sm:self-auto">
              <input type="checkbox" checked={message.active} onChange={e=>setMessage({...message,active:e.target.checked})} className="sr-only peer"/>
              <div className="w-11 h-6 bg-slate-300 rounded-full peer peer-checked:after:-translate-x-full after:content-[''] after:absolute after:top-[2px] after:right-[2px] after:bg-white after:border after:border-slate-300 after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#078AF0]"/>
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 min-w-0">
            <div className="min-w-0">
              <label className="block text-sm font-extrabold text-slate-600 mb-2 mr-3">الرسالة الثابتة</label>
              <div className="relative min-w-0">
                <select value={selectedValue} onChange={e=>selectPreset(e.target.value)} className="w-full min-w-0 bg-white border border-slate-200 rounded-full pr-5 pl-12 py-3.5 appearance-none font-bold outline-none focus:ring-4 focus:ring-sky-100 text-right text-ellipsis overflow-hidden">
                  <option value={CUSTOM_PRESET}>بدون رسالة ثابتة</option>
                  {availablePresets.map(p=><option key={p.id} value={p.id}>{presetArabicLabel(p)}</option>)}
                </select>
                <ChevronDown className="absolute left-5 top-1/2 -translate-y-1/2 text-slate-400 w-5 h-5 pointer-events-none"/>
              </div>
            </div>
            <div className="min-w-0">
              <label className="block text-sm font-extrabold text-slate-600 mb-2 mr-3">العنوان</label>
              <input dir="rtl" lang="ar" value={message.title} onChange={e=>{setMessage({...message,title:e.target.value});setTitleError(false);}} placeholder="العنوان" className={`w-full min-w-0 bg-white border rounded-full px-5 py-3.5 font-bold outline-none focus:ring-4 text-right ${titleError?'border-rose-400 focus:ring-rose-100':'border-slate-200 focus:ring-sky-100'}`}/>
            </div>
          </div>

          <div className="min-w-0">
            <label className="block text-sm font-extrabold text-slate-600 mb-2 mr-3">الرسالة</label>
            <textarea dir="rtl" lang="ar" value={message.caption} onChange={e=>setMessage({...message,caption:e.target.value})} placeholder="اكتب الرسالة هنا" rows={4} className="w-full min-w-0 bg-white border border-slate-200 rounded-2xl px-5 py-4 font-semibold resize-none outline-none focus:ring-4 focus:ring-sky-100 text-right break-words"/>
          </div>

          <div className="min-w-0">
            <label className="block text-sm font-extrabold text-slate-600 mb-2 mr-3">الوقت</label>
            <div className="relative min-w-0">
              <input type="time" value={message.time} onChange={e=>setMessage({...message,time:e.target.value})} style={{direction:'ltr',textAlign:'right'}} className="w-full min-w-0 bg-white border border-slate-200 rounded-full pr-5 pl-12 py-3.5 font-bold outline-none focus:ring-4 focus:ring-sky-100"/>
              <Clock className="absolute left-5 top-1/2 -translate-y-1/2 text-slate-400 w-5 h-5 pointer-events-none"/>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-3 min-w-0">
            <button onClick={save} disabled={busy} className="w-full min-w-0 gradient-btn rounded-full py-4 px-5 font-black text-base shadow-lg disabled:opacity-60 overflow-hidden text-ellipsis whitespace-nowrap">حفظ الرسالة</button>
            <button onClick={remove} disabled={busy} className="w-full sm:w-auto min-w-0 bg-white border border-rose-200 text-rose-600 rounded-full py-4 px-6 font-black text-base shadow-sm disabled:opacity-60 flex items-center justify-center gap-2 whitespace-nowrap">
              <Trash2 className="w-5 h-5 shrink-0"/> حذف الرسالة
            </button>
          </div>
        </div>
      </section>

      <section className="frosted-glass rounded-[28px] p-4 sm:p-5 md:p-6 shadow-md border border-white/60 min-w-0 overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-5 min-w-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 shrink-0 rounded-xl bg-sky-100 text-[#078AF0] flex items-center justify-center"><Monitor className="w-5 h-5"/></div>
            <h2 className="font-black text-lg text-[#0d1b36] break-words min-w-0">الشاشة الرئيسية</h2>
          </div>
          <div className="flex items-center gap-2 text-sm font-black text-sky-700 whitespace-nowrap">
            <span className="w-2.5 h-2.5 rounded-full bg-sky-500 shrink-0"/> الشاشة متصلة
          </div>
        </div>
        <div className="mx-auto bg-black rounded-[26px] overflow-hidden border-[7px] border-[#14213D] shadow-2xl w-full max-w-[430px]" style={{aspectRatio:'9/16'}}>
          <iframe title="الشاشة الرئيسية" src="/tv?preview=1&embed=1" className="w-full h-full border-0 bg-black" />
        </div>
      </section>
    </div>
  </div>;
}
