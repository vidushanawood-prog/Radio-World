const COUNTRY_TIMEZONES: Record<string, string> = {
  LK: 'Asia/Colombo',
  IN: 'Asia/Kolkata',
  JP: 'Asia/Tokyo',
  KR: 'Asia/Seoul',
  GB: 'Europe/London',
  IE: 'Europe/Dublin',
  FR: 'Europe/Paris',
  DE: 'Europe/Berlin',
  ES: 'Europe/Madrid',
  IT: 'Europe/Rome',
  NL: 'Europe/Amsterdam',
  BE: 'Europe/Brussels',
  CH: 'Europe/Zurich',
  AT: 'Europe/Vienna',
  SE: 'Europe/Stockholm',
  NO: 'Europe/Oslo',
  DK: 'Europe/Copenhagen',
  FI: 'Europe/Helsinki',
  PL: 'Europe/Warsaw',
  CZ: 'Europe/Prague',
  GR: 'Europe/Athens',
  TR: 'Europe/Istanbul',
  PT: 'Europe/Lisbon',
  IS: 'Atlantic/Reykjavik',
  EG: 'Africa/Cairo',
  ZA: 'Africa/Johannesburg',
  KE: 'Africa/Nairobi',
  NG: 'Africa/Lagos',
  MA: 'Africa/Casablanca',
  AE: 'Asia/Dubai',
  SA: 'Asia/Riyadh',
  SG: 'Asia/Singapore',
  MY: 'Asia/Kuala_Lumpur',
  TH: 'Asia/Bangkok',
  VN: 'Asia/Ho_Chi_Minh',
  PH: 'Asia/Manila',
  CN: 'Asia/Shanghai',
  HK: 'Asia/Hong_Kong',
  TW: 'Asia/Taipei',
  PK: 'Asia/Karachi',
  BD: 'Asia/Dhaka',
  NP: 'Asia/Kathmandu',
  NZ: 'Pacific/Auckland',
  AR: 'America/Argentina/Buenos_Aires',
  CL: 'America/Santiago',
  CO: 'America/Bogota',
  PE: 'America/Lima',
  JM: 'America/Jamaica',
  CU: 'America/Havana',
};

function resolveTimezone(countryCode: string, lon: number): string | null {
  const code = countryCode.toUpperCase();
  if (COUNTRY_TIMEZONES[code]) {
    return COUNTRY_TIMEZONES[code];
  }
  // Multi-zone large countries resolved by longitude
  if (code === 'US') {
    if (lon < -130) return 'Pacific/Honolulu';
    if (lon < -114) return 'America/Los_Angeles';
    if (lon < -102) return 'America/Denver';
    if (lon < -85) return 'America/Chicago';
    return 'America/New_York';
  }
  if (code === 'CA') {
    if (lon < -115) return 'America/Vancouver';
    if (lon < -100) return 'America/Edmonton';
    if (lon < -88) return 'America/Winnipeg';
    if (lon < -68) return 'America/Toronto';
    return 'America/Halifax';
  }
  if (code === 'AU') {
    if (lon < 129) return 'Australia/Perth';
    if (lon < 141) return 'Australia/Adelaide';
    return 'Australia/Sydney';
  }
  if (code === 'BR') {
    if (lon < -58) return 'America/Manaus';
    return 'America/Sao_Paulo';
  }
  if (code === 'RU') {
    if (lon < 55) return 'Europe/Moscow';
    if (lon < 80) return 'Asia/Yekaterinburg';
    if (lon < 115) return 'Asia/Novosibirsk';
    return 'Asia/Vladivostok';
  }
  if (code === 'MX') {
    if (lon < -105) return 'America/Mazatlan';
    return 'America/Mexico_City';
  }
  if (code === 'ID') {
    if (lon < 115) return 'Asia/Jakarta';
    if (lon < 127) return 'Asia/Makassar';
    return 'Asia/Jayapura';
  }
  return null;
}

/**
 * Returns real-time local HH:MM string for a given city's coordinates and country code.
 */
export function getLocalTimeHHMM(lat: number, lon: number, countryCode: string, now = new Date()): string {
  void lat;
  const tz = resolveTimezone(countryCode, lon);
  if (tz) {
    try {
      return new Intl.DateTimeFormat('en-GB', {
        timeZone: tz,
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).format(now);
    } catch {
      // Fall through to longitude calculation
    }
  }
  // Fallback solar longitude UTC offset
  const offsetHours = Math.round(lon / 15);
  const utcMs = now.getTime() + now.getTimezoneOffset() * 60000;
  const local = new Date(utcMs + offsetHours * 3600000);
  const hh = String(local.getHours()).padStart(2, '0');
  const mm = String(local.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

/**
 * Formats seconds remaining into MM:SS for the sleep timer.
 */
export function formatCountdown(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
