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

export function QiblaCompass() {
  const [status, setStatus] = useState<Status>('loading');
  const [bearing, setBearing] = useState<number | null>(null);
  const [heading, setHeading] = useState(0);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    let subscription: Location.LocationSubscription | null = null;
    setStatus('loading');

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
        setBearing(qiblaBearing(position.coords.latitude, position.coords.longitude));

        // trueHeading needs location permission; fall back to magnetic north.
        subscription = await Location.watchHeadingAsync((data) => {
          if (!alive) return;
          const degrees = data.trueHeading >= 0 ? data.trueHeading : data.magHeading;
          if (degrees >= 0) setHeading(degrees);
        });
        if (!alive) {
          subscription.remove();
          return;
        }
        setStatus('ready');
      } catch {
        if (alive) setStatus('error');
      }
    })();

    return () => {
      alive = false;
      subscription?.remove();
    };
  }, [attempt]);

  const retry = useCallback(() => setAttempt((count) => count + 1), []);

  const canRetry = status === 'denied' || status === 'error';
  const rotation = bearing === null ? 0 : bearing - heading;

  return (
    <Pressable
      onPress={canRetry ? retry : undefined}
      style={styles.container}
      accessibilityRole={canRetry ? 'button' : undefined}
      accessibilityLabel={LABELS[status]}
    >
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
