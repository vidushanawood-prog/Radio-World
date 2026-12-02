import React from 'react';
import { Compass, Globe2, Heart, Search, Settings } from 'lucide-react';
import type { TabId } from '../types/radio';

interface BottomNavProps {
  activeTab: TabId;
  favoritesCount: number;
  onSelectTab: (tab: TabId) => void;
}

const NAV_ITEMS: Array<{ id: TabId; label: string; Icon: React.FC<{ className?: string }> }> = [
  { id: 'explore', label: 'Explore', Icon: Globe2 },
  { id: 'favorites', label: 'Favorites', Icon: Heart },
  { id: 'browse', label: 'Browse', Icon: Compass },
  { id: 'search', label: 'Search', Icon: Search },
  { id: 'settings', label: 'Settings', Icon: Settings },
];

export const BottomNav: React.FC<BottomNavProps> = ({ activeTab, favoritesCount, onSelectTab }) => {
  return (
    <nav
      aria-label="Main navigation"
      className="z-40 bg-[#070d18] border-t border-white/10 pb-safe"
    >
      <div className="max-w-3xl mx-auto grid grid-cols-5 h-[58px]">
        {NAV_ITEMS.map(({ id, label, Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectTab(id)}
              aria-current={active ? 'page' : undefined}
              className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[44px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-400 ${
                active ? 'text-emerald-400' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <div className="relative">
                <Icon className="w-[20px] h-[20px]" />
                {id === 'favorites' && favoritesCount > 0 && (
                  <span className="absolute -top-1 -right-2.5 font-mono tabular-nums text-[10px] font-semibold text-emerald-300">
                    {favoritesCount > 99 ? '99+' : favoritesCount}
                  </span>
                )}
              </div>
              <span className="text-[11px] font-medium tracking-tight whitespace-nowrap">
                {label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
