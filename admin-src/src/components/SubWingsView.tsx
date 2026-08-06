/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, FormEvent, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Trophy, Plus, Trash2, Edit2, ChevronDown, ChevronUp, Calendar, Clock, 
  Settings, CheckCircle, X, HelpCircle, Activity, Award, Star, Send, Save
} from 'lucide-react';
import { SubWing, MarkRecord } from '../types';

interface SubWingsViewProps {
  wings: SubWing[];
  setWings: (wings: SubWing[]) => void;
  addToast: (message: string, type?: 'success' | 'error' | 'info') => void;
  reminder: { enabled: boolean; selectedDays: string[]; heading: string; startTime: string; endTime: string };
  setReminder: (value: { enabled: boolean; selectedDays: string[]; heading: string; startTime: string; endTime: string }) => void;
  onPublish: (wings: SubWing[], reminder: { enabled: boolean; selectedDays: string[]; heading: string; startTime: string; endTime: string }) => Promise<any>;
}

export default function SubWingsView({ wings, setWings, addToast, reminder, setReminder, onPublish }: SubWingsViewProps) {
  // Leaderboard toggle (View All ranks or Top 5)
  const [showAllRanks, setShowAllRanks] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);
  const updateWings = (next: SubWing[]) => {
    setWings(next);
    setIsDirty(true);
  };

  // Meeting Reminder Form State
  const [reminderActive, setReminderActive] = useState(!!reminder.enabled);
  const [reminderHeading, setReminderHeading] = useState(reminder.heading || 'ADSA Weekly Meeting');
  const [activeDays, setActiveDays] = useState<string[]>(reminder.selectedDays || []);
  useEffect(() => { setReminderActive(!!reminder.enabled); setReminderHeading(reminder.heading || 'ADSA Weekly Meeting'); setActiveDays(reminder.selectedDays || []); }, [reminder]);
  const persistReminder = (next: { enabled?: boolean; selectedDays?: string[]; heading?: string }) => {
    setReminder({ enabled: next.enabled ?? reminderActive, selectedDays: next.selectedDays ?? activeDays, heading: next.heading ?? reminderHeading, startTime: '06:00', endTime: '23:59' });
    setIsDirty(true);
  };
  const publishToTv = async () => {
    const currentReminder = { enabled: reminderActive, selectedDays: activeDays, heading: reminderHeading || 'ADSA Weekly Meeting', startTime: '06:00', endTime: '23:59' };
    if (currentReminder.enabled && currentReminder.selectedDays.length === 0) {
      addToast('Select at least one meeting day.', 'error');
      return;
    }
    try {
      setIsPublishing(true);
      const result = await onPublish(wings, currentReminder);
      setIsDirty(false);
      addToast(result?.message || 'Sub-wings and reminder published to TV.', 'success');
    } catch (error: any) {
      addToast(error?.message || 'Unable to publish sub-wings', 'error');
    } finally {
      setIsPublishing(false);
    }
  };

  // Add New Wing Form State
  const [isAddingWing, setIsAddingWing] = useState(false);
  const [newWingName, setNewWingName] = useState('');
  const [newWingStatus, setNewWingStatus] = useState<'active' | 'inactive'>('active');

  // Edit Wing Name State
  const [editingWingId, setEditingWingId] = useState<string | null>(null);
  const [editingWingValue, setEditingWingValue] = useState('');

  // Add Marks Modal State
  const [selectedWingForMarks, setSelectedWingForMarks] = useState<SubWing | null>(null);
  const [marksPoints, setMarksPoints] = useState<number>(10);
  const [marksReason, setMarksReason] = useState<string>('');

  // Accordion details active IDs
  const [openHistoryIds, setOpenHistoryIds] = useState<string[]>([]);

  // Dynamically calculate sorted wings for leaderboard
  const sortedWings = [...wings].filter(w => w.status === 'active').sort((a, b) => b.marks - a.marks);
  const currentBestWing = sortedWings[0] || null;

  // Toggle Day of reminder
  const toggleDay = (day: string) => {
    const next = activeDays.includes(day) ? activeDays.filter(d => d !== day) : [...activeDays, day];
    setActiveDays(next); persistReminder({ selectedDays: next }); addToast('Schedule updated', 'info');
  };

  // Toggle Wing status (Active / Inactive)
  const toggleWingStatus = (id: string) => {
    updateWings(wings.map(w => {
      if (w.id === id) {
        const nextStatus = w.status === 'active' ? 'inactive' : 'active';
        addToast(`"${w.name}" set to ${nextStatus.toUpperCase()}`, 'info');
        return { ...w, status: nextStatus };
      }
      return w;
    }));
  };

  // Add Wing Submit
  const handleAddWingSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!newWingName.trim()) {
      addToast('Please enter a wing name', 'error');
      return;
    }
    const newWing: SubWing = {
      id: `wing-${Date.now()}`,
      name: newWingName,
      status: newWingStatus,
      marks: 0,
      order: wings.length + 1,
      history: []
    };
    updateWings([...wings, newWing]);
    setNewWingName('');
    setIsAddingWing(false);
    addToast(`Sub-wing "${newWing.name}" created`, 'success');
  };

  // Trigger editing wing name
  const triggerEditWingName = (wing: SubWing) => {
    setEditingWingId(wing.id);
    setEditingWingValue(wing.name);
  };

  const submitEditWingName = (id: string) => {
    if (!editingWingValue.trim()) return;
    updateWings(wings.map(w => {
      if (w.id === id) {
        return { ...w, name: editingWingValue };
      }
      return w;
    }));
    setEditingWingId(null);
    addToast('Wing name updated', 'success');
  };

  // Delete Sub-wing
  const handleDeleteWing = (id: string) => {
    const wing = wings.find(w => w.id === id);
    if (!wing) return;
    updateWings(wings.filter(w => w.id !== id));
    addToast(`"${wing.name}" deleted`, 'info');
  };

  // Add marks submission
  const handleSaveMarks = () => {
    if (!selectedWingForMarks) return;
    if (isNaN(marksPoints)) {
      addToast('Please enter valid points', 'error');
      return;
    }
    if (!marksReason.trim()) {
      addToast('Please provide a reason or note', 'error');
      return;
    }

    const newRecord: MarkRecord = {
      id: `mrec-${Date.now()}`,
      date: new Date().toLocaleDateString([], { month: 'short', day: 'numeric' }),
      reason: marksReason,
      points: marksPoints
    };

    updateWings(wings.map(w => {
      if (w.id === selectedWingForMarks.id) {
        return {
          ...w,
          marks: w.marks + marksPoints,
          history: [newRecord, ...w.history]
        };
      }
      return w;
    }));

    addToast(`Applied ${marksPoints >= 0 ? '+' : ''}${marksPoints} marks to ${selectedWingForMarks.name}`, 'success');
    setSelectedWingForMarks(null);
    setMarksPoints(10);
    setMarksReason('');
  };

  // Toggle collapsible history log
  const toggleHistoryAccordion = (id: string) => {
    if (openHistoryIds.includes(id)) {
      setOpenHistoryIds(openHistoryIds.filter(i => i !== id));
    } else {
      setOpenHistoryIds([...openHistoryIds, id]);
    }
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-10">
      
      
      <section className="glass-card rounded-3xl p-4 md:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 border border-primary/15">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-2xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <Save className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-sans font-black text-[#0d1b36]">Sub-wings Draft</h2>
            <p className="text-xs font-semibold text-slate-400 mt-1">
              Changes are saved as a draft. The TV ranking and meeting reminder change only after publishing.
            </p>
            <span className={`inline-flex mt-2 text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-full ${isDirty ? 'bg-amber-100 text-amber-700' : 'bg-sky-100 text-sky-700'}`}>
              {isDirty ? 'Unpublished changes' : 'Published state unchanged'}
            </span>
          </div>
        </div>
        <button
          onClick={publishToTv}
          disabled={isPublishing}
          className="gradient-btn px-6 py-3.5 rounded-full text-white font-extrabold text-xs tracking-wider flex items-center justify-center gap-2 min-w-[220px] disabled:opacity-60 cursor-pointer"
        >
          <Send className="w-4 h-4" />
          {isPublishing ? 'PUBLISHING...' : 'SAVE & PUBLISH TO TV'}
        </button>
      </section>

      {/* 1. Current Best Wing Highlight banner */}
      {currentBestWing && (
        <section className="glass-card p-6 rounded-3xl relative overflow-hidden group">
          <div className="absolute -right-12 -top-12 w-36 h-36 bg-sky-300 rounded-full blur-3xl opacity-20 group-hover:opacity-30 transition-opacity duration-500" />
          <div className="flex items-center gap-4 relative z-10">
            <div className="w-14 h-14 rounded-full primary-gradient flex items-center justify-center shadow-lg shadow-primary/30 shrink-0">
              <Trophy className="w-7 h-7 text-white" />
            </div>
            <div>
              <h2 className="text-xs font-black text-primary uppercase tracking-wider mb-1">Current Best Wing</h2>
              <div className="font-sans text-2xl font-black text-on-surface flex items-center gap-2">
                {currentBestWing.name} 
                <span className="text-sm font-extrabold text-sky-600 bg-sky-500/10 px-3 py-1 rounded-full">{currentBestWing.marks} marks</span>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Main Grid: Left Column (Leaderboard & Reminder), Right Column (Wing Management Console) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        
        {/* Left Column (col-span-5) */}
        <div className="flex flex-col gap-6 lg:col-span-5">
          
          {/* 2. Leaderboard Card */}
          <section className="glass-card p-5 rounded-3xl shadow-sm">
            <h3 className="font-sans font-extrabold text-[#0d1b36] text-sm uppercase tracking-wider mb-4 flex items-center gap-2">
              <Award className="w-5 h-5 text-primary" /> Top Wings Leaderboard
            </h3>

            <div className="flex flex-col gap-2">
              {sortedWings.slice(0, showAllRanks ? undefined : 5).map((wing, index) => {
                const rank = index + 1;
                return (
                  <div 
                    key={wing.id} 
                    className={`flex items-center justify-between py-3 px-4 rounded-2xl border transition-all ${
                      rank === 1 
                        ? 'bg-gradient-to-r from-primary/5 to-[#078AF0]/5 border-primary/20 shadow-xs' 
                        : 'bg-white/40 border-white/50'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div className={`w-7 h-7 rounded-full flex items-center justify-center font-bold text-xs ${
                        rank === 1 
                          ? 'bg-amber-100 text-amber-700 font-black border border-amber-200' 
                          : rank === 2 
                          ? 'bg-slate-100 text-slate-700' 
                          : rank === 3 
                          ? 'bg-orange-100 text-orange-700' 
                          : 'bg-slate-50 text-slate-400'
                      }`}>
                        #{rank}
                      </div>
                      <span className="font-sans font-bold text-sm text-on-surface">{wing.name}</span>
                    </div>
                    <span className="text-xs font-black text-slate-500">{wing.marks} pts</span>
                  </div>
                );
              })}

              <button 
                onClick={() => setShowAllRanks(!showAllRanks)}
                className="text-primary font-sans font-extrabold text-xs mt-2 text-center py-3 bg-primary/5 hover:bg-primary/10 rounded-xl transition-all cursor-pointer w-full"
              >
                {showAllRanks ? 'Hide Rankings' : `View All ${wings.length} Ranks`}
              </button>
            </div>
          </section>

          {/* 3. Meeting Reminder Setup */}
          <section className="glass-card p-5 rounded-3xl shadow-sm">
            <div className="flex justify-between items-start mb-4">
              <div className="flex items-center gap-2 text-[#0d1b36] font-sans font-extrabold text-sm uppercase tracking-wider">
                <Calendar className="w-4.5 h-4.5 text-tertiary-container" />
                Meeting Reminder
              </div>
              
              {/* Reminder active Toggle */}
              <label className="relative inline-flex items-center cursor-pointer select-none">
                <input 
                  type="checkbox" 
                  checked={reminderActive} 
                  onChange={(e) => { const enabled=e.target.checked; if (enabled && activeDays.length === 0) { addToast('Select at least one meeting day.', 'error'); return; } setReminderActive(enabled); persistReminder({enabled}); addToast('Reminder toggle saved', 'info'); }}
                  className="sr-only peer" 
                />
                <div className="w-10 h-5.5 bg-slate-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4.5 after:w-4.5 after:transition-all peer-checked:bg-[#005da6]"></div>
              </label>
            </div>

            <div className="flex flex-col gap-3">
              <input 
                type="text" 
                value={reminderHeading}
                onChange={(e) => { setReminderHeading(e.target.value); persistReminder({heading:e.target.value}); }}
                placeholder="Reminder Heading" 
                className="w-full bg-white border border-slate-200 rounded-xl px-4 py-2.5 font-sans font-bold text-xs text-on-surface focus:outline-none focus:border-primary shadow-sm"
              />

              <div className="text-[10px] text-slate-400 font-bold uppercase tracking-wider ml-1 mt-1">Active Days</div>
              
              {/* Day selection row */}
              <div className="flex gap-1 justify-between">
                {[
                  { key: 'monday', label: 'M' },
                  { key: 'tuesday', label: 'T' },
                  { key: 'wednesday', label: 'W' },
                  { key: 'thursday', label: 'T' },
                  { key: 'friday', label: 'F' },
                  { key: 'saturday', label: 'S' },
                  { key: 'sunday', label: 'S' }
                ].map((dayObj) => {
                  const isActive = activeDays.includes(dayObj.key);
                  return (
                    <button
                      key={dayObj.key}
                      type="button"
                      onClick={() => toggleDay(dayObj.key)}
                      className={`w-8 h-8 rounded-full font-sans font-bold text-xs flex items-center justify-center transition-all cursor-pointer ${
                        isActive 
                          ? 'bg-primary text-white shadow-md shadow-primary/25 font-black scale-105' 
                          : 'bg-slate-100 text-slate-500 border border-slate-200'
                      }`}
                    >
                      {dayObj.label}
                    </button>
                  );
                })}
              </div>

              <div className="mt-2 py-2 px-3 bg-slate-50 rounded-xl border border-slate-200 flex items-center gap-2">
                <Clock className="w-4 h-4 text-slate-400" />
                <span className="font-sans text-[11px] font-bold text-on-surface-variant">Active Time: 6:00 AM - 12:00 Midnight</span>
              </div>
            </div>
          </section>

        </div>

        {/* Right Column: Wing Management Console (col-span-7) */}
        <div className="lg:col-span-7 flex flex-col">
          
          <section className="glass-card p-0 rounded-3xl overflow-hidden flex flex-col h-full min-h-[500px]">
            {/* Console Header */}
            <div className="p-5 border-b border-slate-100 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 bg-white/50">
              <div>
                <h3 className="font-sans font-black text-lg text-on-surface">Wing Management</h3>
                <p className="text-xs font-semibold text-slate-400 mt-0.5">Manage statuses and track performance marks.</p>
              </div>
              <button 
                onClick={() => setIsAddingWing(!isAddingWing)}
                className="primary-gradient text-white px-5 py-2.5 rounded-xl font-sans font-extrabold text-xs flex items-center gap-2 shadow-md cursor-pointer whitespace-nowrap active:scale-95 transition-all"
              >
                <Plus className="w-4 h-4" /> ADD NEW WING
              </button>
            </div>

            {/* Inline New Wing Form */}
            <AnimatePresence>
              {isAddingWing && (
                <motion.form 
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  onSubmit={handleAddWingSubmit}
                  className="p-5 border-b border-slate-100 bg-slate-50/50 space-y-3 overflow-hidden"
                >
                  <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider">Create New Sub-Wing</h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input 
                      type="text"
                      value={newWingName}
                      onChange={(e) => setNewWingName(e.target.value)}
                      placeholder="e.g. Science Lab"
                      className="bg-white border border-slate-200 rounded-xl px-4 py-2.5 text-xs font-semibold text-on-surface focus:outline-none focus:border-primary shadow-sm"
                    />
                    <select
                      value={newWingStatus}
                      onChange={(e) => setNewWingStatus(e.target.value as any)}
                      className="bg-white border border-slate-200 rounded-xl px-4 py-2.5 text-xs font-semibold text-on-surface focus:outline-none focus:border-primary outline-none shadow-sm"
                    >
                      <option value="active">Active Status</option>
                      <option value="inactive">Inactive Status</option>
                    </select>
                  </div>
                  <div className="flex justify-end gap-2 pt-1">
                    <button 
                      type="button" 
                      onClick={() => setIsAddingWing(false)}
                      className="px-4 py-2 rounded-xl text-xs font-bold bg-white text-slate-500 border border-slate-200 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button 
                      type="submit" 
                      className="px-4 py-2 rounded-xl text-xs font-bold bg-primary text-white shadow-sm cursor-pointer"
                    >
                      Create Wing
                    </button>
                  </div>
                </motion.form>
              )}
            </AnimatePresence>

            {/* List of Wings */}
            <div className="flex-grow p-5 space-y-3 bg-white/20 overflow-y-auto">
              {wings.map((wing) => {
                const isHistoryOpen = openHistoryIds.includes(wing.id);
                return (
                  <div 
                    key={wing.id} 
                    className="border border-slate-200 rounded-2xl bg-white shadow-sm hover:shadow-md transition-shadow relative overflow-hidden"
                  >
                    <div className={`absolute left-0 top-0 bottom-0 w-1.5 ${wing.status === 'active' ? 'bg-sky-400' : 'bg-slate-300'}`} />
                    
                    <div className="p-4 flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between">
                      <div className="flex items-center gap-3 flex-1">
                        <div>
                          {editingWingId === wing.id ? (
                            <div className="flex items-center gap-1.5">
                              <input 
                                type="text"
                                value={editingWingValue}
                                onChange={(e) => setEditingWingValue(e.target.value)}
                                className="border border-primary rounded-lg px-2.5 py-1 text-xs font-semibold bg-white outline-none"
                                autoFocus
                              />
                              <button onClick={() => submitEditWingName(wing.id)} className="p-1 hover:bg-slate-50 text-sky-600 rounded">
                                <CheckCircle className="w-4 h-4" />
                              </button>
                              <button onClick={() => setEditingWingId(null)} className="p-1 hover:bg-slate-50 text-red-500 rounded">
                                <X className="w-4 h-4" />
                              </button>
                            </div>
                          ) : (
                            <div className="font-sans font-black text-[#0d1b36] flex items-center gap-2">
                              {wing.name}
                              <span className={`inline-flex items-center gap-1 text-[10px] font-black uppercase px-2 py-0.5 rounded-full ${
                                wing.status === 'active' 
                                  ? 'bg-sky-50 text-sky-700' 
                                  : 'bg-slate-100 text-slate-500'
                              }`}>
                                {wing.status}
                              </span>
                            </div>
                          )}
                          <span className="text-[11px] text-slate-400 font-extrabold mt-1 block">Total marks: {wing.marks} pts</span>
                        </div>
                      </div>

                      {/* Control switches and actions */}
                      <div className="flex items-center gap-2.5 self-end sm:self-auto w-full sm:w-auto justify-end">
                        
                        {/* Switch Toggle */}
                        <label className="relative inline-flex items-center cursor-pointer select-none">
                          <input 
                            type="checkbox" 
                            checked={wing.status === 'active'} 
                            onChange={() => toggleWingStatus(wing.id)}
                            className="sr-only peer" 
                          />
                          <div className="w-9 h-5 bg-slate-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-sky-500"></div>
                        </label>

                        <button 
                          onClick={() => triggerEditWingName(wing)}
                          className="p-1.5 hover:bg-slate-100 text-slate-400 hover:text-primary rounded-lg transition-colors cursor-pointer"
                          title="Rename Wing"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>

                        <button 
                          onClick={() => handleDeleteWing(wing.id)}
                          className="p-1.5 hover:bg-red-50 text-slate-400 hover:text-red-500 rounded-lg transition-colors cursor-pointer"
                          title="Delete Wing"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>

                        <button 
                          onClick={() => setSelectedWingForMarks(wing)}
                          className="bg-primary/10 text-primary hover:bg-primary/15 border border-primary/20 px-3 py-1.5 rounded-lg font-sans font-bold text-xs flex items-center gap-1 transition-colors ml-1 cursor-pointer"
                        >
                          <Award className="w-3.5 h-3.5" /> Add Marks
                        </button>
                      </div>
                    </div>

                    {/* Collapsible History Ticker */}
                    <div className="border-t border-slate-100">
                      <button 
                        onClick={() => toggleHistoryAccordion(wing.id)}
                        className="w-full flex items-center justify-center py-2 bg-slate-50/50 hover:bg-slate-50 cursor-pointer text-[11px] font-bold text-slate-400 gap-1 transition-colors"
                      >
                        {isHistoryOpen ? 'Hide Adjustment History' : 'View Adjustment History'}
                        {isHistoryOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                      </button>

                      <AnimatePresence>
                        {isHistoryOpen && (
                          <motion.div 
                            initial={{ height: 0, opacity: 0 }}
                            animate={{ height: 'auto', opacity: 1 }}
                            exit={{ height: 0, opacity: 0 }}
                            className="overflow-hidden bg-slate-50/20 border-t border-slate-100 font-sans"
                          >
                            <div className="p-4 space-y-2">
                              {wing.history.length === 0 ? (
                                <span className="text-xs font-bold text-slate-400 italic block text-center py-2">No mark records recorded yet.</span>
                              ) : (
                                <div className="space-y-2">
                                  <div className="grid grid-cols-12 gap-2 text-[10px] font-black uppercase text-slate-400 tracking-wider pb-1.5 border-b border-slate-100">
                                    <span className="col-span-3">Date</span>
                                    <span className="col-span-7">Reason</span>
                                    <span className="col-span-2 text-right">Points</span>
                                  </div>
                                  {wing.history.map((record) => (
                                    <div key={record.id} className="grid grid-cols-12 gap-2 text-xs py-1 text-[#0d1b36] font-semibold items-center border-b border-slate-100/50">
                                      <span className="col-span-3 text-slate-400">{record.date}</span>
                                      <span className="col-span-7 truncate" title={record.reason}>{record.reason}</span>
                                      <span className={`col-span-2 text-right font-black ${record.points >= 0 ? 'text-sky-600' : 'text-rose-500'}`}>
                                        {record.points >= 0 ? `+${record.points}` : record.points}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>

                  </div>
                );
              })}
            </div>
          </section>

        </div>

      </div>

      {/* 4. Add Marks Modal Overlay */}
      <AnimatePresence>
        {selectedWingForMarks && (
          <>
            {/* Backdrop */}
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 0.4 }}
              exit={{ opacity: 0 }}
              onClick={() => setSelectedWingForMarks(null)}
              className="fixed inset-0 bg-black z-[60] backdrop-blur-xs"
            />
            {/* Dialog Content */}
            <motion.div 
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 15 }}
              className="fixed inset-0 z-[70] flex items-center justify-center p-4 pointer-events-none"
            >
              <div className="bg-white rounded-3xl shadow-2xl w-full max-w-md border border-slate-200 overflow-hidden pointer-events-auto">
                <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex justify-between items-center">
                  <h3 className="font-sans font-black text-on-surface">Add Marks</h3>
                  <button 
                    onClick={() => setSelectedWingForMarks(null)}
                    className="text-slate-400 hover:text-on-surface transition-colors p-1.5 rounded-full hover:bg-slate-200 cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="p-5 flex flex-col gap-4">
                  <div className="bg-primary/5 p-4 rounded-2xl border border-primary/10 flex items-center gap-2">
                    <Award className="w-5 h-5 text-primary" />
                    <span className="font-sans font-extrabold text-[#0d1b36]">{selectedWingForMarks.name}</span>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-extrabold text-on-surface-variant/80 uppercase tracking-wider ml-2">Marks to Add/Deduct</label>
                    <input 
                      type="number"
                      value={marksPoints}
                      onChange={(e) => setMarksPoints(parseInt(e.target.value) || 0)}
                      placeholder="e.g. 10 or -5"
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-sm font-semibold text-on-surface focus:outline-none focus:border-primary shadow-inner"
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-extrabold text-on-surface-variant/80 uppercase tracking-wider ml-2">Reason/Note</label>
                    <textarea 
                      rows={3}
                      value={marksReason}
                      onChange={(e) => setMarksReason(e.target.value)}
                      placeholder="Provide context for these marks (e.g., exemplary lab maintenance)..."
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-xs font-semibold text-on-surface focus:outline-none focus:border-primary resize-none shadow-inner"
                    />
                  </div>
                </div>

                <div className="p-4 bg-slate-50 border-t border-slate-200 flex justify-end gap-2.5">
                  <button 
                    onClick={() => setSelectedWingForMarks(null)}
                    className="px-5 py-2.5 rounded-full bg-white border border-slate-200 text-slate-500 font-bold text-xs hover:bg-slate-100 transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button 
                    onClick={handleSaveMarks}
                    className="px-5 py-2.5 rounded-full primary-gradient text-white font-bold text-xs shadow-md shadow-primary/10 cursor-pointer"
                  >
                    Save Marks
                  </button>
                </div>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

    </div>
  );
}
