import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { quranFontMap, QuranFontKey } from './fonts';

export type ReaderMode = 'surah' | 'hizb' | 'robo' | 'thomn';

export type ReaderState = {
  quranFontKey: QuranFontKey;
  mode: ReaderMode;
  surah: string;
  juz: number;
  hizb: number;
  roboPos: number;
  thomnPos: number;
  fontSize: number;
  scrollOffset: number;
};

const STORAGE_KEY = 'quran-reader-state-v1';
export const MIN_FONT = 18;
export const MAX_FONT = 52;

// Matches verse 1:1 (Al-Fatiha, juz 1, hizb 1, robo 1, thomn 1)
const defaultState: ReaderState = {
  quranFontKey: 'cairo',
  mode: 'surah',
  surah: 'الفاتحة',
  juz: 1,
  hizb: 1,
  roboPos: 1,
  thomnPos: 1,
  fontSize: 24,
  scrollOffset: 0,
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

function sanitize(raw: Partial<ReaderState>): ReaderState {
  const modes: ReaderMode[] = ['surah', 'hizb', 'robo', 'thomn'];
  // The old juz mode has no button now, so open the reader on the hizb instead.
  const rawMode = raw.mode === ('juz' as ReaderMode) ? 'hizb' : raw.mode;
  return {
    quranFontKey: sanitizeFontKey(raw.quranFontKey),
    mode: rawMode && modes.includes(rawMode) ? rawMode : defaultState.mode,
    surah: typeof raw.surah === 'string' && raw.surah.length > 0 ? raw.surah : defaultState.surah,
    juz: clampInt(raw.juz, 1, 30, defaultState.juz),
    hizb: clampInt(raw.hizb, 1, 60, defaultState.hizb),
    roboPos: clampInt(raw.roboPos, 1, 4, defaultState.roboPos),
    thomnPos: clampInt(raw.thomnPos, 1, 8, defaultState.thomnPos),
    fontSize: clampInt(raw.fontSize, MIN_FONT, MAX_FONT, defaultState.fontSize),
    scrollOffset:
      typeof raw.scrollOffset === 'number' && Number.isFinite(raw.scrollOffset) && raw.scrollOffset >= 0
        ? raw.scrollOffset
        : 0,
  };
}

type SettingsContextValue = ReaderState & {
  hydrated: boolean;
  setQuranFontKey: (key: QuranFontKey) => void;
  setReaderSelection: (
    selection: Partial<Pick<ReaderState, 'mode' | 'surah' | 'juz' | 'hizb' | 'roboPos' | 'thomnPos'>>,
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
          const merged = sanitize(JSON.parse(raw) as Partial<ReaderState>);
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

  const update = useCallback((patch: Partial<ReaderState>) => {
    const next = { ...latest.current, ...patch };
    latest.current = next;
    setState(next);
    if (!hydratedRef.current) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      saveTimer.current = null;
      AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(latest.current)).catch(() => {});
    }, 250);
  }, []);

  const value = useMemo<SettingsContextValue>(
    () => ({
      ...state,
      hydrated,
      setQuranFontKey: (quranFontKey) => update({ quranFontKey }),
      setReaderSelection: (selection) => update(selection),
      setFontSize: (size) => update({ fontSize: Math.min(MAX_FONT, Math.max(MIN_FONT, Math.round(size))) }),
      setScrollOffset: (scrollOffset) => update({ scrollOffset }),
    }),
    [state, hydrated, update],
  );

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings() {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error('useSettings must be used within SettingsProvider');
  return ctx;
}
