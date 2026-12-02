import React, { useEffect, useState } from 'react';
import { ChevronDown, Heart, Play, Radio, X } from 'lucide-react';
import { getLocalTimeHHMM } from '../services/timeUtils';
import type { CityNode, PlaybackStatus, RadioStation } from '../types/radio';

interface CityStationSheetProps {
  city: CityNode | null;
  isOpen: boolean;
  currentStation: RadioStation | null;
  playbackStatus: PlaybackStatus;
  favoriteIds: Set<string>;
  onClose: () => void;
  onSelectStation: (station: RadioStation, city: CityNode) => void;
  onToggleFavorite: (station: RadioStation) => void;
}

const INITIAL_VISIBLE_STATIONS = 10;

export const CityStationSheet: React.FC<CityStationSheetProps> = ({
  city,
  isOpen,
  currentStation,
  playbackStatus,
  favoriteIds,
  onClose,
  onSelectStation,
  onToggleFavorite,
}) => {
  const [expanded, setExpanded] = useState(false);

  // Reset expand state when city changes or sheet closes
  useEffect(() => {
    setExpanded(false);
  }, [city?.id, isOpen]);

  // Escape key closes drawer cleanly
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !city) return null;

  const localTime = getLocalTimeHHMM(city.lat, city.lon, city.countryCode);
  const popularStations = city.stations.slice(0, Math.min(4, city.stations.length));
  const remainingStations = city.stations.slice(popularStations.length);
  const visibleRemaining = expanded
    ? remainingStations
    : remainingStations.slice(0, INITIAL_VISIBLE_STATIONS);
  const hiddenCount = remainingStations.length - visibleRemaining.length;

  const renderStationRow = (station: RadioStation) => {
    const isActive = currentStation?.id === station.id;
    const isPlaying = isActive && playbackStatus === 'playing';
    const isFav = favoriteIds.has(station.id);

    const metaParts: string[] = [];
    if (station.bitrate > 0) metaParts.push(`${station.bitrate} kbps`);
    if (station.codec && station.codec !== 'AUDIO') metaParts.push(station.codec);
    if (station.tags.length > 0) metaParts.push(station.tags.slice(0, 2).join(', '));

    return (
      <div
        key={station.id}
        className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl transition-colors ${
          isActive
            ? 'bg-[#16a34a] text-white'
            : 'hover:bg-white/[0.05] text-slate-100'
        }`}
      >
        <button
          type="button"
          onClick={() => onSelectStation(station, city)}
          className="flex-1 min-w-0 min-h-[44px] flex items-center gap-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 rounded-lg"
        >
          <div
            className={`w-9 h-9 rounded-lg shrink-0 flex items-center justify-center ${
              isActive ? 'bg-white/20 text-white' : 'bg-slate-800/90 text-emerald-400'
            }`}
          >
            {isPlaying ? (
              <div className="flex items-end gap-[2.5px] h-3.5" aria-hidden="true">
                <span className="w-[2.5px] h-full bg-white rounded-full rw-eq-bar-1" />
                <span className="w-[2.5px] h-full bg-white rounded-full rw-eq-bar-2" />
                <span className="w-[2.5px] h-full bg-white rounded-full rw-eq-bar-3" />
              </div>
            ) : isActive ? (
              <Radio className="w-4 h-4" />
            ) : (
              <Play className="w-4 h-4 ml-0.5" />
            )}
          </div>

          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold truncate">{station.name}</div>
            {metaParts.length > 0 && (
              <div
                className={`text-xs truncate mt-0.5 ${
                  isActive ? 'text-emerald-50/90' : 'text-slate-400'
                }`}
              >
                {metaParts.join(' · ')}
              </div>
            )}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onToggleFavorite(station)}
          aria-label={isFav ? `Remove ${station.name} from favorites` : `Save ${station.name} to favorites`}
          aria-pressed={isFav}
          className={`w-11 h-11 shrink-0 rounded-full flex items-center justify-center transition active:scale-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 ${
            isActive
              ? 'text-white hover:bg-white/15'
              : isFav
              ? 'text-emerald-400 hover:bg-white/5'
              : 'text-slate-400 hover:text-slate-200 hover:bg-white/5'
          }`}
        >
          <Heart className="w-[18px] h-[18px]" fill={isFav ? 'currentColor' : 'none'} />
        </button>
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-30 flex items-end justify-center bg-black/60 transition-opacity"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Stations in ${city.name}`}
    >
      <div
        className="w-full max-w-2xl max-h-[76vh] bg-[#0b1322] border-t border-x border-white/12 rounded-t-3xl shadow-2xl flex flex-col overflow-hidden mb-[124px] sm:mb-[128px]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drag handle */}
        <div className="pt-2.5 pb-1 flex justify-center">
          <div className="w-10 h-1 rounded-full bg-slate-600/80" />
        </div>

        {/* Sheet Header */}
        <div className="px-5 pt-2 pb-3.5 border-b border-white/10 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold text-white truncate">{city.name}</h2>
            <div className="flex items-center gap-2 text-xs text-slate-400 mt-0.5">
              <span className="truncate">{city.country}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums text-slate-300">{localTime}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {city.stationCount} {city.stationCount === 1 ? 'station' : 'stations'}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close station sheet"
            className="w-10 h-10 -mr-1.5 rounded-full text-slate-400 hover:text-white hover:bg-white/10 flex items-center justify-center transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Station List */}
        <div className="flex-1 overflow-y-auto rw-scroll px-3 py-3 space-y-4">
          <section>
            <h3 className="px-3 pb-1.5 text-xs font-semibold text-slate-400">
              Popular Stations
            </h3>
            <div className="space-y-1">
              {popularStations.map(renderStationRow)}
            </div>
          </section>

          {remainingStations.length > 0 && (
            <section>
              <h3 className="px-3 pb-1.5 text-xs font-semibold text-slate-400">
                All Stations in {city.name}
              </h3>
              <div className="space-y-1">
                {visibleRemaining.map(renderStationRow)}
              </div>

              {hiddenCount > 0 && (
                <button
                  type="button"
                  onClick={() => setExpanded(true)}
                  className="mt-2 w-full min-h-[44px] rounded-xl border border-white/10 bg-white/[0.03] hover:bg-white/[0.07] text-xs font-medium text-emerald-300 flex items-center justify-center gap-1.5 transition"
                >
                  <span>Show {hiddenCount} more stations</span>
                  <ChevronDown className="w-4 h-4" />
                </button>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
};
