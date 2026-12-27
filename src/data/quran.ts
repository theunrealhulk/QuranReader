import quranData from '../../assets/quran-data.json';
import warshDataRaw from '../../assets/quran-warsh.json';

export type SurahName = string;

export type RangeItem = {
  id: number;
  label?: string;
  preview: string;
  text: string;
  start?: { sura: number; aya: number };
  end?: { sura: number; aya: number };
  juz?: number;
  hizb?: number;
  posInHizb?: number;
  nameAr?: string;
};

type QuranData = {
  surahNames: string[];
  surahs: Record<string, string>;
  juz: RangeItem[];
  hizb: RangeItem[];
  thomn: RangeItem[]; // 480 eighths
};

const data = quranData as unknown as QuranData;

type WarshData = { surahNames: string[]; surahs: Record<string, string> };
const warshRaw = warshDataRaw as unknown as WarshData;

function normalizeWarshSurah(raw: string): string {
  const lines = raw.split('\n');
  const body = lines.filter((l) => !l.trim().startsWith('سُورَةُ') && !l.trim().startsWith('بِسْمِ'));
  const text = body.join(' ');
  const verses: string[] = [];
  const regex = /(.+?)\((\d+)\)/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    verses.push(`${match[1].trim()} ﴿${match[2]}﴾`);
  }
  return verses.join('\n');
}

const warshSurahs: Record<string, string> = {};
for (const name of warshRaw.surahNames) {
  warshSurahs[name] = normalizeWarshSurah(warshRaw.surahs[name] || '');
}

export const BASMALAH = 'بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ';

// Verse counts for surahs 1..114 (Madani / Muhammadi numbering).
const VERSE_COUNTS = [
  7, 285, 200, 175, 122, 167, 206, 76, 130, 109, 121, 111, 44, 54, 99, 128, 110, 105, 99, 134,
  111, 76, 119, 62, 77, 226, 95, 88, 69, 59, 33, 30, 73, 54, 46, 82, 182, 86, 72, 84, 53, 50,
  89, 56, 36, 34, 39, 29, 18, 45, 60, 47, 61, 55, 77, 99, 28, 21, 24, 13, 14, 11, 11, 18, 12,
  12, 31, 52, 52, 44, 30, 28, 18, 55, 39, 31, 50, 40, 45, 42, 29, 19, 36, 25, 22, 17, 19, 26,
  32, 20, 15, 21, 11, 8, 8, 20, 5, 8, 9, 11, 10, 8, 3, 9, 5, 5, 6, 3, 6, 3, 5, 4, 5, 6,
];

export type TextSegment = {
  surahNumber: number;
  surahName: string;
  firstAya: number;
  showBasmala: boolean;
  text: string;
};

function shouldShowBasmala(surahNumber: number) {
  // Al-Fatiha already includes the basmala in verse 1; At-Tawbah has none.
  return surahNumber !== 1 && surahNumber !== 9;
}

export const surahs: string[] = data.surahNames;
export const juzItems: RangeItem[] = data.juz;
export const hizbItems: RangeItem[] = data.hizb;
export const thomnItems: RangeItem[] = data.thomn; // all 480

const ROBO_NAMES = ['الربع الأول', 'الربع الثاني', 'الربع الثالث', 'الربع الرابع'];

const sameVerse = (a?: RangeItem['start'], b?: RangeItem['start']) =>
  !!a && !!b && a.sura === b.sura && a.aya === b.aya;

/** Joins consecutive range texts. Drops a boundary verse if two ranges share it. */
function joinRangeTexts(items: RangeItem[]): string {
  const lines: string[] = [];
  let prevEnd: RangeItem['end'];
  for (const item of items) {
    const itemLines = item.text.split('\n');
    if (sameVerse(prevEnd, item.start)) itemLines.shift();
    lines.push(...itemLines);
    prevEnd = item.end;
  }
  return lines.join('\n');
}

// A robo (rub') is a quarter of a hizb, so it is two thomn. There are 4 per hizb.
function buildRoboItems(): RangeItem[] {
  const items: RangeItem[] = [];
  for (let h = 1; h <= 60; h++) {
    const hizbThomns = thomnItems
      .filter((t) => t.hizb === h)
      .sort((a, b) => (a.posInHizb || 0) - (b.posInHizb || 0));
    for (let roboPos = 1; roboPos <= 4; roboPos++) {
      const pair = hizbThomns.filter(
        (t) => t.posInHizb === roboPos * 2 - 1 || t.posInHizb === roboPos * 2,
      );
      if (pair.length === 0) continue;
      items.push({
        id: (h - 1) * 4 + roboPos,
        label: String(roboPos),
        hizb: h,
        posInHizb: roboPos,
        nameAr: ROBO_NAMES[roboPos - 1],
        juz: pair[0].juz,
        start: pair[0].start,
        end: pair[pair.length - 1].end,
        preview: pair[0].preview,
        text: joinRangeTexts(pair),
      });
    }
  }
  return items;
}

export const roboItems: RangeItem[] = buildRoboItems(); // all 240

export const juzOptions = juzItems.map((j) => String(j.id));
export const hizbOptions = hizbItems.map((h) => String(h.id));

