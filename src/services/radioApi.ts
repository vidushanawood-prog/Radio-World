import type { CityNode, PlaylistDefinition, RadioStation } from '../types/radio';

export const RADIO_BROWSER_MIRRORS = [
  'https://de1.api.radio-browser.info',
  'https://at1.api.radio-browser.info',
  'https://nl1.api.radio-browser.info',
];

interface RawRadioBrowserStation {
  stationuuid?: string;
  name?: string;
  url?: string;
  url_resolved?: string;
  country?: string;
  countrycode?: string;
  state?: string;
  tags?: string;
  geo_lat?: number | string | null;
  geo_long?: number | string | null;
  bitrate?: number;
  codec?: string;
  votes?: number;
  clickcount?: number;
  favicon?: string;
  homepage?: string;
  language?: string;
}

const COUNTRY_DEFAULT_CITIES: Record<string, string> = {
  LK: 'Colombo',
  GB: 'London',
  US: 'New York',
  FR: 'Paris',
  DE: 'Berlin',
  JP: 'Tokyo',
  AU: 'Sydney',
  IN: 'Mumbai',
  BR: 'São Paulo',
  CA: 'Toronto',
  ES: 'Madrid',
  IT: 'Rome',
  NL: 'Amsterdam',
  SE: 'Stockholm',
  NO: 'Oslo',
  IS: 'Reykjavik',
  KR: 'Seoul',
  ZA: 'Johannesburg',
  KE: 'Nairobi',
  EG: 'Cairo',
  AR: 'Buenos Aires',
  MX: 'Mexico City',
  SG: 'Singapore',
  NZ: 'Auckland',
  CH: 'Zurich',
  AT: 'Vienna',
  PL: 'Warsaw',
  GR: 'Athens',
  TR: 'Istanbul',
  PT: 'Lisbon',
  IE: 'Dublin',
  BE: 'Brussels',
  FI: 'Helsinki',
  DK: 'Copenhagen',
};

// Well-known reference cities to label clusters when API stations omit state/city text
const MAJOR_WORLD_CITIES: Array<{ name: string; country: string; code: string; lat: number; lon: number }> = [
  { name: 'Colombo', country: 'Sri Lanka', code: 'LK', lat: 6.9271, lon: 79.8612 },
  { name: 'Kandy', country: 'Sri Lanka', code: 'LK', lat: 7.2906, lon: 80.6337 },
  { name: 'London', country: 'United Kingdom', code: 'GB', lat: 51.5072, lon: -0.1276 },
  { name: 'Paris', country: 'France', code: 'FR', lat: 48.8566, lon: 2.3522 },
  { name: 'Berlin', country: 'Germany', code: 'DE', lat: 52.52, lon: 13.405 },
  { name: 'Amsterdam', country: 'Netherlands', code: 'NL', lat: 52.3676, lon: 4.9041 },
  { name: 'Madrid', country: 'Spain', code: 'ES', lat: 40.4168, lon: -3.7038 },
  { name: 'Rome', country: 'Italy', code: 'IT', lat: 41.9028, lon: 12.4964 },
  { name: 'New York', country: 'United States', code: 'US', lat: 40.7128, lon: -74.006 },
  { name: 'Los Angeles', country: 'United States', code: 'US', lat: 34.0522, lon: -118.2437 },
  { name: 'Chicago', country: 'United States', code: 'US', lat: 41.8781, lon: -87.6298 },
  { name: 'San Francisco', country: 'United States', code: 'US', lat: 37.7749, lon: -122.4194 },
  { name: 'Toronto', country: 'Canada', code: 'CA', lat: 43.6532, lon: -79.3832 },
  { name: 'Tokyo', country: 'Japan', code: 'JP', lat: 35.6762, lon: 139.6503 },
  { name: 'Seoul', country: 'South Korea', code: 'KR', lat: 37.5665, lon: 126.978 },
  { name: 'Sydney', country: 'Australia', code: 'AU', lat: -33.8688, lon: 151.2093 },
  { name: 'Melbourne', country: 'Australia', code: 'AU', lat: -37.8136, lon: 144.9631 },
  { name: 'São Paulo', country: 'Brazil', code: 'BR', lat: -23.5505, lon: -46.6333 },
  { name: 'Rio de Janeiro', country: 'Brazil', code: 'BR', lat: -22.9068, lon: -43.1729 },
  { name: 'Buenos Aires', country: 'Argentina', code: 'AR', lat: -34.6037, lon: -58.3816 },
  { name: 'Mumbai', country: 'India', code: 'IN', lat: 19.076, lon: 72.8777 },
  { name: 'New Delhi', country: 'India', code: 'IN', lat: 28.6139, lon: 77.209 },
  { name: 'Bengaluru', country: 'India', code: 'IN', lat: 12.9716, lon: 77.5946 },
  { name: 'Singapore', country: 'Singapore', code: 'SG', lat: 1.3521, lon: 103.8198 },
  { name: 'Cairo', country: 'Egypt', code: 'EG', lat: 30.0444, lon: 31.2357 },
  { name: 'Nairobi', country: 'Kenya', code: 'KE', lat: -1.2921, lon: 36.8219 },
  { name: 'Johannesburg', country: 'South Africa', code: 'ZA', lat: -26.2041, lon: 28.0473 },
  { name: 'Cape Town', country: 'South Africa', code: 'ZA', lat: -33.9249, lon: 18.4241 },
  { name: 'Istanbul', country: 'Turkey', code: 'TR', lat: 41.0082, lon: 28.9784 },
  { name: 'Stockholm', country: 'Sweden', code: 'SE', lat: 59.3293, lon: 18.0686 },
  { name: 'Reykjavik', country: 'Iceland', code: 'IS', lat: 64.1466, lon: -21.9426 },
  { name: 'Mexico City', country: 'Mexico', code: 'MX', lat: 19.4326, lon: -99.1332 },
  { name: 'Zurich', country: 'Switzerland', code: 'CH', lat: 47.3769, lon: 8.5417 },
  { name: 'Vienna', country: 'Austria', code: 'AT', lat: 48.2082, lon: 16.3738 },
  { name: 'Auckland', country: 'New Zealand', code: 'NZ', lat: -36.8485, lon: 174.7633 },
  { name: 'Kingston', country: 'Jamaica', code: 'JM', lat: 18.0179, lon: -76.8099 },
];

