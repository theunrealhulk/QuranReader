import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import * as Location from 'expo-location';
import { qiblaBearing } from '../utils/qibla';

type Status = 'loading' | 'ready' | 'denied' | 'error';

const LABELS: Record<Status, string> = {
  loading: 'جار تحديد القبلة…',
  ready: 'القبلة',
  denied: 'اسمح بالموقع لتحديد القبلة',
  error: 'تعذر تحديد القبلة، اضغط للمحاولة',
};

// JavaScript weekday order: 0 is Sunday.
const ARABIC_DAYS = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

const ARABIC_PLACE_FALLBACK = 'موقعك الحالي';
const ARABIC_TEXT_PATTERN = /[\u0600-\u06FF]/;

type ReverseGeocodeResponse = {
  city?: unknown;
  locality?: unknown;
  principalSubdivision?: unknown;
  countryName?: unknown;
};

function hasArabic(value: unknown): value is string {
  return typeof value === 'string' && ARABIC_TEXT_PATTERN.test(value);
}

// Find the place name in Arabic. Try an online lookup first, then the device
// geocoder if it returns an Arabic name, and use Arabic text as the fallback.
async function findArabicPlace(latitude: number, longitude: number): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const url =
      'https://api.bigdatacloud.net/data/reverse-geocode-client' +
      `?latitude=${latitude}&longitude=${longitude}&localityLanguage=ar`;
    const response = await fetch(url, { signal: controller.signal });
    if (response.ok) {
      const data = (await response.json()) as ReverseGeocodeResponse;
      const candidates = [data.city, data.locality, data.principalSubdivision, data.countryName];
      const arabic = candidates.find(hasArabic);
      if (arabic) return arabic;
    }
  } catch {
    // Offline or timeout: try the device geocoder.
  } finally {
    clearTimeout(timer);
  }

  try {
    const addresses = await Location.reverseGeocodeAsync({ latitude, longitude });
    const address = addresses[0];
    const candidates = [address?.city, address?.subregion, address?.region, address?.country];
    const arabic = candidates.find(hasArabic);
    if (arabic) return arabic;
  } catch {
    // Ignore geocoder errors.
  }

  return ARABIC_PLACE_FALLBACK;
}

export function QiblaCompass() {
  const [status, setStatus] = useState<Status>('loading');
  const [bearing, setBearing] = useState<number | null>(null);
  const [heading, setHeading] = useState(0);
  const [place, setPlace] = useState<string | null>(null);
  const [coords, setCoords] = useState<{ latitude: number; longitude: number } | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    let subscription: Location.LocationSubscription | null = null;
    let watchdog: ReturnType<typeof setInterval> | null = null;
    let lastHeadingUpdate = Date.now();
    setStatus('loading');
    setPlace(null);

    const startHeading = async (onError: () => void) => {
      try {
        (subscription as Location.LocationSubscription | null)?.remove();
      } catch {
        // Ignore.
      }
      subscription = null;
      try {
        subscription = await Location.watchHeadingAsync(
          (data) => {
            if (!alive) return;
            const degrees =
              data.trueHeading >= 0 ? data.trueHeading : data.magHeading;
            if (Number.isFinite(degrees) && degrees >= 0) {
              lastHeadingUpdate = Date.now();
              setHeading(degrees);
            }
          },
          () => {
            if (!alive) return;
            onError();
          }
        );
      } catch {
        if (alive) onError();
      }
    };

    (async () => {
      try {
        let permission = await Location.getForegroundPermissionsAsync();
        if (!permission.granted) {
          permission = await Location.requestForegroundPermissionsAsync();
        }
        if (!alive) return;
        if (!permission.granted) {
          setStatus('denied');
          return;
        }

        const position = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        });
        if (!alive) return;
        const { latitude, longitude } = position.coords;
        setCoords({ latitude, longitude });
        setBearing(qiblaBearing(latitude, longitude));

        // Start the compass subscription; recreate it if it stops updating.
        await startHeading(() => {
          if (alive) startHeading(() => {});
        });
        if (!alive) {
          (subscription as Location.LocationSubscription | null)?.remove();
          return;
        }
        setStatus('ready');

        // Watchdog: if no heading update for 2s, recreate the subscription.
        watchdog = setInterval(() => {
          if (!alive) return;
          if (Date.now() - lastHeadingUpdate > 2000) {
            lastHeadingUpdate = Date.now();
            startHeading(() => {});
          }
        }, 1000);

        // Show the place name in Arabic.
        const name = await findArabicPlace(latitude, longitude);
        if (!alive) return;
        setPlace(name);
      } catch {
        if (alive) setStatus('error');
      }
    })();

    return () => {
      alive = false;
      if (watchdog) clearInterval(watchdog);
      try {
        (subscription as Location.LocationSubscription | null)?.remove();
      } catch {
        // Ignore.
      }
    };
  }, [attempt]);

  const retry = useCallback(() => setAttempt((count) => count + 1), []);

  const recheckPlace = useCallback(async () => {
    if (!coords) {
      retry();
      return;
    }
    setPlace(null);
    const name = await findArabicPlace(coords.latitude, coords.longitude);
    setPlace(name);
  }, [coords, retry]);

  const canRetry = status === 'denied' || status === 'error';
  const rotation = bearing === null ? 0 : bearing - heading;
  const dayName = ARABIC_DAYS[new Date().getDay()];
  const header = place ? `${dayName}، ${place}` : dayName;

  return (
    <Pressable
      onPress={canRetry ? retry : undefined}
      style={styles.container}
      accessibilityRole={canRetry ? 'button' : undefined}
      accessibilityLabel={LABELS[status]}
    >
      <Text style={styles.header} onPress={recheckPlace} accessibilityRole="button" accessibilityLabel="إعادة تحديد الموقع">{header}</Text>
      <View style={styles.ring}>
        {status === 'ready' ? (
          <View style={[styles.needle, { transform: [{ rotate: `${rotation}deg` }] }]}>
            <View style={styles.needleHead} />
            <View style={styles.needleTail} />
          </View>
        ) : (
          <Text style={styles.placeholder}>{status === 'loading' ? '…' : '؟'}</Text>
        )}
      </View>
      <Text style={styles.label}>{LABELS[status]}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    gap: 6,
  },
  header: {
    fontSize: 28,
    lineHeight: 42,
    color: '#183B2A',
    fontFamily: 'Cairo_600SemiBold',
    writingDirection: 'rtl',
    textAlign: 'center',
    maxWidth: 300,
  },
  ring: {
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 2,
    borderColor: '#D7E5DB',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.06,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  needle: {
    width: 64,
    height: 64,
    alignItems: 'center',
  },
  needleHead: {
    marginTop: 7,
    width: 0,
    height: 0,
    borderLeftWidth: 7,
    borderRightWidth: 7,
    borderBottomWidth: 24,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderBottomColor: '#1F6F4A',
  },
  needleTail: {
    width: 5,
    height: 12,
    borderRadius: 2,
    backgroundColor: '#B7CDBF',
  },
  placeholder: {
    fontSize: 22,
    color: '#6B8A78',
    fontFamily: 'Cairo_700Bold',
  },
  label: {
    fontSize: 12,
    color: '#6B8A78',
    fontFamily: 'Cairo_600SemiBold',
    writingDirection: 'rtl',
  },
});
