/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Megaphone, Plus, Trash2, Edit2, Palette, Upload, Play, Check, 
  ChevronDown, ChevronUp, Clock, RefreshCw, Eye, EyeOff, Lock, Unlock,
  AlertTriangle, Image as ImageIcon, Video, Layers, X, Move, Layout,
  Pause, RotateCcw, ChevronLeft, ChevronRight
} from 'lucide-react';
import { Slide, SavedPreset, MediaFile, SlideLayout, CustomLayoutElement, LayoutZone } from '../types';
import { api } from '../api';

interface ScreensViewProps {
  slides: Slide[];
  setSlides: (slides: Slide[]) => void;
  presets: SavedPreset[];
  mediaFiles: MediaFile[];
  addToast: (message: string, type?: 'success' | 'error' | 'info') => void;
  initialSpecialMessage: { presetId: string; title: string; caption: string; time: string; active: boolean };
  onSaveSpecialMessage: (value: { presetId: string; title: string; caption: string; time: string; active: boolean }) => Promise<any>;
  initialCommitteePoster: { mediaId: string; meetingDate: string; meetingTime: string; showOnMainScreen: boolean };
  onSaveCommitteePoster: (value: { mediaId: string; meetingDate: string; meetingTime: string; showOnMainScreen: boolean }) => Promise<any>;
  onPublish: (slides: Slide[]) => Promise<any>;
  onMediaUploaded: (media: MediaFile) => void;
}

