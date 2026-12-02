import React, { useState } from 'react';
import { Loader2, Moon, Pause, Play, Radio, SkipForward, Square } from 'lucide-react';
import { formatCountdown } from '../services/timeUtils';
import type { PlaybackStatus, RadioStation, SleepTimerMinutes } from '../types/radio';

interface MiniPlayerProps {
  station: RadioStation | null;
  status: PlaybackStatus;
  errorMessage: string | null;
  sleepMinutes: SleepTimerMinutes;
  sleepSecondsLeft: number;
  onTogglePlay: () => void;
  onStop: () => void;
  onNextStation: () => void;
  onSelectSleepTimer: (minutes: SleepTimerMinutes) => void;
  onTapStationInfo: () => void;
}

const SLEEP_OPTIONS: SleepTimerMinutes[] = [0, 15, 30, 60];

export const MiniPlayer: React.FC<MiniPlayerProps> = ({
  station,
  status,
  errorMessage,
  sleepMinutes,
  sleepSecondsLeft,
  onTogglePlay,
  onStop,
  onNextStation,
  onSelectSleepTimer,
  onTapStationInfo,
}) => {
  const [showSleepMenu, setShowSleepMenu] = useState(false);

  const isPlaying = status === 'playing';
  const isTuning = status === 'tuning';
  const isError = status === 'error';

  return (
    <div className="relative z-40 bg-[#0a1220] border-t border-white/10 px-3 sm:px-5 h-[66px] flex items-center justify-between gap-2">
      {/* Sleep timer popover */}
      {showSleepMenu && (
        <>
          <div
            className="fixed inset-0 z-40"
            onClick={() => setShowSleepMenu(false)}
          />
          <div className="absolute right-14 sm:right-24 bottom-[74px] z-50 w-44 rounded-2xl bg-[#0f1a2d] border border-white/15 p-2 shadow-2xl">
            <div className="px-2.5 py-1.5 text-xs font-semibold text-slate-300">
              Sleep Timer
            </div>
            <div className="grid grid-cols-2 gap-1 mt-1">
              {SLEEP_OPTIONS.map((mins) => {
                const active = sleepMinutes === mins;
                return (
                  <button
                    key={mins}
                    type="button"
                    onClick={() => {
                      onSelectSleepTimer(mins);
                      setShowSleepMenu(false);
                    }}
                    className={`min-h-[38px] rounded-xl text-xs font-medium transition ${
                      active
                        ? 'bg-[#16a34a] text-white'
                        : 'bg-white/[0.04] text-slate-300 hover:bg-white/[0.1]'
                    }`}
                  >
                    {mins === 0 ? 'Off' : `${mins} min`}
                  </button>
                );
              })}
            </div>
          </div>
        </>
      )}

      {/* Left: Equalizer + Station Title & Location */}
      <button
        type="button"
        onClick={onTapStationInfo}
        disabled={!station}
        className="flex-1 min-w-0 min-h-[44px] flex items-center gap-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 rounded-lg"
      >
        <div
          className={`w-10 h-10 rounded-xl shrink-0 flex items-center justify-center border ${
            isPlaying
              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-400'
              : isError
              ? 'bg-rose-500/15 border-rose-500/35 text-rose-400'
              : 'bg-slate-800/80 border-white/10 text-slate-400'
          }`}
        >
          {isTuning ? (
            <Loader2 className="w-[18px] h-[18px] animate-spin text-emerald-400" />
          ) : isPlaying ? (
            <div className="flex items-end gap-[2.5px] h-4" aria-hidden="true">
              <span className="w-[2.5px] h-full bg-emerald-400 rounded-full rw-eq-bar-1" />
              <span className="w-[2.5px] h-full bg-emerald-400 rounded-full rw-eq-bar-2" />
              <span className="w-[2.5px] h-full bg-emerald-400 rounded-full rw-eq-bar-3" />
            </div>
          ) : (
            <Radio className="w-[18px] h-[18px]" />
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="text-sm font-semibold text-white truncate">
            {station ? station.name : 'No station tuned'}
          </div>
          <div
            className={`text-xs truncate ${
              isError ? 'text-rose-300' : isTuning ? 'text-emerald-300' : 'text-slate-400'
            }`}
          >
            {isError && errorMessage
              ? errorMessage
              : isTuning
              ? 'Tuning live stream…'
              : station
              ? `${station.city}, ${station.country}`
              : 'Select a glowing city on the globe'}
          </div>
        </div>
      </button>

      {/* Right: Sleep Timer, Stop, Play/Pause, Next */}
      <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
        {/* Sleep timer */}
        <button
          type="button"
          onClick={() => setShowSleepMenu((v) => !v)}
          title="Sleep timer"
          aria-label="Sleep timer"
          className={`h-11 px-2.5 rounded-xl flex items-center gap-1.5 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
            sleepMinutes > 0
              ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/35'
              : 'text-slate-400 hover:text-white hover:bg-white/[0.06]'
          }`}
        >
          <Moon className="w-4 h-4" />
          {sleepMinutes > 0 && (
            <span className="font-mono tabular-nums text-[11px]">
              {formatCountdown(sleepSecondsLeft)}
            </span>
          )}
        </button>

        {/* Stop button (visible when active so user can fully release stream) */}
        {(isPlaying || isTuning) && (
          <button
            type="button"
            onClick={onStop}
            title="Stop playback"
            aria-label="Stop playback"
            className="hidden sm:flex w-10 h-10 rounded-full text-slate-300 hover:text-white hover:bg-white/10 items-center justify-center transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
          >
            <Square className="w-3.5 h-3.5 fill-current" />
          </button>
        )}

        {/* Play / Pause primary CTA */}
        <button
          type="button"
          onClick={onTogglePlay}
          disabled={!station}
          aria-label={isPlaying || isTuning ? 'Pause stream' : 'Play stream'}
          className="w-11 h-11 rounded-full bg-[#16a34a] hover:bg-[#15803d] active:scale-95 disabled:opacity-45 text-white flex items-center justify-center shadow-md transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
        >
          {isPlaying || isTuning ? (
            <Pause className="w-5 h-5 fill-current" />
          ) : (
            <Play className="w-5 h-5 fill-current ml-0.5" />
          )}
        </button>

        {/* Next Station (⏭) */}
        <button
          type="button"
          onClick={onNextStation}
          disabled={!station}
          title="Next station"
          aria-label="Next station"
          className="w-11 h-11 rounded-full text-slate-200 hover:text-white hover:bg-white/[0.08] active:scale-95 disabled:opacity-40 flex items-center justify-center transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
        >
          <SkipForward className="w-[19px] h-[19px]" />
        </button>
      </div>
    </div>
  );
};
