import { ttfFonts, ttfFontMeta, type TtfFontFamily } from './ttfFonts';

// Cairo comes from @expo-google-fonts/cairo. The other fonts come from ./ttf
// through the generated ttfFonts map (see tools/generate-fonts.js).
export const quranFonts = [
  { key: 'cairo', label: 'Cairo (افتراضي)', family: 'Cairo_400Regular' },
  ...(Object.keys(ttfFonts) as TtfFontFamily[]).map((family) => ({
    key: family,
    label: ttfFontMeta[family].label,
    family,
  })),
] as const;

export type QuranFontKey = (typeof quranFonts)[number]['key'];

export const quranFontMap = Object.fromEntries(
  quranFonts.map((font) => [font.key, font.family]),
) as Record<QuranFontKey, string>;
