import React, { useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Globe2, GripHorizontal, Heart, Play, Radio } from 'lucide-react';
import type { PlaybackStatus, RadioStation } from '../../types/radio';

interface FavoritesTabProps {
  favorites: RadioStation[];
  currentStation: RadioStation | null;
  playbackStatus: PlaybackStatus;
  onPlayStation: (station: RadioStation, queue?: RadioStation[]) => void;
  onFlyToStation: (station: RadioStation) => void;
  onRemoveFavorite: (station: RadioStation) => void;
  onReorderFavorites: (nextOrder: RadioStation[]) => void;
  onGoExplore: () => void;
}

export const FavoritesTab: React.FC<FavoritesTabProps> = ({
  favorites,
  currentStation,
  playbackStatus,
  onPlayStation,
  onFlyToStation,
  onRemoveFavorite,
  onReorderFavorites,
  onGoExplore,
}) => {
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const touchDragIdxRef = useRef<number | null>(null);

  const moveItem = (fromIdx: number, toIdx: number) => {
    if (fromIdx === toIdx || fromIdx < 0 || toIdx < 0 || toIdx >= favorites.length) return;
    const copy = [...favorites];
    const [moved] = copy.splice(fromIdx, 1);
    copy.splice(toIdx, 0, moved);
    onReorderFavorites(copy);
  };

  // Touch-friendly drag reorder via grip handle
  const handleGripTouchStart = (index: number) => {
    touchDragIdxRef.current = index;
    setDragIndex(index);
    setOverIndex(index);
  };

  const handleGripTouchMove = (e: React.TouchEvent) => {
    if (touchDragIdxRef.current === null || !listRef.current) return;
    const touchY = e.touches[0].clientY;
    const items = listRef.current.querySelectorAll<HTMLElement>('[data-fav-row]');
    for (let i = 0; i < items.length; i++) {
      const rect = items[i].getBoundingClientRect();
      if (touchY >= rect.top && touchY <= rect.bottom) {
        if (i !== overIndex) setOverIndex(i);
        break;
      }
    }
  };

  const handleGripTouchEnd = () => {
    const from = touchDragIdxRef.current;
    const to = overIndex;
    touchDragIdxRef.current = null;
    setDragIndex(null);
    setOverIndex(null);
    if (from !== null && to !== null && from !== to) {
      moveItem(from, to);
    }
  };

  return (
    <div className="h-full overflow-y-auto rw-scroll bg-[#060b14] pt-safe">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-5 pb-10">
        <div className="flex items-end justify-between gap-4 pb-4 border-b border-white/10">
          <div>
            <h1 className="text-xl sm:text-2xl font-semibold text-white tracking-tight">
              Favorites
            </h1>
            <p className="text-xs sm:text-sm text-slate-400 mt-1">
              {favorites.length === 0
                ? 'Save stations from any city to build your personal dial.'
                : `${favorites.length} saved ${favorites.length === 1 ? 'station' : 'stations'} · Drag ≡ to reorder`}
            </p>
          </div>
        </div>

        {favorites.length === 0 ? (
          <div className="mt-12 flex flex-col items-center justify-center text-center px-4">
            <div className="w-14 h-14 rounded-2xl bg-slate-900 border border-white/10 flex items-center justify-center text-emerald-400 mb-4">
              <Heart className="w-6 h-6" />
            </div>
            <h2 className="text-base font-semibold text-white">No saved stations yet</h2>
            <p className="text-sm text-slate-400 mt-1.5 max-w-sm">
              Spin the globe or explore curated playlists, then tap the heart icon on any station to keep it here offline.
            </p>
            <button
              type="button"
              onClick={onGoExplore}
              className="mt-5 min-h-[44px] px-5 rounded-xl bg-[#16a34a] hover:bg-[#15803d] text-sm font-medium text-white transition"
            >
              Explore the Globe
            </button>
          </div>
        ) : (
          <div ref={listRef} className="mt-4 space-y-2">
            {favorites.map((station, index) => {
              const isActive = currentStation?.id === station.id;
              const isPlaying = isActive && playbackStatus === 'playing';
              const isDragging = dragIndex === index;
              const isDropTarget = overIndex === index && dragIndex !== null && dragIndex !== index;

              return (
                <div
                  key={station.id}
                  data-fav-row={index}
                  draggable
                  onDragStart={() => {
                    setDragIndex(index);
                    setOverIndex(index);
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    if (overIndex !== index) setOverIndex(index);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (dragIndex !== null && dragIndex !== index) {
                      moveItem(dragIndex, index);
                    }
                    setDragIndex(null);
                    setOverIndex(null);
                  }}
                  onDragEnd={() => {
                    setDragIndex(null);
                    setOverIndex(null);
                  }}
                  className={`flex items-center gap-2 rounded-2xl border px-2.5 py-2 transition ${
                    isActive
                      ? 'bg-[#16a34a] border-emerald-400/50 text-white'
                      : 'bg-[#0b1322] border-white/10 text-slate-100 hover:border-white/20'
                  } ${isDragging ? 'opacity-60' : ''} ${
                    isDropTarget ? 'ring-2 ring-emerald-400' : ''
                  }`}
                >
                  {/* Drag grip handle (≡) */}
                  <div
                    onTouchStart={() => handleGripTouchStart(index)}
                    onTouchMove={handleGripTouchMove}
                    onTouchEnd={handleGripTouchEnd}
                    title="Drag to reorder"
                    className={`w-9 h-11 shrink-0 flex items-center justify-center cursor-grab active:cursor-grabbing touch-none ${
                      isActive ? 'text-white/80' : 'text-slate-500 hover:text-slate-300'
                    }`}
                  >
                    <GripHorizontal className="w-5 h-5" />
                  </div>

                  {/* Station play tap area */}
                  <button
                    type="button"
                    onClick={() => onPlayStation(station, favorites)}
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
                      <div
                        className={`text-xs truncate mt-0.5 ${
                          isActive ? 'text-emerald-50/90' : 'text-slate-400'
                        }`}
                      >
                        {station.city}, {station.country}
                        {station.bitrate > 0 ? ` · ${station.bitrate} kbps` : ''}
                      </div>
                    </div>
                  </button>

                  {/* Accessible reorder + fly + remove controls */}
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => moveItem(index, index - 1)}
                      disabled={index === 0}
                      aria-label={`Move ${station.name} up`}
                      className={`hidden sm:flex w-8 h-9 rounded-lg items-center justify-center disabled:opacity-25 transition ${
                        isActive ? 'text-white hover:bg-white/15' : 'text-slate-400 hover:text-white hover:bg-white/5'
                      }`}
                    >
                      <ArrowUp className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveItem(index, index + 1)}
                      disabled={index === favorites.length - 1}
                      aria-label={`Move ${station.name} down`}
                      className={`hidden sm:flex w-8 h-9 rounded-lg items-center justify-center disabled:opacity-25 transition ${
                        isActive ? 'text-white hover:bg-white/15' : 'text-slate-400 hover:text-white hover:bg-white/5'
                      }`}
                    >
                      <ArrowDown className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => onFlyToStation(station)}
                      title="Show on globe"
                      aria-label={`Show ${station.name} on globe`}
                      className={`w-10 h-10 rounded-full flex items-center justify-center transition ${
                        isActive ? 'text-white hover:bg-white/15' : 'text-slate-400 hover:text-emerald-300 hover:bg-white/5'
                      }`}
                    >
                      <Globe2 className="w-[17px] h-[17px]" />
                    </button>

                    <button
                      type="button"
                      onClick={() => onRemoveFavorite(station)}
                      aria-label={`Remove ${station.name} from favorites`}
                      className={`w-10 h-10 rounded-full flex items-center justify-center transition ${
                        isActive ? 'text-white hover:bg-white/15' : 'text-emerald-400 hover:bg-white/5'
                      }`}
                    >
                      <Heart className="w-[17px] h-[17px]" fill="currentColor" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
