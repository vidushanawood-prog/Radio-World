export interface RadioStation {
  id: string;
  name: string;
  url: string;
  country: string;
  countryCode: string;
  city: string;
  tags: string[];
  lat: number;
  lon: number;
  bitrate: number;
  codec: string;
  votes: number;
  clickcount: number;
  favicon: string;
  homepage: string;
  language: string;
}

export interface CityNode {
  id: string;
  name: string;
  country: string;
  countryCode: string;
  lat: number;
  lon: number;
  stationCount: number;
  totalVotes: number;
  stations: RadioStation[];
}

export type PlaybackStatus = 'idle' | 'tuning' | 'playing' | 'paused' | 'error';

export type SleepTimerMinutes = 0 | 15 | 30 | 60;

export type TabId = 'explore' | 'favorites' | 'browse' | 'search' | 'settings';

export interface AppSettings {
  tuningSound: boolean;
  liteGlobeMode: boolean;
  autoRetry: boolean;
}

export interface PlaylistDefinition {
  id: string;
  title: string;
  subtitle: string;
  accent: string;
  countryCodes?: string[];
  keywords: string[];
  apiTag?: string;
  apiCountryCode?: string;
}
