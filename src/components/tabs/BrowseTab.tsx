import React, { useMemo, useState } from 'react';
import { ArrowLeft, Globe2, Heart, Loader2, Play, Radio } from 'lucide-react';
import { CURATED_PLAYLISTS, fetchPlaylistStationsOnline } from '../../services/radioApi';
import type { CityNode, PlaybackStatus, PlaylistDefinition, RadioStation } from '../../types/radio';

interface BrowseTabProps {
  stations: RadioStation[];
  cities: CityNode[];
  currentStation: RadioStation | null;
  playbackStatus: PlaybackStatus;
  favoriteIds: Set<string>;
  onPlayStation: (station: RadioStation, queue?: RadioStation[]) => void;
  onFlyToCity: (city: CityNode) => void;
  onFlyToStation: (station: RadioStation) => void;
  onToggleFavorite: (station: RadioStation) => void;
  onMergeStations: (incoming: RadioStation[]) => void;
}

function matchPlaylistLocal(playlist: PlaylistDefinition, stations: RadioStation[]): RadioStation[] {
  const results: RadioStation[] = [];
  for (const st of stations) {
    if (playlist.countryCodes && playlist.countryCodes.includes(st.countryCode)) {
      results.push(st);
      continue;
    }
    const haystack = `${st.name} ${st.city} ${st.country} ${st.tags.join(' ')} ${st.language}`.toLowerCase();
    if (playlist.keywords.some((kw) => haystack.includes(kw))) {
      results.push(st);
    }
  }
  const isHttpsPage = typeof window !== 'undefined' && window.location.protocol === 'https:';
  return results
    .sort((a, b) => {
      if (isHttpsPage) {
        const ah = a.url.startsWith('https://') ? 1 : 0;
        const bh = b.url.startsWith('https://') ? 1 : 0;
        if (ah !== bh) return bh - ah;
      }
      return b.votes - a.votes;
    })
    .slice(0, 60);
}