export const CURATED_PLAYLISTS: PlaylistDefinition[] = [
  {
    id: 'sri-lanka-fm',
    title: 'Sri Lanka FM',
    subtitle: 'Colombo, Kandy & island-wide live broadcasts',
    accent: '#10b981',
    countryCodes: ['LK'],
    keywords: ['sri lanka', 'sinhala', 'colombo', 'kandy', 'hiru', 'sirasa', 'shaa', 'y fm', 'yes fm', 'gold fm', 'lakhanda', 'slbc'],
    apiCountryCode: 'LK',
  },
  {
    id: 'musical-roots',
    title: 'Musical Roots',
    subtitle: 'Folk, world, reggae, acoustic & traditional sounds',
    accent: '#f59e0b',
    keywords: ['folk', 'world', 'reggae', 'roots', 'traditional', 'bossa', 'afrobeat', 'celtic', 'latin', 'acoustic', 'flamenco'],
    apiTag: 'world',
  },
  {
    id: 'jazz',
    title: 'Jazz',
    subtitle: 'Smooth jazz, bebop, swing & late-night lounges',
    accent: '#38bdf8',
    keywords: ['jazz', 'smooth jazz', 'swing', 'blues', 'bossa nova', 'sax'],
    apiTag: 'jazz',
  },
  {
    id: '80s',
    title: '80s',
    subtitle: 'Synthpop, new wave & classic 1980s hits',
    accent: '#f43f5e',
    keywords: ['80s', '1980s', 'synthwave', 'new wave', 'retro', 'classic hits'],
    apiTag: '80s',
  },
  {
    id: 'news',
    title: 'News',
    subtitle: 'World headlines, public radio & live analysis',
    accent: '#60a5fa',
    keywords: ['news', 'talk', 'public radio', 'information', 'bbc', 'npr', 'rfi', 'dw'],
    apiTag: 'news',
  },
  {
    id: 'lofi',
    title: 'Lo-Fi',
    subtitle: 'Chillhop, ambient beats & focus soundscapes',
    accent: '#a78bfa',
    keywords: ['lofi', 'lo-fi', 'chill', 'chillout', 'ambient', 'downtempo', 'study', 'beats'],
    apiTag: 'lofi',
  },
];

