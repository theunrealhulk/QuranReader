import { NativeModules, Platform } from 'react-native';

export type NativeAdhanAlarm = {
  at: number;
  prayer: string;
  sound: 'adhan' | 'adhan_fajr';
};

type AdhanAlarmNativeModule = {
  schedule: (alarms: NativeAdhanAlarm[]) => void;
  cancelAll: () => void;
  play: (prayer: string, sound: 'adhan' | 'adhan_fajr') => void;
  stop: () => void;
  isPlaying: () => Promise<boolean>;
};

const native: AdhanAlarmNativeModule | undefined =
  Platform.OS === 'android'
    ? (NativeModules.AdhanAlarm as AdhanAlarmNativeModule | undefined)
    : undefined;

export function isNativeAdhanAvailable(): boolean {
  return !!native;
}

export function scheduleNativeAlarms(alarms: NativeAdhanAlarm[]): boolean {
  if (!native) return false;
  try {
    native.schedule(alarms);
    return true;
  } catch {
    return false;
  }
}

export function cancelNativeAlarms(): void {
  try {
    native?.cancelAll();
  } catch {
    // Ignore native errors.
  }
}

export function playNativeAdhan(prayer: string, sound: 'adhan' | 'adhan_fajr'): boolean {
  if (!native) return false;
  try {
    native.play(prayer, sound);
    return true;
  } catch {
    return false;
  }
}

export function stopNativeAdhan(): void {
  try {
    native?.stop();
  } catch {
    // Ignore native errors.
  }
}

export async function isNativeAdhanPlaying(): Promise<boolean> {
  if (!native) return false;
  try {
    return await native.isPlaying();
  } catch {
    return false;
  }
}
