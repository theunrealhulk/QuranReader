import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, View, Text, Pressable, StyleSheet } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { preload, setAudioModeAsync, useAudioPlayer } from 'expo-audio';
import * as Location from 'expo-location';
import {
  emptyPrayerTimes,
  formatTimeLeft,
  nextPrayer,
  parsePrayerTimes,
  PRAYER_NAMES_AR,
  type PrayerTime,
} from '../utils/prayerTimes';

// Calculation method 21 in AlAdhan is the Ministry of Habous in Morocco.
const MOROCCO_METHOD = 21;
const TIMEOUT_MS = 8000;

const ADHAN_URL = 'https://cdn.aladhan.com/audio/adhans/a1.mp3';
// Fajr has an extra phrase ("As-salatu khayrun min an-nawm"), so it uses
// AlAdhan's separate Fajr recording instead of the regular adhan.
const FAJR_ADHAN_URL = 'https://cdn.aladhan.com/audio/adhans/fajr/f2-mansour-al-zahrani.mp3';
const TOGGLES_KEY = 'quran-reader-adhan-toggles-v1';
const PLAYED_KEY = 'quran-reader-adhan-played-v1';
// A small grace window so a late app open or slow tick still catches the time.
const GRACE_MINUTES = 2;

function adhanUrlForPrayer(name: string): string {
  return name === PRAYER_NAMES_AR[0] ? FAJR_ADHAN_URL : ADHAN_URL;
}

function todayKey(date: Date): string {
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

function defaultToggles(): Record<string, boolean> {
  const result: Record<string, boolean> = {};
  for (const name of PRAYER_NAMES_AR) result[name] = true;
  return result;
}

async function getCoordinates(): Promise<{ latitude: number; longitude: number } | null> {
  try {
    let permission = await Location.getForegroundPermissionsAsync();
    if (!permission.granted) {
      permission = await Location.requestForegroundPermissionsAsync();
    }
    if (!permission.granted) return null;

    let position: Location.LocationObject | null = null;
    try {
      position = await Promise.race([
        Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), TIMEOUT_MS)),
      ]);
    } catch {
      position = null;
    }
    if (position) return position.coords;

    const last = await Location.getLastKnownPositionAsync();
    return last ? last.coords : null;
  } catch {
    return null;
  }
}