// Compact emergency fallback dataset (only used if all 3 Radio Browser mirrors fail while offline)
export const FALLBACK_STATIONS: RadioStation[] = [
  {
    id: 'fb-lk-1',
    name: 'SLBC Radio Sri Lanka',
    url: 'https://radio.lotustechnologieslk.net:2020/stream/hirufmgarden',
    country: 'Sri Lanka',
    countryCode: 'LK',
    city: 'Colombo',
    tags: ['sri lanka', 'sinhala', 'hits', 'fm'],
    lat: 6.9271,
    lon: 79.8612,
    bitrate: 128,
    codec: 'MP3',
    votes: 420,
    clickcount: 1800,
    favicon: '',
    homepage: '',
    language: 'sinhala',
  },
  {
    id: 'fb-gb-1',
    name: 'FIP Radio Paris',
    url: 'https://icecast.radiofrance.fr/fip-midfi.mp3',
    country: 'France',
    countryCode: 'FR',
    city: 'Paris',
    tags: ['eclectic', 'jazz', 'world', 'musical roots'],
    lat: 48.8566,
    lon: 2.3522,
    bitrate: 128,
    codec: 'MP3',
    votes: 1400,
    clickcount: 9500,
    favicon: '',
    homepage: 'https://www.radiofrance.fr/fip',
    language: 'french',
  },
  {
    id: 'fb-us-1',
    name: 'SomaFM Groove Salad',
    url: 'https://ice1.somafm.com/groovesalad-128-mp3',
    country: 'United States',
    countryCode: 'US',
    city: 'San Francisco',
    tags: ['lofi', 'ambient', 'chill', 'downtempo'],
    lat: 37.7749,
    lon: -122.4194,
    bitrate: 128,
    codec: 'MP3',
    votes: 2200,
    clickcount: 14000,
    favicon: '',
    homepage: 'https://somafm.com',
    language: 'english',
  },
  {
    id: 'fb-us-2',
    name: 'SomaFM Sonic Universe',
    url: 'https://ice1.somafm.com/sonicuniverse-128-mp3',
    country: 'United States',
    countryCode: 'US',
    city: 'San Francisco',
    tags: ['jazz', 'nu-jazz', 'avant-garde'],
    lat: 37.78,
    lon: -122.42,
    bitrate: 128,
    codec: 'MP3',
    votes: 1100,
    clickcount: 6400,
    favicon: '',
    homepage: 'https://somafm.com',
    language: 'english',
  },
  {
    id: 'fb-us-3',
    name: 'SomaFM Underground 80s',
    url: 'https://ice1.somafm.com/u80s-128-mp3',
    country: 'United States',
    countryCode: 'US',
    city: 'San Francisco',
    tags: ['80s', 'synthpop', 'new wave'],
    lat: 37.77,
    lon: -122.41,
    bitrate: 128,
    codec: 'MP3',
    votes: 1500,
    clickcount: 8900,
    favicon: '',
    homepage: 'https://somafm.com',
    language: 'english',
  },
  {
    id: 'fb-us-4',
    name: 'WNYC 93.9 FM',
    url: 'https://fm939.wnyc.org/wnycfm',
    country: 'United States',
    countryCode: 'US',
    city: 'New York',
    tags: ['news', 'public radio', 'talk'],
    lat: 40.7128,
    lon: -74.006,
    bitrate: 128,
    codec: 'MP3',
    votes: 1300,
    clickcount: 7200,
    favicon: '',
    homepage: 'https://www.wnyc.org',
    language: 'english',
  },
  {
    id: 'fb-ch-1',
    name: 'Radio Swiss Jazz',
    url: 'https://stream.srg-ssr.ch/m/rsj/mp3_128',
    country: 'Switzerland',
    countryCode: 'CH',
    city: 'Basel',
    tags: ['jazz', 'smooth jazz', 'swing'],
    lat: 47.5596,
    lon: 7.5886,
    bitrate: 128,
    codec: 'MP3',
    votes: 1950,
    clickcount: 11200,
    favicon: '',
    homepage: 'https://www.radioswissjazz.ch',
    language: 'german',
  },
  {
    id: 'fb-fr-2',
    name: 'France Info',
    url: 'https://icecast.radiofrance.fr/franceinfo-midfi.mp3',
    country: 'France',
    countryCode: 'FR',
    city: 'Paris',
    tags: ['news', 'information', 'talk'],
    lat: 48.86,
    lon: 2.35,
    bitrate: 128,
    codec: 'MP3',
    votes: 1250,
    clickcount: 8100,
    favicon: '',
    homepage: 'https://www.francetvinfo.fr',
    language: 'french',
  },
  {
    id: 'fb-jp-1',
    name: 'J-Pop Sakura Nostalgic',
    url: 'https://cast1.torontocast.com:2170/stream',
    country: 'Japan',
    countryCode: 'JP',
    city: 'Tokyo',
    tags: ['jpop', '80s', 'retro', 'citypop'],
    lat: 35.6762,
    lon: 139.6503,
    bitrate: 128,
    codec: 'MP3',
    votes: 980,
    clickcount: 5400,
    favicon: '',
    homepage: '',
    language: 'japanese',
  },
  {
    id: 'fb-gb-2',
    name: 'BBC World Service',
    url: 'https://stream.live.vc.bbcmedia.co.uk/bbc_world_service',
    country: 'United Kingdom',
    countryCode: 'GB',
    city: 'London',
    tags: ['news', 'world', 'talk'],
    lat: 51.5072,
    lon: -0.1276,
    bitrate: 96,
    codec: 'MP3',
    votes: 3200,
    clickcount: 22000,
    favicon: '',
    homepage: 'https://www.bbc.co.uk/worldserviceradio',
    language: 'english',
  },
];

