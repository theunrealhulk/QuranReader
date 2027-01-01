import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import {
  fetchPrayerTimes,
  nextPrayer,
  PRAYER_NAMES_AR,
  type NextPrayer,
  type PrayerTime,
} from '../utils/prayerTimes';
import {
  defaultToggles,
  ensureAdhanChannel,
  dismissAdhanNotifications,
  getAdhanCoordinates,
  saveAdhanToggles,
  scheduleAdhanNotifications,
  STOP_ADHAN_ACTION,
} from '../utils/adhanScheduler';
import { pauseReadingAudio } from '../utils/readingAudio';
import { registerBackgroundAdhanTask } from '../utils/backgroundAdhanTask';
import { applyPlaybackAudioMode } from '../utils/audioMode';
import {
  isNativeAdhanAvailable,
  isNativeAdhanPlaying,
  playNativeAdhan,
  stopNativeAdhan,
} from '../utils/adhanAlarm';

const TOGGLES_KEY = 'quran-reader-adhan-toggles-v1';
const PLAYED_KEY = 'quran-reader-adhan-played-v1';
const ADHAN_MAX_MS = 6 * 60 * 1000;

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
  const [activePrayer, setActivePrayer] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);

  const togglesRef = useRef(toggles);
  const playedRef = useRef<Set<string>>(new Set());
  const hydratedRef = useRef(false);
  const coordsRef = useRef<{ latitude: number; longitude: number } | null>(null);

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
      ensureAdhanChannel().catch(() => {});
      applyPlaybackAudioMode().catch(() => {});
    })();
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowAlert: true,
        shouldPlaySound: Platform.OS !== 'android',
        shouldSetBadge: false,
        shouldShowBanner: true,
        shouldShowList: true,
      }),
    });
    registerBackgroundAdhanTask().catch(() => {});
  }, []);

  // Fallback stop action for platforms without the native adhan player.
  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
      const data = response.notification.request.content.data as Record<string, unknown> | undefined;
      if (!data || data.type !== 'adhan') return;
      if (response.actionIdentifier === STOP_ADHAN_ACTION) {
        stopNativeAdhan();
        dismissAdhanNotifications().catch(() => {});
        setActivePrayer(null);
      }
    });
    return () => sub.remove();
  }, []);

  // Tick the clock and refresh on app resume.
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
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

  // Schedule the adhan alarms whenever times or toggles change.
  useEffect(() => {
    if (!times || !hydrated) return;
    scheduleAdhanNotifications().catch(() => {});
  }, [times, toggles, hydrated]);

  const markPlayed = useCallback((key: string) => {
    playedRef.current.add(key);
    AsyncStorage.setItem(PLAYED_KEY, JSON.stringify([...playedRef.current])).catch(() => {});
  }, []);

  const stopAdhan = useCallback(() => {
    stopNativeAdhan();
    dismissAdhanNotifications().catch(() => {});
    setActivePrayer(null);
  }, []);

  // Play the adhan only at the current prayer time.
  useEffect(() => {
    if (!times || !hydratedRef.current) return;
    const minutesNow = now.getHours() * 60 + now.getMinutes();
    for (const item of times) {
      if (item.minutes === null) continue;
      if (minutesNow !== item.minutes) continue;
      if (!togglesRef.current[item.name]) continue;
      const key = `${todayKey(now)}:${item.name}`;
      if (playedRef.current.has(key)) continue;
      markPlayed(key);
      pauseReadingAudio();
      setActivePrayer(item.name);
      if (Platform.OS === 'android') {
        playNativeAdhan(item.name, item.name === 'الفجر' ? 'adhan_fajr' : 'adhan');
      }
      break;
    }
  }, [times, now, toggles, markPlayed]);

  // Hide the in-app banner when the adhan ends or is stopped.
  useEffect(() => {
    if (!activePrayer) return;
    let alive = true;

    if (!isNativeAdhanAvailable()) {
      const duration = setTimeout(() => {
        if (alive) setActivePrayer(null);
      }, 3 * 60 * 1000);
      return () => {
        alive = false;
        clearTimeout(duration);
      };
    }

    let sawPlaying = false;
    let checks = 0;
    const interval = setInterval(async () => {
      const playing = await isNativeAdhanPlaying();
      if (!alive) return;
      checks += 1;
      if (playing) {
        sawPlaying = true;
      } else if (sawPlaying || checks > 5) {
        setActivePrayer(null);
      }
    }, 700);
    const safety = setTimeout(() => {
      if (alive) setActivePrayer(null);
    }, ADHAN_MAX_MS);

    return () => {
      alive = false;
      clearInterval(interval);
      clearTimeout(safety);
    };
  }, [activePrayer]);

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
      {activePrayer ? (
        <View style={styles.bannerWrap} pointerEvents="box-none">
          <View style={styles.banner}>
            <Text style={styles.bannerText}>حان وقت صلاة {activePrayer}</Text>
            <Pressable onPress={stopAdhan} style={styles.stopButton} accessibilityRole="button">
              <Text style={styles.stopButtonText}>إيقاف الأذان</Text>
            </Pressable>
          </View>
        </View>
      ) : null}
    </AdhanContext.Provider>
  );
}

const styles = StyleSheet.create({
  bannerWrap: {
    position: 'absolute',
    top: 60,
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 9999,
  },
  banner: {
    backgroundColor: '#1F6F4A',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    maxWidth: '92%',
  },
  bannerText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontFamily: 'Cairo_600SemiBold',
    writingDirection: 'rtl',
  },
  stopButton: {
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  stopButtonText: {
    color: '#1F6F4A',
    fontSize: 14,
    fontFamily: 'Cairo_700Bold',
    writingDirection: 'rtl',
  },
});
