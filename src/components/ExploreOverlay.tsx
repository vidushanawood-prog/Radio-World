import React, { useEffect, useState } from 'react';
import { ChevronUp, LocateFixed, Lock, Share2, Unlock } from 'lucide-react';
import { getLocalTimeHHMM } from '../services/timeUtils';
import type { CityNode } from '../types/radio';

interface ExploreOverlayProps {
  activeCity: CityNode | null;
  isLocked: boolean;
  isLocating: boolean;
  isLoadingStations: boolean;
  syncLabel?: string | null;
  onOpenCitySheet: () => void;
  onShare: () => void;
  onMyLocation: () => void;
  onToggleLock: () => void;
  onFlyRandom: () => void;
}

const HotAirBalloonIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <path d="M12 2.5c-4.1 0-7 2.9-7 6.7 0 3.3 2.5 5.8 4.4 7.3h5.2c1.9-1.5 4.4-4 4.4-7.3 0-3.8-2.9-6.7-7-6.7Z" />
    <path d="M12 2.5c-1.8 2-2.6 4.4-2.6 6.7 0 2.7.9 5.2 2.6 7.3" />
    <path d="M12 2.5c1.8 2 2.6 4.4 2.6 6.7 0 2.7-.9 5.2-2.6 7.3" />
    <path d="M9.6 16.5 10.2 19h3.6l.6-2.5" />
    <rect x="9.8" y="19" width="4.4" height="2.6" rx="0.7" />
  </svg>
);