function cleanText(raw?: string): string {
  if (!raw) return '';
  return raw.replace(/\s+/g, ' ').trim();
}

function inferCityName(lat: number, lon: number, state: string, countryCode: string, country: string): string {
  const cleanedState = cleanText(state);
  if (cleanedState && cleanedState.length >= 2 && cleanedState.length <= 36) {
    return cleanedState;
  }
  // Check proximity to major world cities (~1.2 deg radius)
  let closest: string | null = null;
  let bestDistSq = 1.6 * 1.6;
  for (const mc of MAJOR_WORLD_CITIES) {
    const dLat = mc.lat - lat;
    const dLon = mc.lon - lon;
    const dSq = dLat * dLat + dLon * dLon;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      closest = mc.name;
    }
  }
  if (closest) return closest;
  if (COUNTRY_DEFAULT_CITIES[countryCode.toUpperCase()]) {
    return COUNTRY_DEFAULT_CITIES[countryCode.toUpperCase()];
  }
  return country || 'Radio City';
}

export function normalizeRawStations(rawList: RawRadioBrowserStation[]): RadioStation[] {
  const seenUrls = new Set<string>();
  const out: RadioStation[] = [];

  for (const r of rawList) {
    const id = cleanText(r.stationuuid);
    const name = cleanText(r.name);
    const url = cleanText(r.url_resolved || r.url);
    if (!id || !name || !url) continue;
    if (!/^https?:\/\//i.test(url)) continue;
    // Skip playlist files that HTML5 audio cannot stream directly
    if (/\.(m3u|m3u8|pls|asx)(\?.*)?$/i.test(url) && !url.includes('stream')) continue;

    const lat = Number(r.geo_lat);
    const lon = Number(r.geo_long);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    if (lat < -85 || lat > 85 || lon < -180 || lon > 180) continue;
    if (lat === 0 && lon === 0) continue;

    const normUrl = url.toLowerCase();
    if (seenUrls.has(normUrl)) continue;
    seenUrls.add(normUrl);

    const country = cleanText(r.country) || 'International';
    const countryCode = cleanText(r.countrycode).toUpperCase();
    const city = inferCityName(lat, lon, r.state || '', countryCode, country);
    const tags = (r.tags || '')
      .split(',')
      .map((t) => t.trim().toLowerCase())
      .filter((t) => t.length > 0 && t.length < 28)
      .slice(0, 6);

    out.push({
      id,
      name: name.slice(0, 72),
      url,
      country,
      countryCode,
      city,
      tags,
      lat,
      lon,
      bitrate: Number(r.bitrate) || 0,
      codec: cleanText(r.codec).toUpperCase() || 'AUDIO',
      votes: Number(r.votes) || 0,
      clickcount: Number(r.clickcount) || 0,
      favicon: cleanText(r.favicon),
      homepage: cleanText(r.homepage),
      language: cleanText(r.language),
    });
  }

  return out;
}

async function fetchWithFailover(pathAndQuery: string): Promise<{ data: RawRadioBrowserStation[]; mirror: string }> {
  let lastError: unknown = null;

  for (const base of RADIO_BROWSER_MIRRORS) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 9500);
    try {
      const res = await fetch(`${base}${pathAndQuery}`, {
        signal: controller.signal,
        headers: {
          Accept: 'application/json',
        },
      });
      window.clearTimeout(timer);
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = (await res.json()) as RawRadioBrowserStation[];
      if (Array.isArray(data)) {
        return { data, mirror: base };
      }
    } catch (err) {
      window.clearTimeout(timer);
      lastError = err;
    }
  }

  throw lastError instanceof Error ? lastError : new Error('All Radio Browser mirrors failed');
}

