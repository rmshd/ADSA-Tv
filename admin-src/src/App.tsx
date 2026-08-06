import { useCallback, useEffect, useRef, useState } from 'react';
import Navigation from './components/Navigation';
import Toast, { ToastMessage } from './components/Toast';
import ScreensView from './components/ScreensView';
import ContentView from './components/ContentView';
import SubWingsView from './components/SubWingsView';
import SettingsView from './components/SettingsView';
import LoginView from './components/LoginView';
import UsthadView from './components/UsthadView';
import CommitteeView from './components/CommitteeView';
import { defaultSlides, defaultPresets, defaultSubWings, defaultSettings } from './data';
import { CommitteePoster, Slide, MediaFile, SavedPreset, SubWing, SubWingDisplay, SystemSettings } from './types';
import { api, ApiUser, getToken, jsonBody, setToken } from './api';

type SpecialMessage = { presetId:string; title:string; caption:string; time:string; active:boolean; updatedAt?:string };
type Reminder = { enabled:boolean; selectedDays:string[]; heading:string; startTime:string; endTime:string; updatedAt?:string };

const emptySpecial:SpecialMessage={presetId:'Custom Message',title:'',caption:'',time:'',active:false};
const emptyPoster:CommitteePoster={mediaId:'',meetingDate:'',meetingTime:'',showOnMainScreen:false,duration:10,fit:'contain',showDetails:true};
const emptyReminder:Reminder={enabled:false,selectedDays:['monday'],heading:'Weekly Meeting Day',startTime:'06:00',endTime:'23:59'};
const emptySubWingDisplay:SubWingDisplay={showRanking:true};