export const ExploreOverlay: React.FC<ExploreOverlayProps> = ({
  activeCity,
  isLocked,
  isLocating,
  isLoadingStations,
  syncLabel,
  onOpenCitySheet,
  onShare,
  onMyLocation,
  onToggleLock,
  onFlyRandom,
}) => {
  const [clockTick, setClockTick] = useState(() => Date.now());

  // Lightweight 15-second tick to keep local HH:MM clock fresh without per-second re-renders
  useEffect(() => {
    const id = window.setInterval(() => setClockTick(Date.now()), 15000);
    return () => window.clearInterval(id);
  }, []);

  const localTime = activeCity
    ? getLocalTimeHHMM(activeCity.lat, activeCity.lon, activeCity.countryCode, new Date(clockTick))
    : '--:--';

  return (
    <div className="pointer-events-none absolute inset-0 z-10 flex flex-col justify-between">
      {/* Minimal Brand Wordmark (Top-Left, unobtrusive) */}
      <header className="pt-safe px-4 sm:px-6 flex items-center justify-between">
        <div className="pointer-events-auto inline-flex items-center gap-2.5 py-1.5">
          <svg
            viewBox="0 0 28 28"
            className="w-6 h-6 shrink-0"
            aria-hidden="true"
          >
            <circle cx="14" cy="14" r="12" fill="#0b2434" stroke="#10b981" strokeOpacity="0.55" strokeWidth="1.5" />
            <circle cx="14" cy="14" r="5.5" fill="none" stroke="#ffffff" strokeWidth="1.6" />
            <circle cx="14" cy="14" r="2" fill="#22c55e" />
          </svg>
          <h1 className="text-base sm:text-lg font-semibold tracking-tight text-white whitespace-nowrap">
            Radio World
          </h1>
        </div>

        {(isLoadingStations || syncLabel) && (
          <div className="pointer-events-none text-xs font-mono tabular-nums text-slate-300 bg-[#0b1320]/90 border border-white/10 rounded-lg px-2.5 py-1">
            {syncLabel || 'Loading stations…'}
          </div>
        )}
      </header>

      {/* Center Target Reticle (⊙) — fixed dead-center on globe viewport */}
      <div
        className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 flex items-center justify-center"
        aria-hidden="true"
      >
        <div
          className={`w-12 h-12 sm:w-14 sm:h-14 rounded-full border-2 transition-colors duration-200 flex items-center justify-center ${
            activeCity
              ? 'border-white/95 shadow-[0_0_16px_rgba(16,185,129,0.35)]'
              : 'border-white/75'
          }`}
        >
          <div
            className={`w-2 h-2 rounded-full transition-colors duration-200 ${
              activeCity ? 'bg-emerald-400' : 'bg-white'
            }`}
          />
        </div>
      </div>

      {/* Right-Side Floating Action Buttons (44x44px touch targets, no backdrop-blur over WebGL) */}
      <div className="pointer-events-auto absolute right-3 sm:right-5 top-1/2 -translate-y-1/2 flex flex-col gap-2.5">
        <button
          type="button"
          onClick={onShare}
          title="Share location & station"
          aria-label="Share current station and location"
          className="w-11 h-11 rounded-full bg-[#0c1524]/92 border border-white/15 text-slate-100 hover:bg-[#132238] hover:border-emerald-400/50 active:scale-95 transition flex items-center justify-center shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
        >
          <Share2 className="w-[18px] h-[18px]" />
        </button>

        <button
          type="button"
          onClick={onMyLocation}
          disabled={isLocating}
          title="My Location (GPS)"
          aria-label="Fly to my GPS location"
          className={`w-11 h-11 rounded-full bg-[#0c1524]/92 border text-slate-100 hover:bg-[#132238] hover:border-emerald-400/50 active:scale-95 transition flex items-center justify-center shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
            isLocating ? 'border-emerald-400 text-emerald-300' : 'border-white/15'
          }`}
        >
          <LocateFixed className={`w-[18px] h-[18px] ${isLocating ? 'animate-spin' : ''}`} />
        </button>

        <button
          type="button"
          onClick={onToggleLock}
          title={isLocked ? 'Unlock globe rotation' : 'Lock globe rotation'}
          aria-label={isLocked ? 'Unlock globe rotation' : 'Lock globe rotation'}
          aria-pressed={isLocked}
          className={`w-11 h-11 rounded-full border active:scale-95 transition flex items-center justify-center shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
            isLocked
              ? 'bg-emerald-600 border-emerald-400 text-white'
              : 'bg-[#0c1524]/92 border-white/15 text-slate-100 hover:bg-[#132238] hover:border-emerald-400/50'
          }`}
        >
          {isLocked ? <Lock className="w-[18px] h-[18px]" /> : <Unlock className="w-[18px] h-[18px]" />}
        </button>

        <button
          type="button"
          onClick={onFlyRandom}
          title="Fly somewhere extraordinary"
          aria-label="Fly to a random city worldwide"
          className="w-11 h-11 rounded-full bg-[#0c1524]/92 border border-white/15 text-emerald-300 hover:bg-[#132238] hover:border-emerald-400/60 hover:text-emerald-200 active:scale-95 transition flex items-center justify-center shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
        >
          <HotAirBalloonIcon className="w-[19px] h-[19px]" />
        </button>
      </div>

      {/* Live City Info Card (Directly Above Mini-Player) */}
      <div className="px-3 sm:px-4 pb-3 flex justify-center">
        <button
          type="button"
          onClick={onOpenCitySheet}
          disabled={!activeCity}
          aria-label={activeCity ? `Open stations in ${activeCity.name}, ${activeCity.country}` : 'Select a city on the globe'}
          className="pointer-events-auto w-full max-w-xl min-h-[54px] rounded-2xl bg-[#0c1626]/95 border border-white/12 px-4 py-2.5 flex items-center justify-between gap-3 text-left shadow-xl hover:border-emerald-500/40 active:scale-[0.99] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 disabled:opacity-70"
        >
          <div className="flex items-center gap-3 min-w-0">
            {/* Station count badge */}
            <div className="shrink-0 min-w-[36px] h-9 px-2 rounded-xl bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center">
              <span className="font-mono tabular-nums text-sm font-semibold text-emerald-300">
                {activeCity ? activeCity.stationCount : '0'}
              </span>
            </div>

            <div className="min-w-0">
              <div className="text-sm sm:text-[15px] font-semibold text-white truncate">
                {activeCity ? activeCity.name : 'Spin the globe to tune'}
              </div>
              <div className="text-xs text-slate-400 truncate">
                {activeCity
                  ? `${activeCity.country} · ${activeCity.stationCount} ${activeCity.stationCount === 1 ? 'station' : 'stations'}`
                  : 'Align a glowing green dot with the center reticle'}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <div className="text-right">
              <div className="font-mono tabular-nums text-sm font-medium text-slate-100">
                {localTime}
              </div>
              <div className="text-[11px] text-slate-400">Local</div>
            </div>
            <ChevronUp className="w-4 h-4 text-slate-400" />
          </div>
        </button>
      </div>
    </div>
  );
};
