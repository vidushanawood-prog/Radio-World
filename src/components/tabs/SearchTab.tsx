import React, { useEffect, useMemo, useState } from 'react';
import { Globe2, Heart, Loader2, MapPin, Play, Radio, Search, X } from 'lucide-react';
import { searchStationsOnline } from '../../services/radioApi';
import type { CityNode, PlaybackStatus, RadioStation } from '../../types/radio';

interface SearchTabProps {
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

type FilterMode = 'all' | 'stations' | 'cities' | 'countries';

export const SearchTab: React.FC<SearchTabProps> = ({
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
  const [rawQuery, setRawQuery] = useState('');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<FilterMode>('all');
  const [visibleLimit, setVisibleLimit] = useState(40);
  const [onlineResults, setOnlineResults] = useState<RadioStation[]>([]);
  const [isSearchingOnline, setIsSearchingOnline] = useState(false);

  // Light 120ms debounce so typing never stutters on mobile
  useEffect(() => {
    const id = window.setTimeout(() => {
      setQuery(rawQuery.trim().toLowerCase());
      setVisibleLimit(40);
      setOnlineResults([]);
    }, 120);
    return () => window.clearTimeout(id);
  }, [rawQuery]);

  // Unique country summaries computed once per station cache
  const countriesList = useMemo(() => {
    const map = new Map<string, { country: string; code: string; count: number; sampleCity: CityNode | null }>();
    for (const c of cities) {
      const existing = map.get(c.country);
      if (existing) {
        existing.count += c.stationCount;
      } else {
        map.set(c.country, {
          country: c.country,
          code: c.countryCode,
          count: c.stationCount,
          sampleCity: c,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  }, [cities]);

  const matchedCities = useMemo(() => {
    if (!query) return cities.slice(0, 8);
    return cities
      .filter((c) => c.name.toLowerCase().includes(query) || c.country.toLowerCase().includes(query))
      .slice(0, 24);
  }, [cities, query]);

  const matchedCountries = useMemo(() => {
    if (!query) return countriesList.slice(0, 8);
    return countriesList
      .filter((c) => c.country.toLowerCase().includes(query) || c.code.toLowerCase() === query)
      .slice(0, 24);
  }, [countriesList, query]);

  const matchedStations = useMemo(() => {
    if (!query) return stations.slice(0, 20);
    const local: RadioStation[] = [];
    for (let i = 0; i < stations.length; i++) {
      const st = stations[i];
      if (
        st.name.toLowerCase().includes(query) ||
        st.city.toLowerCase().includes(query) ||
        st.country.toLowerCase().includes(query) ||
        st.tags.some((t) => t.includes(query))
      ) {
        local.push(st);
        if (local.length >= 160) break;
      }
    }
    if (onlineResults.length === 0) return local;
    const seen = new Set(local.map((s) => s.id));
    const merged = [...local];
    for (const st of onlineResults) {
      if (!seen.has(st.id)) {
        seen.add(st.id);
        merged.push(st);
      }
    }
    return merged;
  }, [stations, query, onlineResults]);

  const handleNetworkSearch = async () => {
    if (query.length < 2) return;
    setIsSearchingOnline(true);
    try {
      const fetched = await searchStationsOnline(query);
      setOnlineResults(fetched);
      if (fetched.length > 0) {
        onMergeStations(fetched);
      }
    } catch {
      // Offline fallback handled cleanly
    } finally {
      setIsSearchingOnline(false);
    }
  };

  return (
    <div className="h-full flex flex-col bg-[#060b14] pt-safe">
      {/* Sticky Search Header */}
      <div className="shrink-0 max-w-4xl w-full mx-auto px-4 sm:px-6 pt-4 pb-3 border-b border-white/10">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={rawQuery}
            onChange={(e) => setRawQuery(e.target.value)}
            placeholder="Search cities, countries, stations, or genres…"
            aria-label="Search radio stations, cities, and countries"
            className="w-full h-11 pl-10 pr-10 rounded-xl bg-[#0c1626] border border-white/12 text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-emerald-400 focus:ring-1 focus:ring-emerald-400"
          />
          {rawQuery && (
            <button
              type="button"
              onClick={() => setRawQuery('')}
              aria-label="Clear search"
              className="w-9 h-9 absolute right-1 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Interactive segmented filter tabs */}
        <div className="mt-3 flex items-center gap-1 p-1 bg-[#0b1322] rounded-xl border border-white/10">
          {(['all', 'stations', 'cities', 'countries'] as FilterMode[]).map((mode) => {
            const active = filter === mode;
            const label = mode.charAt(0).toUpperCase() + mode.slice(1);
            return (
              <button
                key={mode}
                type="button"
                onClick={() => setFilter(mode)}
                className={`flex-1 min-h-[36px] text-xs font-medium rounded-lg transition whitespace-nowrap ${
                  active
                    ? 'bg-[#16a34a] text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Results Scroll Area */}
      <div className="flex-1 overflow-y-auto rw-scroll">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 py-4 pb-10 space-y-6">
          {/* Cities section */}
          {(filter === 'all' || filter === 'cities') && matchedCities.length > 0 && (
            <section>
              <h2 className="text-xs font-semibold text-slate-400 mb-2">
                {query ? `Cities (${matchedCities.length})` : 'Featured Cities'}
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {matchedCities.slice(0, filter === 'cities' ? 24 : 6).map((city) => (
                  <button
                    key={city.id}
                    type="button"
                    onClick={() => onFlyToCity(city)}
                    className="min-h-[52px] rounded-xl bg-[#0b1322] border border-white/10 hover:border-emerald-500/40 px-3.5 py-2 flex items-center justify-between gap-3 text-left transition"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <MapPin className="w-4 h-4 text-emerald-400 shrink-0" />
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-white truncate">{city.name}</div>
                        <div className="text-xs text-slate-400 truncate">{city.country}</div>
                      </div>
                    </div>
                    <span className="font-mono tabular-nums text-xs text-emerald-300 shrink-0">
                      {city.stationCount}
                    </span>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Countries section */}
          {(filter === 'all' || filter === 'countries') && matchedCountries.length > 0 && (
            <section>
              <h2 className="text-xs font-semibold text-slate-400 mb-2">
                {query ? `Countries (${matchedCountries.length})` : 'Top Countries'}
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {matchedCountries.slice(0, filter === 'countries' ? 24 : 6).map((c) => (
                  <button
                    key={c.country}
                    type="button"
                    onClick={() => {
                      if (c.sampleCity) onFlyToCity(c.sampleCity);
                    }}
                    className="min-h-[48px] rounded-xl bg-[#0b1322] border border-white/10 hover:border-emerald-500/40 px-3 py-2 flex items-center justify-between gap-2 text-left transition"
                  >
                    <span className="text-xs sm:text-sm font-medium text-white truncate">
                      {c.country}
                    </span>
                    <span className="font-mono tabular-nums text-xs text-slate-400 shrink-0">
                      {c.count}
                    </span>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Stations section */}
          {(filter === 'all' || filter === 'stations') && (
            <section>
              <div className="flex items-center justify-between gap-2 mb-2">
                <h2 className="text-xs font-semibold text-slate-400">
                  {query ? `Stations (${matchedStations.length})` : 'Popular Stations'}
                </h2>
                {query.length >= 2 && (
                  <button
                    type="button"
                    onClick={handleNetworkSearch}
                    disabled={isSearchingOnline}
                    className="text-xs font-medium text-emerald-400 hover:text-emerald-300 inline-flex items-center gap-1.5"
                  >
                    {isSearchingOnline && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>Search full global directory</span>
                  </button>
                )}
              </div>

              {matchedStations.length === 0 ? (
                <div className="rounded-2xl border border-white/10 bg-[#0b1322] p-6 text-center">
                  <p className="text-sm text-slate-300">No cached stations matched &ldquo;{rawQuery}&rdquo;.</p>
                  <button
                    type="button"
                    onClick={handleNetworkSearch}
                    disabled={isSearchingOnline || query.length < 2}
                    className="mt-3 min-h-[42px] px-4 rounded-xl bg-[#16a34a] hover:bg-[#15803d] text-xs font-medium text-white transition"
                  >
                    {isSearchingOnline ? 'Searching live directory…' : 'Search Radio Browser Online'}
                  </button>
                </div>
              ) : (
                <div className="space-y-1.5">
                  {matchedStations.slice(0, visibleLimit).map((station) => {
                    const isActive = currentStation?.id === station.id;
                    const isPlaying = isActive && playbackStatus === 'playing';
                    const isFav = favoriteIds.has(station.id);

                    return (
                      <div
                        key={station.id}
                        className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border transition ${
                          isActive
                            ? 'bg-[#16a34a] border-emerald-400/50 text-white'
                            : 'bg-[#0b1322] border-white/10 text-slate-100 hover:border-white/20'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => onPlayStation(station, matchedStations)}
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
                              {station.tags.length > 0 ? ` · ${station.tags.slice(0, 2).join(', ')}` : ''}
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

                  {matchedStations.length > visibleLimit && (
                    <button
                      type="button"
                      onClick={() => setVisibleLimit((v) => v + 40)}
                      className="mt-2 w-full min-h-[44px] rounded-xl border border-white/10 bg-white/[0.03] hover:bg-white/[0.07] text-xs font-medium text-emerald-300 transition"
                    >
                      Show more results ({matchedStations.length - visibleLimit} remaining)
                    </button>
                  )}
                </div>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
};