export const BrowseTab: React.FC<BrowseTabProps> = ({
  stations,
  cities,
  currentStation,
  playbackStatus,
  favoriteIds,
  onPlayStation,
  onFlyToCity,
  onFlyToStation,
  onToggleFavorite,
  onMergeStations,
}) => {
  const [selectedPlaylist, setSelectedPlaylist] = useState<PlaylistDefinition | null>(null);
  const [onlineExtras, setOnlineExtras] = useState<Record<string, RadioStation[]>>({});
  const [loadingPlaylistId, setLoadingPlaylistId] = useState<string | null>(null);

  const topCities = useMemo(() => cities.slice(0, 12), [cities]);

  const activePlaylistStations = useMemo(() => {
    if (!selectedPlaylist) return [];
    const local = matchPlaylistLocal(selectedPlaylist, stations);
    const extras = onlineExtras[selectedPlaylist.id] || [];
    const seen = new Set<string>();
    const combined: RadioStation[] = [];
    for (const st of [...local, ...extras]) {
      if (!seen.has(st.id)) {
        seen.add(st.id);
        combined.push(st);
      }
    }
    return combined.slice(0, 60);
  }, [selectedPlaylist, stations, onlineExtras]);

  const handleOpenPlaylist = async (playlist: PlaylistDefinition) => {
    setSelectedPlaylist(playlist);
    const localMatches = matchPlaylistLocal(playlist, stations);
    if (localMatches.length < 18 && !onlineExtras[playlist.id]) {
      setLoadingPlaylistId(playlist.id);
      try {
        const fetched = await fetchPlaylistStationsOnline(playlist);
        if (fetched.length > 0) {
          setOnlineExtras((prev) => ({ ...prev, [playlist.id]: fetched }));
          onMergeStations(fetched);
        }
      } catch {
        // Keep local matches if offline
      } finally {
        setLoadingPlaylistId(null);
      }
    }
  };

  if (selectedPlaylist) {
    const isLoading = loadingPlaylistId === selectedPlaylist.id;
    return (
      <div className="h-full overflow-y-auto rw-scroll bg-[#060b14] pt-safe">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 py-4 pb-10">
          <button
            type="button"
            onClick={() => setSelectedPlaylist(null)}
            className="inline-flex items-center gap-2 min-h-[44px] pr-3 text-sm font-medium text-emerald-400 hover:text-emerald-300 transition"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Browse</span>
          </button>

          <div className="mt-2 pb-4 border-b border-white/10 flex items-end justify-between gap-3">
            <div>
              <h1 className="text-xl sm:text-2xl font-semibold text-white tracking-tight">
                {selectedPlaylist.title}
              </h1>
              <p className="text-xs sm:text-sm text-slate-400 mt-1">
                {selectedPlaylist.subtitle}
              </p>
            </div>
            <div className="font-mono tabular-nums text-xs text-slate-400 shrink-0">
              {activePlaylistStations.length} stations
            </div>
          </div>

          {isLoading && (
            <div className="mt-4 flex items-center gap-2 text-xs text-emerald-300">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Fetching live {selectedPlaylist.title} broadcasts…</span>
            </div>
          )}

          {activePlaylistStations.length === 0 && !isLoading ? (
            <div className="mt-10 text-center text-sm text-slate-400">
              No stations matched in offline cache. Reconnect to fetch live streams for {selectedPlaylist.title}.
            </div>
          ) : (
            <div className="mt-4 space-y-1.5">
              {activePlaylistStations.map((station) => {
                const isActive = currentStation?.id === station.id;
                const isPlaying = isActive && playbackStatus === 'playing';
                const isFav = favoriteIds.has(station.id);

                return (
                  <div
                    key={station.id}
                    className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border transition ${
                      isActive
                        ? 'bg-[#16a34a] border-emerald-400/50 text-white'
                        : 'bg-[#0b1322] border-white/10 text-slate-100 hover:border-white/20'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onPlayStation(station, activePlaylistStations)}
                      className="flex-1 min-w-0 min-h-[44px] flex items-center gap-3 text-left"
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

                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onFlyToStation(station)}
                        aria-label={`Locate ${station.name} on globe`}
                        className={`w-10 h-10 rounded-full flex items-center justify-center transition ${
                          isActive ? 'text-white hover:bg-white/15' : 'text-slate-400 hover:text-emerald-300'
                        }`}
                      >
                        <Globe2 className="w-[17px] h-[17px]" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleFavorite(station)}
                        aria-label={isFav ? 'Remove favorite' : 'Add favorite'}
                        className={`w-10 h-10 rounded-full flex items-center justify-center transition ${
                          isActive ? 'text-white hover:bg-white/15' : isFav ? 'text-emerald-400' : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        <Heart className="w-[17px] h-[17px]" fill={isFav ? 'currentColor' : 'none'} />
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
  }

  return (
    <div className="h-full overflow-y-auto rw-scroll bg-[#060b14] pt-safe">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-5 pb-10 space-y-8">
        <div className="pb-4 border-b border-white/10">
          <h1 className="text-xl sm:text-2xl font-semibold text-white tracking-tight">
            Browse
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            Curated live radio collections and top broadcasting hubs worldwide
          </p>
        </div>

        {/* Curated Playlists */}
        <section>
          <h2 className="text-sm font-semibold text-slate-300 mb-3">
            Curated Playlists
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {CURATED_PLAYLISTS.map((pl) => {
              const localCount = matchPlaylistLocal(pl, stations).length;
              return (
                <button
                  key={pl.id}
                  type="button"
                  onClick={() => handleOpenPlaylist(pl)}
                  className="group relative overflow-hidden rounded-2xl bg-[#0b1322] border border-white/10 hover:border-emerald-400/45 p-4 text-left transition active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
                >
                  {/* Subtle top radial accent glow */}
                  <div
                    className="pointer-events-none absolute -top-12 -right-12 w-28 h-28 rounded-full opacity-20 group-hover:opacity-30 transition-opacity"
                    style={{ background: `radial-gradient(circle, ${pl.accent}, transparent 70%)` }}
                  />
                  <div className="relative flex flex-col justify-between min-h-[84px]">
                    <div>
                      <div className="text-base font-semibold text-white group-hover:text-emerald-300 transition-colors">
                        {pl.title}
                      </div>
                      <p className="text-xs text-slate-400 mt-1 line-clamp-2">
                        {pl.subtitle}
                      </p>
                    </div>
                    <div className="mt-3 text-xs text-slate-400 font-mono tabular-nums">
                      {localCount > 0 ? `${localCount}+ live stations` : 'Tap to load live stations'}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Top Global Radio Cities */}
        {topCities.length > 0 && (
          <section>
            <h2 className="text-sm font-semibold text-slate-300 mb-3">
              Popular Broadcasting Cities
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {topCities.map((city) => (
                <button
                  key={city.id}
                  type="button"
                  onClick={() => onFlyToCity(city)}
                  className="min-h-[56px] rounded-xl bg-[#0b1322] border border-white/10 hover:border-emerald-500/40 px-4 py-2.5 flex items-center justify-between gap-3 text-left transition"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-white truncate">{city.name}</div>
                    <div className="text-xs text-slate-400 truncate">{city.country}</div>
                  </div>
                  <div className="shrink-0 font-mono tabular-nums text-xs text-emerald-400">
                    {city.stationCount} live
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
};
