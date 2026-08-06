import { useState, FormEvent } from 'react';
import { AlertCircle, Lock, User, Eye, EyeOff } from 'lucide-react';
import { api, setToken, ApiUser } from '../api';

export default function LoginView({ onLogin }: { onLogin: (user: ApiUser) => void }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(false);
    setBusy(true);
    try {
      const result = await api<{token:string; user:ApiUser}>('/api/login', {
        method:'POST',
        body:JSON.stringify({username,password})
      });
      setToken(result.token);
      onLogin(result.user);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  };

  return <div dir="rtl" lang="ar" className="rtl-app min-h-screen flex items-center justify-center px-4 py-8 overflow-x-hidden">
    <div className="w-full max-w-md min-w-0 glass-card rounded-[32px] p-6 sm:p-7 md:p-9 shadow-2xl border border-white/70 overflow-hidden">
      <div className="flex items-center gap-4 mb-8 min-w-0">
        <img src="/assets/logo.png" alt="Dars Logo" className="w-14 h-14 shrink-0 rounded-2xl object-contain bg-white p-1.5 shadow-lg border border-white/80" />
        <div className="min-w-0">
          <h1 className="text-2xl font-black text-[#0d1b36] break-words">ADSA Updates</h1>
          <p className="text-sm font-bold text-slate-500 mt-1 break-words">إدارة آمنة</p>
        </div>
      </div>

      <p className="text-sm font-semibold text-slate-500 leading-7 mb-6 break-words">
        سجّل الدخول لتحديث الشاشة والوسائط والمعاينة والإعدادات.
      </p>

      <form onSubmit={submit} className="space-y-5 min-w-0">
        <div className="min-w-0">
          <label className="block text-sm font-extrabold text-slate-600 mr-3 mb-2">اسم المستخدم</label>
          <div className="relative min-w-0">
            <User className="absolute right-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400"/>
            <input autoFocus dir="ltr" value={username} onChange={e=>setUsername(e.target.value)} className="w-full min-w-0 bg-white border border-slate-200 rounded-full py-3.5 pr-12 pl-5 font-bold outline-none focus:ring-4 focus:ring-sky-100 focus:border-[#078AF0] text-left" placeholder="اسم المستخدم" autoComplete="username" />
          </div>
        </div>

        <div className="min-w-0">
          <label className="block text-sm font-extrabold text-slate-600 mr-3 mb-2">كلمة المرور</label>
          <div className="relative min-w-0">
            <Lock className="absolute right-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400"/>
            <input dir="ltr" type={show?'text':'password'} value={password} onChange={e=>setPassword(e.target.value)} className="w-full min-w-0 bg-white border border-slate-200 rounded-full py-3.5 pr-12 pl-12 font-bold outline-none focus:ring-4 focus:ring-sky-100 focus:border-[#078AF0] text-left" placeholder="كلمة المرور" autoComplete="current-password" />
            <button type="button" onClick={()=>setShow(!show)} aria-label="Show password" className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400">{show?<EyeOff className="w-5 h-5"/>:<Eye className="w-5 h-5"/>}</button>
          </div>
        </div>

        {error && <div aria-live="polite" className="bg-rose-50 border border-rose-200 text-rose-700 rounded-2xl px-4 py-3 flex items-center justify-center">
          <AlertCircle className="w-5 h-5"/>
          <span className="sr-only">Login error</span>
        </div>}

        <button disabled={busy} className="w-full min-w-0 gradient-btn rounded-full py-4 px-5 font-black text-base shadow-lg disabled:opacity-60 overflow-hidden text-ellipsis whitespace-nowrap">تسجيل الدخول</button>
      </form>
    </div>
  </div>;
}
