/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Monitor, Layers, Settings, Menu, X, Calendar, LogOut, UsersRound } from 'lucide-react';
import { ApiUser } from '../api';

interface NavigationProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
  user: ApiUser;
  onLogout: () => void;
}

export default function Navigation({ activeTab, setActiveTab, onLogout }: NavigationProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const menuItems = [
    { id: 'screens', label: 'Screens', icon: Monitor },
    { id: 'content', label: 'Content', icon: Layers },
    { id: 'committee', label: 'Committee', icon: UsersRound },
    { id: 'sub-wings', label: 'Sub-wings', icon: Calendar },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];


  return (
    <>
      {/* TopAppBar (Mobile Only) */}
      <header className="md:hidden flex items-center px-4 h-16 w-full fixed top-0 z-50 bg-white shadow-sm border-b border-slate-200">
        <div className="flex items-center gap-2.5 min-w-0 w-full">
          <button
            onClick={() => setMobileMenuOpen(true)}
            className="active:scale-95 duration-200 text-on-surface-variant hover:bg-slate-100 p-2 rounded-full transition-colors shrink-0"
            aria-label="Toggle menu"
          >
            <Menu className="w-6 h-6 text-[#0d1b36]" />
          </button>
          <img src="/assets/logo.png" alt="Dars Logo" className="w-9 h-9 shrink-0 rounded-xl object-contain bg-white p-1 border border-slate-200 shadow-sm" />
          <h1 className="font-sans text-[19px] sm:text-xl font-black tracking-tight text-[#075fa8] whitespace-nowrap">
            ADSA Updates
          </h1>
        </div>
      </header>

      {/* NavigationDrawer (Desktop Only) */}
      <nav className="hidden md:flex h-full w-[280px] flex-col py-6 bg-white border-r border-[#DCEAF3] shadow-lg fixed left-0 top-0 z-40">
        <div className="px-5 mb-8 flex items-center gap-3 min-w-0">
          <img src="/assets/logo.png" alt="Dars Logo" className="w-12 h-12 shrink-0 rounded-2xl object-contain bg-white p-1.5 border border-slate-200 shadow-sm" />
          <div className="min-w-0 overflow-visible">
            <h1 className="font-sans text-[21px] leading-tight font-black text-[#075fa8] whitespace-nowrap">
              ADSA Updates
            </h1>
            <p className="text-[10px] font-semibold text-slate-400 tracking-[0.18em] uppercase mt-1">Admin Center</p>
          </div>
        </div>

        <div className="flex-1 flex flex-col gap-1.5 pr-4">
          {menuItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`group flex items-center gap-4 py-3.5 px-6 font-sans font-semibold text-sm transition-all rounded-r-full relative ${
                  isActive
                    ? 'bg-gradient-to-r from-primary/10 to-[#078AF0]/5 text-primary border-l-4 border-primary'
                    : 'text-on-surface-variant hover:bg-slate-50 hover:text-on-surface'
                }`}
              >
                <Icon className={`w-5 h-5 transition-transform group-hover:scale-105 ${isActive ? 'text-primary' : 'text-on-surface-variant/70'}`} />
                <span>{item.label}</span>
                {isActive && (
                  <motion.div
                    layoutId="active-nav-indicator"
                    className="absolute left-0 w-1.5 h-6 bg-primary rounded-r-full"
                    transition={{ type: 'spring', stiffness: 300, damping: 30 }}
                  />
                )}
              </button>
            );
          })}
        </div>

        <div className="px-6 mt-auto space-y-3">
          <button onClick={onLogout} className="w-full rounded-full border border-rose-200 text-rose-600 py-2.5 text-xs font-black flex items-center justify-center gap-2"><LogOut className="w-4 h-4"/> LOGOUT</button>
          <div className="font-sans text-xs font-medium text-slate-400">Version 2.0.0</div>
        </div>
      </nav>

      {/* Mobile Drawer Slide-out Panel */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <>
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 0.4 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileMenuOpen(false)}
              className="fixed inset-0 bg-black z-50 md:hidden"
            />
            {/* Drawer */}
            <motion.div
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', bounce: 0.1, duration: 0.4 }}
              className="fixed top-0 bottom-0 left-0 w-[280px] bg-white z-50 md:hidden shadow-2xl flex flex-col p-6 border-r border-[#DCEAF3]"
            >
              <div className="flex justify-between items-center mb-8">
                <div className="flex items-center gap-3 min-w-0">
                  <img src="/assets/logo.png" alt="Dars Logo" className="w-10 h-10 shrink-0 rounded-xl object-contain bg-white p-1 border border-slate-200 shadow-sm" />
                  <div className="min-w-0">
                    <h1 className="font-sans text-[19px] font-black text-[#075fa8] whitespace-nowrap">
                      ADSA Updates
                    </h1>
                    <span className="text-[10px] text-slate-400 tracking-widest font-bold uppercase">Control Panel</span>
                  </div>
                </div>
                <button
                  onClick={() => setMobileMenuOpen(false)}
                  className="p-1.5 hover:bg-slate-100 rounded-full transition-colors"
                >
                  <X className="w-5 h-5 text-on-surface" />
                </button>
              </div>


              <div className="flex-1 flex flex-col gap-2">
                {menuItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => {
                        setActiveTab(item.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`flex items-center gap-4 py-3 px-4 font-sans font-semibold text-sm transition-all rounded-xl ${
                        isActive
                          ? 'bg-primary/10 text-primary'
                          : 'text-on-surface-variant hover:bg-slate-50'
                      }`}
                    >
                      <Icon className={`w-5 h-5 ${isActive ? 'text-primary' : 'text-on-surface-variant/70'}`} />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
              <div className="pt-4 border-t border-slate-100 text-[10px] text-slate-400 text-center font-bold">
                ADSA UPDATES ADMIN v2.0.0
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* BottomNavBar (Mobile Only) */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 h-20 px-4 pb-safe bg-white/90 backdrop-blur-md z-40 rounded-t-3xl border-t border-outline-variant shadow-[0px_-4px_20px_rgba(7,138,240,0.08)] flex justify-around items-center">
        {menuItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setActiveTab(item.id)}
              className={`flex flex-col items-center justify-center p-2 rounded-2xl active:scale-90 duration-150 relative min-w-[64px] ${
                isActive ? 'text-primary' : 'text-on-surface-variant'
              }`}
            >
              {isActive && (
                <motion.div
                  layoutId="bottom-nav-pill"
                  className="absolute -top-3 w-8 h-1 bg-primary rounded-b-md"
                  transition={{ type: 'spring', stiffness: 350, damping: 25 }}
                />
              )}
              <Icon className={`w-6 h-6 mb-1 ${isActive ? 'text-primary stroke-[2.5px]' : 'text-on-surface-variant/70'}`} />
              <span className={`text-[11px] font-sans ${isActive ? 'font-black' : 'font-semibold'}`}>
                {item.label}
              </span>
            </button>
          );
        })}
      </nav>
    </>
  );
}
