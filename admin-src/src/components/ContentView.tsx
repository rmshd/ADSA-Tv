/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, FormEvent } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Upload, Search, Play, Eye, Edit3, Trash2, 
  Plus, Sun, BookOpen, Users, AlertTriangle, FileText, Video, Image as ImageIcon,
  Check, X, Layers
} from 'lucide-react';
import { MediaFile, SavedPreset, PosterTemplate } from '../types';
import { api } from '../api';

interface ContentViewProps {
  mediaFiles: MediaFile[];
  setMediaFiles: (files: MediaFile[]) => void;
  presets: SavedPreset[];
  setPresets: (presets: SavedPreset[]) => void;
  posters: PosterTemplate[];
  addToast: (message: string, type?: 'success' | 'error' | 'info') => void;
  onReload: () => Promise<void>;
  deleteConfirmation: boolean;
}

export default function ContentView({ 
  mediaFiles, 
  setMediaFiles, 
  presets, 
  setPresets, 
  posters, 
  addToast,
  onReload,
  deleteConfirmation
}: ContentViewProps) {
  
  // Search and Filter Tab State
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<'All' | 'image' | 'video' | 'poster' | 'background'>('All');

  // New Preset Dialog/Form State
  const [isAddingPreset, setIsAddingPreset] = useState(false);
  const [newPresetName, setNewPresetName] = useState('');
  const [newPresetTitle, setNewPresetTitle] = useState('');
  const [newPresetCaption, setNewPresetCaption] = useState('');
  const [newPresetType, setNewPresetType] = useState<'assembly' | 'khatm' | 'dua' | 'emergency' | 'custom'>('custom');

  // Media rename / delete state
  const [renamingFileId, setRenamingFileId] = useState<string | null>(null);
  const [renamingValue, setRenamingValue] = useState('');
  const [selectedPreviewFile, setSelectedPreviewFile] = useState<MediaFile | null>(null);

  // Filter & Search Logic
  const filteredMedia = mediaFiles.filter(file => {
    const matchesSearch = file.name.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesCategory = activeFilter === 'All' || file.type === activeFilter;
    return matchesSearch && matchesCategory;
  });

  // Handle Preset Trigger Play
  const handlePlayPreset = (preset: SavedPreset) => {
    addToast(`Triggered Announcement: "${preset.title}" live!`, 'success');
  };

  // Add Preset Handler
  const handleAddPresetSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!newPresetName.trim() || !newPresetTitle.trim()) {
      addToast('Please fill out name and title', 'error');
      return;
    }

    const typeIcons: Record<string, string> = {
      assembly: 'Sun',
      khatm: 'BookOpen',
      dua: 'Users',
      emergency: 'AlertTriangle',
      custom: 'FileText'
    };

    const newPreset: SavedPreset = {
      id: `preset-${Date.now()}`,
      type: newPresetType,
      name: newPresetName,
      title: newPresetTitle,
      caption: newPresetCaption,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false }),
      icon: typeIcons[newPresetType] || 'FileText'
    };

    setPresets([...presets, newPreset]);
    setIsAddingPreset(false);
    setNewPresetName('');
    setNewPresetTitle('');
    setNewPresetCaption('');
    addToast(`Preset "${newPreset.name}" added successfully`, 'success');
  };

  // Delete Preset Handler
  const handleDeletePreset = (id: string) => {
    setPresets(presets.filter(p => p.id !== id));
    addToast('Preset deleted', 'info');
  };

  // Real media upload to the local Node server.
  const handleUploadContent = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*,video/*,.mp4,.webm,.mov';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      const form = new FormData(); form.append('file', file);
      try {
        addToast(`Uploading "${file.name}"...`, 'info');
        const result: any = await api('/api/media/upload', { method: 'POST', body: form });
        setMediaFiles([result.media, ...mediaFiles]);
        addToast(`Uploaded "${file.name}" successfully!`, 'success');
      } catch (error: any) { addToast(error?.message || 'Upload failed', 'error'); }
    };
    input.click();
  };

  // Rename action trigger
  const triggerRename = (file: MediaFile) => {
    setRenamingFileId(file.id);
    setRenamingValue(file.name);
  };

  const submitRename = async (id: string) => {
    if (!renamingValue.trim()) return;
    try {
      const result: any = await api(`/api/media/${id}`, { method: 'PATCH', body: JSON.stringify({ name: renamingValue }) });
      setMediaFiles(mediaFiles.map(f => f.id === id ? result.media : f));
      setRenamingFileId(null); addToast('File renamed', 'success');
    } catch (error: any) { addToast(error?.message || 'Rename failed', 'error'); }
  };

  // Delete Media
  const deleteMedia = async (id: string) => {
    const item = mediaFiles.find(f => f.id === id);
    if (deleteConfirmation && !confirm(`Delete ${item?.name || 'this media item'}? Slides using it will show a replacement warning.`)) return;
    try {
      const result: any = await api(`/api/media/${id}`, { method: 'DELETE' });
      setMediaFiles(mediaFiles.filter(f => f.id !== id));
      addToast(result.message || 'Media deleted from the library and server storage.', 'success');
    } catch (error: any) { addToast(error?.message || 'Delete failed', 'error'); }
  };

  const deleteAllMedia = async () => {
    if (!mediaFiles.length) return addToast('There is no media to delete.', 'info');
    if (!confirm(`Delete all ${mediaFiles.length} media items? Slides and layouts will be preserved, but missing-media warnings will appear until replacements are selected.`)) return;
    const typed = prompt('Type DELETE ALL MEDIA to confirm');
    if (typed !== 'DELETE ALL MEDIA') return addToast('Delete all media cancelled.', 'info');
    try {
      const result: any = await api('/api/media', { method: 'DELETE', body: JSON.stringify({ confirm: typed }) });
      setMediaFiles([]);
      addToast(result.message || 'All media deleted.', 'success');
      await onReload();
    } catch (error: any) { addToast(error?.message || 'Unable to delete all media', 'error'); }
  };

  // Icon switcher for presets
  const renderPresetIcon = (type: string) => {
    switch (type) {
      case 'assembly': return <Sun className="w-4 h-4 text-[#005da6]" />;
      case 'khatm': return <BookOpen className="w-4 h-4 text-sky-600" />;
      case 'dua': return <Users className="w-4 h-4 text-orange-600" />;
      case 'emergency': return <AlertTriangle className="w-4 h-4 text-rose-600" />;
      default: return <FileText className="w-4 h-4 text-[#005da6]" />;
    }
  };

  const getPresetColor = (type: string) => {
    switch (type) {
      case 'assembly': return 'bg-sky-100';
      case 'khatm': return 'bg-sky-100';
      case 'dua': return 'bg-orange-100';
      case 'emergency': return 'bg-rose-100 border border-rose-200';
      default: return 'bg-sky-100';
    }
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      
      {/* 1. Header Section */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-2">
        <div>
          <h2 className="font-sans text-2xl md:text-3xl font-black text-on-background">Content Library</h2>
          <p className="text-on-surface-variant font-sans font-medium text-sm mt-1">Manage and organize your digital signage media.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={deleteAllMedia}
            disabled={!mediaFiles.length}
            className="bg-white border border-rose-200 text-rose-600 font-sans font-extrabold text-sm px-4 py-2.5 rounded-xl active:scale-95 transition-transform flex items-center gap-2 shadow-sm cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Trash2 className="w-4 h-4" /> Delete All Media
          </button>
          <button 
            onClick={handleUploadContent}
            className="brand-gradient text-white font-sans font-extrabold text-sm px-6 py-2.5 rounded-xl active:scale-95 transition-transform flex items-center gap-2 shadow-md cursor-pointer whitespace-nowrap"
          >
            <Upload className="w-4 h-4" /> Upload Content
          </button>
        </div>
      </div>

      {/* 2. Search & Filter Pills */}
      <div className="flex flex-col gap-4">
        <div className="relative group">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-primary transition-colors w-5 h-5" />
          <input 
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search media, presets, or posters..."
            className="w-full bg-white border border-[#DCEAF3] text-on-surface font-sans font-medium text-sm pl-12 pr-4 py-3.5 rounded-2xl focus:outline-none focus:border-primary focus:ring-4 focus:ring-primary/10 transition-all shadow-sm placeholder:text-slate-400"
          />
        </div>

        {/* Scrollable category pills */}
        <div className="flex overflow-x-auto hide-scrollbar gap-2.5 pb-1">
          {(['All', 'image', 'video', 'poster', 'background'] as const).map((filter) => (
            <button
              key={filter}
              onClick={() => setActiveFilter(filter)}
              className={`whitespace-nowrap px-5 py-2.5 rounded-full font-sans font-bold text-xs transition-all shadow-sm border cursor-pointer ${
                activeFilter === filter
                  ? 'bg-[#005da6] text-white border-primary shadow-primary/20'
                  : 'bg-white border-[#DCEAF3] text-on-surface-variant hover:border-slate-400'
              }`}
            >
              {filter === 'All' ? 'All Media' : filter.toUpperCase() + 'S'}
            </button>
          ))}
        </div>
      </div>

      {/* 3. Main Bento Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* Left Columns: Media Grid */}
        <div className="lg:col-span-2 flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <h3 className="font-sans font-extrabold text-lg text-on-background">Recent Media</h3>
            <span className="text-xs font-bold text-slate-400">{filteredMedia.length} item(s)</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
            <AnimatePresence mode="popLayout">
              {filteredMedia.map((file) => (
                <motion.div
                  layout
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  key={file.id}
                  className="bg-white rounded-2xl border border-[#DCEAF3] overflow-hidden shadow-sm group relative"
                >
                  <div className="h-32 bg-slate-50 relative flex items-center justify-center overflow-hidden">
                    {file.type === 'video' ? (
                      <div className="w-full h-full relative">
                        <video
                          aria-label={file.name}
                          className="w-full h-full object-cover"
                          src={file.url}
                          muted
                          preload="metadata"
                        />
                        <div className="absolute inset-0 bg-black/15 flex items-center justify-center">
                          <div className="w-9 h-9 rounded-full bg-white/90 backdrop-blur-xs flex items-center justify-center shadow-md">
                            <Play className="w-5 h-5 text-primary ml-0.5 fill-primary" />
                          </div>
                        </div>
                      </div>
                    ) : (
                      <img 
                        alt={file.name} 
                        className="w-full h-full object-cover transition-transform group-hover:scale-105 duration-300" 
                        src={file.url} 
                      />
                    )}
                    <div className="absolute top-2.5 right-2.5 bg-black/60 backdrop-blur-md text-white px-2.5 py-1 rounded-md text-[9px] font-black uppercase tracking-wider">
                      {file.type}
                    </div>
                  </div>

                  <div className="p-3.5">
                    {renamingFileId === file.id ? (
                      <div className="flex items-center gap-1">
                        <input 
                          type="text"
                          value={renamingValue}
                          onChange={(e) => setRenamingValue(e.target.value)}
                          className="border border-primary rounded px-2 py-1 text-xs w-full outline-none font-semibold text-on-surface bg-white"
                          autoFocus
                        />
                        <button onClick={() => submitRename(file.id)} className="p-1 hover:bg-slate-100 rounded text-sky-600">
                          <Check className="w-4 h-4" />
                        </button>
                        <button onClick={() => setRenamingFileId(null)} className="p-1 hover:bg-slate-100 rounded text-red-500">
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    ) : (
                      <h4 className="font-sans font-bold text-sm text-on-surface truncate pr-4">{file.name}</h4>
                    )}
                    <div className="flex justify-between items-center mt-2">
                      <span className="text-xs font-bold text-slate-400">{file.size}</span>
                      
                      <div className="flex gap-1.5 opacity-0 group-hover:opacity-100 transition-opacity">
                        <button 
                          onClick={() => setSelectedPreviewFile(file)}
                          className="p-1 hover:bg-slate-50 text-slate-500 hover:text-[#005da6] rounded-md cursor-pointer"
                          title="Preview"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button 
                          onClick={() => triggerRename(file)}
                          className="p-1 hover:bg-slate-50 text-slate-500 hover:text-sky-600 rounded-md cursor-pointer"
                          title="Rename"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button 
                          onClick={() => deleteMedia(file.id)}
                          className="p-1 hover:bg-slate-50 text-slate-500 hover:text-red-500 rounded-md cursor-pointer"
                          title="Delete"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                </motion.div>
              ))}
            </AnimatePresence>

            {filteredMedia.length === 0 && (
              <div className="col-span-full bg-white/40 border border-dashed border-slate-300 rounded-3xl p-8 text-center text-slate-500 font-bold">
                No media matches your criteria. Try uploading a new file!
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Saved Messages presets */}
        <div className="flex flex-col gap-4">
          <div className="bg-white rounded-3xl border border-[#DCEAF3] p-5 shadow-sm flex flex-col h-full">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-sans font-extrabold text-sm text-on-background uppercase tracking-wider flex items-center gap-2">
                <Sun className="w-4 h-4 text-primary" /> Saved Presets
              </h3>
              <button 
                onClick={() => setIsAddingPreset(!isAddingPreset)}
                className="bg-primary/10 text-primary hover:bg-primary/15 rounded-full w-8 h-8 flex items-center justify-center transition-colors cursor-pointer"
              >
                <Plus className="w-4.5 h-4.5" />
              </button>
            </div>

            {/* Adding preset drawer/form */}
            <AnimatePresence>
              {isAddingPreset && (
                <motion.form 
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  onSubmit={handleAddPresetSubmit}
                  className="mb-4 p-4 rounded-2xl bg-slate-50 border border-slate-100 space-y-3 overflow-hidden"
                >
                  <h4 className="font-sans font-bold text-xs text-on-surface">New Announcement Preset</h4>
                  
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] font-bold text-slate-400 uppercase">Preset Name</label>
                      <input 
                        type="text" 
                        value={newPresetName}
                        onChange={(e) => setNewPresetName(e.target.value)}
                        placeholder="e.g. Khatm Session" 
                        className="w-full bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-semibold outline-none focus:border-primary"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-400 uppercase">Type Icon</label>
                      <select 
                        value={newPresetType}
                        onChange={(e) => setNewPresetType(e.target.value as any)}
                        className="w-full bg-white border border-slate-200 rounded-lg px-2 py-1.5 text-xs font-semibold outline-none focus:border-primary"
                      >
                        <option value="assembly">Assembly</option>
                        <option value="khatm">Khatm</option>
                        <option value="dua">Dua</option>
                        <option value="emergency">Emergency</option>
                        <option value="custom">Custom</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-slate-400 uppercase">Headline Title</label>
                    <input 
                      type="text" 
                      value={newPresetTitle}
                      onChange={(e) => setNewPresetTitle(e.target.value)}
                      placeholder="e.g. Morning Assembly Announcement" 
                      className="w-full bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-semibold outline-none focus:border-primary"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-slate-400 uppercase">Details Caption</label>
                    <textarea 
                      rows={2}
                      value={newPresetCaption}
                      onChange={(e) => setNewPresetCaption(e.target.value)}
                      placeholder="Enter description details..." 
                      className="w-full bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-semibold outline-none resize-none focus:border-primary"
                    />
                  </div>

                  <div className="flex justify-end gap-2 pt-1">
                    <button 
                      type="button" 
                      onClick={() => setIsAddingPreset(false)}
                      className="px-3 py-1.5 rounded-md text-[11px] font-bold bg-white text-slate-500 border border-slate-200 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button 
                      type="submit" 
                      className="px-3 py-1.5 rounded-md text-[11px] font-bold bg-primary text-white cursor-pointer"
                    >
                      Save Preset
                    </button>
                  </div>
                </motion.form>
              )}
            </AnimatePresence>

            <div className="flex flex-col gap-2 flex-grow">
              {presets.map((preset) => (
                <div 
                  key={preset.id}
                  className="flex items-center justify-between p-3 rounded-xl hover:bg-slate-50 transition-all border border-transparent hover:border-slate-100 group cursor-pointer"
                >
                  <div className="flex items-center gap-3">
                    <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${getPresetColor(preset.type)}`}>
                      {renderPresetIcon(preset.type)}
                    </div>
                    <div>
                      <span className="font-sans font-bold text-xs text-on-surface block leading-tight">{preset.name}</span>
                      <span className="text-[10px] text-slate-400 truncate max-w-[150px] block">{preset.title}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <button 
                      onClick={() => handlePlayPreset(preset)}
                      className="p-1 text-[#005da6] hover:bg-[#005da6]/10 rounded-md transition-colors"
                      title="Trigger Preset"
                    >
                      <Play className="w-4 h-4 fill-[#005da6]" />
                    </button>
                    <button 
                      onClick={() => handleDeletePreset(preset.id)}
                      className="p-1 opacity-0 group-hover:opacity-100 text-red-500 hover:bg-red-50 rounded-md transition-all"
                      title="Delete Preset"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

      </div>

      {/* 4. Reusable Posters Section */}
      <div className="bg-white rounded-3xl border border-[#DCEAF3] p-5 shadow-sm">
        <h3 className="font-sans font-extrabold text-sm text-on-background uppercase tracking-wider flex items-center gap-2 mb-4">
          <Layers className="w-4 h-4 text-primary" /> Reusable Posters
        </h3>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          {posters.map((poster) => (
            <button 
              key={poster.id}
              onClick={() => addToast(`Selected template: "${poster.name}"`, 'success')}
              className="relative rounded-xl overflow-hidden border border-[#DCEAF3] group text-left active:scale-95 transition-transform cursor-pointer bg-slate-50"
            >
              <div className="aspect-[3/4] bg-slate-100 relative">
                <img 
                  alt={poster.name} 
                  className="w-full h-full object-cover transition-transform group-hover:scale-105 duration-300" 
                  src={poster.imageUrl} 
                />
                <div className="absolute inset-0 bg-primary/0 group-hover:bg-primary/10 transition-colors flex items-center justify-center">
                  <span className="opacity-0 group-hover:opacity-100 text-primary bg-white px-3 py-1.5 rounded-full shadow-md text-xs font-bold transition-all scale-90 group-hover:scale-100 flex items-center gap-1">
                    <Plus className="w-3.5 h-3.5" /> Use Poster
                  </span>
                </div>
              </div>
              <div className="p-3 bg-white border-t border-slate-100">
                <div className="font-sans font-bold text-xs text-on-surface truncate">{poster.name}</div>
              </div>
            </button>
          ))}

          <button 
            onClick={() => addToast('Poster template creator initialized', 'info')}
            className="border-2 border-dashed border-[#DCEAF3] rounded-xl flex flex-col items-center justify-center p-4 hover:bg-primary/5 hover:border-primary transition-all group aspect-[3/4] text-center cursor-pointer bg-white"
          >
            <div className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center text-slate-400 group-hover:bg-primary/10 group-hover:text-primary mb-2 transition-colors">
              <Plus className="w-5 h-5" />
            </div>
            <span className="text-xs font-bold text-slate-500 group-hover:text-primary">Create Custom</span>
            <span className="text-[10px] text-slate-400 mt-1">Design in workspace</span>
          </button>
        </div>
      </div>

      {/* Lightbox / Preview Modal overlay */}
      {selectedPreviewFile && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[100] flex items-center justify-center p-4">
          <motion.div 
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            className="bg-white rounded-3xl shadow-2xl border border-outline-variant max-w-lg w-full overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-outline-variant flex justify-between items-center bg-slate-50">
              <h3 className="font-sans font-extrabold text-[#0d1b36]">{selectedPreviewFile.name}</h3>
              <button 
                onClick={() => setSelectedPreviewFile(null)}
                className="p-1 hover:bg-slate-200 rounded-full text-slate-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 flex flex-col items-center gap-4 bg-white">
              <div className="max-h-[300px] overflow-hidden rounded-2xl shadow-md border border-slate-200">
                {selectedPreviewFile.type === 'video' ? (
                  <video src={selectedPreviewFile.url} className="w-full h-full object-contain max-h-[300px]" controls preload="metadata" />
                ) : (
                  <img src={selectedPreviewFile.url} className="w-full h-full object-contain max-h-[300px]" alt="Preview" />
                )}
              </div>
              <div className="text-center w-full">
                <span className="text-xs font-black uppercase text-slate-400 block tracking-wider">File Metadata</span>
                <div className="grid grid-cols-3 gap-2 mt-2">
                  <div className="bg-slate-50 p-2 rounded-xl border border-slate-100">
                    <span className="text-[10px] text-slate-400 block font-bold uppercase">Format</span>
                    <span className="text-xs font-bold text-[#0d1b36]">{selectedPreviewFile.type.toUpperCase()}</span>
                  </div>
                  <div className="bg-slate-50 p-2 rounded-xl border border-slate-100">
                    <span className="text-[10px] text-slate-400 block font-bold uppercase">Size</span>
                    <span className="text-xs font-bold text-[#0d1b36]">{selectedPreviewFile.size}</span>
                  </div>
                  <div className="bg-slate-50 p-2 rounded-xl border border-slate-100">
                    <span className="text-[10px] text-slate-400 block font-bold uppercase">Uploaded</span>
                    <span className="text-xs font-bold text-[#0d1b36]">{selectedPreviewFile.createdAt}</span>
                  </div>
                </div>
              </div>
            </div>
            <div className="px-5 py-4 border-t border-outline-variant flex justify-end gap-2 bg-slate-50">
              <button 
                onClick={() => setSelectedPreviewFile(null)}
                className="px-5 py-2 rounded-full font-bold text-xs bg-white border border-slate-200 hover:bg-slate-100 cursor-pointer text-slate-600"
              >
                Close Preview
              </button>
              <button 
                onClick={() => {
                  addToast(`File "${selectedPreviewFile.name}" selected for main screen display`, 'success');
                  setSelectedPreviewFile(null);
                }}
                className="px-5 py-2 rounded-full font-bold text-xs bg-primary text-white hover:opacity-95 cursor-pointer"
              >
                Set on Screen
              </button>
            </div>
          </motion.div>
        </div>
      )}

    </div>
  );
}