export function getRobosForHizb(hizbNumber: number): RangeItem[] {
  return roboItems
    .filter((r) => r.hizb === hizbNumber)
    .sort((a, b) => (a.posInHizb || 0) - (b.posInHizb || 0));
}

export function getThomnsForHizb(hizbNumber: number): RangeItem[] {
  return thomnItems.filter((t) => t.hizb === hizbNumber).sort((a, b) => (a.posInHizb || 0) - (b.posInHizb || 0));
}

export function getThomnForHizbPos(hizbNumber: number, posInHizb: number): RangeItem | undefined {
  return thomnItems.find((t) => t.hizb === hizbNumber && t.posInHizb === posInHizb);
}

export function getSurahNumber(name: string): number {
  return surahs.indexOf(name) + 1;
}

export function getSurahNameByNumber(number: number): string {
  return surahs[number - 1] ?? surahs[0];
}

function compareVerse(a: { sura: number; aya: number }, b: { sura: number; aya: number }) {
  return a.sura !== b.sura ? a.sura - b.sura : a.aya - b.aya;
}

function findRangeContaining(items: RangeItem[], sura: number, aya: number): RangeItem | undefined {
  const verse = { sura, aya };
  return items.find((item) => {
    if (!item.start || !item.end) return false;
    return compareVerse(item.start, verse) <= 0 && compareVerse(item.end, verse) >= 0;
  });
}

/** Returns the synchronized juz / hizb / robo / thomn position / surah for a given verse. */
export function syncSelectionForVerse(sura: number, aya: number) {
  const juzMatch = findRangeContaining(juzItems, sura, aya);
  const hizbMatch = findRangeContaining(hizbItems, sura, aya);
  const thomnMatch = findRangeContaining(thomnItems, sura, aya);
  const thomnPos = thomnMatch?.posInHizb ?? 1;
  return {
    juz: juzMatch?.id ?? 1,
    hizb: hizbMatch?.id ?? 1,
    roboPos: Math.ceil(thomnPos / 2),
    thomnPos,
    surah: getSurahNameByNumber(sura),
  };
}

/** Sync all selectors to the start verse of a juz / hizb / thomn range. */
export function syncSelectionForRange(range: RangeItem) {
  return syncSelectionForVerse(range.start?.sura ?? 1, range.start?.aya ?? 1);
}

/** Sync all selectors to the beginning of a surah. */
export function syncSelectionForSurah(surahName: string) {
  const sura = getSurahNumber(surahName);
  return syncSelectionForVerse(sura, 1);
}

export function getSurahSegments(surah: string): TextSegment[] {
  const surahNumber = getSurahNumber(surah);
  return [{
    surahNumber,
    surahName: surah,
    firstAya: 1,
    showBasmala: shouldShowBasmala(surahNumber),
    text: data.surahs[surah] || '',
  }];
}

/** Splits a juz / hizb / robo / thomn text into per-surah segments with basmala flags. */
export function getRangeSegments(item: RangeItem): TextSegment[] {
  if (!item.start || !item.end) return [];
  const verses = item.text.split('\n');
  const segments: TextSegment[] = [];
  let cursor = 0;

  for (let sura = item.start.sura; sura <= item.end.sura; sura++) {
    const firstAya = sura === item.start.sura ? item.start.aya : 1;
    const lastAya = sura === item.end.sura ? item.end.aya : VERSE_COUNTS[sura - 1] ?? 1;
    const count = Math.max(0, lastAya - firstAya + 1);
    segments.push({
      surahNumber: sura,
      surahName: getSurahNameByNumber(sura),
      firstAya,
      showBasmala: firstAya === 1 && shouldShowBasmala(sura),
      text: verses.slice(cursor, cursor + count).join('\n'),
    });
    cursor += count;
  }
  return segments;
}

export function getSurahContent(surah: string) {
  const surahNumber = getSurahNumber(surah);
  return {
    bismillah: shouldShowBasmala(surahNumber) ? BASMALAH : '',
    text: data.surahs[surah] || '',
    segments: getSurahSegments(surah),
    page: '—',
    juz: '—',
    hizb: '—',
  };
}

export function getWarshSurahSegments(surah: string): TextSegment[] {
  const surahNumber = getSurahNumber(surah);
  return [
    {
      surahNumber,
      surahName: surah,
      firstAya: 1,
      showBasmala: surahNumber !== 9,
      text: warshSurahs[surah] || '',
    },
  ];
}

export function getWarshSurahContent(surah: string) {
  const surahNumber = getSurahNumber(surah);
  return {
    bismillah: surahNumber !== 9 ? BASMALAH : '',
    text: warshSurahs[surah] || '',
    segments: getWarshSurahSegments(surah),
    page: '—',
    juz: '—',
    hizb: '—',
  };
}

export function getJuzText(id: number) {
  return juzItems.find((x) => x.id === id)?.text || '';
}
export function getHizbText(id: number) {
  return hizbItems.find((x) => x.id === id)?.text || '';
}
export function getThomnTextByGlobalId(id: number) {
  return thomnItems.find((x) => x.id === id)?.text || '';
}
