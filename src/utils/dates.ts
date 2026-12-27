import umalqura from '@umalqura/core';

const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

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

// Umm al-Qura month names.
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

export type CalendarDate = {
  day: string;
  month: string;
};

export function toArabicDigits(value: number): string {
  return String(value).replace(/[0-9]/g, (digit) => ARABIC_DIGITS[Number(digit)]);
}

// Return the current day and month in the Gregorian and Umm al-Qura calendars.
export function getCalendarDates(date: Date = new Date()): {
  gregorian: CalendarDate;
  hijri: CalendarDate;
} {
  const gregorian: CalendarDate = {
    day: toArabicDigits(date.getDate()),
    month: GREGORIAN_MONTHS_AR[date.getMonth()],
  };
  const hijriDate = umalqura(date);
  const hijri: CalendarDate = {
    day: toArabicDigits(hijriDate.hd),
    month: HIJRI_MONTHS_AR[hijriDate.hm - 1],
  };
  return { gregorian, hijri };
}
