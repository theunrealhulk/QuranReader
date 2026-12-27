import umalqura from '@umalqura/core';

export const GREGORIAN_MONTHS_AR = [
  'يناير',
  'فبراير',
  'مارس',
  'أبريل',
  'مايو',
  'يونيو',
  'يوليو',
  'أغسطس',
  'سبتمبر',
  'أكتوبر',
  'نوفمبر',
  'ديسمبر',
];

export const HIJRI_MONTHS_AR = [
  'محرم',
  'صفر',
  'ربيع الأول',
  'ربيع الآخر',
  'جمادى الأولى',
  'جمادى الآخرة',
  'رجب',
  'شعبان',
  'رمضان',
  'شوال',
  'ذو القعدة',
  'ذو الحجة',
];

// First day of each Hijri month in Morocco, as the Ministry of Habous
// and Islamic Affairs announced it. Add each new month after the announcement.
const MOROCCO_MONTH_STARTS: { hy: number; hm: number; start: string }[] = [
  { hy: 1447, hm: 1, start: '2025-06-27' },
  { hy: 1447, hm: 2, start: '2025-07-26' },
  { hy: 1447, hm: 3, start: '2025-08-25' },
  { hy: 1447, hm: 4, start: '2025-09-24' },
  { hy: 1447, hm: 5, start: '2025-10-24' },
  { hy: 1447, hm: 6, start: '2025-11-22' },
  { hy: 1447, hm: 7, start: '2025-12-22' },
  { hy: 1447, hm: 8, start: '2026-01-21' },
  { hy: 1447, hm: 9, start: '2026-02-19' },
  { hy: 1447, hm: 10, start: '2026-03-20' },
  { hy: 1447, hm: 11, start: '2026-04-19' },
  { hy: 1447, hm: 12, start: '2026-05-18' },
  { hy: 1448, hm: 1, start: '2026-06-17' },
  { hy: 1448, hm: 2, start: '2026-07-16' },
  { hy: 1448, hm: 3, start: '2026-08-14' },
  { hy: 1448, hm: 4, start: '2026-09-13' },
  { hy: 1448, hm: 5, start: '2026-10-13' },
  { hy: 1448, hm: 6, start: '2026-11-11' },
  { hy: 1448, hm: 7, start: '2026-12-11' },
];

export type CalendarDate = {
  day: string;
  month: string;
  year: string;
};

type HijriDate = {
  hy: number;
  hm: number;
  hd: number;
};

function dayNumber(year: number, month: number, day: number): number {
  return Math.round(Date.UTC(year, month - 1, day) / 86400000);
}

function localDayNumber(date: Date): number {
  return dayNumber(date.getFullYear(), date.getMonth() + 1, date.getDate());
}

function ymdToDayNumber(ymd: string): number {
  const [year, month, day] = ymd.split('-').map(Number);
  return dayNumber(year, month, day);
}

function ymdToDate(ymd: string): Date {
  const [year, month, day] = ymd.split('-').map(Number);
  return new Date(year, month - 1, day);
}

// Hijri date in Morocco. Use the announced month starts. Outside the table,
// shift the Umm al-Qura date by the offset of the nearest known month.
function moroccoHijri(date: Date): HijriDate {
  const today = localDayNumber(date);
  let index = -1;
  for (let i = 0; i < MOROCCO_MONTH_STARTS.length; i += 1) {
    if (ymdToDayNumber(MOROCCO_MONTH_STARTS[i].start) > today) break;
    index = i;
  }

  if (index >= 0) {
    const anchor = MOROCCO_MONTH_STARTS[index];
    const day = today - ymdToDayNumber(anchor.start) + 1;
    const isLast = index === MOROCCO_MONTH_STARTS.length - 1;
    if (!isLast || day <= 29) {
      return { hy: anchor.hy, hm: anchor.hm, hd: day };
    }
  }

  const reference = MOROCCO_MONTH_STARTS[index >= 0 ? index : 0];
  const offset = umalqura(ymdToDate(reference.start)).hd - 1;
  const shifted = new Date(date.getFullYear(), date.getMonth(), date.getDate() - offset);
  const h = umalqura(shifted);
  return { hy: h.hy, hm: h.hm, hd: h.hd };
}

// Return the current day, month and year in the Gregorian calendar and in
// the official Moroccan Hijri calendar.
export function getCalendarDates(date: Date = new Date()): {
  gregorian: CalendarDate;
  hijri: CalendarDate;
} {
  const gregorian: CalendarDate = {
    day: String(date.getDate()),
    month: GREGORIAN_MONTHS_AR[date.getMonth()],
    year: String(date.getFullYear()),
  };
  const hijriDate = moroccoHijri(date);
  const hijri: CalendarDate = {
    day: String(hijriDate.hd),
    month: HIJRI_MONTHS_AR[hijriDate.hm - 1],
    year: String(hijriDate.hy),
  };
  return { gregorian, hijri };
}
