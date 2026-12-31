import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { setAudioModeAsync, useAudioPlayer } from 'expo-audio';
import * as Location from 'expo-location';
import {
  fetchPrayerTimes,
  nextPrayer,
  PRAYER_NAMES_AR,
  type NextPrayer,
  type PrayerTime,
} from '../utils/prayerTimes';
import {
  ADHAN_CHANNEL_ID,
  defaultToggles,
  ensureAdhanChannel,
  getAdhanCoordinates,
  loadAdhanToggles,
  saveAdhanToggles,
  scheduleAdhanNotifications,
} from '../utils/adhanScheduler';
import { pauseReadingAudio } from '../utils/readingAudio';
import { registerBackgroundAdhanTask } from '../utils/backgroundAdhanTask';

const ADHAN_ASSET = require('../../assets/sounds/adhan.mp3');
const ADHAN_FAJR_ASSET = require('../../assets/sounds/adhan_fajr.mp3');
const TOGGLES_KEY = 'quran-reader-adhan-toggles-v1';
const PLAYED_KEY = 'quran-reader-adhan-played-v1';
const GRACE_MINUTES = 2;

type AdhanContextValue = {
  times: PrayerTime[] | null;
  now: Date;
  failed: boolean;
  toggles: Record<string, boolean>;
  togglePrayer: (name: string) => void;
  retry: () => void;
  next: NextPrayer | null;
};

const AdhanContext = createContext<AdhanContextValue | null>(null);

export function useAdhan(): AdhanContextValue {
  const value = useContext(AdhanContext);
  if (!value) {
    return {
      times: null,
      now: new Date(),
      failed: false,
      toggles: defaultToggles(),
      togglePrayer: () => {},
      retry: () => {},
      next: null,
    };
  }
  return value;
}

