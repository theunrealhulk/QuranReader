import React, { useEffect, useState } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import * as Location from 'expo-location';
import {
  emptyPrayerTimes,
  formatTimeLeft,
  nextPrayer,
  parsePrayerTimes,
  type PrayerTime,
} from '../utils/prayerTimes';

// Calculation method 21 in AlAdhan is the Ministry of Habous in Morocco.
const MOROCCO_METHOD = 21;
const TIMEOUT_MS = 8000;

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

  const dayKey = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}`;

  // Update the highlight when the time moves to the next prayer.
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(timer);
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

  const retry = () => setAttempt((count) => count + 1);
  const items = times ?? emptyPrayerTimes();
  const next = times ? nextPrayer(times, now) : null;
  const activeIndex = next ? next.index : -1;

  return (
    <Pressable
      onPress={failed ? retry : undefined}
      style={styles.container}
      accessibilityRole={failed ? 'button' : undefined}
      accessibilityLabel="مواقيت الصلاة"
    >
      <View style={styles.row}>
        {items.map((item, index) => {
          const active = index === activeIndex;
          return (
            <View key={item.name} style={[styles.card, active && styles.cardActive]}>
              <Text style={[styles.name, active && styles.textActive]}>{item.name}</Text>
              <Text style={[styles.time, active && styles.textActive]}>{item.time}</Text>
            </View>
          );
        })}
      </View>
      {next && times ? (
        <Text style={styles.remaining}>
          {formatTimeLeft(times[next.index].name, next.minutesLeft)}
        </Text>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    maxWidth: 328,
    alignItems: 'center',
    gap: 8,
  },
  row: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 6,
  },
  card: {
    flex: 1,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: '#1F6F4A',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    paddingHorizontal: 2,
    gap: 2,
  },
  cardActive: {
    backgroundColor: '#1F6F4A',
    borderColor: '#1F6F4A',
  },
  name: {
    fontSize: 13,
    lineHeight: 19,
    color: '#1F6F4A',
    fontFamily: 'Cairo_600SemiBold',
    writingDirection: 'rtl',
    textAlign: 'center',
  },
  time: {
    fontSize: 17,
    lineHeight: 22,
    color: '#183B2A',
    fontFamily: 'Cairo_700Bold',
  },
  textActive: {
    color: '#F6FAF7',
  },
  remaining: {
    fontSize: 14,
    lineHeight: 22,
    color: '#1F6F4A',
    fontFamily: 'Cairo_600SemiBold',
    writingDirection: 'rtl',
    textAlign: 'center',
  },
});
