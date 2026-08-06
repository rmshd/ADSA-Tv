/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface LayoutZone {
  id: string;
  mediaId?: string; // references item in Content Library
  fit?: 'contain' | 'cover';
  scale?: number; // 1 = normal size inside the zone
  offsetX?: number; // percentage translation inside the zone
  offsetY?: number; // percentage translation inside the zone
  positionLocked?: boolean;
}

export interface CustomLayoutElement {
  id: string;
  mediaId?: string;
  type: 'image' | 'video' | 'poster' | 'background' | 'reusable';
  x: number; // Logical X coordinate (0-1080)
  y: number; // Logical Y coordinate (0-1920)
  width: number; // Logical width
  height: number; // Logical height
  zIndex: number;
  fit: 'contain' | 'cover';
  locked: boolean;
  aspectLocked?: boolean;
  naturalWidth?: number;
  naturalHeight?: number;
}

export interface SlideLayout {
  type: string; // 'full' | 'split-50' | 'split-70' | 'split-30' | 'three-section' | 'large-top-two-bottom' | 'two-vertical' | 'custom'
  zones: LayoutZone[];
  customElements: CustomLayoutElement[];
}

export interface Slide {
  id: string;
  name: string;
  active: boolean;
  order: number;
  duration: number; // in seconds
  playFullVideo: boolean;
  transition: {
    effect: string; // 'fade' | 'slide' | 'none'
    speed: string; // 'normal' | 'fast' | 'slow'
  };
  layout: SlideLayout;
  // Fallbacks/Backward compatibility
  type?: 'image' | 'video' | 'solid-color';
  backgroundColor?: string;
  mediaUrl?: string;
}

export interface MediaFile {
  id: string;
  name: string;
  type: 'image' | 'video' | 'poster' | 'background';
  size: string;
  url: string;
  createdAt: string;
}

export interface SavedPreset {
  id: string;
  type: 'assembly' | 'khatm' | 'dua' | 'emergency' | 'custom';
  name: string;
  title: string;
  caption: string;
  time: string;
  icon: string; // lucide icon string
}

export interface PosterTemplate {
  id: string;
  name: string;
  imageUrl: string;
  meetingDate?: string;
  meetingTime?: string;
}

export interface CommitteePoster {
  mediaId: string;
  meetingDate: string;
  meetingTime: string;
  showOnMainScreen: boolean;
  duration: number;
  fit: 'contain' | 'cover';
  showDetails: boolean;
  updatedAt?: string;
}

export interface MarkRecord {
  id: string;
  date: string;
  reason: string;
  points: number;
}

export interface SubWing {
  id: string;
  name: string;
  status: 'active' | 'inactive';
  order?: number;
  marks: number;
  history: MarkRecord[];
}


export interface SubWingDisplay {
  showRanking: boolean;
}

export interface SystemSettings {
  serverStatus: 'online' | 'offline';
  tvPlayerConnected: boolean;
  lastSyncTime: string;
  orientationRatio: '9:16 Portrait' | '16:9 Landscape';
  tvRotation: string;
  fullscreenMode: boolean;
  keepScreenAwake: boolean;
  defaultImageDuration: string;
  playFullVideo: boolean;
  videoSoundEnabled: boolean;
  repeatPlaylist: boolean;
  downloadBeforePlayback: boolean;
  offlineCache: boolean;
  autoSync: boolean;
  syncInterval: string;
  mediaSize: string;
  cacheSize: string;
  lastBackupAt?: string;
  tvLastSeen?: string;
  compactCards: boolean;
  adminNotifications: {
    successMessages: boolean;
    uploadCompletion: boolean;
    offlineWarning: boolean;
    deleteConfirmation: boolean;
  };
}
