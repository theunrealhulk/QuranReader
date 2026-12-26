export const quranFonts = [
  { key: 'cairo', label: 'Cairo (افتراضي)', family: 'Cairo_400Regular' },
  { key: 'abdomaster', label: 'Abdo Master Demibold', family: 'AbdoMaster' },
  { key: 'adobe_naskh', label: 'Adobe Naskh Medium', family: 'AdobeNaskh' },
  { key: 'advertising_bold', label: 'Advertising Bold', family: 'AdvertisingBold' },
  { key: 'adwa_assalaf', label: 'Adwa Assalaf Bold', family: 'AdwaAssalaf' },
  { key: 'amiri_quran', label: 'Amiri Quran', family: 'AmiriQuran' },
  { key: 'othmani', label: 'Othmani', family: 'Othmani' },
  { key: 'kfgqpc_uthmanic', label: 'KFGQPC Uthmanic Script', family: 'KFGQPCUthmanic' },
] as const;

export type QuranFontKey = (typeof quranFonts)[number]['key'];

export const quranFontMap: Record<QuranFontKey, string> = {
  cairo: 'Cairo_400Regular',
  abdomaster: 'AbdoMaster',
  adobe_naskh: 'AdobeNaskh',
  advertising_bold: 'AdvertisingBold',
  adwa_assalaf: 'AdwaAssalaf',
  amiri_quran: 'AmiriQuran',
  othmani: 'Othmani',
  kfgqpc_uthmanic: 'KFGQPCUthmanic',
};