/**
 * Fetches a controlled batch of geo-tagged stations (default limit=3000) from Radio Browser API
 * with automatic failover across de1 -> at1 -> nl1 mirrors.
 */
export async function fetchStationBatch(offset = 0, limit = 3000): Promise<{ stations: RadioStation[]; mirror: string }> {
  const query = `/json/stations/search?has_geo_info=true&hidebroken=true&order=votes&reverse=true&offset=${offset}&limit=${limit}`;
  const { data, mirror } = await fetchWithFailover(query);
  return {
    stations: normalizeRawStations(data),
    mirror,
  };
}

/**
 * Fetches targeted stations for a specific country (e.g., Sri Lanka LK) or genre tag on demand.
 */
export async function fetchPlaylistStationsOnline(playlist: PlaylistDefinition): Promise<RadioStation[]> {
  const query = playlist.apiCountryCode
    ? `/json/stations/search?countrycode=${encodeURIComponent(playlist.apiCountryCode)}&hidebroken=true&order=votes&reverse=true&limit=120`
    : `/json/stations/search?tag=${encodeURIComponent(playlist.apiTag || 'music')}&has_geo_info=true&hidebroken=true&order=votes&reverse=true&limit=120`;

  const { data } = await fetchWithFailover(query);
  // For country playlists (like Sri Lanka FM), some stations may not carry geo_lat/geo_long in the API;
  // assign Colombo coordinates so they remain playable & flyable on the globe!
  const withGeo = data.map((s) => {
    const lat = Number(s.geo_lat);
    const lon = Number(s.geo_long);
    if (playlist.apiCountryCode === 'LK' && (!Number.isFinite(lat) || !Number.isFinite(lon) || (lat === 0 && lon === 0))) {
      return {
        ...s,
        geo_lat: 6.9271,
        geo_long: 79.8612,
        country: s.country || 'Sri Lanka',
        countrycode: s.countrycode || 'LK',
        state: s.state || 'Colombo',
      };
    }
    return s;
  });
  return normalizeRawStations(withGeo);
}

/**
 * Runs a live network search on Radio Browser API when the user wants results beyond local cache.
 */
export async function searchStationsOnline(term: string): Promise<RadioStation[]> {
  const cleaned = term.trim();
  if (cleaned.length < 2) return [];
  const query = `/json/stations/search?name=${encodeURIComponent(cleaned)}&hidebroken=true&order=votes&reverse=true&limit=80`;
  const { data } = await fetchWithFailover(query);
  return normalizeRawStations(data);
}

/**
 * Clusters raw stations into compact city nodes using a lightweight spatial grid (~0.45° cell),
 * capping total rendered city nodes for smooth mobile GPU/RAM performance.
 */
