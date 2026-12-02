import type { RadioStation } from '../types/radio';

const DB_NAME = 'radio_world_cache_v1';
const STORE_NAME = 'station_batches';
const CACHE_KEY = 'global_stations_v2';
const LS_META_KEY = 'rw_cache_meta_v2';
const CACHE_MAX_AGE_MS = 1000 * 60 * 60 * 12; // 12 hours

export interface CachedStationPayload {
  stations: RadioStation[];
  timestamp: number;
  loadedLimit: number;
  mirrorUsed: string;
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function getCachedStations(): Promise<CachedStationPayload | null> {
  try {
    const db = await openDB();
    return await new Promise<CachedStationPayload | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(CACHE_KEY);
      req.onsuccess = () => {
        const data = req.result as CachedStationPayload | undefined;
        if (!data || !Array.isArray(data.stations) || data.stations.length === 0) {
          resolve(null);
          return;
        }
        resolve(data);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    // Fallback to localStorage compact cache if IndexedDB is blocked
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as CachedStationPayload;
      if (parsed && Array.isArray(parsed.stations) && parsed.stations.length > 0) {
        return parsed;
      }
    } catch {
      // Ignore storage error
    }
    return null;
  }
}

export function isCacheFresh(payload: CachedStationPayload): boolean {
  return Date.now() - payload.timestamp < CACHE_MAX_AGE_MS;
}

export async function saveCachedStations(payload: CachedStationPayload): Promise<void> {
  try {
    localStorage.setItem(
      LS_META_KEY,
      JSON.stringify({
        count: payload.stations.length,
        timestamp: payload.timestamp,
        loadedLimit: payload.loadedLimit,
      })
    );
  } catch {
    // Ignore meta storage errors
  }

  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(payload, CACHE_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // Fallback to localStorage (cap to 450 stations to stay well below quota)
    try {
      const compact: CachedStationPayload = {
        ...payload,
        stations: payload.stations.slice(0, 450),
      };
      localStorage.setItem(CACHE_KEY, JSON.stringify(compact));
    } catch {
      // Ignore quota exceeded
    }
  }
}

export async function clearStationCache(): Promise<void> {
  try {
    localStorage.removeItem(CACHE_KEY);
    localStorage.removeItem(LS_META_KEY);
  } catch {
    // Ignore
  }
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.delete(CACHE_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // Ignore
  }
}
