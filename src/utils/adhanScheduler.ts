import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import {
  fetchPrayerTimes,
  PRAYER_NAMES_AR,
  type PrayerTime,
} from './prayerTimes';
import {
  isNativeAdhanAvailable,
  scheduleNativeAlarms,
  type NativeAdhanAlarm,
} from './adhanAlarm';

export const ADHAN_CHANNEL_ID = 'adhan-times';
export const ADHAN_CATEGORY_ID = 'adhan-controls';
export const STOP_ADHAN_ACTION = 'STOP_ADHAN';
const TOGGLES_KEY = 'quran-reader-adhan-toggles-v1';
const GRACE_MINUTES = 2;
const SCHEDULE_DAYS = 7;

export function defaultToggles(): Record<string, boolean> {
  const result: Record<string, boolean> = {};
  for (const name of PRAYER_NAMES_AR) result[name] = true;
  return result;
}

export async function loadAdhanToggles(): Promise<Record<string, boolean>> {
  try {
    const raw = await AsyncStorage.getItem(TOGGLES_KEY);
    if (!raw) return defaultToggles();
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const next = defaultToggles();
    for (const name of PRAYER_NAMES_AR) {
      if (typeof parsed[name] === 'boolean') next[name] = parsed[name] as boolean;
    }
    return next;
  } catch {
    return defaultToggles();
  }
}

export async function saveAdhanToggles(toggles: Record<string, boolean>): Promise<void> {
  await AsyncStorage.setItem(TOGGLES_KEY, JSON.stringify(toggles)).catch(() => {});
}

export async function getAdhanCoordinates(): Promise<{ latitude: number; longitude: number } | null> {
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
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 8000)),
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

export async function ensureAdhanChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  try {
    await Notifications.setNotificationChannelAsync(ADHAN_CHANNEL_ID, {
      name: 'أوقات الصلاة',
      importance: Notifications.AndroidImportance.HIGH,
      sound: 'adhan',
      vibrationPattern: [0, 250, 250, 250],
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
    });
  } catch {
    // Keep going even if the channel cannot be created.
  }
}

// Fallback for platforms without the native adhan player.
export async function ensureAdhanCategory(): Promise<void> {
  try {
    await Notifications.setNotificationCategoryAsync(ADHAN_CATEGORY_ID, [
      {
        identifier: STOP_ADHAN_ACTION,
        buttonTitle: 'إيقاف الأذان',
        options: { opensAppToForeground: true },
      },
    ]);
  } catch {
    // Ignore.
  }
}

async function cancelScheduledAdhanNotifications(): Promise<void> {
  try {
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    for (const item of scheduled) {
      if (item.content?.data && (item.content.data as any)?.type === 'adhan') {
        await Notifications.cancelScheduledNotificationAsync(item.identifier);
      }
    }
  } catch {
    // Ignore.
  }
}

export async function dismissAdhanNotifications(): Promise<void> {
  try {
    const presented = await Notifications.getPresentedNotificationsAsync();
    for (const item of presented) {
      const data = item.request?.content?.data as Record<string, unknown> | undefined;
      if (data && data.type === 'adhan') {
        await Notifications.dismissNotificationAsync(item.request.identifier);
      }
    }
  } catch {
    // Ignore.
  }
}

async function scheduleForDate(
  date: Date,
  times: PrayerTime[],
  toggles: Record<string, boolean>,
): Promise<void> {
  for (const item of times) {
    if (item.minutes === null) continue;
    if (toggles[item.name] === false) continue;
    const triggerDate = new Date(date);
    triggerDate.setHours(Math.floor(item.minutes / 60), item.minutes % 60, 0, 0);
    if (triggerDate.getTime() <= Date.now() + 30000) continue;
    try {
      await Notifications.scheduleNotificationAsync({
        content: {
          title: 'حان وقت الصلاة',
          body: `${item.name} • ${item.time}`,
          sound: item.name === 'الفجر' ? 'adhan_fajr.mp3' : 'adhan.mp3',
          categoryIdentifier: ADHAN_CATEGORY_ID,
          autoDismiss: false,
          data: { type: 'adhan', prayer: item.name },
          priority: 'high',
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: triggerDate,
          channelId: ADHAN_CHANNEL_ID,
        },
      });
    } catch {
      // Skip this prayer if scheduling fails.
    }
  }
}

export async function scheduleAdhanNotifications(): Promise<void> {
  await ensureAdhanChannel();
  await ensureAdhanCategory();
  const toggles = await loadAdhanToggles();
  const coords = await getAdhanCoordinates();
  if (!coords) return;

  // Remove old notification-based adhan alarms so only one path stays active.
  await cancelScheduledAdhanNotifications();

  const now = new Date();

  if (Platform.OS === 'android') {
    if (!isNativeAdhanAvailable()) return;
    const days = Array.from({ length: SCHEDULE_DAYS }, (_, offset) => {
      const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
      return fetchPrayerTimes(coords.latitude, coords.longitude, date).then((times) => ({
        date,
        times,
      }));
    });
    const results = await Promise.all(days);
    const alarms: NativeAdhanAlarm[] = [];
    for (const { date, times } of results) {
      if (!times) continue;
      for (const item of times) {
        if (item.minutes === null) continue;
        if (toggles[item.name] === false) continue;
        const at = new Date(date);
        at.setHours(Math.floor(item.minutes / 60), item.minutes % 60, 0, 0);
        if (at.getTime() <= Date.now() + 2000) continue;
        alarms.push({
          at: at.getTime(),
          prayer: item.name,
          sound: item.name === 'الفجر' ? 'adhan_fajr' : 'adhan',
        });
      }
    }
    alarms.sort((a, b) => a.at - b.at);
    scheduleNativeAlarms(alarms);
    return;
  }

  const todayTimes = await fetchPrayerTimes(coords.latitude, coords.longitude, now);
  if (todayTimes) {
    await scheduleForDate(now, todayTimes, toggles);
  }

  const last = todayTimes?.[todayTimes.length - 1];
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const dayOver = !todayTimes || (last?.minutes != null && nowMinutes > last.minutes + GRACE_MINUTES);
  if (dayOver) {
    const tomorrow = new Date(now);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const tomorrowTimes = await fetchPrayerTimes(coords.latitude, coords.longitude, tomorrow);
    if (tomorrowTimes) {
      await scheduleForDate(tomorrow, tomorrowTimes, toggles);
    }
  }
}