export default function App() {
  const [activeTab,setActiveTab]=useState('screens');
  const [toasts,setToasts]=useState<ToastMessage[]>([]);
  const [user,setUser]=useState<ApiUser|null>(null);
  const [loading,setLoading]=useState(!!getToken());
  const [slides,setSlidesState]=useState<Slide[]>(defaultSlides);
  const [mediaFiles,setMediaFilesState]=useState<MediaFile[]>([]);
  const [presets,setPresetsState]=useState<SavedPreset[]>(defaultPresets);
  const [wings,setWingsState]=useState<SubWing[]>(defaultSubWings);
  const [settings,setSettingsState]=useState<SystemSettings>(defaultSettings);
  const [specialMessage,setSpecialMessageState]=useState<SpecialMessage>(emptySpecial);
  const [committeePoster,setCommitteePosterState]=useState<CommitteePoster>(emptyPoster);
  const [reminder,setReminderState]=useState<Reminder>(emptyReminder);
  const [subWingDisplay,setSubWingDisplayState]=useState<SubWingDisplay>(emptySubWingDisplay);
  const ready=useRef(false);
  const settingsRef=useRef<SystemSettings>(defaultSettings);
  const timers=useRef<Record<string,number>>({});

  const addToast=useCallback((message:string,type:'success'|'error'|'info'='success')=>{
    const notifications=settingsRef.current.adminNotifications;
    const lower=message.toLowerCase();
    if(type==='success'&&!notifications.successMessages)return;
    if(type==='success'&&(lower.includes('upload')||lower.includes('uploaded'))&&!notifications.uploadCompletion)return;
    if(type==='error'&&lower.includes('offline')&&!notifications.offlineWarning)return;
    const id=`toast-${Date.now()}-${Math.random()}`; setToasts(prev=>[...prev,{id,message,type}]);
    window.setTimeout(()=>setToasts(prev=>prev.filter(t=>t.id!==id)),4000);
  },[]);
  const removeToast=(id:string)=>setToasts(prev=>prev.filter(t=>t.id!==id));
  const requestSave=useCallback((key:string,path:string,body:any)=>{
    if(!ready.current) return;
    window.clearTimeout(timers.current[key]);
    timers.current[key]=window.setTimeout(()=>api(path,{method:'PUT',body:jsonBody(body)}).catch((e:any)=>addToast(e.message,'error')),350);
  },[addToast]);

  const load=useCallback(async()=>{
    if(!getToken()){setLoading(false);return;}
    try{
      const data:any=await api('/api/state');
      if (!data.user || !['admin','usthad'].includes(data.user.role)) {
        setToken('');
        setUser(null);
        ready.current=false;
        return;
      }
      setUser(data.user);
      if(data.user.role==='admin'){
        setSlidesState(data.slides||[]); setMediaFilesState(data.mediaFiles||[]); setPresetsState(data.presets||[]); setWingsState(data.wings||[]); setSettingsState(data.settings||defaultSettings);
        setSpecialMessageState(data.specialMessage||emptySpecial); setCommitteePosterState(data.committeePoster||emptyPoster); setReminderState(data.reminder||emptyReminder); setSubWingDisplayState(data.subWingDisplay||emptySubWingDisplay);
      } else { setSpecialMessageState(data.specialMessage||emptySpecial); setPresetsState(data.presets||[]); }
      ready.current=true;
    }catch{setToken('');setUser(null);}finally{setLoading(false);}
  },[]);
  useEffect(()=>{load();},[load]);
  useEffect(()=>{
    const isArabic = !user || user.role === 'usthad';
    document.documentElement.lang = isArabic ? 'ar' : 'en';
    document.documentElement.dir = isArabic ? 'rtl' : 'ltr';
    document.title = 'ADSA Updates';
  },[user]);
  useEffect(()=>{settingsRef.current=settings;},[settings]);

  const setSlides=(value:Slide[])=>{setSlidesState(value);requestSave('slides','/api/slides',{slides:value});};
  const setPresets=(value:SavedPreset[])=>{setPresetsState(value);requestSave('presets','/api/presets',{presets:value});};
  const setWings=(value:SubWing[])=>{setWingsState(value);requestSave('wings','/api/wings',{wings:value});};
  const setSettings=(value:SystemSettings)=>{setSettingsState(value);requestSave('settings','/api/settings',{settings:value});};
  const setReminder=(value:Reminder)=>{setReminderState(value);requestSave('reminder','/api/reminder',value);};
  const setSubWingDisplay=(value:SubWingDisplay)=>{setSubWingDisplayState(value);requestSave('subWingDisplay','/api/subwing-display',value);};
  const addUploadedMedia=(media:MediaFile)=>setMediaFilesState(prev=>[media,...prev.filter(item=>item.id!==media.id)]);
  const saveSpecial=async(value:SpecialMessage)=>{const result:any=await api('/api/special-message',{method:'PUT',body:jsonBody(value)});setSpecialMessageState(result.specialMessage);return result;};
  const savePoster=async(value:CommitteePoster)=>{const result:any=await api('/api/committee-poster',{method:'PUT',body:jsonBody(value)});setCommitteePosterState(result.committeePoster);return result;};
  const publish=async(currentSlides:Slide[])=>api('/api/publish',{method:'POST',body:jsonBody({slides:currentSlides})});
  const publishSubWings=async(currentWings:SubWing[],currentReminder:Reminder,currentDisplay:SubWingDisplay)=>api('/api/subwings/publish',{method:'POST',body:jsonBody({wings:currentWings,reminder:currentReminder,subWingDisplay:currentDisplay})});
  const logout=()=>{setToken('');ready.current=false;setUser(null);setActiveTab('screens');};
  const resetAllData=async()=>{ if(!confirm('Reset system settings to defaults? Uploaded media, slides, presets, wings and marks will be preserved.')) return; try{ const result:any=await api('/api/reset-settings',{method:'POST'}); addToast(result.message,'success'); await load(); }catch(error:any){addToast(error.message||'Reset failed','error');} };

  if(loading) return <div className="min-h-screen flex items-center justify-center font-black text-[#0d1b36]">Loading ADSA Updates...</div>;
  if(!user) return <LoginView onLogin={(u)=>{setUser(u);setLoading(true);load();}}/>;
  if(user.role==='usthad') return <UsthadView initial={specialMessage} presets={presets} onLogout={logout}/>;

  const render=()=>{
    if(activeTab==='screens') return <ScreensView slides={slides} setSlides={setSlides} presets={presets} mediaFiles={mediaFiles} addToast={addToast} initialSpecialMessage={specialMessage} onSaveSpecialMessage={saveSpecial} onPublish={publish} onMediaUploaded={addUploadedMedia}/>;
    if(activeTab==='committee') return <CommitteeView mediaFiles={mediaFiles} initial={committeePoster} onSave={savePoster} onMediaUploaded={addUploadedMedia} addToast={addToast}/>;
    if(activeTab==='content') return <ContentView mediaFiles={mediaFiles} setMediaFiles={setMediaFilesState} presets={presets} setPresets={setPresets} posters={[]} addToast={addToast} onReload={load} deleteConfirmation={settings.adminNotifications.deleteConfirmation}/>;
    if(activeTab==='sub-wings') return <SubWingsView wings={wings} setWings={setWings} addToast={addToast} reminder={reminder} setReminder={setReminder} subWingDisplay={subWingDisplay} setSubWingDisplay={setSubWingDisplay} onPublish={publishSubWings}/>;
    if(activeTab==='settings') return <SettingsView settings={settings} setSettings={setSettings} addToast={addToast} resetAllData={resetAllData} user={user} onLogout={logout} onReload={load}/>;
    return null;
  };
  return <div className="min-h-screen text-on-surface antialiased pb-32 pt-20 md:pt-6 md:pb-6 md:pl-[300px] md:pr-6 font-sans">
    <Navigation activeTab={activeTab} setActiveTab={setActiveTab} user={user} onLogout={logout}/><main className="max-w-7xl mx-auto px-4 md:px-0">{render()}</main><Toast toasts={toasts} removeToast={removeToast}/>
  </div>;
}
