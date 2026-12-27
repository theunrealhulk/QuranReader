import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { quranFontMap, QuranFontKey } from './fonts';
import { DEFAULT_RECITER_SUBFOLDER, isWarshReciter } from '../utils/recitations';

export type ReaderMode = 'surah' | 'hizb' | 'robo' | 'thomn';

// Each reading button on the Home screen has its own saved reading position.
export type ReaderTrack = 'main' | 'daily' | 'hifz';

export type ReaderProgress = {
  mode: ReaderMode;
  surah: string;
  juz: number;
  hizb: number;
  roboPos: number;
  thomnPos: number;
  scrollOffset: number;
};

export type ReaderState = {
  quranFontKey: QuranFontKey;
  fontSize: number;
  activeTrack: ReaderTrack;
  reciterSubfolder: string;
  progress: Record<ReaderTrack, ReaderProgress>;
};

const STORAGE_KEY = 'quran-reader-state-v1';
export const MIN_FONT = 18;
export const MAX_FONT = 52;

const TRACKS: ReaderTrack[] = ['main', 'daily', 'hifz'];
const MODES: ReaderMode[] = ['surah', 'hizb', 'robo', 'thomn'];

// Matches verse 1:1 (Al-Fatiha, juz 1, hizb 1, robo 1, thomn 1)
function createDefaultProgress(): ReaderProgress {
  return {
    mode: 'surah',
    surah: 'الفاتحة',
    juz: 1,
    hizb: 1,
    roboPos: 1,
    thomnPos: 1,
    scrollOffset: 0,
  };
}

const defaultState: ReaderState = {
  quranFontKey: 'cairo',
  fontSize: 24,
  activeTrack: 'main',
  reciterSubfolder: DEFAULT_RECITER_SUBFOLDER,
  progress: {
    main: createDefaultProgress(),
    daily: createDefaultProgress(),
    hifz: createDefaultProgress(),
  },
};

function clampInt(value: unknown, min: number, max: number, fallback: number) {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(max, Math.max(min, Math.round(value)))
    : fallback;
}

// Font keys saved before the fonts became file-name based.
const LEGACY_FONT_KEYS: Record<string, QuranFontKey> = {
  abdomaster: 'AbdomasterDemibold',
  adobe_naskh: 'AdobeNaskhMedium',
  advertising_bold: 'AdvertisingboldRegular',
  adwa_assalaf: 'AdwaAssalafBold',
  amiri_quran: 'AmiriQuran',
  othmani: 'Othmani',
  kfgqpc_uthmanic: 'KFGQPCUthmanic',
};

function sanitizeFontKey(value: unknown): QuranFontKey {
  if (typeof value !== 'string') return defaultState.quranFontKey;
  const key = LEGACY_FONT_KEYS[value] ?? value;
  return key in quranFontMap ? (key as QuranFontKey) : defaultState.quranFontKey;
}

function sanitizeProgress(raw: Partial<ReaderProgress> | undefined): ReaderProgress {
  const fallback = createDefaultProgress();
  if (!raw || typeof raw !== 'object') return fallback;
  // The old juz mode has no button now, so open the reader on the hizb instead.
  const rawMode = raw.mode === ('juz' as ReaderMode) ? 'hizb' : raw.mode;
  return {
    mode: rawMode && MODES.includes(rawMode) ? rawMode : fallback.mode,
    surah: typeof raw.surah === 'string' && raw.surah.length > 0 ? raw.surah : fallback.surah,
    juz: clampInt(raw.juz, 1, 30, fallback.juz),
    hizb: clampInt(raw.hizb, 1, 60, fallback.hizb),
    roboPos: clampInt(raw.roboPos, 1, 4, fallback.roboPos),
    thomnPos: clampInt(raw.thomnPos, 1, 8, fallback.thomnPos),
    scrollOffset:
      typeof raw.scrollOffset === 'number' && Number.isFinite(raw.scrollOffset) && raw.scrollOffset >= 0
        ? raw.scrollOffset
        : 0,
  };
}

