// Only the default Quran font is available.
export const QURAN_FONT_FAMILY = 'AmiriRegular' as const;
export const QURAN_FONT_SOURCE = require('../../ttf/amiri-regular.ttf');

export const quranFonts = [
  { key: QURAN_FONT_FAMILY, label: 'Amiri Regular', family: QURAN_FONT_FAMILY },
] as const;

export type QuranFontKey = (typeof quranFonts)[number]['key'];

export const quranFontMap = {
  [QURAN_FONT_FAMILY]: QURAN_FONT_FAMILY,
} as Record<QuranFontKey, string>;
