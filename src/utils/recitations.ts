import warshToHafs from '../data/warshToHafs.json';

export type Reciter = {
  id: number;
  name: string;
  nameAr?: string;
  subfolder: string;
  bitrate: string;
};

export const RECITATIONS_URL = 'https://everyayah.com/data/recitations.js';
export const DEFAULT_RECITER_SUBFOLDER = 'warsh/warsh_ibrahim_aldosary_128kbps';
// Old default. Saved state from older builds used this value.
export const LEGACY_DEFAULT_RECITER_SUBFOLDER = 'warsh/warsh_Abdul_Basit_128kbps';

// Shown until the list from everyayah.com is loaded, or when the request fails.
// Warsh-only reciters on everyayah.com. Names are shown in Arabic.
export const WARSH_RECITER_ARABIC_NAMES: Record<string, string> = {
  'warsh/warsh_ibrahim_aldosary_128kbps': 'إبراهيم الدوسري',
  'warsh/warsh_yassin_al_jazaery_64kbps': 'ياسين الجزري',
  'warsh/warsh_Abdul_Basit_128kbps': 'عبد الباسط',
};

export const FALLBACK_RECITERS: Reciter[] = [
  {
    id: 1,
    name: 'إبراهيم الدوسري',
    nameAr: 'إبراهيم الدوسري',
    subfolder: 'warsh/warsh_ibrahim_aldosary_128kbps',
    bitrate: '',
  },
  {
    id: 2,
    name: 'ياسين الجزري',
    nameAr: 'ياسين الجزري',
    subfolder: 'warsh/warsh_yassin_al_jazaery_64kbps',
    bitrate: '',
  },
  {
    id: 3,
    name: 'عبد الباسط',
    nameAr: 'عبد الباسط',
    subfolder: 'warsh/warsh_Abdul_Basit_128kbps',
    bitrate: '',
  },
];

// For each surah: Warsh (Madani) ayah number -> Hafs (Kufi) ayah number(s).
// Derived from @quran.ws/qiraat-ayah-map (CC BY 4.0).
type AyahMap = Record<string, (number | number[])[]>;
const WARSHAYAH_MAP = warshToHafs as AyahMap;

export function isWarshReciter(subfolder: string): boolean {
  return subfolder.toLowerCase().startsWith('warsh/');
}

export function formatReciter(reciter: Reciter): string {
  return reciter.nameAr || reciter.name;
}

function pad3(value: number): string {
  return String(value).padStart(3, '0');
}

function audioUrl(subfolder: string, surah: number, hafsAyah: number): string {
  return `https://everyayah.com/data/${subfolder}/${pad3(surah)}${pad3(hafsAyah)}.mp3`;
}

/**
 * EveryAyah files use Hafs (Kufi) ayah numbers for most reciters, even the
 * Warsh ones. Abdul Basit's files are the exception: they are numbered by
 * Warsh (Madani) ayah numbers. The reader shows Warsh ayah numbers, so the
 * shown ayah is mapped to the everyayah file(s) for Hafs-numbered reciters.
 */
// Reciters whose everyayah files are numbered by Warsh (Madani) ayah numbers.
const WARSH_NUMBERED_SUBFOLDERS = new Set<string>([
  'warsh/warsh_Abdul_Basit_128kbps',
]);

export function getAyahAudioUrls(subfolder: string, surah: number, aya: number): string[] {
  if (WARSH_NUMBERED_SUBFOLDERS.has(subfolder)) {
    return [audioUrl(subfolder, surah, aya)];
  }
  const mapped = WARSHAYAH_MAP[String(surah)]?.[aya - 1];
  const hafsAyahs = Array.isArray(mapped) ? mapped : mapped ? [mapped] : [aya];
  return hafsAyahs.map((hafsAyah) => audioUrl(subfolder, surah, hafsAyah));
}

export function parseRecitations(payload: unknown): Reciter[] {
  if (typeof payload !== 'object' || payload === null) return [];
  const list: Reciter[] = [];
  for (const [key, value] of Object.entries(payload as Record<string, unknown>)) {
    if (key === 'ayahCount') continue;
    if (typeof value !== 'object' || value === null) continue;
    const entry = value as Record<string, unknown>;
    if (typeof entry.subfolder !== 'string' || typeof entry.name !== 'string') continue;
    list.push({
      id: Number(key) || list.length + 1,
      name: WARSH_RECITER_ARABIC_NAMES[entry.subfolder] || entry.name,
      nameAr: WARSH_RECITER_ARABIC_NAMES[entry.subfolder],
      subfolder: entry.subfolder,
      bitrate: typeof entry.bitrate === 'string' ? entry.bitrate : '',
    });
  }
  return list.sort((a, b) => a.id - b.id);
}

export async function fetchReciters(): Promise<Reciter[]> {
  const response = await fetch(RECITATIONS_URL);
  if (!response.ok) throw new Error(`Reciter request failed: ${response.status}`);
  const list = parseRecitations(await response.json());
  if (list.length === 0) throw new Error('No reciters found');
  return list;
}
