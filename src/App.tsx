import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, WifiOff } from 'lucide-react';
import { GlobeViewport, type GlobeHandle } from './components/GlobeViewport';
import { ExploreOverlay } from './components/ExploreOverlay';
import { CityStationSheet } from './components/CityStationSheet';
import { MiniPlayer } from './components/MiniPlayer';
import { BottomNav } from './components/BottomNav';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { radioAudioEngine } from './services/audioEngine';
import {
  clearStationCache,
  getCachedStations,
  isCacheFresh,
  saveCachedStations,
} from './services/cacheDb';
import {
  FALLBACK_STATIONS,
  clusterStationsIntoCities,
  fetchStationBatch,
  fetchStationsChunked,
  findNearestCity,
  mergeStationLists,
} from './services/radioApi';
import type {
  AppSettings,
  CityNode,
  PlaybackStatus,
  RadioStation,
  SleepTimerMinutes,
  TabId,
} from './types/radio';

// Lazy-load secondary tabs only when opened (strict mobile RAM/DOM discipline)
const FavoritesTab = lazy(() =>
  import('./components/tabs/FavoritesTab').then((m) => ({ default: m.FavoritesTab }))
);
const BrowseTab = lazy(() =>
  import('./components/tabs/BrowseTab').then((m) => ({ default: m.BrowseTab }))
);
const SearchTab = lazy(() =>
  import('./components/tabs/SearchTab').then((m) => ({ default: m.SearchTab }))
);
const SettingsTab = lazy(() =>
  import('./components/tabs/SettingsTab').then((m) => ({ default: m.SettingsTab }))
);

const LS_FAVORITES_KEY = 'rw_favorites_v1';
const LS_SETTINGS_KEY = 'rw_settings_v1';
const INITIAL_BATCH_LIMIT = 20000;
const CHUNK_SIZE = 4000;

function loadInitialSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(LS_SETTINGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AppSettings>;
      return {
        tuningSound: parsed.tuningSound ?? true,
        liteGlobeMode: parsed.liteGlobeMode ?? false,
        autoRetry: parsed.autoRetry ?? true,
      };
    }
  } catch {
    // Ignore storage errors
  }
  // Auto-enable Lite Globe Mode on low-RAM mobile devices (<= 3 GB) for guaranteed 60fps
  const devMem = (navigator as unknown as { deviceMemory?: number }).deviceMemory;
  return {
    tuningSound: true,
    liteGlobeMode: typeof devMem === 'number' && devMem <= 3,
    autoRetry: true,
  };
}

