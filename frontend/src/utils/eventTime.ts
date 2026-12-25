export const DEFAULT_EVENT_TIME_ZONE = 'Asia/Amman';

export interface VenueTimeZoneOption {
  value: string;
  labelEn: string;
  labelAr: string;
}

export const VENUE_TIME_ZONES: readonly VenueTimeZoneOption[] = [
  { value: 'Asia/Amman', labelEn: 'Amman (Jordan)', labelAr: 'عمّان (الأردن)' },
  { value: 'Asia/Riyadh', labelEn: 'Riyadh (Saudi Arabia)', labelAr: 'الرياض (السعودية)' },
  { value: 'Asia/Dubai', labelEn: 'Dubai (UAE)', labelAr: 'دبي (الإمارات)' },
  { value: 'Asia/Qatar', labelEn: 'Doha (Qatar)', labelAr: 'الدوحة (قطر)' },
  { value: 'Asia/Kuwait', labelEn: 'Kuwait City (Kuwait)', labelAr: 'الكويت' },
  { value: 'Asia/Bahrain', labelEn: 'Manama (Bahrain)', labelAr: 'المنامة (البحرين)' },
  { value: 'Africa/Cairo', labelEn: 'Cairo (Egypt)', labelAr: 'القاهرة (مصر)' },
  { value: 'Asia/Beirut', labelEn: 'Beirut (Lebanon)', labelAr: 'بيروت (لبنان)' },
  { value: 'Asia/Hebron', labelEn: 'Jerusalem / Ramallah (Palestine)', labelAr: 'القدس / رام الله (فلسطين)' },
  { value: 'Asia/Baghdad', labelEn: 'Baghdad (Iraq)', labelAr: 'بغداد (العراق)' },
  { value: 'Europe/Istanbul', labelEn: 'Istanbul (Turkey)', labelAr: 'إسطنبول (تركيا)' },
  { value: 'Europe/London', labelEn: 'London (UK)', labelAr: 'لندن (المملكة المتحدة)' },
  { value: 'Europe/Paris', labelEn: 'Paris (Europe)', labelAr: 'باريس (أوروبا)' },
  { value: 'America/New_York', labelEn: 'New York (US Eastern)', labelAr: 'نيويورك (شرق أمريكا)' },
  { value: 'America/Los_Angeles', labelEn: 'Los Angeles (US Pacific)', labelAr: 'لوس أنجلوس (غرب أمريكا)' },
  { value: 'UTC', labelEn: 'UTC', labelAr: 'التوقيت العالمي (UTC)' },
];

export function normalizeTimeZone(timeZone?: string | null): string {
  const candidate = timeZone?.trim();
  if (!candidate) return DEFAULT_EVENT_TIME_ZONE;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: candidate });
    return candidate;
  } catch {
    return DEFAULT_EVENT_TIME_ZONE;
  }
}

export function formatEventDateTime(
  iso: string | null | undefined,
  timeZone: string | null | undefined,
  locale: string,
  options?: Intl.DateTimeFormatOptions,
): string | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  const tz = normalizeTimeZone(timeZone);
  try {
    return new Intl.DateTimeFormat(locale, {
      dateStyle: 'long',
      timeStyle: 'short',
      ...options,
      timeZone: tz,
    }).format(new Date(ms));
  } catch {
    return null;
  }
}

export function formatEventDateOnly(
  iso: string | null | undefined,
  timeZone: string | null | undefined,
  locale: string,
  options?: Intl.DateTimeFormatOptions,
): string | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  const tz = normalizeTimeZone(timeZone);
  try {
    return new Intl.DateTimeFormat(locale, {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      ...options,
      timeZone: tz,
    }).format(new Date(ms));
  } catch {
    return null;
  }
}

function getZonedParts(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(date);

  const read = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((p) => p.type === type)?.value ?? '0');

  let hour = read('hour');
  if (hour === 24) hour = 0;

  return {
    year: read('year'),
    month: read('month'),
    day: read('day'),
    hour,
    minute: read('minute'),
    second: read('second'),
  };
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

export function isoToVenueDateTimeLocal(
  iso: string | null | undefined,
  timeZone?: string | null,
): string {
  if (!iso) return '';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  const tz = normalizeTimeZone(timeZone);
  const p = getZonedParts(new Date(ms), tz);
  return `${p.year}-${pad2(p.month)}-${pad2(p.day)}T${pad2(p.hour)}:${pad2(p.minute)}`;
}

/**
 * Converts a `datetime-local` wall-clock string interpreted in `timeZone`
 * into an explicit UTC ISO-8601 timestamp (`...Z`).
 */
export function venueDateTimeLocalToIso(
  localValue: string,
  timeZone?: string | null,
): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(
    localValue.trim(),
  );
  if (!match) {
    return new Date(localValue).toISOString();
  }

  const tz = normalizeTimeZone(timeZone);
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6] ?? '0');

  const targetAsUtcMs = Date.UTC(year, month - 1, day, hour, minute, second);
  let guessMs = targetAsUtcMs;

  // Two passes resolve DST boundary shifts accurately.
  for (let i = 0; i < 2; i += 1) {
    const p = getZonedParts(new Date(guessMs), tz);
    const zonedAsUtcMs = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    guessMs += targetAsUtcMs - zonedAsUtcMs;
  }

  return new Date(guessMs).toISOString();
}
