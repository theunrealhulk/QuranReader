import warshToHafs from '../data/warshToHafs.json';

export type Reciter = {
  id: number;
  name: string;
  nameAr?: string;
  subfolder: string;
  bitrate: string;
};

export const RECITATIONS_URL = 'https://everyayah.com/data/recitations.js';
export const DEFAULT_RECITER_SUBFOLDER = 'warsh/warsh_Abdul_Basit_128kbps';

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
    name: '(Warsh) Ibrahim Al-Dosary',
    nameAr: 'إبراهيم الدوسري',
    subfolder: 'warsh/warsh_ibrahim_aldosary_128kbps',
    bitrate: '128kbps',
  },
  {
    id: 2,
    name: '(Warsh) Yassin Al-Jazaery',
    nameAr: 'ياسين الجزري',
    subfolder: 'warsh/warsh_yassin_al_jazaery_64kbps',
    bitrate: '64kbps',
  },
  {
    id: 3,
    name: '(Warsh) Abdul Basit',
    nameAr: 'عبد الباسط',
    subfolder: 'warsh/warsh_Abdul_Basit_128kbps',
    bitrate: '128kbps',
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
  const base = reciter.nameAr || reciter.name;
  return reciter.bitrate ? `${base} (${reciter.bitrate})` : base;
}

function pad3(value: number): string {
  return String(value).padStart(3, '0');
}

function audioUrl(subfolder: string, surah: number, hafsAyah: number): string {
  return `https://everyayah.com/data/${subfolder}/${pad3(surah)}${pad3(hafsAyah)}.mp3`;
}

/**
 * EveryAyah files use Hafs (Kufi) ayah numbers. The reader shows Warsh
 * (Madani) ayah numbers. This maps the shown ayah to the everyayah file(s).
 * Warsh recitations on everyayah use Warsh numbers, so no mapping is needed.
 */
export function getAyahAudioUrls(subfolder: string, surah: number, aya: number): string[] {
  if (isWarshReciter(subfolder)) {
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
      name: entry.name,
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