async function fetchPrayerTimes(
  latitude: number,
  longitude: number,
  date: Date,
): Promise<PrayerTime[] | null> {
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const year = date.getFullYear();
  const url =
    `https://api.aladhan.com/v1/timings/${day}-${month}-${year}` +
    `?latitude=${latitude}&longitude=${longitude}&method=${MOROCCO_METHOD}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) return null;
    return parsePrayerTimes(await response.json());
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export function PrayerTimes() {
  const [times, setTimes] = useState<PrayerTime[] | null>(null);
  const [now, setNow] = useState(() => new Date());
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [toggles, setToggles] = useState<Record<string, boolean>>(defaultToggles);

  const togglesRef = useRef(toggles);
  const playedRef = useRef<Set<string>>(new Set());
  const hydratedRef = useRef(false);
  const player = useAudioPlayer(undefined);

  const dayKey = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}`;

  // Restore the saved per-prayer athan toggles and today's already-played list.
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
            if (typeof parsed[name] === 'boolean') next[name] = parsed[name];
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
        // Keep the defaults on corrupt or unavailable storage.
      } finally {
        if (alive) hydratedRef.current = true;
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  // Load both adhan files (regular and the different Fajr one) ahead of time.
  useEffect(() => {
    setAudioModeAsync({
      playsInSilentMode: true,
      shouldPlayInBackground: true,
      interruptionMode: 'doNotMix',
    }).catch(() => {});
    Promise.resolve(preload({ uri: ADHAN_URL })).catch(() => {});
    Promise.resolve(preload({ uri: FAJR_ADHAN_URL })).catch(() => {});
  }, []);

  // Check often enough to catch the exact prayer minute, and recheck on resume.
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

  // Load the prayer times for the day. Load again at midnight or on retry.
  useEffect(() => {
    let alive = true;
    setFailed(false);

    (async () => {
      const coords = await getCoordinates();
      if (!alive) return;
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

  const playAdhan = useCallback(
    (name: string) => {
      const uri = adhanUrlForPrayer(name);
      Promise.resolve(player.replace({ uri }))
        .then(() => player.play())
        .catch(() => {});
      Promise.resolve(preload({ uri })).catch(() => {});
    },
    [player],
  );

  const markPlayed = useCallback((key: string) => {
    playedRef.current.add(key);
    AsyncStorage.setItem(PLAYED_KEY, JSON.stringify([...playedRef.current])).catch(() => {});
  }, []);

  // Play the adhan once when a toggled-on prayer time arrives.
  useEffect(() => {
    if (!times || !hydratedRef.current) return;
    const minutesNow = now.getHours() * 60 + now.getMinutes();
    const day = todayKey(now);
    for (const item of times) {
      if (item.minutes === null) continue;
      if (minutesNow < item.minutes || minutesNow > item.minutes + GRACE_MINUTES) continue;
      if (!togglesRef.current[item.name]) continue;
      const key = `${day}:${item.name}`;
      if (playedRef.current.has(key)) continue;
      markPlayed(key);
      playAdhan(item.name);
      break;
    }
  }, [times, now, toggles, markPlayed, playAdhan]);

  const togglePrayer = useCallback((name: string) => {
    const next = { ...togglesRef.current, [name]: !togglesRef.current[name] };
    togglesRef.current = next;
    setToggles(next);
    AsyncStorage.setItem(TOGGLES_KEY, JSON.stringify(next)).catch(() => {});
  }, []);

  const retry = () => setAttempt((count) => count + 1);
  const items = times ?? emptyPrayerTimes();
  const next = times ? nextPrayer(times, now) : null;
  const activeIndex = next ? next.index : -1;

  return (
    <View style={styles.container} accessibilityLabel="مواقيت الصلاة">
      <View style={styles.row}>
        {items.map((item, index) => {
          const enabled = toggles[item.name] !== false;
          const highlighted = index === activeIndex;
          return (
            <Pressable
              key={item.name}
              onPress={() => togglePrayer(item.name)}
              style={[styles.card, highlighted && styles.cardActive]}
              accessibilityRole="togglebutton"
              accessibilityState={{ checked: enabled }}
              accessibilityLabel={`${item.name} ${item.time} ${enabled ? 'الأذان مفعل' : 'الأذان معطل'}`}
            >
              {enabled ? <Text style={styles.speaker}>🔊</Text> : null}
              <Text style={[styles.name, highlighted && styles.textActive]}>
                {item.name}
              </Text>
              <Text style={[styles.time, highlighted && styles.textActive]}>
                {item.time}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {failed ? (
        <Pressable onPress={retry} accessibilityRole="button">
          <Text style={styles.remaining}>تعذر تحميل المواقيت، اضغط لإعادة المحاولة</Text>
        </Pressable>
      ) : next && times ? (
        <Text style={styles.remaining}>
          {formatTimeLeft(times[next.index].name, next.minutesLeft)}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    maxWidth: 344,
    alignItems: 'center',
    gap: 8,
  },
  row: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 4,
  },
  card: {
    flex: 1,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: '#1F6F4A',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 24,
    paddingBottom: 8,
    gap: 2,
  },
  cardActive: {
    backgroundColor: '#1F6F4A',
    borderColor: '#1F6F4A',
  },
  speaker: {
    position: 'absolute',
    top: 1,
    right: 2,
    fontSize: 22,
    lineHeight: 24,
  },
  name: {
    fontSize: 18,
    lineHeight: 26,
    color: '#1F6F4A',
    fontFamily: 'Cairo_600SemiBold',
    writingDirection: 'rtl',
    textAlign: 'center',
  },
  time: {
    fontSize: 24,
    lineHeight: 31,
    color: '#183B2A',
    fontFamily: 'Cairo_700Bold',
  },
  textActive: {
    color: '#F6FAF7',
  },
  remaining: {
    fontSize: 20,
    lineHeight: 31,
    color: '#1F6F4A',
    fontFamily: 'Cairo_600SemiBold',
    writingDirection: 'rtl',
    textAlign: 'center',
  },
});