function loadInitialFavorites(): RadioStation[] {
  try {
    const raw = localStorage.getItem(LS_FAVORITES_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as RadioStation[];
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // Ignore storage errors
  }
  return [];
}

function parseShareHash(): { lat: number; lon: number; stationId: string } | null {
  try {
    const hash = window.location.hash.replace(/^#/, '').trim();
    if (!hash) return null;
    const parts = hash.split(',');
    if (parts.length < 2) return null;
    const lat = Number(parts[0]);
    const lon = Number(parts[1]);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
    const stationId = parts.slice(2).join(',').trim();
    return { lat, lon, stationId };
  } catch {
    return null;
  }
}

export default function App() {
  const isOnline = useOnlineStatus();
  const globeRef = useRef<GlobeHandle | null>(null);

  const [activeTab, setActiveTab] = useState<TabId>('explore');
  const [stations, setStations] = useState<RadioStation[]>([]);
  const [loadedOffset, setLoadedOffset] = useState<number>(INITIAL_BATCH_LIMIT);
  const [isLoadingStations, setIsLoadingStations] = useState<boolean>(true);
  const [syncLabel, setSyncLabel] = useState<string | null>(null);
  const [isLoadingMore, setIsLoadingMore] = useState<boolean>(false);

  const [settings, setSettings] = useState<AppSettings>(loadInitialSettings);
  const [favorites, setFavorites] = useState<RadioStation[]>(loadInitialFavorites);

  const [activeCity, setActiveCity] = useState<CityNode | null>(null);
  const [isCitySheetOpen, setIsCitySheetOpen] = useState(false);
  const [isGlobeLocked, setIsGlobeLocked] = useState(false);
  const [isLocating, setIsLocating] = useState(false);

  const [currentStation, setCurrentStation] = useState<RadioStation | null>(null);
  const [playQueue, setPlayQueue] = useState<RadioStation[]>([]);
  const [playbackStatus, setPlaybackStatus] = useState<PlaybackStatus>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [sleepMinutes, setSleepMinutes] = useState<SleepTimerMinutes>(0);
  const [sleepSecondsLeft, setSleepSecondsLeft] = useState<number>(0);

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  // Track refs for async audio fallback callbacks
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const currentStationRef = useRef(currentStation);
  currentStationRef.current = currentStation;
  const playQueueRef = useRef(playQueue);
  playQueueRef.current = playQueue;
  const playbackStatusRef = useRef(playbackStatus);
  playbackStatusRef.current = playbackStatus;
  const fallbackAttemptRef = useRef(0);
  const hasAppliedInitialFocusRef = useRef(false);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
    }, 2800);
  }, []);

  // Cluster stations into GPU-safe compact city nodes (tight 0.18° grid)
  const cities = useMemo(() => {
    const cap = settings.liteGlobeMode ? 1400 : 3200;
    return clusterStationsIntoCities(stations, cap);
  }, [stations, settings.liteGlobeMode]);

  const favoriteIds = useMemo(() => new Set(favorites.map((s) => s.id)), [favorites]);

  // Persist settings & favorites in localStorage
  useEffect(() => {
    try {
      localStorage.setItem(LS_SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // Ignore
    }
  }, [settings]);

  useEffect(() => {
    try {
      localStorage.setItem(LS_FAVORITES_KEY, JSON.stringify(favorites));
    } catch {
      // Ignore
    }
  }, [favorites]);

  // Core playback launcher
  const playStation = useCallback((station: RadioStation, queue?: RadioStation[], resetRetries = true) => {
    if (resetRetries) {
      fallbackAttemptRef.current = 0;
    }
    setCurrentStation(station);
    setErrorMessage(null);
    if (queue && queue.length > 0) {
      setPlayQueue(queue);
    }
    void radioAudioEngine.playStation(station, settingsRef.current.tuningSound);
  }, []);

  const handleStopPlayback = useCallback(() => {
    fallbackAttemptRef.current = 0;
    radioAudioEngine.stop();
    setErrorMessage(null);
  }, []);

  const handleNextStation = useCallback(() => {
    const current = currentStationRef.current;
    const queue = playQueueRef.current.length > 0 ? playQueueRef.current : activeCity?.stations || [];
    if (queue.length === 0) return;

    const idx = current ? queue.findIndex((s) => s.id === current.id) : -1;
    const next = queue[(idx + 1) % queue.length];
    if (next) {
      playStation(next, queue, true);
    }
  }, [activeCity?.stations, playStation]);

  const handleTogglePlay = useCallback(() => {
    const st = currentStationRef.current;
    if (!st) return;
    if (playbackStatusRef.current === 'playing' || playbackStatusRef.current === 'tuning') {
      handleStopPlayback();
    } else {
      playStation(st, undefined, true);
    }
  }, [handleStopPlayback, playStation]);

  // Wire audio engine status + safe auto-fallback on stream error
  useEffect(() => {
    radioAudioEngine.setListeners(
      (status, errMsg) => {
        setPlaybackStatus(status);
        if (status === 'playing') {
          fallbackAttemptRef.current = 0;
          setErrorMessage(null);
        } else if (errMsg) {
          setErrorMessage(errMsg);
        }
      },
      () => {
        if (!settingsRef.current.autoRetry) return;
        const queue = playQueueRef.current;
        const current = currentStationRef.current;
        if (!current || queue.length <= 1) return;
        if (fallbackAttemptRef.current >= 3) {
          setErrorMessage('Stream unavailable · Tap Next to skip');
          return;
        }
        fallbackAttemptRef.current += 1;
        const idx = queue.findIndex((s) => s.id === current.id);
        const next = queue[(idx + 1) % queue.length];
        if (next && next.id !== current.id) {
          showToast(`Stream offline — tuning ${next.name}`);
          playStation(next, queue, false);
        }
      }
    );

    radioAudioEngine.setMediaSessionHandlers({
      onPlay: () => {
        if (currentStationRef.current) {
          playStation(currentStationRef.current, undefined, true);
        }
      },
      onPause: handleStopPlayback,
      onNext: handleNextStation,
    });

    return () => {
      radioAudioEngine.dispose();
    };
  }, [handleNextStation, handleStopPlayback, playStation, showToast]);

  // Sleep timer countdown
  useEffect(() => {
    if (sleepMinutes === 0) {
      setSleepSecondsLeft(0);
      return;
    }
    const id = window.setInterval(() => {
      setSleepSecondsLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(id);
          setSleepMinutes(0);
          handleStopPlayback();
          showToast('Sleep timer ended — playback stopped');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [sleepMinutes, handleStopPlayback, showToast]);

  const handleSelectSleepTimer = useCallback(
    (minutes: SleepTimerMinutes) => {
      setSleepMinutes(minutes);
      setSleepSecondsLeft(minutes * 60);
      showToast(minutes === 0 ? 'Sleep timer off' : `Sleep timer set for ${minutes} min`);
    },
    [showToast]
  );

  // Progressive chunked station loading (up to 20,000 geo-tagged stations) with IndexedDB cache
  const bootstrapStations = useCallback(async (forceRefresh = false) => {
    setIsLoadingStations(true);
    let cachedUsed = false;

    if (!forceRefresh) {
      const cached = await getCachedStations();
      if (cached && cached.stations.length > 0) {
        setStations(cached.stations);
        setLoadedOffset(cached.loadedLimit || INITIAL_BATCH_LIMIT);
        cachedUsed = true;
        if (isCacheFresh(cached)) {
          setIsLoadingStations(false);
          setSyncLabel(null);
          return;
        }
      }
    }

    try {
      setSyncLabel('Syncing global stations…');
      const { stations: fresh, mirror, loadedRaw } = await fetchStationsChunked({
        targetLimit: INITIAL_BATCH_LIMIT,
        chunkSize: CHUNK_SIZE,
        startOffset: 0,
        onChunk: (accumulated, fetchedRaw, target) => {
          if (accumulated.length > 0) {
            setStations(accumulated);
            setIsLoadingStations(false);
          }
          if (fetchedRaw < target) {
            setSyncLabel(`Syncing ${accumulated.length.toLocaleString()} stations…`);
          }
        },
      });

      if (fresh.length > 0) {
        setStations(fresh);
        setLoadedOffset(loadedRaw || INITIAL_BATCH_LIMIT);
        void saveCachedStations({
          stations: fresh,
          timestamp: Date.now(),
          loadedLimit: loadedRaw || INITIAL_BATCH_LIMIT,
          mirrorUsed: mirror,
        });
      } else if (!cachedUsed) {
        setStations(FALLBACK_STATIONS);
      }
    } catch {
      if (!cachedUsed) {
        setStations(FALLBACK_STATIONS);
        showToast('Using offline starter stations');
      }
    } finally {
      setIsLoadingStations(false);
      setSyncLabel(null);
    }
  }, [showToast]);

  useEffect(() => {
    void bootstrapStations(false);
  }, [bootstrapStations]);

  // Apply initial focus once cities load (honoring #lat,lon,stationId share link if present)
  useEffect(() => {
    if (cities.length === 0 || hasAppliedInitialFocusRef.current) return;
    hasAppliedInitialFocusRef.current = true;

    const shared = parseShareHash();
    if (shared) {
      const { city } = findNearestCity(shared.lat, shared.lon, cities);
      if (city) {
        setActiveCity(city);
        const exactStation =
          city.stations.find((s) => s.id === shared.stationId) ||
          stations.find((s) => s.id === shared.stationId) ||
          city.stations[0];
        if (exactStation) {
          setCurrentStation(exactStation);
          setPlayQueue(city.stations);
        }
        globeRef.current?.flyTo(city.lat, city.lon, 2.1);
        return;
      }
    }

    // Default initial city near Colombo / South Asia or top global broadcasting hub
    const colombo = cities.find((c) => c.countryCode === 'LK') || cities[0];
    if (colombo) {
      setActiveCity(colombo);
      setCurrentStation(colombo.stations[0] || null);
      setPlayQueue(colombo.stations);
      globeRef.current?.flyTo(colombo.lat, colombo.lon, 2.35);
    }
  }, [cities, stations]);

  // Keep activeCity updated if station batch grows
  useEffect(() => {
    if (!activeCity || cities.length === 0) return;
    const updated = cities.find((c) => c.id === activeCity.id);
    if (updated && updated.stationCount !== activeCity.stationCount) {
      setActiveCity(updated);
    }
  }, [cities, activeCity]);

  // Globe city snap / tap handler
  const handleCitySnap = useCallback(
    (city: CityNode, source: 'drag' | 'tap') => {
      setActiveCity(city);
      const topStation = city.stations[0];
      if (!topStation) return;

      const shouldAutoTune =
        source === 'tap' ||
        playbackStatusRef.current === 'playing' ||
        playbackStatusRef.current === 'tuning';

      if (shouldAutoTune) {
        playStation(topStation, city.stations, true);
      } else {
        setCurrentStation(topStation);
        setPlayQueue(city.stations);
      }
    },
    [playStation]
  );

  // Right-side Floating Action 1: Share (#lat,lon,stationId)
  const handleShare = useCallback(async () => {
    const city = activeCity;
    const st = currentStation;
    const lat = (st?.lat ?? city?.lat ?? 6.9271).toFixed(4);
    const lon = (st?.lon ?? city?.lon ?? 79.8612).toFixed(4);
    const hash = `#${lat},${lon},${st?.id ?? ''}`;
    const url = `${window.location.origin}${window.location.pathname}${hash}`;

    try {
      window.history.replaceState(null, '', hash);
    } catch {
      // Ignore history restriction
    }

    const shareText = st
      ? `Listening to ${st.name} (${st.city}, ${st.country}) on Radio World`
      : 'Explore live global radio on Radio World';

    if (navigator.share) {
      try {
        await navigator.share({
          title: 'Radio World',
          text: shareText,
          url,
        });
        return;
      } catch {
        // User cancelled or share unsupported -> fallback to clipboard
      }
    }

    try {
      await navigator.clipboard.writeText(url);
      showToast('Direct station link copied');
    } catch {
      showToast('Link updated in address bar');
    }
  }, [activeCity, currentStation, showToast]);

  // Right-side Floating Action 2: My Location (GPS)
  const handleMyLocation = useCallback(() => {
    if (!('geolocation' in navigator)) {
      showToast('GPS is not supported on this browser');
      return;
    }
    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setIsLocating(false);
        const { latitude, longitude } = pos.coords;
        const { city } = findNearestCity(latitude, longitude, cities);
        if (city) {
          setActiveCity(city);
          globeRef.current?.flyTo(city.lat, city.lon, 1.45);
          if (city.stations[0]) {
            playStation(city.stations[0], city.stations, true);
          }
          showToast(`Tuned near you: ${city.name}, ${city.country}`);
        } else {
          globeRef.current?.flyTo(latitude, longitude, 1.48);
        }
      },
      () => {
        setIsLocating(false);
        showToast('Location permission denied');
      },
      { enableHighAccuracy: false, timeout: 9000, maximumAge: 60000 }
    );
  }, [cities, playStation, showToast]);

  // Right-side Floating Action 3: Lock / Unlock Globe Rotation
  const handleToggleLock = useCallback(() => {
    setIsGlobeLocked((prev) => {
      const next = !prev;
      showToast(next ? 'Globe rotation locked' : 'Globe rotation unlocked');
      return next;
    });
  }, [showToast]);

  // Right-side Floating Action 4: Fly Somewhere Extraordinary (Hot Air Balloon)
  const handleFlyRandom = useCallback(() => {
    if (cities.length === 0) return;
    const candidates = cities.filter((c) => c.id !== activeCity?.id && c.stationCount >= 2);
    const pool = candidates.length > 0 ? candidates : cities;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    if (!pick) return;

    setActiveCity(pick);
    globeRef.current?.flyTo(pick.lat, pick.lon, 1.58);
    const st = pick.stations[Math.floor(Math.random() * Math.min(3, pick.stations.length))] || pick.stations[0];
    if (st) {
      playStation(st, pick.stations, true);
    }
    showToast(`Flying to ${pick.name}, ${pick.country}`);
  }, [activeCity?.id, cities, playStation, showToast]);

  // Favorite heart toggle
  const handleToggleFavorite = useCallback(
    (station: RadioStation) => {
      setFavorites((prev) => {
        const exists = prev.some((s) => s.id === station.id);
        if (exists) {
          showToast(`Removed ${station.name}`);
          return prev.filter((s) => s.id !== station.id);
        }
        showToast(`Saved ${station.name} to Favorites`);
        return [station, ...prev];
      });
    },
    [showToast]
  );

  // Merge newly discovered online stations (from Browse or Search) into cache
  const handleMergeStations = useCallback((incoming: RadioStation[]) => {
    if (incoming.length === 0) return;
    setStations((prev) => {
      const merged = mergeStationLists(prev, incoming);
      void saveCachedStations({
        stations: merged,
        timestamp: Date.now(),
        loadedLimit: merged.length,
        mirrorUsed: 'merged',
      });
      return merged;
    });
  }, []);

  // Load additional controlled batch (+5,000 stations on demand beyond the 20,000 library)
  const handleLoadMoreStations = useCallback(async () => {
    setIsLoadingMore(true);
    try {
      const { stations: nextBatch, mirror, rawCount } = await fetchStationBatch(loadedOffset, 5000);
      if (nextBatch.length > 0) {
        setStations((prev) => {
          const merged = mergeStationLists(prev, nextBatch);
          const nextLimit = loadedOffset + (rawCount || 5000);
          setLoadedOffset(nextLimit);
          void saveCachedStations({
            stations: merged,
            timestamp: Date.now(),
            loadedLimit: nextLimit,
            mirrorUsed: mirror,
          });
          showToast(`Loaded ${merged.length.toLocaleString()} global stations`);
          return merged;
        });
      } else {
        showToast('All available geo-tagged stations loaded');
      }
    } catch {
      showToast('Could not reach Radio Browser servers');
    } finally {
      setIsLoadingMore(false);
    }
  }, [loadedOffset, showToast]);

  // Clear local IndexedDB + localStorage cache & reload fresh batch
  const handleClearCache = useCallback(async () => {
    await clearStationCache();
    showToast('Cache cleared — refreshing stations…');
    await bootstrapStations(true);
  }, [bootstrapStations, showToast]);

  // Fly to a specific city from Browse/Search (close-up city altitude)
  const handleFlyToCity = useCallback(
    (city: CityNode) => {
      setActiveTab('explore');
      setActiveCity(city);
      setIsCitySheetOpen(false);
      globeRef.current?.flyTo(city.lat, city.lon, 1.52);
      if (city.stations[0]) {
        playStation(city.stations[0], city.stations, true);
      }
    },
    [playStation]
  );

  // Fly to a station's coordinates from Favorites/Browse/Search
  const handleFlyToStation = useCallback(
    (station: RadioStation) => {
      setActiveTab('explore');
      const { city } = findNearestCity(station.lat, station.lon, cities);
      if (city) {
        setActiveCity(city);
      }
      globeRef.current?.flyTo(station.lat, station.lon, 1.48);
    },
    [cities]
  );

  const handleTapMiniPlayerInfo = useCallback(() => {
    if (!currentStation) return;
    if (activeTab === 'explore' && activeCity) {
      setIsCitySheetOpen(true);
    } else {
      handleFlyToStation(currentStation);
    }
  }, [activeCity, activeTab, currentStation, handleFlyToStation]);

  const tabFallback = (
    <div className="h-full flex items-center justify-center bg-[#060b14] text-slate-400 text-sm gap-2">
      <Loader2 className="w-4 h-4 animate-spin text-emerald-400" />
      <span>Loading…</span>
    </div>
  );

  return (
    <div className="h-dvh w-screen overflow-hidden bg-[#060b14] text-slate-100 flex flex-col">
      {/* Main Viewport Area (above Mini-Player + Bottom Nav) */}
      <main className="relative flex-1 min-h-0 overflow-hidden">
        {/* Keep 3D Globe mounted cleanly to avoid expensive WebGL re-init; hide off-tab */}
        <div className={`absolute inset-0 ${activeTab === 'explore' ? 'block' : 'hidden'}`}>
          <GlobeViewport
            ref={globeRef}
            cities={cities}
            activeCity={activeCity}
            isLocked={isGlobeLocked}
            liteMode={settings.liteGlobeMode}
            isVisible={activeTab === 'explore'}
            onCitySnap={handleCitySnap}
          />
          <ExploreOverlay
            activeCity={activeCity}
            isLocked={isGlobeLocked}
            isLocating={isLocating}
            isLoadingStations={isLoadingStations}
            syncLabel={syncLabel}
            onOpenCitySheet={() => setIsCitySheetOpen(true)}
            onShare={() => void handleShare()}
            onMyLocation={handleMyLocation}
            onToggleLock={handleToggleLock}
            onFlyRandom={handleFlyRandom}
          />
        </div>

        {/* Lazy-Loaded Secondary Tabs (mounted strictly on demand) */}
        {activeTab === 'favorites' && (
          <Suspense fallback={tabFallback}>
            <FavoritesTab
              favorites={favorites}
              currentStation={currentStation}
              playbackStatus={playbackStatus}
              onPlayStation={(st, q) => playStation(st, q, true)}
              onFlyToStation={handleFlyToStation}
              onRemoveFavorite={handleToggleFavorite}
              onReorderFavorites={setFavorites}
              onGoExplore={() => setActiveTab('explore')}
            />
          </Suspense>
        )}

        {activeTab === 'browse' && (
          <Suspense fallback={tabFallback}>
            <BrowseTab
              stations={stations}
              cities={cities}
              currentStation={currentStation}
              playbackStatus={playbackStatus}
              favoriteIds={favoriteIds}
              onPlayStation={(st, q) => playStation(st, q, true)}
              onFlyToCity={handleFlyToCity}
              onFlyToStation={handleFlyToStation}
              onToggleFavorite={handleToggleFavorite}
              onMergeStations={handleMergeStations}
            />
          </Suspense>
        )}

        {activeTab === 'search' && (
          <Suspense fallback={tabFallback}>
            <SearchTab
              stations={stations}
              cities={cities}
              currentStation={currentStation}
              playbackStatus={playbackStatus}
              favoriteIds={favoriteIds}
              onPlayStation={(st, q) => playStation(st, q, true)}
              onFlyToCity={handleFlyToCity}
              onFlyToStation={handleFlyToStation}
              onToggleFavorite={handleToggleFavorite}
              onMergeStations={handleMergeStations}
            />
          </Suspense>
        )}

        {activeTab === 'settings' && (
          <Suspense fallback={tabFallback}>
            <SettingsTab
              settings={settings}
              stationCount={stations.length}
              cityCount={cities.length}
              isLoadingMore={isLoadingMore}
              onUpdateSettings={(patch) => setSettings((prev) => ({ ...prev, ...patch }))}
              onLoadMoreStations={() => void handleLoadMoreStations()}
              onClearCache={() => void handleClearCache()}
            />
          </Suspense>
        )}

        {/* Non-intrusive Offline Banner */}
        {!isOnline && (
          <div className="pointer-events-none absolute top-14 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 rounded-xl bg-amber-500/95 px-3 py-1.5 text-xs font-medium text-slate-950 shadow-lg">
            <WifiOff className="w-3.5 h-3.5" />
            <span>Offline — Showing cached stations</span>
          </div>
        )}

        {/* Lightweight Toast Notification */}
        {toastMessage && (
          <div
            role="status"
            aria-live="polite"
            className="pointer-events-none absolute top-16 left-1/2 -translate-x-1/2 z-50 rounded-xl bg-[#0f1c30]/95 border border-emerald-500/35 px-3.5 py-2 text-xs font-medium text-white shadow-xl whitespace-nowrap max-w-[90vw] truncate"
          >
            {toastMessage}
          </div>
        )}
      </main>

      {/* Slide-Up City Station Sheet */}
      <CityStationSheet
        city={activeCity}
        isOpen={isCitySheetOpen && activeTab === 'explore'}
        currentStation={currentStation}
        playbackStatus={playbackStatus}
        favoriteIds={favoriteIds}
        onClose={() => setIsCitySheetOpen(false)}
        onSelectStation={(st, city) => playStation(st, city.stations, true)}
        onToggleFavorite={handleToggleFavorite}
      />

      {/* Persistent Mini-Player Bar */}
      <MiniPlayer
        station={currentStation}
        status={playbackStatus}
        errorMessage={errorMessage}
        sleepMinutes={sleepMinutes}
        sleepSecondsLeft={sleepSecondsLeft}
        onTogglePlay={handleTogglePlay}
        onStop={handleStopPlayback}
        onNextStation={handleNextStation}
        onSelectSleepTimer={handleSelectSleepTimer}
        onTapStationInfo={handleTapMiniPlayerInfo}
      />

      {/* 5-Tab Bottom Navigation Bar */}
      <BottomNav
        activeTab={activeTab}
        favoritesCount={favorites.length}
        onSelectTab={(tab) => {
          setIsCitySheetOpen(false);
          setActiveTab(tab);
        }}
      />
    </div>
  );
}
