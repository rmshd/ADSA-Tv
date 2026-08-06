/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Slide, MediaFile, SavedPreset, PosterTemplate, SubWing, SystemSettings } from './types';

export const defaultSlides: Slide[] = [
  {
    id: 's-khatm',
    name: 'Khatm',
    active: true,
    order: 1,
    duration: 15,
    playFullVideo: true,
    transition: {
      effect: 'Fade',
      speed: 'Normal'
    },
    layout: {
      type: 'full',
      zones: [
        {
          id: 'zone-1',
          mediaId: 'm-welcome',
          fit: 'cover'
        }
      ],
      customElements: []
    }
  },
  {
    id: 's-meeting',
    name: 'Meeting',
    active: true,
    order: 2,
    duration: 15,
    playFullVideo: true,
    transition: {
      effect: 'Fade',
      speed: 'Normal'
    },
    layout: {
      type: 'split-50',
      zones: [
        {
          id: 'zone-1',
          mediaId: 'm-promo',
          fit: 'cover'
        },
        {
          id: 'zone-2',
          mediaId: 'm-prayer',
          fit: 'cover'
        }
      ],
      customElements: []
    }
  }
];

export const defaultMediaFiles: MediaFile[] = [
  {
    id: 'm-welcome',
    name: 'Welcome_Screen_v2.png',
    type: 'image',
    size: '2.4 MB',
    url: '/assets/committee-placeholder.svg',
    createdAt: '2026-07-10'
  },
  {
    id: 'm-promo',
    name: 'Q1_Event_Promo.mp4',
    type: 'video',
    size: '14.8 MB',
    url: '/assets/committee-placeholder.svg',
    createdAt: '2026-07-11'
  },
  {
    id: 'm-prayer',
    name: 'Juma_Prayer_Times.jpg',
    type: 'poster',
    size: '1.2 MB',
    url: '/assets/committee-placeholder.svg',
    createdAt: '2026-07-12'
  }
];

export const defaultPresets: SavedPreset[] = [
  {
    id: 'p-assembly',
    type: 'assembly',
    name: 'Morning Assembly',
    title: 'Morning Assembly',
    caption: 'All students are requested to gather in the main courtyard for the daily morning assembly. Thank you.',
    time: '08:00',
    icon: 'Sun'
  },
  {
    id: 'p-khatm',
    type: 'khatm',
    name: 'Khatm Dua',
    title: 'Khatm Dua Session',
    caption: 'Please join us for the Khatm-al-Quran Celebration and Dua in the main prayer hall today.',
    time: '13:30',
    icon: 'BookOpen'
  },
  {
    id: 'p-dua',
    type: 'dua',
    name: 'Dua Majlis',
    title: 'Dua Majlis gathering',
    caption: 'Gathering for collective prayer and spiritual remembrance session at the center.',
    time: '19:00',
    icon: 'Users'
  },
  {
    id: 'p-emergency',
    type: 'emergency',
    name: 'Emergency Announcement',
    title: 'Urgent Announcement',
    caption: 'Weather advisory active. Please remain indoors and await further instructions from the management.',
    time: '11:15',
    icon: 'AlertTriangle'
  }
];

export const defaultPosters: PosterTemplate[] = [
  {
    id: 'pt-committee',
    name: 'Working Committee',
    imageUrl: '/assets/committee-placeholder.svg',
    meetingDate: '2026-10-24',
    meetingTime: '10:00'
  },
  {
    id: 'pt-khatm',
    name: 'Khatm Poster',
    imageUrl: '/assets/committee-placeholder.svg',
    meetingDate: '2026-10-25',
    meetingTime: '14:00'
  }
];

export const defaultSubWings: SubWing[] = [
  {
    id: 'w-computer',
    name: 'Computer Lab',
    status: 'active',
    marks: 25,
    history: [
      { id: 'm-1', date: 'Oct 24', reason: 'Excellent lab maintenance and cable management check.', points: 15 },
      { id: 'm-2', date: 'Oct 18', reason: 'Perfect attendance for optional deep clean session.', points: 10 }
    ]
  },
  {
    id: 'w-media',
    name: 'Media Center',
    status: 'inactive',
    marks: 0,
    history: []
  },
  {
    id: 'w-library',
    name: 'Main Library',
    status: 'active',
    marks: 15,
    history: [
      { id: 'm-3', date: 'Oct 20', reason: 'Flawless quiet zone compliance monitoring.', points: 15 }
    ]
  },
  {
    id: 'w-science',
    name: 'Science Wing',
    status: 'active',
    marks: 8,
    history: [
      { id: 'm-4', date: 'Oct 19', reason: 'Lab safety drill passed successfully.', points: 8 }
    ]
  },
  {
    id: 'w-arts',
    name: 'Arts Studio',
    status: 'active',
    marks: 5,
    history: [
      { id: 'm-5', date: 'Oct 15', reason: 'Exhibition backdrop coordination assistance.', points: 5 }
    ]
  }
];

export const defaultSettings: SystemSettings = {
  serverStatus: 'online',
  tvPlayerConnected: true,
  lastSyncTime: '2 min ago',
  orientationRatio: '9:16 Portrait',
  tvRotation: '0° (No Rotation)',
  fullscreenMode: true,
  keepScreenAwake: true,
  defaultImageDuration: '10 Seconds',
  playFullVideo: true,
  videoSoundEnabled: false,
  repeatPlaylist: true,
  downloadBeforePlayback: true,
  offlineCache: true,
  autoSync: true,
  syncInterval: '30 Seconds',
  mediaSize: '320 MB',
  cacheSize: '48 MB',
  compactCards: false,
  adminNotifications: {
    successMessages: true,
    uploadCompletion: true,
    offlineWarning: true,
    deleteConfirmation: true
  }
};