function todayKey(date: Date): string {
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

export function AdhanProvider({ children }: { children: React.ReactNode }) {
  const [times, setTimes] = useState<PrayerTime[] | null>(null);
  const [now, setNow] = useState(() => new Date());
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [toggles, setToggles] = useState<Record<string, boolean>>(defaultToggles());
  const [toast, setToast] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);

  const togglesRef = useRef(toggles);
  const playedRef = useRef<Set<string>>(new Set());
  const hydratedRef = useRef(false);
  const coordsRef = useRef<{ latitude: number; longitude: number } | null>(null);
  const player = useAudioPlayer(undefined);

  // Keep the ref in sync with the latest toggles.
  useEffect(() => {
    togglesRef.current = toggles;
  }, [toggles]);

  // Hydrate saved toggles and today's played list.
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [rawToggles, rawPlayed] = await Promise.all([
          AsyncStorage.getItem(TOGGLES_KEY),
          AsyncStorage.getItem(PLAYED_KEY),
        ]);
        if (!alive) return;
        if (rawToggles) {
          const parsed = JSON.parse(rawToggles) as Record<string, unknown>;
          const next = defaultToggles();
          for (const name of PRAYER_NAMES_AR) {
            if (typeof parsed[name] === 'boolean') next[name] = parsed[name] as boolean;
          }
          togglesRef.current = next;
          setToggles(next);
        }
        if (rawPlayed) {
          const saved = JSON.parse(rawPlayed) as unknown;
          if (Array.isArray(saved)) {
            const prefix = `${todayKey(new Date())}:`;
            playedRef.current = new Set(
              saved.filter((key): key is string => typeof key === 'string' && key.startsWith(prefix)),
            );
          }
        }
      } catch {
        // Keep defaults.
      } finally {
        if (alive) {
          hydratedRef.current = true;
          setHydrated(true);
        }
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  // Request notification permission, create the channel, set audio mode.
  useEffect(() => {
    (async () => {
      try {
        const permission = await Notifications.getPermissionsAsync();
        if (permission.status !== 'granted') {
          await Notifications.requestPermissionsAsync();
        }
      } catch {
        // Ignore.
      }
      await ensureAdhanChannel();
      setAudioModeAsync({
        playsInSilentMode: true,
        shouldPlayInBackground: true,
        interruptionMode: 'doNotMix',
      }).catch(() => {});
    })();
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowAlert: true,
        shouldPlaySound: false,
        shouldSetBadge: false,
        shouldShowBanner: true,
        shouldShowList: true,
      }),
    });
    registerBackgroundAdhanTask().catch(() => {});
  }, []);

  // Tick the clock and refresh on app resume.
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 10000);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') setNow(new Date());
    });
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, []);

  const dayKey = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}`;

  // Load prayer times for today.
  useEffect(() => {
    let alive = true;
    setFailed(false);

    (async () => {
      const coords = await getAdhanCoordinates();
      if (!alive) return;
      coordsRef.current = coords;
      if (!coords) {
        setTimes(null);
        setFailed(true);
        return;
      }
      const loaded = await fetchPrayerTimes(coords.latitude, coords.longitude, new Date());
      if (!alive) return;
      if (!loaded) {
        setTimes(null);
        setFailed(true);
        return;
      }
      setTimes(loaded);
    })();

    return () => {
      alive = false;
    };
  }, [attempt, dayKey]);

  // Keep dayKey referenced for reloads above.

  // Schedule notifications whenever times or toggles change.
  useEffect(() => {
    if (!times || !hydrated) return;
    scheduleAdhanNotifications().catch(() => {});
  }, [times, toggles, hydrated]);

  const markPlayed = useCallback((key: string) => {
    playedRef.current.add(key);
    AsyncStorage.setItem(PLAYED_KEY, JSON.stringify([...playedRef.current])).catch(() => {});
  }, []);

  // Play the adhan in the app when a prayer time arrives.
  useEffect(() => {
    if (!times || !hydratedRef.current) return;
    const minutesNow = now.getHours() * 60 + now.getMinutes();
    for (const item of times) {
      if (item.minutes === null) continue;
      if (minutesNow < item.minutes || minutesNow > item.minutes + GRACE_MINUTES) continue;
      if (!togglesRef.current[item.name]) continue;
      const key = `${todayKey(now)}:${item.name}`;
      if (playedRef.current.has(key)) continue;
      markPlayed(key);
      pauseReadingAudio();
      setToast(`حان وقت صلاة ${item.name}`);
      const adhanAsset = item.name === 'الفجر' ? ADHAN_FAJR_ASSET : ADHAN_ASSET;
      setAudioModeAsync({
        playsInSilentMode: true,
        shouldPlayInBackground: true,
        interruptionMode: 'doNotMix',
      }).catch(() => {});
      Promise.resolve(player.replace(adhanAsset))
        .then(() => player.play())
        .catch(() => {});
      // Hide the toast after a short time.
      setTimeout(() => setToast(null), 6000);
      break;
    }
  }, [times, now, toggles, markPlayed, player]);

  const togglePrayer = useCallback((name: string) => {
    const next = { ...togglesRef.current, [name]: !togglesRef.current[name] };
    togglesRef.current = next;
    setToggles(next);
    saveAdhanToggles(next).catch(() => {});
  }, []);

  const retry = useCallback(() => setAttempt((count) => count + 1), []);

  const next = times ? nextPrayer(times, now) : null;

  const value: AdhanContextValue = {
    times,
    now,
    failed,
    toggles,
    togglePrayer,
    retry,
    next,
  };

  return (
    <AdhanContext.Provider value={value}>
      {children}
      {toast ? (
        <View style={styles.toastWrap} pointerEvents="none">
          <View style={styles.toast}>
            <Text style={styles.toastText}>{toast}</Text>
          </View>
        </View>
      ) : null}
    </AdhanContext.Provider>
  );
}

const styles = StyleSheet.create({
  toastWrap: {
    position: 'absolute',
    top: 60,
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 9999,
  },
  toast: {
    backgroundColor: '#1F6F4A',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
  },
  toastText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontFamily: 'Cairo_600SemiBold',
  },
});
