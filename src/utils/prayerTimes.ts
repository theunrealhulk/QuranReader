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