export default function ScreensView({ slides, setSlides, presets, mediaFiles, addToast, initialSpecialMessage, onSaveSpecialMessage, initialCommitteePoster, onSaveCommitteePoster, onPublish, onMediaUploaded }: ScreensViewProps) {
  // Unsaved changes state tracking
  const [isDirty, setIsDirty] = useState<boolean>(false);

  // Special Message Form state comes from the real server.
  const [msgPreset, setMsgPreset] = useState<string>(initialSpecialMessage.presetId || 'Custom Message');
  const [msgTitle, setMsgTitle] = useState<string>(initialSpecialMessage.title || '');
  const [msgCaption, setMsgCaption] = useState<string>(initialSpecialMessage.caption || '');
  const [msgTime, setMsgTime] = useState<string>(initialSpecialMessage.time || '');
  const [isMsgActive, setIsMsgActive] = useState<boolean>(!!initialSpecialMessage.active);

  useEffect(() => {
    setMsgPreset(initialSpecialMessage.presetId || 'Custom Message');
    setMsgTitle(initialSpecialMessage.title || '');
    setMsgCaption(initialSpecialMessage.caption || '');
    setMsgTime(initialSpecialMessage.time || '');
    setIsMsgActive(!!initialSpecialMessage.active);
  }, [initialSpecialMessage]);

  // Handle Preset dropdown change
  const handlePresetSelectChange = (value: string) => {
    setMsgPreset(value);
    if (value === 'Custom Message') {
      setMsgTitle('');
      setMsgCaption('');
      setMsgTime('');
    } else {
      const selected = presets.find(p => p.id === value || p.name === value);
      if (selected) {
        setMsgTitle(selected.title);
        setMsgCaption(selected.caption);
        setMsgTime(selected.time);
      }
    }
  };

  // Sync with Preset state changes if renamed/edited inside Content tab
  useEffect(() => {
    if (msgPreset !== 'Custom Message') {
      const selected = presets.find(p => p.id === msgPreset || p.name === msgPreset);
      if (selected) {
        setMsgTitle(selected.title);
        setMsgCaption(selected.caption);
        setMsgTime(selected.time);
      } else {
        // If it got deleted from the content manager, revert back to Custom Message safely
        setMsgPreset('Custom Message');
      }
    }
  }, [presets]);

  // Selected slide state
  const [selectedSlideId, setSelectedSlideId] = useState<string>(slides[0]?.id || '');
  const [isSlideEditorOpen, setIsSlideEditorOpen] = useState<boolean>(false);
  const [activeAccordion, setActiveAccordion] = useState<boolean>(true);
  const [effect, setEffect] = useState<string>('Fade');
  const [speed, setSpeed] = useState<string>('Normal');
  const [isPreviewingTransition, setIsPreviewingTransition] = useState<boolean>(false);

  // Active Slide item editing
  const selectedSlide = slides.find(s => s.id === selectedSlideId);

  // Media selector state
  const [mediaSelectionTarget, setMediaSelectionTarget] = useState<{
    type: 'zone' | 'element';
    zoneId?: string;
    elementId?: string;
  } | null>(null);

  // Selected custom element
  const [selectedElementId, setSelectedElementId] = useState<string | null>(null);

  // Current selected layout zone inside standard layouts
  const [selectedZoneId, setSelectedZoneId] = useState<string>('zone-1');

  // Working Committee Poster Form
  const [posterDate, setPosterDate] = useState(initialCommitteePoster.meetingDate || '');
  const [posterTime, setPosterTime] = useState(initialCommitteePoster.meetingTime || '');
  const [posterMediaId, setPosterMediaId] = useState(initialCommitteePoster.mediaId || '');
  const [showPosterOnMain, setShowPosterOnMain] = useState(!!initialCommitteePoster.showOnMainScreen);
  useEffect(() => { setPosterDate(initialCommitteePoster.meetingDate || ''); setPosterTime(initialCommitteePoster.meetingTime || ''); setPosterMediaId(initialCommitteePoster.mediaId || ''); setShowPosterOnMain(!!initialCommitteePoster.showOnMainScreen); }, [initialCommitteePoster]);

  // Interactive Playlist Preview Modal State
  const [isPreviewPlaylistOpen, setIsPreviewPlaylistOpen] = useState<boolean>(false);
  const [previewIndex, setPreviewIndex] = useState<number>(0);
  const [isPreviewPaused, setIsPreviewPaused] = useState<boolean>(false);

  // Pointer tracker state for custom drag/resize
  const containerRef = useRef<HTMLDivElement>(null);
  const [dragState, setDragState] = useState<{
    elementId: string;
    startX: number;
    startY: number;
    startElX: number;
    startElY: number;
  } | null>(null);

  // Pointer tracker for moving media inside standard split/full layout zones.
  const [zoneDragState, setZoneDragState] = useState<{
    zoneId: string;
    pointerId: number;
    startX: number;
    startY: number;
    startOffsetX: number;
    startOffsetY: number;
    zoneWidth: number;
    zoneHeight: number;
  } | null>(null);

  // Lookup helper for Content Library
  const getMediaItem = (mediaId?: string) => {
    if (!mediaId) return null;
    return mediaFiles.find(m => m.id === mediaId) || null;
  };

  // Read the real source dimensions in the browser. Custom elements use these
  // proportions exactly and are only scaled down uniformly when they do not fit
  // inside the 1080 x 1920 logical canvas.
  const readNaturalMediaSize = (media: MediaFile): Promise<{ width: number; height: number }> => {
    return new Promise((resolve) => {
      if (media.type === 'video') {
        const video = document.createElement('video');
        video.preload = 'metadata';
        video.onloadedmetadata = () => resolve({ width: video.videoWidth || 1080, height: video.videoHeight || 1920 });
        video.onerror = () => resolve({ width: 1080, height: 1920 });
        video.src = media.url;
        return;
      }
      const image = new Image();
      image.onload = () => resolve({ width: image.naturalWidth || 1080, height: image.naturalHeight || 1920 });
      image.onerror = () => resolve({ width: 1080, height: 1920 });
      image.src = media.url;
    });
  };

  const fitNaturalSizeInsideCanvas = (width: number, height: number) => {
    const safeWidth = Math.max(1, width || 1);
    const safeHeight = Math.max(1, height || 1);
    const scale = Math.min(1, 1080 / safeWidth, 1920 / safeHeight);
    return {
      width: Math.max(1, Math.round(safeWidth * scale)),
      height: Math.max(1, Math.round(safeHeight * scale))
    };
  };

  const handleUploadFromScreens = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*,video/*,.mp4,.webm,.mov';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      const form = new FormData();
      form.append('file', file);
      try {
        addToast(`Uploading "${file.name}"...`, 'info');
        const result: any = await api('/api/media/upload', { method: 'POST', body: form });
        onMediaUploaded(result.media);
        addToast(`Uploaded "${file.name}" successfully. It is now available in Screens and Content.`, 'success');
      } catch (error: any) {
        addToast(error?.message || 'Upload failed', 'error');
      }
    };
    input.click();
  };

  // Safe layout accessor to support legacy models
  const getSlideLayout = (slide: Slide): SlideLayout => {
    let type = 'full';
    let zones: LayoutZone[] = [];
    let customElements: CustomLayoutElement[] = [];

    if (slide && slide.layout) {
      if (typeof slide.layout === 'string') {
        type = slide.layout;
      } else {
        type = slide.layout.type || 'full';
        zones = slide.layout.zones || [];
        customElements = slide.layout.customElements || [];
      }
    }

    // Initialize required zones dynamically
    const expectedZonesMap: Record<string, string[]> = {
      'full': ['zone-1'],
      'split-50': ['zone-1', 'zone-2'],
      'split-70': ['zone-1', 'zone-2'],
      'split-30': ['zone-1', 'zone-2'],
      'three-section': ['zone-1', 'zone-2', 'zone-3'],
      'large-top-two-bottom': ['zone-1', 'zone-2', 'zone-3'],
      'two-vertical': ['zone-1', 'zone-2'],
      'custom': []
    };

    const expected = expectedZonesMap[type] || [];
    if (zones.length < expected.length) {
      const mergedZones = [...zones];
      expected.forEach(id => {
        if (!mergedZones.some(z => z.id === id)) {
          mergedZones.push({ id, fit: 'cover', scale: 1, offsetX: 0, offsetY: 0, positionLocked: false });
        }
      });
      zones = mergedZones;
    }

    zones = zones.map(zone => ({
      ...zone,
      fit: zone.fit || 'cover',
      scale: Number.isFinite(zone.scale) ? zone.scale : 1,
      offsetX: Number.isFinite(zone.offsetX) ? zone.offsetX : 0,
      offsetY: Number.isFinite(zone.offsetY) ? zone.offsetY : 0,
      positionLocked: !!zone.positionLocked
    }));

    return { type, zones, customElements };
  };

  // Trigger Transition Preview
  const triggerTransitionPreview = () => {
    setIsPreviewingTransition(true);
    addToast(`Previewing transition: ${effect} (${speed})`, 'info');
    setTimeout(() => {
      setIsPreviewingTransition(false);
    }, 1500);
  };

  // Publish / Save all to central store
  const handleSaveAll = async () => {
    const activeCount = slides.filter(s => s.active !== false).length;
    if (activeCount === 0) { addToast('Select at least one active slide before publishing.', 'error'); return; }
    const updated = slides.map((slide, index) => ({ ...slide, order: index + 1 }));
    setSlides(updated);
    try {
      const result = await onPublish(updated);
      setIsDirty(false);
      addToast(result?.message || 'Playlist saved and published successfully!', 'success');
    } catch (error: any) {
      addToast(error?.message || 'Unable to publish the playlist. Please check the server connection.', 'error');
    }
  };

  // Add a standard slide
  const handleAddSlide = () => {
    const newId = `slide-${Date.now()}`;
    const newSlide: Slide = {
      id: newId,
      name: `Slide ${slides.length + 1}`,
      active: true,
      order: slides.length + 1,
      duration: 10,
      playFullVideo: true,
      transition: {
        effect: 'Fade',
        speed: 'Normal'
      },
      layout: {
        type: 'full',
        zones: [{ id: 'zone-1', fit: 'cover' }],
        customElements: []
      }
    };
    setSlides([...slides, newSlide]);
    setSelectedSlideId(newId);
    setIsDirty(true);
    addToast(`Slide "${newSlide.name}" created`, 'success');
  };

  // Toggle active slide
  const toggleSlideActive = (id: string) => {
    const updated = slides.map(s => {
      if (s.id === id) {
        return { ...s, active: s.active === false ? true : false };
      }
      return s;
    });
    setSlides(updated);
    setIsDirty(true);
  };

  // Reordering handler (Move Up / Down fallback)
  const moveSlide = (index: number, direction: 'up' | 'down') => {
    const targetIdx = direction === 'up' ? index - 1 : index + 1;
    if (targetIdx < 0 || targetIdx >= slides.length) return;

    const updated = [...slides];
    const temp = updated[index];
    updated[index] = updated[targetIdx];
    updated[targetIdx] = temp;

    const reordered = updated.map((s, idx) => ({
      ...s,
      order: idx + 1
    }));
    setSlides(reordered);
    setIsDirty(true);
    addToast('Slide order updated', 'success');
  };

  // Duplicate Slide
  const handleDuplicateSlide = (slide: Slide) => {
    const newId = `slide-${Date.now()}`;
    const slideLayout = getSlideLayout(slide);
    const duplicated: Slide = {
      ...slide,
      id: newId,
      name: `${slide.name} (Copy)`,
      order: slides.length + 1,
      layout: JSON.parse(JSON.stringify(slideLayout))
    };
    setSlides([...slides, duplicated]);
    setSelectedSlideId(newId);
    setIsDirty(true);
    addToast(`Duplicated "${slide.name}"`, 'success');
  };

  // Delete Slide
  const handleDeleteSlide = (id: string) => {
    if (slides.length <= 1) {
      addToast('Cannot delete last slide', 'error');
      return;
    }
    const index = slides.findIndex(s => s.id === id);
    const updated = slides.filter(s => s.id !== id).map((s, idx) => ({
      ...s,
      order: idx + 1
    }));
    setSlides(updated);
    setIsDirty(true);

    if (selectedSlideId === id) {
      const nextSelected = updated[index === 0 ? 0 : index - 1];
      setSelectedSlideId(nextSelected?.id || '');
    }
    addToast('Slide removed', 'info');
  };

  // Update slide property helper
  const updateSlideProp = (key: keyof Slide, value: any) => {
    const updated = slides.map(s => {
      if (s.id === selectedSlideId) {
        return { ...s, [key]: value };
      }
      return s;
    });
    setSlides(updated);
    setIsDirty(true);
  };

  // Pointer drag start. Custom media can be moved, but its source
  // proportions are locked so posters and videos never stretch or crop.
  const handlePointerDown = (e: React.PointerEvent, elementId: string) => {
    e.stopPropagation();
    e.preventDefault();
    if (!selectedSlide) return;

    const layoutInfo = getSlideLayout(selectedSlide);
    const el = layoutInfo.customElements.find(item => item.id === elementId);
    if (!el || el.locked) return;

    setDragState({
      elementId,
      startX: e.clientX,
      startY: e.clientY,
      startElX: el.x,
      startElY: el.y
    });
    setSelectedElementId(elementId);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!dragState || !containerRef.current || !selectedSlide) return;

    const rect = containerRef.current.getBoundingClientRect();
    const logicalDx = ((e.clientX - dragState.startX) / rect.width) * 1080;
    const logicalDy = ((e.clientY - dragState.startY) / rect.height) * 1920;
    const layoutInfo = getSlideLayout(selectedSlide);
    const updatedElements = layoutInfo.customElements.map(el => {
      if (el.id !== dragState.elementId) return el;
      const newX = Math.max(0, Math.min(1080 - el.width, Math.round(dragState.startElX + logicalDx)));
      const newY = Math.max(0, Math.min(1920 - el.height, Math.round(dragState.startElY + logicalDy)));
      return { ...el, x: newX, y: newY, fit: 'contain' as const };
    });

    updateSlideProp('layout', { ...layoutInfo, customElements: updatedElements });
  };

  const handlePointerUp = () => {
    if (dragState) {
      setDragState(null);
      setIsDirty(true);
    }
  };

  // Add custom element
  const handleAddCustomElement = () => {
    if (!selectedSlide) return;
    const layoutInfo = getSlideLayout(selectedSlide);
    const newId = `el-${Date.now()}`;
    const newEl: CustomLayoutElement = {
      id: newId,
      type: 'image',
      x: 100,
      y: 100,
      width: 320,
      height: 320,
      zIndex: layoutInfo.customElements.length + 1,
      fit: 'contain',
      locked: false,
      aspectLocked: true,
      naturalWidth: 320,
      naturalHeight: 320
    };

    updateSlideProp('layout', {
      ...layoutInfo,
      customElements: [...layoutInfo.customElements, newEl]
    });
    setSelectedElementId(newId);
    setMediaSelectionTarget({ type: 'element', elementId: newId });
  };

  // Duplicate Custom Element
  const handleDuplicateElement = (elId: string) => {
    if (!selectedSlide) return;
    const layoutInfo = getSlideLayout(selectedSlide);
    const original = layoutInfo.customElements.find(e => e.id === elId);
    if (!original) return;

    const newId = `el-${Date.now()}`;
    const duplicated: CustomLayoutElement = {
      ...original,
      id: newId,
      x: Math.min(1080 - original.width, original.x + 80),
      y: Math.min(1920 - original.height, original.y + 80),
      zIndex: layoutInfo.customElements.length + 1
    };

    updateSlideProp('layout', {
      ...layoutInfo,
      customElements: [...layoutInfo.customElements, duplicated]
    });
    setSelectedElementId(newId);
    addToast('Element duplicated', 'success');
  };

  // Reorder Custom Elements Layers
  const handleLayerOrder = (elId: string, dir: 'forward' | 'backward') => {
    if (!selectedSlide) return;
    const layoutInfo = getSlideLayout(selectedSlide);
    const updated = layoutInfo.customElements.map(el => {
      if (el.id === elId) {
        const delta = dir === 'forward' ? 1 : -1;
        return { ...el, zIndex: Math.max(1, (el.zIndex || 1) + delta) };
      }
      return el;
    });

    updateSlideProp('layout', {
      ...layoutInfo,
      customElements: updated
    });
  };

  // Lock Element
  const toggleLockElement = (elId: string) => {
    if (!selectedSlide) return;
    const layoutInfo = getSlideLayout(selectedSlide);
    const updated = layoutInfo.customElements.map(el => {
      if (el.id === elId) {
        return { ...el, locked: !el.locked };
      }
      return el;
    });

    updateSlideProp('layout', {
      ...layoutInfo,
      customElements: updated
    });
  };

  // Delete Custom Element
  const handleDeleteElement = (elId: string) => {
    if (!selectedSlide) return;
    if (!confirm('Are you sure you want to remove this element?')) return;
    const layoutInfo = getSlideLayout(selectedSlide);
    const updated = layoutInfo.customElements.filter(el => el.id !== elId);

    updateSlideProp('layout', {
      ...layoutInfo,
      customElements: updated
    });
    setSelectedElementId(null);
    addToast('Element deleted', 'info');
  };

  // Media selection completion
  const handleMediaChosen = async (mediaId: string) => {
    if (!mediaSelectionTarget || !selectedSlide) return;
    const layoutInfo = getSlideLayout(selectedSlide);

    if (mediaSelectionTarget.type === 'zone') {
      const updatedZones = layoutInfo.zones.map(z => z.id === mediaSelectionTarget.zoneId ? { ...z, mediaId, scale: 1, offsetX: 0, offsetY: 0, positionLocked: false } : z);
      updateSlideProp('layout', { ...layoutInfo, zones: updatedZones });
      addToast('Zone content updated successfully', 'success');
    } else {
      const media = getMediaItem(mediaId);
      let natural = { width: 720, height: 1280 };
      if (media) {
        const sourceSize = await readNaturalMediaSize(media);
        natural = fitNaturalSizeInsideCanvas(sourceSize.width, sourceSize.height);
      }
      const updatedElements = layoutInfo.customElements.map(el => {
        if (el.id !== mediaSelectionTarget.elementId) return el;
        const width = natural.width;
        const height = natural.height;
        return {
          ...el,
          mediaId,
          type: (media?.type === 'background' ? 'background' : media?.type === 'poster' ? 'poster' : media?.type === 'video' ? 'video' : 'image') as CustomLayoutElement['type'],
          width,
          height,
          naturalWidth: width,
          naturalHeight: height,
          aspectLocked: true,
          x: Math.max(0, Math.round((1080 - width) / 2)),
          y: Math.max(0, Math.round((1920 - height) / 2)),
          fit: 'contain' as const
        };
      });
      updateSlideProp('layout', { ...layoutInfo, customElements: updatedElements });
      addToast('Content added with its original proportions. Drag it to set the position.', 'success');
    }
    setMediaSelectionTarget(null);
  };

  const restoreElementOriginalSize = async (elementId: string) => {
    if (!selectedSlide) return;
    const layoutInfo = getSlideLayout(selectedSlide);
    const element = layoutInfo.customElements.find(item => item.id === elementId);
    const media = getMediaItem(element?.mediaId);
    if (!element || !media) {
      addToast('Select media for this element first.', 'error');
      return;
    }
    const sourceSize = await readNaturalMediaSize(media);
    const natural = fitNaturalSizeInsideCanvas(sourceSize.width, sourceSize.height);
    const updatedElements = layoutInfo.customElements.map(item => item.id === elementId ? {
      ...item,
      width: natural.width,
      height: natural.height,
      naturalWidth: natural.width,
      naturalHeight: natural.height,
      aspectLocked: true,
      x: Math.max(0, Math.min(1080 - natural.width, item.x)),
      y: Math.max(0, Math.min(1920 - natural.height, item.y)),
      fit: 'contain' as const
    } : item);
    updateSlideProp('layout', { ...layoutInfo, customElements: updatedElements });
    addToast('Original media proportions restored.', 'success');
  };

  const resizeCustomElement = (elementId: string, next: { width?: number; height?: number; scale?: number }) => {
    if (!selectedSlide) return;
    const layoutInfo = getSlideLayout(selectedSlide);
    const updatedElements = layoutInfo.customElements.map(item => {
      if (item.id !== elementId) return item;
      const minSize = 40;
      const locked = item.aspectLocked !== false;
      const ratio = Math.max(0.01, (item.naturalWidth || item.width || 1) / (item.naturalHeight || item.height || 1));
      let width = item.width;
      let height = item.height;

      if (typeof next.scale === 'number') {
        width = item.width * next.scale;
        height = item.height * next.scale;
      } else if (typeof next.width === 'number') {
        width = next.width;
        if (locked) height = width / ratio;
      } else if (typeof next.height === 'number') {
        height = next.height;
        if (locked) width = height * ratio;
      }

      width = Math.max(minSize, width);
      height = Math.max(minSize, height);
      const maxWidth = Math.max(minSize, 1080 - item.x);
      const maxHeight = Math.max(minSize, 1920 - item.y);
      if (locked) {
        const scaleDown = Math.min(1, maxWidth / width, maxHeight / height);
        width *= scaleDown;
        height *= scaleDown;
      } else {
        width = Math.min(maxWidth, width);
        height = Math.min(maxHeight, height);
      }
      return { ...item, width: Math.round(width), height: Math.round(height), fit: 'contain' as const };
    });
    updateSlideProp('layout', { ...layoutInfo, customElements: updatedElements });
  };

  const toggleAspectLockElement = (elementId: string) => {
    if (!selectedSlide) return;
    const layoutInfo = getSlideLayout(selectedSlide);
    const updatedElements = layoutInfo.customElements.map(item => item.id === elementId
      ? { ...item, aspectLocked: item.aspectLocked === false }
      : item
    );
    updateSlideProp('layout', { ...layoutInfo, customElements: updatedElements });
  };

  // Standard layouts configuration list
  const layoutsList = [
    { id: 'custom', label: 'Custom', draw: (c: string) => (
      <div className={`w-full h-full rounded-md border border-dashed border-primary/40 flex items-center justify-center ${c}`}>
        <span className="text-[10px] font-black text-primary">+ Custom</span>
      </div>
    )},
    { id: 'full', label: 'Full Screen', draw: (c: string) => <div className={`w-full h-full rounded-md ${c}`} /> },
    { id: 'split-50', label: '50/50 split', draw: (c: string) => (
      <div className="w-full h-full flex flex-col gap-1">
        <div className={`w-full h-[47%] rounded-sm ${c}`} />
        <div className={`w-full h-[47%] rounded-sm ${c}`} />
      </div>
    )},
    { id: 'split-70', label: '70/30 split', draw: (c: string) => (
      <div className="w-full h-full flex flex-col gap-1">
        <div className={`w-full h-[65%] rounded-sm ${c}`} />
        <div className={`w-full h-[30%] rounded-sm ${c}`} />
      </div>
    )},
    { id: 'split-30', label: '30/70 split', draw: (c: string) => (
      <div className="w-full h-full flex flex-col gap-1">
        <div className={`w-full h-[30%] rounded-sm ${c}`} />
        <div className={`w-full h-[65%] rounded-sm ${c}`} />
      </div>
    )},
    { id: 'three-section', label: '3 sections', draw: (c: string) => (
      <div className="w-full h-full flex flex-col gap-1">
        <div className={`w-full h-[30%] rounded-sm ${c}`} />
        <div className={`w-full h-[30%] rounded-sm ${c}`} />
        <div className={`w-full h-[30%] rounded-sm ${c}`} />
      </div>
    )},
    { id: 'large-top-two-bottom', label: 'Grid split', draw: (c: string) => (
      <div className="w-full h-full flex flex-col gap-1">
        <div className={`w-full h-[48%] rounded-sm ${c}`} />
        <div className="w-full h-[48%] flex gap-1">
          <div className={`w-1/2 h-full rounded-sm ${c}`} />
          <div className={`w-1/2 h-full rounded-sm ${c}`} />
        </div>
      </div>
    )},
    { id: 'two-vertical', label: '2 columns', draw: (c: string) => (
      <div className="w-full h-full flex gap-1">
        <div className={`w-1/2 h-full rounded-sm ${c}`} />
        <div className={`w-1/2 h-full rounded-sm ${c}`} />
      </div>
    )},

  ];

  const updateZonePlacement = (zoneId: string, patch: Partial<LayoutZone>) => {
    if (!selectedSlide) return;
    const layoutInfo = getSlideLayout(selectedSlide);
    const updatedZones = layoutInfo.zones.map(zone => zone.id === zoneId ? { ...zone, ...patch } : zone);
    updateSlideProp('layout', { ...layoutInfo, zones: updatedZones });
  };

  const resetZonePlacement = (zoneId: string) => {
    updateZonePlacement(zoneId, { scale: 1, offsetX: 0, offsetY: 0, positionLocked: false });
    addToast('Zone position and scale reset.', 'success');
  };

  const handleZonePointerDown = (e: React.PointerEvent<HTMLDivElement>, zoneId: string) => {
    if (!isSlideEditorOpen || !selectedSlide) return;
    const layoutInfo = getSlideLayout(selectedSlide);
    const zone = layoutInfo.zones.find(item => item.id === zoneId);
    if (!zone?.mediaId || zone.positionLocked) return;

    e.stopPropagation();
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const rect = e.currentTarget.getBoundingClientRect();
    setSelectedZoneId(zoneId);
    setZoneDragState({
      zoneId,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startOffsetX: zone.offsetX || 0,
      startOffsetY: zone.offsetY || 0,
      zoneWidth: Math.max(1, rect.width),
      zoneHeight: Math.max(1, rect.height)
    });
  };

  const handleZonePointerMove = (e: React.PointerEvent<HTMLDivElement>, zoneId: string) => {
    if (!zoneDragState || zoneDragState.zoneId !== zoneId || zoneDragState.pointerId !== e.pointerId) return;
    e.stopPropagation();
    e.preventDefault();
    const offsetX = Math.max(-100, Math.min(100, zoneDragState.startOffsetX + ((e.clientX - zoneDragState.startX) / zoneDragState.zoneWidth) * 100));
    const offsetY = Math.max(-100, Math.min(100, zoneDragState.startOffsetY + ((e.clientY - zoneDragState.startY) / zoneDragState.zoneHeight) * 100));
    updateZonePlacement(zoneId, { offsetX: Math.round(offsetX * 10) / 10, offsetY: Math.round(offsetY * 10) / 10 });
  };

  const handleZonePointerUp = (e: React.PointerEvent<HTMLDivElement>, zoneId: string) => {
    if (!zoneDragState || zoneDragState.zoneId !== zoneId) return;
    try { e.currentTarget.releasePointerCapture?.(e.pointerId); } catch {}
    setZoneDragState(null);
    setIsDirty(true);
  };

  // Render a selected zone inside standard layout preview
  const renderInteractiveZone = (zoneId: string, className: string) => {
    if (!selectedSlide) return null;
    const layoutInfo = getSlideLayout(selectedSlide);
    const zone = layoutInfo.zones.find(z => z.id === zoneId);
    const isSelected = selectedZoneId === zoneId;

    const handleZoneClick = (e: React.MouseEvent) => {
      e.stopPropagation();
      setSelectedZoneId(zoneId);
    };

    const media = zone?.mediaId ? getMediaItem(zone.mediaId) : null;
    const isMissing = zone?.mediaId && !media;

    return (
      <div 
        onClick={handleZoneClick}
        onPointerDown={(e) => handleZonePointerDown(e, zoneId)}
        onPointerMove={(e) => handleZonePointerMove(e, zoneId)}
        onPointerUp={(e) => handleZonePointerUp(e, zoneId)}
        onPointerCancel={(e) => handleZonePointerUp(e, zoneId)}
        className={`relative cursor-pointer transition-all border-2 overflow-hidden flex items-center justify-center touch-none ${className} ${
          isSelected 
            ? 'border-sky-400 ring-4 ring-sky-400/20 shadow-md scale-[1.01] z-10' 
            : 'border-white/10 hover:border-white/30'
        }`}
      >
        {isMissing ? (
          <div className="w-full h-full bg-rose-950/90 flex flex-col items-center justify-center p-2 text-center">
            <AlertTriangle className="w-5 h-5 text-rose-400 mb-1 animate-pulse" />
            <span className="text-[8px] text-rose-200 font-extrabold uppercase leading-tight">Missing Media</span>
            <span className="text-[7px] text-rose-300/80 mt-0.5 leading-none">Replacement required</span>
          </div>
        ) : media ? (
          <div className="w-full h-full relative group bg-black overflow-hidden">
            <div
              className="absolute inset-0 origin-center pointer-events-none"
              style={{
                transform: `translate3d(${zone?.offsetX || 0}%, ${zone?.offsetY || 0}%, 0) scale(${zone?.scale || 1})`
              }}
            >
              {media.type === 'video' ? (
                <video
                  src={media.url}
                  className={`w-full h-full ${zone?.fit === 'contain' ? 'object-contain bg-black' : 'object-cover'}`}
                  muted
                  playsInline
                  preload="metadata"
                />
              ) : (
                <img 
                  src={media.url} 
                  className={`w-full h-full ${zone?.fit === 'contain' ? 'object-contain bg-black' : 'object-cover'}`} 
                  alt={media.name} 
                />
              )}
            </div>
            {media.type === 'video' && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/10 pointer-events-none">
                <Play className="w-5 h-5 text-white fill-white opacity-80" />
              </div>
            )}
            <div className="absolute top-1 left-1 bg-black/60 px-1 rounded text-[7px] text-white font-bold truncate max-w-[80px] pointer-events-none">
              {media.name}
            </div>
            {isSlideEditorOpen && isSelected && !zone?.positionLocked && (
              <div className="absolute bottom-1 left-1 bg-primary/90 text-white px-1.5 py-0.5 rounded text-[6px] font-black uppercase pointer-events-none">
                Drag to position
              </div>
            )}
          </div>
        ) : (
          <div className="w-full h-full bg-slate-900/60 flex flex-col items-center justify-center p-2 text-center hover:bg-slate-900/85">
            <Plus className="w-4 h-4 text-slate-400 mb-1" />
            <span className="text-[8px] text-slate-300 font-black uppercase tracking-wider">Select Content</span>
          </div>
        )}
      </div>
    );
  };

  // Render TV Mockups
  const renderTVLayoutPreview = () => {
    if (!selectedSlide) return null;
    const layoutInfo = getSlideLayout(selectedSlide);

    switch (layoutInfo.type) {
      case 'split-50':
        return (
          <div className="w-full h-full flex flex-col gap-1.5 p-1">
            {renderInteractiveZone('zone-1', 'flex-1')}
            {renderInteractiveZone('zone-2', 'flex-1')}
          </div>
        );
      case 'split-70':
        return (
          <div className="w-full h-full flex flex-col gap-1.5 p-1">
            {renderInteractiveZone('zone-1', 'h-[70%]')}
            {renderInteractiveZone('zone-2', 'h-[30%]')}
          </div>
        );
      case 'split-30':
        return (
          <div className="w-full h-full flex flex-col gap-1.5 p-1">
            {renderInteractiveZone('zone-1', 'h-[30%]')}
            {renderInteractiveZone('zone-2', 'h-[70%]')}
          </div>
        );
      case 'three-section':
        return (
          <div className="w-full h-full flex flex-col gap-1.5 p-1">
            {renderInteractiveZone('zone-1', 'flex-1')}
            {renderInteractiveZone('zone-2', 'flex-1')}
            {renderInteractiveZone('zone-3', 'flex-1')}
          </div>
        );
      case 'large-top-two-bottom':
        return (
          <div className="w-full h-full flex flex-col gap-1.5 p-1">
            {renderInteractiveZone('zone-1', 'h-[55%]')}
            <div className="h-[45%] flex gap-1.5">
              {renderInteractiveZone('zone-2', 'flex-1')}
              {renderInteractiveZone('zone-3', 'flex-1')}
            </div>
          </div>
        );
      case 'two-vertical':
        return (
          <div className="w-full h-full flex gap-1.5 p-1">
            {renderInteractiveZone('zone-1', 'flex-1')}
            {renderInteractiveZone('zone-2', 'flex-1')}
          </div>
        );
      case 'custom':
        return (
          <div 
            ref={containerRef}
            className="w-full h-full bg-[#0a0f1d] relative overflow-hidden select-none touch-none rounded-2xl"
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
          >
            {layoutInfo.customElements.map((el) => {
              const isElSelected = selectedElementId === el.id;
              const media = getMediaItem(el.mediaId);
              const isMissing = el.mediaId && !media;

              return (
                <div
                  key={el.id}
                  style={{
                    position: 'absolute',
                    left: `${(el.x / 1080) * 100}%`,
                    top: `${(el.y / 1920) * 100}%`,
                    width: `${(el.width / 1080) * 100}%`,
                    height: `${(el.height / 1920) * 100}%`,
                    zIndex: el.zIndex || 1,
                  }}
                  onPointerDown={(e) => handlePointerDown(e, el.id)}
                  className={`absolute flex items-center justify-center overflow-hidden border-2 transition-shadow cursor-pointer ${
                    isElSelected 
                      ? 'border-primary ring-4 ring-primary/20 shadow-lg z-30 scale-[1.01]' 
                      : 'border-white/20 hover:border-white/50 shadow-sm'
                  }`}
                >
                  {isMissing ? (
                    <div className="w-full h-full bg-rose-950/90 flex flex-col items-center justify-center p-1 text-center">
                      <AlertTriangle className="w-4.5 h-4.5 text-rose-400 mb-0.5" />
                      <span className="text-[7px] text-rose-200 font-bold uppercase">Missing</span>
                    </div>
                  ) : media ? (
                    <div className="w-full h-full relative pointer-events-none bg-black">
                      {media.type === 'video' ? (
                        <>
                          <video src={media.url} className="w-full h-full object-contain bg-black" muted playsInline preload="metadata" />
                          <div className="absolute inset-0 flex items-center justify-center">
                            <Play className="w-4 h-4 text-white fill-white opacity-85" />
                          </div>
                        </>
                      ) : (
                        <img src={media.url} className="w-full h-full object-contain bg-black" alt={media.name} />
                      )}
                    </div>
                  ) : (
                    <div className="w-full h-full bg-slate-800/80 flex flex-col items-center justify-center p-1 text-center pointer-events-none">
                      <Plus className="w-4 h-4 text-slate-400" />
                      <span className="text-[6px] text-slate-300 font-bold uppercase">Empty</span>
                    </div>
                  )}

                  {el.locked && (
                    <div className="absolute top-1 right-1 bg-black/60 p-0.5 rounded text-white z-10 pointer-events-none">
                      <Lock className="w-2.5 h-2.5" />
                    </div>
                  )}

                </div>
              );
            })}
          </div>
        );
      case 'full':
      default:
        return (
          <div className="w-full h-full p-1">
            {renderInteractiveZone('zone-1', 'w-full h-full')}
          </div>
        );
    }
  };

  // Active playlist slides
  const activeSlides = slides.filter(s => s.active !== false);

  // Auto transition in Playlist Preview
  useEffect(() => {
    if (!isPreviewPlaylistOpen || activeSlides.length === 0 || isPreviewPaused) return;

    const currentSlide = activeSlides[previewIndex];
    if (!currentSlide) return;

    // Check if video is loaded in any layout zone/custom element and should play in full
    const layout = getSlideLayout(currentSlide);
    const hasFullVideo = currentSlide.playFullVideo && (
      layout.zones.some(z => getMediaItem(z.mediaId)?.type === 'video') ||
      layout.customElements.some(el => getMediaItem(el.mediaId)?.type === 'video')
    );

    if (hasFullVideo) {
      // Playback end of <video> tag handles trigger instead
      return;
    }

    const duration = (currentSlide.duration || 10) * 1000;
    const timer = setTimeout(() => {
      setPreviewIndex(prev => (prev >= activeSlides.length - 1 ? 0 : prev + 1));
    }, duration);

    return () => clearTimeout(timer);
  }, [isPreviewPlaylistOpen, previewIndex, isPreviewPaused, slides, mediaFiles]);

  // Video playback control during Playlist Preview pause/play
  useEffect(() => {
    const previewContainer = document.getElementById('playlist-preview-screen');
    if (!previewContainer) return;
    const videos = previewContainer.querySelectorAll('video');
    videos.forEach((vid) => {
      if (isPreviewPaused) {
        vid.pause();
      } else {
        vid.play().catch(() => {});
      }
    });
  }, [isPreviewPaused, previewIndex, isPreviewPlaylistOpen]);

  const formatTime = (timeStr: string) => {
    if (!timeStr) return '';
    try {
      const [hourStr, minStr] = timeStr.split(':');
      if (!hourStr || !minStr) return timeStr;
      let hour = parseInt(hourStr, 10);
      const min = parseInt(minStr, 10);
      const ampm = hour >= 12 ? 'PM' : 'AM';
      hour = hour % 12;
      hour = hour ? hour : 12; // the hour '0' should be '12'
      const minFormatted = min < 10 ? '0' + min : min;
      return `${hour}:${minFormatted} ${ampm}`;
    } catch (e) {
      return timeStr;
    }
  };

  const renderSpecialAnnouncementOverlay = (isMini: boolean) => {
    if (!isMsgActive || !msgTitle.trim()) return null;

    const isEmergency = /emergency|alert|urgent|danger|warning|critical|severe/i.test(msgTitle || msgPreset || msgCaption || '');

    return (
      <motion.div
        initial={{ opacity: 0, y: -20, x: '-50%' }}
        animate={{ opacity: 1, y: 0, x: '-50%' }}
        exit={{ opacity: 0, y: -20, x: '-50%' }}
        transition={{ type: 'spring', damping: 22, stiffness: 120 }}
        className={`absolute left-1/2 z-40 w-[88%] shadow-xl select-none bg-white border border-[#DCEAF3] overflow-hidden ${
          isMini ? 'top-3 rounded-2xl' : 'top-6 rounded-3xl'
        }`}
        id={isMini ? "special-announcement-mini" : "special-announcement-full"}
      >
        {/* Blue top strip */}
        <div 
          className={`bg-[#078AF0] flex items-center justify-between shadow-xs ${
            isMini ? 'h-5 px-3' : 'h-8 px-5'
          }`}
        >
          <div className="flex items-center gap-1.5">
            <Megaphone className={`text-white shrink-0 ${isMini ? 'w-2.5 h-2.5' : 'w-3.5 h-3.5'}`} />
            <span className={`text-white font-sans font-black uppercase tracking-widest ${isMini ? 'text-[7px]' : 'text-[10px]'}`}>
              Important Announcement
            </span>
          </div>
          <div className="flex gap-0.5 items-center">
            {isEmergency && (
              <span className={`bg-rose-500/20 border border-rose-500/30 text-white rounded px-1.5 py-0.5 font-bold uppercase shrink-0 mr-1 animate-pulse flex items-center gap-0.5 ${isMini ? 'text-[5px] scale-90' : 'text-[8px]'}`}>
                <AlertTriangle className={isMini ? 'w-1 h-1' : 'w-2 h-2'} />
                <span>ALERT</span>
              </span>
            )}
            <span className={`rounded-full bg-white/40 ${isMini ? 'w-0.5 h-0.5' : 'w-1 h-1'}`} />
            <span className={`rounded-full bg-white/40 ${isMini ? 'w-0.5 h-0.5' : 'w-1 h-1'}`} />
            <span className={`rounded-full bg-white/40 ${isMini ? 'w-0.5 h-0.5' : 'w-1 h-1'}`} />
          </div>
        </div>

        {/* White message body below it */}
        <div 
          className={`bg-white flex flex-col justify-between ${
            isMini ? 'p-3 gap-2' : 'p-5 gap-4'
          }`}
        >
          {/* Title and caption */}
          <div className="text-left space-y-1">
            <h4 className={`font-sans font-black tracking-tight leading-snug uppercase truncate text-[#14213D] flex items-center gap-1.5 ${isMini ? 'text-[10px]' : 'text-[15px]'}`}>
              {isEmergency && (
                <AlertTriangle className={`text-rose-600 shrink-0 ${isMini ? 'w-3 h-3' : 'w-4.5 h-4.5'}`} />
              )}
              <span>{msgTitle}</span>
            </h4>
            <p 
              className={`font-sans leading-relaxed text-[#4B5563] line-clamp-3 ${
                isMini ? 'text-[7.5px]' : 'text-[11.5px]'
              }`}
            >
              {msgCaption}
            </p>
          </div>

          {/* Important time badge on the left */}
          <div className="flex justify-start">
            <div 
              className={`flex items-center bg-[#EBF5FC] border border-[#DCEAF3] shadow-xs font-sans font-black tracking-wide w-auto ${
                isMini ? 'gap-1 px-2.5 py-1 rounded-full text-[7px] text-white bg-[#078AF0] border-[#078AF0]' : 'gap-1.5 px-4 py-1.5 rounded-full text-[11px] text-white bg-[#078AF0] border-[#078AF0]' 
              }`}
            >
              <Clock className={isMini ? 'w-2 h-2 shrink-0 text-white' : 'w-3.5 h-3.5 shrink-0 text-white'} />
              <span>{msgTime ? formatTime(msgTime) : '11:15 AM'}</span>
            </div>
          </div>
        </div>
      </motion.div>
    );
  };

  const getTransitionVariants = (effect: string) => {
    switch (effect) {
      case 'Slide Left':
        return {
          initial: { opacity: 0, x: 200 },
          animate: { opacity: 1, x: 0 },
          exit: { opacity: 0, x: -200 },
          transition: { duration: 0.5 }
        };
      case 'None':
        return {
          initial: { opacity: 1 },
          animate: { opacity: 1 },
          exit: { opacity: 1 },
          transition: { duration: 0 }
        };
      case 'Fade':
      default:
        return {
          initial: { opacity: 0 },
          animate: { opacity: 1 },
          exit: { opacity: 0 },
          transition: { duration: 0.5 }
        };
    }
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      
      {/* Dynamic Unsaved Changes Banner */}
      {isDirty && (
        <div className="bg-amber-500/10 border border-amber-500/20 rounded-2xl p-3 px-5 flex items-center justify-between text-amber-700 font-sans font-extrabold text-xs shadow-sm">
          <div className="flex items-center gap-2">
            <RefreshCw className="w-4 h-4 animate-spin text-amber-600" />
            <span>Unsaved Changes: You have modified slide playlists. Publish changes to send updates live on TV.</span>
          </div>
          <button 
            onClick={handleSaveAll}
            className="bg-amber-600 text-white font-black px-3.5 py-1.5 rounded-full hover:bg-amber-700 transition-colors"
          >
            Save & Publish
          </button>
        </div>
      )}

      {/* 1. Special Message Header */}
      <section className="frosted-glass rounded-3xl p-6 shadow-md transition-all border border-white/50">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-[#ac6300]/10 flex items-center justify-center rounded-xl">
              <Megaphone className="w-5 h-5 text-amber-600" />
            </div>
            <h2 className="font-sans text-xl font-black text-on-surface">Special Announcement</h2>
          </div>
          <span className={`text-xs px-3 py-1 rounded-full font-sans font-black uppercase tracking-wider ${isMsgActive ? 'bg-sky-500/15 text-sky-700 animate-pulse' : 'bg-slate-300/20 text-slate-500'}`}>
            {isMsgActive ? 'Active Live' : 'Inactive / Hidden'}
          </span>
        </div>

        <div className="space-y-4">
          {/* Active Toggle Switch */}
          <div className="flex items-center justify-between bg-white border border-slate-200/60 p-4 rounded-2xl shadow-xs">
            <div className="flex flex-col text-left">
              <span className="font-sans font-black text-sm text-[#0d1b36] flex items-center gap-2">
                <span className={`w-2 h-2 rounded-full ${isMsgActive ? 'bg-sky-500 animate-pulse' : 'bg-slate-300'}`} />
                <span>Show Announcement on TV Screen</span>
              </span>
              <span className="text-xs text-slate-400 font-sans mt-0.5">Toggle to show or hide the top banner overlay</span>
            </div>
            <label className="relative inline-flex items-center cursor-pointer select-none">
              <input 
                type="checkbox" 
                checked={isMsgActive} 
                onChange={(e) => {
                  setIsMsgActive(e.target.checked);
                  addToast(e.target.checked ? 'Special Announcement enabled!' : 'Special Announcement disabled!', 'info');
                }}
                className="sr-only peer" 
              />
              <div className="w-11 h-6 bg-slate-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#078AF0]"></div>
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-extrabold text-on-surface-variant/80 uppercase tracking-wider mb-1.5 ml-3">Message Preset</label>
              <div className="relative">
                <select 
                  value={msgPreset}
                  onChange={(e) => handlePresetSelectChange(e.target.value)}
                  className="w-full bg-white border border-slate-200 rounded-full px-5 py-3.5 text-sm font-semibold text-on-surface focus:ring-2 focus:ring-primary focus:border-primary appearance-none outline-none shadow-sm"
                >
                  <option value="Custom Message">Custom Message</option>
                  {presets.map(p => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
                <ChevronDown className="absolute right-5 top-1/2 -translate-y-1/2 text-slate-400 w-5 h-5 pointer-events-none" />
              </div>
            </div>

            <div>
              <label className="block text-xs font-extrabold text-on-surface-variant/80 uppercase tracking-wider mb-1.5 ml-3">Title</label>
              <input 
                type="text"
                value={msgTitle}
                onChange={(e) => setMsgTitle(e.target.value)}
                placeholder="Enter title"
                className="w-full bg-white border border-slate-200 rounded-full px-5 py-3.5 text-sm font-semibold text-on-surface focus:ring-2 focus:ring-primary focus:border-primary outline-none shadow-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-extrabold text-on-surface-variant/80 uppercase tracking-wider mb-1.5 ml-3">Caption</label>
            <textarea 
              rows={3}
              value={msgCaption}
              onChange={(e) => setMsgCaption(e.target.value)}
              placeholder="Enter message details..."
              className="w-full bg-white border border-slate-200 rounded-2xl px-5 py-4 text-sm font-semibold text-on-surface focus:ring-2 focus:ring-primary focus:border-primary outline-none resize-none shadow-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-extrabold text-on-surface-variant/80 uppercase tracking-wider mb-1.5 ml-3">Display Time</label>
            <div className="relative">
              <input 
                type="time"
                value={msgTime}
                onChange={(e) => setMsgTime(e.target.value)}
                className="w-full bg-white border border-slate-200 rounded-full px-5 py-3.5 text-sm font-semibold text-on-surface focus:ring-2 focus:ring-primary focus:border-primary outline-none shadow-sm"
              />
              <Clock className="absolute right-5 top-1/2 -translate-y-1/2 text-slate-400 w-5 h-5 pointer-events-none" />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-3">
            <button 
              onClick={async () => {
                if (!msgTitle.trim()) { addToast('Please enter a message title', 'error'); return; }
                try {
                  const next = { presetId: msgPreset, title: msgTitle, caption: msgCaption, time: msgTime, active: true };
                  await onSaveSpecialMessage(next);
                  setIsMsgActive(true);
                  addToast(`Special message "${msgTitle}" successfully published live!`, 'success');
                } catch (error: any) { addToast(error?.message || 'Unable to publish special message', 'error'); }
              }}
              className="flex-1 gradient-btn py-4 rounded-full text-white font-extrabold uppercase tracking-widest text-xs shadow-md cursor-pointer hover:opacity-95 transition-opacity"
            >
              PUBLISH SPECIAL MESSAGE
            </button>
            {isMsgActive && (
              <button 
                onClick={() => {
                  setIsMsgActive(false);
                  onSaveSpecialMessage({ presetId: msgPreset, title: msgTitle, caption: msgCaption, time: msgTime, active: false }).catch((error: any) => addToast(error?.message || 'Unable to hide message', 'error'));
                  addToast('Special message hidden from TV screen', 'info');
                }}
                className="px-6 py-4 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 font-extrabold uppercase tracking-widest text-xs transition-colors cursor-pointer border border-slate-200"
              >
                REMOVE / HIDE FROM TV
              </button>
            )}
          </div>
        </div>
      </section>

      {/* 2. Main Screen Setup */}
      <section className="frosted-glass rounded-3xl p-6 shadow-md border border-white/50">
        <div className="flex flex-col md:flex-row md:items-center justify-between mb-6 gap-3">
          <div>
            <h2 className="font-sans text-xl font-black text-on-surface">Main Screen Setup</h2>
            <p className="text-xs text-on-surface-variant/80 font-medium font-sans">Design slide elements, select layouts, and customize zone contents.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              onClick={() => {
                if (!selectedSlide) {
                  addToast('Select a slide to edit.', 'error');
                  return;
                }
                setIsSlideEditorOpen(true);
              }}
              className="brand-gradient text-white font-sans font-extrabold text-xs px-5 py-2.5 rounded-full flex items-center gap-1.5 shadow-sm cursor-pointer"
            >
              <Edit2 className="w-4 h-4" /> EDIT SELECTED SLIDE
            </button>
            <button
              onClick={() => {
                if (activeSlides.length === 0) {
                  addToast('Please enable at least one active slide first', 'error');
                  return;
                }
                setPreviewIndex(0);
                setIsPreviewPlaylistOpen(true);
              }}
              className="border-2 border-[#078AF0] hover:bg-[#078AF0]/5 text-[#078AF0] font-sans font-extrabold text-xs px-5 py-2.5 rounded-full flex items-center gap-1.5 transition-colors cursor-pointer bg-white"
            >
              <Play className="w-4 h-4 fill-current" /> PREVIEW PLAYLIST
            </button>
          </div>
        </div>

        {/* Live TV Preview Container */}
        <div className="flex justify-center mb-8">
          <div className="w-[240px] h-[410px] bg-[#0c1221] rounded-[32px] border-[6px] border-white/90 relative overflow-hidden shadow-2xl flex flex-col justify-between p-4 pb-3">
            
            {/* Real Visual Content Zones based on active slide & layout */}
            <div className="absolute inset-0 z-0 opacity-95">
              {renderTVLayoutPreview()}
            </div>

            {/* Special Announcement Overlay (Mini) */}
            <AnimatePresence>
              {renderSpecialAnnouncementOverlay(true)}
            </AnimatePresence>

            {/* Simulated Display UI Elements removed */}

            {/* Center title indicator for layout references */}
            <div className="flex flex-col items-center justify-center text-center flex-grow z-10 pointer-events-none">
              <AnimatePresence mode="wait">
                {!isPreviewingTransition && (
                  <motion.div
                    key={selectedSlideId}
                    initial={{ opacity: 0, scale: 0.95 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.3 }}
                    className="flex flex-col items-center justify-center bg-black/60 backdrop-blur-md p-2 rounded-xl"
                  >
                    <span className="font-sans font-black text-white text-xs tracking-tight uppercase">
                      {selectedSlide ? selectedSlide.name : 'No Slide'}
                    </span>
                    <span className="text-[8px] text-sky-400 font-black mt-0.5 tracking-wider uppercase">
                      {selectedSlide ? getSlideLayout(selectedSlide).type : 'full'} layout
                    </span>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Bottom Status ticker */}
            <div className="z-10 bg-black/60 backdrop-blur-sm rounded-lg p-1.5 flex justify-between items-center text-[8px] text-white/80 font-bold leading-none">
              <span className="truncate max-w-[120px]">Live Presets: {msgTitle || 'None'}</span>
              <span className="text-amber-400 font-extrabold shrink-0">{msgTime}</span>
            </div>
          </div>
        </div>

        {/* Active Slides Manager */}
        <div className="space-y-4 mb-6">
          <div className="flex items-center justify-between">
            <h3 className="font-sans font-extrabold text-xs text-on-surface-variant/80 uppercase tracking-wider">
              Active Playlist Slides
            </h3>
            <span className="text-xs font-bold text-slate-400">
              Drag slides or use arrows to set TV playback order.
            </span>
          </div>
          
          <div className="space-y-2.5">
            {slides.map((s, index) => {
              const isActive = s.active !== false;
              const isSelected = selectedSlideId === s.id;
              const activeOrderNum = activeSlides.indexOf(s) + 1;

              return (
                <div 
                  key={s.id} 
                  onClick={() => setSelectedSlideId(s.id)}
                  className={`flex items-center justify-between p-3.5 rounded-2xl border transition-all cursor-pointer ${
                    isSelected 
                      ? 'bg-white border-primary shadow-md ring-2 ring-primary/10' 
                      : 'bg-white/40 border-white/50 hover:bg-white/60'
                  }`}
                >
                  <div className="flex items-center gap-2.5 flex-1 min-w-0">
                    {/* Order Number Badge */}
                    <div className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-black shrink-0 ${
                      isActive ? 'bg-primary/10 text-primary' : 'bg-slate-100 text-slate-400'
                    }`}>
                      {isActive ? activeOrderNum : '-'}
                    </div>

                    {/* Active toggle eye button */}
                    <button
                      onClick={(e) => { e.stopPropagation(); toggleSlideActive(s.id); }}
                      className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                        isActive ? 'text-primary hover:bg-primary/5' : 'text-slate-400 hover:bg-slate-100'
                      }`}
                      title={isActive ? "Disable from TV" : "Enable on TV"}
                    >
                      {isActive ? <Eye className="w-4.5 h-4.5" /> : <EyeOff className="w-4.5 h-4.5" />}
                    </button>

                    <span className={`font-sans font-bold text-sm truncate ${isSelected ? 'text-primary' : 'text-[#0d1b36]'}`}>
                      {s.name}
                    </span>
                    <span className="text-[9px] text-slate-400 font-extrabold uppercase bg-slate-100 px-2 py-0.5 rounded-md shrink-0">
                      {getSlideLayout(s).type}
                    </span>
                  </div>

                  <div className="flex items-center gap-1 shrink-0 ml-2">
                    {/* Fallback ordering arrows */}
                    <button
                      onClick={(e) => { e.stopPropagation(); moveSlide(index, 'up'); }}
                      disabled={index === 0}
                      className="p-1 hover:bg-slate-100 rounded text-slate-400 hover:text-primary disabled:opacity-20 disabled:pointer-events-none"
                    >
                      <ChevronUp className="w-4.5 h-4.5" />
                    </button>
                    <button
                      onClick={(e) => { e.stopPropagation(); moveSlide(index, 'down'); }}
                      disabled={index === slides.length - 1}
                      className="p-1 hover:bg-slate-100 rounded text-slate-400 hover:text-primary disabled:opacity-20 disabled:pointer-events-none"
                    >
                      <ChevronDown className="w-4.5 h-4.5" />
                    </button>

                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedSlideId(s.id);
                        setIsSlideEditorOpen(true);
                      }}
                      className="p-1.5 hover:bg-primary/5 rounded-lg text-slate-500 hover:text-primary transition-colors cursor-pointer"
                      title="Edit Slide"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                    <button 
                      onClick={(e) => { e.stopPropagation(); handleDuplicateSlide(s); }}
                      className="p-1.5 hover:bg-slate-100 rounded-lg text-slate-500 hover:text-primary transition-colors cursor-pointer"
                      title="Duplicate Slide"
                    >
                      <RefreshCw className="w-4 h-4" />
                    </button>
                    <button 
                      onClick={(e) => { e.stopPropagation(); handleDeleteSlide(s.id); }}
                      className="p-1.5 hover:bg-red-50 rounded-lg text-slate-500 hover:text-red-500 transition-colors cursor-pointer"
                      title="Delete Slide"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <button 
            onClick={handleAddSlide}
            className="w-full border-2 border-dashed border-[#078AF0] text-[#078AF0] font-sans font-bold text-xs py-4 rounded-full flex items-center justify-center gap-2 hover:bg-[#078AF0]/5 transition-colors cursor-pointer bg-white"
          >
            <Plus className="w-4.5 h-4.5" /> ADD NEW SLIDE
          </button>
        </div>

        {isSlideEditorOpen && selectedSlide && (
          <div className="fixed inset-0 z-[80] bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-3 md:p-6">
            <motion.div
              initial={{ opacity: 0, scale: 0.97, y: 14 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              className="bg-[#f6fbff] rounded-3xl shadow-2xl border border-white/80 w-full max-w-5xl max-h-[92vh] overflow-hidden flex flex-col"
            >
              <div className="px-5 py-4 border-b border-slate-200 bg-white flex items-center justify-between gap-4">
                <div>
                  <h3 className="font-sans font-black text-[#0d1b36]">Edit Slide: {selectedSlide.name}</h3>
                  <p className="text-xs font-semibold text-slate-400 mt-0.5">Layout, media position, dimensions, duration and animation.</p>
                </div>
                <button
                  onClick={() => setIsSlideEditorOpen(false)}
                  className="w-10 h-10 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center cursor-pointer shrink-0"
                  aria-label="Close slide editor"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="p-4 md:p-6 overflow-y-auto">
                <div className="grid grid-cols-1 lg:grid-cols-[310px_minmax(0,1fr)] gap-6 items-start">
                  <aside className="lg:sticky lg:top-0 bg-white rounded-3xl border border-slate-200 shadow-sm p-4">
                    <div className="flex items-center justify-between gap-3 mb-3">
                      <div>
                        <h4 className="font-sans font-black text-sm text-[#0d1b36]">Live Slide Preview</h4>
                        <p className="text-[10px] font-semibold text-slate-400 mt-0.5">1080 × 1920 portrait canvas</p>
                      </div>
                      <span className="text-[9px] font-black uppercase text-sky-700 bg-sky-50 border border-sky-200 rounded-full px-2 py-1">Interactive</span>
                    </div>
                    <div className="mx-auto w-full max-w-[270px] aspect-[9/16] bg-[#050914] rounded-[26px] border-[5px] border-slate-900 overflow-hidden shadow-xl relative">
                      <div className="absolute inset-0">{renderTVLayoutPreview()}</div>
                    </div>
                    <p className="text-[10px] leading-relaxed font-semibold text-slate-500 mt-3 text-center">
                      Select a zone or element in the preview. Drag it to correct the position, then use the controls to change scale.
                    </p>
                  </aside>
                  <div className="min-w-0">
        {/* Zone edit controls panel for split layouts */}
        {selectedSlide && getSlideLayout(selectedSlide).type !== 'custom' && (
          <div className="bg-slate-50 border border-slate-200/60 rounded-2xl p-4 mb-6">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-black uppercase text-[#0d1b36] flex items-center gap-1.5">
                <Layout className="w-4 h-4 text-primary" /> Active Zone Editor: {selectedZoneId.toUpperCase()}
              </span>
              {(() => {
                const layout = getSlideLayout(selectedSlide);
                const zone = layout.zones.find(z => z.id === selectedZoneId);
                const media = zone?.mediaId ? getMediaItem(zone.mediaId) : null;
                return media ? (
                  <span className="text-[10px] font-bold text-slate-400 truncate max-w-[200px]">
                    Media: {media.name}
                  </span>
                ) : null;
              })()}
            </div>

            <div className="flex flex-wrap gap-3 items-center">
              <button
                onClick={() => setMediaSelectionTarget({ type: 'zone', zoneId: selectedZoneId })}
                className="brand-gradient text-white font-sans font-extrabold text-xs px-4 py-2.5 rounded-full shadow-sm hover:opacity-95 cursor-pointer"
              >
                Choose Media Content
              </button>

              {(() => {
                const layout = getSlideLayout(selectedSlide);
                const zone = layout.zones.find(z => z.id === selectedZoneId);
                if (zone?.mediaId) {
                  return (
                    <>
                      <div className="flex items-center gap-1.5 border border-slate-200 bg-white px-3 py-1.5 rounded-full">
                        <span className="text-[10px] font-extrabold text-slate-400 uppercase">Fit mode</span>
                        <select
                          value={zone.fit || 'cover'}
                          onChange={(e) => {
                            const updatedZones = layout.zones.map(z => {
                              if (z.id === selectedZoneId) {
                                return { ...z, fit: e.target.value as any };
                              }
                              return z;
                            });
                            updateSlideProp('layout', { ...layout, zones: updatedZones });
                          }}
                          className="bg-transparent text-xs font-extrabold text-[#0d1b36] outline-none"
                        >
                          <option value="cover">Cover</option>
                          <option value="contain">Contain</option>
                        </select>
                      </div>

                      <button
                        onClick={() => {
                          const updatedZones = layout.zones.map(z => {
                            if (z.id === selectedZoneId) {
                              return { ...z, mediaId: undefined };
                            }
                            return z;
                          });
                          updateSlideProp('layout', { ...layout, zones: updatedZones });
                          addToast('Media removed from zone', 'info');
                        }}
                        className="text-xs font-bold text-red-500 hover:bg-red-50 px-3.5 py-2 rounded-full border border-red-200 transition-colors cursor-pointer"
                      >
                        Remove Content
                      </button>
                    </>
                  );
                }
                return null;
              })()}
            </div>

            {(() => {
              const layout = getSlideLayout(selectedSlide);
              const zone = layout.zones.find(z => z.id === selectedZoneId);
              if (!zone?.mediaId) return null;
              return (
                <div className="mt-4 border border-primary/15 bg-white rounded-2xl p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="text-[11px] font-black uppercase text-[#0d1b36] block">Position & Scaling</span>
                      <span className="text-[10px] font-semibold text-slate-400">Drag inside the preview or enter exact values. Scaling always preserves the media ratio.</span>
                    </div>
                    <button
                      onClick={() => updateZonePlacement(selectedZoneId, { positionLocked: !zone.positionLocked })}
                      className={`flex items-center gap-1.5 px-3 py-2 rounded-full border text-[10px] font-black uppercase ${zone.positionLocked ? 'bg-amber-50 border-amber-200 text-amber-700' : 'bg-sky-50 border-sky-200 text-sky-700'}`}
                    >
                      {zone.positionLocked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                      {zone.positionLocked ? 'Position Locked' : 'Drag Enabled'}
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <label className="text-[10px] font-black uppercase text-slate-500">
                      Scale
                      <input
                        type="number"
                        min={0.25}
                        max={4}
                        step={0.05}
                        value={Number(zone.scale || 1).toFixed(2)}
                        onChange={(event) => updateZonePlacement(selectedZoneId, { scale: Math.max(0.25, Math.min(4, Number(event.target.value) || 1)) })}
                        className="mt-1 w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-[#0d1b36] outline-none"
                      />
                    </label>
                    <label className="text-[10px] font-black uppercase text-slate-500">
                      Horizontal X (%)
                      <input
                        type="number"
                        min={-100}
                        max={100}
                        step={1}
                        value={Math.round(zone.offsetX || 0)}
                        onChange={(event) => updateZonePlacement(selectedZoneId, { offsetX: Math.max(-100, Math.min(100, Number(event.target.value) || 0)) })}
                        className="mt-1 w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-[#0d1b36] outline-none"
                      />
                    </label>
                    <label className="text-[10px] font-black uppercase text-slate-500">
                      Vertical Y (%)
                      <input
                        type="number"
                        min={-100}
                        max={100}
                        step={1}
                        value={Math.round(zone.offsetY || 0)}
                        onChange={(event) => updateZonePlacement(selectedZoneId, { offsetY: Math.max(-100, Math.min(100, Number(event.target.value) || 0)) })}
                        className="mt-1 w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-[#0d1b36] outline-none"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <button
                      onClick={() => updateZonePlacement(selectedZoneId, { scale: Math.max(0.25, (zone.scale || 1) - 0.1) })}
                      className="bg-slate-50 border border-slate-200 rounded-xl px-2 py-2 text-[10px] font-black text-slate-600 hover:bg-slate-100"
                    >
                      − SMALLER
                    </button>
                    <button
                      onClick={() => updateZonePlacement(selectedZoneId, { scale: Math.min(4, (zone.scale || 1) + 0.1) })}
                      className="bg-primary/5 border border-primary/20 rounded-xl px-2 py-2 text-[10px] font-black text-primary hover:bg-primary/10"
                    >
                      + LARGER
                    </button>
                    <button
                      onClick={() => resetZonePlacement(selectedZoneId)}
                      className="bg-white border border-sky-200 rounded-xl px-2 py-2 text-[10px] font-black text-sky-700 hover:bg-sky-50"
                    >
                      RESET
                    </button>
                  </div>
                </div>
              );
            })()}
          </div>
        )}

        {/* Custom Layout Toolkit panel */}
        {selectedSlide && getSlideLayout(selectedSlide).type === 'custom' && (
          <div className="bg-slate-50 border border-slate-200/60 rounded-2xl p-4.5 mb-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
              <div>
                <span className="text-xs font-black uppercase text-[#0d1b36] block">
                  Custom Canvas Editor (1080 x 1920)
                </span>
                <span className="text-[11px] text-slate-400 block mt-0.5">
                  Select content and drag it to the required position. Original image/video proportions stay locked.
                </span>
              </div>
              <button
                onClick={handleAddCustomElement}
                className="brand-gradient text-white font-sans font-extrabold text-xs px-4 py-2.5 rounded-full shadow-sm hover:opacity-95 flex items-center justify-center gap-1 cursor-pointer"
              >
                <Plus className="w-4 h-4" /> ADD CONTENT ELEMENT
              </button>
            </div>

            {selectedElementId ? (
              (() => {
                const layout = getSlideLayout(selectedSlide);
                const el = layout.customElements.find(e => e.id === selectedElementId);
                if (!el) return null;
                const media = getMediaItem(el.mediaId);

                return (
                  <div className="border border-primary/20 bg-primary/5 rounded-xl p-3.5 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-primary flex items-center gap-1.5">
                        <Layers className="w-4 h-4" /> Selected: {media ? media.name : 'Empty Element'}
                      </span>
                      <div className="flex gap-1.5">
                        <button
                          onClick={() => handleLayerOrder(el.id, 'forward')}
                          className="p-1 hover:bg-primary/10 rounded text-primary"
                          title="Bring Forward"
                        >
                          <ChevronUp className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleLayerOrder(el.id, 'backward')}
                          className="p-1 hover:bg-primary/10 rounded text-primary"
                          title="Send Backward"
                        >
                          <ChevronDown className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => toggleLockElement(el.id)}
                          className="p-1 hover:bg-primary/10 rounded text-primary"
                          title={el.locked ? "Unlock" : "Lock"}
                        >
                          {el.locked ? <Lock className="w-4 h-4 text-amber-600" /> : <Unlock className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2.5 items-center">
                      <button
                        onClick={() => setMediaSelectionTarget({ type: 'element', elementId: el.id })}
                        className="bg-white border border-slate-200 text-[#0d1b36] font-extrabold text-xs px-3.5 py-2 rounded-full shadow-sm hover:bg-slate-50 cursor-pointer"
                      >
                        Set Content / Media
                      </button>

                      <button
                        onClick={() => restoreElementOriginalSize(el.id)}
                        className="bg-white border border-sky-200 text-sky-700 font-extrabold text-xs px-3.5 py-2 rounded-full shadow-sm hover:bg-sky-50 cursor-pointer"
                      >
                        Restore Original Size
                      </button>

                      <button
                        onClick={() => handleDuplicateElement(el.id)}
                        className="bg-white border border-slate-200 text-[#0d1b36] font-extrabold text-xs px-3.5 py-2 rounded-full shadow-sm hover:bg-slate-50 cursor-pointer"
                      >
                        Duplicate
                      </button>

                      <button
                        onClick={() => toggleAspectLockElement(el.id)}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-[10px] font-extrabold uppercase ${
                          el.aspectLocked === false
                            ? 'border-amber-200 bg-amber-50 text-amber-700'
                            : 'border-sky-200 bg-sky-50 text-sky-700'
                        }`}
                        title="Lock or unlock the width-to-height ratio"
                      >
                        {el.aspectLocked === false ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                        {el.aspectLocked === false ? 'Dimensions Unlocked' : 'Aspect Ratio Locked'}
                      </button>

                      <button
                        onClick={() => handleDeleteElement(el.id)}
                        className="text-xs font-bold text-red-500 hover:bg-red-50 px-3.5 py-2 rounded-full border border-red-200 transition-colors cursor-pointer"
                      >
                        Delete Element
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-primary/10">
                      <div className="grid grid-cols-2 gap-2">
                        <label className="text-[10px] font-black uppercase text-slate-500">
                          Width
                          <input
                            type="number"
                            min={40}
                            max={1080}
                            value={Math.round(el.width)}
                            onChange={(event) => resizeCustomElement(el.id, { width: Number(event.target.value) || 40 })}
                            className="mt-1 w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-[#0d1b36] outline-none"
                          />
                        </label>
                        <label className="text-[10px] font-black uppercase text-slate-500">
                          Height
                          <input
                            type="number"
                            min={40}
                            max={1920}
                            value={Math.round(el.height)}
                            onChange={(event) => resizeCustomElement(el.id, { height: Number(event.target.value) || 40 })}
                            className="mt-1 w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-[#0d1b36] outline-none"
                          />
                        </label>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          onClick={() => resizeCustomElement(el.id, { scale: 0.9 })}
                          className="bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-black text-slate-600 hover:bg-slate-50"
                        >
                          − SMALLER
                        </button>
                        <button
                          onClick={() => resizeCustomElement(el.id, { scale: 1.1 })}
                          className="bg-white border border-primary/25 rounded-xl px-3 py-2 text-xs font-black text-primary hover:bg-primary/5"
                        >
                          + LARGER
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-4 gap-2 text-center text-[10px] font-mono text-slate-400 pt-1.5 border-t border-primary/10">
                      <div>X: {el.x}</div>
                      <div>Y: {el.y}</div>
                      <div>W: {Math.round(el.width)}</div>
                      <div>H: {Math.round(el.height)}</div>
                    </div>
                  </div>
                );
              })()
            ) : (
              <div className="text-center p-4 border border-dashed border-slate-200 rounded-xl text-slate-400 font-bold text-xs bg-white">
                No element selected. Click on an element inside the preview screen to edit properties.
              </div>
            )}
          </div>
        )}


        {/* Selected Slide Settings Accordion */}
        {selectedSlide && (
          <div className="bg-white/40 rounded-3xl border border-white/50 overflow-hidden mb-6">
            <button 
              onClick={() => setActiveAccordion(!activeAccordion)}
              className="w-full flex justify-between items-center font-sans font-extrabold text-sm text-[#0d1b36] p-4.5 cursor-pointer hover:bg-white/10 transition-colors"
            >
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-[#078AF0]" />
                <span>Selected Slide Settings ({selectedSlide.name})</span>
              </div>
              {activeAccordion ? <ChevronUp className="w-5 h-5 text-slate-400" /> : <ChevronDown className="w-5 h-5 text-slate-400" />}
            </button>

            <AnimatePresence>
              {activeAccordion && (
                <motion.div 
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  className="overflow-hidden border-t border-white/40"
                >
                  <div className="p-5 space-y-4 bg-white/25">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-extrabold text-on-surface-variant/80 uppercase tracking-wider mb-1.5 ml-3">Slide Name</label>
                        <input 
                          type="text"
                          value={selectedSlide.name}
                          onChange={(e) => updateSlideProp('name', e.target.value)}
                          className="w-full bg-white border border-slate-200 rounded-full px-5 py-2.5 text-sm font-semibold text-[#0d1b36] outline-none shadow-sm focus:ring-1 focus:ring-primary"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-extrabold text-on-surface-variant/80 uppercase tracking-wider mb-1.5 ml-3">Display Duration (s)</label>
                        <input 
                          type="number"
                          value={selectedSlide.duration}
                          onChange={(e) => updateSlideProp('duration', parseInt(e.target.value) || 5)}
                          className="w-full bg-white border border-slate-200 rounded-full px-5 py-2.5 text-sm font-semibold text-[#0d1b36] outline-none shadow-sm focus:ring-1 focus:ring-primary"
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between bg-white/50 p-4 rounded-2xl border border-white/60">
                      <div className="flex flex-col">
                        <span className="font-sans font-bold text-sm text-[#0d1b36]">Play Full Video</span>
                        <span className="text-xs text-slate-400 font-sans">Ignore duration limits for video content</span>
                      </div>
                      <label className="relative inline-flex items-center cursor-pointer select-none">
                        <input 
                          type="checkbox" 
                          checked={selectedSlide.playFullVideo} 
                          onChange={(e) => updateSlideProp('playFullVideo', e.target.checked)}
                          className="sr-only peer" 
                        />
                        <div className="w-11 h-6 bg-slate-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#078AF0]"></div>
                      </label>
                    </div>

                    {/* Visual Layout Selectors */}
                    <div>
                      <label className="block text-xs font-extrabold text-on-surface-variant/80 uppercase tracking-wider mb-2 ml-3">Portrait Layout</label>
                      <div className="flex gap-4 overflow-x-auto pb-2 px-1 hide-scrollbar">
                        {layoutsList.map((lay) => {
                          const slideLayout = getSlideLayout(selectedSlide);
                          const isActive = slideLayout.type === lay.id;
                          return (
                            <button
                              key={lay.id}
                              onClick={() => {
                                updateSlideProp('layout', {
                                  type: lay.id,
                                  zones: [],
                                  customElements: []
                                });
                                setSelectedZoneId('zone-1');
                                setSelectedElementId(null);
                                addToast(`Slide layout changed to ${lay.label}`, 'info');
                              }}
                              className={`w-[80px] h-[130px] rounded-xl shrink-0 border-2 p-1.5 flex flex-col justify-between transition-all cursor-pointer ${
                                isActive ? 'border-primary bg-white shadow-md scale-105' : 'border-white/80 bg-white/20 hover:border-primary/50'
                              }`}
                            >
                              <div className="w-full h-[75%] rounded-md overflow-hidden bg-slate-900/10 flex items-center justify-center">
                                {lay.draw(isActive ? 'bg-primary/25' : 'bg-slate-300/30')}
                              </div>
                              <span className="text-[9px] font-extrabold text-center w-full truncate leading-none mt-1 text-[#0d1b36]">
                                {lay.label}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}

        {/* Animation settings */}
        <div className="space-y-4 mb-6">
          <h3 className="font-sans font-extrabold text-sm text-on-surface-variant/80 uppercase tracking-wider">Slide Animation</h3>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-extrabold text-on-surface-variant/80 uppercase tracking-wider mb-1.5 ml-3">Effect</label>
              <div className="relative">
                <select 
                  value={effect}
                  onChange={(e) => setEffect(e.target.value)}
                  className="w-full bg-white/50 border border-white/60 rounded-full px-5 py-3 text-sm font-semibold text-[#0d1b36] appearance-none focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary outline-none"
                >
                  <option>Fade</option>
                  <option>Slide Left</option>
                  <option>None</option>
                </select>
                <ChevronDown className="absolute right-5 top-1/2 -translate-y-1/2 text-slate-400 w-5 h-5 pointer-events-none" />
              </div>
            </div>

            <div>
              <label className="block text-xs font-extrabold text-on-surface-variant/80 uppercase tracking-wider mb-1.5 ml-3">Speed</label>
              <div className="relative">
                <select 
                  value={speed}
                  onChange={(e) => setSpeed(e.target.value)}
                  className="w-full bg-white/50 border border-white/60 rounded-full px-5 py-3 text-sm font-semibold text-[#0d1b36] appearance-none focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary outline-none"
                >
                  <option>Normal</option>
                  <option>Fast</option>
                  <option>Slow</option>
                </select>
                <ChevronDown className="absolute right-5 top-1/2 -translate-y-1/2 text-slate-400 w-5 h-5 pointer-events-none" />
              </div>
            </div>
          </div>

          <button 
            onClick={triggerTransitionPreview}
            className="w-full mt-2 border border-white/80 bg-white/50 text-[#0d1b36] font-bold text-sm py-4 rounded-full flex items-center justify-center gap-2 hover:bg-white/70 transition-colors cursor-pointer"
          >
            <Play className="w-4 h-4 fill-[#0d1b36]" /> Preview Transition
          </button>
        </div>
                  </div>
                </div>

              </div>
              <div className="px-5 py-4 border-t border-slate-200 bg-white flex justify-end">
                <button
                  onClick={() => setIsSlideEditorOpen(false)}
                  className="gradient-btn text-white font-extrabold text-xs px-7 py-3 rounded-full"
                >
                  DONE EDITING
                </button>
              </div>
            </motion.div>
          </div>
        )}

        <div className="mt-8 flex flex-col gap-4 w-full">
          <div className="flex flex-col items-center gap-1.5 w-full">
            <button 
              onClick={() => {
                if (activeSlides.length === 0) {
                  addToast('Select at least one active slide to preview the playlist.', 'error');
                  return;
                }
                setPreviewIndex(0);
                setIsPreviewPaused(false);
                setIsPreviewPlaylistOpen(true);
              }}
              className="w-full bg-[#EBF5FC] hover:bg-[#DCEAF3] text-[#078AF0] border-2 border-[#078AF0] font-extrabold text-xs py-4 rounded-full flex items-center justify-center gap-2 transition-all cursor-pointer shadow-xs min-h-[44px]"
            >
              <Play className="w-4 h-4 text-[#078AF0] fill-[#078AF0]" />
              <span>PREVIEW CURRENT PLAYLIST</span>
            </button>
            <span className="text-[11px] text-slate-400 font-semibold">
              Preview uses the current unsaved setup.
            </span>
          </div>

          <button 
            onClick={handleSaveAll}
            className="w-full gradient-btn font-extrabold text-xs py-4.5 rounded-full uppercase tracking-wider shadow-lg shadow-primary/10 cursor-pointer min-h-[44px]"
          >
            SAVE & PUBLISH CURRENT PLAYLIST
          </button>
        </div>
      </section>

      {/* 3. Working Committee Poster */}
      <section className="frosted-glass rounded-3xl p-6 shadow-md border border-white/50">
        <h2 className="font-sans text-xl font-black text-on-surface mb-6">Working Committee Poster</h2>
        
        <div className="flex flex-col md:flex-row gap-6">
          {/* Image Preview */}
          <div className="w-full md:w-1/3 flex flex-col items-center">
            <div className="w-[140px] h-[200px] rounded-2xl border border-white/60 overflow-hidden relative group bg-white/30 cursor-pointer shadow-md">
              <img 
                className="w-full h-full object-cover transition-transform group-hover:scale-105 duration-300" 
                src={getMediaItem(posterMediaId)?.url || '/assets/committee-placeholder.svg'} 
                alt="Working Committee template" 
              />
              <div className="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity backdrop-blur-xs">
                <Edit2 className="w-8 h-8 text-white" />
              </div>
            </div>
            <span className="text-xs text-on-surface-variant font-bold mt-3">Poster Preview</span>
            <button 
              onClick={() => { const firstPoster = mediaFiles.find(m => m.type === 'poster' || m.type === 'image'); if (firstPoster) { setPosterMediaId(firstPoster.id); addToast(`Selected ${firstPoster.name}`, 'info'); } else addToast('Upload a poster in Content Library first.', 'error'); }}
              className="text-[#078AF0] font-sans font-extrabold text-xs mt-1.5 hover:underline cursor-pointer"
            >
              Replace Template
            </button>
          </div>

          {/* Form Settings */}
          <div className="flex-1 space-y-4 flex flex-col justify-center">
            <div>
              <label className="block text-xs font-extrabold text-on-surface-variant/80 uppercase tracking-wider mb-1.5 ml-3">Meeting Date</label>
              <div className="relative">
                <input 
                  type="date"
                  value={posterDate}
                  onChange={(e) => setPosterDate(e.target.value)}
                  className="w-full bg-white/50 border border-white/60 rounded-full px-5 py-3 text-sm font-semibold text-[#0d1b36] focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary outline-none shadow-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-extrabold text-on-surface-variant/80 uppercase tracking-wider mb-1.5 ml-3">Meeting Time</label>
              <div className="relative">
                <input 
                  type="time"
                  value={posterTime}
                  onChange={(e) => setPosterTime(e.target.value)}
                  className="w-full bg-white/50 border border-white/60 rounded-full px-5 py-3 text-sm font-semibold text-[#0d1b36] focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary outline-none shadow-sm"
                />
              </div>
            </div>
            <label className="flex items-center justify-between bg-white/60 border border-white/70 rounded-2xl px-4 py-3 text-xs font-black text-[#0d1b36]">
              Show on Main Screen
              <input type="checkbox" checked={showPosterOnMain} onChange={(e) => setShowPosterOnMain(e.target.checked)} className="w-5 h-5" />
            </label>
          </div>
        </div>

        <button 
          onClick={async () => { try { await onSaveCommitteePoster({ mediaId: posterMediaId, meetingDate: posterDate, meetingTime: posterTime, showOnMainScreen: showPosterOnMain }); addToast(`Poster updated for ${posterDate || 'selected date'} at ${posterTime || 'selected time'}!`, 'success'); } catch (error: any) { addToast(error?.message || 'Unable to update poster', 'error'); } }}
          className="w-full gradient-btn font-extrabold text-xs py-4 rounded-full uppercase tracking-wider shadow-md mt-6 cursor-pointer"
        >
          UPDATE POSTER
        </button>
      </section>

      {/* Lightweight Media Selection Modal */}
      {mediaSelectionTarget && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-[130] flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="bg-white rounded-3xl shadow-xl border border-slate-200 max-w-xl w-full overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-100 flex justify-between items-center bg-slate-50">
              <h3 className="font-sans font-black text-sm uppercase text-[#0d1b36] tracking-wider">
                Select Media from Content Library
              </h3>
              <div className="flex items-center gap-2">
                <button
                  onClick={handleUploadFromScreens}
                  className="brand-gradient text-white px-3.5 py-2 rounded-full text-[10px] font-black flex items-center gap-1.5"
                >
                  <Upload className="w-3.5 h-3.5" /> UPLOAD NEW
                </button>
                <button 
                  onClick={() => setMediaSelectionTarget(null)}
                  className="p-1 hover:bg-slate-200 rounded-full text-slate-500"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="p-5 max-h-[400px] overflow-y-auto space-y-3">
              {mediaFiles.length === 0 ? (
                <div className="text-center py-8 text-slate-400 font-bold text-xs border border-dashed border-slate-200 rounded-2xl bg-slate-50">
                  No media files found. Use the UPLOAD NEW button above to add an image, poster, or video.
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
                  {mediaFiles.map((file) => (
                    <div
                      key={file.id}
                      onClick={() => handleMediaChosen(file.id)}
                      className="border border-slate-200 rounded-xl overflow-hidden group cursor-pointer hover:border-primary transition-all bg-slate-50 relative"
                    >
                      <div className="aspect-video bg-slate-200 overflow-hidden relative">
                        <img 
                          src={file.url} 
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform" 
                          alt={file.name} 
                        />
                        {file.type === 'video' && (
                          <div className="absolute inset-0 flex items-center justify-center">
                            <Play className="w-4 h-4 text-white fill-white" />
                          </div>
                        )}
                        <div className="absolute top-1 right-1 bg-black/60 text-white px-1.5 py-0.5 rounded text-[8px] font-bold uppercase">
                          {file.type}
                        </div>
                      </div>
                      <div className="p-2 bg-white text-left">
                        <p className="text-[10px] font-bold text-slate-600 truncate">{file.name}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="px-5 py-4.5 border-t border-slate-100 flex justify-end gap-2 bg-slate-50">
              <button
                onClick={() => setMediaSelectionTarget(null)}
                className="px-5 py-2 rounded-full font-extrabold text-xs bg-white border border-slate-200 hover:bg-slate-100 text-slate-600 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </motion.div>
        </div>
      )}

      {/* Immersive Full Screen Playlist Preview Modal */}
      {isPreviewPlaylistOpen && activeSlides.length > 0 && (
        <div className="fixed inset-0 bg-slate-950/95 backdrop-blur-md z-50 flex flex-col items-center justify-center p-4 gap-4 overflow-y-auto select-none">
          
          {/* Main TV Portrait Frame scaled inside container */}
          <div id="playlist-preview-screen" className="relative aspect-[9/16] h-[70vh] max-h-[820px] bg-[#050914] overflow-hidden rounded-2xl shadow-2xl border border-white/10 shrink-0 w-auto">
            
            {/* Visual content slide layer with framer-motion transitions */}
            <div className="absolute inset-0 z-0">
              <AnimatePresence mode="wait">
                <motion.div
                  key={activeSlides[previewIndex].id}
                  variants={getTransitionVariants(activeSlides[previewIndex].transition?.effect || 'Fade')}
                  initial="initial"
                  animate="animate"
                  exit="exit"
                  className="w-full h-full absolute inset-0"
                >
                  {/* Render the Slide Layout */}
                  {(() => {
                    const currentSlide = activeSlides[previewIndex];
                    const layout = getSlideLayout(currentSlide);
 
                    if (layout.type === 'custom') {
                      return (
                        <div className="w-full h-full relative overflow-hidden">
                          {layout.customElements.map((el) => {
                            const media = getMediaItem(el.mediaId);
                            if (!media) return null;
 
                            return (
                              <div
                                key={el.id}
                                style={{
                                  position: 'absolute',
                                  left: `${(el.x / 1080) * 100}%`,
                                  top: `${(el.y / 1920) * 100}%`,
                                  width: `${(el.width / 1080) * 100}%`,
                                  height: `${(el.height / 1920) * 100}%`,
                                  zIndex: el.zIndex || 1,
                                }}
                                className="overflow-hidden flex items-center justify-center"
                              >
                                {media.type === 'video' ? (
                                  <video
                                    src={media.url}
                                    autoPlay
                                    muted
                                    onEnded={() => {
                                      if (currentSlide.playFullVideo) {
                                        setPreviewIndex(prev => (prev >= activeSlides.length - 1 ? 0 : prev + 1));
                                      }
                                    }}
                                    className={`w-full h-full ${el.fit === 'contain' ? 'object-contain' : 'object-cover'}`}
                                  />
                                ) : (
                                  <img 
                                    src={media.url} 
                                    className={`w-full h-full ${el.fit === 'contain' ? 'object-contain bg-black' : 'object-cover'}`} 
                                    alt={media.name} 
                                  />
                                )}
                              </div>
                            );
                          })}
                        </div>
                      );
                    } else {
                      // Standard Layout rendering for Preview
                      const renderPreviewZone = (zoneId: string, className: string) => {
                        const zone = layout.zones.find(z => z.id === zoneId);
                        const media = zone?.mediaId ? getMediaItem(zone.mediaId) : null;
                        if (!media) return <div className={`bg-slate-950 ${className}`} />;
 
                        return (
                          <div className={`relative overflow-hidden bg-black ${className}`}>
                            <div
                              className="absolute inset-0 origin-center"
                              style={{ transform: `translate3d(${zone?.offsetX || 0}%, ${zone?.offsetY || 0}%, 0) scale(${zone?.scale || 1})` }}
                            >
                              {media.type === 'video' ? (
                                <video
                                  src={media.url}
                                  autoPlay
                                  muted
                                  onEnded={() => {
                                    if (currentSlide.playFullVideo) {
                                      setPreviewIndex(prev => (prev >= activeSlides.length - 1 ? 0 : prev + 1));
                                    }
                                  }}
                                  className={`w-full h-full ${zone?.fit === 'contain' ? 'object-contain bg-black' : 'object-cover'}`}
                                />
                              ) : (
                                <img 
                                  src={media.url} 
                                  className={`w-full h-full ${zone?.fit === 'contain' ? 'object-contain bg-black' : 'object-cover'}`} 
                                  alt={media.name} 
                                />
                              )}
                            </div>
                          </div>
                        );
                      };
 
                      switch (layout.type) {
                        case 'split-50':
                          return (
                            <div className="w-full h-full flex flex-col gap-1">
                              {renderPreviewZone('zone-1', 'flex-1')}
                              {renderPreviewZone('zone-2', 'flex-1')}
                            </div>
                          );
                        case 'split-70':
                          return (
                            <div className="w-full h-full flex flex-col gap-1">
                              {renderPreviewZone('zone-1', 'h-[70%]')}
                              {renderPreviewZone('zone-2', 'h-[30%]')}
                            </div>
                          );
                        case 'split-30':
                          return (
                            <div className="w-full h-full flex flex-col gap-1">
                              {renderPreviewZone('zone-1', 'h-[30%]')}
                              {renderPreviewZone('zone-2', 'h-[70%]')}
                            </div>
                          );
                        case 'three-section':
                          return (
                            <div className="w-full h-full flex flex-col gap-1">
                              {renderPreviewZone('zone-1', 'flex-1')}
                              {renderPreviewZone('zone-2', 'flex-1')}
                              {renderPreviewZone('zone-3', 'flex-1')}
                            </div>
                          );
                        case 'large-top-two-bottom':
                          return (
                            <div className="w-full h-full flex flex-col gap-1">
                              {renderPreviewZone('zone-1', 'h-[55%]')}
                              <div className="h-[45%] flex gap-1">
                                {renderPreviewZone('zone-2', 'flex-1')}
                                {renderPreviewZone('zone-3', 'flex-1')}
                              </div>
                            </div>
                          );
                        case 'two-vertical':
                          return (
                            <div className="w-full h-full flex gap-1">
                              {renderPreviewZone('zone-1', 'flex-1')}
                              {renderPreviewZone('zone-2', 'flex-1')}
                            </div>
                          );
                        case 'full':
                        default:
                          return renderPreviewZone('zone-1', 'w-full h-full');
                      }
                    }
                  })()}
                </motion.div>
              </AnimatePresence>
            </div>
 
            {/* Special Announcement Overlay (Full size) */}
            <AnimatePresence>
              {renderSpecialAnnouncementOverlay(false)}
            </AnimatePresence>
 
          </div>

          {/* Controls outside the TV frame */}
          <div className="flex flex-col gap-3.5 w-full max-w-[420px] bg-[#0d1b36] border border-white/10 p-4.5 rounded-2xl shadow-xl text-white">
            <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
              <div className="flex flex-col text-left">
                <span className="text-white text-[11px] font-black uppercase tracking-wider">
                  Playlist Preview
                </span>
                <span className="text-[10px] text-slate-400 font-bold uppercase mt-0.5">
                  Slide {previewIndex + 1} of {activeSlides.length}
                </span>
              </div>
              <div className="text-right flex flex-col">
                <span className="text-[11px] font-bold text-sky-400 uppercase tracking-tight flex items-center gap-1.5 justify-end">
                  <span className={`w-2 h-2 rounded-full bg-sky-400 ${isPreviewPaused ? '' : 'animate-pulse'}`} />
                  {isPreviewPaused ? 'Paused' : 'Playing'}
                </span>
                <span className="text-[9px] text-slate-400 font-bold uppercase mt-0.5">
                  Duration: {activeSlides[previewIndex]?.duration}s • {getSlideLayout(activeSlides[previewIndex]).type}
                </span>
              </div>
            </div>

            <div className="text-left">
              <p className="text-[9px] text-slate-400 font-extrabold uppercase tracking-wider leading-none">Current Slide</p>
              <p className="text-xs font-sans font-black text-white mt-1 truncate">
                {activeSlides[previewIndex]?.name || 'Untitled Slide'}
              </p>
            </div>

            {/* Controls Buttons Row */}
            <div className="grid grid-cols-5 gap-2 pt-1.5">
              <button
                onClick={() => {
                  setPreviewIndex(prev => (prev === 0 ? activeSlides.length - 1 : prev - 1));
                }}
                className="flex flex-col items-center justify-center gap-1 py-1 px-0.5 bg-white/5 hover:bg-white/12 active:bg-white/18 rounded-xl border border-white/10 transition-all text-white font-black text-[9px] uppercase cursor-pointer min-h-[44px]"
                title="Previous Slide"
              >
                <ChevronLeft className="w-4 h-4 text-slate-300" />
                <span>Prev</span>
              </button>

              <button
                onClick={() => setIsPreviewPaused(prev => !prev)}
                className="flex flex-col items-center justify-center gap-1 py-1 px-0.5 bg-white/5 hover:bg-white/12 active:bg-white/18 rounded-xl border border-white/10 transition-all text-white font-black text-[9px] uppercase cursor-pointer min-h-[44px]"
                title={isPreviewPaused ? "Play" : "Pause"}
              >
                {isPreviewPaused ? (
                  <>
                    <Play className="w-4 h-4 text-sky-400 fill-sky-400" />
                    <span>Play</span>
                  </>
                ) : (
                  <>
                    <Pause className="w-4 h-4 text-amber-400 fill-amber-400" />
                    <span>Pause</span>
                  </>
                )}
              </button>

              <button
                onClick={() => {
                  setPreviewIndex(prev => (prev >= activeSlides.length - 1 ? 0 : prev + 1));
                }}
                className="flex flex-col items-center justify-center gap-1 py-1 px-0.5 bg-white/5 hover:bg-white/12 active:bg-white/18 rounded-xl border border-white/10 transition-all text-white font-black text-[9px] uppercase cursor-pointer min-h-[44px]"
                title="Next Slide"
              >
                <ChevronRight className="w-4 h-4 text-slate-300" />
                <span>Next</span>
              </button>

              <button
                onClick={() => {
                  setPreviewIndex(0);
                  setIsPreviewPaused(false);
                }}
                className="flex flex-col items-center justify-center gap-1 py-1 px-0.5 bg-white/5 hover:bg-white/12 active:bg-white/18 rounded-xl border border-white/10 transition-all text-white font-black text-[9px] uppercase cursor-pointer min-h-[44px]"
                title="Restart Preview"
              >
                <RotateCcw className="w-4 h-4 text-slate-300" />
                <span>Restart</span>
              </button>

              <button
                onClick={() => setIsPreviewPlaylistOpen(false)}
                className="flex flex-col items-center justify-center gap-1 py-1 px-0.5 bg-red-600/15 hover:bg-red-600/25 border border-red-500/20 text-red-200 font-black text-[9px] uppercase rounded-xl transition-all cursor-pointer min-h-[44px]"
                title="Close Preview"
              >
                <X className="w-4 h-4 text-red-400" />
                <span>Close</span>
              </button>
            </div>
          </div>

        </div>
      )}

    </div>
  );
}