type StoredShape = Partial<ReaderProgress> & {
  quranFontKey?: unknown;
  fontSize?: unknown;
  activeTrack?: unknown;
  reciterSubfolder?: unknown;
  progress?: unknown;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function sanitize(raw: StoredShape): ReaderState {
  const base = {
    quranFontKey: sanitizeFontKey(raw.quranFontKey),
    fontSize: clampInt(raw.fontSize, MIN_FONT, MAX_FONT, defaultState.fontSize),
    reciterSubfolder:
      typeof raw.reciterSubfolder === 'string' && isWarshReciter(raw.reciterSubfolder)
        ? raw.reciterSubfolder
        : DEFAULT_RECITER_SUBFOLDER,
  };

  if (isRecord(raw.progress)) {
    const storedTracks = raw.progress;
    const progress = {} as Record<ReaderTrack, ReaderProgress>;
    for (const track of TRACKS) {
      const value = storedTracks[track];
      progress[track] = sanitizeProgress(isRecord(value) ? (value as Partial<ReaderProgress>) : undefined);
    }
    return {
      ...base,
      activeTrack:
        typeof raw.activeTrack === 'string' && TRACKS.includes(raw.activeTrack as ReaderTrack)
          ? (raw.activeTrack as ReaderTrack)
          : 'main',
      progress,
    };
  }

  // Old saved state has one reading position; keep it for the first button.
  return {
    ...base,
    activeTrack: 'main',
    progress: {
      main: sanitizeProgress(raw),
      daily: createDefaultProgress(),
      hifz: createDefaultProgress(),
    },
  };
}

type SettingsContextValue = ReaderProgress & {
  quranFontKey: QuranFontKey;
  fontSize: number;
  activeTrack: ReaderTrack;
  reciterSubfolder: string;
  tracks: Record<ReaderTrack, ReaderProgress>;
  hydrated: boolean;
  setActiveTrack: (track: ReaderTrack) => void;
  setQuranFontKey: (key: QuranFontKey) => void;
  setReciterSubfolder: (subfolder: string) => void;
  setReaderSelection: (
    selection: Partial<Pick<ReaderProgress, 'mode' | 'surah' | 'juz' | 'hizb' | 'roboPos' | 'thomnPos'>>,
  ) => void;
  setFontSize: (size: number) => void;
  setScrollOffset: (offset: number) => void;
};

const SettingsContext = createContext<SettingsContextValue | undefined>(undefined);

export function SettingsProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<ReaderState>(defaultState);
  const [hydrated, setHydrated] = useState(false);
  const latest = useRef(state);
  const hydratedRef = useRef(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(STORAGE_KEY);
        if (raw && alive) {
          const merged = sanitize(JSON.parse(raw) as StoredShape);
          latest.current = merged;
          setState(merged);
        }
      } catch {
        // Ignore corrupt or unavailable storage and keep defaults.
      } finally {
        if (alive) {
          hydratedRef.current = true;
          setHydrated(true);
        }
      }
    })();
    return () => {
      alive = false;
      if (saveTimer.current) {
        clearTimeout(saveTimer.current);
        saveTimer.current = null;
      }
      if (hydratedRef.current) {
        AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(latest.current)).catch(() => {});
      }
    };
  }, []);

  const scheduleSave = useCallback(() => {
    if (!hydratedRef.current) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      saveTimer.current = null;
      AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(latest.current)).catch(() => {});
    }, 250);
  }, []);

  const update = useCallback(
    (change: (state: ReaderState) => ReaderState) => {
      const next = change(latest.current);
      latest.current = next;
      setState(next);
      scheduleSave();
    },
    [scheduleSave],
  );

  const updateProgress = useCallback(
    (change: (progress: ReaderProgress) => ReaderProgress) =>
      update((current) => ({
        ...current,
        progress: {
          ...current.progress,
          [current.activeTrack]: change(current.progress[current.activeTrack]),
        },
      })),
    [update],
  );

  const value = useMemo<SettingsContextValue>(() => {
    const active = state.progress[state.activeTrack];
    return {
      ...active,
      quranFontKey: state.quranFontKey,
      fontSize: state.fontSize,
      activeTrack: state.activeTrack,
      reciterSubfolder: state.reciterSubfolder,
      tracks: state.progress,
      hydrated,
      setActiveTrack: (activeTrack) => update((current) => ({ ...current, activeTrack })),
      setQuranFontKey: (quranFontKey) => update((current) => ({ ...current, quranFontKey })),
      setReciterSubfolder: (reciterSubfolder) => update((current) => ({ ...current, reciterSubfolder })),
      setReaderSelection: (selection) => updateProgress((progress) => ({ ...progress, ...selection })),
      setFontSize: (size) =>
        update((current) => ({
          ...current,
          fontSize: Math.min(MAX_FONT, Math.max(MIN_FONT, Math.round(size))),
        })),
      setScrollOffset: (scrollOffset) => updateProgress((progress) => ({ ...progress, scrollOffset })),
    };
  }, [state, hydrated, update, updateProgress]);

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings() {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error('useSettings must be used within SettingsProvider');
  return ctx;
}