export function clusterStationsIntoCities(stations: RadioStation[], maxCities = 1000): CityNode[] {
  const cellSize = 0.45;
  const buckets = new Map<
    string,
    {
      stations: RadioStation[];
      latSum: number;
      lonSum: number;
      cityCounts: Map<string, number>;
      countryCounts: Map<string, { country: string; code: string; count: number }>;
      totalVotes: number;
    }
  >();

  for (const st of stations) {
    const latCell = Math.round(st.lat / cellSize);
    const lonCell = Math.round(st.lon / cellSize);
    const key = `${latCell}:${lonCell}`;

    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        stations: [],
        latSum: 0,
        lonSum: 0,
        cityCounts: new Map(),
        countryCounts: new Map(),
        totalVotes: 0,
      };
      buckets.set(key, bucket);
    }

    bucket.stations.push(st);
    bucket.latSum += st.lat;
    bucket.lonSum += st.lon;
    bucket.totalVotes += st.votes + Math.floor(st.clickcount * 0.1);

    if (st.city) {
      bucket.cityCounts.set(st.city, (bucket.cityCounts.get(st.city) || 0) + 1);
    }
    const cKey = st.countryCode || st.country;
    const prevC = bucket.countryCounts.get(cKey);
    if (prevC) {
      prevC.count += 1;
    } else {
      bucket.countryCounts.set(cKey, { country: st.country, code: st.countryCode, count: 1 });
    }
  }

  const cities: CityNode[] = [];
  for (const [key, bucket] of buckets.entries()) {
    const count = bucket.stations.length;
    const lat = bucket.latSum / count;
    const lon = bucket.lonSum / count;

    // Pick dominant country
    let topCountry = 'International';
    let topCode = '';
    let maxCC = -1;
    for (const c of bucket.countryCounts.values()) {
      if (c.count > maxCC) {
        maxCC = c.count;
        topCountry = c.country;
        topCode = c.code;
      }
    }

    // Pick dominant city name
    let topCity = inferCityName(lat, lon, '', topCode, topCountry);
    let maxCityC = -1;
    for (const [cName, cCount] of bucket.cityCounts.entries()) {
      if (cCount > maxCityC) {
        maxCityC = cCount;
        topCity = cName;
      }
    }

    // Sort stations inside city: HTTPS first (avoids browser mixed-content errors), then popularity
    const isHttpsPage = typeof window !== 'undefined' && window.location.protocol === 'https:';
    bucket.stations.sort((a, b) => {
      if (isHttpsPage) {
        const aHttps = a.url.startsWith('https://') ? 1 : 0;
        const bHttps = b.url.startsWith('https://') ? 1 : 0;
        if (aHttps !== bHttps) return bHttps - aHttps;
      }
      const scoreA = a.votes * 2 + a.clickcount * 0.2 + (a.bitrate >= 96 ? 15 : 0);
      const scoreB = b.votes * 2 + b.clickcount * 0.2 + (b.bitrate >= 96 ? 15 : 0);
      return scoreB - scoreA;
    });

    cities.push({
      id: `city_${key}`,
      name: topCity,
      country: topCountry,
      countryCode: topCode,
      lat,
      lon,
      stationCount: count,
      totalVotes: bucket.totalVotes,
      stations: bucket.stations,
    });
  }

  // Sort by station count + votes, keeping globally diverse top city nodes under the mobile GPU cap
  cities.sort((a, b) => {
    const scoreA = a.stationCount * 20 + a.totalVotes;
    const scoreB = b.stationCount * 20 + b.totalVotes;
    return scoreB - scoreA;
  });

  return cities.slice(0, maxCities);
}

/**
 * Computes angular distance in degrees on a sphere (Haversine formula).
 */
export function haversineDeg(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = Math.PI / 180;
  const dLat = (lat2 - lat1) * toRad;
  const dLon = (lon2 - lon1) * toRad;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
  return c * (180 / Math.PI);
}

export function findNearestCity(lat: number, lon: number, cities: CityNode[]): { city: CityNode | null; distanceDeg: number } {
  let best: CityNode | null = null;
  let bestDist = Infinity;
  for (let i = 0; i < cities.length; i++) {
    const c = cities[i];
    // Fast bounding pre-check
    const approxLat = Math.abs(c.lat - lat);
    if (approxLat > bestDist) continue;
    const d = haversineDeg(lat, lon, c.lat, c.lon);
    if (d < bestDist) {
      bestDist = d;
      best = c;
    }
  }
  return { city: best, distanceDeg: bestDist };
}

export function mergeStationLists(existing: RadioStation[], incoming: RadioStation[]): RadioStation[] {
  const map = new Map<string, RadioStation>();
  for (const s of existing) map.set(s.id, s);
  for (const s of incoming) {
    if (!map.has(s.id)) map.set(s.id, s);
  }
  return Array.from(map.values());
}
