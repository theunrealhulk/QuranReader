export const PRAYER_NAMES_AR = ['الفجر', 'الظهر', 'العصر', 'المغرب', 'العشاء'];

const TIMING_KEYS = ['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'];

export type PrayerTime = {
  name: string;
  // Time as HH:MM, or --:-- when it is not known yet.
  time: string;
  minutes: number | null;
};

type TimingsPayload = {
  data?: {
    timings?: Record<string, unknown>;
  };
};

export function emptyPrayerTimes(): PrayerTime[] {
  return PRAYER_NAMES_AR.map((name) => ({ name, time: '--:--', minutes: null }));
}

// Read the five prayer times from the AlAdhan response. Return null if one
// time is missing or does not have the HH:MM format.
export function parsePrayerTimes(payload: unknown): PrayerTime[] | null {
  const timings = (payload as TimingsPayload | null)?.data?.timings;
  if (!timings) return null;

  const result: PrayerTime[] = [];
  for (let i = 0; i < TIMING_KEYS.length; i += 1) {
    const raw = timings[TIMING_KEYS[i]];
    if (typeof raw !== 'string') return null;
    const match = /^(\d{1,2}):(\d{2})/.exec(raw.trim());
    if (!match) return null;
    const hours = Number(match[1]);
    const minutes = Number(match[2]);
    if (hours > 23 || minutes > 59) return null;
    result.push({
      name: PRAYER_NAMES_AR[i],
      time: `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`,
      minutes: hours * 60 + minutes,
    });
  }
  return result;
}

// Fetch the five prayer times for the given date from AlAdhan.
export async function fetchPrayerTimes(
  latitude: number,
  longitude: number,
  date: Date,
): Promise<PrayerTime[] | null> {
  const MOROCCO_METHOD = 21;
  const TIMEOUT_MS = 8000;
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const year = date.getFullYear();
  const url =
    `https://api.aladhan.com/v1/timings/${day}-${month}-${year}` +
    `?latitude=${latitude}&longitude=${longitude}&method=${MOROCCO_METHOD}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) return null;
    return parsePrayerTimes(await response.json());
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// Index of the next prayer for the given time. After Isha, the next prayer
// is Fajr on the next day.
export function nextPrayerIndex(times: PrayerTime[], now: Date): number {
  const known = times.filter((item) => item.minutes !== null);
  if (known.length === 0) return -1;

  const minutesNow = now.getHours() * 60 + now.getMinutes();
  const index = times.findIndex(
    (item) => item.minutes !== null && item.minutes >= minutesNow,
  );
  return index === -1 ? 0 : index;
}

export type NextPrayer = {
  index: number;
  // Whole minutes from now to the next prayer.
  minutesLeft: number;
};

export function nextPrayer(times: PrayerTime[], now: Date): NextPrayer | null {
  const index = nextPrayerIndex(times, now);
  if (index < 0) return null;
  const target = times[index].minutes;
  if (target === null) return null;

  const minutesNow = now.getHours() * 60 + now.getMinutes();
  const diff = target - minutesNow;
  // A negative difference means the prayer is tomorrow (Fajr after Isha).
  return { index, minutesLeft: diff < 0 ? diff + 24 * 60 : diff };
}

function hoursText(hours: number): string {
  if (hours === 1) return 'ساعة';
  if (hours === 2) return 'ساعتان';
  if (hours >= 3 && hours <= 10) return `${hours} ساعات`;
  return `${hours} ساعة`;
}

function minutesText(minutes: number): string {
  if (minutes === 1) return 'دقيقة';
  if (minutes === 2) return 'دقيقتان';
  if (minutes >= 3 && minutes <= 10) return `${minutes} دقائق`;
  return `${minutes} دقيقة`;
}

// Arabic text for the time left before the next prayer.
export function formatTimeLeft(prayerName: string, minutesLeft: number): string {
  if (minutesLeft <= 0) return `حان وقت صلاة ${prayerName}`;

  const hours = Math.floor(minutesLeft / 60);
  const minutes = minutesLeft % 60;
  let duration: string;
  if (hours > 0 && minutes > 0) {
    duration = `${hoursText(hours)} و${minutesText(minutes)}`;
  } else if (hours > 0) {
    duration = hoursText(hours);
  } else {
    duration = minutesText(minutes);
  }
  return `متبقي لصلاة ${prayerName}: ${duration}`;
}
